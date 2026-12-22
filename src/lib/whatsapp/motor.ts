// Motor da conversa. Não conhece Meta: mídia, envio e cobrança entram por `Deps` (fase seguinte).
import { randomUUID } from "node:crypto";
import { botPausado, DEBOUNCE_MS, lojaLiberada, ORCAMENTO_TURNO_MS } from "./config";
import { ehConfirmacao } from "./confirmacao";
import { executarFerramenta, FERRAMENTAS, type Turno } from "./ferramentas";
import type { Item, Modelo } from "./llm";
import { montarPrompt } from "./prompt";
import { reais, textoResumo } from "./rascunho";
import { mascararCartao, paraWhatsapp } from "./seguranca";
import { ErroPedido, type Banco, type Conversa, type Mensagem, type Rascunho } from "./tipos";

export interface Deps {
  banco: Banco;
  modelo: Modelo;
  transcrever: (bytes: ArrayBuffer, mime: string) => Promise<string | null>;
  baixarMidia: (midiaId: string) => Promise<{ bytes: ArrayBuffer; mime: string }>;
  enviar: (telefone: string, texto: string) => Promise<void>;
  /** Mensagens de pagamento de um pedido (Pix ou link do cartão). Repetir reenvia a mesma cobrança. */
  cobrar?: (pedidoId: string, metodo?: "pix" | "cartao") => Promise<string[]>;
  dormir?: (ms: number) => Promise<void>;
  agora?: () => number;
}

const HISTORICO = 14;
const MAX_VOLTAS = 6;
const MAX_IMAGEM = 5 * 1024 * 1024;
const TIPOS_IMAGEM = ["image/jpeg", "image/png", "image/webp"];
const MSG_FALHA = "Ih, deu um probleminha aqui. Já chamei alguém da loja pra continuar contigo, beleza?";
const MSG_LIMITE = "Vou chamar alguém da loja pra continuar contigo, tá?";

export type Resultado = "processada" | "ocupada" | "ignorada";

/** Seguro pra chamar a cada mensagem recebida: a trava deixa um só processamento por conversa. */
export async function processarConversa(conversaId: string, deps: Deps): Promise<Resultado> {
  const { banco } = deps;
  const conversa = await banco.conversa(conversaId);
  if (!conversa || botPausado() || !lojaLiberada(conversa.lojaSlug)) return "ignorada";

  // 3 rodadas: pega o que chegou enquanto respondia, inclusive entre a última leitura e a soltura da trava
  for (let rodada = 0; rodada < 3; rodada++) {
    const token = randomUUID();
    if (!(await banco.travar(conversaId, token))) return rodada ? "processada" : "ocupada";
    try {
      const pendentes = await esperarSilencio(conversaId, deps);
      if (!pendentes.length) return "processada";
      await turno(conversaId, pendentes, deps);
    } finally {
      await banco.destravar(conversaId, token);
    }
  }
  return "processada";
}

async function esperarSilencio(conversaId: string, deps: Deps): Promise<Mensagem[]> {
  const agora = deps.agora ?? Date.now;
  const dormir = deps.dormir ?? ((ms: number) => new Promise<void>((ok) => setTimeout(ok, ms)));
  let pendentes = await deps.banco.pendentes(conversaId);
  for (let i = 0; i < 3 && pendentes.length; i++) {
    const falta = pendentes[pendentes.length - 1].criadoEm + DEBOUNCE_MS - agora();
    if (falta <= 0) break;
    await dormir(Math.min(falta, DEBOUNCE_MS));
    pendentes = await deps.banco.pendentes(conversaId);
  }
  return pendentes;
}

async function turno(conversaId: string, pendentes: Mensagem[], deps: Deps): Promise<void> {
  const { banco } = deps;
  const ids = pendentes.map((m) => m.id);
  const conversa = await banco.conversa(conversaId);
  // com atendente: fica registrado pra ele ler, o bot não responde
  if (!conversa || conversa.estado !== "bot") return banco.marcarProcessadas(ids);

  try {
    await responder(conversa, pendentes, deps);
  } catch (e) {
    console.error("[whatsapp] falha no turno", { conversaId, erro: e instanceof Error ? e.message : e });
    // alguém da loja assumiu no meio: nada de mensagem do robô por cima
    if (await assumida(conversa, deps)) return banco.marcarProcessadas(ids);
    await banco.passarParaHumano(conversaId, "Falha do atendimento automático");
    await dizer(conversa, MSG_FALHA, deps).catch(() => {});
  }
  await banco.marcarProcessadas(ids);
}

/** Grava antes de enviar: a ordem no banco é o que decide se o "sim" responde ao resumo. */
async function dizer(conversa: Conversa, texto: string, deps: Deps): Promise<string> {
  const id = await deps.banco.registrarSaida(conversa.id, texto);
  await deps.enviar(conversa.telefone, texto);
  return id;
}

/** O turno demora: conferir de novo antes de falar, pra não passar por cima de quem assumiu. */
async function assumida(conversa: Conversa, deps: Deps): Promise<boolean> {
  return (await deps.banco.conversa(conversa.id))?.estado !== "bot";
}

/** true = mandou. Falhou ou não tem cobrança ligada: quem chama decide. */
async function enviarCobranca(conversa: Conversa, pedidoId: string, deps: Deps, metodo?: "pix" | "cartao", antes?: string): Promise<boolean> {
  let mensagens: string[] = [];
  try {
    mensagens = deps.cobrar ? await deps.cobrar(pedidoId, metodo) : [];
  } catch (e) {
    console.error("[whatsapp] falha ao cobrar", { pedidoId, erro: e instanceof Error ? e.message : e });
  }
  if (!mensagens.length) return false;
  for (const texto of antes ? [antes, ...mensagens] : mensagens) await dizer(conversa, texto, deps);
  return true;
}

async function passar(conversa: Conversa, motivo: string, aviso: string, deps: Deps) {
  await deps.banco.passarParaHumano(conversa.id, motivo);
  await dizer(conversa, aviso, deps);
}

/** Lança se o turno passou do tempo: a função seria morta sem aviso e a trava poderia vencer. */
function prazoDoTurno(deps: Deps, inicio = (deps.agora ?? Date.now)()) {
  return () => {
    if ((deps.agora ?? Date.now)() - inicio > ORCAMENTO_TURNO_MS) throw new Error("tempo esgotado no turno");
  };
}

/** Transcreve TODOS os áudios pendentes, baixa as imagens e mascara cartão. */
async function prepararEntradas(conversa: Conversa, pendentes: Mensagem[], deps: Deps, prazo: () => void) {
  const { banco } = deps;
  const imagens: string[] = [];
  for (const m of pendentes) {
    prazo();
    if (m.tipo === "audio" && !m.texto) {
      let texto: string | null = null;
      if (m.midiaId && (await banco.reservarUso(conversa.id, "audio")) !== null) {
        try {
          const audio = await deps.baixarMidia(m.midiaId);
          texto = await deps.transcrever(audio.bytes, audio.mime);
        } catch (e) {
          console.error("[whatsapp] áudio não transcrito", e instanceof Error ? e.message : e);
        }
      }
      m.texto = texto ? mascararCartao(texto) : "[áudio que não deu pra ouvir]";
      await banco.salvarTexto(m.id, m.texto);
    } else if (m.texto && mascararCartao(m.texto) !== m.texto) {
      m.texto = mascararCartao(m.texto);
      await banco.salvarTexto(m.id, m.texto);
    }
    if (m.tipo === "image" && m.midiaId && imagens.length < 3 && (await banco.reservarUso(conversa.id, "imagem")) !== null) {
      try {
        const img = await deps.baixarMidia(m.midiaId);
        if (TIPOS_IMAGEM.includes(img.mime) && img.bytes.byteLength <= MAX_IMAGEM) {
          imagens.push(`data:${img.mime};base64,${Buffer.from(img.bytes).toString("base64")}`);
        }
      } catch (e) {
        console.error("[whatsapp] imagem não baixada", e instanceof Error ? e.message : e);
      }
    }
  }
  return imagens;
}

const textoDe = (m: Mensagem) => {
  if (m.tipo === "image") return `[foto]${m.texto ? ` ${m.texto}` : ""}`;
  if (m.tipo === "outro") return m.texto || "[mensagem que não dá pra ler]";
  return m.texto || "";
};

async function responder(conversa: Conversa, pendentes: Mensagem[], deps: Deps): Promise<void> {
  const { banco } = deps;
  const prazo = prazoDoTurno(deps);
  const imagens = await prepararEntradas(conversa, pendentes, deps, prazo);

  // "sim" é decidido aqui, sem o modelo: TODAS as mensagens do lote têm que ser confirmação
  if (pendentes.every((m) => (m.tipo === "text" || m.tipo === "audio") && ehConfirmacao(m.texto))) {
    if (await confirmar(conversa, pendentes, deps)) return;
  }

  const usoId = await banco.reservarUso(conversa.id, "llm");
  if (usoId === null) return passar(conversa, "Limite de uso do atendimento automático", MSG_LIMITE, deps);

  const t: Turno = { banco, conversa, pedirResumo: false, pedirPagamento: null, chamarAtendente: null };
  const idsPendentes = new Set(pendentes.map((m) => m.id));
  const input: Item[] = (await banco.historico(conversa.id, HISTORICO))
    .filter((m) => !idsPendentes.has(m.id))
    .map((m) => ({ role: m.direcao === "entrada" ? "user" : "assistant", content: textoDe(m) }));
  const novo = pendentes.map(textoDe).join("\n");
  input.push({
    role: "user",
    content: imagens.length ? [{ type: "input_text", text: novo }, ...imagens.map((url) => ({ type: "input_image", image_url: url, detail: "auto" }))] : novo,
  });

  const resposta = await rodar(t, input, usoId, deps, prazo);

  if (await assumida(conversa, deps)) return;
  if (t.pedirPagamento) {
    const { pedidoId, metodo } = t.pedirPagamento;
    if (await enviarCobranca(conversa, pedidoId, deps, metodo)) return;
    return passar(conversa, "Pagamento não saiu", "Não consegui gerar o pagamento. Vou chamar alguém da loja, tá?", deps);
  }
  if (t.chamarAtendente) return passar(conversa, t.chamarAtendente, resposta || MSG_LIMITE, deps);
  if (t.pedirResumo) return apresentar(conversa, deps);
  if (!resposta) throw new Error("modelo sem resposta");
  await dizer(conversa, paraWhatsapp(resposta), deps);
}

async function rodar(t: Turno, input: Item[], usoId: number, deps: Deps, prazo: () => void): Promise<string> {
  const instrucoes = montarPrompt({ lojaNome: t.conversa.lojaNome, nomeContato: t.conversa.nomeContato });
  let entrada = 0;
  let saida = 0;
  try {
    for (let volta = 0; volta < MAX_VOLTAS; volta++) {
      prazo();
      const r = await deps.modelo({ instrucoes, input, ferramentas: FERRAMENTAS });
      entrada += r.usage?.input_tokens ?? 0;
      saida += r.usage?.output_tokens ?? 0;
      // resposta cortada: não executar chamadas que podem ter vindo pela metade
      if (r.status && r.status !== "completed") throw new Error(`modelo: ${r.status}`);
      const itens = r.output ?? [];
      const chamadas = itens.filter((i) => i.type === "function_call") as unknown as { call_id: string; name: string; arguments: string }[];
      if (!chamadas.length) {
        return itens
          .filter((i) => i.type === "message")
          .flatMap((i) => (i.content ?? []) as { type: string; text?: string }[])
          .flatMap((c) => (c.type === "output_text" && c.text ? [c.text] : []))
          .join("")
          .trim();
      }
      // os itens de raciocínio voltam junto com os resultados
      input.push(...itens);
      for (const c of chamadas) {
        let resultado: unknown;
        try {
          resultado = await executarFerramenta(t, c.name, JSON.parse(c.arguments || "{}"));
        } catch (e) {
          if (!(e instanceof SyntaxError)) throw e;
          resultado = { erro: "Argumentos inválidos." };
        }
        input.push({ type: "function_call_output", call_id: c.call_id, output: JSON.stringify(resultado) });
      }
      // resumo ou pagamento pedido: o texto é do servidor, não precisa de outra volta
      if (t.pedirResumo || t.pedirPagamento) return "";
    }
    throw new Error("modelo passou do limite de voltas");
  } finally {
    await deps.banco.registrarTokens(usoId, entrada, saida);
  }
}

/** Escreve o resumo com os números do banco e guarda qual versão o cliente viu. */
async function apresentar(conversa: Conversa, deps: Deps, prefixo = ""): Promise<void> {
  const { banco } = deps;
  const rascunho = await banco.rascunhoAberto(conversa.id);
  if (!rascunho) return;
  try {
    await banco.garantirCliente(conversa.id);
    const cotacao = await banco.cotarPedido(rascunho.id);
    if (await assumida(conversa, deps)) return;
    const mensagemId = await dizer(conversa, prefixo + textoResumo(rascunho, cotacao), deps);
    await banco.registrarResumo(rascunho.id, rascunho.versao, cotacao.total, mensagemId);
  } catch (e) {
    if (!(e instanceof ErroPedido) || e.message.startsWith("whatsapp_")) throw e;
    if (e.message === "entrega_regra_mudou") return reapresentarEntrega(conversa, rascunho, deps);
    await dizer(conversa, `Opa, não consegui fechar: ${e.message}`, deps);
  }
}

async function reapresentarEntrega(conversa: Conversa, r: Rascunho, deps: Deps): Promise<void> {
  const e = (r.entrega ?? {}) as Record<string, string>;
  const c = await deps.banco.cotarEntrega(conversa.lojaId, { cep: e.cep, numero: e.numero, logradouro: e.logradouro, bairro: e.bairro });
  if (!c.ok) return void (await dizer(conversa, c.mensagem, deps));
  // mesma taxa de antes: não insistir, chama uma pessoa (evita laço)
  if (c.taxa === r.taxa) return passar(conversa, "Entrega não fecha", MSG_LIMITE, deps);
  await deps.banco.salvarRascunho(conversa.id, { taxa: c.taxa, distancia: c.distancia });
  await apresentar(conversa, deps, "A taxa de entrega mudou, olha de novo.\n\n");
}

/** true = o "sim" foi tratado aqui. false = não era resposta a um resumo; segue pro modelo. */
async function confirmar(conversa: Conversa, pendentes: Mensagem[], deps: Deps): Promise<boolean> {
  const { banco } = deps;
  const agora = deps.agora ?? Date.now;
  const r = await banco.rascunhoAberto(conversa.id);
  const ultimas = await banco.historico(conversa.id, HISTORICO);
  const ultimaSaida = ultimas.filter((m) => m.direcao === "saida").at(-1);

  if (!r?.itens.length) {
    // "sim" repetido depois de fechado
    const p = await banco.ultimoPedido(conversa.id);
    if (!p || p.status !== "aguardando_pagamento" || agora() - p.criadoEm > 30 * 60_000) return false;
    // recupera o caso de o processo ter caído entre criar o pedido e cobrar: a mesma cobrança é reenviada
    const jaFeito = "Teu pedido já tá registrado, não precisa confirmar de novo 😉";
    if (!(await enviarCobranca(conversa, p.pedidoId, deps, undefined, jaFeito))) await dizer(conversa, `${jaFeito} Só falta o pagamento.`, deps);
    return true;
  }
  const respondeAoResumo =
    r.resumoVersao === r.versao && r.resumoTotal !== null && ultimaSaida?.id === r.resumoMensagemId && pendentes.every((m) => m.seq > ultimaSaida!.seq);
  if (!respondeAoResumo) return false;

  if (!(await banco.recebePagamento(conversa.lojaId))) {
    await passar(conversa, "Loja sem pagamento online configurado", "A loja ainda não tá recebendo pagamento por aqui. Já chamei alguém pra te ajudar.", deps);
    return true;
  }

  if (await assumida(conversa, deps)) return true;
  let pedido;
  try {
    pedido = await banco.criarPedido(r.id, r.versao, r.resumoTotal!, pendentes.at(-1)!.id);
  } catch (e) {
    if (!(e instanceof ErroPedido)) throw e;
    if (e.message === "whatsapp_total_mudou") await apresentar(conversa, deps, "O valor mudou desde o último resumo, confere de novo.\n\n");
    else if (e.message === "entrega_regra_mudou") await reapresentarEntrega(conversa, r, deps);
    else if (e.message === "whatsapp_rascunho_mudou" || e.message === "whatsapp_sem_confirmacao") await apresentar(conversa, deps);
    // outro código interno: vira "falha" (chama a loja), nunca texto pro cliente
    else if (e.message.startsWith("whatsapp_")) throw e;
    else await dizer(conversa, `Opa, não consegui fechar: ${e.message}`, deps);
    return true;
  }
  if (!pedido.novo) {
    if (!(await enviarCobranca(conversa, pedido.pedidoId, deps, undefined, "Teu pedido já tá registrado 😉"))) {
      await dizer(conversa, "Teu pedido já tá registrado 😉", deps);
    }
    return true;
  }
  const feito = `Fechou! Pedido registrado, ${reais(pedido.total)}. Ele vai pra cozinha assim que o pagamento for confirmado.`;
  // sem cobrança ligada, ou se ela falhar, o bot não finge que mandou o Pix: chama uma pessoa
  if (!(await enviarCobranca(conversa, pedido.pedidoId, deps, undefined, feito))) {
    await passar(conversa, "Pedido criado sem cobrança", `${feito}\nVou chamar alguém da loja pra te mandar o pagamento.`, deps);
  }
  return true;
}

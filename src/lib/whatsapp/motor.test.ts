// Conversas inteiras com modelo roteirizado e banco em memória: sem OpenAI, sem Meta, sem Supabase.
// As regras do banco (versão, total, "sim" repetido) são testadas de verdade em supabase/tests/whatsapp.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Item, Modelo } from "./llm";
import { processarConversa, type Deps } from "./motor";
import { ErroPedido, type Banco, type Mensagem, type ProdutoCardapio, type Rascunho } from "./tipos";

const BURGER: ProdutoCardapio = { id: "burger", nome: "Burger", descricao: null, categoria: null, preco: 20, disponivel: true, tamanhos: [], grupos: [], promocao: 0 };

const chamada = (name: string, args: unknown = {}): Item => ({ type: "function_call", call_id: name, name, arguments: JSON.stringify(args) });
const fala = (text: string): Item => ({ type: "message", content: [{ type: "output_text", text }] });

function montar(roteiro: Item[][] = [], opcoes: { slug?: string; cobrar?: Deps["cobrar"] } = {}) {
  let seq = 0;
  const msgs: (Mensagem & { processada: boolean })[] = [];
  let rascunho: Rascunho | null = null;
  let pedido: { pedidoId: string; status: string; criadoEm: number } | null = null;
  const estado = { estado: "bot" as "bot" | "humano", preco: 20, semUso: false, pedidos: 0 };
  const enviados: string[] = [];
  const falha = { criar: "" };
  const entradasModelo: Item[][] = [];
  const nova = (m: Partial<Mensagem>) => {
    const x = { id: `m${++seq}`, seq, direcao: "entrada" as const, tipo: "text" as const, texto: null, midiaId: null, criadoEm: 0, processada: false, ...m };
    msgs.push(x);
    return x;
  };
  const total = () => rascunho!.itens.reduce((s, i) => s + i.quantidade * estado.preco, 0) + rascunho!.taxa;
  const vazio = (): Rascunho => ({ id: "r1", versao: 1, itens: [], tipoEntrega: "retirada", entrega: null, taxa: 0, distancia: null, metodo: null, resumoVersao: null, resumoTotal: null, resumoMensagemId: null });

  const banco: Banco = {
    conversa: async () => ({ id: "c", lojaId: "L", lojaSlug: opcoes.slug ?? "loja-teste", lojaNome: "Teste", telefone: "5511999990000", nomeContato: "Maria", estado: estado.estado }),
    travar: async () => true,
    destravar: async () => {},
    pendentes: async () => msgs.filter((m) => m.direcao === "entrada" && !m.processada).map((m) => ({ ...m })),
    historico: async (_, n) => msgs.slice(-n).map((m) => ({ ...m })),
    salvarTexto: async (id, t) => void (msgs.find((m) => m.id === id)!.texto = t),
    marcarProcessadas: async (ids) => msgs.forEach((m) => ids.includes(m.id) && (m.processada = true)),
    registrarSaida: async (_, texto) => nova({ direcao: "saida", texto }).id,
    reservarUso: async () => (estado.semUso ? null : 1),
    registrarTokens: async () => {},
    passarParaHumano: async () => void (estado.estado = "humano"),
    cardapio: async (loja) => (loja === "L" ? [BURGER] : []),
    rascunhoAberto: async () => rascunho && { ...rascunho },
    salvarRascunho: async (_, m) => {
      const atual = rascunho ?? vazio();
      rascunho = { ...atual, ...m, versao: atual.versao + 1, resumoVersao: null, resumoTotal: null, resumoMensagemId: null };
      return rascunho;
    },
    ultimoPedido: async () => pedido,
    cotarEntrega: async () => ({ ok: true, taxa: 7, distancia: 2, endereco: { logradouro: "Rua A" } }),
    garantirCliente: async () => {},
    cotarPedido: async () => ({
      total: total(),
      taxa: rascunho!.taxa,
      itens: rascunho!.itens.map((i) => ({ nome: "Burger", tamanho: null, quantidade: i.quantidade, preco: estado.preco, opcoes: null, observacoes: null })),
    }),
    registrarResumo: async (_, versao, valor, mensagemId) => void Object.assign(rascunho!, { resumoVersao: versao, resumoTotal: valor, resumoMensagemId: mensagemId }),
    recebePagamento: async () => true,
    criarPedido: async (_, versao, valor) => {
      if (falha.criar) throw new ErroPedido(falha.criar);
      if (rascunho!.versao !== versao) throw new ErroPedido("whatsapp_rascunho_mudou");
      if (total() !== valor) throw new ErroPedido("whatsapp_total_mudou");
      estado.pedidos++;
      rascunho = null;
      pedido = { pedidoId: "p1", status: "aguardando_pagamento", criadoEm: 0 };
      return { pedidoId: "p1", novo: true, total: valor };
    },
  };

  const modelo: Modelo = async ({ input }) => {
    entradasModelo.push(structuredClone(input));
    const output = roteiro.shift();
    if (!output) throw new Error("roteiro acabou");
    return { status: "completed", output };
  };
  const deps: Deps = {
    banco,
    modelo,
    transcrever: async (b) => new TextDecoder().decode(b),
    baixarMidia: async (id) => ({ bytes: new TextEncoder().encode(id).buffer as ArrayBuffer, mime: id.startsWith("foto") ? "image/jpeg" : "audio/ogg" }),
    enviar: async (_, t) => void enviados.push(t),
    cobrar: opcoes.cobrar,
    dormir: async () => {},
    agora: () => 100_000,
  };

  const cliente = async (...lote: (string | Partial<Mensagem>)[]) => {
    for (const m of lote) nova(typeof m === "string" ? { texto: m } : m);
    return processarConversa("c", deps);
  };
  return { cliente, deps, falha, enviados, estado, msgs, entradasModelo, rascunho: () => rascunho };
}

const PEDIR = [[chamada("adicionar_item", { produto_id: "burger", quantidade: 2 }), chamada("definir_pagamento", { metodo: "pix" })], [chamada("resumo_pedido")]];

describe("motor do WhatsApp", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("pede, recebe o resumo do servidor e o 'sim' cria o pedido sem chamar o modelo", async () => {
    const cobrar = vi.fn(async () => ["PIX-COPIA-E-COLA"]);
    const t = montar([...PEDIR], { cobrar });
    await t.cliente("quero 2 burger no pix");
    expect(t.enviados[0]).toContain("*Total: R$ 40,00*");
    await t.cliente("sim");
    expect(t.estado.pedidos).toBe(1);
    expect(t.enviados.at(-1)).toBe("PIX-COPIA-E-COLA");
    expect(t.entradasModelo).toHaveLength(2);
    await t.cliente("sim");
    expect(t.estado.pedidos).toBe(1);
    // o "sim" repetido reenvia a mesma cobrança (quem garante uma só é o banco)
    expect(cobrar).toHaveBeenCalledTimes(2);
    expect(t.enviados.at(-2)).toContain("já tá registrado");
  });

  it("sem cobrança ligada não finge que mandou Pix: chama a loja", async () => {
    const t = montar([...PEDIR]);
    await t.cliente("2 burger pix");
    await t.cliente("pode fechar");
    expect(t.estado).toMatchObject({ pedidos: 1, estado: "humano" });
    expect(t.enviados.at(-1)).toContain("Vou chamar alguém");
  });

  it("'sim' junto com mudança no mesmo lote não fecha", async () => {
    const t = montar([...PEDIR, [fala("Boto mais uma então?")], [fala("Beleza")]]);
    await t.cliente("2 burger pix");
    await t.cliente("põe mais um burger", "sim");
    expect(t.estado.pedidos).toBe(0);
    // depois de o bot falar outra coisa, um "sim" solto já não responde ao resumo
    await t.cliente("sim");
    expect(t.estado.pedidos).toBe(0);
  });

  it("editar e pedir o resumo no mesmo turno não cria nada", async () => {
    const t = montar([...PEDIR, [chamada("adicionar_item", { produto_id: "burger" })], [chamada("resumo_pedido")]]);
    await t.cliente("2 burger pix");
    await t.cliente("sim, e mais um");
    expect(t.estado.pedidos).toBe(0);
    expect(t.enviados.at(-1)).toContain("R$ 60,00");
  });

  it("preço mudou: mostra o resumo de novo em vez de criar", async () => {
    const t = montar([...PEDIR]);
    await t.cliente("2 burger pix");
    t.estado.preco = 25;
    await t.cliente("sim");
    expect(t.estado.pedidos).toBe(0);
    expect(t.enviados.at(-1)).toContain("R$ 50,00");
  });

  it("transcreve todos os áudios pendentes, em ordem", async () => {
    const t = montar([[fala("Show")]]);
    await t.cliente({ tipo: "audio", midiaId: "quero um burger" }, { tipo: "audio", midiaId: "no pix" });
    expect(t.entradasModelo[0].at(-1)!.content).toBe("quero um burger\nno pix");
  });

  it("foto vai como imagem pro modelo e nunca confirma nem paga", async () => {
    const t = montar([...PEDIR, [fala("Recebi a foto, mas só o sistema confirma pagamento")]]);
    await t.cliente("2 burger pix");
    await t.cliente({ tipo: "image", midiaId: "foto-comprovante" });
    expect(t.estado.pedidos).toBe(0);
    const conteudo = t.entradasModelo.at(-1)!.at(-1)!.content as { type: string }[];
    expect(conteudo.map((c) => c.type)).toEqual(["input_text", "input_image"]);
  });

  it("ignora loja, telefone e preço inventados pelo modelo e produto de fora do cardápio", async () => {
    const t = montar([[chamada("adicionar_item", { produto_id: "de-outra-loja", loja_id: "X", preco: 1 }), chamada("confirmar_pedido")], [fala("ok")]]);
    await t.cliente("oi");
    expect(t.rascunho()).toBeNull();
    const saidas = t.entradasModelo[1].filter((i) => i.type === "function_call_output").map((i) => i.output);
    expect(saidas.join()).toContain("não está no cardápio");
    expect(saidas.join()).toContain("Ferramenta desconhecida");
  });

  it("não guarda número de cartão", async () => {
    const t = montar([[fala("Não manda cartão aqui")]]);
    await t.cliente("meu cartão é 4111 1111 1111 1111");
    expect(t.msgs[0].texto).toBe("meu cartão é [número de cartão removido]");
    expect(JSON.stringify(t.entradasModelo)).not.toContain("4111");
  });

  it("limite estourado chama a loja sem gastar modelo", async () => {
    const t = montar();
    t.estado.semUso = true;
    await t.cliente("oi");
    expect(t.entradasModelo).toHaveLength(0);
    expect(t.estado.estado).toBe("humano");
    await t.cliente("alô?");
    expect(t.enviados).toHaveLength(1);
  });

  it("erro do modelo chama a loja e não deixa a mensagem presa", async () => {
    const t = montar();
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    await t.cliente("oi");
    expect(t.estado.estado).toBe("humano");
    expect(t.msgs[0]).toMatchObject({ processada: true });
  });

  it("código interno do banco não vaza pro cliente", async () => {
    const t = montar([...PEDIR]);
    await t.cliente("2 burger pix");
    t.falha.criar = "whatsapp_sem_cliente";
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    await t.cliente("sim");
    expect(t.enviados.join()).not.toContain("whatsapp_");
    expect(t.estado.estado).toBe("humano");
  });

  it("turno que estoura o tempo chama a loja", async () => {
    const t = montar([[chamada("ver_cardapio")], [fala("tarde demais")]]);
    let n = 0;
    t.deps.agora = () => (n += 20_000);
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    await t.cliente("oi");
    expect(t.entradasModelo.length).toBeLessThan(2);
    expect(t.estado.estado).toBe("humano");
  });

  it("se a loja assume no meio do turno, o robô não fala", async () => {
    const t = montar([[chamada("ver_cardapio")], [fala("Opa!")]]);
    const modelo = t.deps.modelo;
    t.deps.modelo = async (p) => ((t.estado.estado = "humano"), modelo(p));
    await t.cliente("oi");
    expect(t.enviados).toHaveLength(0);
    expect(t.msgs[0]).toMatchObject({ processada: true });
  });

  it("trocar a forma de pagamento é o servidor que cobra", async () => {
    const cobrar = vi.fn(async (_: string, metodo?: string) => [`cobrança ${metodo ?? "do pedido"}`]);
    const t = montar([...PEDIR, [chamada("enviar_pagamento", { metodo: "cartao", pedido_id: "outro" })]], { cobrar });
    await t.cliente("2 burger pix");
    await t.cliente("sim");
    await t.cliente("quero no cartão");
    expect(cobrar).toHaveBeenLastCalledWith("p1", "cartao");
    expect(t.enviados.at(-1)).toBe("cobrança cartao");
  });

  it("só atende loja liberada na env (padrão loja-teste)", async () => {
    const t = montar([], { slug: "trailer-do-erivan" });
    expect(await t.cliente("oi")).toBe("ignorada");
    expect(t.enviados).toHaveLength(0);
    vi.stubEnv("WHATSAPP_LOJAS", "outra, trailer-do-erivan");
    const u = montar([[fala("Opa!")]], { slug: "trailer-do-erivan" });
    expect(await u.cliente("oi")).toBe("processada");
  });
});

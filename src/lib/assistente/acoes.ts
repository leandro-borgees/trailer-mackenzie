// O que o Assistente sabe fazer. Só servidor. TODA leitura e escrita é presa a `ctx.lojaId`
// (resolvido pelo servidor): a RLS não basta, porque super admin e admin de duas lojas passam por ela.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sincronizarDisponibilidadeIfood } from "@/lib/ifood/pausar-item";
import { salvarConfigEntrega } from "@/lib/entrega/salvar-config";
import { normalizarFaixas, validarFaixas, type FaixaEntrega } from "@/lib/entrega/faixas";
import {
  NOMES_DIAS,
  fusoDaLoja,
  lojaEstaAberta,
  normalizarHorario,
  validarHorario,
  type DiaHorario,
} from "@/lib/loja/horario";

export interface Ctx {
  supabase: SupabaseClient;
  lojaId: string;
}

/** Erro cuja mensagem pode ir pro lojista e pro modelo. */
export class ErroAcao extends Error {}

type Dados = Record<string, unknown>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reais = (n: number) => `R$ ${n.toFixed(2).replace(".", ",")}`;

function texto(v: unknown, campo: string, max = 120): string {
  if (typeof v !== "string" || !v.trim() || v.length > max) throw new ErroAcao(`${campo} inválido.`);
  return v.trim();
}
function numero(v: unknown, campo: string, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) {
    throw new ErroAcao(`${campo} inválido (de ${min} a ${max}).`);
  }
  return Math.round(v * 100) / 100;
}
function booleano(v: unknown, campo: string): boolean {
  if (typeof v !== "boolean") throw new ErroAcao(`${campo} inválido.`);
  return v;
}

async function produtoDaLoja(ctx: Ctx, id: unknown) {
  if (typeof id !== "string" || !UUID.test(id)) throw new ErroAcao("Produto não encontrado nesta loja.");
  const { data, error } = await ctx.supabase
    .from("produtos")
    .select("id, nome, descricao, categoria, preco, disponivel_hoje, ativo, rascunho, ifood_item_id, produto_tamanhos(id, nome, preco)")
    .eq("loja_id", ctx.lojaId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data || (!data.ativo && !data.rascunho)) throw new ErroAcao("Produto não encontrado nesta loja.");
  const tamanhos = ((data.produto_tamanhos ?? []) as { id: string; nome: string; preco: number }[])
    .map((t) => ({ id: t.id, nome: t.nome, preco: Number(t.preco) }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return { ...data, preco: Number(data.preco), tamanhos };
}

async function configDaLoja(ctx: Ctx) {
  const { data, error } = await ctx.supabase
    .from("loja_config")
    .select("aberto, abertura_automatica, horario_funcionamento, endereco_uf, tempo_preparo_minutos, entrega_ativa, faixas_entrega, raio_max_km, pedido_minimo_entrega, entrega_acrescimo_min")
    .eq("loja_id", ctx.lojaId)
    .single();
  if (error) throw error;
  return data;
}

export async function consultarLoja(ctx: Ctx) {
  const [cfg, produtos, promocoes] = await Promise.all([
    configDaLoja(ctx),
    ctx.supabase
      .from("produtos")
      .select("id, nome, descricao, categoria, preco, disponivel_hoje, ativo, rascunho, produto_tamanhos(id, nome, preco)")
      .eq("loja_id", ctx.lojaId)
      .or("ativo.eq.true,rascunho.eq.true")
      .order("nome"),
    ctx.supabase
      .from("promocoes")
      .select("id, nome, percentual, escopo, produto_id, categoria, inicio, fim, ativa")
      .eq("loja_id", ctx.lojaId),
  ]);
  if (produtos.error) throw produtos.error;
  if (promocoes.error) throw promocoes.error;
  return {
    loja: {
      chave_aberta: cfg.aberto,
      aberta_agora_para_o_cliente: lojaEstaAberta(cfg),
      abertura_automatica: cfg.abertura_automatica,
      horario: normalizarHorario(cfg.horario_funcionamento).map((d) => ({ ...d, nome_do_dia: NOMES_DIAS[d.dia] })),
      fuso: fusoDaLoja(cfg.endereco_uf),
      tempo_preparo_minutos: cfg.tempo_preparo_minutos,
    },
    entrega: {
      ativa: cfg.entrega_ativa,
      faixas: normalizarFaixas(cfg.faixas_entrega),
      raio_max_km: cfg.raio_max_km,
      pedido_minimo: Number(cfg.pedido_minimo_entrega ?? 0),
      minutos_a_mais_no_prazo: cfg.entrega_acrescimo_min,
    },
    produtos: (produtos.data ?? []).map((p) => ({
      id: p.id,
      nome: p.nome,
      descricao: p.descricao,
      categoria: p.categoria,
      preco: Number(p.preco),
      tamanhos: (p.produto_tamanhos ?? []).map((t) => ({ id: t.id, nome: t.nome, preco: Number(t.preco) })),
      situacao: p.rascunho ? "rascunho (cliente não vê)" : p.disponivel_hoje ? "à venda" : "pausado",
    })),
    promocoes: promocoes.data ?? [],
  };
}

// ---------------------------------------------------------------- ações na hora

/** Executa uma ação que não pede confirmação. Devolve a frase do que foi feito. */
export async function executarDireta(ctx: Ctx, tipo: string, p: Dados): Promise<string> {
  switch (tipo) {
    case "definir_disponibilidade": {
      const disponivel = booleano(p.disponivel, "disponivel");
      const produto = await produtoDaLoja(ctx, p.produto_id);
      if (produto.disponivel_hoje === disponivel) return `${produto.nome} já estava ${disponivel ? "à venda" : "pausado"}.`;
      try {
        await sincronizarDisponibilidadeIfood(ctx.lojaId, produto.id, disponivel);
      } catch (e) {
        console.error("[assistente] iFood recusou pausa/reativação", e);
        throw new ErroAcao("O iFood não aceitou a mudança. O item continua como estava.");
      }
      const { error } = await ctx.supabase.from("produtos").update({ disponivel_hoje: disponivel }).eq("loja_id", ctx.lojaId).eq("id", produto.id);
      if (error) throw error;
      return disponivel ? `${produto.nome}: voltou a vender.` : `${produto.nome}: pausado.`;
    }
    case "definir_loja_aberta": {
      const aberto = booleano(p.aberto, "aberto");
      const cfg = await configDaLoja(ctx);
      const { error } = await ctx.supabase.from("loja_config").update({ aberto }).eq("loja_id", ctx.lojaId);
      if (error) throw error;
      if (!aberto) return "Loja fechada.";
      return lojaEstaAberta({ ...cfg, aberto })
        ? "Loja aberta."
        : "Loja ligada, mas está fora do horário: o cardápio continua fechado pro cliente até o horário de abrir.";
    }
    case "definir_tempo_preparo": {
      const minutos = Math.round(numero(p.minutos, "minutos", 1, 600));
      const cfg = await configDaLoja(ctx);
      const { error } = await ctx.supabase.from("loja_config").update({ tempo_preparo_minutos: minutos }).eq("loja_id", ctx.lojaId);
      if (error) throw error;
      return `Tempo de preparo: ${cfg.tempo_preparo_minutos} min → ${minutos} min.`;
    }
    case "registrar_entrada_estoque": {
      const produto = await produtoDaLoja(ctx, p.produto_id);
      const quantidade = numero(p.quantidade, "quantidade", 0.001, 100000);
      const motivo = p.motivo == null ? "Reposição (assistente)" : texto(p.motivo, "motivo", 200);
      const { error } = await ctx.supabase.rpc("estoque_movimentar", {
        p_produto_id: produto.id,
        p_tipo: "entrada",
        p_quantidade: quantidade,
        p_motivo: motivo,
        p_chave: crypto.randomUUID(),
      });
      if (error) {
        if (error.message.toLowerCase().includes("não tem estoque") || error.message.toLowerCase().includes("nao tem estoque")) {
          throw new ErroAcao(`${produto.nome} ainda não tem o estoque ligado. Ligue em Estoque antes.`);
        }
        throw error;
      }
      return `${produto.nome}: entrada de ${quantidade} registrada.`;
    }
    case "criar_rascunho_campanha": {
      const nome = texto(p.nome, "nome");
      const tipoCampanha = texto(p.tipo, "tipo");
      const publico = texto(p.publico_alvo, "público");
      if (!["promocao", "recuperacao", "novidade", "relacionamento"].includes(tipoCampanha)) throw new ErroAcao("tipo inválido.");
      if (!["todos", "inativos_30_dias", "recorrentes", "aniversariantes"].includes(publico)) throw new ErroAcao("público inválido.");
      const { error } = await ctx.supabase.from("campanhas").insert({
        loja_id: ctx.lojaId,
        nome,
        tipo: tipoCampanha,
        publico_alvo: publico,
        mensagem: texto(p.mensagem, "mensagem", 1000),
        status: "rascunho",
      });
      if (error) throw error;
      return `Campanha "${nome}" criada em rascunho, em Marketing. Nada foi enviado.`;
    }
  }
  throw new ErroAcao("Ação desconhecida.");
}

// ---------------------------------------------------------------- ações com Confirmar

export interface Preparada {
  titulo: string;
  linhas: string[];
  /** retrato do que está no banco agora; o Confirmar recusa se tiver mudado */
  antes: string;
  aplicar: () => Promise<string>;
}

/** Valida o pedido e monta o cartão de confirmação. NÃO grava nada; só `aplicar` grava.
 * A rota de confirmar chama de novo com os mesmos params e compara `antes`. */
export async function preparar(ctx: Ctx, tipo: string, p: Dados): Promise<Preparada> {
  switch (tipo) {
    case "criar_produto":
      return prepararProdutoNovo(ctx, p);
    case "editar_produto":
      return prepararEdicaoProduto(ctx, p);
    case "duplicar_produto":
      return prepararDuplicarProduto(ctx, p);
    case "salvar_promocao":
      return prepararPromocao(ctx, p);
    case "alterar_horario":
      return prepararHorario(ctx, p);
    case "alterar_entrega":
      return prepararEntrega(ctx, p);
    case "definir_loja_aberta": {
      const { aberto } = await configDaLoja(ctx);
      if (!aberto) throw new ErroAcao("A loja já está fechada.");
      return {
        titulo: "Fechar a loja",
        linhas: ["O cardápio para de aceitar pedidos até você abrir de novo."],
        antes: JSON.stringify([aberto]),
        aplicar: () => executarDireta(ctx, tipo, { aberto: false }),
      };
    }
  }
  throw new ErroAcao("Ação desconhecida.");
}

async function prepararProdutoNovo(ctx: Ctx, p: Dados): Promise<Preparada> {
  const nome = texto(p.nome, "nome");
  const categoria = texto(p.categoria, "categoria");
  const preco = numero(p.preco, "preço", 0.01, 100000);
  const descricao = p.descricao == null ? null : texto(p.descricao, "descrição", 600);

  const { data: iguais, error } = await ctx.supabase
    .from("produtos")
    .select("nome")
    .eq("loja_id", ctx.lojaId)
    .eq("ativo", true);
  if (error) throw error;
  if ((iguais ?? []).some((x) => x.nome.trim().toLowerCase() === nome.toLowerCase())) {
    throw new ErroAcao(`Já existe um produto chamado "${nome}" nesta loja.`);
  }

  return {
    titulo: `Produto novo: ${nome}`,
    linhas: [`Preço: ${reais(preco)}`, `Categoria: ${categoria}`, ...(descricao ? [`Descrição: ${descricao}`] : []), "Entra no cardápio sem foto."],
    antes: "novo",
    aplicar: async () => {
      const { error } = await ctx.supabase.from("produtos").insert({ loja_id: ctx.lojaId, nome, categoria, preco, descricao });
      if (error) throw error;
      return `Produto criado: ${nome}, ${reais(preco)}.`;
    },
  };
}

async function prepararEdicaoProduto(ctx: Ctx, p: Dados): Promise<Preparada> {
  const produto = await produtoDaLoja(ctx, p.produto_id);
  const campos: Dados = {};
  const linhas: string[] = [];

  if (p.nome != null) {
    campos.nome = texto(p.nome, "nome");
    linhas.push(`Nome: ${produto.nome} → ${campos.nome}`);
  }
  if (p.categoria != null) {
    campos.categoria = texto(p.categoria, "categoria");
    linhas.push(`Categoria: ${produto.categoria ?? "sem categoria"} → ${campos.categoria}`);
  }
  if (p.descricao != null) {
    campos.descricao = texto(p.descricao, "descrição", 600);
    linhas.push(`Descrição: ${produto.descricao ?? "sem descrição"} → ${campos.descricao}`);
  }

  const novosTamanhos: { id: string; preco: number }[] = [];
  if (p.preco != null) {
    if (produto.tamanhos.length > 0) {
      throw new ErroAcao(`${produto.nome} tem tamanhos (${produto.tamanhos.map((t) => `${t.nome} ${reais(t.preco)}`).join(", ")}). Pergunte qual tamanho mudar e use "tamanhos".`);
    }
    campos.preco = numero(p.preco, "preço", 0.01, 100000);
    linhas.push(`Preço: ${reais(produto.preco)} → ${reais(campos.preco as number)}`);
  }
  if (p.tamanhos != null) {
    if (!Array.isArray(p.tamanhos) || p.tamanhos.length === 0) throw new ErroAcao("tamanhos inválido.");
    for (const bruto of p.tamanhos as Dados[]) {
      const atual = produto.tamanhos.find((t) => t.id === bruto?.tamanho_id);
      if (!atual) throw new ErroAcao(`Esse tamanho não é de ${produto.nome}.`);
      const preco = numero(bruto.preco, "preço", 0.01, 100000);
      novosTamanhos.push({ id: atual.id, preco });
      linhas.push(`Preço (${atual.nome}): ${reais(atual.preco)} → ${reais(preco)}`);
    }
    // o preço do produto é só o de exibição: acompanha o menor tamanho
    campos.preco = Math.min(...produto.tamanhos.map((t) => novosTamanhos.find((n) => n.id === t.id)?.preco ?? t.preco));
  }
  if (linhas.length === 0) throw new ErroAcao("Nada pra mudar: diga o que alterar no produto.");

  return {
    titulo: produto.nome,
    linhas,
    antes: JSON.stringify([produto.nome, produto.categoria, produto.descricao, produto.preco, produto.tamanhos]),
    aplicar: async () => {
      for (const t of novosTamanhos) {
        const { error } = await ctx.supabase.from("produto_tamanhos").update({ preco: t.preco }).eq("produto_id", produto.id).eq("id", t.id);
        if (error) throw error;
      }
      const { error } = await ctx.supabase.from("produtos").update(campos).eq("loja_id", ctx.lojaId).eq("id", produto.id);
      if (error) throw error;
      return `${produto.nome}: ${linhas.join(" · ")}`;
    },
  };
}

async function prepararDuplicarProduto(ctx: Ctx, p: Dados): Promise<Preparada> {
  const produto = await produtoDaLoja(ctx, p.produto_id);
  const { data: grupos, error } = await ctx.supabase
    .from("produto_grupos")
    .select("nome, minimo, maximo, ordem, produto_opcoes(nome, preco, disponivel, ordem)")
    .eq("produto_id", produto.id)
    .order("ordem");
  if (error) throw error;

  const nomeCopia = `${produto.nome} (cópia)`;
  return {
    titulo: `Duplicar produto: ${produto.nome}`,
    linhas: [
      `Cria "${nomeCopia}"`,
      produto.tamanhos.length > 0
        ? `Tamanhos: ${produto.tamanhos.map((t) => `${t.nome} ${reais(t.preco)}`).join(", ")}`
        : `Preço: ${reais(produto.preco)}`,
      ...(grupos && grupos.length > 0 ? [`${grupos.length} grupo(s) de complementos copiado(s)`] : []),
      "Entra ativo no cardápio; não leva o vínculo com o iFood.",
    ],
    antes: "novo",
    aplicar: async () => {
      const { data: novo, error } = await ctx.supabase
        .from("produtos")
        .insert({ loja_id: ctx.lojaId, nome: nomeCopia, categoria: produto.categoria, preco: produto.preco, descricao: produto.descricao })
        .select("id")
        .single();
      if (error) throw error;

      if (produto.tamanhos.length > 0) {
        const { error: erroTamanhos } = await ctx.supabase
          .from("produto_tamanhos")
          .insert(produto.tamanhos.map((t, ordem) => ({ produto_id: novo.id, nome: t.nome, preco: t.preco, ordem })));
        if (erroTamanhos) throw erroTamanhos;
      }

      for (const [ordem, g] of (grupos ?? []).entries()) {
        const { data: novoGrupo, error: erroGrupo } = await ctx.supabase
          .from("produto_grupos")
          .insert({ produto_id: novo.id, nome: g.nome, minimo: g.minimo, maximo: g.maximo, ordem })
          .select("id")
          .single();
        if (erroGrupo) throw erroGrupo;
        const opcoes = (g.produto_opcoes ?? []) as { nome: string; preco: number; disponivel: boolean; ordem: number }[];
        if (opcoes.length > 0) {
          const { error: erroOpcoes } = await ctx.supabase
            .from("produto_opcoes")
            .insert(opcoes.map((o, i) => ({ grupo_id: novoGrupo.id, nome: o.nome, preco: o.preco, disponivel: o.disponivel, ordem: i })));
          if (erroOpcoes) throw erroOpcoes;
        }
      }

      return `Produto duplicado: ${nomeCopia}.`;
    },
  };
}

async function prepararPromocao(ctx: Ctx, p: Dados): Promise<Preparada> {
  type Promo = { id: string; nome: string; percentual: number; escopo: string; produto_id: string | null; categoria: string | null; inicio: string | null; fim: string | null; ativa: boolean };
  let atual: Promo | null = null;
  if (p.promocao_id != null) {
    if (typeof p.promocao_id !== "string" || !UUID.test(p.promocao_id)) throw new ErroAcao("Promoção não encontrada nesta loja.");
    const { data, error } = await ctx.supabase
      .from("promocoes")
      .select("id, nome, percentual, escopo, produto_id, categoria, inicio, fim, ativa")
      .eq("loja_id", ctx.lojaId)
      .eq("id", p.promocao_id)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new ErroAcao("Promoção não encontrada nesta loja.");
    atual = { ...data, percentual: Number(data.percentual) } as Promo;
  }

  const data = (v: unknown, padrao: string | null): string | null => {
    if (v === undefined) return padrao;
    if (v === null || v === "") return null;
    const d = typeof v === "string" ? new Date(v) : null;
    if (!d || Number.isNaN(d.getTime())) throw new ErroAcao("Data inválida.");
    return d.toISOString();
  };

  const nome = p.nome == null && atual ? atual.nome : texto(p.nome, "nome da promoção");
  const percentual = p.percentual == null && atual ? atual.percentual : numero(p.percentual, "desconto", 1, 90);
  const escopo = p.escopo ?? atual?.escopo;
  let produtoId: string | null = null;
  let categoria: string | null = null;
  let alvo: string;
  if (escopo === "produto") {
    const produto = await produtoDaLoja(ctx, p.produto_id ?? atual?.produto_id);
    produtoId = produto.id;
    alvo = produto.nome;
  } else if (escopo === "categoria") {
    categoria = texto(p.categoria ?? atual?.categoria, "categoria");
    const { data: existe, error } = await ctx.supabase.from("produtos").select("id").eq("loja_id", ctx.lojaId).eq("categoria", categoria).limit(1);
    if (error) throw error;
    if (!existe?.length) throw new ErroAcao(`Não há produto na categoria "${categoria}" nesta loja.`);
    alvo = `categoria ${categoria}`;
  } else {
    throw new ErroAcao('escopo deve ser "produto" ou "categoria".');
  }
  const inicio = data(p.inicio, atual?.inicio ?? null);
  const fim = data(p.fim, atual?.fim ?? null);
  if (inicio && fim && new Date(fim) <= new Date(inicio)) throw new ErroAcao("O fim precisa ser depois do início.");
  const ativa = p.ativa == null ? (atual?.ativa ?? true) : booleano(p.ativa, "ativa");

  const cfg = await configDaLoja(ctx);
  const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: fusoDaLoja(cfg.endereco_uf), dateStyle: "short", timeStyle: "short" });
  const linhas = [
    `Promoção: ${nome}`,
    `Desconto: ${atual && atual.percentual !== percentual ? `${atual.percentual}% → ` : ""}${percentual}% em ${alvo}`,
    `Começa: ${inicio ? quando(inicio) : "agora"}`,
    `Termina: ${fim ? quando(fim) : "sem data pra acabar"}`,
    ativa ? "Fica ligada" : "Fica desligada",
  ];
  const linha = { nome, percentual, escopo, produto_id: produtoId, categoria, inicio, fim, ativa };

  return {
    titulo: atual ? `Alterar promoção: ${atual.nome}` : "Promoção nova",
    linhas,
    antes: atual ? JSON.stringify(atual) : "nova",
    aplicar: async () => {
      const { error } = atual
        ? await ctx.supabase.from("promocoes").update(linha).eq("loja_id", ctx.lojaId).eq("id", atual.id)
        : await ctx.supabase.from("promocoes").insert({ ...linha, loja_id: ctx.lojaId });
      if (error) throw error;
      return `Promoção "${nome}" ${atual ? "atualizada" : "criada"}: ${percentual}% em ${alvo}${ativa ? "" : " (desligada)"}.`;
    },
  };
}

async function prepararHorario(ctx: Ctx, p: Dados): Promise<Preparada> {
  const cfg = await configDaLoja(ctx);
  const atual = normalizarHorario(cfg.horario_funcionamento);
  const novo: DiaHorario[] = atual.map((d) => ({ ...d }));
  const linhas: string[] = [];
  const ver = (d: DiaHorario) => (d.ativo ? `${d.abre} às ${d.fecha}` : "fechado");

  if (p.dias != null) {
    if (!Array.isArray(p.dias)) throw new ErroAcao("dias inválido.");
    for (const bruto of p.dias as Dados[]) {
      const dia = bruto?.dia;
      if (typeof dia !== "number" || !Number.isInteger(dia) || dia < 0 || dia > 6) throw new ErroAcao("dia inválido (0 = domingo … 6 = sábado).");
      novo[dia] = {
        dia,
        ativo: bruto.ativo == null ? atual[dia].ativo : booleano(bruto.ativo, "ativo"),
        abre: bruto.abre == null ? atual[dia].abre : texto(bruto.abre, "abre", 5),
        fecha: bruto.fecha == null ? atual[dia].fecha : texto(bruto.fecha, "fecha", 5),
      };
      if (ver(novo[dia]) !== ver(atual[dia])) linhas.push(`${NOMES_DIAS[dia]}: ${ver(atual[dia])} → ${ver(novo[dia])}`);
    }
  }
  const automatica = p.abertura_automatica == null ? !!cfg.abertura_automatica : booleano(p.abertura_automatica, "abertura_automatica");
  if (automatica !== !!cfg.abertura_automatica) {
    linhas.push(automatica ? "Abrir e fechar sozinha pelo horário: ligar" : "Abrir e fechar sozinha pelo horário: desligar");
  }
  if (linhas.length === 0) throw new ErroAcao("O horário já está assim.");
  if (automatica || p.dias != null) {
    const erro = validarHorario(novo);
    if (erro) throw new ErroAcao(erro);
  }
  if (!automatica) linhas.push("Obs.: a abertura automática está desligada; o horário só aparece pro cliente, quem abre e fecha é o botão.");

  return {
    titulo: "Horário de funcionamento",
    linhas,
    antes: JSON.stringify([atual, !!cfg.abertura_automatica]),
    aplicar: async () => {
      const { error } = await ctx.supabase
        .from("loja_config")
        .update({ horario_funcionamento: novo, abertura_automatica: automatica })
        .eq("loja_id", ctx.lojaId);
      if (error) throw error;
      return `Horário atualizado: ${linhas.join(" · ")}`;
    },
  };
}

async function prepararEntrega(ctx: Ctx, p: Dados): Promise<Preparada> {
  const cfg = await configDaLoja(ctx);
  const atual = {
    ativa: !!cfg.entrega_ativa,
    faixas: normalizarFaixas(cfg.faixas_entrega),
    raioMaxKm: cfg.raio_max_km == null ? null : Number(cfg.raio_max_km),
    pedidoMinimo: Number(cfg.pedido_minimo_entrega ?? 0),
    acrescimoMin: Number(cfg.entrega_acrescimo_min ?? 20),
  };
  const novo = { ...atual };
  if (p.ativa != null) novo.ativa = booleano(p.ativa, "ativa");
  if (p.faixas != null) {
    if (!Array.isArray(p.faixas)) throw new ErroAcao("faixas inválido.");
    // o assistente fala só de km e taxa: o pedido mínimo próprio de cada faixa continua
    novo.faixas = normalizarFaixas(p.faixas).map((f) => {
      const min = atual.faixas.find((a) => a.ate_km === f.ate_km)?.pedido_minimo;
      return f.pedido_minimo === undefined && min !== undefined ? { ...f, pedido_minimo: min } : f;
    });
    if (novo.faixas.length !== p.faixas.length) throw new ErroAcao("Cada faixa precisa de ate_km maior que zero e taxa de 0 pra cima.");
    const erro = validarFaixas(novo.faixas);
    if (erro) throw new ErroAcao(erro);
  }
  if (p.raio_max_km !== undefined) novo.raioMaxKm = p.raio_max_km === null || p.raio_max_km === 0 ? null : numero(p.raio_max_km, "raio", 0.1, 200);
  if (p.pedido_minimo != null) novo.pedidoMinimo = numero(p.pedido_minimo, "pedido mínimo", 0, 10000);
  if (p.minutos_a_mais != null) novo.acrescimoMin = Math.round(numero(p.minutos_a_mais, "minutos a mais", 0, 240));
  if (novo.ativa) {
    const erro = validarFaixas(novo.faixas);
    if (erro) throw new ErroAcao(erro);
  }

  const verFaixas = (f: FaixaEntrega[]) => (f.length ? f.map((x) => `até ${x.ate_km} km ${reais(x.taxa)}`).join(", ") : "nenhuma");
  const verRaio = (r: number | null) => (r == null ? "sem limite" : `${r} km`);
  const linhas: string[] = [];
  if (novo.ativa !== atual.ativa) linhas.push(novo.ativa ? "Entrega: ligar" : "Entrega: desligar");
  if (verFaixas(novo.faixas) !== verFaixas(atual.faixas)) linhas.push(`Taxas: ${verFaixas(atual.faixas)} → ${verFaixas(novo.faixas)}`);
  if (novo.raioMaxKm !== atual.raioMaxKm) linhas.push(`Raio máximo: ${verRaio(atual.raioMaxKm)} → ${verRaio(novo.raioMaxKm)}`);
  if (novo.pedidoMinimo !== atual.pedidoMinimo) linhas.push(`Pedido mínimo: ${reais(atual.pedidoMinimo)} → ${reais(novo.pedidoMinimo)}`);
  if (novo.acrescimoMin !== atual.acrescimoMin) linhas.push(`Tempo a mais na entrega: ${atual.acrescimoMin} min → ${novo.acrescimoMin} min`);
  if (linhas.length === 0) throw new ErroAcao("A entrega já está assim.");

  return {
    titulo: "Entrega",
    linhas,
    antes: JSON.stringify(atual),
    aplicar: async () => {
      const r = await salvarConfigEntrega(ctx.supabase, ctx.lojaId, novo);
      if (!r.ok) throw new ErroAcao(r.error);
      return `Entrega atualizada: ${linhas.join(" · ")}${r.aviso ? ` ${r.aviso}` : ""}`;
    },
  };
}

// Banco de verdade (service_role, ignora RLS): TODA consulta filtra pela loja ou pela conversa. Só servidor.
// Depende da migration supabase/migrations-pendentes/2026-12-22_whatsapp_pedidos.sql, ainda não aplicada.
import { randomUUID } from "node:crypto";
import type { Indisponiveis } from "@/lib/insumos/disponibilidade";
import { cotarEntrega, type ConfigEntrega } from "@/lib/entrega/cotar";
import { lojaRecebePagamentoServico } from "./pagamento";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { LIMITE_CONVERSA_15MIN, limiteTokensMes, TRAVA_SEGUNDOS } from "./config";
import { ErroPedido, type Banco, type Mensagem, type ProdutoCardapio, type Rascunho } from "./tipos";

type Linha = Record<string, unknown>;

function ler<T>(r: { data: T; error: { message: string; code?: string } | null }): T {
  if (!r.error) return r.data;
  // P0001 = raise exception das nossas funções: texto pensado pro cliente ou código conhecido
  if (r.error.code === "P0001") throw new ErroPedido(r.error.message);
  throw new Error(r.error.message);
}

const mensagem = (m: Linha): Mensagem => ({
  id: m.id as string,
  seq: Number(m.seq),
  direcao: m.direcao as Mensagem["direcao"],
  tipo: m.tipo as Mensagem["tipo"],
  texto: m.texto as string | null,
  midiaId: m.midia_id as string | null,
  criadoEm: Date.parse(m.criado_em as string),
});

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

const rascunho = (r: Linha): Rascunho => ({
  id: r.id as string,
  versao: r.versao as number,
  itens: r.itens as Rascunho["itens"],
  tipoEntrega: r.tipo_entrega as Rascunho["tipoEntrega"],
  entrega: r.entrega as Rascunho["entrega"],
  taxa: Number(r.taxa),
  distancia: num(r.distancia),
  metodo: r.metodo as Rascunho["metodo"],
  resumoVersao: r.resumo_versao as number | null,
  resumoTotal: num(r.resumo_total),
  resumoMensagemId: r.resumo_mensagem_id as string | null,
});

/**
 * Domínio do e-mail dos clientes técnicos (o Mercado Pago exige e-mail do pagador). Tem que ser um domínio NOSSO:
 * quem controlar o domínio consegue pedir redefinição de senha dessas contas. Sem a env, não cria pedido.
 */
function emailTecnico(conversaId: string): string {
  const dominio = process.env.WHATSAPP_EMAIL_DOMINIO;
  if (!dominio) throw new Error("WHATSAPP_EMAIL_DOMINIO não configurado.");
  return `wa-${conversaId}@${dominio}`;
}

export function criarBancoSupabase(): Banco {
  const db = createServiceRoleClient();

  const lojaDaConversa = async (conversaId: string) =>
    ler(await db.from("whatsapp_conversas").select("loja_id").eq("id", conversaId).single())!.loja_id as string;

  const aberto = async (conversaId: string) => {
    const r = ler(await db.from("whatsapp_rascunhos").select("*").eq("conversa_id", conversaId).eq("status", "aberto").maybeSingle());
    return r ? rascunho(r) : null;
  };

  return {
    async conversa(id) {
      const c = ler(await db.from("whatsapp_conversas").select("id, loja_id, telefone, nome_contato, estado, lojas!inner(slug, nome, ativa)").eq("id", id).maybeSingle()) as Linha | null;
      const loja = c?.lojas as { slug: string; nome: string; ativa: boolean } | undefined;
      if (!c || !loja?.ativa) return null;
      return {
        id,
        lojaId: c.loja_id as string,
        lojaSlug: loja.slug,
        lojaNome: loja.nome,
        telefone: c.telefone as string,
        nomeContato: c.nome_contato as string | null,
        estado: c.estado as "bot" | "humano",
      };
    },
    async travar(id, token) {
      return ler(await db.rpc("whatsapp_travar", { p_conversa_id: id, p_token: token, p_segundos: TRAVA_SEGUNDOS })) === true;
    },
    async destravar(id, token) {
      ler(await db.rpc("whatsapp_destravar", { p_conversa_id: id, p_token: token }));
    },
    async pendentes(id) {
      const r = ler(await db.from("whatsapp_mensagens").select("*").eq("conversa_id", id).eq("direcao", "entrada").is("processada_em", null).order("seq").limit(30));
      return (r ?? []).map(mensagem);
    },
    async historico(id, limite) {
      const r = ler(await db.from("whatsapp_mensagens").select("*").eq("conversa_id", id).order("seq", { ascending: false }).limit(limite));
      return (r ?? []).map(mensagem).reverse();
    },
    async salvarTexto(id, texto) {
      ler(await db.from("whatsapp_mensagens").update({ texto: texto.slice(0, 4000) }).eq("id", id));
    },
    async marcarProcessadas(ids) {
      ler(await db.from("whatsapp_mensagens").update({ processada_em: new Date().toISOString() }).in("id", ids));
    },
    async registrarSaida(conversaId, texto) {
      const loja_id = await lojaDaConversa(conversaId);
      return ler(await db.from("whatsapp_mensagens").insert({ loja_id, conversa_id: conversaId, direcao: "saida", texto: texto.slice(0, 4000) }).select("id").single())!.id as string;
    },
    async reservarUso(conversaId, tipo) {
      const r = ler(await db.rpc("whatsapp_reservar_uso", { p_conversa_id: conversaId, p_tipo: tipo, p_limite_conversa: LIMITE_CONVERSA_15MIN, p_limite_tokens_mes: limiteTokensMes() }));
      return r === null ? null : Number(r);
    },
    async registrarTokens(id, entrada, saida) {
      ler(await db.from("whatsapp_uso").update({ tokens_entrada: entrada, tokens_saida: saida }).eq("id", id));
    },
    async passarParaHumano(id, motivo) {
      ler(await db.from("whatsapp_conversas").update({ estado: "humano", motivo_humano: motivo.slice(0, 200) }).eq("id", id));
    },

    async cardapio(lojaId) {
      const [produtos, promocoes, falta] = await Promise.all([
        db
          .from("produtos")
          .select("id, nome, descricao, categoria, preco, disponivel_hoje, produto_tamanhos(id, nome, preco, ordem), produto_grupos(id, nome, minimo, maximo, ordem, produto_opcoes(id, nome, preco, disponivel, ordem))")
          .eq("loja_id", lojaId)
          .eq("ativo", true)
          .order("nome"),
        db.from("promocoes").select("percentual, escopo, produto_id, categoria, inicio, fim").eq("loja_id", lojaId).eq("ativa", true),
        db.rpc("insumos_indisponiveis", { p_loja_id: lojaId }),
      ]);
      const agora = Date.now();
      const vigentes = (ler(promocoes) ?? []).filter((p) => (!p.inicio || Date.parse(p.inicio) <= agora) && (!p.fim || Date.parse(p.fim) > agora));
      const fora = (ler(falta) ?? { produtos: [], tamanhos: [], opcoes: [] }) as Indisponiveis;
      const porOrdem = <T extends { ordem: number }>(l: T[]) => [...l].sort((a, b) => a.ordem - b.ordem);
      return (ler(produtos) ?? []).map(
        (p): ProdutoCardapio => ({
          id: p.id,
          nome: p.nome,
          descricao: p.descricao,
          categoria: p.categoria,
          preco: Number(p.preco),
          disponivel: p.disponivel_hoje && !fora.produtos.includes(p.id),
          tamanhos: porOrdem(p.produto_tamanhos).filter((t) => !fora.tamanhos.includes(t.id)).map((t) => ({ id: t.id, nome: t.nome, preco: Number(t.preco) })),
          grupos: porOrdem(p.produto_grupos).map((g) => ({
            id: g.id,
            nome: g.nome,
            minimo: g.minimo,
            maximo: g.maximo,
            opcoes: porOrdem(g.produto_opcoes).map((o) => ({ id: o.id, nome: o.nome, preco: Number(o.preco), disponivel: o.disponivel && !fora.opcoes.includes(o.id) })),
          })),
          promocao: Math.max(0, ...vigentes.filter((v) => (v.escopo === "produto" ? v.produto_id === p.id : v.categoria === p.categoria)).map((v) => Number(v.percentual))),
        }),
      );
    },
    rascunhoAberto: aberto,
    async salvarRascunho(conversaId, m) {
      const colunas = {
        ...(m.itens !== undefined && { itens: m.itens }),
        ...(m.tipoEntrega !== undefined && { tipo_entrega: m.tipoEntrega }),
        ...(m.entrega !== undefined && { entrega: m.entrega }),
        ...(m.taxa !== undefined && { taxa: m.taxa }),
        ...(m.distancia !== undefined && { distancia: m.distancia }),
        ...(m.metodo !== undefined && { metodo: m.metodo }),
      };
      const atual = await aberto(conversaId);
      const r = atual
        ? await db.from("whatsapp_rascunhos").update(colunas).eq("id", atual.id).eq("status", "aberto").select("*").single()
        : await db.from("whatsapp_rascunhos").insert({ loja_id: await lojaDaConversa(conversaId), conversa_id: conversaId, ...colunas }).select("*").single();
      return rascunho(ler(r)!);
    },
    async ultimoPedido(conversaId) {
      const r = ler(
        await db.from("whatsapp_rascunhos").select("pedido_id, usado_em, pedidos(status)").eq("conversa_id", conversaId).eq("status", "usado").order("usado_em", { ascending: false }).limit(1).maybeSingle(),
      ) as Linha | null;
      const pedido = r?.pedidos as { status: string } | undefined;
      return r && pedido ? { pedidoId: r.pedido_id as string, status: pedido.status, criadoEm: Date.parse(r.usado_em as string) } : null;
    },
    async cotarEntrega(lojaId, endereco) {
      const cfg = ler(
        await db.from("loja_config").select("entrega_ativa, entrega_modo, loja_lat, loja_lng, raio_max_km, faixas_entrega, zonas_entrega, pedido_minimo_entrega, entrega_acrescimo_min").eq("loja_id", lojaId).maybeSingle(),
      ) as ConfigEntrega | null;
      if (!cfg || cfg.entrega_modo !== "propria") return { ok: false, mensagem: "A loja não faz entrega no momento." };
      const c = await cotarEntrega(
        { ...cfg, raio_max_km: num(cfg.raio_max_km), pedido_minimo_entrega: Number(cfg.pedido_minimo_entrega) },
        endereco,
      );
      if (!c.ok) return { ok: false, mensagem: c.mensagem };
      const e = c.endereco;
      return {
        ok: true,
        taxa: c.taxa,
        distancia: c.distancia_km,
        endereco: { cep: e.cep, logradouro: e.logradouro, bairro: e.bairro, cidade: e.cidade, uf: e.uf, lat: e.lat, lng: e.lng, precisao: e.precisao },
      };
    },
    async garantirCliente(conversaId) {
      const c = ler(await db.from("whatsapp_conversas").select("cliente_id, nome_contato").eq("id", conversaId).single())!;
      if (c.cliente_id) return;
      const email = emailTecnico(conversaId);
      const [nome, ...resto] = (c.nome_contato || "Cliente").trim().split(/\s+/);
      // sem senha utilizável e com "celular" que nenhum telefone real tem (perfis.celular é único)
      const criado = await db.auth.admin.createUser({
        email,
        email_confirm: true,
        password: `${randomUUID()}${randomUUID()}`,
        user_metadata: { nome, sobrenome: resto.join(" ") || "(WhatsApp)", celular: `whatsapp-000000000000000000-${conversaId}` },
      });
      let id = criado.data.user?.id;
      if (!id) {
        // já criado numa tentativa que caiu antes de gravar na conversa: o link mágico devolve o usuário do e-mail
        const link = await db.auth.admin.generateLink({ type: "magiclink", email });
        if (link.error || !link.data.user) throw new Error(criado.error?.message ?? "não criou o cliente");
        id = link.data.user.id;
      }
      ler(await db.from("whatsapp_conversas").update({ cliente_id: id }).eq("id", conversaId).is("cliente_id", null));
    },
    async cotarPedido(rascunhoId) {
      const c = ler(await db.rpc("whatsapp_cotar", { p_rascunho_id: rascunhoId })) as Linha;
      return {
        total: Number(c.total),
        taxa: Number(c.taxa),
        itens: (c.itens as Linha[]).map((i) => ({
          nome: i.nome as string,
          tamanho: i.tamanho as string | null,
          quantidade: Number(i.quantidade),
          preco: Number(i.preco),
          opcoes: i.opcoes as { nome: string; quantidade: number }[] | null,
          observacoes: i.observacoes as string | null,
        })),
      };
    },
    async registrarResumo(rascunhoId, versao, total, mensagemId) {
      ler(await db.from("whatsapp_rascunhos").update({ resumo_versao: versao, resumo_total: total, resumo_mensagem_id: mensagemId }).eq("id", rascunhoId).eq("versao", versao).eq("status", "aberto"));
    },
    recebePagamento: lojaRecebePagamentoServico,
    async criarPedido(rascunhoId, versao, total, mensagemId) {
      const r = ler(await db.rpc("whatsapp_criar_pedido", { p_rascunho_id: rascunhoId, p_versao: versao, p_total: total, p_mensagem_id: mensagemId })) as Linha;
      return { pedidoId: r.pedido_id as string, novo: r.novo as boolean, total: Number(r.total) };
    },
  };
}

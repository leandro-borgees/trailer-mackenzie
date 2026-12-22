import { after, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { conexaoDoPedido, ErroConexao } from "@/lib/integracoes/conexoes";
import { MENSAGEM_MODULO_INDISPONIVEL, moduloIfoodAtivo } from "@/lib/ifood/modulos";
import { pollExtraDepoisDeAcao } from "@/lib/ifood/eventos";
import { ErroIfood } from "@/lib/ifood/config";
import { registrarFalha } from "@/lib/saude/registrar";
import { registrarOperacaoShipping } from "@/lib/ifood/shipping-log";
import { contaDaEntrega, entradaDoPedidoExterno, lerPedidoParaEntrega, podeChamarEntregador } from "@/lib/ifood/shipping-pedido";
import { montarPedidoExterno, traduzirErroShipping } from "@/lib/ifood/shipping-corpo";
import { gravarPlataforma } from "@/lib/ifood/shipping-plataforma";
import { podeSolicitarNaPlataforma } from "@/lib/ifood/shipping-plataforma-regras";
import {
  aceitarMudancaEndereco,
  cancelarEntregaIfood,
  cancelarSolicitacaoNaPlataforma,
  cotarPedidoNaPlataforma,
  solicitarEntregadorNaPlataforma,
  confirmarEnderecoEntrega,
  cotarEntregaIfood,
  motivosCancelamentoEntrega,
  negarMudancaEndereco,
  nivelConfiancaEntrega,
  rastrearEntregaIfood,
  registrarPedidoExterno,
} from "@/lib/ifood/shipping";

const ACOES = ["cotar", "registrar", "motivos", "cancelar", "endereco", "atualizar", "cotarPlataforma", "solicitarPlataforma", "cancelarPlataforma"] as const;
type Acao = (typeof ACOES)[number];

/** Entregador do iFood para pedido do SITE (Shipping, Sob Demanda). Tudo parte do servidor: o navegador só diz o pedido e a ação;
 * conta, endereço, itens e telefone vêm do banco. */
export async function POST(request: Request) {
  if (!moduloIfoodAtivo("shipping")) return NextResponse.json({ error: MENSAGEM_MODULO_INDISPONIVEL }, { status: 403 });
  const corpo = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const acao = corpo.acao as Acao;
  if (typeof corpo.pedidoId !== "string" || !ACOES.includes(acao)) return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const pedido = await lerPedidoParaEntrega(supabase, corpo.pedidoId);
  if (!pedido) return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
  const { data: ehAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: pedido.loja_id });
  if (!ehAdmin) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });

  const inicio = Date.now();
  const resposta = await (async () => {
  try {
    const naPlataforma = acao === "cotarPlataforma" || acao === "solicitarPlataforma" || acao === "cancelarPlataforma";
    // pedido do iFood: a conta é a gravada NO PEDIDO (nunca "a da loja"); pedido do site: a gravada na entrega ou a escolhida
    const conta = naPlataforma ? await conexaoDoPedido(pedido) : await contaDaEntrega(pedido, typeof corpo.conexaoId === "string" ? corpo.conexaoId : undefined);
    if (conta.status !== "conectada" || !conta.merchant_id) return NextResponse.json({ error: "A conta do iFood está desconectada. Reconecte em Integrações." }, { status: 409 });
    const merchantId = conta.merchant_id as string;
    const sr = createServiceRoleClient();

    if (naPlataforma) {
      const orderId = pedido.origem_pedido_id as string;
      const atual = pedido.entrega_dados?.ifood_plataforma;
      if (acao === "cotarPlataforma") {
        const motivo = podeSolicitarNaPlataforma(pedido);
        if (motivo) return NextResponse.json({ error: motivo }, { status: 409 });
        return NextResponse.json({ cotacao: await cotarPedidoNaPlataforma(conta.id, orderId), conexaoId: conta.id });
      }
      if (acao === "solicitarPlataforma") {
        const motivo = podeSolicitarNaPlataforma(pedido);
        if (motivo) return NextResponse.json({ error: motivo }, { status: 409 });
        if (typeof corpo.valorFrete !== "number") return NextResponse.json({ error: "Cotação inválida." }, { status: 400 });
        // o valor do frete NUNCA vem do navegador: cota de novo; se mudou, pede nova confirmação
        const nova = await cotarPedidoNaPlataforma(conta.id, orderId);
        if (Math.abs(nova.valorFrete - corpo.valorFrete) > 0.005) {
          return NextResponse.json({ error: "O valor do frete mudou. Confira e confirme de novo.", cotacao: nova, conexaoId: conta.id }, { status: 409 });
        }
        await gravarPlataforma(pedido.loja_id, pedido.id, { estado: "solicitando", conexaoId: conta.id, quoteId: nova.quoteId, valorFrete: nova.valorFrete, erro: undefined });
        try {
          await solicitarEntregadorNaPlataforma(conta.id, orderId, nova.quoteId);
        } catch (e) {
          const t = traduzirErroShipping(e, "o pedido de entrega");
          await gravarPlataforma(pedido.loja_id, pedido.id, { estado: "falhou", erro: (t?.mensagem ?? "Falha ao pedir o entregador.").slice(0, 300) });
          throw e;
        }
        await gravarPlataforma(pedido.loja_id, pedido.id, { estado: "solicitada" });
        after(() => pollExtraDepoisDeAcao(conta.id));
        return NextResponse.json({ ok: true });
      }
      // cancelarPlataforma
      if (!atual?.estado || !["solicitada", "cancelamento_recusado"].includes(atual.estado)) return NextResponse.json({ error: "Não há solicitação de entregador que possa ser cancelada." }, { status: 409 });
      await cancelarSolicitacaoNaPlataforma(conta.id, orderId, atual.atualizado_em ?? atual.quoteId ?? "1");
      await gravarPlataforma(pedido.loja_id, pedido.id, { estado: "cancelando" });
      after(() => pollExtraDepoisDeAcao(conta.id));
      return NextResponse.json({ ok: true });
    }

    const shipId = pedido.entrega_dados?.ifood?.id;
    const semEntrega = () => NextResponse.json({ error: "Este pedido ainda não tem entregador do iFood." }, { status: 409 });

    if (acao === "cotar") {
      const motivo = podeChamarEntregador(pedido);
      if (motivo) return NextResponse.json({ error: motivo }, { status: 409 });
      const e = pedido.endereco_entrega;
      if (!e || typeof e.lat !== "number" || typeof e.lng !== "number") return NextResponse.json({ error: "O endereço do pedido não tem localização." }, { status: 422 });
      const cotacao = await cotarEntregaIfood(conta.id, merchantId, e.lat, e.lng);
      return NextResponse.json({ cotacao, conexaoId: conta.id });
    }

    if (acao === "registrar") {
      const motivo = podeChamarEntregador(pedido);
      if (motivo) return NextResponse.json({ error: motivo }, { status: 409 });
      if (typeof corpo.valorFrete !== "number") return NextResponse.json({ error: "Cotação inválida." }, { status: 400 });
      // O valor do frete NUNCA vem do navegador: cota de novo aqui. Se mudou desde a tela, pede nova confirmação.
      const e0 = pedido.endereco_entrega;
      if (!e0 || typeof e0.lat !== "number" || typeof e0.lng !== "number") return NextResponse.json({ error: "O endereço do pedido não tem localização." }, { status: 422 });
      const nova = await cotarEntregaIfood(conta.id, merchantId, e0.lat, e0.lng);
      if (Math.abs(nova.valorFrete - corpo.valorFrete) > 0.005) {
        return NextResponse.json({ error: "O valor do frete mudou. Confira e confirme de novo.", cotacao: nova, conexaoId: conta.id }, { status: 409 });
      }
      corpo.quoteId = nova.quoteId;
      // monta e valida ANTES de reservar: dado ruim volta como mensagem, sem reservar nem chamar o iFood
      const entrada = await entradaDoPedidoExterno(pedido, nova.quoteId);
      let pedidoIfood;
      try {
        pedidoIfood = montarPedidoExterno(entrada);
      } catch (e) {
        return NextResponse.json({ error: e instanceof Error ? e.message : "Dados do pedido inválidos." }, { status: 422 });
      }
      const { data: reservou, error: erroReserva } = await sr.rpc("entrega_ifood_iniciar", {
        p_loja_id: pedido.loja_id,
        p_pedido_id: pedido.id,
        p_dados: { conexaoId: conta.id, quoteId: nova.quoteId, valorFrete: nova.valorFrete },
      });
      if (erroReserva) throw erroReserva;
      if (!reservou) return NextResponse.json({ error: "Já existe um entregador sendo chamado para este pedido." }, { status: 409 });
      try {
        const criado = await registrarPedidoExterno(conta.id, merchantId, pedidoIfood, `${pedido.id}:${nova.quoteId}`);
        await sr.rpc("entrega_ifood_mesclar", { p_loja_id: pedido.loja_id, p_pedido_id: pedido.id, p_dados: { id: criado.id, trackingUrl: criado.trackingUrl, estado: "procurando" } });
        after(() => pollExtraDepoisDeAcao(conta.id));
        return NextResponse.json({ ok: true });
      } catch (e) {
        const t = traduzirErroShipping(e, "o pedido de entrega");
        await sr.rpc("entrega_ifood_mesclar", { p_loja_id: pedido.loja_id, p_pedido_id: pedido.id, p_dados: { estado: "falhou", erro: (t?.mensagem ?? "Falha ao chamar o entregador.").slice(0, 300) } });
        throw e;
      }
    }

    if (!shipId) return semEntrega();

    if (acao === "motivos") return NextResponse.json({ motivos: await motivosCancelamentoEntrega(conta.id, shipId) });

    if (acao === "cancelar") {
      const codigo = Number(corpo.codigo);
      if (!Number.isInteger(codigo)) return NextResponse.json({ error: "Escolha o motivo do cancelamento." }, { status: 400 });
      // o motivo tem que estar na lista que o iFood deu para ESTE pedido (nunca confiar no que veio do navegador)
      const validos = await motivosCancelamentoEntrega(conta.id, shipId);
      const escolhido = validos.find((m) => m.codigo === String(codigo));
      if (!escolhido) return NextResponse.json({ error: "Este pedido não pode mais ser cancelado no iFood (ou o motivo não vale)." }, { status: 409 });
      await cancelarEntregaIfood(conta.id, shipId, codigo, escolhido.descricao);
      await sr.rpc("entrega_ifood_mesclar", { p_loja_id: pedido.loja_id, p_pedido_id: pedido.id, p_dados: { estado: "cancelando" } });
      after(() => pollExtraDepoisDeAcao(conta.id));
      return NextResponse.json({ ok: true });
    }

    if (acao === "endereco") {
      const op = corpo.op;
      const versao = pedido.entrega_dados?.ifood?.enderecoPedidoEm ?? "sem-versao";
      if (op === "aceitar") await aceitarMudancaEndereco(conta.id, shipId, versao);
      else if (op === "negar") await negarMudancaEndereco(conta.id, shipId, versao);
      else if (op === "confirmar") await confirmarEnderecoEntrega(conta.id, shipId);
      else return NextResponse.json({ error: "Operação inválida." }, { status: 400 });
      after(() => pollExtraDepoisDeAcao(conta.id));
      return NextResponse.json({ ok: true });
    }

    // atualizar: localização do entregador e nível de confiança (consulta, não muda nada no iFood)
    const [rastro, confianca] = await Promise.all([rastrearEntregaIfood(conta.id, shipId), nivelConfiancaEntrega(conta.id, shipId)]);
    const dados: Record<string, unknown> = { confianca };
    if (rastro && rastro.latitude !== null && rastro.longitude !== null) dados.localizacao = { lat: rastro.latitude, lng: rastro.longitude, previstoEm: rastro.entregaPrevistaEm };
    await sr.rpc("entrega_ifood_mesclar", { p_loja_id: pedido.loja_id, p_pedido_id: pedido.id, p_dados: dados });
    return NextResponse.json({ ok: true, localizacao: dados.localizacao ?? null, confianca });
  } catch (e) {
    if (e instanceof ErroConexao) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof ErroIfood && e.statusOrigem === undefined) return NextResponse.json({ error: e.message }, { status: e.status });
    const t = traduzirErroShipping(e, "o pedido de entrega");
    // alerta só do que é nosso ou do iFood fora do ar (5xx/rede); recusa por dado do pedido (4xx) é problema do pedido, não da integração
    const origem = e instanceof ErroIfood ? (e.statusOrigem ?? 0) : 0;
    if (!(origem >= 400 && origem < 500)) await registrarFalha({ tipo: "ifood_shipping", lojaId: pedido.loja_id, mensagem: `${acao}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300), detalhe: { acao, pedidoId: pedido.id } });
    if (t) return NextResponse.json({ error: t.mensagem }, { status: t.status });
    console.error("[ifood] shipping falhou", acao, e);
    return NextResponse.json({ error: "Não foi possível falar com o iFood agora. Tente de novo." }, { status: 500 });
  }
  })();
  // log estruturado de TODA operação (sucesso ou falha): orderId, entrega, status, duração
  const status = resposta.status;
  const erro = status >= 400 ? ((await resposta.clone().json().catch(() => ({}))) as { error?: string }).error : null;
  await registrarOperacaoShipping({ lojaId: pedido.loja_id, pedidoId: pedido.id, shipId: pedido.entrega_dados?.ifood?.id ?? pedido.origem_pedido_id ?? null, operacao: acao, statusHttp: status, duracaoMs: Date.now() - inicio, erro });
  return resposta;
}

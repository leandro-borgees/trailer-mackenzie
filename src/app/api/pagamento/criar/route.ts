import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { criarCobranca, gatewayAtivo } from "@/lib/pagamento/gateway";
import { getConfiguracaoPagamentoSecreta, lojaRecebePagamento } from "@/lib/pagamento/configuracao";
import { obterOuCriarClienteMercadoPago, salvarCartaoMercadoPago } from "@/lib/pagamento/mercadopago-clientes";
import { ErroPagamento } from "@/lib/pagamento/tipos";
import { celularValido } from "@/lib/validacao";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { cotarEntrega, lerConfigEntrega } from "@/lib/entrega/cotar";
import { registrarFalha } from "@/lib/saude/registrar";
import { taxaMudou } from "@/lib/entrega/margem";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MetodoPagamento } from "@/lib/pagamento/tipos";

/** Melhor esforço, nunca bloqueia a resposta do pagamento: garante que o
 * cliente tem um customer no Mercado Pago (da conta DESSA loja) e associa a
 * ele o cartão recém usado, pra oferecer "pagar com cartão salvo" da próxima
 * vez. Reaproveita o mesmo token que já pagou o pedido — é exatamente pra
 * isso que a API de cartões do Mercado Pago existe (token "utilizado pelo
 * cliente no pagamento"). Se qualquer parte falhar, só não salva dessa vez. */
async function garantirCartaoSalvoMercadoPago(
  supabase: SupabaseClient,
  userId: string,
  lojaId: string,
  email: string,
  cpf: string,
  cardToken: string,
) {
  const secreta = await getConfiguracaoPagamentoSecreta(lojaId);
  if (!secreta.mercadoPagoAccessToken) return;

  const { data: existente } = await supabase
    .from("perfis_mercadopago_clientes")
    .select("mercadopago_customer_id")
    .eq("perfil_id", userId)
    .eq("loja_id", lojaId)
    .maybeSingle();
  let customerId = existente?.mercadopago_customer_id ?? null;

  if (!customerId) {
    // CPF fica registrado só do lado do Mercado Pago, junto do customer —
    // continuamos sem guardar CPF na nossa própria tabela (decisão de
    // produto já tomada). É o que permite pagamentos futuros com cartão
    // salvo funcionarem mesmo quando o Brick não pede o CPF de novo.
    customerId = await obterOuCriarClienteMercadoPago(secreta.mercadoPagoAccessToken, email, cpf);
    if (!customerId) return;
    await supabase.rpc("definir_mercadopago_customer_id", { p_loja_id: lojaId, p_customer_id: customerId });
  }

  await salvarCartaoMercadoPago(secreta.mercadoPagoAccessToken, customerId, cardToken);
}

interface ItemPedidoInput {
  produto_id: string;
  tamanho_id?: string | null;
  quantidade: number;
  observacoes?: string | null;
  opcoes?: { opcao_id: string; quantidade?: number }[];
}

// Endereço digitado pelo cliente. A distância e a taxa NÃO vêm daqui: são recalculadas no servidor.
interface EntregaInput {
  cep: string;
  numero: string;
  logradouro?: string;
  bairro?: string;
  complemento?: string;
  referencia?: string;
  // taxa que o cliente viu na tela: só serve pra comparar e pedir confirmação se a regra mudou
  taxaVista?: number;
}

const respostaRegraMudou = (taxa: number) =>
  NextResponse.json({ codigo: "entrega_regra_mudou", taxa, error: "O valor da entrega mudou. Confira o novo total antes de pagar." }, { status: 409 });

interface CorpoRequisicao {
  lojaId: string;
  itens: ItemPedidoInput[];
  entrega?: EntregaInput | null;
  metodo: MetodoPagamento;
  cpf: string;
  cartao?: { criptografado: string; parcelas: number; bandeira?: string };
}

const limpar = (s: string | undefined, max: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Melhor esforço: cobrança que não vai acontecer solta a reserva de estoque sem esperar os 20 min. */
async function liberarReservaEstoque(pedidoId: string) {
  try {
    await createServiceRoleClient().rpc("estoque_liberar_reserva", { p_pedido_id: pedidoId });
  } catch (e) {
    console.error("liberar reserva de estoque:", e);
  }
}

function cpfValido(cpf: string): boolean {
  return cpf.replace(/\D/g, "").length === 11;
}

/** Melhor esforço: guarda o endereço usado na entrega (sem duplicar o mesmo CEP + número). */
async function salvarEndereco(supabase: SupabaseClient, userId: string, e: Record<string, unknown>) {
  const { data: existente } = await supabase
    .from("enderecos_cliente")
    .select("id")
    .eq("cliente_id", userId)
    .eq("cep", e.cep as string)
    .eq("numero", e.numero as string)
    .maybeSingle();
  if (existente) return;
  await supabase.from("enderecos_cliente").insert({
    cliente_id: userId,
    cep: e.cep,
    logradouro: e.logradouro,
    numero: e.numero,
    complemento: e.complemento,
    bairro: e.bairro,
    cidade: e.cidade,
    uf: e.uf,
    referencia: e.referencia,
  });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const corpo = (await request.json().catch(() => null)) as CorpoRequisicao | null;
  if (!corpo?.lojaId) {
    return NextResponse.json({ error: "Loja não informada." }, { status: 400 });
  }
  if (!Array.isArray(corpo.itens) || corpo.itens.length === 0) {
    return NextResponse.json({ error: "Carrinho vazio ou inválido." }, { status: 400 });
  }
  if (!["pix", "debito", "credito"].includes(corpo.metodo)) {
    return NextResponse.json({ error: "Método de pagamento inválido." }, { status: 400 });
  }
  if (corpo.cartao?.bandeira !== undefined && !/^[a-z0-9_]{2,30}$/.test(corpo.cartao.bandeira)) {
    return NextResponse.json({ error: "Bandeira do cartão inválida." }, { status: 400 });
  }
  if (corpo.metodo !== "pix" && !corpo.cartao?.criptografado) {
    return NextResponse.json({ error: "Dados do cartão ausentes." }, { status: 400 });
  }

  const { data: loja, error: erroLoja } = await supabase
    .from("lojas")
    .select("id, nome")
    .eq("id", corpo.lojaId)
    .eq("ativa", true)
    .maybeSingle();
  if (erroLoja || !loja) return NextResponse.json({ error: "Loja inválida ou inativa." }, { status: 400 });

  // antes de criar o pedido: sem pagamento configurado ele ficaria preso em "aguardando_pagamento"
  if (!(await lojaRecebePagamento(loja.id))) {
    return NextResponse.json({ error: "Esta loja ainda não está recebendo pagamentos pelo site." }, { status: 409 });
  }

  const gateway = await gatewayAtivo(loja.id);

  // o PagBank sempre pede CPF no nosso próprio formulário, então continua
  // obrigatório. Já um pagamento com cartão salvo no Mercado Pago pode
  // chegar sem CPF (o Brick não pede de novo) — nesse caso confiamos no CPF
  // que já ficou registrado no customer lá na primeira vez.
  const cpfLimpo = corpo.cpf.replace(/\D/g, "");
  const cpfObrigatorio = gateway !== "mercado_pago" || cpfLimpo.length > 0;
  if (cpfObrigatorio && !cpfValido(corpo.cpf)) {
    return NextResponse.json({ error: "CPF inválido." }, { status: 400 });
  }

  const { data: perfil, error: erroPerfil } = await supabase
    .from("perfis")
    .select("nome, sobrenome, celular")
    .eq("id", user.id)
    .maybeSingle();
  if (erroPerfil || !perfil) return NextResponse.json({ error: "Perfil não encontrado." }, { status: 400 });
  if (!celularValido(perfil.celular)) {
    return NextResponse.json({ error: "Celular cadastrado é inválido — atualize o perfil." }, { status: 400 });
  }

  const itensRpc = corpo.itens.map((i) => ({
    produto_id: i.produto_id,
    tamanho_id: i.tamanho_id ?? null,
    quantidade: i.quantidade,
    observacoes: i.observacoes?.trim() || null,
    // só id e quantidade: nome e preço do complemento vêm do banco, nunca do client.
    opcoes: Array.isArray(i.opcoes) ? i.opcoes.map((o) => ({ opcao_id: o.opcao_id, quantidade: o.quantidade ?? 1 })) : [],
  }));

  // ---- retirada (fluxo de sempre) ou entrega ----
  let pedidoId: string | null = null;
  let erroPedido: { message: string } | null = null;
  let taxaEntregaCentavos = 0;
  let enderecoEntrega: Record<string, unknown> | null = null;

  if (corpo.entrega) {
    const cfg = await lerConfigEntrega(loja.id);
    if (!cfg) return NextResponse.json({ error: "Não foi possível ler a configuração de entrega da loja." }, { status: 500 });
    if (cfg.entrega_modo !== "propria") {
      return NextResponse.json({ error: "Esta loja ainda não aceita esse tipo de entrega." }, { status: 400 });
    }
    const entrada = {
      cep: limpar(corpo.entrega.cep, 9),
      numero: limpar(corpo.entrega.numero, 12),
      logradouro: limpar(corpo.entrega.logradouro, 120),
      bairro: limpar(corpo.entrega.bairro, 80),
    };
    if (!entrada.numero) return NextResponse.json({ error: "Informe o número do endereço." }, { status: 400 });

    // a taxa e a distância nascem AQUI, do endereço e da configuração da loja — nunca do client
    const cotacao = await cotarEntrega(cfg, entrada);
    if (!cotacao.ok) return NextResponse.json({ error: cotacao.mensagem }, { status: 422 });
    // antes de criar o pedido: nada é cobrado por um total que o cliente não viu
    if (taxaMudou(corpo.entrega.taxaVista, cotacao.taxa)) return respostaRegraMudou(cotacao.taxa);

    const e = cotacao.endereco;
    enderecoEntrega = {
      cep: e.cep,
      logradouro: e.logradouro,
      numero: entrada.numero,
      complemento: limpar(corpo.entrega.complemento, 80) || null,
      bairro: e.bairro,
      cidade: e.cidade,
      uf: e.uf,
      referencia: limpar(corpo.entrega.referencia, 120) || null,
      lat: e.lat,
      lng: e.lng,
      precisao: e.precisao,
    };
    taxaEntregaCentavos = Math.round(cotacao.taxa * 100);

    const r = await createServiceRoleClient().rpc("criar_pedido_entrega", {
      p_cliente_id: user.id,
      p_loja_id: loja.id,
      p_itens: itensRpc,
      p_gateway: gateway,
      p_metodo: corpo.metodo,
      p_entrega: enderecoEntrega,
      p_taxa: cotacao.taxa,
      p_distancia: cotacao.distancia_km,
    });
    if (r.error?.message === "entrega_regra_mudou") {
      // a loja publicou outra regra entre a cotação acima e a criação do pedido
      const cfgNova = await lerConfigEntrega(loja.id);
      const nova = cfgNova && (await cotarEntrega(cfgNova, entrada));
      // só pede confirmação se a taxa é mesmo outra; igual à que o cliente viu seria um laço
      if (nova && nova.ok && taxaMudou(corpo.entrega.taxaVista, nova.taxa)) return respostaRegraMudou(nova.taxa);
      if (nova && nova.ok) return NextResponse.json({ error: "Não foi possível fechar a entrega agora. Tente de novo." }, { status: 422 });
      return NextResponse.json({ error: nova ? nova.mensagem : "A entrega desta loja mudou. Refaça o pedido." }, { status: 422 });
    }
    pedidoId = r.data;
    erroPedido = r.error;
  } else {
    const r = await supabase.rpc("criar_pedido", { p_loja_id: loja.id, p_itens: itensRpc, p_gateway: gateway, p_metodo: corpo.metodo });
    pedidoId = r.data;
    erroPedido = r.error;
  }
  if (erroPedido || !pedidoId) {
    return NextResponse.json({ error: erroPedido?.message ?? "Não foi possível criar o pedido." }, { status: 400 });
  }

  const [{ data: pedido, error: erroBuscaPedido }, { data: itens, error: erroItens }] = await Promise.all([
    supabase.from("pedidos").select("valor_total").eq("id", pedidoId).single(),
    supabase.from("pedido_itens").select("produto_id, nome_produto_no_momento, quantidade, preco_no_momento").eq("pedido_id", pedidoId),
  ]);
  if (erroBuscaPedido || erroItens || !pedido) {
    return NextResponse.json({ error: "Não foi possível carregar o pedido criado." }, { status: 500 });
  }

  const origem = new URL(request.url).origin;
  const urlNotificacao = `${origem}/api/webhooks/${gateway === "mercado_pago" ? "mercadopago" : "pagbank"}/${loja.id}`;

  try {
    const resultado = await criarCobranca(
      loja.id,
      {
        pedidoId,
        nomeLoja: loja.nome,
        valorCentavos: Math.round(Number(pedido.valor_total) * 100),
        itens: [
          ...itens.map((i) => ({
            produtoId: i.produto_id,
            nome: i.nome_produto_no_momento,
            quantidade: i.quantidade,
            precoCentavos: Math.round(Number(i.preco_no_momento) * 100),
          })),
          // a taxa entra como uma linha da cobrança, pra soma dos itens bater com o valor total
          ...(taxaEntregaCentavos > 0
            ? [{ produtoId: "taxa-entrega", nome: "Taxa de entrega", quantidade: 1, precoCentavos: taxaEntregaCentavos }]
            : []),
        ],
        cliente: {
          nome: `${perfil.nome} ${perfil.sobrenome}`,
          email: user.email ?? "",
          celular: perfil.celular,
          cpf: corpo.cpf,
        },
        metodo: corpo.metodo,
        cartao: corpo.cartao,
      },
      urlNotificacao,
    );

    // dispara sem esperar — nunca deve atrasar nem quebrar a resposta pro
    // cliente. Só vale a pena salvar um cartão que realmente funcionou.
    if (gateway === "mercado_pago" && resultado.tipo === "cartao" && resultado.status !== "recusado" && corpo.cartao) {
      garantirCartaoSalvoMercadoPago(supabase, user.id, loja.id, user.email ?? "", corpo.cpf, corpo.cartao.criptografado).catch((e) =>
        console.error("salvar cartão mercado pago:", e),
      );
    }

    // guarda o endereço nos "endereços salvos" do cliente (melhor esforço, nunca atrasa a resposta)
    if (enderecoEntrega) salvarEndereco(supabase, user.id, enderecoEntrega).catch((e) => console.error("salvar endereço:", e));

    if (resultado.tipo === "cartao" && resultado.status === "recusado") await liberarReservaEstoque(pedidoId);

    return NextResponse.json({ pedidoId, resultado });
  } catch (e) {
    console.error("pagamento/criar: falha ao criar cobrança", { pedidoId, gateway, metodo: corpo.metodo }, e);
    // só com recusa explícita do gateway: num timeout a cobrança pode existir, e a reserva vence sozinha
    if (e instanceof ErroPagamento) await liberarReservaEstoque(pedidoId);
    const mensagem = e instanceof ErroPagamento ? e.message : "Não foi possível processar o pagamento.";
    await registrarFalha({
      tipo: "cobranca",
      lojaId: loja.id,
      mensagem: e instanceof Error ? e.message : String(e),
      detalhe: { pedidoId, gateway, metodo: corpo.metodo },
    });
    // pedido fica "aguardando_pagamento" — o cliente pode tentar de novo pelo /pedido/[id].
    return NextResponse.json({ pedidoId, error: mensagem }, { status: 502 });
  }
}

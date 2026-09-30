import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { criarCobranca, gatewayAtivo } from "@/lib/pagamento/gateway";
import { getConfiguracaoPagamentoSecreta } from "@/lib/pagamento/configuracao";
import { obterOuCriarClienteMercadoPago, salvarCartaoMercadoPago } from "@/lib/pagamento/mercadopago-clientes";
import { ErroPagamento } from "@/lib/pagamento/tipos";
import { celularValido } from "@/lib/validacao";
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

interface CorpoRequisicao {
  lojaId: string;
  itens: ItemPedidoInput[];
  metodo: MetodoPagamento;
  cpf: string;
  cartao?: { criptografado: string; parcelas: number };
}

function cpfValido(cpf: string): boolean {
  return cpf.replace(/\D/g, "").length === 11;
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

  const { data: pedidoId, error: erroPedido } = await supabase.rpc("criar_pedido", {
    p_loja_id: loja.id,
    p_itens: corpo.itens.map((i) => ({
      produto_id: i.produto_id,
      tamanho_id: i.tamanho_id ?? null,
      quantidade: i.quantidade,
      observacoes: i.observacoes?.trim() || null,
      // só id e quantidade: nome e preço do complemento vêm do banco, nunca do client.
      opcoes: Array.isArray(i.opcoes)
        ? i.opcoes.map((o) => ({ opcao_id: o.opcao_id, quantidade: o.quantidade ?? 1 }))
        : [],
    })),
    p_gateway: gateway,
    p_metodo: corpo.metodo,
  });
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
        itens: itens.map((i) => ({
          produtoId: i.produto_id,
          nome: i.nome_produto_no_momento,
          quantidade: i.quantidade,
          precoCentavos: Math.round(Number(i.preco_no_momento) * 100),
        })),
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

    return NextResponse.json({ pedidoId, resultado });
  } catch (e) {
    console.error("pagamento/criar: falha ao criar cobrança", { pedidoId, gateway, metodo: corpo.metodo }, e);
    const mensagem = e instanceof ErroPagamento ? e.message : "Não foi possível processar o pagamento.";
    // pedido fica "aguardando_pagamento" — o cliente pode tentar de novo pelo /pedido/[id].
    return NextResponse.json({ pedidoId, error: mensagem }, { status: 502 });
  }
}

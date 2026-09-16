import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { criarCobranca, gatewayAtivo } from "@/lib/pagamento/gateway";
import { ErroPagamento } from "@/lib/pagamento/tipos";
import { celularValido } from "@/lib/validacao";
import type { MetodoPagamento } from "@/lib/pagamento/tipos";

interface ItemPedidoInput {
  produto_id: string;
  tamanho_id?: string | null;
  quantidade: number;
  observacoes?: string | null;
}

interface CorpoRequisicao {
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
  if (!corpo || !Array.isArray(corpo.itens) || corpo.itens.length === 0) {
    return NextResponse.json({ error: "Carrinho vazio ou inválido." }, { status: 400 });
  }
  if (!["pix", "debito", "credito"].includes(corpo.metodo)) {
    return NextResponse.json({ error: "Método de pagamento inválido." }, { status: 400 });
  }
  if (!cpfValido(corpo.cpf)) {
    return NextResponse.json({ error: "CPF inválido." }, { status: 400 });
  }
  if (corpo.metodo !== "pix" && !corpo.cartao?.criptografado) {
    return NextResponse.json({ error: "Dados do cartão ausentes." }, { status: 400 });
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

  const gateway = await gatewayAtivo();

  const { data: pedidoId, error: erroPedido } = await supabase.rpc("criar_pedido", {
    p_itens: corpo.itens.map((i) => ({
      produto_id: i.produto_id,
      tamanho_id: i.tamanho_id ?? null,
      quantidade: i.quantidade,
      observacoes: i.observacoes?.trim() || null,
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
  const urlNotificacao = `${origem}/api/webhooks/${gateway === "mercado_pago" ? "mercadopago" : "pagbank"}`;

  try {
    const resultado = await criarCobranca(
      {
        pedidoId,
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
    return NextResponse.json({ pedidoId, resultado });
  } catch (e) {
    const mensagem = e instanceof ErroPagamento ? e.message : "Não foi possível processar o pagamento.";
    // pedido fica "aguardando_pagamento" — o cliente pode tentar de novo pelo /pedido/[id].
    return NextResponse.json({ pedidoId, error: mensagem }, { status: 502 });
  }
}

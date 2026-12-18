import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";

const ERROS: Record<string, [string, number]> = {
  item_inexistente: ["Item não encontrado nesta loja.", 404],
  pedido_nao_externo: ["Só pedidos do iFood e da 99Food podem ser regularizados.", 409],
  pedido_nao_regularizavel: ["Pedido cancelado ou ainda sem pagamento não pode ser regularizado.", 409],
  produto_de_outra_loja: ["Produto não encontrado nesta loja.", 404],
  ficha_nao_suportada: ["Este produto consome pela ficha técnica; a regularização desse caso ainda não está disponível.", 409],
  escolha_tamanho: ["Escolha o tamanho deste item antes de regularizar.", 409],
  escolha_adicionais: ["Marque \"Escolher adicionais à mão\" e informe quais vieram neste pedido.", 409],
  escolha_invalida: ["Tamanho ou adicional não é deste produto.", 400],
  produto_diferente: ["Parte deste item já foi baixada por outro produto. Escolha o mesmo produto.", 409],
  ficha_com_variacao: ["Este produto tem ingredientes por tamanho ou adicional; ajuste o estoque dos ingredientes à mão.", 409],
  sem_pendencia: ["Este item não tem pendência de estoque.", 409],
};

/** `confirmar: false` só mostra o impacto no saldo. `true` baixa UMA vez (idempotente por item) e grava a auditoria. */
export async function POST(request: Request) {
  const { lojaId, pedidoItemId, produtoId, confirmar, tamanhoId, opcoes } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;
  if (typeof pedidoItemId !== "string" || typeof produtoId !== "string") return NextResponse.json({ error: "Dados incompletos." }, { status: 400 });
  const { data: { user } } = await (await createClient()).auth.getUser();
  const { data, error } = await createServiceRoleClient().rpc("estoque_regularizar_item", {
    p_loja_id: lojaId,
    p_pedido_item_id: pedidoItemId,
    p_produto_id: produtoId,
    p_usuario: user?.id ?? null,
    p_confirmar: confirmar === true,
    // só vão quando o lojista escolheu à mão; sem eles a função usa os vínculos (e funciona antes da migration)
    ...(typeof tamanhoId === "string" && tamanhoId ? { p_tamanho_id: tamanhoId } : {}),
    ...(Array.isArray(opcoes) ? { p_opcoes: opcoes } : {}),
  });
  if (error) {
    const chave = Object.keys(ERROS).find((k) => error.message.includes(k));
    if (chave) return NextResponse.json({ error: ERROS[chave][0], codigo: chave }, { status: ERROS[chave][1] });
    console.error("[estoque] regularizar", error);
    return NextResponse.json({ error: "Não foi possível regularizar." }, { status: 500 });
  }
  return NextResponse.json(data);
}

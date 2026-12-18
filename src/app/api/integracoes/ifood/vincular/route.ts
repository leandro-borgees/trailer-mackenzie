import { NextResponse } from "next/server";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { conectarMerchants, encerrarSessao, lerSessao, type MerchantLiberado } from "@/lib/ifood/conectar";
import { MENSAGEM_MERCHANT_DUPLICADO } from "@/lib/ifood/merchant-duplicado";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Quando o login enxerga várias lojas do iFood: o admin escolhe quais ligar. Só aceita ids que o próprio iFood
 * devolveu na autorização (guardados na sessão), ou, no modo manual, um UUID com o token já trocado. */
export async function POST(request: Request) {
  const { lojaId, sessaoId, merchantId, merchantIds, manual } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;

  const pedidos: string[] = Array.isArray(merchantIds) ? merchantIds.filter((x): x is string => typeof x === "string" && !!x) : typeof merchantId === "string" && merchantId ? [merchantId] : [];
  if (pedidos.length === 0) return NextResponse.json({ error: "Loja do iFood não informada." }, { status: 400 });

  const sessao = await lerSessao(sessaoId, lojaId);
  if (!sessao?.autorizacao_id) return NextResponse.json({ error: "Nenhuma conexão em andamento. Comece de novo." }, { status: 409 });

  const pendentes = sessao.merchants_pendentes ?? [];
  const escolhidas: MerchantLiberado[] = [];
  for (const id of pedidos) {
    let m = pendentes.find((p) => p.id === id);
    if (!m && manual) {
      // Modo manual: só vale com o token já trocado (conexão em andamento) e ID no formato UUID do iFood.
      if (!UUID.test(id.trim())) {
        return NextResponse.json({ error: "ID da loja inválido. Copie o ID (formato 8-4-4-4-12) do Portal do Parceiro." }, { status: 400 });
      }
      const limpo = id.trim().toLowerCase();
      m = { id: limpo, name: `Loja iFood ${limpo.slice(0, 8)}` };
    }
    if (!m) return NextResponse.json({ error: "Loja do iFood inválida." }, { status: 400 });
    escolhidas.push(m);
  }

  try {
    const r = await conectarMerchants(sessao, escolhidas);
    await encerrarSessao(sessao);
    if (r.bloqueio) return NextResponse.json({ error: r.bloqueio }, { status: 409 });
    if (r.conectadas.length === 0 && r.duplicadas.length > 0) return NextResponse.json({ error: MENSAGEM_MERCHANT_DUPLICADO }, { status: 409 });
    return NextResponse.json({ conectada: true, contas: r.conectadas.length, duplicadas: r.duplicadas.length });
  } catch (e) {
    console.error("[ifood] vincular", e);
    return NextResponse.json({ error: "Não foi possível vincular." }, { status: 500 });
  }
}

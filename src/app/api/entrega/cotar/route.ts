import { NextResponse } from "next/server";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { cotarEntrega, lerConfigEntrega } from "@/lib/entrega/cotar";

// Cotação de entrega (distância + taxa) pro cliente ver antes de pagar. Pública: navegar é livre,
// só o pedido exige login. O valor realmente cobrado é recalculado no servidor ao criar o pedido.
export async function POST(request: Request) {
  const corpo = (await request.json().catch(() => ({}))) as { lojaSlug?: string; cep?: string; numero?: string; logradouro?: string; bairro?: string };
  if (!corpo.lojaSlug || !corpo.cep) return NextResponse.json({ error: "Informe a loja e o CEP." }, { status: 400 });

  const loja = await getLojaPorSlug(corpo.lojaSlug);
  if (!loja) return NextResponse.json({ error: "Loja não encontrada." }, { status: 404 });

  const cfg = await lerConfigEntrega(loja.id);
  if (!cfg) return NextResponse.json({ error: "Não foi possível ler a configuração da loja." }, { status: 500 });

  const r = await cotarEntrega(cfg, {
    cep: corpo.cep.slice(0, 9),
    numero: corpo.numero?.slice(0, 12),
    logradouro: corpo.logradouro?.slice(0, 120),
    bairro: corpo.bairro?.slice(0, 80),
  });
  return NextResponse.json(r, { status: r.ok ? 200 : 422 });
}

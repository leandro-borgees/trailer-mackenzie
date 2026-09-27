import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getLojaFiscal, getProdutosFiscal } from "@/lib/data/fiscal";
import { getPedidosAdmin } from "@/lib/data/pedidos";
import { FiscalView } from "./FiscalView";

export default async function GestaoFiscal({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [fiscal, { produtos, pronto }, pedidos] = await Promise.all([
    getLojaFiscal(loja.id),
    getProdutosFiscal(loja.id),
    getPedidosAdmin(loja.id),
  ]);
  // pedidos pagos e não cancelados são os candidatos a receber nota
  const pedidosParaNota = pedidos.filter((p) => p.status !== "cancelado").slice(0, 200);

  return <FiscalView lojaId={loja.id} nomeLoja={loja.nome} fiscalInicial={fiscal} produtosIniciais={produtos} cadastroPronto={pronto} pedidos={pedidosParaNota} />;
}

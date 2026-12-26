import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getLojaFiscal, getPadraoFiscal, getProdutosFiscal } from "@/lib/data/fiscal";
import { getPedidosAdmin } from "@/lib/data/pedidos";
import { FiscalView } from "./FiscalView";

export default async function GestaoFiscal({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [fiscal, pedidos, { produtos }, padrao] = await Promise.all([getLojaFiscal(loja.id), getPedidosAdmin(loja.id), getProdutosFiscal(loja.id), getPadraoFiscal(loja.id)]);
  // pedidos pagos do site e do balcão (cancelados seguem na lista para a nota poder ser cancelada)
  const pedidosParaNota = pedidos.filter((p) => (!p.origem || p.origem === "proprio" || p.origem === "balcao") && p.status !== "aguardando_pagamento" && !p.recebimento_pendente).slice(0, 120);

  return <FiscalView lojaId={loja.id} nomeLoja={loja.nome} fiscalInicial={fiscal} pedidos={pedidosParaNota} produtos={produtos} padrao={padrao} />;
}

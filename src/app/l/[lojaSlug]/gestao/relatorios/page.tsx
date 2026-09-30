import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getPedidosParaRelatorio } from "@/lib/data/relatorios-admin";
import { RelatoriosView } from "./RelatoriosView";

export default async function GestaoRelatorios({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const pedidos = await getPedidosParaRelatorio(loja.id);
  return <RelatoriosView nomeLoja={loja.nome} pedidos={pedidos} />;
}

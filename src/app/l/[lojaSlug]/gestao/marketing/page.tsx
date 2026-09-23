import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getCampanhasAdmin } from "@/lib/data/campanhas-admin";
import { getClientesAdmin } from "@/lib/data/clientes-admin";
import { MarketingView } from "./MarketingView";

export default async function GestaoMarketing({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [campanhas, clientes] = await Promise.all([getCampanhasAdmin(loja.id), getClientesAdmin(loja.id)]);

  return <MarketingView lojaId={loja.id} nomeLoja={loja.nome} campanhasIniciais={campanhas} totalContatos={clientes.length} />;
}

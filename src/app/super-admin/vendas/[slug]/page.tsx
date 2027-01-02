import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getDetalheVendasLoja } from "@/lib/data/super-admin-vendas";
import { SuperAdminVendaLojaView } from "./SuperAdminVendaLojaView";

export default async function SuperAdminVendaLoja({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ dias?: string }>;
}) {
  const { slug } = await params;
  const { dias: diasParam } = await searchParams;
  const dias = Number(diasParam) || 30;

  const loja = await getLojaPorSlug(slug);
  if (!loja) notFound();

  const detalhe = await getDetalheVendasLoja(loja.id, dias);
  return <SuperAdminVendaLojaView loja={loja} detalheInicial={detalhe} diasInicial={dias} />;
}

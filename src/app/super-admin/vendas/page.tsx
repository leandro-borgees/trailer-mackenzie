import { getResumoVendasLojas } from "@/lib/data/super-admin-vendas";
import { SuperAdminVendasView } from "./SuperAdminVendasView";

export default async function SuperAdminVendas({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  const { dias: diasParam } = await searchParams;
  const dias = Number(diasParam) || 30;
  const resumo = await getResumoVendasLojas(dias);
  return <SuperAdminVendasView resumoInicial={resumo} diasInicial={dias} />;
}

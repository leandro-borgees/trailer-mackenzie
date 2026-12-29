import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getClientesAdmin } from "@/lib/data/clientes-admin";
import { getClientesManuais } from "@/lib/data/clientes-manuais";
import { getClientesExternos } from "@/lib/data/clientes-externos";
import { getHistoricoImportado } from "@/lib/data/historico-importado";
import { ClientesView } from "./ClientesView";

export default async function GestaoClientes({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [clientes, manuais, externos, historicoImportado] = await Promise.all([
    getClientesAdmin(loja.id),
    getClientesManuais(loja.id),
    getClientesExternos(loja.id),
    getHistoricoImportado(loja.id),
  ]);

  return (
    <ClientesView lojaId={loja.id} nomeLoja={loja.nome} clientes={clientes} manuaisIniciais={manuais} externos={externos} historicoImportado={historicoImportado} />
  );
}

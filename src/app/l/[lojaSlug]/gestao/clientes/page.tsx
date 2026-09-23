import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getClientesAdmin } from "@/lib/data/clientes-admin";
import { ClientesView } from "./ClientesView";

export default async function GestaoClientes({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const clientes = await getClientesAdmin(loja.id);

  return <ClientesView nomeLoja={loja.nome} clientes={clientes} />;
}

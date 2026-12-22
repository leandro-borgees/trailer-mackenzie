import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getPedidosParaRelatorio } from "@/lib/data/relatorios-admin";
import { getClientesAdmin } from "@/lib/data/clientes-admin";
import { getClientesManuais } from "@/lib/data/clientes-manuais";
import { getClientesExternos } from "@/lib/data/clientes-externos";
import { RelatoriosView } from "./RelatoriosView";

// mesma base da tela de Clientes: conta do site, integrações e cadastro manual
async function entradasDeClientes(lojaId: string): Promise<string[] | null> {
  try {
    const [site, manuais, externos] = await Promise.all([getClientesAdmin(lojaId), getClientesManuais(lojaId), getClientesExternos(lojaId)]);
    return [...site.map((c) => c.primeiro_pedido_em), ...externos.map((c) => c.primeiro_pedido_em), ...manuais.map((c) => c.criado_em)];
  } catch (e) {
    console.error(e);
    return null;
  }
}

export default async function GestaoRelatorios({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [pedidos, entradasClientes] = await Promise.all([getPedidosParaRelatorio(loja.id), entradasDeClientes(loja.id)]);
  return <RelatoriosView nomeLoja={loja.nome} pedidos={pedidos} entradasClientes={entradasClientes} />;
}

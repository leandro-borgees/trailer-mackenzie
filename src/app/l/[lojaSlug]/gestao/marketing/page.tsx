import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getCampanhasAdmin } from "@/lib/data/campanhas-admin";
import { getClientesAdmin } from "@/lib/data/clientes-admin";
import { statusCliente } from "@/lib/data/clientes-status";
import { MarketingView } from "./MarketingView";

export default async function GestaoMarketing({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [campanhas, clientes] = await Promise.all([getCampanhasAdmin(loja.id), getClientesAdmin(loja.id)]);

  // tamanho de cada público, calculado dos clientes que já pediram.
  // "aniversariantes" não tem como calcular: o cadastro não guarda nascimento.
  const tamanhoPublico = {
    todos: clientes.length,
    inativos_30_dias: clientes.filter((c) => statusCliente(c) === "Inativo").length,
    recorrentes: clientes.filter((c) => c.pedidos >= 2).length,
    aniversariantes: 0,
  };

  return <MarketingView lojaId={loja.id} nomeLoja={loja.nome} campanhasIniciais={campanhas} tamanhoPublico={tamanhoPublico} />;
}

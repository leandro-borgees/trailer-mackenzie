import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getClientesManuais } from "@/lib/data/clientes-manuais";
import { getHistoricoImportado } from "@/lib/data/historico-importado";
import { ImportacaoView } from "./ImportacaoView";

export default async function GestaoImportacao({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [manuais, historico] = await Promise.all([getClientesManuais(loja.id), getHistoricoImportado(loja.id)]);

  return <ImportacaoView lojaId={loja.id} nomeLoja={loja.nome} manuaisIniciais={manuais} historicoInicial={historico} />;
}

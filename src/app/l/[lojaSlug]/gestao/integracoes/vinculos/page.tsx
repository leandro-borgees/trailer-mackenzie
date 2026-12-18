import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getIntegracoesDaLoja } from "@/lib/data/integracoes";
import { listarVinculos } from "@/lib/integracoes/vinculos";
import { nomeOrigem } from "@/lib/integracoes/origens";
import { VinculosView } from "./VinculosView";

export default async function GestaoVinculos({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<{ conta?: string }> }) {
  const { lojaSlug } = await params;
  const { conta } = await searchParams;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  const contas = (await getIntegracoesDaLoja(loja.id)).filter((c) => c.status === "conectada");
  const selecionada = contas.find((c) => c.id === conta) ?? contas[0];
  if (!selecionada) notFound();
  const dados = await listarVinculos(loja.id, selecionada.id);
  const nome = (c: (typeof contas)[number]) => `${nomeOrigem(c.provedor)} · ${c.nome_curto?.trim() || c.merchant_nome?.trim() || "conta"}`;
  return (
    <VinculosView
      nomeLoja={loja.nome}
      lojaId={loja.id}
      conta={{ id: selecionada.id, nome: nome(selecionada), provedor: selecionada.provedor }}
      outrasContas={contas.map((c) => ({ id: c.id, nome: nome(c) }))}
      dados={dados}
    />
  );
}

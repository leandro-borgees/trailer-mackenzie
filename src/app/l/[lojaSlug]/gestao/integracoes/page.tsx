import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getIntegracoesDaLoja } from "@/lib/data/integracoes";
import { IntegracoesView } from "./IntegracoesView";
import { moduloIfoodAtivo } from "@/lib/ifood/modulos";
import { loja99Liberada } from "@/lib/99food/config";

export default async function GestaoIntegracoes({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const integracoes = await getIntegracoesDaLoja(loja.id);
  const ifood = integracoes.find((i) => i.provedor === "ifood") ?? null;

  return (
    <IntegracoesView
      nomeLoja={loja.nome}
      lojaId={loja.id}
      ifood={ifood}
      comCatalogo={moduloIfoodAtivo("catalog")}
      comMerchant={moduloIfoodAtivo("merchant")}
      food99={loja99Liberada(lojaSlug) ? { conexao: integracoes.find((i) => i.provedor === "99food") ?? null, lojaDeTeste: lojaSlug === "loja-teste" } : null}
    />
  );
}

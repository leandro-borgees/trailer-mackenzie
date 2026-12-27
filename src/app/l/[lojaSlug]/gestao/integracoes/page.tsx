import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getIntegracoesDaLoja } from "@/lib/data/integracoes";
import { IntegracoesView } from "./IntegracoesView";
import { PainelPixel } from "./PainelPixel";
import { getPixelMeta } from "@/lib/data/pixel";
import { moduloIfoodAtivo } from "@/lib/ifood/modulos";
import { multiplasContasLiberadas } from "@/lib/integracoes/liberacao";
import { loja99Liberada } from "@/lib/99food/config";

export default async function GestaoIntegracoes({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const integracoes = await getIntegracoesDaLoja(loja.id);
  const ifood = integracoes.filter((i) => i.provedor === "ifood");
  const multiplasContas = await multiplasContasLiberadas();
  const pixel = await getPixelMeta(loja.id);

  return (
    <IntegracoesView
      extra={<PainelPixel lojaId={loja.id} inicial={pixel} />}
      nomeLoja={loja.nome}
      lojaId={loja.id}
      ifood={ifood}
      multiplasContas={multiplasContas}
      comCatalogo={moduloIfoodAtivo("catalog")}
      comMerchant={moduloIfoodAtivo("merchant")}
      food99={loja99Liberada(lojaSlug) ? { contas: integracoes.filter((i) => i.provedor === "99food"), lojaDeTeste: lojaSlug === "loja-teste" } : null}
    />
  );
}

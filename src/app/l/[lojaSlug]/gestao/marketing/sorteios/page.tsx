import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader } from "@/components/admin/mesaviva/shared";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getSorteios } from "@/lib/sorteio/dados";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "@/lib/fuso";
import { Sorteios } from "./Sorteios";

export default async function PaginaSorteios({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  const sorteios = await getSorteios(loja.id);
  const hoje = dataSP(new Date());
  const mesAtras = dataSP(addDias(inicioDoDiaSPemUTC(hoje), -29));

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Sorteios" description="Sorteie um prêmio entre quem comprou no período. Você define as regras." />
        <Sorteios lojaSlug={lojaSlug} nomeLoja={loja.nome} iniciais={sorteios} inicio={mesAtras} fim={hoje} />
      </div>
    </AppShell>
  );
}

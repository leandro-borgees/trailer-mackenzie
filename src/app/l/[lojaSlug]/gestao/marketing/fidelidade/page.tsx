import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader, Panel } from "@/components/admin/mesaviva/shared";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getFidelidade } from "@/lib/fidelidade/dados";
import { Fidelidade } from "./Fidelidade";
import { CuponsCodigo } from "./CuponsCodigo";
import { getCupomCodigos } from "@/lib/fidelidade/codigos";
import { getProdutos } from "@/lib/data/produtos";
import { Cashback } from "./Cashback";
import { Recuperacao } from "./Recuperacao";
import { getRecuperacao } from "@/lib/recuperacao/dados";
import { getCashbackRegra } from "@/lib/fidelidade/cashback";

export default async function PaginaFidelidade({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  const [dados, codigos, produtos, cashback, recuperacao] = await Promise.all([getFidelidade(loja.id), getCupomCodigos(loja.id), getProdutos(loja.id), getCashbackRegra(loja.id), getRecuperacao(loja.id)]);

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Fidelidade" />
        <Panel className="max-w-2xl p-4 md:p-5">
          <Fidelidade lojaId={loja.id} dados={dados} />
        </Panel>
        <Panel className="max-w-2xl p-4 md:p-5">
          <Cashback lojaId={loja.id} inicial={cashback} />
        </Panel>
        <Panel className="max-w-2xl p-4 md:p-5">
          <Recuperacao lojaId={loja.id} inicial={recuperacao} />
        </Panel>
        <Panel className="max-w-2xl p-4 md:p-5">
          <CuponsCodigo lojaId={loja.id} iniciais={codigos} produtos={produtos.map((p) => ({ id: p.id, nome: p.nome }))} />
        </Panel>
      </div>
    </AppShell>
  );
}

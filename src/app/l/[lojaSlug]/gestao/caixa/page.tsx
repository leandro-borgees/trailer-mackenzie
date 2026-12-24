import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader } from "@/components/admin/mesaviva/shared";
import { getCaixa } from "@/lib/caixa/dados";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getProdutos } from "@/lib/data/produtos";
import { Caixa } from "./Caixa";

export default async function PaginaCaixa({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  const [dados, produtos] = await Promise.all([getCaixa(loja.id), getProdutos(loja.id)]);

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Caixa" description="Venda no balcão, abertura e fechamento do caixa e fiado." />
        {dados ? (
          <Caixa lojaId={loja.id} lojaSlug={lojaSlug} nomeLoja={loja.nome} dados={dados} produtos={produtos.filter((p) => p.ativo && p.disponivel_hoje)} />
        ) : (
          <p className="text-sm">Caixa indisponível por enquanto.</p>
        )}
      </div>
    </AppShell>
  );
}

import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader } from "@/components/admin/mesaviva/shared";
import { Bloco, Vazio } from "@/components/admin/visoes/blocos";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getLancamentos } from "@/lib/data/operacao";
import { modoDemo } from "@/lib/mock/demo/modo";
import { dataSP } from "@/lib/fuso";
import { ContasView } from "./ContasView";

export default async function Contas({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  const { disponivel, lancamentos } = await getLancamentos(loja.id);
  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Contas e despesas" description="O que a loja tem a pagar e a receber fora das vendas." action={<BaixarCsv nome="contas" linhas={[["Tipo", "Categoria", "Descrição", "Valor", "Vencimento", "Pago em", "Cancelado em"], ...lancamentos.map((l) => [l.tipo, l.categoria, l.descricao, l.valor, l.vencimento, l.pago_em ?? "", l.cancelado_em ?? ""])]} />} />
        {disponivel ? (
          <ContasView lojaId={loja.id} demo={modoDemo} lancamentos={lancamentos} hoje={dataSP(new Date())} />
        ) : (
          <Bloco titulo="Ainda não ligado">
            <Vazio>Os lançamentos precisam de uma atualização no banco de dados que ainda não foi aplicada.</Vazio>
          </Bloco>
        )}
      </div>
    </AppShell>
  );
}

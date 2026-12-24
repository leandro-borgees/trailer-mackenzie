import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader } from "@/components/admin/mesaviva/shared";
import { Bloco, Chips, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getConsumo } from "@/lib/data/operacao";
import { getDadosDeEstoque } from "@/lib/data/estoque-operacao";
import { formatarQtd } from "@/lib/insumos/calculo";
import { formatMoney } from "@/lib/format";

export default async function RelatorioEstoque({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<{ dias?: string }> }) {
  const { lojaSlug } = await params;
  const { dias: q } = await searchParams;
  const dias = q === "1" || q === "7" ? Number(q) : 30;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [{ estoque, insumos }, consumo] = await Promise.all([getDadosDeEstoque(loja.id), getConsumo(loja.id, dias)]);
  const linhas = [
    ...insumos.ingredientes.map((i) => ({ id: i.id, nome: i.nome, qtd: (v: number) => formatarQtd(v, i.base), saldo: Number(i.saldo), custo: i.custo })),
    ...estoque.produtos.filter((p) => p.ativo).map((p) => ({ id: p.produtoId, nome: p.nome, qtd: (v: number) => `${v} un`, saldo: p.saldo, custo: null })),
  ]
    .map((l) => ({ ...l, vendido: consumo.porItem.get(l.id) ?? 0, perdido: consumo.perdas.get(l.id) ?? 0 }))
    .sort((a, b) => (b.perdido * (b.custo ?? 0)) - (a.perdido * (a.custo ?? 0)) || b.vendido - a.vendido);
  const perdas = linhas.filter((l) => l.perdido > 0);
  const semCusto = perdas.filter((l) => l.custo === null).length;
  const valorPerdas = perdas.reduce((s, l) => s + l.perdido * (l.custo ?? 0), 0);

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader
          title="Consumo e perdas"
          description="Do que as movimentações registraram no período. Valores pelo custo atual do ingrediente (estimativa)."
          action={<BaixarCsv nome="consumo-estoque" linhas={[["Item", "Consumo por venda (unidade base)", "Perdas (unidade base)", "Saldo (unidade base)"], ...linhas.map((l) => [l.nome, l.vendido, l.perdido, l.saldo])]} />}
        />
        <Chips ativo={String(dias)} itens={[1, 7, 30].map((d) => ({ id: String(d), rotulo: d === 1 ? "Hoje" : `${d} dias`, href: `?dias=${d}` }))} />
        <div className="grid gap-6 lg:grid-cols-2">
          <Bloco titulo="Consumo por venda">
            {linhas.every((l) => !l.vendido) ? (
              <Vazio>Nenhum consumo registrado no período.</Vazio>
            ) : (
              <ul className={listaCls}>
                {linhas.filter((l) => l.vendido > 0).map((l) => (
                  <Linha key={l.id} titulo={l.nome} detalhe={`saldo ${l.qtd(l.saldo)}`} fim={l.qtd(l.vendido)} />
                ))}
              </ul>
            )}
          </Bloco>
          <Bloco titulo={`Perdas: ${formatMoney(valorPerdas)}`} detalhe={semCusto ? `${semCusto} item(ns) sem custo ficam fora do valor.` : undefined}>
            {perdas.length === 0 ? (
              <Vazio>Nenhuma perda registrada no período.</Vazio>
            ) : (
              <ul className={listaCls}>
                {perdas.map((l) => (
                  <Linha key={l.id} titulo={l.nome} detalhe={l.qtd(l.perdido)} fim={l.custo === null ? "custo não informado" : formatMoney(l.perdido * l.custo)} />
                ))}
              </ul>
            )}
          </Bloco>
        </div>
      </div>
    </AppShell>
  );
}

import { notFound } from "next/navigation";
import { NomeCanal } from "@/components/admin/teifood/origem-badge";
import { AppShell } from "@/components/admin/teifood/app-shell";
import { PageHeader } from "@/components/admin/teifood/shared";
import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { Bloco, Chips, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getPedidosParaRelatorio } from "@/lib/data/relatorios-admin";
import { getCustosDoPedido, getCustosPorItem } from "@/lib/data/operacao";
import { margemPor } from "@/lib/operacao/analise";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "@/lib/fuso";
import { nomeOrigem } from "@/lib/integracoes/origens";
import { formatMoney, plural } from "@/lib/format";

export default async function RelatorioMargem({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<{ dias?: string }> }) {
  const { lojaSlug } = await params;
  const q = (await searchParams).dias;
  // "tudo" é só pro histórico importado de outro sistema (Gestão > Clientes > Importação), que não
  // tem o corte de 90 dias dos pedidos reais — sem essa opção, migração antiga não aparecia aqui.
  const dias = q === "1" || q === "7" || q === "90" ? Number(q) : q === "tudo" ? "tudo" : 30;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const inicio = dias === "tudo" ? new Date(0) : addDias(inicioDoDiaSPemUTC(dataSP(new Date())), -(dias - 1));
  const [todos, custos, doPedido] = await Promise.all([getPedidosParaRelatorio(loja.id), getCustosPorItem(loja.id, inicio.toISOString()), getCustosDoPedido(loja.id, inicio.toISOString())]);
  const pedidos = todos
    .filter((p) => Date.parse(p.criado_em) >= inicio.getTime())
    .map((p) => ({ ...p, taxa: doPedido.taxas.get(p.id) ?? p.taxa, custo_entrega: doPedido.entregas.get(p.id) ?? p.custo_entrega, itens: p.itens.map((i) => ({ ...i, custo: (i.id ? custos.get(i.id) : undefined) ?? i.custo })) }));
  const grupos = [
    { titulo: "Por canal", linhas: margemPor(pedidos, (p) => nomeOrigem(p.origem)) },
    { titulo: "Por produto", linhas: margemPor(pedidos, (_, i) => i.nome).slice(0, 30) },
    { titulo: "Por região (entregas)", linhas: margemPor(pedidos.filter((p) => p.tipo_entrega === "entrega"), (p) => p.bairro?.trim() || "Sem bairro informado") },
  ];
  const csv = [["Visão", "Nome", "Receita em itens", "Receita com custo", "Custo", "Taxas", "Entrega", "Pedidos sem taxa", "Margem"], ...grupos.flatMap((g) => g.linhas.map((l) => [g.titulo, l.nome, l.receita, l.receitaComCusto, l.custo, l.taxas, l.entrega, l.semTaxa, l.margem ?? "custo não informado"]))];

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader
          title="Margem"
          description="Receita dos itens menos o custo gravado na venda, as taxas informadas e o que a entrega custou além do frete cobrado. Não desconta mão de obra."
          action={<BaixarCsv nome={`margem-${dias}-dias`} linhas={csv} />}
        />
        <Chips
          ativo={String(dias)}
          itens={[
            ...[1, 7, 30, 90].map((d) => ({ id: String(d), rotulo: d === 1 ? "Hoje" : `${d} dias`, href: `?dias=${d}` })),
            { id: "tudo", rotulo: "Tudo", href: "?dias=tudo" },
          ]}
        />
        <div className="grid gap-6 2xl:grid-cols-3">
          {grupos.map((g) => (
            <Bloco key={g.titulo} titulo={g.titulo}>
              {g.linhas.length === 0 ? (
                <Vazio>Sem vendas no período.</Vazio>
              ) : (
                <ul className={listaCls}>
                  {g.linhas.map((l) => (
                    <Linha
                      key={l.nome}
                      titulo={<NomeCanal texto={l.nome} />}
                      detalhe={[
                        `receita ${formatMoney(l.receita)}`,
                        l.margem === null ? "sem custo registrado" : `custo cobre ${Math.round(l.cobertura * 100)}% · margem ${Math.round((l.margem / l.receitaComCusto) * 100)}%`,
                        l.taxas ? `taxas ${formatMoney(l.taxas)}` : "",
                        l.entrega ? `entrega ${formatMoney(l.entrega)}` : "",
                        l.semTaxa ? `${plural(l.semTaxa, "pedido", "pedidos")} sem taxa informada` : "",
                      ].filter(Boolean).join(" · ")}
                      fim={l.margem === null ? "custo não informado" : formatMoney(l.margem)}
                      erro={l.margem !== null && l.margem < 0}
                    />
                  ))}
                </ul>
              )}
            </Bloco>
          ))}
        </div>
      </div>
    </AppShell>
  );
}

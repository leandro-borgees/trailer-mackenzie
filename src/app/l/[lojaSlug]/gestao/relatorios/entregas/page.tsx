import { notFound } from "next/navigation";
import { NomeCanal } from "@/components/admin/mesaviva/origem-badge";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { Indicadores, PageHeader } from "@/components/admin/mesaviva/shared";
import { Bloco, Chips, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getPedidosOperacao } from "@/lib/data/pedidos";
import { modalidade, rotuloModalidade } from "@/lib/pedidos/expedicao";
import { numeroDoPedido, tempos } from "@/lib/operacao/visoes";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "@/lib/fuso";
import { nomeOrigem } from "@/lib/integracoes/origens";
import { formatMoney, plural } from "@/lib/format";
import { NomeMarca } from "@/components/admin/visoes/NomeMarca";

export default async function RelatorioEntregas({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<{ dias?: string }> }) {
  const { lojaSlug } = await params;
  const q = (await searchParams).dias;
  const dias = q === "1" || q === "7" ? Number(q) : 30;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const inicio = addDias(inicioDoDiaSPemUTC(dataSP(new Date())), -(dias - 1)).getTime();
  const entregas = (await getPedidosOperacao(loja.id)).filter((p) => p.status !== "cancelado" && modalidade(p) !== "retirada" && Date.parse(p.criado_em) >= inicio);
  const rota = tempos(entregas.map((p) => [p.saiu_em, p.concluido_em]));
  const frete = entregas.reduce((s, p) => s + Number(p.taxa_entrega ?? 0), 0);
  const grupos = (chave: (p: (typeof entregas)[number]) => string) => {
    const m = new Map<string, { pedidos: number; total: number }>();
    for (const p of entregas) {
      const g = m.get(chave(p)) ?? { pedidos: 0, total: 0 };
      m.set(chave(p), { pedidos: g.pedidos + 1, total: g.total + Number(p.valor_total) });
    }
    return [...m].sort((a, b) => b[1].pedidos - a[1].pedidos);
  };
  const bloco = (titulo: string, itens: ReturnType<typeof grupos>) => (
    <Bloco titulo={titulo}>
      {itens.length === 0 ? (
        <Vazio>Sem entregas no período.</Vazio>
      ) : (
        <ul className={listaCls}>
          {itens.map(([nome, g]) => (
            <Linha key={nome} titulo={nome === "TeiFood" ? <NomeCanal texto={nome} /> : <NomeMarca texto={nome} />} detalhe={plural(g.pedidos, "entrega", "entregas")} fim={formatMoney(g.total)} />
          ))}
        </ul>
      )}
    </Bloco>
  );
  const csv = [
    ["Data", "Pedido", "Canal", "Modalidade", "Bairro", "Valor", "Frete", "Saiu", "Entregue"],
    ...entregas.map((p) => [dataSP(new Date(p.criado_em)), numeroDoPedido(p), nomeOrigem(p.origem ?? "proprio"), rotuloModalidade(p), p.endereco_entrega?.bairro ?? "", Number(p.valor_total), Number(p.taxa_entrega ?? 0), p.saiu_em ?? "", p.concluido_em ?? ""]),
  ];

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Relatório de entregas" action={<BaixarCsv nome={`entregas-${dias}-dias`} linhas={csv} />} />
        <Chips ativo={String(dias)} itens={[1, 7, 30].map((d) => ({ id: String(d), rotulo: d === 1 ? "Hoje" : `${d} dias`, href: `?dias=${d}` }))} />
        <Indicadores
          itens={[
            { rotulo: "Entregas", valor: entregas.length },
            { rotulo: "Frete cobrado", valor: formatMoney(frete) },
            { rotulo: "Saiu até entregar", valor: rota.mediana === null ? "—" : `${rota.mediana} min`, detalhe: `mediana, ${rota.amostra} de ${rota.total} com horário` },
          ]}
        />
        <div className="grid gap-6 lg:grid-cols-3">
          {bloco("Por canal", grupos((p) => nomeOrigem(p.origem ?? "proprio")))}
          {bloco("Por modalidade", grupos(rotuloModalidade))}
          {bloco("Por bairro", grupos((p) => p.endereco_entrega?.bairro?.trim() || "Sem bairro informado"))}
        </div>
      </div>
    </AppShell>
  );
}

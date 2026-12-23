import { notFound } from "next/navigation";
import { NomeCanal } from "@/components/admin/mesaviva/origem-badge";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { Indicadores, PageHeader } from "@/components/admin/mesaviva/shared";
import { Bloco, Chips, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getResumoCanais } from "@/lib/data/conciliacao";
import { getLancamentos } from "@/lib/data/operacao";
import { despesasPorCategoria } from "@/lib/operacao/analise";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { createClient } from "@/lib/supabase/server";
import { mockResumo } from "@/lib/mock/financas";
import { vazia } from "@/lib/mock/demo/modo";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "@/lib/fuso";
import { nomeOrigem } from "@/lib/integracoes/origens";
import { formatMoney } from "@/lib/format";

export default async function RelatorioFinanceiro({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<{ mes?: string }> }) {
  const { lojaSlug } = await params;
  const { mes: q } = await searchParams;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const hoje = dataSP(new Date());
  const anteriorA = (mes: string) => dataSP(addDias(inicioDoDiaSPemUTC(`${mes}-01`), -1)).slice(0, 7);
  const atual = hoje.slice(0, 7);
  const meses = [anteriorA(anteriorA(atual)), anteriorA(atual), atual];
  const mes = q && meses.includes(q) ? q : atual;
  const de = `${mes}-01`;
  const [ano, m] = mes.split("-").map(Number);
  const fim = `${mes}-${String(new Date(Date.UTC(ano, m, 0)).getUTCDate()).padStart(2, "0")}`;

  let uf: string | null = null;
  if (isSupabaseConfigured) {
    const { data } = await (await createClient()).from("loja_config").select("endereco_uf").eq("loja_id", loja.id).maybeSingle();
    uf = (data?.endereco_uf as string | null) ?? null;
  }
  const [resumo, { disponivel, lancamentos }] = await Promise.all([
    isSupabaseConfigured ? getResumoCanais(loja.id, uf, de, fim) : vazia(loja.id) ? null : mockResumo(),
    getLancamentos(loja.id),
  ]);
  const grupos = resumo?.grupos ?? [];
  const reais = (c: number) => c / 100;
  const bruto = grupos.reduce((s, g) => s + reais(g.brutoCentavos), 0);
  const taxas = grupos.reduce((s, g) => s + reais(g.taxasCentavos + (g.comissaoCentavos ?? 0)), 0);
  const pendentes = grupos.reduce((s, g) => s + g.taxasPendentes, 0);
  const despesas = despesasPorCategoria(lancamentos, mes);
  const nomeMes = (x: string) => new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(`${x}-15T12:00:00Z`));
  const nomeGrupo = (g: (typeof grupos)[number]) => `${nomeOrigem(g.canal)}${g.gateway ? ` · ${g.gateway.startsWith("mercado") ? "Mercado Pago" : g.gateway}` : ""}`;
  const csv = [
    ["Tipo", "Nome", "Pedidos", "Bruto", "Taxas conhecidas", "Líquido esperado"],
    ...grupos.map((g) => ["Canal", nomeGrupo(g), g.pedidos, reais(g.brutoCentavos), reais(g.taxasCentavos + (g.comissaoCentavos ?? 0)), g.liquidoEsperadoCentavos === null ? "dados insuficientes" : reais(g.liquidoEsperadoCentavos)]),
    ...despesas.map((d) => ["Despesa", d.categoria, "", d.valor, "", ""]),
  ];

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Relatório financeiro" description="Vendas por canal no mês, pela data da venda, e despesas lançadas pelo vencimento." action={<BaixarCsv nome={`financeiro-${mes}`} linhas={csv} />} />
        <Chips ativo={mes} itens={meses.map((x) => ({ id: x, rotulo: nomeMes(x), href: `?mes=${x}` }))} />
        <Indicadores
          itens={[
            { rotulo: "Vendas brutas", valor: formatMoney(bruto) },
            { rotulo: "Taxas conhecidas", valor: formatMoney(taxas), detalhe: pendentes ? `${pendentes} venda(s) ainda sem taxa informada` : undefined },
            { rotulo: "Despesas lançadas", valor: disponivel ? formatMoney(despesas.reduce((s, d) => s + d.valor, 0)) : "—", detalhe: "sem as compras de mercadoria" },
          ]}
        />
        <div className="grid gap-6 lg:grid-cols-2">
          <Bloco titulo="Por canal">
            {grupos.length === 0 ? (
              <Vazio>Sem vendas registradas neste mês.</Vazio>
            ) : (
              <ul className={listaCls}>
                {grupos.map((g) => (
                  <Linha key={g.chave} titulo={<NomeCanal texto={nomeGrupo(g)} />} detalhe={`${g.pedidos} pedidos · ${g.liquidoEsperadoCentavos === null ? (g.motivoSemLiquido ?? "líquido sem dados suficientes") : `líquido esperado ${formatMoney(reais(g.liquidoEsperadoCentavos))}`}`} fim={formatMoney(reais(g.brutoCentavos))} />
                ))}
              </ul>
            )}
          </Bloco>
          <Bloco titulo="Despesas por categoria" acao={<a href={`/l/${lojaSlug}/gestao/financas/contas`} className="text-sm font-bold underline">Ver contas</a>}>
            {despesas.length === 0 ? (
              <Vazio>Nenhuma despesa lançada neste mês.</Vazio>
            ) : (
              <ul className={listaCls}>
                {despesas.map((d) => (
                  <Linha key={d.categoria} titulo={d.categoria} fim={formatMoney(d.valor)} />
                ))}
              </ul>
            )}
          </Bloco>
        </div>
      </div>
    </AppShell>
  );
}

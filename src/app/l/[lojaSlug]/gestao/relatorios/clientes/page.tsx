import { notFound } from "next/navigation";
import { NomeCanal } from "@/components/admin/mesaviva/origem-badge";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { Indicadores, PageHeader } from "@/components/admin/mesaviva/shared";
import { Bloco, Chips, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getBaseDeClientes } from "@/lib/data/clientes-base";
import { SEGMENTOS, segmento, type Segmento, coortes, intervaloMedioDias } from "@/lib/operacao/analise";
import { nomeOrigem } from "@/lib/integracoes/origens";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "@/lib/fuso";
import { formatMoney, plural } from "@/lib/format";

export default async function RelatorioClientes({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<{ canal?: string; dias?: string }> }) {
  const { lojaSlug } = await params;
  const { canal, dias: q } = await searchParams;
  // a base guarda o histórico de cada cliente; o período escolhe quem comprou nele (0 = todos)
  const dias = q === "1" || q === "7" || q === "30" || q === "90" ? Number(q) : 0;
  const link = (c: string, d: number) => `?${new URLSearchParams({ ...(c && { canal: c }), ...(d && { dias: String(d) }) })}`;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const todos = await getBaseDeClientes(loja.id);
  const agora = new Date();
  const inicio = dias ? addDias(inicioDoDiaSPemUTC(dataSP(agora)), -(dias - 1)).getTime() : 0;
  // grupos e mês de entrada olham a base toda do canal: cortar por período distorceria os dois
  const doCanal = todos.filter((c) => !canal || c.origem === canal);
  const base = doCanal.filter((c) => !inicio || Date.parse(c.ultimo) >= inicio);
  const total = base.reduce((s, c) => s + c.total, 0);
  const voltaram = base.filter((c) => c.pedidos >= 2);
  const maiores = [...base].sort((a, b) => b.total - a.total).slice(0, 20);
  const intervalo = intervaloMedioDias(base);
  const csv = [["Nome", "Canal", "Grupo", "Pedidos", "Total", "Primeiro pedido", "Último pedido"], ...base.map((c) => [c.nome, nomeOrigem(c.origem), SEGMENTOS[segmento(c, agora)].rotulo, c.pedidos, c.total, c.primeiro, c.ultimo])];

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader
          title="Relatório de clientes"
          description={dias ? `Quem comprou ${dias === 1 ? "hoje" : `nos últimos ${dias} dias`}. Pedidos e valores são o histórico de cada um.` : undefined}
          action={<BaixarCsv nome="relatorio-clientes" linhas={csv} />}
        />
        <Chips ativo={String(dias)} itens={[0, 1, 7, 30, 90].map((d) => ({ id: String(d), rotulo: d === 0 ? "Todo o período" : d === 1 ? "Hoje" : `${d} dias`, href: link(canal ?? "", d) }))} />
        <Chips ativo={canal ?? ""} itens={["", ...new Set(todos.map((c) => c.origem))].map((o) => ({ id: o, rotulo: o ? <NomeCanal texto={nomeOrigem(o)} /> : "Todos os canais", href: link(o, dias) }))} />
        <Indicadores
          itens={[
            { rotulo: "Clientes", valor: base.length },
            { rotulo: "Voltaram a comprar", valor: base.length ? `${Math.round((voltaram.length / base.length) * 100)}%` : "—", detalhe: `${voltaram.length} com 2 pedidos ou mais` },
            { rotulo: "Intervalo entre pedidos", valor: intervalo === null ? "—" : plural(Math.round(intervalo), "dia", "dias"), detalhe: "média de quem voltou" },
            { rotulo: "Gasto médio por cliente", valor: base.length ? formatMoney(total / base.length) : "—" },
          ]}
        />
        <Bloco titulo="Grupos por mês de entrada" detalhe="Pelo mês do primeiro pedido: quantos chegaram e quantos pediram de novo. Vale a base toda.">
          {doCanal.length === 0 ? (
            <Vazio>Nenhum cliente ainda.</Vazio>
          ) : (
            <ul className={listaCls}>
              {coortes(doCanal).map((g) => (
                <Linha key={g.mes} titulo={g.mes.split("-").reverse().join("/")} detalhe={`${plural(g.clientes, "cliente", "clientes")} · ${plural(g.voltaram, "voltou", "voltaram")} (${Math.round((g.voltaram / g.clientes) * 100)}%)`} fim={formatMoney(g.total)} />
              ))}
            </ul>
          )}
        </Bloco>
        <div className="grid gap-6 lg:grid-cols-2">
          <Bloco titulo="Por grupo" detalhe={dias ? "Vale a base toda." : undefined} acao={<a href={`/l/${lojaSlug}/gestao/clientes/segmentos`} className="text-sm font-bold underline">Ver segmentos</a>}>
            <ul className={listaCls}>
              {(Object.keys(SEGMENTOS) as Segmento[]).map((s) => {
                const grupo = doCanal.filter((c) => segmento(c, agora) === s);
                return <Linha key={s} titulo={SEGMENTOS[s].rotulo} detalhe={`${grupo.length} · ${SEGMENTOS[s].criterio}`} fim={formatMoney(grupo.reduce((n, c) => n + c.total, 0))} />;
              })}
            </ul>
          </Bloco>
          <Bloco titulo="Quem mais comprou">
            {maiores.length === 0 ? (
              <Vazio>{dias ? "Ninguém comprou no período." : "Nenhum cliente ainda."}</Vazio>
            ) : (
              <ul className={listaCls}>
                {maiores.map((c) => (
                  <Linha key={c.id} titulo={c.nome} detalhe={<span className="inline-flex flex-wrap items-center gap-x-1"><NomeCanal texto={nomeOrigem(c.origem)} />{` · ${plural(c.pedidos, "pedido", "pedidos")}`}</span>} fim={formatMoney(c.total)} />
                ))}
              </ul>
            )}
          </Bloco>
        </div>
      </div>
    </AppShell>
  );
}

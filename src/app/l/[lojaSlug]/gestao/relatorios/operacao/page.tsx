import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { Indicadores, PageHeader } from "@/components/admin/mesaviva/shared";
import { Bloco, Chips, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { Barras } from "@/components/admin/visoes/Barras";
import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getPedidosOperacao } from "@/lib/data/pedidos";
import { numeroCurto } from "@/lib/pedidos/codigo";
import { tempos } from "@/lib/operacao/visoes";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "@/lib/fuso";

export default async function RelatorioOperacao({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<{ dias?: string }> }) {
  const { lojaSlug } = await params;
  const q = (await searchParams).dias;
  // a leitura traz 30 dias: é o máximo desta tela
  const dias = q === "1" || q === "7" ? Number(q) : 30;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const inicio = addDias(inicioDoDiaSPemUTC(dataSP(new Date())), -(dias - 1)).getTime();
  const pedidos = (await getPedidosOperacao(loja.id)).filter((p) => Date.parse(p.criado_em) >= inicio);
  const agendado = (p: (typeof pedidos)[number]) => !!p.origem_dados?.agendado_para;
  const imediatos = pedidos.filter((p) => !agendado(p) && p.status !== "cancelado");
  const metricas = [
    { rotulo: "Do pedido ao pronto", definicao: "da criação do pedido até ser marcado pronto (agendados ficam fora)", t: tempos(imediatos.map((p) => [p.criado_em, p.pronto_em])) },
    { rotulo: "Pronto até sair", definicao: "de pronto até a saída registrada ou confirmada pelo canal", t: tempos(imediatos.filter((p) => p.saiu_em).map((p) => [p.pronto_em, p.saiu_em])) },
    { rotulo: "Saiu até entregar", definicao: "da saída até a conclusão", t: tempos(imediatos.filter((p) => p.saiu_em).map((p) => [p.saiu_em, p.concluido_em])) },
  ];
  const cancelados = pedidos.filter((p) => p.status === "cancelado").length;
  const hora = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" }).format(new Date(iso)).replace(/\D/g, "");
  const porHora = new Map<string, number>();
  for (const p of pedidos) porHora.set(hora(p.criado_em), (porHora.get(hora(p.criado_em)) ?? 0) + 1);
  const porDia = new Map<string, { atrasados: number; comPrazo: number }>();
  for (const p of imediatos) {
    if (!p.pronto_em || !p.pronto_estimado_em) continue;
    const dia = dataSP(new Date(p.criado_em));
    const g = porDia.get(dia) ?? { atrasados: 0, comPrazo: 0 };
    porDia.set(dia, { comPrazo: g.comPrazo + 1, atrasados: g.atrasados + (Date.parse(p.pronto_em) > Date.parse(p.pronto_estimado_em) ? 1 : 0) });
  }
  const atrasos = [...porDia].sort().slice(-30);
  const csv = [
    ["Data", "Pedido", "Canal", "Situação", "Criado", "Pronto", "Saiu", "Concluído"],
    ...pedidos.map((p) => [dataSP(new Date(p.criado_em)), numeroCurto(p), p.origem ?? "proprio", p.status, p.criado_em, p.pronto_em ?? "", p.saiu_em ?? "", p.concluido_em ?? ""]),
  ];

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Operação e tempos" description="Só entra na conta o pedido que tem os dois horários gravados." action={<BaixarCsv nome={`operacao-${dias}-dias`} linhas={csv} />} />
        <Chips ativo={String(dias)} itens={[1, 7, 30].map((d) => ({ id: String(d), rotulo: d === 1 ? "Hoje" : `${d} dias`, href: `?dias=${d}` }))} />
        <Indicadores
          itens={[
            { rotulo: "Pedidos pagos", valor: pedidos.length },
            { rotulo: "Cancelados", valor: cancelados, detalhe: pedidos.length ? `${((cancelados / pedidos.length) * 100).toFixed(1).replace(".", ",")}% do total` : undefined },
          ]}
        />
        <Bloco titulo="Tempos">
          <ul className={listaCls}>
            {metricas.map((m) => (
              <Linha key={m.rotulo} titulo={m.rotulo} detalhe={`${m.definicao} · amostra: ${m.t.amostra} de ${m.t.total}`} fim={m.t.mediana === null ? "sem dados" : `mediana ${m.t.mediana} min · 90% até ${m.t.p90} min`} />
            ))}
          </ul>
        </Bloco>
        <Bloco titulo="Atrasos por dia" detalhe="Pedidos que ficaram prontos depois do horário prometido. Só entram os que têm os dois horários.">
          {atrasos.length === 0 ? <Vazio>Ainda não há pedidos com prazo e horário de pronto.</Vazio> : <Barras itens={atrasos.map(([d, g]) => ({ rotulo: `${d.slice(8)}/${d.slice(5, 7)}`, valor: g.atrasados, legenda: `${g.atrasados} de ${g.comPrazo}` }))} />}
        </Bloco>
        <Bloco titulo="Pedidos por hora do dia">
          {porHora.size === 0 ? <Vazio>Sem pedidos no período.</Vazio> : <Barras itens={[...porHora].sort().map(([h, n]) => ({ rotulo: `${h}h`, valor: n, legenda: String(n) }))} />}
        </Bloco>
      </div>
    </AppShell>
  );
}

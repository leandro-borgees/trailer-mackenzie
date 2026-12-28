"use client";

// Resultado por faixa de entrega + simulador de frete e pedido mínimo. Simular e revisar não mudam nada:
// só o botão Publicar, na revisão, grava a regra.
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AlertTriangle, ArrowRight, Info } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { EmptyState, Indicadores, PageHeader, Panel, Segmented } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { useToast } from "@/components/ui/toast/toast-context";
import { cn } from "@/lib/cn";
import { carregarFrete, publicarFaixa, salvarReferencia, type DadosFrete } from "@/lib/data/frete-margem-client";
import { normalizarFaixas } from "@/lib/entrega/faixas";
import { analisar, minimoVigente, simular, type LinhaFaixa } from "@/lib/entrega/margem";

const campo =
  "h-11 w-full min-w-0 rounded-md border border-admin-input bg-admin-card px-3 text-base text-admin-foreground placeholder:text-admin-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring disabled:bg-admin-muted sm:text-sm";
const rotulo = "mb-1.5 block text-sm font-bold";

const brl = (centavos: number | null) => (centavos === null ? "—" : (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const reais = (v: number) => brl(Math.round(v * 100));
const km = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const nomeFaixa = (l: Pick<LinhaFaixa, "faixa">) => (!l.faixa ? "Sem faixa identificada" : l.faixa.de === 0 ? `Até ${km(l.faixa.ate)} km` : `${km(l.faixa.de)} a ${km(l.faixa.ate)} km`);
const ped = (n: number) => `${n} ${n === 1 ? "pedido" : "pedidos"}`;

function ler(texto: string): number | null {
  const t = texto.trim().replace(/[R$\s]/g, "");
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) && n >= 0 && n <= 10000 ? Math.round(n * 100) / 100 : null;
}
const escrever = (n: number) => n.toFixed(2).replace(".", ",");

// só aparece sem Supabase configurado, com o selo "Demonstração"
const DEMO: DadosFrete = {
  faixasBanco: [{ ate_km: 2, taxa: 6 }, { ate_km: 4, taxa: 8 }, { ate_km: 6, taxa: 8 }],
  minimoGeral: 30,
  referencias: [],
  pedidos: [
    [0, 2, 6, 8, 37],
    [2, 4, 8, 12, 42],
    [4, 6, 8, 14, 46],
  ].map(([de, ate, frete, custo, itens], i) => ({ id: String(i), cancelado: false, estorno: null, de_km: de, ate_km: ate, distancia_km: ate, subtotal: 50, frete, taxa_pagamento: 0, custo_entrega: custo, custo_itens: itens })),
};

function Valor({ titulo, valor, nota, negativo }: { titulo: string; valor: string; nota?: string; negativo?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold text-admin-muted-foreground">{titulo}</dt>
      <dd className={cn("font-extrabold tabular-nums", negativo && "text-sit-erro")}>
        {valor}
        {negativo && <span className="block text-xs">Prejuízo</span>}
      </dd>
      {nota && <dd className="text-xs text-admin-muted-foreground">{nota}</dd>}
    </div>
  );
}

function subsidio(l: LinhaFaixa) {
  if (l.subsidioMedio === null) return { valor: "—", nota: "sem custo" };
  return { valor: brl(l.subsidioMedio), nota: l.excedenteMedio ? `excedente ${brl(l.excedenteMedio)}` : undefined };
}

export function FreteView({ lojaId, nomeLoja, demonstracao }: { lojaId: string; nomeLoja: string; demonstracao: boolean }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const { mostrarToast } = useToast();
  const [dias, setDias] = useState(30);
  const [estimados, setEstimados] = useState(false);
  const [dados, setDados] = useState<DadosFrete | "erro" | null>(demonstracao ? DEMO : null);
  const [escolhida, setEscolhida] = useState<number | null>(null);
  // o que o lojista digitou; null = ainda mostrando o valor vigente
  const [freteTxt, setFreteTxt] = useState<string | null>(null);
  const [minTxt, setMinTxt] = useState<string | null>(null);
  const [refTxt, setRefTxt] = useState<string | null>(null);
  const [geral, setGeral] = useState<boolean | null>(null);
  const [revisando, setRevisando] = useState(false);
  const [simulando, setSimulando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const recarregar = useCallback(() => {
    if (demonstracao) return Promise.resolve();
    return carregarFrete(lojaId, dias)
      .then(setDados)
      .catch((e) => {
        console.error(e);
        setDados("erro");
      });
  }, [lojaId, dias, demonstracao]);
  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  function trocarFaixa(ate: number) {
    setEscolhida(ate);
    setFreteTxt(null);
    setMinTxt(null);
    setRefTxt(null);
    setGeral(null);
  }

  const d = dados && dados !== "erro" ? dados : null;
  const faixas = d ? normalizarFaixas(d.faixasBanco) : [];
  const linhas = d ? analisar(d.pedidos, faixas, d.referencias, estimados) : [];
  const faixa = faixas.find((f) => f.ate_km === escolhida) ?? faixas[0];
  const linha = faixa ? linhas.find((l) => l.atual && l.faixa?.ate === faixa.ate_km) : undefined;

  const usaGeral = geral ?? faixa?.pedido_minimo === undefined;
  const minimoAtual = d && faixa ? minimoVigente(faixas, faixa.ate_km, d.minimoGeral) : 0;
  const novoFrete = freteTxt === null ? (faixa?.taxa ?? null) : ler(freteTxt);
  const novoMinimo = usaGeral ? (d?.minimoGeral ?? 0) : minTxt === null ? minimoAtual : ler(minTxt);
  const valido = novoFrete !== null && novoMinimo !== null;
  const sim = d && faixa && valido ? simular(d.pedidos, faixas, d.referencias, faixa.ate_km, novoFrete, novoMinimo, estimados) : null;
  const mudou = !!faixa && valido && (novoFrete !== faixa.taxa || (usaGeral ? faixa.pedido_minimo !== undefined : faixa.pedido_minimo !== novoMinimo));
  const referencia = d?.referencias.find((r) => r.ate_km === faixa?.ate_km);
  const nome = linha ? nomeFaixa(linha) : "";
  // resumo de todas as faixas: os três números saem da mesma base (pedidos com custo da entrega)
  const comCusto = linhas.reduce((s, l) => s + l.comCusto, 0);
  const media = (valor: (l: LinhaFaixa) => number) => (comCusto ? Math.round(linhas.reduce((s, l) => s + valor(l) * l.comCusto, 0) / comCusto) : null);
  const custoGeral = media((l) => l.custoMedio ?? 0);
  const margemGeral = media((l) => (l.excedenteMedio ?? 0) - (l.subsidioMedio ?? 0));
  const freteGeral = custoGeral === null || margemGeral === null ? null : custoGeral + margemGeral;
  const base = `${comCusto} de ${linhas.reduce((s, l) => s + l.pedidos, 0)} pedidos com custo`;

  async function publicar() {
    if (!d || !faixa || !valido || ocupado || demonstracao) return;
    setOcupado(true);
    try {
      await publicarFaixa(lojaId, faixa.ate_km, novoFrete, usaGeral ? null : novoMinimo, d);
      mostrarToast("Regra publicada. Já vale para os próximos pedidos.");
      setRevisando(false);
      trocarFaixa(faixa.ate_km);
      await recarregar();
    } catch (e) {
      const conflito = e instanceof Error && e.message === "entrega_regra_conflito";
      console.error(e);
      mostrarToast(conflito ? "A regra foi alterada em outra tela. Atualizei os valores: revise de novo." : "Não deu pra publicar. Tente de novo.", "erro");
      if (conflito) {
        setRevisando(false);
        await recarregar();
      }
    } finally {
      setOcupado(false);
    }
  }

  async function guardarReferencia() {
    if (!faixa || ocupado || demonstracao || refTxt === null) return;
    const valor = refTxt.trim() ? ler(refTxt) : null;
    if (refTxt.trim() && valor === null) return mostrarToast("Informe um valor válido.", "erro");
    setOcupado(true);
    try {
      await salvarReferencia(lojaId, faixa.ate_km, valor);
      setRefTxt(null);
      await recarregar();
      mostrarToast(valor === null ? "Custo de referência removido" : "Custo de referência salvo");
    } catch (e) {
      console.error(e);
      mostrarToast("Não deu pra salvar. Tente de novo.", "erro");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
    <div className="space-y-5">
      <PageHeader title="Frete e margem" />
      {demonstracao && <p className="w-fit rounded-md bg-admin-muted px-3 py-1 text-xs font-semibold">Demonstração</p>}

      {dados === null ? (
        <Panel className="p-8 text-center text-sm text-admin-muted-foreground">Carregando…</Panel>
      ) : !d ? (
        <Panel className="p-8 text-center text-sm text-admin-muted-foreground">Não deu pra carregar agora. Recarregue a página em instantes.</Panel>
      ) : faixas.length === 0 ? (
        <Panel>
          <EmptyState illustration="receipt" title="Nenhuma faixa de entrega cadastrada" description="Cadastre as faixas de distância em Ajustes > Loja > Entrega para ver o resultado por região." />
        </Panel>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Segmented items={["7 dias", "30 dias", "90 dias"]} value={`${dias} dias`} onChange={(v) => setDias(parseInt(v, 10))} />
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
              <input type="checkbox" className="size-5 accent-admin-primary" checked={estimados} onChange={(e) => setEstimados(e.target.checked)} />
              Incluir valores estimados
            </label>
          </div>

          <Indicadores
            itens={[
              { rotulo: "Custo médio", valor: brl(custoGeral), detalhe: base },
              { rotulo: "Frete cobrado", valor: brl(freteGeral), detalhe: "média por entrega" },
              { rotulo: "Margem do frete", valor: brl(margemGeral), detalhe: "por entrega", situacao: (margemGeral ?? 0) < 0 ? "erro" : undefined },
            ]}
          />

          <div className="space-y-4">
            <Panel className="p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-extrabold">Resultado por faixa de entrega</h2>
                <p className="text-xs text-admin-muted-foreground">Médias por pedido{estimados ? ", com estimativas" : ", só com custos reais"}</p>
              </div>

              <table className="mt-4 hidden w-full text-sm xl:table">
                <thead>
                  <tr className="bg-admin-muted text-left text-xs uppercase tracking-wide text-admin-muted-foreground">
                    <th className="rounded-l-lg p-2.5">Faixa</th>
                    <th className="p-2.5 text-right">Pedidos</th>
                    <th className="p-2.5 text-right">Frete cobrado</th>
                    <th className="p-2.5 text-right">Custo da entrega</th>
                    <th className="p-2.5 text-right">Subsídio</th>
                    <th className="rounded-r-lg p-2.5 text-right">Contribuição por pedido</th>
                  </tr>
                </thead>
                <tbody>
                  {linhas.map((l) => (
                    <tr key={l.chave} className={cn("border-b border-admin-border align-top last:border-0", (l.contribuicaoMedia ?? 0) < 0 && "bg-sit-erro-suave")}>
                      <th scope="row" className="p-2.5 text-left font-extrabold">
                        {nomeFaixa(l)}
                        {l.faixa && !l.atual && <span className="block text-xs font-semibold text-admin-muted-foreground">faixa antiga</span>}
                        {l.reagrupados > 0 && <span className="block text-xs font-semibold text-admin-muted-foreground">{ped(l.reagrupados)} reagrupado{l.reagrupados > 1 ? "s" : ""} pelas faixas de hoje</span>}
                      </th>
                      <td className="p-2.5 text-right tabular-nums">{l.pedidos}</td>
                      <td className="p-2.5 text-right tabular-nums">{brl(l.freteMedio)}</td>
                      <td className="p-2.5 text-right tabular-nums">
                        {brl(l.custoMedio)}
                        {l.custoPendente > 0 && <span className="block text-xs text-admin-muted-foreground">{l.custoPendente} pendente{l.custoPendente > 1 ? "s" : ""}</span>}
                      </td>
                      <td className="p-2.5 text-right tabular-nums">
                        {subsidio(l).valor}
                        {subsidio(l).nota && <span className="block text-xs text-admin-muted-foreground">{subsidio(l).nota}</span>}
                      </td>
                      <td className={cn("p-2.5 text-right font-extrabold tabular-nums", (l.contribuicaoMedia ?? 0) < 0 && "text-sit-erro")}>
                        <span
                          className={cn(
                            "inline-block rounded-[5px] px-2 py-0.5",
                            l.contribuicaoMedia !== null && (l.contribuicaoMedia < 0 ? "bg-sit-erro-suave" : "bg-sit-pronto-suave text-sit-pronto"),
                          )}
                        >
                          {brl(l.contribuicaoMedia)}
                        </span>
                        {(l.contribuicaoMedia ?? 0) < 0 && <span className="block text-xs">Prejuízo</span>}
                        <span className="block text-xs font-semibold text-admin-muted-foreground">
                          {l.comContribuicao} de {l.pedidos}
                          {l.estimado ? " · estimado" : ""}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <ul className="mt-4 space-y-3 xl:hidden">
                {linhas.map((l) => (
                  <li key={l.chave} className={cn("rounded-lg border border-admin-border p-3", (l.contribuicaoMedia ?? 0) < 0 && "bg-sit-erro-suave")}>
                    <p className="font-extrabold">
                      {nomeFaixa(l)} <span className="font-semibold text-admin-muted-foreground">· {ped(l.pedidos)}</span>
                    </p>
                    {l.faixa && !l.atual && <p className="text-xs text-admin-muted-foreground">Faixa antiga</p>}
                    {l.reagrupados > 0 && <p className="text-xs text-admin-muted-foreground">{ped(l.reagrupados)} reagrupado{l.reagrupados > 1 ? "s" : ""} pelas faixas de hoje</p>}
                    <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
                      <Valor titulo="Frete cobrado" valor={brl(l.freteMedio)} />
                      <Valor titulo="Custo da entrega" valor={brl(l.custoMedio)} nota={l.custoPendente ? `${l.custoPendente} pendente${l.custoPendente > 1 ? "s" : ""}` : undefined} />
                      <Valor titulo="Subsídio" {...subsidio(l)} />
                      <Valor titulo="Contribuição por pedido" valor={brl(l.contribuicaoMedia)} negativo={(l.contribuicaoMedia ?? 0) < 0} nota={`${l.comContribuicao} de ${l.pedidos}${l.estimado ? " · estimado" : ""}`} />
                    </dl>
                  </li>
                ))}
              </ul>

              {linhas
                .filter((l) => (l.contribuicaoMedia ?? 0) < 0)
                .map((l) => (
                  <p key={l.chave} className="mt-4 flex items-start gap-2 rounded-lg bg-sit-preparo-suave p-3 text-sm text-sit-preparo">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    <span>
                      <b>{nomeFaixa(l)}:</b> cada pedido deixa {brl(l.contribuicaoMedia)} em média
                      {l.subsidioMedio ? ` e a loja subsidia ${brl(l.subsidioMedio)} por entrega` : ""}.
                    </span>
                  </p>
                ))}

              <details className="mt-4 border-t border-admin-border text-xs text-admin-muted-foreground">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold">Como calculamos</summary>
                <div className="space-y-1">
                <p>
                  <b>Recorte:</b> pedidos de entrega do TeiFood com pagamento confirmado nos últimos {dias} dias. Retirada e entregas de marketplace ficam fora. Cancelados não entram nas médias
                  {linhas.some((l) => l.cancelados > 0) ? ` (${linhas.reduce((s, l) => s + l.cancelados, 0)} no período; estornos confirmados: ${linhas.reduce((s, l) => s + l.estornosFeitos, 0)}, pendentes: ${linhas.reduce((s, l) => s + l.estornosPendentes, 0)})` : ""}.
                </p>
                <p>
                  <b>Cobertura:</b> {linhas.reduce((s, l) => s + l.custosReais, 0)} com custo de entrega real, {linhas.reduce((s, l) => s + l.custosEstimados, 0)} com custo de referência e {linhas.reduce((s, l) => s + l.custoPendente, 0)} com custo pendente. A contribuição também precisa do custo dos produtos (cadastrado em Promoções &gt; Simular oferta antes da venda); sem a taxa de pagamento, ela conta como estimada.
                </p>
                </div>
              </details>
            </Panel>

            {!simulando ? (
              <Button variant="aceitar" className="h-12 w-full sm:w-auto" onClick={() => setSimulando(true)}>
                Simular novo frete
              </Button>
            ) : (
            <Panel className="p-4">
              <h2 className="text-base font-extrabold">Simulador de frete</h2>
              <div className="mt-3 grid items-start gap-4 lg:grid-cols-2">
                <div className="min-w-0 space-y-4">
                <label className="block">
                  <span className={rotulo}>Faixa</span>
                  <select className={campo} value={faixa.ate_km} onChange={(e) => trocarFaixa(Number(e.target.value))}>
                    {faixas.map((f, i) => (
                      <option key={f.ate_km} value={f.ate_km}>
                        {nomeFaixa({ faixa: { de: i ? faixas[i - 1].ate_km : 0, ate: f.ate_km } })}
                      </option>
                    ))}
                  </select>
                </label>

                <div>
                  <div className="mb-1.5 flex items-baseline justify-between gap-2">
                    <label className="text-sm font-bold" htmlFor="sim-frete">Novo frete</label>
                    <span className="text-xs text-admin-muted-foreground">hoje {reais(faixa.taxa)}</span>
                  </div>
                  <input id="sim-frete" className={campo} inputMode="decimal" value={freteTxt ?? escrever(faixa.taxa)} onChange={(e) => setFreteTxt(e.target.value)} />
                </div>

                <div>
                  <div className="mb-1.5 flex items-baseline justify-between gap-2">
                    <label className="text-sm font-bold" htmlFor="sim-minimo">Pedido mínimo</label>
                    <span className="text-xs text-admin-muted-foreground">
                      hoje {reais(minimoAtual)} ({faixa.pedido_minimo === undefined ? "geral" : "desta faixa"})
                    </span>
                  </div>
                  <input id="sim-minimo" className={campo} inputMode="decimal" disabled={usaGeral} value={usaGeral ? escrever(d.minimoGeral) : (minTxt ?? escrever(minimoAtual))} onChange={(e) => setMinTxt(e.target.value)} />
                  <label className="mt-1 flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" className="size-5 accent-acao" checked={usaGeral} onChange={(e) => setGeral(e.target.checked)} />
                    Usar o mínimo geral da loja ({reais(d.minimoGeral)})
                  </label>
                  <p className="text-xs text-admin-muted-foreground">Conta os itens depois das promoções e com complementos, sem o frete. É a mesma base do checkout.</p>
                </div>

                <div>
                  <label className={rotulo} htmlFor="sim-ref">Custo de referência desta faixa (opcional)</label>
                  <div className="flex gap-2">
                    <input id="sim-ref" className={campo} inputMode="decimal" placeholder="Ex.: 12,00" value={refTxt ?? (referencia ? escrever(referencia.custo) : "")} onChange={(e) => setRefTxt(e.target.value)} />
                    <Button variant="outline" className="h-11" disabled={refTxt === null || ocupado || demonstracao} onClick={guardarReferencia}>
                      Salvar
                    </Button>
                  </div>
                  <p className="mt-1.5 text-xs text-admin-muted-foreground">Usado só nos pedidos sem custo real, e sempre marcado como estimado. O custo real você informa no detalhe do pedido.</p>
                </div>
                </div>

                <div className="min-w-0">
                {!valido ? (
                  <p className="text-sm font-semibold text-admin-destructive">Informe valores de R$ 0,00 a R$ 10.000,00.</p>
                ) : sim && sim.pedidos === 0 ? (
                  <p className="rounded-lg bg-admin-muted p-3 text-sm">Nenhum pedido pago nesta faixa nos últimos {dias} dias. Você pode publicar a regra, mas não há histórico pra simular.</p>
                ) : sim ? (
                  <div className="space-y-3 rounded-lg bg-admin-muted p-4" aria-live="polite">
                    <div>
                      <p className="text-sm">Contribuição por pedido elegível{sim.estimado ? " (com estimativas)" : ""}</p>
                      {sim.amostra > 0 ? (
                        <>
                          <p className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-extrabold tabular-nums">
                            <span className={cn((sim.atualMedia ?? 0) < 0 && "text-sit-erro")}>{brl(sim.atualMedia)}</span>
                            <ArrowRight className="size-5" aria-label="para" />
                            <span className={cn((sim.cenarioMedia ?? 0) < 0 && "text-sit-erro")}>{brl(sim.cenarioMedia)}</span>
                          </p>
                          <p className="mt-1 text-xs text-admin-muted-foreground">
                            {sim.amostra === 1 ? "O mesmo pedido" : `Os mesmos ${sim.amostra} pedidos`}: total de {brl(sim.atualTotal)} hoje e {brl(sim.cenarioTotal)} no cenário. Custo dos produtos e da entrega mantidos; a taxa de pagamento registrada acompanha o total.
                          </p>
                        </>
                      ) : (
                        <p className="mt-1 text-sm font-semibold">Sem pedidos elegíveis com todos os custos{estimados ? "" : " reais"} pra calcular.</p>
                      )}
                    </div>
                    <div className="border-t border-admin-border pt-3 text-sm">
                      <p>
                        Com mínimo de {reais(novoMinimo)}: <b>{sim.passam} de {sim.pedidos}</b> passariam e <b>{sim.abaixo}</b> {sim.abaixo === 1 ? "ficaria" : "ficariam"} abaixo.
                      </p>
                      {sim.elegiveisSemDados > 0 && <p className="mt-1 text-xs text-admin-muted-foreground">{ped(sim.elegiveisSemDados)} elegíve{sim.elegiveisSemDados > 1 ? "is" : "l"} fora da média por falta de dados.</p>}
                      {sim.excluidosComDados > 0 && <p className="mt-1 text-xs text-admin-muted-foreground">Os que ficariam abaixo somam hoje {brl(sim.excluidosContribuicao)} de contribuição ({ped(sim.excluidosComDados)}). A média pode subir e o total cair.</p>}
                    </div>
                    <p className="flex items-start gap-1.5 text-xs text-admin-muted-foreground">
                      <Info className="mt-0.5 size-3.5 shrink-0" /> Simulação sobre pedidos que já aconteceram. Não prevê quantos clientes continuariam comprando.
                    </p>
                  </div>
                ) : null}

                </div>
                <div className="space-y-1.5 border-t border-admin-border pt-4 lg:col-span-2">
                  <Button className="h-12 w-full" disabled={!mudou} onClick={() => setRevisando(true)}>
                    Revisar alteração
                  </Button>
                  <p className="flex items-center gap-1.5 text-xs text-admin-muted-foreground">
                    <Info className="size-3.5 shrink-0" /> A regra atual continua ativa até você publicar.
                  </p>
                </div>
              </div>
            </Panel>
            )}
          </div>
        </>
      )}

      {faixa && d && valido && (
        <Dialog open={revisando} onOpenChange={setRevisando}>
          <DialogContent>
            <DialogHeader className="text-left">
              <DialogTitle>Revisar alteração</DialogTitle>
              <DialogDescription>Faixa {nome || `até ${km(faixa.ate_km)} km`}. Nada muda até você publicar.</DialogDescription>
            </DialogHeader>
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="font-bold">Frete</dt>
                <dd className="text-right tabular-nums">{reais(faixa.taxa)} → <b>{reais(novoFrete)}</b></dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="font-bold">Pedido mínimo</dt>
                <dd className="text-right tabular-nums">
                  {reais(minimoAtual)} ({faixa.pedido_minimo === undefined ? "geral" : "da faixa"}) → <b>{reais(novoMinimo)}</b> ({usaGeral ? "geral" : "da faixa"})
                </dd>
              </div>
              <div className="rounded-lg bg-admin-muted p-3">
                <p>O mínimo é comparado com o subtotal dos itens depois das promoções e com complementos, sem o frete.</p>
                {sim && sim.pedidos > 0 && <p className="mt-2">Dos {ped(sim.pedidos)} desta faixa nos últimos {dias} dias, {sim.passam} {sim.passam === 1 ? "passaria" : "passariam"} e {sim.abaixo} {sim.abaixo === 1 ? "ficaria" : "ficariam"} abaixo.</p>}
                <p className="mt-2">Vale para pedidos novos. Pedidos já feitos não mudam, e quem estiver com o checkout aberto confirma o novo total antes de pagar.</p>
              </div>
            </dl>
            <DialogFooter className="gap-2">
              <Button variant="outline" className="h-11" onClick={() => setRevisando(false)}>Cancelar</Button>
              <Button className="h-11" disabled={ocupado || demonstracao} onClick={publicar}>Publicar regra</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
    </AppShell>
  );
}

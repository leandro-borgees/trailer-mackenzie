"use client";

import { NomeCanal } from "@/components/admin/mesaviva/origem-badge";
import { SeletorCanal } from "@/components/admin/mesaviva/seletor-canal";
import { useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FileUp } from "lucide-react";
import { OrigemBadge } from "@/components/admin/mesaviva/origem-badge";
import { Abas, EmptyState, FUNDO_SITUACAO, KpiCard, Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Input } from "@/components/ui/shadcn/input";
import { dataSP } from "@/lib/fuso";
import { somarDias } from "@/lib/financas/periodo";
import { formatMoney, plural } from "@/lib/format";
import { baixarCSV } from "@/lib/csv";
import { indicadores, ROTULO_STATUS, type Repasse, type StatusRepasse } from "@/lib/financas/conciliacao";
import { MODELO_CSV, ORIGENS, ROTULO_ORIGEM, type OrigemExtrato } from "@/lib/financas/extrato";
import type { DadosConciliacao } from "@/lib/data/conciliacao";

const CAMPO = "min-h-11 w-full max-w-full rounded-md border border-admin-input bg-admin-card px-2 py-1.5 sm:min-h-9";
const brl = (c: number) => formatMoney(c / 100);
const sinal = (c: number) => (c > 0 ? "+" : c < 0 ? "−" : "") + brl(Math.abs(c));
const dataBR = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const COR: Record<StatusRepasse, string> = {
  conciliado: FUNDO_SITUACAO.pronto,
  a_receber: FUNDO_SITUACAO.pendente,
  vencido: FUNDO_SITUACAO.erro,
  diferenca: FUNDO_SITUACAO.erro,
  sem_vinculo: FUNDO_SITUACAO.preparo,
  dados_insuficientes: FUNDO_SITUACAO.concluido,
};

const OPCOES_ORIGEM = ORIGENS.map((o) => ({ valor: o as string, rotulo: ROTULO_ORIGEM[o], origem: o === "ifood" || o === "99food" ? (o as string) : undefined }));

function Selo({ s }: { s: StatusRepasse }) {
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${COR[s]}`}>{ROTULO_STATUS[s]}</span>;
}

export function ConciliacaoView({ lojaSlug, dados, demonstracao }: { lojaSlug: string; dados: DadosConciliacao; demonstracao?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const hoje = dataSP(new Date());
  const origemF = sp.get("origem") ?? "todas";
  const statusF = sp.get("status") ?? "todos";
  const contaF = sp.get("conta") ?? "todas";
  const nomeConta = (id?: string | null) => ((dados.contas?.length ?? 0) > 1 ? dados.contas!.find((c) => c.id === id)?.nome : undefined);
  const base = sp.get("base") === "repasse" ? "repasse" : "previsto";
  const de = sp.get("de") ?? somarDias(hoje, -29);
  const ate = sp.get("ate") ?? hoje;
  const abertoId = sp.get("repasse");
  const [importar, setImportar] = useState(false);
  const verParam = sp.get("ver");
  const ver = verParam === "pendencias" || verParam === "extratos" ? verParam : "canais";

  const mudar = (k: string, v: string | null) => {
    const p = new URLSearchParams(sp.toString());
    if (v === null || v === "") p.delete(k);
    else p.set(k, v);
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  };

  const filtrados = useMemo(
    () =>
      dados.repasses.filter((r) => {
        if (origemF !== "todas" && r.origem !== origemF) return false;
        if (statusF !== "todos" && r.status !== statusF) return false;
        if (contaF !== "todas" && r.integracaoId !== contaF) return false;
        const d = base === "repasse" ? r.dataRepasse : (r.previstoPara ?? r.dataRepasse);
        return !!d && d >= de && d <= ate;
      }),
    [dados.repasses, origemF, statusF, contaF, base, de, ate],
  );
  const ind = indicadores(filtrados);
  const porOrigem = ORIGENS.map((o) => ({ o, rs: filtrados.filter((r) => r.origem === o) })).filter((x) => x.rs.length > 0);
  const pendentes = filtrados.filter((r) => r.status !== "conciliado");
  const aberto = dados.repasses.find((r) => r.id === abertoId) ?? null;

  if (!dados.disponivel) {
    return (
      <Panel>
        <div className="p-6">
          <EmptyState title="Conciliação indisponível agora" description="Fale com o suporte. O Resumo continua funcionando." />
        </div>
      </Panel>
    );
  }

  return (
    <div className="space-y-5">
      {demonstracao && <p className="w-fit rounded-md bg-admin-muted px-3 py-1 text-xs font-semibold">Demonstração</p>}
      {dados.lancamentos.length === 0 && (
        <Panel><div className="p-5 text-sm">Nenhum extrato importado ainda. Use <b>Importar extrato</b> para começar; sem extrato, nada aqui é marcado como recebido.</div></Panel>
      )}

      {(dados.lancamentos.length > 0 || dados.repasses.length > 0) && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&_p]:whitespace-nowrap max-sm:[&_p]:text-lg">
            <KpiCard label="Esperado" value={brl(ind.esperado)} />
            <KpiCard label="Confirmado" value={brl(ind.confirmado)} situacao="pronto" />
            <KpiCard label="A receber" value={brl(ind.aReceber)} situacao={ind.aReceber > 0 ? "pendente" : undefined} />
            <KpiCard label="Diferenças a conferir" value={brl(ind.divergencia)} situacao={ind.divergencia > 0 ? "erro" : undefined} />
          </div>
          <p className="text-xs text-admin-muted-foreground">Esperado conta só repasses com valor conhecido; confirmado é o dinheiro que consta no extrato.</p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Abas
          valor={ver}
          onChange={(v) => mudar("ver", v === "canais" ? null : v)}
          itens={[
            { valor: "canais", rotulo: "Canais" },
            { valor: "pendencias", rotulo: "Pendências", contador: pendentes.length },
            { valor: "extratos", rotulo: "Extratos" },
          ]}
        />
        <Button onClick={() => setImportar(true)} className="w-full sm:w-auto"><FileUp className="mr-1 h-4 w-4" />Importar extrato</Button>
      </div>

      {ver !== "extratos" && (<>
        <div className="flex flex-wrap items-end gap-3 text-sm">
          <label className="grid flex-1 gap-1 sm:flex-none">Origem
            <SeletorCanal rotulo="Origem" value={origemF} onChange={(v) => mudar("origem", v === "todas" ? null : v)} opcoes={[{ valor: "todas", rotulo: "Todas" }, ...OPCOES_ORIGEM]} />
          </label>
          <label className="grid flex-1 gap-1 sm:flex-none">Situação
            <select className={CAMPO} value={statusF} onChange={(e) => mudar("status", e.target.value === "todos" ? null : e.target.value)}>
              <option value="todos">Todas</option>
              {(Object.keys(ROTULO_STATUS) as StatusRepasse[]).map((s) => <option key={s} value={s}>{ROTULO_STATUS[s]}</option>)}
            </select>
          </label>
          <details className="w-full" open={contaF !== "todas" || base !== "previsto"}>
            <summary className="cursor-pointer py-1 font-semibold">Mais filtros</summary>
            <div className="mt-2 flex flex-wrap items-end gap-3">
              {(dados.contas?.length ?? 0) > 1 && (
                <label className="grid gap-1">Conta
                  <SeletorCanal rotulo="Conta" value={contaF} onChange={(v) => mudar("conta", v === "todas" ? null : v)} opcoes={[{ valor: "todas", rotulo: "Todas" }, ...dados.contas!.map((c) => ({ valor: c.id, rotulo: c.nome, origem: c.provedor }))]} />
                </label>
              )}
              <label className="grid max-w-full gap-1">Data usada
                <select className={CAMPO} value={base} onChange={(e) => mudar("base", e.target.value === "previsto" ? null : e.target.value)}>
                  <option value="previsto">Data prevista do repasse</option>
                  <option value="repasse">Data em que o dinheiro entrou</option>
                </select>
              </label>
            </div>
          </details>
        </div>
        <p className="text-xs text-admin-muted-foreground">
          Datas no fuso {dados.fuso}. {base === "previsto" ? "Repasses filtrados pela data prevista (ou, sem ela, pela data do lançamento)." : "Repasses filtrados pela data em que o dinheiro entrou no extrato."}
        </p>

      {ver === "canais" ? (
        <Panel>
          <PanelHeader title="Repasses por canal" />
          {porOrigem.length === 0 ? (
            <p className="p-6 text-center text-sm text-admin-muted-foreground">Nenhum repasse neste filtro.</p>
          ) : (
            <div className="overflow-x-auto">
            <table className="w-full text-sm max-md:block">
              <thead className="bg-admin-muted/50 text-left text-xs uppercase text-admin-muted-foreground max-md:hidden">
                <tr>{["Canal", "Esperado", "Recebido", "A receber", "Diferença", "Status"].map((t) => <th key={t} className="px-4 py-3 font-semibold">{t}</th>)}</tr>
              </thead>
              <tbody className="max-md:block">
                {porOrigem.map(({ o, rs }) => {
                  const i = indicadores(rs);
                  const aRevisar = rs.filter((r) => r.status !== "conciliado").length;
                  const celula = "px-4 py-3 tabular-nums max-md:flex max-md:items-center max-md:justify-between max-md:gap-3 max-md:py-1 max-md:before:text-xs max-md:before:text-admin-muted-foreground max-md:before:content-[attr(data-rotulo)]";
                  return (
                    <tr key={o} className="border-t border-admin-border max-md:block max-md:py-2">
                      <td className="px-4 py-3 font-semibold max-md:block max-md:py-1">{o === "ifood" || o === "99food" ? <OrigemBadge origem={o} limpo /> : ROTULO_ORIGEM[o]}</td>
                      <td data-rotulo="Esperado" className={celula}>{brl(i.esperado)}</td>
                      <td data-rotulo="Recebido" className={celula}>{brl(i.confirmado)}</td>
                      <td data-rotulo="A receber" className={celula}>{brl(i.aReceber)}</td>
                      <td data-rotulo="Diferença" className={celula}>{brl(i.divergencia)}</td>
                      <td data-rotulo="Status" className={celula}>
                        <span className={`inline-flex whitespace-nowrap rounded-[5px] px-2.5 py-1 text-xs font-bold ${aRevisar ? FUNDO_SITUACAO.preparo : FUNDO_SITUACAO.pronto}`}>{aRevisar ? `${aRevisar} a revisar` : "Conciliado"}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          )}
        </Panel>
      ) : (
        <Panel>
          <PanelHeader title="Pendências" description={`${pendentes.length} ${pendentes.length === 1 ? "item" : "itens"} para acompanhar`} />
          <ul className="divide-y divide-admin-border">
            {pendentes.length === 0 && <li className="p-5 text-sm text-admin-muted-foreground">Nada pendente neste filtro.</li>}
            {pendentes.slice(0, 100).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2"><b><NomeCanal texto={ROTULO_ORIGEM[r.origem]} /></b>{nomeConta(r.integracaoId) && <span>· {nomeConta(r.integracaoId)}</span>}<span>· {r.chave ? `Repasse ${r.chave}` : "Lançamento solto"}</span><Selo s={r.status} /></div>
                  <p className="text-xs text-admin-muted-foreground">
                    Esperado {r.esperadoCentavos === null ? "—" : brl(r.esperadoCentavos)} · recebido {r.confirmadoCentavos === null ? "—" : brl(r.confirmadoCentavos)}
                    {r.diferencaCentavos ? ` · ${sinal(r.diferencaCentavos)} a conferir` : ""}
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => mudar("repasse", r.id)}>Conferir repasse</Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      </>)}

      {ver === "extratos" && (
        <Panel>
          <PanelHeader title="Extratos importados" />
          <ul className="divide-y divide-admin-border text-sm">
            {dados.lotes.length === 0 && <li className="p-5 text-admin-muted-foreground">Nenhum arquivo importado.</li>}
            {dados.lotes.map((l) => <LoteLinha key={l.id} lojaSlug={lojaSlug} lote={l} />)}
          </ul>
        </Panel>
      )}

      <DetalheRepasse lojaSlug={lojaSlug} repasse={aberto} dados={dados} fechar={() => mudar("repasse", null)} />
      <ImportarExtrato contas={dados.contas ?? []} lojaSlug={lojaSlug} aberto={importar} fechar={() => setImportar(false)} />
    </div>
  );
}

async function chamar(corpo: Record<string, unknown>) {
  const r = await fetch("/api/financas/conciliacao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw new Error(j.error ?? "Não foi possível concluir.");
}

function LoteLinha({ lojaSlug, lote }: { lojaSlug: string; lote: DadosConciliacao["lotes"][number] }) {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const desfazer = async () => {
    const motivo = window.prompt("Por que desfazer este extrato? (o original fica guardado)");
    if (!motivo) return;
    try { await chamar({ lojaSlug, acao: "desfazer", loteId: lote.id, motivo }); router.refresh(); } catch (e) { setErro((e as Error).message); }
  };
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
      <span className={lote.desfeito ? "text-admin-muted-foreground line-through" : ""}>{ROTULO_ORIGEM[lote.origem as OrigemExtrato] ?? lote.origem} · {lote.nome} · {dataBR(lote.ini)} a {dataBR(lote.fim)} · {lote.novas} novas, {lote.duplicadas} já existentes</span>
      {!lote.desfeito && <Button variant="outline" size="sm" onClick={desfazer}>Desfazer</Button>}
      {erro && <span className="w-full text-xs text-sit-erro">{erro}</span>}
    </li>
  );
}

function DetalheRepasse({ lojaSlug, repasse, dados, fechar }: { lojaSlug: string; repasse: Repasse | null; dados: DadosConciliacao; fechar: () => void }) {
  const router = useRouter();
  const [nota, setNota] = useState("");
  const [motivo, setMotivo] = useState("");
  const [pedido, setPedido] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const rodar = async (corpo: Record<string, unknown>) => {
    setOcupado(true); setErro(null);
    try { await chamar({ lojaSlug, ...corpo }); setNota(""); setMotivo(""); setPedido(""); router.refresh(); } catch (e) { setErro((e as Error).message); } finally { setOcupado(false); }
  };
  if (!repasse) return <Dialog open={false} onOpenChange={() => {}}><DialogContent className="hidden" /></Dialog>;
  const lancs = dados.lancamentos.filter((l) => repasse.lancamentoIds.includes(l.id));
  const peds = dados.pedidos.filter((p) => repasse.pedidoIds.includes(p.id));
  const notas = dados.revisoes.filter((r) => r.repasseId === repasse.id);
  return (
    <Dialog open onOpenChange={(v) => !v && fechar()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader className="text-left">
          <DialogTitle>{ROTULO_ORIGEM[repasse.origem]} · {repasse.chave ? `Repasse ${repasse.chave}` : "Lançamento solto"}</DialogTitle>
          <DialogDescription><Selo s={repasse.status} /></DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-3 gap-2 text-sm">
          <div><dt className="text-xs text-admin-muted-foreground">Esperado</dt><dd className="font-semibold">{repasse.esperadoCentavos === null ? "Dados insuficientes" : brl(repasse.esperadoCentavos)}</dd><dd className="text-xs text-admin-muted-foreground">{repasse.esperadoFonte === "extrato" ? "do extrato (previsto)" : repasse.esperadoFonte === "pedidos" ? "dos pedidos (estimado)" : ""}</dd></div>
          <div><dt className="text-xs text-admin-muted-foreground">Confirmado</dt><dd className="font-semibold">{repasse.confirmadoCentavos === null ? "Ainda não entrou" : brl(repasse.confirmadoCentavos)}</dd><dd className="text-xs text-admin-muted-foreground">evidência: extrato importado</dd></div>
          <div><dt className="text-xs text-admin-muted-foreground">Diferença</dt><dd className="font-semibold">{repasse.diferencaCentavos === null ? "—" : repasse.diferencaCentavos === 0 ? "R$ 0,00" : sinal(repasse.diferencaCentavos)}</dd></div>
        </dl>
        {repasse.previstoPara && <p className="text-xs text-admin-muted-foreground">Previsto para {dataBR(repasse.previstoPara)}{repasse.dataRepasse ? ` · entrou em ${dataBR(repasse.dataRepasse)}` : ""}</p>}
        {repasse.composicao.length > 0 && (
          <ul className="space-y-1 text-sm">{repasse.composicao.map((c) => <li key={c.rotulo} className="flex justify-between"><span>{c.rotulo}</span><span>{sinal(c.centavos)}</span></li>)}</ul>
        )}
        {repasse.faltando.length > 0 && <p className="rounded-md bg-admin-muted p-2 text-xs">Falta para concluir: {repasse.faltando.join("; ")}.</p>}
        {repasse.semDistribuicao && <p className="rounded-md bg-admin-muted p-2 text-xs">O extrato trouxe só o total deste repasse: não sabemos quanto coube a cada pedido, então nada foi distribuído.</p>}

        <p className="text-xs font-semibold">Lançamentos do extrato</p>
        <ul className="divide-y divide-admin-border text-sm">
          {lancs.map((l) => (
            <li key={l.id} className="space-y-1 py-2">
              <div className="flex flex-wrap justify-between gap-2"><span>{dataBR(l.data)} · {l.tipo}{l.descricao ? ` · ${l.descricao}` : ""}</span><b>{sinal(l.valorCentavos)}</b></div>
              <p className="text-xs text-admin-muted-foreground">Arquivo {l.loteNome}, linha {l.linha} · valor original “{l.bruto.valor}”{l.possivelDuplicidade ? " · possível duplicidade (linhas iguais)" : ""}{l.vinculo ? ` · vínculo manual: ${l.vinculo.motivo}` : ""}</p>
              {(repasse.status === "sem_vinculo" || l.vinculo) && (
                l.vinculo ? <Button variant="outline" size="sm" disabled={ocupado} onClick={() => { const m = window.prompt("Motivo para desfazer o vínculo:"); if (m) void rodar({ acao: "desvincular", lancamentoId: l.id, motivo: m }); }}>Desfazer vínculo</Button> : (
                  <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                    <Input placeholder="Pedido (código)" value={pedido} onChange={(e) => setPedido(e.target.value)} />
                    <Input placeholder="Motivo do vínculo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                    <Button size="sm" disabled={ocupado} onClick={() => void rodar({ acao: "vincular", lancamentoId: l.id, pedido, motivo })}>Vincular</Button>
                  </div>
                )
              )}
            </li>
          ))}
        </ul>
        {peds.length > 0 && (
          <>
            <p className="text-xs font-semibold">Pedidos citados</p>
            <ul className="text-sm">{peds.map((p) => <li key={p.id} className="flex justify-between"><span>#{p.codigo} · {dataBR(p.data)}</span><span>{brl(p.valorCentavos)} · taxa {p.taxaCentavos === null ? "desconhecida" : brl(p.taxaCentavos)}{p.comissaoCentavos ? ` · TeiFood ${brl(p.comissaoCentavos)}` : ""}</span></li>)}</ul>
          </>
        )}
        <p className="text-xs font-semibold">Anotações de revisão</p>
        <p className="text-xs text-admin-muted-foreground">Uma anotação registra o que você conferiu, mas não confirma o recebimento.</p>
        <ul className="space-y-1 text-sm">{notas.map((n, i) => <li key={i}>{new Date(n.criadoEm).toLocaleString("pt-BR", { timeZone: dados.fuso })} — {n.nota}</li>)}</ul>
        <div className="flex gap-2">
          <Input placeholder="Escreva uma anotação" value={nota} onChange={(e) => setNota(e.target.value)} />
          <Button disabled={ocupado} onClick={() => void rodar({ acao: "revisar", repasseId: repasse.id, nota })}>Anotar</Button>
        </div>
        {erro && <p className="text-sm text-sit-erro">{erro}</p>}
      </DialogContent>
    </Dialog>
  );
}

interface Previa { periodo_ini: string | null; periodo_fim: string | null; validas: number; novas: number; duplicadas: number; possiveis_duplicidades: number; arquivo_ja_importado: boolean; confirmado: boolean; erros: { linha: number; motivo: string }[] }

function ImportarExtrato({ lojaSlug, contas, aberto, fechar }: { lojaSlug: string; contas: { id: string; nome: string; provedor: string }[]; aberto: boolean; fechar: () => void }) {
  const router = useRouter();
  const [origem, setOrigem] = useState<OrigemExtrato | "">("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [conta, setConta] = useState("");
  const contasDaOrigem = contas.filter((c) => c.provedor === origem);
  const pedeConta = contasDaOrigem.length > 1;
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const enviar = async (confirmar: boolean) => {
    if (!origem || !arquivo) return setErro("Escolha a origem e o arquivo.");
    if (pedeConta && !conta) return setErro("Escolha de qual conta é este extrato.");
    setOcupado(true); setErro(null);
    const f = new FormData();
    f.set("lojaSlug", lojaSlug); f.set("origem", origem); f.set("arquivo", arquivo); f.set("confirmar", confirmar ? "1" : "0");
    if (pedeConta) f.set("conta", conta);
    try {
      const r = await fetch("/api/financas/extrato", { method: "POST", body: f });
      const j = (await r.json().catch(() => ({}))) as Previa & { error?: string };
      if (!r.ok) { setErro(j.error ?? "Não foi possível ler o arquivo."); setPrevia(j.erros ? { ...(j as Previa) } : null); return; }
      setPrevia(j);
      if (confirmar) { router.refresh(); }
    } finally { setOcupado(false); }
  };
  const reiniciar = () => { setPrevia(null); setArquivo(null); setErro(null); fechar(); };
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && reiniciar()}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogHeader className="text-left">
          <DialogTitle>Importar extrato</DialogTitle>
          <DialogDescription>CSV padrão TeiFood, separado por “;”, até 2 MB e 5.000 linhas.</DialogDescription>
        </DialogHeader>
        {!previa?.confirmado ? (
          <div className="space-y-3 text-sm">
            <label className="grid gap-1">1. Origem do extrato
              <SeletorCanal rotulo="Origem do extrato" value={origem} onChange={(v) => { setOrigem(v as OrigemExtrato); setConta(""); setPrevia(null); }} opcoes={[{ valor: "", rotulo: "Escolha…" }, ...OPCOES_ORIGEM]} />
            </label>
            {pedeConta && (
              <label className="grid gap-1">Conta
                <SeletorCanal rotulo="Conta" value={conta} onChange={(v) => { setConta(v); setPrevia(null); }} opcoes={[{ valor: "", rotulo: "Escolha…" }, ...contasDaOrigem.map((c) => ({ valor: c.id, rotulo: c.nome, origem: c.provedor }))]} />
              </label>
            )}
            <label className="grid gap-1">2. Arquivo CSV
              <input type="file" accept=".csv,text/csv" className="text-sm file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-borda-forte file:bg-admin-card file:px-4 file:text-sm file:font-bold file:text-admin-foreground" onChange={(e) => { setArquivo(e.target.files?.[0] ?? null); setPrevia(null); }} />
            </label>
            <details className="rounded-md bg-admin-muted p-2 text-xs">
              <summary className="cursor-pointer font-semibold">Como preencher</summary>
              <p className="mt-1">Obrigatórias: <b>data</b> (dd/mm/aaaa ou aaaa-mm-dd), <b>tipo</b> (previsto, repasse, taxa, estorno, ajuste), <b>valor</b> (reais, vírgula ou ponto, até 2 casas). Opcionais: sentido (credito/debito), descricao, id_externo (id estável do provedor, evita duplicidade), repasse (agrupa linhas), pedido, previsto_para. Sem “sentido”: repasse e previsto são crédito; taxa e estorno são débito; ajuste precisa de sentido ou sinal no valor.</p>
              <Button variant="outline" size="sm" className="mt-2" onClick={() => baixarCSV("modelo-extrato-mesaviva.csv", MODELO_CSV.split("\r\n").map((l) => l.split(";")))}>Baixar modelo</Button>
            </details>
            <Button disabled={ocupado || !origem || !arquivo} onClick={() => void enviar(false)}>3. Ver prévia</Button>
            {erro && <p className="text-sit-erro">{erro}</p>}
            {previa && (
              <div className="space-y-2 rounded-md border border-admin-border p-3">
                <p>Período: {dataBR(previa.periodo_ini)} a {dataBR(previa.periodo_fim)} · <b>{previa.validas}</b> linhas válidas</p>
                <p><b>{previa.novas}</b> novas · <b>{previa.duplicadas}</b> já importadas (ignoradas){previa.possiveis_duplicidades > 0 ? ` · ${previa.possiveis_duplicidades} possível(is) duplicidade (linhas iguais sem id)` : ""}</p>
                {previa.arquivo_ja_importado && <p className="text-sit-pendente">Este mesmo arquivo já foi importado: nada será gravado de novo.</p>}
                {previa.erros.length > 0 && (
                  <div><p className="font-semibold text-sit-erro">{plural(previa.erros.length, "linha com erro (não será importada)", "linhas com erro (não serão importadas)")}</p>
                    <ul className="max-h-40 overflow-y-auto text-xs">{previa.erros.slice(0, 100).map((e, i) => <li key={i}>Linha {e.linha}: {e.motivo}</li>)}</ul></div>
                )}
                <Button disabled={ocupado || previa.novas === 0 || previa.arquivo_ja_importado} onClick={() => void enviar(true)}>4. Confirmar importação de {previa.novas} linhas</Button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            <p className="font-semibold text-sit-pronto">Extrato importado: {previa.novas} linhas novas, {previa.duplicadas} já existiam.</p>
            <Button onClick={reiniciar}>Fechar</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

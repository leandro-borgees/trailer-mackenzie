"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { OrigemBadge } from "@/components/admin/mesaviva/origem-badge";
import { Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import type { GrupoResumo, ResumoCanais } from "@/lib/data/conciliacao";
import { formatMoney } from "@/lib/format";
import { somarDias } from "@/lib/financas/periodo";

const brl = (c: number) => formatMoney(c / 100);
const NOME_GATEWAY: Record<string, string> = { mercado_pago: "Mercado Pago", pagbank: "PagBank" };
const nomeCanal = (c: string) => (c === "ifood" ? "iFood" : c === "99food" ? "99Food" : c === "banco" ? "Banco" : "Site próprio");
const dataBR = (d: string) => d.split("-").reverse().join("/");

function Nome({ g }: { g: GrupoResumo }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <OrigemBadge origem={g.canal} />
      <span className="font-medium">{nomeCanal(g.canal)}</span>
      {g.gateway && <span className="rounded bg-admin-muted px-1.5 py-0.5 text-xs text-admin-muted-foreground">{NOME_GATEWAY[g.gateway] ?? g.gateway}</span>}
    </span>
  );
}

function Liquido({ g }: { g: GrupoResumo }) {
  if (g.liquidoEsperadoCentavos === null) return <span className="text-xs text-admin-muted-foreground">Dados insuficientes</span>;
  return <span className="font-semibold">{brl(g.liquidoEsperadoCentavos)} <span className="text-xs font-normal text-admin-muted-foreground">(esperado)</span></span>;
}

/** Resumo por canal: venda bruta, desconto da loja, taxas, frete e líquido esperado, com a data da venda no fuso da loja. */
export function ResumoCanal({ resumo, demonstracao }: { resumo: ResumoCanais; demonstracao?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const periodo = (de: string, ate: string) => {
    const p = new URLSearchParams(sp.toString());
    p.set("de", de);
    p.set("ate", ate);
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  };
  const atalhos: [string, number][] = [["7 dias", 6], ["30 dias", 29], ["90 dias", 89]];
  const [aberto, setAberto] = useState<GrupoResumo | null>(null);
  const [filtro, setFiltro] = useState("todos");
  const grupos = resumo.grupos.filter((g) => filtro === "todos" || g.gateway === filtro || g.canal === filtro);
  const gateways = [...new Set(resumo.grupos.map((g) => g.gateway).filter((x): x is string => !!x))];
  return (
    <Panel>
      <PanelHeader title="Resumo por canal" description={`Vendas de ${dataBR(resumo.de)} a ${dataBR(resumo.ate)} · pela data da venda · fuso ${resumo.fuso}`} />
      <div className="space-y-3 p-4 pt-3">
        <div className="flex flex-wrap items-end gap-2 text-sm">
          {atalhos.map(([rotulo, dias]) => (
            <button key={rotulo} type="button" className="rounded-md bg-admin-muted px-2.5 py-1.5 font-semibold" onClick={() => periodo(somarDias(resumo.ate, -dias), resumo.ate)}>Últimos {rotulo}</button>
          ))}
          <label className="grid gap-0.5 text-xs">De<input type="date" className="rounded-md border border-admin-border bg-admin-card px-2 py-1 text-sm" value={resumo.de} max={resumo.ate} onChange={(e) => e.target.value && periodo(e.target.value, resumo.ate)} /></label>
          <label className="grid gap-0.5 text-xs">Até<input type="date" className="rounded-md border border-admin-border bg-admin-card px-2 py-1 text-sm" value={resumo.ate} min={resumo.de} onChange={(e) => e.target.value && periodo(resumo.de, e.target.value)} /></label>
        </div>
        {(resumo.contas?.length ?? 0) > 1 && (
          <label className="flex items-center gap-2 text-sm">
            Conta
            <select className="rounded-md border border-admin-border bg-admin-card px-2 py-1" value={resumo.conta ?? ""} onChange={(e) => {
              const p = new URLSearchParams(sp.toString());
              if (e.target.value) p.set("conta", e.target.value); else p.delete("conta");
              router.replace(`${pathname}?${p.toString()}`, { scroll: false });
            }}>
              <option value="">Todas (todos os canais)</option>
              {resumo.contas!.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
        )}
        {demonstracao && <p className="w-fit rounded-md bg-admin-muted px-3 py-1 text-xs font-semibold">Demonstração</p>}
        {gateways.length > 0 && (
          <label className="flex items-center gap-2 text-sm">
            Filtrar
            <select className="rounded-md border border-admin-border bg-admin-card px-2 py-1" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
              <option value="todos">Todos</option>
              <option value="ifood">iFood</option>
              <option value="99food">99Food</option>
              {gateways.map((g) => <option key={g} value={g}>{NOME_GATEWAY[g] ?? g}</option>)}
            </select>
          </label>
        )}
        {grupos.length === 0 ? (
          <p className="py-6 text-center text-sm text-admin-muted-foreground">Nenhuma venda neste período.</p>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-admin-muted-foreground">
                  <tr><th className="py-2">Canal</th><th className="text-right">Pedidos</th><th className="text-right">Bruto</th><th className="text-right">Desconto da loja</th><th className="text-right">Taxas</th><th className="text-right">Frete</th><th className="text-right">Ajustes (extrato)</th><th className="text-right">Líquido</th></tr>
                </thead>
                <tbody>
                  {grupos.map((g) => (
                    <tr key={g.chave} className="cursor-pointer border-t border-admin-border hover:bg-admin-muted/40" onClick={() => setAberto(g)}>
                      <td className="py-2"><Nome g={g} /></td>
                      <td className="text-right">{g.pedidos}</td>
                      <td className="text-right">{brl(g.brutoCentavos)}</td>
                      <td className="text-right">{brl(g.descontoCentavos)}{g.descontoDesconhecido > 0 && <span className="block text-xs text-admin-muted-foreground">+{g.descontoDesconhecido} sem dado</span>}</td>
                      <td className="text-right">{brl(g.taxasCentavos)}{g.taxasPendentes > 0 && <span className="block text-xs text-amber-700">{g.taxasPendentes} pendente(s)</span>}{!!g.comissaoCentavos && <span className="block text-xs text-admin-muted-foreground">+ MesaViva {brl(g.comissaoCentavos)}</span>}</td>
                      <td className="text-right">{g.ajustesLinhas > 0 ? brl(g.ajustesCentavos) : "—"}</td>
                      <td className="text-right"><Liquido g={g} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="space-y-2 md:hidden">
              {grupos.map((g) => (
                <li key={g.chave}>
                  <button className="w-full rounded-lg border border-admin-border p-3 text-left" onClick={() => setAberto(g)}>
                    <Nome g={g} />
                    <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                      <dt className="text-admin-muted-foreground">Bruto</dt><dd className="text-right">{brl(g.brutoCentavos)}</dd>
                      <dt className="text-admin-muted-foreground">Taxas</dt><dd className="text-right">{brl(g.taxasCentavos)}{g.taxasPendentes > 0 ? ` (+${g.taxasPendentes} pend.)` : ""}</dd>
                      {!!g.comissaoCentavos && (<><dt className="text-admin-muted-foreground">Taxa MesaViva</dt><dd className="text-right">{brl(g.comissaoCentavos)}</dd></>)}
                      <dt className="text-admin-muted-foreground">Frete</dt><dd className="text-right">{brl(g.freteCentavos)}</dd>
                      {g.ajustesLinhas > 0 && (<><dt className="text-admin-muted-foreground">Ajustes</dt><dd className="text-right">{brl(g.ajustesCentavos)}</dd></>)}
                      <dt className="text-admin-muted-foreground">Líquido</dt><dd className="text-right"><Liquido g={g} /></dd>
                    </dl>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <Dialog open={!!aberto} onOpenChange={(v) => !v && setAberto(null)}>
        {aberto && (
          <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
            <DialogHeader className="text-left">
              <DialogTitle>{nomeCanal(aberto.canal)}{aberto.gateway ? ` · ${NOME_GATEWAY[aberto.gateway] ?? aberto.gateway}` : ""}</DialogTitle>
              <DialogDescription>Como o valor foi formado e de onde vem cada parte.</DialogDescription>
            </DialogHeader>
            <ul className="space-y-1 text-sm">
              <li className="flex justify-between"><span>Vendas brutas (pedidos, incluindo frete)</span><b>{brl(aberto.brutoCentavos)}</b></li>
              <li className="flex justify-between"><span>Desconto pago pela loja <i className="text-xs">(pedido)</i></span><span>{brl(aberto.descontoCentavos)}{aberto.descontoDesconhecido > 0 ? ` · ${aberto.descontoDesconhecido} pedido(s) sem preço original` : ""}</span></li>
              <li className="flex justify-between"><span>Frete cobrado <i className="text-xs">(pedido)</i></span><span>{brl(aberto.freteCentavos)}</span></li>
              <li className="flex justify-between"><span>Taxas do gateway <i className="text-xs">(gateway)</i></span><span>{brl(aberto.taxasCentavos)}{aberto.taxasPendentes > 0 ? ` · ${aberto.taxasPendentes} pendente(s), não contadas como zero` : ""}</span></li>
              {!!aberto.comissaoCentavos && <li className="flex justify-between"><span>Taxa MesaViva <i className="text-xs">(retida na venda)</i></span><span>{brl(aberto.comissaoCentavos)}</span></li>}
              {aberto.canceladosCentavos > 0 && <li className="flex justify-between"><span>Cancelados/estornados (fora do bruto)</span><span>{brl(aberto.canceladosCentavos)}</span></li>}
              <li className="flex justify-between border-t border-admin-border pt-1"><span>Líquido esperado (vendas do período)</span><Liquido g={aberto} /></li>
              <li className="flex justify-between"><span>Ajustes do extrato <i className="text-xs">(extrato, pela data do lançamento)</i></span><span>{aberto.ajustesLinhas > 0 ? `${brl(aberto.ajustesCentavos)} · ${aberto.ajustesLinhas} lançamento(s)` : "nenhum"}</span></li>
              {aberto.liquidoComAjustesCentavos !== null && aberto.ajustesLinhas > 0 && <li className="flex justify-between font-semibold"><span>Líquido com ajustes</span><span>{brl(aberto.liquidoComAjustesCentavos)}</span></li>}
              <li className="text-xs text-admin-muted-foreground">Taxa e estorno do extrato não são somados aqui: já aparecem como taxa do gateway e como cancelados dos pedidos.</li>
            </ul>
            {aberto.motivoSemLiquido && <p className="rounded-md bg-admin-muted p-2 text-xs">{aberto.motivoSemLiquido}</p>}
            <p className="text-xs font-semibold">Pedidos incluídos ({aberto.linhas.length}{aberto.linhas.length > 200 ? ", mostrando 200" : ""})</p>
            <ul className="divide-y divide-admin-border text-sm">
              {aberto.linhas.slice(0, 200).map((l) => (
                <li key={l.id} className="flex flex-wrap justify-between gap-x-3 py-1.5">
                  <span>#{l.codigo} · {dataBR(l.data)}{l.cancelado ? " · cancelado" : ""}</span>
                  <span>{brl(l.brutoCentavos)} · taxa {l.taxaCentavos === null ? "pendente" : brl(l.taxaCentavos)}{l.comissaoCentavos ? ` · MesaViva ${brl(l.comissaoCentavos)}` : ""} <span className="text-xs text-admin-muted-foreground">({l.origemTaxa})</span></span>
                </li>
              ))}
            </ul>
          </DialogContent>
        )}
      </Dialog>
    </Panel>
  );
}

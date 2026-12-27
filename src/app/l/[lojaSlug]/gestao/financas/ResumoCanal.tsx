"use client";

import { SeletorCanal } from "@/components/admin/mesaviva/seletor-canal";
import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { OrigemBadge } from "@/components/admin/mesaviva/origem-badge";
import { Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import type { GrupoResumo, ResumoCanais } from "@/lib/data/conciliacao";
import { formatMoney, plural } from "@/lib/format";
import { NomeMarca } from "@/components/admin/visoes/NomeMarca";

const brl = (c: number) => formatMoney(c / 100);
const NOME_GATEWAY: Record<string, string> = { mercado_pago: "Mercado Pago", pagbank: "PagBank" };
const nomeCanal = (c: string) => (c === "ifood" ? "iFood" : c === "99food" ? "99Food" : c === "banco" ? "Banco" : "Site próprio");
const dataBR = (d: string) => d.split("-").reverse().join("/");

function Nome({ g }: { g: GrupoResumo }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {g.canal === "banco" ? <span className="font-medium">{nomeCanal(g.canal)}</span> : <OrigemBadge origem={g.canal} limpo />}
      {g.gateway && <span className="rounded bg-admin-muted px-1.5 py-0.5 text-xs text-admin-muted-foreground"><NomeMarca texto={NOME_GATEWAY[g.gateway] ?? g.gateway} /></span>}
    </span>
  );
}

function Liquido({ g }: { g: GrupoResumo }) {
  if (g.liquidoEsperadoCentavos === null) return <span className="text-xs text-sit-pendente">— dados insuficientes</span>;
  return <span className="font-semibold text-sit-pronto">{brl(g.liquidoEsperadoCentavos)} <span className="text-xs font-normal text-admin-muted-foreground">(esperado)</span></span>;
}

/** Taxa do gateway mais a do TeiFood, o que de fato sai do líquido. */
function Taxas({ g }: { g: GrupoResumo }) {
  const comissao = g.comissaoCentavos ?? 0;
  // nenhuma taxa conhecida (iFood, 99Food, gateway que ainda não informou): não é zero
  if (!comissao && !g.taxasCentavos && (g.canal === "ifood" || g.canal === "99food" || (g.pedidos > 0 && g.taxasPendentes >= g.pedidos))) {
    return <span className="text-sit-pendente">— sem dado</span>;
  }
  return (
    <>
      <span className={g.taxasCentavos + comissao > 0 ? "text-sit-erro" : ""}>{brl(g.taxasCentavos + comissao)}</span>
      {!!comissao && <span className="block text-xs text-admin-muted-foreground">gateway {brl(g.taxasCentavos)} + TeiFood {brl(comissao)}</span>}
      {g.taxasPendentes > 0 && <span className="block text-xs text-sit-pendente">{plural(g.taxasPendentes, "pendente", "pendentes")}</span>}
    </>
  );
}

/** Vendas por canal: venda bruta, desconto da loja, taxas, frete e líquido esperado, com a data da venda no fuso da loja. */
export function ResumoCanal({ resumo }: { resumo: ResumoCanais }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [aberto, setAberto] = useState<GrupoResumo | null>(null);
  const [filtro, setFiltro] = useState("todos");
  const grupos = resumo.grupos.filter((g) => filtro === "todos" || g.gateway === filtro || g.canal === filtro);
  const gateways = [...new Set(resumo.grupos.map((g) => g.gateway).filter((x): x is string => !!x))];
  const totalBruto = grupos.reduce((s, g) => s + g.brutoCentavos, 0);
  return (
    <Panel className="min-w-0">
      <PanelHeader title="Vendas por canal" description={`Todos os canais, de ${dataBR(resumo.de)} a ${dataBR(resumo.ate)}, pela data da venda (fuso ${resumo.fuso}). Toque num canal para ver desconto, frete e ajustes.`} />
      <div className="space-y-3 p-4 pt-3">
        {(resumo.contas?.length ?? 0) > 1 && (
          <label className="flex items-center gap-2 text-sm">
            Conta
            <SeletorCanal rotulo="Conta" value={resumo.conta ?? ""} onChange={(v) => {
              const p = new URLSearchParams(sp.toString());
              if (v) p.set("conta", v); else p.delete("conta");
              router.replace(`${pathname}?${p.toString()}`, { scroll: false });
            }} opcoes={[{ valor: "", rotulo: "Todas (todos os canais)" }, ...resumo.contas!.map((c) => ({ valor: c.id, rotulo: c.nome, origem: c.provedor }))]} />
          </label>
        )}
        {gateways.length > 0 && (
          <label className="flex items-center gap-2 text-sm">
            Filtrar
            <SeletorCanal
              rotulo="Filtrar"
              value={filtro}
              onChange={setFiltro}
              opcoes={[{ valor: "todos", rotulo: "Todos" }, { valor: "ifood", rotulo: "iFood", origem: "ifood" }, ...(resumo.grupos.some((g) => g.canal === "99food") ? [{ valor: "99food", rotulo: "99Food", origem: "99food" }] : []), ...gateways.map((g) => ({ valor: g, rotulo: NOME_GATEWAY[g] ?? g }))]}
            />
          </label>
        )}
        {grupos.length === 0 ? (
          <p className="py-6 text-center text-sm text-admin-muted-foreground">Nenhuma venda neste período.</p>
        ) : (
          <ul className="divide-y divide-admin-border">
            {grupos.map((g) => (
              <li key={g.chave}>
                <button type="button" aria-label={`Ver detalhe de ${nomeCanal(g.canal)}`} className="w-full rounded-md py-3 text-left hover:bg-admin-muted/40" onClick={() => setAberto(g)}>
                  <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
                    <Nome g={g} />
                    <b className="tabular-nums">{brl(g.brutoCentavos)}</b>
                  </span>
                  <span aria-hidden className="mt-2 block h-2 overflow-hidden rounded-full bg-admin-muted">
                    <span className="block h-full rounded-full bg-(--mv-despachar)" style={{ width: `${totalBruto > 0 ? (g.brutoCentavos / totalBruto) * 100 : 0}%` }} />
                  </span>
                  <span className="mt-2 flex flex-wrap items-start justify-between gap-x-3 gap-y-1 text-xs">
                    <span className="text-admin-muted-foreground">{g.pedidos} {g.pedidos === 1 ? "pedido" : "pedidos"}</span>
                    <span>Taxas <span className="inline-block align-top tabular-nums"><Taxas g={g} /></span></span>
                    <span>Líquido <Liquido g={g} /></span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-admin-muted-foreground">Líquido = vendido (com o frete, já com os descontos) − taxa do gateway{grupos.some((g) => !!g.comissaoCentavos) ? " − taxa TeiFood" : ""}. Ajustes do extrato não entram no líquido. Sem a taxa informada, o líquido não é calculado.</p>
      </div>

      <Dialog open={!!aberto} onOpenChange={(v) => !v && setAberto(null)}>
        {aberto && (
          <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
            <DialogHeader className="text-left">
              <DialogTitle>{nomeCanal(aberto.canal)}{aberto.gateway ? ` · ${NOME_GATEWAY[aberto.gateway] ?? aberto.gateway}` : ""}</DialogTitle>
            </DialogHeader>
            <ul className="space-y-1 text-sm">
              <li className="flex justify-between gap-3 [&>:last-child]:text-right"><span>Vendas brutas (pedidos, incluindo frete)</span><b>{brl(aberto.brutoCentavos)}</b></li>
              <li className="flex justify-between gap-3 [&>:last-child]:text-right"><span>Desconto pago pela loja <i className="text-xs">(pedido)</i></span><span>{brl(aberto.descontoCentavos)}{aberto.descontoDesconhecido > 0 ? ` · ${plural(aberto.descontoDesconhecido, "pedido", "pedidos")} sem preço original` : ""}</span></li>
              <li className="flex justify-between gap-3 [&>:last-child]:text-right"><span>Frete cobrado <i className="text-xs">(pedido)</i></span><span>{brl(aberto.freteCentavos)}</span></li>
              <li className="flex justify-between gap-3 [&>:last-child]:text-right"><span>Taxas do gateway <i className="text-xs">(gateway)</i></span><span>{brl(aberto.taxasCentavos)}{aberto.taxasPendentes > 0 ? ` · ${plural(aberto.taxasPendentes, "pendente", "pendentes")}, fora da soma` : ""}</span></li>
              {!!aberto.comissaoCentavos && <li className="flex justify-between gap-3 [&>:last-child]:text-right"><span>Taxa TeiFood <i className="text-xs">(retida na venda)</i></span><span>{brl(aberto.comissaoCentavos)}</span></li>}
              {aberto.canceladosCentavos > 0 && <li className="flex justify-between gap-3 [&>:last-child]:text-right"><span>Cancelados/estornados (fora do bruto)</span><span>{brl(aberto.canceladosCentavos)}</span></li>}
              <li className="flex justify-between gap-3 [&>:last-child]:text-right border-t border-admin-border pt-1"><span>Líquido esperado (vendas do período)</span><Liquido g={aberto} /></li>
              <li className="flex justify-between gap-3 [&>:last-child]:text-right"><span>Ajustes do extrato <i className="text-xs">(extrato, pela data do lançamento)</i></span><span>{aberto.ajustesLinhas > 0 ? `${brl(aberto.ajustesCentavos)} · ${plural(aberto.ajustesLinhas, "lançamento", "lançamentos")}` : "nenhum"}</span></li>
              {aberto.liquidoComAjustesCentavos !== null && aberto.ajustesLinhas > 0 && <li className="flex justify-between gap-3 [&>:last-child]:text-right font-semibold"><span>Líquido com ajustes</span><span>{brl(aberto.liquidoComAjustesCentavos)}</span></li>}
              <li className="text-xs text-admin-muted-foreground">Taxa e estorno do extrato não são somados aqui: já aparecem como taxa do gateway e como cancelados dos pedidos.</li>
            </ul>
            {aberto.motivoSemLiquido && <p className="rounded-md bg-admin-muted p-2 text-xs">{aberto.motivoSemLiquido}</p>}
            <p className="text-xs font-semibold">Pedidos incluídos ({aberto.linhas.length}{aberto.linhas.length > 200 ? ", mostrando 200" : ""})</p>
            <ul className="divide-y divide-admin-border text-sm">
              {aberto.linhas.slice(0, 200).map((l) => (
                <li key={l.id} className="flex flex-wrap justify-between gap-x-3 py-1.5">
                  <span>#{l.codigo} · {dataBR(l.data)}{l.cancelado ? " · cancelado" : ""}</span>
                  <span>{brl(l.brutoCentavos)} · taxa {l.taxaCentavos === null ? "pendente" : brl(l.taxaCentavos)}{l.comissaoCentavos ? ` · TeiFood ${brl(l.comissaoCentavos)}` : ""} <span className="text-xs text-admin-muted-foreground">({l.origemTaxa})</span></span>
                </li>
              ))}
            </ul>
          </DialogContent>
        )}
      </Dialog>
    </Panel>
  );
}

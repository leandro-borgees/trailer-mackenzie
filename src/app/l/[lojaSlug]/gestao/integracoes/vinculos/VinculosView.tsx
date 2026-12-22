"use client";

// "Vincular produtos" de UMA conta: liga itens do marketplace a produtos locais SEM importar outro cardápio.
// Vale para pedidos novos; pedidos já recebidos mantêm a origem e a composição que tinham. Nome igual é só sugestão.
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader, Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { useToast } from "@/components/ui/toast/toast-context";
import type { VinculosDaConta, PendenciaItem } from "@/lib/integracoes/vinculos";

async function post<T>(url: string, corpo: Record<string, unknown>): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error ?? "Não foi possível concluir.");
  return d as T;
}

interface Impacto { produto: string; quantidade: number; controla_estoque: boolean; saldo_antes: number | null; saldo_depois: number | null; ingredientes?: { ingrediente: string; quantidade: number; saldo_antes: number; saldo_depois: number }[] }

export function VinculosView({
  nomeLoja,
  lojaId,
  conta,
  outrasContas,
  dados,
}: {
  nomeLoja: string;
  lojaId: string;
  conta: { id: string; nome: string; provedor: string };
  outrasContas: { id: string; nome: string }[];
  dados: VinculosDaConta;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const router = useRouter();
  const { mostrarToast } = useToast();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [escolha, setEscolha] = useState<Record<string, string>>({});
  // escolhas por linha pendente: o que se marca num item não pode ir junto na regularização de outro
  const [tamanhos, setTamanhos] = useState<Record<string, string>>({});
  const [manuais, setManuais] = useState<Record<string, Record<string, number> | null>>({});
  const escolhas = (k: string) => ({
    ...(tamanhos[k] ? { tamanhoId: tamanhos[k] } : {}),
    ...(manuais[k] ? { opcoes: Object.entries(manuais[k]!).filter(([, q]) => q > 0).map(([opcao_id, quantidade]) => ({ opcao_id, quantidade })) } : {}),
  });
  const [impacto, setImpacto] = useState<{ chave: string; pedidoItemId: string; produtoId: string; dados: Impacto } | null>(null);

  async function executar(f: () => Promise<void>) {
    setOcupado(true);
    setErro(null);
    try { await f(); } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível concluir."); } finally { setOcupado(false); }
  }
  const chave = (p: PendenciaItem) => p.itemExternoId ?? `nome:${p.nome}`;
  const salvar = (p: PendenciaItem, produtoId: string) =>
    executar(async () => {
      await post("/api/integracoes/vinculos", { lojaId, conexaoId: conta.id, acao: "salvar", itemExternoId: p.itemExternoId, produtoId });
      mostrarToast("Vínculo salvo. Vale para os próximos pedidos.");
      router.refresh();
    });
  const verImpacto = (p: PendenciaItem, produtoId: string) =>
    executar(async () => {
      const pedidoItemId = p.pedidoItemIds[0];
      const d = await post<Impacto>("/api/estoque/regularizar", { lojaId, pedidoItemId, produtoId, confirmar: false, ...escolhas(chave(p)) });
      setImpacto({ chave: chave(p), pedidoItemId, produtoId, dados: d });
    });
  const confirmar = () =>
    executar(async () => {
      if (!impacto) return;
      await post("/api/estoque/regularizar", { lojaId, pedidoItemId: impacto.pedidoItemId, produtoId: impacto.produtoId, confirmar: true, ...escolhas(impacto.chave) });
      setImpacto(null);
      mostrarToast("Baixa registrada para este item do pedido.");
      router.refresh();
    });

  const selectCls = "h-10 w-full rounded-md border border-admin-input bg-admin-card px-3 text-sm text-admin-foreground sm:w-64";
  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader title="Vincular produtos" description={`Itens de ${conta.nome} ligados aos produtos do cardápio local.`} />
        {outrasContas.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {outrasContas.map((c) => (
              <Button key={c.id} variant="outline" className={c.id === conta.id ? "border-admin-foreground bg-admin-foreground text-admin-card hover:bg-admin-foreground hover:text-admin-card" : undefined} aria-current={c.id === conta.id ? "page" : undefined} asChild>
                <a href={`/l/${lojaSlug}/gestao/integracoes/vinculos?conta=${c.id}`}>{c.nome}</a>
              </Button>
            ))}
          </div>
        )}
        {erro && <p role="alert" className="text-sm text-admin-destructive">{erro}</p>}

        <Panel>
          <PanelHeader title={`Sem vínculo (${dados.pendentes.length})`} description="Itens recebidos que ainda não baixam estoque. Ligar vale para os pedidos novos; cada pedido antigo é regularizado por você, um a um." />
          <div className="divide-y divide-admin-border">
            {dados.pendentes.length === 0 && <p className="p-5 text-sm text-admin-muted-foreground">Nenhum item sem vínculo nesta conta.</p>}
            {dados.pendentes.map((p) => {
              const k = chave(p);
              const produtoId = escolha[k] ?? "";
              return (
                <div key={k} className="space-y-2 p-4">
                  <p className="text-sm font-semibold text-admin-foreground">
                    {p.nome} <span className="font-normal text-admin-muted-foreground">· {p.pedidos} pedido(s), {p.quantidade} un.</span>
                  </p>
                  {p.itemExternoId ? <p className="break-all text-xs text-admin-muted-foreground">Código no marketplace: {p.itemExternoId}</p> : <p className="text-xs text-admin-warning-foreground">Sem código do marketplace: só dá para regularizar o pedido item a item.</p>}
                  {p.sugestoes.length > 0 && <p className="text-xs text-admin-muted-foreground">Sugestão por nome (confirme, nome igual não garante que é o mesmo produto): {p.sugestoes.map((s) => s.nome).join(", ")}</p>}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <select aria-label={`Produto local para ${p.nome}`} value={produtoId} onChange={(e) => { setEscolha((x) => ({ ...x, [k]: e.target.value })); setImpacto(null); setTamanhos((x) => ({ ...x, [k]: "" })); setManuais((x) => ({ ...x, [k]: null })); }} className={selectCls}>
                      <option value="">Escolher produto...</option>
                      {p.sugestoes.map((s) => <option key={`s-${s.produtoId}`} value={s.produtoId}>★ {s.nome}</option>)}
                      {dados.produtos.filter((x) => !p.sugestoes.some((s) => s.produtoId === x.id)).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                    </select>
                    {p.itemExternoId && <Button variant="outline" disabled={ocupado || !produtoId} onClick={() => salvar(p, produtoId)}>Vincular (pedidos novos)</Button>}
                  </div>
                  <details className="rounded-lg border border-admin-border px-3" open={!p.itemExternoId || undefined}>
                    <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold">Regularizar pedido antigo</summary>
                    <div className="space-y-2 pb-3">
                      <Button variant="outline" disabled={ocupado || !produtoId} onClick={() => verImpacto(p, produtoId)}>Regularizar 1º pedido...</Button>
                      {!produtoId && <p className="text-xs text-admin-muted-foreground">Escolha o produto acima.</p>}
                  {(() => {
                    const prod = dados.produtos.find((x) => x.id === produtoId);
                    if (!prod || prod.tamanhos.length + prod.opcoes.length === 0) return null;
                    const adicionais = manuais[k] ?? null;
                    return (
                      <div className="space-y-2 text-xs text-admin-foreground">
                        <p className="text-admin-muted-foreground">No pedido a regularizar veio: {p.opcoesDoPrimeiro.join(", ") || "nenhum adicional"}</p>
                        {prod.tamanhos.length > 0 && (
                          <select aria-label="Tamanho deste pedido" value={tamanhos[k] ?? ""} onChange={(e) => { setTamanhos((x) => ({ ...x, [k]: e.target.value })); setImpacto(null); }} className={selectCls}>
                            <option value="">Tamanho: pelo vínculo</option>
                            {prod.tamanhos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                          </select>
                        )}
                        {prod.opcoes.length > 0 && (
                          <label className="flex items-center gap-2">
                            <input type="checkbox" checked={adicionais !== null} onChange={(e) => { setManuais((x) => ({ ...x, [k]: e.target.checked ? {} : null })); setImpacto(null); }} />
                            Escolher adicionais à mão: informe TODOS os que vieram (tudo zero = sem adicional)
                          </label>
                        )}
                        {adicionais && prod.opcoes.map((o) => (
                          <label key={o.id} className="flex items-center gap-2">
                            <input type="number" min={0} max={20} value={adicionais[o.id] ?? 0} onChange={(e) => { setManuais((x) => ({ ...x, [k]: { ...adicionais, [o.id]: Math.max(0, Number(e.target.value) || 0) } })); setImpacto(null); }} className="h-9 w-16 rounded-md border border-admin-input bg-admin-card px-2" />
                            {o.nome}
                          </label>
                        ))}
                      </div>
                    );
                  })()}
                  {impacto?.chave === k && (
                    <div className="space-y-2 rounded-md bg-admin-muted p-3 text-xs text-admin-foreground">
                      {impacto.dados.ingredientes?.map((g) => (
                        <p key={g.ingrediente}>{g.ingrediente}: {g.saldo_antes} → {g.saldo_depois}</p>
                      ))}
                      {impacto.dados.controla_estoque ? (
                        <p>{impacto.dados.produto}: saldo {impacto.dados.saldo_antes} → {impacto.dados.saldo_depois} (baixa de {impacto.dados.quantidade}).</p>
                      ) : (
                        <p>{impacto.dados.produto} não controla estoque: o item só sai da lista de pendências.</p>
                      )}
                      <Button onClick={confirmar} disabled={ocupado}>Confirmar baixa deste item</Button>
                    </div>
                  )}
                    </div>
                  </details>
                </div>
              );
            })}
          </div>
        </Panel>

        {dados.variacoes.length > 0 && (
          <Panel>
            <PanelHeader title="Tamanhos e adicionais" description="Diga a que tamanho ou adicional daqui corresponde cada opção que chegou nos pedidos. Vale para os pedidos novos." />
            <div className="divide-y divide-admin-border">
              {dados.variacoes.map((v) => {
                const prod = dados.produtos.find((x) => x.id === v.produtoId)!;
                return (
                  <div key={v.chave} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
                    <span className="min-w-0">
                      <span className="block font-medium text-admin-foreground">{v.opcao ?? "O próprio item"}</span>
                      <span className="block text-xs text-admin-muted-foreground">{v.item} · {prod.nome}</span>
                    </span>
                    <select aria-label={`Equivalente a ${v.opcao ?? v.item}`} value={v.alvo ?? ""} disabled={ocupado} className={selectCls} onChange={(e) => executar(async () => { await post("/api/integracoes/vinculos", { lojaId, conexaoId: conta.id, acao: "variacao", itemExternoId: v.chave, produtoId: v.produtoId, alvo: e.target.value || null }); mostrarToast("Salvo. Vale para os próximos pedidos."); router.refresh(); })}>
                      <option value="">Sem vínculo</option>
                      {prod.tamanhos.map((t) => <option key={t.id} value={`tamanho:${t.id}`}>Tamanho: {t.nome}</option>)}
                      {v.opcao && prod.opcoes.map((o) => <option key={o.id} value={`opcao:${o.id}`}>Adicional: {o.nome}</option>)}
                    </select>
                  </div>
                );
              })}
            </div>
          </Panel>
        )}

        <Panel>
          <details>
            <summary className="min-h-12 cursor-pointer px-4 py-3 text-base font-extrabold">Itens vinculados ({dados.vinculados.length})</summary>
            <p className="border-t border-admin-border px-4 py-2 text-xs text-admin-muted-foreground">Vários itens (de contas diferentes) podem apontar para o mesmo produto e dividir o mesmo saldo.</p>
          <div className="divide-y divide-admin-border">
            {dados.vinculados.length === 0 && <p className="p-5 text-sm text-admin-muted-foreground">Nenhum vínculo ainda.</p>}
            {dados.vinculados.map((v) => (
              <div key={`${v.tipo}-${v.itemExternoId}`} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-medium text-admin-foreground">{v.produtoNome}</span>
                  <span className="block break-all text-xs text-admin-muted-foreground">
                    {v.itemExternoId} · {v.origem === "importado" ? "da importação" : v.origem === "confirmado" ? "confirmado por você" : "sugerido (não vale para baixa)"}
                  </span>
                </span>
                <Button variant="outline" disabled={ocupado} onClick={() => executar(async () => { await post("/api/integracoes/vinculos", { lojaId, conexaoId: conta.id, acao: "remover", itemExternoId: v.itemExternoId }); router.refresh(); })}>
                  Desfazer
                </Button>
              </div>
            ))}
          </div>
          </details>
        </Panel>
      </div>
    </AppShell>
  );
}

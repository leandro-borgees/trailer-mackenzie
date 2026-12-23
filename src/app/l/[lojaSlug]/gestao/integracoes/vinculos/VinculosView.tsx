"use client";

// "Vincular produtos" de UMA conta: liga itens do marketplace a produtos locais SEM importar outro cardápio.
// Vale para pedidos novos; pedidos já recebidos mantêm a origem e a composição que tinham. Nome igual é só sugestão.
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { useState, type ReactNode } from "react";
import { useParams, useRouter } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { FUNDO_SITUACAO, PageHeader, Panel, type Situacao } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { cn } from "@/lib/cn";
import { useToast } from "@/components/ui/toast/toast-context";
import type { VinculosDaConta, PendenciaItem } from "@/lib/integracoes/vinculos";

async function post<T>(url: string, corpo: Record<string, unknown>): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error ?? "Não foi possível concluir.");
  return d as T;
}

interface Impacto { produto: string; quantidade: number; controla_estoque: boolean; saldo_antes: number | null; saldo_depois: number | null; ingredientes?: { ingrediente: string; quantidade: number; saldo_antes: number; saldo_depois: number }[] }

// Tabela de 4 colunas quando há largura; abaixo disso cada linha vira um cartão com o nome de cada campo.
const LINHA = "grid gap-3 border-b border-admin-border p-4 text-sm @3xl:grid-cols-[1.3fr_1.4fr_1.1fr_11rem] @3xl:items-start";

function Campo({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-admin-muted-foreground @3xl:hidden">{rotulo}</p>
      {children}
    </div>
  );
}

function Selo({ texto, situacao }: { texto: string; situacao: Situacao }) {
  return <span className={cn("inline-block whitespace-nowrap rounded-[5px] px-2 py-1 text-xs font-bold", FUNDO_SITUACAO[situacao])}>{texto}</span>;
}

function Grupo({ titulo, descricao }: { titulo: string; descricao: string }) {
  return (
    <div className="border-b border-admin-border bg-admin-muted/50 px-4 py-2.5">
      <h2 className="text-sm font-extrabold">{titulo}</h2>
      <p className="text-xs text-admin-muted-foreground">{descricao}</p>
    </div>
  );
}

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

  const [busca, setBusca] = useState("");
  const termo = busca.trim().toLowerCase();
  const casa = (...textos: (string | null | undefined)[]) => !termo || textos.some((t) => t?.toLowerCase().includes(termo));
  const nomeProduto = (id: string) => dados.produtos.find((x) => x.id === id)?.nome;
  const pendentes = dados.pendentes.filter((p) => casa(p.nome, p.itemExternoId));
  const variacoes = dados.variacoes.filter((v) => casa(v.item, v.opcao, nomeProduto(v.produtoId)));
  const vinculados = dados.vinculados.filter((v) => casa(v.itemExternoId, v.produtoNome));

  const selectCls = "h-11 w-full min-w-0 rounded-md border border-admin-input bg-admin-card px-3 text-sm text-admin-foreground md:h-10";
  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader title="Vínculos de produtos" description="Relacione itens externos aos produtos locais." />
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <Input aria-label="Buscar item externo" placeholder="Buscar item externo" value={busca} onChange={(e) => setBusca(e.target.value)} className="bg-admin-card sm:min-w-56 sm:flex-1" />
          <span className="inline-flex shrink-0 items-center gap-2 text-sm font-bold"><ChannelLogo origem={conta.provedor} />{conta.provedor === "ifood" ? "iFood" : "99Food"}</span>
          {outrasContas.length > 1 ? (
            <select aria-label="Conta do canal" value={conta.id} onChange={(e) => router.push(`/l/${lojaSlug}/gestao/integracoes/vinculos?conta=${e.target.value}`)} className={cn(selectCls, "sm:w-64")}>
              {outrasContas.map((c) => (
                <option key={c.id} value={c.id}>{c.nome}</option>
              ))}
            </select>
          ) : (
            <span className="text-sm font-bold">{conta.nome}</span>
          )}
          <Button variant="outline" asChild className="min-h-11 md:min-h-10">
            <a href={`/l/${lojaSlug}/gestao/integracoes`}>Voltar aos canais</a>
          </Button>
        </div>
        {erro && <p role="alert" className="text-sm text-admin-destructive">{erro}</p>}

        <Panel className="@container overflow-hidden">
          <div aria-hidden className="hidden grid-cols-[1.3fr_1.4fr_1.1fr_11rem] gap-3 border-b border-admin-border bg-admin-muted px-4 py-3 text-[11px] font-bold uppercase tracking-wide text-admin-muted-foreground @3xl:grid">
            <span>Item externo</span>
            <span>Produto local</span>
            <span>Variação</span>
            <span>Status</span>
          </div>

          <Grupo titulo={`Sem vínculo (${dados.pendentes.length})`} descricao="Itens recebidos que ainda não baixam estoque. Ligar vale para os pedidos novos; cada pedido antigo é regularizado por você, um a um." />
          {pendentes.length === 0 && <p className="border-b border-admin-border p-4 text-sm text-admin-muted-foreground">{dados.pendentes.length === 0 ? "Nenhum item sem vínculo nesta conta." : "Nenhum item encontrado na busca."}</p>}
          {pendentes.map((p) => {
              const k = chave(p);
              const produtoId = escolha[k] ?? "";
              return (
                <div key={k} className={LINHA}>
                  <Campo rotulo="Item externo">
                    <p className="font-semibold text-admin-foreground">{p.nome}</p>
                    <p className="text-xs text-admin-muted-foreground">{p.pedidos} pedido(s), {p.quantidade} un.</p>
                    {p.itemExternoId ? <p className="break-all text-xs text-admin-muted-foreground">Código no marketplace: {p.itemExternoId}</p> : <p className="text-xs text-admin-warning-foreground">Sem código do marketplace: só dá para regularizar o pedido item a item.</p>}
                  </Campo>
                  <Campo rotulo="Produto local">
                    <select aria-label={`Produto local para ${p.nome}`} value={produtoId} onChange={(e) => { setEscolha((x) => ({ ...x, [k]: e.target.value })); setImpacto(null); setTamanhos((x) => ({ ...x, [k]: "" })); setManuais((x) => ({ ...x, [k]: null })); }} className={selectCls}>
                      <option value="">Escolher produto...</option>
                      {p.sugestoes.map((s) => <option key={`s-${s.produtoId}`} value={s.produtoId}>★ {s.nome}</option>)}
                      {dados.produtos.filter((x) => !p.sugestoes.some((s) => s.produtoId === x.id)).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                    </select>
                    {p.sugestoes.length > 0 && <p className="mt-1 text-xs text-admin-muted-foreground">Sugestão por nome (confirme, nome igual não garante que é o mesmo produto): {p.sugestoes.map((s) => s.nome).join(", ")}</p>}
                  </Campo>
                  <Campo rotulo="Variação">
                    <span className="text-admin-muted-foreground">—</span>
                  </Campo>
                  <Campo rotulo="Status">
                    <div className="space-y-2">
                      <Selo texto="Pendente" situacao="pendente" />
                      {p.itemExternoId && <Button variant="outline" className="h-auto min-h-11 w-full whitespace-normal py-2 md:min-h-9" disabled={ocupado || !produtoId} onClick={() => salvar(p, produtoId)}>Vincular (pedidos novos)</Button>}
                    </div>
                  </Campo>
                  <details className="col-span-full rounded-lg border border-admin-border px-3" open={!p.itemExternoId || undefined}>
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

          {dados.variacoes.length > 0 && (
            <>
              <Grupo titulo="Tamanhos e adicionais" descricao="Diga a que tamanho ou adicional daqui corresponde cada opção que chegou nos pedidos. Vale para os pedidos novos." />
              {variacoes.length === 0 && <p className="border-b border-admin-border p-4 text-sm text-admin-muted-foreground">Nenhum item encontrado na busca.</p>}
              {variacoes.map((v) => {
                const prod = dados.produtos.find((x) => x.id === v.produtoId)!;
                return (
                  <div key={v.chave} className={LINHA}>
                    <Campo rotulo="Item externo">
                      <p className="font-semibold text-admin-foreground">{v.opcao ?? "O próprio item"}</p>
                      <p className="text-xs text-admin-muted-foreground">{v.item}</p>
                    </Campo>
                    <Campo rotulo="Produto local">{prod.nome}</Campo>
                    <Campo rotulo="Variação">
                      <select aria-label={`Equivalente a ${v.opcao ?? v.item}`} value={v.alvo ?? ""} disabled={ocupado} className={selectCls} onChange={(e) => executar(async () => { await post("/api/integracoes/vinculos", { lojaId, conexaoId: conta.id, acao: "variacao", itemExternoId: v.chave, produtoId: v.produtoId, alvo: e.target.value || null }); mostrarToast("Salvo. Vale para os próximos pedidos."); router.refresh(); })}>
                        <option value="">Sem vínculo</option>
                        {prod.tamanhos.map((t) => <option key={t.id} value={`tamanho:${t.id}`}>Tamanho: {t.nome}</option>)}
                        {v.opcao && prod.opcoes.map((o) => <option key={o.id} value={`opcao:${o.id}`}>Adicional: {o.nome}</option>)}
                      </select>
                    </Campo>
                    <Campo rotulo="Status">
                      <div>{v.alvo ? <Selo texto="Vinculado" situacao="pronto" /> : <Selo texto="Pendente" situacao="pendente" />}</div>
                    </Campo>
                  </div>
                );
              })}
            </>
          )}

          <Grupo titulo={`Itens vinculados (${dados.vinculados.length})`} descricao="Vários itens (de contas diferentes) podem apontar para o mesmo produto e dividir o mesmo saldo." />
          {vinculados.length === 0 && <p className="p-4 text-sm text-admin-muted-foreground">{dados.vinculados.length === 0 ? "Nenhum vínculo ainda." : "Nenhum item encontrado na busca."}</p>}
          {vinculados.map((v) => (
            <div key={`${v.tipo}-${v.itemExternoId}`} className={LINHA}>
              <Campo rotulo="Item externo">
                <p className="break-all font-semibold text-admin-foreground">{v.itemExternoId}</p>
                <p className="text-xs text-admin-muted-foreground">{v.origem === "importado" ? "da importação" : v.origem === "confirmado" ? "confirmado por você" : "sugerido (não vale para baixa)"}</p>
              </Campo>
              <Campo rotulo="Produto local">{v.produtoNome}</Campo>
              <Campo rotulo="Variação">{v.tipo === "tamanho" ? "Tamanho" : v.tipo === "opcao" ? "Adicional" : "—"}</Campo>
              <Campo rotulo="Status">
                <div className="flex flex-wrap items-center gap-2">
                  {v.origem === "sugerido" ? <Selo texto="Sugerido" situacao="pendente" /> : <Selo texto="Vinculado" situacao="pronto" />}
                  <Button variant="outline" className="min-h-11 md:min-h-9" aria-label={`Desfazer vínculo de ${v.produtoNome}`} disabled={ocupado} onClick={() => executar(async () => { await post("/api/integracoes/vinculos", { lojaId, conexaoId: conta.id, acao: "remover", itemExternoId: v.itemExternoId }); router.refresh(); })}>
                  Desfazer
                  </Button>
                </div>
              </Campo>
            </div>
          ))}
        </Panel>

        <p className="rounded-lg bg-acao-suave p-3 text-sm">Os vínculos valem para os próximos pedidos. Pedidos anteriores só mudam se você regularizar item a item.</p>
      </div>
    </AppShell>
  );
}

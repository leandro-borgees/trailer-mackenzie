"use client";

// Telas do Catalog do iFood no Cardápio: enviar produto, canais, lote e conferência do que está no iFood.
// Cada ação só roda por clique do lojista; o servidor revalida loja e produto (nada aqui é confiado).
import { useState } from "react";
import { Clock } from "lucide-react";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Input } from "@/components/ui/shadcn/input";
import { formatMoney, plural } from "@/lib/format";
import type { Produto } from "@/lib/types";
import { DIAS_SEMANA, NOME_DO_DIA, type DiaSemanaIfood } from "@/lib/ifood/catalogo-escrita";
import { atualizarLoteIfood, definirCanaisIfood, enviarProdutoAoIfood, lerCardapioDoIfoodNaTela, type CanalIfood, type CardapioDoIfood, type ResultadoLoteIfood } from "@/lib/data/integracoes-actions";

type Contexto = CanalIfood["contexto"];
const CANAIS: { contexto: Contexto; nome: string }[] = [
  { contexto: "DEFAULT", nome: "Entrega" },
  { contexto: "WHITELABEL", nome: "Cardápio Digital" },
  { contexto: "INDOOR", nome: "Consumo no Local" },
];
const precoBase = (p: Produto) => p.preco_original ?? p.preco;
const erroDe = (e: unknown) => (e instanceof Error ? e.message : "Algo deu errado. Tente de novo.");

/** "12,50" ou "12.5" -> 12.5; vazio -> undefined; inválido -> NaN */
function lerPreco(texto: string): number | undefined {
  const t = texto.trim().replace(",", ".");
  return t === "" ? undefined : Number(t);
}

export function DialogoEnviarIfood({ lojaId, produto, jaNoIfood, aberto, onFechar, onFeito }: { lojaId: string; produto: Produto | null; jaNoIfood: boolean; aberto: boolean; onFechar: () => void; onFeito: (produtoId: string, mensagem: string) => void }) {
  const [precos, setPrecos] = useState<Record<Contexto, string>>({ DEFAULT: "", WHITELABEL: "", INDOOR: "" });
  const [pausado, setPausado] = useState<Record<Contexto, boolean>>({ DEFAULT: false, WHITELABEL: false, INDOOR: false });
  const [limitar, setLimitar] = useState(false);
  const [dias, setDias] = useState<DiaSemanaIfood[]>([...DIAS_SEMANA]);
  const [inicio, setInicio] = useState("18:00");
  const [fim, setFim] = useState("23:00");
  const [trabalhando, setTrabalhando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function canais(): CanalIfood[] | null {
    const lista: CanalIfood[] = [];
    for (const c of CANAIS) {
      const preco = lerPreco(precos[c.contexto]);
      if (preco !== undefined && !(preco > 0)) {
        setErro(`Preço inválido no canal ${c.nome}.`);
        return null;
      }
      if (preco !== undefined || pausado[c.contexto]) lista.push({ contexto: c.contexto, ...(preco !== undefined ? { preco } : {}), ...(pausado[c.contexto] ? { disponivel: false } : {}) });
    }
    return lista;
  }

  async function executar(somenteCanais: boolean) {
    if (!produto) return;
    setErro(null);
    const lista = canais();
    if (!lista) return;
    if (somenteCanais && lista.length === 0) return setErro("Preencha um preço ou marque a pausa em ao menos um canal.");
    setTrabalhando(true);
    try {
      if (somenteCanais) await definirCanaisIfood(lojaId, produto.id, lista);
      else await enviarProdutoAoIfood(lojaId, produto.id, lista, limitar ? [{ dias, inicio, fim }] : []);
      onFeito(produto.id, somenteCanais ? "Canais atualizados no iFood" : jaNoIfood ? "Produto atualizado no iFood" : "Produto enviado ao iFood");
      onFechar();
    } catch (e) {
      setErro(erroDe(e));
    } finally {
      setTrabalhando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && !trabalhando && onFechar()}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2"><ChannelLogo origem="ifood" />{jaNoIfood ? "Atualizar no iFood" : "Enviar ao iFood"}</DialogTitle>
          <DialogDescription>
            {produto ? <b>{produto.nome}</b> : null}
            {jaNoIfood
              ? ". Reenviar substitui o item inteiro no iFood (nome, preço, complementos): o que foi mudado só lá se perde."
              : `. Vai criar o produto no cardápio do iFood${produto?.categoria ? ` na categoria "${produto.categoria}"` : ""}, com os complementos. O cardápio do TeiFood não muda.`}
          </DialogDescription>
        </DialogHeader>
        <fieldset className="space-y-3" disabled={trabalhando}>
          <legend className="text-sm font-bold text-admin-foreground">Preço e disponibilidade por canal (opcional)</legend>
          <p className="text-xs text-admin-muted-foreground">Deixe em branco para valer igual em todos os canais. Esses valores ficam só no iFood.</p>
          {CANAIS.map((c) => (
            <div key={c.contexto} className="grid grid-cols-[minmax(0,1fr)_8rem] items-center gap-x-3 rounded-lg border border-admin-border px-3 py-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]">
              <span className="text-sm font-semibold">{c.nome}</span>
              <Input inputMode="decimal" placeholder={produto ? formatMoney(precoBase(produto)) : "Preço"} aria-label={`Preço no canal ${c.nome}`} value={precos[c.contexto]} onChange={(e) => setPrecos({ ...precos, [c.contexto]: e.target.value })} />
              <label className="col-span-2 flex min-h-11 cursor-pointer items-center gap-2 text-sm sm:col-span-1">
                <input type="checkbox" className="size-5 accent-[var(--admin-primary)]" checked={pausado[c.contexto]} onChange={(e) => setPausado({ ...pausado, [c.contexto]: e.target.checked })} />
                Pausado neste canal
              </label>
            </div>
          ))}
        </fieldset>
        <fieldset className="space-y-2" disabled={trabalhando}>
          <legend className="text-sm font-bold text-admin-foreground">Horário de venda no iFood (opcional)</legend>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="size-5 accent-[var(--admin-primary)]" checked={limitar} onChange={(e) => setLimitar(e.target.checked)} />
            Vender só em dias e horários específicos
          </label>
          {limitar && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2 text-sm">
                {DIAS_SEMANA.map((d) => (
                  <label key={d} className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-admin-border px-3 has-[:checked]:bg-admin-muted has-[:checked]:font-bold">
                    <input type="checkbox" className="size-4 accent-[var(--admin-primary)]" checked={dias.includes(d)} onChange={(e) => setDias(e.target.checked ? [...dias, d] : dias.filter((x) => x !== d))} />
                    {NOME_DO_DIA[d]}
                  </label>
                ))}
              </div>
              <div className="flex items-center gap-2 text-sm">
                <Input type="time" className="w-32 min-w-0" aria-label="Início" value={inicio} onChange={(e) => setInicio(e.target.value)} />
                até
                <Input type="time" className="w-32 min-w-0" aria-label="Fim" value={fim} onChange={(e) => setFim(e.target.value)} />
              </div>
              <p className="text-xs text-admin-muted-foreground">Vale só ao enviar ou reenviar o item inteiro. Sem isso, fica à venda o dia todo.</p>
            </div>
          )}
        </fieldset>
        {erro && <p role="alert" className="rounded-md bg-admin-destructive-soft px-3 py-2 text-sm font-semibold text-admin-destructive">{erro}</p>}
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" onClick={onFechar} disabled={trabalhando}>Cancelar</Button>
          {jaNoIfood && (
            <Button variant="outline" onClick={() => executar(true)} disabled={trabalhando}>Só aplicar os canais</Button>
          )}
          <Button onClick={() => executar(false)} disabled={trabalhando}>{trabalhando ? "Enviando…" : jaNoIfood ? "Reenviar item" : "Enviar ao iFood"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DialogoLoteIfood({ lojaId, produtos, aberto, onFechar }: { lojaId: string; produtos: Produto[]; aberto: boolean; onFechar: () => void }) {
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [percentual, setPercentual] = useState("");
  const [trabalhando, setTrabalhando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResultadoLoteIfood | null>(null);

  const alternar = (id: string) => setMarcados((a) => { const n = new Set(a); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function aplicar(acao: "pausar" | "reativar" | "preco") {
    setErro(null);
    setResultado(null);
    const escolhidos = produtos.filter((p) => marcados.has(p.id));
    if (escolhidos.length === 0) return setErro("Marque ao menos um produto.");
    let mudancas;
    if (acao === "preco") {
      const pct = lerPreco(percentual);
      if (pct === undefined || !Number.isFinite(pct) || pct <= -100 || pct > 500) return setErro("Informe um percentual entre -99 e 500 (ex.: 10 ou -5).");
      if (escolhidos.some((p) => p.tamanhos.length > 0)) return setErro("Produto com tamanhos: reenvie o item (botão Enviar ao iFood) para mudar os preços.");
      mudancas = escolhidos.map((p) => ({ produtoId: p.id, preco: Math.round(precoBase(p) * (1 + pct / 100) * 100) / 100 }));
    } else {
      mudancas = escolhidos.map((p) => ({ produtoId: p.id, disponivel: acao === "reativar" }));
    }
    setTrabalhando(true);
    try {
      setResultado(await atualizarLoteIfood(lojaId, mudancas));
    } catch (e) {
      setErro(erroDe(e));
    } finally {
      setTrabalhando(false);
    }
  }

  const ok = resultado?.lotes.reduce((s, l) => s + l.ok, 0) ?? 0;
  const falhas = resultado?.lotes.reduce((s, l) => s + l.falhas, 0) ?? 0;

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && !trabalhando && onFechar()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2"><ChannelLogo origem="ifood" />Atualizar vários produtos no iFood</DialogTitle>
          <DialogDescription>Pausar, reativar ou reajustar o preço de uma vez. Só entram produtos que a TeiFood enviou ao iFood. O reajuste de preço vale só no iFood: o preço aqui não muda.</DialogDescription>
        </DialogHeader>
        {produtos.length === 0 ? (
          <p className="text-sm text-admin-muted-foreground">Nenhum produto foi enviado ao iFood ainda.</p>
        ) : (
          <>
            <div className="flex items-center gap-4 text-sm">
              <button type="button" className="min-h-11 font-bold underline" onClick={() => setMarcados(new Set(produtos.map((p) => p.id)))}>Marcar todos</button>
              <button type="button" className="min-h-11 font-bold underline" onClick={() => setMarcados(new Set())}>Limpar</button>
              <span className="text-admin-muted-foreground">{plural(marcados.size, "marcado", "marcados")}</span>
            </div>
            <ul className="max-h-64 space-y-1 overflow-y-auto rounded-md border border-admin-border p-2">
              {produtos.map((p) => (
                <li key={p.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded px-2 text-sm hover:bg-admin-muted has-[:checked]:bg-admin-muted">
                    <input type="checkbox" className="size-5 flex-none accent-[var(--admin-primary)]" checked={marcados.has(p.id)} onChange={() => alternar(p.id)} />
                    <span className="min-w-0 flex-1 truncate font-semibold">{p.nome}</span>
                    <span className="tabular-nums text-admin-muted-foreground">{formatMoney(precoBase(p))}</span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2 rounded-lg border border-admin-border p-3">
                <p className="text-xs font-bold text-admin-muted-foreground">Disponibilidade</p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" disabled={trabalhando} onClick={() => aplicar("pausar")}>Pausar no iFood</Button>
                  <Button variant="outline" disabled={trabalhando} onClick={() => aplicar("reativar")}>Reativar no iFood</Button>
                </div>
              </div>
              <div className="space-y-2 rounded-lg border border-admin-border p-3">
                <p className="text-xs font-bold text-admin-muted-foreground">Preço (percentual)</p>
                <div className="flex flex-wrap gap-2">
                  <Input className="w-24" inputMode="decimal" placeholder="% ex.: 10" aria-label="Percentual de reajuste" value={percentual} onChange={(e) => setPercentual(e.target.value)} />
                  <Button disabled={trabalhando} onClick={() => aplicar("preco")}>Reajustar preço no iFood</Button>
                </div>
              </div>
            </div>
          </>
        )}
        {trabalhando && <p className="text-sm text-admin-muted-foreground">Enviando ao iFood e aguardando a conclusão…</p>}
        {erro && <p role="alert" className="rounded-md bg-admin-destructive-soft px-3 py-2 text-sm font-semibold text-admin-destructive">{erro}</p>}
        {resultado && (
          <p className="rounded-md bg-admin-success-soft px-3 py-2 text-sm font-semibold text-admin-success">
            {plural(ok, "atualizado", "atualizados")}{falhas > 0 ? `, ${falhas} com falha` : ""}
            {resultado.ignorados.length > 0 ? `. ${resultado.ignorados.length} fora do lote (envie ao iFood antes).` : "."}
          </p>
        )}
        <DialogFooter><Button variant="ghost" onClick={onFechar} disabled={trabalhando}>Fechar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DialogoCardapioIfood({ lojaId, aberto, onFechar }: { lojaId: string; aberto: boolean; onFechar: () => void }) {
  const [dados, setDados] = useState<CardapioDoIfood | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function carregar() {
    setCarregando(true);
    setErro(null);
    try {
      setDados(await lerCardapioDoIfoodNaTela(lojaId));
    } catch (e) {
      setErro(erroDe(e));
    } finally {
      setCarregando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) onFechar(); }}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2"><ChannelLogo origem="ifood" />Cardápio no iFood</DialogTitle>
          <DialogDescription>O que está publicado agora na conta do iFood. Só leitura.</DialogDescription>
        </DialogHeader>
        {!dados && !carregando && <Button onClick={carregar}>Carregar do iFood</Button>}
        {carregando && <p className="text-sm text-admin-muted-foreground">Lendo o cardápio no iFood…</p>}
        {erro && <p role="alert" className="rounded-md bg-admin-destructive-soft px-3 py-2 text-sm font-semibold text-admin-destructive">{erro}</p>}
        {dados && (
          <div className="space-y-4">
            <p className="text-sm text-admin-muted-foreground">Conta {dados.conta} · {plural(dados.catalogos.length, "catálogo", "catálogos")}{dados.catalogos[0] ? ` (${dados.catalogos.map((c) => c.contextos.join("/")).join(", ")})` : ""}</p>
            {dados.categorias.length === 0 && <p className="text-sm">Nenhuma categoria no iFood.</p>}
            {dados.categorias.map((c) => (
              <section key={c.id}>
                <h3 className="text-sm font-extrabold">{c.nome} <span className="font-normal text-admin-muted-foreground">({c.itens.length})</span></h3>
                <ul className="mt-1 divide-y divide-admin-border rounded-md border border-admin-border text-sm">
                  {c.itens.map((i) => (
                    <li key={i.id} className="flex items-center gap-3 px-3 py-2">
                      <span className="min-w-0 flex-1 break-words">{i.nome}{i.horarios.length > 0 && <span className="ml-2 inline-flex items-center gap-1 text-xs text-admin-muted-foreground"><Clock className="size-3" aria-label="Horário de venda" />{i.horarios.join(" · ")}</span>}</span>
                      <span className="tabular-nums">{formatMoney(i.preco)}</span>
                      <span className={i.status === "UNAVAILABLE" ? "font-bold text-sit-erro" : "font-bold text-sit-pronto"}>{i.status === "UNAVAILABLE" ? "Pausado" : "À venda"}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <Button variant="outline" size="sm" onClick={carregar}>Atualizar</Button>
          </div>
        )}
        <DialogFooter><Button variant="ghost" onClick={onFechar}>Fechar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Envia ao iFood, um por vez, todos os produtos ativos que ainda não estão lá. Um por vez de propósito: evita criar a mesma
 * categoria duas vezes e não estoura o limite de chamadas do iFood. Cada produto é conferido de novo no servidor. */
export function DialogoEnviarTodos({ lojaId, produtos, aberto, onFechar, aoVincular }: { lojaId: string; produtos: Produto[]; aberto: boolean; onFechar: () => void; aoVincular: (produtoId: string) => void }) {
  const [feitos, setFeitos] = useState(0);
  const [falhas, setFalhas] = useState<{ nome: string; erro: string }[]>([]);
  const [rodando, setRodando] = useState(false);
  const [terminou, setTerminou] = useState(false);
  // total fixado no início: a lista de pendentes encolhe sozinha conforme os produtos são vinculados
  const [total, setTotal] = useState(0);

  async function enviar() {
    const fila = [...produtos];
    setTotal(fila.length);
    setRodando(true);
    setTerminou(false);
    setFeitos(0);
    setFalhas([]);
    for (const p of fila) {
      try {
        await enviarProdutoAoIfood(lojaId, p.id);
        aoVincular(p.id);
      } catch (e) {
        setFalhas((f) => [...f, { nome: p.nome, erro: erroDe(e) }]);
      }
      setFeitos((n) => n + 1);
    }
    setRodando(false);
    setTerminou(true);
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && !rodando && onFechar()}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2"><ChannelLogo origem="ifood" />Enviar todos ao iFood</DialogTitle>
          <DialogDescription>
            Vai criar no cardápio do iFood os produtos ativos que ainda não estão lá ({produtos.length}), um por vez, cada um na sua categoria. O cardápio do TeiFood não muda. Pode levar alguns minutos: mantenha esta janela aberta.
          </DialogDescription>
        </DialogHeader>
        {(rodando || terminou) && (
          <p className="text-sm font-semibold" aria-live="polite">
            {feitos} de {total} processados{falhas.length > 0 ? `, ${falhas.length} com falha` : ""}
            {terminou ? ". Concluído." : "…"}
          </p>
        )}
        {falhas.length > 0 && (
          <ul className="max-h-40 space-y-1 overflow-y-auto rounded-md bg-admin-destructive-soft p-2 text-xs text-admin-destructive">
            {falhas.slice(0, 20).map((f) => (
              <li key={f.nome}><b>{f.nome}:</b> {f.erro}</li>
            ))}
          </ul>
        )}
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" onClick={onFechar} disabled={rodando}>Fechar</Button>
          <Button onClick={enviar} disabled={rodando || produtos.length === 0}>{rodando ? "Enviando…" : terminou ? "Enviar de novo os que faltam" : `Enviar ${plural(produtos.length, "produto", "produtos")}`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

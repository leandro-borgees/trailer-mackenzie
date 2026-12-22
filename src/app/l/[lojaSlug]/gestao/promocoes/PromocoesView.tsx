"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { Resultados } from "./Resultados";
import { SimularOferta, type ProdutoSimulavel } from "./SimularOferta";
import { carregarMargem, type CustoCadastrado, type Rascunho } from "@/lib/data/promocoes-margem-client";
import { Copy, Pencil, Percent, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { ConfirmarExclusao } from "@/components/admin/mesaviva/confirmar-exclusao";
import { EmptyState, KpiCard, PageHeader, Panel, PanelHeader, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Switch } from "@/components/ui/shadcn/switch";
import { useToast } from "@/components/ui/toast/toast-context";
import { cn } from "@/lib/cn";
import { precoComDesconto } from "@/lib/promocoes/preco";
import {
  alternarPromocaoSupabase,
  atualizarPromocaoSupabase,
  criarPromocaoSupabase,
  removerPromocaoSupabase,
} from "@/lib/data/promocoes-admin-client";
import type { EscopoPromocao, PromocaoAdmin } from "@/lib/data/promocoes-admin";

const fieldClass =
  "w-full rounded-md border border-admin-input bg-admin-card px-3 py-2 text-sm text-admin-foreground placeholder:text-admin-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring";

const ABAS = [
  { id: "lista", rotulo: "Promoções" },
  { id: "simular", rotulo: "Simular oferta" },
  { id: "resultados", rotulo: "Resultados" },
] as const;

type Situacao = "Ativa" | "Agendada" | "Encerrada" | "Pausada";

function situacaoDe(p: PromocaoAdmin, agora: number): Situacao {
  if (!p.ativa) return "Pausada";
  if (p.inicio && new Date(p.inicio).getTime() > agora) return "Agendada";
  if (p.fim && new Date(p.fim).getTime() <= agora) return "Encerrada";
  return "Ativa";
}

// <input type="datetime-local"> vem sem fuso: a loja opera em Brasília (UTC-3 fixo).
const paraIsoSP = (local: string) => (local ? `${local}:00-03:00` : null);

// inverso de paraIsoSP: ISO (UTC) -> "YYYY-MM-DDTHH:mm" em Brasília, pro <input type="datetime-local">.
const paraLocalSP = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString().slice(0, 16) : "");

const dataHoraBR = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export function PromocoesView({
  lojaId,
  nomeLoja,
  promocoesIniciais,
  produtos,
  categorias,
  demonstracao,
}: {
  demonstracao: boolean;
  lojaId: string;
  nomeLoja: string;
  promocoesIniciais: PromocaoAdmin[];
  produtos: ProdutoSimulavel[];
  categorias: string[];
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const { mostrarToast } = useToast();
  const [promocoes, setPromocoes] = useState(promocoesIniciais);
  const [modal, setModal] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [removendo, setRemovendo] = useState<PromocaoAdmin | null>(null);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [agora] = useState(() => Date.now());
  const abaUrl = useSearchParams().get("aba");
  const aba = abaUrl === "simular" || abaUrl === "resultados" ? abaUrl : "lista";
  const [margem, setMargem] = useState<{ disponivel: boolean; custos: CustoCadastrado[]; rascunhos: Rascunho[] }>({ disponivel: false, custos: [], rascunhos: [] });
  const [margemCarregada, setMargemCarregada] = useState(demonstracao);
  useEffect(() => {
    if (demonstracao) return;
    carregarMargem(lojaId).then((m) => {
      setMargem(m);
      setMargemCarregada(true);
    });
  }, [lojaId, demonstracao]);

  const [nome, setNome] = useState("");
  const [percentual, setPercentual] = useState("");
  const [escopo, setEscopo] = useState<EscopoPromocao>("categoria");
  const [produtoId, setProdutoId] = useState("");
  const [categoria, setCategoria] = useState("");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");

  const [filtro, setFiltro] = useState<Situacao | "Todas">("Todas");

  const nomeProduto = useMemo(() => new Map(produtos.map((p) => [p.id, p.nome])), [produtos]);
  const linhas = promocoes.map((p) => ({ p, situacao: situacaoDe(p, agora) }));
  const visiveis = filtro === "Todas" ? linhas : linhas.filter((l) => l.situacao === filtro);
  const qtd = (s: Situacao) => linhas.filter((l) => l.situacao === s).length;

  const alcance = (p: Pick<PromocaoAdmin, "escopo" | "produto_id" | "categoria">) =>
    produtos.filter((x) => (p.escopo === "produto" ? x.id === p.produto_id : p.categoria !== null && x.categoria === p.categoria));

  const pct = Number(percentual);
  const afetados = alcance({ escopo, produto_id: produtoId || null, categoria: categoria || null });
  const exemplo = afetados[0];
  const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  // mesmo formato AAAA-MM-DDTHH:mm nos dois campos: comparar texto equivale a comparar datas
  const fimAntesDoInicio = !!inicio && !!fim && fim <= inicio;
  const valido =
    nome.trim() && pct > 0 && pct <= 90 && (escopo === "produto" ? !!produtoId : !!categoria) && !fimAntesDoInicio;

  function abrirEdicao(p: PromocaoAdmin) {
    setEditandoId(p.id);
    setNome(p.nome);
    setPercentual(String(p.percentual));
    setEscopo(p.escopo);
    setProdutoId(p.produto_id ?? produtos[0]?.id ?? "");
    setCategoria(p.categoria ?? categorias[0] ?? "");
    setInicio(paraLocalSP(p.inicio));
    setFim(paraLocalSP(p.fim));
    setModal(true);
  }

  function duplicar(p: PromocaoAdmin) {
    abrirEdicao(p);
    setEditandoId(null);
    setNome(`${p.nome} (cópia)`);
  }

  function abrirNova() {
    setEditandoId(null);
    setNome("");
    setPercentual("");
    setEscopo("categoria");
    setProdutoId(produtos[0]?.id ?? "");
    setCategoria(categorias[0] ?? "");
    setInicio("");
    setFim("");
    setModal(true);
  }

  async function salvar() {
    if (!valido) return;
    setSalvando(true);
    try {
      const dados = {
        nome,
        percentual: pct,
        escopo,
        produtoId: escopo === "produto" ? produtoId : null,
        categoria: escopo === "categoria" ? categoria : null,
        inicio: paraIsoSP(inicio),
        fim: paraIsoSP(fim),
      };
      if (editandoId) {
        const atualizada = await atualizarPromocaoSupabase(editandoId, dados);
        setPromocoes((atual) => atual.map((x) => (x.id === editandoId ? atualizada : x)));
        mostrarToast("Promoção atualizada");
      } else {
        const nova = await criarPromocaoSupabase(lojaId, dados);
        setPromocoes((atual) => [nova, ...atual]);
        mostrarToast("Promoção criada!");
      }
      setModal(false);
    } catch (e) {
      console.error(e);
      mostrarToast("Não deu pra salvar a promoção. Tente de novo.", "erro");
    } finally {
      setSalvando(false);
    }
  }

  async function alternar(p: PromocaoAdmin) {
    const novo = !p.ativa;
    setPromocoes((atual) => atual.map((x) => (x.id === p.id ? { ...x, ativa: novo } : x)));
    try {
      await alternarPromocaoSupabase(p.id, novo);
    } catch (e) {
      setPromocoes((atual) => atual.map((x) => (x.id === p.id ? { ...x, ativa: !novo } : x)));
      console.error(e);
      mostrarToast("Não deu pra atualizar a promoção. Tente de novo.", "erro");
    }
  }

  async function remover(p: PromocaoAdmin) {
    const anterior = promocoes;
    setPromocoes((atual) => atual.filter((x) => x.id !== p.id));
    try {
      await removerPromocaoSupabase(p.id);
      mostrarToast("Promoção removida");
    } catch (e) {
      setPromocoes(anterior);
      console.error(e);
      mostrarToast("Não deu pra remover a promoção. Tente de novo.", "erro");
    }
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader
          title="Promoções"
          description="Descontos em produtos ou categorias, aplicados automaticamente no cardápio e no pedido."
          action={
            aba === "lista" && (
              <Button className="h-11" onClick={abrirNova}>
                <Plus /> Nova promoção
              </Button>
            )
          }
        />

        {demonstracao && <p className="w-fit rounded-md bg-admin-muted px-3 py-1 text-xs font-semibold">Demonstração</p>}

        <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-admin-border">
          {ABAS.map((a) => (
            <button
              key={a.id}
              role="tab"
              aria-selected={aba === a.id}
              className={cn("h-11 shrink-0 border-b-2 px-3 text-sm font-bold sm:px-4", aba === a.id ? "border-admin-primary text-admin-primary" : "border-transparent text-admin-muted-foreground hover:text-admin-foreground")}
              onClick={() => window.history.replaceState(null, "", a.id === "lista" ? window.location.pathname : `?aba=${a.id}`)}
            >
              {a.rotulo}
            </button>
          ))}
        </div>

        {aba === "simular" &&
          (margemCarregada ? (
            <SimularOferta
              lojaId={lojaId}
              produtos={produtos}
              promocoes={promocoes}
              agora={agora}
              demonstracao={demonstracao}
              salvamentoDisponivel={margem.disponivel}
              custos={margem.custos}
              onCustos={(custos) => setMargem((m) => ({ ...m, custos }))}
              rascunhos={margem.rascunhos}
              onRascunhos={(rascunhos) => setMargem((m) => ({ ...m, rascunhos }))}
              onPromocao={(p) => setPromocoes((atual) => (atual.some((x) => x.id === p.id) ? atual.map((x) => (x.id === p.id ? p : x)) : [p, ...atual]))}
            />
          ) : (
            <Panel className="p-8 text-center text-sm text-admin-muted-foreground">Carregando…</Panel>
          ))}

        {aba === "resultados" && <Resultados lojaId={lojaId} demonstracao={demonstracao} />}

        {aba === "lista" && (<>

        <div className="grid gap-4 sm:grid-cols-3">
          <KpiCard label="Ativas agora" value={String(qtd("Ativa"))} caption="com desconto valendo" icon={<Percent />} />
          <KpiCard label="Agendadas" value={String(qtd("Agendada"))} caption="começam mais tarde" icon={<Percent />} />
          <KpiCard label="Sem efeito" value={String(qtd("Encerrada") + qtd("Pausada"))} caption="encerradas ou pausadas" icon={<Percent />} />
        </div>

        <Panel>
          <PanelHeader
            eyebrow="Ofertas"
            title="Suas promoções"
            description="Se duas promoções valem para o mesmo produto, vale a de maior desconto (não somam)."
          />
          {linhas.length > 0 && (
            <div className="flex flex-wrap gap-2 px-5 pb-3">
              {(["Todas", "Ativa", "Agendada", "Pausada", "Encerrada"] as const).map((f) => (
                <Button key={f} size="sm" variant={filtro === f ? "default" : "outline"} onClick={() => setFiltro(f)}>
                  {f === "Todas" ? `Todas (${linhas.length})` : `${f} (${qtd(f)})`}
                </Button>
              ))}
            </div>
          )}
          {linhas.length === 0 ? (
            <EmptyState illustration="receipt" title="Nenhuma promoção ainda" description='Que tal começar por um dia fraco da semana?' action={<Button className="h-11" onClick={abrirNova}>Criar a primeira</Button>} />
          ) : visiveis.length === 0 ? (
            <EmptyState illustration="receipt" title="Nenhuma promoção nesta situação" description='Escolha "Todas" para ver as demais.' />
          ) : (
            <div className="grid gap-4 p-4 sm:p-5 md:grid-cols-2 xl:grid-cols-3">
              {visiveis.map(({ p, situacao }) => (
                <article
                  key={p.id}
                  className={cn(
                    "flex flex-col rounded-xl border p-5",
                    situacao === "Ativa" ? "border-admin-primary/30 bg-admin-primary-soft/60" : "border-admin-border bg-admin-card",
                    (situacao === "Encerrada" || situacao === "Pausada") && "opacity-80",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status={situacao} />
                    <Switch aria-label="Promoção ligada" checked={p.ativa} onCheckedChange={() => alternar(p)} />
                  </div>
                  <p className="mt-4 text-4xl font-extrabold tabular-nums text-admin-primary">{p.percentual.toString().replace(".", ",")}%</p>
                  <p className="mt-1 text-lg font-extrabold leading-tight">{p.nome}</p>
                  <p className="mt-1 text-sm text-admin-muted-foreground">
                    {p.escopo === "produto" ? (nomeProduto.get(p.produto_id ?? "") ?? "Produto") : `Categoria ${p.categoria}`} · {alcance(p).length}{" "}
                    {alcance(p).length === 1 ? "produto" : "produtos"}
                  </p>
                  <p className="mt-3 border-t border-admin-border pt-3 text-xs font-semibold text-admin-muted-foreground">
                    {p.inicio || p.fim ? `${p.inicio ? dataHoraBR(p.inicio) : "já"} → ${p.fim ? dataHoraBR(p.fim) : "sem fim"}` : "Vale até você desligar"}
                  </p>
                  <div className="mt-3 flex justify-end gap-1">
                    <Button variant="ghost" size="icon" aria-label="Editar promoção" onClick={() => abrirEdicao(p)}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label="Duplicar promoção" onClick={() => duplicar(p)}>
                      <Copy className="size-4" />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label="Remover promoção" className="text-admin-destructive" onClick={() => setRemovendo(p)}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </Panel>
        </>)}
      </div>

      <Dialog open={modal} onOpenChange={setModal}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
          <DialogHeader className="text-left">
            <DialogTitle>{editandoId ? "Editar promoção" : "Nova promoção"}</DialogTitle>
            <DialogDescription>O desconto entra no preço do cardápio e é cobrado no pedido.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>Nome da promoção</Label>
              <Input className="mt-2" placeholder="Ex.: Espetinhos em dobro de sabor" value={nome} onChange={(e) => setNome(e.target.value)} />
            </div>
            <div>
              <Label>Desconto (%)</Label>
              <Input className="mt-2" type="number" min="1" max="90" step="0.5" placeholder="Ex.: 15" value={percentual} onChange={(e) => setPercentual(e.target.value)} />
              <p className="mt-1.5 text-xs text-admin-muted-foreground">De 1% a 90%.</p>
            </div>
            <div>
              <Label>Vale para</Label>
              <select className={cn(fieldClass, "mt-2")} value={escopo} onChange={(e) => setEscopo(e.target.value as EscopoPromocao)}>
                <option value="categoria">Uma categoria inteira</option>
                <option value="produto">Um produto</option>
              </select>
            </div>
            {escopo === "categoria" ? (
              <div className="sm:col-span-2">
                <Label>Categoria</Label>
                <select className={cn(fieldClass, "mt-2")} value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                  {categorias.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="sm:col-span-2">
                <Label>Produto</Label>
                <select className={cn(fieldClass, "mt-2")} value={produtoId} onChange={(e) => setProdutoId(e.target.value)}>
                  {produtos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <Label>Começa em (opcional)</Label>
              <input type="datetime-local" className={cn(fieldClass, "mt-2")} value={inicio} onChange={(e) => setInicio(e.target.value)} />
            </div>
            <div>
              <Label>Termina em (opcional)</Label>
              <input type="datetime-local" className={cn(fieldClass, "mt-2")} value={fim} onChange={(e) => setFim(e.target.value)} />
            </div>
            <p className="rounded-md bg-admin-muted px-3 py-2 text-sm sm:col-span-2">
              {afetados.length === 0
                ? "Nenhum produto cadastrado neste alvo: a promoção não terá efeito."
                : `Vale para ${afetados.length} ${afetados.length === 1 ? "produto" : "produtos"}.${
                    exemplo && pct > 0 && pct <= 90
                      ? ` Ex.: ${exemplo.nome} de ${brl(exemplo.preco)} por ${brl(precoComDesconto(exemplo.preco, pct))}.`
                      : ""
                  }`}
            </p>
            <p className="text-xs text-admin-muted-foreground sm:col-span-2">Horário de Brasília. Sem datas, a promoção vale até você desligar.</p>
          </div>
          {fimAntesDoInicio && (
            <p role="alert" className="text-sm font-medium text-admin-destructive">
              O fim da promoção precisa ser depois do início.
            </p>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" className="h-11" onClick={() => setModal(false)}>
              Cancelar
            </Button>
            <Button className="h-11" onClick={salvar} disabled={salvando || !valido}>
              {salvando ? "Salvando..." : editandoId ? "Salvar alterações" : "Criar promoção"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmarExclusao
        aberto={!!removendo}
        titulo="Excluir promoção?"
        descricao={`"${removendo?.nome ?? ""}" deixa de valer agora e não dá pra desfazer. Se só quer pausar, use a chave "Ligada".`}
        onCancelar={() => setRemovendo(null)}
        onConfirmar={() => {
          if (removendo) remover(removendo);
          setRemovendo(null);
        }}
      />
    </AppShell>
  );
}

"use client";

import { usePassoNaUrl } from "@/components/admin/usePassoNaUrl";
import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Resultados } from "./Resultados";
import { SimularOferta, type InicialSimulacao, type ProdutoSimulavel } from "./SimularOferta";
import { carregarMargem, type CustoCadastrado, type Rascunho } from "@/lib/data/promocoes-margem-client";
import { Calculator, Copy, MoreHorizontal, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { AppShell } from "@/components/admin/teifood/app-shell";
import { SugestaoAssistente } from "@/components/admin/assistente/SugestaoAssistente";
import { ConfirmarExclusao } from "@/components/admin/teifood/confirmar-exclusao";
import { Abas, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/admin/teifood/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/shadcn/dropdown-menu";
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
  "w-full rounded-lg border border-admin-input bg-admin-card px-3 py-2 text-base sm:text-sm text-admin-foreground placeholder:text-admin-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring";

const ABAS = [
  { id: "lista", rotulo: "Promoções" },
  { id: "simular", rotulo: "Simular oferta" },
  { id: "resultados", rotulo: "Resultados" },
] as const;

// cabeçalho e linhas da tabela no desktop
const COLUNAS = "lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.4fr)_100px_96px] lg:gap-x-4";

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
  const [permiteCupom, setPermiteCupom] = useState(true);
  const [freteGratis, setFreteGratis] = useState(false);

  const [filtro, setFiltro] = useState<Situacao | "Todas">("Todas");
  const [busca, setBusca] = useState("");
  const [passo, setPasso] = useState<1 | 2>(1);
  const sairDoModal = usePassoNaUrl("nova", modal, passo, (n) => setPasso(n === 2 ? 2 : 1), () => setModal(false));
  // o que o simulador recebe quando é aberto a partir de uma promoção ou do formulário
  const [inicial, setInicial] = useState<InicialSimulacao | undefined>();

  const nomeProduto = useMemo(() => new Map(produtos.map((p) => [p.id, p.nome])), [produtos]);
  const linhas = promocoes.map((p) => ({ p, situacao: situacaoDe(p, agora) }));
  const qtd = (s: Situacao) => linhas.filter((l) => l.situacao === s).length;

  const alcance = (p: Pick<PromocaoAdmin, "escopo" | "produto_id" | "categoria">) =>
    produtos.filter((x) => (p.escopo === "produto" ? x.id === p.produto_id : p.categoria !== null && x.categoria === p.categoria));

  const alvoDe = (p: PromocaoAdmin) => (p.escopo === "produto" ? (nomeProduto.get(p.produto_id ?? "") ?? "Produto") : `Categoria ${p.categoria}`);
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const visiveis = linhas.filter(
    (l) => (filtro === "Todas" || l.situacao === filtro) && (!termo || `${l.p.nome} ${alvoDe(l.p)}`.toLocaleLowerCase("pt-BR").includes(termo)),
  );

  const pct = Number(percentual);
  const afetados = alcance({ escopo, produto_id: produtoId || null, categoria: categoria || null });
  const exemplo = afetados[0];
  const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  // mesmo formato AAAA-MM-DDTHH:mm nos dois campos: comparar texto equivale a comparar datas
  const fimAntesDoInicio = !!inicio && !!fim && fim <= inicio;
  const passo1Valido = !!nome.trim() && pct > 0 && pct <= 90 && (escopo === "produto" ? !!produtoId : !!categoria);
  const valido = passo1Valido && !fimAntesDoInicio;

  const irParaAba = (id: string) => window.history.replaceState(null, "", id === "lista" ? window.location.pathname : `?aba=${id}`);

  function simular(dados: InicialSimulacao) {
    setInicial(dados);
    setModal(false);
    irParaAba("simular");
  }

  function abrirEdicao(p: PromocaoAdmin) {
    setEditandoId(p.id);
    setNome(p.nome);
    setPercentual(String(p.percentual));
    setEscopo(p.escopo);
    setProdutoId(p.produto_id ?? produtos[0]?.id ?? "");
    setCategoria(p.categoria ?? categorias[0] ?? "");
    setInicio(paraLocalSP(p.inicio));
    setFim(paraLocalSP(p.fim));
    setPermiteCupom(p.permite_cupom);
    setFreteGratis(p.frete_gratis);
    setPasso(1);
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
    setPermiteCupom(true);
    setFreteGratis(false);
    setPasso(1);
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
        permiteCupom,
        freteGratis,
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
      sairDoModal();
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
      <div className="space-y-4">
        <PageHeader
          title="Promoções"
          description={
            <>
              Desconto por produto ou categoria. Cupom com código (R$ fixo, frete grátis ou brinde) fica em{" "}
              <Link href={`/l/${lojaSlug}/gestao/marketing/fidelidade`} className="font-semibold underline underline-offset-2">
                Marketing &gt; Fidelidade
              </Link>
              .
            </>
          }
          action={
            aba === "lista" && (
              <Button variant="aceitar" className="h-11 rounded-full px-5" onClick={abrirNova}>
                <Plus /> Nova promoção
              </Button>
            )
          }
        />

        {demonstracao && <p className="w-fit rounded-md bg-admin-muted px-3 py-1 text-xs font-semibold">Demonstração</p>}

        <Abas
          itens={ABAS.map((a) => ({ valor: a.id, rotulo: a.rotulo }))}
          valor={aba}
          onChange={(id) => {
            setInicial(undefined);
            irParaAba(id);
          }}
        />

        {aba === "simular" &&
          (margemCarregada ? (
            <SimularOferta
              inicial={inicial}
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

        {aba === "lista" && (
          <>
            {linhas.length > 0 && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1 lg:max-w-[560px]">
                  <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-admin-muted-foreground" />
                  <Input type="search" aria-label="Buscar promoção" placeholder="Buscar promoção" className="pl-9" value={busca} onChange={(e) => setBusca(e.target.value)} />
                </div>
                <select aria-label="Filtrar por status" className={cn(fieldClass, "h-11 sm:w-56")} value={filtro} onChange={(e) => setFiltro(e.target.value as Situacao | "Todas")}>
                  <option value="Todas">Todos os status ({linhas.length})</option>
                  {(["Ativa", "Agendada", "Pausada", "Encerrada"] as const).map((f) => (
                    <option key={f} value={f}>
                      {f} ({qtd(f)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <Panel className="overflow-hidden">
              {linhas.length === 0 ? (
                <EmptyState illustration="receipt" title="Nenhuma promoção ainda" action={<Button variant="outline" className="h-11" onClick={abrirNova}>Criar a primeira</Button>} />
              ) : visiveis.length === 0 ? (
                <EmptyState
                  illustration="receipt"
                  title="Nenhuma promoção encontrada"
                  action={
                    <Button variant="outline" className="h-11" onClick={() => { setBusca(""); setFiltro("Todas"); }}>
                      Limpar filtros
                    </Button>
                  }
                />
              ) : (
                <>
                  <div aria-hidden className={cn("hidden bg-admin-muted px-4 py-3 text-xs font-bold uppercase tracking-wide text-admin-muted-foreground lg:grid", COLUNAS)}>
                    <span>Promoção</span>
                    <span>Tipo</span>
                    <span>Validade</span>
                    <span>Status</span>
                    <span className="text-right">Ações</span>
                  </div>
                  <ul className="divide-y divide-admin-border">
                    {visiveis.map(({ p, situacao }) => (
                      <li key={p.id} className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3", COLUNAS)}>
                        <div className="col-span-2 min-w-0 border-b border-admin-border pb-2 lg:col-span-1 lg:border-0 lg:pb-0">
                          <p className="break-words font-bold leading-tight">{p.nome}</p>
                          <p className="break-words text-xs text-admin-muted-foreground">
                            {alvoDe(p)} · {alcance(p).length} {alcance(p).length === 1 ? "produto" : "produtos"}
                          </p>
                          {(p.frete_gratis || !p.permite_cupom) && (
                            <p className="mt-0.5 flex flex-wrap gap-1 text-[0.7rem] font-bold text-admin-muted-foreground">
                              {p.frete_gratis && <span className="rounded bg-admin-muted px-1.5 py-0.5">Entrega grátis</span>}
                              {!p.permite_cupom && <span className="rounded bg-admin-muted px-1.5 py-0.5">Sem cupom</span>}
                            </p>
                          )}
                        </div>
                        <p className="col-span-2 text-sm tabular-nums lg:col-span-1">
                          <span className="mr-2 text-xs text-admin-muted-foreground lg:hidden">Tipo</span>
                          {p.percentual.toString().replace(".", ",")}% de desconto
                        </p>
                        <p className="col-span-2 text-sm lg:col-span-1">
                          <span className="mr-2 text-xs text-admin-muted-foreground lg:hidden">Validade</span>
                          {p.inicio || p.fim ? `${p.inicio ? dataHoraBR(p.inicio) : "já"} → ${p.fim ? dataHoraBR(p.fim) : "sem fim"}` : "Vale até você desligar"}
                        </p>
                        <div>
                          <StatusBadge status={situacao} />
                        </div>
                        <div className="flex items-center justify-end">
                          {/* passou da validade: não há o que ligar ou desligar */}
                          {situacao !== "Encerrada" && (
                            <label className="grid min-h-11 min-w-11 cursor-pointer place-items-center">
                              <Switch aria-label={`Promoção ${p.nome} ligada`} checked={p.ativa} onCheckedChange={() => alternar(p)} />
                            </label>
                          )}
                          <DropdownMenu modal={false}>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="size-11 shrink-0" aria-label={`Mais ações de ${p.nome}`}>
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onSelect={() => abrirEdicao(p)}>
                                <Pencil /> Editar
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => duplicar(p)}>
                                <Copy /> Duplicar
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => simular({ origem: `p:${p.id}` })}>
                                <Calculator /> Ver quanto sobra
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="text-sit-erro" onSelect={() => setRemovendo(p)}>
                                <Trash2 /> Excluir
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Panel>
            {linhas.length > 0 && (
              <p className="text-xs text-admin-muted-foreground">Se duas promoções valem para o mesmo produto, vale a de maior desconto (não somam).</p>
            )}
          </>
        )}
      </div>

      <Dialog open={modal} onOpenChange={(v) => (v ? setModal(true) : sairDoModal())}>
        <DialogContent className="max-w-xl">
          <DialogHeader className="text-left">
            <DialogTitle>{editandoId ? "Editar promoção" : "Nova promoção"}</DialogTitle>
            <DialogDescription>
              Passo {passo} de 2: {passo === 1 ? "o que entra e quanto de desconto. O desconto é cobrado no pedido." : "quando vale."}
            </DialogDescription>
          </DialogHeader>
          {!editandoId && passo === 1 && (
            <SugestaoAssistente
              texto="Quer que eu monte essa promoção? Me diga o produto ou categoria, o desconto e até quando vale."
              mensagem="Quero criar uma promoção. Me ajuda a montar?"
            />
          )}
          {passo === 1 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor="promo-nome">Nome da promoção</Label>
                <Input id="promo-nome" className="mt-2" placeholder="Ex.: Espetinhos em dobro de sabor" value={nome} onChange={(e) => setNome(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="promo-escopo">Vale para</Label>
                <select id="promo-escopo" className={cn(fieldClass, "mt-2 h-11")} value={escopo} onChange={(e) => setEscopo(e.target.value as EscopoPromocao)}>
                  <option value="categoria">Uma categoria inteira</option>
                  <option value="produto">Um produto</option>
                </select>
              </div>
              {escopo === "categoria" ? (
                <div>
                  <Label htmlFor="promo-categoria">Categoria</Label>
                  <select id="promo-categoria" className={cn(fieldClass, "mt-2 h-11")} value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                    {categorias.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <Label htmlFor="promo-produto">Produto</Label>
                  <select id="promo-produto" className={cn(fieldClass, "mt-2 h-11")} value={produtoId} onChange={(e) => setProdutoId(e.target.value)}>
                    {produtos.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="sm:col-span-2">
                <Label htmlFor="promo-pct">Desconto (%)</Label>
                <Input id="promo-pct" className="mt-2" type="number" min="1" max="90" step="0.5" placeholder="Ex.: 15" value={percentual} onChange={(e) => setPercentual(e.target.value)} />
                <p className="mt-1.5 text-xs text-admin-muted-foreground">De 1% a 90%.</p>
              </div>
              <div className="rounded-md bg-admin-muted px-3 py-2 text-sm sm:col-span-2">
                <p>
                  {afetados.length === 0
                    ? "Nenhum produto cadastrado neste alvo: a promoção não terá efeito."
                    : `Vale para ${afetados.length} ${afetados.length === 1 ? "produto" : "produtos"}.${
                        exemplo && pct > 0 && pct <= 90
                          ? ` Ex.: ${exemplo.nome} de ${brl(exemplo.preco)} por ${brl(precoComDesconto(exemplo.preco, pct))}.`
                          : ""
                      }`}
                </p>
                {/* só produto único: o simulador publica por produto e mudaria o alvo de uma categoria */}
                {!editandoId && escopo === "produto" && produtoId && (
                  <Button
                    variant="outline"
                    className="mt-2 h-11"
                    onClick={() => simular({ produtoId, percentual: pct > 0 && pct <= 90 ? pct : undefined, nome, inicio, fim })}
                  >
                    <Calculator /> Ver quanto sobra
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="promo-inicio">Começa em (opcional)</Label>
                <input id="promo-inicio" type="datetime-local" className={cn(fieldClass, "mt-2 h-11")} value={inicio} onChange={(e) => setInicio(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="promo-fim">Termina em (opcional)</Label>
                <input id="promo-fim" type="datetime-local" className={cn(fieldClass, "mt-2 h-11")} value={fim} onChange={(e) => setFim(e.target.value)} />
              </div>
              <p className="text-xs text-admin-muted-foreground sm:col-span-2">Horário de Brasília. Sem datas, a promoção vale até você desligar.</p>
              <label className="flex items-start gap-3 sm:col-span-2">
                <Switch checked={permiteCupom} onCheckedChange={setPermiteCupom} />
                <span className="text-sm">
                  <b>Aceita cupom</b>
                  <span className="block text-admin-muted-foreground">{permiteCupom ? "O cliente pode usar cupom ou cashback além desta promoção." : "Pedido com este item não aceita cupom nem cashback."}</span>
                </span>
              </label>
              <label className="flex items-start gap-3 sm:col-span-2">
                <Switch checked={freteGratis} onCheckedChange={setFreteGratis} />
                <span className="text-sm">
                  <b>Entrega grátis</b>
                  <span className="block text-admin-muted-foreground">{freteGratis ? "Pedido com este item sai sem taxa de entrega." : "A taxa de entrega continua normal."}</span>
                </span>
              </label>
            </div>
          )}
          {passo === 2 && fimAntesDoInicio && (
            <p role="alert" className="text-sm font-medium text-sit-erro">
              O fim da promoção precisa ser depois do início.
            </p>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" className="h-11" onClick={() => (passo === 1 ? sairDoModal() : window.history.back())}>
              {passo === 1 ? "Cancelar" : "Voltar"}
            </Button>
            {passo === 1 ? (
              <Button className="h-11" onClick={() => setPasso(2)} disabled={!passo1Valido}>
                Continuar
              </Button>
            ) : (
              <Button className="h-11" onClick={salvar} disabled={salvando || !valido}>
                {salvando ? "Salvando..." : editandoId ? "Salvar alterações" : "Criar promoção"}
              </Button>
            )}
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

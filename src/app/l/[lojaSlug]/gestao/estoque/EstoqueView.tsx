"use client";

import { PublicadosSemEstoque } from "@/components/admin/estoque/PublicadosSemEstoque";
import { useEffect, Fragment, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { Abas, EmptyState, FUNDO_SITUACAO, PageHeader, Panel, SearchBox } from "@/components/admin/mesaviva/shared";
import { Chips } from "@/components/admin/estoque/Chips";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { useToast } from "@/components/ui/toast/toast-context";
import { EstoqueProduto, type AcaoEstoque } from "@/components/admin/estoque/EstoqueProduto";
import { ROTULO_SITUACAO, SeloSituacao } from "@/components/admin/estoque/SeloSituacao";
import { cancelarPedidoPago, confirmarEstorno, liberarPedidoPago, resolverCancelamentoEstoque, resolverSemVinculo } from "@/lib/data/estoque-actions";
import { formatMoney } from "@/lib/format";
import { EVENTO_PENDENCIA_ESTOQUE } from "@/lib/estoque/eventos";
import { compararPorAcao, type Situacao } from "@/lib/estoque/previsao";
import { ROTULO_MOVIMENTO, type DadosEstoque, type ProdutoEstoque } from "@/lib/estoque/tipos";
import { cn } from "@/lib/cn";
import { CancelamentosIngredientes, Ingredientes } from "@/components/admin/insumos/Ingredientes";
import type { DadosInsumos } from "@/lib/insumos/tipos";

const ABAS = ["Estoque", "Movimentações", "Ingredientes"];
type Filtro = "todos" | "repor" | "sem-controle";
const precisaRepor = (p: ProdutoEstoque) => p.ativo && !["ok", "insuficiente"].includes(p.previsao.situacao);
const unidades = (p: ProdutoEstoque) => (p.reservado > 0 ? `${p.saldo} em estoque, ${p.reservado} reservadas` : `${p.saldo} em estoque`);

const fmtData = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const campoSelect =
  "h-11 w-full rounded-md border border-admin-input bg-admin-card px-3 text-sm text-admin-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring sm:w-56";

type Aberto = { id: string; acao: AcaoEstoque | null };

function Detalhes({ p, onAbrir }: { p: ProdutoEstoque; onAbrir: (a: Aberto) => void }) {
  const v = p.previsao;
  return (
    <div className="space-y-3 rounded-lg bg-admin-muted/60 p-4 text-sm">
      <p className="text-xs text-admin-muted-foreground">{unidades(p)}</p>
      <dl className="grid gap-3 sm:grid-cols-3">
        <div>
          <dt className="text-xs font-bold text-admin-muted-foreground">Consumo observado</dt>
          <dd className="mt-0.5 text-admin-foreground">
            {v.mediaDia === null ? "Ainda sem média" : `${v.mediaDia.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} un. por dia de operação (${v.consumo} em ${v.diasObservados} dias)`}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-bold text-admin-muted-foreground">Prazo do fornecedor</dt>
          <dd className="mt-0.5 text-admin-foreground">{p.prazoDias === null ? "Não informado" : p.prazoDias === 1 ? "1 dia" : `${p.prazoDias} dias`}</dd>
        </div>
        <div>
          <dt className="text-xs font-bold text-admin-muted-foreground">Motivo</dt>
          <dd className="mt-0.5 text-admin-foreground">{v.motivo}</dd>
        </div>
      </dl>
      {v.avisos.map((a) => (
        <p key={a} className="text-xs text-admin-muted-foreground">
          {a}
        </p>
      ))}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button variant="outline" className="h-11" onClick={() => onAbrir({ id: p.produtoId, acao: "entrada" })}>
          Registrar entrada
        </Button>
        <Button variant="outline" className="h-11" onClick={() => onAbrir({ id: p.produtoId, acao: "ajuste" })}>
          Conferir saldo
        </Button>
        <Button variant="ghost" className="h-11" onClick={() => onAbrir({ id: p.produtoId, acao: null })}>
          Perda, mínimo e prazo
        </Button>
      </div>
    </div>
  );
}

export function EstoqueView({ lojaId, nomeLoja, dados, insumos }: { lojaId: string | null; nomeLoja: string; dados: DadosEstoque; insumos: DadosInsumos }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const router = useRouter();
  const { mostrarToast } = useToast();
  const abaUrl = useSearchParams().get("aba");
  const [aba, setAba] = useState(abaUrl === "ingredientes" ? "Ingredientes" : ABAS[0]);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [situacao, setSituacao] = useState<Situacao | "todas">("todas");
  const [expandido, setExpandido] = useState<string | null>(null);
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const [resolvendo, setResolvendo] = useState(false);
  const [confirmandoCancelar, setConfirmandoCancelar] = useState<string | null>(null);

  useEffect(() => {
    const atualizar = () => router.refresh();
    window.addEventListener(EVENTO_PENDENCIA_ESTOQUE, atualizar);
    return () => window.removeEventListener(EVENTO_PENDENCIA_ESTOQUE, atualizar);
  }, [router]);

  const q = busca.trim().toLowerCase();
  // uma lista só: primeiro o que pede ação, depois o que ainda não tem controle
  const lista = useMemo(
    () =>
      dados.produtos
        .filter((p) => !q || p.nome.toLowerCase().includes(q))
        .filter((p) => situacao === "todas" || (p.ativo && p.previsao.situacao === situacao))
        .filter((p) => filtro === "todos" || (filtro === "repor" ? precisaRepor(p) : !p.ativo))
        .sort((a, b) => Number(b.ativo) - Number(a.ativo) || (a.ativo ? compararPorAcao(a.previsao, b.previsao) : a.nome.localeCompare(b.nome, "pt-BR"))),
    [dados.produtos, situacao, filtro, q],
  );
  const controlados = lista.filter((p) => p.ativo);
  const semControle = lista.filter((p) => !p.ativo);
  const totalControlados = dados.produtos.filter((p) => p.ativo).length;
  const movimentos = dados.movimentos.filter((m) => !q || m.produto.toLowerCase().includes(q));
  const produtoAberto = aberto ? dados.produtos.find((p) => p.produtoId === aberto.id) : undefined;

  async function resolver(operacao: () => Promise<void>, sucesso: string) {
    setResolvendo(true);
    try {
      await operacao();
      mostrarToast(sucesso);
      setConfirmandoCancelar(null);
      router.refresh();
    } catch (e) {
      mostrarToast(e instanceof Error ? e.message : "Não deu pra salvar. Tente de novo.", "erro");
    } finally {
      setResolvendo(false);
    }
  }

  const nadaEncontrado = <EmptyState illustration="menu" title="Nada encontrado" description="Ajuste a busca ou os filtros." />;

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader title="Estoque" />

        {lojaId && <PublicadosSemEstoque lojaId={lojaId} />}

        {!dados.disponivel ? (
          <Panel>
            <EmptyState
              illustration="clipboard"
              title="Não deu pra carregar o estoque"
              description="Tente de novo em instantes. Se continuar, fale com o suporte."
              action={
                <Button className="h-11" onClick={() => router.refresh()}>
                  Tentar de novo
                </Button>
              }
            />
          </Panel>
        ) : (
          <>
            {dados.pagamentosSemEstoque.length > 0 && (
              <div className={cn("rounded-xl p-4", FUNDO_SITUACAO.erro)}>
                <p className="text-sm font-extrabold">Pagos, mas sem estoque: você decide</p>
                <p className="mt-1 text-xs text-admin-foreground">
                  O pagamento foi aprovado quando as unidades ou os ingredientes já tinham saído. Estes pedidos não foram pro preparo. Reponha o produto e libere, ou cancele e faça o estorno no painel do seu meio de pagamento.
                </p>
                <ul className="mt-2 divide-y divide-admin-destructive/20">
                  {dados.pagamentosSemEstoque.map((p) => (
                    <li key={p.pedidoId} className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between">
                      <span className="min-w-0 text-sm text-admin-foreground">
                        <b>#{p.pedidoId.slice(0, 8)}</b> · {p.itens} · {formatMoney(p.valor)} · {fmtData.format(new Date(p.desde))}
                      </span>
                      {confirmandoCancelar === p.pedidoId ? (
                        <span className="flex flex-wrap gap-2">
                          <Button size="sm" variant="outline" className="h-11 flex-1" disabled={resolvendo} onClick={() => setConfirmandoCancelar(null)}>
                            Voltar
                          </Button>
                          <Button size="sm" className="h-11 flex-1" disabled={resolvendo} onClick={() => resolver(() => cancelarPedidoPago(p.pedidoId), "Pedido cancelado. Faça o estorno no meio de pagamento")}>
                            Confirmar cancelamento
                          </Button>
                        </span>
                      ) : (
                        <span className="flex flex-wrap gap-2">
                          <Button size="sm" className="h-11 flex-1" disabled={resolvendo} onClick={() => resolver(async () => {
                            await liberarPedidoPago(p.pedidoId);
                            // a venda acabou de virar transação: tenta buscar a taxa (se falhar, fica em Receita > Buscar taxas)
                            void fetch("/api/pagamento/conciliar-taxa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lojaSlug }) }).catch(() => {});
                          }, "Pedido liberado pro preparo")}>
                            Liberar para preparo
                          </Button>
                          <Button size="sm" variant="outline" className="h-11 flex-1" disabled={resolvendo} onClick={() => setConfirmandoCancelar(p.pedidoId)}>
                            Cancelar pedido
                          </Button>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {dados.estornosPendentes.length > 0 && (
              <div className={cn("rounded-xl p-4", FUNDO_SITUACAO.erro)}>
                <p className="text-sm font-extrabold">Estorno manual pendente</p>
                <p className="mt-1 text-xs text-admin-foreground">
                  Estes pedidos foram pagos e cancelados por falta de estoque. O MesaViva não devolve o dinheiro sozinho: faça o estorno no painel do seu meio de pagamento e só depois marque aqui.
                </p>
                <ul className="mt-2 divide-y divide-admin-destructive/20">
                  {dados.estornosPendentes.map((p) => (
                    <li key={p.pedidoId} className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between">
                      <span className="min-w-0 text-sm text-admin-foreground">
                        <b>#{p.pedidoId.slice(0, 8)}</b> · {p.itens} · {formatMoney(p.valor)}
                      </span>
                      {confirmandoCancelar === p.pedidoId ? (
                        <span className="flex flex-wrap gap-2">
                          <Button size="sm" variant="outline" className="h-11 flex-1" disabled={resolvendo} onClick={() => setConfirmandoCancelar(null)}>
                            Voltar
                          </Button>
                          <Button size="sm" className="h-11 flex-1" disabled={resolvendo} onClick={() => resolver(() => confirmarEstorno(p.pedidoId), "Devolução registrada")}>
                            Sim, já devolvi
                          </Button>
                        </span>
                      ) : (
                        <Button size="sm" variant="outline" className="h-11" disabled={resolvendo} onClick={() => setConfirmandoCancelar(p.pedidoId)}>
                          Já fiz o estorno
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {dados.cancelamentos.length > 0 && (
              <div className={cn("rounded-xl p-4", FUNDO_SITUACAO.pendente)}>
                <p className="text-sm font-extrabold">Pedidos cancelados depois de pagos: a unidade voltou?</p>
                <ul className="mt-2 divide-y divide-admin-warning/20">
                  {dados.cancelamentos.map((c) => (
                    <li key={`${c.pedidoId}|${c.produtoId}`} className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between">
                      <span className="text-sm text-admin-warning-foreground">
                        <b>
                          {c.quantidade}× {c.produto}
                        </b>{" "}
                        · pedido de {fmtData.format(new Date(c.criadoEm))}
                      </span>
                      <span className="flex gap-2">
                        <Button size="sm" variant="outline" className="h-11 flex-1" disabled={resolvendo} onClick={() => resolver(() => resolverCancelamentoEstoque(c.pedidoId, c.produtoId, "retorno"), "Unidades devolvidas ao estoque")}>
                          Voltar ao estoque
                        </Button>
                        <Button size="sm" variant="outline" className="h-11 flex-1" disabled={resolvendo} onClick={() => resolver(() => resolverCancelamentoEstoque(c.pedidoId, c.produtoId, "perda"), "Perda registrada")}>
                          Registrar perda
                        </Button>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <CancelamentosIngredientes dados={insumos} />

            {dados.semVinculo.length > 0 && (
              <details className="rounded-xl border border-admin-border bg-admin-card p-4 text-sm">
                <summary className="cursor-pointer font-bold text-admin-foreground">
                  Saldo e previsão parciais: {dados.semVinculo.length === 1 ? "1 item de marketplace" : `${dados.semVinculo.length} itens de marketplace`} sem vínculo com o cardápio
                </summary>
                <p className="mt-2 text-admin-muted-foreground">
                  Estas vendas não baixaram o estoque (ou baixaram só em parte): o item não tem vínculo com um produto seu, ou tem tamanho ou adicional que o marketplace não informa. Confira o saldo por contagem e marque como conferido.
                </p>
                <ul className="mt-2 space-y-1 text-admin-foreground">
                  {dados.semVinculo.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3">
                      <span>
                        {s.quantidade}× {s.nome}
                      </span>
                      <Button size="sm" variant="outline" className="h-11" disabled={resolvendo} onClick={() => resolver(() => resolverSemVinculo(s.id), "Marcado como conferido")}>
                        Já conferi
                      </Button>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            <div className="space-y-3">
              <div className="[&>[role=tablist]]:overflow-y-hidden [&>[role=tablist]]:[scrollbar-width:none]">
                <Abas itens={ABAS.map((a) => ({ valor: a, rotulo: a }))} valor={aba} onChange={setAba} />
              </div>
              {aba !== "Ingredientes" && (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <SearchBox placeholder="Buscar produto" value={busca} onChange={setBusca} />
                  {aba === "Estoque" && (
                    <select aria-label="Filtrar por situação" value={situacao} onChange={(e) => setSituacao(e.target.value as Situacao | "todas")} className={campoSelect}>
                      <option value="todas">Todas as situações</option>
                      {(Object.keys(ROTULO_SITUACAO) as Situacao[]).map((s) => (
                        <option key={s} value={s}>
                          {ROTULO_SITUACAO[s]}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
              {aba === "Estoque" && (
                <Chips
                  rotulo="Filtrar produtos"
                  valor={filtro}
                  onChange={setFiltro}
                  itens={[
                    { valor: "todos", rotulo: "Todos", contador: dados.produtos.length },
                    { valor: "repor", rotulo: "Precisa repor", contador: dados.produtos.filter(precisaRepor).length },
                    { valor: "sem-controle", rotulo: "Sem controle", contador: dados.produtos.length - totalControlados },
                  ]}
                />
              )}
            </div>

            {aba === "Ingredientes" ? (
              <Ingredientes dados={insumos} />
            ) : (
            <Panel className="overflow-hidden">
              {aba === "Estoque" && (
                <>
                  {totalControlados === 0 && dados.produtos.length > 0 && (
                    <p className="border-b border-admin-border px-4 py-3 text-sm text-admin-muted-foreground">
                      Nenhum produto com controle de estoque. Toque em “Ligar controle” e informe quantas unidades você tem.
                    </p>
                  )}
                  {lista.length === 0 && nadaEncontrado}
                  {controlados.length > 0 && (
                    <>
                      <table className="hidden w-full text-sm md:table">
                        <thead>
                          <tr className="border-b border-admin-border text-left text-xs text-admin-muted-foreground">
                            <th scope="col" className="px-5 py-3 font-bold">Produto</th>
                            <th scope="col" className="px-3 py-3 text-right font-bold">Disponível</th>
                            <th scope="col" className="px-3 py-3 font-bold">Cobertura</th>
                            <th scope="col" className="px-3 py-3 font-bold">Situação</th>
                            <th scope="col" className="w-14 px-3 py-3">
                              <span className="sr-only">Detalhes</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {controlados.map((p) => (
                            <Fragment key={p.produtoId}>
                              <tr className="border-b border-admin-border last:border-b-0">
                                <th scope="row" className="px-5 py-2 text-left font-extrabold text-admin-foreground">{p.nome}</th>
                                <td className={cn("px-3 py-2 text-right text-base font-extrabold tabular-nums", p.previsao.disponivel <= 0 && "text-sit-erro")}>{p.previsao.disponivel}</td>
                                <td className="px-3 py-2 text-admin-muted-foreground">{p.previsao.cobertura}</td>
                                <td className="px-3 py-2">
                                  <SeloSituacao situacao={p.previsao.situacao} />
                                </td>
                                <td className="px-3 py-2">
                                  <Button variant="ghost" size="icon" className="size-11" aria-expanded={expandido === p.produtoId} aria-label={`Detalhes de ${p.nome}`} onClick={() => setExpandido(expandido === p.produtoId ? null : p.produtoId)}>
                                    <ChevronDown className={cn("size-4 transition-transform", expandido === p.produtoId && "rotate-180")} />
                                  </Button>
                                </td>
                              </tr>
                              {expandido === p.produtoId && (
                                <tr className="border-b border-admin-border last:border-b-0">
                                  <td colSpan={5} className="px-5 pb-4">
                                    <Detalhes p={p} onAbrir={setAberto} />
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          ))}
                        </tbody>
                      </table>
                      <ul className="divide-y divide-admin-border md:hidden">
                        {controlados.map((p) => (
                          <li key={p.produtoId}>
                            <button type="button" aria-expanded={expandido === p.produtoId} onClick={() => setExpandido(expandido === p.produtoId ? null : p.produtoId)} className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left">
                              <span className="min-w-0 flex-1">
                                <span className="block break-words font-extrabold text-admin-foreground">{p.nome}</span>
                                <span className="mt-0.5 block text-xs text-admin-muted-foreground">{p.previsao.cobertura}</span>
                                <SeloSituacao situacao={p.previsao.situacao} className="mt-1.5" />
                              </span>
                              <span className={cn("flex-none text-right text-xl font-extrabold tabular-nums", p.previsao.disponivel <= 0 ? "text-sit-erro" : "text-admin-foreground")}>
                                {p.previsao.disponivel}
                                <span className="block text-[11px] font-bold text-admin-muted-foreground">un.</span>
                              </span>
                              <ChevronDown className={cn("size-4 flex-none text-admin-muted-foreground transition-transform", expandido === p.produtoId && "rotate-180")} />
                            </button>
                            {expandido === p.produtoId && (
                              <div className="px-4 pb-4">
                                <Detalhes p={p} onAbrir={setAberto} />
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {semControle.length > 0 && (
                    <>
                      <h2 className="border-y border-admin-border bg-admin-muted px-4 py-2 text-sm font-extrabold sm:px-5">Sem controle de estoque</h2>
                      <ul className="divide-y divide-admin-border">
                        {semControle.map((p) => (
                          <li key={p.produtoId} className="flex items-center gap-3 px-4 py-2 sm:px-5">
                            <span className="min-w-0 flex-1 break-words font-bold text-admin-foreground">{p.nome}</span>
                            <Button variant="outline" className="h-11 flex-none" onClick={() => setAberto({ id: p.produtoId, acao: null })}>
                              Ligar controle
                            </Button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </>
              )}

              {aba === "Movimentações" &&
                (dados.movimentos.length === 0 ? (
                  <EmptyState illustration="clipboard" title="Nenhuma movimentação ainda" description="Assim que você ligar o controle de um produto, tudo que mexer no saldo aparece aqui." />
                ) : movimentos.length === 0 ? (
                  nadaEncontrado
                ) : (
                  <ul className="divide-y divide-admin-border">
                    {movimentos.map((m) => (
                      <li key={m.id} className="flex items-start gap-3 px-4 py-3 text-sm sm:px-5">
                        <span className="min-w-0 flex-1">
                          <span className="block font-bold text-admin-foreground">
                            {ROTULO_MOVIMENTO[m.tipo]} · {m.produto}
                          </span>
                          <span className="mt-0.5 block text-xs text-admin-muted-foreground">
                            {fmtData.format(new Date(m.criadoEm))} · {m.motivo} · {m.pedidoId ? `pedido ${m.pedidoId.slice(0, 8)}` : m.porUsuario ? "pelo painel" : "automático"}
                          </span>
                        </span>
                        <span className="flex-none text-right tabular-nums">
                          <span className={cn("block font-extrabold", m.delta < 0 ? "text-sit-erro" : "text-sit-pronto")}>
                            {m.delta > 0 ? `+${m.delta}` : m.delta}
                          </span>
                          <span className="block text-xs text-admin-muted-foreground">saldo {m.saldoDepois}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ))}
            </Panel>
            )}
          </>
        )}
      </div>

      <Dialog open={!!produtoAberto} onOpenChange={(v) => !v && setAberto(null)}>
        {produtoAberto && aberto && (
          <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
            <DialogHeader className="text-left">
              <DialogTitle>{produtoAberto.nome}</DialogTitle>
              <DialogDescription>Estoque do produto</DialogDescription>
            </DialogHeader>
            <EstoqueProduto key={`${aberto.id}|${aberto.acao}`} produto={produtoAberto} acaoInicial={aberto.acao} />
          </DialogContent>
        )}
      </Dialog>
    </AppShell>
  );
}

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
import { CARTAO_MOVEL, LINHA_CABECA, PAINEL_LISTA } from "@/components/admin/estoque/tabela";
import { disponivel as disponivelIngrediente, estoqueBaixo } from "@/lib/insumos/calculo";
import { CancelamentosIngredientes, Ingredientes } from "@/components/admin/insumos/Ingredientes";
import type { DadosInsumos } from "@/lib/insumos/tipos";

const ABAS = ["Produtos", "Ingredientes", "Movimentações"];
type Filtro = "todos" | "repor" | "sem-controle";
const precisaRepor = (p: ProdutoEstoque) => p.ativo && !["ok", "insuficiente"].includes(p.previsao.situacao);
const unidades = (p: ProdutoEstoque) => (p.reservado > 0 ? `${p.saldo} em estoque, ${p.reservado} reservadas` : `${p.saldo} em estoque`);

const fmtData = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const campoSelect =
  "h-11 w-full rounded-md border border-admin-input bg-admin-card px-3 text-sm text-admin-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring sm:w-56";

const diaBrasilia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });
const selo = "rounded-[5px]";

function Metrica({ rotulo, valor, detalhe, cor }: { rotulo: string; valor: string | number; detalhe: string; cor?: string }) {
  return (
    <Panel className="p-3 md:p-4">
      <p className="text-[13px] font-semibold text-admin-muted-foreground">{rotulo}</p>
      <p className={cn("mt-1 text-2xl font-extrabold tabular-nums md:text-[27px]", cor)}>{valor}</p>
      <p className="text-xs text-admin-muted-foreground">{detalhe}</p>
    </Panel>
  );
}

type Aberto = { id: string; acao: AcaoEstoque | null };

const origemMov = (m: DadosEstoque["movimentos"][number]) => (m.pedidoId ? `pedido ${m.pedidoId.slice(0, 8)}` : m.porUsuario ? "pelo painel" : "automático");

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

  const ingredientes = insumos.disponivel ? insumos.ingredientes : [];
  const semEstoque =
    dados.produtos.filter((p) => p.ativo && p.previsao.disponivel <= 0).length + ingredientes.filter((i) => disponivelIngrediente(i) <= 0).length;
  const baixo =
    dados.produtos.filter((p) => p.ativo && p.previsao.disponivel > 0 && precisaRepor(p)).length +
    ingredientes.filter((i) => disponivelIngrediente(i) > 0 && estoqueBaixo(i)).length;
  // o painel carrega só as últimas movimentações de produtos: se todas forem de hoje, o número é um piso
  const hoje = diaBrasilia.format(new Date());
  const movHoje = dados.movimentos.filter((m) => diaBrasilia.format(new Date(m.criadoEm)) === hoje).length;
  const escopoItens = insumos.disponivel ? "Produtos e ingredientes" : "Só produtos";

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
        <PageHeader title="Estoque" description="Acompanhe produtos, ingredientes e movimentações." />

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
              <div className="rounded-mv border border-l-4 border-admin-border border-l-sit-erro bg-admin-card p-4 shadow-(--mv-sombra)">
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
              <div className={cn("rounded-mv p-4", FUNDO_SITUACAO.erro)}>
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
              <div className="rounded-mv border border-l-4 border-admin-border border-l-sit-preparo bg-admin-card p-4 shadow-(--mv-sombra)">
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
              <details className="rounded-mv border border-admin-border bg-admin-card p-4 text-sm">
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

            <div className="grid grid-cols-2 gap-2 md:gap-4 lg:grid-cols-4">
              <Metrica rotulo="Itens cadastrados" valor={dados.produtos.length + ingredientes.length} detalhe={escopoItens} />
              <Metrica rotulo="Baixo estoque" valor={baixo} detalhe="Repor em breve" cor={baixo ? "text-sit-pendente" : undefined} />
              <Metrica rotulo="Sem estoque" valor={semEstoque} detalhe="Itens com controle" cor={semEstoque ? "text-sit-erro" : undefined} />
              <Metrica rotulo="Movimentações hoje" valor={movHoje > 0 && movHoje === dados.movimentos.length && movHoje >= 200 ? `${movHoje}+` : movHoje} detalhe="De produtos" />
            </div>

            <div className="space-y-3">
              <div className="[&>[role=tablist]]:overflow-y-hidden [&>[role=tablist]]:[scrollbar-width:none]">
                <Abas itens={ABAS.map((a) => ({ valor: a, rotulo: a }))} valor={aba} onChange={setAba} />
              </div>
              {aba !== "Ingredientes" && (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <SearchBox placeholder="Buscar produto" value={busca} onChange={setBusca} className="sm:w-auto sm:flex-1" />
                  {aba === "Produtos" && (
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
              {aba === "Produtos" && (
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
            <Panel className={PAINEL_LISTA}>
              {aba === "Produtos" && (
                <>
                  {totalControlados === 0 && dados.produtos.length > 0 && (
                    <p className="pb-3 text-sm text-admin-muted-foreground lg:border-b lg:border-admin-border lg:px-4 lg:py-3">
                      Nenhum produto com controle de estoque. Toque em “Ligar controle” e informe quantas unidades você tem.
                    </p>
                  )}
                  {lista.length === 0 && nadaEncontrado}
                  {controlados.length > 0 && (
                    <>
                      <table className="hidden w-full text-sm lg:table">
                        <thead>
                          <tr className={LINHA_CABECA}>
                            <th scope="col" className="px-4 py-3 font-bold">Produto</th>
                            <th scope="col" className="px-3 py-3 font-bold">Disponível</th>
                            <th scope="col" className="px-3 py-3 font-bold">Mínimo</th>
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
                                <th scope="row" className="px-4 py-2 text-left font-bold text-admin-foreground">{p.nome}</th>
                                <td className={cn("px-3 py-2 font-bold tabular-nums", p.previsao.disponivel <= 0 && "text-sit-erro")}>{p.previsao.disponivel} un.</td>
                                <td className="px-3 py-2 tabular-nums">{p.minimo === null ? "—" : `${p.minimo} un.`}</td>
                                <td className="px-3 py-2 text-admin-muted-foreground">{p.previsao.cobertura}</td>
                                <td className="px-3 py-2">
                                  <SeloSituacao situacao={p.previsao.situacao} className={selo} />
                                </td>
                                <td className="px-3 py-2">
                                  <Button variant="ghost" size="icon" className="size-11" aria-expanded={expandido === p.produtoId} aria-label={`Detalhes de ${p.nome}`} onClick={() => setExpandido(expandido === p.produtoId ? null : p.produtoId)}>
                                    <ChevronDown className={cn("size-4 transition-transform", expandido === p.produtoId && "rotate-180")} />
                                  </Button>
                                </td>
                              </tr>
                              {expandido === p.produtoId && (
                                <tr className="border-b border-admin-border last:border-b-0">
                                  <td colSpan={6} className="px-4 pb-4">
                                    <Detalhes p={p} onAbrir={setAberto} />
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          ))}
                        </tbody>
                      </table>
                      <ul className="space-y-2 lg:hidden">
                        {controlados.map((p) => (
                          <li key={p.produtoId} className={CARTAO_MOVEL}>
                            <button type="button" aria-expanded={expandido === p.produtoId} onClick={() => setExpandido(expandido === p.produtoId ? null : p.produtoId)} className="block w-full px-3 py-2.5 text-left">
                              <span className="flex items-center gap-2 border-b border-admin-border pb-2">
                                <span className="min-w-0 flex-1 break-words font-bold text-admin-foreground">{p.nome}</span>
                                <SeloSituacao situacao={p.previsao.situacao} className={selo} />
                                <ChevronDown className={cn("size-4 flex-none text-admin-muted-foreground transition-transform", expandido === p.produtoId && "rotate-180")} />
                              </span>
                              {[
                                ["Disponível", `${p.previsao.disponivel} un.`],
                                ["Mínimo", p.minimo === null ? "—" : `${p.minimo} un.`],
                                ["Cobertura", p.previsao.cobertura],
                              ].map(([rotulo, valor]) => (
                                <span key={rotulo} className="flex items-baseline justify-between gap-3 pt-1.5">
                                  <span className="text-[11px] text-admin-muted-foreground">{rotulo}</span>
                                  <span className={cn("text-right tabular-nums", rotulo === "Disponível" && p.previsao.disponivel <= 0 ? "font-bold text-sit-erro" : "text-admin-foreground")}>{valor}</span>
                                </span>
                              ))}
                            </button>
                            {expandido === p.produtoId && (
                              <div className="px-3 pb-3">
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
                      <h2 className="px-1 pb-2 pt-4 text-sm font-extrabold lg:border-y lg:border-admin-border lg:bg-admin-muted lg:px-4 lg:py-2">Sem controle de estoque</h2>
                      <ul className="max-lg:space-y-2 lg:divide-y lg:divide-admin-border">
                        {semControle.map((p) => (
                          <li key={p.produtoId} className={cn("flex items-center gap-3 px-3 py-2 lg:px-4", "max-lg:rounded-mv max-lg:border max-lg:border-admin-border max-lg:bg-admin-card")}>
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
                  <>
                    <table className="hidden w-full text-sm lg:table">
                      <thead>
                        <tr className={LINHA_CABECA}>
                          <th scope="col" className="px-4 py-3 font-bold">Produto</th>
                          <th scope="col" className="px-3 py-3 font-bold">Movimentação</th>
                          <th scope="col" className="px-3 py-3 font-bold">Quando</th>
                          <th scope="col" className="px-3 py-3 text-right font-bold">Quantidade</th>
                          <th scope="col" className="px-4 py-3 text-right font-bold">Saldo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {movimentos.map((m) => (
                          <tr key={m.id} className="border-b border-admin-border align-top last:border-b-0">
                            <th scope="row" className="px-4 py-3 text-left font-bold text-admin-foreground">{m.produto}</th>
                            <td className="px-3 py-3">
                              {ROTULO_MOVIMENTO[m.tipo]}
                              <span className="block text-xs text-admin-muted-foreground">{m.motivo} · {origemMov(m)}</span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-admin-muted-foreground">{fmtData.format(new Date(m.criadoEm))}</td>
                            <td className={cn("px-3 py-3 text-right font-extrabold tabular-nums", m.delta < 0 ? "text-sit-erro" : "text-sit-pronto")}>{m.delta > 0 ? `+${m.delta}` : m.delta}</td>
                            <td className="px-4 py-3 text-right tabular-nums">{m.saldoDepois}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <ul className="space-y-2 lg:hidden">
                      {movimentos.map((m) => (
                        <li key={m.id} className={cn(CARTAO_MOVEL, "flex items-start gap-3 px-3 py-2.5 text-sm")}>
                          <span className="min-w-0 flex-1">
                            <span className="block font-bold text-admin-foreground">
                              {ROTULO_MOVIMENTO[m.tipo]} · {m.produto}
                            </span>
                            <span className="mt-0.5 block text-xs text-admin-muted-foreground">
                              {fmtData.format(new Date(m.criadoEm))} · {m.motivo} · {origemMov(m)}
                            </span>
                          </span>
                          <span className="flex-none text-right tabular-nums">
                            <span className={cn("block font-extrabold", m.delta < 0 ? "text-sit-erro" : "text-sit-pronto")}>{m.delta > 0 ? `+${m.delta}` : m.delta}</span>
                            <span className="block text-xs text-admin-muted-foreground">saldo {m.saldoDepois}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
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

"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UtensilsCrossed } from "lucide-react";
import { Abas, Indicadores, Panel } from "@/components/admin/teifood/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { IconePagamento } from "@/components/cliente/IconePagamento";
import { cn } from "@/lib/cn";
import { FORMAS, calcularDesconto, dinheiroNaGaveta, dividir, porForma, somar, type Forma, type TipoDesconto } from "@/lib/caixa/calculo";
import type { DadosCaixa } from "@/lib/caixa/dados";
import { buscarPedidosAdminSupabase, registrarMotivoCancelamento } from "@/lib/data/pedidos-actions";
import { formatDataHora, formatMoney } from "@/lib/format";
import { imprimirComanda } from "@/lib/impressao/comanda";
import { NotaDaVenda } from "../fiscal/Emissao";
import { numeroDigitado } from "@/lib/numero";
import { clienteRepetido } from "@/lib/duplicados";
import { linkWhatsapp as linkWhatsappLoja } from "@/lib/loja/whatsapp-link";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import type { Produto, ProdutoTamanho } from "@/lib/types";
import { chaveDaEntrega, EntregaBalcao, ENTREGA_VAZIA, type CamposEntrega, type Cotacao } from "./EntregaBalcao";

// o carrinho guarda só o que foi escolhido; nome e preço vêm sempre do cardápio atual
type Escolhido = { chave: string; produtoId: string; tamanhoId: string | null; quantidade: number; opcoes: { opcao_id: string; quantidade: number }[]; obs?: string };

function detalhar(l: Escolhido, produtos: Produto[]) {
  const p = produtos.find((x) => x.id === l.produtoId);
  const t = p?.tamanhos.find((x) => x.id === l.tamanhoId);
  if (!p || (l.tamanhoId && !t)) return null;
  const extras = l.opcoes.map((e) => ({ o: p.grupos?.flatMap((g) => g.opcoes).find((o) => o.id === e.opcao_id), qtd: e.quantidade }));
  if (extras.some((e) => !e.o?.disponivel)) return null;
  return { ...l, nome: [p.nome, t?.nome, ...extras.map((e) => e.o!.nome)].filter(Boolean).join(", "), preco: somar([t?.preco ?? p.preco, ...extras.map((e) => e.o!.preco * e.qtd)]) };
}

const campo = "mt-1 h-11 w-full rounded-md border border-campo bg-card px-3 tabular-nums";
const agora = () => new Date().toISOString();
const escolha = "min-h-12 rounded-md border border-borda-forte bg-card px-2 text-sm font-bold aria-pressed:border-botao aria-pressed:bg-destaque-suave aria-pressed:text-navy";

export function Caixa({ lojaId, lojaSlug, nomeLoja, dados, produtos }: { lojaId: string; lojaSlug: string; nomeLoja: string; dados: DadosCaixa; produtos: Produto[] }) {
  const router = useRouter();
  const [demo, setDemo] = useState(dados);
  const d = isSupabaseConfigured ? dados : demo;
  const [aba, setAba] = useState("vender");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);

  /** Na demonstração só muda a tela; de verdade, chama o banco e recarrega. */
  async function executar(funcao: string, args: Record<string, unknown>, simular: (x: DadosCaixa) => DadosCaixa) {
    setOcupado(true);
    setAviso("");
    try {
      if (!isSupabaseConfigured) {
        setDemo(simular);
        return true;
      }
      const { error } = await createClient().rpc(funcao, args);
      if (error) {
        // PGRST202: o banco ainda não tem a função com esses dados (atualização pendente)
        setAviso(error.code === "PGRST202" ? "Esta opção ainda não está liberada no sistema. Tire o desconto ou a entrega e tente de novo." : error.message);
        router.refresh(); // o preço ou o caixa podem ter mudado
        return false;
      }
      router.refresh();
      return true;
    } finally {
      setOcupado(false);
    }
  }

  const gaveta = d.sessao ? dinheiroNaGaveta(d.sessao.valor_inicial, d.movimentos) : 0;

  return (
    <div className="space-y-4">
      <Abas
        itens={[{ valor: "vender", rotulo: "Vender" }, { valor: "caixa", rotulo: "Caixa" }, { valor: "fiado", rotulo: "Fiado" }]}
        valor={aba}
        onChange={(v) => { setAba(v); setAviso(""); }}
      />
      {aviso && <p role="status" className="rounded-md bg-admin-muted px-3 py-2 text-sm font-semibold">{aviso}</p>}
      {!d.sessao && aba !== "caixa" && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-destaque/40 bg-destaque-suave px-4 py-3">
          <p className="min-w-0 flex-1 text-sm font-bold text-titulo">Caixa fechado. Abra para registrar vendas.</p>
          <Button className="min-h-11 rounded-full" onClick={() => setAba("caixa")}>Abrir o caixa</Button>
        </div>
      )}
      {/* fica montada: trocar de aba não apaga a venda em andamento */}
      <div hidden={aba !== "vender"}>
        <Vender lojaId={lojaId} lojaSlug={lojaSlug} nomeLoja={nomeLoja} d={d} produtos={produtos} ocupado={ocupado} executar={executar} setAviso={setAviso} />
      </div>
      {aba === "caixa" && <Gaveta lojaId={lojaId} d={d} gaveta={gaveta} ocupado={ocupado} executar={executar} />}
      {aba === "fiado" && <Fiado lojaId={lojaId} d={d} ocupado={ocupado} executar={executar} setAviso={setAviso} setDemo={setDemo} />}
    </div>
  );
}

type Executar = (funcao: string, args: Record<string, unknown>, simular: (x: DadosCaixa) => DadosCaixa) => Promise<boolean>;
type Comum = { lojaId: string; d: DadosCaixa; ocupado: boolean; executar: Executar };

function Vender({ lojaId, lojaSlug, nomeLoja, d, produtos, ocupado, executar, setAviso }: Comum & { lojaSlug: string; nomeLoja: string; produtos: Produto[]; setAviso: (t: string) => void }) {
  const [busca, setBusca] = useState("");
  const [linhas, setLinhas] = useState<Escolhido[]>([]);
  const [escolhendo, setEscolhendo] = useState<Produto | null>(null);
  const [forma, setForma] = useState<Forma>("dinheiro");
  const [segunda, setSegunda] = useState<Forma | "">("");
  const [valorPrimeira, setValorPrimeira] = useState("");
  const [recebido, setRecebido] = useState("");
  const [nome, setNome] = useState("");
  const [cliente, setCliente] = useState("");
  const [entregue, setEntregue] = useState(false);
  const [maisOpcoes, setMaisOpcoes] = useState(false);
  // a mesma venda reenviada leva a mesma chave: o banco não cobra duas vezes
  const tentativa = useRef<{ assinatura: string; chave: string } | null>(null);

  // item que saiu do cardápio some da conta
  const itens = linhas.map((l) => detalhar(l, produtos)).filter((l) => l !== null);
  const [tipoDesconto, setTipoDesconto] = useState<TipoDesconto>("valor");
  const [desconto, setDesconto] = useState("");
  const subtotal = somar(itens.map((l) => l.preco * l.quantidade));
  const abatido = calcularDesconto(subtotal, tipoDesconto, itens.length ? desconto : "");
  const [comEntrega, setComEntrega] = useState(false);
  const [campos, setCampos] = useState<CamposEntrega>(ENTREGA_VAZIA);
  const [cotacao, setCotacao] = useState<Cotacao | null>(null);
  const [naEntrega, setNaEntrega] = useState(true);
  const cotada = comEntrega && cotacao?.chave === chaveDaEntrega(campos) ? cotacao : null;
  const taxa = cotada?.taxa ?? 0;
  const total = somar([subtotal, -(abatido ?? 0), taxa]);
  const pagamentos = dividir(total, forma, numeroDigitado(valorPrimeira), segunda || null);
  const dinheiro = somar((pagamentos ?? []).filter((p) => p.forma === "dinheiro").map((p) => p.valor));
  const troco = numeroDigitado(recebido) - dinheiro;
  const temFiado = forma === "fiado" || segunda === "fiado";

  function somarLinha(nova: Escolhido) {
    setLinhas((atual) => {
      // linha com observação não junta: a próxima unidade entra numa linha limpa
      const igual = atual.find((l) => l.chave.split("#")[0] === nova.chave && l.obs === undefined);
      if (igual) return atual.map((l) => (l === igual ? { ...l, quantidade: l.quantidade + 1 } : l));
      return [...atual, atual.some((l) => l.chave === nova.chave) ? { ...nova, chave: `${nova.chave}#${Date.now()}` } : nova];
    });
  }
  const anotar = (chave: string, obs: string | undefined) => setLinhas((a) => a.map((x) => (x.chave === chave ? { ...x, obs } : x)));
  function tocar(p: Produto) {
    if (p.tamanhos.length || p.grupos?.length) setEscolhendo(p);
    else somarLinha({ chave: p.id, produtoId: p.id, tamanhoId: null, quantidade: 1, opcoes: [] });
  }

  const [ultima, setUltima] = useState<string | null>(null);
  const [ultimaEntrega, setUltimaEntrega] = useState(false);
  async function imprimir(id: string) {
    const pedido = (await buscarPedidosAdminSupabase(lojaId)).find((p) => p.id === id);
    if (!pedido) return setAviso("Não achei a venda para imprimir. Abra em Pedidos.");
    try {
      await imprimirComanda(pedido, nomeLoja);
    } catch (e) {
      setAviso(e instanceof Error ? e.message : "Não deu para imprimir. Confira a impressora em Gestão > Impressão.");
    }
  }

  async function vender() {
    // os avisos abaixo falam de campos que ficam em "Mais opções"
    if (abatido === null || comEntrega || segunda) setMaisOpcoes(true);
    if (abatido === null) return setAviso("Confira o desconto: ele precisa ser menor que o total dos itens.");
    if (comEntrega && (!nome.trim() || campos.telefone.replace(/\D/g, "").length < 8)) return setAviso("Informe o nome e o telefone de quem pediu.");
    if (comEntrega && !cotada) return setAviso("Calcule a taxa de entrega.");
    if (comEntrega && naEntrega && temFiado) return setAviso("Fiado não é cobrado na entrega.");
    if (!pagamentos) return setAviso("Confira o valor da primeira forma de pagamento.");
    if (temFiado && !cliente) return setAviso("Escolha o cliente do fiado.");
    if (dinheiro > 0 && recebido && troco < 0) return setAviso("O valor recebido é menor que o cobrado em dinheiro.");
    const args = {
      p_loja_id: lojaId,
      p_itens: itens.map((l) => ({ produto_id: l.produtoId, tamanho_id: l.tamanhoId, quantidade: l.quantidade, opcoes: l.opcoes, observacoes: l.obs?.trim() || null })),
      p_pagamentos: pagamentos,
      p_total: total,
      p_nome: nome || d.clientes.find((c) => c.id === cliente)?.nome || null,
      p_cliente_fiado: temFiado ? cliente : null,
      p_entregue: comEntrega ? false : entregue,
      p_recebido: dinheiro > 0 && recebido ? numeroDigitado(recebido) : null,
      // só vai quando há desconto: venda normal continua funcionando sem a atualização do banco
      ...(abatido > 0 ? { p_desconto_tipo: tipoDesconto, p_desconto: Number(desconto.trim().replace(",", ".")) } : {}),
      ...(cotada
        ? {
            p_entrega: { ...cotada.endereco, complemento: campos.complemento.trim() || null, referencia: campos.referencia.trim() || null },
            p_taxa: cotada.taxa,
            p_distancia: cotada.km,
            p_telefone: campos.telefone,
            p_pagar_na_entrega: naEntrega,
          }
        : {}),
    };
    const assinatura = JSON.stringify(args);
    if (tentativa.current?.assinatura !== assinatura) tentativa.current = { assinatura, chave: crypto.randomUUID() };
    const trocoFinal = dinheiro > 0 && recebido ? troco : 0;
    const chave = tentativa.current.chave;
    const ok = await executar("balcao_vender", { ...args, p_chave: chave }, (x) => {
      const id = crypto.randomUUID();
      const fiado = somar(pagamentos.filter((p) => p.forma === "fiado").map((p) => p.valor));
      return {
        ...x,
        vendas: [{ id, criado_em: agora(), nome: args.p_nome || "Balcão", total, metodo: pagamentos.length > 1 ? "misto" : forma, status: args.p_entregue ? "retirado" : "em_preparo", receber: !!cotada && naEntrega }, ...x.vendas],
        movimentos: [...pagamentos.filter((p) => p.forma !== "fiado" && !(cotada && naEntrega)).map((p) => ({ id: id + p.forma, tipo: "venda" as const, forma: p.forma, valor: p.valor, motivo: null, criado_em: agora() })), ...x.movimentos],
        clientes: x.clientes.map((c) => (c.id === cliente ? { ...c, deve: somar([c.deve, fiado]) } : c)),
      };
    });
    if (!ok) return;
    if (isSupabaseConfigured) {
      // a chave identifica a venda: busca o id para a comanda
      const { data } = await createClient().from("pedidos").select("id").eq("balcao_chave", chave).maybeSingle();
      if (data) {
        setUltima(data.id);
        // a impressão automática (AutoImpressao) cuida da comanda
        setUltimaEntrega(!!args.p_entrega);
      }
    }
    tentativa.current = null;
    setLinhas([]);
    setRecebido("");
    setDesconto("");
    setValorPrimeira("");
    setSegunda("");
    setForma("dinheiro");
    setNome("");
    setCliente("");
    setComEntrega(false);
    setCampos(ENTREGA_VAZIA);
    setCotacao(null);
    setAviso(`Venda de ${formatMoney(total)} registrada${trocoFinal > 0 ? `. Troco: ${formatMoney(trocoFinal)}` : ""}.`);
  }

  const visiveis = produtos.filter((p) => p.nome.toLowerCase().includes(busca.trim().toLowerCase()));

  return (
    <div className="grid items-start gap-4 max-md:pb-20 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-3">
        <input aria-label="Buscar produto" placeholder="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} className={`${campo} lg:max-w-[560px]`} />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
          {visiveis.map((p) => (
            <button key={p.id} type="button" onClick={() => tocar(p)} className="min-h-20 rounded-lg border border-admin-border bg-card p-3 text-left shadow-(--mv-sombra) hover:border-borda-forte hover:bg-acao-suave">
              <FotoDoProduto url={p.imagem_url} />
              <span className="block text-sm font-bold">{p.nome}</span>
              <span className="text-sm tabular-nums text-admin-muted-foreground">{p.tamanhos.length ? "Escolher tamanho" : formatMoney(p.preco)}</span>
            </button>
          ))}
        </div>
        {visiveis.length === 0 && <p className="text-sm text-admin-muted-foreground">Nenhum produto disponível.</p>}
      </div>

      <Panel id="venda-atual" className="scroll-mt-20 space-y-3 p-4">
        <h2 className="text-base font-extrabold text-titulo">Venda atual</h2>
        {itens.length === 0 && <p className="text-sm text-admin-muted-foreground">Escolha um produto para começar.</p>}
        {itens.map((l) => (
          <div key={l.chave} className="space-y-1">
          <div className="flex items-center gap-2 text-sm">
            <span className="min-w-0 flex-1">{l.nome}</span>
            {[-1, 1].map((n) => (
              <button key={n} type="button" aria-label={`${n > 0 ? "Mais um" : "Menos um"}: ${l.nome}`} className="h-11 w-11 flex-none rounded-md border border-borda-forte font-bold" onClick={() => setLinhas((a) => a.map((x) => (x.chave === l.chave ? { ...x, quantidade: x.quantidade + n } : x)).filter((x) => x.quantidade > 0))}>
                {n > 0 ? "+" : "−"}
              </button>
            ))}
            <span className="w-6 text-center font-bold tabular-nums">{l.quantidade}</span>
            <span className="w-20 flex-none text-right tabular-nums">{formatMoney(l.preco * l.quantidade)}</span>
          </div>
            {l.obs === undefined ? (
              <button type="button" className="min-h-11 text-xs font-semibold underline" onClick={() => anotar(l.chave, "")}>Observação</button>
            ) : (
              <input autoFocus={!l.obs} aria-label={`Observação: ${l.nome}`} placeholder="Ex.: sem cebola" maxLength={140} value={l.obs} onChange={(e) => anotar(l.chave, e.target.value)} onBlur={() => !l.obs?.trim() && anotar(l.chave, undefined)} className={campo} />
            )}
          </div>
        ))}
        <p className="flex justify-between text-lg font-extrabold">
          <span>Total</span>
          <span className="tabular-nums">{formatMoney(total)}</span>
        </p>
        <div>
          <p className="text-sm font-medium">Pagamento</p>
          <div className="mt-1 grid grid-cols-3 gap-2">
            {(Object.keys(FORMAS) as Forma[]).map((v) => (
              <button key={v} type="button" aria-pressed={forma === v} onClick={() => { setForma(v); if (segunda === v) setSegunda(""); }} className={cn(escolha, "px-1 whitespace-nowrap")}>
                {(v === "pix" || v === "debito" || v === "credito") && <IconePagamento forma={v} soSimbolo className={v === "pix" ? "mr-1 inline-block align-middle" : "mr-1 inline-flex h-4 w-6 align-middle"} />}
                {FORMAS[v]}
              </button>
            ))}
          </div>
        </div>
        {dinheiro > 0 && (
          <label className="block text-sm font-medium">
            Valor recebido em dinheiro (para o troco)
            <input inputMode="decimal" value={recebido} onChange={(e) => setRecebido(e.target.value)} className={campo} />
          </label>
        )}
        {dinheiro > 0 && (
          <div className="flex flex-wrap gap-2">
            {[dinheiro, ...[10, 20, 50, 100, 200].filter((n) => n > dinheiro)].slice(0, 5).map((n, i) => (
              <button key={n} type="button" onClick={() => setRecebido(n.toFixed(2).replace(".", ","))} className="h-11 rounded-md border border-borda-forte px-3 text-sm font-bold tabular-nums">
                {i === 0 ? "Exato" : formatMoney(n)}
              </button>
            ))}
          </div>
        )}
        {dinheiro > 0 && recebido && troco >= 0 && <p className="text-sm font-bold">Troco: {formatMoney(troco)}</p>}
        {(forma === "pix" || forma === "debito" || forma === "credito" || (segunda && segunda !== "dinheiro" && segunda !== "fiado")) && (
          <p className="text-xs text-admin-muted-foreground">Cobre na maquininha ou no seu Pix. O sistema só anota.</p>
        )}
        {temFiado && (
          <label className="block text-sm font-medium">
            Cliente do fiado
            <select value={cliente} onChange={(e) => setCliente(e.target.value)} className={campo}>
              <option value="">Escolha (cadastre na aba Fiado)</option>
              {d.clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
        )}
        {/* o que estiver preenchido aparece no título, mesmo com a seção fechada */}
        <details open={maisOpcoes} onToggle={(e) => setMaisOpcoes(e.currentTarget.open)} className="rounded-xl border border-admin-border px-3">
          <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold">
            Mais opções
            <span className="font-medium text-admin-muted-foreground">
              {[(abatido ?? 0) > 0 && `desconto ${formatMoney(abatido!)}`, segunda && "dividido", comEntrega && "entrega", nome.trim() && nome.trim()].filter(Boolean).map((t) => ` · ${t}`).join("")}
            </span>
          </summary>
          <div className="space-y-3 pb-3">
        <div>
          <p className="text-sm font-medium">Desconto</p>
          <div className="mt-1 flex gap-2">
            {(["valor", "percentual"] as const).map((t) => (
              <button key={t} type="button" aria-pressed={tipoDesconto === t} onClick={() => setTipoDesconto(t)} className="h-11 w-12 flex-none rounded-md border border-borda-forte font-bold aria-pressed:border-botao aria-pressed:bg-destaque-suave aria-pressed:text-navy">
                {t === "valor" ? "R$" : "%"}
              </button>
            ))}
            <input inputMode="decimal" aria-label={tipoDesconto === "valor" ? "Desconto em reais" : "Desconto em porcentagem"} placeholder="0" value={desconto} onChange={(e) => setDesconto(e.target.value)} className={campo.replace("mt-1 ", "")} />
          </div>
          {abatido === null && <p className="mt-1 text-sm font-semibold">Desconto inválido.</p>}
          {(abatido ?? 0) > 0 && (
            <p className="mt-1 flex justify-between text-sm tabular-nums">
              <span>Itens {formatMoney(subtotal)}</span>
              <span>-{formatMoney(abatido!)}</span>
            </p>
          )}
        </div>
        <label className="block text-sm font-medium">
          Dividir com
          <select value={segunda} onChange={(e) => setSegunda(e.target.value as Forma | "")} className={campo}>
            <option value="">Não dividir</option>
            {Object.entries(FORMAS).filter(([v]) => v !== forma).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
          </select>
        </label>
        {segunda && (
          <label className="block text-sm font-medium">
            Quanto em {FORMAS[forma]} (R$)
            <input inputMode="decimal" value={valorPrimeira} onChange={(e) => setValorPrimeira(e.target.value)} className={campo} />
          </label>
        )}
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
          <input type="checkbox" className="h-5 w-5 accent-navy" checked={comEntrega} onChange={(e) => setComEntrega(e.target.checked)} />
          Pedido por telefone, com entrega
        </label>
        {comEntrega && (
          <>
            <EntregaBalcao lojaSlug={lojaSlug} campos={campos} mudar={setCampos} cotacao={cotacao} aoCotar={setCotacao} itens={somar([subtotal, -(abatido ?? 0)])} classe={campo} />
            <div className="grid grid-cols-2 gap-2">
              {[true, false].map((v) => (
                <button key={String(v)} type="button" aria-pressed={naEntrega === v} onClick={() => setNaEntrega(v)} className={escolha}>
                  {v ? "Paga na entrega" : "Já pagou"}
                </button>
              ))}
            </div>
            {naEntrega && <p className="text-xs text-admin-muted-foreground">O dinheiro só entra no caixa quando você tocar em Receber, na aba Caixa. Em &quot;valor recebido&quot;, ponha para quanto o cliente quer troco.</p>}
          </>
        )}
        <label className="block text-sm font-medium">
          {comEntrega ? "Nome de quem pediu" : "Nome na comanda (opcional)"}
          <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} className={campo} />
        </label>
          </div>
        </details>
        {!comEntrega && (
          <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
            <input type="checkbox" className="h-5 w-5 accent-navy" checked={entregue} onChange={(e) => setEntregue(e.target.checked)} />
            Já entreguei (não vai para a fila de preparo)
          </label>
        )}
        {ultima && <Button variant="outline" className="min-h-11 w-full" onClick={() => imprimir(ultima)}>Imprimir comanda da última venda</Button>}
        {ultima && !ultimaEntrega && <NotaDaVenda key={ultima} slug={lojaSlug} pedidoId={ultima} />}
        <Button variant="aceitar" className="min-h-12 w-full rounded-full text-base disabled:bg-admin-muted disabled:bg-none disabled:text-admin-muted-foreground disabled:opacity-100" disabled={ocupado || !d.sessao || itens.length === 0} onClick={vender}>
          {ocupado ? "Registrando..." : `Cobrar ${formatMoney(total)}`}
        </Button>
      </Panel>

      {/* celular: total sempre à vista, acima da barra de navegação */}
      {itens.length > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(4.35rem+env(safe-area-inset-bottom))] z-20 flex items-center gap-3 border-t border-admin-border bg-card p-3 md:hidden">
          <p className="min-w-0 flex-1 text-sm">
            {itens.reduce((s, l) => s + l.quantidade, 0)} {itens.reduce((s, l) => s + l.quantidade, 0) === 1 ? "item" : "itens"}
            <b className="block text-lg tabular-nums">{formatMoney(total)}</b>
          </p>
          <Button className="min-h-12" onClick={() => document.getElementById("venda-atual")?.scrollIntoView({ behavior: "smooth" })}>Ver conta</Button>
        </div>
      )}

      {escolhendo && <Escolha produto={escolhendo} fechar={() => setEscolhendo(null)} adicionar={(l) => { somarLinha(l); setEscolhendo(null); }} />}
    </div>
  );
}

function Escolha({ produto, fechar, adicionar }: { produto: Produto; fechar: () => void; adicionar: (l: Escolhido) => void }) {
  const [tamanho, setTamanho] = useState<ProdutoTamanho | null>(produto.tamanhos[0] ?? null);
  const [qtd, setQtd] = useState<Record<string, number>>({});
  const grupos = produto.grupos ?? [];
  const escolhidas = grupos.flatMap((g) => g.opcoes).filter((o) => qtd[o.id] > 0);
  const doGrupo = (ids: string[]) => ids.reduce((s, id) => s + (qtd[id] ?? 0), 0);
  const falta = grupos.find((g) => doGrupo(g.opcoes.map((o) => o.id)) < g.minimo);
  const preco = somar([tamanho?.preco ?? produto.preco, ...escolhidas.map((o) => o.preco * qtd[o.id])]);
  // um grupo de uma escolha só e sem tamanho: tocar na opção já adiciona
  const umToque = !produto.tamanhos.length && grupos.length === 1 && grupos[0].maximo === 1;
  const adicionarCom = (ids: [string, number][]) =>
    adicionar({
      chave: [produto.id, tamanho?.id, ...ids.map(([id, n]) => `${id}x${n}`)].join("|"),
      produtoId: produto.id,
      tamanhoId: tamanho?.id ?? null,
      quantidade: 1,
      opcoes: ids.map(([id, n]) => ({ opcao_id: id, quantidade: n })),
    });

  return (
    <Dialog open onOpenChange={(a) => !a && fechar()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>{produto.nome}</DialogTitle></DialogHeader>
        {produto.tamanhos.map((t) => (
          <label key={t.id} className="flex min-h-11 items-center gap-3 text-sm">
            <input type="radio" name="tamanho" className="h-5 w-5 accent-navy" checked={tamanho?.id === t.id} onChange={() => setTamanho(t)} />
            <span className="flex-1">{t.nome}</span>
            <span className="tabular-nums">{formatMoney(t.preco)}</span>
          </label>
        ))}
        {grupos.map((g) => (
          <div key={g.id}>
            <p className="text-sm font-extrabold">{g.nome} <span className="font-medium text-admin-muted-foreground">(de {g.minimo} a {g.maximo})</span></p>
            {g.maximo === 1 ? (
              <div className="mt-1 grid gap-2">
                {g.opcoes.filter((o) => o.disponivel).map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={!!qtd[o.id]}
                    className={`${escolha} flex items-center justify-between gap-3 text-left`}
                    onClick={() =>
                      umToque
                        ? adicionarCom([[o.id, 1]])
                        : setQtd({ ...qtd, ...Object.fromEntries(g.opcoes.map((x) => [x.id, 0])), [o.id]: qtd[o.id] ? 0 : 1 })
                    }
                  >
                    <span>{o.nome}</span>
                    {o.preco > 0 && <span className="tabular-nums">+ {formatMoney(o.preco)}</span>}
                  </button>
                ))}
              </div>
            ) : g.opcoes.filter((o) => o.disponivel).map((o) => {
              const atual = qtd[o.id] ?? 0;
              const cheio = doGrupo(g.opcoes.map((x) => x.id)) >= g.maximo;
              return (
                <div key={o.id} className="flex items-center gap-2 py-0.5 text-sm">
                  <span className="flex-1">{o.nome}{o.preco > 0 && ` (+ ${formatMoney(o.preco)})`}</span>
                  <button type="button" aria-label={`Menos um: ${o.nome}`} disabled={!atual} className="h-11 w-11 rounded-md border border-borda-forte font-bold disabled:opacity-40" onClick={() => setQtd({ ...qtd, [o.id]: atual - 1 })}>−</button>
                  <span className="w-5 text-center tabular-nums">{atual}</span>
                  <button type="button" aria-label={`Mais um: ${o.nome}`} disabled={cheio} className="h-11 w-11 rounded-md border border-borda-forte font-bold disabled:opacity-40" onClick={() => setQtd({ ...qtd, [o.id]: atual + 1 })}>+</button>
                </div>
              );
            })}
          </div>
        ))}
        <Button
          className="min-h-11"
          disabled={!!falta}
          onClick={() => adicionarCom(escolhidas.map((o) => [o.id, qtd[o.id]]))}
        >
          {falta ? `Falta: ${falta.nome}` : `Adicionar · ${formatMoney(preco)}`}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function Gaveta({ lojaId, d, gaveta, ocupado, executar }: Comum & { gaveta: number }) {
  const [valor, setValor] = useState("");
  const [tipo, setTipo] = useState("sangria");
  const [motivo, setMotivo] = useState("");
  const [contado, setContado] = useState("");
  const [cancelando, setCancelando] = useState<string | null>(null);
  const [confirmarFechar, setConfirmarFechar] = useState(false);
  const contadoValido = /^\s*\d[\d.]*(,\d{1,2})?\s*$/.test(contado);

  const abrir = async () => {
    const v = numeroDigitado(valor);
    if (await executar("caixa_abrir", { p_loja_id: lojaId, p_valor: v }, (x) => ({ ...x, sessao: { id: "demo", aberto_em: agora(), valor_inicial: v }, movimentos: [] }))) setValor("");
  };
  const movimentar = async () => {
    const v = numeroDigitado(valor);
    const ok = await executar("caixa_movimentar", { p_loja_id: lojaId, p_tipo: tipo, p_valor: v, p_motivo: motivo }, (x) => ({
      ...x,
      movimentos: [{ id: crypto.randomUUID(), tipo: tipo as "sangria", forma: "dinheiro", valor: tipo === "sangria" ? -v : v, motivo, criado_em: agora() }, ...x.movimentos],
    }));
    if (ok) { setValor(""); setMotivo(""); }
  };
  const fechar = async () => {
    const v = numeroDigitado(contado);
    const ok = await executar("caixa_fechar", { p_loja_id: lojaId, p_contado: v }, (x) => ({
      ...x,
      sessao: null,
      movimentos: [],
      fechamentos: [{ id: crypto.randomUUID(), fechado_em: agora(), valor_esperado: gaveta, valor_contado: v }, ...x.fechamentos],
    }));
    if (ok) setContado("");
  };
  const [motivoCancelar, setMotivoCancelar] = useState("");
  const cancelar = async (id: string, destino: "retorno" | "perda") => {
    const ok = await executar("balcao_cancelar", { p_pedido_id: id, p_destino: destino }, (x) => ({
      ...x,
      vendas: x.vendas.map((v) => (v.id === id ? { ...v, status: "cancelado" } : v)),
      movimentos: [...x.movimentos.filter((m) => m.id.startsWith(id)).map((m) => ({ ...m, id: "e" + m.id, tipo: "estorno" as const, valor: -m.valor })), ...x.movimentos],
    }));
    if (ok && isSupabaseConfigured) await registrarMotivoCancelamento(id, motivoCancelar.trim());
    setCancelando(null);
  };
  const receber = (id: string) =>
    executar("balcao_receber", { p_pedido_id: id }, (x) => ({ ...x, vendas: x.vendas.map((v) => (v.id === id ? { ...v, receber: false } : v)) }));

  const formas = porForma(d.movimentos);
  const dinheiro = formas.find((f) => f.forma === "dinheiro")?.valor ?? 0;
  const linha = (rotulo: string, v: number, forte?: boolean) => (
    <p key={rotulo} className={`flex justify-between gap-3 py-3 ${forte ? "text-base font-extrabold" : "text-sm"}`}>
      <span className="font-bold">{rotulo}</span>
      <span className="font-bold tabular-nums">{formatMoney(v)}</span>
    </p>
  );
  const historico = d.fechamentos.length > 0 && (
    <Panel className="p-4 sm:p-5">
      <div className="text-sm">
            <p className="font-extrabold">Últimos fechamentos</p>
            {d.fechamentos.map((f) => (
              <p key={f.id} className="flex justify-between gap-2 py-1 tabular-nums">
                <span>{formatDataHora(f.fechado_em)}</span>
                <span>contado {formatMoney(f.valor_contado)} ({formatMoney(somar([f.valor_contado, -f.valor_esperado]))})</span>
              </p>
            ))}
          </div>
    </Panel>
  );

  return (
    <div className="space-y-4">
      {d.sessao && (
        <>
          <p className="text-sm text-admin-muted-foreground">Aberto em {formatDataHora(d.sessao.aberto_em)}</p>
          <Indicadores
            itens={[
              { rotulo: "Recebido no caixa", valor: formatMoney(somar(formas.map((f) => f.valor))) },
              { rotulo: "Em dinheiro", valor: formatMoney(dinheiro) },
              { rotulo: "Pix e cartão", valor: formatMoney(somar(formas.filter((f) => f.forma !== "dinheiro").map((f) => f.valor))) },
              { rotulo: "Na gaveta", valor: formatMoney(gaveta), detalhe: contadoValido ? `diferença ${formatMoney(somar([numeroDigitado(contado), -gaveta]))}` : "para conferir" },
            ]}
          />
        </>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(300px,1fr)]">
        <div className="min-w-0 space-y-4">
          {!d.sessao ? (
            <Panel className="space-y-3 p-4 sm:p-5">
              <h2 className="text-lg font-bold text-titulo">Abrir o caixa</h2>
              <div className="flex flex-wrap items-end gap-3">
                <label className="min-w-52 flex-1 text-sm font-bold">Dinheiro na gaveta agora (R$)<input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} className={campo} /></label>
                <Button className="min-h-11 max-sm:w-full" disabled={ocupado || !valor.trim()} onClick={abrir}>Abrir caixa</Button>
              </div>
            </Panel>
          ) : (
            <Panel className="p-4 sm:p-5">
              <h2 className="text-lg font-bold text-titulo">Conferência</h2>
              <div className="divide-y divide-admin-border">
                {linha("Fundo de troco", d.sessao.valor_inicial)}
                {linha("Recebido em dinheiro", dinheiro)}
                {linha("Sangrias e suprimentos", somar(d.movimentos.filter((m) => m.tipo === "sangria" || m.tipo === "suprimento").map((m) => m.valor)))}
                {linha("Esperado na gaveta", gaveta, true)}
              </div>
              <div className="mt-2 space-y-2">
                <label className="block text-sm font-bold">Quanto tem na gaveta? (R$)<input inputMode="decimal" value={contado} onChange={(e) => { setContado(e.target.value); setConfirmarFechar(false); }} className={campo} /></label>
                {contado.trim() && !contadoValido && <p className="text-sm font-semibold">Digite só o valor, como 155,80.</p>}
                {contadoValido && <p className="text-sm font-bold">Diferença: {formatMoney(somar([numeroDigitado(contado), -gaveta]))}</p>}
                <Button className="min-h-12 w-full" disabled={ocupado || !contadoValido} onClick={() => (confirmarFechar ? fechar() : setConfirmarFechar(true))}>
                  {confirmarFechar ? "Confirmar fechamento (não dá para desfazer)" : "Fechar caixa"}
                </Button>
              </div>
            </Panel>
          )}
      <Panel className="space-y-2 p-4">
        <h2 className="text-base font-extrabold text-titulo">Últimas vendas do balcão</h2>
        <p className="text-xs text-admin-muted-foreground">Estas vendas aparecem em Relatórios e Resultado, mas não em Financeiro &gt; Receita.</p>
        {d.vendas.length === 0 && <p className="text-sm text-admin-muted-foreground">Nenhuma venda ainda.</p>}
        {d.vendas.map((v) => (
          <div key={v.id} className="flex flex-wrap items-center gap-2 border-t border-admin-border py-2 text-sm">
            <span className="min-w-0 flex-1">
              <b>{v.nome}</b> · {FORMAS[v.metodo as Forma] ?? "Dividido"}
              <span className="block text-xs text-admin-muted-foreground">{formatDataHora(v.criado_em)}{v.status === "cancelado" && " · cancelada"}{v.receber && v.status !== "cancelado" && " · a receber na entrega"}</span>
            </span>
            <span className={v.status === "cancelado" ? "tabular-nums line-through" : "font-bold tabular-nums"}>{formatMoney(v.total)}</span>
            {v.status !== "cancelado" && v.receber && (
              <Button variant="outline" className="min-h-11" disabled={ocupado || !d.sessao} onClick={() => receber(v.id)}>Receber</Button>
            )}
            {v.status !== "cancelado" &&
              (cancelando === v.id ? (
                <div className="flex w-full flex-wrap items-center gap-2">
                  {v.metodo !== "dinheiro" && v.metodo !== "fiado" && <p className="w-full text-xs font-semibold">O que foi pago em Pix ou cartão você devolve na maquininha ou no banco.</p>}
                  <p className="w-full text-xs">Se já emitiu a nota, cancele também em Fiscal (só até 30 minutos).</p>
                  <label className="w-full text-sm font-medium">
                    Por que está cancelando?
                    <input value={motivoCancelar} onChange={(e) => setMotivoCancelar(e.target.value)} maxLength={300} className={campo} />
                  </label>
                  <Button variant="destructive" className="min-h-11" disabled={ocupado || !motivoCancelar.trim()} onClick={() => cancelar(v.id, "retorno")}>Cancelar e voltar ao estoque</Button>
                  <Button variant="outline" className="min-h-11" disabled={ocupado || !motivoCancelar.trim()} onClick={() => cancelar(v.id, "perda")}>Cancelar como perda</Button>
                  <Button variant="ghost" className="min-h-11" onClick={() => setCancelando(null)}>Voltar</Button>
                </div>
              ) : (
                <Button variant="ghost" className="min-h-11" onClick={() => { setCancelando(v.id); setMotivoCancelar(""); }}>Cancelar</Button>
              ))}
          </div>
        ))}
        {d.movimentos.filter((m) => m.tipo === "sangria" || m.tipo === "suprimento").map((m) => (
          <p key={m.id} className="flex justify-between gap-2 border-t border-admin-border py-2 text-sm"><span>{m.tipo === "sangria" ? "Sangria" : "Suprimento"}: {m.motivo}</span><span className="tabular-nums">{formatMoney(m.valor)}</span></p>
        ))}
      </Panel>
        </div>
        <div className="min-w-0 space-y-4">
          {d.sessao && (
            <>
              <Panel className="p-4 sm:p-5">
                <h2 className="text-lg font-bold text-titulo">Por forma de pagamento</h2>
                <div className="divide-y divide-admin-border">{formas.map((f) => linha(FORMAS[f.forma], f.valor))}</div>
              </Panel>
              <Panel className="grid gap-2 p-4 sm:p-5">
                <h2 className="text-lg font-bold text-titulo">Sangria ou suprimento</h2>
                <label className="text-sm font-bold">Movimento<select value={tipo} onChange={(e) => setTipo(e.target.value)} className={campo}><option value="sangria">Sangria (tirar)</option><option value="suprimento">Suprimento (colocar)</option></select></label>
                <label className="text-sm font-bold">Valor (R$)<input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} className={campo} /></label>
                <label className="text-sm font-bold">Motivo<input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} className={campo} /></label>
                <Button variant="outline" className="min-h-11" disabled={ocupado || !valor.trim() || !motivo.trim()} onClick={movimentar}>Lançar</Button>
              </Panel>
            </>
          )}
          {historico}
        </div>
      </div>
    </div>
  );
}

function Fiado({ lojaId, d, ocupado, executar, setAviso, setDemo }: Comum & { setAviso: (t: string) => void; setDemo: React.Dispatch<React.SetStateAction<DadosCaixa>> }) {
  const router = useRouter();
  const [nome, setNome] = useState("");
  const [celular, setCelular] = useState("");
  const [recebendo, setRecebendo] = useState<string | null>(null);
  const [valor, setValor] = useState("");
  const [forma, setForma] = useState<Forma>("dinheiro");
  const [novo, setNovo] = useState(false);

  async function cadastrar() {
    const repetido = clienteRepetido(d.clientes, nome, celular);
    if (repetido && !window.confirm(`Já existe o cliente "${repetido.nome}". Cadastrar mesmo assim?`)) return;
    if (!isSupabaseConfigured) setDemo((x) => ({ ...x, clientes: [...x.clientes, { id: crypto.randomUUID(), nome: nome.trim(), celular: celular || null, deve: 0 }] }));
    else {
      const { error } = await createClient().from("clientes_manuais").insert({ loja_id: lojaId, nome: nome.trim(), celular: celular.trim() || null });
      if (error) return setAviso("Não foi possível cadastrar o cliente.");
      router.refresh();
    }
    setNome("");
    setCelular("");
    setNovo(false);
  }
  async function receber(id: string) {
    const v = numeroDigitado(valor);
    const ok = await executar("fiado_receber", { p_loja_id: lojaId, p_cliente_id: id, p_valor: v, p_forma: forma }, (x) => ({
      ...x,
      clientes: x.clientes.map((c) => (c.id === id ? { ...c, deve: somar([c.deve, -v]) } : c)),
      movimentos: [{ id: crypto.randomUUID(), tipo: "recebimento_fiado", forma, valor: v, motivo: null, criado_em: agora() }, ...x.movimentos],
    }));
    if (ok) { setRecebendo(null); setValor(""); }
  }

  const ordenados = [...d.clientes].sort((a, b) => b.deve - a.deve);
  const devendo = d.clientes.filter((c) => c.deve > 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-full sm:max-w-md">
          <Indicadores itens={[{ rotulo: "A receber", valor: formatMoney(somar(devendo.map((c) => c.deve))) }, { rotulo: "Devendo", valor: devendo.length }]} />
        </div>
        {!novo && <Button variant="aceitar" className="h-11 px-5" onClick={() => setNovo(true)}>+ Novo cliente</Button>}
      </div>
      {novo && (
        <Panel className="grid gap-2 p-4 sm:grid-cols-[1fr_180px_auto_auto] sm:items-end">
          <label className="text-sm font-bold">Nome<input autoFocus value={nome} onChange={(e) => setNome(e.target.value)} className={campo} /></label>
          <label className="text-sm font-bold">Celular<input inputMode="tel" value={celular} onChange={(e) => setCelular(e.target.value)} className={campo} /></label>
          <Button className="min-h-11" disabled={!nome.trim()} onClick={cadastrar}>Cadastrar</Button>
          <Button variant="ghost" className="min-h-11" onClick={() => setNovo(false)}>Cancelar</Button>
        </Panel>
      )}
      <Panel className="p-4 sm:p-5">
        <h2 className="text-lg font-bold text-titulo">Quem está devendo</h2>
        {ordenados.length === 0 && <p className="text-sm text-admin-muted-foreground">Nenhum cliente cadastrado.</p>}
        {ordenados.map((c) => (
          <div key={c.id} className="border-t border-admin-border py-3 text-sm first-of-type:border-t-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-32 flex-1"><b>{c.nome}</b>{c.celular && <span className="block text-xs text-admin-muted-foreground">{c.celular}</span>}</span>
              <span className="font-bold tabular-nums">{c.deve < 0 ? `crédito ${formatMoney(-c.deve)}` : formatMoney(c.deve)}</span>
              {c.deve > 0 && c.celular && (
                <a
                  href={linkWhatsappLoja(c.celular, `Oi ${c.nome.split(" ")[0]}! Passando pra lembrar do fiado de ${formatMoney(c.deve)}.`) ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-11 items-center rounded-full bg-sit-pronto px-4 text-sm font-bold text-white no-underline"
                >
                  Cobrar no WhatsApp
                </a>
              )}
              {c.deve > 0 && <Button variant="outline" className="min-h-11" onClick={() => { setRecebendo(c.id); setValor(String(c.deve).replace(".", ",")); }}>Receber</Button>}
            </div>
            {recebendo === c.id && (
              <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <label className="text-sm font-medium">Valor (R$)<input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} className={campo} /></label>
                <label className="text-sm font-medium">Forma<select value={forma} onChange={(e) => setForma(e.target.value as Forma)} className={campo}>{Object.entries(FORMAS).filter(([k]) => k !== "fiado").map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select></label>
                <Button className="min-h-11" disabled={ocupado || !d.sessao} onClick={() => receber(c.id)}>Confirmar</Button>
              </div>
            )}
          </div>
        ))}
      </Panel>
    </div>
  );
}

function FotoDoProduto({ url }: { url: string | null }) {
  const [quebrou, setQuebrou] = useState(false);
  return url && !quebrou ? (
    // eslint-disable-next-line @next/next/no-img-element -- foto do produto (endereço externo variável)
    <img src={url} alt="" loading="lazy" onError={() => setQuebrou(true)} className="mb-2 aspect-[4/3] w-full rounded-md object-cover" />
  ) : (
    <span aria-hidden className="mb-2 grid aspect-[4/3] w-full place-items-center rounded-md bg-admin-muted text-admin-muted-foreground">
      <UtensilsCrossed className="size-7" />
    </span>
  );
}

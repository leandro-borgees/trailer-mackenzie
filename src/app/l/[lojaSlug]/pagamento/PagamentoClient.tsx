"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { initMercadoPago, type Payment } from "@mercadopago/sdk-react";
import { LojaShell } from "@/components/ui/LojaShell";
import { TopBackButton } from "@/components/ui/TopBackButton";
import { BottomActionBar } from "@/components/ui/BottomActionBar";
import { IconBack, IconSearch, IconTrash, IconUser } from "@/components/icons";
import { precoUnitarioItem, useCarrinho } from "@/lib/cart/cart-context";
import { usePedidos } from "@/lib/pedidos/pedidos-store";
import { useLoja } from "@/lib/loja/loja-context";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/toast/toast-context";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { MetodoPagamento } from "@/lib/pagamento/tipos";
import { BrickPagamento, type ClienteMercadoPago } from "./BrickPagamento";
import { LoadingDots } from "@/components/ui/LoadingDots";
import { EntregaSelecao, SELECAO_RETIRADA, type SelecaoEntrega } from "./EntregaSelecao";

interface PixEmAndamento {
  pedidoId: string;
  qrCodeTexto: string;
  qrCodeImagemUrl: string | null;
}

interface PagamentoClientProps {
  lojaId: string;
  lojaSlug: string;
  mercadoPagoPublicKey: string | null;
  // presente só quando a loja oferece entrega
  entrega: { pedidoMinimo: number; acrescimoMin: number } | null;
}

export function PagamentoClient({ lojaId, lojaSlug, mercadoPagoPublicKey, entrega }: PagamentoClientProps) {
  const router = useRouter();
  const { href } = useLoja();
  const { itens, total, limpar, removerItem } = useCarrinho();
  const { criarPedido } = usePedidos();
  const { mostrarToast } = useToast();

  const [etapa, setEtapa] = useState<"resumo" | "pagamento">("resumo");
  // retirada ou entrega (com a taxa já calculada pelo servidor); a cobrança usa totalFinal
  const [selecao, setSelecao] = useState<SelecaoEntrega>(SELECAO_RETIRADA);
  const totalFinal = total + selecao.taxa;
  // a loja mudou o frete com o checkout aberto: o cliente confirma o novo total antes de qualquer cobrança
  const [taxaNova, setTaxaNova] = useState<number | null>(null);
  const [versaoCotacao, setVersaoCotacao] = useState(0);
  const [verificandoLogin, setVerificandoLogin] = useState(false);
  const [avisoLoginVisivel, setAvisoLoginVisivel] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [pix, setPix] = useState<PixEmAndamento | null>(null);
  const [copiado, setCopiado] = useState(false);
  // undefined = ainda buscando; o formulário só monta depois (ver BrickPagamento)
  const [clienteMercadoPago, setClienteMercadoPago] = useState<ClienteMercadoPago | null | undefined>(
    isSupabaseConfigured ? undefined : null,
  );
  const buscandoCliente = clienteMercadoPago === undefined;

  // busca o customer/cartões salvos só quando chega na etapa de pagamento —
  // se o cliente nunca pagou com cartão antes, vem tudo vazio e o Brick
  // simplesmente mostra o formulário de cartão novo, sem diferença nenhuma.
  useEffect(() => {
    // busca uma vez só: trocar o cliente com o formulário na tela o recriaria
    if (!(etapa === "pagamento" && buscandoCliente)) return;
    let cancelado = false;
    // limite com setTimeout: AbortSignal.timeout não existe em iPhone antigo.
    // Resposta depois do limite é ignorada, pra não recriar o formulário.
    const limite = setTimeout(() => {
      cancelado = true;
      setClienteMercadoPago(null);
    }, 5000);
    fetch(`/api/pagamento/mercadopago/cliente?lojaId=${lojaId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((dados) => {
        if (!cancelado) setClienteMercadoPago(dados?.customerId ? dados : null);
      })
      .catch(() => {
        // sem cartão salvo pra mostrar dessa vez — o formulário normal continua funcionando.
        if (!cancelado) setClienteMercadoPago(null);
      });
    return () => {
      cancelado = true;
      clearTimeout(limite);
    };
  }, [etapa, lojaId, buscandoCliente]);

  useEffect(() => {
    if (mercadoPagoPublicKey) {
      initMercadoPago(mercadoPagoPublicKey, { locale: "pt-BR" });
    }
  }, [mercadoPagoPublicKey]);

  // o SDK do Mercado Pago nem sempre chama onError quando falha de vez (ex:
  // chave pública inválida derruba o carregamento antes disso) — deixando o
  // widget em branco, sem aviso nenhum. Se onReady não disparar a tempo,
  // assume que travou e mostra um erro em vez de deixar a tela vazia.
  const brickProntoRef = useRef(false);
  useEffect(() => {
    brickProntoRef.current = false;
    if (!(etapa === "pagamento" && mercadoPagoPublicKey && !buscandoCliente)) return;
    const timer = setTimeout(() => {
      if (!brickProntoRef.current) {
        setErro("O pagamento está demorando pra carregar. Recarregue a página e tente de novo.");
      }
    }, 8000);
    return () => clearTimeout(timer);
  }, [etapa, mercadoPagoPublicKey, buscandoCliente]);

  // enquanto aguarda o pix, escuta o pedido e navega assim que confirmar —
  // mesmo padrão de tempo real usado em /pedido/[id]. Espera a sessão
  // resolver antes de assinar (ver src/lib/supabase/client.ts).
  useEffect(() => {
    if (!pix || !isSupabaseConfigured) return;

    let desmontado = false;
    const supabase = createClient();
    let canal: ReturnType<typeof supabase.channel> | undefined;

    supabase.auth.getSession().then(() => {
      if (desmontado) return;
      canal = supabase
        .channel(`pagamento-pix-${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "pedidos", filter: `id=eq.${pix.pedidoId}` },
          (payload) => {
            // o pedido pago entra direto em "em_preparo" (antes entrava como
            // "recebido"); aceita os dois pra não travar durante a transição.
            // pago mas sem estoque: fica "aguardando_pagamento" com estoque_pendente_em. Também sai do QR code,
            // senão o cliente fica diante de uma cobrança que já pagou.
            if (payload.new.status === "recebido" || payload.new.status === "em_preparo" || payload.new.estoque_pendente_em) {
              limpar();
              router.push(href(`/pedido/${pix.pedidoId}?novo=1`));
            }
          },
        )
        .subscribe();
    });

    return () => {
      desmontado = true;
      if (canal) supabase.removeChannel(canal);
    };
  }, [pix, router, limpar, href]);

  // navegar (browsing) é livre pro visitante; só a partir daqui — quando ele
  // decide seguir pro pagamento — é que exigimos login. Mostra um aviso
  // antes de sair da tela (em vez de redirecionar direto), pra não pegar o
  // cliente de surpresa. `next` leva o login de volta pra cá, sem perder o
  // carrinho (que já está salvo no localStorage).
  async function irParaPagamento() {
    if (itens.length === 0) return;
    if (!selecao.pronta) return;
    if (!isSupabaseConfigured) {
      setEtapa("pagamento");
      return;
    }
    setVerificandoLogin(true);
    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        setAvisoLoginVisivel(true);
        return;
      }
      setEtapa("pagamento");
    } finally {
      setVerificandoLogin(false);
    }
  }

  function esvaziarCarrinho() {
    limpar();
    mostrarToast("Carrinho esvaziado");
  }

  async function copiarCodigoPix() {
    if (!pix) return;
    try {
      await navigator.clipboard.writeText(pix.qrCodeTexto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      // navegador sem suporte a clipboard — sem feedback, mas o texto já está selecionável.
    }
  }

  // dispara o pedido pro backend e trata a resposta (pix vira tela de espera,
  // recusado/erro vira exceção pro chamador mostrar) — usado pelo botão de Pix
  // e pelo Brick.
  async function enviarPedido(payload: {
    metodo: MetodoPagamento;
    cpf: string;
    cartao?: { criptografado: string; parcelas: number; bandeira?: string; salvo?: boolean };
  }) {
    if (!isSupabaseConfigured) {
      const pedido = criarPedido(itens);
      limpar();
      router.push(href(`/pedido/${pedido.id}?novo=1`));
      return;
    }

    const resposta = await fetch("/api/pagamento/criar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lojaId,
        itens: itens.map((i) => ({
          produto_id: i.produto.id,
          tamanho_id: i.tamanho?.id ?? null,
          quantidade: i.quantidade,
          observacoes: i.observacoes,
          opcoes: (i.opcoes ?? []).map((o) => ({ opcao_id: o.id, quantidade: o.quantidade })),
        })),
        entrega: selecao.modo === "entrega" && selecao.payload ? { ...selecao.payload, taxaVista: selecao.taxa } : undefined,
        metodo: payload.metodo,
        cpf: payload.cpf,
        cartao: payload.cartao,
      }),
    });
    const dados = await resposta.json();

    if (resposta.status === 409 && dados.codigo === "entrega_regra_mudou") {
      setTaxaNova(Number(dados.taxa));
    }
    if (!resposta.ok) {
      throw new Error(dados.error ?? "Não deu pra confirmar o pagamento agora. Tente de novo.");
    }
    if (dados.resultado.tipo === "pix") {
      setPix({
        pedidoId: dados.pedidoId,
        qrCodeTexto: dados.resultado.qrCodeTexto,
        qrCodeImagemUrl: dados.resultado.qrCodeImagemUrl,
      });
      return;
    }
    if (dados.resultado.status === "recusado") {
      throw new Error(dados.resultado.mensagem ?? "Pagamento recusado. Tente outro cartão.");
    }

    limpar();
    router.push(href(`/pedido/${dados.pedidoId}?novo=1`));
  }

  // onSubmit do Payment Brick do Mercado Pago — o widget já cuidou de
  // escolher pix/débito/crédito e coletar/tokenizar os dados, só precisamos
  // traduzir pro formato que o nosso backend espera.
  const confirmarMercadoPago: NonNullable<ComponentProps<typeof Payment>["onSubmit"]> = async ({
    selectedPaymentMethod,
    formData,
  }) => {
    const metodoEscolhido: MetodoPagamento =
      selectedPaymentMethod === "bank_transfer" ? "pix" : selectedPaymentMethod === "debitCard" ? "debito" : "credito";
    const cpfBrick = formData.payer?.identification?.number ?? "";
    const cartaoBrick =
      metodoEscolhido !== "pix" && "token" in formData
        ? {
            criptografado: formData.token,
            parcelas: formData.installments ?? 1,
            bandeira: "payment_method_id" in formData ? String(formData.payment_method_id) : undefined,
            salvo: (formData.payer as { type?: string } | undefined)?.type === "customer",
          }
        : undefined;

    setErro(null);
    setEnviando(true);
    try {
      await enviarPedido({ metodo: metodoEscolhido, cpf: cpfBrick, cartao: cartaoBrick });
    } catch (e) {
      const mensagem = e instanceof Error ? e.message : "Não deu pra confirmar o pagamento agora. Tente de novo.";
      setErro(mensagem);
      throw e; // devolve a falha pro Brick, que reabilita o botão de pagar
    } finally {
      setEnviando(false);
    }
  };

  // Pix no Mercado Pago sai daqui, sem o formulário do Brick: o e-mail do
  // pagador é o da conta logada (o servidor pega do login), então o cliente
  // só toca em "Pagar com Pix" e vê o QR code.
  async function pagarPixMercadoPago() {
    setErro(null);
    setEnviando(true);
    try {
      await enviarPedido({ metodo: "pix", cpf: "" });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu pra gerar o Pix agora. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  if (pix) {
    return (
      <LojaShell>
        <div className="mx-auto flex max-w-[480px] flex-col items-center px-5 pt-8 pb-10 text-center">
          <h1 className="font-display text-xl font-bold">Escaneie pra pagar com Pix</h1>
          <p className="mt-1.5 text-[0.85rem] text-ink-soft">Confirmamos automaticamente assim que cair o pagamento.</p>

          {pix.qrCodeImagemUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- vem como data URL do gateway, não é asset local.
            <img src={pix.qrCodeImagemUrl} alt="QR code do Pix" className="border border-line bg-card mt-6 h-56 w-56 rounded-2xl p-2" />
          ) : (
            <div className="border border-line bg-card mt-6 flex h-56 w-56 items-center justify-center rounded-2xl text-sm text-ink-soft">
              Gerando QR code...
            </div>
          )}

          <button
            type="button"
            onClick={copiarCodigoPix}
            className="border border-line bg-card mt-6 w-full rounded-2xl px-4 py-3.5 text-[0.82rem] font-bold break-all text-ink-soft transition-transform active:scale-[0.985]"
          >
            {copiado ? "Copiado!" : pix.qrCodeTexto || "Carregando código..."}
          </button>

          <div className="mt-6 flex items-center gap-2 text-[0.82rem] font-bold text-ink-soft">
            <span className="h-2 w-2 animate-pulse rounded-full bg-orange" />
            Aguardando confirmação do pagamento...
          </div>
        </div>
      </LojaShell>
    );
  }

  // na etapa de pagamento os botões são o do Pix e o do próprio Brick
  const mostrarBottomActionBar = etapa === "resumo";
  // no computador: itens ao lado da entrega, e pagamento ao lado do total
  const duasColunas = itens.length > 0 && (etapa === "pagamento" || !!entrega);

  return (
    <LojaShell>
      <div className={cn("mx-auto max-w-[640px] pb-10", duasColunas && "lg:max-w-[1100px]", mostrarBottomActionBar && "pb-28")}>
        <div className="flex items-center justify-between px-5 pt-4.5 pb-1">
          {etapa === "pagamento" ? (
            <button
              type="button"
              aria-label="Voltar"
              onClick={() => setEtapa("resumo")}
              className="flex h-[38px] w-[38px] items-center justify-center rounded-full bg-bege"
            >
              <IconBack className="h-[18px] w-[18px] text-dark" />
            </button>
          ) : (
            <TopBackButton href={href("/cardapio")} variant="inline" />
          )}
          {etapa === "resumo" && itens.length > 0 ? (
            <button
              type="button"
              aria-label="Esvaziar carrinho"
              onClick={esvaziarCarrinho}
              className="border border-line bg-card flex h-[38px] w-[38px] items-center justify-center rounded-full text-red"
            >
              <IconTrash className="h-[18px] w-[18px]" />
            </button>
          ) : (
            <div className="border border-line bg-card flex h-[38px] w-[38px] items-center justify-center rounded-full text-dark">
              <IconSearch className="h-[18px] w-[18px]" />
            </div>
          )}
        </div>
        <h1 className="mt-3 mb-6 px-5 font-display text-[2rem] leading-tight font-bold">
          {etapa === "resumo" ? "Resumo do pedido" : "Pagamento"}
        </h1>

        <div className={cn(duasColunas && "lg:grid lg:grid-cols-2 lg:items-start lg:gap-2")}>
        {itens.length === 0 ? (
          <p className="border border-line bg-card mx-5 rounded-2xl px-4 py-8 text-center text-sm text-ink-soft">
            Seu carrinho está vazio. Volte pro cardápio e escolha algo gostoso.
          </p>
        ) : etapa === "resumo" ? (
          <div className="border border-line bg-card mx-5 rounded-2xl px-4.5 pt-4.5 pb-1.5">
            {itens.map((i) => (
              <div
                key={`${i.produto.id}-${i.tamanho?.nome ?? ""}-${i.observacoes}-${(i.opcoes ?? []).map((o) => `${o.id}x${o.quantidade}`).join(",")}`}
                className="group flex items-center justify-between gap-2 py-1.5 text-[0.95rem]"
              >
                <span className="min-w-0">
                  <span className="mr-1.5 text-ink-soft">{i.quantidade}x</span>
                  {i.produto.nome}
                  {i.tamanho && <span className="text-ink-soft"> ({i.tamanho.nome})</span>}
                  {(i.opcoes ?? []).map((o) => (
                    <span key={o.id} className="block text-[0.8rem] text-ink-soft">
                      + {o.quantidade > 1 ? `${o.quantidade}x ` : ""}
                      {o.nome}
                    </span>
                  ))}
                </span>
                <span className="flex flex-none items-center gap-2">
                  {formatMoney(precoUnitarioItem(i) * i.quantidade)}
                  <button
                    type="button"
                    aria-label={`Remover ${i.produto.nome} do carrinho`}
                    onClick={() => removerItem(i.produto.id, i.tamanho?.nome ?? null, i.observacoes, i.opcoes)}
                    className="flex h-6 w-6 flex-none items-center justify-center rounded-full text-ink-soft/70 active:bg-red-tint active:text-red"
                  >
                    <IconTrash className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
            ))}
            <div className="my-3 h-px bg-line" />
            {selecao.modo === "entrega" && (
              <>
                <div className="flex justify-between pb-1.5 text-[0.9rem] text-ink-soft">
                  <span>Subtotal</span>
                  <span>{formatMoney(total)}</span>
                </div>
                <div className="flex justify-between pb-2.5 text-[0.9rem] text-ink-soft">
                  <span>Entrega{selecao.distanciaKm != null ? ` (${selecao.distanciaKm.toFixed(1).replace(".", ",")} km)` : ""}</span>
                  <span>{selecao.pronta || selecao.distanciaKm != null ? formatMoney(selecao.taxa) : "—"}</span>
                </div>
              </>
            )}
            <div className="flex justify-between pb-3.5 text-[1rem] font-extrabold">
              <span>Total:</span>
              <span>{formatMoney(totalFinal)}</span>
            </div>
          </div>
        ) : (
          <div className="border border-line bg-card mx-5 flex items-center justify-between rounded-2xl px-4.5 py-3.5 text-[0.9rem] lg:order-2">
            <span className="text-ink-soft">
              {itens.reduce((n, i) => n + i.quantidade, 0)} {itens.reduce((n, i) => n + i.quantidade, 0) === 1 ? "item" : "itens"}
            </span>
            <span className="font-extrabold">{formatMoney(totalFinal)}</span>
          </div>
        )}

        {etapa === "resumo" && itens.length > 0 && entrega && (
          <EntregaSelecao
            lojaSlug={lojaSlug}
            subtotal={total}
            pedidoMinimo={entrega.pedidoMinimo}
            acrescimoMin={entrega.acrescimoMin}
            onChange={setSelecao}
            versao={versaoCotacao}
          />
        )}

        {etapa === "pagamento" && (
          <div className="mt-6 lg:order-1 lg:mt-0">
            <button
              type="button"
              onClick={pagarPixMercadoPago}
              disabled={itens.length === 0 || enviando}
              className="mx-5 mb-5 w-[calc(100%-2.5rem)] h-14 rounded-xl bg-orange text-[1rem] font-extrabold text-white disabled:opacity-50"
            >
              {enviando ? "Gerando Pix..." : `Pagar com Pix — ${formatMoney(totalFinal)}`}
            </button>
            {mercadoPagoPublicKey && buscandoCliente ? (
              <div className="flex justify-center py-8"><LoadingDots /></div>
            ) : mercadoPagoPublicKey ? (
              <BrickPagamento
                key={totalFinal}
                valor={totalFinal}
                cliente={clienteMercadoPago ?? null}
                onReady={() => {
                  brickProntoRef.current = true;
                  setErro(null);
                }}
                onSubmit={confirmarMercadoPago}
                onError={(erroBrick) => {
                  console.error(erroBrick);
                  // qualquer erro no carregamento deixa o widget em branco pro
                  // cliente — melhor sempre avisar (com um jeito de tentar de
                  // novo) do que deixar a tela vazia sem explicação nenhuma.
                  setErro("Não foi possível carregar o pagamento agora. Recarregue a página e tente de novo.");
                }}
              />
            ) : (
              <p className="border border-line bg-card mx-5 rounded-2xl px-4 py-8 text-center text-sm text-ink-soft">
                Pagamento com Mercado Pago ainda não está configurado. Avise o administrador.
              </p>
            )}
            {erro && <p className="mt-3.5 mx-5 text-center text-[0.8rem] text-red">{erro}</p>}
          </div>
        )}
        </div>

      </div>

      {mostrarBottomActionBar && (
        <BottomActionBar>
          <button
            type="button"
            onClick={irParaPagamento}
            disabled={itens.length === 0 || verificandoLogin || !selecao.pronta}
            className="flex-1 h-14 rounded-xl bg-orange text-[1rem] font-extrabold text-white disabled:opacity-50"
          >
            {itens.length === 0
              ? "Carrinho vazio"
              : verificandoLogin
                ? "Verificando..."
                : !selecao.pronta
                  ? "Complete a entrega pra continuar"
                  : `Continuar para pagamento — ${formatMoney(totalFinal)}`}
          </button>
        </BottomActionBar>
      )}

      {taxaNova !== null && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-dark/50 lg:items-center">
          <div role="alertdialog" aria-labelledby="frete-mudou" className="w-full max-w-[480px] rounded-t-[28px] lg:rounded-[28px] bg-white px-6.5 pt-7 pb-[calc(28px+env(safe-area-inset-bottom))] text-center">
            <h2 id="frete-mudou" className="font-display text-xl font-bold">O valor da entrega mudou</h2>
            <p className="mt-2 text-[0.9rem] text-ink-soft">
              A loja atualizou o frete: de {formatMoney(selecao.taxa)} para {formatMoney(taxaNova)}. Nada foi cobrado.
            </p>
            <p className="mt-3 text-[1.05rem] font-extrabold text-dark">Novo total: {formatMoney(total + taxaNova)}</p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setVersaoCotacao((v) => v + 1);
                  setTaxaNova(null);
                  setErro(null);
                }}
                className="h-14 w-full rounded-xl bg-orange text-[1rem] font-extrabold text-white"
              >
                Aceitar o novo total
              </button>
              <Link href={href("/cardapio")} className="border border-line bg-card flex h-14 w-full items-center justify-center rounded-xl text-[0.95rem] font-extrabold text-dark no-underline">
                Voltar ao cardápio
              </Link>
            </div>
          </div>
        </div>
      )}

      {avisoLoginVisivel && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-dark/50 lg:items-center"
          onClick={() => setAvisoLoginVisivel(false)}
        >
          <div
            className="animate-rise w-full max-w-[480px] rounded-t-[28px] lg:rounded-[28px] bg-white px-6.5 pt-7 pb-[calc(28px+env(safe-area-inset-bottom))] text-center"
            style={{ animationDuration: "0.25s" }}
            onClick={(e) => e.stopPropagation()}
          >
            <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#FFF6EC] text-orange">
              <IconUser className="h-6 w-6" />
            </span>
            <h2 className="font-display text-xl font-bold">Falta só entrar</h2>
            <p className="mt-2 text-[0.88rem] text-ink-soft">
              Pra confirmar o pagamento e te avisar quando o pedido ficar pronto, a gente precisa saber quem é você.
              Entra ou cria uma conta rapidinho — seu carrinho continua aqui do jeitinho que está.
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => router.push(`/login?next=${encodeURIComponent(href("/pagamento"))}`)}
                className="w-full h-14 rounded-xl bg-orange text-[1rem] font-extrabold text-white disabled:opacity-50"
              >
                Entrar
              </button>
              <Link
                href={`/cadastro?next=${encodeURIComponent(href("/pagamento"))}`}
                className="border border-line bg-card flex h-14 w-full items-center justify-center rounded-xl text-center text-[0.95rem] font-extrabold text-dark no-underline"
              >
                Criar conta
              </Link>
              <button
                type="button"
                onClick={() => setAvisoLoginVisivel(false)}
                className="mt-1 text-[0.82rem] font-bold text-ink-soft underline"
              >
                Agora não
              </button>
            </div>
          </div>
        </div>
      )}
    </LojaShell>
  );
}

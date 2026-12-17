"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import Script from "next/script";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { initMercadoPago, Payment } from "@mercadopago/sdk-react";
import { PhoneShell } from "@/components/ui/PhoneShell";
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
import type { GatewayPagamento, MetodoPagamento } from "@/lib/pagamento/tipos";
import { EntregaSelecao, SELECAO_RETIRADA, type SelecaoEntrega } from "./EntregaSelecao";

declare global {
  interface Window {
    PagSeguro?: {
      encryptCard: (input: {
        publicKey: string;
        holder: string;
        number: string;
        expMonth: string;
        expYear: string;
        securityCode: string;
      }) => { encryptedCard?: string; hasErrors: boolean; errors?: { message: string }[] };
    };
  }
}

interface PixEmAndamento {
  pedidoId: string;
  qrCodeTexto: string;
  qrCodeImagemUrl: string | null;
}

const metodosPagBank: { id: MetodoPagamento; label: string }[] = [
  { id: "pix", label: "Pix" },
  { id: "debito", label: "Débito" },
  { id: "credito", label: "Crédito" },
];

function formatarCpf(valor: string): string {
  const d = valor.replace(/\D/g, "").slice(0, 11);
  let out = d.slice(0, 3);
  if (d.length > 3) out += `.${d.slice(3, 6)}`;
  if (d.length > 6) out += `.${d.slice(6, 9)}`;
  if (d.length > 9) out += `-${d.slice(9, 11)}`;
  return out;
}

function formatarNumeroCartao(valor: string): string {
  return valor
    .replace(/\D/g, "")
    .slice(0, 19)
    .replace(/(\d{4})(?=\d)/g, "$1 ");
}

function formatarValidadeCartao(valor: string): string {
  const d = valor.replace(/\D/g, "").slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
}

interface PagamentoClientProps {
  lojaId: string;
  lojaSlug: string;
  gatewayAtivo: GatewayPagamento;
  mercadoPagoPublicKey: string | null;
  // presente só quando a loja oferece entrega
  entrega: { pedidoMinimo: number; acrescimoMin: number } | null;
}

export function PagamentoClient({ lojaId, lojaSlug, gatewayAtivo, mercadoPagoPublicKey, entrega }: PagamentoClientProps) {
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
  const [metodo, setMetodo] = useState<MetodoPagamento | null>(null);
  const [cpf, setCpf] = useState("");
  const [numeroCartao, setNumeroCartao] = useState("");
  const [nomeCartao, setNomeCartao] = useState("");
  const [validadeCartao, setValidadeCartao] = useState("");
  const [cvvCartao, setCvvCartao] = useState("");
  const [parcelas, setParcelas] = useState(1);

  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [pix, setPix] = useState<PixEmAndamento | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [clienteMercadoPago, setClienteMercadoPago] = useState<{ customerId: string; cardsIds: string[] } | null>(null);

  // busca o customer/cartões salvos só quando chega na etapa de pagamento —
  // se o cliente nunca pagou com cartão antes, vem tudo vazio e o Brick
  // simplesmente mostra o formulário de cartão novo, sem diferença nenhuma.
  useEffect(() => {
    if (!(etapa === "pagamento" && gatewayAtivo === "mercado_pago" && isSupabaseConfigured)) return;
    let cancelado = false;
    fetch(`/api/pagamento/mercadopago/cliente?lojaId=${lojaId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((dados) => {
        if (!cancelado && dados?.customerId) setClienteMercadoPago(dados);
      })
      .catch(() => {
        // sem cartão salvo pra mostrar dessa vez — sem problema, formulário normal continua funcionando.
      });
    return () => {
      cancelado = true;
    };
  }, [etapa, gatewayAtivo, lojaId]);

  useEffect(() => {
    if (gatewayAtivo === "mercado_pago" && mercadoPagoPublicKey) {
      initMercadoPago(mercadoPagoPublicKey, { locale: "pt-BR" });
    }
  }, [gatewayAtivo, mercadoPagoPublicKey]);

  // o SDK do Mercado Pago nem sempre chama onError quando falha de vez (ex:
  // chave pública inválida derruba o carregamento antes disso) — deixando o
  // widget em branco, sem aviso nenhum. Se onReady não disparar a tempo,
  // assume que travou e mostra um erro em vez de deixar a tela vazia.
  const brickProntoRef = useRef(false);
  useEffect(() => {
    brickProntoRef.current = false;
    if (!(etapa === "pagamento" && gatewayAtivo === "mercado_pago" && mercadoPagoPublicKey)) return;
    const timer = setTimeout(() => {
      if (!brickProntoRef.current) {
        setErro("O pagamento está demorando pra carregar. Recarregue a página e tente de novo.");
      }
    }, 8000);
    return () => clearTimeout(timer);
  }, [etapa, gatewayAtivo, mercadoPagoPublicKey]);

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
  // recusado/erro vira exceção pro chamador mostrar) — parte comum aos dois
  // gateways, o que muda é só como cada um chega no {metodo, cpf, cartao}.
  async function enviarPedido(payload: {
    metodo: MetodoPagamento;
    cpf: string;
    cartao?: { criptografado: string; parcelas: number; bandeira?: string };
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

  async function confirmarPagBank() {
    if (itens.length === 0) return;
    if (!metodo) {
      setErro("Escolha uma forma de pagamento pra continuar.");
      return;
    }
    const cpfLimpo = cpf.replace(/\D/g, "");
    if (cpfLimpo.length !== 11) {
      setErro("Digite um CPF válido.");
      return;
    }
    if (metodo !== "pix") {
      const validadeOk = validadeCartao.replace(/\D/g, "").length === 4;
      if (numeroCartao.replace(/\D/g, "").length < 13 || !nomeCartao.trim() || !validadeOk || cvvCartao.length < 3) {
        setErro("Preencha os dados do cartão corretamente.");
        return;
      }
    }
    setErro(null);
    setEnviando(true);
    try {
      let cartaoPayload: { criptografado: string; parcelas: number } | undefined;

      if (metodo !== "pix") {
        if (!window.PagSeguro) throw new Error("O pagamento com cartão ainda está carregando. Tente de novo em instantes.");

        const respostaChave = await fetch(`/api/pagamento/pagbank/chave-publica?lojaId=${lojaId}`);
        const dadosChave = await respostaChave.json();
        if (!respostaChave.ok) throw new Error(dadosChave.error ?? "Não foi possível preparar o pagamento com cartão.");

        const [mes, anoCurto] = validadeCartao.split("/");
        const criptografia = window.PagSeguro.encryptCard({
          publicKey: dadosChave.publicKey,
          holder: nomeCartao.trim(),
          number: numeroCartao.replace(/\D/g, ""),
          expMonth: mes,
          expYear: `20${anoCurto}`,
          securityCode: cvvCartao,
        });
        if (criptografia.hasErrors || !criptografia.encryptedCard) {
          throw new Error(criptografia.errors?.[0]?.message ?? "Dados do cartão inválidos.");
        }
        cartaoPayload = { criptografado: criptografia.encryptedCard, parcelas: metodo === "credito" ? parcelas : 1 };
      }

      await enviarPedido({ metodo, cpf: cpfLimpo, cartao: cartaoPayload });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu pra confirmar o pagamento agora. Tente de novo.");
    } finally {
      setEnviando(false);
    }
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
      <PhoneShell>
        <div className="flex min-h-dvh flex-col items-center px-5 pt-8 pb-10 text-center">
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
      </PhoneShell>
    );
  }

  const mostrarBottomActionBar = !(etapa === "pagamento" && gatewayAtivo === "mercado_pago");

  return (
    <PhoneShell>
      {etapa === "pagamento" &&
        gatewayAtivo === "pagbank" &&
        metodo !== "pix" && (
          <Script src="https://assets.pagseguro.com.br/checkout-sdk-js/rc/dist/browser/pagseguro.min.js" strategy="afterInteractive" />
        )}
      <div className={cn("pb-10", mostrarBottomActionBar && "pb-28")}>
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
          <div className="border border-line bg-card mx-5 flex items-center justify-between rounded-2xl px-4.5 py-3.5 text-[0.9rem]">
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


        {etapa === "pagamento" && gatewayAtivo === "mercado_pago" && (
          <div className="mt-6">
            <button
              type="button"
              onClick={pagarPixMercadoPago}
              disabled={itens.length === 0 || enviando}
              className="mx-5 mb-5 w-[calc(100%-2.5rem)] h-14 rounded-xl bg-orange text-[1rem] font-extrabold text-white disabled:opacity-50"
            >
              {enviando ? "Gerando Pix..." : `Pagar com Pix — ${formatMoney(totalFinal)}`}
            </button>
            {mercadoPagoPublicKey ? (
              <Payment
                key={totalFinal}
                initialization={{
                  amount: totalFinal,
                  ...(clienteMercadoPago && {
                    payer: { customerId: clienteMercadoPago.customerId, cardsIds: clienteMercadoPago.cardsIds },
                  }),
                }}
                customization={{
                  paymentMethods: {
                    creditCard: "all",
                    // o Mercado Pago não tem cartão de débito genérico no
                    // Brasil — a única opção de débito é o "Débito Virtual
                    // Caixa", um produto bem específico. Deixamos de fora de
                    // propósito (quem precisa de débito de qualquer banco
                    // usa o PagBank).
                    maxInstallments: 12,
                  },
                  visual: {
                    style: {
                      customVariables: {
                        baseColor: "#FF7A00",
                        borderRadiusLarge: "16px",
                        borderRadiusMedium: "12px",
                        borderRadiusSmall: "10px",
                      },
                    },
                  },
                }}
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

        {etapa === "pagamento" && gatewayAtivo === "pagbank" && (
          <>
            <h2 className="mt-7 mb-4.5 text-center font-display text-[1.1rem] font-bold">Métodos de pagamento</h2>
            <div className="mx-5 flex flex-col gap-3">
              {metodosPagBank.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setMetodo(m.id);
                    setErro(null);
                  }}
                  className={cn(
                    "flex items-center justify-between rounded-2xl px-4 py-3.5 text-[0.92rem] font-extrabold tracking-wide uppercase transition-all",
                    metodo === m.id
                      ? "border border-orange bg-[#FFF6EC] shadow-[0_6px_16px_-6px_rgba(217,105,14,.4)]"
                      : "border border-line bg-card",
                  )}
                >
                  <span>{m.label}</span>
                  <span
                    className={cn(
                      "h-[18px] w-[18px] flex-none rounded-full border-2",
                      metodo === m.id ? "border-orange bg-orange shadow-[inset_0_0_0_3px_#fff]" : "border-line",
                    )}
                  />
                </button>
              ))}
            </div>

            {metodo && (
              <div className="mx-5 mt-5">
                <label htmlFor="cpf" className="mb-1.5 block text-[0.82rem] font-bold text-dark">
                  CPF (obrigatório pro pagamento)
                </label>
                <input
                  id="cpf"
                  type="text"
                  inputMode="numeric"
                  placeholder="000.000.000-00"
                  value={cpf}
                  onChange={(e) => setCpf(formatarCpf(e.target.value))}
                  className="w-full rounded-2xl border border-line/70 bg-bg px-3.5 py-3 font-body text-[0.95rem] text-dark placeholder:text-ink-soft focus:border-orange focus:bg-white focus:outline-none"
                />
              </div>
            )}

            {(metodo === "debito" || metodo === "credito") && (
              <div className="border border-line bg-card mx-5 mt-4 flex flex-col gap-3 rounded-2xl p-4">
                <div>
                  <label htmlFor="numeroCartao" className="mb-1.5 block text-[0.82rem] font-bold text-dark">
                    Número do cartão
                  </label>
                  <input
                    id="numeroCartao"
                    type="text"
                    inputMode="numeric"
                    placeholder="0000 0000 0000 0000"
                    value={numeroCartao}
                    onChange={(e) => setNumeroCartao(formatarNumeroCartao(e.target.value))}
                    className="w-full rounded-xl border border-line/70 bg-bg px-3.5 py-3 font-body text-[0.95rem] text-dark placeholder:text-ink-soft focus:border-orange focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="nomeCartao" className="mb-1.5 block text-[0.82rem] font-bold text-dark">
                    Nome impresso no cartão
                  </label>
                  <input
                    id="nomeCartao"
                    type="text"
                    placeholder="Como está no cartão"
                    value={nomeCartao}
                    onChange={(e) => setNomeCartao(e.target.value)}
                    className="w-full rounded-xl border border-line/70 bg-bg px-3.5 py-3 font-body text-[0.95rem] text-dark placeholder:text-ink-soft focus:border-orange focus:bg-white focus:outline-none"
                  />
                </div>
                <div className="flex gap-3">
                  <div className="flex-1">
                    <label htmlFor="validadeCartao" className="mb-1.5 block text-[0.82rem] font-bold text-dark">
                      Validade
                    </label>
                    <input
                      id="validadeCartao"
                      type="text"
                      inputMode="numeric"
                      placeholder="MM/AA"
                      value={validadeCartao}
                      onChange={(e) => setValidadeCartao(formatarValidadeCartao(e.target.value))}
                      className="w-full rounded-xl border border-line/70 bg-bg px-3.5 py-3 font-body text-[0.95rem] text-dark placeholder:text-ink-soft focus:border-orange focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="flex-1">
                    <label htmlFor="cvvCartao" className="mb-1.5 block text-[0.82rem] font-bold text-dark">
                      CVV
                    </label>
                    <input
                      id="cvvCartao"
                      type="text"
                      inputMode="numeric"
                      placeholder="000"
                      value={cvvCartao}
                      onChange={(e) => setCvvCartao(e.target.value.replace(/\D/g, "").slice(0, 4))}
                      className="w-full rounded-xl border border-line/70 bg-bg px-3.5 py-3 font-body text-[0.95rem] text-dark placeholder:text-ink-soft focus:border-orange focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
                {metodo === "credito" && (
                  <div>
                    <label htmlFor="parcelas" className="mb-1.5 block text-[0.82rem] font-bold text-dark">
                      Parcelas
                    </label>
                    <select
                      id="parcelas"
                      value={parcelas}
                      onChange={(e) => setParcelas(Number(e.target.value))}
                      className="w-full rounded-xl border border-line/70 bg-bg px-3.5 py-3 font-body text-[0.95rem] text-dark focus:border-orange focus:bg-white focus:outline-none"
                    >
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                          {n}x de {formatMoney(totalFinal / n)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {erro && <p className="mt-3.5 mx-5 text-center text-[0.8rem] text-red">{erro}</p>}
          </>
        )}
      </div>

      {mostrarBottomActionBar && (
        <BottomActionBar>
          {etapa === "resumo" ? (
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
          ) : (
            <button
              type="button"
              onClick={confirmarPagBank}
              disabled={itens.length === 0 || enviando}
              className="flex-1 h-14 rounded-xl bg-orange text-[1rem] font-extrabold text-white disabled:opacity-50"
            >
              {enviando ? "Confirmando..." : `Finalizar pedido — ${formatMoney(totalFinal)}`}
            </button>
          )}
        </BottomActionBar>
      )}

      {taxaNova !== null && (
        <div className="fixed inset-0 z-50 mx-auto flex max-w-[430px] items-end bg-dark/50 sm:absolute">
          <div role="alertdialog" aria-labelledby="frete-mudou" className="w-full rounded-t-[28px] bg-white px-6.5 pt-7 pb-[calc(28px+env(safe-area-inset-bottom))] text-center">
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
          className="fixed inset-0 z-50 mx-auto flex max-w-[430px] items-end bg-dark/50 sm:absolute"
          onClick={() => setAvisoLoginVisivel(false)}
        >
          <div
            className="animate-rise w-full rounded-t-[28px] bg-white px-6.5 pt-7 pb-[calc(28px+env(safe-area-inset-bottom))] text-center"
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
    </PhoneShell>
  );
}

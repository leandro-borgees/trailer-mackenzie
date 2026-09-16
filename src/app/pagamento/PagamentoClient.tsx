"use client";

import { useEffect, useState } from "react";
import Script from "next/script";
import { useRouter } from "next/navigation";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { TopBackButton } from "@/components/ui/TopBackButton";
import { BottomActionBar } from "@/components/ui/BottomActionBar";
import { IconBack, IconSearch, IconTrash } from "@/components/icons";
import { useCarrinho } from "@/lib/cart/cart-context";
import { usePedidos } from "@/lib/pedidos/pedidos-store";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/toast/toast-context";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { GatewayPagamento, MetodoPagamento } from "@/lib/pagamento/tipos";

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
    MercadoPago?: new (publicKey: string, opts?: { locale?: string }) => {
      createCardToken: (input: {
        cardNumber: string;
        cardholderName: string;
        cardExpirationMonth: string;
        cardExpirationYear: string;
        securityCode: string;
        identificationType: string;
        identificationNumber: string;
      }) => Promise<{ id: string }>;
    };
  }
}

interface PixEmAndamento {
  pedidoId: string;
  qrCodeTexto: string;
  qrCodeImagemUrl: string | null;
}

const metodos: { id: MetodoPagamento; label: string }[] = [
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
  gatewayAtivo: GatewayPagamento;
  mercadoPagoPublicKey: string | null;
}

export function PagamentoClient({ gatewayAtivo, mercadoPagoPublicKey }: PagamentoClientProps) {
  const router = useRouter();
  const { itens, total, limpar } = useCarrinho();
  const { criarPedido } = usePedidos();
  const { mostrarToast } = useToast();

  const [etapa, setEtapa] = useState<"resumo" | "pagamento">("resumo");
  const [verificandoLogin, setVerificandoLogin] = useState(false);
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
            if (payload.new.status === "recebido") {
              limpar();
              router.push(`/pedido/${pix.pedidoId}?novo=1`);
            }
          },
        )
        .subscribe();
    });

    return () => {
      desmontado = true;
      if (canal) supabase.removeChannel(canal);
    };
  }, [pix, router, limpar]);

  // navegar (browsing) é livre pro visitante; só a partir daqui — quando ele
  // decide seguir pro pagamento — é que exigimos login. `next` leva o login
  // de volta pra cá, sem perder o carrinho (que já está salvo no localStorage).
  async function irParaPagamento() {
    if (itens.length === 0) return;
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
        router.push("/login?next=/pagamento");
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

  async function confirmar() {
    if (itens.length === 0) return;
    if (!metodo) {
      setErro("Escolha uma forma de pagamento pra continuar.");
      return;
    }
    if (cpf.replace(/\D/g, "").length !== 11) {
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

    if (!isSupabaseConfigured) {
      const pedido = criarPedido(itens);
      limpar();
      router.push(`/pedido/${pedido.id}?novo=1`);
      return;
    }

    setEnviando(true);
    try {
      let cartaoPayload: { criptografado: string; parcelas: number } | undefined;

      if (metodo !== "pix") {
        const [mes, anoCurto] = validadeCartao.split("/");
        const numeroLimpo = numeroCartao.replace(/\D/g, "");

        if (gatewayAtivo === "mercado_pago") {
          if (!window.MercadoPago) throw new Error("O pagamento com cartão ainda está carregando. Tente de novo em instantes.");
          if (!mercadoPagoPublicKey) throw new Error("Pagamento com cartão não configurado.");

          const mp = new window.MercadoPago(mercadoPagoPublicKey, { locale: "pt-BR" });
          const resultadoToken = await mp.createCardToken({
            cardNumber: numeroLimpo,
            cardholderName: nomeCartao.trim(),
            cardExpirationMonth: mes,
            cardExpirationYear: `20${anoCurto}`,
            securityCode: cvvCartao,
            identificationType: "CPF",
            identificationNumber: cpf.replace(/\D/g, ""),
          });
          cartaoPayload = { criptografado: resultadoToken.id, parcelas: metodo === "credito" ? parcelas : 1 };
        } else {
          if (!window.PagSeguro) throw new Error("O pagamento com cartão ainda está carregando. Tente de novo em instantes.");

          const respostaChave = await fetch("/api/pagamento/pagbank/chave-publica");
          const dadosChave = await respostaChave.json();
          if (!respostaChave.ok) throw new Error(dadosChave.error ?? "Não foi possível preparar o pagamento com cartão.");

          const criptografia = window.PagSeguro.encryptCard({
            publicKey: dadosChave.publicKey,
            holder: nomeCartao.trim(),
            number: numeroLimpo,
            expMonth: mes,
            expYear: `20${anoCurto}`,
            securityCode: cvvCartao,
          });
          if (criptografia.hasErrors || !criptografia.encryptedCard) {
            throw new Error(criptografia.errors?.[0]?.message ?? "Dados do cartão inválidos.");
          }
          cartaoPayload = { criptografado: criptografia.encryptedCard, parcelas: metodo === "credito" ? parcelas : 1 };
        }
      }

      const resposta = await fetch("/api/pagamento/criar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itens: itens.map((i) => ({
            produto_id: i.produto.id,
            tamanho_id: i.tamanho?.id ?? null,
            quantidade: i.quantidade,
            observacoes: i.observacoes,
          })),
          metodo,
          cpf: cpf.replace(/\D/g, ""),
          cartao: cartaoPayload,
        }),
      });
      const dados = await resposta.json();

      if (!resposta.ok) {
        setErro(dados.error ?? "Não deu pra confirmar o pagamento agora. Tente de novo.");
        return;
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
        setErro(dados.resultado.mensagem ?? "Pagamento recusado. Tente outro cartão.");
        return;
      }

      limpar();
      router.push(`/pedido/${dados.pedidoId}?novo=1`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu pra confirmar o pagamento agora. Tente de novo.");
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
            <img src={pix.qrCodeImagemUrl} alt="QR code do Pix" className="cartao-suave mt-6 h-56 w-56 rounded-2xl p-2" />
          ) : (
            <div className="cartao-suave mt-6 flex h-56 w-56 items-center justify-center rounded-2xl text-sm text-ink-soft">
              Gerando QR code...
            </div>
          )}

          <button
            type="button"
            onClick={copiarCodigoPix}
            className="cartao-suave mt-6 w-full rounded-2xl px-4 py-3.5 text-[0.82rem] font-bold break-all text-ink-soft transition-transform active:scale-[0.985]"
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

  return (
    <PhoneShell>
      {metodo !== "pix" &&
        (gatewayAtivo === "mercado_pago" ? (
          <Script src="https://sdk.mercadopago.com/js/v2" strategy="afterInteractive" />
        ) : (
          <Script src="https://assets.pagseguro.com.br/checkout-sdk-js/rc/dist/browser/pagseguro.min.js" strategy="afterInteractive" />
        ))}
      <div className="pb-28">
        <div className="flex items-center justify-between px-5 pt-4.5 pb-1">
          {etapa === "pagamento" ? (
            <button
              type="button"
              aria-label="Voltar"
              onClick={() => setEtapa("resumo")}
              className="flex h-[38px] w-[38px] items-center justify-center rounded-full bg-[#F1E9DF]"
            >
              <IconBack className="h-[18px] w-[18px] text-dark" />
            </button>
          ) : (
            <TopBackButton href="/cardapio" variant="inline" />
          )}
          {etapa === "resumo" && itens.length > 0 ? (
            <button
              type="button"
              aria-label="Esvaziar carrinho"
              onClick={esvaziarCarrinho}
              className="cartao-suave flex h-[38px] w-[38px] items-center justify-center rounded-full text-red"
            >
              <IconTrash className="h-[18px] w-[18px]" />
            </button>
          ) : (
            <div className="cartao-suave flex h-[38px] w-[38px] items-center justify-center rounded-full text-dark">
              <IconSearch className="h-[18px] w-[18px]" />
            </div>
          )}
        </div>
        <h1 className="mt-3 mb-6 text-center font-display text-2xl font-bold">
          {etapa === "resumo" ? "Resumo do pedido" : "Pagamento"}
        </h1>

        {itens.length === 0 ? (
          <p className="cartao-suave mx-5 rounded-2xl px-4 py-8 text-center text-sm text-ink-soft">
            Seu carrinho está vazio. Volte pro cardápio e escolha algo gostoso.
          </p>
        ) : etapa === "resumo" ? (
          <div className="cartao-suave mx-5 rounded-2xl px-4.5 pt-4.5 pb-1.5">
            {itens.map((i) => (
              <div
                key={`${i.produto.id}-${i.tamanho?.nome ?? ""}-${i.observacoes}`}
                className="flex justify-between py-1.5 text-[0.95rem]"
              >
                <span>
                  <span className="mr-1.5 text-ink-soft">{i.quantidade}x</span>
                  {i.produto.nome}
                  {i.tamanho && <span className="text-ink-soft"> ({i.tamanho.nome})</span>}
                </span>
                <span>{formatMoney((i.tamanho?.preco ?? i.produto.preco) * i.quantidade)}</span>
              </div>
            ))}
            <div className="my-3 h-px bg-line" />
            <div className="flex justify-between pb-3.5 text-[1rem] font-extrabold">
              <span>Total:</span>
              <span>{formatMoney(total)}</span>
            </div>
          </div>
        ) : (
          <div className="cartao-suave mx-5 flex items-center justify-between rounded-2xl px-4.5 py-3.5 text-[0.9rem]">
            <span className="text-ink-soft">
              {itens.reduce((n, i) => n + i.quantidade, 0)} {itens.reduce((n, i) => n + i.quantidade, 0) === 1 ? "item" : "itens"}
            </span>
            <span className="font-extrabold">{formatMoney(total)}</span>
          </div>
        )}

        {etapa === "pagamento" && (
          <>
            <h2 className="mt-7 mb-4.5 text-center font-display text-[1.1rem] font-bold">Métodos de pagamento</h2>
            <div className="mx-5 flex flex-col gap-3">
              {metodos.map((m) => (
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
                      : "cartao-suave",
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
              <div className="cartao-suave mx-5 mt-4 flex flex-col gap-3 rounded-2xl p-4">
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
                          {n}x de {formatMoney(total / n)}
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

      <BottomActionBar>
        {etapa === "resumo" ? (
          <button
            type="button"
            onClick={irParaPagamento}
            disabled={itens.length === 0 || verificandoLogin}
            className="flex-1 rounded-full bg-orange py-3.5 text-[0.98rem] font-extrabold text-white shadow-[0_10px_22px_-6px_rgba(217,105,14,.55)] disabled:opacity-50 disabled:shadow-none"
          >
            {itens.length === 0
              ? "Carrinho vazio"
              : verificandoLogin
                ? "Verificando..."
                : `Continuar para pagamento — ${formatMoney(total)}`}
          </button>
        ) : (
          <button
            type="button"
            onClick={confirmar}
            disabled={itens.length === 0 || enviando}
            className="flex-1 rounded-full bg-orange py-3.5 text-[0.98rem] font-extrabold text-white shadow-[0_10px_22px_-6px_rgba(217,105,14,.55)] disabled:opacity-50 disabled:shadow-none"
          >
            {enviando ? "Confirmando..." : `Finalizar pedido — ${formatMoney(total)}`}
          </button>
        )}
      </BottomActionBar>
    </PhoneShell>
  );
}

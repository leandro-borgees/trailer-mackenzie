"use client";

import { anuncioDoAparelho } from "@/lib/ads/atribuicao";
import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { initMercadoPago, type Payment } from "@mercadopago/sdk-react";
import { LojaShell } from "@/components/ui/LojaShell";
import { BottomNav } from "@/components/ui/BottomNav";
import { Topo } from "@/components/cliente/Topo";
import { LinhaItem, chaveDaLinha } from "@/components/cliente/LinhaItem";
import { botaoPrincipal, botaoSecundario, cartao } from "@/components/cliente/botoes";
import { IconCart, IconUser } from "@/components/icons";
import { esquecerPixPendente, guardarPixPendente, lerPixPendentes } from "@/lib/cart/pix-pendente";
import { reconciliarCarrinho } from "@/lib/cart/reconciliar";
import { useCarrinhoPago } from "@/components/cliente/useCarrinhoPago";
import { chaveDoItem, precoUnitarioItem, useCarrinho } from "@/lib/cart/cart-context";
import { usePedidos } from "@/lib/pedidos/pedidos-store";
import { useLoja } from "@/lib/loja/loja-context";
import { modoDemo } from "@/lib/mock/demo/modo";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/toast/toast-context";
import { formatMoney } from "@/lib/format";
import { descontoDoCupom, type Cupom } from "@/lib/fidelidade/calculo";
import { cn } from "@/lib/cn";
import type { MetodoPagamento } from "@/lib/pagamento/tipos";
import { BrickPagamento, type ClienteMercadoPago } from "./BrickPagamento";
import { LoadingDots } from "@/components/ui/LoadingDots";
import { EntregaSelecao, SELECAO_RETIRADA, type SelecaoEntrega } from "./EntregaSelecao";
import { Sugestoes } from "./Sugestoes";
import { Agendamento } from "./Agendamento";
import type { ConfigAgenda } from "@/lib/agendamento/horarios";
import { rastrear } from "@/lib/pixel";
import { CampoCupom } from "./CampoCupom";
import { Folha } from "@/components/app/Folha";
import { DadosConvidado, type Convidado } from "./DadosConvidado";
import { IconePagamento } from "@/components/cliente/IconePagamento";
import { ehFormaNaEntrega, FORMAS_NA_ENTREGA, totalComDescontoNaEntrega, type ConfigNaEntrega, type FormaNaEntrega } from "@/lib/pagamento/na-entrega";
import { aceitaPedidoSemConta } from "@/lib/auth/convidado";

// ação principal no padrão v2 (degradê, cantos de 11px); os botões compartilhados do cliente seguem intactos
/** Queda de rede ou resposta que não é JSON chegam em inglês do navegador. E, sem resposta,
 * não dá pra saber se o pedido foi criado: manda conferir antes de pagar de novo. */
function mensagemDeFalha(e: unknown, padrao: string) {
  if (e instanceof TypeError || e instanceof SyntaxError) {
    return "A conexão falhou e não deu pra saber se o pedido foi enviado. Veja em Pedidos antes de tentar de novo.";
  }
  return e instanceof Error ? e.message : padrao;
}

const botaoPagar = cn(botaoPrincipal, "w-full rounded-(--mv-raio)");
/** Botão mostarda dentro da barra do total. */
const botaoBarra =
  "flex min-h-12 min-w-0 flex-1 items-center justify-center rounded-full bg-mostarda px-4 text-center text-[0.95rem] leading-tight font-extrabold text-navy active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-bege disabled:text-ink-soft aria-busy:opacity-80";
const painel = cn(cartao, "shadow-(--mv-sombra)");

interface PixEmAndamento {
  pedidoId: string;
  qrCodeTexto: string;
  qrCodeImagemUrl: string | null;
  /** o valor cobrado, como o servidor informou */
  total: number;
}

interface PagamentoClientProps {
  lojaId: string;
  lojaSlug: string;
  mercadoPagoPublicKey: string | null;
  // presente só quando a loja oferece entrega
  entrega: { pedidoMinimo: number; acrescimoMin: number } | null;
  aberta: boolean;
  /** null = a loja não aceita pedido agendado */
  agenda?: ConfigAgenda | null;
  enderecoRetirada: string | null;
  tempoPreparo: number;
  /** a loja cobra pelo site (Mercado Pago) */
  online: boolean;
  naEntrega: ConfigNaEntrega;
}

export function PagamentoClient({ lojaId, lojaSlug, mercadoPagoPublicKey, entrega, aberta, enderecoRetirada, tempoPreparo, online, naEntrega, agenda = null }: PagamentoClientProps) {
  const [marcado, setMarcado] = useState("");
  // loja fechada só aceita pedido com horário marcado
  const podePedir = aberta || !!marcado;
  const router = useRouter();
  const { href } = useLoja();
  const { itens, total, quantidadeTotal, limpar, carregado, substituir } = useCarrinho();
  const aplicarPago = useCarrinhoPago();
  const { criarPedido } = usePedidos();
  const { mostrarToast } = useToast();

  const [etapa, setEtapa] = useState<"resumo" | "pagamento">("resumo");
  // retirada ou entrega (com a taxa já calculada pelo servidor); a cobrança usa totalFinal
  const [selecao, setSelecao] = useState<SelecaoEntrega>(SELECAO_RETIRADA);
  const [cupomFidelidade, setCupom] = useState<Cupom | null>(null);
  // o código digitado toma o lugar do cupom de fidelidade: é um cupom por pedido
  const [cupomCodigo, setCupomCodigo] = useState<Cupom | null>(null);
  // saldo de cashback: usar ele toma o lugar do cupom (um desconto por pedido)
  const [saldo, setSaldo] = useState(0);
  const [usarSaldo, setUsarSaldo] = useState(false);
  const cupom: Cupom | null = usarSaldo && saldo > 0 ? { id: "cashback", tipo: "cashback", valor: saldo, minimo: 0, expira_em: "2099-01-01" } : (cupomCodigo ?? cupomFidelidade);
  // o banco disse um desconto diferente: vale o dele, enquanto o carrinho não mudar
  const [corrigido, setCorrigido] = useState<{ chave: string; desconto: number } | null>(null);
  const chaveTotal = `${total}|${selecao.taxa}|${cupom?.id ?? ""}`;
  useEffect(() => {
    if (modoDemo) {
      // demonstração: um cupom fictício para ver o checkout
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCupom({ id: "demo", valor: 25, minimo: 30, expira_em: "2099-01-01" });
      return;
    }
    if (!isSupabaseConfigured) return;
    // sem login ou sem a função no banco, fica sem cupom
    createClient()
      .rpc("cupom_disponivel", { p_loja_id: lojaId })
      .then(({ data }) => setCupom(data ? { ...(data as Cupom), valor: Number((data as Cupom).valor), minimo: Number((data as Cupom).minimo) } : null));
  }, [lojaId]);
  useEffect(() => {
    if (!isSupabaseConfigured) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- demonstração: saldo fictício
      setSaldo(6.5);
      return;
    }
    createClient()
      .rpc("cashback_saldo", { p_loja_id: lojaId })
      .then(({ data }) => setSaldo(Number(data) || 0));
  }, [lojaId]);
  const calculado = cupom
    ? descontoDoCupom(
        cupom,
        // promoção é do produto (vale para todos os tamanhos)
        itens.map((i) => ({ preco: precoUnitarioItem(i), emPromocao: (i.produto.desconto_percentual ?? 0) > 0 || i.produto.preco_original != null, quantidade: i.quantidade, produtoId: i.produto.id, precoBrinde: Math.min(i.tamanho?.preco ?? i.produto.preco, ...(i.produto.tamanhos ?? []).map((t) => t.preco)) })),
        total + selecao.taxa,
        selecao.taxa,
      )
    : 0;
  const desconto = corrigido?.chave === chaveTotal ? corrigido.desconto : calculado;
  const totalFinal = Math.round((total + selecao.taxa - desconto) * 100) / 100;
  // a loja mudou o frete com o checkout aberto: o cliente confirma o novo total antes de qualquer cobrança
  const [taxaNova, setTaxaNova] = useState<number | null>(null);
  const [versaoCotacao, setVersaoCotacao] = useState(0);
  const [verificandoLogin, setVerificandoLogin] = useState(false);
  const [avisoLoginVisivel, setAvisoLoginVisivel] = useState(false);
  const [pedirDados, setPedirDados] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [obs, setObs] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [pix, setPix] = useState<PixEmAndamento | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [confirmarLimpar, setConfirmarLimpar] = useState(false);
  const [metodo, setMetodo] = useState<"pix" | "cartao" | FormaNaEntrega>("pix");
  const [trocoPara, setTrocoPara] = useState("");
  // o formulário do cartão só é criado quando pedido, e depois só fica escondido
  const [cartaoAberto, setCartaoAberto] = useState(false);
  // undefined = ainda buscando; o formulário só monta depois (ver BrickPagamento)
  const [clienteMercadoPago, setClienteMercadoPago] = useState<ClienteMercadoPago | null | undefined>(
    isSupabaseConfigured ? undefined : null,
  );
  const buscandoCliente = clienteMercadoPago === undefined;

  // preço, tamanho e disponibilidade de agora: o carrinho salvo pode ser antigo
  const [avisos, setAvisos] = useState<string[]>([]);
  const itensRef = useRef(itens);
  useEffect(() => {
    itensRef.current = itens;
  });
  const conferirCarrinho = useCallback(async () => {
    if (!isSupabaseConfigured || itensRef.current.length === 0) return false;
    try {
      const resposta = await fetch(`/api/carrinho/produtos?lojaId=${lojaId}`, { cache: "no-store" });
      if (!resposta.ok) return false;
      const { produtos } = await resposta.json();
      const r = reconciliarCarrinho(itensRef.current, produtos);
      substituir(r.itens);
      if (r.avisos.length) setAvisos(r.avisos);
      return r.avisos.length > 0;
    } catch {
      // sem rede: o servidor confere o total antes de cobrar
      return false;
    }
  }, [lojaId, substituir]);
  useEffect(() => {
    if (carregado) void conferirCarrinho();
  }, [carregado, conferirCarrinho]);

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
  }, [etapa, cartaoAberto, mercadoPagoPublicKey, buscandoCliente]);
  // o aviso de demora é só do cartão; trocar pra Pix e voltar não zera o "já carregou"
  useEffect(() => {
    if (!(etapa === "pagamento" && metodo === "cartao" && cartaoAberto && mercadoPagoPublicKey && !buscandoCliente)) return;
    const timer = setTimeout(() => {
      if (!brickProntoRef.current) {
        setErro("O pagamento está demorando pra carregar. Recarregue a página e tente de novo.");
      }
    }, 8000);
    return () => clearTimeout(timer);
  }, [etapa, metodo, cartaoAberto, mercadoPagoPublicKey, buscandoCliente]);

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
              aplicarPago(payload.new as Parameters<typeof aplicarPago>[0]);
              router.push(href(`/pedido/${pix.pedidoId}?novo=1`), { transitionTypes: ["mv-frente"] });
            }
          },
        )
        .subscribe();
    });

    return () => {
      desmontado = true;
      if (canal) supabase.removeChannel(canal);
    };
  }, [pix, router, aplicarPago, href]);

  // navegar (browsing) é livre pro visitante; só a partir daqui — quando ele
  // decide seguir pro pagamento — é que exigimos login. Mostra um aviso
  // antes de sair da tela (em vez de redirecionar direto), pra não pegar o
  // cliente de surpresa. `next` leva o login de volta pra cá, sem perder o
  // carrinho (que já está salvo no localStorage).
  async function irParaPagamento() {
    if (itens.length === 0) return;
    if (!selecao.pronta || !podePedir) return;
    setErro(null);
    setCartaoAberto(false);
    setMetodo(online ? "pix" : naEntrega.formas[0]);
    if (modoDemo) {
      setPedirDados(true);
      return;
    }
    if (!isSupabaseConfigured) {
      abrirPagamento();
      return;
    }
    setVerificandoLogin(true);
    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        // sem conta, quando o projeto aceita; senão, o login de sempre
        if (await aceitaPedidoSemConta()) setPedirDados(true);
        else setAvisoLoginVisivel(true);
        return;
      }
      // mudou alguma coisa: fica no resumo para o cliente ver o novo total
      if (await conferirCarrinho()) return;
      setAvisos([]);
      abrirPagamento();
    } finally {
      setVerificandoLogin(false);
    }
  }

  // a sessão anônima só nasce aqui, quando a pessoa confirma os dados
  async function continuarSemConta(d: Convidado) {
    if (!modoDemo) {
      const { error } = await createClient().auth.signInAnonymously({
        options: { data: { nome: d.nome, sobrenome: d.sobrenome, celular: d.celular, email_contato: d.email } },
      });
      if (error) {
        console.error("pedido sem conta:", error.message);
        return "Não deu pra continuar sem conta agora. Entre na sua conta ou tente de novo.";
      }
      if (await conferirCarrinho()) {
        setPedirDados(false);
        return null;
      }
    }
    setPedirDados(false);
    setAvisos([]);
    abrirPagamento();
    return null;
  }

  // "Continuar" e "Gerar Pix" ficam no mesmo lugar: o segundo toque de um toque duplo não pode gerar o Pix
  const abriuEm = useRef(0);

  // a etapa de pagamento entra no histórico: o "voltar" do navegador volta ao resumo
  function abrirPagamento() {
    abriuEm.current = Date.now();
    window.history.pushState(null, "");
    setEtapa("pagamento");
    rastrear("InitiateCheckout", { value: total, currency: "BRL" });
  }
  useEffect(() => {
    const voltou = () => {
      setEtapa("resumo");
      setPix(null);
    };
    window.addEventListener("popstate", voltou);
    return () => window.removeEventListener("popstate", voltou);
  }, []);

  function esvaziarCarrinho() {
    limpar();
    setConfirmarLimpar(false);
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
    metodo: MetodoPagamento | FormaNaEntrega;
    troco?: number;
    cpf: string;
    cartao?: { criptografado: string; parcelas: number; bandeira?: string; salvo?: boolean };
  }) {
    // demonstração: a espera do Pix com um código que não é pagável
    if (modoDemo && payload.metodo === "pix") {
      setPix({ pedidoId: "a9999999", qrCodeTexto: "DEMONSTRACAO-CODIGO-PIX-NAO-PAGAVEL", qrCodeImagemUrl: "", total: totalFinal });
      return;
    }
    if (modoDemo && ehFormaNaEntrega(payload.metodo)) {
      limpar();
      router.push(href("/pedido/a9999999?novo=1"), { transitionTypes: ["mv-frente"] });
      return;
    }
    if (!isSupabaseConfigured) {
      const pedido = criarPedido(itens);
      limpar();
      router.push(href(`/pedido/${pedido.id}?novo=1`), { transitionTypes: ["mv-frente"] });
      return;
    }

    const pedidoBase = {
      lojaId,
      itens: itens.map((i) => ({
        produto_id: i.produto.id,
        tamanho_id: i.tamanho?.id ?? null,
        quantidade: i.quantidade,
        observacoes: i.observacoes,
        opcoes: (i.opcoes ?? []).map((o) => ({ opcao_id: o.id, quantidade: o.quantidade })),
      })),
      entrega: selecao.modo === "entrega" && selecao.payload ? { ...selecao.payload, taxaVista: selecao.taxa } : undefined,
      observacao: obs.trim() || undefined,
      totalVisto: totalFinal,
      agendadoPara: marcado || undefined,
    };
    const assinatura = JSON.stringify(pedidoBase);

    // o mesmo carrinho já tem um Pix esperando: mostra aquele pedido (ou cancela, se agora for no cartão)
    const anterior = lerPixPendentes(lojaId).find((x) => x.assinatura === assinatura);
    if (anterior) {
      const acao = payload.metodo === "pix" ? "pix" : "cancelar";
      const r = await fetch("/api/pagamento/pedido", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pedidoId: anterior.id, acao }) });
      const d = await r.json();
      if (r.ok && d.estado === "pix") {
        setPix({ pedidoId: anterior.id, qrCodeTexto: d.qrCodeTexto, qrCodeImagemUrl: d.qrCodeImagemUrl, total: d.total });
        return;
      }
      if (r.ok && (d.estado === "pago" || d.estado === "confirmando")) {
        if (d.estado === "pago") aplicarPago({ id: anterior.id, status: "em_preparo" });
        router.push(href(`/pedido/${anterior.id}`), { transitionTypes: ["mv-frente"] });
        return;
      }
      if (!r.ok && !d.refazer && r.status !== 404) throw new Error(d.error ?? "Não deu pra conferir o Pix anterior. Nada foi cobrado. Tente de novo.");
      // pedido com cupom ou antigo demais: cancela antes de abrir outro
      if (!r.ok && d.refazer) {
        const c = await fetch("/api/pagamento/pedido", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pedidoId: anterior.id, acao: "cancelar" }) });
        if (!c.ok) throw new Error((await c.json()).error ?? "Não deu pra cancelar o pedido anterior. Tente de novo.");
      }
      // cancelado ou apagado: segue com um pedido novo
      esquecerPixPendente(lojaId, anterior.id);
    }

    const resposta = await fetch("/api/pagamento/criar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...pedidoBase,
        anuncio: anuncioDoAparelho(lojaId),
        metodo: payload.metodo,
        troco: payload.troco,
        cpf: payload.cpf,
        cartao: payload.cartao,
        cupom: cupom && desconto > 0 ? { id: cupom.id, codigo: cupom.codigo, desconto } : undefined,
      }),
    });
    const dados = await resposta.json();

    if (resposta.status === 409 && dados.codigo === "entrega_regra_mudou") {
      setTaxaNova(Number(dados.taxa));
    }
    if (resposta.status === 409 && dados.codigo === "cupom_mudou") setCorrigido({ chave: chaveTotal, desconto: Number(dados.desconto) });
    if (resposta.status === 409 && dados.codigo === "preco_mudou") {
      await conferirCarrinho();
      window.history.back();
      setAvisos((a) => (a.length ? a : [dados.error]));
    }
    if (!resposta.ok) {
      throw new Error(dados.error ?? "Não deu pra confirmar o pagamento agora. Tente de novo.");
    }
    if (dados.resultado.tipo === "pix") {
      const cobrados: Record<string, number> = {};
      for (const i of itens) cobrados[chaveDoItem(i)] = (cobrados[chaveDoItem(i)] ?? 0) + i.quantidade;
      guardarPixPendente(lojaId, { id: dados.pedidoId, itens: cobrados, assinatura });
      setPix({
        pedidoId: dados.pedidoId,
        qrCodeTexto: dados.resultado.qrCodeTexto,
        qrCodeImagemUrl: dados.resultado.qrCodeImagemUrl,
        total: dados.total,
      });
      return;
    }
    if (dados.resultado.tipo === "na_entrega") {
      limpar();
      router.push(href(`/pedido/${dados.pedidoId}?novo=1`), { transitionTypes: ["mv-frente"] });
      return;
    }
    if (dados.resultado.status === "recusado") {
      throw new Error(dados.resultado.mensagem ?? "Pagamento recusado. Tente outro cartão.");
    }

    limpar();
    router.push(href(`/pedido/${dados.pedidoId}?novo=1`), { transitionTypes: ["mv-frente"] });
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
      const mensagem = mensagemDeFalha(e, "Não deu pra confirmar o pagamento agora. Tente de novo.");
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
    if (Date.now() - abriuEm.current < 700) return;
    setErro(null);
    setEnviando(true);
    try {
      await enviarPedido({ metodo: "pix", cpf: "" });
    } catch (e) {
      setErro(mensagemDeFalha(e, "Não deu pra gerar o Pix agora. Tente de novo."));
    } finally {
      setEnviando(false);
    }
  }

  const formaNaEntrega = ehFormaNaEntrega(metodo) ? metodo : null;
  const quando = selecao.modo === "entrega" ? "na entrega" : "na retirada";
  const troco = trocoPara.trim() ? Number(trocoPara.replace(",", ".")) : null;
  const totalComDesconto = totalComDescontoNaEntrega(totalFinal, formaNaEntrega, naEntrega.descontos);
  const trocoInvalido = formaNaEntrega === "dinheiro" && troco !== null && !(troco >= totalComDesconto);
  const acimaDoMaximo = naEntrega.valorMax !== null && totalFinal > naEntrega.valorMax;

  async function pedirNaEntrega() {
    if (!formaNaEntrega || Date.now() - abriuEm.current < 700) return;
    setErro(null);
    setEnviando(true);
    try {
      await enviarPedido({ metodo: formaNaEntrega, cpf: "", troco: formaNaEntrega === "dinheiro" && troco !== null ? troco : undefined });
    } catch (e) {
      setErro(mensagemDeFalha(e, "Não deu pra enviar o pedido agora. Tente de novo."));
    } finally {
      setEnviando(false);
    }
  }

  if (pix) {
    return (
      <LojaShell>
        <div className="mx-auto max-w-[480px] px-4 pt-6 pb-10 lg:max-w-[880px] lg:px-6">
          <h1 className="flex items-center gap-2.5 font-display text-[1.6rem] leading-tight">
            <IconePagamento forma="pix" className="h-11 w-20 border border-line px-1.5" />
            Pagamento via Pix
          </h1>

          <section aria-labelledby="pix-titulo" className={cn(painel, "mt-4 p-4 lg:p-5")}>
            <h2 id="pix-titulo" className="font-display text-[1.1rem]">Copie o código Pix</h2>
            <div className="mv-cascata mt-4 lg:grid lg:grid-cols-[256px_minmax(0,1fr)] lg:items-start lg:gap-8">
              <div className="mx-auto flex h-64 w-64 items-center justify-center rounded-mv border border-line bg-card p-3">
                {pix.qrCodeImagemUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- vem como data URL do gateway, não é asset local.
                  <img src={pix.qrCodeImagemUrl} alt="QR code do Pix" className="h-full w-full object-contain" />
                ) : (
                  <span className="text-sm text-ink-soft">Gerando QR code...</span>
                )}
              </div>
              <div className="mt-4 lg:mt-0">
                <p className="mb-1.5 text-[0.85rem] font-bold">Pix copia e cola</p>
                <p className="rounded-mv border border-line bg-coluna px-3 py-2.5 text-[0.75rem] break-all text-ink-soft select-all">{pix.qrCodeTexto}</p>
                <button type="button" onClick={copiarCodigoPix} className={cn(botaoPagar, "mt-3")}>
                  {copiado ? "Código copiado" : "Copiar código Pix"}
                </button>
                <p className="mt-4 flex justify-between border-t border-line pt-3 text-[1.1rem] font-extrabold">
                  <span>Total a pagar</span>
                  <span className="tabular-nums">{formatMoney(pix.total)}</span>
                </p>
                <p className="mt-2 flex items-center justify-between gap-3 text-[0.9rem]">
                  <span>Status</span>
                  <span role="status" className="inline-flex items-center gap-2 rounded-full bg-sit-pendente-suave px-3 py-1.5 text-[0.8rem] font-extrabold text-sit-pendente">
                    <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-sit-pendente motion-reduce:animate-none" />
                    Aguardando pagamento
                  </span>
                </p>
              </div>
            </div>
          </section>

          <Link href={href(`/pedido/${pix.pedidoId}`)} className={cn(botaoSecundario, "mt-4 w-full rounded-(--mv-raio)")}>
            Já paguei, ver meu pedido
          </Link>
        </div>
      </LojaShell>
    );
  }

  const vazio = itens.length === 0;
  const resumo = etapa === "resumo";
  const opcaoMetodo = (ativo: boolean) =>
    cn("flex min-h-16 min-w-0 items-center gap-2 rounded-mv border bg-card px-2.5 py-2.5 text-left", ativo ? "border-acao ring-1 ring-acao" : "border-line");

  const totais = (
    <div className={cn(painel, "p-4")}>
      {!resumo && (
        <>
          <h2 className="font-display text-[1.1rem]">Resumo do pedido</h2>
          <ul className="my-3 divide-y divide-line border-b border-line">
            {itens.map((i) => (
              <li key={chaveDaLinha(i)} className="flex items-center gap-3 py-2.5 text-[0.88rem]">
                {i.produto.imagem_url && (
                  // eslint-disable-next-line @next/next/no-img-element -- foto do catálogo da loja
                  <img src={i.produto.imagem_url} alt="" className="h-10 w-10 flex-none rounded-lg object-cover" />
                )}
                <span className="min-w-0 flex-1">
                  {i.quantidade}× {i.produto.nome}
                  {i.tamanho ? ` (${i.tamanho.nome})` : ""}
                </span>
                <span className="flex-none tabular-nums">{formatMoney(precoUnitarioItem(i) * i.quantidade)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="flex justify-between border-b border-line py-2.5 text-[0.95rem]">
        <span className="font-extrabold">Subtotal</span>
        <span className="tabular-nums">{formatMoney(total)}</span>
      </p>
      {selecao.modo === "entrega" && (
        <p className="flex justify-between border-b border-line py-2.5 text-[0.95rem]">
          <span className="font-extrabold">Entrega{selecao.distanciaKm != null ? ` (${selecao.distanciaKm.toFixed(1).replace(".", ",")} km)` : ""}</span>
          <span className="tabular-nums">{selecao.pronta || selecao.distanciaKm != null ? formatMoney(selecao.taxa) : "a calcular"}</span>
        </p>
      )}
      {desconto > 0 && (
        <p className="flex justify-between py-2.5 text-[0.95rem] font-extrabold text-sit-pronto">
          <span>{cupom?.tipo === "cashback" ? "Seu cashback" : cupom?.codigo ? `Cupom ${cupom.codigo}` : "Seu cupom"}</span>
          <span>-{formatMoney(desconto)}</span>
        </p>
      )}
      {cupom && desconto === 0 && (
        <p className="pb-2 text-[0.82rem] text-ink-soft">
          {cupom.tipo === "frete" && selecao.taxa === 0
            ? `O cupom ${cupom.codigo} vale só para entrega.`
            : cupom.tipo === "brinde" && !itens.some((i) => i.produto.id === cupom.produtoId)
              ? `Coloque ${cupom.produto} no carrinho para usar o cupom ${cupom.codigo}.`
              : `${cupom.codigo ? `O cupom ${cupom.codigo}` : `Seu cupom de ${formatMoney(cupom.valor)}`} vale a partir de ${formatMoney(cupom.minimo)}${cupom.tipo === "frete" ? "" : " em itens fora de promoção"}.`}
        </p>
      )}
      {resumo && (
        <label className="mb-3 block text-[0.9rem] font-extrabold">
          Observação do pedido
          <textarea
            value={obs}
            onChange={(e) => setObs(e.target.value)}
            maxLength={300}
            rows={2}
            placeholder="Ex.: sem talheres, me avise ao ficar pronto (opcional)"
            className="mt-1.5 block w-full resize-y rounded-mv border border-line bg-card px-3 py-2.5 text-[0.95rem] font-normal"
          />
        </label>
      )}
      {resumo && saldo > 0 && (
        <label className="flex min-h-11 items-center gap-2.5 text-[0.9rem] font-extrabold">
          <input type="checkbox" className="size-5 accent-(--mv-acao)" checked={usarSaldo} onChange={(e) => setUsarSaldo(e.target.checked)} />
          Usar meu cashback ({formatMoney(saldo)})
        </label>
      )}
      {resumo && !usarSaldo && <CampoCupom lojaId={lojaId} aplicado={cupomCodigo} onChange={setCupomCodigo} />}
      <p className="flex items-center justify-between pt-3 text-[1.3rem] font-extrabold">
        <span>Total</span>
        <span key={totalFinal} className="mv-troca">{formatMoney(totalFinal)}</span>
      </p>
      {!resumo && (
        <p className="mt-1 text-[0.82rem] text-ink-soft">
          {quantidadeTotal} {quantidadeTotal === 1 ? "item" : "itens"}, {selecao.modo === "entrega" ? "entrega" : "retirada no local"}
        </p>
      )}
    </div>
  );

  return (
    <LojaShell>
      <div className={cn("mx-auto max-w-[640px]", vazio ? "pb-24" : "pb-28 lg:max-w-[1040px] lg:pb-10")}>
        <Topo
          titulo={resumo ? "Finalizar pedido" : "Pagamento"}
          voltar={resumo ? href("/cardapio") : () => window.history.back()}
          acao={
            resumo && !vazio ? (
              <button type="button" onClick={() => setConfirmarLimpar(true)} className="min-h-11 px-2 text-[0.9rem] font-extrabold text-sit-erro">
                Limpar
              </button>
            ) : undefined
          }
        />


        {avisos.length > 0 && (
          <div role="alert" className="mx-4 mb-3 rounded-mv bg-sit-pendente-suave px-4 py-3 text-[0.9rem] font-bold text-sit-pendente lg:mx-6">
            {avisos.map((a) => (
              <p key={a}>{a}</p>
            ))}
          </div>
        )}

        {confirmarLimpar && !vazio && (
          <div role="alertdialog" aria-label="Esvaziar carrinho" className={cn(cartao, "mx-4 mb-3 flex flex-wrap items-center gap-2 p-3 lg:mx-6")}>
            <span className="w-full text-[0.9rem] font-bold">Remover todos os itens?</span>
            <button type="button" onClick={() => setConfirmarLimpar(false)} className={cn(botaoSecundario, "min-h-11 px-4")}>
              Manter
            </button>
            <button type="button" onClick={esvaziarCarrinho} className="min-h-11 rounded-lg bg-sit-erro px-4 text-[0.95rem] font-extrabold text-white">
              Esvaziar
            </button>
          </div>
        )}

        {vazio && (
          <div className={cn(cartao, "mx-4 flex flex-col items-center px-6 py-10 text-center")}>
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-bege">
              <IconCart className="h-7 w-7" />
            </span>
            <p className="mt-4 font-display text-[1.2rem]">Seu carrinho está vazio</p>
            <Link href={href("/cardapio")} transitionTypes={["mv-tras"]} className={cn(botaoPrincipal, "mt-5")}>
              Ver cardápio
            </Link>
          </div>
        )}

        <div className={cn("flex flex-col gap-3 px-4 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-5 lg:gap-y-3 lg:px-6", vazio && "!hidden")}>
          {resumo && !vazio && (
              <section aria-label="Resumo do pedido" className={cn(painel, "px-4 lg:col-start-2 lg:row-start-1")}>
                <h2 className="pt-4 font-display text-[1.1rem]">Resumo do pedido</h2>
                <ul className="divide-y divide-line">
                  {itens.map((i) => (
                    <LinhaItem key={chaveDaLinha(i)} item={i} />
                  ))}
                </ul>
                <Link href={href("/cardapio")} transitionTypes={["mv-tras"]} className="flex min-h-12 items-center border-t border-line text-[0.9rem] font-extrabold text-acao no-underline">
                  + Adicionar mais itens
                </Link>
                {resumo && <Sugestoes lojaId={lojaId} />}
              </section>
          )}

          <div className="flex min-w-0 flex-col gap-3 lg:col-start-1 lg:row-span-2 lg:row-start-1">

            {!vazio && resumo && agenda && <Agendamento agenda={agenda} aberta={aberta} valor={marcado} onChange={setMarcado} />}

            {/* fica montado também no pagamento: se o frete mudar, é ele que cota de novo */}
            {!vazio && entrega && (
              <EntregaSelecao
                className={cn("shadow-(--mv-sombra)", !resumo && "hidden")}
                lojaSlug={lojaSlug}
                subtotal={total}
                pedidoMinimo={entrega.pedidoMinimo}
                acrescimoMin={entrega.acrescimoMin}
                onChange={setSelecao}
                versao={versaoCotacao}
                retirada={enderecoRetirada}
              />
            )}
            {resumo && !entrega && (
              <div className={cn(painel, "p-4")}>
                <h2 className="font-display text-[1.1rem]">Retirada no local</h2>
                <p className="mt-1 text-[0.85rem] text-ink-soft">
                  {enderecoRetirada ? `${enderecoRetirada}. ` : ""}Pronto em cerca de {tempoPreparo} min.
                </p>
              </div>
            )}

            {!resumo && (
              <div className={cn(painel, "p-4")}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-[1.1rem]">Forma de pagamento</h2>
                </div>
                <div role="radiogroup" aria-label="Forma de pagamento">
                  {[
                    { titulo: "Pagar agora", opcoes: online ? ([{ id: "pix", titulo: "Pix" }, { id: "cartao", titulo: "Crédito" }] as const) : [] },
                    { titulo: `Pagar ${quando}`, opcoes: FORMAS_NA_ENTREGA.filter((f) => naEntrega.formas.includes(f.id)) },
                  ]
                    .filter((g) => g.opcoes.length > 0)
                    .map((g) => (
                      <div key={g.titulo} className="mt-3 first:mt-0">
                        {naEntrega.formas.length > 0 && <p className="mb-2 text-[0.85rem] font-extrabold text-ink-soft">{g.titulo}</p>}
                        <div className="grid grid-cols-2 gap-2">
                          {g.opcoes.map((o) => (
                            <button
                              key={o.id}
                              type="button"
                              role="radio"
                              aria-checked={metodo === o.id}
                              onClick={() => {
                                setMetodo(o.id);
                                setErro(null);
                                if (o.id === "cartao") setCartaoAberto(true);
                              }}
                              className={opcaoMetodo(metodo === o.id)}
                            >
                              <IconePagamento forma={o.id} />
                              <span className="min-w-0">
                                <span className="block text-[0.95rem] font-extrabold">{o.titulo}</span>
                                {ehFormaNaEntrega(o.id) && !!naEntrega.descontos[o.id] && (
                                  <span className="block text-[0.78rem] font-bold text-sit-pronto">{naEntrega.descontos[o.id]}% de desconto</span>
                                )}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                </div>

                {formaNaEntrega && (
                  <div className="mt-3 rounded-mv border border-line bg-coluna px-3.5 py-3">
                    {formaNaEntrega === "dinheiro" && (
                      <label className="mb-2 block text-[0.85rem] font-bold">
                        Troco para quanto? <span className="font-normal text-ink-soft">(deixe vazio se não precisar)</span>
                        <input
                          value={trocoPara}
                          onChange={(e) => setTrocoPara(e.target.value.replace(/[^\d,.]/g, ""))}
                          inputMode="decimal"
                          placeholder="Ex.: 100"
                          aria-invalid={trocoInvalido}
                          className="mt-1 block min-h-11 w-full rounded-lg border border-campo bg-card px-3 text-[1rem]"
                        />
                      </label>
                    )}
                    {trocoInvalido && <p className="mb-2 text-[0.82rem] font-bold text-sit-erro">O valor precisa ser maior que o total.</p>}
                    {totalComDesconto < totalFinal && (
                      <p className="mb-2 text-[0.85rem] font-extrabold text-sit-pronto">Você paga {formatMoney(totalComDesconto)} (em vez de {formatMoney(totalFinal)}).</p>
                    )}
                    <p className="text-[0.82rem] text-ink-soft">
                      {acimaDoMaximo
                        ? `Pagamento ${quando} só até ${formatMoney(naEntrega.valorMax!)}. Pague agora pelo TeiFood.`
                        : naEntrega.aceite
                          ? "A loja precisa aceitar o pedido antes de começar o preparo."
                          : `Você paga ${quando}. O pedido já vai para a cozinha.`}
                    </p>
                  </div>
                )}

                {erro && (
                  <p role="alert" className="mt-3 rounded-mv bg-sit-erro-suave px-3 py-2.5 text-[0.85rem] font-bold text-sit-erro">
                    {erro}
                  </p>
                )}

                {cartaoAberto && (
                  <div className={cn("mt-3", metodo !== "cartao" && "hidden")}>
                    {!mercadoPagoPublicKey ? (
                      <p className={cn(cartao, "px-4 py-8 text-center text-sm text-ink-soft")}>
                        Pagamento com cartão ainda não está configurado nesta loja. Use o Pix.
                      </p>
                    ) : buscandoCliente || !selecao.pronta ? (
                      <div className="flex justify-center py-8"><LoadingDots /></div>
                    ) : (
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
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {!vazio && (
            <div className={cn("flex flex-col gap-3 lg:sticky lg:top-20 lg:col-start-2", resumo ? "lg:row-start-2" : "lg:row-start-1")}>
              {totais}
              {(resumo || metodo !== "cartao") && (
                <div className="fixed inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))] z-20 flex items-center gap-3 rounded-full border border-line bg-card p-2 pl-5 text-dark shadow-lg lg:static">
                  <span className="flex-none text-[1.05rem] font-extrabold tabular-nums">{formatMoney(!resumo && formaNaEntrega ? totalComDesconto : totalFinal)}</span>
                  {resumo ? (
                    <button
                      type="button"
                      onClick={irParaPagamento}
                      disabled={verificandoLogin || !selecao.pronta || !podePedir}
                      className={botaoBarra}
                    >
                      {!podePedir
                        ? agenda ? "Escolha o horário" : "Loja fechada agora"
                        : verificandoLogin
                          ? "Verificando..."
                          : !selecao.pronta
                            ? (selecao.motivo ?? "Complete o endereço de entrega")
                            : "Continuar"}
                    </button>
                  ) : formaNaEntrega ? (
                    <button type="button" onClick={pedirNaEntrega} aria-busy={enviando} disabled={enviando || !selecao.pronta || !podePedir || trocoInvalido || acimaDoMaximo} className={botaoBarra}>
                      {enviando ? "Enviando..." : "Fazer pedido"}
                    </button>
                  ) : (
                    <button type="button" onClick={pagarPixMercadoPago} aria-busy={enviando} disabled={enviando || !selecao.pronta || !podePedir} className={botaoBarra}>
                      {enviando ? "Gerando Pix..." : "Gerar Pix"}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {vazio && <BottomNav />}

      <Folha aberta={taxaNova !== null}>
          <div role="alertdialog" aria-labelledby="frete-mudou" className="w-full max-w-[480px] rounded-t-[22px] bg-card px-6 lg:rounded-[22px] pt-7 pb-[calc(28px+env(safe-area-inset-bottom))] text-center">
            <h2 id="frete-mudou" className="font-display text-xl font-bold">O valor da entrega mudou</h2>
            <p className="mt-2 text-[0.9rem] text-ink-soft">
              A loja atualizou o frete: de {formatMoney(selecao.taxa)} para {formatMoney(taxaNova ?? 0)}. Nada foi cobrado.
            </p>
            <p className="mt-3 text-[1.05rem] font-extrabold text-dark">Novo total: {formatMoney(total + (taxaNova ?? 0) - desconto)}</p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setVersaoCotacao((v) => v + 1);
                  setTaxaNova(null);
                  setErro(null);
                }}
                className={botaoPagar}
              >
                Aceitar o novo total
              </button>
              <Link href={href("/cardapio")} transitionTypes={["mv-tras"]} className={cn(botaoSecundario, "w-full")}>
                Voltar ao cardápio
              </Link>
            </div>
          </div>
      </Folha>

      <Folha aberta={pedirDados} onFundo={() => setPedirDados(false)}>
        <DadosConvidado
          onEnviar={continuarSemConta}
          onEntrar={() => router.push(`/login?next=${encodeURIComponent(href("/pagamento"))}`)}
        />
      </Folha>

      <Folha aberta={avisoLoginVisivel} onFundo={() => setAvisoLoginVisivel(false)}>
          <div
            className="w-full rounded-t-[22px] bg-card px-6 lg:rounded-[22px] pt-7 pb-[calc(28px+env(safe-area-inset-bottom))] text-center"
          >
            <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-bege text-dark">
              <IconUser className="h-6 w-6" />
            </span>
            <h2 className="font-display text-xl font-bold">Falta só entrar</h2>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => router.push(`/login?next=${encodeURIComponent(href("/pagamento"))}`)}
                className={botaoPagar}
              >
                Entrar
              </button>
              <Link
                href={`/cadastro?next=${encodeURIComponent(href("/pagamento"))}`}
                className={cn(botaoSecundario, "w-full")}
              >
                Criar conta
              </Link>
              <button
                type="button"
                onClick={() => setAvisoLoginVisivel(false)}
                className="min-h-11 text-[0.85rem] font-bold text-ink-soft underline"
              >
                Agora não
              </button>
            </div>
          </div>
      </Folha>
    </LojaShell>
  );
}

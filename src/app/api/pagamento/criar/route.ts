import { anuncioValido } from "@/lib/ads/atribuicao";
import { aplicarCupom, devolverCupom } from "@/lib/fidelidade/servidor";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { cobrarPedido } from "@/lib/pagamento/cobrar-pedido";
import { getConfiguracaoPagamentoSecreta, lojaRecebePagamento } from "@/lib/pagamento/configuracao";
import { ehFormaNaEntrega, mensagemNaEntrega, type FormaNaEntrega } from "@/lib/pagamento/na-entrega";
import { lerNaEntrega } from "@/lib/pagamento/na-entrega-config";
import { obterOuCriarClienteMercadoPago, salvarCartaoMercadoPago } from "@/lib/pagamento/mercadopago-clientes";
import { celularValido, emailValido } from "@/lib/validacao";
import { emailDoPagador } from "@/lib/auth/convidado";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { cotarEntrega, lerConfigEntrega } from "@/lib/entrega/cotar";
import { taxaMudou } from "@/lib/entrega/margem";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DadosCartao, MetodoPagamento } from "@/lib/pagamento/tipos";

/** Melhor esforço, nunca bloqueia a resposta do pagamento: garante que o
 * cliente tem um customer no Mercado Pago (da conta DESSA loja) e associa a
 * ele o cartão recém usado, pra oferecer "pagar com cartão salvo" da próxima
 * vez. Reaproveita o mesmo token que já pagou o pedido — é exatamente pra
 * isso que a API de cartões do Mercado Pago existe (token "utilizado pelo
 * cliente no pagamento"). Se qualquer parte falhar, só não salva dessa vez. */
async function garantirCartaoSalvoMercadoPago(
  supabase: SupabaseClient,
  userId: string,
  lojaId: string,
  email: string,
  cpf: string,
  cardToken: string,
) {
  const secreta = await getConfiguracaoPagamentoSecreta(lojaId);
  if (!secreta.mercadoPagoAccessToken) return;

  const { data: existente } = await supabase
    .from("perfis_mercadopago_clientes")
    .select("mercadopago_customer_id")
    .eq("perfil_id", userId)
    .eq("loja_id", lojaId)
    .maybeSingle();
  let customerId = existente?.mercadopago_customer_id ?? null;

  if (!customerId) {
    // CPF fica registrado só do lado do Mercado Pago, junto do customer —
    // continuamos sem guardar CPF na nossa própria tabela (decisão de
    // produto já tomada). É o que permite pagamentos futuros com cartão
    // salvo funcionarem mesmo quando o Brick não pede o CPF de novo.
    customerId = await obterOuCriarClienteMercadoPago(secreta.mercadoPagoAccessToken, email, cpf);
    if (!customerId) return;
    await supabase.rpc("definir_mercadopago_customer_id", { p_loja_id: lojaId, p_customer_id: customerId });
  }

  await salvarCartaoMercadoPago(secreta.mercadoPagoAccessToken, customerId, cardToken);
}

// valor gravado em pedidos.pagamento_gateway
const GATEWAY = "mercado_pago";

interface ItemPedidoInput {
  produto_id: string;
  tamanho_id?: string | null;
  quantidade: number;
  observacoes?: string | null;
  opcoes?: { opcao_id: string; quantidade?: number }[];
}

// Endereço digitado pelo cliente. A distância e a taxa NÃO vêm daqui: são recalculadas no servidor.
interface EntregaInput {
  cep: string;
  numero: string;
  logradouro?: string;
  bairro?: string;
  complemento?: string;
  referencia?: string;
  // taxa que o cliente viu na tela: só serve pra comparar e pedir confirmação se a regra mudou
  taxaVista?: number;
}

const respostaRegraMudou = (taxa: number) =>
  NextResponse.json({ codigo: "entrega_regra_mudou", taxa, error: "O valor da entrega mudou. Confira o novo total antes de pagar." }, { status: 409 });

interface CorpoRequisicao {
  lojaId: string;
  itens: ItemPedidoInput[];
  entrega?: EntregaInput | null;
  metodo: MetodoPagamento | FormaNaEntrega;
  // só dinheiro: troco para quanto
  troco?: number;
  cpf: string;
  cartao?: { criptografado: string; parcelas: number; bandeira?: string; salvo?: boolean };
  // recado do cliente sobre o pedido inteiro
  observacao?: string | null;
  // desconto que o cliente viu; o valor de verdade é calculado no banco
  cupom?: { id: string; desconto: number; codigo?: string } | null;
  // total que o cliente viu: nada é cobrado por um valor diferente
  totalVisto?: number;
  // horário marcado (ISO); o banco confere se a loja aceita
  agendadoPara?: string;
  // anúncio de onde a pessoa veio; só vale se for desta loja
  anuncio?: string;
}

const limpar = (s: string | undefined, max: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

function cpfValido(cpf: string): boolean {
  return cpf.replace(/\D/g, "").length === 11;
}

/** Melhor esforço: guarda o endereço usado na entrega (sem duplicar o mesmo CEP + número). */
async function salvarEndereco(supabase: SupabaseClient, userId: string, e: Record<string, unknown>) {
  const { data: existente } = await supabase
    .from("enderecos_cliente")
    .select("id")
    .eq("cliente_id", userId)
    .eq("cep", e.cep as string)
    .eq("numero", e.numero as string)
    .maybeSingle();
  if (existente) return;
  await supabase.from("enderecos_cliente").insert({
    cliente_id: userId,
    cep: e.cep,
    logradouro: e.logradouro,
    numero: e.numero,
    complemento: e.complemento,
    bairro: e.bairro,
    cidade: e.cidade,
    uf: e.uf,
    referencia: e.referencia,
  });
}

/** Melhor esforço: marca o pedido com o anúncio que trouxe o cliente. Nunca atrapalha a venda. */
async function marcarAnuncio(pedidoId: string, lojaId: string, anuncioId: string) {
  try {
    const db = createServiceRoleClient();
    const { data: anuncio } = await db.from("meta_ads_campanhas").select("id").eq("loja_id", lojaId).eq("id", anuncioId).maybeSingle();
    if (!anuncio) return;
    const { data: pedido, error: erroLeitura } = await db.from("pedidos").select("origem_dados").eq("id", pedidoId).maybeSingle();
    // sem ler o que já existe, gravar apagaria o horário do pedido agendado
    if (erroLeitura || !pedido) throw new Error(erroLeitura?.message ?? "pedido não encontrado");
    const { error } = await db.from("pedidos").update({ origem_dados: { ...(pedido.origem_dados ?? {}), anuncio_id: anuncioId } }).eq("id", pedidoId);
    if (error) throw new Error(error.message);
  } catch (e) {
    console.error("pagamento/criar: não marquei o anúncio", pedidoId, e);
  }
}

/** Pedido recém-criado que não vai ser cobrado: some, levando a reserva de estoque e soltando o cupom. */
async function descartarPedido(pedidoId: string) {
  const db = createServiceRoleClient();
  await db.rpc("cupom_soltar", { p_pedido_id: pedidoId });
  const { error } = await db.from("pedidos").delete().eq("id", pedidoId).eq("status", "aguardando_pagamento");
  if (error) console.error("pagamento/criar: não descartei o pedido", pedidoId, error.message);
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const corpo = (await request.json().catch(() => null)) as CorpoRequisicao | null;
  if (!corpo?.lojaId) {
    return NextResponse.json({ error: "Loja não informada." }, { status: 400 });
  }
  if (!Array.isArray(corpo.itens) || corpo.itens.length === 0) {
    return NextResponse.json({ error: "Carrinho vazio ou inválido." }, { status: 400 });
  }
  // pago na entrega ou retirada: a loja recebe, o gateway não entra
  const naEntrega = ehFormaNaEntrega(corpo.metodo) ? corpo.metodo : null;
  const metodoOnline = naEntrega ? "pix" : (corpo.metodo as MetodoPagamento);
  if (!naEntrega && !["pix", "debito", "credito"].includes(corpo.metodo)) {
    return NextResponse.json({ error: "Método de pagamento inválido." }, { status: 400 });
  }
  if (corpo.cartao?.bandeira !== undefined && !/^[a-z0-9_]{2,30}$/.test(corpo.cartao.bandeira)) {
    return NextResponse.json({ error: "Bandeira do cartão inválida." }, { status: 400 });
  }
  if (metodoOnline !== "pix" && !corpo.cartao?.criptografado) {
    return NextResponse.json({ error: "Dados do cartão ausentes." }, { status: 400 });
  }

  const { data: loja, error: erroLoja } = await supabase
    .from("lojas")
    .select("id, nome")
    .eq("id", corpo.lojaId)
    .eq("ativa", true)
    .maybeSingle();
  if (erroLoja || !loja) return NextResponse.json({ error: "Loja inválida ou inativa." }, { status: 400 });

  // antes de criar o pedido: sem pagamento configurado ele ficaria preso em "aguardando_pagamento"
  if (naEntrega) {
    if (!(await lerNaEntrega(loja.id)).formas.includes(naEntrega)) {
      return NextResponse.json({ error: mensagemNaEntrega("forma_indisponivel") }, { status: 409 });
    }
  } else if (!(await lojaRecebePagamento(loja.id))) {
    return NextResponse.json({ error: "Esta loja ainda não está recebendo pagamentos pelo TeiFood." }, { status: 409 });
  }

  // um pagamento com cartão salvo no Mercado Pago pode chegar sem CPF (o Brick
  // não pede de novo) — nesse caso confiamos no CPF que já ficou registrado no
  // customer lá na primeira vez.
  const cpfLimpo = corpo.cpf.replace(/\D/g, "");
  if (cpfLimpo.length > 0 && !cpfValido(corpo.cpf)) {
    return NextResponse.json({ error: "CPF inválido." }, { status: 400 });
  }

  // o limite do cupom com código é por cliente: sem conta, cada visita seria um cliente novo
  if (user.is_anonymous && corpo.cupom?.codigo) {
    return NextResponse.json({ error: "Cupom com código é para quem tem conta. Tire o cupom ou entre na sua conta." }, { status: 400 });
  }
  const email = emailDoPagador(user);
  if (user.is_anonymous && !emailValido(email)) {
    return NextResponse.json({ error: "E-mail inválido. Saia em Perfil e informe os dados de novo." }, { status: 400 });
  }

  const { data: perfil, error: erroPerfil } = await supabase
    .from("perfis")
    .select("nome, sobrenome, celular")
    .eq("id", user.id)
    .maybeSingle();
  if (erroPerfil || !perfil) return NextResponse.json({ error: "Perfil não encontrado." }, { status: 400 });
  if (!celularValido(perfil.celular)) {
    return NextResponse.json({ error: "Celular cadastrado é inválido — atualize o perfil." }, { status: 400 });
  }

  const itensRpc = corpo.itens.map((i) => ({
    produto_id: i.produto_id,
    tamanho_id: i.tamanho_id ?? null,
    quantidade: i.quantidade,
    observacoes: i.observacoes?.trim() || null,
    // só id e quantidade: nome e preço do complemento vêm do banco, nunca do client.
    opcoes: Array.isArray(i.opcoes) ? i.opcoes.map((o) => ({ opcao_id: o.opcao_id, quantidade: o.quantidade ?? 1 })) : [],
  }));

  const quando = typeof corpo.agendadoPara === "string" ? new Date(corpo.agendadoPara) : null;
  if (quando && Number.isNaN(quando.getTime())) return NextResponse.json({ error: "Horário inválido." }, { status: 400 });

  // ---- retirada (fluxo de sempre) ou entrega ----
  let pedidoId: string | null = null;
  let erroPedido: { message: string } | null = null;
  let taxaEntregaCentavos = 0;
  let enderecoEntrega: Record<string, unknown> | null = null;

  if (corpo.entrega) {
    const cfg = await lerConfigEntrega(loja.id);
    if (!cfg) return NextResponse.json({ error: "Não foi possível ler a configuração de entrega da loja." }, { status: 500 });
    if (cfg.entrega_modo !== "propria") {
      return NextResponse.json({ error: "Esta loja ainda não aceita esse tipo de entrega." }, { status: 400 });
    }
    const entrada = {
      cep: limpar(corpo.entrega.cep, 9),
      numero: limpar(corpo.entrega.numero, 12),
      logradouro: limpar(corpo.entrega.logradouro, 120),
      bairro: limpar(corpo.entrega.bairro, 80),
    };
    if (!entrada.numero) return NextResponse.json({ error: "Informe o número do endereço." }, { status: 400 });

    // a taxa e a distância nascem AQUI, do endereço e da configuração da loja — nunca do client
    const cotacao = await cotarEntrega(cfg, entrada);
    if (!cotacao.ok) return NextResponse.json({ error: cotacao.mensagem }, { status: 422 });
    // antes de criar o pedido: nada é cobrado por um total que o cliente não viu
    if (taxaMudou(corpo.entrega.taxaVista, cotacao.taxa)) return respostaRegraMudou(cotacao.taxa);

    const e = cotacao.endereco;
    enderecoEntrega = {
      cep: e.cep,
      logradouro: e.logradouro,
      numero: entrada.numero,
      complemento: limpar(corpo.entrega.complemento, 80) || null,
      bairro: e.bairro,
      cidade: e.cidade,
      uf: e.uf,
      referencia: limpar(corpo.entrega.referencia, 120) || null,
      lat: e.lat,
      lng: e.lng,
      precisao: e.precisao,
    };
    taxaEntregaCentavos = Math.round(cotacao.taxa * 100);

    const r = await createServiceRoleClient().rpc(quando ? "criar_pedido_agendado" : "criar_pedido_entrega", {
      ...(quando && { p_quando: quando.toISOString() }),
      p_cliente_id: user.id,
      p_loja_id: loja.id,
      p_itens: itensRpc,
      p_gateway: GATEWAY,
      p_metodo: metodoOnline,
      p_entrega: enderecoEntrega,
      p_taxa: cotacao.taxa,
      p_distancia: cotacao.distancia_km,
    });
    if (r.error?.message === "entrega_regra_mudou") {
      // a loja publicou outra regra entre a cotação acima e a criação do pedido
      const cfgNova = await lerConfigEntrega(loja.id);
      const nova = cfgNova && (await cotarEntrega(cfgNova, entrada));
      // só pede confirmação se a taxa é mesmo outra; igual à que o cliente viu seria um laço
      if (nova && nova.ok && taxaMudou(corpo.entrega.taxaVista, nova.taxa)) return respostaRegraMudou(nova.taxa);
      if (nova && nova.ok) return NextResponse.json({ error: "Não foi possível fechar a entrega agora. Tente de novo." }, { status: 422 });
      return NextResponse.json({ error: nova ? nova.mensagem : "A entrega desta loja mudou. Refaça o pedido." }, { status: 422 });
    }
    pedidoId = r.data;
    erroPedido = r.error;
  } else if (quando) {
    const r = await createServiceRoleClient().rpc("criar_pedido_agendado", { p_cliente_id: user.id, p_loja_id: loja.id, p_itens: itensRpc, p_gateway: GATEWAY, p_metodo: metodoOnline, p_quando: quando.toISOString() });
    pedidoId = r.data;
    erroPedido = r.error;
  } else {
    const r = await supabase.rpc("criar_pedido", { p_loja_id: loja.id, p_itens: itensRpc, p_gateway: GATEWAY, p_metodo: metodoOnline });
    pedidoId = r.data;
    erroPedido = r.error;
  }
  if (erroPedido || !pedidoId) {
    return NextResponse.json({ error: erroPedido?.message ?? "Não foi possível criar o pedido." }, { status: 400 });
  }

  if (anuncioValido(corpo.anuncio)) await marcarAnuncio(pedidoId, loja.id, corpo.anuncio);

  // antes de o pedido entrar na fila, pra sair já na primeira comanda
  const observacao = typeof corpo.observacao === "string" ? limpar(corpo.observacao, 300) : "";
  if (observacao) {
    const { error } = await createServiceRoleClient().from("pedidos").update({ observacao }).eq("id", pedidoId);
    if (error) {
      await descartarPedido(pedidoId);
      return NextResponse.json({ error: "Não foi possível guardar a observação. Tente de novo." }, { status: 500 });
    }
  }

  if (corpo.cupom) {
    const r = await aplicarCupom(createServiceRoleClient(), pedidoId, corpo.cupom);
    // nada é cobrado por um total que o cliente não viu
    if (!r.ok) {
      await descartarPedido(pedidoId);
      return NextResponse.json({ codigo: "cupom_mudou", desconto: r.desconto, error: "O desconto do cupom mudou. Confira o novo total antes de pagar." }, { status: 409 });
    }
  }

  const { data: criado, error: erroTotal } = await supabase.from("pedidos").select("valor_total").eq("id", pedidoId).maybeSingle();
  const total = Number(criado?.valor_total);
  if (erroTotal || !Number.isFinite(total) || Math.round(total * 100) !== Math.round(Number(corpo.totalVisto) * 100)) {
    await descartarPedido(pedidoId);
    return NextResponse.json({ codigo: "preco_mudou", error: "Os preços mudaram. Confira o carrinho e o novo total antes de pagar. Nada foi cobrado." }, { status: 409 });
  }

  if (naEntrega) {
    const troco = typeof corpo.troco === "number" && Number.isFinite(corpo.troco) ? corpo.troco : null;
    const { error } = await createServiceRoleClient().rpc("pedido_confirmar_na_entrega", { p_id: pedidoId, p_forma: naEntrega, p_troco: troco });
    if (error) {
      await descartarPedido(pedidoId);
      return NextResponse.json({ error: mensagemNaEntrega(error.message) }, { status: 409 });
    }
    if (enderecoEntrega) salvarEndereco(supabase, user.id, enderecoEntrega).catch((e) => console.error("salvar endereço:", e));
    return NextResponse.json({ pedidoId, resultado: { tipo: "na_entrega" }, total });
  }

  // cartão salvo: o customer vem do banco, nunca do navegador
  let cartao = corpo.cartao && { criptografado: corpo.cartao.criptografado, parcelas: corpo.cartao.parcelas, bandeira: corpo.cartao.bandeira } as DadosCartao;
  if (cartao && corpo.cartao?.salvo) {
    const { data: salvo } = await supabase.from("perfis_mercadopago_clientes").select("mercadopago_customer_id").eq("perfil_id", user.id).eq("loja_id", loja.id).maybeSingle();
    if (salvo?.mercadopago_customer_id) cartao = { ...cartao, clienteId: salvo.mercadopago_customer_id };
  }

  const cobranca = await cobrarPedido({
    db: supabase,
    lojaId: loja.id,
    nomeLoja: loja.nome,
    pedidoId,
    taxaEntregaCentavos,
    cliente: {
      nome: `${perfil.nome} ${perfil.sobrenome}`,
      email,
      celular: perfil.celular,
      cpf: corpo.cpf,
    },
    metodo: metodoOnline,
    cartao,
    // o site cria um pedido novo a cada tentativa: a reserva deste pode ser solta
    liberarReservaNaFalha: true,
  });
  if (corpo.cupom && devolverCupom(cobranca)) await createServiceRoleClient().rpc("cupom_soltar", { p_pedido_id: pedidoId });
  if (!cobranca.ok) {
    // pedido fica "aguardando_pagamento" — o cliente pode tentar de novo pelo /pedido/[id].
    return NextResponse.json(cobranca.status === 500 ? { error: cobranca.erro } : { pedidoId, error: cobranca.erro }, { status: cobranca.status });
  }
  const { resultado } = cobranca;

  // a referência permite mostrar o mesmo Pix depois e cancelar com segurança
  if (resultado.tipo === "pix" || resultado.status !== "recusado") {
    const { error } = await createServiceRoleClient().from("pedidos").update({ pagamento_referencia: resultado.referenciaGateway }).eq("id", pedidoId).eq("status", "aguardando_pagamento");
    if (error) console.error("pagamento/criar: não guardei a referência", pedidoId, error.message);
  }

  // dispara sem esperar — nunca deve atrasar nem quebrar a resposta pro
  // cliente. Só vale a pena salvar um cartão que realmente funcionou.
  if (resultado.tipo === "cartao" && resultado.status !== "recusado" && corpo.cartao && !user.is_anonymous) {
    garantirCartaoSalvoMercadoPago(supabase, user.id, loja.id, user.email ?? "", corpo.cpf, corpo.cartao.criptografado).catch((e) =>
      console.error("salvar cartão mercado pago:", e),
    );
  }

  // guarda o endereço nos "endereços salvos" do cliente (melhor esforço, nunca atrasa a resposta)
  if (enderecoEntrega) salvarEndereco(supabase, user.id, enderecoEntrega).catch((e) => console.error("salvar endereço:", e));

  return NextResponse.json({ pedidoId, resultado, total });
}

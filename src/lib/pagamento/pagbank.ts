import crypto from "node:crypto";
import type { ClientePagamento, CobrancaCartaoResultado, CobrancaPixResultado, CriarCobrancaInput } from "./tipos";
import { ErroPagamento } from "./tipos";

export interface CredenciaisPagBank {
  token: string;
  ambiente: "sandbox" | "producao";
}

function baseUrl(ambiente: "sandbox" | "producao"): string {
  return ambiente === "producao" ? "https://api.pagseguro.com" : "https://sandbox.api.pagseguro.com";
}

async function chamarPagBank<T>(credenciais: CredenciaisPagBank, caminho: string, corpo: unknown): Promise<T> {
  if (!credenciais.token) throw new ErroPagamento("PagBank não configurado — cadastre o token em Gestão > Pagamentos.");

  const resposta = await fetch(`${baseUrl(credenciais.ambiente)}${caminho}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${credenciais.token}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(corpo),
  });

  const dados = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const mensagem = dados?.error_messages?.map((e: { description?: string }) => e.description).join("; ");
    throw new ErroPagamento(mensagem || `PagBank recusou a requisição (status ${resposta.status}).`);
  }
  return dados as T;
}

/** Telefone formatado "(11) 98888-7777" -> { area: "11", number: "988887777" }. */
function separarTelefone(celular: string): { area: string; number: string } {
  const digitos = celular.replace(/\D/g, "");
  return { area: digitos.slice(0, 2), number: digitos.slice(2) };
}

function clienteParaPagBank(cliente: ClientePagamento) {
  const telefone = separarTelefone(cliente.celular);
  return {
    name: cliente.nome,
    email: cliente.email,
    tax_id: cliente.cpf.replace(/\D/g, ""),
    phones: telefone.number ? [{ country: "55", area: telefone.area, number: telefone.number, type: "MOBILE" }] : [],
  };
}

/** Gera uma chave pública nova (RSA) pra criptografar o cartão no navegador
 * — precisa ser buscada no servidor porque exige o token secreto. */
export async function criarChavePublicaCartaoPagBank(credenciais: CredenciaisPagBank): Promise<string> {
  const dados = await chamarPagBank<{ public_key: string }>(credenciais, "/public-keys", { type: "card" });
  return dados.public_key;
}

interface RespostaOrderPagBank {
  id: string;
  charges: Array<{
    id: string;
    status: string;
    payment_response?: { message?: string };
    qr_code?: { text?: string };
    links?: Array<{ rel: string; href: string }>;
  }>;
}

export async function criarCobrancaPixPagBank(
  credenciais: CredenciaisPagBank,
  input: CriarCobrancaInput,
  urlNotificacao: string,
): Promise<CobrancaPixResultado> {
  const resposta = await chamarPagBank<RespostaOrderPagBank>(credenciais, "/orders", {
    reference_id: input.pedidoId,
    customer: clienteParaPagBank(input.cliente),
    items: input.itens.map((i) => ({
      reference_id: i.produtoId,
      name: i.nome,
      quantity: i.quantidade,
      unit_amount: i.precoCentavos,
    })),
    notification_urls: [urlNotificacao],
    charges: [
      {
        reference_id: input.pedidoId,
        description: `Pedido ${input.nomeLoja}`,
        amount: { value: input.valorCentavos, currency: "BRL" },
        payment_method: {
          type: "PIX",
          pix: { expiration_date: new Date(Date.now() + 15 * 60 * 1000).toISOString() },
        },
      },
    ],
  });

  const cobranca = resposta.charges[0];
  const imagemBase64 = cobranca.links?.find((l) => l.rel === "QRCODE.BASE64")?.href ?? null;

  return {
    tipo: "pix",
    referenciaGateway: resposta.id,
    qrCodeTexto: cobranca.qr_code?.text ?? "",
    qrCodeImagemUrl: imagemBase64,
  };
}

export async function criarCobrancaCartaoPagBank(
  credenciais: CredenciaisPagBank,
  input: CriarCobrancaInput,
  urlNotificacao: string,
): Promise<CobrancaCartaoResultado> {
  if (!input.cartao) throw new ErroPagamento("Dados do cartão ausentes.");

  const resposta = await chamarPagBank<RespostaOrderPagBank>(credenciais, "/orders", {
    reference_id: input.pedidoId,
    customer: clienteParaPagBank(input.cliente),
    items: input.itens.map((i) => ({
      reference_id: i.produtoId,
      name: i.nome,
      quantity: i.quantidade,
      unit_amount: i.precoCentavos,
    })),
    notification_urls: [urlNotificacao],
    charges: [
      {
        reference_id: input.pedidoId,
        description: `Pedido ${input.nomeLoja}`,
        amount: { value: input.valorCentavos, currency: "BRL" },
        payment_method: {
          type: input.metodo === "debito" ? "DEBIT_CARD" : "CREDIT_CARD",
          installments: input.cartao.parcelas,
          capture: true,
          card: { encrypted: input.cartao.criptografado, store: false },
          holder: { name: input.cliente.nome, tax_id: input.cliente.cpf.replace(/\D/g, "") },
        },
      },
    ],
  });

  const cobranca = resposta.charges[0];
  const status: CobrancaCartaoResultado["status"] =
    cobranca.status === "PAID" ? "aprovado" : cobranca.status === "DECLINED" ? "recusado" : "em_analise";

  return {
    tipo: "cartao",
    referenciaGateway: resposta.id,
    status,
    mensagem: cobranca.payment_response?.message ?? null,
  };
}

/** Confere se a notificação webhook realmente veio do PagBank — compara o
 * header x-authenticity-token com SHA256("{token}-{payload bruto}"). Precisa
 * do payload EXATO como chegou (string bruta), não o objeto reserializado. */
export function validarAutenticidadeWebhookPagBank(
  token: string,
  payloadBruto: string,
  assinaturaRecebida: string | null,
): boolean {
  if (!token || !assinaturaRecebida) return false;
  const esperado = crypto.createHash("sha256").update(`${token}-${payloadBruto}`).digest("hex");
  return esperado === assinaturaRecebida;
}

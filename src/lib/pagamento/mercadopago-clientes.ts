// Cartões salvos do cliente no Mercado Pago — Customers & Cards API.
// https://www.mercadopago.com.br/developers/pt/reference/customers/_customers/post
// https://www.mercadopago.com.br/developers/pt/reference/cards/_customers_customer_id_cards/post
//
// Tudo aqui é "melhor esforço": se qualquer chamada falhar, quem chama trata
// como se o cliente não tivesse cartão salvo (nunca deve travar/atrapalhar
// um pagamento em andamento por causa disso).

const BASE_URL = "https://api.mercadopago.com";

async function chamarMercadoPago(accessToken: string, caminho: string, init: RequestInit): Promise<Response> {
  return fetch(`${BASE_URL}${caminho}`, {
    ...init,
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", ...init.headers },
  });
}

/** Cria (ou já existe) um customer no Mercado Pago pra esse e-mail. Se o
 * e-mail já tiver um customer cadastrado, o Mercado Pago devolve erro de
 * duplicidade com o id existente — tratamos os dois casos igual. */
export async function obterOuCriarClienteMercadoPago(
  accessToken: string,
  email: string,
  cpf?: string,
): Promise<string | null> {
  try {
    const resposta = await chamarMercadoPago(accessToken, "/v1/customers", {
      method: "POST",
      body: JSON.stringify({
        email,
        ...(cpf && { identification: { type: "CPF", number: cpf.replace(/\D/g, "") } }),
      }),
    });
    const dados = await resposta.json().catch(() => null);
    if (resposta.ok && dados?.id) return dados.id as string;

    // "already exists" — o corpo do erro traz o id do customer existente.
    if (dados?.cause?.[0]?.code === "101" || dados?.message?.includes("already exists")) {
      const idExistente = dados?.cause?.[0]?.data as string | undefined;
      if (idExistente) return idExistente;
    }
    return null;
  } catch {
    return null;
  }
}

/** Associa um cartão já tokenizado (o mesmo token usado num pagamento) ao
 * customer, pra poder ser reaproveitado depois. */
export async function salvarCartaoMercadoPago(accessToken: string, customerId: string, token: string): Promise<void> {
  try {
    await chamarMercadoPago(accessToken, `/v1/customers/${customerId}/cards`, {
      method: "POST",
      body: JSON.stringify({ token }),
    });
  } catch {
    // melhor esforço — se não salvar, o cliente simplesmente digita de novo da próxima vez.
  }
}

/** Ids dos cartões salvos de um customer — usados pra inicializar o Payment
 * Brick já mostrando a opção de pagar com um cartão salvo. */
export async function listarCartoesSalvosMercadoPago(accessToken: string, customerId: string): Promise<string[]> {
  try {
    const resposta = await chamarMercadoPago(accessToken, `/v1/customers/${customerId}/cards`, { method: "GET" });
    if (!resposta.ok) return [];
    const dados = (await resposta.json()) as Array<{ id: string }>;
    return Array.isArray(dados) ? dados.map((c) => c.id) : [];
  } catch {
    return [];
  }
}

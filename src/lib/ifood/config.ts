export const IFOOD_BASE_URL = "https://merchant-api.ifood.com.br";

export class ErroIfood extends Error {
  constructor(
    message: string,
    public status: number = 502,
    // status HTTP que o iFood devolveu (ex.: 409, 404), quando o erro veio dele
    public statusOrigem?: number,
    // detalhe do corpo do erro (code/message) e o Retry-After, quando o iFood mandar
    public detalhe?: { code?: string; message?: string; esperaSegundos?: number; bruto?: string },
  ) {
    super(message);
    this.name = "ErroIfood";
  }
}

export function getCredenciaisIfood() {
  const clientId = process.env.IFOOD_CLIENT_ID;
  const clientSecret = process.env.IFOOD_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new ErroIfood("Integração iFood não configurada no servidor.", 500);
  return { clientId, clientSecret };
}

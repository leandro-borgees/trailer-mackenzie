import type { IntegracaoLoja } from "@/lib/data/integracoes";

/** O que há de errado com uma conta de marketplace, ou null. O 99Food avisa por webhook: não tem "última consulta". */
export function problemaDaConta(c: IntegracaoLoja, agora: Date): string | null {
  if (c.ultimo_erro) return c.ultimo_erro;
  if (c.status !== "conectada") return "conta não conectada";
  if (c.provedor === "ifood" && (!c.ultimo_polling_em || agora.getTime() - Date.parse(c.ultimo_polling_em) > 3 * 60_000)) return "sem consulta há mais de 3 minutos";
  return null;
}

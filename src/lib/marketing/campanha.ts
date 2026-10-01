// Regras puras de campanha (sem Supabase): usadas pela tela (client) e pela
// rota de envio de push (servidor), pra o público ser calculado igual nos dois.
import type { PublicoCampanha } from "@/lib/data/campanhas-admin";
import { statusCliente } from "@/lib/data/clientes-status";

export interface ClienteCampanha {
  id: string;
  nome: string;
  celular: string;
  pedidos: number;
  primeiro_pedido_em: string;
  ultimo_pedido_em: string;
}

/** "aniversariantes" nunca bate: o cadastro não guarda data de nascimento. */
export function pertenceAoPublico(c: ClienteCampanha, publico: PublicoCampanha): boolean {
  if (publico === "todos") return true;
  if (publico === "inativos_30_dias") return statusCliente(c) === "Inativo";
  if (publico === "recorrentes") return c.pedidos >= 2;
  return false;
}

export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] || "";
}

/** Troca {nome} pelo primeiro nome do cliente (sem nome: tira o marcador e a vírgula/espaço sobrando). */
export function aplicarVariaveis(texto: string, nomeCompleto: string): string {
  const nome = primeiroNome(nomeCompleto);
  if (nome) return texto.replace(/\{nome\}/gi, nome);
  return texto.replace(/,?\s*\{nome\}/gi, "").replace(/\{nome\}/gi, "");
}

/** Link do WhatsApp com a mensagem pronta (só dígitos; sem DDI assume Brasil). */
export function linkWhatsappMensagem(celular: string, mensagem: string): string | null {
  const d = celular.replace(/\D/g, "");
  if (d.length < 10) return null;
  return `https://wa.me/${d.length <= 11 ? `55${d}` : d}?text=${encodeURIComponent(mensagem)}`;
}

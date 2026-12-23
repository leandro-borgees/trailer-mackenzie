// Nome amigável de cada origem de pedido/cliente. Integração nova = uma linha aqui
// (e o valor no check de pedidos.origem); o resto da tela de Clientes já trata qualquer origem.
const NOMES: Record<string, string> = {
  proprio: "Site",
  ifood: "iFood",
  "99food": "99Food",
  keeta: "Keeta",
  whatsapp: "WhatsApp",
};

export function nomeOrigem(origem: string): string {
  return NOMES[origem] ?? origem.charAt(0).toUpperCase() + origem.slice(1);
}

/** Logos OFICIAIS dos canais, em arquivo local (public/canais). Só entra aqui arquivo obtido da própria
 * marca: nunca desenhar nem imitar. Sem arquivo, a tela mostra o nome do canal (pendência em
 * docs/redesign/base-v2.md). `proporcao` = largura / altura do arquivo. */
export const LOGOS_ORIGEM: Record<string, { arquivo: string; proporcao: number }> = {};

/** Cores de marca de cada origem: ponto de identificação ao lado do nome. Origem sem marca cai no neutro. */
export const MARCAS_ORIGEM: Record<string, { fundo: string; texto: string }> = {
  ifood: { fundo: "#EA1D2C", texto: "#FFFFFF" },
  "99food": { fundo: "#FFB400", texto: "#1A1A1A" },
  keeta: { fundo: "#FFD400", texto: "#1A1A1A" },
  whatsapp: { fundo: "#25D366", texto: "#0B2E17" },
};

/** Origem que o lojista vê. O pedido do WhatsApp continua com origem "proprio" no banco; quem o
 * distingue é `canal`. Use só pra selo, filtro e texto: regra de negócio segue olhando `origem`. */
export function origemExibida(p: { origem?: string | null; canal?: string | null }): string {
  return p.canal === "whatsapp" ? "whatsapp" : (p.origem ?? "proprio");
}

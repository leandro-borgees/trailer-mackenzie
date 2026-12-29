// Nome amigável de cada origem de pedido/cliente. Integração nova = uma linha aqui
// (e o valor no check de pedidos.origem); o resto da tela de Clientes já trata qualquer origem.
const NOMES: Record<string, string> = {
  proprio: "TeiFood",
  ifood: "iFood",
  "99food": "99Food",
  keeta: "Keeta",
  whatsapp: "WhatsApp",
  balcao: "Balcão",
  // histórico importado de outro sistema (Gestão > Clientes > Importação): entra nos relatórios
  // de vendas como uma origem própria, pra nunca se misturar com venda real de um canal de verdade.
  importado: "Histórico importado",
};

export function nomeOrigem(origem: string): string {
  return NOMES[origem] ?? origem.charAt(0).toUpperCase() + origem.slice(1);
}

/** Logos OFICIAIS dos canais, em arquivo local (public/canais). Só entra aqui arquivo obtido da própria
 * marca ou autorizado pelo dono (iFood e WhatsApp, do Simple Icons): nunca desenhar nem imitar. Sem arquivo, a tela mostra o nome do canal (pendência em
 * docs/redesign/base-v2.md). `proporcao` = largura / altura do arquivo. */
export const LOGOS_ORIGEM: Record<string, { arquivo: string; proporcao: number }> = {
  // Marca 99, do kit de imprensa oficial (99app.com/imprensa, "99logos.zip", Amarelo.svg); o kit não traz uma marca própria da 99Food.
  "99food": { arquivo: "/canais/99food.svg", proporcao: 1 },
  // Do Simple Icons (cdn.jsdelivr.net/npm/simple-icons), com a cor da marca; autorizado pelo dono em 23/12/2026.
  ifood: { arquivo: "/canais/ifood.svg", proporcao: 1 },
  whatsapp: { arquivo: "/canais/whatsapp.svg", proporcao: 1 },
};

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

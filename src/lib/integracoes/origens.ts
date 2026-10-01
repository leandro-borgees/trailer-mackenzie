// Nome amigável de cada origem de pedido/cliente. Integração nova = uma linha aqui
// (e o valor no check de pedidos.origem); o resto da tela de Clientes já trata qualquer origem.
const NOMES: Record<string, string> = {
  proprio: "Site",
  ifood: "iFood",
  "99food": "99Food",
  keeta: "Keeta",
};

export function nomeOrigem(origem: string): string {
  return NOMES[origem] ?? origem.charAt(0).toUpperCase() + origem.slice(1);
}

/** Cores de marca de cada origem (fundo e texto do selo). Origem sem marca cai no cinza neutro. */
export const MARCAS_ORIGEM: Record<string, { fundo: string; texto: string }> = {
  ifood: { fundo: "#EA1D2C", texto: "#FFFFFF" },
  "99food": { fundo: "#FFB400", texto: "#1A1A1A" },
  keeta: { fundo: "#FFD400", texto: "#1A1A1A" },
};

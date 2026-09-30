// Nome amigável de cada origem de pedido/cliente. Integração nova = uma linha aqui
// (e o valor no check de pedidos.origem); o resto da tela de Clientes já trata qualquer origem.
const NOMES: Record<string, string> = {
  proprio: "Site",
  ifood: "iFood",
  "99food": "99Food",
};

export function nomeOrigem(origem: string): string {
  return NOMES[origem] ?? origem.charAt(0).toUpperCase() + origem.slice(1);
}

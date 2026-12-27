// Um só pedido de exemplo alimenta a conversa, a comanda, a fila e a expedição.
export const loja = "Burger do Zé";
export const pedido = {
  numero: "#1043",
  cliente: "Rafaela M.",
  qtd: 2,
  item: "Burger Bacon",
  obs: "um sem cebola",
  lanches: "R$ 49,80",
  taxa: "R$ 6,00",
  total: "R$ 55,80",
} as const;

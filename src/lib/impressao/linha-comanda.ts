// Uma linha pronta da comanda: a térmica (ESC/POS) e a prévia em HTML usam a
// MESMA lista de linhas (ver construir-comanda.ts), pra nunca mais ficarem
// diferentes uma da outra.
export type LinhaComanda = {
  texto: string;
  alinhamento?: "left" | "center" | "right";
  negrito?: boolean;
  tamanho?: 1 | 2;
};

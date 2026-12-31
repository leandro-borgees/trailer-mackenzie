// Liga/desliga o som de pedido novo neste aparelho (pedido do dono em 31/12/2026, igual
// ao interruptor "Sirene Ligada" do BigDim). Por loja, em localStorage — não é preferência
// de conta: cada aparelho decide se toca som ou não.
const chave = (lojaId: string) => `trailler:sirene:${lojaId}`;

export function sireneLigada(lojaId: string): boolean {
  try {
    const v = localStorage.getItem(chave(lojaId));
    return v === null ? true : v === "1";
  } catch {
    return true;
  }
}

export function alternarSirene(lojaId: string, ligada: boolean) {
  try {
    localStorage.setItem(chave(lojaId), ligada ? "1" : "0");
  } catch {
    // sem localStorage: vale só nesta aba, até recarregar
  }
}

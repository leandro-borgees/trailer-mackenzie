// Corpos de PATCH /items/price e /items/status (puro). O status simples ({itemId, status}) é o formato já validado na loja
// de teste; o formato por canal (priceByCatalog / statusByCatalog) segue a página de Endpoints, a confirmar na loja de teste.
import { NOME_DO_CANAL, type ContextoIfood, type StatusIfood } from "./catalogo-escrita";

const dinheiro = (v: number) => Math.round(v * 100) / 100;

export function corpoPrecoItem(itemId: string, preco: number, porCanal: { contexto: ContextoIfood; preco: number }[] = []) {
  if (!(preco > 0)) throw new Error("O preço precisa ser maior que zero.");
  for (const c of porCanal) if (!(c.preco > 0)) throw new Error(`O preço no canal ${NOME_DO_CANAL[c.contexto]} precisa ser maior que zero.`);
  return {
    itemId,
    price: { value: dinheiro(preco) },
    ...(porCanal.length ? { priceByCatalog: porCanal.map((c) => ({ value: dinheiro(c.preco), catalogContext: c.contexto })) } : {}),
  };
}

export function corpoStatusItem(itemId: string, disponivel: boolean, porCanal: { contexto: ContextoIfood; disponivel: boolean }[] = []) {
  const s = (d: boolean): StatusIfood => (d ? "AVAILABLE" : "UNAVAILABLE");
  return {
    itemId,
    status: s(disponivel),
    ...(porCanal.length ? { statusByCatalog: porCanal.map((c) => ({ status: s(c.disponivel), catalogContext: c.contexto })) } : {}),
  };
}

/** Corpos de PATCH /options/price e /options/status (complemento). Preço 0 vale: complemento pode ser grátis. */
export function corpoPrecoOpcao(optionId: string, preco: number) {
  if (!(preco >= 0)) throw new Error("O preço do complemento é inválido.");
  return { optionId, price: { value: dinheiro(preco) } };
}
export function corpoStatusOpcao(optionId: string, disponivel: boolean) {
  const status: StatusIfood = disponivel ? "AVAILABLE" : "UNAVAILABLE";
  return { optionId, status };
}

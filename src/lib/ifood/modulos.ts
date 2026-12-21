// Módulos do iFood que o app em uso está autorizado a chamar.
//
// O iFood não obriga nenhum módulo: dá pra homologar só Orders + Events. Cada módulo a mais (Catálogo,
// Merchant...) exige cumprir TODOS os critérios dele. Enquanto o app de produção não for homologado
// pra um módulo, o iFood bloqueia as chamadas dele; então o que depende dele precisa ficar desligado
// (escondido na tela e recusado no servidor), sem derrubar o resto.
//
// Config: IFOOD_MODULOS_ATIVOS, lista separada por vírgula. Padrão = tudo ligado (app de TESTE, onde tudo
// funciona). Ao trocar pras credenciais de PRODUÇÃO homologadas só em Orders + Events, defina na Vercel:
//   IFOOD_MODULOS_ATIVOS=orders,events,widget
// e acrescente `catalog` / `merchant` / `shipping` conforme cada módulo for homologado.
export type ModuloIfood = "orders" | "events" | "catalog" | "merchant" | "widget" | "shipping";

const TODOS: ModuloIfood[] = ["orders", "events", "catalog", "merchant", "widget", "shipping"];

export function modulosIfoodAtivos(): ModuloIfood[] {
  const bruto = process.env.IFOOD_MODULOS_ATIVOS;
  if (!bruto || !bruto.trim()) return TODOS;
  const pedidos = bruto.split(",").map((m) => m.trim().toLowerCase());
  return TODOS.filter((m) => pedidos.includes(m));
}

export const moduloIfoodAtivo = (m: ModuloIfood): boolean => modulosIfoodAtivos().includes(m);

/** Mensagem pro lojista quando uma função depende de módulo ainda não liberado. */
export const MENSAGEM_MODULO_INDISPONIVEL =
  "Esta função da integração com o iFood ainda não está liberada. Os pedidos do iFood continuam funcionando normalmente.";

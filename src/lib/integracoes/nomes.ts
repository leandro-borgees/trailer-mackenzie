// Nome da conta mostrado em Pedidos. Funções puras (testadas em nomes.test.ts).
//
// Regra: com UMA conta ativa do canal, só o selo do canal ("iFood"); com 2 ou mais contas ativas do mesmo
// canal, selo + nome curto ("iFood · Burgers"). A contagem é feita SEMPRE sobre as contas da loja, ANTES de
// qualquer filtro da tela: filtrar só "Burgers" não faz o nome sumir do cartão.

export type CanalConta = "ifood" | "99food" | "keeta";

export interface ContaParaNome {
  id: string;
  provedor: CanalConta;
  /** apelido que o lojista escolheu; sem ele, usa o nome da loja no marketplace */
  nome_curto: string | null;
  merchant_nome: string | null;
  /** conta desfeita continua existindo pro histórico, mas não conta como "ativa" */
  ativa: boolean;
}

export const NOME_CANAL: Record<CanalConta, string> = { ifood: "iFood", "99food": "99Food", keeta: "Keeta" };
export const NOME_CONTA_NAO_IDENTIFICADA = "Conta não identificada";

export function nomeDaConta(c: Pick<ContaParaNome, "nome_curto" | "merchant_nome">): string {
  return c.nome_curto?.trim() || c.merchant_nome?.trim() || "Sem nome";
}

/** Quantas contas ativas cada canal tem na loja. */
export function contasAtivasPorCanal(contas: ContaParaNome[]): Record<CanalConta, number> {
  const n: Record<CanalConta, number> = { ifood: 0, "99food": 0, keeta: 0 };
  for (const c of contas) if (c.ativa) n[c.provedor]++;
  return n;
}

export interface PedidoParaNome {
  origem?: string | null;
  integracao_id?: string | null;
  /** nome da conta gravado na hora do pedido (histórico) */
  origem_nome?: string | null;
}

/** Texto do selo: canal + (quando o canal tem 2+ contas ativas) o nome da conta. Pedido de marketplace sem
 * ligação comprovada, num canal com 2+ contas, vira "Conta não identificada". */
export function rotuloDaOrigem(pedido: PedidoParaNome, contas: ContaParaNome[]): { canal: string; conta: string | null } | null {
  if (pedido.origem !== "ifood" && pedido.origem !== "99food" && pedido.origem !== "keeta") return null;
  const canal = pedido.origem;
  const contagem = contasAtivasPorCanal(contas)[canal];
  const base = NOME_CANAL[canal];

  const conta = pedido.integracao_id ? contas.find((c) => c.id === pedido.integracao_id) : undefined;
  // Mostra nome quando o canal tem 2+ contas ativas, OU quando a própria conta do pedido já foi desfeita
  // enquanto existem outras (o histórico precisa dizer de qual era).
  const total = contas.filter((c) => c.provedor === canal).length;
  const precisaNome = contagem >= 2 || (total >= 2 && !!conta && !conta.ativa);
  if (!precisaNome) return { canal: base, conta: null };

  if (conta) return { canal: base, conta: nomeDaConta(conta) };
  if (pedido.origem_nome?.trim()) return { canal: base, conta: pedido.origem_nome.trim() };
  return { canal: base, conta: NOME_CONTA_NAO_IDENTIFICADA };
}

export function textoDoRotulo(r: { canal: string; conta: string | null }): string {
  return r.conta ? `${r.canal} · ${r.conta}` : r.canal;
}

// ---- Filtro "Todas as contas" ------------------------------------------------------------------------

export interface OpcaoFiltroConta {
  /** "" = todas; "canal:ifood" = todo o canal (canal com 1 conta); id da conexão = uma conta */
  valor: string;
  rotulo: string;
  grupo: string | null;
}

/** Opções do filtro, agrupadas por canal: canal com uma conta é uma opção só; canal com 2+ lista cada conta.
 * Contas desfeitas só entram quando têm pedido no período (o chamador diz quais ids aparecem). */
export function opcoesFiltroConta(contas: ContaParaNome[], idsComPedido: Set<string> = new Set()): OpcaoFiltroConta[] {
  const opcoes: OpcaoFiltroConta[] = [{ valor: "", rotulo: "Todas as contas", grupo: null }];
  const canais: CanalConta[] = ["ifood", "99food", "keeta"];
  for (const canal of canais) {
    const doCanal = contas.filter((c) => c.provedor === canal && (c.ativa || idsComPedido.has(c.id)));
    if (doCanal.length === 0) continue;
    const ativas = doCanal.filter((c) => c.ativa).length;
    if (doCanal.length === 1 && ativas <= 1) {
      opcoes.push({ valor: doCanal[0].id, rotulo: NOME_CANAL[canal], grupo: NOME_CANAL[canal] });
      continue;
    }
    for (const c of doCanal) {
      opcoes.push({ valor: c.id, rotulo: `${NOME_CANAL[canal]} · ${nomeDaConta(c)}${c.ativa ? "" : " (desconectada)"}`, grupo: NOME_CANAL[canal] });
    }
  }
  return opcoes;
}

/** O filtro compara o ID da conta, nunca texto. Pedido sem ligação só aparece em "Todas". */
export function pedidoPassaNoFiltroConta(pedido: { integracao_id?: string | null }, filtro: string): boolean {
  if (!filtro) return true;
  return pedido.integracao_id === filtro;
}

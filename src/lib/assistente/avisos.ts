// O que o assistente puxa por conta própria. Regras fixas sobre dado real: sem chamar modelo, sem custo.

export interface Aviso {
  id: string;
  /** o que o aviso cobre; dispensado, só volta quando aparece uma chave nova */
  chaves: string[];
  /** 0 = agora; 1 = hoje; 2 = quando der */
  prioridade: 0 | 1 | 2;
  texto: string;
  acao?: { rotulo: string; href: string };
}

export interface Situacao {
  /** dia da loja, aaaa-mm-dd */
  dia: string;
  /** ids dos pedidos ou disputas */
  atrasados: string[];
  disputas: string[];
  semColeta: string[];
  fechadaNoHorario: boolean;
  itensEmRisco: { nomes: string[]; faixa: string } | null;
  pausados: string[];
  rascunhos: string[];
  vendasHoje: number;
  /** ontem até esta mesma hora */
  vendasOntem: number;
  clientesSumidos: number;
}

const s = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const lista = (nomes: string[]) => (nomes.length <= 2 ? nomes.join(" e ") : `${nomes.slice(0, 2).join(", ")} e mais ${nomes.length - 2}`);

export function avisos(x: Situacao, base: string): Aviso[] {
  const saida: Aviso[] = [];
  const por = (id: string, itens: string[], prioridade: Aviso["prioridade"], texto: string, rotulo: string, caminho: string) =>
    saida.push({ id, chaves: itens.map((i) => `${id}:${i}`), prioridade, texto, acao: { rotulo, href: `${base}${caminho}` } });

  const d = x.disputas.length;
  const a = x.atrasados.length;
  const c = x.semColeta.length;
  const r = x.rascunhos.length;
  if (d) por("disputa", x.disputas, 0, `${s(d, "cancelamento do iFood espera", "cancelamentos do iFood esperam")} sua resposta.`, "Responder", "/pedidos");
  if (a) por("atraso", x.atrasados, 0, `${s(a, "pedido passou", "pedidos passaram")} do tempo prometido.`, "Ver pedidos", "/pedidos?foco=atencao");
  if (x.fechadaNoHorario) por("fechada", [x.dia], 0, "A loja está fechada, mas pelo seu horário já devia estar aberta.", "Ir para o Início", "");
  if (c) por("coleta", x.semColeta, 0, `${s(c, "entrega pronta ainda não saiu", "entregas prontas ainda não saíram")}.`, "Despachar", "/pedidos?filtro=coleta");
  if (x.itensEmRisco)
    por("risco", x.itensEmRisco.nomes.map((n) => `${x.dia}:${n}`), 1, `Antes do pico (${x.itensEmRisco.faixa}): ${lista(x.itensEmRisco.nomes)} ${x.itensEmRisco.nomes.length === 1 ? "pode acabar" : "podem acabar"}.`, "Conferir estoque", "/estoque");
  if (x.pausados.length)
    por("pausados", x.pausados.map((n) => `${x.dia}:${n}`), 1, `${lista(x.pausados)} ${x.pausados.length === 1 ? "está pausado" : "estão pausados"} no cardápio. Já voltou?`, "Ver disponibilidade", "/cardapio/disponibilidade");
  // só compara com base suficiente, senão um dia fraco vira alarme
  if (x.vendasOntem >= 100 && x.vendasHoje < x.vendasOntem * 0.6)
    por("queda", [x.dia], 1, "As vendas estão bem abaixo de ontem neste horário. Que tal divulgar um produto?", "Criar post", "/marketing/conteudo");
  if (x.clientesSumidos >= 5) por("sumidos", [x.dia.slice(0, 7)], 2, `${x.clientesSumidos} clientes não pedem há mais de 30 dias.`, "Chamar de volta", "/marketing");
  if (r) por("rascunhos", x.rascunhos, 2, `${s(r, "produto está", "produtos estão")} em rascunho, sem aparecer para o cliente.`, "Publicar", "/cardapio");

  return saida.sort((a, b) => a.prioridade - b.prioridade);
}

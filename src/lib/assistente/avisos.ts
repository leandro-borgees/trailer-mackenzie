// O que o assistente puxa por conta própria. Regras fixas sobre dado real: sem chamar modelo, sem custo.

export interface Aviso {
  /** muda quando a situação muda, para um aviso dispensado voltar só se for coisa nova */
  id: string;
  /** 0 = agora; 1 = hoje; 2 = quando der */
  prioridade: 0 | 1 | 2;
  texto: string;
  acao?: { rotulo: string; href: string };
}

export interface Situacao {
  /** dia da loja, aaaa-mm-dd */
  dia: string;
  atrasados: number;
  disputas: number;
  semColeta: number;
  fechadaNoHorario: boolean;
  itensEmRisco: { nomes: string[]; faixa: string } | null;
  pausados: string[];
  rascunhos: number;
  vendasHoje: number;
  /** ontem até esta mesma hora */
  vendasOntem: number;
  clientesSumidos: number;
}

const s = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const lista = (nomes: string[]) => (nomes.length <= 2 ? nomes.join(" e ") : `${nomes.slice(0, 2).join(", ")} e mais ${nomes.length - 2}`);

export function avisos(x: Situacao, base: string): Aviso[] {
  const saida: Aviso[] = [];
  const por = (id: string, prioridade: Aviso["prioridade"], texto: string, rotulo: string, caminho: string) =>
    saida.push({ id, prioridade, texto, acao: { rotulo, href: `${base}${caminho}` } });

  if (x.disputas) por(`disputa:${x.disputas}`, 0, `${s(x.disputas, "cancelamento do iFood espera", "cancelamentos do iFood esperam")} sua resposta.`, "Responder", "/pedidos");
  if (x.atrasados) por(`atraso:${x.atrasados}`, 0, `${s(x.atrasados, "pedido passou", "pedidos passaram")} do tempo prometido.`, "Ver pedidos", "/pedidos?foco=atencao");
  if (x.fechadaNoHorario) por(`fechada:${x.dia}`, 0, "A loja está fechada, mas pelo seu horário já devia estar aberta.", "Ir para o Início", "");
  if (x.semColeta) por(`coleta:${x.semColeta}`, 0, `${s(x.semColeta, "entrega pronta ainda não saiu", "entregas prontas ainda não saíram")}.`, "Despachar", "/pedidos?filtro=coleta");
  if (x.itensEmRisco)
    por(`risco:${x.dia}:${x.itensEmRisco.nomes.length}`, 1, `Antes do pico (${x.itensEmRisco.faixa}): ${lista(x.itensEmRisco.nomes)} ${x.itensEmRisco.nomes.length === 1 ? "pode acabar" : "podem acabar"}.`, "Conferir estoque", "/estoque");
  if (x.pausados.length)
    por(`pausados:${x.dia}:${x.pausados.length}`, 1, `${lista(x.pausados)} ${x.pausados.length === 1 ? "está pausado" : "estão pausados"} no cardápio. Já voltou?`, "Ver disponibilidade", "/cardapio/disponibilidade");
  // só compara com base suficiente, senão um dia fraco vira alarme
  if (x.vendasOntem >= 100 && x.vendasHoje < x.vendasOntem * 0.6)
    por(`queda:${x.dia}`, 1, "As vendas estão bem abaixo de ontem neste horário. Que tal divulgar um produto?", "Criar post", "/marketing/conteudo");
  if (x.clientesSumidos >= 5) por(`sumidos:${x.dia.slice(0, 7)}`, 2, `${x.clientesSumidos} clientes não pedem há mais de 30 dias.`, "Chamar de volta", "/marketing");
  if (x.rascunhos) por(`rascunhos:${x.rascunhos}`, 2, `${s(x.rascunhos, "produto está", "produtos estão")} em rascunho, sem aparecer para o cliente.`, "Publicar", "/cardapio");

  return saida.sort((a, b) => a.prioridade - b.prioridade);
}

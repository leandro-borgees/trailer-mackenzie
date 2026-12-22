// Operações puras no carrinho e o texto do resumo. Preço e total NÃO são calculados aqui: vêm do núcleo do banco.
import type { Cotacao, ItemRascunho, ProdutoCardapio, Rascunho } from "./tipos";

const MAX_QUANTIDADE = 20;
const MAX_ITENS = 30;

type Resultado = { itens: ItemRascunho[] } | { erro: string };

const inteiro = (v: unknown, padrao: number) => (v === undefined || v === null ? padrao : Number.isInteger(v) ? (v as number) : NaN);

/** Valida o pedido do modelo contra o cardápio DESTA loja. */
export function adicionarItem(itens: ItemRascunho[], cardapio: ProdutoCardapio[], args: Record<string, unknown>): Resultado {
  const produto = cardapio.find((p) => p.id === args.produto_id);
  if (!produto) return { erro: "Esse produto não está no cardápio desta loja. Use ver_cardapio." };
  if (!produto.disponivel) return { erro: `"${produto.nome}" está esgotado hoje.` };
  if (itens.length >= MAX_ITENS) return { erro: "O carrinho está cheio demais." };
  const quantidade = inteiro(args.quantidade, 1);
  if (!(quantidade >= 1 && quantidade <= MAX_QUANTIDADE)) return { erro: `Quantidade deve ser de 1 a ${MAX_QUANTIDADE}.` };

  let tamanho_id: string | null = null;
  if (produto.tamanhos.length) {
    const t = produto.tamanhos.find((x) => x.id === args.tamanho_id);
    if (!t) return { erro: `Pergunte o tamanho: ${produto.tamanhos.map((x) => `${x.nome} (${x.id})`).join(", ")}.` };
    tamanho_id = t.id;
  }

  const pedidas = Array.isArray(args.opcoes) ? (args.opcoes as Record<string, unknown>[]) : [];
  const opcoes: ItemRascunho["opcoes"] = [];
  for (const o of pedidas) {
    const op = produto.grupos.flatMap((g) => g.opcoes).find((x) => x.id === o?.opcao_id);
    const q = inteiro(o?.quantidade, 1);
    if (!op || !op.disponivel || !(q >= 1 && q <= MAX_QUANTIDADE)) return { erro: `Complemento inválido ou em falta em "${produto.nome}".` };
    opcoes.push({ opcao_id: op.id, quantidade: q });
  }
  for (const g of produto.grupos) {
    const n = opcoes.filter((o) => g.opcoes.some((x) => x.id === o.opcao_id)).reduce((s, o) => s + o.quantidade, 0);
    if (n < g.minimo || n > g.maximo) {
      return { erro: `Pergunte os complementos de "${g.nome}" (de ${g.minimo} a ${g.maximo}): ${g.opcoes.filter((o) => o.disponivel).map((o) => `${o.nome} (${o.id})`).join(", ")}.` };
    }
  }

  const observacoes = typeof args.observacoes === "string" ? args.observacoes.trim().slice(0, 200) || null : null;
  return { itens: [...itens, { produto_id: produto.id, tamanho_id, quantidade, observacoes, opcoes }] };
}

export function removerItem(itens: ItemRascunho[], indice: unknown): Resultado {
  if (!Number.isInteger(indice) || (indice as number) < 1 || (indice as number) > itens.length) return { erro: "Não achei esse item. Use ver_carrinho." };
  return { itens: itens.filter((_, i) => i !== (indice as number) - 1) };
}

export const reais = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

/** O resumo que o cliente confirma é escrito pelo servidor, com os números do banco. */
export function textoResumo(r: Rascunho, c: Cotacao): string {
  const linhas = c.itens.map((i) => {
    const extras = i.opcoes?.length ? ` + ${i.opcoes.map((o) => (o.quantidade > 1 ? `${o.quantidade}x ${o.nome}` : o.nome)).join(", ")}` : "";
    const obs = i.observacoes ? ` (obs: ${i.observacoes})` : "";
    return `• ${i.quantidade}x ${i.nome}${i.tamanho ? ` ${i.tamanho}` : ""}${extras}${obs}: ${reais(i.preco * i.quantidade)}`;
  });
  const e = r.entrega ?? {};
  const onde =
    r.tipoEntrega === "entrega"
      ? `Entrega em ${[e.logradouro, e.numero, e.complemento, e.bairro].filter(Boolean).join(", ")}\nTaxa de entrega: ${reais(c.taxa)}`
      : "Retirada no local";
  const pagamento = r.metodo === "pix" ? "Pix (pago aqui pelo chat)" : "Cartão (pago por um link seguro)";
  return `Confere aí teu pedido:\n${linhas.join("\n")}\n\n${onde}\nPagamento: ${pagamento}\n*Total: ${reais(c.total)}*\n\nPosso fechar? Responde *sim* 😉`;
}

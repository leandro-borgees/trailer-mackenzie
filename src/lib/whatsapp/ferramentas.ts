// Ferramentas do modelo. Nenhuma recebe loja, telefone, preço ou total: isso é sempre do servidor.
// Não existe ferramenta de confirmar pedido nem de marcar pagamento.
import { adicionarItem, removerItem, reais } from "./rascunho";
import type { Banco, Conversa, ItemRascunho } from "./tipos";

export interface Turno {
  banco: Banco;
  conversa: Conversa;
  /** o modelo pediu o resumo: o motor o escreve e envia */
  pedirResumo: boolean;
  chamarAtendente: string | null;
  /** reenviar ou trocar o pagamento de um pedido já registrado: o motor cobra e envia */
  pedirPagamento: { pedidoId: string; metodo: "pix" | "cartao" } | null;
}

export interface Ferramenta {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

const obj = (properties: Record<string, unknown> = {}, required: string[] = []) => ({ type: "object", properties, required });
const texto = { type: "string" };

export const FERRAMENTAS: Ferramenta[] = [
  { name: "ver_cardapio", description: "Cardápio da loja com ids, preços, tamanhos e complementos.", parameters: obj() },
  { name: "ver_carrinho", description: "Carrinho atual, com o número de cada item.", parameters: obj() },
  {
    name: "adicionar_item",
    description: "Põe um produto no carrinho.",
    parameters: obj(
      {
        produto_id: texto,
        tamanho_id: texto,
        quantidade: { type: "integer" },
        opcoes: { type: "array", items: obj({ opcao_id: texto, quantidade: { type: "integer" } }, ["opcao_id"]) },
        observacoes: texto,
      },
      ["produto_id"],
    ),
  },
  { name: "remover_item", description: "Tira um item pelo número mostrado no carrinho.", parameters: obj({ numero: { type: "integer" } }, ["numero"]) },
  { name: "definir_retirada", description: "O cliente vai buscar no local.", parameters: obj() },
  {
    name: "definir_entrega",
    description: "Entrega no endereço informado. A taxa é calculada pelo sistema.",
    parameters: obj({ cep: texto, numero: texto, logradouro: texto, bairro: texto, complemento: texto, referencia: texto }, ["cep", "numero"]),
  },
  { name: "definir_pagamento", description: "Forma de pagamento online.", parameters: obj({ metodo: { type: "string", enum: ["pix", "cartao"] } }, ["metodo"]) },
  { name: "resumo_pedido", description: "Manda ao cliente o resumo com o total para ele confirmar.", parameters: obj() },
  {
    name: "enviar_pagamento",
    description: "Reenvia o pagamento (ou troca a forma) de um pedido JÁ registrado que aguarda pagamento.",
    parameters: obj({ metodo: { type: "string", enum: ["pix", "cartao"] } }, ["metodo"]),
  },
  { name: "status_pedido", description: "Situação real do último pedido deste cliente.", parameters: obj() },
  { name: "chamar_atendente", description: "Passa a conversa para uma pessoa da loja.", parameters: obj({ motivo: texto }, ["motivo"]) },
];

const limpar = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

const STATUS: Record<string, string> = {
  aguardando_pagamento: "aguardando pagamento (ainda não foi confirmado)",
  recebido: "pago, em preparo",
  em_preparo: "pago, em preparo",
  finalizado: "pronto",
  retirado: "concluído",
  cancelado: "cancelado",
};

export async function executarFerramenta(t: Turno, nome: string, args: Record<string, unknown>): Promise<unknown> {
  const { banco, conversa } = t;
  const itens = async (): Promise<ItemRascunho[]> => (await banco.rascunhoAberto(conversa.id))?.itens ?? [];

  switch (nome) {
    case "ver_cardapio":
      return (await banco.cardapio(conversa.lojaId)).map((p) => ({
        id: p.id,
        nome: p.nome,
        descricao: p.descricao,
        categoria: p.categoria,
        preco: reais(p.preco),
        ...(p.promocao > 0 && { promocao_percentual: p.promocao }),
        ...(!p.disponivel && { esgotado: true }),
        ...(p.tamanhos.length && { tamanhos: p.tamanhos.map((x) => ({ ...x, preco: reais(x.preco) })) }),
        ...(p.grupos.length && { complementos: p.grupos }),
      }));
    case "ver_carrinho": {
      const [lista, cardapio] = [await itens(), await banco.cardapio(conversa.lojaId)];
      return lista.map((i, n) => {
        const p = cardapio.find((x) => x.id === i.produto_id);
        return {
          numero: n + 1,
          produto: p?.nome ?? "(saiu do cardápio)",
          tamanho: p?.tamanhos.find((x) => x.id === i.tamanho_id)?.nome,
          quantidade: i.quantidade,
          complementos: i.opcoes.map((o) => p?.grupos.flatMap((g) => g.opcoes).find((x) => x.id === o.opcao_id)?.nome),
          observacoes: i.observacoes,
        };
      });
    }
    case "adicionar_item":
    case "remover_item": {
      const r = nome === "adicionar_item" ? adicionarItem(await itens(), await banco.cardapio(conversa.lojaId), args) : removerItem(await itens(), args.numero);
      if ("erro" in r) return r;
      await banco.salvarRascunho(conversa.id, { itens: r.itens });
      return { ok: true, itens_no_carrinho: r.itens.length };
    }
    case "definir_retirada":
      await banco.salvarRascunho(conversa.id, { tipoEntrega: "retirada", entrega: null, taxa: 0, distancia: null });
      return { ok: true };
    case "definir_entrega": {
      const entrada = {
        cep: limpar(args.cep, 9),
        numero: limpar(args.numero, 12),
        logradouro: limpar(args.logradouro, 120),
        bairro: limpar(args.bairro, 80),
      };
      if (!entrada.cep || !entrada.numero) return { erro: "Peça o CEP e o número." };
      const c = await banco.cotarEntrega(conversa.lojaId, entrada);
      if (!c.ok) return { erro: c.mensagem };
      const entrega = { ...c.endereco, numero: entrada.numero, complemento: limpar(args.complemento, 80) || null, referencia: limpar(args.referencia, 120) || null };
      await banco.salvarRascunho(conversa.id, { tipoEntrega: "entrega", entrega, taxa: c.taxa, distancia: c.distancia });
      return { ok: true, taxa: reais(c.taxa), endereco: entrega };
    }
    case "definir_pagamento":
      if (args.metodo !== "pix" && args.metodo !== "cartao") return { erro: "Só pix ou cartão (online)." };
      await banco.salvarRascunho(conversa.id, { metodo: args.metodo });
      return { ok: true };
    case "resumo_pedido": {
      const r = await banco.rascunhoAberto(conversa.id);
      if (!r?.itens.length) return { erro: "O carrinho está vazio." };
      if (!r.metodo) return { erro: "Antes pergunte: Pix ou cartão?" };
      t.pedirResumo = true;
      return { ok: true, aviso: "O sistema vai enviar o resumo agora. Não escreva o resumo nem o total." };
    }
    case "enviar_pagamento": {
      if (args.metodo !== "pix" && args.metodo !== "cartao") return { erro: "Só pix ou cartão (online)." };
      const p = await banco.ultimoPedido(conversa.id);
      if (p?.status !== "aguardando_pagamento") return { erro: "Não há pedido aguardando pagamento." };
      t.pedirPagamento = { pedidoId: p.pedidoId, metodo: args.metodo };
      return { ok: true, aviso: "O sistema vai enviar o pagamento agora. Não escreva código nem link." };
    }
    case "status_pedido": {
      const p = await banco.ultimoPedido(conversa.id);
      return p ? { status: STATUS[p.status] ?? p.status } : { status: "nenhum pedido encontrado" };
    }
    case "chamar_atendente":
      t.chamarAtendente = limpar(args.motivo, 200) || "Cliente pediu atendimento";
      return { ok: true };
    default:
      return { erro: "Ferramenta desconhecida." };
  }
}

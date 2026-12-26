// Pedidos fictícios cobrindo os estados do quadro, do histórico e da conta do cliente.
// Só servidor (os horários são relativos ao momento da leitura).
import type { ContaParaNome } from "@/lib/integracoes/nomes";
import type { Disputa, PedidoAdmin, PedidoItem } from "@/lib/types";
import { perfilMock } from "@/lib/mock/perfil";

const ha = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const daqui = (min: number) => ha(-min);

const endereco = { cep: "05322000", logradouro: "Av. das Flores", numero: "120", complemento: "Apto 31", bairro: "Centro", cidade: "São Paulo", uf: "SP", referencia: "Portão azul", lat: -23.54, lng: -46.74, precisao: "rua" as const };

type Item = [nome: string, quantidade: number, preco: number, observacoes?: string];

function pedido(id: string, minutos: number, itens: Item[], extra: Partial<PedidoAdmin>): PedidoAdmin {
  const lista: PedidoItem[] = itens.map(([nome, quantidade, preco, observacoes], i) => ({
    id: `${id}-${i}`,
    pedido_id: id,
    produto_id: "burger-classico",
    nome_produto_no_momento: nome,
    tamanho_nome: null,
    quantidade,
    preco_no_momento: preco,
    observacoes: observacoes ?? null,
  }));
  return {
    id,
    loja_id: "mock-loja",
    cliente_id: "demo-outro",
    cliente_nome: "Cliente Demonstração",
    cliente_celular: "(11) 90000-0001",
    status: "em_preparo",
    valor_total: Math.round((lista.reduce((s, i) => s + i.preco_no_momento * i.quantidade, 0) + (extra.taxa_entrega ?? 0)) * 100) / 100,
    pagamento_gateway: "mercado_pago",
    pagamento_metodo: "pix",
    pagamento_referencia: null,
    origem: "proprio",
    tipo_entrega: "retirada",
    criado_em: ha(minutos),
    atualizado_em: ha(minutos),
    itens: lista,
    ...extra,
  };
}

const ifood = (tipo: "entrega" | "retirada", conta: "a" | "b", codigo: string): Partial<PedidoAdmin> => ({
  origem: "ifood",
  cliente_id: null,
  origem_codigo: codigo,
  integracao_id: `conta-ifood-${conta}`,
  origem_nome: conta === "a" ? "Centro" : "Shopping",
  pagamento_gateway: "ifood",
  origem_dados: { tipo, entregue_por: tipo === "entrega" ? "MERCHANT" : null, endereco: tipo === "entrega" ? "Rua Exemplo, 45 - Centro, São Paulo/SP" : null, pagamento: "Pago no app" },
});

/** como no banco: cada pedido tem um número curto, a partir de 1001 */
export function demoPedidos(): PedidoAdmin[] {
  return listaDemo().map((p, i) => ({ ...p, numero: 1042 - i }));
}

function listaDemo(): PedidoAdmin[] {
  return [
    // Novos (99Food com aceite manual)
    pedido("a1f08458", 4, [["Cheeseburger Bacon", 2, 31]], { status: "recebido", origem: "99food", cliente_id: null, origem_codigo: "8458", cliente_nome: "Mariana Costa", integracao_id: "conta-99", origem_dados: { tipo: "entrega", pagamento: "Pago no app" } }),
    // Em preparo: no prazo, atrasado, com observação e disputa
    pedido("b2e18451", 7, [["Bacon Burger", 1, 38.9, "Sem cebola"]], { ...ifood("entrega", "a", "8451"), cliente_nome: "Rafael Martins", pronto_estimado_em: daqui(13) }),
    pedido("f7a18459", 1, [["Cheeseburger Clássico", 2, 32.9]], { status: "recebido", recebimento_pendente: true, pagamento_gateway: "na_entrega", pagamento_metodo: "dinheiro", troco_para: 100, cliente_nome: "Rafael Nunes" }),
    pedido("c3d28452", 33, [["Duplo Cheddar", 1, 44.9], ["Suco Natural", 2, 9.9]], { cliente_nome: "Carla Mendes", pronto_estimado_em: ha(13), pagamento_metodo: "credito" }),
    pedido("d4c38454", 6, [["Cheeseburger Clássico", 1, 32.9]], { ...ifood("retirada", "b", "8454"), cliente_nome: "Bruno Almeida", pronto_estimado_em: daqui(9) }),
    pedido("e5b48455", 11, [["Frango Grill", 2, 27.9]], { cliente_id: perfilMock.id, cliente_nome: "Camila Rocha", tipo_entrega: "entrega", entrega_status: "aguardando_despacho", endereco_entrega: endereco, taxa_entrega: 7, distancia_km: 2.3, pronto_estimado_em: daqui(8) }),
    // Outros canais (conferem filtros e identificação): Keeta, segunda conta e WhatsApp
    pedido("a3148456", 3, [["Burger Fresh", 1, 22.9]], { origem: "keeta" as PedidoAdmin["origem"], cliente_id: null, origem_codigo: "8456", cliente_nome: "Diego Ramos", pronto_estimado_em: daqui(17) }),
    pedido("b5248458", 2, [["Frango Grill", 2, 27.9]], { origem: "balcao", cliente_id: null, cliente_nome: "Mesa do João", pagamento_metodo: "dinheiro", pronto_estimado_em: daqui(18) }),
    pedido("a4248457", 5, [["Brownie", 2, 12.9]], { canal: "whatsapp" as PedidoAdmin["canal"], cliente_nome: "Aline Barros", pronto_estimado_em: daqui(15) }),
    // Prontos: entrega própria, iFood com entrega da loja e retirada no balcão
    pedido("f6a58449", 19, [["Burger da Casa", 1, 49.9]], { ...ifood("entrega", "b", "8449"), status: "finalizado", cliente_nome: "Fernanda Oliveira", pronto_em: ha(3) }),
    pedido("a7958450", 18, [["Cheeseburger Clássico", 1, 32.9]], { status: "finalizado", cliente_id: perfilMock.id, cliente_nome: "Eduardo Silva", pronto_em: ha(2) }),
    pedido("b8868447", 24, [["Burger Fresh", 2, 22.9]], { status: "finalizado", cliente_nome: "Juliana Prado", tipo_entrega: "entrega", entrega_status: "aguardando_despacho", endereco_entrega: endereco, taxa_entrega: 7, pronto_em: ha(9), pronto_estimado_em: ha(4) }),
    // Em entrega
    pedido("c9778448", 41, [["Duplo Bacon", 1, 57.9]], { status: "finalizado", cliente_id: perfilMock.id, cliente_nome: "Renata Souza", tipo_entrega: "entrega", entrega_status: "a_caminho", endereco_entrega: endereco, taxa_entrega: 8, pronto_em: ha(20), saiu_em: ha(8), pronto_estimado_em: daqui(12), entrega_dados: { responsavel: "Marcos" } }),
    // Encerrados (histórico), com alguns de ontem pra comparar
    pedido("d1768431", 1420, [["Cheeseburger Bacon", 2, 31]], { status: "retirado", origem: "99food", cliente_id: null, pronto_em: ha(1398), concluido_em: ha(1380) }),
    pedido("d2868430", 1460, [["Duplo Cheddar", 2, 44.9]], { ...ifood("entrega", "a", "8430"), status: "retirado", pronto_em: ha(1440), concluido_em: ha(1420) }),
    pedido("d0668440", 190, [["Brownie", 3, 12.9]], { status: "retirado", cliente_id: perfilMock.id, cliente_nome: "Camila Rocha", concluido_em: ha(160) }),
    pedido("e1558432", 1500, [["Refrigerante Lata", 4, 6.5]], { status: "retirado", cliente_nome: "Patrícia Alves", pagamento_metodo: "debito", concluido_em: ha(1470) }),
    pedido("f2448421", 2900, [["Frango Crocante", 1, 25.9]], { status: "cancelado", cliente_id: perfilMock.id, cliente_nome: "Camila Rocha" }),
  ];
}

/** Pedidos da conta do cliente: inclui Pix gerado e não pago. */
export function demoPedidosDoCliente(): PedidoAdmin[] {
  return [
    pedido("a9999999", 3, [["Cheeseburger Clássico", 1, 32.9]], { status: "aguardando_pagamento", cliente_id: perfilMock.id }),
    ...demoPedidos().filter((p) => p.cliente_id === perfilMock.id),
  ];
}

export function demoDisputas(): Disputa[] {
  return [{ id: "disputa-1", pedido_id: "b2e18451", pedido_origem_id: "demo", acao: "CANCELLATION", mensagem: "Cliente pediu para cancelar (demonstração).", expira_em: daqui(6), acao_timeout: "ACCEPT_CANCELLATION", status: "pendente" }];
}

export const demoContas: ContaParaNome[] = [
  { id: "conta-ifood-a", provedor: "ifood", nome_curto: "Centro", merchant_nome: "Demo Centro", ativa: true },
  { id: "conta-ifood-b", provedor: "ifood", nome_curto: "Shopping", merchant_nome: "Demo Shopping", ativa: true },
  { id: "conta-99", provedor: "99food", nome_curto: null, merchant_nome: "Demo 99", ativa: true },
];

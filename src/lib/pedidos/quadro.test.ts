import { describe, expect, it } from "vitest";
import { combinaBusca, etapaDoPedido, falhasObsoletas, itensDeAtencao, lembreteEmbalagem, ordenarEtapa } from "./quadro";
import type { Disputa, PedidoAdmin, PedidoItem } from "@/lib/types";

const agora = Date.parse("2026-12-17T15:00:00Z");
const em = (min: number) => new Date(agora + min * 60_000).toISOString();

function pedido(extra: Partial<PedidoAdmin> = {}): PedidoAdmin {
  return {
    id: "ab154b94-0000-0000-0000-000000000000",
    cliente_id: null,
    status: "em_preparo",
    valor_total: 10,
    pagamento_gateway: "mercado_pago",
    pagamento_metodo: "pix",
    pagamento_referencia: null,
    criado_em: em(-10),
    atualizado_em: em(-10),
    itens: [],
    cliente_nome: "João",
    ...extra,
  };
}
const item = (nome: string, quantidade = 1): PedidoItem => ({
  id: nome,
  pedido_id: "x",
  produto_id: null,
  nome_produto_no_momento: nome,
  tamanho_nome: null,
  quantidade,
  preco_no_momento: 1,
  observacoes: null,
});
const disputa = (pedidoId: string): Disputa => ({
  id: "d1",
  pedido_id: pedidoId,
  pedido_origem_id: "o",
  acao: null,
  mensagem: null,
  expira_em: em(7),
  acao_timeout: null,
  status: "pendente",
});

describe("etapaDoPedido", () => {
  it("segue o status real", () => {
    expect(etapaDoPedido(pedido())).toBe("preparo");
    expect(etapaDoPedido(pedido({ status: "recebido" }))).toBe("preparo");
    expect(etapaDoPedido(pedido({ status: "finalizado" }))).toBe("pronto");
    expect(etapaDoPedido(pedido({ status: "retirado" }))).toBeNull();
    expect(etapaDoPedido(pedido({ status: "cancelado" }))).toBeNull();
  });
  it("só vai pra Em entrega quando a loja controla a saída", () => {
    const saiu = { status: "finalizado", entrega_status: "a_caminho" } as const;
    expect(etapaDoPedido(pedido({ ...saiu, tipo_entrega: "entrega" }))).toBe("entrega");
    expect(etapaDoPedido(pedido({ ...saiu, origem: "ifood", origem_dados: { tipo: "entrega", entregue_por: "MERCHANT" } }))).toBe("entrega");
    expect(etapaDoPedido(pedido({ ...saiu, origem: "ifood", origem_dados: { tipo: "entrega", entregue_por: "IFOOD" } }))).toBe("pronto");
  });
  it("pedido ativo de ontem continua na fila", () => {
    expect(etapaDoPedido(pedido({ criado_em: em(-60 * 30) }))).toBe("preparo");
  });
});

describe("ordenarEtapa", () => {
  it("disputa, depois prazo mais curto, depois chegada", () => {
    const semPrazoVelho = pedido({ id: "velho", criado_em: em(-90) });
    const semPrazoNovo = pedido({ id: "novo", criado_em: em(-5) });
    const urgente = pedido({ id: "urgente", pronto_estimado_em: em(2) });
    const folgado = pedido({ id: "folgado", pronto_estimado_em: em(25) });
    const emDisputa = pedido({ id: "disputa", pronto_estimado_em: em(40) });
    const ids = ordenarEtapa([semPrazoNovo, folgado, semPrazoVelho, emDisputa, urgente], [disputa("disputa")]).map((p) => p.id);
    expect(ids).toEqual(["disputa", "urgente", "folgado", "velho", "novo"]);
  });
});

describe("combinaBusca", () => {
  const ifood = pedido({ id: "11111111-a", origem: "ifood", origem_codigo: "1842" });
  const keeta = pedido({ id: "22222222-b", origem: "keeta", origem_codigo: "1842" });
  it("o mesmo código em dois canais devolve os dois", () => {
    expect([ifood, keeta].filter((p) => combinaBusca(p, "#1842"))).toHaveLength(2);
  });
  it("aceita com ou sem #, e com o nome do canal", () => {
    for (const q of ["1842", "#1842", "iFood #1842"]) expect(combinaBusca(ifood, q)).toBe(true);
  });
  it("código interno casa pelo começo", () => {
    expect(combinaBusca(pedido(), "#ab154b94")).toBe(true);
    expect(combinaBusca(pedido(), "154b")).toBe(false);
  });
  it("nome ignora acento", () => {
    expect(combinaBusca(pedido(), "joao")).toBe(true);
    expect(combinaBusca(pedido(), "maria")).toBe(false);
  });
});

describe("itensDeAtencao", () => {
  it("lista falha, disputa, atrasado e perto do prazo", () => {
    const pedidos = [
      pedido({ id: "atrasado", pronto_estimado_em: em(-3) }),
      pedido({ id: "perto", pronto_estimado_em: em(4) }),
      pedido({ id: "ok", pronto_estimado_em: em(20) }),
      pedido({ id: "disputa", status: "finalizado" }),
      pedido({ id: "falha", status: "finalizado" }),
    ];
    const r = itensDeAtencao(pedidos, [disputa("disputa")], { falha: "O iFood não aceitou" }, agora);
    expect(r.map((i) => `${i.tipo}:${i.pedidoId}`)).toEqual(["falha:falha", "disputa:disputa", "atrasado:atrasado", "perto:perto"]);
  });
  it("pedido pronto não conta como atrasado", () => {
    expect(itensDeAtencao([pedido({ status: "finalizado", pronto_estimado_em: em(-30) })], [], {}, agora)).toEqual([]);
  });
});

describe("falhasObsoletas", () => {
  it("mantém a falha do pedido parado e descarta a do que outro operador avançou", () => {
    const antes = { status: "em_preparo" };
    const pedidos = [pedido({ id: "parado" }), pedido({ id: "andou", status: "finalizado" }), pedido({ id: "fim", status: "cancelado" })];
    expect(falhasObsoletas({ parado: antes, andou: antes, fim: antes }, pedidos)).toEqual(["andou", "fim"]);
  });
});

describe("lembreteEmbalagem", () => {
  it("conta bebidas e sobremesas", () => {
    expect(lembreteEmbalagem(pedido({ itens: [item("X-Bacon"), item("Refrigerante lata", 2), item("Brownie")] }))).toBe("Conferir 2 bebidas e 1 sobremesa");
  });
  it("conta complemento e ignora 'sem ...'", () => {
    const combo = { ...item("Combo", 2), opcoes: [{ nome: "Coca-Cola", quantidade: 1, preco: 0 }, { nome: "Sem suco", quantidade: 1, preco: 0 }] };
    expect(lembreteEmbalagem(pedido({ itens: [combo] }))).toBe("Conferir 2 bebidas");
  });
  it("sem nada reconhecido não avisa", () => {
    expect(lembreteEmbalagem(pedido({ itens: [item("X-Salada"), item("Batata média")] }))).toBeNull();
  });
});

it("a pagar na entrega espera o aceite em novos; depois de aceito segue o fluxo normal", () => {
  const p = { status: "recebido", tipo_entrega: "retirada", origem: "proprio", origem_dados: null, entrega_status: null, recebimento_pendente: true } as const;
  expect(etapaDoPedido(p)).toBe("novos");
  expect(etapaDoPedido({ ...p, status: "em_preparo" })).toBe("preparo");
  expect(etapaDoPedido({ ...p, recebimento_pendente: false })).toBe("preparo");
});


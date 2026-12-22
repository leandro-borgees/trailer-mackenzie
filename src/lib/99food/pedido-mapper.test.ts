import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { assinaturaValida } from "./assinatura";
import { parseJson99 } from "./json";
import { motivosPara } from "./motivos";
import { mapearPedido99, quemCancelou } from "./pedido-mapper";

// Dados inventados pro teste.
const base = (extra: Record<string, unknown>) => ({
  order_info: {
    order_id: "1234567890123456789",
    order_index: 7,
    create_time: 1700000000,
    order_items: [{ app_item_id: "x", name: "Lanche", amount: 2, total_price: 3000, remark: "sem cebola" }],
    ...extra,
  },
});

describe("parseJson99", () => {
  it("mantém ids de 64 bits e não mexe em texto nem em números comuns", () => {
    const r = parseJson99('{"id":9223372036854775807,"n":12.5,"t":"a \\" 12345678901234567890","l":[1234567890123456789,3]}');
    expect(r).toEqual({ id: "9223372036854775807", n: 12.5, t: 'a " 12345678901234567890', l: ["1234567890123456789", 3] });
  });
});

describe("assinaturaValida", () => {
  const sign = createHash("md5").update("corpo" + "segredo").digest("hex");
  it("aceita a assinatura certa e recusa o resto", () => {
    expect(assinaturaValida("corpo", sign, "segredo")).toBe(true);
    expect(assinaturaValida("corpo!", sign, "segredo")).toBe(false);
    expect(assinaturaValida("corpo", null, "segredo")).toBe(false);
  });
});

describe("mapearPedido99", () => {
  it("entrega da loja em dinheiro", () => {
    const p = mapearPedido99(
      base({
        delivery_type: 2,
        pay_channel: 153,
        change_for: 5000,
        need_cutlery: true,
        price: { customer_need_paying_money: 3500, delivery_price: 500, others_fees: { service_price: 100 } },
        promotions: [{ promo_discount: 1000, shop_subside_price: 400 }],
        receive_address: { first_name: "Ana", last_name: "Teste", uid: 9, street_name: "Rua A", street_number: "10", locator: "555" },
      }),
    )!;
    expect(p.valor_total).toBe(35);
    expect(p.codigo).toBe("7");
    expect(p.itens[0]).toMatchObject({ quantidade: 2, preco_unitario: 15, observacoes: "sem cebola" });
    expect(p.dados.pagamento).toBe("Dinheiro: cobrar R$ 35,00 na entrega (troco para R$ 50,00)");
    expect(p.dados).toMatchObject({ entregue_por: "MERCHANT", localizador: "555", taxa_entrega: 5, taxa_servico: 1, talheres: true });
    expect(p.dados.cupom).toMatchObject({ valor: 10, loja: 4, plataforma: 6 });
  });

  it("entrega da 99 aparece paga, sem código e sem o texto mascarado", () => {
    const p = mapearPedido99(
      base({
        delivery_type: 1,
        pay_channel: 153,
        change_for: 5000,
        handover_code: "5000",
        price: {},
        receive_address: { first_name: "Ana", last_name: "privacy protection", uid: 0, street_name: "Rua A", house_number: "privacy protection", locator: "555" },
      }),
    )!;
    expect(p.nome).toBe("Ana");
    expect(p.dados).toMatchObject({ pagamento: "Pago online na 99Food", endereco: "Rua A", localizador: null, cliente_externo_id: null });
  });

  it("retirada mostra o código de retirada e não tem endereço", () => {
    const p = mapearPedido99(base({ fulfillment_mode: 1, pay_channel: 150, takeaway_code: "4321", price: { real_pay_price: 3000 } }))!;
    expect(p.dados).toMatchObject({ tipo: "retirada", codigo_retirada: "4321", endereco: null });
    expect(p.valor_total).toBe(30);
  });

  it("usa o endereço por extenso quando a rua não vem separada", () => {
    const p = mapearPedido99(base({ delivery_type: 2, receive_address: { street_name: "", poi_address: "Rua B, 20 - Centro", house_number: " 12", city: "Cidade" } }))!;
    expect(p.dados.endereco).toBe("Rua B, 20 - Centro · 12");
  });

  it("sem total pago, soma itens, entrega (já líquida de desconto) e taxa de serviço", () => {
    const p = mapearPedido99(base({ delivery_type: 1, price: { order_price: 3000, delivery_price: 300, delivery_discount: 100, others_fees: { service_price: 150 } } }))!;
    expect(p.valor_total).toBe(34.5);
  });

  it("maquininha na entrega da loja não aparece como pago", () => {
    const p = mapearPedido99(base({ delivery_type: 2, pay_method: 2, pay_channel: 263, price: { customer_need_paying_money: 3000 } }))!;
    expect(p.dados.pagamento).toBe("Maquininha: cobrar R$ 30,00 na entrega");
  });

  it("separa taxa de pedido mínimo e gorjeta, completa o CPF e lê observação em lista", () => {
    const p = mapearPedido99(
      base({
        price: { others_fees: { small_order_price: 200, total_tip_money: 300 } },
        receive_address: { cpf: 1234567890 },
        order_items: [{ name: "Lanche", amount: 1, total_price: 1000, remark: [{ value: "sem sal" }, "bem passado"] }],
      }),
    )!;
    expect(p.dados).toMatchObject({ taxa_pedido_minimo: 2, gorjeta: 3, documento: "01234567890" });
    expect(p.itens[0].observacoes).toBe("sem sal | bem passado");
  });

  it("sem resumo de promoções, usa as dos itens", () => {
    const p = mapearPedido99(
      base({ order_items: [{ name: "Lanche", amount: 1, total_price: 1000, promotion_detail: { promo_discount: 500, shop_subside_price: 200 } }] }),
    )!;
    expect(p.dados.cupom).toMatchObject({ valor: 5, loja: 2, plataforma: 3 });
  });

  it("cupom sem detalhe não diz quem pagou e não é descontado duas vezes", () => {
    const p = mapearPedido99(
      base({ price: { order_price: 5000, items_discount: 1000, delivery_price: 500, others_fees: { coupon_discount: 400, total_tip_money: 100 } } }),
    )!;
    expect(p.valor_total).toBe(46);
    expect(p.dados.cupom).toMatchObject({ valor: 4, loja: 0, plataforma: 0 });
  });

  it("link de confirmação só na entrega da loja e só da 99", () => {
    const com = (delivery_type: number, handover_page_url: string) =>
      mapearPedido99(base({ delivery_type, receive_address: { handover_page_url } }))!.dados.link_confirmacao;
    expect(com(2, "https://food-b-h5.99app.com/pt-BR/v2/x")).toBe("https://food-b-h5.99app.com/pt-BR/v2/x");
    expect(com(1, "https://food-b-h5.99app.com/pt-BR/v2/x")).toBeNull();
    expect(com(2, "https://99app.com.exemplo.net/x")).toBeNull();
  });

  it("sem id não vira pedido", () => {
    expect(mapearPedido99({ order_info: {} })).toBeNull();
  });
});

describe("cancelamento", () => {
  it("identifica quem cancelou", () => {
    expect(quemCancelou({ order_info: { status: 901 } })).toBe("CONSUMER");
    expect(quemCancelou({ status: 921 })).toBe("RESTAURANT");
    expect(quemCancelou({ status: 200 })).toBeNull();
  });
  it("motivos de entrega da loja não aparecem na entrega da 99", () => {
    expect(motivosPara(false).map((m) => m.codigo)).not.toContain("1071");
    expect(motivosPara(true).map((m) => m.codigo)).toContain("1071");
  });
});

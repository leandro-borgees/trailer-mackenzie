import { describe, expect, it } from "vitest";
import { ErroIfood } from "./config";
import { classificarEventoEntrega, enderecoDoEvento, montarPedidoExterno, resumirCotacao, telefoneParaIfood, traduzirErroShipping, type EntradaPedidoExterno } from "./shipping-corpo";

const base = (): EntradaPedidoExterno => ({
  nome: "João Silva",
  celular: "(11) 99999-8888",
  endereco: { cep: "01310-100", logradouro: "Avenida Paulista", numero: "100", bairro: "Bela Vista", cidade: "São Paulo", uf: "sp", lat: -23.5505, lng: -46.6333 },
  itens: [{ id: "8f0486e4-f2be-400c-86ea-b963dbff5997", nome: "Hambúrguer", quantidade: 2, precoUnitario: 12.5 }],
  taxaEntrega: 5.99,
  quoteId: "57cd1046-2e06-446f-a2dd-18a518212c3c",
  preparoSegundos: 900,
});

describe("telefoneParaIfood", () => {
  it("aceita máscara, +55 e só dígitos", () => {
    expect(telefoneParaIfood("(11) 99999-8888")).toEqual({ countryCode: "55", areaCode: "11", number: "999998888", type: "CUSTOMER" });
    expect(telefoneParaIfood("+55 11 99999-8888")?.number).toBe("999998888");
    expect(telefoneParaIfood("1133334444")?.number).toBe("33334444");
  });
  it("recusa curto, sem DDD válido e vazio", () => {
    expect(telefoneParaIfood("99999")).toBeNull();
    expect(telefoneParaIfood("0199998888")).toBeNull();
    expect(telefoneParaIfood(null)).toBeNull();
  });
});

describe("montarPedidoExterno", () => {
  it("monta o corpo conforme a documentação e NÃO manda payments (pago online)", () => {
    const c = montarPedidoExterno(base());
    expect(c).not.toHaveProperty("payments");
    expect(c.customer).toEqual({ name: "João Silva", phone: { countryCode: "55", areaCode: "11", number: "999998888", type: "CUSTOMER" } });
    expect(c.delivery.merchantFee).toBe(5.99);
    expect(c.delivery.quoteId).toBe("57cd1046-2e06-446f-a2dd-18a518212c3c");
    expect(c.delivery.preparationTime).toBe(900);
    expect(c.delivery.deliveryAddress).toMatchObject({ postalCode: "01310100", streetName: "Avenida Paulista", state: "SP", country: "BR", coordinates: { latitude: -23.5505, longitude: -46.6333 } });
    expect(c.items[0]).toEqual({ id: "8f0486e4-f2be-400c-86ea-b963dbff5997", name: "Hambúrguer", quantity: 2, unitPrice: 12.5, price: 25, optionsPrice: 0, totalPrice: 25 });
  });
  it("corta os campos nos limites do iFood (nome 50, rua 50, item 50, complemento 50, referência 70, displayId 4)", () => {
    const e = base();
    e.nome = "N".repeat(80);
    e.endereco.logradouro = "R".repeat(80);
    e.endereco.complemento = "C".repeat(80);
    e.endereco.referencia = "F".repeat(100);
    e.itens[0].nome = "I".repeat(80);
    e.codigoCurto = "ABCDEFG";
    const c = montarPedidoExterno(e);
    expect(c.customer.name).toHaveLength(50);
    expect(c.delivery.deliveryAddress.streetName).toHaveLength(50);
    expect(c.delivery.deliveryAddress.complement).toHaveLength(50);
    expect(c.delivery.deliveryAddress.reference).toHaveLength(70);
    expect(c.items[0].name).toHaveLength(50);
    expect(c.displayId).toBe("ABCD");
  });
  it("sem tempo de preparo não manda preparationTime (alocação imediata)", () => {
    const e = base();
    e.preparoSegundos = 0;
    expect(montarPedidoExterno(e).delivery).not.toHaveProperty("preparationTime");
  });
  it("não deixa erro de centavos (0,1 + 0,2)", () => {
    const e = base();
    e.itens = [{ id: "a", nome: "x", quantidade: 3, precoUnitario: 0.1 }];
    expect(montarPedidoExterno(e).items[0].price).toBe(0.3);
  });
  it.each([
    ["telefone inválido", (e: EntradaPedidoExterno) => (e.celular = "123"), /telefone/i],
    ["CEP inválido", (e: EntradaPedidoExterno) => (e.endereco.cep = "123"), /CEP/],
    ["sem coordenadas", (e: EntradaPedidoExterno) => (e.endereco.lat = NaN), /localiza/i],
    ["sem bairro", (e: EntradaPedidoExterno) => (e.endereco.bairro = ""), /incompleto/i],
    ["sem itens", (e: EntradaPedidoExterno) => (e.itens = []), /itens/i],
  ])("recusa com mensagem clara: %s", (_n, muda, msg) => {
    const e = base();
    muda(e);
    expect(() => montarPedidoExterno(e)).toThrow(msg);
  });
});

describe("resumirCotacao", () => {
  const ok = { id: "q1", expirationAt: "2026-12-22T10:00:00Z", distance: 3000, preparationTime: 60, quote: { grossValue: 7.99, discount: 0, raise: 0, netValue: 7.99 }, deliveryTime: { min: 1200, max: 1800 } };
  it("converte unidades (m→km, s→min) e guarda o id da cotação", () => {
    expect(resumirCotacao(ok)).toEqual({ quoteId: "q1", valorFrete: 7.99, distanciaKm: 3, prazoMinMin: 20, prazoMaxMin: 30, expiraEm: "2026-12-22T10:00:00Z", preparoSugeridoSeg: 60 });
  });
  it("sem netValue calcula bruto − desconto + acréscimo", () => {
    expect(resumirCotacao({ ...ok, quote: { grossValue: 10, discount: 2, raise: 1 } })?.valorFrete).toBe(9);
  });
  it("formato inesperado = null (nunca inventa valor)", () => {
    expect(resumirCotacao(null)).toBeNull();
    expect(resumirCotacao({ ...ok, id: "" })).toBeNull();
    expect(resumirCotacao({ ...ok, quote: {} })).toBeNull();
    expect(resumirCotacao({ ...ok, deliveryTime: undefined })).toBeNull();
  });
});

describe("traduzirErroShipping", () => {
  const e400 = (code: string) => new ErroIfood("x", 502, 400, { code });
  it("traduz os códigos do Shipping", () => {
    expect(traduzirErroShipping(e400("MerchantEasyDeliveryDisabled"), "x")?.mensagem).toMatch(/Serviços/);
    expect(traduzirErroShipping(e400("HighDemand"), "x")?.status).toBe(422);
    expect(traduzirErroShipping(e400("ServiceAreaMismatch"), "x")?.mensagem).toMatch(/área/);
  });
  it("código desconhecido cai na tradução genérica do iFood", () => {
    expect(traduzirErroShipping(new ErroIfood("x", 502, 404), "o pedido")?.mensagem).toMatch(/não encontrou/);
  });
  it("erro nosso não é traduzido", () => {
    expect(traduzirErroShipping(new Error("boom"), "x")).toBeNull();
  });
});

describe("classificarEventoEntrega", () => {
  it("reconhece os eventos documentados pelo fullCode", () => {
    expect(classificarEventoEntrega({ fullCode: "DELIVERY_IN_TRANSIT" })).toEqual({ tipo: "em_transito" });
    expect(classificarEventoEntrega({ fullCode: "DELIVERY_CONCLUDED" })).toEqual({ tipo: "concluida" });
    expect(classificarEventoEntrega({ fullCode: "ASSIGN_DRIVER" })).toEqual({ tipo: "motorista_atribuido" });
    expect(classificarEventoEntrega({ code: "DELIVERY_ADDRESS_CHANGE_REQUESTED" })).toEqual({ tipo: "endereco", etapa: "pedido" });
  });
  it("lê o código de entrega de metadata.CODE", () => {
    expect(classificarEventoEntrega({ fullCode: "DELIVERY_DROP_CODE_REQUESTED", metadata: { CODE: "1234" } })).toEqual({ tipo: "codigo_entrega", codigo: "1234" });
    expect(classificarEventoEntrega({ fullCode: "DELIVERY_DROP_CODE_REQUESTED" })).toEqual({ tipo: "codigo_entrega", codigo: null });
  });
  it("evento de pedido (PLC, CFM…) e desconhecido não são de entrega", () => {
    expect(classificarEventoEntrega({ code: "PLC", fullCode: "PLACED" })).toBeNull();
    expect(classificarEventoEntrega({})).toBeNull();
  });
});

describe("endereço novo da mudança aceita", () => {
  const address = { streetName: "Rua Principal", streetNumber: "52", complement: "Casa 2", reference: "Ref", neighborhood: "Bujari", city: "Bujari", state: "AC", coordinates: { latitude: -9.8, longitude: -67.9 } };

  it("vem no evento de aceite", () => {
    expect(classificarEventoEntrega({ fullCode: "DELIVERY_ADDRESS_CHANGE_ACCEPTED", metadata: { address } })).toEqual({
      tipo: "endereco",
      etapa: "aceito",
      novo: { logradouro: "Rua Principal", numero: "52", complemento: "Casa 2", referencia: "Ref", bairro: "Bujari", cidade: "Bujari", uf: "AC", lat: -9.8, lng: -67.9 },
    });
  });

  it("endereço incompleto não sobrescreve nada", () => {
    expect(enderecoDoEvento({ address: { ...address, streetNumber: "" } })).toBeNull();
    expect(enderecoDoEvento(undefined)).toBeNull();
  });
});

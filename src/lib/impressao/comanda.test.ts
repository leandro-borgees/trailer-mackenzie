import { describe, expect, it } from "vitest";
import { escaparHtml, montarComandaHtml } from "./comanda";
import { montarComandaEscPos } from "./escpos";
import { CONFIG_PADRAO } from "./config";
import type { PedidoAdmin } from "@/lib/types";

const pedido: PedidoAdmin = {
  id: "ab154b94-177e-4ccb-a14f-65ce6c3405e7",
  cliente_id: "c1",
  cliente_nome: "Ana <b>Souza</b>",
  status: "em_preparo",
  valor_total: 37.9,
  pagamento_gateway: "mercado_pago",
  pagamento_metodo: "pix",
  pagamento_referencia: null,
  criado_em: "2026-09-23T20:40:00Z",
  atualizado_em: "2026-09-23T20:40:00Z",
  pronto_estimado_em: "2026-09-23T21:00:00Z",
  itens: [
    {
      id: "i1",
      pedido_id: "p1",
      produto_id: "x",
      nome_produto_no_momento: "Espetinho Misto",
      tamanho_nome: "Grande",
      quantidade: 2,
      preco_no_momento: 12,
      observacoes: "sem <script>alert(1)</script> cebola",
    },
  ],
};

describe("escaparHtml", () => {
  it("neutraliza caracteres de HTML", () => {
    expect(escaparHtml(`<a href="x">&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;");
  });
});

describe("montarComandaHtml", () => {
  const html = montarComandaHtml(pedido, "Trailer do Erivan");

  it("traz código curto, itens, total e forma de pagamento", () => {
    expect(html).toContain("#ab154b94");
    expect(html).toContain("2x Espetinho Misto (Grande)");
    expect(html).toContain("R$ 24,00");
    expect(html).toContain("R$ 37,90");
    expect(html).toContain("Pagamento realizado");
    expect(html).toContain("Pix");
  });

  it("não deixa nome nem observação do cliente virar HTML", () => {
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>Souza</b>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("usa papel de 80 mm", () => {
    expect(html).toContain("size: 80mm auto");
  });
});

describe("montarComandaHtml: entrega própria", () => {
  const entrega: PedidoAdmin = {
    ...pedido,
    tipo_entrega: "entrega",
    distancia_km: 3.14,
    taxa_entrega: 9,
    entrega_status: "aguardando_despacho",
    endereco_entrega: {
      cep: "74230030",
      logradouro: "Avenida T 4",
      numero: "100",
      complemento: "Apto <1>",
      bairro: "Setor Bueno",
      cidade: "Goiânia",
      uf: "GO",
      referencia: "portão azul",
    },
  };
  const html = montarComandaHtml(entrega, "Trailer do Erivan");

  it("imprime o endereço em linhas separadas (rua/complemento/bairro/cidade), a distância, a referência e a taxa", () => {
    expect(html).toContain("ENTREGA - 3,1 km");
    expect(html).toContain("End: Avenida T 4, 100");
    expect(html).toContain("Compl: Apto &lt;1&gt;");
    expect(html).toContain("Bairro: Setor Bueno");
    expect(html).toContain("Cidade: Goiânia/GO - CEP 74230-030");
    expect(html).toContain("Ref: portão azul");
    expect(html).toContain("Taxa de entrega");
    expect(html).toContain("R$ 9,00");
  });

  it("escapa o que o cliente digitou no endereço", () => {
    expect(html).not.toContain("Apto <1>");
    expect(html).toContain("Apto &lt;1&gt;");
  });

  it("retirada não ganha bloco de entrega", () => {
    expect(montarComandaHtml(pedido, "Trailer do Erivan")).not.toContain("ENTREGA");
  });
});

describe("complemento destacado na comanda (relatório TeiFood x BigDim, item 12)", () => {
  const comOpcao: PedidoAdmin = { ...pedido, itens: [{ ...pedido.itens[0], opcoes: [{ nome: "Bacon extra", quantidade: 2, preco: 4 }] }] };

  it("sai em negrito por padrão", () => {
    const html = montarComandaHtml(comOpcao, "Loja");
    expect(html).toContain('style="text-align:left;font-weight:700">  + 2x Bacon extra</div>');
    const termica = new TextDecoder("latin1").decode(montarComandaEscPos(comOpcao, "Loja"));
    expect(termica).toContain("Bacon extra");
  });

  it("desligado, volta ao texto normal de antes", () => {
    const html = montarComandaHtml(comOpcao, "Loja", { ...CONFIG_PADRAO, complementosDestacados: false });
    expect(html).toContain('style="text-align:left">  + 2x Bacon extra</div>');
  });
});

it("iFood com taxa de entrega e de serviço: as duas saem na comanda (antes só saía pro 99Food)", () => {
  const ifood: PedidoAdmin = {
    ...pedido,
    origem: "ifood",
    origem_codigo: "5858",
    origem_dados: { tipo: "entrega", endereco: "R. Exemplo, 1", pagamento: "Pago no iFood", taxa_entrega: 3.99, taxa_servico: 0.99 },
  };
  const config = { ...CONFIG_PADRAO, colunas: null };
  const html = montarComandaHtml(ifood, "Loja", config);
  const termica = new TextDecoder("latin1").decode(montarComandaEscPos(ifood, "Loja", config));
  for (const texto of [html, termica]) {
    expect(texto).toContain("Taxa de entrega");
    expect(texto).toContain("R$ 3,99");
    expect(texto).toContain("Taxa de servi");
    expect(texto).toContain("R$ 0,99");
  }
});

it("pedido a receber não sai como pago, nem na janela nem na térmica", () => {
  const aPagar = { ...pedido, recebimento_pendente: true, pagamento_gateway: "na_entrega", pagamento_metodo: "dinheiro" as const, troco_para: 50 };
  const config = { ...CONFIG_PADRAO, colunas: null };
  const html = montarComandaHtml(aPagar, "Loja", config);
  const termica = new TextDecoder("latin1").decode(montarComandaEscPos(aPagar, "Loja", config));
  for (const texto of [html, termica]) {
    expect(texto).toContain("Pagamento pendente");
    expect(texto).toContain("Troco para R$ 50,00");
    expect(texto).not.toContain("Pagamento realizado");
  }
});


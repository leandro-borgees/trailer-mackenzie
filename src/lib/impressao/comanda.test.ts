import { describe, expect, it } from "vitest";
import { escaparHtml, montarComandaHtml } from "./comanda";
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
    expect(html).toContain("Pago via Pix");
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

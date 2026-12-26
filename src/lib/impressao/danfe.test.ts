import { describe, expect, it } from "vitest";
import { lerCupom, montarCupomEscPos } from "./danfe";

const chave = "35261212345678000195650010000000121000000127";
const corpo = {
  status: "autorizado",
  chave_nfe: `NFe${chave}`,
  numero: "12",
  serie: "1",
  qrcode_url: "https://sefaz.example/qr?p=abc",
  url_consulta_nf: "https://sefaz.example/consulta",
  requisicao_nota_fiscal: {
    cnpj_emitente: "12345678000195",
    nome_emitente: "Lanches Teste LTDA",
    logradouro_emitente: "Rua A",
    data_emissao: "2026-12-26T12:00:00-03:00",
    valor_total: "18.00",
    valor_desconto: "2.00",
    itens: [{ codigo_produto: "p1", descricao: "X-Burger\u001bp", quantidade_comercial: "2", unidade_comercial: "UN", valor_unitario_comercial: "10", valor_bruto: "20" }],
    formas_pagamento: [{ forma_pagamento: "01", valor_pagamento: "18" }],
  },
  protocolo_nota_fiscal: { numero_protocolo: "135260000000001", data_recebimento: "2026-12-26T12:00:05-03:00" },
};
const imprimir = (largura: 58 | 80, homologacao = true) => new TextDecoder("latin1").decode(montarCupomEscPos(lerCupom(corpo, homologacao)!, largura));

describe("cupom da NFC-e", () => {
  it.each([58, 80] as const)("leva chave, protocolo e QR no papel de %i mm", (largura) => {
    const s = imprimir(largura);
    for (const trecho of ["3526", "135260000000001", corpo.qrcode_url, "HOMOLOGA", "VALOR A PAGAR"]) expect(s).toContain(trecho);
    expect(s).not.toContain("\u001bp");
  });
  it("sem o aviso de teste quando é produção", () => expect(imprimir(80, false)).not.toContain("SEM VALOR"));
  it("não monta cupom incompleto", () => {
    expect(lerCupom({ ...corpo, qrcode_url: "" }, true)).toBeNull();
    expect(lerCupom({ status: "autorizado" }, true)).toBeNull();
    expect(lerCupom({ ...corpo, status: "cancelado" }, true)).toBeNull();
    expect(lerCupom({ ...corpo, protocolo_nota_fiscal: {} }, true)).toBeNull();
    expect(lerCupom({ ...corpo, requisicao_nota_fiscal: { ...corpo.requisicao_nota_fiscal, valor_total: "" } }, true)).toBeNull();
  });
});

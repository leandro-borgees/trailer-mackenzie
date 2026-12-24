import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  pedido: {} as Record<string, unknown>,
  cobranca: {} as Record<string, unknown>,
  vivo: false as boolean | null,
  morre: true,
  atualizou: true,
  cobrar: vi.fn(),
  gravado: vi.fn(),
}));

vi.mock("@/lib/data/loja-config", () => ({ getLojaAberta: async () => true }));
vi.mock("./configuracao", () => ({ getConfiguracaoPagamentoSecreta: async () => ({ mercadoPagoAccessToken: "t" }), lojaRecebePagamento: async () => true }));
vi.mock("./cobrar-pedido", () => ({ cobrarPedido: m.cobrar }));
vi.mock("./situacao-cobranca", () => ({ consultarCobranca: async () => m.cobranca, matarCobranca: async () => m.morre, temPagamentoVivo: async () => m.vivo }));
vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleClient: () => ({
    from: (tabela: string) => {
      const q: Record<string, unknown> = {};
      let campos: unknown;
      for (const k of ["eq", "is"]) q[k] = () => q;
      q.select = () => (campos ? Promise.resolve({ data: m.atualizou ? [{}] : [], error: null }) : q);
      q.update = (c: unknown) => ((campos = c), m.gravado(c), q);
      q.maybeSingle = async () => ({ data: tabela === "pedidos" ? m.pedido : { nome: "A", sobrenome: "B", celular: "1" }, error: null });
      return q;
    },
  }),
}));

import { chaveDaCobranca, retomarPedido } from "./retomar";

const pedir = (acao: "pix" | "cancelar", userId = "u") => retomarPedido({ pedidoId: "p", acao, userId, email: "a@b.c" });

beforeEach(() => {
  m.pedido = { loja_id: "l", cliente_id: "u", status: "aguardando_pagamento", origem: "proprio", valor_total: 20, cupom_desconto: 0, taxa_entrega: 0, criado_em: new Date().toISOString(), pagamento_referencia: "ORD1", lojas: { nome: "L" } };
  m.cobranca = { estado: "pagavel", qrCodeTexto: "QR", qrCodeImagemUrl: null, totalCentavos: 2000 };
  m.vivo = false;
  m.morre = true;
  m.atualizou = true;
  m.cobrar.mockReset().mockResolvedValue({ ok: true, resultado: { tipo: "pix", referenciaGateway: "ORD2", qrCodeTexto: "QR2", qrCodeImagemUrl: null } });
  m.gravado.mockClear();
});

describe("retomar pedido aguardando pagamento", () => {
  it("devolve o mesmo Pix sem cobrar de novo", async () => {
    expect(await pedir("pix")).toMatchObject({ estado: "pix", qrCodeTexto: "QR" });
    expect(m.cobrar).not.toHaveBeenCalled();
  });
  it("Pix vencido gera outro no mesmo pedido", async () => {
    m.cobranca = { estado: "morta" };
    expect(await pedir("pix")).toMatchObject({ estado: "pix", qrCodeTexto: "QR2" });
    expect(m.cobrar).toHaveBeenCalledWith(expect.objectContaining({ pedidoId: "p", chaveIdempotencia: chaveDaCobranca("p", "ORD1") }));
  });
  it("pago e cancelado são respostas diferentes, sem cobrar", async () => {
    m.pedido.status = "em_preparo";
    expect(await pedir("pix")).toEqual({ estado: "pago" });
    expect(await pedir("cancelar")).toEqual({ estado: "pago" });
    m.pedido.status = "cancelado";
    expect(await pedir("pix")).toEqual({ estado: "cancelado" });
    expect(m.cobrar).not.toHaveBeenCalled();
    expect(m.gravado).not.toHaveBeenCalled();
  });
  it("só o dono do pedido", async () => {
    expect(await pedir("cancelar", "outro")).toMatchObject({ estado: "recusado", status: 404 });
    expect(m.gravado).not.toHaveBeenCalled();
  });
  it("não cancela pago, em análise, sem resposta ou com Pix que não morre", async () => {
    for (const estado of ["paga", "analise", "desconhecida"]) {
      m.cobranca = { estado };
      expect(await pedir("cancelar")).toMatchObject({ estado: "recusado" });
    }
    m.cobranca = { estado: "pagavel", totalCentavos: 2000 };
    m.morre = false;
    expect(await pedir("cancelar")).toMatchObject({ estado: "recusado" });
    m.pedido.pagamento_referencia = null;
    m.vivo = null;
    expect(await pedir("cancelar")).toMatchObject({ estado: "recusado" });
    expect(m.gravado).not.toHaveBeenCalled();
  });
  it("cancela depois de matar o Pix", async () => {
    expect(await pedir("cancelar")).toEqual({ estado: "cancelado" });
  });
  it("pedido antigo ou com cupom não ganha cobrança nova", async () => {
    m.cobranca = { estado: "morta" };
    m.pedido.cupom_desconto = 5;
    expect(await pedir("pix")).toMatchObject({ estado: "recusado", refazer: true });
    expect(m.cobrar).not.toHaveBeenCalled();
  });
});

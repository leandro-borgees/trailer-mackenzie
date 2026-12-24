// Trava o comportamento da rota de pagamento do site (escrito antes de extrair a cobrança).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErroPagamento } from "@/lib/pagamento/tipos";

const m = vi.hoisted(() => ({ criarCobranca: vi.fn(), registrarFalha: vi.fn(), rpcServico: vi.fn(async () => ({ error: null })), apagar: vi.fn(), ref: vi.fn(), itensErro: false }));

const consulta = (tabela: string) => {
  const dados: Record<string, unknown> = {
    lojas: { id: "L", nome: "Loja" },
    perfis: { nome: "Ana", sobrenome: "Lima", celular: "11999990000" },
    pedidos: { valor_total: 47.5 },
    pedido_itens: [{ produto_id: "p", nome_produto_no_momento: "Burger", quantidade: 2, preco_no_momento: 23.75 }],
  };
  const r = () => ({ data: dados[tabela] ?? null, error: tabela === "pedido_itens" && m.itensErro ? { message: "x" } : null });
  const q: Record<string, unknown> = {};
  for (const f of ["select", "eq"]) q[f] = () => q;
  q.maybeSingle = q.single = async () => r();
  q.then = (ok: (v: unknown) => void) => ok(r());
  return q;
};

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u", email: "ana@x.com" } } }) },
    from: consulta,
    rpc: async () => ({ data: "PED", error: null }),
  }),
}));
vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleClient: () => ({
    rpc: m.rpcServico,
    from: () => {
      const q: Record<string, unknown> = {};
      q.delete = () => (m.apagar(), q);
      q.update = (c: unknown) => (m.ref(c), q);
      q.eq = () => q;
      q.then = (ok: (v: unknown) => void) => ok({ error: null });
      return q;
    },
  }),
}));
vi.mock("@/lib/pagamento/gateway", () => ({ criarCobranca: m.criarCobranca }));
vi.mock("@/lib/pagamento/configuracao", () => ({ lojaRecebePagamento: async () => true, getConfiguracaoPagamentoSecreta: async () => ({ mercadoPagoAccessToken: null }) }));
vi.mock("@/lib/saude/registrar", () => ({ registrarFalha: m.registrarFalha }));

import { POST } from "./route";

const pedir = async (metodo = "pix", totalVisto = 47.5) => {
  const corpo = { totalVisto, lojaId: "L", itens: [{ produto_id: "p", quantidade: 2 }], metodo, cpf: "", cartao: metodo === "pix" ? undefined : { criptografado: "tok", parcelas: 1 } };
  const r = await POST(new Request("http://x", { method: "POST", body: JSON.stringify(corpo) }));
  return { status: r.status, corpo: await r.json() };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.itensErro = false;
});

describe("/api/pagamento/criar", () => {
  it("cobra o total do banco e devolve o Pix", async () => {
    const pix = { tipo: "pix", referenciaGateway: "o", qrCodeTexto: "qr", qrCodeImagemUrl: null };
    m.criarCobranca.mockResolvedValue(pix);
    expect(await pedir()).toEqual({ status: 200, corpo: { pedidoId: "PED", resultado: pix, total: 47.5 } });
    expect(m.ref).toHaveBeenCalledWith({ pagamento_referencia: "o" });
    expect(m.criarCobranca).toHaveBeenCalledWith("L", {
      pedidoId: "PED",
      nomeLoja: "Loja",
      valorCentavos: 4750,
      itens: [{ produtoId: "p", nome: "Burger", quantidade: 2, precoCentavos: 2375 }],
      cliente: { nome: "Ana Lima", email: "ana@x.com", celular: "11999990000", cpf: "" },
      metodo: "pix",
      cartao: undefined,
    });
    expect(m.rpcServico).not.toHaveBeenCalled();
  });

  it("total diferente do mostrado: não cobra e descarta o pedido", async () => {
    const r = await pedir("pix", 40);
    expect(r.status).toBe(409);
    expect(r.corpo.codigo).toBe("preco_mudou");
    expect(m.apagar).toHaveBeenCalledOnce();
    expect(m.criarCobranca).not.toHaveBeenCalled();
  });

  it("cartão recusado solta a reserva e responde 200", async () => {
    m.criarCobranca.mockResolvedValue({ tipo: "cartao", referenciaGateway: "o", status: "recusado", mensagem: "não" });
    expect((await pedir("credito")).status).toBe(200);
    expect(m.rpcServico).toHaveBeenCalledWith("estoque_liberar_reserva", { p_pedido_id: "PED" });
  });

  it("recusa do gateway: 502, solta a reserva e registra a falha", async () => {
    m.criarCobranca.mockRejectedValue(new ErroPagamento("recusado pelo MP"));
    expect(await pedir()).toEqual({ status: 502, corpo: { pedidoId: "PED", error: "recusado pelo MP" } });
    expect(m.rpcServico).toHaveBeenCalledOnce();
    expect(m.registrarFalha).toHaveBeenCalledWith({ tipo: "cobranca", lojaId: "L", mensagem: "recusado pelo MP", detalhe: { pedidoId: "PED", gateway: "mercado_pago", metodo: "pix" } });
  });

  it("timeout: 502 genérico e a reserva fica", async () => {
    m.criarCobranca.mockRejectedValue(new Error("timeout"));
    expect((await pedir()).corpo.error).toBe("Não foi possível processar o pagamento.");
    expect(m.rpcServico).not.toHaveBeenCalled();
    expect(m.registrarFalha).toHaveBeenCalledOnce();
  });

  it("não carregou o pedido: 500 sem cobrar", async () => {
    m.itensErro = true;
    expect(await pedir()).toEqual({ status: 500, corpo: { error: "Não foi possível carregar o pedido criado." } });
    expect(m.criarCobranca).not.toHaveBeenCalled();
  });
});

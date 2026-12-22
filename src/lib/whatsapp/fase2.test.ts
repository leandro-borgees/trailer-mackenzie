import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  rpc: [] as [string, Record<string, unknown>][],
  reservas: [] as Record<string, unknown>[],
  updates: [] as Record<string, unknown>[],
  cobrar: vi.fn(),
  cancelar: vi.fn(),
  consultar: vi.fn(),
  falhaSalvar: false,
  numero: { loja_id: "L", lojas: { slug: "loja-teste" } } as unknown,
  wamids: new Set<string>(),
}));

vi.mock("@/lib/pagamento/cobrar-pedido", () => ({ cobrarPedido: m.cobrar }));
vi.mock("@/lib/pagamento/configuracao", () => ({ getConfiguracaoPagamentoSecreta: async () => ({ mercadoPagoAccessToken: "t" }) }));
vi.mock("@/lib/pagamento/mercadopago", () => ({ cancelarOrderMercadoPago: m.cancelar }));
vi.mock("@/lib/pagamento/mp-conexao", () => ({ consultarMercadoPago: m.consultar }));
vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleClient: () => ({
    auth: { admin: { getUserById: async () => ({ data: { user: { email: "wa@x" } } }) } },
    from: (tabela: string) => {
      const dados = tabela === "pedidos" ? { loja_id: "L", cliente_id: "c", taxa_entrega: 0, canal: "whatsapp", lojas: { nome: "Loja" } } : m.numero;
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: dados, error: null }),
        update: (v: Record<string, unknown>) => {
          m.updates.push(v);
          const u = {
            eq: () => u,
            select: async () => (m.falhaSalvar ? { data: [], error: null } : { data: [{ id: "c" }], error: null }),
            then: (ok: (r: unknown) => void) => ok({ error: null }),
          };
          return u;
        },
      };
      return q;
    },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      m.rpc.push([fn, args]);
      if (fn === "whatsapp_reservar_cobranca") return { data: m.reservas.shift(), error: null };
      if (fn === "whatsapp_receber_mensagem") {
        const nova = !m.wamids.has(args.p_wamid as string);
        m.wamids.add(args.p_wamid as string);
        return { data: { conversa_id: "conv", nova }, error: null };
      }
      return { data: null, error: null };
    },
  }),
}));

import { cobrarPedidoWhatsapp } from "./cobranca";
import { criarTokenPagamento, lerTokenPagamento } from "./link";
import { assinaturaValida, garantirAssinaturaDaWaba } from "./meta";
import { gravarWebhook } from "./webhook";

beforeEach(() => {
  vi.clearAllMocks();
  m.rpc.length = m.reservas.length = m.updates.length = 0;
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "chave");
  vi.stubEnv("WHATSAPP_APP_SECRET", "segredo");
  vi.stubEnv("META_APP_ID", "APP");
});
afterEach(() => (vi.unstubAllEnvs(), vi.unstubAllGlobals()));

describe("assinatura e link", () => {
  it("aceita só o HMAC do corpo cru", () => {
    const h = `sha256=${createHmac("sha256", "segredo").update('{"a":1}').digest("hex")}`;
    expect(assinaturaValida('{"a":1}', h)).toBe(true);
    expect(assinaturaValida('{"a":2}', h)).toBe(false);
    expect(assinaturaValida('{"a":1}', null)).toBe(false);
    vi.stubEnv("WHATSAPP_APP_SECRET", "");
    expect(assinaturaValida('{"a":1}', h)).toBe(false);
  });

  it("link adulterado ou vencido não vale", () => {
    const t = criarTokenPagamento("ped");
    expect(lerTokenPagamento(t)).toBe("ped");
    const [, assinatura] = t.split(".");
    const outro = Buffer.from(JSON.stringify({ p: "outro", exp: Date.now() + 1000 })).toString("base64url");
    expect(lerTokenPagamento(`${outro}.${assinatura}`)).toBeNull();
    expect(lerTokenPagamento(criarTokenPagamento("ped", Date.now() - 1))).toBeNull();
  });
});

describe("assinatura do app na WABA", () => {
  const rodar = async (data: unknown[]) => {
    const chamadas: string[] = [];
    vi.stubGlobal("fetch", async (_: string, i: RequestInit) => (chamadas.push(i.method ?? "GET"), Response.json({ data, success: true })));
    await garantirAssinaturaDaWaba("t", "1");
    return chamadas;
  };
  it("já assinada: nenhum POST (um POST apagaria o override da WABA)", async () => {
    expect(await rodar([{ whatsapp_business_api_data: { id: "APP" } }])).toEqual(["GET"]);
  });
  it("sem assinatura: assina", async () => {
    expect(await rodar([])).toEqual(["GET", "POST"]);
  });
});

describe("cobrança sem duplicar", () => {
  const cartao = { criptografado: "tok", parcelas: 1, bandeira: "visa" };
  const pixAberto = { acao: "cancelar_pix", id: "c1", referencia: "ORD" };

  it("Pix que não dá pra cancelar (pode ter sido pago): o cartão NÃO é cobrado", async () => {
    m.reservas.push(pixAberto);
    m.consultar.mockResolvedValue({ status: 200, dados: { status: "processed" } });
    expect(await cobrarPedidoWhatsapp("p", "cartao", cartao)).toEqual({ estado: "ocupada" });
    expect(m.cobrar).not.toHaveBeenCalled();
  });

  it("consulta ao Mercado Pago fora do ar: também não cobra", async () => {
    m.reservas.push(pixAberto);
    m.consultar.mockResolvedValue({ status: 500, dados: null });
    expect(await cobrarPedidoWhatsapp("p", "cartao", cartao)).toEqual({ estado: "ocupada" });
    expect(m.cobrar).not.toHaveBeenCalled();
  });

  it("Pix cancelado de fato: cobra o cartão com a chave da reserva", async () => {
    m.reservas.push(pixAberto, { acao: "nova", id: "c2", chave: "k" });
    m.consultar.mockResolvedValue({ status: 200, dados: { status: "canceled" } });
    m.cobrar.mockResolvedValue({ ok: true, resultado: { tipo: "cartao", referenciaGateway: "O2", status: "aprovado", mensagem: null } });
    expect(await cobrarPedidoWhatsapp("p", "cartao", cartao)).toMatchObject({ estado: "cartao", status: "aprovado" });
    expect(m.cancelar).toHaveBeenCalledWith("t", "ORD");
    expect(m.cobrar).toHaveBeenCalledWith(expect.objectContaining({ chaveIdempotencia: "k", liberarReservaNaFalha: false, metodo: "credito" }));
    expect(m.updates.map((u) => u.status)).toEqual(["cancelada", "aprovada"]);
  });

  it("cartão sem resposta fica incerto; Pix sem resposta libera", async () => {
    m.cobrar.mockResolvedValue({ ok: false, status: 502, erro: "x", incerta: true });
    for (const metodo of ["cartao", "pix"] as const) {
      m.reservas.push({ acao: "nova", id: "c", chave: "k" });
      await cobrarPedidoWhatsapp("p", metodo, metodo === "cartao" ? cartao : undefined);
    }
    expect(m.updates.map((u) => u.status)).toEqual(["incerta", "falhou"]);
  });

  it("Pix que não ficou registrado não é entregue", async () => {
    m.reservas.push({ acao: "nova", id: "c", chave: "k" });
    m.cobrar.mockResolvedValue({ ok: true, resultado: { tipo: "pix", referenciaGateway: "O", qrCodeTexto: "QR", qrCodeImagemUrl: null } });
    m.falhaSalvar = true;
    await expect(cobrarPedidoWhatsapp("p", "pix")).rejects.toThrow("Pix não registrado");
    m.falhaSalvar = false;
  });

  it("cartão recusado que volta como em análise não trava o pedido", async () => {
    m.consultar.mockResolvedValue({ status: 200, dados: { status: "failed" } });
    m.cobrar.mockResolvedValue({ ok: true, resultado: { tipo: "cartao", referenciaGateway: "O", status: "em_analise", mensagem: null } });
    m.reservas.push({ acao: "ocupada", status: "em_analise", id: "c0", referencia: "O0" }, { acao: "nova", id: "c1", chave: "k" });
    expect(await cobrarPedidoWhatsapp("p", "cartao", cartao)).toMatchObject({ status: "recusado" });
    expect(m.updates.map((u) => u.status)).toEqual(["recusada", "recusada"]);
  });

  it("consulta que falha mantém o bloqueio", async () => {
    m.consultar.mockResolvedValue({ status: 500, dados: null });
    m.reservas.push({ acao: "ocupada", status: "em_analise", id: "c0", referencia: "O0" });
    expect(await cobrarPedidoWhatsapp("p", "cartao", cartao)).toEqual({ estado: "ocupada" });
    expect(m.cobrar).not.toHaveBeenCalled();
  });

  it("Pix aberto é reenviado sem nova cobrança", async () => {
    m.reservas.push({ acao: "reusar", id: "c", qr_code: "QR" });
    expect(await cobrarPedidoWhatsapp("p", "pix")).toEqual({ estado: "pix", codigo: "QR" });
    expect(m.cobrar).not.toHaveBeenCalled();
  });
});

describe("webhook da Meta", () => {
  const corpo = (timestamp = String(Math.floor(Date.now() / 1000))) => ({
    entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "1" }, messages: [{ id: "w1", from: "5511999990000", type: "text", timestamp, text: { body: "cartão 4111 1111 1111 1111" } }] } }] }],
  });
  beforeEach(() => m.wamids.clear());

  it("reentrega do mesmo wamid: responde a conversa, sem marcar lida de novo, e o cartão sai mascarado", async () => {
    expect((await gravarWebhook(corpo())).lidas).toHaveLength(1);
    const de_novo = await gravarWebhook(corpo());
    expect(de_novo).toMatchObject({ conversas: ["conv"], lidas: [] });
    expect(JSON.stringify(m.rpc)).not.toContain("4111");
  });

  it("mensagem muito atrasada é gravada e não respondida", async () => {
    expect((await gravarWebhook(corpo("1000"))).conversas).toEqual([]);
    expect(m.updates).toHaveLength(1);
  });

  it("número de outro sistema é ignorado", async () => {
    const antes = m.numero;
    m.numero = null;
    expect((await gravarWebhook(corpo())).conversas).toEqual([]);
    expect(m.rpc).toHaveLength(0);
    m.numero = antes;
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Linha = Record<string, unknown>;
let tabelas: Record<string, Linha[]>;

// banco de mentira: só o que o servidor fiscal usa
function consulta(nome: string) {
  const filtros: ((l: Linha) => boolean)[] = [];
  let mudanca: Linha | null = null;
  let nova: Linha | null = null;
  const rodar = () => {
    const todas = (tabelas[nome] ??= []);
    if (nova) {
      const linha = { id: `${nome}-${todas.length + 1}`, criado_em: new Date().toISOString(), status: "pendente", autorizada_em: null, ...nova };
      todas.push(linha);
      return [linha];
    }
    const achadas = todas.filter((l) => filtros.every((f) => f(l)));
    if (mudanca) achadas.forEach((l) => Object.assign(l, mudanca));
    return achadas;
  };
  const q = {
    select: () => q,
    order: () => q,
    limit: () => q,
    eq: (c: string, v: unknown) => (filtros.push((l) => l[c] === v), q),
    is: (c: string, v: unknown) => (filtros.push((l) => (l[c] ?? null) === v), q),
    in: (c: string, v: unknown[]) => (filtros.push((l) => v.includes(l[c])), q),
    insert: (l: Linha) => ((nova = l), q),
    update: (l: Linha) => ((mudanca = l), q),
    single: async () => ({ data: rodar()[0] ?? null, error: null }),
    maybeSingle: async () => ({ data: rodar()[0] ?? null, error: null }),
    then: (ok: (r: unknown) => unknown) => {
      const data = rodar();
      return Promise.resolve({ data, count: data.length, error: null }).then(ok);
    },
  };
  return q;
}
vi.mock("@/lib/supabase/service-role", () => ({ createServiceRoleClient: () => ({ from: consulta }) }));

import { atualizarNota, cancelarNota, emitirNfce } from "./servidor";

const resposta = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status });
const focus = vi.fn();
const nota = () => tabelas.notas_fiscais[0];
const emitir = () => emitirNfce("L", "P", "");

beforeEach(() => {
  focus.mockReset();
  vi.stubGlobal("fetch", focus);
  vi.stubEnv("FOCUS_NFE_TOKEN_PRINCIPAL", "teste");
  tabelas = {
    lojas: [{ id: "L", slug: "loja-teste" }],
    loja_fiscal: [{ loja_id: "L", habilita_nfce: true, ambiente: "homologacao", padrao_cfop: "5102", padrao_origem: "0", padrao_situacao: "102", padrao_unidade: "UN" }],
    fiscal_empresas: [{ loja_id: "L", cnpj: "00000000000191", token_homologacao: "t", token_producao: "p", certificado_validade: "2099-01-01" }],
    pedidos: [{ id: "P", loja_id: "L", status: "retirado", origem: "balcao", tipo_entrega: "retirada", valor_total: 10, pagamento_metodo: "dinheiro", origem_dados: null }],
    pedido_itens: [{ pedido_id: "P", produto_id: "X", quantidade: 1, preco_no_momento: 10, nome_produto_no_momento: "Lanche", tamanho_nome: null, opcoes: null }],
    produtos: [{ id: "X", loja_id: "L", ncm: "21069090" }],
  };
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("emissão", () => {
  it("recusa do emissor (4xx) libera nova tentativa", async () => {
    focus.mockResolvedValue(resposta(422, { mensagem: "dados inválidos" }));
    await expect(emitir()).rejects.toThrow("recusou");
    expect(nota().status).toBe("rejeitada");
  });
  it("tempo esgotado ou 5xx deixam pendente e Atualizar resolve", async () => {
    focus.mockRejectedValue(new Error("timeout"));
    await expect(emitir()).rejects.toThrow("Atualizar");
    expect(nota().status).toBe("pendente");
    focus.mockResolvedValue(resposta(500, null));
    await expect(atualizarNota("L", nota().id as string)).rejects.toThrow();
    expect(nota().status).toBe("pendente");
    focus.mockResolvedValue(resposta(200, { status: "autorizado", numero: "1" }));
    await atualizarNota("L", nota().id as string);
    expect(nota().status).toBe("autorizada");
  });
  it("cancelamento sem resposta consulta o emissor e não reabre o prazo", async () => {
    focus.mockResolvedValueOnce(resposta(201, { status: "autorizado" }));
    await emitir();
    const hora = nota().autorizada_em;
    focus.mockResolvedValueOnce(resposta(200, { status: "autorizado" }));
    await atualizarNota("L", nota().id as string);
    expect(nota().autorizada_em).toBe(hora);
    focus.mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce(resposta(200, { status: "cancelado" }));
    await expect(cancelarNota("L", nota().id as string, "Pedido lançado errado")).resolves.toBe("Nota cancelada.");
    expect(nota().status).toBe("cancelada");
  });
  it("não chama o emissor para loja fora da lista, produção desligada ou entrega", async () => {
    tabelas.lojas[0].slug = "outra";
    await expect(emitir()).rejects.toThrow("não foi ativado");
    tabelas.lojas[0].slug = "loja-teste";
    tabelas.loja_fiscal[0].ambiente = "producao";
    await expect(emitir()).rejects.toThrow("valor fiscal");
    tabelas.loja_fiscal[0].ambiente = "homologacao";
    tabelas.pedidos[0].tipo_entrega = "entrega";
    await expect(emitir()).rejects.toThrow("entrega");
    expect(focus).not.toHaveBeenCalled();
  });
});

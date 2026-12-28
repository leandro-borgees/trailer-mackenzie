import { describe, expect, it } from "vitest";
import { MODELOS_PADRAO, aplicarSugestao, avisos, dicas, erroNoPasso, posicionamentos, publico, RASCUNHO, situacao, totalDaCampanha, validarRascunho, produtosParaIa, emDias } from "./campanha";

const bom = { ...RASCUNHO, nome: "Sexta", texto: "Peça agora", imagem: "https://x.co/a.jpg" };

describe("rascunho da campanha", () => {
  it("aceita o padrão preenchido e recusa o que falta ou passa do limite", () => {
    expect(validarRascunho(bom)).toBeNull();
    expect(validarRascunho({ ...bom, nome: " " })).toContain("nome");
    expect(validarRascunho({ ...bom, texto: "" })).toContain("texto");
    expect(validarRascunho({ ...bom, imagem: "" })).toContain("foto");
    expect(validarRascunho({ ...bom, total: 20, dias: 5 })).toContain("R$ 30");
    expect(validarRascunho({ ...bom, total: 99999 })).toContain("R$");
    expect(validarRascunho({ ...bom, dias: 31 })).toContain("dias");
    expect(validarRascunho({ ...bom, raioKm: 0 })).toContain("km");
    expect(validarRascunho({ ...bom, idadeMin: 16 })).toContain("18");
    expect(validarRascunho({ ...bom, idadeMin: 40, idadeMax: 30 })).toContain("idade");
    expect(validarRascunho({ ...bom, formatos: [] })).toContain("onde");
    expect(validarRascunho({ ...bom, midia: "video" })).toContain("vídeo");
  });
  it("o total guardado vale exatamente; campanha antiga usa diária vezes dias", () => {
    expect(totalDaCampanha({ orcamento_dia: 14.29, dias: 7, config: { total: 100 } })).toBe(100);
    expect(totalDaCampanha({ orcamento_dia: 10.1, dias: 3, config: null })).toBe(30.3);
  });
});

describe("público e lugar", () => {
  const onde = { lat: -23.5, lng: -46.7 };
  it("manda idade, gênero e interesses só quando escolhidos", () => {
    const todos = publico(bom, onde);
    expect(todos).toMatchObject({ age_min: 18, age_max: 65, targeting_automation: { advantage_audience: 0 } });
    expect("genders" in todos).toBe(false);
    expect("flexible_spec" in todos).toBe(false);
    const p = publico({ ...bom, genero: "mulheres", interesses: [{ id: "1", name: "Pizza" }] }, onde);
    expect(p.genders).toEqual([2]);
    expect(p.flexible_spec).toEqual([{ interests: [{ id: "1", name: "Pizza" }] }]);
  });
  it("traduz canal e formato para os nomes da Meta", () => {
    expect(posicionamentos("ambos", ["feed", "stories", "reels"])).toEqual({
      publisher_platforms: ["facebook", "instagram"],
      facebook_positions: ["feed", "story", "facebook_reels"],
      instagram_positions: ["stream", "story", "reels"],
      device_platforms: ["mobile"],
    });
    expect(posicionamentos("instagram", ["feed"])).toEqual({ publisher_platforms: ["instagram"], instagram_positions: ["stream"] });
  });
});

describe("situação na Meta", () => {
  const agora = Date.parse("2026-12-10T00:00:00Z");
  const s = (campanha: string, anuncio?: string, fim = "2026-12-20T00:00:00Z") => situacao({ campanha, anuncio, fim }, agora);
  it("mostra o que a Meta diz, não o que guardamos", () => {
    expect(s("ACTIVE", "ACTIVE")).toBe("ativa");
    expect(s("ACTIVE", "PENDING_REVIEW")).toBe("analise");
    expect(s("PAUSED", "DISAPPROVED")).toBe("reprovada");
    expect(s("ACTIVE", "ACTIVE", "2026-12-01T00:00:00Z")).toBe("encerrada");
    expect(s("WITH_ISSUES", "ACTIVE")).toBe("problema");
    expect(s("PAUSED", "CAMPAIGN_PAUSED")).toBe("pausada");
    expect(s("IN_PROCESS")).toBe("analise");
  });
});

describe("o que ajustar", () => {
  const t = { gasto: 50, exibicoes: 5000, cliques: 100, pedidos: 5, vendas: 300 };
  it("não opina com pouco volume", () => {
    expect(dicas({ ...t, exibicoes: 200 })).toEqual(["Ainda há poucos dados para avaliar."]);
  });
  it("aponta o que está fraco ou bom", () => {
    expect(dicas({ ...t, cliques: 10 })[0]).toContain("foto");
    expect(dicas({ ...t, pedidos: 0, vendas: 0 })[0]).toContain("nenhum pedido");
    expect(dicas(t)[0]).toContain("vendendo");
    expect(dicas({ ...t, vendas: 20 })[0]).toContain("menos do que gastou");
  });
});

describe("sugestão da IA", () => {
  const contexto = { produtos: ["p1"], promocoes: ["pr1"], temPixel: false };
  it("só aproveita o que está dentro das opções e dos limites", () => {
    const r = aplicarSugestao({ nome: "Noite", texto: "Vem", objetivo: "pedidos", genero: "todos", idadeMin: 10, idadeMax: 90, raioKm: 500, total: 1_000_000, dias: 99, produtoId: "outra-loja", canais: "tiktok", formatos: ["feed", "x"], interesses: ["Pizza", 3] }, contexto);
    expect(r).toEqual({ rascunho: { nome: "Noite", texto: "Vem", genero: "todos", idadeMin: 18, idadeMax: 65, formatos: ["feed"] }, interesses: ["Pizza"] });
  });
  it("aceita produto e valores da própria loja e ignora lixo", () => {
    expect(aplicarSugestao({ produtoId: "p1", promocaoId: null, total: 80, dias: 4, raioKm: 3, canais: "instagram" }, contexto).rascunho).toEqual({ produtoId: "p1", divulga: "produto", total: 80, dias: 4, raioKm: 3, canais: "instagram" });
    expect(aplicarSugestao(null, contexto)).toEqual({ rascunho: {}, interesses: [] });
  });
});

describe("anúncio que abre o WhatsApp", () => {
  it("não cobra pedido do anúncio, que o sistema ainda não enxerga", () => {
    const d = dicas({ gasto: 50, exibicoes: 5000, cliques: 100, pedidos: 0, vendas: 0 }, "whatsapp");
    expect(d.join()).not.toContain("nenhum pedido");
  });
  it("a IA só sugere WhatsApp quando está liberado", () => {
    const base = { produtos: [], promocoes: [], temPixel: false };
    expect(aplicarSugestao({ objetivo: "whatsapp" }, base).rascunho.objetivo).toBeUndefined();
    expect(aplicarSugestao({ objetivo: "whatsapp" }, { ...base, whatsapp: true }).rascunho.objetivo).toBe("whatsapp");
  });
});

describe("erros por passo", () => {
  it("diz em que passo está o problema", () => {
    expect(erroNoPasso({ ...bom, idadeMin: 10 })?.passo).toBe(1);
    expect(erroNoPasso({ ...bom, texto: "" })?.passo).toBe(2);
    expect(erroNoPasso({ ...bom, formatos: [] })?.passo).toBe(3);
    expect(erroNoPasso({ ...bom, nome: "" })?.passo).toBe(4);
    expect(erroNoPasso(bom)).toBeNull();
  });
  it("só Stories no Facebook a Meta recusa", () => {
    expect(erroNoPasso({ ...bom, canais: "facebook", formatos: ["stories"] })?.passo).toBe(3);
    expect(erroNoPasso({ ...bom, canais: "ambos", formatos: ["stories"] })).toBeNull();
  });
});

describe("modelos e cupom", () => {
  it("nenhum modelo começa já com alerta de verba", () => {
    for (const m of Object.values(MODELOS_PADRAO)) expect(avisos({ ...bom, ...m }, {})).toEqual([]);
  });
  it("cupom sem escolher para no passo do anúncio", () => {
    expect(erroNoPasso({ ...bom, divulga: "cupom", cupomId: "" })?.passo).toBe(2);
  });
});

describe("isso não vai funcionar", () => {
  const agora = Date.parse("2026-12-10T12:00:00Z");
  const textos = (r: typeof bom, c: Parameters<typeof avisos>[1] = {}) => avisos(r, { agora, ...c }).map((a) => a.texto).join(" | ");
  it("não inventa problema", () => {
    expect(avisos(bom, { agora })).toEqual([]);
  });
  it("raio maior que a entrega, com conserto de um toque", () => {
    const [a] = avisos({ ...bom, raioKm: 10 }, { agora, raioEntrega: 4 });
    expect(a.texto).toContain("4 km");
    expect(a.corrigir).toEqual({ raioKm: 4 });
  });
  it("oferta que acaba antes da campanha", () => {
    expect(avisos(bom, { agora, ofertaFim: "2026-12-12T12:00:00Z" })[0].corrigir).toEqual({ dias: 2 });
  });
  it("pouco dinheiro por dia e público estreito", () => {
    expect(avisos({ ...bom, total: 60, dias: 10 }, { agora })[0].corrigir).toEqual({ dias: 6 });
    expect(textos({ ...bom, idadeMin: 30, idadeMax: 33 })).toContain("Pouca gente");
  });
  it("promessa sem oferta cadastrada e código fora do texto", () => {
    expect(textos({ ...bom, texto: "Frete grátis hoje!" })).toContain("não cadastrou");
    const comCupom = avisos({ ...bom, divulga: "cupom" }, { agora, codigo: "VOLTE10" });
    expect(comCupom[0].corrigir).toEqual({ texto: "Peça agora Use o cupom VOLTE10." });
    expect(textos({ ...bom, divulga: "cupom", texto: "Frete grátis com VOLTE10" }, { codigo: "VOLTE10" })).toBe("");
  });
});

describe("total e dias da IA", () => {
  it("não deixa o padrão ficar abaixo do mínimo dos dias sugeridos", () => {
    expect(aplicarSugestao({ dias: 10 }, { produtos: [], promocoes: [], temPixel: false }).rascunho).toEqual({ dias: 10, total: 60 });
  });
  it("aceita cupom da loja", () => {
    expect(aplicarSugestao({ cupomId: "c1" }, { produtos: [], promocoes: [], cupons: ["c1"], temPixel: false }).rascunho).toEqual({ cupomId: "c1", divulga: "cupom" });
  });
});

describe("produtosParaIa", () => {
  const p = (id: string, imagem_url: string | null) => ({ id, nome: id, imagem_url });

  it("põe quem tem foto na frente e não manda o endereço da foto", () => {
    expect(produtosParaIa([p("a", null), p("b", "x.jpg")])).toEqual([
      { id: "b", nome: "b", temFoto: true },
      { id: "a", nome: "a", temFoto: false },
    ]);
  });

  it("corta em 60 sem perder quem tem foto", () => {
    const lista = [...Array.from({ length: 70 }, (_, i) => p(`s${i}`, null)), p("foto", "x.jpg")];
    const r = produtosParaIa(lista);
    expect(r).toHaveLength(60);
    expect(r[0].id).toBe("foto");
  });
});

describe("emDias", () => {
  it("usa o singular só para um dia", () => {
    expect(emDias(1)).toBe("1 dia");
    expect(emDias(7)).toBe("7 dias");
  });
});

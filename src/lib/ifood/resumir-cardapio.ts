// Resposta do iFood (catálogos + categorias com itens) em algo pequeno e seguro para a tela. Puro e tolerante.
type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : []);
const txt = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

export interface ResumoCardapioIfood {
  catalogos: { id: string; contextos: string[]; status: string | null }[];
  categorias: { id: string; nome: string; status: string | null; itens: { id: string; nome: string; preco: number; status: string | null; horarios: string[] }[] }[];
}

export function resumirCardapio(catalogos: unknown, categorias: unknown): ResumoCardapioIfood {
  return {
    catalogos: arr(catalogos).flatMap((c) => {
      const id = txt(c.catalogId);
      return id ? [{ id, contextos: Array.isArray(c.context) ? c.context.filter((x): x is string => typeof x === "string") : [], status: txt(c.status) }] : [];
    }),
    categorias: arr(categorias).flatMap((c) => {
      const id = txt(c.id);
      const nome = txt(c.name);
      if (!id || !nome) return [];
      const itens = arr(c.items).flatMap((i) => {
        const iid = txt(i.id);
        const inome = txt(i.name);
        if (!iid || !inome) return [];
        const valor = Number(obj(i.price).value);
        // `shifts` do item (horário de venda): resumido em texto "18:00-23:00 seg,sex" só para conferência
        const horarios = arr(i.shifts).map((h) => {
          const dias = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].filter((d) => h[d] === true).map((d) => d.slice(0, 3));
          return `${String(h.startTime ?? "").slice(0, 5)}-${String(h.endTime ?? "").slice(0, 5)} ${dias.join(",")}`;
        });
        return [{ id: iid, nome: inome, preco: Number.isFinite(valor) ? valor : 0, status: txt(i.status), horarios }];
      });
      return [{ id, nome, status: txt(c.status), itens }];
    }),
  };
}

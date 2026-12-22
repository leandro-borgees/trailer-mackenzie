// Converte um produto do Trailler no corpo que o iFood espera em POST /categories e PUT /items. Puro (sem rede nem banco).
// Formato: docs/plano-catalogo-escrita.md. Os campos marcados "a confirmar" ainda não foram aceitos pela API real.
import { createHash } from "node:crypto";

export interface OpcaoParaIfood {
  id: string;
  ifood_opcao_id: string | null;
  nome: string;
  preco: number;
  disponivel: boolean;
  imagem_url?: string | null;
  /** preenchido depois do upload no iFood */
  imagePath?: string;
}
export interface GrupoParaIfood {
  id: string;
  ifood_grupo_id: string | null;
  nome: string;
  minimo: number;
  maximo: number;
  opcoes: OpcaoParaIfood[];
}
export type ContextoIfood = "DEFAULT" | "WHITELABEL" | "INDOOR";
/** Canais de venda do iFood: DEFAULT = Entrega, WHITELABEL = Cardápio Digital, INDOOR = Consumo no Local. */
export const NOME_DO_CANAL: Record<ContextoIfood, string> = { DEFAULT: "Entrega", WHITELABEL: "Cardápio Digital", INDOOR: "Consumo no Local" };
/** Preço e/ou status diferentes só nesse canal (o resto herda o do item). */
export interface CanalParaIfood {
  contexto: ContextoIfood;
  preco?: number;
  disponivel?: boolean;
}

export const DIAS_SEMANA = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
export type DiaSemanaIfood = (typeof DIAS_SEMANA)[number];
export const NOME_DO_DIA: Record<DiaSemanaIfood, string> = { monday: "segunda", tuesday: "terça", wednesday: "quarta", thursday: "quinta", friday: "sexta", saturday: "sábado", sunday: "domingo" };
/** Item só à venda neste período, nestes dias da semana (campo `shifts` do item; formato a confirmar na loja de teste). */
export interface HorarioParaIfood {
  dias: DiaSemanaIfood[];
  /** "HH:mm" */
  inicio: string;
  fim: string;
}
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface ProdutoParaIfood {
  id: string;
  nome: string;
  descricao: string | null;
  categoria: string | null;
  preco: number;
  disponivel: boolean;
  imagem_url?: string | null;
  imagePath?: string;
  tamanhos: { nome: string; preco: number }[];
  grupos: GrupoParaIfood[];
  /** vazio = o item vale igual em todos os canais */
  canais?: CanalParaIfood[];
  /** vazio = à venda o dia todo */
  horarios?: HorarioParaIfood[];
}

export type StatusIfood = "AVAILABLE" | "UNAVAILABLE";
export interface CorpoItemIfood {
  item: { id: string; type: "DEFAULT"; categoryId: string; productId: string; status: StatusIfood; price: { value: number }; externalCode: string; shifts?: { startTime: string; endTime: string; monday: boolean; tuesday: boolean; wednesday: boolean; thursday: boolean; friday: boolean; saturday: boolean; sunday: boolean }[]; contextModifiers?: { catalogContext: ContextoIfood; price?: { value: number }; status: StatusIfood }[] };
  products: { id: string; name: string; description?: string; imagePath?: string; optionGroups?: { id: string; min: number; max: number }[] }[];
  optionGroups: { id: string; name: string; status: StatusIfood; optionGroupType: string; optionIds: string[] }[];
  options: { id: string; productId: string; status: StatusIfood; price: { value: number } }[];
}

const MAX_NOME = 100;
const MAX_DESCRICAO = 500;
const dinheiro = (v: number) => Math.round(v * 100) / 100;
const status = (ativo: boolean): StatusIfood => (ativo ? "AVAILABLE" : "UNAVAILABLE");

export function normalizarNome(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}
export function nomeDaCategoria(p: Pick<ProdutoParaIfood, "categoria">): string {
  return p.categoria?.trim() || "Geral";
}
export function acharCategoria<T extends { name: string }>(categorias: T[], nome: string): T | undefined {
  const alvo = normalizarNome(nome);
  return categorias.find((c) => normalizarNome(c.name) === alvo);
}
export function corpoDaCategoria(nome: string) {
  return { name: nome.trim(), status: "AVAILABLE" as const, template: "DEFAULT" as const };
}

/** Problemas que o iFood recusaria (limites da homologação). Lista vazia = pode enviar. */
export function validarItem(p: ProdutoParaIfood): string[] {
  const erros: string[] = [];
  const nome = p.nome.trim();
  if (!nome) erros.push("O produto precisa de um nome.");
  else if (nome.length > MAX_NOME) erros.push(`O nome passa de ${MAX_NOME} caracteres (o iFood aceita até ${MAX_NOME}).`);
  if ((p.descricao ?? "").length > MAX_DESCRICAO) erros.push(`A descrição passa de ${MAX_DESCRICAO} caracteres (o iFood aceita até ${MAX_DESCRICAO}).`);
  if (!(p.preco > 0)) erros.push("O preço precisa ser maior que zero.");
  const vistos = new Set<string>();
  for (const c of p.canais ?? []) {
    if (vistos.has(c.contexto)) erros.push(`O canal ${NOME_DO_CANAL[c.contexto]} aparece mais de uma vez.`);
    vistos.add(c.contexto);
    if (c.preco !== undefined && !(c.preco > 0)) erros.push(`O preço no canal ${NOME_DO_CANAL[c.contexto]} precisa ser maior que zero.`);
  }
  for (const h of p.horarios ?? []) {
    if (!HORA.test(h.inicio) || !HORA.test(h.fim)) erros.push("O horário precisa estar no formato HH:mm.");
    else if (h.inicio >= h.fim) erros.push("O horário de início precisa ser antes do fim.");
    if (h.dias.length === 0) erros.push("Escolha ao menos um dia da semana no horário.");
  }
  return erros;
}

/** UUID v4 estável a partir de um texto: o mesmo produto gera sempre os mesmos ids, então reenviar atualiza em vez de duplicar. */
function idEstavel(semente: string): string {
  const h = createHash("sha256").update(semente).digest();
  h[6] = (h[6] & 0x0f) | 0x40;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

/** `itemIdExistente`: id do item no iFood quando o produto já está vinculado (importado ou enviado antes). */
export function corpoDoItem(p: ProdutoParaIfood, categoriaId: string, itemIdExistente?: string): CorpoItemIfood {
  const erros = validarItem(p);
  if (erros.length) throw new Error(erros.join(" "));

  const grupos: GrupoParaIfood[] = [...p.grupos];
  let precoBase = dinheiro(p.preco);
  if (p.tamanhos.length > 0) {
    // no Trailler o tamanho TEM o preço do produto; no iFood a opção soma ao preço do item: base = menor tamanho
    precoBase = dinheiro(Math.min(...p.tamanhos.map((t) => t.preco)));
    grupos.unshift({
      id: `tamanho-${p.id}`,
      ifood_grupo_id: null,
      nome: "Tamanho",
      minimo: 1,
      maximo: 1,
      opcoes: p.tamanhos.map((t, i) => ({ id: `tamanho-${p.id}-${i}`, ifood_opcao_id: null, nome: t.nome, preco: dinheiro(t.preco - precoBase), disponivel: true })),
    });
  }

  const idProduto = idEstavel(`produto:${p.id}`);
  const products: CorpoItemIfood["products"] = [{ id: idProduto, name: p.nome.trim() }];
  if (p.descricao?.trim()) products[0].description = p.descricao.trim();
  if (p.imagePath) products[0].imagePath = p.imagePath;
  const optionGroups: CorpoItemIfood["optionGroups"] = [];
  const options: CorpoItemIfood["options"] = [];
  const refs: { id: string; min: number; max: number }[] = [];

  for (const g of grupos) {
    const gid = g.ifood_grupo_id || idEstavel(`grupo:${g.id}`);
    const ids: string[] = [];
    for (const o of g.opcoes) {
      const oid = o.ifood_opcao_id || idEstavel(`opcao:${o.id}`);
      const pid = idEstavel(`produto-opcao:${o.id}`);
      products.push({ id: pid, name: o.nome.trim(), ...(o.imagePath ? { imagePath: o.imagePath } : {}) });
      options.push({ id: oid, productId: pid, status: status(o.disponivel), price: { value: dinheiro(o.preco) } });
      ids.push(oid);
    }
    // a confirmar na loja de teste: tipo do grupo (SPECIFICATION é a escolha neutra)
    optionGroups.push({ id: gid, name: g.nome.trim(), status: "AVAILABLE", optionGroupType: "SPECIFICATION", optionIds: ids });
    refs.push({ id: gid, min: g.minimo, max: g.maximo });
  }
  if (refs.length) products[0].optionGroups = refs;

  return {
    item: {
      id: itemIdExistente || idEstavel(`item:${p.id}`),
      type: "DEFAULT",
      categoryId: categoriaId,
      productId: idProduto,
      status: status(p.disponivel),
      price: { value: precoBase },
      externalCode: `TRL-${p.id}`,
      ...(p.horarios?.length
        ? { shifts: p.horarios.map((h) => ({ startTime: `${h.inicio}:00`, endTime: `${h.fim}:00`, ...(Object.fromEntries(DIAS_SEMANA.map((d) => [d, h.dias.includes(d)])) as Record<DiaSemanaIfood, boolean>) })) }
        : {}),
      ...(p.canais?.length
        ? { contextModifiers: p.canais.map((c) => ({ catalogContext: c.contexto, ...(c.preco !== undefined ? { price: { value: dinheiro(c.preco) } } : {}), status: status(c.disponivel ?? p.disponivel) })) }
        : {}),
    },
    products,
    optionGroups,
    options,
  };
}

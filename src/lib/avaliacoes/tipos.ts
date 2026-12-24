export type AvaliacaoPublica = { nota: number; comentario: string | null; nome: string; criado_em: string };
export type ResumoAvaliacoes = { total: number; media: number | null; itens: AvaliacaoPublica[] };
export type AvaliacaoAdmin = { id: string; nota: number; comentario: string | null; comentario_oculto: boolean; criado_em: string; pedido_id: string };
export const estrelas = (nota: number) => "★".repeat(Math.round(nota)) + "☆".repeat(5 - Math.round(nota));

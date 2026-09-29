import type { Produto } from "@/lib/types";

// Dados de demonstração no formato da tabela `produtos` — usados enquanto o
// Supabase não está configurado (ver isSupabaseConfigured).
const produtosMockBase: Omit<Produto, "gerenciar_estoque" | "estoque_quantidade">[] = [
  {
    id: "burger-classico",
    nome: "Burger Clássico",
    descricao:
      "Pão brioche, blend 160g, queijo prato, alface, tomate e maionese da casa.",
    categoria: "Lanches",
    preco: 24.9,
    imagem_url:
      "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=700&q=70",
    disponivel_hoje: true,
    ativo: true,
    criado_em: "2026-01-10T12:00:00.000Z",
    tamanhos: [],
  },
  {
    id: "frango-grill",
    nome: "Frango Grill",
    descricao:
      "Filé de peito grelhado, pão australiano, catupiry, rúcula e tomate seco.",
    categoria: "Lanches",
    preco: 27.9,
    imagem_url:
      "https://images.unsplash.com/photo-1550547660-d9450f859349?w=700&q=70",
    disponivel_hoje: true,
    ativo: true,
    criado_em: "2026-01-10T12:00:00.000Z",
    tamanhos: [],
  },
  {
    id: "frango-crocante",
    nome: "Frango Crocante",
    descricao:
      "Pão brioche, filé de frango empanado, alface, tomate, cebola roxa e maionese especial.",
    categoria: "Promoções",
    preco: 25.9,
    imagem_url:
      "https://images.unsplash.com/photo-1571091718767-18b5b1457add?w=700&q=70",
    disponivel_hoje: true,
    ativo: true,
    criado_em: "2026-01-10T12:00:00.000Z",
    tamanhos: [],
  },
  {
    id: "burger-fresh",
    nome: "Burger Fresh",
    descricao: "Blend 140g, queijo minas, alface americana e molho fresh de ervas.",
    categoria: "Lanches",
    preco: 22.9,
    imagem_url:
      "https://images.unsplash.com/photo-1553979459-d2229ba7433b?w=700&q=70",
    disponivel_hoje: false,
    ativo: true,
    criado_em: "2026-01-10T12:00:00.000Z",
    tamanhos: [],
  },
  {
    id: "suco-natural",
    nome: "Suco Natural",
    descricao: "Feito na hora, sabor do dia (perguntar disponibilidade no balcão).",
    categoria: "Bebidas",
    preco: 9.9,
    imagem_url:
      "https://images.unsplash.com/photo-1622597467836-f3285f2131b8?w=700&q=70",
    disponivel_hoje: true,
    ativo: true,
    criado_em: "2026-01-10T12:00:00.000Z",
    tamanhos: [],
  },
  {
    id: "refrigerante-lata",
    nome: "Refrigerante Lata",
    descricao: "Gelado, 350ml.",
    categoria: "Bebidas",
    preco: 6.5,
    imagem_url:
      "https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=700&q=70",
    disponivel_hoje: true,
    ativo: true,
    criado_em: "2026-01-10T12:00:00.000Z",
    tamanhos: [],
  },
  {
    id: "brownie",
    nome: "Brownie",
    descricao: "Brownie de chocolate com nozes, feito artesanalmente.",
    categoria: "Sobremesas",
    preco: 12.9,
    imagem_url:
      "https://images.unsplash.com/photo-1606313564200-e75d5e30476c?w=700&q=70",
    disponivel_hoje: true,
    ativo: true,
    criado_em: "2026-01-10T12:00:00.000Z",
    tamanhos: [],
  },
  {
    id: "picole-artesanal",
    nome: "Picolé Artesanal",
    descricao: "Sabores variados — pergunte o do dia.",
    categoria: "Sobremesas",
    preco: 8.9,
    imagem_url:
      "https://images.unsplash.com/photo-1560801619-01e64c757e04?w=700&q=70",
    disponivel_hoje: false,
    ativo: true,
    criado_em: "2026-01-10T12:00:00.000Z",
    tamanhos: [],
  },
];

export const produtosMock: Produto[] = produtosMockBase.map((p) => ({
  ...p,
  gerenciar_estoque: false,
  estoque_quantidade: null,
}));

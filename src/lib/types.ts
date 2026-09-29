// Tipos espelham as tabelas de schema-ifood-condominio.sql — mantenha os
// nomes de campo em português idênticos ao schema pra trocar mock por
// consulta real ao Supabase sem precisar remapear nada.

export type StatusPedido =
  | "aguardando_pagamento"
  | "recebido"
  | "em_preparo"
  | "finalizado"
  | "retirado"
  | "cancelado";

export interface Perfil {
  id: string;
  nome: string;
  sobrenome: string;
  celular: string;
  notificacoes_cardapio: boolean;
  criado_em: string;
}

export interface Loja {
  id: string;
  slug: string;
  nome: string;
  ativa: boolean;
  cor_primaria: string;
}

export interface ProdutoTamanho {
  id: string;
  produto_id: string;
  nome: string;
  preco: number;
  // preenchido só quando há promoção vigente: `preco` já vem com o desconto
  preco_original?: number;
  ordem: number;
}

export interface Produto {
  id: string;
  nome: string;
  descricao: string | null;
  categoria: string | null;
  preco: number;
  // preenchidos só quando há promoção vigente: `preco` já vem com o desconto
  preco_original?: number;
  desconto_percentual?: number;
  imagem_url: string | null;
  disponivel_hoje: boolean;
  ativo: boolean;
  criado_em: string;
  gerenciar_estoque: boolean;
  // presente só quando gerenciar_estoque = true
  estoque_quantidade: number | null;
  // [] = produto de tamanho único (usa `preco` direto). Não-vazio = cliente
  // escolhe um tamanho antes de adicionar ao carrinho (preço vem do tamanho).
  tamanhos: ProdutoTamanho[];
}

export interface PedidoItem {
  id: string;
  pedido_id: string;
  produto_id: string;
  nome_produto_no_momento: string;
  tamanho_nome: string | null;
  quantidade: number;
  preco_no_momento: number;
  observacoes: string | null;
}

export interface Pedido {
  id: string;
  cliente_id: string;
  // ausente só no modo mock (sem Supabase) — sempre presente vindo do banco.
  loja_id?: string;
  status: StatusPedido;
  valor_total: number;
  pagamento_gateway: string;
  pagamento_metodo: "pix" | "debito" | "credito" | null;
  pagamento_referencia: string | null;
  criado_em: string;
  atualizado_em: string;
  // calculado no servidor quando o status vira 'em_preparo' (ver
  // atualizar_status_pedido) — nulo antes disso.
  pronto_estimado_em?: string | null;
}

export interface PedidoComItens extends Pedido {
  itens: PedidoItem[];
}

export interface PedidoAdmin extends PedidoComItens {
  cliente_nome: string;
  cliente_celular?: string | null;
}

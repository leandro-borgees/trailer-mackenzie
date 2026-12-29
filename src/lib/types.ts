import type { DadosIfoodEntrega, DadosIfoodPlataforma } from "@/lib/ifood/shipping-tipos";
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

export interface ProdutoOpcao {
  id: string;
  grupo_id: string;
  nome: string;
  preco: number;
  disponivel: boolean;
  ordem: number;
  ifood_opcao_id?: string | null;
  imagem_url?: string | null;
  /** quantas vezes esta opção pode se repetir no mesmo item; null/undefined = sem limite (só o máximo do grupo vale) */
  limite_repeticao?: number | null;
}

/** Grupo de complementos de um produto (ex.: "Adicionais", "Escolha o molho"). */
export interface ProdutoGrupo {
  id: string;
  produto_id: string;
  nome: string;
  minimo: number;
  maximo: number;
  ordem: number;
  ifood_grupo_id?: string | null;
  opcoes: ProdutoOpcao[];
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
  // true: a promoção vigente deste produto sai com entrega grátis (checado de novo no servidor)
  frete_gratis_promocao?: boolean;
  imagem_url: string | null;
  disponivel_hoje: boolean;
  ativo: boolean;
  criado_em: string;
  // ordem manual do lojista dentro da categoria (null = padrão, mais vendido primeiro)
  ordem?: number | null;
  gerenciar_estoque: boolean;
  // presente só quando gerenciar_estoque = true
  estoque_quantidade: number | null;
  // [] = produto de tamanho único (usa `preco` direto). Não-vazio = cliente
  // escolhe um tamanho antes de adicionar ao carrinho (preço vem do tamanho).
  tamanhos: ProdutoTamanho[];
  // complementos; ausente ou [] = produto sem complementos.
  grupos?: ProdutoGrupo[];
  // importado do iFood e ainda não publicado: aparece só no painel do lojista.
  rascunho?: boolean;
  // id do item no iFood (produto importado de lá)
  ifood_item_id?: string | null;
}

export interface PedidoItem {
  id: string;
  pedido_id: string;
  // nulo em item vindo de fora (iFood) que não casa com um produto nosso.
  produto_id: string | null;
  nome_produto_no_momento: string;
  tamanho_nome: string | null;
  quantidade: number;
  preco_no_momento: number;
  observacoes: string | null;
  // complementos do item (só pedidos do iFood)
  opcoes?: OpcaoItem[] | null;
}

export interface OpcaoItem {
  /** id da opção no canal de fora (usado nos vínculos de tamanho/adicional) */
  id_externo?: string;
  nome: string;
  quantidade: number;
  preco: number;
}

import type { EnderecoEntrega, EntregaStatus } from "@/lib/entrega/pedido";

export type OrigemPedido = "proprio" | "ifood" | "99food" | "keeta" | "balcao";

/** Dados extras de pedido vindo de fora, já formatados pra tela/comanda. */
export interface OrigemDados {
  // venda de balcão: desconto dado no caixa (gravado por balcao_vender)
  desconto?: { valor: number } | null;
  // pedido por telefone que paga na entrega, e o troco a levar
  a_receber?: boolean;
  troco?: number;
  tipo?: "entrega" | "retirada" | "local";
  // iFood: delivery.deliveredBy (MERCHANT = entrega da própria loja)
  entregue_por?: string | null;
  endereco?: string | null;
  pagamento?: string | null;
  observacoes?: string | null;
  agendado_para?: string | null;
  // id do cliente na plataforma de origem (iFood: customer.id); reconhece o mesmo cliente entre pedidos
  cliente_externo_id?: string | null;
  taxa_entrega?: number | null;
  taxa_servico?: number | null;
  // 99Food: taxa de pedido abaixo do mínimo e gorjeta do entregador da loja
  taxa_pedido_minimo?: number | null;
  gorjeta?: number | null;
  // cupom/desconto do pedido e quem paga (iFood, loja ou outros); o iFood exige mostrar os dois
  cupom?: { valor: number; ifood: number; plataforma?: number; loja: number; outros: number } | null;
  // código que o entregador/cliente informa na coleta (iFood: delivery.pickupCode)
  codigo_coleta?: string | null;
  // 99Food: id longo do pedido lá, talheres, localizador (entrega da loja) e código de retirada
  pedido_externo?: string | null;
  talheres?: boolean | null;
  localizador?: string | null;
  link_confirmacao?: string | null;
  codigo_retirada?: string | null;
  // CPF/CNPJ na nota fiscal, quando o cliente informa
  documento?: string | null;
  // quando o pedido foi cancelado: quem cancelou e o motivo (evento CAN do iFood)
  cancelamento?: { origem?: string | null; motivo?: string | null } | null;
}

export interface Pedido {
  id: string;
  // nulo em pedido vindo de fora (iFood): o cliente não tem conta aqui.
  cliente_id: string | null;
  // ausente só no modo mock (sem Supabase) — sempre presente vindo do banco.
  loja_id?: string;
  status: StatusPedido;
  // desconto do cupom de fidelidade, já abatido de valor_total
  cupom_desconto?: number | null;
  /** recado do cliente sobre o pedido inteiro (checkout do site) */
  observacao?: string | null;
  valor_total: number;
  pagamento_gateway: string;
  pagamento_metodo: "pix" | "debito" | "credito" | "dinheiro" | "fiado" | "misto" | import("@/lib/pagamento/na-entrega").FormaNaEntrega | null;
  pagamento_referencia: string | null;
  criado_em: string;
  atualizado_em: string;
  // calculado no servidor quando o status vira 'em_preparo' (ver
  // atualizar_status_pedido) — nulo antes disso.
  pronto_estimado_em?: string | null;
  origem?: OrigemPedido;
  /** "whatsapp" em pedido do site feito pelo robô do WhatsApp (origem continua "proprio") */
  canal?: "whatsapp" | null;
  origem_pedido_id?: string | null;
  origem_codigo?: string | null;
  /** número curto do pedido (banco, a partir de 1001) */
  numero?: number | null;
  /** conta (loja do marketplace) de onde o pedido veio: loja_integracoes.id; nulo = origem não comprovada */
  integracao_id?: string | null;
  /** nome da conta quando o pedido chegou (histórico) */
  origem_nome?: string | null;
  cliente_nome_externo?: string | null;
  cliente_celular_externo?: string | null;
  origem_dados?: OrigemDados | null;
  // entrega própria da loja (ver docs/plano-entrega.md); ausente/retirada = cliente busca no local
  tipo_entrega?: "retirada" | "entrega";
  endereco_entrega?: EnderecoEntrega | null;
  /** entrega parceira (iFood): link de rastreio e código de entrega, lidos pelo cliente; nunca telefone */
  entrega_dados?: { responsavel?: string | null; ifood?: DadosIfoodEntrega; ifood_plataforma?: DadosIfoodPlataforma } | null;
  distancia_km?: number | null;
  taxa_entrega?: number | null;
  entrega_status?: EntregaStatus | null;
}

/** Pedido de cancelamento do cliente (handshake do iFood) esperando resposta da loja. */
export interface Disputa {
  id: string;
  pedido_id: string | null;
  pedido_origem_id: string;
  acao: string | null;
  mensagem: string | null;
  expira_em: string | null;
  acao_timeout: string | null;
  status: "pendente" | "aceita" | "recusada" | "expirada" | "encerrada";
  /** só em cancelamento parcial (PARTIAL_CANCELLATION): nome e quantidade já resolvidos contra o pedido */
  itens?: { nome: string; quantidade: number; motivo: string | null }[] | null;
}

export interface PedidoComItens extends Pedido {
  itens: PedidoItem[];
}

export interface PedidoAdmin extends PedidoComItens {
  /** Horários gravados por trigger (migration 2026-12-19). Ausentes em pedido antigo. */
  pronto_em?: string | null;
  saiu_em?: string | null;
  concluido_em?: string | null;
  entrega_dados?: { responsavel?: string | null; ifood?: DadosIfoodEntrega; ifood_plataforma?: DadosIfoodPlataforma } | null;
  /** itens de pedido externo sem vínculo de estoque (aguardam ação do operador); ausente = nenhum */
  estoque_pendente?: string[];
  /** itens/ingredientes que ficaram com saldo negativo por causa deste pedido */
  sem_cobertura?: string[];
  cliente_nome: string;
  cliente_celular?: string | null;
  /** pagar na entrega (migration 2027-01-10): ainda não recebido */
  recebimento_pendente?: boolean;
  troco_para?: number | null;
}

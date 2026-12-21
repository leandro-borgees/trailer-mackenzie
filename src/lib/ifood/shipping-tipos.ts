// Tipos e rótulos do Shipping que o NAVEGADOR também usa (sem import de servidor).

/** O que fica em `pedidos.entrega_dados.ifood` (o cliente lê: sem telefone nem dado de cobrança). */
export interface DadosIfoodEntrega {
  id?: string;
  estado?: string;
  conexaoId?: string;
  quoteId?: string;
  valorFrete?: number;
  trackingUrl?: string | null;
  codigo?: string;
  endereco?: string;
  enderecoPedidoEm?: string;
  confianca?: string | null;
  localizacao?: { lat: number; lng: number; previstoEm: string | null } | null;
  erro?: string;
  atualizado_em?: string;
}

const ROTULOS: Record<string, string> = {
  registrando: "Chamando o entregador…",
  procurando: "Procurando entregador",
  motorista_atribuido: "Entregador a caminho da loja",
  em_transito: "Entregador a caminho do cliente",
  concluida: "Entregue",
  cancelando: "Cancelando a entrega…",
  cancelada: "Entrega cancelada",
  cancelamento_falhou: "Não foi possível cancelar",
  falhou: "Não foi possível chamar o entregador",
};

export const rotuloEntregaIfood = (estado: string | undefined): string => (estado ? (ROTULOS[estado] ?? "Entrega do iFood") : "Entrega do iFood");

/** Entrega do iFood em andamento (ocupa o pedido): bloqueia chamar outro entregador. */
export const entregaIfoodAtiva = (d: DadosIfoodEntrega | undefined | null): boolean => !!d?.estado && !["cancelada", "falhou"].includes(d.estado);

/** Com entregador chamado, o cancelamento só vale até o entregador pegar o pedido (a lista de motivos do iFood decide; aqui só a dica). */
export const entregaIfoodPodeCancelar = (d: DadosIfoodEntrega | undefined | null): boolean => !!d?.id && ["procurando", "motorista_atribuido", "cancelamento_falhou"].includes(d.estado ?? "");

/** Mudança de endereço pedida e ainda sem resposta (o iFood nega sozinho em 15 min). */
export const enderecoPendenteIfood = (d: DadosIfoodEntrega | undefined | null, agora = Date.now()): { restanteMin: number } | null => {
  if (d?.endereco !== "pedido" || !d.enderecoPedidoEm) return null;
  const restante = 15 - (agora - new Date(d.enderecoPedidoEm).getTime()) / 60000;
  return restante > 0 ? { restanteMin: Math.max(1, Math.ceil(restante)) } : null;
};

import type { PedidoAdmin, PedidoItem } from "@/lib/types";

interface PerfilResumo {
  id: string;
  nome: string;
  sobrenome: string;
  celular: string | null;
}

type LinhaPedido = Omit<PedidoAdmin, "itens" | "cliente_nome" | "cliente_celular">;

/** Junta pedidos (da view do admin), itens e perfis num PedidoAdmin. Pedido
 * vindo de fora (iFood) não tem perfil: usa nome/celular gravados no próprio
 * pedido. Compartilhado entre a leitura no servidor e a do navegador. */
export function montarPedidosAdmin(pedidos: LinhaPedido[], itens: PedidoItem[], perfis: PerfilResumo[], pendencias: { pedido_id: string; nome: string }[] = [], semCobertura: { pedido_id: string; nome: string }[] = []): PedidoAdmin[] {
  const perfilPorId = new Map(perfis.map((p) => [p.id, p]));
  const pendentePorPedido = new Map<string, string[]>();
  for (const x of pendencias) pendentePorPedido.set(x.pedido_id, [...(pendentePorPedido.get(x.pedido_id) ?? []), x.nome]);
  const descobertoPorPedido = new Map<string, string[]>();
  for (const x of semCobertura) descobertoPorPedido.set(x.pedido_id, [...new Set([...(descobertoPorPedido.get(x.pedido_id) ?? []), x.nome])]);

  return pedidos.map((p) => {
    const perfil = p.cliente_id ? perfilPorId.get(p.cliente_id) : undefined;
    return {
      ...p,
      itens: itens.filter((i) => i.pedido_id === p.id),
      ...(pendentePorPedido.has(p.id) ? { estoque_pendente: pendentePorPedido.get(p.id) } : {}),
      ...(descobertoPorPedido.has(p.id) ? { sem_cobertura: descobertoPorPedido.get(p.id) } : {}),
      cliente_nome: p.cliente_nome_externo || (perfil ? `${perfil.nome} ${perfil.sobrenome}` : "Cliente"),
      cliente_celular: p.cliente_celular_externo || perfil?.celular || null,
    };
  });
}

/** Ids de cliente (contas nossas) presentes nos pedidos — pedido de fora não tem. */
export function idsDeClientes(pedidos: { cliente_id: string | null }[]): string[] {
  return [...new Set(pedidos.map((p) => p.cliente_id).filter((id): id is string => !!id))];
}

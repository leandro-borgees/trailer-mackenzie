import { getClientesAdmin } from "@/lib/data/clientes-admin";
import { getClientesExternos } from "@/lib/data/clientes-externos";
import type { ClienteBase } from "@/lib/operacao/analise";

/** Clientes do site e dos marketplaces na mesma forma. */
export async function getBaseDeClientes(lojaId: string): Promise<ClienteBase[]> {
  const [site, externos] = await Promise.all([getClientesAdmin(lojaId), getClientesExternos(lojaId)]);
  return [
    ...site.map((c) => ({ id: c.cliente_id, nome: c.nome, celular: c.celular || null, origem: "proprio", pedidos: c.pedidos, total: Number(c.total_gasto), primeiro: c.primeiro_pedido_em, ultimo: c.ultimo_pedido_em })),
    // telefone de marketplace é virtual: não serve para contato
    ...externos.map((c) => ({ id: `${c.origem}:${c.chave}`, nome: c.nome, celular: null, origem: c.origem, pedidos: c.pedidos, total: c.total_gasto, primeiro: c.primeiro_pedido_em, ultimo: c.ultimo_pedido_em })),
  ];
}

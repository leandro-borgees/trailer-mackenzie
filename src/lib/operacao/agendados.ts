/** Pedido marcado pra mais tarde que o tempo de preparo: ainda não é pra fazer. */
export function paraDepois(p: { origem_dados?: { agendado_para?: string | null } | null }, agora: Date, preparoMin: number): boolean {
  const quando = p.origem_dados?.agendado_para;
  return !!quando && Date.parse(quando) - preparoMin * 60_000 > agora.getTime();
}

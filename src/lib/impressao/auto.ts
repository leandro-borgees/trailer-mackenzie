/** Regra da impressão automática: o que imprimir agora e o que passa a contar como já visto.
 * Na primeira olhada (tela recém-aberta) e com o automático desligado nada é impresso, só marcado. */
export function novosParaImprimir(fila: string[], vistos: string[], primeira: boolean, ligado: boolean, limite = 200) {
  const ja = new Set(vistos);
  const novos = fila.filter((id) => !ja.has(id));
  return { imprimir: primeira || !ligado ? [] : novos, vistos: [...vistos, ...novos].slice(-limite) };
}

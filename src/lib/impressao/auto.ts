/** Regra da impressão automática: o que imprimir agora e o que passa a contar como já visto.
 * Na primeira olhada (tela recém-aberta) e com o automático desligado nada é impresso, só marcado. */
export function novosParaImprimir(fila: string[], vistos: string[], primeira: boolean, ligado: boolean, limite = 200) {
  const ja = new Set(vistos);
  const novos = fila.filter((id) => !ja.has(id));
  // quem ainda está na fila nunca é esquecido pelo corte, senão seria impresso de novo
  const naFila = new Set(fila);
  const antigos = vistos.filter((id) => !naFila.has(id)).slice(-limite);
  return { imprimir: primeira || !ligado ? [] : novos, vistos: [...antigos, ...fila] };
}

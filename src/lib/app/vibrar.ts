/** Toque curto no aparelho (Android). Onde não existe, não faz nada. */
export function vibrar(ms: number | number[] = 12) {
  if (typeof navigator !== "undefined") navigator.vibrate?.(ms);
}

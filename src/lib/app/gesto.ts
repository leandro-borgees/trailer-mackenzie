/** Para que lado o dedo está indo. `null` enquanto andou pouco demais pra decidir. */
export function eixoDoGesto(dx: number, dy: number): "x" | "y" | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return null;
  return Math.abs(dx) > Math.abs(dy) * 1.3 ? "x" : "y";
}

/** Ao soltar: andou o bastante no sentido de fechar (ou remover), ou foi um puxão rápido. */
export function soltouParaFechar(distancia: number, ms: number, tamanho: number): boolean {
  return distancia > 30 && (distancia > Math.min(120, tamanho * 0.3) || distancia / Math.max(ms, 1) > 0.5);
}

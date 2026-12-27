/** Sentido da animação ao trocar de aba no menu inferior (tipos usados pelo <ViewTransition>). */
export function tipoDaTroca(de: number, para: number): string[] {
  if (de < 0 || de === para) return [];
  return [para > de ? "mv-frente" : "mv-tras"];
}

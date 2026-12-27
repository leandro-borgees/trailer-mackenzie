/** ID de medição do Google Analytics 4 (G-XXXXXXXXXX). É público: aparece no código da página.
 * Vazio = nada é carregado. */
export const GA_ID: string = "";

export const gaValido = (id: string) => /^G-[A-Z0-9]{6,}$/.test(id);

// nome do evento já diz onde foi: aparece no relatório sem configurar nada no Google
const limpo = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

export function eventoDoClique({ cta, secao }: { cta?: string | null; secao?: string | null }): string {
  if (cta) return `whatsapp_${limpo(cta)}`;
  return `clique_${limpo(secao ?? "") || "pagina"}`.slice(0, 40);
}

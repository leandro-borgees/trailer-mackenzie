/** O ID do Pixel vai pra dentro de um script no site da loja: só números. */
export const pixelValido = (id: unknown): id is string => typeof id === "string" && /^\d{10,20}$/.test(id);

type Fbq = (...args: unknown[]) => void;

/** Avisa o Pixel, se a loja tiver um. Sem dado do cliente: só o evento e valores. */
export function rastrear(evento: "PageView" | "AddToCart" | "InitiateCheckout" | "Purchase", dados?: { value?: number; currency?: "BRL" }) {
  if (typeof window === "undefined") return;
  (window as unknown as { fbq?: Fbq }).fbq?.("track", evento, dados);
}

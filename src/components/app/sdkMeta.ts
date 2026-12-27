"use client";

// SDK do Facebook, usado pra conectar WhatsApp e conta de anúncios.
export type SdkMeta = {
  init: (p: { appId: string; autoLogAppEvents: boolean; xfbml: boolean; version: string }) => void;
  login: (cb: (r: { authResponse?: { code?: string; accessToken?: string } }) => void, p: Record<string, unknown>) => void;
};

const janela = () => window as unknown as { FB?: SdkMeta; fbAsyncInit?: () => void };

export const sdkMeta = () => janela().FB;

/** Carregar antes do clique, senão o navegador bloqueia a janela. */
export function carregarSdkMeta(appId: string) {
  if (janela().FB || document.getElementById("facebook-jssdk")) return;
  janela().fbAsyncInit = () => janela().FB?.init({ appId, autoLogAppEvents: true, xfbml: false, version: "v25.0" });
  const s = document.createElement("script");
  s.id = "facebook-jssdk";
  s.src = "https://connect.facebook.net/pt_BR/sdk.js";
  s.async = true;
  s.onerror = () => s.remove();
  document.body.appendChild(s);
}

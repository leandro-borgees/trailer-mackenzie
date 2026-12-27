"use client";

function urlBase64ParaUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const base64Normalizado = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const bruto = window.atob(base64Normalizado);
  return Uint8Array.from([...bruto].map((c) => c.charCodeAt(0)));
}

export function pushSuportado(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window;
}

/** Pede permissão, registra o service worker e salva a inscrição no Supabase. */
export function ativarNotificacoesCardapio(lojaId: string): Promise<void> {
  return inscrever(lojaId, { avisos_pedido: false });
}

/** Só avisos do andamento do pedido ("saiu para entrega"): não liga as promoções da loja. */
export function ativarAvisosDoPedido(lojaId: string): Promise<void> {
  return inscrever(lojaId, { avisos_pedido: true });
}

/** Pede permissão, registra o service worker e devolve a inscrição deste navegador. */
export async function obterInscricao(): Promise<PushSubscription> {
  if (!pushSuportado()) throw new Error("Esse navegador não suporta notificações push.");

  const chavePublica = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!chavePublica) throw new Error("Notificações push não configuradas.");

  const permissao = await Notification.requestPermission();
  if (permissao !== "granted") throw new Error("Permissão de notificação negada.");

  const registro = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;

  return registro.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ParaUint8Array(chavePublica) as BufferSource,
  });
}

/** A inscrição que o navegador já tem, sem pedir nada. */
export async function inscricaoExistente(): Promise<PushSubscription | null> {
  if (!pushSuportado()) return null;
  const registro = await navigator.serviceWorker.getRegistration("/sw.js");
  return (await registro?.pushManager.getSubscription()) ?? null;
}

async function inscrever(lojaId: string, extras: { avisos_pedido: boolean }): Promise<void> {
  const subscription = await obterInscricao();

  const json = subscription.toJSON();
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("É necessário estar logado.");

  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      cliente_id: user.id,
      loja_id: lojaId,
      endpoint: subscription.endpoint,
      p256dh: json.keys!.p256dh,
      auth: json.keys!.auth,
      ...extras,
    },
    // aviso do pedido não rebaixa uma inscrição que já recebe promoções
    { onConflict: "cliente_id,loja_id,endpoint", ignoreDuplicates: extras.avisos_pedido },
  );
  if (error) throw error;
}

/** Remove do Supabase. A inscrição do navegador fica: o painel da loja pode estar usando a mesma,
 * às vezes com outra conta. Sem a linha no banco, nada é enviado. */
export async function desativarNotificacoesCardapio(): Promise<void> {
  const subscription = await inscricaoExistente();
  if (!subscription) return;

  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  await supabase.from("push_subscriptions").delete().eq("endpoint", subscription.endpoint);
}

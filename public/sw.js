// Service worker mínimo: notificações push e a tela de "sem internet".
// Não guarda páginas nem respostas: só o aviso de offline, usado quando abrir uma tela falha.

const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open("mv-offline-v1").then((c) => c.add(OFFLINE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  // o navegador já vai buscando a página enquanto o worker acorda: não atrasa a abertura
  event.waitUntil(Promise.all([self.registration.navigationPreload?.enable(), self.clients.claim()]));
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    (async () => {
      try {
        return (await event.preloadResponse) || (await fetch(event.request));
      } catch (erro) {
        const aviso = await caches.match(OFFLINE);
        if (aviso) return aviso;
        throw erro;
      }
    })(),
  );
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  const dados = event.data.json();
  event.waitUntil(
    self.registration.showNotification(dados.titulo, {
      body: dados.corpo,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: dados.url },
      // pedido novo (com tag): um aviso por pedido, e vibra
      ...(dados.tag ? { tag: dados.tag, renotify: true, vibrate: [300, 150, 300] } : {}),
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((janelas) => {
      // aviso sem endereço: cardápio da loja que já está aberta (/l/<slug>/cardapio); sem janela, a raiz
      const slug = janelas.map((j) => new URL(j.url).pathname.match(/^\/l\/([^/]+)/)?.[1]).find(Boolean);
      const url = event.notification.data?.url || (slug ? `/l/${slug}/cardapio` : "/");
      for (const janela of janelas) {
        if (janela.url.includes(url) && "focus" in janela) return janela.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    }),
  );
});

import type { NextConfig } from "next";

const antigo = [{ type: "host" as const, value: "trailer-mackenzie\\.vercel\\.app" }];

const nextConfig: NextConfig = {
  // planos e assinatura desativados (24/12/2026); as telas seguem no código para reativar
  async redirects() {
    return [
      // o endereço antigo leva ao novo, só as páginas: /api fica onde está, porque avisos de pagamento
      // cadastrados lá fora não seguem redirecionamento; sw.js também não, senão as notificações param
      { source: "/", has: antigo, destination: "https://teifood.com.br/l/trailer-do-erivan/cardapio", permanent: false },
      { source: "/:caminho((?!api/|_next/|sw\\.js).*)", has: antigo, destination: "https://teifood.com.br/:caminho", permanent: false },
      // login único em /entrar; o endereço antigo continua valendo pra link salvo
      { source: "/mesaviva/entrar", destination: "/entrar", permanent: true },
      { source: "/mesaviva/assinar/:caminho*", destination: "/teifood", permanent: false },
      // pasta renomeada de /mesaviva pra /teifood (28/12/2026); link antigo continua valendo
      { source: "/mesaviva", destination: "/teifood", permanent: true },
      { source: "/mesaviva/:caminho*", destination: "/teifood/:caminho*", permanent: true },
    ];
  },
  // no domínio novo a raiz mostra o site de venda sem mudar o endereço; no antigo, "/" leva à loja (QR codes impressos)
  async rewrites() {
    return {
      beforeFiles: [{ source: "/", has: [{ type: "host" as const, value: "(www\\.)?teifood\\.com\\.br" }], destination: "/teifood" }],
      afterFiles: [],
      fallback: [],
    };
  },
  // o servidor de demonstração (scripts/demo.mjs) usa outra pasta de build, para
  // conviver com um `next dev` normal; sem MV_DEMO nada muda
  ...(process.env.MV_DEMO === "1" ? { distDir: ".next-demo" } : {}),
  // voltar pro cardápio em menos de 1 minuto usa a tela já carregada (só a aba com prefetch completo)
  experimental: { staleTimes: { static: 60 } },
  images: {
    // cada foto enviada tem nome único: a versão reduzida pode ficar guardada
    minimumCacheTTL: 2678400,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        // Storage público do Supabase (fotos de produto enviadas pelo admin).
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
};

export default nextConfig;

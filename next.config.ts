import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // o servidor de demonstração (scripts/demo.mjs) usa outra pasta de build, para
  // conviver com um `next dev` normal; sem MV_DEMO nada muda
  ...(process.env.MV_DEMO === "1" ? { distDir: ".next-demo" } : {}),
  images: {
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

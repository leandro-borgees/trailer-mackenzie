import type { Metadata, Viewport } from "next";
import { Baloo_2, Nunito, Alfa_Slab_One } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";

const baloo2 = Baloo_2({
  variable: "--font-baloo-2",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin"],
  weight: ["400", "600", "700", "800"],
});

// Fonte rústica só pra logo do Trailer do Erivan (capa/login) — não é a
// fonte de UI do resto do app, essa continua Baloo 2/Nunito.
const alfaSlabOne = Alfa_Slab_One({
  variable: "--font-rustic-src",
  subsets: ["latin"],
  weight: "400",
});

export const metadata: Metadata = {
  title: "Trailer do Erivan — Vila Mackenzie",
  description: "Peça no food truck da Vila Mackenzie e retire no local.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Trailer do Erivan",
  },
};

export const viewport: Viewport = {
  themeColor: "#f2811e",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${baloo2.variable} ${nunito.variable} ${alfaSlabOne.variable}`}>
      <body className="min-h-dvh bg-bg font-body text-dark antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { Baloo_2, Nunito } from "next/font/google";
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

export const metadata: Metadata = {
  title: "Trailler — Vila Mackenzie",
  description: "Peça no food truck da Vila Mackenzie e retire no local.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${baloo2.variable} ${nunito.variable}`}>
      <body className="min-h-dvh bg-bg font-body text-dark antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

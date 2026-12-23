import type { Metadata } from "next";
import { lerTokenRastreio } from "@/lib/entrega/rastreio-token";
import { dadosDoEntregador, demoEntregador } from "@/lib/entrega/links";
import { modoDemo } from "@/lib/mock/demo/modo";
import { EntregadorView } from "./EntregadorView";

export const metadata: Metadata = {
  title: "Entrega",
  robots: { index: false, follow: false },
  referrer: "strict-origin",
};

export default async function EntregarPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const pedidoId = modoDemo ? null : lerTokenRastreio(token);
  const dados = modoDemo ? (token === "demo" ? demoEntregador() : null) : pedidoId ? await dadosDoEntregador(pedidoId) : null;
  return <EntregadorView token={token} dados={dados} />;
}

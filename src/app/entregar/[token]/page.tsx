import { modoDemo } from "@/lib/mock/demo/modo";
import type { Metadata } from "next";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { lerTokenRastreio } from "@/lib/entrega/rastreio-token";
import { formatarEndereco, type EnderecoEntrega } from "@/lib/entrega/pedido";
import { EntregadorView } from "./EntregadorView";

export const metadata: Metadata = {
  title: "Entrega",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function EntregarPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (modoDemo && token === "demo") {
    return <EntregadorView token={token} dados={{ loja: "Lanches Demonstração", endereco: "Av. das Flores, 120 - Apto 31 - Centro, São Paulo/SP - CEP 05322-000", referencia: "Portão azul" }} />;
  }
  const pedidoId = modoDemo ? null : lerTokenRastreio(token);

  let dados: { loja: string; endereco: string; referencia: string | null } | null = null;
  if (pedidoId) {
    const { data } = await createServiceRoleClient()
      .from("pedidos")
      .select("status, entrega_status, endereco_entrega, lojas(nome)")
      .eq("id", pedidoId)
      .maybeSingle();
    // o endereço do cliente só aparece enquanto a entrega está na rua
    if (data && data.status === "finalizado" && data.entrega_status === "a_caminho" && data.endereco_entrega) {
      const endereco = data.endereco_entrega as EnderecoEntrega;
      const loja = data.lojas as unknown as { nome: string } | null;
      dados = { loja: loja?.nome ?? "", endereco: formatarEndereco(endereco), referencia: endereco.referencia ?? null };
    }
  }

  return <EntregadorView token={token} dados={dados} />;
}

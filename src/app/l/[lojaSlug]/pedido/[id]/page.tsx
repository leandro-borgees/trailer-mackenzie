import { modoDemo } from "@/lib/mock/demo/modo";
import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getPedidoComItens } from "@/lib/data/pedidos";
import { getLojaDados } from "@/lib/data/loja-config";
import { viewportCliente } from "@/components/cliente/viewport";
import { PedidoTrackingView } from "./PedidoTrackingView";
import { PedidoMockView } from "./PedidoMockView";

export const viewport = viewportCliente;

export default async function PedidoPage({ params }: { params: Promise<{ lojaSlug: string; id: string }> }) {
  const { lojaSlug, id } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  // demonstração: pedido fictício usa a tela real; o criado no checkout cai na do store
  if (isSupabaseConfigured || (modoDemo && (await getPedidoComItens(id)))) {
    const pedido = await getPedidoComItens(id);
    if (!pedido || (!modoDemo && pedido.loja_id !== loja.id)) notFound();
    const dados = await getLojaDados(loja.id);
    const e = dados.endereco;
    const endereco = e.logradouro ? [[e.logradouro, e.numero].filter(Boolean).join(", "), e.bairro, e.cidade].filter(Boolean).join(", ") : null;
    return <PedidoTrackingView pedido={pedido} nomeLoja={loja.nome} retirada={{ endereco, telefone: dados.telefone || null }} />;
  }

  return <PedidoMockView id={id} nomeLoja={loja.nome} />;
}

import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getCampanhasAdmin, getClientesComPush, getEnviosAdmin } from "@/lib/data/campanhas-admin";
import { getClientesAdmin } from "@/lib/data/clientes-admin";
import { MarketingView } from "./MarketingView";

export default async function GestaoMarketing({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [campanhas, clientes, envios, comPush] = await Promise.all([
    getCampanhasAdmin(loja.id),
    getClientesAdmin(loja.id),
    getEnviosAdmin(loja.id),
    getClientesComPush(loja.id),
  ]);

  // o tamanho de cada público é calculado na tela, com as mesmas regras do envio (lib/marketing/campanha).
  const clientesCampanha = clientes.map((c) => ({
    id: c.cliente_id,
    nome: c.nome,
    celular: c.celular,
    pedidos: c.pedidos,
    primeiro_pedido_em: c.primeiro_pedido_em,
    ultimo_pedido_em: c.ultimo_pedido_em,
  }));

  return (
    <MarketingView
      lojaId={loja.id}
      nomeLoja={loja.nome}
      campanhasIniciais={campanhas}
      clientes={clientesCampanha}
      enviosIniciais={envios}
      comPush={comPush}
    />
  );
}

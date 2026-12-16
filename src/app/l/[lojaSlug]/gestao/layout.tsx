import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { requireAdminDaLoja } from "@/lib/data/perfil";
import { AdminRealtimeAlerta } from "@/components/admin/AdminRealtimeAlerta";
import { IfoodWidget } from "@/components/admin/IfoodWidget";
import { getIntegracoesDaLoja } from "@/lib/data/integracoes";
import { AvisoPagamento } from "@/components/admin/AvisoPagamento";
import { lojaRecebePagamento } from "@/lib/pagamento/configuracao";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { Assistente } from "@/components/admin/assistente/Assistente";
import { assistenteLigado } from "@/lib/assistente/acesso";

export default async function GestaoLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ lojaSlug: string }>;
}) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  await requireAdminDaLoja(loja.slug, loja.id);

  const recebePagamento = !isSupabaseConfigured || (await lojaRecebePagamento(loja.id));

  const ifood = (await getIntegracoesDaLoja(loja.id)).find(
    (i) => i.provedor === "ifood" && i.status === "conectada",
  );

  return (
    <>
      <AdminRealtimeAlerta lojaId={loja.id} />
      {ifood?.merchant_id && <IfoodWidget merchantId={ifood.merchant_id} />}
      {children}
      {!recebePagamento && <AvisoPagamento lojaSlug={loja.slug} />}
      {assistenteLigado(loja.slug) && <Assistente lojaSlug={loja.slug} comAudio={Boolean(process.env.OPENAI_API_KEY)} acimaDoAviso={!recebePagamento} />}
    </>
  );
}

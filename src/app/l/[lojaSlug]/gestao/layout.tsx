import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { requireAdminDaLoja } from "@/lib/data/perfil";
import { AdminRealtimeAlerta } from "@/components/admin/AdminRealtimeAlerta";
import { IfoodWidget } from "@/components/admin/IfoodWidget";
import { getIntegracoesDaLoja } from "@/lib/data/integracoes";
import { GestaoProvider } from "@/components/admin/mesaviva/gestao-context";
import { getChaveAberto, getLojaAberta } from "@/lib/data/loja-config";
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

  // o widget de chat do iFood aceita várias lojas: passa todas as contas conectadas
  const merchantsIfood = (await getIntegracoesDaLoja(loja.id))
    .filter((i) => i.provedor === "ifood" && i.status === "conectada" && i.merchant_id)
    .map((i) => i.merchant_id as string);

  const [chaveAberto, abertaAgora] = isSupabaseConfigured
    ? await Promise.all([getChaveAberto(loja.id), getLojaAberta(loja.id)])
    : [true, true];
  const temAssistente = assistenteLigado();

  return (
    <GestaoProvider
      lojaId={isSupabaseConfigured ? loja.id : null}
      abertoInicial={chaveAberto}
      foraDoHorario={chaveAberto && !abertaAgora}
      recebePagamento={recebePagamento}
      temAssistente={temAssistente}
    >
      <AdminRealtimeAlerta lojaId={loja.id} />
      <IfoodWidget merchantIds={merchantsIfood} />
      {children}
      {temAssistente && <Assistente lojaSlug={loja.slug} comAudio={Boolean(process.env.OPENAI_API_KEY)} />}
    </GestaoProvider>
  );
}

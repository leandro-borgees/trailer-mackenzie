import { modoDemo, vazia } from "@/lib/mock/demo/modo";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { requireAdminDaLoja, papelDaLoja } from "@/lib/data/perfil";
import { AdminRealtimeAlerta } from "@/components/admin/AdminRealtimeAlerta";
import { AutoImpressao } from "@/components/admin/AutoImpressao";
import { IfoodWidget } from "@/components/admin/IfoodWidget";
import { getIntegracoesDaLoja } from "@/lib/data/integracoes";
import { GestaoProvider } from "@/components/admin/teifood/gestao-context";
import { getConfigAbertura } from "@/lib/data/loja-config";
import { lojaRecebePagamento } from "@/lib/pagamento/configuracao";
import { lerNaEntrega } from "@/lib/pagamento/na-entrega-config";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { Assistente } from "@/components/admin/assistente/Assistente";
import { assistenteLigado } from "@/lib/assistente/acesso";

// atalho instalado a partir do painel abre o painel, não o cardápio
export async function generateMetadata({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  return {
    manifest: `/l/${lojaSlug}/manifest.webmanifest?app=painel`,
    // no iPhone o nome do atalho vem daqui
    appleWebApp: { capable: true, statusBarStyle: "black-translucent" as const, title: "TeiFood" },
  };
}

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

  const recebePagamento = modoDemo
    ? !vazia(loja.id)
    : !isSupabaseConfigured || (await lojaRecebePagamento(loja.id)) || (await lerNaEntrega(loja.id)).formas.length > 0;

  // o widget de chat do iFood aceita várias lojas: passa todas as contas conectadas
  const merchantsIfood = (await getIntegracoesDaLoja(loja.id))
    .filter((i) => i.provedor === "ifood" && i.status === "conectada" && i.merchant_id)
    .map((i) => i.merchant_id as string);

  const abertura = isSupabaseConfigured || modoDemo
    ? await getConfigAbertura(loja.id)
    : { aberto: true, abertura_automatica: false, horario_funcionamento: null, endereco_uf: null };
  const temAssistente = assistenteLigado();
  const papel = await papelDaLoja(loja.id);
  const menuRecolhido = (await cookies()).get("mv-menu")?.value === "recolhido";

  // a demonstração não tem banco pra contar a fila
  const naFilaDemo = modoDemo && !vazia(loja.id)
    ? (await import("@/lib/mock/demo/pedidos")).demoPedidos().filter((p) => p.status === "recebido" || p.status === "em_preparo").length
    : 0;

  return (
    <GestaoProvider
      lojaId={isSupabaseConfigured ? loja.id : null}
      abertura={abertura}
      recebePagamento={recebePagamento}
      temAssistente={temAssistente}
      papel={papel}
      lojaSlug={loja.slug}
      nomeLoja={loja.nome}
      menuRecolhidoInicial={menuRecolhido}
      naFilaInicial={naFilaDemo}
    >
      <AdminRealtimeAlerta lojaId={loja.id} />
      <AutoImpressao lojaId={loja.id} lojaSlug={loja.slug} nomeLoja={loja.nome} />
      <IfoodWidget merchantIds={merchantsIfood} />
      {children}
      {temAssistente && <Assistente lojaSlug={loja.slug} comAudio={Boolean(process.env.OPENAI_API_KEY)} />}
    </GestaoProvider>
  );
}

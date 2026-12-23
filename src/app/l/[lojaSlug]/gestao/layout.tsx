import { modoDemo, vazia } from "@/lib/mock/demo/modo";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { requireAdminDaLoja } from "@/lib/data/perfil";
import { AdminRealtimeAlerta } from "@/components/admin/AdminRealtimeAlerta";
import { IfoodWidget } from "@/components/admin/IfoodWidget";
import { getIntegracoesDaLoja } from "@/lib/data/integracoes";
import { GestaoProvider } from "@/components/admin/mesaviva/gestao-context";
import { getConfigAbertura } from "@/lib/data/loja-config";
import { lojaRecebePagamento } from "@/lib/pagamento/configuracao";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { Assistente } from "@/components/admin/assistente/Assistente";
import { assistenteLigado } from "@/lib/assistente/acesso";
import { Sexta } from "@/components/admin/assistente/Sexta";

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

  const recebePagamento = modoDemo ? !vazia(loja.id) : !isSupabaseConfigured || (await lojaRecebePagamento(loja.id));

  // o widget de chat do iFood aceita várias lojas: passa todas as contas conectadas
  const merchantsIfood = (await getIntegracoesDaLoja(loja.id))
    .filter((i) => i.provedor === "ifood" && i.status === "conectada" && i.merchant_id)
    .map((i) => i.merchant_id as string);

  const abertura = isSupabaseConfigured || modoDemo
    ? await getConfigAbertura(loja.id)
    : { aberto: true, abertura_automatica: false, horario_funcionamento: null, endereco_uf: null };
  const temAssistente = assistenteLigado();
  const menuRecolhido = (await cookies()).get("mv-menu")?.value === "recolhido";

  return (
    <GestaoProvider
      lojaId={isSupabaseConfigured ? loja.id : null}
      abertura={abertura}
      recebePagamento={recebePagamento}
      temAssistente={temAssistente}
      lojaSlug={loja.slug}
      nomeLoja={loja.nome}
      menuRecolhidoInicial={menuRecolhido}
    >
      <AdminRealtimeAlerta lojaId={loja.id} />
      <IfoodWidget merchantIds={merchantsIfood} />
      {children}
      <Sexta lojaSlug={loja.slug} />
      {temAssistente && <Assistente lojaSlug={loja.slug} comAudio={Boolean(process.env.OPENAI_API_KEY)} />}
    </GestaoProvider>
  );
}

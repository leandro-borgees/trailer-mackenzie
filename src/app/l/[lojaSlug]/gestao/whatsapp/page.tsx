import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getLojaWhatsapp } from "@/lib/data/whatsapp";
import { requireAdminDaLoja } from "@/lib/data/perfil";
import { lojaLiberada, whatsappAtivo } from "@/lib/whatsapp/config";
import type { Conexao } from "./ConectarNumero";
import { WhatsappView } from "./WhatsappView";

export default async function GestaoWhatsapp({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const config = await getLojaWhatsapp(loja.id);
  return <WhatsappView lojaId={loja.id} nomeLoja={loja.nome} configInicial={config} conexao={await lerConexao(lojaSlug, loja.id)} />;
}

/** null = WhatsApp desligado pra esta loja (tela fica como antes, só preferências). */
async function lerConexao(lojaSlug: string, lojaId: string): Promise<Conexao | null> {
  const appId = process.env.NEXT_PUBLIC_META_APP_ID;
  const configId = process.env.NEXT_PUBLIC_META_WHATSAPP_CONFIG_ID;
  if (!whatsappAtivo() || !lojaLiberada(lojaSlug) || !appId || !configId) return null;
  await requireAdminDaLoja(lojaSlug, lojaId);
  const { createServiceRoleClient } = await import("@/lib/supabase/service-role");
  const { data, error } = await createServiceRoleClient().from("whatsapp_numeros").select("numero_exibicao").eq("loja_id", lojaId).maybeSingle();
  // sem a migration a tela continua abrindo
  if (error) return null;
  return { appId, configId, numero: data?.numero_exibicao ?? null, conectado: !!data };
}

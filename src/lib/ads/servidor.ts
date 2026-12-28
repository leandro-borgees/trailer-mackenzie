// Quem pode anunciar: admin da loja, loja liberada (env ADS_LOJAS, padrão só a de teste) e app configurado.
import { createClient } from "@/lib/supabase/server";

export const appAds = () => ({
  appId: process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID || "1633107745073739", // público
  segredo: process.env.META_APP_SECRET || process.env.APP_SECRET || process.env.WHATSAPP_APP_SECRET || "",
  configId: process.env.NEXT_PUBLIC_META_ADS_CONFIG_ID || "1174826935464978", // público: configuração "Anuncios"
});

/** Anúncio que abre o WhatsApp exige a permissão pages_manage_ads, ainda não pedida à Meta. */
export const whatsappLiberado = () => process.env.ADS_WHATSAPP === "1";

export function anunciosLigados(slug: string): boolean {
  const { appId, segredo, configId } = appAds();
  return Boolean(appId && segredo && configId) && (process.env.ADS_LOJAS || "loja-teste").split(",").map((s) => s.trim()).includes(slug);
}

export async function lojaQueAnuncia(lojaId: unknown): Promise<{ id: string; slug: string } | null> {
  if (typeof lojaId !== "string" || !lojaId) return null;
  const supabase = await createClient();
  const [{ data: loja }, { data: admin }] = await Promise.all([
    supabase.from("lojas").select("id, slug").eq("id", lojaId).maybeSingle(),
    supabase.rpc("is_admin_da_loja", { p_loja_id: lojaId }),
  ]);
  return loja && admin && anunciosLigados(loja.slug) ? loja : null;
}

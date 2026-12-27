import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader } from "@/components/admin/mesaviva/shared";
import { anunciosLigados, appAds } from "@/lib/ads/servidor";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { pixelValido } from "@/lib/pixel";
import { requireAdminDaLoja } from "@/lib/data/perfil";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { Anuncios } from "./Anuncios";

export default async function GestaoAnuncios({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  await requireAdminDaLoja(lojaSlug, loja.id);

  let dados = null;
  if (anunciosLigados(lojaSlug)) {
    const db = createServiceRoleClient();
    const [conexao, campanhas, produtos, config] = await Promise.all([
      db.from("meta_ads_conexoes").select("conta_nome, pagina_nome").eq("loja_id", loja.id).maybeSingle(),
      db.from("meta_ads_campanhas").select("id, nome, orcamento_dia, dias, ativa").eq("loja_id", loja.id).order("criado_em", { ascending: false }).limit(20),
      db.from("produtos").select("id, nome, imagem_url").eq("loja_id", loja.id).eq("ativo", true).not("imagem_url", "is", null).order("nome"),
      db.from("loja_config").select("meta_pixel_id").eq("loja_id", loja.id).maybeSingle(),
    ]);
    if (!conexao.error) dados = { conexao: conexao.data, campanhas: campanhas.data ?? [], produtos: produtos.data ?? [], temPixel: pixelValido(config.data?.meta_pixel_id) };
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Anúncios" />
        {dados ? <Anuncios lojaId={loja.id} lojaSlug={lojaSlug} appId={appAds().appId} configId={appAds().configId} {...dados} /> : <p className="text-sm font-semibold">Disponível em breve.</p>}
      </div>
    </AppShell>
  );
}

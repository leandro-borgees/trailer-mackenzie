import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader } from "@/components/admin/mesaviva/shared";
import { anunciosLigados, appAds, whatsappLiberado } from "@/lib/ads/servidor";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { requireAdminDaLoja } from "@/lib/data/perfil";
import { pixelValido } from "@/lib/pixel";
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
    const agora = new Date().toISOString();
    const [conexao, campanhas, produtos, promocoes, config, cupons] = await Promise.all([
      db.from("meta_ads_conexoes").select("conta_nome, pagina_nome").eq("loja_id", loja.id).maybeSingle(),
      db.from("meta_ads_campanhas").select("id, nome, orcamento_dia, dias, ativa, config, criado_em").eq("loja_id", loja.id).order("criado_em", { ascending: false }).limit(20),
      db.from("produtos").select("id, nome, preco, imagem_url, categoria").eq("loja_id", loja.id).eq("ativo", true).order("nome"),
      db.from("promocoes").select("id, nome, percentual, produto_id, categoria, fim").eq("loja_id", loja.id).eq("ativa", true).or(`inicio.is.null,inicio.lte.${agora}`).or(`fim.is.null,fim.gte.${agora}`),
      db.from("loja_config").select("meta_pixel_id, capa_url, logo_url, entrega_ativa, raio_max_km").eq("loja_id", loja.id).maybeSingle(),
      db.from("cupom_codigos").select("id, codigo, tipo, valor, so_primeira_compra, expira_em").eq("loja_id", loja.id).eq("ativo", true).gt("expira_em", agora).order("criado_em", { ascending: false }),
    ]);
    if (!conexao.error)
      dados = {
        conexao: conexao.data,
        campanhas: campanhas.data ?? [],
        produtos: produtos.data ?? [],
        promocoes: promocoes.data ?? [],
        whatsapp: whatsappLiberado(),
        cupons: cupons.data ?? [],
        raioEntrega: config.data?.entrega_ativa && config.data.raio_max_km ? Number(config.data.raio_max_km) : null,
        temPixel: pixelValido(config.data?.meta_pixel_id),
        fotosDaLoja: [config.data?.capa_url, config.data?.logo_url].filter((u): u is string => Boolean(u)),
      };
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Anúncios" />
        {dados ? <Anuncios lojaId={loja.id} lojaSlug={lojaSlug} nomeLoja={loja.nome} appId={appAds().appId} configId={appAds().configId} {...dados} /> : <p className="text-sm font-semibold">Disponível em breve.</p>}
      </div>
    </AppShell>
  );
}

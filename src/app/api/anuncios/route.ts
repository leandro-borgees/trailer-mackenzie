import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { PARAMETRO } from "@/lib/ads/atribuicao";
import { RASCUNHO, situacao, totalDaCampanha, validarRascunho, type Rascunho } from "@/lib/ads/campanha";
import { ativar, buscarInteresses, criarPausado, enviarVideo, ErroAds, identidadeInstagram, listarAtivos, pausar, porDia, situacaoVideo, tokenLongo, tokenMorto, type Anuncio } from "@/lib/ads/meta";
import { montarMetricas } from "@/lib/ads/metricas";
import { arquivoDaLoja, BUCKET_ANUNCIOS } from "@/lib/ads/midia";
import { appAds, lojaQueAnuncia, whatsappLiberado } from "@/lib/ads/servidor";
import { diaNoFuso, inicioDoDiaNoFuso, somarDias } from "@/lib/financas/periodo";
import { fusoDaLoja } from "@/lib/loja/horario";
import { pixelValido } from "@/lib/pixel";

export const maxDuration = 60;

const erro = (mensagem: string, status = 400) => NextResponse.json({ error: mensagem }, { status });

const ok = ({ error }: { error: { message: string } | null }) => {
  if (error) throw new Error(error.message);
};

/** O rascunho vem do navegador: cada campo entra no tipo certo ou fica o padrão. */
function rascunhoDe(v: unknown): Rascunho {
  const e = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const r = { ...RASCUNHO } as unknown as Record<string, unknown>;
  for (const [k, padrao] of Object.entries(RASCUNHO)) if (typeof e[k] === typeof padrao && Array.isArray(e[k]) === Array.isArray(padrao)) r[k] = e[k];
  const final = r as unknown as Rascunho;
  final.interesses = final.interesses.filter((i) => /^\d+$/.test(String(i?.id)) && typeof i.name === "string").slice(0, 5).map(({ id, name }) => ({ id, name }));
  return final;
}

export async function POST(request: Request) {
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const loja = await lojaQueAnuncia(b?.lojaId);
  if (!b || !loja) return erro("Sem permissão.", 403);
  const db = createServiceRoleClient();
  const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");

  try {
    if (b.acao === "conectar") {
      const { appId, segredo } = appAds();
      const t = await tokenLongo(texto(b.token), appId, segredo);
      const expira = t.expires_in ? new Date(Date.now() + t.expires_in * 1000).toISOString() : null;
      const r = await db.from("meta_ads_conexoes").upsert({ loja_id: loja.id, access_token: t.access_token, expira_em: expira, conta_id: null, conta_nome: null, pagina_id: null, pagina_nome: null });
      if (r.error) throw new Error(r.error.message);
      return NextResponse.json({ ok: true });
    }

    const { data: conexao } = await db.from("meta_ads_conexoes").select("access_token, conta_id, pagina_id").eq("loja_id", loja.id).maybeSingle();
    if (!conexao) return erro("Conecte a conta de anúncios primeiro.", 409);
    const token: string = conexao.access_token;

    if (b.acao === "ativos") return NextResponse.json(await listarAtivos(token));

    if (b.acao === "escolher") {
      // os ids vêm do navegador: só vale o que este token enxerga
      const { contas, paginas } = await listarAtivos(token);
      const conta = contas.find((c) => c.id === b.contaId);
      const pagina = paginas.find((p) => p.id === b.paginaId);
      if (!conta || !pagina) return erro("Escolha a conta de anúncios e a Página.");
      ok(await db.from("meta_ads_conexoes").update({ conta_id: conta.id, conta_nome: conta.name, pagina_id: pagina.id, pagina_nome: pagina.name }).eq("loja_id", loja.id));
      return NextResponse.json({ ok: true });
    }

    const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
    const semConta = () => erro("Escolha a conta de anúncios e a Página.", 409);

    if (b.acao === "identidade") {
      if (!conexao.pagina_id) return semConta();
      return NextResponse.json({ instagram: Boolean(await identidadeInstagram(token, conexao.pagina_id)) });
    }
    if (b.acao === "interesses") {
      const termo = texto(b.termo).slice(0, 40);
      return NextResponse.json({ interesses: termo.length < 2 ? [] : await buscarInteresses(token, termo) });
    }
    if (b.acao === "video") {
      if (!conexao.conta_id) return semConta();
      const url = texto(b.url);
      if (!arquivoDaLoja(url, loja.id, base)) return erro("Envie o vídeo de novo.");
      return NextResponse.json({ videoId: await enviarVideo(token, conexao.conta_id, url) });
    }
    if (b.acao === "video-status") {
      const id = texto(b.videoId);
      if (!/^\d+$/.test(id)) return erro("Vídeo inválido.");
      return NextResponse.json({ status: await situacaoVideo(token, id) });
    }

    if (b.acao === "criar") {
      if (!conexao.conta_id || !conexao.pagina_id) return semConta();
      const r = rascunhoDe(b.rascunho);
      const [{ data: config }, { data: fotos }] = await Promise.all([
        db.from("loja_config").select("loja_lat, loja_lng, meta_pixel_id, capa_url, logo_url").eq("loja_id", loja.id).maybeSingle(),
        db.from("produtos").select("imagem_url").eq("loja_id", loja.id).eq("ativo", true),
      ]);
      if (config?.loja_lat == null || config.loja_lng == null) return erro("Salve o endereço da loja em Configurações.", 409);
      const invalido = validarRascunho(r);
      if (invalido) return erro(invalido);
      if (r.objetivo === "pedidos" && !pixelValido(config.meta_pixel_id)) return erro("Cadastre o Pixel da loja em Integrações.", 409);
      const daLoja = arquivoDaLoja(r.imagem, loja.id, base, [BUCKET_ANUNCIOS, "produtos-imagens"]) || fotos?.some((f) => f.imagem_url === r.imagem) || r.imagem === config.capa_url || r.imagem === config.logo_url;
      if (!daLoja) return erro("Escolha a foto do anúncio de novo.");
      if (r.objetivo === "whatsapp" && !whatsappLiberado()) return erro("Anúncio para o WhatsApp ainda não foi liberado pela Meta.", 409);
      if (r.divulga === "cupom") {
        const { data: cupom } = await db.from("cupom_codigos").select("id").eq("id", r.cupomId).eq("loja_id", loja.id).eq("ativo", true).gt("expira_em", new Date().toISOString()).maybeSingle();
        if (!cupom) return erro("Esse cupom não está mais valendo. Escolha outro.", 409);
      }
      let instagramId: string | undefined;
      if (r.canais !== "facebook") {
        instagramId = await identidadeInstagram(token, conexao.pagina_id);
        if (!instagramId) return erro("O Instagram não está disponível para esta Página. Escolha só Facebook.", 409);
      }
      // nasce antes da Meta pra ir no link do anúncio
      const id = crypto.randomUUID();
      const anuncio: Anuncio = {
        ...r,
        nome: r.nome.trim(),
        lat: config.loja_lat,
        lng: config.loja_lng,
        link: `https://teifood.com.br/l/${loja.slug}/cardapio?${PARAMETRO}=${id}`,
        pixelId: r.objetivo === "pedidos" ? config.meta_pixel_id : undefined,
        paginaId: conexao.pagina_id,
      };
      const c = await criarPausado(token, conexao.conta_id, conexao.pagina_id, anuncio, instagramId);
      const gravado = await db.from("meta_ads_campanhas").insert({
        id, loja_id: loja.id, nome: anuncio.nome, campanha_id: c.campanhaId, conjunto_id: c.conjuntoId, anuncio_id: c.anuncioId,
        orcamento_dia: Math.round((r.total / r.dias) * 100) / 100, dias: r.dias, config: r,
      });
      if (gravado.error) throw new Error(gravado.error.message);
      return NextResponse.json({ ok: true, id, nome: anuncio.nome });
    }

    if (b.acao === "metricas") {
      const periodo = [7, 30, 90].includes(Number(b.dias)) ? Number(b.dias) : 30;
      const [campanhas, config] = await Promise.all([
        db.from("meta_ads_campanhas").select("id, campanha_id").eq("loja_id", loja.id).order("criado_em", { ascending: false }).limit(20),
        db.from("loja_config").select("endereco_uf").eq("loja_id", loja.id).maybeSingle(),
      ]);
      ok(campanhas);
      // uma campanha só quando a tela está no detalhe dela
      const lista = (campanhas.data ?? []).filter((c) => !b.campanhaId || c.id === b.campanhaId);
      const fuso = fusoDaLoja(config.data?.endereco_uf);
      const hoje = diaNoFuso(new Date(), fuso);
      const dias = Array.from({ length: periodo }, (_, i) => somarDias(hoje, i - periodo + 1));
      if (!conexao.conta_id) return semConta();
      const { linhas, ausentes, alcance, estados } = await porDia(token, conexao.conta_id, lista.map((c) => c.campanha_id), dias[0], hoje);
      const daMeta = new Map(lista.map((c) => [c.campanha_id, c.id]));
      const pedidos = await db
        .from("pedidos")
        .select("status, valor_total, recebimento_pendente, criado_em, origem_dados")
        .eq("loja_id", loja.id)
        .in("origem_dados->>anuncio_id", lista.map((c) => c.id))
        .gte("criado_em", inicioDoDiaNoFuso(dias[0], fuso).toISOString());
      ok(pedidos);
      const porCampanha = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [daMeta.get(k)!, v]));
      return NextResponse.json({
        ...montarMetricas({
          dias,
          anuncios: lista.map((c) => c.id),
          meta: linhas.map((d) => ({ ...d, anuncio: daMeta.get(d.campaign_id) ?? "", dia: d.date_start })),
          pedidos: (pedidos.data ?? []).map((p) => ({ ...p, anuncio: (p.origem_dados as { anuncio_id: string }).anuncio_id, dia: diaNoFuso(p.criado_em, fuso) })),
        }),
        falhas: ausentes.map((id) => daMeta.get(id)!),
        alcance: porCampanha(alcance),
        situacoes: porCampanha(Object.fromEntries(Object.entries(estados).map(([k, v]) => [k, situacao(v)]))),
      });
    }

    if (b.acao === "desconectar") {
      const { data: ativas, error } = await db.from("meta_ads_campanhas").select("campanha_id").eq("loja_id", loja.id).eq("ativa", true);
      ok({ error });
      let aviso: string | undefined;
      // sem o token não daria mais pra parar o gasto daqui
      for (const c of ativas ?? []) {
        try {
          await pausar(token, c.campanha_id);
        } catch (e) {
          if (!tokenMorto(e)) throw e;
          aviso = "Desconectado. O acesso já tinha vencido: confira no Gerenciador de Anúncios se há anúncio ativo.";
        }
      }
      ok(await db.from("meta_ads_campanhas").update({ ativa: false }).eq("loja_id", loja.id));
      ok(await db.from("meta_ads_conexoes").delete().eq("loja_id", loja.id));
      return NextResponse.json({ ok: true, aviso });
    }

    const { data: campanha } = await db.from("meta_ads_campanhas").select("id, campanha_id, conjunto_id, anuncio_id, orcamento_dia, dias, config").eq("loja_id", loja.id).eq("id", texto(b.campanhaId)).maybeSingle();
    if (!campanha) return erro("Anúncio não encontrado.", 404);

    if (b.acao === "pausar") {
      await pausar(token, campanha.campanha_id);
      ok(await db.from("meta_ads_campanhas").update({ ativa: false }).eq("id", campanha.id));
      return NextResponse.json({ ok: true });
    }
    if (b.acao === "ativar") {
      // gasta dinheiro de verdade: o total confirmado tem que ser o que vai valer
      if (Number(b.totalConfirmado) !== totalDaCampanha(campanha)) return erro("Confirme o valor a gastar.", 409);
      // grava antes de chamar a Meta: a tela nunca pode dizer "Pausado" com o anúncio gastando
      ok(await db.from("meta_ads_campanhas").update({ ativa: true }).eq("id", campanha.id));
      try {
        await ativar(token, { campanhaId: campanha.campanha_id, conjuntoId: campanha.conjunto_id, anuncioId: campanha.anuncio_id }, campanha.dias);
      } catch (e) {
        await pausar(token, campanha.campanha_id);
        ok(await db.from("meta_ads_campanhas").update({ ativa: false }).eq("id", campanha.id));
        throw e;
      }
      return NextResponse.json({ ok: true });
    }
    return erro("Ação desconhecida.");
  } catch (e) {
    console.error("[anuncios]", e instanceof Error ? e.message : e);
    if (tokenMorto(e)) return erro("A conexão com a Meta venceu. Toque em Desconectar e conecte de novo.", 409);
    return erro(e instanceof ErroAds ? e.message : "Não deu certo agora. Tente de novo.", e instanceof ErroAds ? 409 : 500);
  }
}

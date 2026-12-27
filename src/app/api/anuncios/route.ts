import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { ativar, criarPausado, ErroAds, listarAtivos, pausar, porDia, tokenLongo, tokenMorto, totalMaximo, validarAnuncio, type Anuncio } from "@/lib/ads/meta";
import { PARAMETRO } from "@/lib/ads/atribuicao";
import { montarMetricas } from "@/lib/ads/metricas";
import { fusoDaLoja } from "@/lib/loja/horario";
import { diaNoFuso, inicioDoDiaNoFuso, somarDias } from "@/lib/financas/periodo";
import { appAds, lojaQueAnuncia } from "@/lib/ads/servidor";
import { pixelValido } from "@/lib/pixel";

export const maxDuration = 60;

const erro = (mensagem: string, status = 400) => NextResponse.json({ error: mensagem }, { status });

const ok = ({ error }: { error: { message: string } | null }) => {
  if (error) throw new Error(error.message);
};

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

    if (b.acao === "criar") {
      if (!conexao.conta_id || !conexao.pagina_id) return erro("Escolha a conta de anúncios e a Página.", 409);
      const [{ data: config }, { data: produto }] = await Promise.all([
        db.from("loja_config").select("loja_lat, loja_lng, meta_pixel_id").eq("loja_id", loja.id).maybeSingle(),
        db.from("produtos").select("nome, imagem_url").eq("loja_id", loja.id).eq("id", texto(b.produtoId)).eq("ativo", true).maybeSingle(),
      ]);
      if (config?.loja_lat == null || config.loja_lng == null) return erro("Salve o endereço da loja em Configurações.", 409);
      if (!produto?.imagem_url) return erro("Escolha um produto com foto.");
      if (b.objetivo === "pedidos" && !pixelValido(config.meta_pixel_id)) return erro("Cadastre o Pixel da loja em Integrações.", 409);
      // nasce antes da Meta pra ir no link do anúncio
      const id = crypto.randomUUID();
      const anuncio: Anuncio = {
        nome: produto.nome,
        texto: texto(b.texto),
        orcamentoDia: Number(b.orcamentoDia),
        dias: Number(b.dias),
        raioKm: Number(b.raioKm),
        lat: config.loja_lat,
        lng: config.loja_lng,
        link: `https://teifood.com.br/l/${loja.slug}/cardapio?${PARAMETRO}=${id}`,
        pixelId: b.objetivo === "pedidos" ? config.meta_pixel_id : undefined,
        imagem: produto.imagem_url,
      };
      const invalido = validarAnuncio(anuncio);
      if (invalido) return erro(invalido);
      const c = await criarPausado(token, conexao.conta_id, conexao.pagina_id, anuncio);
      const r = await db.from("meta_ads_campanhas").insert({ id, loja_id: loja.id, nome: anuncio.nome, campanha_id: c.campanhaId, conjunto_id: c.conjuntoId, anuncio_id: c.anuncioId, orcamento_dia: anuncio.orcamentoDia, dias: anuncio.dias });
      if (r.error) throw new Error(r.error.message);
      return NextResponse.json({ ok: true, id, nome: anuncio.nome });
    }

    if (b.acao === "metricas") {
      const periodo = [7, 30, 90].includes(Number(b.dias)) ? Number(b.dias) : 30;
      const [campanhas, config] = await Promise.all([
        db.from("meta_ads_campanhas").select("id, campanha_id").eq("loja_id", loja.id).order("criado_em", { ascending: false }).limit(20),
        db.from("loja_config").select("endereco_uf").eq("loja_id", loja.id).maybeSingle(),
      ]);
      ok(campanhas);
      const lista = campanhas.data ?? [];
      const fuso = fusoDaLoja(config.data?.endereco_uf);
      const hoje = diaNoFuso(new Date(), fuso);
      const dias = Array.from({ length: periodo }, (_, i) => somarDias(hoje, i - periodo + 1));
      // uma campanha apagada direto na Meta não pode esconder as outras
      const respostas = await Promise.allSettled(lista.map((c) => porDia(token, c.campanha_id, dias[0], hoje)));
      const vencido = respostas.find((r) => r.status === "rejected" && tokenMorto(r.reason));
      if (vencido?.status === "rejected") throw vencido.reason;
      const pedidos = await db
        .from("pedidos")
        .select("status, valor_total, recebimento_pendente, criado_em, origem_dados")
        .eq("loja_id", loja.id)
        .in("origem_dados->>anuncio_id", lista.map((c) => c.id))
        .gte("criado_em", inicioDoDiaNoFuso(dias[0], fuso).toISOString());
      ok(pedidos);
      return NextResponse.json({
        ...montarMetricas({
          dias,
          anuncios: lista.map((c) => c.id),
          meta: respostas.flatMap((r, i) => (r.status === "fulfilled" ? r.value.map((d) => ({ ...d, anuncio: lista[i].id, dia: d.date_start })) : [])),
          pedidos: (pedidos.data ?? []).map((p) => ({ ...p, anuncio: (p.origem_dados as { anuncio_id: string }).anuncio_id, dia: diaNoFuso(p.criado_em, fuso) })),
        }),
        incompleto: respostas.some((r) => r.status === "rejected"),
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

    const { data: campanha } = await db.from("meta_ads_campanhas").select("id, campanha_id, conjunto_id, anuncio_id, orcamento_dia, dias").eq("loja_id", loja.id).eq("id", texto(b.campanhaId)).maybeSingle();
    if (!campanha) return erro("Anúncio não encontrado.", 404);

    if (b.acao === "pausar") {
      await pausar(token, campanha.campanha_id);
      ok(await db.from("meta_ads_campanhas").update({ ativa: false }).eq("id", campanha.id));
      return NextResponse.json({ ok: true });
    }
    if (b.acao === "ativar") {
      // gasta dinheiro de verdade: o total confirmado tem que ser o que vai valer
      if (Number(b.totalConfirmado) !== totalMaximo({ orcamentoDia: Number(campanha.orcamento_dia), dias: campanha.dias })) return erro("Confirme o valor a gastar.", 409);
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
    return erro(e instanceof ErroAds ? e.message : "Não deu certo agora. Tente de novo.", e instanceof ErroAds ? 409 : 500);
  }
}

import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { loja99Liberada } from "@/lib/99food/config";
import { Erro99, postComToken, tokenDaConta } from "@/lib/99food/client";
import { comoConexaoId, conexoesDaLoja, ErroConexao, exigirConexaoDaLoja } from "@/lib/integracoes/conexoes";
import { MENSAGEM_SEGUNDA_CONTA_INDISPONIVEL, multiplasContasLiberadas, normalizarNomeCurto } from "@/lib/integracoes/liberacao";

/** Contas da 99Food da loja. `acao`:
 *  - "criar": cria uma conta nova ("Adicionar outra loja") e devolve o identificador (`app_shop_id`) que o lojista cadastra na 99Food;
 *  - "conectar": confere o vínculo na 99Food e liga a conta (`conexaoId`; sem ele, só vale pra loja com uma conta);
 *  - "desconectar", "auto" (aceite automático) e "nome" (nome curto), sempre numa conta (`conexaoId`). */
export async function POST(request: Request) {
  const { lojaId, acao, valor, conexaoId, nomeCurto } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;

  const supabase = createServiceRoleClient();
  const { data: loja } = await supabase.from("lojas").select("slug").eq("id", lojaId).maybeSingle();
  if (!loja || !loja99Liberada(loja.slug)) {
    return NextResponse.json({ error: "A 99Food ainda não está liberada para esta loja." }, { status: 403 });
  }

  const agora = new Date().toISOString();
  try {
    if (acao === "criar") {
      const existentes = await conexoesDaLoja(lojaId, "99food");
      if (existentes.length > 0 && !(await multiplasContasLiberadas())) {
        return NextResponse.json({ error: MENSAGEM_SEGUNDA_CONTA_INDISPONIVEL }, { status: 409 });
      }
      const nome = nomeCurto === undefined ? null : normalizarNomeCurto(nomeCurto);
      if (nomeCurto !== undefined && !nome) return NextResponse.json({ error: "O nome da conta deve ter de 1 a 24 caracteres." }, { status: 400 });
      if (nome && existentes.some((c) => c.nome_curto?.toLowerCase() === nome.toLowerCase())) {
        return NextResponse.json({ error: "Já existe uma conta da 99Food com esse nome nesta loja." }, { status: 409 });
      }
      // identificador do vínculo = id da própria conta (único no sistema, nunca confundido com o de outra loja)
      const id = randomUUID();
      const { error } = await supabase
        .from("loja_integracoes")
        .insert({ id, loja_id: lojaId, provedor: "99food", status: "aguardando_autorizacao", app_shop_id: id, nome_curto: nome });
      if (error) return NextResponse.json({ error: "Não foi possível criar a conta." }, { status: 500 });
      return NextResponse.json({ ok: true, conexaoId: id, appShopId: id });
    }

    // as demais ações valem numa conta: sem `conexaoId`, só se a loja tem exatamente uma
    let alvoId: string;
    if (conexaoId) {
      alvoId = (await exigirConexaoDaLoja(String(conexaoId), lojaId, "99food")).id;
    } else {
      const contas = await conexoesDaLoja(lojaId, "99food");
      if (contas.length !== 1) return NextResponse.json({ error: "Escolha a conta da 99Food." }, { status: 400 });
      alvoId = contas[0].id;
    }
    const conta = await exigirConexaoDaLoja(alvoId, lojaId, "99food");

    if (acao === "conectar") {
      try {
        await tokenDaConta(comoConexaoId(conta.id), true);
        // loja de teste aceita só pela API (no modo misto o app do lojista precisa estar online).
        // Melhor esforço: dá pra trocar no portal da 99Food.
        if (loja.slug === "loja-teste") {
          await postComToken(comoConexaoId(conta.id), "/v1/shop/shop/setconfirmmethod", { order_confirm_method: 2 }).catch(() => null);
        }
      } catch (e) {
        return NextResponse.json({ error: e instanceof Erro99 ? e.message : "Não foi possível falar com a 99Food." }, { status: 502 });
      }
      const { error } = await supabase.from("loja_integracoes").update({ status: "conectada", ultimo_erro: null, atualizado_em: agora }).eq("id", conta.id);
      if (error) return NextResponse.json({ error: "Não foi possível salvar a conexão." }, { status: 500 });
    } else if (acao === "desconectar") {
      const { error } = await supabase.from("loja_integracoes").update({ status: "desconectada", atualizado_em: agora }).eq("id", conta.id);
      if (error) return NextResponse.json({ error: "Não foi possível salvar." }, { status: 500 });
    } else if (acao === "auto" && typeof valor === "boolean") {
      const { error } = await supabase.from("loja_integracoes").update({ auto_confirmar: valor, atualizado_em: agora }).eq("id", conta.id);
      if (error) return NextResponse.json({ error: "Não foi possível salvar." }, { status: 500 });
    } else if (acao === "nome") {
      const nome = normalizarNomeCurto(nomeCurto);
      if (!nome) return NextResponse.json({ error: "O nome da conta deve ter de 1 a 24 caracteres." }, { status: 400 });
      const irmas = await conexoesDaLoja(lojaId, "99food");
      if (irmas.some((c) => c.id !== conta.id && c.nome_curto?.toLowerCase() === nome.toLowerCase())) {
        return NextResponse.json({ error: "Já existe uma conta da 99Food com esse nome nesta loja." }, { status: 409 });
      }
      const { error } = await supabase.from("loja_integracoes").update({ nome_curto: nome, atualizado_em: agora }).eq("id", conta.id);
      if (error) return NextResponse.json({ error: "Não foi possível salvar." }, { status: 500 });
      await supabase.from("pedidos").update({ origem_nome: nome }).eq("integracao_id", conta.id);
    } else {
      return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
    }
  } catch (e) {
    if (e instanceof ErroConexao) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[99food] conexao", e);
    return NextResponse.json({ error: "Não foi possível salvar." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

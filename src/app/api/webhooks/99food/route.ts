import { createHash } from "node:crypto";
import { after } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { registrarFalha } from "@/lib/saude/registrar";
import { assinaturaValida } from "@/lib/99food/assinatura";
import { parseJson99 } from "@/lib/99food/json";
import { confirmarPedido99 } from "@/lib/99food/acoes";
import { detalheDoPedido, getCredenciais99 } from "@/lib/99food/client";
import { mapearPedido99, quemCancelou } from "@/lib/99food/pedido-mapper";
import { comoConexaoId } from "@/lib/integracoes/conexoes";

export const dynamic = "force-dynamic";

const ok = () => Response.json({ errno: 0, errmsg: "ok" });
const tentarDeNovo = () => Response.json({ errno: 1, errmsg: "temporary error" });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Só pra conferir no navegador que o endereço está no ar.
export async function GET() {
  return ok();
}

type ContaWebhook = { id: string; loja_id: string; auto_confirmar: boolean };
type Evento = { app_id?: unknown; app_shop_id?: unknown; type?: unknown; data?: unknown };

export async function POST(request: Request) {
  const cru = await request.text();

  let credenciais;
  try {
    credenciais = getCredenciais99();
  } catch {
    return Response.json({ errno: 1, errmsg: "not configured" }, { status: 503 });
  }
  if (!assinaturaValida(cru, request.headers.get("didi-header-sign"), credenciais.appSecret)) {
    return Response.json({ errno: 1, errmsg: "invalid signature" }, { status: 401 });
  }

  let evento: Evento;
  try {
    evento = parseJson99(cru) as Evento;
  } catch {
    return ok(); // assinado mas ilegível: repetir não vai melhorar.
  }
  if (String(evento.app_id) !== credenciais.appId) return ok();

  const tipo = typeof evento.type === "string" ? evento.type : "";
  // O `app_shop_id` do evento é o identificador do vínculo da loja com o app (na conta antiga é o id da loja do
  // Trailler; nas novas, o id da própria conta). Ele resolve a CONTA; a loja do Trailler vem dela, nunca do evento.
  const appShopId = typeof evento.app_shop_id === "string" && UUID.test(evento.app_shop_id) ? evento.app_shop_id.toLowerCase() : null;
  const supabase = createServiceRoleClient();

  let conexao: ContaWebhook | null = null;
  if (appShopId) {
    const { data, error } = await supabase
      .from("loja_integracoes")
      .select("id, loja_id, auto_confirmar")
      .eq("provedor", "99food")
      .eq("app_shop_id", appShopId)
      .eq("status", "conectada")
      .maybeSingle();
    if (error) return tentarDeNovo();
    conexao = data as ContaWebhook | null;
  }
  // o aviso de vínculo feito não traz `app_shop_id` e chega antes de a conta estar ligada: não é falha.
  if (tipo === "shopBindStatus" && (evento.data as { bindStatus?: unknown } | undefined)?.bindStatus === "bind") {
    await supabase.from("food99_eventos").upsert({ hash: createHash("sha256").update(cru).digest("hex"), tipo, corpo: cru }, { onConflict: "hash", ignoreDuplicates: true });
    return ok();
  }
  if (!appShopId || !conexao) {
    // guarda mesmo assim: se o vínculo foi feito com o id errado, o pedido não se perde.
    await supabase.from("food99_eventos").upsert({ hash: createHash("sha256").update(cru).digest("hex"), tipo, corpo: cru }, { onConflict: "hash", ignoreDuplicates: true });
    after(() => registrarFalha({ tipo: "99food_webhook", mensagem: `Webhook "${tipo}" de loja não conectada`, detalhe: { app_shop_id: String(evento.app_shop_id ?? "") } }));
    return ok();
  }

  // O evento não tem id próprio: o hash do corpo serve de chave contra repetição.
  const hash = createHash("sha256").update(cru).digest("hex");
  const lojaId = conexao.loja_id;
  const contaId = comoConexaoId(conexao.id);
  const { error: erroEvento } = await supabase.from("food99_eventos").insert({ hash, loja_id: lojaId, integracao_id: conexao.id, tipo, corpo: cru });
  if (erroEvento) {
    if (erroEvento.code !== "23505") return tentarDeNovo();
    const { data: anterior } = await supabase.from("food99_eventos").select("processado_em").eq("hash", hash).maybeSingle();
    if (anterior?.processado_em) return ok();
  }

  const data = (evento.data ?? {}) as { order_id?: unknown };
  const orderId = data.order_id === undefined ? null : String(data.order_id);

  try {
    if (tipo === "orderNew") {
      const pedido = mapearPedido99(data);
      if (!pedido) throw new Error("orderNew sem pedido legível");
      const { error } = await supabase.rpc("food99_registrar_pedido", { p_loja_id: lojaId, p_pedido: pedido, p_status: "recebido", p_integracao_id: conexao.id });
      if (error) throw new Error(error.message);
      if (conexao.auto_confirmar) {
        after(async () => {
          try {
            await confirmarPedido99(contaId, pedido.origem_pedido_id);
            await supabase.rpc("food99_atualizar_status", { p_loja_id: lojaId, p_origem_pedido_id: pedido.origem_pedido_id, p_status: "em_preparo", p_integracao_id: contaId });
          } catch (e) {
            // fica em "Novos" com o botão Aceitar; a 99 cancela em 5 minutos sem confirmação.
            await registrarFalha({ tipo: "99food_webhook", lojaId, mensagem: `Não confirmou o pedido sozinho: ${e instanceof Error ? e.message : e}` });
          }
        });
      }
    } else if (orderId && /^\d+$/.test(orderId)) {
      const status = { orderConfirm: "em_preparo", orderReady: "finalizado", orderFinish: "retirado", orderCancel: "cancelado" }[tipo];
      if (status) {
        const { error } = await supabase.rpc("food99_atualizar_status", { p_loja_id: lojaId, p_origem_pedido_id: orderId, p_status: status, p_integracao_id: contaId });
        if (error) throw new Error(error.message);
      }
      if (tipo === "orderCancel") {
        // o webhook não diz quem cancelou: a consulta do pedido diz.
        after(async () => {
          try {
            const origem = quemCancelou(await detalheDoPedido(contaId, orderId));
            if (origem) await supabase.rpc("food99_atualizar_status", { p_loja_id: lojaId, p_origem_pedido_id: orderId, p_status: "cancelado", p_cancelamento: { origem }, p_integracao_id: contaId });
          } catch (e) {
            console.error("[99food] não consegui ler quem cancelou", e instanceof Error ? e.message : e);
          }
        });
      }
    }
  } catch (e) {
    const mensagem = e instanceof Error ? e.message : String(e);
    after(() => registrarFalha({ tipo: "99food_webhook", lojaId, mensagem: `Falha no webhook "${tipo}": ${mensagem}` }));
    return tentarDeNovo();
  }

  await supabase.from("food99_eventos").update({ processado_em: new Date().toISOString() }).eq("hash", hash);
  return ok();
}

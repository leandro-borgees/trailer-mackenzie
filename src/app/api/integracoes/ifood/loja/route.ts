import { NextResponse } from "next/server";
import { ErroIfood } from "@/lib/ifood/config";
import { validarTurnos, type Turno } from "@/lib/ifood/horarios";
import { criarPausaManual, lerLoja, mensagemDoIfood, removerPausaManual, salvarHorarios } from "@/lib/ifood/merchant";
import { MENSAGEM_MODULO_INDISPONIVEL, moduloIfoodAtivo } from "@/lib/ifood/modulos";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { ErroConexao, exigirConexaoDaLoja } from "@/lib/integracoes/conexoes";

const erro = (mensagem: string, status: number) => NextResponse.json({ error: mensagem }, { status });

/** Confere permissão e módulo e devolve a conta (com o merchant) daquela loja. */
async function contaDaLoja(lojaId: unknown, conexaoId: unknown) {
  const negado = await exigirAdminDaLoja(lojaId as string);
  if (negado) return { negado };
  if (!moduloIfoodAtivo("merchant")) return { negado: erro(MENSAGEM_MODULO_INDISPONIVEL, 403) };
  const conta = await exigirConexaoDaLoja(String(conexaoId ?? ""), lojaId as string, "ifood");
  if (!conta.merchant_id) return { negado: erro("Esta conta não está ligada a uma loja do iFood.", 409) };
  return { conta: { id: conta.id, merchantId: conta.merchant_id as string } };
}

function tratar(e: unknown) {
  if (e instanceof ErroConexao) return erro(e.message, e.status);
  if (e instanceof ErroIfood) return erro(mensagemDoIfood(e), e.statusOrigem === 409 ? 409 : 502);
  console.error("[ifood] loja", e);
  return erro("Algo deu errado. Tente de novo.", 500);
}

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  try {
    const { negado, conta } = await contaDaLoja(q.get("lojaId"), q.get("conexaoId"));
    if (negado) return negado;
    return NextResponse.json(await lerLoja(conta!.id, conta!.merchantId));
  } catch (e) {
    return tratar(e);
  }
}

export async function POST(request: Request) {
  const corpo = await request.json().catch(() => ({}));
  try {
    const { negado, conta } = await contaDaLoja(corpo.lojaId, corpo.conexaoId);
    if (negado) return negado;
    const { id, merchantId } = conta!;
    if (corpo.acao === "pausar") {
      const motivo = String(corpo.motivo ?? "").trim();
      const minutos = Number(corpo.minutos);
      // limites do iFood: de 1 minuto a 7 dias, descrição até 255 caracteres
      if (!motivo || motivo.length > 255) return erro("Escreva o motivo (até 255 caracteres).", 400);
      if (!Number.isInteger(minutos) || minutos < 1 || minutos > 10080) return erro("Duração inválida.", 400);
      await criarPausaManual(id, merchantId, motivo, minutos);
    } else if (corpo.acao === "remover") {
      if (typeof corpo.pausaId !== "string" || !corpo.pausaId) return erro("Pausa não informada.", 400);
      await removerPausaManual(id, merchantId, corpo.pausaId);
    } else if (corpo.acao === "horarios") {
      const invalido = validarTurnos(corpo.turnos);
      if (invalido) return erro(invalido, 400);
      await salvarHorarios(id, merchantId, corpo.turnos as Turno[]);
    } else {
      return erro("Requisição inválida.", 400);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return tratar(e);
  }
}

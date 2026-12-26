import { NextResponse } from "next/server";
import { adminDaRota } from "@/lib/loja/admin-da-rota";
import { modoDemo } from "@/lib/mock/demo/modo";
import { atualizarNota, cancelarNota, dadosDoCupom, emitirNfce, ErroFiscal, estadoFiscal, salvarCsc, sincronizarEmpresa } from "@/lib/fiscal/servidor";

export const maxDuration = 90; // o emissor pode levar até 60 s

const erro = (status: number, error: string, erros: string[] = []) => NextResponse.json({ error, erros }, { status });
const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const falha = (e: unknown) => {
  if (e instanceof ErroFiscal) return erro(409, e.message, e.erros);
  console.error("fiscal:", e instanceof Error ? e.message : e);
  return erro(500, "Não foi possível concluir. Tente de novo.");
};

export async function GET(req: Request) {
  if (modoDemo) return erro(400, "Indisponível na demonstração.");
  const acesso = await adminDaRota(new URL(req.url).searchParams.get("loja"));
  if ("erro" in acesso) return acesso.erro;
  try {
    return NextResponse.json(await estadoFiscal(acesso.lojaId));
  } catch (e) {
    return falha(e);
  }
}

export async function POST(req: Request) {
  if (modoDemo) return erro(400, "Indisponível na demonstração.");
  // certificado vem em multipart; o resto em JSON
  const arquivoVindo = req.headers.get("content-type")?.startsWith("multipart/");
  const corpo: Record<string, unknown> | null = arquivoVindo
    ? await req.formData().then((f) => Object.fromEntries(f)).catch(() => null)
    : await req.json().catch(() => null);
  if (!corpo) return erro(400, "Pedido inválido.");
  const acesso = await adminDaRota(corpo.slug);
  if ("erro" in acesso) return acesso.erro;
  const { lojaId } = acesso;

  try {
    let mensagem: string;
    switch (corpo.acao) {
      case "sincronizar":
        mensagem = await sincronizarEmpresa(lojaId);
        break;
      case "certificado": {
        const arquivo = corpo.certificado;
        if (!(arquivo instanceof File) || !/\.(pfx|p12)$/i.test(arquivo.name) || arquivo.size > 200 * 1024) return erro(400, "Escolha o certificado A1 (.pfx ou .p12).");
        if (typeof corpo.senha !== "string" || !corpo.senha) return erro(400, "Informe a senha do certificado.");
        mensagem = await sincronizarEmpresa(lojaId, { arquivoBase64: Buffer.from(await arquivo.arrayBuffer()).toString("base64"), senha: corpo.senha });
        break;
      }
      case "csc":
        mensagem = await salvarCsc(lojaId, corpo.ambiente === "producao" ? "producao" : "homologacao", texto(corpo.csc), texto(corpo.idToken));
        break;
      case "emitir":
        mensagem = await emitirNfce(lojaId, texto(corpo.pedidoId), texto(corpo.documento));
        break;
      case "atualizar":
        mensagem = await atualizarNota(lojaId, texto(corpo.notaId));
        break;
      case "cupom":
        return NextResponse.json({ cupom: await dadosDoCupom(lojaId, texto(corpo.notaId)) });
      case "cancelar":
        mensagem = await cancelarNota(lojaId, texto(corpo.notaId), texto(corpo.justificativa));
        break;
      default:
        return erro(400, "Ação inválida.");
    }
    return NextResponse.json({ mensagem });
  } catch (e) {
    return falha(e);
  }
}

import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { lerCsvExtrato, MAX_BYTES, ORIGENS, type OrigemExtrato } from "@/lib/financas/extrato";

/** Prévia (confirmar=0) e importação (confirmar=1) de extrato. O arquivo é analisado de novo aqui nas duas chamadas; o conteúdo
 * do extrato nunca vai pra log. Só admin da loja (a RPC confere de novo). */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Envio inválido." }, { status: 400 });
  const lojaSlug = String(form.get("lojaSlug") ?? "");
  const origem = String(form.get("origem") ?? "") as OrigemExtrato;
  const confirmar = form.get("confirmar") === "1";
  const arquivo = form.get("arquivo");
  if (!ORIGENS.includes(origem)) return NextResponse.json({ error: "Escolha a origem do extrato." }, { status: 400 });
  if (!(arquivo instanceof File) || arquivo.size === 0) return NextResponse.json({ error: "Escolha um arquivo CSV." }, { status: 400 });
  if (arquivo.size > MAX_BYTES) return NextResponse.json({ error: "Arquivo maior que 2 MB." }, { status: 413 });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const { data: loja } = await supabase.from("lojas").select("id").eq("slug", lojaSlug).maybeSingle();
  if (!loja) return NextResponse.json({ error: "Loja não encontrada." }, { status: 404 });
  const { data: admin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: loja.id });
  if (admin !== true) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });

  let conta: string | null = null;
  if (origem === "ifood" || origem === "99food") {
    const pedida = String(form.get("conta") ?? "");
    const { data: contas } = await supabase.from("loja_integracoes").select("id").eq("loja_id", loja.id).eq("provedor", origem);
    if ((contas ?? []).length > 1) {
      if (!contas!.some((c) => c.id === pedida)) return NextResponse.json({ error: "Escolha de qual conta é este extrato." }, { status: 400 });
      conta = pedida;
    }
  }

  const bytes = Buffer.from(await arquivo.arrayBuffer());
  const texto = bytes.toString("utf8");
  const lido = lerCsvExtrato(texto);
  if (lido.erroGeral) return NextResponse.json({ error: lido.erroGeral }, { status: 422 });
  if (lido.linhas.length === 0) return NextResponse.json({ error: "Nenhuma linha válida no arquivo.", erros: lido.erros }, { status: 422 });

  const { data, error } = await supabase.rpc("extrato_importar", {
    p_loja_id: loja.id,
    p_origem: origem,
    p_nome: arquivo.name.slice(0, 200),
    p_hash: createHash("sha256").update(bytes).digest("hex"),
    p_linhas: lido.linhas.map((l) => ({ linha: l.linha, data: l.data, tipo: l.tipo, valor_centavos: l.valorCentavos, descricao: l.descricao, id_externo: l.idExterno, repasse: l.repasse, pedido: l.pedido, previsto_para: l.previstoPara, bruto: l.bruto })),
    p_confirmar: confirmar,
    ...(conta ? { p_integracao_id: conta } : {}),
  });
  if (error) {
    const naoExiste = /extrato_importar|schema cache|does not exist/i.test(error.message);
    return NextResponse.json({ error: naoExiste ? "A importação de extratos ainda não está disponível neste ambiente." : "Não foi possível importar o extrato." }, { status: naoExiste ? 503 : 400 });
  }
  const r = data as { erros: { linha: number; motivo: string }[] } & Record<string, unknown>;
  return NextResponse.json({ ...r, erros: [...lido.erros, ...(r.erros ?? [])].sort((a, b) => a.linha - b.linha) });
}

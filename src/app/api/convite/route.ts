import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { lerTokenConvite } from "@/lib/loja/convite";
import { celularValido, formatarCelular } from "@/lib/validacao";

const erro = (mensagem: string, status: number, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ error: mensagem, ...extra }, { status });

/** acao: "ver" (mostra loja/e-mail), "criar" (conta nova + vínculo), "vincular" (conta que já existe, logada). */
export async function POST(request: Request) {
  const corpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const convite = lerTokenConvite(corpo?.token);
  if (!corpo || !convite) return erro("Esse convite não é válido ou venceu. Peça um novo.", 400);

  const admin = createServiceRoleClient();
  const { data: loja } = await admin.from("lojas").select("id, nome, slug").eq("id", convite.lojaId).maybeSingle();
  if (!loja) return erro("A loja desse convite não existe mais.", 404);

  if (corpo.acao === "ver") return NextResponse.json({ loja: loja.nome, email: convite.email });

  let perfilId: string;
  if (corpo.acao === "criar") {
    const texto = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 80) : "");
    const nome = texto(corpo.nome);
    const sobrenome = texto(corpo.sobrenome);
    const celular = formatarCelular(texto(corpo.celular));
    const senha = typeof corpo.senha === "string" ? corpo.senha : "";
    if (!nome || !sobrenome) return erro("Preencha nome e sobrenome.", 400);
    if (!celularValido(celular)) return erro("Informe um celular com DDD.", 400);
    if (senha.length < 6) return erro("A senha precisa ter pelo menos 6 caracteres.", 400);

    const digitos = celular.replace(/\D/g, "");
    const { data: repetido } = await admin.from("perfis").select("id").in("celular", [celular, digitos]).eq("convidado", false).limit(1);
    if (repetido?.length) return erro("Esse celular já está em outra conta. Se for sua, use “Já tenho conta”.", 409);
    const { data, error } = await admin.auth.admin.createUser({
      email: convite.email,
      password: senha,
      email_confirm: true,
      user_metadata: { nome, sobrenome, celular },
    });
    if (error || !data.user) {
      if (error?.code === "email_exists") return erro("Esse e-mail já tem conta.", 409, { jaTemConta: true });
      console.error("convite: falha ao criar usuário", error);
      return erro("Não deu pra criar a conta. Tente de novo.", 500);
    }
    perfilId = data.user.id;
  } else if (corpo.acao === "vincular") {
    const {
      data: { user },
    } = await (await createClient()).auth.getUser();
    if (!user) return erro("Entre com a sua senha primeiro.", 401);
    if (user.email?.toLowerCase() !== convite.email) return erro("Esse convite é de outro e-mail.", 403);
    perfilId = user.id;
  } else {
    return erro("Ação inválida.", 400);
  }

  const { error } = await admin
    .from("loja_admins")
    .upsert({ loja_id: loja.id, perfil_id: perfilId, papel: convite.papel ?? "dono" }, { onConflict: "loja_id,perfil_id", ignoreDuplicates: true });
  if (error) {
    console.error("convite: falha ao vincular lojista", error);
    return erro("A conta existe, mas não consegui ligar à loja. Use “Já tenho conta” pra tentar de novo.", 500);
  }
  return NextResponse.json({ slug: loja.slug });
}

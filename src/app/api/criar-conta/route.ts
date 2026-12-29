import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { celularValido, emailValido, formatarCelular } from "@/lib/validacao";

const erro = (mensagem: string, status: number, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ error: mensagem, ...extra }, { status });

function slugify(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Cadastro direto da landing: cria a conta do lojista + a loja (sem plano/pagamento,
 * que ainda não existem). Mesma validação do convite; slug gerado a partir do negócio,
 * com sufixo numérico se já existir. */
export async function POST(request: Request) {
  const corpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!corpo) return erro("Dados inválidos.", 400);

  const texto = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 80) : "");
  const nome = texto(corpo.nome);
  const sobrenome = texto(corpo.sobrenome);
  const email = texto(corpo.email).toLowerCase();
  const celular = formatarCelular(texto(corpo.celular));
  const senha = typeof corpo.senha === "string" ? corpo.senha : "";
  const negocio = texto(corpo.negocio);
  const cep = texto(corpo.cep).replace(/\D/g, "");
  const logradouro = texto(corpo.logradouro);
  const numero = texto(corpo.numero);
  const complemento = texto(corpo.complemento);
  const bairro = texto(corpo.bairro);
  const cidade = texto(corpo.cidade);
  const uf = texto(corpo.uf).toUpperCase();

  if (!nome || !sobrenome) return erro("Preencha nome e sobrenome.", 400);
  if (!emailValido(email)) return erro("Informe um e-mail válido.", 400);
  if (!celularValido(celular)) return erro("Informe um celular com DDD.", 400);
  if (senha.length < 6) return erro("A senha precisa ter pelo menos 6 caracteres.", 400);
  if (!negocio) return erro("Informe o nome do seu negócio.", 400);
  if (cep.length !== 8) return erro("Informe um CEP válido.", 400);
  if (!logradouro || !numero || !bairro || !cidade) return erro("Complete o endereço do negócio.", 400);
  if (!/^[A-Z]{2}$/.test(uf)) return erro("Informe a UF do endereço.", 400);

  const admin = createServiceRoleClient();

  const digitos = celular.replace(/\D/g, "");
  const { data: repetido } = await admin.from("perfis").select("id").in("celular", [celular, digitos]).eq("convidado", false).limit(1);
  if (repetido?.length) return erro("Esse celular já está em outra conta. Se for sua, entre na sua conta.", 409);

  const base = slugify(negocio) || "loja";
  let slug = base;
  for (let i = 2; i <= 50; i++) {
    const { data: existente } = await admin.from("lojas").select("id").eq("slug", slug).maybeSingle();
    if (!existente) break;
    slug = `${base}-${i}`;
  }

  const { data: usuario, error: erroUsuario } = await admin.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
    user_metadata: { nome, sobrenome, celular },
  });
  if (erroUsuario || !usuario.user) {
    if (erroUsuario?.code === "email_exists") return erro("Esse e-mail já tem conta.", 409, { jaTemConta: true });
    console.error("criar-conta: falha ao criar usuário", erroUsuario);
    return erro("Não deu pra criar a conta. Tente de novo.", 500);
  }

  const { data: loja, error: erroLoja } = await admin.from("lojas").insert({ nome: negocio, slug }).select("id, slug").single();
  if (erroLoja || !loja) {
    console.error("criar-conta: falha ao criar loja", erroLoja);
    await admin.auth.admin.deleteUser(usuario.user.id);
    return erro("Não deu pra criar a loja. Tente de novo.", 500);
  }

  await admin.from("loja_config").insert({
    loja_id: loja.id,
    aberto: false,
    endereco_cep: cep,
    endereco_logradouro: logradouro,
    endereco_numero: numero,
    endereco_complemento: complemento || null,
    endereco_bairro: bairro,
    endereco_cidade: cidade,
    endereco_uf: uf,
  });
  await admin.from("configuracoes_pagamento_secretas").insert({ loja_id: loja.id });
  const { error: erroVinculo } = await admin.from("loja_admins").insert({ loja_id: loja.id, perfil_id: usuario.user.id });
  if (erroVinculo) {
    console.error("criar-conta: falha ao vincular lojista", erroVinculo);
    return erro("A conta e a loja foram criadas, mas não consegui ligar as duas. Fale com o suporte.", 500);
  }

  return NextResponse.json({ slug: loja.slug });
}

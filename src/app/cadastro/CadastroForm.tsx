"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CampoConta, TelaConta } from "@/components/cliente/TelaConta";
import { linkConta } from "@/components/ui/AuthShell";
import { Button } from "@/components/ui/shadcn/button";
import { BackendNotice } from "@/components/auth/BackendNotice";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { emailValido, celularValido, formatarCelular } from "@/lib/validacao";
import { comLojaENext } from "@/lib/loja/slug-do-next";
import type { Loja } from "@/lib/types";

export function CadastroForm({ loja }: { loja: Loja | null }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const proximo = searchParams.get("next");
  const destinoAposCadastro = proximo?.startsWith("/") ? proximo : loja ? `/l/${loja.slug}/cardapio` : "/";
  const [nome, setNome] = useState("");
  const [sobrenome, setSobrenome] = useState("");
  const [email, setEmail] = useState("");
  const [celular, setCelular] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (!nome.trim() || !sobrenome.trim() || !email.trim() || !celular.trim()) {
      setErro("Preencha todos os campos.");
      return;
    }
    if (!emailValido(email)) {
      setErro("Digite um e-mail válido.");
      return;
    }
    if (!celularValido(celular)) {
      setErro("Digite um celular válido, com DDD.");
      return;
    }
    if (senha.length < 6) {
      setErro("A senha precisa ter pelo menos 6 caracteres.");
      return;
    }
    setErro(null);

    if (!isSupabaseConfigured) {
      router.push(destinoAposCadastro);
      return;
    }

    setEnviando(true);
    try {
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      const { error } = await supabase.auth.signUp({
        email: email.trim(),
        password: senha,
        options: {
          data: { nome: nome.trim(), sobrenome: sobrenome.trim(), celular: celular.trim() },
        },
      });
      if (error) {
        setErro(mensagemDoCadastro(error.message));
        return;
      }
      router.push(destinoAposCadastro);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <TelaConta loja={loja} titulo="Crie sua conta" subtitulo="Informe seus dados para fazer pedidos." voltar={`/login${comLojaENext(loja?.slug, proximo)}`}>
      <form onSubmit={handleSubmit} noValidate>
        <BackendNotice />
        <CampoConta label="Nome" id="nome" value={nome} onChange={setNome} autoComplete="given-name" />
        <CampoConta label="Sobrenome" id="sobrenome" value={sobrenome} onChange={setSobrenome} autoComplete="family-name" />
        <CampoConta label="E-mail" id="email" type="email" value={email} onChange={setEmail} autoComplete="email" />
        <CampoConta label="Celular" id="celular" type="tel" value={celular} onChange={(v) => setCelular(formatarCelular(v))} placeholder="(11) 99999-9999" autoComplete="tel" />
        <CampoConta label="Criar senha (mínimo de 6 caracteres)" id="senha" type="password" value={senha} onChange={setSenha} autoComplete="new-password" />
        {erro && <p role="alert" className="mb-3 text-[0.85rem] font-bold text-sit-erro">{erro}</p>}
        <Button type="submit" disabled={enviando} className="h-12 w-full rounded-lg text-base font-bold">
          {enviando ? "Criando conta..." : "Criar conta"}
        </Button>
      </form>
      <p className="mt-3 flex flex-wrap items-center justify-center gap-x-1.5 text-sm text-admin-muted-foreground">
        Já tem uma conta?
        <Link href={`/login${comLojaENext(loja?.slug, proximo)}`} className={linkConta}>
          Entrar
        </Link>
      </p>
    </TelaConta>
  );
}

/** O Supabase devolve os erros em inglês. */
function mensagemDoCadastro(original: string): string {
  if (/already registered|already exists/i.test(original)) return "Já existe uma conta com esse e-mail. Volte e entre com ela.";
  if (/rate limit|too many/i.test(original)) return "Muitas tentativas seguidas. Espere um pouco e tente de novo.";
  if (/password/i.test(original)) return "Essa senha não foi aceita. Tente uma mais longa e diferente.";
  return "Não deu pra criar a conta agora. Confira os dados e tente de novo.";
}

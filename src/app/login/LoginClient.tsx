"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BackendNotice } from "@/components/auth/BackendNotice";
import { CampoConta, TelaConta } from "@/components/cliente/TelaConta";
import { linkConta } from "@/components/ui/AuthShell";
import { Button } from "@/components/ui/shadcn/button";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { comLojaENext } from "@/lib/loja/slug-do-next";
import type { Loja } from "@/lib/types";

export function LoginClient({ lojaAberta, loja }: { lojaAberta: boolean; loja: Loja | null }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  // só aceita caminho interno (começa com "/") — evita redirecionar pra fora
  // do site com um ?next= forjado.
  const proximo = searchParams.get("next");
  const destinoAposLogin = proximo?.startsWith("/") ? proximo : loja ? `/l/${loja.slug}/cardapio` : "/";
  const [identificador, setIdentificador] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (!identificador.trim() || !senha.trim()) {
      setErro("Preencha o e-mail/celular e a senha.");
      return;
    }
    setErro(null);

    if (!isSupabaseConfigured) {
      router.push(destinoAposLogin);
      return;
    }

    setEnviando(true);
    try {
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();

      const { data: email, error: erroResolucao } = await supabase.rpc(
        "buscar_email_login",
        { p_identificador: identificador.trim() },
      );
      if (erroResolucao || !email) {
        setErro("Não encontramos uma conta com esse e-mail/celular.");
        return;
      }

      const { error: erroLogin } = await supabase.auth.signInWithPassword({
        email,
        password: senha,
      });
      if (erroLogin) {
        setErro("E-mail/celular ou senha incorretos.");
        return;
      }

      router.push(destinoAposLogin);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <TelaConta loja={loja} titulo="Entre em sua conta" subtitulo="Acesse seus pedidos e finalize sua compra." voltar={loja ? `/l/${loja.slug}/cardapio` : "/"}>
      {!lojaAberta && (
        <p role="status" className="mb-4 rounded-mv bg-sit-erro-suave px-3 py-2.5 text-[0.85rem] font-bold text-sit-erro">
          A loja está fechada agora. Você ainda pode entrar e ver seus pedidos.
        </p>
      )}
      <form onSubmit={handleSubmit} noValidate>
        <BackendNotice />
        <CampoConta label="E-mail ou celular" id="ident" autoComplete="username" value={identificador} onChange={setIdentificador} />
        <CampoConta label="Senha" id="senha" type="password" autoComplete="current-password" value={senha} onChange={setSenha} />
        {erro && <p role="alert" className="mb-3 text-[0.85rem] font-bold text-sit-erro">{erro}</p>}
        <Button type="submit" disabled={enviando} className="h-12 w-full rounded-lg text-base font-bold">
          {enviando ? "Entrando..." : "Entrar"}
        </Button>
      </form>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5">
        <Link href="/esqueci-senha" className={linkConta}>
          Esqueci minha senha
        </Link>
        <Link href={`/cadastro${comLojaENext(loja?.slug, proximo)}`} className={linkConta}>
          Criar conta
        </Link>
      </div>
    </TelaConta>
  );
}

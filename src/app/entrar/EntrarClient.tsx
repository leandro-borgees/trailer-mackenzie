"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { CANAIS, linkConta } from "@/components/ui/AuthShell";
import { PasswordInput } from "@/components/marketing/PasswordInput";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import cozinha from "../../../public/vitrine/bastidor/cozinha.webp";

/** Login do comerciante: mesma autenticação do app (e-mail OU celular + senha),
 * mas depois de entrar leva direto pro painel da loja dele. */
export function EntrarClient() {
  const router = useRouter();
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
      setErro("Login indisponível neste ambiente.");
      return;
    }

    setEnviando(true);
    try {
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();

      const { data: email, error: erroResolucao } = await supabase.rpc("buscar_email_login", {
        p_identificador: identificador.trim(),
      });
      if (erroResolucao || !email) {
        setErro("Não encontramos uma conta com esse e-mail/celular.");
        return;
      }

      const { data: sessao, error: erroLogin } = await supabase.auth.signInWithPassword({ email, password: senha });
      if (erroLogin || !sessao.user) {
        setErro("E-mail/celular ou senha incorretos.");
        return;
      }

      const usuarioId = sessao.user.id;
      const [{ data: perfil }, { data: vinculos }] = await Promise.all([
        supabase.from("perfis").select("is_super_admin").eq("id", usuarioId).maybeSingle(),
        supabase.from("loja_admins").select("lojas(slug)").eq("perfil_id", usuarioId),
      ]);

      const slugs = (vinculos ?? [])
        .map((v) => (v.lojas as unknown as { slug: string } | null)?.slug)
        .filter((s): s is string => Boolean(s));

      if (slugs.length > 0) {
        router.push(`/l/${slugs[0]}/gestao`);
      } else if (perfil?.is_super_admin) {
        router.push("/super-admin");
      } else {
        await supabase.auth.signOut();
        setErro("Essa conta não administra nenhuma loja. Se você é cliente, use o link do cardápio do restaurante.");
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="admin-theme grid min-h-dvh bg-admin-background text-admin-foreground lg:grid-cols-[1.05fr_.95fr]">
      <div className="relative flex min-h-56 flex-col justify-between gap-6 overflow-hidden bg-grafite p-6 text-white lg:p-16">
        <Image src={cozinha} alt="" fill priority sizes="(min-width: 1024px) 55vw, 100vw" className="object-cover" />
        <div className="absolute inset-0 bg-grafite/70" />
        <Link href="/mesaviva" className="relative self-start" aria-label="TeiFood, ir para o site">
          {/* eslint-disable-next-line @next/next/no-img-element -- logo local pequena */}
          <img src="/marca/logo-claro.webp" alt="TeiFood" className="h-9 w-auto" />
        </Link>
        <div className="relative">
          <p className="font-(family-name:--font-marca) text-3xl leading-[1.1] font-extrabold tracking-tight lg:text-[3.25rem]">
            Todo pedido chega à mesma fila.
          </p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {CANAIS.map((c) => (
              <li key={c.origem} className="flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm font-bold text-navy">
                <ChannelLogo origem={c.origem} altura={18} /> {c.nome}
              </li>
            ))}
          </ul>
        </div>
        <span className="hidden lg:block" />
      </div>
      <main className="flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-[430px]">
          <h1 className="text-3xl font-extrabold tracking-tight">Entrar na sua loja</h1>
          <div className="mv-cartao-conta mt-5 rounded-2xl border border-admin-border bg-admin-card p-6 shadow-(--mv-sombra) sm:p-7">
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <Label htmlFor="login" className="text-sm font-bold text-admin-foreground">E-mail ou celular</Label>
                <Input
                  id="login"
                  autoComplete="username"
                  placeholder="voce@restaurante.com.br"
                  value={identificador}
                  onChange={(e) => setIdentificador(e.target.value)}
                  className="mt-2 h-12 rounded-xl text-base"
                />
              </div>
              <div>
                <Label htmlFor="senha" className="text-sm font-bold text-admin-foreground">Senha</Label>
                <PasswordInput id="senha" placeholder="Sua senha" autoComplete="current-password" value={senha} onChange={setSenha} />
              </div>
              {erro && (
                <p role="alert" className="text-sm font-semibold text-admin-destructive">
                  {erro}
                </p>
              )}
              <div className="flex justify-end">
                <Link href="/mesaviva/esqueci-senha" className={linkConta}>
                  Esqueci minha senha
                </Link>
              </div>
              <Button type="submit" variant="aceitar" disabled={enviando} className="h-12 w-full rounded-full text-base font-bold">
                {enviando ? "Entrando..." : "Entrar"}
              </Button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}

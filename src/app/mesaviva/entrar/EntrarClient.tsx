"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { AuthSplitLayout } from "@/components/marketing/AuthLayout";
import { HREF_ASSINAR } from "@/components/marketing/SiteHeader";
import { PasswordInput } from "@/components/marketing/PasswordInput";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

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
    <AuthSplitLayout>
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Bem-vindo de volta.</h1>
      <p className="mt-3 text-admin-muted-foreground">Entre para ver sua fila de pedidos.</p>
      <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
        <div>
          <Label htmlFor="login" className="text-sm font-bold text-admin-foreground">E-mail ou celular</Label>
          <Input
            id="login"
            autoComplete="username"
            placeholder="voce@restaurante.com.br"
            value={identificador}
            onChange={(e) => setIdentificador(e.target.value)}
            className="mt-2 h-12 rounded-lg text-base"
          />
        </div>
        <div>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="senha" className="text-sm font-bold text-admin-foreground">Senha</Label>
            <Link href="/mesaviva/esqueci-senha" className="flex min-h-11 items-center text-sm font-bold underline">
              Esqueci minha senha
            </Link>
          </div>
          <PasswordInput id="senha" placeholder="Sua senha" autoComplete="current-password" value={senha} onChange={setSenha} />
        </div>
        {erro && (
          <p role="alert" className="text-sm font-semibold text-admin-destructive">
            {erro}
          </p>
        )}
        <Button type="submit" disabled={enviando} className="h-12 w-full rounded-lg text-base font-bold">
          {enviando ? "Entrando..." : "Entrar"} {!enviando && <ArrowRight />}
        </Button>
      </form>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-admin-border pt-6">
        <p className="text-sm font-semibold text-admin-muted-foreground">Ainda não usa a MesaViva?</p>
        <Button asChild variant="outline" className="h-11 rounded-lg">
          <Link href={HREF_ASSINAR} className="no-underline">Assinar agora</Link>
        </Button>
      </div>
    </AuthSplitLayout>
  );
}

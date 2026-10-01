"use client";

// Recuperação de senha do lojista (layout do site MesaViva). Mesma lógica do
// /esqueci-senha do cliente: não revela se a conta existe.
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, MailCheck } from "lucide-react";
import { AuthSplitLayout } from "@/components/marketing/AuthLayout";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

export default function EsqueciSenhaLojista() {
  const [identificador, setIdentificador] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!identificador.trim()) {
      setErro("Preencha o e-mail ou celular cadastrado.");
      return;
    }
    setErro(null);

    if (!isSupabaseConfigured) {
      setEnviado(true);
      return;
    }

    setEnviando(true);
    try {
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      const { data: email } = await supabase.rpc("buscar_email_login", { p_identificador: identificador.trim() });
      if (email) {
        await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/redefinir-senha` });
      }
      setEnviado(true);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <AuthSplitLayout>
      {enviado ? (
        <div role="status">
          <span className="grid size-14 place-items-center rounded-2xl bg-admin-success-soft text-admin-success">
            <MailCheck className="size-7" />
          </span>
          <h1 className="mt-6 text-3xl font-extrabold tracking-tight">Confira sua caixa de entrada.</h1>
          <p className="mt-3 text-admin-muted-foreground">Se houver uma conta com esse contato, enviamos um link para criar uma nova senha. Olhe também o spam.</p>
          <Button asChild variant="outline" className="mt-8 h-12 w-full rounded-lg font-bold">
            <Link href="/mesaviva/entrar" className="no-underline">
              <ArrowLeft />
              Voltar para entrar
            </Link>
          </Button>
        </div>
      ) : (
        <>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Esqueceu a senha?</h1>
          <p className="mt-3 text-admin-muted-foreground">Informe seu e-mail ou celular e enviamos um link para você criar outra.</p>
          <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
            <div>
              <Label htmlFor="contato" className="text-sm font-bold text-admin-foreground">E-mail ou celular</Label>
              <Input
                id="contato"
                autoComplete="username"
                placeholder="voce@restaurante.com.br"
                value={identificador}
                onChange={(e) => setIdentificador(e.target.value)}
                className="mt-2 h-12 rounded-lg text-base"
              />
            </div>
            {erro && (
              <p role="alert" className="text-sm font-semibold text-admin-destructive">
                {erro}
              </p>
            )}
            <Button type="submit" disabled={enviando} className="h-12 w-full rounded-lg text-base font-bold">
              {enviando ? "Enviando..." : "Enviar link"}
            </Button>
          </form>
          <p className="mt-8 text-center text-sm">
            <Link href="/mesaviva/entrar" className="inline-flex min-h-11 items-center gap-1 font-bold text-admin-primary no-underline">
              <ArrowLeft className="size-4" />
              Voltar para entrar
            </Link>
          </p>
        </>
      )}
    </AuthSplitLayout>
  );
}

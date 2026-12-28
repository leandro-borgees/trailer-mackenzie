"use client";

// Recuperação de senha do lojista (layout do site TeiFood). Mesma lógica do
// /esqueci-senha do cliente: não revela se a conta existe.
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, MailCheck } from "lucide-react";
import { linkConta } from "@/components/ui/AuthShell";
import { PainelAcesso } from "@/components/ui/PainelAcesso";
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
    <div className="admin-theme grid min-h-dvh bg-admin-background text-admin-foreground lg:grid-cols-[1.05fr_.95fr]">
      <PainelAcesso />
      <main className="flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-[430px]">
          <h1 className="text-3xl font-extrabold tracking-tight">{enviado ? "Confira sua caixa de entrada" : "Recuperar acesso"}</h1>
          <p className="mt-2 text-admin-muted-foreground">
            {enviado ? "Se houver uma conta com esse contato, enviamos um link para criar uma nova senha." : "Enviamos um link para você criar outra senha."}
          </p>
          <div className="mv-cartao-conta mt-5 rounded-2xl border border-admin-border bg-admin-card p-6 shadow-(--mv-sombra) sm:p-7">
            {enviado ? (
              <p role="status" className="flex items-center gap-3 text-sm font-bold">
                <MailCheck className="size-6 flex-none text-sit-pronto" /> Não chegou? Olhe o spam.
              </p>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <div>
                  <Label htmlFor="contato" className="text-sm font-bold text-admin-foreground">E-mail ou celular</Label>
                  <Input
                    id="contato"
                    autoComplete="username"
                    placeholder="voce@restaurante.com.br"
                    value={identificador}
                    onChange={(e) => setIdentificador(e.target.value)}
                    className="mt-2 h-12 rounded-xl text-base"
                  />
                </div>
                {erro && (
                  <p role="alert" className="text-sm font-semibold text-admin-destructive">
                    {erro}
                  </p>
                )}
                <Button type="submit" variant="aceitar" disabled={enviando} className="h-12 w-full rounded-full text-base font-bold">
                  {enviando ? "Enviando..." : "Enviar link"}
                </Button>
              </form>
            )}
          </div>
          <Link href="/entrar" className={`${linkConta} mt-3 w-full`}>
            <ArrowLeft className="size-4" />
            Voltar para entrar
          </Link>
        </div>
      </main>
    </div>
  );
}

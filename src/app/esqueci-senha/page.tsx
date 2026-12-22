"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, MailCheck } from "lucide-react";
import { AuthShell } from "@/components/ui/AuthShell";
import { BackendNotice } from "@/components/auth/BackendNotice";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

export default function EsqueciSenha() {
  const router = useRouter();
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

      const { data: email } = await supabase.rpc("buscar_email_login", {
        p_identificador: identificador.trim(),
      });

      if (email) {
        await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/redefinir-senha`,
        });
      }
      // Mesma mensagem tanto se encontrou quanto se não encontrou a conta —
      // não dá pra confirmar existência de cadastro pela resposta da tela.
      setEnviado(true);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <AuthShell>
      <button type="button" onClick={() => router.back()} className="-ml-1 mb-4 flex min-h-11 items-center gap-1.5 text-sm font-bold text-admin-muted-foreground">
        <ArrowLeft className="size-4" /> Voltar
      </button>
      {enviado ? (
        <div role="status">
          <span className="grid size-14 place-items-center rounded-2xl bg-sit-pronto-suave text-sit-pronto">
            <MailCheck className="size-7" />
          </span>
          <h1 className="mt-5 text-2xl font-extrabold tracking-tight">Confira sua caixa de entrada.</h1>
          <p className="mt-2 text-admin-muted-foreground">
            Se esse e-mail/celular estiver cadastrado, você vai receber um link em instantes. Confira também a caixa de spam.
          </p>
        </div>
      ) : (
        <>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Esqueceu a senha?</h1>
          <p className="mt-2 mb-6 text-admin-muted-foreground">
            Informe o e-mail ou celular cadastrado: se existir uma conta, mandamos um link pra você criar uma senha nova.
          </p>
          <form onSubmit={handleSubmit} noValidate>
            <BackendNotice />
            <Label htmlFor="ident" className="text-sm font-bold">E-mail ou celular</Label>
            <Input
              id="ident"
              type="text"
              autoComplete="username"
              placeholder="seu@email.com ou (11) 99999-9999"
              value={identificador}
              onChange={(e) => setIdentificador(e.target.value)}
              className="mt-2 h-12 rounded-lg text-base sm:text-base"
            />
            {erro && <p role="alert" className="mt-2 text-sm font-semibold text-sit-erro">{erro}</p>}
            <Button type="submit" disabled={enviando} className="mt-5 h-12 w-full rounded-lg text-base">
              {enviando ? "Enviando..." : "Enviar link"}
            </Button>
          </form>
        </>
      )}
    </AuthShell>
  );
}

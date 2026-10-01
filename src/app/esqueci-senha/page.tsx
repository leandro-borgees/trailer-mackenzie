"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AuthShell } from "@/components/ui/AuthShell";
import { BackendNotice } from "@/components/auth/BackendNotice";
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
      <button type="button" onClick={() => router.back()} className="-ml-1 mb-5 flex min-h-11 items-center gap-1.5 text-[0.9rem] font-bold text-ink-soft">
        <ArrowLeft className="h-4 w-4" /> Voltar
      </button>
      <h1 className="mb-1 font-display text-2xl font-bold text-dark">Esqueceu a senha?</h1>
      <p className="mb-6 text-[0.9rem] leading-6 text-ink-soft">
        Informe o e-mail ou celular cadastrado: se existir uma conta, mandamos um link pra você criar uma senha nova.
      </p>

      {enviado ? (
        <p className="rounded-xl bg-green-tint px-3.5 py-3 text-[0.9rem] font-semibold text-green">
          Se esse e-mail/celular estiver cadastrado, você vai receber um link em instantes. Confira também a caixa de spam.
        </p>
      ) : (
        <form onSubmit={handleSubmit} noValidate>
          <BackendNotice />
          <label htmlFor="ident" className="mb-1.5 block text-[0.85rem] font-bold text-dark">
            E-mail ou celular
          </label>
          <input
            id="ident"
            type="text"
            autoComplete="username"
            placeholder="seu@email.com ou (11) 99999-9999"
            value={identificador}
            onChange={(e) => setIdentificador(e.target.value)}
            className="h-12 w-full rounded-lg border border-line bg-white px-4 font-body text-base text-dark outline-none focus:border-orange"
          />
          {erro && <p className="mt-2 text-[0.82rem] text-red">{erro}</p>}
          <button
            type="submit"
            disabled={enviando}
            className="mt-6 h-12 w-full rounded-lg bg-orange font-body text-[1rem] font-extrabold text-white active:bg-orange-deep disabled:opacity-70"
          >
            {enviando ? "Enviando..." : "Enviar link"}
          </button>
        </form>
      )}
    </AuthShell>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { TopBackButton } from "@/components/ui/TopBackButton";
import { BackendNotice } from "@/components/auth/BackendNotice";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

export default function EsqueciSenha() {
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
    <PhoneShell studio="escuro">
      <div className="flex min-h-dvh flex-col justify-end overflow-hidden bg-hero pt-14 sm:min-h-[800px]">
        <div className="absolute top-4 left-4 z-10">
          <TopBackButton href="/login" />
        </div>

        <div className="mx-4.5 my-auto mb-10 rounded-[26px] bg-white px-6.5 pt-8 pb-[calc(30px+env(safe-area-inset-bottom))] shadow-[0_20px_50px_rgba(0,0,0,.28)]">
          <h1 className="mb-1 font-display text-xl font-bold text-dark">Esqueceu a senha?</h1>
          <p className="mb-5 text-[0.86rem] text-ink-soft">
            Informe o e-mail ou celular cadastrado — se existir uma conta, mandamos um link pra
            você criar uma senha nova.
          </p>

          {enviado ? (
            <p className="rounded-xl bg-green-tint px-3.5 py-3 text-[0.86rem] font-semibold text-green">
              Se esse e-mail/celular estiver cadastrado, você vai receber um link em instantes.
              Confira também a caixa de spam.
            </p>
          ) : (
            <form onSubmit={handleSubmit} noValidate>
              <BackendNotice />
              <div className="mb-5">
                <label htmlFor="ident" className="mb-1.5 block text-[0.82rem] font-bold text-dark">
                  E-mail ou Celular
                </label>
                <input
                  id="ident"
                  type="text"
                  placeholder="seu@email.com ou (11) 99999-9999"
                  value={identificador}
                  onChange={(e) => setIdentificador(e.target.value)}
                  className="w-full border-0 border-b-[1.5px] border-line bg-transparent px-0.5 py-2 font-body text-base text-dark outline-none focus:border-orange"
                />
              </div>
              {erro && <p className="mt-1.5 text-[0.78rem] text-red">{erro}</p>}
              <button
                type="submit"
                disabled={enviando}
                className="mt-5.5 w-full rounded-full bg-orange py-4 font-body text-[1.05rem] font-extrabold text-white shadow-[0_10px_22px_rgba(242,129,30,.35)] active:bg-orange-deep disabled:opacity-70"
              >
                {enviando ? "Enviando..." : "Enviar link"}
              </button>
            </form>
          )}
        </div>
      </div>
    </PhoneShell>
  );
}

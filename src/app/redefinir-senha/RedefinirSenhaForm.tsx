"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AuthShell } from "@/components/ui/AuthShell";
import { BackendNotice } from "@/components/auth/BackendNotice";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

export function RedefinirSenhaForm() {
  const router = useRouter();
  const [senha, setSenha] = useState("");
  const [confSenha, setConfSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  // O link do e-mail entrega o token só no navegador (fragmento #... da URL,
  // fluxo "implicit") — o cliente Supabase processa isso ao inicializar, por
  // isso o cheque de sessão precisa ser client-side, não no server component.
  const [status, setStatus] = useState<"verificando" | "valido" | "invalido">(
    isSupabaseConfigured ? "verificando" : "valido",
  );

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let ativo = true;
    (async () => {
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (ativo) setStatus(session ? "valido" : "invalido");
    })();
    return () => {
      ativo = false;
    };
  }, []);

  const senhasPreenchidas = confSenha.length > 0;
  const senhasIguais = senha === confSenha && senha.length >= 6;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!senhasIguais) {
      setErro("As senhas precisam ser iguais e ter pelo menos 6 caracteres.");
      return;
    }
    setErro(null);

    if (!isSupabaseConfigured) {
      router.push("/login");
      return;
    }

    setEnviando(true);
    try {
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password: senha });
      if (error) {
        setErro(error.message);
        return;
      }
      // lojista volta pro painel dele; cliente segue pro cardápio (raiz do site)
      const { data: sessao } = await supabase.auth.getUser();
      const { data: vinculos } = sessao.user
        ? await supabase.from("loja_admins").select("lojas(slug)").eq("perfil_id", sessao.user.id)
        : { data: null };
      const slug = (vinculos ?? [])
        .map((v) => (v.lojas as unknown as { slug: string } | null)?.slug)
        .find((x): x is string => Boolean(x));
      router.push(slug ? `/l/${slug}/gestao` : "/");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <AuthShell>
      <h1 className="font-display text-2xl font-bold text-dark">Nova senha</h1>
      <p className="mb-6 mt-1 text-[0.9rem] text-ink-soft">Escolha uma senha nova para a sua conta.</p>
      <div>
          {status === "verificando" && (
            <p className="py-4 text-center text-sm text-ink-soft">Verificando o link...</p>
          )}

          {status === "invalido" && (
            <div className="text-center">
              <h2 className="mb-1 font-display text-xl font-bold text-dark">Link inválido ou expirado</h2>
              <p className="mb-5 text-[0.86rem] text-ink-soft">
                Esse link de redefinição não é mais válido. Peça um novo.
              </p>
              <Link
                href="/esqueci-senha"
                className="inline-block rounded-full bg-orange px-6 py-3 text-sm font-extrabold text-white"
              >
                Pedir novo link
              </Link>
            </div>
          )}

          {status === "valido" && (
            <form onSubmit={handleSubmit} noValidate>
              <BackendNotice />
              <div className="mb-5">
                <div className="mb-1.5 flex items-baseline justify-between">
                  <label htmlFor="senha" className="text-[0.85rem] font-extrabold text-dark">
                    Nova senha
                  </label>
                  {senhasPreenchidas && (
                    <span className={senhasIguais ? "text-[0.76rem] font-bold text-green" : "text-[0.76rem] font-bold text-red"}>
                      {senhasIguais ? "as senhas são iguais" : "as senhas são diferentes"}
                    </span>
                  )}
                </div>
                <input
                  id="senha"
                  type="password"
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  className="h-12 w-full rounded-lg border border-line bg-white px-4 font-body text-base text-dark outline-none focus:border-orange"
                />
              </div>
              <div className="mb-5">
                <label htmlFor="confSenha" className="mb-1.5 block text-[0.85rem] font-extrabold text-dark">
                  Confirmar nova senha
                </label>
                <input
                  id="confSenha"
                  type="password"
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={confSenha}
                  onChange={(e) => setConfSenha(e.target.value)}
                  className="h-12 w-full rounded-lg border border-line bg-white px-4 font-body text-base text-dark outline-none focus:border-orange"
                />
              </div>
              {erro && <p className="mt-1.5 text-[0.78rem] text-red">{erro}</p>}
              <button
                type="submit"
                disabled={enviando}
                className="mt-6 h-12 w-full rounded-lg bg-orange font-body text-[1rem] font-extrabold text-white active:bg-orange-deep disabled:opacity-70"
              >
                {enviando ? "Salvando..." : "Salvar nova senha"}
              </button>
            </form>
          )}
      </div>
    </AuthShell>
  );
}

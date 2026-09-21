"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { BackendNotice } from "@/components/auth/BackendNotice";
import { LojaFechadaAviso } from "@/components/ui/LojaFechadaAviso";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

export function LoginClient({
  lojaAberta,
  lojaSlugPadrao,
}: {
  lojaAberta: boolean;
  lojaSlugPadrao: string | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  // só aceita caminho interno (começa com "/") — evita redirecionar pra fora
  // do site com um ?next= forjado.
  const proximo = searchParams.get("next");
  const destinoAposLogin = proximo?.startsWith("/") ? proximo : lojaSlugPadrao ? `/l/${lojaSlugPadrao}/cardapio` : "/";
  const [identificador, setIdentificador] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [mostrarLogin, setMostrarLogin] = useState(lojaAberta);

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
    <PhoneShell studio="escuro">
      <div className="relative min-h-dvh overflow-hidden bg-hero sm:min-h-[800px]">
        <div className="absolute inset-x-0 top-8 px-7 text-center">
          <Image
            src="/marca/vila-mackenzie.png"
            alt="Vila Mackenzie — Cidade Jaguaré"
            width={150}
            height={76}
            className="mx-auto"
            priority
          />
          <h1 className="font-rustic mt-7 leading-[0.85] text-white drop-shadow-[0_4px_16px_rgba(0,0,0,.3)]">
            <span className="block text-[1.35rem] tracking-[0.08em]">TRAILER</span>
            <span className="my-0.5 block font-display text-[0.7rem] font-semibold tracking-[0.3em] text-white/85">
              DO
            </span>
            <span className="block text-[2.7rem] text-[#F7C948]">ERIVAN</span>
          </h1>
        </div>

        <div className="absolute inset-x-0 bottom-0 rounded-t-[26px] bg-white px-6.5 pt-8 pb-[calc(28px+env(safe-area-inset-bottom))] shadow-[0_-20px_40px_rgba(0,0,0,.18)]">
          {!mostrarLogin ? (
            <LojaFechadaAviso>
              <button
                type="button"
                onClick={() => setMostrarLogin(true)}
                className="mt-5 text-[0.8rem] font-bold text-ink-soft underline"
              >
                Sou administrador
              </button>
            </LojaFechadaAviso>
          ) : (
            <>
              <form onSubmit={handleSubmit} noValidate>
                <BackendNotice />
                <div className="mb-5">
                  <label htmlFor="ident" className="mb-1.5 block text-[0.82rem] font-bold text-dark">
                    E-mail ou Celular
                  </label>
                  <input
                    id="ident"
                    type="text"
                    autoComplete="username"
                    placeholder="seu@email.com ou (11) 99999-9999"
                    value={identificador}
                    onChange={(e) => setIdentificador(e.target.value)}
                    className="w-full border-0 border-b-[1.5px] border-line bg-transparent px-0.5 py-2 font-body text-base text-dark outline-none focus:border-orange"
                  />
                </div>
                <div className="mb-5">
                  <label htmlFor="senha" className="mb-1.5 block text-[0.82rem] font-bold text-dark">
                    Senha
                  </label>
                  <input
                    id="senha"
                    type="password"
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    className="w-full border-0 border-b-[1.5px] border-line bg-transparent px-0.5 py-2 font-body text-base text-dark outline-none focus:border-orange"
                  />
                </div>
                {erro && <p className="mt-1.5 text-[0.78rem] text-red">{erro}</p>}
                <button
                  type="submit"
                  disabled={enviando}
                  className="mt-5.5 w-full rounded-full bg-orange py-4 font-body text-[1.05rem] font-extrabold text-white shadow-[0_10px_22px_rgba(242,129,30,.35)] active:bg-orange-deep disabled:opacity-70"
                >
                  {enviando ? "Entrando..." : "Entrar"}
                </button>
              </form>
              <div className="mt-5.5 flex flex-col items-center gap-3 text-center">
                <Link href="/esqueci-senha" className="text-[0.86rem] font-bold text-dark underline">
                  Esqueceu a senha?
                </Link>
                <Link
                  href={
                    proximo
                      ? `/cadastro?next=${encodeURIComponent(proximo)}`
                      : lojaSlugPadrao
                        ? `/cadastro?loja=${lojaSlugPadrao}`
                        : "/cadastro"
                  }
                  className="text-[0.86rem] font-bold text-dark underline"
                >
                  Primeiro acesso
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </PhoneShell>
  );
}

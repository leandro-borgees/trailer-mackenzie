"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { BackendNotice } from "@/components/auth/BackendNotice";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

export default function Login() {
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
      router.push("/cardapio");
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

      router.push("/cardapio");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <PhoneShell studio="escuro">
      <div className="flex min-h-dvh flex-col justify-end overflow-hidden bg-hero sm:min-h-[800px]">
        <div className="px-7 pt-10 text-center">
          <Image
            src="/marca/vila-mackenzie.jpg"
            alt="Vila Mackenzie — Cidade Jaguaré"
            width={124}
            height={63}
            className="mx-auto rounded-md shadow-[0_4px_12px_rgba(0,0,0,.35)]"
            priority
          />
          <h1 className="font-rustic mt-4 leading-[0.85] text-white drop-shadow-[0_4px_16px_rgba(0,0,0,.3)]">
            <span className="block text-[1.35rem] tracking-[0.08em]">TRAILER</span>
            <span className="my-0.5 block font-display text-[0.7rem] font-semibold tracking-[0.3em] text-white/85">
              DO
            </span>
            <span className="block text-[2.7rem] text-[#F7C948]">ERIVAN</span>
          </h1>
          <p className="mt-2 inline-block rounded-md bg-grad-bottom px-3 py-1 font-display text-[0.8rem] font-bold text-white shadow-[0_4px_12px_rgba(0,0,0,.25)]">
            Sabor de verdade!
          </p>
        </div>

        <div className="mt-8 rounded-t-[26px] bg-white px-6.5 pt-8 pb-[calc(28px+env(safe-area-inset-bottom))]">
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
            <Link href="/cadastro" className="text-[0.86rem] font-bold text-dark underline">
              Primeiro acesso
            </Link>
          </div>
        </div>
      </div>
    </PhoneShell>
  );
}

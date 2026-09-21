"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { TopBackButton } from "@/components/ui/TopBackButton";
import { BackendNotice } from "@/components/auth/BackendNotice";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { emailValido, celularValido, formatarCelular } from "@/lib/validacao";
import { cn } from "@/lib/cn";

export default function Cadastro() {
  // useSearchParams exige um limite de Suspense pra não travar a
  // pré-renderização estática desta página (ela não busca nada no servidor).
  return (
    <Suspense fallback={null}>
      <CadastroForm />
    </Suspense>
  );
}

function CadastroForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const proximo = searchParams.get("next");
  const lojaSlug = searchParams.get("loja");
  const destinoAposCadastro = proximo?.startsWith("/") ? proximo : lojaSlug ? `/l/${lojaSlug}/cardapio` : "/";
  const [nome, setNome] = useState("");
  const [sobrenome, setSobrenome] = useState("");
  const [email, setEmail] = useState("");
  const [celular, setCelular] = useState("");
  const [senha, setSenha] = useState("");
  const [confSenha, setConfSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const senhasPreenchidas = confSenha.length > 0;
  const senhasIguais = senha === confSenha && senha.length > 0;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (!nome.trim() || !sobrenome.trim() || !email.trim() || !celular.trim()) {
      setErro("Preencha todos os campos.");
      return;
    }
    if (!emailValido(email)) {
      setErro("Digite um e-mail válido.");
      return;
    }
    if (!celularValido(celular)) {
      setErro("Digite um celular válido, com DDD.");
      return;
    }
    if (senha.length < 6) {
      setErro("A senha precisa ter pelo menos 6 caracteres.");
      return;
    }
    if (!senhasIguais) {
      setErro("As senhas não são iguais.");
      return;
    }
    setErro(null);

    if (!isSupabaseConfigured) {
      router.push(destinoAposCadastro);
      return;
    }

    setEnviando(true);
    try {
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      const { error } = await supabase.auth.signUp({
        email: email.trim(),
        password: senha,
        options: {
          data: { nome: nome.trim(), sobrenome: sobrenome.trim(), celular: celular.trim() },
        },
      });
      if (error) {
        setErro(error.message);
        return;
      }
      router.push(destinoAposCadastro);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <PhoneShell studio="escuro">
      <div className="flex min-h-dvh flex-col justify-end overflow-hidden bg-hero pt-14 sm:min-h-[800px]">
        <div className="absolute top-4 left-4 z-10">
          <TopBackButton href={lojaSlug ? `/login?loja=${lojaSlug}` : "/login"} />
        </div>

        <div className="mx-4.5 my-auto mb-10 rounded-[26px] bg-white px-6.5 pt-8 pb-[calc(30px+env(safe-area-inset-bottom))] shadow-[0_20px_50px_rgba(0,0,0,.28)]">
          <form onSubmit={handleSubmit} noValidate>
            <BackendNotice />
            <Campo label="Nome" id="nome" value={nome} onChange={setNome} placeholder="José Maria" autoComplete="given-name" />
            <Campo
              label="Sobrenome"
              id="sobrenome"
              value={sobrenome}
              onChange={setSobrenome}
              placeholder="dos Santos"
              autoComplete="family-name"
            />
            <Campo
              label="Email"
              id="email"
              type="email"
              value={email}
              onChange={setEmail}
              placeholder="josemaria@gmail.com"
              autoComplete="email"
            />
            <Campo
              label="Celular"
              id="celular"
              type="tel"
              value={celular}
              onChange={(v) => setCelular(formatarCelular(v))}
              placeholder="(11) 99999-9999"
              autoComplete="tel"
            />

            <div className="mb-5">
              <div className="mb-1.5 flex items-baseline justify-between">
                <label htmlFor="senha" className="text-[0.85rem] font-extrabold text-dark">
                  Criar senha
                </label>
                <MatchMsg mostrar={senhasPreenchidas} igual={senhasIguais} />
              </div>
              <input
                id="senha"
                type="password"
                autoComplete="new-password"
                placeholder="••••••••"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                className="w-full border-0 border-b-[1.5px] border-line bg-transparent px-0.5 py-2 font-body text-[0.98rem] text-dark outline-none focus:border-orange"
              />
            </div>
            <div className="mb-5">
              <div className="mb-1.5 flex items-baseline justify-between">
                <label htmlFor="confSenha" className="text-[0.85rem] font-extrabold text-dark">
                  Confirmar senha
                </label>
                <MatchMsg mostrar={senhasPreenchidas} igual={senhasIguais} />
              </div>
              <input
                id="confSenha"
                type="password"
                autoComplete="new-password"
                placeholder="••••••••"
                value={confSenha}
                onChange={(e) => setConfSenha(e.target.value)}
                className="w-full border-0 border-b-[1.5px] border-line bg-transparent px-0.5 py-2 font-body text-[0.98rem] text-dark outline-none focus:border-orange"
              />
            </div>

            {erro && <p className="mt-2.5 text-center text-[0.78rem] text-red">{erro}</p>}

            <button
              type="submit"
              disabled={enviando}
              className="mt-5.5 w-full rounded-full bg-orange py-4 font-body text-[1.05rem] font-extrabold text-white shadow-[0_10px_22px_rgba(242,129,30,.35)] active:bg-orange-deep disabled:opacity-70"
            >
              {enviando ? "Cadastrando..." : "Cadastrar"}
            </button>
          </form>
        </div>
      </div>
    </PhoneShell>
  );
}

function MatchMsg({ mostrar, igual }: { mostrar: boolean; igual: boolean }) {
  return (
    <span
      className={cn(
        "text-[0.76rem] font-bold transition-opacity",
        mostrar ? "opacity-100" : "opacity-0",
        igual ? "text-green" : "text-red",
      )}
    >
      {igual ? "as senhas são iguais" : "as senhas são diferentes"}
    </span>
  );
}

function Campo({
  label,
  id,
  value,
  onChange,
  placeholder,
  autoComplete,
  type = "text",
}: {
  label: string;
  id: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  autoComplete: string;
  type?: string;
}) {
  return (
    <div className="mb-5">
      <label htmlFor={id} className="mb-1.5 block text-[0.85rem] font-extrabold text-dark">
        {label}
      </label>
      <input
        id={id}
        type={type}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full border-0 border-b-[1.5px] border-line bg-transparent px-0.5 py-2 font-body text-[0.98rem] text-dark outline-none focus:border-orange"
      />
    </div>
  );
}

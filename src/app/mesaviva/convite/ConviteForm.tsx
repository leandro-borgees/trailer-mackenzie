"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AuthShell } from "@/components/ui/AuthShell";
import { formatarCelular } from "@/lib/validacao";

const campo = "h-12 w-full rounded-lg border border-line bg-white px-4 font-body text-base text-dark outline-none focus:border-orange";

async function chamar(corpo: Record<string, unknown>) {
  const r = await fetch("/api/convite", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
  });
  return { ok: r.ok, json: await r.json().catch(() => ({})) };
}

export function ConviteForm() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [convite, setConvite] = useState<{ loja: string; email: string } | null>(null);
  const [invalido, setInvalido] = useState<string | null>(null);
  const [temConta, setTemConta] = useState(false);
  const [f, setF] = useState({ nome: "", sobrenome: "", celular: "", senha: "" });
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    let ativo = true;
    const t = window.location.hash.slice(1);
    chamar({ acao: "ver", token: t })
      .then(({ ok, json }) => {
        if (!ativo) return;
        setToken(t);
        if (ok) setConvite(json as { loja: string; email: string });
        else setInvalido(json.error ?? "Convite inválido.");
      })
      .catch(() => ativo && setInvalido("Sem conexão. Recarregue a página."));
    return () => {
      ativo = false;
    };
  }, []);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!convite) return;
    setErro(null);
    setEnviando(true);
    try {
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      const entrar = () => supabase.auth.signInWithPassword({ email: convite.email, password: f.senha });

      if (temConta) {
        const { error } = await entrar();
        if (error) return setErro("Senha incorreta.");
      }
      const { ok, json } = await chamar(temConta ? { acao: "vincular", token } : { acao: "criar", token, ...f });
      if (!ok) {
        if (json.jaTemConta) setTemConta(true);
        return setErro(json.jaTemConta ? "Esse e-mail já tem conta. Digite a sua senha pra continuar." : json.error);
      }
      if (!temConta) {
        const { error } = await entrar();
        if (error) return router.push("/mesaviva/entrar");
      }
      router.push(`/l/${json.slug}/gestao`);
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  const input = (chave: keyof typeof f, rotulo: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="mb-4 block text-[0.85rem] font-extrabold text-dark">
      <span className="mb-1.5 block">{rotulo}</span>
      <input
        className={campo}
        value={f[chave]}
        onChange={(e) => setF({ ...f, [chave]: chave === "celular" ? formatarCelular(e.target.value) : e.target.value })}
        {...props}
      />
    </label>
  );

  return (
    <AuthShell>
      {invalido ? (
        <>
          <h1 className="font-display text-2xl font-bold text-dark">Convite inválido</h1>
          <p className="mt-2 text-[0.9rem] text-ink-soft">{invalido}</p>
        </>
      ) : !convite ? (
        <p className="py-4 text-center text-sm text-ink-soft">Verificando o convite...</p>
      ) : (
        <form onSubmit={enviar} noValidate>
          <h1 className="font-display text-2xl font-bold text-dark">{convite.loja}</h1>
          <p className="mb-6 mt-1 text-[0.9rem] text-ink-soft">
            {temConta ? "Entre pra assumir o painel dessa loja." : "Crie seu acesso ao painel da loja."}
            <br />
            E-mail: <strong className="break-all">{convite.email}</strong>
          </p>
          {!temConta && (
            <>
              {input("nome", "Nome", { autoComplete: "given-name" })}
              {input("sobrenome", "Sobrenome", { autoComplete: "family-name" })}
              {input("celular", "Celular com DDD", { type: "tel", autoComplete: "tel" })}
            </>
          )}
          {input("senha", temConta ? "Sua senha" : "Crie uma senha", {
            type: "password",
            autoComplete: temConta ? "current-password" : "new-password",
          })}
          {erro && <p className="text-[0.8rem] text-red">{erro}</p>}
          <button
            type="submit"
            disabled={enviando}
            className="mt-4 h-12 w-full rounded-lg bg-orange font-body text-[1rem] font-extrabold text-white disabled:opacity-70"
          >
            {enviando ? "Aguarde..." : temConta ? "Entrar e assumir a loja" : "Criar acesso"}
          </button>
          <button
            type="button"
            onClick={() => {
              setTemConta(!temConta);
              setErro(null);
            }}
            className="mt-3 w-full text-center text-[0.82rem] font-bold text-ink-soft underline"
          >
            {temConta ? "Não tenho conta" : "Já tenho conta"}
          </button>
        </form>
      )}
    </AuthShell>
  );
}

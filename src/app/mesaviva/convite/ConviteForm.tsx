"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AuthShell, tituloConta } from "@/components/ui/AuthShell";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { cn } from "@/lib/cn";
import { formatarCelular } from "@/lib/validacao";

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

  const input = (chave: keyof typeof f, rotulo: string, props: React.InputHTMLAttributes<HTMLInputElement>, className?: string) => (
    <label className={cn("block text-sm font-bold", className)}>
      <span className="mb-2 block">{rotulo}</span>
      <Input
        className="h-12 rounded-lg text-base sm:text-base"
        value={f[chave]}
        onChange={(e) => setF({ ...f, [chave]: chave === "celular" ? formatarCelular(e.target.value) : e.target.value })}
        {...props}
      />
    </label>
  );

  return (
    <AuthShell nav>
      {invalido ? (
        <div role="alert">
          <h1 className={tituloConta}>Convite inválido</h1>
          <p className="mt-3 rounded-xl bg-sit-erro-suave p-4 text-sm font-semibold text-sit-erro">{invalido}</p>
        </div>
      ) : !convite ? (
        <p role="status" className="py-4 text-center text-sm text-admin-muted-foreground">Verificando o convite...</p>
      ) : (
        <form onSubmit={enviar} noValidate>
          <h1 className={tituloConta}>Aceite seu convite</h1>
          <p className="mt-2 text-admin-muted-foreground">{temConta ? "Entre pra assumir o painel dessa loja." : "Crie seu acesso ao painel da loja."}</p>
          <p className="mt-4 text-lg font-extrabold break-words">{convite.loja}</p>
          <p className="mt-2 mb-6 rounded-xl bg-admin-muted px-4 py-3 text-sm">
            E-mail: <strong className="break-all">{convite.email}</strong>
          </p>
          <div className="grid grid-cols-2 gap-4">
            {!temConta && (
              <>
                {input("nome", "Nome", { autoComplete: "given-name" })}
                {input("sobrenome", "Sobrenome", { autoComplete: "family-name" })}
                {input("celular", "Celular com DDD", { type: "tel", autoComplete: "tel" }, "col-span-2")}
              </>
            )}
            {input(
              "senha",
              temConta ? "Sua senha" : "Crie uma senha",
              { type: "password", autoComplete: temConta ? "current-password" : "new-password" },
              "col-span-2",
            )}
          </div>
          {erro && <p role="alert" className="mt-3 text-sm font-semibold text-sit-erro">{erro}</p>}
          <Button type="submit" disabled={enviando} className="mt-6 h-12 w-full rounded-lg text-base">
            {enviando ? "Aguarde..." : temConta ? "Entrar e assumir a loja" : "Criar acesso"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setTemConta(!temConta);
              setErro(null);
            }}
            className="mt-2 h-11 w-full underline"
          >
            {temConta ? "Não tenho conta" : "Já tenho conta"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}

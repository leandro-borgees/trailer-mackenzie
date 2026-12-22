"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AuthShell } from "@/components/ui/AuthShell";
import { BackendNotice } from "@/components/auth/BackendNotice";
import { PasswordInput } from "@/components/marketing/PasswordInput";
import { Button } from "@/components/ui/shadcn/button";
import { Label } from "@/components/ui/shadcn/label";
import { cn } from "@/lib/cn";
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
      <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Nova senha</h1>
      <p className="mt-2 mb-6 text-admin-muted-foreground">Escolha uma senha nova para a sua conta.</p>

      {status === "verificando" && (
        <p role="status" className="py-4 text-center text-sm text-admin-muted-foreground">Verificando o link...</p>
      )}

      {status === "invalido" && (
        <div>
          <div role="alert" className="rounded-xl bg-sit-erro-suave p-4 text-sit-erro">
            <h2 className="font-extrabold">Link inválido ou expirado</h2>
            <p className="mt-1 text-sm">Esse link de redefinição não é mais válido. Peça um novo.</p>
          </div>
          <Button asChild className="mt-5 h-12 w-full rounded-lg text-base">
            <Link href="/esqueci-senha" className="no-underline">Pedir novo link</Link>
          </Button>
        </div>
      )}

      {status === "valido" && (
        <form onSubmit={handleSubmit} noValidate>
          <BackendNotice />
          <div className="space-y-5">
            <div>
              <Label htmlFor="senha" className="text-sm font-bold">Nova senha</Label>
              <PasswordInput id="senha" placeholder="••••••••" autoComplete="new-password" value={senha} onChange={setSenha} />
            </div>
            <div>
              <Label htmlFor="confSenha" className="text-sm font-bold">Confirmar nova senha</Label>
              <PasswordInput id="confSenha" placeholder="••••••••" autoComplete="new-password" value={confSenha} onChange={setConfSenha} />
              <p aria-live="polite" className={cn("mt-1.5 min-h-5 text-sm font-semibold", senhasIguais ? "text-sit-pronto" : "text-sit-erro")}>
                {senhasPreenchidas && (senhasIguais ? "as senhas são iguais" : "as senhas são diferentes")}
              </p>
            </div>
          </div>
          {erro && <p role="alert" className="mt-2 text-sm font-semibold text-sit-erro">{erro}</p>}
          <Button type="submit" disabled={enviando} className="mt-4 h-12 w-full rounded-lg text-base">
            {enviando ? "Salvando..." : "Salvar nova senha"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}

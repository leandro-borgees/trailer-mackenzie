"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Eye, EyeOff } from "lucide-react";
import { SiteHeader } from "@/components/marketing/SiteHeader";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

const beneficios = [
  "Cardápio com a identidade da sua loja",
  "Pagamento e retirada em um só fluxo",
  "Sem comissão sobre cada pedido",
];

/** Login do comerciante: mesma autenticação do app (e-mail OU celular + senha),
 * mas depois de entrar leva direto pro painel da loja dele. */
export function EntrarClient() {
  const router = useRouter();
  const [identificador, setIdentificador] = useState("");
  const [senha, setSenha] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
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
      setErro("Login indisponível neste ambiente.");
      return;
    }

    setEnviando(true);
    try {
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();

      const { data: email, error: erroResolucao } = await supabase.rpc("buscar_email_login", {
        p_identificador: identificador.trim(),
      });
      if (erroResolucao || !email) {
        setErro("Não encontramos uma conta com esse e-mail/celular.");
        return;
      }

      const { data: sessao, error: erroLogin } = await supabase.auth.signInWithPassword({ email, password: senha });
      if (erroLogin || !sessao.user) {
        setErro("E-mail/celular ou senha incorretos.");
        return;
      }

      const usuarioId = sessao.user.id;
      const [{ data: perfil }, { data: vinculos }] = await Promise.all([
        supabase.from("perfis").select("is_super_admin").eq("id", usuarioId).maybeSingle(),
        supabase.from("loja_admins").select("lojas(slug)").eq("perfil_id", usuarioId),
      ]);

      const slugs = (vinculos ?? [])
        .map((v) => (v.lojas as unknown as { slug: string } | null)?.slug)
        .filter((s): s is string => Boolean(s));

      if (slugs.length > 0) {
        router.push(`/l/${slugs[0]}/gestao`);
      } else if (perfil?.is_super_admin) {
        router.push("/super-admin");
      } else {
        await supabase.auth.signOut();
        setErro("Essa conta não administra nenhuma loja. Se você é cliente, use o link do cardápio do restaurante.");
      }
    } finally {
      setEnviando(false);
    }
  }

  const campo =
    "mt-2 h-12 w-full rounded-lg border border-line bg-card px-4 font-body text-[1rem] text-dark placeholder:text-ink-soft focus:border-orange focus:outline-none";

  return (
    <div>
      <SiteHeader />
      <div className="grid min-h-dvh pt-20 lg:grid-cols-[.9fr_1.1fr]">
        <main className="flex items-center justify-center px-5 py-14 sm:px-8">
          <div className="w-full max-w-lg">
            <p className="text-[0.72rem] font-extrabold tracking-wide text-orange uppercase">MesaViva para negócios</p>
            <h1 className="mt-3 font-display text-[2.6rem] leading-[1.05] font-bold sm:text-[3.2rem]">
              Bem-vindo de volta.
            </h1>
            <p className="mt-4 max-w-md leading-7 text-ink-soft">
              Entre para acompanhar seus pedidos e cuidar da sua operação.
            </p>

            <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
              <label className="block text-[0.9rem] font-bold">
                E-mail ou celular
                <input
                  type="text"
                  autoComplete="username"
                  placeholder="voce@restaurante.com.br"
                  value={identificador}
                  onChange={(e) => setIdentificador(e.target.value)}
                  className={campo}
                />
              </label>
              <label className="block text-[0.9rem] font-bold">
                Senha
                <div className="relative">
                  <input
                    type={mostrarSenha ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Sua senha"
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    className={`${campo} pr-12`}
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarSenha((v) => !v)}
                    aria-label={mostrarSenha ? "Ocultar senha" : "Mostrar senha"}
                    className="absolute top-2 right-1 flex h-10 w-10 items-center justify-center text-ink-soft"
                  >
                    {mostrarSenha ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </label>
              <div className="flex justify-end">
                <Link href="/esqueci-senha" className="flex min-h-11 items-center text-[0.9rem] font-bold text-orange no-underline">
                  Esqueci minha senha
                </Link>
              </div>
              {erro && <p className="text-[0.85rem] text-red">{erro}</p>}
              <button
                type="submit"
                disabled={enviando}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-orange text-[1rem] font-bold text-white active:bg-orange-deep disabled:opacity-70"
              >
                {enviando ? "Entrando..." : "Entrar"} {!enviando && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            <p className="mt-7 text-center text-[0.9rem] text-ink-soft">
              Ainda não usa a MesaViva?{" "}
              <Link href="/mesaviva/assinar" className="font-bold text-orange no-underline">
                Assinar agora
              </Link>
            </p>
          </div>
        </main>

        <aside className="relative hidden overflow-hidden bg-dark lg:block">
          <div className="absolute inset-0 bg-linear-to-br from-orange to-dark opacity-70" />
          <div className="relative flex h-full items-end p-16 text-white">
            <div className="max-w-lg">
              <p className="font-display text-[2.4rem] leading-tight font-bold">Venda pelo seu próprio canal.</p>
              <div className="mt-7 space-y-3 text-[0.9rem] text-white/85">
                {beneficios.map((item) => (
                  <p key={item} className="flex items-center gap-3">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-green">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    {item}
                  </p>
                ))}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

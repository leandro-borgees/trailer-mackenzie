"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LojaShell } from "@/components/ui/LojaShell";
import { TopBackButton } from "@/components/ui/TopBackButton";
import { BottomNav } from "@/components/ui/BottomNav";
import { IconChart } from "@/components/icons";
import { Toggle } from "@/components/ui/Toggle";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { ativarNotificacoesCardapio, desativarNotificacoesCardapio } from "@/lib/push/push-client";
import { useLoja } from "@/lib/loja/loja-context";
import type { Perfil } from "@/lib/types";

export function PerfilClient({
  perfil,
  email,
  isAdminDaLoja,
  lojaId,
}: {
  perfil: Perfil;
  email: string;
  isAdminDaLoja: boolean;
  lojaId: string;
}) {
  const router = useRouter();
  const { href, loja } = useLoja();
  const [notificacoes, setNotificacoes] = useState(perfil.notificacoes_cardapio);
  const [erroNotificacoes, setErroNotificacoes] = useState<string | null>(null);

  async function alternarNotificacoes() {
    const novoValor = !notificacoes;
    setErroNotificacoes(null);

    if (!isSupabaseConfigured) {
      setNotificacoes(novoValor);
      return;
    }

    if (novoValor) {
      try {
        await ativarNotificacoesCardapio(lojaId);
      } catch (e) {
        setErroNotificacoes(e instanceof Error ? e.message : "Não deu pra ativar as notificações.");
        return;
      }
    } else {
      await desativarNotificacoesCardapio().catch((e) => console.error(e));
    }

    setNotificacoes(novoValor);
    const { createClient } = await import("@/lib/supabase/client");
    const supabase = createClient();
    await supabase.rpc("atualizar_preferencia_notificacao", { p_notificacoes: novoValor });
  }

  async function sair() {
    if (isSupabaseConfigured) {
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      await supabase.auth.signOut();
    }
    router.push(`/login?loja=${loja.slug}`);
  }

  return (
    <LojaShell>
      <div className="mx-auto max-w-[720px] pb-24 lg:pt-6">
        <header className="relative overflow-hidden lg:mx-5 lg:rounded-2xl bg-dark px-5 pt-4 pb-8 text-white">
          <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-orange to-grad-bottom" />
          <TopBackButton href={href("/cardapio")} variant="inline" />
          <p className="mt-5 text-[0.72rem] font-extrabold tracking-wide text-orange uppercase">
            Sua conta em {loja.nome}
          </p>
          <div className="mt-4 flex items-center gap-4">
            <span className="flex h-16 w-16 flex-none items-center justify-center rounded-full bg-orange font-display text-[1.35rem] font-bold text-white">
              {`${perfil.nome[0] ?? ""}${perfil.sobrenome?.[0] ?? ""}`.toUpperCase()}
            </span>
            <div className="min-w-0">
              <h1 className="truncate font-display text-[1.75rem] leading-tight font-bold">
                {perfil.nome} {perfil.sobrenome}
              </h1>
              <p className="mt-0.5 truncate text-[0.85rem] text-white/65">{email}</p>
            </div>
          </div>
        </header>

        <SecaoLabel>Minha conta</SecaoLabel>
        <div className="mx-5 overflow-hidden rounded-xl border border-line bg-card">
          <Linha label="Nome completo" valor={`${perfil.nome} ${perfil.sobrenome}`} />
          <Linha label="E-mail" valor={email} />
          <Linha label="Celular" valor={perfil.celular} borda={false} />
        </div>

        <SecaoLabel>Preferências</SecaoLabel>
        <div className="mx-5 flex items-center justify-between rounded-xl border border-line bg-card px-4.5 py-4">
          <div>
            <strong className="block text-[0.92rem]">Novidades do cardápio</strong>
            <span className="mt-0.5 block text-[0.78rem] text-ink-soft">
              Avisar quando tiver item novo
            </span>
          </div>
          <Toggle on={notificacoes} onToggle={alternarNotificacoes} label="Ativar/desativar novidades" />
        </div>
        {erroNotificacoes && (
          <p className="mx-5 mt-2 text-[0.78rem] text-red">{erroNotificacoes}</p>
        )}

        {isAdminDaLoja && (
          <>
            <SecaoLabel>Gestão</SecaoLabel>
            <Link
              href={href("/gestao")}
              className="mx-5 flex items-center justify-center gap-2 h-14 rounded-xl bg-dark text-center text-[0.95rem] font-extrabold text-white no-underline"
            >
              <IconChart className="h-[18px] w-[18px]" />
              Acessar gestão
            </Link>
          </>
        )}

        <SecaoLabel>Conta</SecaoLabel>
        <button
          type="button"
          onClick={sair}
          className="mx-5 block w-[calc(100%-2.5rem)] h-14 rounded-xl border border-line bg-card text-center text-[0.95rem] font-extrabold text-red"
        >
          Sair
        </button>
      </div>
      <BottomNav />
    </LojaShell>
  );
}

function SecaoLabel({ children }: { children: ReactNode }) {
  return (
    <span className="mx-5 mt-6 mb-2.5 block text-[0.76rem] font-bold tracking-wide text-ink-soft uppercase">
      {children}
    </span>
  );
}

function Linha({ label, valor, borda = true }: { label: string; valor: string; borda?: boolean }) {
  return (
    <div
      className={`flex items-center justify-between px-4.5 py-4 ${borda ? "border-b border-line" : ""}`}
    >
      <span className="text-[0.82rem] text-ink-soft">{label}</span>
      <span className="text-[0.94rem] font-bold">{valor}</span>
    </div>
  );
}

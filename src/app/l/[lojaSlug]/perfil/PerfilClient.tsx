"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { TopBackButton } from "@/components/ui/TopBackButton";
import { BottomNav } from "@/components/ui/BottomNav";
import { IconUser, IconChart } from "@/components/icons";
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
    <PhoneShell>
      <div className="pb-24">
        <div className="px-5 pt-4.5 pb-1">
          <TopBackButton href={href("/cardapio")} variant="inline" />
        </div>

        <div className="px-5 pt-3.5 pb-7 text-center">
          <div className="mx-auto mb-3.5 flex h-21 w-21 items-center justify-center rounded-full bg-linear-to-br from-[#F2A24A] to-orange-deep text-white shadow-[0_10px_24px_-6px_rgba(217,105,14,.55)]">
            <IconUser className="h-9 w-9" />
          </div>
          <h1 className="font-display text-xl font-bold">
            {perfil.nome} {perfil.sobrenome}
          </h1>
          <p className="mt-1 text-[0.86rem] text-ink-soft">{email}</p>
        </div>

        <SecaoLabel>Minha conta</SecaoLabel>
        <div className="cartao-suave mx-5 overflow-hidden rounded-2xl">
          <Linha label="Nome completo" valor={`${perfil.nome} ${perfil.sobrenome}`} />
          <Linha label="E-mail" valor={email} />
          <Linha label="Celular" valor={perfil.celular} borda={false} />
        </div>

        <SecaoLabel>Preferências</SecaoLabel>
        <div className="cartao-suave mx-5 flex items-center justify-between rounded-2xl px-4.5 py-4">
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
              className="mx-5 flex items-center justify-center gap-2 rounded-full bg-dark py-3.5 text-center text-[0.95rem] font-extrabold text-white no-underline shadow-[0_10px_22px_-6px_rgba(0,0,0,.35)]"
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
          className="mx-5 block w-[calc(100%-2.5rem)] rounded-full border border-line/70 py-3.5 text-center text-[0.95rem] font-extrabold text-red"
        >
          Sair
        </button>
      </div>
      <BottomNav />
    </PhoneShell>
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

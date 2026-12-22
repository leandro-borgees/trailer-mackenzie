"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LojaShell } from "@/components/ui/LojaShell";
import { Topo } from "@/components/cliente/Topo";
import { botaoSecundario, cartao } from "@/components/cliente/botoes";
import { BottomNav } from "@/components/ui/BottomNav";
import { IconChart } from "@/components/icons";
import { Toggle } from "@/components/ui/Toggle";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { ativarNotificacoesCardapio, desativarNotificacoesCardapio } from "@/lib/push/push-client";
import { cn } from "@/lib/cn";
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
      <div className="mx-auto max-w-[720px] pb-24 lg:pb-10">
        <Topo titulo="Perfil" voltar={href("/cardapio")} />

        <div className="px-4 lg:px-6">
          <div className="flex items-center gap-3.5">
            <span className="flex h-14 w-14 flex-none items-center justify-center rounded-full bg-grafite font-display text-[1.1rem] text-white">
              {`${perfil.nome[0] ?? ""}${perfil.sobrenome?.[0] ?? ""}`.toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="truncate font-display text-[1.3rem] leading-tight">
                {perfil.nome} {perfil.sobrenome}
              </p>
              <p className="truncate text-[0.85rem] text-ink-soft">Sua conta em {loja.nome}</p>
            </div>
          </div>

          <Secao titulo="Meus dados">
            <dl className={cn(cartao, "divide-y divide-line px-4")}>
              <Linha label="Nome completo" valor={`${perfil.nome} ${perfil.sobrenome}`} />
              <Linha label="E-mail" valor={email} />
              <Linha label="Celular" valor={perfil.celular} />
            </dl>
          </Secao>

          <Secao titulo="Avisos">
            <div className={cn(cartao, "flex items-center justify-between gap-3 p-4")}>
              <div>
                <strong className="block text-[0.92rem]">Novidades do cardápio</strong>
                <span className="mt-0.5 block text-[0.8rem] text-ink-soft">{notificacoes ? "Ligado" : "Desligado"}: avisar quando tiver item novo</span>
              </div>
              <Toggle on={notificacoes} onToggle={alternarNotificacoes} label="Ativar/desativar novidades" />
            </div>
            {erroNotificacoes && <p role="alert" className="mt-2 text-[0.8rem] text-sit-erro">{erroNotificacoes}</p>}
          </Secao>

          {isAdminDaLoja && (
            <Secao titulo="Gestão">
              <Link href={href("/gestao")} className={cn(botaoSecundario, "w-full")}>
                <IconChart className="h-[18px] w-[18px]" />
                Acessar gestão
              </Link>
            </Secao>
          )}

          <button type="button" onClick={sair} className="mx-auto mt-6 flex min-h-11 items-center px-6 text-[0.95rem] font-extrabold text-sit-erro">
            Sair
          </button>
        </div>
      </div>
      <BottomNav />
    </LojaShell>
  );
}

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="mb-2.5 font-display text-[1.1rem]">{titulo}</h2>
      {children}
    </section>
  );
}

function Linha({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 py-3.5">
      <dt className="text-[0.85rem] text-ink-soft">{label}</dt>
      <dd className="min-w-0 text-[0.94rem] font-bold break-all">{valor}</dd>
    </div>
  );
}

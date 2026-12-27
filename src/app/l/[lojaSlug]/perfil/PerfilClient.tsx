"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LojaShell } from "@/components/ui/LojaShell";
import { TituloPagina } from "../pedido/TituloPagina";
import { botaoSecundario, cartao } from "@/components/cliente/botoes";
import { IconChart } from "@/components/icons";
import { Toggle } from "@/components/ui/Toggle";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { ativarNotificacoesCardapio, desativarNotificacoesCardapio } from "@/lib/push/push-client";
import { cn } from "@/lib/cn";
import { removerAparelhoDoPainel } from "@/lib/push/push-painel";
import { useLoja } from "@/lib/loja/loja-context";
import { ConviteInstalar } from "@/components/app/ConviteInstalar";
import type { Perfil } from "@/lib/types";
import { CartaoFidelidade } from "@/components/cliente/CartaoFidelidade";
import type { Progresso } from "@/lib/fidelidade/progresso";
import { formatMoney } from "@/lib/format";

export function PerfilClient({
  perfil,
  email,
  convidado,
  isAdminDaLoja,
  lojaId,
  fidelidade,
  cashback = 0,
}: {
  perfil: Perfil;
  email: string;
  convidado?: boolean;
  isAdminDaLoja: boolean;
  lojaId: string;
  fidelidade?: Progresso | null;
  cashback?: number;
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
      await removerAparelhoDoPainel();
      await supabase.auth.signOut();
    }
    router.push(`/login?loja=${loja.slug}`);
  }

  const painel = cn(cartao, "min-w-0 p-4 shadow-(--mv-sombra) lg:p-5");

  return (
    <LojaShell>
      <div className="mx-auto max-w-[640px] pb-24 lg:max-w-[1120px] lg:pb-10">
        <TituloPagina titulo="Meu perfil" apoio={convidado ? `Você está pedindo sem conta em ${loja.nome}` : undefined} voltar={href("/cardapio")} />

        <div className="mv-cascata flex flex-col gap-3 px-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:px-6">
          {cashback > 0 && (
            <p className="flex items-center justify-between gap-3 rounded-mv border border-line bg-card px-4 py-3 font-extrabold lg:col-span-2">
              <span>Seu cashback</span>
              <span className="tabular-nums">{formatMoney(cashback)}</span>
            </p>
          )}
          {fidelidade && <CartaoFidelidade progresso={fidelidade} className="lg:col-span-2" />}
          <section className={painel}>
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="font-display text-[1.2rem]">Informações pessoais</h2>
              <span aria-hidden className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-grafite font-display text-[0.95rem] text-white">
                {`${perfil.nome[0] ?? ""}${perfil.sobrenome?.[0] ?? ""}`.toUpperCase()}
              </span>
            </div>
            <dl className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <Campo label="Nome" valor={perfil.nome} />
              <Campo label="Sobrenome" valor={perfil.sobrenome} />
              <Campo label="E-mail" valor={email} />
              <Campo label="Celular" valor={perfil.celular} />
            </dl>
          </section>

          <section className={painel}>
            <h2 className="font-display text-[1.2rem]">Preferências</h2>
            <div className="flex items-center justify-between gap-3 border-b border-line py-3.5">
              <div>
                <strong className="block text-[0.92rem]">Novidades do cardápio</strong>
                <span className="mt-0.5 block text-[0.8rem] text-ink-soft">{notificacoes ? "Ligado" : "Desligado"}: avisar quando tiver item novo</span>
              </div>
              <Toggle on={notificacoes} onToggle={alternarNotificacoes} label="Ativar/desativar novidades" />
            </div>
            {erroNotificacoes && <p role="alert" className="mt-2 text-[0.8rem] text-sit-erro">{erroNotificacoes}</p>}

            <ConviteInstalar chave={loja.slug} fixo className="mt-4" />

            <div className="mt-4 flex flex-wrap gap-2">
              {isAdminDaLoja && (
                <Link href={href("/gestao")} className={cn(botaoSecundario, "min-h-11")}>
                  <IconChart className="h-[18px] w-[18px]" />
                  Acessar gestão
                </Link>
              )}
              {convidado && (
                <p className="w-full text-[0.8rem] text-ink-soft">
                  Se sair ou criar uma conta, este aparelho deixa de mostrar os pedidos feitos sem conta.
                </p>
              )}
              {convidado && (
                <Link href={`/cadastro?next=${encodeURIComponent(href("/perfil"))}`} className={cn(botaoSecundario, "min-h-11")}>
                  Criar conta
                </Link>
              )}
              <button type="button" onClick={sair} className={cn(botaoSecundario, "min-h-11 text-sit-erro")}>
                Sair
              </button>
            </div>
          </section>
        </div>
      </div>
    </LojaShell>
  );
}

function Campo({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="min-w-0">
      <dt className="mb-1.5 text-[0.82rem] font-bold">{label}</dt>
      <dd className="flex min-h-11 items-center rounded-lg border border-line px-3 py-2 text-[0.92rem] break-all">{valor}</dd>
    </div>
  );
}

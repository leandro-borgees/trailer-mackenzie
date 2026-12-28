"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LojaShell } from "@/components/ui/LojaShell";
import { botaoSecundario, cartao } from "@/components/cliente/botoes";
import { IconBack, IconChart } from "@/components/icons";
import { Toggle } from "@/components/ui/Toggle";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { ativarNotificacoesCardapio, desativarNotificacoesCardapio } from "@/lib/push/push-client";
import { cn } from "@/lib/cn";
import { removerAparelhoDoPainel } from "@/lib/push/push-painel";
import { useLoja } from "@/lib/loja/loja-context";
import { ConviteInstalar } from "@/components/app/ConviteInstalar";
import type { Perfil } from "@/lib/types";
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
        <header className="flex items-center gap-3 px-4 pt-4 pb-4 lg:px-6 lg:pt-7 lg:pb-5">
          <Link href={href("/cardapio")} transitionTypes={["mv-tras"]} aria-label="Voltar" className="flex h-11 w-11 flex-none items-center justify-center rounded-full border border-line bg-card text-dark hover:bg-bege">
            <IconBack className="h-[18px] w-[18px]" />
          </Link>
          <span aria-hidden className="flex h-14 w-14 flex-none items-center justify-center rounded-full bg-mostarda font-display text-[1.3rem] text-navy">
            {(perfil.nome[0] ?? "").toUpperCase()}
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-[1.5rem] leading-tight break-words lg:text-[1.75rem]">{[perfil.nome, perfil.sobrenome].filter(Boolean).join(" ")}</h1>
            <p className="text-[0.85rem] text-ink-soft">{convidado ? `Pedindo sem conta em ${loja.nome}` : loja.nome}</p>
          </div>
        </header>

        <div className="mv-cascata flex flex-col gap-3 px-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:px-6">
          {(fidelidade || cashback > 0) && <CartaoVantagens progresso={fidelidade} cashback={cashback} />}
          <section className={painel}>
            <h2 className="font-display text-[1.2rem]">Meus dados</h2>
            <dl className="divide-y divide-line">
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

/** Fidelidade e cashback num cartão só; carimbos só quando cabem na linha. */
function CartaoVantagens({ progresso: p, cashback }: { progresso?: Progresso | null; cashback: number }) {
  const feitos = !p || p.faltam == null ? 0 : Math.max(0, p.pedidos - p.faltam);
  return (
    <section aria-label="Fidelidade e cashback" className="rounded-mv bg-(--mv-grafite) p-4 text-white shadow-(--mv-sombra) lg:col-span-2 lg:p-5">
      <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-mostarda">{p ? "Fidelidade" : "Cashback"}</p>
      {p && (
        <>
          <p className="mt-1 font-display text-[1.3rem] leading-tight">
            {p.faltam == null ? `${p.pedidos} pedidos em ${p.dias} dias valem ${formatMoney(p.valor)}` : `${feitos} de ${p.pedidos} pedidos`}
          </p>
          {p.pedidos <= 10 && (
            <div aria-hidden className="mt-3 flex flex-wrap gap-2">
              {Array.from({ length: p.pedidos }, (_, i) => (
                <span key={i} className={cn("size-4 rounded-full border-2 border-white", i < feitos && "bg-white")} />
              ))}
            </div>
          )}
          {p.faltam != null && (
            <p className="mt-3 text-[0.9rem]">
              {p.faltam === 1 ? "Falta 1 pedido" : `Faltam ${p.faltam} pedidos`} para ganhar <b className="text-mostarda">{formatMoney(p.valor)}</b>. Vale pedido pelo site concluído em {p.dias} dias.
            </p>
          )}
        </>
      )}
      {cashback > 0 && (
        <p className={cn("text-[0.95rem]", p ? "mt-2" : "mt-1")}>
          Cashback disponível: <b className="text-mostarda tabular-nums">{formatMoney(cashback)}</b>
        </p>
      )}
    </section>
  );
}

function Campo({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="min-w-0 py-3">
      <dt className="text-[0.92rem] font-extrabold">{label}</dt>
      <dd className="text-[0.85rem] break-all text-ink-soft">{valor}</dd>
    </div>
  );
}

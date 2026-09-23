"use client";

import { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { SiteHeader } from "@/components/marketing/SiteHeader";
import { formatarPrecoPlano, planos } from "@/lib/marketing/planos";
import { cn } from "@/lib/cn";

const etapas = ["Plano", "Pagamento", "Sua conta"];

/** Etapa 1 do fluxo de assinatura: escolha do plano. Pagamento e criação da
 * conta ainda não existem — o botão fica desativado até essas etapas serem
 * construídas (não cria nada no banco nem cobra ninguém). */
export function AssinarClient({ planoInicial }: { planoInicial: string | null }) {
  const [escolhido, setEscolhido] = useState<string | null>(
    planos.some((p) => p.id === planoInicial) ? planoInicial : (planos.find((p) => p.destaque)?.id ?? null),
  );
  const plano = planos.find((p) => p.id === escolhido) ?? null;

  return (
    <div>
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-5 pt-32 pb-24 sm:px-8">
        <ol className="mb-12 flex items-center gap-3 text-[0.82rem] font-bold">
          {etapas.map((nome, i) => (
            <li key={nome} className="flex items-center gap-3">
              <span
                className={cn(
                  "flex h-7 w-7 items-center justify-center rounded-full text-[0.75rem]",
                  i === 0 ? "bg-orange text-white" : "border border-line bg-card text-ink-soft",
                )}
              >
                {i + 1}
              </span>
              <span className={i === 0 ? "text-dark" : "text-ink-soft"}>{nome}</span>
              {i < etapas.length - 1 && <span className="h-px w-6 bg-line sm:w-12" />}
            </li>
          ))}
        </ol>

        <p className="text-[0.72rem] font-extrabold tracking-wide text-orange uppercase">Assinatura MesaViva</p>
        <h1 className="mt-3 font-display text-[2.6rem] leading-[1.05] font-bold sm:text-[3.2rem]">
          Escolha o seu plano.
        </h1>
        <p className="mt-4 max-w-xl leading-7 text-ink-soft">
          Sem comissão sobre os pedidos. Você pode trocar de plano depois.
        </p>

        <div role="radiogroup" aria-label="Planos" className="mt-12 grid gap-5 lg:grid-cols-3">
          {planos.map((p) => {
            const ativo = escolhido === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={ativo}
                onClick={() => setEscolhido(p.id)}
                className={cn(
                  "relative flex flex-col rounded-xl border bg-card p-7 text-left transition-colors",
                  ativo ? "border-orange ring-2 ring-orange" : "border-line",
                )}
              >
                {p.destaque && (
                  <span className="absolute -top-3 left-7 rounded-full bg-orange px-3 py-1 text-[0.68rem] font-extrabold text-white uppercase">
                    Mais escolhido
                  </span>
                )}
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[1.05rem] font-extrabold">{p.nome}</p>
                  <span
                    className={cn(
                      "flex h-6 w-6 flex-none items-center justify-center rounded-full border",
                      ativo ? "border-orange bg-orange text-white" : "border-line",
                    )}
                  >
                    {ativo && <Check className="h-3.5 w-3.5" />}
                  </span>
                </div>
                <p className="mt-2 text-[0.85rem] leading-6 text-ink-soft">{p.descricao}</p>
                <p className="mt-6 font-display text-[2.1rem] leading-none font-bold">
                  {formatarPrecoPlano(p)}
                  {p.precoMensal !== null && <span className="ml-1 font-body text-[0.85rem] font-bold text-ink-soft">/mês</span>}
                </p>
                <div className="my-6 h-px bg-line" />
                <ul className="space-y-3">
                  {p.itens.map((item) => (
                    <li key={item} className="flex items-center gap-2 text-[0.9rem]">
                      <Check className="h-4 w-4 flex-none text-green" />
                      {item}
                    </li>
                  ))}
                </ul>
              </button>
            );
          })}
        </div>

        <div className="mt-10 flex flex-col gap-4 rounded-xl border border-line bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[0.75rem] font-bold text-ink-soft">Plano selecionado</p>
            <p className="mt-0.5 text-[1.1rem] font-extrabold">
              {plano ? `${plano.nome} · ${formatarPrecoPlano(plano)}` : "Nenhum plano"}
            </p>
          </div>
          <div className="sm:text-right">
            <button
              type="button"
              disabled
              className="h-14 w-full rounded-lg bg-orange px-8 text-[1rem] font-bold text-white disabled:opacity-50 sm:w-auto"
            >
              Continuar para o pagamento
            </button>
            <p className="mt-2 text-[0.78rem] text-ink-soft">O pagamento da assinatura será liberado em breve.</p>
          </div>
        </div>

        <p className="mt-8 text-center text-[0.9rem] text-ink-soft">
          Já tem uma conta?{" "}
          <Link href="/mesaviva/entrar" className="font-bold text-orange no-underline">
            Entrar
          </Link>
        </p>
      </main>
    </div>
  );
}

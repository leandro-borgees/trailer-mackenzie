"use client";

import { useState } from "react";
import Link from "next/link";
import { AdminLogoutButton } from "@/components/ui/AdminLogoutButton";
import { Toggle } from "@/components/ui/Toggle";
import { useToast } from "@/components/ui/toast/toast-context";
import { atualizarStatusLojaSupabase } from "@/lib/data/lojas-admin";
import type { Loja } from "@/lib/types";
import { ConvidarLojista } from "./ConvidarLojista";

export function SuperAdminView({ lojasIniciais }: { lojasIniciais: Loja[] }) {
  const [lojas, setLojas] = useState(lojasIniciais);
  const { mostrarToast } = useToast();

  async function onToggleAtiva(loja: Loja) {
    const novoValor = !loja.ativa;
    setLojas((atual) => atual.map((l) => (l.id === loja.id ? { ...l, ativa: novoValor } : l)));
    try {
      await atualizarStatusLojaSupabase(loja.id, novoValor);
      mostrarToast(novoValor ? `${loja.nome} ativada` : `${loja.nome} desativada`);
    } catch (e) {
      setLojas((atual) => atual.map((l) => (l.id === loja.id ? { ...l, ativa: !novoValor } : l)));
      console.error(e);
      mostrarToast("Não deu pra atualizar a loja. Tente de novo.", "erro");
    }
  }

  return (
    <div className="min-h-dvh bg-bg pb-10">
      <div className="mx-auto max-w-4xl px-5 sm:px-8">
        <div className="flex items-start justify-between pt-5.5 pb-1.5">
          <div>
            <h1 className="font-display text-2xl font-bold">Super admin</h1>
            <p className="mt-0.5 text-sm text-ink-soft">Todas as lojas do SaaS</p>
          </div>
          <AdminLogoutButton />
        </div>

        <Link
          href="/super-admin/nova"
          className="mt-5 block rounded-full bg-orange py-3.5 text-center text-[0.95rem] font-extrabold text-white shadow-[0_10px_22px_-6px_rgba(217,105,14,.55)] sm:inline-block sm:px-8"
        >
          + Nova loja
        </Link>

        <Link href="/super-admin/saude" className="mt-3 block text-center text-sm font-extrabold text-ink-soft underline sm:text-left">
          Saúde do sistema (falhas e polling)
        </Link>

        <div className="mt-6 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {lojas.length === 0 && (
            <p className="col-span-full py-10 text-center text-sm text-ink-soft">Nenhuma loja cadastrada ainda.</p>
          )}
          {lojas.map((loja) => (
            <div key={loja.id} className="cartao-suave rounded-2xl px-4 py-3.5">
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[0.95rem] font-extrabold">{loja.nome}</div>
                  <div className="mt-0.5 truncate text-[0.78rem] text-ink-soft">/l/{loja.slug}</div>
                </div>
                <Toggle size="sm" on={loja.ativa} onToggle={() => onToggleAtiva(loja)} label={`Ativar/desativar ${loja.nome}`} />
              </div>
              <ConvidarLojista lojaId={loja.id} lojaNome={loja.nome} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

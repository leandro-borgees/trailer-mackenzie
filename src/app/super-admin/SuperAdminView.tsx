"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Indicadores, PageHeader, Panel } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Switch } from "@/components/ui/shadcn/switch";
import { cn } from "@/lib/cn";
import { AdminLogoutButton } from "@/components/ui/AdminLogoutButton";
import { useToast } from "@/components/ui/toast/toast-context";
import { atualizarStatusLojaSupabase } from "@/lib/data/lojas-admin";
import type { Loja } from "@/lib/types";
import { ConvidarLojista } from "./ConvidarLojista";
import { SuperAdminShell } from "./SuperAdminShell";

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

  const ativas = lojas.filter((l) => l.ativa).length;

  return (
    <SuperAdminShell acao={<AdminLogoutButton />}>
      <PageHeader
        title="Lojas"
        description="Todas as lojas do SaaS"
        action={
          <Button asChild className="h-11">
            <Link href="/super-admin/nova" className="no-underline">
              <Plus /> Nova loja
            </Link>
          </Button>
        }
      />
      <Indicadores
        itens={[
          { rotulo: "Lojas", valor: lojas.length },
          { rotulo: "Ativas", valor: ativas, situacao: "pronto" },
          { rotulo: "Desativadas", valor: lojas.length - ativas, situacao: "concluido" },
        ]}
      />
      <Link href="/super-admin/saude" className="inline-flex min-h-11 items-center text-sm font-bold text-admin-muted-foreground underline">
        Saúde do sistema (falhas e polling)
      </Link>
      <Panel>
        {lojas.length === 0 && <p className="px-4 py-10 text-center text-sm text-admin-muted-foreground">Nenhuma loja cadastrada ainda.</p>}
        <ul className="divide-y divide-admin-border">
          {lojas.map((loja) => (
            <li key={loja.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5">
              <div className="min-w-0 flex-1 basis-full sm:basis-40">
                <p className="truncate font-extrabold">{loja.nome}</p>
                <p className="truncate text-sm text-admin-muted-foreground">/l/{loja.slug}</p>
              </div>
              <label className="flex min-h-11 items-center gap-2">
                <Switch checked={loja.ativa} onCheckedChange={() => onToggleAtiva(loja)} aria-label={`Ativar/desativar ${loja.nome}`} />
                <span className={cn("w-24 text-sm font-bold", loja.ativa ? "text-sit-pronto" : "text-sit-concluido")}>{loja.ativa ? "Ativa" : "Desativada"}</span>
              </label>
              <ConvidarLojista lojaId={loja.id} lojaNome={loja.nome} />
            </li>
          ))}
        </ul>
      </Panel>
    </SuperAdminShell>
  );
}

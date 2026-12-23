"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Indicadores, PageHeader, Panel, SearchBox } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Switch } from "@/components/ui/shadcn/switch";
import { cn } from "@/lib/cn";
import { AdminLogoutButton } from "@/components/ui/AdminLogoutButton";
import { useToast } from "@/components/ui/toast/toast-context";
import { atualizarStatusLojaSupabase } from "@/lib/data/lojas-admin";
import type { Loja } from "@/lib/types";
import { ConvidarLojista } from "./ConvidarLojista";
import { SuperAdminShell } from "./SuperAdminShell";

const COLUNAS = "gap-x-4 gap-y-2 px-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_9rem_11rem]";

export function SuperAdminView({ lojasIniciais }: { lojasIniciais: Loja[] }) {
  const [lojas, setLojas] = useState(lojasIniciais);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<"todas" | "ativas" | "desativadas">("todas");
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
  const termo = busca.trim().toLowerCase();
  const visiveis = lojas.filter(
    (l) => (filtro === "todas" || l.ativa === (filtro === "ativas")) && `${l.nome} ${l.slug}`.toLowerCase().includes(termo),
  );

  return (
    <SuperAdminShell ativa="lojas" acao={<AdminLogoutButton />}>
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
      <div className="flex flex-wrap gap-2.5">
        <SearchBox placeholder="Buscar estabelecimento" value={busca} onChange={setBusca} className="sm:w-auto sm:flex-1 [&_input]:h-11" />
        <select
          aria-label="Filtrar por status"
          value={filtro}
          onChange={(e) => setFiltro(e.target.value as typeof filtro)}
          className="h-11 w-full rounded-lg border border-admin-border bg-admin-card px-3 text-sm font-bold sm:w-48"
        >
          <option value="todas">Todos os status</option>
          <option value="ativas">Ativas</option>
          <option value="desativadas">Desativadas</option>
        </select>
      </div>
      <Panel className="overflow-hidden">
        {visiveis.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-admin-muted-foreground">
            {lojas.length === 0 ? "Nenhuma loja cadastrada ainda." : "Nenhuma loja encontrada com esses filtros."}
          </p>
        ) : (
          <>
            <div aria-hidden className={cn(COLUNAS, "hidden bg-admin-muted py-3 text-[11px] font-bold uppercase tracking-wide text-admin-muted-foreground md:grid")}>
              <span>Loja</span>
              <span>Slug</span>
              <span>Status</span>
              <span>Acesso</span>
            </div>
            <ul className="divide-y divide-admin-border">
              {visiveis.map((loja) => (
                <li key={loja.id} className={cn(COLUNAS, "flex flex-wrap items-center py-3.5 md:grid")}>
                  <p className="min-w-0 basis-full truncate font-extrabold">{loja.nome}</p>
                  <p className="min-w-0 basis-full truncate text-sm text-admin-muted-foreground">/l/{loja.slug}</p>
                  <label className="flex min-h-11 items-center gap-2">
                    <Switch checked={loja.ativa} onCheckedChange={() => onToggleAtiva(loja)} aria-label={`Ativar/desativar ${loja.nome}`} />
                    <span className={cn("w-24 text-sm font-bold", loja.ativa ? "text-sit-pronto" : "text-sit-preparo")}>{loja.ativa ? "Ativa" : "Desativada"}</span>
                  </label>
                  <ConvidarLojista lojaId={loja.id} lojaNome={loja.nome} />
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
    </SuperAdminShell>
  );
}

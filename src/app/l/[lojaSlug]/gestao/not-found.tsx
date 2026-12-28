"use client";

import Link from "next/link";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { useGestao } from "@/components/admin/mesaviva/gestao-context";
import { EmptyState, PageHeader, Panel } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";

export default function NaoEncontradaNoPainel() {
  const gestao = useGestao();
  if (!gestao) return null; // sempre dentro do layout da Gestão, que fornece o contexto
  return (
    <AppShell lojaSlug={gestao.lojaSlug} nomeLoja={gestao.nomeLoja}>
      <div className="space-y-4">
        <PageHeader title="Página não encontrada" />
        <Panel>
          <EmptyState
            title="Essa página saiu para entrega…"
            description="O link pode ter mudado. Sua loja continua aqui."
            action={
              <Button asChild variant="aceitar" className="h-11">
                <Link href={`/l/${gestao.lojaSlug}/gestao`}>Voltar ao painel</Link>
              </Button>
            }
          />
        </Panel>
      </div>
    </AppShell>
  );
}

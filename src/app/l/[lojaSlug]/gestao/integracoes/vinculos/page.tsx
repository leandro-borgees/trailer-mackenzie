import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { EmptyState, PageHeader, Panel } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getIntegracoesDaLoja } from "@/lib/data/integracoes";
import { listarVinculos } from "@/lib/integracoes/vinculos";
import { nomeOrigem } from "@/lib/integracoes/origens";
import { VinculosView } from "./VinculosView";

export default async function GestaoVinculos({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<{ conta?: string }> }) {
  const { lojaSlug } = await params;
  const { conta } = await searchParams;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  const contas = (await getIntegracoesDaLoja(loja.id)).filter((c) => c.status === "conectada");
  const selecionada = contas.find((c) => c.id === conta) ?? contas[0];
  if (!selecionada) {
    return (
      <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
        <div className="space-y-4">
          <PageHeader title="Vínculos de produtos" />
          <Panel>
            <EmptyState
              illustration="plug"
              title="Nenhum canal conectado"
              description="Conecte o iFood ou a 99Food para ligar os itens deles aos seus produtos."
              action={
                <Button asChild variant="aceitar" className="h-11">
                  <Link href={`/l/${lojaSlug}/gestao/integracoes`}>Conectar canal</Link>
                </Button>
              }
            />
          </Panel>
        </div>
      </AppShell>
    );
  }
  const dados = await listarVinculos(loja.id, selecionada.id);
  const nome = (c: (typeof contas)[number]) => `${nomeOrigem(c.provedor)} · ${c.nome_curto?.trim() || c.merchant_nome?.trim() || "conta"}`;
  return (
    <VinculosView
      nomeLoja={loja.nome}
      lojaId={loja.id}
      conta={{ id: selecionada.id, nome: nome(selecionada), provedor: selecionada.provedor }}
      outrasContas={contas.map((c) => ({ id: c.id, nome: nome(c) }))}
      dados={dados}
    />
  );
}

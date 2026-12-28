import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader } from "@/components/admin/mesaviva/shared";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getFidelidade } from "@/lib/fidelidade/dados";
import { Fidelidade } from "./Fidelidade";
import { CuponsCodigo } from "./CuponsCodigo";
import { getCupomCodigos } from "@/lib/fidelidade/codigos";
import { getProdutos } from "@/lib/data/produtos";
import { Cashback } from "./Cashback";
import { Recuperacao } from "./Recuperacao";
import { getRecuperacao } from "@/lib/recuperacao/dados";
import { getCashbackRegra } from "@/lib/fidelidade/cashback";

// uma regra aberta por vez na tela; o selo acompanha a caixa "ligado" do próprio formulário
function Secao({ titulo, aberta, semChave, children }: { titulo: string; aberta?: boolean; semChave?: boolean; children: React.ReactNode }) {
  return (
    <details open={aberta} className="group max-w-2xl rounded-2xl border border-admin-border bg-admin-card shadow-(--mv-sombra)">
      <summary className="flex min-h-14 cursor-pointer items-center gap-3 px-4 text-base font-extrabold text-titulo md:px-5">
        <span className="min-w-0 flex-1">{titulo}</span>
        {!semChave && (
          <span className="text-xs font-bold">
            <span className="hidden rounded-full bg-sit-pronto-suave px-2.5 py-1 text-sit-pronto group-has-[input[type=checkbox]:checked]:inline">Ligado</span>
            <span className="rounded-full bg-admin-muted px-2.5 py-1 text-admin-muted-foreground group-has-[input[type=checkbox]:checked]:hidden">Desligado</span>
          </span>
        )}
      </summary>
      <div className="border-t border-admin-border p-4 md:p-5 [&_h2]:sr-only">{children}</div>
    </details>
  );
}

export default async function PaginaFidelidade({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  const [dados, codigos, produtos, cashback, recuperacao] = await Promise.all([getFidelidade(loja.id), getCupomCodigos(loja.id), getProdutos(loja.id), getCashbackRegra(loja.id), getRecuperacao(loja.id)]);

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Fidelidade" />
        <Secao titulo="Cartão fidelidade" aberta>
          <Fidelidade lojaId={loja.id} dados={dados} />
        </Secao>
        <Secao titulo="Cashback">
          <Cashback lojaId={loja.id} inicial={cashback} />
        </Secao>
        <Secao titulo="Cliente sumido">
          <Recuperacao lojaId={loja.id} inicial={recuperacao} />
        </Secao>
        <Secao titulo="Cupons com código" semChave>
          <CuponsCodigo lojaId={loja.id} iniciais={codigos} produtos={produtos.map((p) => ({ id: p.id, nome: p.nome }))} />
        </Secao>
      </div>
    </AppShell>
  );
}

import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader } from "@/components/admin/mesaviva/shared";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getProdutos } from "@/lib/data/produtos";
import { assistenteLigado } from "@/lib/assistente/acesso";
import { formatMoney } from "@/lib/format";
import { CriarPost } from "./CriarPost";

export default async function PaginaConteudo({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  const produtos = (await getProdutos(loja.id))
    .filter((p) => p.ativo && !p.rascunho)
    .map((p) => {
      const precos = p.tamanhos.map((t) => Number(t.preco));
      const menor = precos.length ? Math.min(...precos) : Number(p.preco);
      return {
        id: p.id,
        nome: p.nome,
        foto: p.imagem_url,
        preco: `${precos.length > 1 ? "a partir de " : ""}${formatMoney(menor)}`,
        precoAntigo: !precos.length && p.preco_original ? formatMoney(p.preco_original) : null,
      };
    });

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Criar post" description="Monte a arte e a legenda com a foto e o preço do seu cardápio. Depois é só postar no Instagram." />
        <CriarPost lojaSlug={lojaSlug} nomeLoja={loja.nome} cor={loja.cor_primaria} produtos={produtos} comIa={assistenteLigado()} />
      </div>
    </AppShell>
  );
}

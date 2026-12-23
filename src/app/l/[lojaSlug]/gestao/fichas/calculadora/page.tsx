import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader } from "@/components/admin/mesaviva/shared";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getProdutos } from "@/lib/data/produtos";
import { getDadosDeEstoque } from "@/lib/data/estoque-operacao";
import { getCustosManuais } from "@/lib/data/operacao";
import { custosDaFichaPorTamanho } from "@/lib/insumos/disponibilidade";
import { paraCentavos } from "@/lib/promocoes/preco";
import { Calculadora, type ItemCalculo } from "./Calculadora";

export default async function PaginaCalculadora({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [produtos, dados, manuais] = await Promise.all([
    getProdutos(loja.id),
    getDadosDeEstoque(loja.id).then((d) => d.insumos),
    getCustosManuais(loja.id),
  ]);

  const itens: ItemCalculo[] = produtos
    .filter((p) => p.ativo)
    .flatMap((p) => {
      const ficha = custosDaFichaPorTamanho(dados, p.id);
      const tamanhos = p.tamanhos.length ? p.tamanhos.map((t) => ({ nome: t.nome, preco: Number(t.preco) })) : [{ nome: "", preco: Number(p.preco) }];
      return tamanhos.map((t) => {
        const c = ficha[t.nome];
        const manual = manuais.get(`${p.id}|${t.nome}`);
        // ficha incompleta não serve de custo: mostraria um valor menor que o real
        const daFicha = c && c.semCusto.length === 0 ? c.centavos : null;
        return {
          chave: `${p.id}|${t.nome}`,
          nome: t.nome ? `${p.nome} (${t.nome})` : p.nome,
          preco: paraCentavos(t.preco),
          custo: daFicha ?? (manual === undefined ? null : paraCentavos(manual)),
          origem: daFicha !== null ? ("ficha" as const) : manual === undefined ? null : ("digitado" as const),
          falta: c?.semCusto ?? [],
        };
      });
    });

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Calculadora de preço" description="Some o que o produto custa, diga quanto quer ganhar e veja o preço. Nada aqui muda o cardápio." />
        <Calculadora lojaSlug={lojaSlug} itens={itens} />
      </div>
    </AppShell>
  );
}

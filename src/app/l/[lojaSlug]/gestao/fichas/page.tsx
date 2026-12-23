import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import Link from "next/link";
import { capacidade, linhasDoTamanho } from "@/lib/insumos/calculo";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getProdutos } from "@/lib/data/produtos";
import { getDadosDeEstoque } from "@/lib/data/estoque-operacao";
import { getPedidosParaRelatorio } from "@/lib/data/relatorios-admin";
import { getCustosManuais } from "@/lib/data/operacao";
import { custosDaFichaPorTamanho } from "@/lib/insumos/disponibilidade";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { Indicadores, PageHeader } from "@/components/admin/mesaviva/shared";
import { Bloco, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "@/lib/fuso";
import { formatMoney } from "@/lib/format";

/** Engenharia de cardápio: cruza popularidade (30 dias) com margem sobre o custo dos ingredientes. */
export default async function Fichas({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [produtos, dados, pedidos, manuais] = await Promise.all([
    getProdutos(loja.id),
    getDadosDeEstoque(loja.id).then((d) => d.insumos),
    getPedidosParaRelatorio(loja.id),
    getCustosManuais(loja.id),
  ]);
  const inicio = addDias(inicioDoDiaSPemUTC(dataSP(new Date())), -29).getTime();
  const vendidos = new Map<string, number>();
  for (const p of pedidos) if (Date.parse(p.criado_em) >= inicio) for (const i of p.itens) {
    const k = `${i.produto_id ?? i.nome}|${i.tamanho ?? ""}`;
    vendidos.set(k, (vendidos.get(k) ?? 0) + i.quantidade);
  }

  const ingredientes = new Map(dados.ingredientes.map((i) => [i.id, i]));
  // quantas unidades o estoque livre de hoje ainda produz, pelo ingrediente que acaba primeiro
  const rendimento = (produtoId: string, tamanho: string) => {
    const ficha = dados.produtos.find((x) => x.id === produtoId);
    if (!ficha || ficha.modo !== "ficha") return null;
    const t = ficha.tamanhos.find((x) => x.nome === tamanho);
    return capacidade(linhasDoTamanho(ficha.linhas, t?.id ?? null), ingredientes);
  };

  const linhas = produtos
    .filter((p) => p.ativo)
    .flatMap((p) => {
      const custos = custosDaFichaPorTamanho(dados, p.id);
      const tamanhos = p.tamanhos.length ? p.tamanhos.map((t) => ({ nome: t.nome, preco: Number(t.preco) })) : [{ nome: "", preco: Number(p.preco) }];
      return tamanhos.map((t) => {
        const c = custos[t.nome];
        // custo parcial não vira margem: faltando um ingrediente, o número seria falso
        const daFicha = c && c.semCusto.length === 0 ? c.centavos / 100 : null;
        const custo = daFicha ?? manuais.get(`${p.id}|${t.nome}`) ?? null;
        return {
          chave: `${p.id}|${t.nome}`,
          nome: t.nome ? `${p.nome} (${t.nome})` : p.nome,
          preco: t.preco,
          custo,
          semCusto: c?.semCusto ?? [],
          rende: rendimento(p.id, t.nome),
          temFicha: !!c,
          margem: custo === null ? null : t.preco - custo,
          origemCusto: daFicha !== null ? "ficha" : "digitado",
          vendas: vendidos.get(`${p.id}|${t.nome}`) ?? 0,
        };
      });
    });
  const com = linhas.filter((l) => l.margem !== null);
  const media = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);
  const mMargem = media(com.map((l) => l.margem!));
  const mVendas = media(com.map((l) => l.vendas));
  const grupos = [
    { titulo: "Carros-chefe", texto: "Vendem bem e deixam boa margem. Mantenha em destaque.", itens: com.filter((l) => l.vendas >= mVendas && l.margem! >= mMargem) },
    { titulo: "Vendem muito, deixam pouco", texto: "Vale rever preço, porção ou fornecedor.", itens: com.filter((l) => l.vendas >= mVendas && l.margem! < mMargem) },
    { titulo: "Margem boa, pouca saída", texto: "Vale foto melhor, destaque ou promoção.", itens: com.filter((l) => l.vendas < mVendas && l.margem! >= mMargem) },
    { titulo: "Pouca saída e pouca margem", texto: "Candidatos a mudar ou sair.", itens: com.filter((l) => l.vendas < mVendas && l.margem! < mMargem) },
  ];
  const semFicha = linhas.filter((l) => l.margem === null);

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
    <div className="space-y-6">
      <PageHeader
        title="Fichas e custos"
        description="Margem = preço atual (já com promoção, se houver) menos o custo da ficha técnica ou, sem ela, o custo digitado em Promoções. Não inclui taxas nem mão de obra."
        action={<div className="flex flex-wrap gap-2"><BaixarCsv nome="fichas-e-custos" linhas={[["Produto", "Preço", "Custo", "Margem", "Vendidos em 30 dias"], ...linhas.map((l) => [l.nome, l.preco, l.custo ?? "não informado", l.margem ?? "", l.vendas])]} /><Link href={`/l/${lojaSlug}/gestao/estoque`} className="flex min-h-11 items-center rounded-lg border border-admin-border bg-admin-card px-4 text-sm font-bold no-underline">Editar ingredientes</Link></div>}
      />
      <Indicadores
        itens={[
          { rotulo: "Com custo completo", valor: `${com.length} de ${linhas.length}` },
          { rotulo: "Margem média", valor: com.length ? formatMoney(mMargem) : "—", detalhe: "por unidade" },
          { rotulo: "Custo sobre o preço", valor: com.length ? `${Math.round((media(com.map((l) => (l.preco ? l.custo! / l.preco : 0))) * 100))}%` : "—", detalhe: "média (CMV teórico)" },
        ]}
      />
      {isSupabaseConfigured && !dados.disponivel && <p className="rounded-lg bg-sit-preparo-suave p-4 text-sm font-bold text-sit-preparo">Não foi possível ler as fichas técnicas agora. Os números abaixo podem estar incompletos.</p>}
      {com.length === 0 ? (
        <Bloco titulo="Engenharia do cardápio">
          <Vazio>Ainda não há produto com custo completo. Cadastre os ingredientes em Estoque e a ficha técnica em Cardápio, ao editar o produto.</Vazio>
        </Bloco>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {grupos.map((g) => (
            <Bloco key={g.titulo} titulo={`${g.titulo} (${g.itens.length})`} detalhe={g.texto}>
              {g.itens.length === 0 ? (
                <Vazio>Nenhum produto neste grupo.</Vazio>
              ) : (
                <ul className={listaCls}>
                  {g.itens.map((l) => (
                    <Linha key={l.chave} titulo={l.nome} detalhe={`preço ${formatMoney(l.preco)} · custo ${formatMoney(l.custo!)} (${l.origemCusto}) · ${l.vendas} vendidos em 30 dias`} fim={formatMoney(l.margem!)} erro={l.margem! < 0} />
                  ))}
                </ul>
              )}
            </Bloco>
          ))}
        </div>
      )}
      <Bloco titulo="Rendimento com o estoque atual" detalhe="Quantas unidades ainda dá para fazer, pelo ingrediente que acaba primeiro. Só produtos controlados pela ficha.">
        {linhas.every((l) => !l.rende) ? (
          <Vazio>Nenhum produto controlado pela ficha técnica.</Vazio>
        ) : (
          <ul className={listaCls}>
            {linhas
              .filter((l) => l.rende)
              .sort((a, b) => a.rende!.unidades - b.rende!.unidades)
              .map((l) => (
                <Linha key={l.chave} titulo={l.nome} detalhe={`limitado por ${l.rende!.limitante}`} fim={`${l.rende!.unidades} un`} erro={l.rende!.unidades === 0} />
              ))}
          </ul>
        )}
      </Bloco>
      <Bloco titulo={`Sem custo informado (${semFicha.length})`} detalhe="Ficam fora das contas até o custo estar completo.">
        {semFicha.length === 0 ? (
          <Vazio>Todos os produtos têm custo.</Vazio>
        ) : (
          <ul className={listaCls}>
            {semFicha.slice(0, 60).map((l) => (
              <Linha key={l.chave} href={`/l/${lojaSlug}/gestao/cardapio`} titulo={l.nome} detalhe={l.temFicha ? `falta o custo de: ${l.semCusto.join(", ")}` : "sem ficha técnica"} fim="custo não informado" />
            ))}
          </ul>
        )}
      </Bloco>
    </div>
    </AppShell>
  );
}

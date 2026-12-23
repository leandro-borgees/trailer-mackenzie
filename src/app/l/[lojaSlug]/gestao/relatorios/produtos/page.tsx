import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getPedidosParaRelatorio } from "@/lib/data/relatorios-admin";
import { getProdutos } from "@/lib/data/produtos";
import { curvaAbc } from "@/lib/operacao/visoes";
import { Indicadores, PageHeader } from "@/components/admin/mesaviva/shared";
import { Bloco, Chips, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "@/lib/fuso";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";

const PERIODOS = { "7": "7 dias", "30": "30 dias", "90": "90 dias" } as const;
const pct = (v: number) => `${(v * 100).toFixed(1).replace(".", ",")}%`;

export default async function RelatorioProdutos({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<{ dias?: string }> }) {
  const { lojaSlug } = await params;
  const { dias: q } = await searchParams;
  const dias = q === "7" || q === "90" ? q : "30";
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [pedidos, produtos] = await Promise.all([getPedidosParaRelatorio(loja.id), getProdutos(loja.id)]);
  const inicio = addDias(inicioDoDiaSPemUTC(dataSP(new Date())), -(Number(dias) - 1)).getTime();
  const soma = new Map<string, { nome: string; quantidade: number; receita: number }>();
  const porId = new Map(produtos.map((p) => [p.id, p.nome]));
  let semVinculo = 0;
  for (const p of pedidos) {
    if (Date.parse(p.criado_em) < inicio) continue;
    for (const i of p.itens) {
      const chave = i.produto_id ?? i.nome;
      const s = soma.get(chave) ?? { nome: porId.get(i.produto_id ?? "") ?? i.nome, quantidade: 0, receita: 0 };
      s.quantidade += i.quantidade;
      s.receita += i.quantidade * i.preco;
      soma.set(chave, s);
      if (!i.produto_id) semVinculo++;
    }
  }
  const linhas = curvaAbc([...soma.values()]);
  const semVenda = produtos.filter((p) => p.ativo && !soma.has(p.id) && !soma.has(p.nome));
  const total = linhas.reduce((s, l) => s + l.receita, 0);
  const classeA = linhas.filter((l) => l.classe === "A");

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
    <div className="space-y-6">
      <PageHeader title="Desempenho dos produtos" description="Curva ABC pela receita dos itens em pedidos pagos: A = os que somam 80%, B = os próximos 15%, C = os últimos 5%." action={<BaixarCsv nome="produtos-abc" linhas={[["Classe", "Produto", "Unidades", "Receita"], ...linhas.map((l) => [l.classe, l.nome, l.quantidade, l.receita])]} />} />
      <Chips ativo={dias} itens={Object.entries(PERIODOS).map(([id, rotulo]) => ({ id, rotulo, href: `?dias=${id}` }))} />
      <Indicadores
        itens={[
          { rotulo: "Receita em itens", valor: formatMoney(total), detalhe: "sem taxa de entrega" },
          { rotulo: "Produtos classe A", valor: classeA.length, detalhe: `${linhas.length} vendidos no período` },
          { rotulo: "Sem nenhuma venda", valor: semVenda.length, situacao: semVenda.length ? "preparo" : undefined, detalhe: "do cardápio ativo" },
        ]}
      />
      <Bloco titulo="Ranking">
        {linhas.length === 0 ? (
          <Vazio>Nenhuma venda no período.</Vazio>
        ) : (
          <ul className={listaCls}>
            {linhas.map((l, i) => (
              <Linha
                key={l.nome}
                titulo={
                  <>
                    <span className={cn("mr-2 inline-flex size-6 items-center justify-center rounded-md text-xs font-extrabold", l.classe === "A" ? "bg-sit-pronto-suave text-sit-pronto" : l.classe === "B" ? "bg-sit-preparo-suave text-sit-preparo" : "bg-admin-muted")}>{l.classe}</span>
                    {i + 1}. {l.nome}
                  </>
                }
                detalhe={
                  <>
                    {l.quantidade} {l.quantidade === 1 ? "unidade" : "unidades"} · {pct(l.participacao)} da receita · {pct(l.acumulado)} acumulado
                    <span className="mt-1.5 block h-1.5 rounded-full bg-admin-muted">
                      <span className="block h-full rounded-full bg-(--mv-acao)" style={{ width: pct(l.receita / linhas[0].receita).replace(",", ".") }} />
                    </span>
                  </>
                }
                fim={formatMoney(l.receita)}
              />
            ))}
          </ul>
        )}
      </Bloco>
      {semVinculo > 0 && <p className="text-sm text-admin-muted-foreground">{semVinculo} linha(s) de pedidos de fora não têm produto vinculado e aparecem pelo nome do canal.</p>}
      <Bloco titulo="Sem venda no período" detalhe="Vale conferir foto, preço, posição no cardápio ou tirar do ar.">
        {semVenda.length === 0 ? <Vazio>Todos os produtos ativos venderam.</Vazio> : <p className="leading-7">{semVenda.map((p) => p.nome).join(" · ")}</p>}
      </Bloco>
    </div>
    </AppShell>
  );
}

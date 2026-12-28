import Link from "next/link";
import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader } from "@/components/admin/mesaviva/shared";
import { Bloco, Chips, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getConsumo, getDadosCompras } from "@/lib/data/operacao";
import { getDadosDeEstoque } from "@/lib/data/estoque-operacao";
import { FOLGA_DIAS, sugestaoDeCompra } from "@/lib/operacao/analise";
import { formatarQtd } from "@/lib/insumos/calculo";
import { modoDemo } from "@/lib/mock/demo/modo";
import { dataSP } from "@/lib/fuso";
import { Compras, Fornecedores, type ItemComprável } from "./ComprasForms";

const ABAS = { compras: "Compras", reposicao: "Reposição", fornecedores: "Fornecedores" } as const;

export default async function PaginaCompras({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<{ aba?: string }> }) {
  const { lojaSlug } = await params;
  const { aba: q } = await searchParams;
  const aba = q === "fornecedores" || q === "reposicao" ? q : "compras";
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [dados, { estoque, insumos }, consumo] = await Promise.all([getDadosCompras(loja.id), getDadosDeEstoque(loja.id), getConsumo(loja.id)]);
  const itens: ItemComprável[] = [
    ...insumos.ingredientes.map((i) => ({ id: i.id, tipo: "ingrediente" as const, nome: i.nome, unidades: i.base === "g" ? ["kg", "g"] : i.base === "ml" ? ["L", "ml"] : ["un"] })),
    ...estoque.produtos.filter((p) => p.ativo).map((p) => ({ id: p.produtoId, tipo: "produto" as const, nome: p.nome, unidades: ["un"] })),
  ];

  // o prazo vem do fornecedor da compra mais recente de cada item
  const prazoDe = new Map<string, { prazo: number | null; fornecedor: string }>();
  for (const c of dados.compras) {
    const f = dados.fornecedores.find((x) => x.id === c.fornecedor_id);
    if (!f || c.status === "cancelada") continue;
    for (const i of c.itens) {
      const id = i.ingrediente_id ?? i.produto_id!;
      if (!prazoDe.has(id)) prazoDe.set(id, { prazo: f.prazo_dias, fornecedor: f.nome });
    }
  }
  const reposicao = [
    ...insumos.ingredientes.map((i) => ({ id: i.id, nome: i.nome, saldo: Number(i.saldo), minimo: i.minimo, prazo: prazoDe.get(i.id)?.prazo ?? null, qtd: (v: number) => formatarQtd(v, i.base) })),
    ...estoque.produtos.filter((p) => p.ativo).map((p) => ({ id: p.produtoId, nome: p.nome, saldo: p.saldo, minimo: p.minimo, prazo: prazoDe.get(p.produtoId)?.prazo ?? p.prazoDias ?? null, qtd: (v: number) => `${Math.ceil(v)} un` })),
  ].map((r) => ({ ...r, usado: consumo.porItem.get(r.id) ?? 0, ...sugestaoDeCompra(consumo.porItem.get(r.id) ?? 0, r.saldo, r.minimo, r.prazo), fornecedor: prazoDe.get(r.id)?.fornecedor }));
  const comprar = reposicao.filter((r) => r.quantidade > 0).sort((a, b) => (a.diasRestantes ?? 9999) - (b.diasRestantes ?? 9999));
  const semDados = reposicao.filter((r) => r.usado === 0 && r.minimo === null);

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Compras e fornecedores" action={<BaixarCsv nome="compras" linhas={aba === "reposicao" ? [["Item", "Saldo", "Comprar", "Fornecedor"], ...comprar.map((r) => [r.nome, r.qtd(r.saldo), r.qtd(r.quantidade), r.fornecedor ?? ""])] : aba === "fornecedores" ? [["Fornecedor", "Contato", "Prazo em dias"], ...dados.fornecedores.map((f) => [f.nome, f.contato ?? "", f.prazo_dias ?? ""])] : [["Data", "Fornecedor", "Referência", "Situação", "Total"], ...dados.compras.map((c) => [c.data, dados.fornecedores.find((f) => f.id === c.fornecedor_id)?.nome ?? "", c.referencia ?? "", c.status, c.itens.reduce((s, i) => s + Number(i.custo_total ?? 0), 0)])]} />} />
        <Chips ativo={aba} itens={Object.entries(ABAS).map(([id, rotulo]) => ({ id, rotulo, href: `?aba=${id}` }))} />
        {aba === "reposicao" ? (
          <>
            <Bloco
              titulo={`Reposição sugerida (${comprar.length})`}
              detalhe={`Pelo consumo dos últimos 15 dias, mais ${FOLGA_DIAS} dias de folga. Nada é pedido sozinho.`}
            >
              {comprar.length === 0 ? (
                <Vazio>
                  Nada para repor agora. <Link href={`/l/${lojaSlug}/gestao/estoque`} className="font-bold underline">Ver o estoque</Link>
                </Vazio>
              ) : (
                <ul className={listaCls}>
                  {comprar.map((r) => (
                    <Linha
                      key={r.id}
                      titulo={r.nome}
                      detalhe={`saldo ${r.qtd(r.saldo)} · usa ${r.qtd(r.porDia)} por dia · ${r.diasRestantes === null ? "sem consumo registrado" : `dura ${Math.floor(r.diasRestantes)} dias`} · ${r.prazo === null ? "prazo não informado" : `prazo ${r.prazo} dias`}${r.fornecedor ? ` · ${r.fornecedor}` : ""}`}
                      fim={<span className={`rounded-full px-3 py-1.5 ${r.saldo <= 0 ? "bg-sit-erro-suave text-sit-erro" : "bg-destaque-suave text-titulo"}`}>comprar {r.qtd(r.quantidade)}</span>}
                    />
                  ))}
                </ul>
              )}
            </Bloco>
            {semDados.length > 0 && (
              <Bloco titulo="Dados insuficientes" detalhe="Sem consumo em 15 dias e sem estoque mínimo: não há base para sugerir.">
                <p className="leading-7">{semDados.map((r) => r.nome).join(" · ")}</p>
              </Bloco>
            )}
          </>
        ) : !dados.disponivel ? (
          <Bloco titulo="Ainda não ligado">
            <Vazio>O registro de compras e fornecedores precisa de uma atualização no banco de dados que ainda não foi aplicada. A aba Reposição já funciona.</Vazio>
          </Bloco>
        ) : aba === "fornecedores" ? (
          <Fornecedores lojaId={loja.id} demo={modoDemo} fornecedores={dados.fornecedores} />
        ) : (
          <Compras lojaId={loja.id} demo={modoDemo} itens={itens} fornecedores={dados.fornecedores} compras={dados.compras} hoje={dataSP(new Date())} />
        )}
      </div>
    </AppShell>
  );
}

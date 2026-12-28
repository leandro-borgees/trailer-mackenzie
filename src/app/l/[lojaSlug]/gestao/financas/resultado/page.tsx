import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader } from "@/components/admin/mesaviva/shared";
import { Bloco, Chips, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getCustoRegistrado, getLancamentos } from "@/lib/data/operacao";
import { CATEGORIA_INSUMOS, despesasPorCategoria } from "@/lib/operacao/analise";
import { getPedidosParaRelatorio } from "@/lib/data/relatorios-admin";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "@/lib/fuso";
import { formatMoney, plural } from "@/lib/format";

const mesDe = (d: Date) => dataSP(d).slice(0, 7);

export default async function Resultado({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<{ mes?: string }> }) {
  const { lojaSlug } = await params;
  const { mes: q } = await searchParams;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const hoje = new Date();
  const atual = mesDe(hoje);
  const anterior = mesDe(addDias(inicioDoDiaSPemUTC(`${atual}-01`), -1));
  const retrasado = mesDe(addDias(inicioDoDiaSPemUTC(`${anterior}-01`), -1));
  const mes = q === anterior || q === retrasado ? q : atual;
  const [ano, m] = mes.split("-").map(Number);
  const de = inicioDoDiaSPemUTC(`${mes}-01`);
  const ate = inicioDoDiaSPemUTC(m === 12 ? `${ano + 1}-01-01` : `${ano}-${String(m + 1).padStart(2, "0")}-01`);

  const [pedidos, custo, { disponivel, lancamentos }] = await Promise.all([getPedidosParaRelatorio(loja.id), getCustoRegistrado(loja.id, de.toISOString(), ate.toISOString()), getLancamentos(loja.id)]);
  // os relatórios cobrem 90 dias: os três meses oferecidos cabem nesse intervalo (o mais antigo pode vir parcial)
  const doMes = pedidos.filter((p) => dataSP(new Date(p.criado_em)).startsWith(mes));
  const vendas = doMes.reduce((s, p) => s + p.valor_total, 0);
  const itens = doMes.reduce((s, p) => s + p.itens.reduce((n, i) => n + i.quantidade, 0), 0);
  const frete = doMes.reduce((s, p) => s + (p.taxa_entrega ?? 0), 0);
  const despesas = despesasPorCategoria(lancamentos, mes);
  const totalDespesas = despesas.reduce((s, d) => s + d.valor, 0);
  const outras = lancamentos.filter((l) => l.tipo === "receita" && !l.cancelado_em && l.vencimento.startsWith(mes)).reduce((s, l) => s + l.valor, 0);
  const resultado = vendas + outras - custo.total - totalDespesas;
  const cobertura = itens ? Math.min(1, custo.itens / itens) : 0;

  const pagos = lancamentos.filter((l) => l.pago_em?.startsWith(mes) && !l.cancelado_em);
  const entradas = pagos.filter((l) => l.tipo === "receita").reduce((s, l) => s + l.valor, 0);
  const saidas = pagos.filter((l) => l.tipo === "despesa").reduce((s, l) => s + l.valor, 0);
  const compras = pagos.filter((l) => l.categoria === CATEGORIA_INSUMOS).reduce((s, l) => s + l.valor, 0);
  const nomeMes = (x: string) => new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(`${x}-15T12:00:00Z`));

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Resultado" description="Estimativa gerencial com o que está registrado no sistema. Não substitui a contabilidade." action={<BaixarCsv nome="resultado" linhas={[["Linha", "Valor"], ["Vendas pagas", vendas], ["Outras receitas", outras], ["Custo das mercadorias", -custo.total], ...despesas.map((d) => [d.categoria, -d.valor]), ["Resultado estimado", resultado], ["Entradas lançadas", entradas], ["Saídas pagas", -saidas]]} />} />
        <Chips ativo={mes} itens={[retrasado, anterior, atual].map((x) => ({ id: x, rotulo: nomeMes(x), href: `?mes=${x}` }))} />
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(300px,1fr)]">
          <Bloco titulo="Resultado do mês (competência)" detalhe="Vendas pela data do pedido; despesas pela data de vencimento.">
            <ul className={listaCls}>
              <Linha titulo="Vendas pagas" detalhe={`${plural(doMes.length, "pedido", "pedidos")}, com ${formatMoney(frete)} de frete cobrado; antes das taxas de pagamento`} fim={formatMoney(vendas)} />
              {outras > 0 && <Linha titulo="Outras receitas lançadas" fim={formatMoney(outras)} />}
              <Linha titulo="Custo das mercadorias (registrado na venda)" detalhe={itens ? `cobre ${Math.round(cobertura * 100)}% dos itens vendidos` : "sem vendas"} fim={custo.itens ? formatMoney(-custo.total) : "custo não informado"} />
              {despesas.map((d) => (
                <Linha key={d.categoria} titulo={d.categoria} fim={formatMoney(-d.valor)} />
              ))}
            </ul>
          </Bloco>
          <div className="min-w-0 space-y-4">
          <div className="rounded-mv border border-admin-border border-t-4 border-t-botao bg-admin-card p-5 shadow-(--mv-sombra)">
            <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-sit-pendente">Sobra estimada</p>
            <p className="mt-1 font-(family-name:--font-marca) text-4xl font-bold tabular-nums">{formatMoney(resultado)}</p>
            <p className="mt-2 text-sm">{cobertura < 0.95 ? "Parcial: falta custo em parte dos itens, o valor real é menor." : "Não inclui taxas de marketplace e de pagamento que não foram lançadas."}</p>
          </div>
          <Bloco titulo="Caixa lançado (realizado)" detalhe="Só o que foi marcado como pago nos lançamentos. Os repasses das vendas estão em Conciliação.">
            {!disponivel ? (
              <Vazio>Os lançamentos ainda não estão ligados neste banco.</Vazio>
            ) : (
              <ul className={listaCls}>
                <Linha titulo="Entradas lançadas" fim={formatMoney(entradas)} />
                <Linha titulo="Saídas pagas" detalhe={compras ? `inclui ${formatMoney(compras)} em compras de mercadoria` : undefined} fim={formatMoney(-saidas)} />
                <Linha titulo="Saldo dos lançamentos" fim={<span className="text-xl font-extrabold">{formatMoney(entradas - saidas)}</span>} erro={entradas < saidas} />
              </ul>
            )}
          </Bloco>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

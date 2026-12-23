"use client";

// Vendas feitas com promoção no site próprio, por campanha e produto, a partir do vínculo gravado na hora da venda.
import { useEffect, useState } from "react";
import { EmptyState, Panel } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { cn } from "@/lib/cn";
import { buscarComparativo, buscarResultados, type GrupoResultado, type Resultados as Dados } from "@/lib/data/promocoes-margem-client";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dia = (d: Date | string) => new Date(d).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
const un = (n: number) => `${n} ${n === 1 ? "unidade" : "unidades"}`;

function Grupo({ g, lojaId, de, ate }: { g: GrupoResultado; lojaId: string; de: Date; ate: Date }) {
  const [comparacao, setComparacao] = useState<Awaited<ReturnType<typeof buscarComparativo>> | "carregando" | "erro" | null>(null);
  const taxa = Number(g.taxa ?? 0);
  const contribuicao = Number(g.receita_com_custo) - Number(g.custo) - taxa;
  const completa = g.unidades_com_custo === g.unidades && g.unidades_sem_taxa === 0;

  async function comparar() {
    setComparacao("carregando");
    try {
      setComparacao(await buscarComparativo(lojaId, g.produto_id, de, ate));
    } catch (e) {
      console.error(e);
      setComparacao("erro");
    }
  }

  const dado = (titulo: string, valor: string, cor?: string) => (
    <div className="min-w-0 rounded-lg bg-admin-muted px-3 py-2">
      <dt className="text-xs font-semibold text-admin-muted-foreground">{titulo}</dt>
      <dd className={cn("mt-0.5 text-lg font-extrabold tabular-nums", cor)}>{valor}</dd>
    </div>
  );

  return (
    <Panel className="p-4 sm:p-5">
      <p className="text-xs font-semibold text-admin-muted-foreground">
        {g.promocao_nome} · {Number(g.percentual).toLocaleString("pt-BR")}%
      </p>
      <h3 className="text-lg font-extrabold leading-tight">
        {g.produto}
        {g.tamanho && ` (${g.tamanho})`}
      </h3>
      <dl className="mt-3 grid grid-cols-2 gap-2">
        {dado("Unidades na oferta", String(g.unidades))}
        {dado("Receita após desconto", brl(Number(g.receita)))}
        {dado("Desconto bancado pela loja", brl(Number(g.desconto)))}
        {dado(completa ? "Contribuição apurada" : "Contribuição estimada", g.unidades_com_custo > 0 ? brl(contribuicao) : "Sem custo", g.unidades_com_custo > 0 ? (contribuicao <= 0 ? "text-sit-erro" : "text-sit-pronto") : "text-sit-pendente")}
      </dl>
      <ul className="mt-3 space-y-1 text-xs text-admin-muted-foreground">
        <li>
          {g.unidades === 0
            ? "Nenhuma venda válida no período."
            : g.unidades_com_custo === g.unidades
              ? "Custo cadastrado em todas as unidades."
              : `Custo cadastrado em ${g.unidades_com_custo} de ${un(g.unidades)}; as demais ficam fora da contribuição.`}
        </li>
        {g.unidades_complemento_pago > 0 && <li>{un(g.unidades_complemento_pago)} com complemento pago, fora da contribuição (complemento não tem custo cadastrado).</li>}
        {g.unidades_com_custo > 0 &&
          (g.unidades_sem_taxa === 0 ? (
            <li>Taxa de pagamento descontada: {brl(taxa)}, estimada por rateio do valor do item dentro do pedido.</li>
          ) : (
            <li>
              Taxa de pagamento {g.unidades_taxa_aguardando > 0 ? "aguardando conciliação" : "sem registro"} em {un(g.unidades_sem_taxa)}: a contribuição está antes dessa taxa.
            </li>
          ))}
        {g.pedidos_cancelados > 0 && (
          <li>
            {g.pedidos_cancelados === 1 ? "1 pedido cancelado" : `${g.pedidos_cancelados} pedidos cancelados`} ({un(g.unidades_canceladas)}), fora dos valores acima.
            {g.estornos_feitos > 0 && ` Estorno confirmado: ${g.estornos_feitos}.`}
            {g.estornos_pendentes > 0 && ` Estorno pendente: ${g.estornos_pendentes}.`}
          </li>
        )}
      </ul>
      <div className="mt-3 border-t border-admin-border pt-3">
        {comparacao === null || comparacao === "carregando" ? (
          <Button variant="outline" className="h-11" disabled={comparacao === "carregando"} onClick={comparar}>
            Comparar com o período anterior
          </Button>
        ) : comparacao === "erro" ? (
          <p className="text-xs font-semibold text-sit-erro">Não deu pra comparar agora. Tente de novo mais tarde.</p>
        ) : comparacao.anterior.unidades === 0 ? (
          <p className="text-xs text-admin-muted-foreground">Sem vendas deste produto no site entre {dia(comparacao.anterior.de)} e {dia(comparacao.anterior.ate)}: não há base de comparação.</p>
        ) : (
          <div className="text-xs">
            <p><b>{dia(comparacao.atual.de)} a {dia(comparacao.atual.ate)}:</b> {un(comparacao.atual.unidades)}, {brl(Number(comparacao.atual.receita))}</p>
            <p><b>{dia(comparacao.anterior.de)} a {dia(comparacao.anterior.ate)}:</b> {un(comparacao.anterior.unidades)}, {brl(Number(comparacao.anterior.receita))}</p>
            <p className="mt-1 text-admin-muted-foreground">Todas as vendas do produto no site, com e sem oferta, nos mesmos dias da semana. É uma comparação entre períodos: a diferença pode ter outras causas além da promoção.</p>
          </div>
        )}
      </div>
    </Panel>
  );
}

export function Resultados({ lojaId, demonstracao }: { lojaId: string; demonstracao: boolean }) {
  const [dias, setDias] = useState(30);
  const [estado, setEstado] = useState<{ dados: Dados; de: Date; ate: Date; dias: number } | { erro: true; dias: number } | null>(null);

  useEffect(() => {
    if (demonstracao) return;
    let cancelado = false;
    // folga de 10 min: o relógio do aparelho pode estar atrás do banco e deixaria de fora a venda recém-paga
    const ate = new Date(Date.now() + 10 * 60e3);
    const de = new Date(ate.getTime() - dias * 864e5);
    buscarResultados(lojaId, de, ate)
      .then((dados) => !cancelado && setEstado({ dados, de, ate, dias }))
      .catch((e) => {
        console.error(e);
        if (!cancelado) setEstado({ erro: true, dias });
      });
    return () => {
      cancelado = true;
    };
  }, [lojaId, dias, demonstracao]);

  if (demonstracao) return <Panel className="p-8 text-center text-sm text-admin-muted-foreground">Demonstração: os resultados aparecem com as vendas reais da loja.</Panel>;

  const atual = estado?.dias === dias ? estado : null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-lg bg-admin-muted p-1">
          {[7, 30, 90].map((n) => (
            <button key={n} type="button" aria-pressed={dias === n} onClick={() => setDias(n)} className={cn("min-h-11 whitespace-nowrap rounded-md px-3 text-sm font-bold", dias === n ? "bg-navy-2 text-white" : "text-admin-muted-foreground hover:text-admin-foreground")}>
              {n} dias
            </button>
          ))}
        </div>
        {atual && "dados" in atual && (
          <p className="text-xs text-admin-muted-foreground">
            {dia(atual.de)} a {dia(atual.ate)} · pedidos do site com pagamento confirmado no período
          </p>
        )}
      </div>
      {!atual ? (
        <Panel className="p-8 text-center text-sm text-admin-muted-foreground">Carregando…</Panel>
      ) : "erro" in atual ? (
        <Panel className="p-8 text-center text-sm text-admin-muted-foreground">Os resultados não estão disponíveis agora. Tente de novo em instantes.</Panel>
      ) : (
        <>
          {atual.dados.grupos.length === 0 ? (
            <Panel>
              <EmptyState illustration="receipt" title="Nenhuma venda com promoção neste período" description="Quando um pedido do site for pago com desconto de promoção, ele aparece aqui." />
            </Panel>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {atual.dados.grupos.map((g) => (
                <Grupo key={`${g.promocao_id}|${g.percentual}|${g.promocao_nome}|${g.produto_id}|${g.tamanho}|${dias}`} g={g} lojaId={lojaId} de={atual.de} ate={atual.ate} />
              ))}
            </div>
          )}
          {(atual.dados.sem_vinculo.com_desconto > 0 || atual.dados.sem_vinculo.sem_registro > 0) && (
            <p className="rounded-lg bg-admin-muted px-4 py-3 text-xs">
              <b>Fora destes números:</b>
              {atual.dados.sem_vinculo.com_desconto > 0 && ` ${un(atual.dados.sem_vinculo.com_desconto)} com desconto mas sem vínculo confiável com uma campanha.`}
              {atual.dados.sem_vinculo.sem_registro > 0 && ` ${un(atual.dados.sem_vinculo.sem_registro)} de pedidos antigos, que não registravam o preço sem desconto.`}
            </p>
          )}
        </>
      )}
    </div>
  );
}

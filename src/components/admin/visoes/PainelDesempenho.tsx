import { Indicadores } from "@/components/admin/mesaviva/shared";
import { SeletorCanal } from "@/components/admin/mesaviva/seletor-canal";
import { NomeCanal } from "@/components/admin/mesaviva/origem-badge";
import { Bloco, Chips, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { Campo, campo } from "@/components/admin/visoes/forms";
import { Barras } from "@/components/admin/visoes/Barras";
import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { getPedidosParaRelatorio } from "@/lib/data/relatorios-admin";
import { contasParaNome, getIntegracoesDaLoja } from "@/lib/data/integracoes";
import { agrupar, janela, resumo, variacao } from "@/lib/operacao/analise";
import { nomeOrigem } from "@/lib/integracoes/origens";
import { formatMoney, plural } from "@/lib/format";
import { dataSP } from "@/lib/fuso";

export type BuscaDesempenho = { periodo?: string; datas?: string; de?: string; ate?: string; canal?: string; conta?: string };

/** Desempenho comercial por período, canal, conta e datas (Relatórios). */
export async function PainelDesempenho({ lojaId, q }: { lojaId: string; q: BuscaDesempenho }) {
  const [todos, integracoes] = await Promise.all([getPedidosParaRelatorio(lojaId), getIntegracoesDaLoja(lojaId)]);
  const j = janela(q.datas ? "custom" : (q.periodo ?? "30"), new Date(), q.de, q.ate);
  const contas = contasParaNome(integracoes);
  const filtrados = todos.filter((p) => (!q.canal || p.origem === q.canal) && (!q.conta || p.integracao_id === q.conta));
  const entre = (de: number, ate: number) => filtrados.filter((p) => Date.parse(p.criado_em) >= de && Date.parse(p.criado_em) < ate);
  const atual = entre(j.de, j.ate);
  const antes = entre(j.antesDe, j.antesAte);
  const [a, b] = [resumo(atual), resumo(antes)];
  // os dados vão até 90 dias atrás: sem a janela anterior inteira não há comparação honesta
  const compara = j.antesDe >= j.ate - 89 * 86_400_000;
  const contra = (x: number, y: number) => {
    const v = compara ? variacao(x, y) : null;
    return v === null ? "sem base de comparação" : `${v >= 0 ? "+" : ""}${Math.round(v * 100)}% sobre o período anterior`;
  };

  const porDia = j.ate - j.de > 36 * 3_600_000;
  const fmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", ...(porDia ? { day: "2-digit", month: "2-digit" } : { hour: "2-digit" }) });
  const serie = agrupar([...atual].sort((x, y) => (porDia ? Date.parse(x.criado_em) - Date.parse(y.criado_em) : fmt.format(new Date(x.criado_em)).localeCompare(fmt.format(new Date(y.criado_em))))), (p) => fmt.format(new Date(p.criado_em)));
  const canais = agrupar(atual, (p) => nomeOrigem(p.origem)).sort((x, y) => y.total - x.total);
  const modos = agrupar(atual, (p) => (p.origem === "proprio" ? (p.tipo_entrega === "entrega" ? "Entrega própria" : "Retirada") : p.origem === "balcao" ? "Balcão" : "Pedidos de marketplace")).sort((x, y) => y.total - x.total);
  const prods = new Map<string, { qtd: number; total: number }>();
  for (const p of atual)
    for (const i of p.itens) {
      const s = prods.get(i.nome) ?? { qtd: 0, total: 0 };
      prods.set(i.nome, { qtd: s.qtd + i.quantidade, total: s.total + i.quantidade * i.preco });
    }
  const top = [...prods].sort((x, y) => y[1].total - x[1].total).slice(0, 8);
  const link = (periodo: string) => `?${new URLSearchParams({ periodo, ...(q.canal ? { canal: q.canal } : {}), ...(q.conta ? { conta: q.conta } : {}) })}`;
  const linhas = (lista: { nome: string; pedidos: number; total: number }[]) =>
    lista.length === 0 ? (
      <Vazio>Sem vendas no período.</Vazio>
    ) : (
      <ul className={listaCls}>
        {lista.map((c) => (
          <Linha key={c.nome} titulo={<NomeCanal texto={c.nome} />} detalhe={`${plural(c.pedidos, "pedido", "pedidos")} · ticket ${formatMoney(c.total / c.pedidos)}`} fim={formatMoney(c.total)} />
        ))}
      </ul>
    );

  const csv = [["Dia", "Pedido (hora)", "Canal", "Valor"], ...atual.map((p) => [dataSP(new Date(p.criado_em)), p.criado_em, nomeOrigem(p.origem), p.valor_total])];

  return (
      <section className="space-y-6" aria-labelledby="desempenho">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 id="desempenho" className="text-2xl font-extrabold">Desempenho comercial</h1>
            <p className="text-sm text-admin-muted-foreground">Pedidos pagos, sem cancelados, no período escolhido.</p>
          </div>
          <BaixarCsv nome={`desempenho-${j.periodo}`} linhas={csv} />
        </div>
        <Chips ativo={j.periodo} itens={[["hoje", "Hoje"], ["ontem", "Ontem"], ["7", "7 dias"], ["30", "30 dias"]].map(([id, rotulo]) => ({ id, rotulo, href: link(id) }))} />
        <form method="get" className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="periodo" value={j.periodo} />
          <Campo rotulo="De" className="w-40"><input type="date" name="de" defaultValue={q.de} className={campo} /></Campo>
          <Campo rotulo="Até" className="w-40"><input type="date" name="ate" defaultValue={q.ate} className={campo} /></Campo>
          <Campo rotulo="Canal" className="w-44">
            <SeletorCanal
              rotulo="Canal"
              name="canal"
              className="w-full"
              defaultValue={q.canal ?? ""}
              opcoes={[{ valor: "", rotulo: "Todos" }, { valor: "proprio", rotulo: "Site próprio", origem: "proprio" }, { valor: "ifood", rotulo: "iFood", origem: "ifood" }, ...(integracoes.some((i) => i.provedor === "99food") || todos.some((p) => p.origem === "99food") ? [{ valor: "99food", rotulo: "99Food", origem: "99food" }] : [])]}
            />
          </Campo>
          {contas.length > 1 && (
            <Campo rotulo="Conta" className="w-48">
              <SeletorCanal
                rotulo="Conta"
                name="conta"
                className="w-full"
                defaultValue={q.conta ?? ""}
                opcoes={[{ valor: "", rotulo: "Todas" }, ...contas.map((c) => ({ valor: c.id, rotulo: c.nome_curto || c.merchant_nome || c.provedor, origem: c.provedor }))]}
              />
            </Campo>
          )}
          <button type="submit" name="datas" value="1" className="min-h-11 rounded-lg border border-admin-border bg-admin-card px-4 text-sm font-bold">Aplicar datas</button>
          <button type="submit" className="min-h-11 rounded-lg bg-botao px-4 text-sm font-bold text-botao-texto">Filtrar</button>
        </form>
        <Indicadores
          itens={[
            { rotulo: `Vendas · ${j.rotulo}`, valor: formatMoney(a.faturamento), detalhe: contra(a.faturamento, b.faturamento) },
            { rotulo: "Pedidos pagos", valor: a.pedidos, detalhe: contra(a.pedidos, b.pedidos) },
            { rotulo: "Ticket médio", valor: a.pedidos ? formatMoney(a.ticket) : "—", detalhe: contra(a.ticket, b.ticket) },
          ]}
        />
        <Bloco titulo={porDia ? "Vendas por dia" : "Vendas por hora"}>
          {serie.length === 0 ? <Vazio>Sem vendas no período.</Vazio> : <Barras itens={serie.map((s) => ({ rotulo: porDia ? s.nome : `${s.nome.replace(/\D/g, "")}h`, valor: s.total, legenda: formatMoney(s.total) }))} />}
        </Bloco>
        <div className="grid gap-6 lg:grid-cols-3">
          <Bloco titulo="Por canal">{linhas(canais)}</Bloco>
          <Bloco titulo="Por modalidade">{linhas(modos)}</Bloco>
          <Bloco titulo="Principais produtos">
            {top.length === 0 ? (
              <Vazio>Sem vendas no período.</Vazio>
            ) : (
              <ul className={listaCls}>
                {top.map(([nome, v]) => (
                  <Linha key={nome} titulo={nome} detalhe={plural(v.qtd, "unidade", "unidades")} fim={formatMoney(v.total)} />
                ))}
              </ul>
            )}
          </Bloco>
        </div>
      </section>
  );
}

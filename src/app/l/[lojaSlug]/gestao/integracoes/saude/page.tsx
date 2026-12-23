import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { NomeCanal } from "@/components/admin/mesaviva/origem-badge";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader } from "@/components/admin/mesaviva/shared";
import { Bloco, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getIntegracoesDaLoja } from "@/lib/data/integracoes";
import { getPedidosOperacao } from "@/lib/data/pedidos";
import { getDadosConciliacao, getResumoCanais } from "@/lib/data/conciliacao";
import { problemaDaConta } from "@/lib/operacao/canais";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { mockConciliacao, mockResumo } from "@/lib/mock/financas";
import { vazia } from "@/lib/mock/demo/modo";
import { somarDias } from "@/lib/financas/periodo";
import { dataSP } from "@/lib/fuso";
import { tempos } from "@/lib/operacao/visoes";
import { nomeOrigem } from "@/lib/integracoes/origens";
import { formatDataHora, formatMoney } from "@/lib/format";

export default async function SaudeCanais({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [contas, pedidos] = await Promise.all([getIntegracoesDaLoja(loja.id), getPedidosOperacao(loja.id)]);
  const base = `/l/${lojaSlug}/gestao`;
  const dia = dataSP(new Date());
  const [resumo, conciliacao] = await Promise.all([
    isSupabaseConfigured ? getResumoCanais(loja.id, null, somarDias(dia, -29), dia) : vazia(loja.id) ? null : mockResumo(),
    isSupabaseConfigured ? getDadosConciliacao(loja.id, null) : vazia(loja.id) ? null : mockConciliacao(),
  ]);
  const taxas = (resumo?.grupos ?? []).map((g) => ({ g, nome: `${nomeOrigem(g.canal)}${g.gateway ? ` · ${g.gateway.startsWith("mercado") ? "Mercado Pago" : g.gateway}` : ""}` }));
  const repasses = [...new Set((conciliacao?.repasses ?? []).map((r) => r.origem))].map((origem) => {
    const l = conciliacao!.repasses.filter((r) => r.origem === origem);
    const soma = (f: (r: (typeof l)[number]) => number | null) => (l.every((r) => f(r) === null) ? null : l.reduce((s, r) => s + (f(r) ?? 0), 0) / 100);
    return { origem, total: l.length, esperado: soma((r) => r.esperadoCentavos), confirmado: soma((r) => r.confirmadoCentavos), pendentes: l.filter((r) => r.status === "vencido" || r.status === "diferenca").length };
  });
  const canais = [...new Set(pedidos.map((p) => p.origem ?? "proprio"))].map((origem) => {
    const todos = pedidos.filter((p) => (p.origem ?? "proprio") === origem);
    const validos = todos.filter((p) => p.status !== "cancelado");
    const total = validos.reduce((s, p) => s + Number(p.valor_total), 0);
    return { origem, pedidos: validos.length, total, cancelados: todos.length - validos.length, preparo: tempos(validos.map((p) => [p.criado_em, p.pronto_em])).mediana };
  });
  const agora = new Date();
  const problema = (c: (typeof contas)[number]) => problemaDaConta(c, agora);

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Saúde dos canais" description="Estado real das contas conectadas e o desempenho de cada canal nos últimos 30 dias." action={<BaixarCsv nome="canais" linhas={[["Canal", "Pedidos", "Total", "Cancelados", "Preparo (mediana, min)"], ...canais.map((c) => [nomeOrigem(c.origem), c.pedidos, c.total, c.cancelados, c.preparo ?? ""])]} />} />
        <Bloco titulo="Contas">
          {contas.length === 0 ? (
            <Vazio>Nenhum marketplace conectado. O site próprio não depende de integração.</Vazio>
          ) : (
            <ul className={listaCls}>
              {contas.map((c) => (
                <Linha
                  key={c.id}
                  href={`${base}/integracoes`}
                  titulo={<NomeCanal texto={`${c.provedor === "ifood" ? "iFood" : "99Food"} · ${c.nome_curto || c.merchant_nome || "conta"}`} />}
                  detalhe={c.ultimo_polling_em ? `última consulta ${formatDataHora(c.ultimo_polling_em)}` : undefined}
                  fim={problema(c) ?? "funcionando"}
                  erro={!!problema(c)}
                />
              ))}
            </ul>
          )}
        </Bloco>
        <Bloco titulo="Comparação entre canais" detalhe="Taxas e repasses ficam em Financeiro, na conciliação.">
          {canais.length === 0 ? (
            <Vazio>Sem pedidos nos últimos 30 dias.</Vazio>
          ) : (
            <ul className={listaCls}>
              {canais.sort((a, b) => b.total - a.total).map((c) => (
                <Linha
                  key={c.origem}
                  titulo={<NomeCanal texto={nomeOrigem(c.origem)} />}
                  detalhe={`${c.pedidos} pedidos · ticket ${c.pedidos ? formatMoney(c.total / c.pedidos) : "—"} · ${c.cancelados} cancelados · ${c.preparo === null ? "tempo de preparo sem dados" : `preparo ${c.preparo} min (mediana)`}`}
                  fim={formatMoney(c.total)}
                />
              ))}
            </ul>
          )}
        </Bloco>
        <div className="grid gap-6 lg:grid-cols-2">
          <Bloco titulo="Taxas por canal (30 dias)" detalhe="Só taxas e comissões que o canal ou o gateway informaram.">
            {taxas.length === 0 ? (
              <Vazio>Sem vendas com dados de taxa.</Vazio>
            ) : (
              <ul className={listaCls}>
                {taxas.map(({ g, nome }) => (
                  <Linha key={g.chave} titulo={<NomeCanal texto={nome} />} detalhe={g.taxasPendentes ? `${g.taxasPendentes} venda(s) sem taxa informada` : `sobre ${formatMoney(g.brutoCentavos / 100)} em vendas`} fim={g.taxasPendentes >= g.pedidos && !g.taxasCentavos && !g.comissaoCentavos ? "não informado" : formatMoney((g.taxasCentavos + (g.comissaoCentavos ?? 0)) / 100)} />
                ))}
              </ul>
            )}
          </Bloco>
          <Bloco titulo="Repasses por origem" detalhe="Do que foi importado na conciliação.">
            {repasses.length === 0 ? (
              <Vazio>Nenhum extrato importado ainda.</Vazio>
            ) : (
              <ul className={listaCls}>
                {repasses.map((r) => (
                  <Linha key={r.origem} href={`${base}/financas?aba=conciliacao`} titulo={<NomeCanal texto={r.origem === "ifood" ? "iFood" : r.origem === "99food" ? "99Food" : r.origem === "banco" ? "Banco" : "Gateway de pagamento"} />} detalhe={`${r.total} repasses · confirmado ${r.confirmado === null ? "não informado" : formatMoney(r.confirmado)} · ${r.pendentes} a resolver`} fim={r.esperado === null ? "não informado" : formatMoney(r.esperado)} erro={r.pendentes > 0} />
                ))}
              </ul>
            )}
          </Bloco>
        </div>
        <Bloco titulo="Vínculos e pendências">
          <ul className={listaCls}>
            <Linha href={`${base}/integracoes/vinculos`} titulo="Vínculos de produtos, tamanhos e adicionais" fim="abrir" />
            <Linha href={`${base}/pedidos/ocorrencias`} titulo="Pedidos com pendência de estoque" fim={String(pedidos.filter((p) => p.estoque_pendente?.length).length)} />
          </ul>
        </Bloco>
      </div>
    </AppShell>
  );
}

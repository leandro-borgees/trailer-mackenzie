import { notFound } from "next/navigation";
import { NomeCanal } from "@/components/admin/mesaviva/origem-badge";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { Indicadores, PageHeader } from "@/components/admin/mesaviva/shared";
import { Bloco, Chips, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getBaseDeClientes } from "@/lib/data/clientes-base";
import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { getPedidosAdmin } from "@/lib/data/pedidos";
import { SEGMENTOS, segmento, type Segmento } from "@/lib/operacao/analise";
import { nomeOrigem } from "@/lib/integracoes/origens";
import { formatDataHora, formatMoney, plural } from "@/lib/format";

export default async function Segmentos({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<{ s?: string; c?: string }> }) {
  const { lojaSlug } = await params;
  const q = await searchParams;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const base = await getBaseDeClientes(loja.id);
  const agora = new Date();
  const por = (s: Segmento) => base.filter((c) => segmento(c, agora) === s);
  const atual: Segmento = q.s && q.s in SEGMENTOS ? (q.s as Segmento) : "recorrentes";
  const lista = por(atual).sort((a, b) => b.total - a.total);
  const perfil = q.c ? base.find((c) => c.id === q.c) : undefined;

  // histórico e preferidos só para cliente com conta no site (o de marketplace não tem identificador nos pedidos da tela)
  const pedidos = perfil?.origem === "proprio" ? (await getPedidosAdmin(loja.id)).filter((p) => p.cliente_id === perfil.id && p.status !== "cancelado") : [];
  const preferidos = new Map<string, number>();
  for (const p of pedidos) for (const i of p.itens) preferidos.set(i.nome_produto_no_momento, (preferidos.get(i.nome_produto_no_momento) ?? 0) + i.quantidade);

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader
          title="Segmentos de clientes"
         
          action={<BaixarCsv nome={`clientes-${atual}`} linhas={[["Nome", "Celular", "Canal", "Pedidos", "Total", "Último pedido"], ...lista.map((c) => [c.nome, c.celular ?? "", nomeOrigem(c.origem), c.pedidos, c.total, c.ultimo])]} />}
        />
        <Indicadores itens={(Object.keys(SEGMENTOS) as Segmento[]).map((s) => ({ rotulo: SEGMENTOS[s].rotulo, valor: por(s).length }))} />
        <Chips ativo={atual} itens={(Object.keys(SEGMENTOS) as Segmento[]).map((s) => ({ id: s, rotulo: SEGMENTOS[s].rotulo, href: `?s=${s}` }))} />
        {perfil && (
          <Bloco titulo={perfil.nome} detalhe={<span className="inline-flex flex-wrap items-center gap-x-1"><NomeCanal texto={nomeOrigem(perfil.origem)} />{` · ${plural(perfil.pedidos, "pedido", "pedidos")} · total ${formatMoney(perfil.total)} · ticket ${formatMoney(perfil.total / Math.max(1, perfil.pedidos))} · último ${formatDataHora(perfil.ultimo)}`}</span>}>
            {perfil.origem !== "proprio" ? (
              <Vazio>Cliente de marketplace: o canal não fornece contato nem histórico individual aqui.</Vazio>
            ) : (
              <div className="grid gap-6 md:grid-cols-2">
                <div>
                  <h3 className="font-extrabold">Mais pedidos</h3>
                  <ul className={listaCls}>
                    {[...preferidos].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([nome, n]) => (
                      <Linha key={nome} titulo={nome} fim={`${n}×`} />
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="font-extrabold">Histórico</h3>
                  <ul className={listaCls}>
                    {pedidos.slice(0, 8).map((p) => (
                      <Linha key={p.id} href={`/l/${lojaSlug}/gestao/pedidos?pedido=${p.id}`} titulo={formatDataHora(p.criado_em)} detalhe={p.itens.map((i) => `${i.quantidade}× ${i.nome_produto_no_momento}`).join(", ")} fim={formatMoney(Number(p.valor_total))} />
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </Bloco>
        )}
        <Bloco titulo={`${SEGMENTOS[atual].rotulo} (${lista.length})`} detalhe={`Critério: ${SEGMENTOS[atual].criterio}. Toque em um cliente para ver o perfil.`}>
          {lista.length === 0 ? (
            <Vazio>Ninguém neste grupo agora.</Vazio>
          ) : (
            <ul className={listaCls}>
              {lista.slice(0, 200).map((c) => (
                <Linha key={c.id} href={`?s=${atual}&c=${encodeURIComponent(c.id)}`} titulo={c.nome} detalhe={<span className="inline-flex flex-wrap items-center gap-x-1"><NomeCanal texto={nomeOrigem(c.origem)} />{` · ${plural(c.pedidos, "pedido", "pedidos")} · último ${formatDataHora(c.ultimo)}`}</span>} fim={formatMoney(c.total)} />
              ))}
            </ul>
          )}
        </Bloco>
      </div>
    </AppShell>
  );
}

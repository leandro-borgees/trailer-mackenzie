import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { Indicadores, PageHeader } from "@/components/admin/mesaviva/shared";
import { Bloco, Chips, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getClientesAdmin } from "@/lib/data/clientes-admin";
import { getClientesExternos } from "@/lib/data/clientes-externos";
import { getPedidosAdmin } from "@/lib/data/pedidos";
import { SEGMENTOS, segmento, type ClienteBase, type Segmento } from "@/lib/operacao/analise";
import { nomeOrigem } from "@/lib/integracoes/origens";
import { formatDataHora, formatMoney } from "@/lib/format";

export default async function Segmentos({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<{ s?: string; c?: string }> }) {
  const { lojaSlug } = await params;
  const q = await searchParams;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [site, externos] = await Promise.all([getClientesAdmin(loja.id), getClientesExternos(loja.id)]);
  const base: ClienteBase[] = [
    ...site.map((c) => ({ id: c.cliente_id, nome: c.nome, celular: c.celular || null, origem: "proprio", pedidos: c.pedidos, total: Number(c.total_gasto), primeiro: c.primeiro_pedido_em, ultimo: c.ultimo_pedido_em })),
    // telefone de marketplace é virtual: não serve para contato
    ...externos.map((c) => ({ id: `${c.origem}:${c.chave}`, nome: c.nome, celular: null, origem: c.origem, pedidos: c.pedidos, total: c.total_gasto, primeiro: c.primeiro_pedido_em, ultimo: c.ultimo_pedido_em })),
  ];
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
        <PageHeader title="Segmentos de clientes" description="Quem volta, quem sumiu e quem acabou de chegar. Nada é enviado por aqui." />
        <Indicadores itens={(Object.keys(SEGMENTOS) as Segmento[]).map((s) => ({ rotulo: SEGMENTOS[s].rotulo, valor: por(s).length }))} />
        <Chips ativo={atual} itens={(Object.keys(SEGMENTOS) as Segmento[]).map((s) => ({ id: s, rotulo: SEGMENTOS[s].rotulo, href: `?s=${s}` }))} />
        {perfil && (
          <Bloco titulo={perfil.nome} detalhe={`${nomeOrigem(perfil.origem)} · ${perfil.pedidos} pedidos · total ${formatMoney(perfil.total)} · ticket ${formatMoney(perfil.total / Math.max(1, perfil.pedidos))} · último ${formatDataHora(perfil.ultimo)}`}>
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
                <Linha key={c.id} href={`?s=${atual}&c=${encodeURIComponent(c.id)}`} titulo={c.nome} detalhe={`${nomeOrigem(c.origem)} · ${c.pedidos} pedidos · último ${formatDataHora(c.ultimo)}`} fim={formatMoney(c.total)} />
              ))}
            </ul>
          )}
        </Bloco>
      </div>
    </AppShell>
  );
}

import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader } from "@/components/admin/mesaviva/shared";
import { Bloco, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getIntegracoesDaLoja } from "@/lib/data/integracoes";
import { getPedidosOperacao } from "@/lib/data/pedidos";
import { tempos } from "@/lib/operacao/visoes";
import { nomeOrigem } from "@/lib/integracoes/origens";
import { formatDataHora, formatMoney } from "@/lib/format";

export default async function SaudeCanais({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [contas, pedidos] = await Promise.all([getIntegracoesDaLoja(loja.id), getPedidosOperacao(loja.id)]);
  const base = `/l/${lojaSlug}/gestao`;
  const agora = new Date().getTime();
  const canais = [...new Set(pedidos.map((p) => p.origem ?? "proprio"))].map((origem) => {
    const todos = pedidos.filter((p) => (p.origem ?? "proprio") === origem);
    const validos = todos.filter((p) => p.status !== "cancelado");
    const total = validos.reduce((s, p) => s + Number(p.valor_total), 0);
    return { origem, pedidos: validos.length, total, cancelados: todos.length - validos.length, preparo: tempos(validos.map((p) => [p.criado_em, p.pronto_em])).mediana };
  });
  // o 99Food não faz consulta periódica (avisa por webhook): só o iFood tem "última consulta"
  const problema = (c: (typeof contas)[number]) =>
    c.ultimo_erro || (c.status !== "conectada" ? "conta não conectada" : c.provedor === "ifood" && (!c.ultimo_polling_em || agora - Date.parse(c.ultimo_polling_em) > 3 * 60_000) ? "sem consulta há mais de 3 minutos" : null);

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
                  titulo={`${c.provedor === "ifood" ? "iFood" : "99Food"} · ${c.nome_curto || c.merchant_nome || "conta"}`}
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
                  titulo={nomeOrigem(c.origem)}
                  detalhe={`${c.pedidos} pedidos · ticket ${c.pedidos ? formatMoney(c.total / c.pedidos) : "—"} · ${c.cancelados} cancelados · ${c.preparo === null ? "tempo de preparo sem dados" : `preparo ${c.preparo} min (mediana)`}`}
                  fim={formatMoney(c.total)}
                />
              ))}
            </ul>
          )}
        </Bloco>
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

import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { origemExibida } from "@/lib/integracoes/origens";
import { OrigemBadge } from "@/components/admin/mesaviva/origem-badge";
import Link from "next/link";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getPedidosOperacao } from "@/lib/data/pedidos";
import { etapaDoPedido, prazoDoPedido } from "@/lib/pedidos/quadro";
import { itensAPreparar, numeroDoPedido, tempos } from "@/lib/operacao/visoes";
import { Indicadores, PageHeader } from "@/components/admin/mesaviva/shared";
import { AtualizaSozinho } from "@/components/admin/visoes/AtualizaSozinho";
import { Estacoes } from "@/components/admin/visoes/Estacoes";
import { getEstacoes } from "@/lib/data/operacao";
import { Bloco, Chips, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { dataSP } from "@/lib/fuso";
import { paraDepois } from "@/lib/operacao/agendados";
import { getTempoPreparoMinutos } from "@/lib/data/loja-config";
import { BotaoPronto } from "./BotaoPronto";
import { formatDataHora, plural } from "@/lib/format";

export default async function Producao({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<{ estacao?: string }> }) {
  const { lojaSlug } = await params;
  const escolhida = (await searchParams).estacao ?? "";
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [pedidos, produtos, preparoMin] = await Promise.all([getPedidosOperacao(loja.id), getEstacoes(loja.id), getTempoPreparoMinutos(loja.id)]);
  const estacoes = [...new Set(produtos.flatMap((p) => (p.estacao ? [p.estacao] : [])))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const estacaoDe = new Map(produtos.flatMap((p) => [[p.id, p.estacao], [p.nome, p.estacao]] as [string, string | null][]));
  const agora = new Date();
  const emPreparo = pedidos.filter((p) => etapaDoPedido(p) === "preparo");
  const agendados = emPreparo
    .filter((p) => paraDepois(p, agora, preparoMin))
    .sort((a, b) => Date.parse(a.origem_dados!.agendado_para!) - Date.parse(b.origem_dados!.agendado_para!));
  const preparo = emPreparo
    .filter((p) => !paraDepois(p, agora, preparoMin))
    .map((p) => (escolhida ? { ...p, itens: p.itens.filter((i) => (estacaoDe.get(i.produto_id ?? "") ?? estacaoDe.get(i.nome_produto_no_momento)) === escolhida) } : p))
    .filter((p) => p.itens.length > 0 || !escolhida)
    .sort((a, b) => (prazoDoPedido(a) ?? Date.parse(a.criado_em)) - (prazoDoPedido(b) ?? Date.parse(b.criado_em)));
  const prontos = pedidos.filter((p) => etapaDoPedido(p) === "pronto");
  const atrasados = preparo.filter((p) => (prazoDoPedido(p) ?? Infinity) < agora.getTime());
  const hoje = pedidos.filter((p) => dataSP(new Date(p.criado_em)) === dataSP(agora) && p.status !== "cancelado");
  const tempo = tempos(hoje.filter((p) => p.pronto_em && !p.origem_dados?.agendado_para).map((p) => [p.criado_em, p.pronto_em]));
  const itens = itensAPreparar(preparo);
  const base = `/l/${lojaSlug}/gestao/pedidos`;

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
    <div className="space-y-6">
      <AtualizaSozinho />
      <PageHeader title="Produção" action={<BaixarCsv nome="itens-a-preparar" linhas={[["Quantidade", "Item", "Detalhes", "Pedidos"], ...itens.map((i) => [i.quantidade, i.nome, i.detalhes.join(" · "), i.pedidos.length])]} />} />
      <Indicadores
        itens={[
          { rotulo: "Em preparo agora", valor: preparo.length, detalhe: plural(itens.reduce((s, i) => s + i.quantidade, 0), "item", "itens") },
          { rotulo: "Atrasados agora", valor: atrasados.length, situacao: atrasados.length ? "erro" : undefined },
          { rotulo: "Do pedido ao pronto, hoje", valor: tempo.mediana === null ? "—" : `${tempo.mediana} min`, detalhe: tempo.amostra ? `mediana de ${tempo.amostra}; 9 em 10 em até ${tempo.p90} min` : "sem horários hoje" },
        ]}
      />
      {estacoes.length > 0 && <Chips ativo={escolhida} itens={[{ id: "", rotulo: "Todas as estações", href: "?" }, ...estacoes.map((e) => ({ id: e, rotulo: e, href: `?estacao=${encodeURIComponent(e)}` }))]} />}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Bloco titulo="Itens a preparar">
          {itens.length === 0 ? (
            <Vazio>Nada em preparo agora.</Vazio>
          ) : (
            <ul className={listaCls}>
              {itens.map((i) => (
                <Linha
                  key={i.chave}
                  titulo={<><span className="mr-3 inline-block min-w-10 text-xl font-extrabold tabular-nums">{i.quantidade}×</span>{i.nome}</>}
                  detalhe={i.detalhes.join(" · ") || undefined}
                  fim={`${i.pedidos.length} ${i.pedidos.length === 1 ? "pedido" : "pedidos"}`}
                />
              ))}
            </ul>
          )}
        </Bloco>
        <div className="space-y-6">
          <Bloco titulo="Ordem de saída">
            {preparo.length === 0 ? (
              <Vazio>Fila de preparo vazia.</Vazio>
            ) : (
              <ul className={listaCls}>
                {preparo.map((p) => {
                  const prazo = prazoDoPedido(p);
                  const resta = prazo === null ? null : Math.round((prazo - agora.getTime()) / 60_000);
                  return (
                    <Linha
                      key={p.id}
                      href={`${base}?pedido=${p.id}`}
                      titulo={<span className="inline-flex flex-wrap items-center gap-x-2"><OrigemBadge origem={origemExibida(p)} altura={16} limpo />{numeroDoPedido(p)} · {p.cliente_nome}</span>}
                      detalhe={p.itens.map((i) => `${i.quantidade}× ${i.nome_produto_no_momento}`).join(", ")}
                      fim={resta === null ? "sem prazo" : resta < 0 ? `atrasado ${-resta} min` : `${resta} min`}
                      erro={resta !== null && resta < 0}
                      // com filtro de estação os itens estão cortados: não dá pra dizer que o pedido inteiro ficou pronto
                      acao={escolhida ? undefined : <BotaoPronto pedidoId={p.id} origem={p.origem} rotulo={`${numeroDoPedido(p)} ${p.cliente_nome}`} />}
                    />
                  );
                })}
              </ul>
            )}
          </Bloco>
          {agendados.length > 0 && (
            <Bloco titulo="Agendados">
              <ul className={listaCls}>
                {agendados.map((p) => (
                  <Linha key={p.id} href={`${base}?pedido=${p.id}`} titulo={<span className="inline-flex flex-wrap items-center gap-x-2"><OrigemBadge origem={origemExibida(p)} altura={16} limpo />{numeroDoPedido(p)} · {p.cliente_nome}</span>} detalhe={p.itens.map((i) => `${i.quantidade}× ${i.nome_produto_no_momento}`).join(", ")} fim={formatDataHora(p.origem_dados!.agendado_para!)} />
                ))}
              </ul>
            </Bloco>
          )}
          <Bloco titulo="Prontos aguardando" acao={<Link href={`/l/${lojaSlug}/gestao/entregas`} className="text-sm font-bold underline">Ver Entregas</Link>}>
            {prontos.length === 0 ? (
              <Vazio>Nenhum pedido pronto esperando.</Vazio>
            ) : (
              <ul className={listaCls}>
                {prontos.map((p) => (
                  <Linha key={p.id} href={`${base}?pedido=${p.id}`} titulo={<span className="inline-flex flex-wrap items-center gap-x-2"><OrigemBadge origem={origemExibida(p)} altura={16} limpo />{numeroDoPedido(p)} · {p.cliente_nome}</span>} fim={p.pronto_em ? `há ${Math.max(0, Math.round((agora.getTime() - Date.parse(p.pronto_em)) / 60_000))} min` : undefined} />
                ))}
              </ul>
            )}
          </Bloco>
        </div>
      </div>
      {produtos.length > 0 && <Estacoes produtos={produtos} sugestoes={estacoes} />}
    </div>
    </AppShell>
  );
}

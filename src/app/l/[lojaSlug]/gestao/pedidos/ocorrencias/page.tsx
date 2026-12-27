import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { NomeCanal, OrigemBadge } from "@/components/admin/mesaviva/origem-badge";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getIntegracoesDaLoja } from "@/lib/data/integracoes";
import { problemaDaConta } from "@/lib/operacao/canais";
import { getPedidosOperacao } from "@/lib/data/pedidos";
import { getDisputasPendentes } from "@/lib/data/disputas";
import { etapaDoPedido, prazoDoPedido } from "@/lib/pedidos/quadro";
import { origemExibida } from "@/lib/integracoes/origens";
import { quemCancelou } from "@/lib/operacao/analise";
import { numeroDoPedido } from "@/lib/operacao/visoes";
import { Indicadores, PageHeader } from "@/components/admin/mesaviva/shared";
import { AtualizaSozinho } from "@/components/admin/visoes/AtualizaSozinho";
import { Bloco, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "@/lib/fuso";
import { duracao, formatDataHora, formatMoney } from "@/lib/format";
import type { PedidoAdmin } from "@/lib/types";

export default async function Ocorrencias({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [pedidos, disputas, contas] = await Promise.all([getPedidosOperacao(loja.id), getDisputasPendentes(loja.id), getIntegracoesDaLoja(loja.id)]);
  const agora = new Date();
  const falhas = contas.map((c) => ({ c, erro: problemaDaConta(c, agora) })).filter((f) => f.erro);
  const inicio = addDias(inicioDoDiaSPemUTC(dataSP(agora)), -29).getTime();
  const base = `/l/${lojaSlug}/gestao/pedidos`;
  const emDisputa = pedidos.filter((p) => disputas.some((d) => d.pedido_id === p.id));
  const atrasados = pedidos.filter((p) => etapaDoPedido(p) && (prazoDoPedido(p) ?? Infinity) < agora.getTime());
  const estoque = pedidos.filter((p) => p.estoque_pendente?.length || p.sem_cobertura?.length);
  const cancelados = pedidos.filter((p) => p.status === "cancelado" && Date.parse(p.criado_em) >= inicio);

  const daLoja = cancelados.filter((p) => quemCancelou(p) === "loja");
  const deFora = cancelados.filter((p) => quemCancelou(p) === "outros");
  const motivo = (p: PedidoAdmin) => p.origem_dados?.cancelamento?.motivo || "motivo não informado";
  const lista = (itens: PedidoAdmin[], vazio: string, detalhe: (p: PedidoAdmin) => string, fim: (p: PedidoAdmin) => string) =>
    itens.length === 0 ? (
      <Vazio>{vazio}</Vazio>
    ) : (
      <ul className={listaCls}>
        {itens.map((p) => (
          <Linha key={p.id} href={`${base}?pedido=${p.id}`} titulo={
            <span className="inline-flex max-w-full items-center gap-2">
              <OrigemBadge origem={origemExibida(p)} altura={16} limpo />
              <span className="min-w-0 break-words">{`${numeroDoPedido(p)} · ${p.cliente_nome}`}</span>
            </span>
          } detalhe={detalhe(p)} fim={fim(p)} />
        ))}
      </ul>
    );

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
    <div className="space-y-6">
      <AtualizaSozinho />
      <PageHeader title="Ocorrências" action={<BaixarCsv nome="ocorrencias" linhas={[["Ocorrência", "Pedido", "Cliente", "Criado", "Valor"], ...([["Pediu cancelar", emDisputa], ["Atrasado", atrasados], ["Estoque", estoque], ["Recusado pela loja", daLoja], ["Cancelado", deFora]] as const).flatMap(([tipo, l]) => l.map((p) => [tipo, numeroDoPedido(p), p.cliente_nome, p.criado_em, Number(p.valor_total)]))]} />} />
      <Indicadores
        itens={[
          { rotulo: "Cliente pediu cancelar", valor: emDisputa.length, situacao: emDisputa.length ? "erro" : undefined },
          { rotulo: "Atrasados agora", valor: atrasados.length, situacao: atrasados.length ? "erro" : undefined },
          { rotulo: "Estoque a resolver", valor: estoque.length, situacao: estoque.length ? "preparo" : undefined },
          { rotulo: "Cancelados em 30 dias", valor: cancelados.length, detalhe: formatMoney(cancelados.reduce((s, p) => s + Number(p.valor_total), 0)) },
        ]}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Bloco titulo="Precisa de resposta">{lista(emDisputa, "Nenhum pedido de cancelamento pendente.", () => "Cancelamento pedido pelo cliente", (p) => formatMoney(Number(p.valor_total)))}</Bloco>
        <Bloco titulo="Atrasados">{lista(atrasados, "Nenhum atraso agora.", () => "Passou do prazo de preparo", (p) => duracao(Math.round((agora.getTime() - (prazoDoPedido(p) ?? 0)) / 60_000)))}</Bloco>
        <Bloco titulo="Estoque">{lista(estoque, "Nenhuma pendência de estoque nos pedidos.", (p) => [...(p.estoque_pendente ?? []).map((n) => `sem vínculo: ${n}`), ...(p.sem_cobertura ?? []).map((n) => `saldo negativo: ${n}`)].join(" · "), (p) => formatDataHora(p.criado_em))}</Bloco>
        <Bloco titulo="Falhas de integração" detalhe="Estado atual das contas conectadas.">
          {falhas.length === 0 ? (
            <Vazio>Nenhuma falha nas integrações.</Vazio>
          ) : (
            <ul className={listaCls}>
              {falhas.map(({ c, erro }) => (
                <Linha key={c.id} href={`/l/${lojaSlug}/gestao/integracoes`} titulo={<NomeCanal texto={`${c.provedor === "ifood" ? "iFood" : "99Food"} · ${c.nome_curto || c.merchant_nome || "conta"}`} />} detalhe={erro} fim="ver canal" erro />
              ))}
            </ul>
          )}
        </Bloco>
        <Bloco titulo={`Recusados pela loja (${daLoja.length})`} detalhe="Cancelados pelo seu painel ou pela loja no canal, nos últimos 30 dias.">{lista(daLoja.slice(0, 40), "Nenhum nos últimos 30 dias.", motivo, (p) => formatDataHora(p.criado_em))}</Bloco>
        <Bloco titulo={`Cancelados pelo cliente ou canal (${deFora.length})`} detalhe="Inclui os que o canal não disse quem cancelou.">{lista(deFora.slice(0, 40), "Nenhum nos últimos 30 dias.", motivo, (p) => formatDataHora(p.criado_em))}</Bloco>
      </div>
    </div>
    </AppShell>
  );
}

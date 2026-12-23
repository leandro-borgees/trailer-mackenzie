import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { origemExibida } from "@/lib/integracoes/origens";
import { OrigemBadge } from "@/components/admin/mesaviva/origem-badge";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getPedidosOperacao } from "@/lib/data/pedidos";
import { etapaDoPedido } from "@/lib/pedidos/quadro";
import { modalidade, rotuloModalidade, situacaoPronto } from "@/lib/pedidos/expedicao";
import { numeroDoPedido, tempos } from "@/lib/operacao/visoes";
import { Indicadores, PageHeader } from "@/components/admin/mesaviva/shared";
import { MapaEntregasCliente } from "@/components/admin/visoes/MapaEntregasCliente";
import type { PontoMapa } from "@/components/admin/visoes/MapaEntregas";
import { getPosicoesEntrega } from "@/lib/data/operacao";
import { AtualizaSozinho } from "@/components/admin/visoes/AtualizaSozinho";
import { Bloco, Chips, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "@/lib/fuso";
import { formatHora, formatMoney } from "@/lib/format";
import type { PedidoAdmin } from "@/lib/types";

const PERIODOS = { "1": "Hoje", "7": "7 dias", "30": "30 dias" } as const;

export default async function Entregas({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<{ dias?: string }> }) {
  const { lojaSlug } = await params;
  const { dias: pedido } = await searchParams;
  const dias = pedido === "7" || pedido === "30" ? pedido : "1";
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const pedidos = await getPedidosOperacao(loja.id);
  const agora = new Date();
  const inicio = addDias(inicioDoDiaSPemUTC(dataSP(agora)), -(Number(dias) - 1)).getTime();
  const prontos = pedidos.filter((p) => etapaDoPedido(p) === "pronto");
  const rota = pedidos.filter((p) => etapaDoPedido(p) === "entrega");
  const retiradas = prontos.filter((p) => modalidade(p) === "retirada");
  const coleta = prontos.filter((p) => modalidade(p) !== "retirada");
  const concluidos = pedidos.filter((p) => p.status === "retirado" && Date.parse(p.concluido_em || p.criado_em) >= inicio);
  const entregues = concluidos.filter((p) => modalidade(p) !== "retirada");
  const coletaT = tempos(entregues.map((p) => [p.pronto_em, p.saiu_em]));
  const rotaT = tempos(entregues.map((p) => [p.saiu_em, p.concluido_em]));
  const frete = concluidos.reduce((s, p) => s + Number(p.taxa_entrega ?? 0), 0);
  const base = `/l/${lojaSlug}/gestao/pedidos`;
  const posicoes = await getPosicoesEntrega(loja.id, rota.map((p) => p.id));
  const pontos: PontoMapa[] = [...coleta, ...rota].flatMap((p) => {
    const e = p.endereco_entrega;
    const titulo = `${numeroDoPedido(p)} · ${p.cliente_nome}`;
    const destino: PontoMapa[] = typeof e?.lat === "number" && typeof e.lng === "number" ? [{ lat: e.lat, lng: e.lng, tipo: "destino", rotulo: titulo }] : [];
    const moto = posicoes.entregadores.get(p.id);
    return moto ? [...destino, { ...moto, tipo: "entregador" as const, rotulo: `Entregador de ${titulo}` }] : destino;
  });
  if (posicoes.loja && pontos.length) pontos.unshift({ ...posicoes.loja, tipo: "loja", rotulo: loja.nome });
  const desde = (iso?: string | null) => (iso ? `há ${Math.max(0, Math.round((agora.getTime() - Date.parse(iso)) / 60_000))} min` : undefined);

  const lista = (itens: PedidoAdmin[], vazio: string, fim: (p: PedidoAdmin) => string | undefined, detalhe: (p: PedidoAdmin) => string) =>
    itens.length === 0 ? (
      <Vazio>{vazio}</Vazio>
    ) : (
      <ul className={listaCls}>
        {itens.map((p) => (
          <Linha key={p.id} href={`${base}?pedido=${p.id}`} titulo={<span className="inline-flex flex-wrap items-center gap-x-2"><OrigemBadge origem={origemExibida(p)} altura={16} limpo />{numeroDoPedido(p)} · {p.cliente_nome}</span>} detalhe={detalhe(p)} fim={fim(p)} />
        ))}
      </ul>
    );

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
    <div className="space-y-6">
      <AtualizaSozinho />
      <PageHeader title="Entregas e retiradas" description="O que está pronto, na rua ou esperando no balcão. As ações continuam dentro do pedido." action={<BaixarCsv nome="entregas" linhas={[["Pedido", "Cliente", "Situação", "Modalidade", "Criado", "Valor"], ...[...coleta, ...rota, ...retiradas, ...concluidos].map((p) => [numeroDoPedido(p), p.cliente_nome, p.status, rotuloModalidade(p), p.criado_em, Number(p.valor_total)])]} />} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Bloco titulo={`Para sair (${coleta.length})`}>{lista(coleta, "Nada esperando entregador.", (p) => desde(p.pronto_em), situacaoPronto)}</Bloco>
        <Bloco titulo={`Na rua (${rota.length})`}>{lista(rota, "Nenhuma entrega em rota.", (p) => desde(p.saiu_em), rotuloModalidade)}</Bloco>
        <Bloco titulo={`Retirada no balcão (${retiradas.length})`}>{lista(retiradas, "Ninguém para retirar agora.", (p) => desde(p.pronto_em), () => "Aguardando cliente")}</Bloco>
      </div>
      <Bloco titulo="Mapa das entregas" detalhe="Loja, endereços que faltam entregar e a posição do entregador quando o rastreio está ligado.">
        {pontos.length === 0 ? <Vazio>Nenhuma entrega com localização para mostrar agora.</Vazio> : <MapaEntregasCliente pontos={pontos} />}
      </Bloco>
      <Chips ativo={dias} itens={Object.entries(PERIODOS).map(([id, rotulo]) => ({ id, rotulo, href: `?dias=${id}` }))} />
      <Indicadores
        itens={[
          { rotulo: "Concluídos", valor: concluidos.length, detalhe: `${entregues.length} entregas, ${concluidos.length - entregues.length} retiradas` },
          { rotulo: "Pronto até sair", valor: coletaT.mediana === null ? "—" : `${coletaT.mediana} min`, detalhe: `mediana, ${coletaT.amostra} de ${coletaT.total} com horário` },
          { rotulo: "Saiu até entregar", valor: rotaT.mediana === null ? "—" : `${rotaT.mediana} min`, detalhe: `mediana, ${rotaT.amostra} de ${rotaT.total} com horário` },
          { rotulo: "Frete cobrado", valor: formatMoney(frete) },
        ]}
      />
      <Bloco titulo={`Concluídos: ${PERIODOS[dias].toLowerCase()}`} detalhe="Os 30 mais recentes. Pedido antigo sem hora de conclusão entra pela data do pedido.">
        {lista(concluidos.slice(0, 30), "Nenhum pedido concluído no período.", (p) => (p.concluido_em ? formatHora(p.concluido_em) : undefined), rotuloModalidade)}
      </Bloco>
    </div>
    </AppShell>
  );
}

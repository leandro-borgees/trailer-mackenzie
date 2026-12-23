import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { AtualizaSozinho } from "@/components/admin/visoes/AtualizaSozinho";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getPedidosOperacao } from "@/lib/data/pedidos";
import { getOcorrenciasEntrega, getPosicoesEntrega } from "@/lib/data/operacao";
import { entregasAtivas } from "@/lib/entrega/central";
import { OCORRENCIAS } from "@/lib/entrega/ocorrencias";
import { pontoDe } from "@/lib/entrega/links";
import { calcularRota } from "@/lib/entrega/rota";
import { origemExibida } from "@/lib/integracoes/origens";
import { etapaDoPedido } from "@/lib/pedidos/quadro";
import { modalidade, rotuloModalidade, situacaoPronto, temSaidaDaLoja } from "@/lib/pedidos/expedicao";
import { numeroDoPedido, tempos } from "@/lib/operacao/visoes";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "@/lib/fuso";
import { CentralEntregas, type ItemEntrega } from "./CentralEntregas";

export default async function Entregas({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<{ periodo?: string }> }) {
  const { lojaSlug } = await params;
  const periodo = [7, 30].includes(Number((await searchParams).periodo)) ? Number((await searchParams).periodo) : 1;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const pedidos = await getPedidosOperacao(loja.id);
  const agora = new Date().getTime();
  const hoje = inicioDoDiaSPemUTC(dataSP(new Date(agora))).getTime();
  const ontem = addDias(new Date(hoje), -1).getTime();
  const ativas = entregasAtivas(pedidos, agora);
  const emRota = ativas.filter((e) => e.situacao === "rota").map((e) => e.pedido.id);
  const [posicoes, ocorrencias] = await Promise.all([getPosicoesEntrega(loja.id, emRota), getOcorrenciasEntrega(emRota)]);

  const entregues = pedidos.filter((p) => p.status === "retirado" && modalidade(p) !== "retirada" && p.concluido_em);
  const entre = (de: number, ate: number) => entregues.filter((p) => Date.parse(p.concluido_em!) >= de && Date.parse(p.concluido_em!) < ate);
  const doPeriodo = entre(addDias(new Date(hoje), 1 - periodo).getTime(), agora + 1);
  const rotaT = tempos(doPeriodo.map((p) => [p.saiu_em, p.concluido_em]));

  const itens: ItemEntrega[] = await Promise.all(
    ativas.map(async ({ pedido: p, situacao, prazo, atrasadaMin }) => {
      const destino = pontoDe(p.endereco_entrega);
      const moto = posicoes.entregadores.get(p.id) ?? null;
      return {
        id: p.id,
        numero: numeroDoPedido(p),
        cliente: p.cliente_nome,
        telefone: p.cliente_celular ?? null,
        origem: origemExibida(p) ?? "proprio",
        situacao,
        rotuloSituacao: situacao === "rota" ? "Em rota" : situacao === "coleta" ? situacaoPronto(p) : "Em preparo",
        modalidade: rotuloModalidade(p),
        responsavel: p.entrega_dados?.responsavel ?? null,
        prazo,
        atrasadaMin,
        destino,
        semPonto: !destino,
        entregador: moto,
        rota: moto && destino ? ((await calcularRota(moto, destino))?.linha ?? null) : null,
        rastreioProprio: situacao === "rota" && temSaidaDaLoja(p) && p.tipo_entrega === "entrega",
        ocorrencias: (ocorrencias[p.id] ?? []).map((m) => OCORRENCIAS[m as keyof typeof OCORRENCIAS] ?? m),
        pedido: p,
      };
    }),
  );

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <AtualizaSozinho segundos={15} />
      <CentralEntregas
        lojaSlug={lojaSlug}
        itens={itens}
        pontoLoja={posicoes.loja ? { ...posicoes.loja, nome: loja.nome } : null}
        agora={agora}
        periodo={periodo}
        entregues={doPeriodo.length}
        entreguesOntem={periodo === 1 ? entre(ontem, agora - 86_400_000).length : null}
        mediana={rotaT.mediana}
        amostra={`${rotaT.amostra} de ${rotaT.total} com horário`}
        retiradas={pedidos.filter((p) => etapaDoPedido(p) === "pronto" && modalidade(p) === "retirada").map((p) => ({ id: p.id, numero: numeroDoPedido(p), cliente: p.cliente_nome }))}
        csv={[["Pedido", "Cliente", "Situação", "Modalidade", "Criado", "Valor"], ...[...ativas.map((e) => e.pedido), ...doPeriodo].map((p) => [numeroDoPedido(p), p.cliente_nome, p.status, rotuloModalidade(p), p.criado_em, Number(p.valor_total)])]}
      />
    </AppShell>
  );
}

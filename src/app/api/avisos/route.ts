import { NextResponse } from "next/server";
import { adminDaRota } from "@/lib/loja/admin-da-rota";
import { modoDemo, vazia } from "@/lib/mock/demo/modo";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getPedidosOperacao } from "@/lib/data/pedidos";
import { getProdutos } from "@/lib/data/produtos";
import { getConfigAbertura } from "@/lib/data/loja-config";
import { getDisputasPendentes } from "@/lib/data/disputas";
import { getClientesAdmin } from "@/lib/data/clientes-admin";
import { getDadosPico } from "@/lib/data/pico";
import { avaliar, emRisco, faixasDisponiveis, minutoLocal, picoSugerido, rotuloFaixa } from "@/lib/estoque/pico";
import { aguardandoColeta, itensDeAtencao } from "@/lib/pedidos/quadro";
import { resumoDoDia } from "@/lib/dashboard/resumo-dia";
import { dentroDoHorario, normalizarHorario } from "@/lib/loja/horario";
import { dataSP } from "@/lib/fuso";
import { avisos } from "@/lib/assistente/avisos";

/** Cada leitura é independente: a que falhar some do resumo, sem derrubar as outras. */
const tentar = async <T,>(f: () => Promise<T>, reserva: T) => {
  try {
    return await f();
  } catch (e) {
    console.error("[avisos]", e);
    return reserva;
  }
};

// histórico e clientes mudam devagar e são leituras grandes: valem por 30 min nesta instância
const cache = new Map<string, { ate: number; valor: unknown }>();
async function guardado<T>(chave: string, ler: () => Promise<T>): Promise<T> {
  const atual = cache.get(chave);
  if (atual && atual.ate > Date.now()) return atual.valor as T;
  const valor = await ler();
  cache.set(chave, { ate: Date.now() + 30 * 60_000, valor });
  return valor;
}

export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("loja") ?? "";
  let lojaId: string;
  if (modoDemo) {
    const loja = await getLojaPorSlug(slug);
    if (!loja) return NextResponse.json({ error: "Loja não encontrada." }, { status: 404 });
    lojaId = loja.id;
  } else {
    const acesso = await adminDaRota(slug);
    if ("erro" in acesso) return acesso.erro;
    lojaId = acesso.lojaId;
  }

  const agora = Date.now();
  const [pedidos, produtos, abertura, disputas, clientes, pico] = await Promise.all([
    tentar(() => getPedidosOperacao(lojaId), []),
    tentar(() => getProdutos(lojaId, { incluirRascunhos: true }), []),
    tentar(() => getConfigAbertura(lojaId), null),
    tentar(() => getDisputasPendentes(lojaId), []),
    guardado(`clientes:${lojaId}`, () => tentar(() => getClientesAdmin(lojaId), [])),
    modoDemo || vazia(lojaId) ? null : guardado(`pico:${lojaId}`, () => getDadosPico(lojaId)),
  ]);

  let itensEmRisco = null;
  if (pico?.disponivel) {
    const local = minutoLocal(agora, pico.fuso);
    const faixa = picoSugerido(faixasDisponiveis(pico.horario, local), pico.pedidos, local);
    // só avisa do pico que está perto: depois disso ainda dá tempo de sobra
    if (faixa && faixa.ini - local < 6 * 60) {
      const nomes = avaliar(pico.produtos, pico.pedidos, faixa, local).filter(emRisco).map((i) => i.nome);
      if (nomes.length) itensEmRisco = { nomes, faixa: rotuloFaixa(faixa, local) };
    }
  }

  const dia = resumoDoDia(pedidos, agora);
  const lista = avisos(
    {
      dia: dataSP(new Date(agora)),
      atrasados: itensDeAtencao(pedidos, [], {}, agora).filter((i) => i.tipo === "atrasado").map((i) => i.pedidoId),
      disputas: disputas.map((d) => d.pedido_id ?? "sem-pedido"),
      semColeta: pedidos.filter(aguardandoColeta).map((p) => p.id),
      // chave desligada dentro do horário cadastrado; sem horário não há como afirmar
      fechadaNoHorario: !!abertura && !abertura.aberto && !!abertura.horario_funcionamento && dentroDoHorario(normalizarHorario(abertura.horario_funcionamento), abertura.endereco_uf, new Date(agora)),
      itensEmRisco,
      pausados: produtos.filter((p) => p.ativo && !p.rascunho && !p.disponivel_hoje).map((p) => p.nome),
      rascunhos: produtos.filter((p) => p.rascunho).map((p) => p.id),
      vendasHoje: dia.hoje.faturamento,
      vendasOntem: dia.ontem.faturamento,
      clientesSumidos: clientes.filter((c) => agora - Date.parse(c.ultimo_pedido_em) > 30 * 86_400_000).length,
    },
    `/l/${slug}/gestao`,
  );
  return NextResponse.json({ avisos: lista, pedidosHoje: dia.hoje.pedidos, faturamentoHoje: dia.hoje.faturamento });
}

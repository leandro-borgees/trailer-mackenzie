// Números da Visão geral, a partir dos pedidos pagos. "Ontem" vai só até a mesma hora de hoje,
// pra comparar iguais. Tudo no fuso de Brasília.
import { dataSP } from "../fuso";
import { origemExibida } from "../integracoes/origens";
import type { PedidoAdmin } from "../types";

const DIA = 86_400_000;
const horaSP = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" });

export interface NumerosDoDia {
  faturamento: number;
  pedidos: number;
  ticket: number | null;
  /** mediana, em minutos, de pedido feito até pronto */
  preparo: number | null;
}

function mediana(valores: number[]): number | null {
  if (!valores.length) return null;
  const v = [...valores].sort((a, b) => a - b);
  const m = v.length >> 1;
  return Math.round(v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2);
}

function numeros(lista: PedidoAdmin[]): NumerosDoDia {
  const faturamento = lista.reduce((s, p) => s + p.valor_total, 0);
  return {
    faturamento,
    pedidos: lista.length,
    ticket: lista.length ? faturamento / lista.length : null,
    preparo: mediana(lista.flatMap((p) => (p.pronto_em && !p.origem_dados?.agendado_para ? [(Date.parse(p.pronto_em) - Date.parse(p.criado_em)) / 60_000] : []))),
  };
}

export function resumoDoDia(pedidos: PedidoAdmin[], agora: number) {
  const hojeStr = dataSP(new Date(agora));
  const ontemStr = dataSP(new Date(agora - DIA));
  const pagos = pedidos.filter((p) => p.status !== "cancelado" && p.status !== "aguardando_pagamento" && !p.recebimento_pendente);
  const hoje = pagos.filter((p) => dataSP(new Date(p.criado_em)) === hojeStr);
  const ontem = pagos.filter((p) => dataSP(new Date(p.criado_em)) === ontemStr);
  const ontemAteAgora = ontem.filter((p) => Date.parse(p.criado_em) <= agora - DIA);

  const hora = (p: PedidoAdmin) => Number(horaSP.format(new Date(p.criado_em)));
  const horas = [...hoje, ...ontem].map(hora);
  const agoraHora = Number(horaSP.format(new Date(agora)));
  const de = Math.min(10, agoraHora, ...horas);
  const ate = Math.max(22, agoraHora, ...horas);
  const soma = (lista: PedidoAdmin[], h: number) => lista.filter((p) => hora(p) === h).reduce((s, p) => s + p.valor_total, 0);
  const porHora = Array.from({ length: ate - de + 1 }, (_, i) => de + i).map((h) => ({
    hora: `${h}h`,
    // hora que ainda não chegou fica sem ponto, pra linha de hoje não "cair" a zero
    hoje: h > agoraHora ? null : soma(hoje, h),
    ontem: soma(ontem, h),
  }));

  const canais = new Map<string, { total: number; pedidos: number }>();
  const produtos = new Map<string, { nome: string; produtoId: string | null; quantidade: number; total: number }>();
  for (const p of hoje) {
    const c = origemExibida(p);
    const soDoCanal = canais.get(c) ?? { total: 0, pedidos: 0 };
    canais.set(c, { total: soDoCanal.total + p.valor_total, pedidos: soDoCanal.pedidos + 1 });
    for (const i of p.itens) {
      const nome = i.nome_produto_no_momento;
      const atual = produtos.get(nome) ?? { nome, produtoId: i.produto_id ?? null, quantidade: 0, total: 0 };
      produtos.set(nome, { ...atual, produtoId: atual.produtoId ?? i.produto_id ?? null, quantidade: atual.quantidade + i.quantidade, total: atual.total + i.quantidade * i.preco_no_momento });
    }
  }

  return {
    hoje: numeros(hoje),
    ontem: numeros(ontemAteAgora),
    porHora,
    canais: [...canais].map(([origem, v]) => ({ origem, ...v })).sort((a, b) => b.total - a.total),
    produtos: [...produtos.values()].sort((a, b) => b.quantidade - a.quantidade || b.total - a.total).slice(0, 5),
  };
}

"use client";

import type { PedidoImportado } from "./historico-importado";

export interface LinhaHistoricoCsv {
  numero_pedido: string;
  data: string;
  cliente_nome: string;
  cliente_celular: string;
  produto: string;
  quantidade: string;
  preco_unitario: string;
  valor_total: string;
  forma_pagamento: string;
  canal: string;
  status: string;
  endereco_entrega: string;
  frete: string;
  desconto: string;
  observacoes: string;
}

export interface PedidoAgrupado {
  numero_externo: string | null;
  feito_em: string; // ISO
  cliente_nome: string;
  cliente_celular: string | null;
  forma_pagamento: string | null;
  canal: string | null;
  observacoes: string | null;
  cancelado: boolean;
  endereco_entrega: string | null;
  frete: number;
  desconto: number;
  itens: { produto_nome: string; quantidade: number; preco_unitario: number }[];
  valor_total: number;
}

// "cancelado"/"cancelada" (em qualquer caixa) vira pedido cancelado; qualquer outro valor (ou
// vazio) é tratado como concluído, pra não perder linha por falta dessa coluna no arquivo.
const ehCancelado = (status: string) => /cancel/i.test(status.trim());

// Igual a numeroDigitado (src/lib/numero.ts), mas devolvendo NaN pra entrada inválida em vez de 0
// (aqui precisa distinguir "não veio número" de "veio zero" pra cair no fallback de valor_total).
// Com vírgula, ponto é milhar (2.590,00 -> 2590). Sem vírgula, ponto com 1-2 casas é decimal
// (25.90 -> 25,90); o bug corrigido aqui tratava QUALQUER ponto como milhar, então um arquivo com
// preço em formato "25.90" (ponto decimal, comum em exportação de outro sistema) virava R$ 2.590,00.
function numeroDigitadoLocal(texto: string): number {
  let s = texto.trim();
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (!/^\d+\.\d{1,2}$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

// dd/mm/aaaa, dd/mm/aaaa hh:mm ou ISO (aaaa-mm-dd[Thh:mm]); sem hora, assume meio-dia local
// pra não cair no dia anterior por fuso.
function dataDigitadaLocal(texto: string): string | null {
  const t = texto.trim();
  if (!t) return null;
  const br = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/);
  if (br) {
    const [, d, m, a, h, min] = br;
    const dt = new Date(Number(a), Number(m) - 1, Number(d), h ? Number(h) : 12, min ? Number(min) : 0);
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
  }
  const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{2}))?/);
  if (iso) {
    const [, a, m, d, h, min] = iso;
    const dt = new Date(Number(a), Number(m) - 1, Number(d), h ? Number(h) : 12, min ? Number(min) : 0);
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
  }
  return null;
}

/** Agrupa linhas do CSV (1 linha = 1 item) em pedidos: mesma chave de agrupamento
 * (numero_pedido se vier preenchido, senão cliente+data) vira um só pedido com vários itens.
 * Linha sem produto mas com valor_total vira um pedido de item único "Pedido" (migração de
 * sistema que só exporta o total, sem o detalhe dos itens). Devolve também os problemas achados
 * (linha ignorada e por quê), pra mostrar antes de confirmar a importação. */
export function agruparHistoricoCsv(linhas: LinhaHistoricoCsv[]): { pedidos: PedidoAgrupado[]; problemas: string[] } {
  const problemas: string[] = [];
  const porChave = new Map<string, { cabecalho: Omit<PedidoAgrupado, "itens" | "valor_total">; itens: PedidoAgrupado["itens"]; linha: number }>();

  linhas.forEach((l, i) => {
    const numeroLinha = i + 2; // +1 cabeçalho, +1 base 1
    const cliente = l.cliente_nome.trim();
    if (!cliente) return problemas.push(`Linha ${numeroLinha}: sem nome de cliente, ignorada.`);
    const feito_em = dataDigitadaLocal(l.data);
    if (!feito_em) return problemas.push(`Linha ${numeroLinha}: data "${l.data}" não reconhecida (use dd/mm/aaaa), ignorada.`);

    const produto = l.produto.trim() || "Pedido";
    const quantidade = l.quantidade.trim() ? numeroDigitadoLocal(l.quantidade) : 1;
    if (!Number.isFinite(quantidade) || quantidade <= 0) return problemas.push(`Linha ${numeroLinha}: quantidade inválida, ignorada.`);

    let preco_unitario = l.preco_unitario.trim() ? numeroDigitadoLocal(l.preco_unitario) : NaN;
    const valorTotalLinha = l.valor_total.trim() ? numeroDigitadoLocal(l.valor_total) : NaN;
    if (!Number.isFinite(preco_unitario)) {
      if (Number.isFinite(valorTotalLinha)) preco_unitario = valorTotalLinha / quantidade;
      else return problemas.push(`Linha ${numeroLinha}: sem preço unitário nem valor total, ignorada.`);
    }
    if (preco_unitario < 0) return problemas.push(`Linha ${numeroLinha}: preço negativo, ignorada.`);

    const chave = l.numero_pedido.trim() || `${cliente.toLowerCase()}|${feito_em}`;
    const existente = porChave.get(chave);
    if (existente) {
      existente.itens.push({ produto_nome: produto, quantidade, preco_unitario });
      // uma linha cancelada já marca o pedido inteiro como cancelado (status costuma vir igual
      // em todas as linhas do mesmo pedido, mas não arrisca perder o cancelamento por 1 linha diferente).
      if (ehCancelado(l.status)) existente.cabecalho.cancelado = true;
    } else {
      porChave.set(chave, {
        cabecalho: {
          numero_externo: l.numero_pedido.trim() || null,
          feito_em,
          cliente_nome: cliente,
          cliente_celular: l.cliente_celular.trim() || null,
          forma_pagamento: l.forma_pagamento.trim() || null,
          canal: l.canal.trim() || null,
          observacoes: l.observacoes.trim() || null,
          cancelado: ehCancelado(l.status),
          endereco_entrega: l.endereco_entrega.trim() || null,
          // frete/desconto só fazem sentido 1 vez por pedido (não por linha de item); se vierem
          // repetidos em cada linha do mesmo pedido, fica só o da 1ª linha.
          frete: l.frete.trim() ? numeroDigitadoLocal(l.frete) || 0 : 0,
          desconto: l.desconto.trim() ? numeroDigitadoLocal(l.desconto) || 0 : 0,
        },
        itens: [{ produto_nome: produto, quantidade, preco_unitario }],
        linha: numeroLinha,
      });
    }
  });

  const pedidos = [...porChave.values()].map(({ cabecalho, itens }) => ({
    ...cabecalho,
    itens,
    // valor_total do pedido = itens + frete - desconto, igual ao checkout real.
    valor_total: itens.reduce((soma, i) => soma + i.quantidade * i.preco_unitario, 0) + cabecalho.frete - cabecalho.desconto,
  }));
  return { pedidos, problemas };
}

export async function importarHistoricoPedidosSupabase(
  lojaId: string,
  pedidos: PedidoAgrupado[],
  clientesManuaisPorNome: Map<string, string>, // nome em minúsculo -> cliente_manual_id
  clientesManuaisPorCelular: Map<string, string> = new Map(), // só dígitos -> cliente_manual_id (prioridade sobre o nome)
): Promise<{ loteId: string; total: number }> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const loteId = crypto.randomUUID();

  const vincular = (p: PedidoAgrupado) => {
    const digitos = p.cliente_celular?.replace(/\D/g, "");
    return (digitos && clientesManuaisPorCelular.get(digitos)) || clientesManuaisPorNome.get(p.cliente_nome.toLowerCase()) || null;
  };

  const { data: inseridos, error } = await supabase
    .from("pedidos_importados")
    .insert(
      pedidos.map((p) => ({
        loja_id: lojaId,
        cliente_manual_id: vincular(p),
        cliente_nome: p.cliente_nome,
        numero_externo: p.numero_externo,
        feito_em: p.feito_em,
        valor_total: Math.round(p.valor_total * 100) / 100,
        forma_pagamento: p.forma_pagamento,
        canal: p.canal,
        observacoes: p.observacoes,
        cancelado: p.cancelado,
        endereco_entrega: p.endereco_entrega,
        frete: Math.round(p.frete * 100) / 100,
        desconto: Math.round(p.desconto * 100) / 100,
        lote_importacao: loteId,
      })),
    )
    .select("id");
  if (error) throw error;

  const itensParaInserir = (inseridos ?? []).flatMap((row, i) =>
    pedidos[i].itens.map((item) => ({
      pedido_importado_id: row.id,
      produto_nome: item.produto_nome,
      quantidade: item.quantidade,
      preco_unitario: Math.round(item.preco_unitario * 100) / 100,
    })),
  );
  if (itensParaInserir.length > 0) {
    const { error: erroItens } = await supabase.from("pedido_itens_importados").insert(itensParaInserir);
    if (erroItens) throw erroItens;
  }
  return { loteId, total: inseridos?.length ?? 0 };
}

/** Desfaz uma importação inteira (um lote = um envio de arquivo). Os itens somem junto (cascade). */
export async function desfazerLoteImportadoSupabase(loteId: string): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.from("pedidos_importados").delete().eq("lote_importacao", loteId);
  if (error) throw error;
}

export type { PedidoImportado };

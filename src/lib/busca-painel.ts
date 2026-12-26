"use client";

import { numeroCurto } from "@/lib/pedidos/codigo";
import { useEffect, useState } from "react";
import { formatDataHora, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

export type Achado = { id: string; rotulo: string; grupo: "Pedidos" | "Clientes" | "Produtos"; href: string };

/** Tira o que tem sentido especial no `ilike` e nos filtros do PostgREST. */
export const termoDeBusca = (t: string) => t.replace(/[%_\\,()"*]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);

/** Nome e sobrenome vêm em colunas separadas: o nome inteiro precisa conter todas as palavras digitadas. */
export function combinaNome(nome: string, termo: string): boolean {
  const limpar = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const alvo = limpar(nome);
  return limpar(termo).split(" ").every((palavra) => alvo.includes(palavra));
}

/** Começo do código do pedido (8 primeiros do id) vira uma faixa de uuid. */
export function faixaDoCodigo(t: string): [string, string] | null {
  const hex = t.replace(/^#/, "").toLowerCase();
  if (!/^[0-9a-f]{4,8}$/.test(hex)) return null;
  const uuid = (p: string) => `${p}-0000-0000-0000-000000000000`;
  return [uuid(hex.padEnd(8, "0")), `${hex.padEnd(8, "f")}-ffff-ffff-ffff-ffffffffffff`];
}

async function procurar(lojaSlug: string, texto: string): Promise<Achado[]> {
  const supabase = createClient();
  const { data: loja } = await supabase.from("lojas").select("id").eq("slug", lojaSlug).maybeSingle();
  if (!loja) return [];
  const q = termoDeBusca(texto.replace(/^#/, ""));
  if (q.length < 2) return [];
  const como = `%${q}%`;
  const base = `/l/${lojaSlug}/gestao`;
  // "*" para a busca não quebrar num banco sem a coluna `numero`
  const colunas = "*";
  const pedidos = () => supabase.from("pedidos").select(colunas).eq("loja_id", loja.id).neq("status", "aguardando_pagamento").order("criado_em", { ascending: false }).limit(5);
  const faixa = faixaDoCodigo(texto.trim());

  const [perfis, manuais, produtos] = await Promise.all([
    // busca pela primeira palavra e confere o nome inteiro depois
    supabase.from("perfis").select("id, nome, sobrenome").or(`nome.ilike."%${q.split(" ")[0]}%",sobrenome.ilike."%${q.split(" ")[0]}%"`).limit(200),
    supabase.from("clientes_manuais").select("id, nome").eq("loja_id", loja.id).ilike("nome", como).limit(4),
    supabase.from("produtos").select("id, nome").eq("loja_id", loja.id).eq("ativo", true).ilike("nome", como).limit(5),
  ]);
  const achadosPorNome = (perfis.data ?? []).map((p) => ({ id: p.id as string, nome: `${p.nome ?? ""} ${p.sobrenome ?? ""}`.trim() })).filter((p) => combinaNome(p.nome, q)).slice(0, 20);
  const ids = achadosPorNome.map((p) => p.id);
  const [daLoja, porNome, porCodigo, porCanal, porCliente, porNumero] = await Promise.all([
    ids.length ? supabase.from("clientes_loja").select("cliente_id").eq("loja_id", loja.id).in("cliente_id", ids).limit(4) : null,
    pedidos().ilike("cliente_nome_externo", como),
    faixa ? pedidos().gte("id", faixa[0]).lte("id", faixa[1]) : null,
    pedidos().ilike("origem_codigo", como),
    ids.length ? pedidos().in("cliente_id", ids) : null,
    /^\d{4,9}$/.test(q) ? pedidos().eq("numero", Number(q)) : null,
  ]);

  const nomeDoPerfil = new Map(achadosPorNome.map((p) => [p.id, p.nome]));
  const vistos = new Map<string, Achado>();
  for (const p of [porNumero, porCodigo, porCanal, porNome, porCliente].flatMap((r) => r?.data ?? [])) {
    const codigo = numeroCurto(p);
    vistos.set(p.id, {
      id: `pedido-${p.id}`,
      rotulo: [`#${codigo}`, p.cliente_nome_externo, formatDataHora(p.criado_em), formatMoney(Number(p.valor_total))].filter(Boolean).join(" · "),
      grupo: "Pedidos",
      href: `${base}/pedidos?pedido=${p.id}`,
    });
  }
  const nomes = [...(daLoja?.data ?? []).map((c) => nomeDoPerfil.get(c.cliente_id) ?? ""), ...(manuais.data ?? []).map((c) => c.nome)].filter(Boolean);
  return [
    ...[...vistos.values()].slice(0, 6),
    ...[...new Set(nomes)].slice(0, 4).map((n): Achado => ({ id: `cliente-${n}`, rotulo: n, grupo: "Clientes", href: `${base}/clientes?q=${encodeURIComponent(n)}` })),
    ...(produtos.data ?? []).map((p): Achado => ({ id: `produto-${p.id}`, rotulo: p.nome, grupo: "Produtos", href: `${base}/cardapio?q=${encodeURIComponent(p.nome)}` })),
  ];
}

/** Resultados do banco para a busca Ctrl+K. Espera a pessoa parar de digitar; resposta velha é descartada. */
export function useAchados(lojaSlug: string, consulta: string): Achado[] {
  const [estado, setEstado] = useState<{ consulta: string; achados: Achado[] }>({ consulta: "", achados: [] });
  useEffect(() => {
    if (!isSupabaseConfigured || consulta.trim().length < 2) return;
    let vale = true;
    const t = setTimeout(() => {
      procurar(lojaSlug, consulta)
        .then((achados) => vale && setEstado({ consulta, achados }))
        .catch((e) => console.error("busca:", e));
    }, 300);
    return () => {
      vale = false;
      clearTimeout(t);
    };
  }, [lojaSlug, consulta]);
  return estado.consulta === consulta ? estado.achados : [];
}

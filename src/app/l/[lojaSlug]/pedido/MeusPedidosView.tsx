"use client";

import Link from "next/link";
import { LojaShell } from "@/components/ui/LojaShell";
import { BottomNav } from "@/components/ui/BottomNav";
import { Topo } from "@/components/cliente/Topo";
import { botaoPrincipal, cartao } from "@/components/cliente/botoes";
import { COR_SITUACAO, situacaoDoPedido } from "@/components/cliente/situacao";
import { IconCart } from "@/components/icons";
import { useLoja } from "@/lib/loja/loja-context";
import { ehEntregaPropria } from "@/lib/entrega/pedido";
import { formatMoney, formatDataHora, formatNomeItemPedido } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { PedidoComItens } from "@/lib/types";

const encerrado = (p: PedidoComItens) => p.status === "retirado" || p.status === "cancelado";
/** pago, mas um item esgotou: a loja ainda vai decidir */
const semEstoque = (p: PedidoComItens) =>
  p.status === "aguardando_pagamento" && !!(p as { estoque_pendente_em?: string | null }).estoque_pendente_em;
/** Pix gerado e não pago */
const semPagar = (p: PedidoComItens) => p.status === "aguardando_pagamento" && !semEstoque(p);

export function MeusPedidosView({ pedidos, nomeLoja }: { pedidos: PedidoComItens[]; nomeLoja: string }) {
  const { href } = useLoja();
  const grupos = [
    { titulo: "Em andamento", lista: pedidos.filter((p) => !encerrado(p) && !semPagar(p)) },
    { titulo: "Aguardando pagamento", lista: pedidos.filter(semPagar) },
    { titulo: "Anteriores", lista: pedidos.filter(encerrado) },
  ].filter((g) => g.lista.length > 0);

  return (
    <LojaShell>
      <div className="mx-auto max-w-[720px] pb-24 lg:pb-10">
        <Topo titulo="Meus pedidos" voltar={href("/cardapio")} />

        <div className="flex flex-col gap-6 px-4 lg:px-6">
          {pedidos.length === 0 && (
            <div className={cn(cartao, "flex flex-col items-center px-6 py-10 text-center")}>
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-bege">
                <IconCart className="h-7 w-7" />
              </span>
              <p className="mt-4 font-display text-[1.2rem]">Nenhum pedido ainda</p>
              <p className="mt-1 text-[0.9rem] text-ink-soft">Seus pedidos em {nomeLoja} aparecem aqui.</p>
              <Link href={href("/cardapio")} className={cn(botaoPrincipal, "mt-5")}>
                Ver cardápio
              </Link>
            </div>
          )}

          {grupos.map((g) => (
            <section key={g.titulo}>
              <h2 className="mb-2.5 font-display text-[1.1rem]">{g.titulo}</h2>
              <div className="flex flex-col gap-3">
                {g.lista.map((p) => (
                  <Pedido key={p.id} pedido={p} />
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
      <BottomNav />
    </LojaShell>
  );
}

function Pedido({ pedido: p }: { pedido: PedidoComItens }) {
  const { href } = useLoja();
  const { rotulo, situacao } = situacaoDoPedido({
    status: p.status,
    entrega: ehEntregaPropria(p),
    entregaStatus: p.entrega_status,
    semEstoque: semEstoque(p),
  });
  const cor = COR_SITUACAO[situacao];
  return (
    <Link href={href(`/pedido/${p.id}`)} className={cn(cartao, "block p-4 text-inherit no-underline", !encerrado(p) && cn("border-l-4", cor.borda))}>
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className={cn("font-display text-[1.2rem]", cor.texto)}>#{p.id.slice(0, 8)}</span>
        <span className={cn("rounded-full px-2.5 py-1 text-[0.75rem] font-extrabold", cor.selo)}>{rotulo}</span>
      </span>
      <span className="mt-1 block text-[0.78rem] text-ink-soft">{formatDataHora(p.criado_em)}</span>
      <span className="mt-2 line-clamp-2 block text-[0.88rem] text-ink-soft">
        {p.itens.map((i) => `${i.quantidade}x ${formatNomeItemPedido(i.nome_produto_no_momento, i.tamanho_nome)}`).join(", ")}
      </span>
      <span className="mt-3 flex items-center justify-between border-t border-line pt-3">
        <span className="text-[1.05rem] font-extrabold">{formatMoney(p.valor_total)}</span>
        <span className="text-[0.85rem] font-extrabold text-acao">{encerrado(p) || semPagar(p) ? "Ver detalhes" : "Acompanhar"}</span>
      </span>
    </Link>
  );
}

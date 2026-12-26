"use client";

import { numeroCurto } from "@/lib/pedidos/codigo";
import Link from "next/link";
import { LojaShell } from "@/components/ui/LojaShell";
import { BottomNav } from "@/components/ui/BottomNav";
import { botaoPrincipal, botaoSecundario, cartao } from "@/components/cliente/botoes";
import { COR_SITUACAO, situacaoDoPedido } from "@/components/cliente/situacao";
import { IconCart } from "@/components/icons";
import { useLoja } from "@/lib/loja/loja-context";
import { ehEntregaPropria } from "@/lib/entrega/pedido";
import { formatMoney, formatDataHora, formatNomeItemPedido } from "@/lib/format";
import { cn } from "@/lib/cn";
import { TituloPagina } from "./TituloPagina";
import { PedirDeNovo } from "./PedirDeNovo";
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
      <div className="mx-auto max-w-[720px] pb-24 lg:max-w-[880px] lg:pb-10">
        <TituloPagina titulo="Meus pedidos" apoio={`Acompanhe os pedidos em ${nomeLoja}.`} voltar={href("/cardapio")} />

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
  const entrega = ehEntregaPropria(p);
  const { rotulo, situacao } = situacaoDoPedido({
    status: p.status,
    entrega,
    entregaStatus: p.entrega_status,
    semEstoque: semEstoque(p), aguardandoAceite: p.status === "recebido" && !!(p as { recebimento_pendente?: boolean }).recebimento_pendente,
  });
  const taxa = entrega ? Number(p.taxa_entrega ?? 0) : 0;
  const acompanhar = !encerrado(p) && !semPagar(p);
  return (
    <div className={cn(cartao, "shadow-(--mv-sombra)")}>
    <Link href={href(`/pedido/${p.id}`)} className="block rounded-[inherit] p-4 text-inherit no-underline lg:p-5">
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-display text-[1.15rem]">Pedido #{numeroCurto(p)}</span>
        <span className={cn("rounded-md px-2.5 py-1 text-[0.75rem] font-extrabold", COR_SITUACAO[situacao].selo)}>{rotulo}</span>
      </span>
      <span className="mt-2 block border-b border-line pb-3 text-[0.85rem] font-bold">{formatDataHora(p.criado_em)}</span>
      {p.itens.map((i) => (
        <span key={i.id} className="flex justify-between gap-3 border-b border-line py-2.5 text-[0.9rem]">
          <span className="min-w-0 break-words">
            {i.quantidade}x {formatNomeItemPedido(i.nome_produto_no_momento, i.tamanho_nome)}
          </span>
          <span className="flex-none">{formatMoney(i.preco_no_momento * i.quantidade)}</span>
        </span>
      ))}
      {taxa > 0 && (
        <span className="flex justify-between gap-3 border-b border-line py-2.5 text-[0.9rem]">
          <span>Entrega</span>
          <span>{formatMoney(taxa)}</span>
        </span>
      )}
      {Number(p.cupom_desconto ?? 0) > 0 && (
        <span className="flex justify-between gap-3 border-b border-line py-2.5 text-[0.9rem]">
          <span>Cupom</span>
          <span>-{formatMoney(Number(p.cupom_desconto))}</span>
        </span>
      )}
      <span className="flex justify-between gap-3 py-2.5 text-[1rem] font-extrabold">
        <span>Total</span>
        <span>{formatMoney(p.valor_total)}</span>
      </span>
      <span className={cn(acompanhar ? botaoPrincipal : botaoSecundario, "mt-1 min-h-11 w-full text-[0.85rem] lg:w-auto")}>
        {acompanhar ? "Acompanhar pedido" : "Ver detalhes"}
      </span>
    </Link>
      {encerrado(p) && p.itens.some((i) => i.produto_id) && (
        <div className="px-4 pb-4 lg:px-5 lg:pb-5">
          <PedirDeNovo itens={p.itens} />
        </div>
      )}
    </div>
  );
}

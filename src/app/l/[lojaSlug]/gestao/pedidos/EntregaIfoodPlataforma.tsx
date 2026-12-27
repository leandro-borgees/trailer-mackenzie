"use client";

// Entregador do iFood para um pedido que NASCEU no iFood e a loja entrega (Shipping "na plataforma"): serve de reforço no pico.
// O servidor revalida pedido, conta e o valor do frete (nada daqui é confiado). Mostra o custo ANTES de pedir.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bike } from "lucide-react";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { formatMoney } from "@/lib/format";
import type { PedidoAdmin } from "@/lib/types";
import { plataformaAtiva, plataformaPodeCancelar, rotuloPlataformaIfood } from "@/lib/ifood/shipping-tipos";
import { podeSolicitarNaPlataforma } from "@/lib/ifood/shipping-plataforma-regras";
import {
  cancelarPedidoDeEntregadorPlataformaIfood,
  cotarEntregadorPlataformaIfood,
  pedirEntregadorPlataformaIfood,
  type CotacaoEntregaIfood,
} from "@/lib/data/integracoes-actions";

const erroDe = (e: unknown) => (e instanceof Error ? e.message : "Algo deu errado. Tente de novo.");

export function EntregaIfoodPlataforma({ pedido }: { pedido: PedidoAdmin }) {
  const router = useRouter();
  const dados = pedido.entrega_dados?.ifood_plataforma;
  const ativa = plataformaAtiva(dados);
  // O aviso vale só para o estado em que foi dado: quando o iFood responde e o estado muda, a mensagem velha ("Aguarde a confirmação") some.
  const [avisoBruto, setAvisoBruto] = useState<{ tipo: "ok" | "erro"; texto: string; estado: string | undefined } | null>(null);
  const setAviso = (a: { tipo: "ok" | "erro"; texto: string } | null) => setAvisoBruto(a ? { ...a, estado: dados?.estado } : null);
  const aviso = avisoBruto && avisoBruto.estado === dados?.estado ? avisoBruto : null;
  const [ocupado, setOcupado] = useState(false);
  const [cotando, setCotando] = useState(false);
  const [cotacao, setCotacao] = useState<CotacaoEntregaIfood | null>(null);

  if (pedido.origem !== "ifood") return null;
  const podePedir = podeSolicitarNaPlataforma(pedido) === null;
  if (!ativa && !podePedir && !dados?.estado) return null;

  async function abrirCotacao() {
    setCotando(true);
    setAviso(null);
    try {
      setCotacao((await cotarEntregadorPlataformaIfood(pedido.id)).cotacao);
    } catch (e) {
      setAviso({ tipo: "erro", texto: erroDe(e) });
    } finally {
      setCotando(false);
    }
  }

  async function confirmar() {
    if (!cotacao) return;
    setOcupado(true);
    try {
      await pedirEntregadorPlataformaIfood(pedido.id, cotacao.valorFrete);
      setCotacao(null);
      setAviso({ tipo: "ok", texto: "Entregador pedido ao iFood. Acompanhe por aqui." });
      router.refresh();
    } catch (e) {
      // o valor mudou desde a tela: mostra o novo e pede confirmação de novo
      const nova = (e as { dados?: { cotacao?: CotacaoEntregaIfood } }).dados?.cotacao;
      if (nova) setCotacao(nova);
      setAviso({ tipo: "erro", texto: erroDe(e) });
    } finally {
      setOcupado(false);
    }
  }

  async function cancelar() {
    setOcupado(true);
    setAviso(null);
    try {
      await cancelarPedidoDeEntregadorPlataformaIfood(pedido.id);
      setAviso({ tipo: "ok", texto: "Cancelamento pedido ao iFood. Aguarde a confirmação." });
      router.refresh();
    } catch (e) {
      setAviso({ tipo: "erro", texto: erroDe(e) });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section aria-label="Entregador do iFood para pedido do iFood" className="space-y-3 rounded-lg border border-admin-border p-4">
      <h3 className="flex items-center gap-2 text-sm font-extrabold">
        <ChannelLogo origem="ifood" altura={18} /> Entregador do iFood
      </h3>

      {dados?.estado && (
        <>
          <p className="text-sm font-extrabold text-sit-entrega" aria-live="polite">{rotuloPlataformaIfood(dados.estado)}</p>
          {typeof dados.valorFrete === "number" && <p className="text-xs text-admin-muted-foreground">Frete cobrado da loja pelo iFood: {formatMoney(dados.valorFrete)}</p>}
          {dados.codigo && dados.estado !== "concluida" && (
            <p className="rounded-lg bg-admin-muted px-3 py-2 text-sm">Código de entrega do cliente: <b className="text-lg tabular-nums">{dados.codigo}</b></p>
          )}
          {dados.estado === "falhou" && dados.erro && <p className="rounded-lg bg-sit-erro-suave p-3 text-sm font-semibold text-sit-erro">{dados.erro}</p>}
        </>
      )}

      {plataformaPodeCancelar(dados) && (
        <Button variant="outline" size="sm" disabled={ocupado} onClick={cancelar}>Cancelar a solicitação do entregador</Button>
      )}

      {dados?.estado === "cancelada" && <p className="text-xs text-admin-muted-foreground">O iFood aceita um pedido de entregador por pedido, então não dá para chamar de novo neste.</p>}

      {podePedir && (
        <>
          <p className="text-xs text-admin-muted-foreground">O iFood cobra o frete da loja. Você vê o valor antes de confirmar. Serve de reforço quando a sua frota não dá conta.</p>
          <Button variant="outline" className="h-11 w-full" disabled={cotando || ocupado} onClick={abrirCotacao}>
            <Bike /> {cotando ? "Consultando o iFood…" : "Chamar entregador do iFood"}
          </Button>
        </>
      )}

      {aviso && <p role={aviso.tipo === "erro" ? "alert" : "status"} className={aviso.tipo === "erro" ? "text-sm font-semibold text-sit-erro" : "text-sm font-semibold text-sit-pronto"}>{aviso.texto}</p>}

      <Dialog open={!!cotacao} onOpenChange={(o) => !o && !ocupado && setCotacao(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="flex items-center gap-2"><ChannelLogo origem="ifood" altura={20} /> Chamar entregador do iFood</DialogTitle>
            <DialogDescription>Confira o custo. Ao confirmar, o iFood procura um entregador para este pedido.</DialogDescription>
          </DialogHeader>
          {cotacao && (
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between"><dt>Frete cobrado da loja</dt><dd className="font-extrabold">{formatMoney(cotacao.valorFrete)}</dd></div>
              <div className="flex justify-between"><dt>Distância</dt><dd>{cotacao.distanciaKm.toLocaleString("pt-BR")} km</dd></div>
              <div className="flex justify-between"><dt>Prazo estimado</dt><dd>{cotacao.prazoMinMin} a {cotacao.prazoMaxMin} min</dd></div>
            </dl>
          )}
          {aviso?.tipo === "erro" && <p role="alert" className="text-sm font-semibold text-sit-erro">{aviso.texto}</p>}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="ghost" disabled={ocupado} onClick={() => setCotacao(null)}>Voltar</Button>
            <Button disabled={ocupado} onClick={confirmar}>{ocupado ? "Pedindo…" : "Confirmar e chamar"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

"use client";

import { useState } from "react";
import { botaoPrincipal, botaoSecundario, cartao } from "@/components/cliente/botoes";
import { formatMoney } from "@/lib/format";
import { IconePagamento } from "@/components/cliente/IconePagamento";
import { cn } from "@/lib/cn";

interface Pix {
  qrCodeTexto: string;
  qrCodeImagemUrl: string | null;
  total: number;
}

/** Pedido ainda não pago: mostra o Pix de novo ou cancela. Quem confere dono e pagamento é o servidor. */
export function PagarPedido({ pedidoId, onCancelado }: { pedidoId: string; onCancelado: () => void }) {
  const [pix, setPix] = useState<Pix | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  async function agir(acao: "pix" | "cancelar") {
    setOcupado(true);
    setAviso(null);
    try {
      const r = await fetch("/api/pagamento/pedido", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pedidoId, acao }) });
      const d = await r.json();
      if (!r.ok) {
        setPix(null);
        setAviso(d.error ?? "Não deu certo agora. Tente de novo.");
      } else if (d.estado === "pix") setPix(d);
      else if (d.estado === "cancelado") onCancelado();
      else if (d.estado === "pago") window.location.reload();
      else setAviso("Estamos conferindo este pedido. Atualize a tela em instantes.");
    } catch {
      setAviso("Sem conexão. Tente de novo.");
    } finally {
      setOcupado(false);
      setConfirmando(false);
    }
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(pix!.qrCodeTexto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      // sem clipboard: o código está selecionável na tela
    }
  }

  return (
    <section className={cn(cartao, "flex flex-col gap-3 p-4 shadow-(--mv-sombra)")}>
      <h2 className="flex items-center justify-between gap-3 font-display text-[1.2rem]">
        Pagamento pendente
        <IconePagamento forma="pix" className="h-9 w-20 border border-line px-1.5" />
      </h2>
      {aviso && (
        <p role="alert" className="rounded-mv bg-sit-erro-suave px-3 py-2.5 text-[0.85rem] font-bold text-sit-erro">
          {aviso}
        </p>
      )}
      {pix ? (
        <>
          {pix.qrCodeImagemUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- data URL do gateway
            <img src={pix.qrCodeImagemUrl} alt="QR code do Pix" className="mx-auto h-56 w-56 object-contain" />
          )}
          <p className="rounded-mv border border-line bg-coluna px-3 py-2.5 text-[0.75rem] break-all text-ink-soft select-all">{pix.qrCodeTexto}</p>
          <button type="button" onClick={copiar} className={cn(botaoPrincipal, "w-full")}>
            {copiado ? "Código copiado" : `Copiar código Pix · ${formatMoney(pix.total)}`}
          </button>
        </>
      ) : (
        <button type="button" onClick={() => agir("pix")} disabled={ocupado} className={cn(botaoPrincipal, "w-full")}>
          {ocupado ? "Aguarde..." : "Pagar com Pix"}
        </button>
      )}
      {confirmando ? (
        <div role="alertdialog" aria-label="Cancelar pedido" className="flex flex-wrap items-center gap-2">
          <span className="w-full text-[0.9rem] font-bold">Cancelar este pedido?</span>
          <button type="button" onClick={() => setConfirmando(false)} className={cn(botaoSecundario, "min-h-11 px-4")}>
            Manter
          </button>
          <button type="button" disabled={ocupado} onClick={() => agir("cancelar")} className="min-h-11 rounded-lg bg-sit-erro px-4 text-[0.95rem] font-extrabold text-white">
            {ocupado ? "Cancelando..." : "Cancelar pedido"}
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirmando(true)} className="min-h-11 text-[0.9rem] font-extrabold text-sit-erro">
          Cancelar pedido
        </button>
      )}
    </section>
  );
}

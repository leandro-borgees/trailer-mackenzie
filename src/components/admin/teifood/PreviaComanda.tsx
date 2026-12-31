"use client";

// Prévia da comanda antes de imprimir de verdade (Lote 4: o botão "Imprimir comanda" imprimia direto,
// sem dar a chance de conferir o pedido certo antes de gastar papel).
import { useState } from "react";
import { Printer } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Button } from "@/components/ui/shadcn/button";
import { imprimirComanda, montarComandaHtml } from "@/lib/impressao/comanda";
import { lerConfigImpressaoAtual } from "@/lib/impressao/config";
import { codigoPedido } from "@/lib/pedidos/codigo";
import type { PedidoAdmin } from "@/lib/types";

export function PreviaComandaDialog({ pedido, nomeLoja, onFechar }: { pedido: PedidoAdmin | null; nomeLoja: string; onFechar: () => void }) {
  const [imprimindo, setImprimindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function imprimir() {
    if (!pedido) return;
    setImprimindo(true);
    setErro(null);
    try {
      await imprimirComanda(pedido, nomeLoja);
      onFechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu para imprimir. Confira a impressora em Gestão > Impressão.");
    } finally {
      setImprimindo(false);
    }
  }

  return (
    <Dialog open={!!pedido} onOpenChange={(v) => !v && onFechar()}>
      {pedido && (
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Comanda do pedido {codigoPedido(pedido)}</DialogTitle>
          </DialogHeader>
          <div className="rounded-md border border-dashed border-admin-input bg-coluna p-3">
            <iframe
              title="Pré-visualização da comanda"
              srcDoc={montarComandaHtml(pedido, nomeLoja, { ...lerConfigImpressaoAtual(), copias: 1 })}
              className="mx-auto block h-[420px] w-full max-w-[340px] bg-white"
            />
          </div>
          {erro && <p role="status" className="text-sm font-semibold text-admin-destructive">{erro}</p>}
          <DialogFooter className="flex-row gap-2 sm:flex-row">
            <Button variant="outline" className="h-11 flex-1" onClick={onFechar}>
              Cancelar
            </Button>
            <Button className="h-11 flex-1" disabled={imprimindo} onClick={imprimir}>
              <Printer /> {imprimindo ? "Imprimindo…" : "Imprimir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}

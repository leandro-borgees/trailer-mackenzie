"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";

/** Pergunta "tem certeza?" antes de apagar algo sem volta (promoção, campanha, cliente). */
export function ConfirmarExclusao({
  aberto,
  titulo,
  descricao,
  onConfirmar,
  onCancelar,
  rotulo = "Excluir",
  icone: Icone = Trash2,
}: {
  aberto: boolean;
  titulo: string;
  descricao: string;
  onConfirmar: () => void;
  onCancelar: () => void;
  rotulo?: string;
  icone?: typeof Trash2;
}) {
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onCancelar()}>
      <DialogContent className="max-w-sm">
        <DialogHeader className="text-left">
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{descricao}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="justify-between gap-6">
          <Button variant="outline" className="h-11" onClick={onCancelar}>
            Cancelar
          </Button>
          <Button variant="destructive" className="h-11" onClick={onConfirmar}>
            <Icone /> {rotulo}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

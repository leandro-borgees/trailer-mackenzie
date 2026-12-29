"use client";

// Convite da IA pra ajudar numa tela operacional (cadastrar produto, repor estoque,
// criar promoção): aparece ao abrir a tela/formulário, e o lojista responde por
// texto ou áudio no chat do Assistente (EVENTO_ABRIR_ASSISTENTE já leva a mensagem
// inicial, pra ele não ter que repetir o contexto).
import { useState } from "react";
import { Sparkles, X } from "lucide-react";
import { EVENTO_ABRIR_ASSISTENTE, useGestao } from "@/components/admin/teifood/gestao-context";

export function SugestaoAssistente({ texto, mensagem }: { texto: string; mensagem: string }) {
  const comConversa = useGestao()?.temAssistente;
  const [dispensado, setDispensado] = useState(false);
  if (!comConversa || dispensado) return null;

  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-admin-border bg-admin-muted/60 p-3 text-sm">
      <Sparkles className="mt-0.5 size-4 shrink-0 text-admin-primary" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{texto}</p>
        <button
          type="button"
          onClick={() => {
            setDispensado(true);
            window.dispatchEvent(new CustomEvent(EVENTO_ABRIR_ASSISTENTE, { detail: { mensagem } }));
          }}
          className="mt-2 flex h-9 items-center rounded-full bg-mostarda px-4 font-(family-name:--font-marca) text-sm font-semibold text-navy"
        >
          Conversar com a IA
        </button>
      </div>
      <button type="button" onClick={() => setDispensado(true)} aria-label="Dispensar" className="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-admin-muted">
        <X className="size-4" />
      </button>
    </div>
  );
}

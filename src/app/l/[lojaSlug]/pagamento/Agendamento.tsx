"use client";

import { useEffect, useState } from "react";
import { campoTexto } from "@/components/cliente/botoes";
import { cartao } from "@/components/cliente/botoes";
import { horariosParaAgendar, type ConfigAgenda, type Horario } from "@/lib/agendamento/horarios";
import { cn } from "@/lib/cn";

/** "Agora" ou um horário marcado. Com a loja fechada só dá pra agendar. */
export function Agendamento({ agenda, aberta, valor, onChange }: { agenda: ConfigAgenda; aberta: boolean; valor: string; onChange: (iso: string) => void }) {
  // calculado só no aparelho: o horário do servidor e o do navegador dariam listas diferentes
  const [horarios, setHorarios] = useState<Horario[]>([]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- depende do relógio
  useEffect(() => setHorarios(horariosParaAgendar(agenda)), [agenda]);
  if (horarios.length === 0) return null;
  return (
    <section aria-label="Quando" className={cn(cartao, "p-4 shadow-(--mv-sombra)")}>
      <label className="block font-display text-[1.1rem]">
        Quando
        <select value={valor} onChange={(e) => onChange(e.target.value)} className={cn(campoTexto, "mt-2 w-full font-sans text-base")}>
          <option value="">{aberta ? "Assim que possível" : "Escolha o horário"}</option>
          {horarios.map((h) => (
            <option key={h.iso} value={h.iso}>
              {h.rotulo}
            </option>
          ))}
        </select>
      </label>
    </section>
  );
}

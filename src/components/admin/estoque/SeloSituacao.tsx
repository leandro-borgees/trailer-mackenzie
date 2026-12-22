import { FUNDO_SITUACAO } from "@/components/admin/mesaviva/shared";
import { cn } from "@/lib/cn";
import type { Situacao } from "@/lib/estoque/previsao";

export const ROTULO_SITUACAO: Record<Situacao, string> = {
  divergencia: "Saldo divergente",
  esgotado: "Esgotado",
  repor_hoje: "Repor hoje",
  repor_breve: "Repor em breve",
  ok: "Em dia",
  insuficiente: "Histórico insuficiente",
};

const tons: Record<Situacao, string> = {
  divergencia: FUNDO_SITUACAO.erro,
  esgotado: FUNDO_SITUACAO.erro,
  repor_hoje: FUNDO_SITUACAO.pendente,
  repor_breve: FUNDO_SITUACAO.entrega,
  ok: FUNDO_SITUACAO.pronto,
  insuficiente: FUNDO_SITUACAO.concluido,
};

export function SeloSituacao({ situacao, className }: { situacao: Situacao; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap", tons[situacao], className)}>
      {ROTULO_SITUACAO[situacao]}
    </span>
  );
}

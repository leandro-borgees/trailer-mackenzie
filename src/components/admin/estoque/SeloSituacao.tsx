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
  divergencia: "bg-admin-destructive-soft text-admin-destructive",
  esgotado: "bg-admin-destructive-soft text-admin-destructive",
  repor_hoje: "bg-admin-warning-soft text-admin-warning-foreground",
  repor_breve: "bg-admin-info-soft text-admin-info",
  ok: "bg-admin-success-soft text-admin-success",
  insuficiente: "bg-admin-muted text-admin-muted-foreground",
};

export function SeloSituacao({ situacao, className }: { situacao: Situacao; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap", tons[situacao], className)}>
      {ROTULO_SITUACAO[situacao]}
    </span>
  );
}

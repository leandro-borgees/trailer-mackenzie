// Portado de src/components/admin/shared.tsx do protótipo Lovable "MesaViva"
// (projeto separado, ver CLAUDE.md). Só os nomes de classe de cor mudaram
// (bg-primary -> bg-admin-primary etc, tokens em globals.css / .admin-theme).
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Search } from "lucide-react";
import { Input } from "@/components/ui/shadcn/input";
import { cn } from "@/lib/cn";

export function PageHeader({
  title,
  titleIcon,
  description,
  action,
}: {
  title: string;
  titleIcon?: ReactNode;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold text-admin-foreground sm:text-3xl">{title}</h1>
          {titleIcon}
        </div>
        <p className="mt-1 text-sm text-admin-muted-foreground">{description}</p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("rounded-lg border border-admin-border bg-admin-card shadow-sm shadow-black/[0.03]", className)}>{children}</section>;
}

export function PanelHeader({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-admin-border px-5 py-4">
      <div className="min-w-0 flex-1">
        <h2 className="font-semibold text-admin-foreground">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-admin-muted-foreground">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function KpiCard({
  label,
  value,
  change,
  caption,
  icon,
  tone,
}: {
  label: string;
  value: string;
  change?: string;
  caption?: string;
  icon: ReactNode;
  // destaca o card: "primary" (ex: valor líquido a receber) ou "destructive"
  // (ex: taxas/reembolsos — deixa claro visualmente que é um desconto)
  tone?: "primary" | "destructive";
}) {
  const down = change?.startsWith("-");
  return (
    <Panel
      className={cn(
        "p-5 transition-shadow hover:shadow-md",
        tone === "primary" && "border-admin-primary/40 bg-admin-primary-soft/40",
        tone === "destructive" && "border-admin-destructive/40 bg-admin-destructive-soft/40",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 truncate text-sm font-medium text-admin-muted-foreground">{label}</span>
        <span
          className={cn(
            "grid size-9 shrink-0 place-items-center rounded-md",
            tone === "destructive" ? "bg-admin-destructive-soft text-admin-destructive" : "bg-admin-primary-soft text-admin-primary",
          )}
        >
          {icon}
        </span>
      </div>
      <p className={cn("mt-4 text-2xl font-bold", tone === "destructive" ? "text-admin-destructive" : "text-admin-foreground")}>{value}</p>
      {(change || caption) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          {change && (
            <span className={cn("inline-flex shrink-0 items-center gap-0.5 font-semibold", down ? "text-admin-destructive" : "text-admin-success")}>
              {down ? <ArrowDownRight className="size-3.5" /> : <ArrowUpRight className="size-3.5" />}
              {change}
            </span>
          )}
          <span className="min-w-0 flex-1 text-admin-muted-foreground">{caption}</span>
        </div>
      )}
    </Panel>
  );
}

// Labels visuais livres (o Lovable usava um enum PT longo que não existe no
// banco) — mapeados a partir do status real (`StatusPedido`) por quem chama.
export function StatusBadge({ status }: { status: string }) {
  let tone = "bg-admin-muted text-admin-muted-foreground";
  if (["Finalizado", "Retirado", "Aguardando retirada", "Disponível", "Ativo", "Aprovada", "Concluída", "Concluído"].includes(status)) tone = "bg-admin-success-soft text-admin-success";
  else if (["Pendente", "Aguardando pagamento", "Agendada", "Novo", "Solicitado"].includes(status)) tone = "bg-admin-warning-soft text-admin-warning-foreground";
  else if (["Em preparo", "Recebido", "Ativa", "Processando"].includes(status)) tone = "bg-admin-info-soft text-admin-info";
  else if (["Cancelado", "Pausado", "Inativo", "Rejeitado"].includes(status)) tone = "bg-admin-destructive-soft text-admin-destructive";
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap", tone)}>{status}</span>;
}

export function SearchBox({
  placeholder = "Buscar...",
  value,
  onChange,
  className,
}: {
  placeholder?: string;
  value?: string;
  onChange?: (v: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("relative w-full sm:w-72", className)}>
      <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-admin-muted-foreground" />
      <Input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        className="h-10 bg-admin-card pl-9 shadow-none"
      />
    </div>
  );
}

export function Segmented({ items, value, onChange }: { items: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex max-w-full gap-1 overflow-x-auto rounded-md border border-admin-border bg-admin-card p-1">
      {items.map((item) => (
        <button
          key={item}
          onClick={() => onChange(item)}
          className={cn(
            "min-h-8 whitespace-nowrap rounded-sm px-3 text-xs font-semibold transition-colors",
            item === value ? "bg-admin-foreground text-admin-background" : "text-admin-muted-foreground hover:bg-admin-muted hover:text-admin-foreground",
          )}
        >
          {item}
        </button>
      ))}
    </div>
  );
}

export function AvatarName({ initials, name, detail }: { initials: string; name: string; detail?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-admin-secondary text-xs font-bold text-admin-secondary-foreground">
        {initials}
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-admin-foreground">{name}</p>
        {detail && <p className="truncate text-xs text-admin-muted-foreground">{detail}</p>}
      </div>
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="grid min-h-48 place-items-center p-8 text-center">
      <div>
        <div className="mx-auto mb-3 size-10 rounded-full bg-admin-muted" />
        <p className="font-semibold">{title}</p>
        <p className="mt-1 text-sm text-admin-muted-foreground">{description}</p>
      </div>
    </div>
  );
}

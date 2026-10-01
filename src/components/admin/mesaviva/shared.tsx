// Portado de src/components/admin/shared.tsx do protótipo Lovable "MesaViva"
// (projeto separado, ver CLAUDE.md). Só os nomes de classe de cor mudaram
// (bg-primary -> bg-admin-primary etc, tokens em globals.css / .admin-theme).
"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, RotateCw, Search } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { cn } from "@/lib/cn";
import { gruposNav, localizarRota } from "./nav";

/** Cabeçalho de página no padrão da landing: sobretítulo bordô (o grupo do menu,
 * derivado da rota) + título forte + frase de apoio. */
export function PageHeader({
  title,
  titleIcon,
  description,
  action,
  eyebrow,
}: {
  title: string;
  titleIcon?: ReactNode;
  description: string;
  action?: ReactNode;
  eyebrow?: string;
}) {
  const pathname = usePathname();
  const slug = pathname.split("/")[2] ?? "";
  const sobretitulo = eyebrow ?? localizarRota(gruposNav(slug), pathname)?.grupo.label;
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 flex-1">
        {sobretitulo && (
          <p className="mb-2 text-xs font-extrabold uppercase tracking-[0.08em] text-admin-primary">{sobretitulo}</p>
        )}
        <div className="flex items-center gap-2">
          <h1 className="text-3xl font-extrabold leading-tight text-admin-foreground sm:text-4xl">{title}</h1>
          {titleIcon}
        </div>
        <p className="mt-2 text-sm text-admin-muted-foreground sm:text-base">{description}</p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  );
}

export function Panel({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return <section id={id} className={cn("rounded-xl border border-admin-border bg-admin-card shadow-[0_1px_2px_oklch(0.22_0.018_25/6%)]", className)}>{children}</section>;
}

export function PanelHeader({
  title,
  description,
  action,
  eyebrow,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  eyebrow?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-admin-border px-5 py-4">
      <div className="min-w-0 flex-1">
        {eyebrow && <p className="mb-1 text-[11px] font-extrabold uppercase tracking-[0.08em] text-admin-primary">{eyebrow}</p>}
        <h2 className="text-base font-extrabold text-admin-foreground">{title}</h2>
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
      <p className={cn("mt-4 text-3xl font-extrabold tabular-nums", tone === "destructive" ? "text-admin-destructive" : "text-admin-foreground")}>{value}</p>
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

/** Ilustrações de traço simples, em uma cor só (bordô a 30%), com objetos de cozinha. */
export type IllustrationName = "grill" | "clipboard" | "chart" | "menu" | "printer" | "chat" | "plug" | "receipt";
export function Illustration({ name, className }: { name: IllustrationName; className?: string }) {
  const c = { fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const shapes: Record<IllustrationName, ReactNode> = {
    grill: <><rect x="14" y="40" width="68" height="12" rx="4" {...c} /><path d="M22 52v18M74 52v18M30 32c0-6 6-6 6-12M46 32c0-6 6-6 6-12M62 32c0-6 6-6 6-12M10 70h76" {...c} /></>,
    clipboard: <><rect x="22" y="16" width="52" height="64" rx="6" {...c} /><rect x="36" y="10" width="24" height="12" rx="4" {...c} /><path d="M34 40h28M34 52h28M34 64h16" {...c} /></>,
    chart: <><path d="M14 78h70M20 70V50M36 70V36M52 70V44M68 70V24M18 30l18-10 16 8 18-14" {...c} /></>,
    menu: <><path d="M20 14h44l12 12v56H20zM64 14v12h12M32 40h32M32 52h32M32 64h20" {...c} /></>,
    printer: <><rect x="16" y="36" width="64" height="28" rx="6" {...c} /><path d="M28 36V16h40v20M28 56h40v24H28zM36 66h24M36 73h16" {...c} /></>,
    chat: <><path d="M16 22h52a8 8 0 0 1 8 8v24a8 8 0 0 1-8 8H38l-14 12V62h-8a8 8 0 0 1-8-8V30a8 8 0 0 1 8-8zM28 38h36M28 48h22" {...c} /></>,
    plug: <><path d="M36 12v18M60 12v18M28 30h40v14a20 20 0 0 1-40 0zM48 64v18" {...c} /></>,
    receipt: <><path d="M24 12h48v70l-8-6-8 6-8-6-8 6-8-6-8 6zM34 32h28M34 44h28M34 56h16" {...c} /></>,
  };
  return (
    <svg viewBox="0 0 96 90" className={cn("h-20 w-24 text-admin-primary/30", className)} aria-hidden>
      {shapes[name]}
    </svg>
  );
}

export function EmptyState({
  title,
  description,
  illustration = "clipboard",
  action,
}: {
  title: string;
  description: string;
  illustration?: IllustrationName;
  action?: ReactNode;
}) {
  return (
    <div className="grid min-h-48 place-items-center p-8 text-center">
      <div className="flex flex-col items-center">
        <Illustration name={illustration} />
        <p className="mt-4 text-lg font-extrabold">{title}</p>
        <p className="mt-1 max-w-sm text-sm text-admin-muted-foreground">{description}</p>
        {action && <div className="mt-5">{action}</div>}
      </div>
    </div>
  );
}

export function ErrorState({
  title = "Não foi possível carregar",
  description = "Verifique sua conexão. Seus dados estão seguros.",
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="grid min-h-48 place-items-center p-8 text-center" role="alert">
      <div className="flex flex-col items-center">
        <span className="mb-4 grid size-12 place-items-center rounded-full bg-admin-destructive-soft text-admin-destructive">
          <AlertTriangle className="size-5" />
        </span>
        <p className="font-extrabold">{title}</p>
        <p className="mt-1 max-w-sm text-sm text-admin-muted-foreground">{description}</p>
        {onRetry && (
          <Button variant="outline" className="mt-5" onClick={onRetry}>
            <RotateCw /> Tentar de novo
          </Button>
        )}
      </div>
    </div>
  );
}

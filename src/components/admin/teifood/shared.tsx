// Portado de src/components/admin/shared.tsx do protótipo Lovable "TeiFood"
// (projeto separado, ver CLAUDE.md). Só os nomes de classe de cor mudaram
// (bg-primary -> bg-admin-primary etc, tokens em globals.css / .admin-theme).
"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, RotateCw, Search } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { cn } from "@/lib/cn";
import { usePathname } from "next/navigation";
import { gruposNav, localizarRota } from "@/components/admin/teifood/nav";

/** Cabeçalho de página compacto: título e ação principal na mesma linha. */
export function PageHeader({
  title,
  titleIcon,
  description,
  action,
}: {
  title: string;
  titleIcon?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  /** ignorado: o grupo já aparece no menu */
  eyebrow?: string;
}) {
  // o sobretítulo é o grupo do menu da tela atual
  const caminho = usePathname() ?? "";
  const loja = caminho.match(/^\/l\/([^/]+)\/gestao/)?.[1];
  const grupo = loja ? localizarRota(gruposNav(loja), caminho)?.grupo.label : undefined;
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        {grupo && <p className="mb-1 text-xs font-extrabold uppercase tracking-[0.12em] text-(--mv-foco)">{grupo}</p>}
        <div className="flex items-center gap-2">
          <h1 className="text-[1.65rem] font-extrabold leading-tight tracking-tight md:text-[2.1rem]">{title}</h1>
          {titleIcon}
        </div>
        {description && <p className="mt-0.5 max-w-2xl text-sm text-admin-muted-foreground">{description}</p>}
      </div>
      {action && <div className="max-w-full">{action}</div>}
    </header>
  );
}

/** Situação do que está na tela: decide a cor do número e do texto. Sempre com rótulo junto. */
export type Situacao = "pendente" | "preparo" | "pronto" | "entrega" | "erro" | "concluido";

export const COR_SITUACAO: Record<Situacao, string> = {
  pendente: "text-sit-pendente",
  preparo: "text-sit-preparo",
  pronto: "text-sit-pronto",
  entrega: "text-sit-entrega",
  erro: "text-sit-erro",
  concluido: "text-sit-concluido",
};

export const FUNDO_SITUACAO: Record<Situacao, string> = {
  pendente: "bg-sit-pendente-suave text-sit-pendente",
  preparo: "bg-sit-preparo-suave text-sit-preparo",
  pronto: "bg-sit-pronto-suave text-sit-pronto",
  entrega: "bg-sit-entrega-suave text-sit-entrega",
  erro: "bg-sit-erro-suave text-sit-erro",
  concluido: "bg-sit-concluido-suave text-sit-concluido",
};

/** Faixa com até 3 números, antes da lista. Com onClick, o número filtra. */
export function Indicadores({
  itens,
  caixaAlta = true,
}: {
  itens: { rotulo: string; valor: ReactNode; detalhe?: ReactNode; situacao?: Situacao; ativo?: boolean; onClick?: () => void }[];
  /** Falso deixa o rótulo (ex.: "Aguardando coleta") do jeito que foi escrito, sem virar CAIXA ALTA. */
  caixaAlta?: boolean;
}) {
  return (
    <div
      className="grid grid-cols-2 gap-3 lg:[grid-template-columns:var(--colunas)]"
      style={{ "--colunas": `repeat(${itens.length}, minmax(0, 1fr))` } as CSSProperties}
    >
      {itens.map((i) => {
        const Caixa = i.onClick ? "button" : "div";
        return (
          <Caixa
            key={i.rotulo}
            {...(i.onClick ? { type: "button" as const, onClick: i.onClick, "aria-pressed": !!i.ativo } : {})}
            className={cn("min-w-0 rounded-mv border border-admin-border bg-admin-card px-3 py-3 text-left shadow-(--mv-sombra) max-lg:last:odd:col-span-2 sm:px-4", i.onClick && "hover:bg-admin-muted focus-visible:-outline-offset-2", i.ativo && "bg-admin-muted")}
          >
            <span className={cn("block w-0 min-w-full truncate text-xs font-extrabold tracking-wide text-admin-muted-foreground", caixaAlta && "uppercase")}>{i.rotulo}</span>
            <span className={cn("block whitespace-nowrap font-(family-name:--font-marca) text-lg font-bold tabular-nums sm:text-2xl xl:text-[1.75rem]", i.situacao && COR_SITUACAO[i.situacao])}>{i.valor}</span>
            {i.detalhe && <span className="block w-0 min-w-full truncate text-xs text-admin-muted-foreground">{i.detalhe}</span>}
          </Caixa>
        );
      })}
    </div>
  );
}

/** Numa fileira de abas rolável, traz a ativa pra dentro da vista (só a fileira rola). */
export function useMostrarAbaAtiva<T extends HTMLElement>(chave: string) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const fileira = ref.current;
    const ativa = fileira?.querySelector('[aria-selected="true"], [aria-current="page"]');
    if (!fileira || !ativa) return;
    const f = fileira.getBoundingClientRect();
    const a = ativa.getBoundingClientRect();
    if (a.left < f.left || a.right > f.right) fileira.scrollLeft += a.left - f.left - (f.width - a.width) / 2;
  }, [chave]);
  return ref;
}

/** Fileira de abas com sublinhado (dentro da tela e entre as telas de uma área). */
export const PILULAS = "relative flex w-max max-w-full gap-1 overflow-x-auto border-b border-admin-border [scrollbar-width:none]";
export const PILULA = "flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap border-b-[3px] border-transparent px-3.5 text-sm font-bold no-underline focus-visible:-outline-offset-2 max-sm:min-h-11";
export const PILULA_ATIVA = "!border-botao text-navy";
export const PILULA_INATIVA = "text-admin-muted-foreground hover:text-admin-foreground";

/** Abas dentro de uma tela (as abas entre telas vêm do menu, pelo AppShell). */
export function Abas({
  itens,
  valor,
  onChange,
}: {
  itens: { valor: string; rotulo: string; contador?: number }[];
  valor: string;
  onChange: (v: string) => void;
}) {
  const fileira = useMostrarAbaAtiva<HTMLDivElement>(valor);
  return (
    <div ref={fileira} role="tablist" className={PILULAS}>
      {itens.map((i) => {
        const ativo = i.valor === valor;
        return (
          <button
            key={i.valor}
            type="button"
            role="tab"
            aria-selected={ativo}
            onClick={() => onChange(i.valor)}
            className={cn(
              PILULA,
              ativo ? PILULA_ATIVA : PILULA_INATIVA,
            )}
          >
            {i.rotulo}
            {!!i.contador && <span className="rounded-md bg-destaque-suave px-1.5 text-xs text-navy tabular-nums">{i.contador}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function Esqueleto({ className }: { className?: string }) {
  return <div aria-hidden className={cn("mv-brilho mv-brilho-painel rounded-lg", className)} />;
}

export function Panel({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return <section id={id} className={cn("rounded-mv border border-admin-border bg-admin-card shadow-(--mv-sombra)", className)}>{children}</section>;
}

export function PanelHeader({
  title,
  description,
  action,
  eyebrow,
  icone,
}: {
  title: string;
  icone?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  eyebrow?: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-2 sm:px-5">
      <div className="min-w-0 flex-1">
        {eyebrow && <p className="text-xs font-semibold text-admin-muted-foreground">{eyebrow}</p>}
        <h2 className="flex items-center gap-2 text-lg font-bold text-admin-foreground">{icone}{title}</h2>
        {description && <p className="mt-0.5 text-xs text-admin-muted-foreground">{description}</p>}
      </div>
      {action && <div className="max-w-full">{action}</div>}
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
  situacao,
}: {
  label: string;
  value: string;
  change?: string;
  caption?: string;
  icon?: ReactNode;
  // "destructive" = desconto (taxas, reembolsos)
  tone?: "primary" | "destructive";
  situacao?: Situacao;
}) {
  const down = change?.startsWith("-");
  const cor = situacao ?? (tone === "destructive" ? "erro" : undefined);
  return (
    <Panel className="p-4">
      <div className="flex items-center gap-2 text-admin-muted-foreground [&_svg]:size-4 [&_svg]:shrink-0">
        {icon}
        <span className="min-w-0 truncate text-sm font-semibold">{label}</span>
      </div>
      <p className={cn("mt-1 text-2xl font-extrabold tabular-nums", cor && COR_SITUACAO[cor])}>{value}</p>
      {(change || caption) && (
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
          {change && (
            <span className={cn("inline-flex shrink-0 items-center gap-0.5 font-bold", down ? "text-sit-erro" : "text-sit-pronto")}>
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
  const situacao: Situacao = ["Finalizado", "Pronto", "Aguardando retirada", "Disponível", "Ativo", "Ativa", "Aprovada"].includes(status)
    ? "pronto"
    : ["Pendente", "Aguardando pagamento", "Agendada", "Novo", "Solicitado"].includes(status)
      ? "pendente"
      : ["Em preparo", "Recebido", "Processando"].includes(status)
        ? "preparo"
        : ["Em entrega", "A caminho", "Saiu para entrega"].includes(status)
          ? "entrega"
          : ["Cancelado", "Rejeitado", "Atrasado", "Pausado"].includes(status)
            ? "erro"
            : "concluido";
  return <span className={cn("inline-flex items-center whitespace-nowrap rounded-[5px] px-2.5 py-1 text-xs font-bold", FUNDO_SITUACAO[situacao])}>{status}</span>;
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
    <div className={cn("relative w-full sm:w-72 lg:max-w-[560px]", className)}>
      <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-admin-muted-foreground" />
      <Input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        className="bg-admin-card pl-9"
      />
    </div>
  );
}

export function Segmented({ items, value, onChange }: { items: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex max-w-full flex-wrap gap-1 rounded-3xl bg-admin-muted p-1">
      {items.map((item) => (
        <button
          key={item}
          onClick={() => onChange(item)}
          className={cn(
            "min-h-9 flex-auto whitespace-nowrap rounded-full px-3.5 text-sm font-bold max-sm:min-h-11",
            item === value ? "bg-destaque-suave text-navy shadow-[inset_0_0_0_1px_var(--mv-botao)]" : "text-admin-muted-foreground hover:text-admin-foreground",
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
        <p className="line-clamp-2 text-sm font-semibold break-words text-admin-foreground">{name}</p>
        {detail && <p className="truncate text-xs text-admin-muted-foreground">{detail}</p>}
      </div>
    </div>
  );
}

/** Ilustrações de traço simples, em cinza, com objetos de cozinha. */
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
    <svg viewBox="0 0 96 90" className={cn("h-16 w-20 text-admin-muted-foreground/40", className)} aria-hidden>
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
  description?: string;
  illustration?: IllustrationName;
  action?: ReactNode;
}) {
  return (
    <div className="grid min-h-40 place-items-center px-4 py-8 text-center">
      <div className="flex flex-col items-center">
        <Illustration name={illustration} />
        <p className="mt-3 text-base font-extrabold">{title}</p>
        {description && <p className="mt-1 max-w-sm text-sm text-admin-muted-foreground">{description}</p>}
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

"use client";

// Portado de src/components/admin/app-shell.tsx do protótipo Lovable
// "MesaViva". Adaptações pro Next.js App Router:
//  - @tanstack/react-router Link/useRouterState -> next/link + usePathname
//  - rotas fixas (/pedidos etc) -> prefixadas com /l/{lojaSlug}/gestao
//  - marca "MesaViva" -> nome real da loja (nomeLoja)
//  - toggle "loja aberta/fechada" e menu do usuário ligados à lógica real
//    (mesma usada em AdminDashboardSupabase / AdminLogoutButton)
import { useRouter } from "next/navigation";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import {
  BarChart3,
  Bell,
  BookOpen,
  ChevronDown,
  CircleDollarSign,
  CreditCard,
  FileText,
  History,
  MessageCircle,
  Percent,
  Plug,
  Printer,
  LogOut,
  Menu,
  Megaphone,
  MoreVertical,
  PackageOpen,
  Settings,
  TrendingUp,
  Users,
  Utensils,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/shadcn/dropdown-menu";
import { Switch } from "@/components/ui/shadcn/switch";
import { cn } from "@/lib/cn";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

export interface AdminNavItem {
  href: string;
  label: string;
  icon: typeof BarChart3;
  badge?: string;
  exact?: boolean;
  // tela ainda não existe de verdade — some do link (fica só um texto "em
  // breve" ao lado do rótulo) e o clique não navega pra lugar nenhum.
  emBreve?: boolean;
}

function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/);
  return ((partes[0]?.[0] ?? "") + (partes[1]?.[0] ?? "")).toUpperCase() || "?";
}

function Brand({ nomeLoja }: { nomeLoja: string }) {
  return (
    <div className="flex h-16 items-center gap-3 px-5 md:h-[clamp(48px,7vh,64px)]">
      <span className="grid size-9 place-items-center rounded-md bg-admin-primary text-admin-primary-foreground">
        <Utensils className="size-5" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-lg font-extrabold leading-none text-admin-sidebar-foreground">
          {nomeLoja}
        </p>
        <p className="mt-1 text-[10px] font-semibold uppercase text-admin-sidebar-muted">
          Gestão do food truck
        </p>
      </div>
    </div>
  );
}

/** Itens do menu — a mesma lista alimenta a lateral (desktop) e a barra
 * inferior do celular (só os 4 primeiros; o resto vai em "Mais"). */
function itensNav(lojaSlug: string): AdminNavItem[] {
  const base = `/l/${lojaSlug}/gestao`;
  return [
    { href: base, label: "Início", icon: BarChart3 },
    { href: `${base}/pedidos`, label: "Pedidos Novos", icon: PackageOpen, exact: true },
    { href: `${base}/pedidos/historico`, label: "Pedidos Históricos", icon: History },
    { href: `${base}/cardapio`, label: "Cardápio", icon: BookOpen },
    { href: `${base}/clientes`, label: "Clientes", icon: Users },
    { href: `${base}/marketing`, label: "Marketing", icon: Megaphone },
    { href: `${base}/pagamentos`, label: "Pagamentos", icon: CreditCard },
    { href: `${base}/promocoes`, label: "Promoções", icon: Percent },
    { href: `${base}/financas`, label: "Receita", icon: CircleDollarSign },
    { href: `${base}/relatorios`, label: "Relatórios", icon: TrendingUp },
    { href: `${base}/fiscal`, label: "Fiscal", icon: FileText },
    { href: `${base}/impressao`, label: "Impressão", icon: Printer },
    { href: `${base}/integracoes`, label: "Integrações", icon: Plug },
    { href: `${base}/whatsapp`, label: "WhatsApp Business", icon: MessageCircle, emBreve: true },
    { href: `${base}/loja`, label: "Configurações", icon: Settings },
  ];
}

function useSair() {
  const router = useRouter();
  return async function sair() {
    if (isSupabaseConfigured) {
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      await supabase.auth.signOut();
    }
    router.push("/login");
  };
}

function SidebarContent({
  lojaSlug,
  nomeLoja,
  nomeAdmin,
  close,
}: {
  lojaSlug: string;
  nomeLoja: string;
  nomeAdmin: string;
  close?: () => void;
}) {
  const pathname = usePathname();
  const sair = useSair();
  const base = `/l/${lojaSlug}/gestao`;

  const nav = itensNav(lojaSlug);

  return (
    <div className="flex h-full flex-col">
      <Brand nomeLoja={nomeLoja} />
      <nav
        className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-5 md:gap-0.5 md:py-3"
        aria-label="Navegação principal"
      >
        <p className="mb-2 px-3 text-[10px] font-bold uppercase text-admin-sidebar-muted md:hidden">
          Principal
        </p>
        {nav.map(({ href, label, icon: Icon, badge, exact, emBreve }) => {
          const active =
            href === base || exact ? pathname === href : pathname.startsWith(href);
          const classeBase = cn(
            "flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm font-semibold transition-colors md:min-h-8 md:flex-1 md:max-h-14",
            emBreve
              ? "cursor-default text-admin-sidebar-muted/70"
              : active
                ? "bg-admin-sidebar-accent text-admin-primary"
                : "text-admin-sidebar-muted hover:bg-admin-sidebar-accent hover:text-admin-sidebar-foreground",
          );
          const conteudo = (
            <>
              <Icon className="size-[18px]" />
              <span className="flex-1">{label}</span>
              {emBreve && <span className="text-[10px] font-bold uppercase tracking-wide text-admin-sidebar-muted/70">em breve</span>}
              {badge && (
                <span className="grid size-5 place-items-center rounded-full bg-admin-primary text-[10px] font-bold text-admin-primary-foreground">
                  {badge}
                </span>
              )}
            </>
          );
          // "em breve": nada clicável de verdade — sem navegação, só o rótulo.
          if (emBreve) {
            return (
              <button key={href} type="button" className={classeBase} onClick={(e) => e.preventDefault()} aria-disabled="true">
                {conteudo}
              </button>
            );
          }
          return (
            <Link key={href} href={href} onClick={close} className={classeBase}>
              {conteudo}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-admin-sidebar-border p-3 md:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex w-full items-center gap-3 rounded-md p-2 text-left hover:bg-admin-sidebar-accent">
              <span className="grid size-9 place-items-center rounded-full bg-admin-secondary text-xs font-bold">
                {iniciais(nomeAdmin)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-admin-sidebar-foreground">
                  {nomeAdmin}
                </span>
                <span className="block text-xs text-admin-sidebar-muted">
                  Administrador
                </span>
              </span>
              <MoreVertical className="size-4 text-admin-sidebar-muted" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="end" className="w-52">
            <DropdownMenuLabel>Minha conta</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={sair} className="text-admin-destructive">
              <LogOut /> Sair
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

export function AppShell({
  lojaSlug,
  nomeLoja,
  nomeAdmin = "Admin",
  aberto,
  foraDoHorario,
  onToggleAberto,
  children,
}: {
  lojaSlug: string;
  nomeLoja: string;
  nomeAdmin?: string;
  aberto?: boolean;
  foraDoHorario?: boolean;
  onToggleAberto?: () => void;
  children: React.ReactNode;
}) {
  const [mobile, setMobile] = useState(false);
  const sair = useSair();
  const pathname = usePathname();
  const base = `/l/${lojaSlug}/gestao`;
  const rapidos = itensNav(lojaSlug).slice(0, 4);
  return (
    <div className="admin-theme min-h-screen bg-admin-background text-admin-foreground">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-admin-sidebar-border bg-admin-sidebar md:block">
        <SidebarContent
          lojaSlug={lojaSlug}
          nomeLoja={nomeLoja}
          nomeAdmin={nomeAdmin}
        />
      </aside>
      {mobile && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            aria-label="Fechar menu"
            className="absolute inset-0 bg-admin-overlay"
            onClick={() => setMobile(false)}
          />
          <aside className="relative h-full w-[86%] max-w-72 border-r border-admin-sidebar-border bg-admin-sidebar">
            <button
              aria-label="Fechar menu"
              onClick={() => setMobile(false)}
              className="absolute right-3 top-4 z-10 grid size-8 place-items-center rounded-md text-admin-sidebar-muted hover:bg-admin-sidebar-accent"
            >
              <X className="size-5" />
            </button>
            <SidebarContent
              lojaSlug={lojaSlug}
              nomeLoja={nomeLoja}
              nomeAdmin={nomeAdmin}
              close={() => setMobile(false)}
            />
          </aside>
        </div>
      )}
      <div className="md:pl-60">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-admin-border bg-admin-background/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Abrir menu"
              onClick={() => setMobile(true)}
              className="md:hidden"
            >
              <Menu />
            </Button>
            <div className="md:hidden">
              <p className="truncate text-sm font-extrabold">{nomeLoja}</p>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {aberto !== undefined && (
              <div className="flex items-center gap-2 rounded-full border border-admin-border bg-admin-card py-1 pl-3 pr-2">
                <span className={cn("size-2 rounded-full", aberto && !foraDoHorario ? "bg-admin-success" : "bg-admin-muted-foreground")} />
                <span className="hidden text-xs font-semibold sm:inline">Loja {foraDoHorario ? "fora do horário" : aberto ? "aberta" : "fechada"}</span>
                <Switch aria-label="Alterar status da loja" checked={aberto} onCheckedChange={() => onToggleAberto?.()} />
              </div>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label="Notificações"
              className="relative"
            >
              <Bell />
              <span className="absolute right-2 top-2 size-1.5 rounded-full bg-admin-primary" />
            </Button>
            <div className="hidden h-6 w-px bg-admin-border sm:block" />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="hidden items-center gap-2 rounded-md px-2 py-1.5 hover:bg-admin-muted sm:flex">
                  <span className="grid size-7 place-items-center rounded-full bg-admin-secondary text-[10px] font-bold">
                    {iniciais(nomeAdmin)}
                  </span>
                  <span className="text-xs font-semibold">{nomeAdmin}</span>
                  <ChevronDown className="size-3.5 text-admin-muted-foreground" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel>Minha conta</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={sair} className="text-admin-destructive">
                  <LogOut /> Sair
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main className="mx-auto max-w-[1600px] p-4 pb-24 sm:p-6 md:pb-8 lg:p-8">
          {children}
        </main>
        <nav
          aria-label="Navegação rápida"
          className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-admin-border bg-admin-card/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
        >
          {rapidos.map(({ href, label, icon: Icon, exact }) => {
            const ativo =
              href === base || exact ? pathname === href : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex min-h-16 flex-col items-center justify-center gap-1 text-[10px] font-bold",
                  ativo ? "text-admin-primary" : "text-admin-muted-foreground",
                )}
              >
                <Icon className="size-5" />
                <span>{label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMobile(true)}
            className="flex min-h-16 flex-col items-center justify-center gap-1 text-[10px] font-bold text-admin-muted-foreground"
          >
            <Menu className="size-5" />
            <span>Mais</span>
          </button>
        </nav>
      </div>
    </div>
  );
}

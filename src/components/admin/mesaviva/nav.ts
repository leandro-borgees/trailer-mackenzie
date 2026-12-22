// Navegação da Gestão, agrupada (redesign "Balcão Vivo", 2026-10-01 — plano do
// Lovable em .lovable/plan.md do projeto Restaurant Hub). Usada pela lateral,
// pela barra inferior do celular, pela busca Ctrl+K e pelo eyebrow do PageHeader.
import {
  BarChart3,
  BookOpen,
  Boxes,
  CircleDollarSign,
  CreditCard,
  FileText,
  History,
  Megaphone,
  MessageCircle,
  PackageOpen,
  Percent,
  Plug,
  Printer,
  Settings,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface AdminNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** só casa com o caminho exato (ex.: Início e Pedidos, que têm sub-rotas) */
  exact?: boolean;
  /** tela ainda não existe de verdade: sem navegação, só o rótulo */
  emBreve?: boolean;
  /** atalho de teclado (G + tecla) */
  atalho?: string;
}

export interface AdminNavGroup {
  label: string;
  items: AdminNavItem[];
}

export function gruposNav(lojaSlug: string): AdminNavGroup[] {
  const base = `/l/${lojaSlug}/gestao`;
  return [
    {
      label: "Operação do dia",
      items: [
        { href: base, label: "Início", icon: BarChart3, exact: true, atalho: "i" },
        { href: `${base}/pedidos`, label: "Pedidos", icon: PackageOpen, exact: true, atalho: "p" },
        { href: `${base}/pedidos/historico`, label: "Histórico de pedidos", icon: History },
        { href: `${base}/cardapio`, label: "Cardápio", icon: BookOpen, atalho: "c" },
        { href: `${base}/estoque`, label: "Estoque", icon: Boxes },
      ],
    },
    {
      label: "Vendas",
      items: [
        { href: `${base}/financas`, label: "Receita", icon: CircleDollarSign },
        { href: `${base}/relatorios`, label: "Relatórios", icon: TrendingUp, atalho: "r" },
        { href: `${base}/clientes`, label: "Clientes", icon: Users },
      ],
    },
    {
      label: "Crescimento",
      items: [
        { href: `${base}/promocoes`, label: "Promoções", icon: Percent },
        { href: `${base}/marketing`, label: "Marketing", icon: Megaphone },
        { href: `${base}/whatsapp`, label: "WhatsApp", icon: MessageCircle, emBreve: lojaSlug !== "loja-teste" },
      ],
    },
    {
      label: "Loja e ajustes",
      items: [
        { href: `${base}/loja`, label: "Configurações", icon: Settings },
        { href: `${base}/pagamentos`, label: "Pagamentos", icon: CreditCard },
        { href: `${base}/integracoes`, label: "Integrações", icon: Plug },
        { href: `${base}/impressao`, label: "Impressão", icon: Printer },
        { href: `${base}/fiscal`, label: "Fiscal", icon: FileText },
      ],
    },
  ];
}

export function itemAtivo(item: AdminNavItem, pathname: string) {
  return item.exact ? pathname === item.href : pathname.startsWith(item.href);
}

/** Item e grupo da rota atual (o mais específico vence: histórico > pedidos). */
export function localizarRota(grupos: AdminNavGroup[], pathname: string) {
  let melhor: { item: AdminNavItem; grupo: AdminNavGroup } | null = null;
  for (const grupo of grupos) {
    for (const item of grupo.items) {
      if (!itemAtivo(item, pathname)) continue;
      if (!melhor || item.href.length > melhor.item.href.length) melhor = { item, grupo };
    }
  }
  return melhor;
}

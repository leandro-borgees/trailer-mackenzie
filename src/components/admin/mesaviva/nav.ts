// Navegação da Gestão: 8 áreas em 4 grupos (auditoria de 22/12/2026). As telas que
// antes eram itens de menu viraram abas da área; nenhuma rota mudou. Usada pela
// lateral, pela barra inferior do celular, pela busca Ctrl+K e pelas abas do topo.
import {
  BarChart3,
  Coins,
  House,
  ReceiptText,
  Settings,
  Tag,
  Users,
  Utensils,
  type LucideIcon,
} from "lucide-react";

export interface AdminAba {
  href: string;
  /** rótulo curto, na barra de abas */
  label: string;
  /** rótulo completo, na busca e no "Mais" do celular */
  titulo: string;
  exact?: boolean;
  /** tela ainda não liberada: sem navegação */
  emBreve?: boolean;
}

export interface AdminNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** só casa com o caminho exato (Início) */
  exact?: boolean;
  /** atalho de teclado (G + tecla) */
  atalho?: string;
  abas?: AdminAba[];
  /** no computador, as abas viram um sub-menu à esquerda do conteúdo */
  lateral?: boolean;
}

export interface AdminNavGroup {
  label: string;
  items: AdminNavItem[];
}

export function gruposNav(lojaSlug: string): AdminNavGroup[] {
  const base = `/l/${lojaSlug}/gestao`;
  return [
    {
      label: "Hoje",
      items: [
        { href: base, label: "Início", icon: House, exact: true, atalho: "i" },
        {
          href: `${base}/pedidos`,
          label: "Pedidos",
          icon: ReceiptText,
          atalho: "p",
          abas: [
            { href: `${base}/pedidos`, label: "Fila", titulo: "Pedidos", exact: true },
            { href: `${base}/pedidos/historico`, label: "Histórico", titulo: "Histórico de pedidos" },
          ],
        },
      ],
    },
    {
      label: "Cardápio",
      items: [
        {
          href: `${base}/cardapio`,
          label: "Cardápio",
          icon: Utensils,
          atalho: "c",
          abas: [
            { href: `${base}/cardapio`, label: "Produtos", titulo: "Cardápio" },
            { href: `${base}/estoque`, label: "Estoque", titulo: "Estoque e ingredientes" },
          ],
        },
        { href: `${base}/promocoes`, label: "Promoções", icon: Tag },
      ],
    },
    {
      label: "Negócio",
      items: [
        {
          href: `${base}/clientes`,
          label: "Clientes",
          icon: Users,
          abas: [
            { href: `${base}/clientes`, label: "Lista", titulo: "Clientes" },
            { href: `${base}/marketing`, label: "Campanhas", titulo: "Campanhas de marketing" },
          ],
        },
        { href: `${base}/financas`, label: "Dinheiro", icon: Coins },
        { href: `${base}/relatorios`, label: "Relatórios", icon: BarChart3, atalho: "r" },
      ],
    },
    {
      label: "Loja",
      items: [
        {
          href: `${base}/loja`,
          label: "Ajustes",
          icon: Settings,
          lateral: true,
          abas: [
            { href: `${base}/loja`, label: "Loja", titulo: "Ajustes da loja", exact: true },
            { href: `${base}/loja/frete`, label: "Frete e margem", titulo: "Frete e margem por região" },
            { href: `${base}/pagamentos`, label: "Pagamentos", titulo: "Pagamentos" },
            { href: `${base}/integracoes`, label: "Canais", titulo: "Canais de venda (iFood, 99Food)" },
            { href: `${base}/whatsapp`, label: "WhatsApp", titulo: "WhatsApp", emBreve: lojaSlug !== "loja-teste" },
            { href: `${base}/impressao`, label: "Este aparelho", titulo: "Este aparelho (impressão)" },
            { href: `${base}/fiscal`, label: "Fiscal", titulo: "Fiscal" },
          ],
        },
      ],
    },
  ];
}

export function abaAtiva(aba: { href: string; exact?: boolean }, pathname: string) {
  return aba.exact ? pathname === aba.href : pathname === aba.href || pathname.startsWith(`${aba.href}/`);
}

/** Área, grupo e aba da rota atual. */
export function localizarRota(grupos: AdminNavGroup[], pathname: string) {
  for (const grupo of grupos) {
    for (const item of grupo.items) {
      const aba = item.abas?.find((a) => abaAtiva(a, pathname));
      if (aba || (!item.abas && abaAtiva(item, pathname))) return { item, grupo, aba };
    }
  }
  return null;
}

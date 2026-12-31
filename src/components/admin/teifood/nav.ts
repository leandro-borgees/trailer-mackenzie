// Navegação da Gestão: áreas agrupadas por função, cada tela frequente com acesso direto.
// antes eram itens de menu viraram abas da área; nenhuma rota mudou. Usada pela
// lateral, pela barra inferior do celular, pela busca Ctrl+K e pelas abas do topo.
import {
  BarChart3,
  Bell,
  Bike,
  Boxes,
  Calculator,
  ChefHat,
  Clock,
  Coins,
  Heart,
  House,
  Maximize2,
  ShoppingCart,
  Wallet,
  Megaphone,
  Plug,
  Printer,
  ReceiptText,
  Settings,
  Star,
  Tag,
  Target,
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
  /** sem aba nem item no "Mais": chega-se por link ou pela busca */
  oculta?: boolean;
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
  /** abre numa aba nova, sem sair da tela atual (tela de operação, pra deixar numa TV/tablet à parte) */
  externo?: boolean;
}

export interface AdminNavGroup {
  label: string;
  items: AdminNavItem[];
}

export function gruposNav(lojaSlug: string, papel: "dono" | "gerente" | "atendente" | "operador" = "dono"): AdminNavGroup[] {
  const base = `/l/${lojaSlug}/gestao`;
  const um = (caminho: string, label: string, icon: LucideIcon, extra: Partial<AdminNavItem> = {}): AdminNavItem => ({ href: `${base}${caminho}`, label, icon, ...extra });
  const souAtendente = papel === "atendente";

  // operador: gestor de pedidos simplificado (pedido do dono em 31/12/2026, comparando
  // com o Gestor de Pedidos do BigDim) — só o dia a dia de balcão/cozinha, nada de
  // financeiro, clientes, marketing ou o resto das configurações (também travado no
  // banco: RLS e trigger de preço, igual o atendente).
  if (papel === "operador") {
    return [
      {
        label: "Operação",
        items: [
          um("/pedidos", "Pedidos", ReceiptText, { atalho: "p" }),
          um("/pedidos?modo=balcao", "Fila de Pedidos", Maximize2, { externo: true }),
          um("/producao", "Produção", ChefHat),
          um("/cardapio", "Cardápio", Utensils),
          um("/tempo-entrega", "Acréscimo de tempo", Clock),
          um("/relatorios", "Relatórios", BarChart3),
          um("/impressao", "Impressão", Printer),
        ],
      },
    ];
  }

  return [
    {
      label: "Operação",
      items: [
        um("", "Início", House, { exact: true, atalho: "i" }),
        um("/pedidos", "Pedidos", ReceiptText, {
          atalho: "p",
          abas: [
            { href: `${base}/pedidos`, label: "Fila", titulo: "Pedidos", exact: true },
            { href: `${base}/pedidos/historico`, label: "Histórico", titulo: "Histórico de pedidos" },
            { href: `${base}/pedidos/ocorrencias`, label: "Ocorrências", titulo: "Ocorrências: atrasos e cancelamentos" },
          ],
        }),
        um("/pedidos?modo=balcao", "Fila de Pedidos", Maximize2, { externo: true }),
        um("/producao", "Produção", ChefHat),
        um("/entregas", "Entregas", Bike),
        um("/caixa", "Caixa", Wallet),
        um("/avisos", "Avisos", Bell),
      ],
    },
    {
      label: "Produto",
      items: [
        um("/cardapio", "Cardápio", Utensils, {
          atalho: "c",
          abas: [
            { href: `${base}/cardapio`, label: "Produtos", titulo: "Cardápio", exact: true },
            { href: `${base}/cardapio/disponibilidade`, label: "Disponibilidade", titulo: "Disponibilidade do cardápio" },
          ],
        }),
        um("/estoque", "Estoque", Boxes),
        um("/fichas", "Fichas técnicas", Calculator, {
          abas: [
            { href: `${base}/fichas`, label: "Fichas", titulo: "Fichas e custos", exact: true },
            { href: `${base}/fichas/calculadora`, label: "Calculadora de preço", titulo: "Calculadora de preço" },
          ],
        }),
        um("/compras", "Compras", ShoppingCart),
      ],
    },
    {
      label: "Clientes",
      items: [
        um("/clientes", "Clientes", Users, {
          abas: [
            { href: `${base}/clientes`, label: "Lista", titulo: "Clientes", exact: true },
            { href: `${base}/clientes/segmentos`, label: "Segmentos e perfil", titulo: "Segmentos de clientes" },
            { href: `${base}/clientes/importacao`, label: "Importação", titulo: "Importar clientes e histórico de pedidos" },
          ],
        }),
        um("/marketing/fidelidade", "Fidelidade", Heart),
      ],
    },
    {
      label: "Marketing",
      items: [
        um("/promocoes", "Promoções", Tag),
        um("/marketing", "Campanhas", Megaphone, {
          abas: [
            { href: `${base}/marketing`, label: "Campanhas", titulo: "Campanhas", exact: true },
            { href: `${base}/marketing/conteudo`, label: "Criar post", titulo: "Criar post para redes sociais" },
            { href: `${base}/marketing/sorteios`, label: "Sorteios", titulo: "Sorteios" },
          ],
        }),
        // ponytail: só a loja de teste até a Meta aprovar (mesmo padrão de ADS_LOJAS)
        ...(lojaSlug === "loja-teste" ? [um("/anuncios", "Anúncios", Target)] : []),
        um("/marketing/avaliacoes", "Avaliações", Star),
      ],
    },
    {
      label: "Financeiro",
      items: [
        um("/financas", "Finanças", Coins, {
          abas: [
            { href: `${base}/financas`, label: "Vendas e repasses", titulo: "Financeiro por canal", exact: true },
            { href: `${base}/financas/contas`, label: "Contas e despesas", titulo: "Contas a pagar e receber" },
            { href: `${base}/financas/resultado`, label: "Resultado", titulo: "Resultado do mês" },
          ],
        }),
        um("/relatorios", "Relatórios", BarChart3, {
          atalho: "r",
          abas: [
            { href: `${base}/relatorios`, label: "Vendas", titulo: "Relatório de vendas", exact: true },
            { href: `${base}/desempenho`, label: "Canais e datas", titulo: "Desempenho por canal e datas", oculta: true },
            { href: `${base}/relatorios/produtos`, label: "Produtos", titulo: "Desempenho dos produtos (curva ABC)" },
            { href: `${base}/relatorios/operacao`, label: "Operação", titulo: "Operação e tempos" },
            { href: `${base}/relatorios/estoque`, label: "Estoque", titulo: "Consumo e perdas" },
            { href: `${base}/relatorios/entregas`, label: "Entregas", titulo: "Relatório de entregas" },
            { href: `${base}/relatorios/clientes`, label: "Clientes", titulo: "Relatório de clientes" },
            { href: `${base}/relatorios/margem`, label: "Margem", titulo: "Margem por canal, produto e região" },
          ],
        }),
      ],
    },
    {
      label: "Configurações",
      items: [
        um("/integracoes", "Canais de venda", Plug, {
          abas: [
            { href: `${base}/integracoes`, label: "Conexões", titulo: "Canais de venda", exact: true },
            { href: `${base}/integracoes/saude`, label: "Saúde dos canais", titulo: "Saúde dos canais" },
            { href: `${base}/integracoes/vinculos`, label: "Vínculos", titulo: "Vínculos de produtos" },
          ],
        }),
        um("/loja", "Ajustes", Settings, {
          abas: [
            { href: `${base}/loja`, label: "Loja", titulo: "Ajustes da loja", exact: true },
            { href: `${base}/loja?secao=entrega`, label: "Entrega", titulo: "Entrega" },
            { href: `${base}/loja?secao=aparencia`, label: "Aparência", titulo: "Aparência do cardápio" },
            { href: `${base}/loja/frete`, label: "Frete e margem", titulo: "Frete e margem por região" },
            // atendente não vê financeiro (também travado no banco: RLS e trigger de preço)
            ...(souAtendente ? [] : [{ href: `${base}/pagamentos`, label: "Pagamentos", titulo: "Pagamentos" }]),
            // o WhatsApp só aparece onde já funciona
            ...(lojaSlug === "loja-teste" ? [{ href: `${base}/whatsapp`, label: "WhatsApp", titulo: "WhatsApp" }] : []),
            { href: `${base}/impressao`, label: "Este aparelho", titulo: "Este aparelho (impressão)" },
            { href: `${base}/fiscal`, label: "Fiscal", titulo: "Fiscal" },
            { href: `${base}/equipe`, label: "Equipe", titulo: "Equipe e papéis" },
          ],
        }),
      ],
    },
  // atendente não vê o grupo Financeiro inteiro (Finanças e Relatórios)
  ].filter((grupo) => !(souAtendente && grupo.label === "Financeiro"));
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

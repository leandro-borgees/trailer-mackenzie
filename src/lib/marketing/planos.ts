export interface Plano {
  id: string;
  nome: string;
  descricao: string;
  /** Valor mensal em reais. `null` = ainda não definido (a tela mostra "A definir"). */
  precoMensal: number | null;
  destaque: boolean;
  itens: string[];
}

// TODO(preços): preencher `precoMensal` de cada plano quando os valores forem
// definidos. Os nomes e os itens abaixo são um ponto de partida (vieram do
// protótipo) e também podem mudar. Nenhum valor aqui é cobrado de ninguém:
// o checkout de assinatura ainda não existe.
export const planos: Plano[] = [
  {
    id: "essencial",
    nome: "Essencial",
    descricao: "Para começar a vender com o seu link.",
    precoMensal: null,
    destaque: false,
    itens: ["Cardápio digital", "Pedidos ilimitados", "Pagamento via Pix"],
  },
  {
    id: "profissional",
    nome: "Profissional",
    descricao: "Para quem quer vender mais e acompanhar tudo.",
    precoMensal: null,
    destaque: true,
    itens: ["Tudo do Essencial", "Pix e cartão", "Relatórios completos"],
  },
  {
    id: "rede",
    nome: "Rede",
    descricao: "Para quem tem mais de uma loja.",
    precoMensal: null,
    destaque: false,
    itens: ["Múltiplas lojas", "Gestão centralizada", "Suporte prioritário"],
  },
];

export function formatarPrecoPlano(plano: Plano): string {
  if (plano.precoMensal === null) return "A definir";
  return plano.precoMensal.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
}

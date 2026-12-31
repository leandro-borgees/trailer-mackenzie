// Dados fictícios das telas de gestão, do cardápio público e do super admin. Só servidor.
import type { Campanha, EnvioCampanha } from "@/lib/data/campanhas-admin";
import type { ClienteAdmin } from "@/lib/data/clientes-admin";
import type { ClienteExterno } from "@/lib/data/clientes-externos";
import type { ClienteManual } from "@/lib/data/clientes-manuais";
import type { Transacao } from "@/lib/data/financas-admin";
import type { LojaFiscal } from "@/lib/data/fiscal";
import type { IntegracaoLoja } from "@/lib/data/integracoes";
import type { ConfigEntregaAdmin, LojaDadosPublicos } from "@/lib/data/loja-config";
import type { PromocaoAdmin } from "@/lib/data/promocoes-admin";
import type { EventoSaude, PollingLoja } from "@/lib/data/saude-admin";
import type { LojaWhatsapp } from "@/lib/data/whatsapp";
import type { VinculosDaConta } from "@/lib/integracoes/vinculos";
import { horarioPadrao } from "@/lib/loja/horario";
import type { PedidoRelatorio } from "@/lib/relatorios";
import type { Loja } from "@/lib/types";

const ha = (dias: number, horas = 0) => new Date(Date.now() - (dias * 24 + horas) * 3_600_000).toISOString();
const NOMES = ["Camila Rocha", "Carla Mendes", "Eduardo Silva", "Patrícia Alves", "Juliana Prado", "Renata Souza", "Um Nome Muito Comprido de Cliente para Testar Quebra"];

export const demoClientes: (ClienteAdmin & { nome: string; celular: string; email: string | null })[] = NOMES.map((nome, i) => ({
  cliente_id: `demo-cliente-${i + 1}`,
  nome,
  celular: "(11) 90000-000" + i,
  email: i % 3 === 2 ? null : `cliente${i + 1}@exemplo.test`,
  pedidos: 9 - i,
  total_gasto: (9 - i) * 41.5,
  primeiro_pedido_em: ha(80 - i * 9),
  ultimo_pedido_em: ha(i * 7),
}));

export const demoClientesExternos: ClienteExterno[] = [
  { origem: "ifood", chave: "if-1", nome: "Rafael Martins", celular: null, pedidos: 4, total_gasto: 168.4, primeiro_pedido_em: ha(50), ultimo_pedido_em: ha(1) },
  { origem: "99food", chave: "99-1", nome: "Mariana Costa", celular: null, pedidos: 1, total_gasto: 62, primeiro_pedido_em: ha(3), ultimo_pedido_em: ha(3) },
];

export const demoClientesManuais: ClienteManual[] = [
  { id: "m1", nome: "Cliente do balcão", celular: "(11) 98888-0000", email: null, endereco: null, observacoes: "Prefere sem maionese", cpf: null, data_nascimento: null, criado_em: ha(12) },
];

export const demoCampanhas: Campanha[] = [
  { id: "c1", nome: "Volta pra casa", tipo: "recuperacao", publico_alvo: "inativos_30_dias", canal: "whatsapp", mensagem: "Sentimos sua falta!", status: "rascunho", agendada_para: null, criado_em: ha(2) },
  { id: "c2", nome: "Novidade no cardápio", tipo: "novidade", publico_alvo: "todos", canal: "push", mensagem: "Tem burger novo.", status: "concluida", agendada_para: null, criado_em: ha(15) },
  { id: "c3", nome: "Sexta em dobro", tipo: "promocao", publico_alvo: "recorrentes", canal: "push", mensagem: "Só hoje.", status: "agendada", agendada_para: ha(-2), criado_em: ha(1) },
];
export const demoEnvios: EnvioCampanha[] = [
  { campanha_id: "c2", cliente_id: "demo-cliente-1", canal: "push" },
  { campanha_id: "c2", cliente_id: "demo-cliente-2", canal: "push" },
];
export const demoComPush = ["demo-cliente-1", "demo-cliente-2", "demo-cliente-3"];

export const demoPromocoes: PromocaoAdmin[] = [
  { id: "pr1", nome: "Semana do burger", percentual: 15, escopo: "categoria", produto_id: null, categoria: "Lanches", inicio: ha(3), fim: ha(-4), ativa: true, criado_em: ha(3), permite_cupom: true, frete_gratis: false },
  { id: "pr2", nome: "Brownie pela metade", percentual: 50, escopo: "produto", produto_id: "brownie", categoria: null, inicio: null, fim: null, ativa: false, criado_em: ha(20), permite_cupom: false, frete_gratis: false },
  { id: "pr3", nome: "Verão passado", percentual: 10, escopo: "categoria", produto_id: null, categoria: "Bebidas", inicio: ha(60), fim: ha(30), ativa: true, criado_em: ha(60), permite_cupom: true, frete_gratis: true },
];

export function demoTransacoes(): Transacao[] {
  return Array.from({ length: 30 }, (_, i) => {
    const valor = 28 + (i % 7) * 11.3;
    const pendente = i % 9 === 4;
    const taxa = pendente ? 0 : Math.round(valor * (i % 3 === 0 ? 0.0499 : 0.0099) * 100) / 100;
    return {
      id: `t${i}`,
      pedido_id: `${(0xabc100 + i).toString(16)}00`,
      codigo: String(1040 - i),
      valor: Math.round(valor * 100) / 100,
      taxa_gateway: taxa,
      valor_liquido: Math.round((valor - taxa) * 100) / 100,
      gateway: "mercado_pago",
      metodo: i % 3 === 0 ? "credito" : "pix",
      status: "aprovado",
      criado_em: ha(i, i % 5),
      taxa_pendente: pendente,
      estorno_status: i === 6 ? "pendente" : i === 11 ? "feito" : null,
    };
  });
}

export function demoRelatorio(): PedidoRelatorio[] {
  const itens = [["Burger Clássico", 24.9], ["Frango Grill", 27.9], ["Suco Natural", 9.9], ["Brownie", 12.9], ["Refrigerante Lata", 6.5]] as const;
  return Array.from({ length: 160 }, (_, i) => {
    const [nome, preco] = itens[(i * 7) % itens.length];
    const quantidade = 1 + (i % 3);
    const entrega = i % 4 === 0 ? 7 : 0;
    return {
      id: `r${i}`,
      valor_total: Math.round((preco * quantidade + entrega) * 100) / 100,
      criado_em: ha(Math.floor((i * i) / 300), (i * 5) % 24),
      origem: i % 5 === 0 ? "ifood" : "proprio",
      pagamento_metodo: i % 3 === 0 ? "credito" : i % 7 === 0 ? "debito" : "pix",
      cliente_id: `demo-cliente-${(i % 11) + 1}`,
      taxa_entrega: entrega,
      bairro: entrega ? ["Centro", "Jardim das Flores", "Vila Nova"][i % 3] : null,
      itens: [{ nome, quantidade, preco, preco_original: i % 8 === 0 ? preco + 3 : preco, custo: nome === "Brownie" ? undefined : Math.round(preco * 38) / 100, tamanho: nome === "Suco Natural" ? (i % 2 ? "300 ml" : "500 ml") : null, opcoes: nome.includes("Burger") && i % 2 ? ["Bacon"] : [] }],
    };
  });
}

export const demoLojaDados: LojaDadosPublicos = {
  telefone: "(11) 4000-0000",
  endereco: { cep: "05322000", logradouro: "Av. das Flores", numero: "500", complemento: "", bairro: "Centro", cidade: "São Paulo", uf: "SP", referencia: "Ao lado da praça" },
  horario: horarioPadrao(),
  aberturaAutomatica: false,
};

export const demoEntrega: ConfigEntregaAdmin = {
  ativa: true,
  raioMaxKm: 8,
  faixas: [{ ate_km: 2, taxa: 5 }, { ate_km: 5, taxa: 8, pedido_minimo: 30 }, { ate_km: 8, taxa: 13, pedido_minimo: 50 }],
  zonas: [],
  zonasAnterior: [],
  cenarios: [],
  pedidoMinimo: 20,
  acrescimoMin: 20,
  localizada: true,
  lojaLat: -16.6799,
  lojaLng: -49.255,
};

const conta = (id: string, provedor: "ifood" | "99food", nome: string, extra: Partial<IntegracaoLoja> = {}): IntegracaoLoja => ({
  id,
  provedor,
  nome_curto: nome,
  app_shop_id: provedor === "99food" ? "demo-app-shop" : null,
  auto_confirmar: true,
  status: "conectada",
  merchant_id: `merchant-${id}`,
  merchant_nome: `Demo ${nome}`,
  ultimo_polling_em: ha(0),
  ultimo_erro: null,
  sincronizar_aberto: false,
  ...extra,
});

export function demoIntegracoes(): IntegracaoLoja[] {
  return [
    conta("conta-ifood-a", "ifood", "Centro", { fonte_catalogo: true }),
    conta("conta-ifood-b", "ifood", "Shopping", { status: "erro", ultimo_erro: "Autorização expirada (demonstração)." }),
    conta("conta-99", "99food", "99 Demo", { auto_confirmar: false }),
  ];
}

export const demoVinculos: VinculosDaConta = {
  variacoes: [{ chave: "item-1>>g", item: "Combo da casa", opcao: "Grande", produtoId: "burger-classico", alvo: null }],
  vinculados: [{ itemExternoId: "ext-1", tipo: "item", origem: "confirmado", produtoId: "burger-classico", produtoNome: "Burger Clássico" }],
  pendentes: [{ itemExternoId: "ext-2", nome: "Frango Grill", pedidos: 3, quantidade: 4, pedidoItemIds: ["x1", "x2"], opcoesDoPrimeiro: ["1x Cheddar extra"], sugestoes: [{ produtoId: "frango-grill", nome: "Frango Grill" }] }],
  produtos: [
    { id: "burger-classico", nome: "Burger Clássico", tamanhos: [{ id: "t-g", nome: "Grande" }], opcoes: [{ id: "o-1", nome: "Bacon extra" }] },
    { id: "frango-grill", nome: "Frango Grill", tamanhos: [], opcoes: [] },
  ],
};

export const demoFiscal: LojaFiscal = {
  razao_social: "Empresa Demonstração Ltda",
  nome_fantasia: "Lanches Demonstração",
  cnpj: "00.000.000/0001-00",
  inscricao_estadual: null,
  regime_tributario: "simples_nacional",
  cep: "05322-000",
  logradouro: "Av. das Flores",
  numero: "500",
  complemento: null,
  bairro: "Centro",
  municipio: "São Paulo",
  uf: "SP",
  ambiente: "homologacao",
  habilita_nfe: false,
  habilita_nfce: true,
  habilita_nfse: false,
};

export const demoWhatsapp: LojaWhatsapp = {
  numero: "(11) 90000-0000",
  chatbot_ativo: true,
  mensagem_boas_vindas: "Oi! Bem-vindo (demonstração).",
  mensagem_fora_horario: "Voltamos às 18h.",
  horario_inicio: "18:00:00",
  horario_fim: "23:00:00",
  avisar_pedido_pronto: true,
  mensagem_pedido_pronto: "Seu pedido está pronto!",
};

export const demoLojas: Loja[] = [
  { id: "mock-loja", slug: "loja-teste", nome: "Lanches Demonstração", ativa: true, cor_primaria: "#7c1c1c" },
  { id: "mock-vazia", slug: "loja-vazia", nome: "Loja Vazia", ativa: true, cor_primaria: "#1565c0" },
  { id: "mock-3", slug: "uma-loja-com-nome-bem-comprido", nome: "Restaurante e Lanchonete com Nome Muito Comprido", ativa: false, cor_primaria: "#f5c400" },
];

export function demoSaude(): { eventos: EventoSaude[]; polling: PollingLoja[] } {
  const base = { loja_id: "mock-loja", loja_nome: "Lanches Demonstração", status: "conectada" };
  return {
    eventos: [
      { id: "e1", loja_id: "mock-loja", loja_nome: base.loja_nome, tipo: "cobranca", mensagem: "Falha ao criar cobrança (demonstração).", criado_em: ha(0, 2) },
      { id: "e2", loja_id: null, loja_nome: null, tipo: "ifood_polling", mensagem: "HTTP 401 (demonstração).", criado_em: ha(1) },
    ],
    polling: [
      { ...base, conta_id: "a", conta_nome: "Centro", ultimo_polling_em: ha(0), ultimo_erro: null, parado: false },
      { ...base, conta_id: "b", conta_nome: "Shopping", ultimo_polling_em: ha(1), ultimo_erro: "Autorização expirada", parado: true },
    ],
  };
}

export const demoMetricasShipping = [
  { operacao: "cotar", total: 42, falhas: 1, taxaErro: 1 / 42, medianaMs: 640, p95Ms: 2100 },
  { operacao: "registrar", total: 9, falhas: 2, taxaErro: 2 / 9, medianaMs: 900, p95Ms: 31000 },
];

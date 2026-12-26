// Dados de exemplo pro modo sem Supabase (conferir a tela sem banco).
import { prever, somarDias } from "@/lib/estoque/previsao";
import type { DadosEstoque, ProdutoEstoque } from "@/lib/estoque/tipos";

export function estoqueMock(): DadosEstoque {
  const hoje = new Date().toISOString().slice(0, 10);
  const porDia = (n: number) => Object.fromEntries(Array.from({ length: 15 }, (_, i) => [somarDias(hoje, -i - 1), n]));
  const produto = (
    produtoId: string,
    nome: string,
    saldo: number,
    media: number,
    prazoDias: number | null,
    inicioDados = "2026-01-01",
    ativo = true,
  ): ProdutoEstoque => ({
    produtoId,
    nome,
    categoria: "Lanches",
    temTamanhos: false,
    ativo,
    saldo,
    reservado: 0,
    minimo: null,
    prazoDias,
    previsao: prever({
      saldo,
      reservado: 0,
      minimo: null,
      prazoDias,
      vendasPorDia: media ? porDia(media) : {},
      diasSemSaldo: [],
      diasAbertos: Array(7).fill(true),
      inicioDados,
      hoje,
      canalSemVinculo: false,
    }),
  });

  return {
    disponivel: true,
    produtos: [
      produto("m1", "Refrigerante lata", 28, 8, 3),
      produto("m2", "Água mineral", 0, 6, 2),
      produto("m3", "Pão de hambúrguer", 60, 12, 2),
      produto("m4", "Suco de laranja", 90, 5, 4),
      produto("m5", "Brownie", 14, 2, null, somarDias(hoje, -1)),
      produto("m6", "Cerveja long neck", -3, 10, 5),
      produto("m7", "X-Burger", 0, 0, null, "2026-01-01", false),
    ],
    movimentos: [
      { id: 3, produtoId: "m1", produto: "Refrigerante lata", tipo: "venda", delta: -2, saldoDepois: 28, motivo: "Venda confirmada", pedidoId: "p1", codigo: "1035", porUsuario: false, criadoEm: new Date().toISOString() },
      { id: 2, produtoId: "m1", produto: "Refrigerante lata", tipo: "entrada", delta: 24, saldoDepois: 30, motivo: "Entrada de mercadoria", pedidoId: null, porUsuario: true, criadoEm: new Date(Date.now() - 86_400_000).toISOString() },
      { id: 1, produtoId: "m1", produto: "Refrigerante lata", tipo: "inicial", delta: 6, saldoDepois: 6, motivo: "Contagem inicial", pedidoId: null, porUsuario: true, criadoEm: new Date(Date.now() - 2 * 86_400_000).toISOString() },
    ],
    cancelamentos: [{ pedidoId: "p2", produtoId: "m3", produto: "Pão de hambúrguer", quantidade: 2, criadoEm: new Date().toISOString() }],
    pagamentosSemEstoque: [{ pedidoId: "a1b2c3d4-0000", codigo: "1038", valor: 12, desde: new Date().toISOString(), itens: "2× Água mineral" }],
    estornosPendentes: [],
    semVinculo: [{ id: 1, nome: "Combo X-Tudo (iFood)", quantidade: 4 }],
  };
}

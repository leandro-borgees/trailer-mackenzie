// Dados fictícios do "Antes do pico", só pro modo demonstração (sem Supabase configurado).
import { faixasDisponiveis, minutoLocal, type ProdutoPico } from "@/lib/estoque/pico";
import type { DadosPico } from "@/lib/data/pico";
import type { ServicoContagem } from "@/lib/data/contagem-client";

const FUSO = "America/Sao_Paulo";
const SEMANA = 7 * 1440;

export function demonstracaoDoTurno(agora: number): { agora: number; dados: DadosPico; contagem: ServicoContagem } {
  const faixa = faixasDisponiveis(null, minutoLocal(agora, FUSO))[0];
  const semanas = [1, 2, 3, 4, 5, 6, 7, 8];
  const produto = (id: string, nome: string, saldo: number, porTurno: number[]): ProdutoPico => ({
    id,
    nome,
    saldo,
    reservado: 0,
    minimo: null,
    criadoEm: 0,
    controleDesde: 0,
    saldos: [],
    vendas: porTurno.map((q, i) => [Math.max(faixa.ini, minutoLocal(agora, FUSO)) - (i + 1) * SEMANA, q]),
  });
  const produtos = [
    produto("coca", "Coca-Cola lata", 12, [16, 18, 18, 19, 21, 22, 22, 25]),
    produto("brownie", "Brownie", 10, [7, 9, 9, 10, 11, 12, 12, 14]),
    produto("guarana", "Guaraná lata", 24, [8, 10, 10, 11, 12, 14, 14, 16]),
  ];
  const contados = new Map<string, string>();
  let movimento = 1;
  return {
    agora,
    dados: {
      disponivel: true,
      fuso: FUSO,
      horario: null,
      semVinculo: false,
      pedidos: semanas.map((k) => Math.max(faixa.ini, minutoLocal(agora, FUSO)) - k * SEMANA),
      produtos,
    },
    contagem: {
      async ler(id) {
        const p = produtos.find((x) => x.id === id)!;
        return { disponivel: true, saldo: p.saldo, reservado: p.reservado, naoSairam: 0, movimento, contadoEm: contados.get(id) ?? null };
      },
      async salvar(id, contagem, visto) {
        const p = produtos.find((x) => x.id === id)!;
        if (visto.saldo !== p.saldo || visto.movimento !== movimento) return "mudou";
        if (p.saldo !== contagem) movimento++;
        p.saldo = contagem;
        contados.set(id, new Date().toISOString());
        return "ok";
      },
    },
  };
}

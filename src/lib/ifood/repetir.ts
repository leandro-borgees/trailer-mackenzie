import { ErroIfood } from "./config";

export interface OpcoesRepeticao {
  /** total de chamadas (a primeira conta): padrão 3 */
  tentativas?: number;
  /** espera antes da 2ª chamada; dobra a cada tentativa */
  baseMs?: number;
  /** fração extra aleatória somada à espera (0 a `jitter`), para clientes não repetirem juntos: padrão 0,2 */
  jitter?: number;
  /** troca o relógio nos testes */
  esperar?: (ms: number) => Promise<void>;
}

const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Repete só falha temporária: 5xx, falha de rede/timeout e 429 com Retry-After curto (até 5 s). Nunca repete 4xx
 * (regra da homologação do Catalog). Só para chamadas que podem repetir sem efeito dobrado (GET, PUT, PATCH, DELETE). */
export async function repetirSeTemporario<T>(acao: () => Promise<T>, opcoes: OpcoesRepeticao = {}): Promise<T> {
  const { tentativas = 3, baseMs = 500, jitter = 0.2, esperar = dormir } = opcoes;
  for (let tentativa = 0; ; tentativa++) {
    try {
      return await acao();
    } catch (e) {
      if (tentativa + 1 >= tentativas) throw e;
      let espera = Math.round(baseMs * 2 ** tentativa * (1 + Math.random() * jitter));
      if (e instanceof ErroIfood) {
        const status = e.statusOrigem ?? 0;
        if (status === 429) {
          const pedido = e.detalhe?.esperaSegundos;
          if (!pedido || pedido > 5) throw e;
          espera = pedido * 1000;
        } else if (status < 500) {
          throw e;
        }
      }
      await esperar(espera);
    }
  }
}

// Módulo Merchant do iFood: detalhes, status, pausas e horários de UMA conta. Só servidor.
import type { ConexaoId } from "@/lib/integracoes/conexoes";
import { autorizacaoDaConexao, ifoodFetch, ifoodPost, listarMerchants, type MerchantIfood } from "./client";
import { ErroIfood } from "./config";
import { fusoDoEstado, horaLocalSemFuso } from "./fuso";
import { deIfood, paraIfood, type Turno, type TurnoIfood } from "./horarios";

const base = (merchantId: string) => `/merchant/v1.0/merchants/${merchantId}`;

/** Repete só chamadas que podem repetir sem efeito dobrado (GET, PUT, DELETE), em 429 e 5xx. */
async function comRepeticao<T>(acao: () => Promise<T>): Promise<T> {
  for (let tentativa = 0; ; tentativa++) {
    try {
      return await acao();
    } catch (e) {
      const status = e instanceof ErroIfood ? (e.statusOrigem ?? 0) : 0;
      if (tentativa >= 2 || (status !== 429 && status < 500)) throw e;
      const pedido = (e as ErroIfood).detalhe?.esperaSegundos;
      // esperas curtas: a tela está aberta; se o iFood pedir mais que isso, devolve o erro
      if (pedido && pedido > 5) throw e;
      await new Promise((r) => setTimeout(r, pedido ? pedido * 1000 : 500 * 2 ** tentativa));
    }
  }
}

export interface Validacao {
  code: string;
  state: string;
  message?: { title?: string; subtitle?: string };
}
export interface StatusOperacao {
  operation: string;
  available: boolean;
  state: string;
  validations?: Validacao[];
  message?: { title?: string; subtitle?: string };
}
export interface Pausa {
  id: string;
  description?: string;
  start: string;
  end: string;
}
export interface DetalhesLoja {
  id?: string;
  name?: string;
  corporateName?: string;
  description?: string;
  averageTicket?: number;
  exclusive?: boolean;
  type?: string;
  status?: string;
  createdAt?: string;
  operations?: unknown;
  address?: { street?: string; number?: string; district?: string; city?: string; state?: string; postalCode?: string };
}

export async function lerLoja(conexao: ConexaoId, merchantId: string) {
  const get = <T>(sufixo: string) => comRepeticao(() => ifoodFetch<T>(conexao, `${base(merchantId)}${sufixo}`));
  const autorizacao = await autorizacaoDaConexao(conexao);
  const [lojas, detalhes, status, pausas, horarios] = await Promise.all([
    autorizacao ? comRepeticao(() => listarMerchants(autorizacao)) : Promise.resolve([] as MerchantIfood[]),
    get<DetalhesLoja>(""),
    get<StatusOperacao[]>("/status"),
    get<Pausa[]>("/interruptions"),
    // a documentação mostra a resposta embrulhada em lista; aceitamos os dois formatos
    get<{ shifts?: TurnoIfood[] } | { shifts?: TurnoIfood[] }[]>("/opening-hours"),
  ]);
  const turnos = (Array.isArray(horarios) ? horarios : [horarios]).flatMap((h) => h?.shifts ?? []);
  return { lojas: lojas ?? [], detalhes, status: status ?? [], pausas: pausas ?? [], turnos: deIfood(turnos) };
}

export async function criarPausaManual(conexao: ConexaoId, merchantId: string, motivo: string, minutos: number) {
  const loja = await comRepeticao(() => ifoodFetch<DetalhesLoja>(conexao, base(merchantId)));
  const fuso = fusoDoEstado(loja?.address?.state);
  // o iFood lê a hora no fuso da loja e só aceita pausa que começa no futuro
  const inicio = new Date(Date.now() + 30_000);
  await ifoodPost(conexao, `${base(merchantId)}/interruptions`, {
    description: motivo,
    start: horaLocalSemFuso(inicio, fuso),
    end: horaLocalSemFuso(new Date(inicio.getTime() + minutos * 60_000), fuso),
  });
}

export async function removerPausaManual(conexao: ConexaoId, merchantId: string, pausaId: string) {
  await comRepeticao(() => ifoodFetch(conexao, `${base(merchantId)}/interruptions/${encodeURIComponent(pausaId)}`, { method: "DELETE" }));
}

export async function salvarHorarios(conexao: ConexaoId, merchantId: string, turnos: Turno[]) {
  await comRepeticao(() =>
    ifoodFetch(conexao, `${base(merchantId)}/opening-hours`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storeId: merchantId, shifts: paraIfood(turnos) }),
    }),
  );
}

/** Mensagem pro lojista a partir do erro do iFood. */
export function mensagemDoIfood(e: ErroIfood): string {
  const s = e.statusOrigem;
  if (e.detalhe?.code === "InterruptionOverlap" || s === 409) return "Já existe uma pausa nesse período (ou o iFood ainda não deixa remover a que acabou de ser criada).";
  if (s === 401) return "O iFood não aceitou a autorização. Reautorize a conta.";
  if (s === 403) return "Esta conta não tem permissão para isso no iFood.";
  if (s === 429) return "O iFood pediu para esperar um pouco. Tente de novo em instantes.";
  if (s === 400) return `O iFood recusou os dados${e.detalhe?.message ? `: ${e.detalhe.message}` : "."}`;
  return "O iFood não respondeu como esperado. Tente de novo.";
}

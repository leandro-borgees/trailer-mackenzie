// Impressão direta via QZ Tray (programa instalado no computador do balcão).
// Só roda no navegador. Sem certificado próprio o QZ mostra uma janela "Permitir" (com "lembrar").
// Mesmo wrapper usado no DepoX (Documentos\app-deposito\src\lib\impressao\qz.ts).

type QzWebsocket = { isActive(): boolean; disconnect(): Promise<void>; connect(opts?: { retries?: number; delay?: number }): Promise<void> };
type QzApi = {
  websocket: QzWebsocket;
  security: { setCertificatePromise(h: (resolve: (c?: string) => void) => void): void; setSignaturePromise(f: () => (resolve: () => void) => void): void };
  printers: { find(query?: string): Promise<string[] | string>; getDefault(): Promise<string> };
  configs: { create(printer: string, opts?: Record<string, unknown>): unknown };
  print(config: unknown, data: unknown[]): Promise<void>;
};

let carregado: Promise<QzApi> | null = null;

async function api(): Promise<QzApi> {
  if (!carregado) {
    carregado = import("qz-tray").then((m) => {
      const qz = ((m as { default?: unknown }).default ?? m) as unknown as QzApi;
      qz.security.setCertificatePromise((resolve) => resolve());
      qz.security.setSignaturePromise(() => (resolve) => resolve());
      return qz;
    });
  }
  return carregado;
}

export const MSG_QZ_OFF = "Não encontrei o QZ Tray neste computador. Instale e abra o programa (qz.io/download) e tente de novo.";

export const MSG_REDE_LOCAL =
  'O navegador bloqueou o acesso ao QZ Tray neste computador. Clique no cadeado ao lado do endereço do site > Configurações do site e mude "Rede local" (ou "Dispositivos na rede local") para Permitir; depois recarregue a página.';

// Chrome/Edge recentes exigem permissão do usuário pra um site falar com programas do próprio
// computador (como o QZ Tray). Sem ela a conexão falha na hora, sem nenhuma pergunta — por isso
// esse caso precisa de mensagem própria, senão parece que o QZ não está instalado.
async function permissaoRedeLocal(): Promise<"granted" | "prompt" | "denied" | "indisponivel"> {
  for (const name of ["loopback-network", "local-network-access"]) {
    try {
      const r = await navigator.permissions.query({ name: name as PermissionName });
      return r.state;
    } catch {
      // nome não existe neste navegador: tenta o próximo
    }
  }
  return "indisponivel";
}

const TENTATIVAS_COMPLETA = { retries: 20, delay: 1 }; // ~20 s: QZ recém-aberto ou ainda subindo
const TENTATIVAS_RAPIDA = { retries: 1, delay: 1 }; // já se sabe que o QZ está fechado (impressão automática)

// o QZ recusa uma segunda conexão enquanto a primeira está abrindo: quem chegar junto espera a mesma
let conectando: Promise<void> | null = null;

async function conectar(opts: { retries: number; delay: number } = TENTATIVAS_COMPLETA): Promise<QzApi> {
  const qz = await api();
  if (qz.websocket.isActive()) return qz;
  if ((await permissaoRedeLocal()) === "denied") throw new Error(MSG_REDE_LOCAL);
  try {
    // Uma tentativa anterior que falhou deixa o socket meio-aberto; sem limpar, o clique
    // seguinte falha igual até a página recarregar.
    await qz.websocket.disconnect().catch(() => {});
    conectando ??= qz.websocket.connect(opts).finally(() => (conectando = null));
    await conectando;
  } catch {
    throw new Error(MSG_QZ_OFF);
  }
  return qz;
}

export async function listarImpressoras(): Promise<{ lista: string[]; padrao: string }> {
  const qz = await conectar();
  const achadas = await qz.printers.find();
  const lista = Array.isArray(achadas) ? achadas : [achadas];
  const padrao = await qz.printers.getDefault().catch(() => "");
  return { lista, padrao };
}

function paraBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// `rapido`: a impressão automática (sem ninguém olhando) não pode travar ~20 s esperando o QZ
// Tray responder — nesse caso usa só 1 tentativa e cai rápido pra reserva (impressão pelo
// navegador). Um clique manual (botão "Imprimir") usa o padrão completo (~20 s), porque o QZ
// pode estar só um pouco lento pra responder logo depois de abrir.
export async function imprimirQz(impressora: string, bytes: Uint8Array, opcoes: { rapido?: boolean } = {}): Promise<void> {
  if (!impressora) throw new Error("Escolha a impressora em Gestão > Impressão.");
  const qz = await conectar(opcoes.rapido ? TENTATIVAS_RAPIDA : TENTATIVAS_COMPLETA);
  const config = qz.configs.create(impressora);
  await qz.print(config, [{ type: "raw", format: "command", flavor: "base64", data: paraBase64(bytes) }]);
}

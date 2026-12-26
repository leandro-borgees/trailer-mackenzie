// Impressão direta via QZ Tray (programa instalado no computador do balcão).
// Só roda no navegador. Sem certificado próprio o QZ mostra uma janela "Permitir" (com "lembrar").
// Mesmo wrapper usado no DepoX (Documentos\app-deposito\src\lib\impressao\qz.ts).

type QzWebsocket = { isActive(): boolean; connect(opts?: { retries?: number; delay?: number }): Promise<void> };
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

// o QZ recusa uma segunda conexão enquanto a primeira está abrindo: quem chegar junto espera a mesma
let conectando: Promise<void> | null = null;

async function conectar(): Promise<QzApi> {
  const qz = await api();
  if (!qz.websocket.isActive()) {
    try {
      conectando ??= qz.websocket.connect({ retries: 1, delay: 1 }).finally(() => (conectando = null));
      await conectando;
    } catch {
      throw new Error(MSG_QZ_OFF);
    }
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

export async function imprimirQz(impressora: string, bytes: Uint8Array): Promise<void> {
  if (!impressora) throw new Error("Escolha a impressora em Gestão > Impressão.");
  const qz = await conectar();
  const config = qz.configs.create(impressora);
  await qz.print(config, [{ type: "raw", format: "command", flavor: "base64", data: paraBase64(bytes) }]);
}

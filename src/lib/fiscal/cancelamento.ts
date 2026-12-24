// Regra de quando oferecer o cancelamento. Prazos da doc do Focus (23/09/2026):
// NFC-e em até 30 minutos (fora disso o endpoint não cobre); NF-e em até 24 horas
// "com possível extensão conforme o estado"; NFS-e depende da prefeitura. Só a
// NFC-e é barrada aqui; NF-e/NFS-e ficam por conta do Focus/SEFAZ/prefeitura, que
// devolvem o motivo se o prazo passou.

export const PRAZO_CANCELAMENTO_NFCE_MIN = 30;

export function podeCancelar(
  tipo: string,
  status: string,
  autorizadaEm: string | null,
  agora: Date,
): { pode: boolean; motivo?: string } {
  if (status !== "autorizada") return { pode: false };
  if (tipo === "nfce") {
    if (!autorizadaEm) return { pode: false, motivo: "Sem data de autorização registrada." };
    const minutos = (agora.getTime() - new Date(autorizadaEm).getTime()) / 60_000;
    if (minutos > PRAZO_CANCELAMENTO_NFCE_MIN) {
      return {
        pode: false,
        motivo: `O prazo de ${PRAZO_CANCELAMENTO_NFCE_MIN} minutos para cancelar a NFC-e já passou. A nota continua válida.`,
      };
    }
  }
  return { pode: true };
}

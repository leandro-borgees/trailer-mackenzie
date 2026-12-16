// Puro: previsão de chegada do entregador a partir da última posição. Estimativa de graça
// (linha reta × fator de rua ÷ velocidade média de moto na cidade), sem rota nem trânsito.
import { distanciaKm } from "./faixas";

const FATOR_RUA = 1.4;
const VELOCIDADE_KMH = 22;
const CHEGANDO_KM = 0.2;
const DESATUALIZADA_MS = 90_000;

export interface PosicaoEntregador {
  lat: number;
  lng: number;
  atualizado_em: string;
}

export type Chegada =
  | { tipo: "minutos"; min: number }
  | { tipo: "chegando" }
  | { tipo: "sem_estimativa" }
  | { tipo: "desatualizada"; haMin: number };

export function estimarChegada(
  pos: PosicaoEntregador,
  destino: { lat: number; lng: number } | null,
  agoraMs: number,
): Chegada {
  const idadeMs = agoraMs - new Date(pos.atualizado_em).getTime();
  if (idadeMs > DESATUALIZADA_MS) return { tipo: "desatualizada", haMin: Math.max(1, Math.round(idadeMs / 60_000)) };
  if (!destino) return { tipo: "sem_estimativa" };
  const km = distanciaKm(pos, destino);
  if (km <= CHEGANDO_KM) return { tipo: "chegando" };
  return { tipo: "minutos", min: Math.ceil(((km * FATOR_RUA) / VELOCIDADE_KMH) * 60) };
}

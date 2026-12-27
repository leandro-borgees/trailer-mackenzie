import type { Ambiente } from "@/lib/app/instalacao";

export type EstadoAviso = "sem_suporte" | "instalar_antes" | "bloqueado" | "desligado" | "ligado";

export function estadoDoAviso(e: {
  suportado: boolean;
  ambiente: Ambiente;
  permissao: "default" | "granted" | "denied";
  inscrito: boolean;
}): EstadoAviso {
  // o iPhone só recebe push com o app instalado; fora dele o navegador nem oferece
  if (!e.suportado) return e.ambiente === "ios" ? "instalar_antes" : "sem_suporte";
  if (e.permissao === "denied") return "bloqueado";
  return e.inscrito && e.permissao === "granted" ? "ligado" : "desligado";
}

import { cn } from "@/lib/cn";

/** Símbolo da plataforma: a comanda com o T, tirada do logo. */
export function SimboloTeiFood({ className }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- logo local pequena, sem otimização
  return <img src="/marca/marca.webp" alt="" className={cn("shrink-0 object-contain", className)} />;
}

/** Logo completo. Defina só a altura; a largura acompanha. */
export function LogoTeiFood({ className }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- logo local pequena, sem otimização
  return <img src="/marca/logo.webp" alt="TeiFood" className={cn("h-7 w-auto shrink-0 object-contain", className)} />;
}

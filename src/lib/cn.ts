import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

// Mantém a assinatura antiga (string | false | null | undefined) funcionando
// e ganha merge de classes conflitantes do Tailwind (ex: "p-2 p-4" -> "p-4"),
// que os componentes shadcn/ui portados do admin novo dependem.
export function cn(...classes: ClassValue[]): string {
  return twMerge(clsx(classes));
}

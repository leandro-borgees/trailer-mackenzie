import { Utensils } from "lucide-react";
import { cn } from "@/lib/cn";

/** Símbolo da plataforma (garfo e faca). Herda a cor do texto. */
export function SimboloMesaViva({ className }: { className?: string }) {
  return <Utensils aria-hidden strokeWidth={2.4} className={cn("shrink-0", className)} />;
}

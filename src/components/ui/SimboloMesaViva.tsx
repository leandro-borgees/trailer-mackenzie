import { cn } from "@/lib/cn";

/** Símbolo da plataforma: cloche com vapor em vermelho pimenta. A cloche herda a cor do texto. */
export function SimboloMesaViva({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={cn("shrink-0", className)}>
      <path d="M3 20h18M4 17a8 8 0 0 1 16 0Z" />
      <path d="M12 9V8" />
      <path d="M9 6c-1-1.2 1-2 0-3.5M15 6c-1-1.2 1-2 0-3.5" stroke="var(--mv-destaque, #ff3b30)" />
    </svg>
  );
}

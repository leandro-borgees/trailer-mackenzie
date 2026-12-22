import { cn } from "@/lib/cn";
import { SimboloMesaViva } from "@/components/ui/SimboloMesaViva";

const iniciais = (nome: string) =>
  nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

/** Selo da loja: iniciais sobre a cor dela. O canto quadrado repete o símbolo da plataforma. */
export function MarcaLoja({ nome, className }: { nome: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-10 w-10 flex-none items-center justify-center rounded-full rounded-bl-[5px] border border-black/10 bg-loja text-[0.85rem] font-extrabold text-loja-on",
        className,
      )}
    >
      {iniciais(nome)}
    </span>
  );
}

export function FeitoComMesaViva({ className }: { className?: string }) {
  return (
    <p className={cn("flex items-center justify-center gap-1.5 text-[0.75rem] text-ink-soft", className)}>
      feito com
      <SimboloMesaViva className="h-3.5 w-3.5 text-acao" />
      <b className="font-extrabold text-dark">MesaViva</b>
    </p>
  );
}

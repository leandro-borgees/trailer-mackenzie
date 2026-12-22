import { IconTrash } from "@/components/icons";
import { cn } from "@/lib/cn";

/** − quantidade +. Com `lixeira`, o "−" vira lixeira quando só resta 1. */
export function Quantidade({
  valor,
  nome,
  onMenos,
  onMais,
  lixeira,
  maisDesativado,
  className,
}: {
  valor: number;
  nome: string;
  onMenos: () => void;
  onMais: () => void;
  lixeira?: boolean;
  maisDesativado?: boolean;
  className?: string;
}) {
  const botao = "flex h-11 w-11 flex-none items-center justify-center rounded-full text-xl leading-none font-extrabold";
  const remove = lixeira && valor <= 1;
  return (
    <div className={cn("inline-flex flex-none items-center rounded-full border border-line bg-card", className)}>
      <button type="button" onClick={onMenos} aria-label={remove ? `Remover ${nome}` : `Diminuir ${nome}`} className={cn(botao, "text-dark active:bg-bege")}>
        {remove ? <IconTrash className="h-4 w-4" /> : "−"}
      </button>
      <span aria-live="polite" className="w-6 text-center text-[0.95rem] font-extrabold">{valor}</span>
      <button type="button" onClick={onMais} disabled={maisDesativado} aria-label={`Aumentar ${nome}`} className={cn(botao, "text-acao active:bg-acao-suave disabled:opacity-40")}>
        +
      </button>
    </div>
  );
}

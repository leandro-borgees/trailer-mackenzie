import { cn } from "@/lib/cn";

/** Filtros em pílula, com contagem. Rolam de lado no celular sem empurrar a tela. */
export function Chips<T extends string>({ itens, valor, onChange, rotulo }: { itens: { valor: T; rotulo: string; contador?: number }[]; valor: T; onChange: (v: T) => void; rotulo: string }) {
  return (
    <div role="group" aria-label={rotulo} className="flex max-w-full gap-2 overflow-x-auto py-0.5 [scrollbar-width:none]">
      {itens.map((i) => (
        <button
          key={i.valor}
          type="button"
          aria-pressed={i.valor === valor}
          onClick={() => onChange(i.valor)}
          className={cn(
            "flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-sm font-bold sm:min-h-9",
            i.valor === valor ? "border-admin-foreground bg-admin-foreground text-admin-card" : "border-admin-border bg-admin-card text-admin-muted-foreground hover:text-admin-foreground",
          )}
        >
          {i.rotulo}
          {i.contador !== undefined && <span className="tabular-nums">{i.contador}</span>}
        </button>
      ))}
    </div>
  );
}

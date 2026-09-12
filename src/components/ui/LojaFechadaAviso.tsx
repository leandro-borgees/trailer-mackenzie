import { IconClock } from "@/components/icons";

export function LojaFechadaAviso({ children }: { children?: React.ReactNode }) {
  return (
    <div className="px-6.5 text-center">
      <div className="mx-auto mb-4.5 flex h-16 w-16 items-center justify-center rounded-full bg-amber-tint text-amber">
        <IconClock className="h-7 w-7" />
      </div>
      <h1 className="font-display text-xl font-bold text-dark">Estamos fechados no momento</h1>
      <p className="mt-2 text-[0.88rem] text-ink-soft">
        Não estamos recebendo pedidos agora. Volte mais tarde para ver o cardápio.
      </p>
      {children}
    </div>
  );
}

import { IconClock } from "@/components/icons";

export function LojaFechadaAviso({ children, proximoHorario }: { children?: React.ReactNode; proximoHorario?: string | null }) {
  return (
    <div className="px-6.5 text-center">
      <div className="mx-auto mb-4.5 flex h-16 w-16 items-center justify-center rounded-full bg-amber-tint text-amber">
        <IconClock className="h-7 w-7" />
      </div>
      <h1 className="font-display text-xl font-bold text-dark">Estamos fechados no momento</h1>
      <p className="mt-2 text-[0.88rem] text-ink-soft">
        Não estamos recebendo pedidos agora. Volte mais tarde para ver o cardápio.
      </p>
      {proximoHorario && <p className="mt-2 text-[0.88rem] font-bold text-dark">{proximoHorario}</p>}
      {children}
    </div>
  );
}

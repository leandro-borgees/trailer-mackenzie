/** Gráfico de colunas simples; o valor de cada barra também está escrito (tooltip e leitor de tela). */
export function Barras({ itens }: { itens: { rotulo: string; valor: number; legenda: string }[] }) {
  const max = Math.max(1, ...itens.map((i) => i.valor));
  return (
    <div tabIndex={0} role="group" aria-label="Gráfico de barras, role para ver tudo" className="overflow-x-auto overflow-y-hidden">
      <ul className="flex h-64 min-w-full items-stretch gap-1.5">
        {itens.map((i, n) => (
          <li key={`${i.rotulo}-${n}`} title={`${i.rotulo}: ${i.legenda}`} className="relative flex min-w-9 max-w-20 flex-1 flex-col items-center justify-end gap-1">
            <span className="sr-only">{i.legenda}</span>
            {itens.length <= 12 && <span aria-hidden className="whitespace-nowrap text-xs font-bold tabular-nums">{i.legenda.replace("R$", "").trim()}</span>}
            <span aria-hidden className="w-full rounded-t-md bg-(--mv-acao)" style={{ height: `${Math.max(2, (i.valor / max) * 85)}%` }} />
            <span className="whitespace-nowrap text-xs text-admin-muted-foreground">{i.rotulo}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

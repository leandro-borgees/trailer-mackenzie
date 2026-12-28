/** Gráfico de colunas simples; o valor de cada barra também está escrito (tooltip e leitor de tela). */
export function Barras({ itens }: { itens: { rotulo: string; valor: number; legenda: string }[] }) {
  const max = Math.max(1, ...itens.map((i) => i.valor));
  const muitas = itens.length > 12;
  return (
    <div tabIndex={0} role="group" aria-label="Gráfico de barras, role para ver tudo" className="max-w-[920px] overflow-x-auto overflow-y-hidden">
      <ul className={`flex h-64 min-w-full items-stretch ${muitas ? "gap-1" : "gap-1.5"}`}>
        {itens.map((i, n) => (
          <li key={`${i.rotulo}-${n}`} title={`${i.rotulo}: ${i.legenda}`} className={`relative flex max-w-20 flex-1 flex-col items-center justify-end gap-1 ${muitas ? "min-w-3" : "min-w-9"}`}>
            <span className="sr-only">{i.legenda}</span>
            {!muitas && <span aria-hidden className="whitespace-nowrap text-xs font-bold tabular-nums">{i.legenda.replace("R$", "").trim()}</span>}
            <span aria-hidden className="w-full rounded-t-md bg-(--mv-acao)" style={{ height: `${Math.max(2, (i.valor / max) * 85)}%` }} />
            {/* com muitas barras, um rótulo a cada três; conta do fim pra o último dia aparecer */}
            <span className={`whitespace-nowrap text-xs text-admin-muted-foreground ${muitas && (itens.length - 1 - n) % 3 !== 0 ? "invisible w-0" : ""}`}>{i.rotulo}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

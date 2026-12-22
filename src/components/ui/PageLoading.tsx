/** Esqueleto mostrado pelo Next.js (via loading.tsx) enquanto a próxima página
 * busca os dados. Sem contexto de loja: também é usado no /login. */
export function PageLoading() {
  return (
    <div role="status" aria-label="Carregando" className="min-h-dvh animate-pulse bg-bg">
      <div className="h-16 border-b border-line bg-card" />
      <div className="mx-auto w-full max-w-[640px] px-4 pt-4 lg:max-w-[1200px] lg:px-6 lg:pt-6">
        <div className="flex gap-2">
          <div className="h-11 w-24 rounded-full bg-bege" />
          <div className="h-11 w-24 rounded-full bg-bege" />
          <div className="h-11 w-24 rounded-full bg-bege" />
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-bege lg:h-56" />
          ))}
        </div>
      </div>
    </div>
  );
}

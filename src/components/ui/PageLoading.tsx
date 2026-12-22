/** Esqueleto mostrado pelo Next.js (via loading.tsx) enquanto a próxima página
 * busca os dados, no formato da tela de destino. Sem contexto de loja: também é
 * usado no /login. */
export function PageLoading({ formato = "lista" }: { formato?: "cardapio" | "lista" | "detalhe" | "formulario" }) {
  const bloco = "rounded-mv bg-bege";
  return (
    <div role="status" aria-label="Carregando" className="tema-cliente min-h-dvh animate-pulse motion-reduce:animate-none">
      <div className="h-16 border-b border-line bg-card" />
      {formato === "cardapio" && (
        <div className="mx-auto w-full max-w-[640px] px-4 pt-4 lg:grid lg:max-w-[1200px] lg:grid-cols-[200px_1fr_320px] lg:gap-6 lg:px-6">
          <div className={`${bloco} hidden h-64 lg:block`} />
          <div>
            <div className="h-12 rounded-full bg-bege" />
            <div className="mt-3 flex gap-2 lg:hidden">
              <div className="h-11 w-24 rounded-full bg-bege" />
              <div className="h-11 w-24 rounded-full bg-bege" />
              <div className="h-11 w-24 rounded-full bg-bege" />
            </div>
            <div className="mt-5 grid gap-3 lg:grid-cols-2">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className={`${bloco} h-28`} />
              ))}
            </div>
          </div>
          <div className={`${bloco} hidden h-64 lg:block`} />
        </div>
      )}
      {formato === "lista" && (
        <div className="mx-auto w-full max-w-[720px] space-y-3 px-4 pt-6">
          <div className={`${bloco} h-8 w-48`} />
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className={`${bloco} h-28`} />
          ))}
        </div>
      )}
      {formato === "detalhe" && (
        <div className="mx-auto w-full max-w-[640px] px-4 pt-4 lg:grid lg:max-w-[1100px] lg:grid-cols-2 lg:gap-6 lg:px-6">
          <div className={`${bloco} h-56 lg:h-[480px]`} />
          <div className="mt-4 space-y-3 lg:mt-0">
            <div className={`${bloco} h-9 w-2/3`} />
            <div className={`${bloco} h-5 w-full`} />
            <div className={`${bloco} h-16`} />
            <div className={`${bloco} h-16`} />
          </div>
        </div>
      )}
      {formato === "formulario" && (
        <div className="mx-auto w-full max-w-[420px] space-y-4 px-4 pt-8">
          <div className={`${bloco} h-8 w-40`} />
          <div className={`${bloco} h-12`} />
          <div className={`${bloco} h-12`} />
          <div className="h-13 rounded-full bg-bege" />
        </div>
      )}
    </div>
  );
}

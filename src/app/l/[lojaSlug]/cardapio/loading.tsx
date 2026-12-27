export default function Loading() {
  return (
    <div role="status" aria-label="Carregando" className="tema-cliente min-h-dvh">
      <div className="bg-mv-topo h-16 lg:h-[72px]" />
      <div aria-hidden className="mx-auto max-w-[720px] px-4 pt-4 lg:max-w-[1120px] lg:px-6 lg:pt-6">
        <div className="mv-carregando">
          {/* eslint-disable-next-line @next/next/no-img-element -- tem de aparecer na hora, sem carregamento */}
          <img src="/marca/marca.webp" alt="" />
          <span />
        </div>
        <div className="mv-brilho mt-3 h-52 rounded-[20px] md:h-64" />
        <div className="mt-3 flex gap-2 overflow-hidden">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="mv-brilho h-11 w-28 flex-none rounded-full" />
          ))}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-4">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="mv-brilho h-56 rounded-mv" />
          ))}
        </div>
      </div>
    </div>
  );
}

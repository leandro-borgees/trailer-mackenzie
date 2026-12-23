export default function Loading() {
  return (
    <div role="status" aria-label="Carregando" className="tema-cliente min-h-dvh animate-pulse motion-reduce:animate-none">
      <div className="bg-mv-topo h-16 lg:h-[72px]" />
      <div className="mx-auto max-w-[720px] px-4 pt-4 lg:max-w-[1120px] lg:px-6 lg:pt-6">
        <div className="h-44 rounded-[14px] bg-bege md:h-64" />
        <div className="mt-3 h-11 rounded-lg bg-bege" />
        <div className="mt-5 grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-4">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-56 rounded-mv bg-bege" />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Loading() {
  return (
    <div role="status" aria-label="Carregando" className="tema-cliente min-h-dvh animate-pulse motion-reduce:animate-none">
      <div className="bg-mv-topo h-16 lg:h-[72px]" />
      <div className="mx-auto max-w-[640px] px-4 pt-4 lg:max-w-[1120px] lg:px-6 lg:pt-7">
        <div className="h-9 w-2/3 rounded-mv bg-bege" />
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div className="h-72 rounded-mv bg-bege lg:h-[520px]" />
          <div className="h-72 rounded-mv bg-bege lg:h-[520px]" />
        </div>
      </div>
    </div>
  );
}

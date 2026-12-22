import { Esqueleto } from "./shared";

/** Loading de navegação da Gestão (loading.tsx): esqueleto no formato da tela. */
export function AdminPageLoading() {
  return (
    <div className="admin-theme min-h-screen" role="status" aria-label="Carregando">
      <div className="fixed inset-y-0 left-0 hidden w-[216px] space-y-2 border-r border-admin-border bg-admin-card p-3 md:block">
        {Array.from({ length: 9 }, (_, i) => (
          <Esqueleto key={i} className="h-10" />
        ))}
      </div>
      <div className="md:pl-[216px]">
        <div className="flex h-14 items-center border-b border-admin-border bg-admin-card px-4">
          <Esqueleto className="h-9 w-40 rounded-full" />
        </div>
        <div className="mx-auto max-w-[1248px] space-y-4 p-3 sm:p-5">
          <Esqueleto className="h-8 w-48" />
          <Esqueleto className="h-20" />
          <Esqueleto className="h-80" />
        </div>
      </div>
    </div>
  );
}

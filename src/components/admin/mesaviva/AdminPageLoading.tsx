import { Esqueleto } from "./shared";

/** Loading de navegação da Gestão (loading.tsx): esqueleto no formato da tela. */
export function AdminPageLoading() {
  return (
    <div className="admin-theme min-h-screen" role="status" aria-label="Carregando">
      <div className="bg-mv-topo h-[72px]" />
      <div className="bg-mv-lateral fixed bottom-0 left-0 top-[72px] hidden w-[218px] md:block" />
      <div className="md:pl-[218px]">
        <div className="mx-auto max-w-[1440px] space-y-4 p-3.5 md:p-6">
          <Esqueleto className="h-8 w-48" />
          <Esqueleto className="h-20" />
          <Esqueleto className="h-80" />
        </div>
      </div>
    </div>
  );
}

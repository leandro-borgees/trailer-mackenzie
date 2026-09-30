/** Loading de navegação (via loading.tsx) pra dentro da Gestão. Antes usava o
 * mesmo PageLoading do site do cliente (PhoneShell) — um cartão estreito de
 * celular centralizado, que fazia qualquer refresh no admin (dashboard
 * desktop) piscar um layout de celular por um instante. Aqui é só o fundo do
 * admin com os pontinhos, sem nenhuma moldura de celular. */
export function AdminPageLoading() {
  return (
    <div className="admin-theme grid min-h-screen place-items-center bg-admin-background" role="status" aria-label="Carregando">
      <div className="flex items-center gap-2">
        <span className="size-2.5 animate-pulse-dot rounded-full bg-admin-primary" style={{ animationDelay: "0s" }} />
        <span className="size-2.5 animate-pulse-dot rounded-full bg-admin-primary" style={{ animationDelay: "0.15s" }} />
        <span className="size-2.5 animate-pulse-dot rounded-full bg-admin-primary" style={{ animationDelay: "0.3s" }} />
      </div>
    </div>
  );
}

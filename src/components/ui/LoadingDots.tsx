export function LoadingDots() {
  return (
    <div className="flex items-center gap-2" role="status" aria-label="Carregando">
      <span className="h-2.5 w-2.5 animate-pulse-dot rounded-full bg-loja" style={{ animationDelay: "0s" }} />
      <span className="h-2.5 w-2.5 animate-pulse-dot rounded-full bg-loja" style={{ animationDelay: "0.15s" }} />
      <span className="h-2.5 w-2.5 animate-pulse-dot rounded-full bg-loja" style={{ animationDelay: "0.3s" }} />
    </div>
  );
}

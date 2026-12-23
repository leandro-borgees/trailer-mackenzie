// Marca do iFood nos blocos do site, no lugar de um ícone genérico. Logo oficial quando registrada.
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { cn } from "@/lib/cn";

export function MarcaIfood({ className }: { className?: string }) {
  return (
    <span className={cn("inline-grid place-items-center", className)}>
      <ChannelLogo origem="ifood" altura={18} />
    </span>
  );
}

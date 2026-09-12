import Link from "next/link";
import { IconBack } from "@/components/icons";
import { cn } from "@/lib/cn";

interface TopBackButtonProps {
  href: string;
  /** "overlay": flutua sobre foto/hero (produto, cadastro). "inline": dentro de uma top-bar comum (pagamento, acompanhamento, perfil). */
  variant?: "overlay" | "inline";
  className?: string;
}

export function TopBackButton({ href, variant = "overlay", className }: TopBackButtonProps) {
  return (
    <Link
      href={href}
      aria-label="Voltar"
      className={cn(
        "flex h-[38px] w-[38px] items-center justify-center rounded-full",
        variant === "overlay"
          ? "bg-white/92 shadow-[0_4px_10px_rgba(0,0,0,.12)]"
          : "bg-[#F1E9DF]",
        className,
      )}
    >
      <IconBack className="h-[18px] w-[18px] text-dark" />
    </Link>
  );
}

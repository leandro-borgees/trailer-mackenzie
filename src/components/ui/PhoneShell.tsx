import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

interface PhoneShellProps {
  children: ReactNode;
  /** Fundo do "estúdio" atrás do cartão no desktop — claro (padrão) ou escuro (telas de hero). */
  studio?: "claro" | "escuro";
  className?: string;
}

export function PhoneShell({ children, studio = "claro", className }: PhoneShellProps) {
  return (
    <div
      className={cn(
        "flex min-h-dvh justify-center sm:p-8",
        studio === "claro" ? "bg-bg sm:bg-[#ECE5D8]" : "bg-black",
      )}
    >
      <div
        className={cn(
          "relative w-full max-w-[430px] bg-bg sm:overflow-hidden sm:rounded-[28px] sm:shadow-2xl sm:shadow-black/30",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}

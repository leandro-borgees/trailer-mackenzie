import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function BottomActionBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]", className)}>
      <div className="mx-auto flex max-w-[640px] items-center gap-3">{children}</div>
    </div>
  );
}

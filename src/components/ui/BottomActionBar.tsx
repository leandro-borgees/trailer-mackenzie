import type { ReactNode } from "react";

export function BottomActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-10 mx-auto flex max-w-[430px] gap-3 bg-bg px-5 pt-4 pb-[calc(16px+env(safe-area-inset-bottom))] shadow-[0_-8px_20px_rgba(0,0,0,.06)] sm:absolute">
      {children}
    </div>
  );
}

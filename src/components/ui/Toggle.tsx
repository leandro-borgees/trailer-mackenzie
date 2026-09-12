"use client";

import { cn } from "@/lib/cn";

export function Toggle({
  on,
  onToggle,
  label,
  size = "md",
}: {
  on: boolean;
  onToggle: () => void;
  label: string;
  size?: "md" | "sm";
}) {
  const isSm = size === "sm";
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      aria-pressed={on}
      className={cn(
        "relative flex-none rounded-full transition-colors",
        isSm ? "h-6 w-10" : "h-[26px] w-11",
        on ? "bg-orange" : "bg-line",
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,.2)] transition-all",
          isSm ? "h-5 w-5" : "h-[22px] w-[22px]",
          on ? (isSm ? "left-[18px]" : "left-5") : "left-0.5",
        )}
      />
    </button>
  );
}

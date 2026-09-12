"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { PhoneShell } from "@/components/ui/PhoneShell";

export default function Capa() {
  const router = useRouter();

  useEffect(() => {
    const t = setTimeout(() => router.push("/login"), 1800);
    return () => clearTimeout(t);
  }, [router]);

  return (
    <PhoneShell studio="escuro">
      <div className="flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-linear-to-b from-grad-top to-grad-bottom sm:min-h-[800px]">
        <div className="animate-rise text-center" style={{ animationDelay: "0.2s" }}>
          <h1 className="font-display text-[3.2rem] font-extrabold text-white drop-shadow-[0_4px_18px_rgba(0,0,0,.25)]">
            Trailler
          </h1>
          <p className="mt-0.5 font-display text-[1.15rem] font-semibold text-white/92">
            Vila Mackenzie
          </p>
        </div>
        <div
          className="animate-rise absolute bottom-14 flex justify-center gap-2"
          style={{ animationDelay: "0.6s" }}
        >
          <span className="h-[7px] w-5 rounded-sm bg-white" />
          <span className="h-[7px] w-[7px] rounded-full bg-white/40" />
          <span className="h-[7px] w-[7px] rounded-full bg-white/40" />
        </div>
      </div>
    </PhoneShell>
  );
}

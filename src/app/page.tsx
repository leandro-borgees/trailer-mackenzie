"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { PhoneShell } from "@/components/ui/PhoneShell";

export default function Capa() {
  const router = useRouter();

  useEffect(() => {
    const t = setTimeout(() => router.push("/login"), 3500);
    return () => clearTimeout(t);
  }, [router]);

  return (
    <PhoneShell studio="escuro">
      <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-linear-to-b from-grad-top to-grad-bottom sm:min-h-[800px]">
        <div className="animate-rise absolute top-9" style={{ animationDelay: "0.1s" }}>
          <Image
            src="/marca/vila-mackenzie.jpg"
            alt="Vila Mackenzie — Cidade Jaguaré"
            width={160}
            height={81}
            className="rounded-lg shadow-[0_6px_18px_rgba(0,0,0,.35)]"
            priority
          />
        </div>

        <div className="animate-rise flex flex-col items-center text-center" style={{ animationDelay: "0.3s" }}>
          <h1 className="font-rustic leading-[0.85] text-white drop-shadow-[0_4px_18px_rgba(0,0,0,.3)]">
            <span className="block text-[1.7rem] tracking-[0.08em]">TRAILER</span>
            <span className="my-1 block font-display text-[0.85rem] font-semibold tracking-[0.3em] text-white/85">
              DO
            </span>
            <span className="block text-[3.6rem] text-[#F7C948]">ERIVAN</span>
          </h1>

          <p className="mt-4 rounded-md bg-grad-bottom px-4 py-1.5 font-display text-[0.95rem] font-bold text-white shadow-[0_4px_12px_rgba(0,0,0,.25)]">
            Sabor de verdade!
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

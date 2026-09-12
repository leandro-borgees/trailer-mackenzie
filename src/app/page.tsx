"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { PhoneShell } from "@/components/ui/PhoneShell";

export default function Capa() {
  const router = useRouter();

  useEffect(() => {
    const t = setTimeout(() => router.push("/login"), 2500);
    return () => clearTimeout(t);
  }, [router]);

  return (
    <PhoneShell studio="escuro">
      <div className="flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-linear-to-b from-grad-top to-grad-bottom px-7 text-center sm:min-h-[800px]">
        <div className="animate-rise" style={{ animationDelay: "0.1s" }}>
          <div className="mx-auto inline-block rounded-2xl bg-black/35 px-5 py-3.5 shadow-[0_6px_18px_rgba(0,0,0,.25)]">
            <Image
              src="/marca/vila-mackenzie.png"
              alt="Vila Mackenzie — Cidade Jaguaré"
              width={150}
              height={76}
              priority
            />
          </div>
          <h1 className="font-rustic mt-6 leading-[0.85] text-white drop-shadow-[0_4px_16px_rgba(0,0,0,.3)]">
            <span className="block text-[1.35rem] tracking-[0.08em]">TRAILER</span>
            <span className="my-0.5 block font-display text-[0.7rem] font-semibold tracking-[0.3em] text-white/85">
              DO
            </span>
            <span className="block text-[2.7rem] text-[#F7C948]">ERIVAN</span>
          </h1>
        </div>
      </div>
    </PhoneShell>
  );
}

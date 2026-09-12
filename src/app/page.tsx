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
      <div className="relative min-h-dvh overflow-hidden bg-linear-to-b from-grad-top to-grad-bottom sm:min-h-[800px]">
        <div className="animate-rise absolute inset-x-0 top-8 px-7 text-center" style={{ animationDelay: "0.1s" }}>
          <Image
            src="/marca/vila-mackenzie.png"
            alt="Vila Mackenzie — Cidade Jaguaré"
            width={150}
            height={76}
            className="mx-auto"
            priority
          />
          <h1 className="font-rustic mt-3 leading-[0.85] text-white drop-shadow-[0_4px_16px_rgba(0,0,0,.3)]">
            <span className="block text-[1.35rem] tracking-[0.08em]">TRAILER</span>
            <span className="my-0.5 block font-display text-[0.7rem] font-semibold tracking-[0.3em] text-white/85">
              DO
            </span>
            <span className="block text-[2.7rem] text-[#F7C948]">ERIVAN</span>
          </h1>
          <p className="mt-2 inline-block rounded-md bg-grad-bottom px-3 py-1 font-display text-[0.8rem] font-bold text-white shadow-[0_4px_12px_rgba(0,0,0,.25)]">
            Sabor de verdade!
          </p>
        </div>
        <div
          className="animate-rise absolute bottom-14 flex w-full justify-center gap-2"
          style={{ animationDelay: "0.5s" }}
        >
          <span className="h-[7px] w-5 rounded-sm bg-white" />
          <span className="h-[7px] w-[7px] rounded-full bg-white/40" />
          <span className="h-[7px] w-[7px] rounded-full bg-white/40" />
        </div>
      </div>
    </PhoneShell>
  );
}

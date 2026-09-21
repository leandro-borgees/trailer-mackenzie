"use client";

import { useEffect, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { LojaHero } from "@/components/auth/LojaHero";
import { derivarTema, temaCssVars } from "@/lib/loja/cores";

export function CapaRedirect({ nome, corPrimaria, lojaSlug }: { nome: string; corPrimaria: string; lojaSlug: string }) {
  const router = useRouter();

  useEffect(() => {
    const t = setTimeout(() => router.push(`/l/${lojaSlug}/cardapio`), 1300);
    return () => clearTimeout(t);
  }, [router, lojaSlug]);

  const estiloTema: CSSProperties = temaCssVars(derivarTema(corPrimaria));

  return (
    <PhoneShell studio="escuro">
      <div
        className="flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-linear-to-b from-grad-top to-grad-bottom px-7 text-center sm:min-h-[800px]"
        style={estiloTema}
      >
        <div className="animate-rise" style={{ animationDelay: "0.1s" }}>
          <LojaHero nome={nome} />
        </div>
      </div>
    </PhoneShell>
  );
}

"use client";

import { useEffect } from "react";
import { PhoneShell } from "@/components/ui/PhoneShell";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <PhoneShell>
      <div className="flex min-h-dvh flex-col items-center justify-center px-7 text-center">
        <h1 className="font-display text-xl font-bold text-dark">Algo deu errado</h1>
        <p className="mt-2 text-[0.9rem] text-ink-soft">
          Não conseguimos carregar essa página agora. Tente de novo em instantes.
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-7 rounded-full bg-orange px-7 py-3.5 text-[0.95rem] font-extrabold text-white shadow-[0_10px_22px_rgba(242,129,30,.35)]"
        >
          Tentar de novo
        </button>
      </div>
    </PhoneShell>
  );
}

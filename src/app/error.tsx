"use client";

import { useEffect } from "react";
import { AuthShell } from "@/components/ui/AuthShell";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <AuthShell>
      <div className="flex flex-col items-center text-center">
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
    </AuthShell>
  );
}

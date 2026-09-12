"use client";

import { useEffect } from "react";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="pt-BR">
      <body className="flex min-h-dvh items-center justify-center bg-[#faf8f6] px-7 text-center font-sans text-[#221e1c]">
        <div>
          <h1 className="text-xl font-bold">Algo deu errado</h1>
          <p className="mt-2 text-[0.9rem] text-[#8a8580]">
            Não conseguimos carregar o site agora. Tente de novo em instantes.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-7 rounded-full bg-[#f2811e] px-7 py-3.5 text-[0.95rem] font-extrabold text-white"
          >
            Tentar de novo
          </button>
        </div>
      </body>
    </html>
  );
}

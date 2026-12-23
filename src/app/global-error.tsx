"use client";

import { useEffect } from "react";
// este arquivo substitui o layout raiz: precisa trazer os estilos por conta própria
import "./globals.css";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="pt-BR">
      <body className="flex min-h-dvh items-center justify-center bg-[#f3f4f6] px-7 text-center font-sans text-[#111216]">
        <div className="w-full max-w-md rounded-2xl border border-[#dddfe3] bg-white p-8">
          <p className="text-sm font-extrabold">MesaViva</p>
          <h1 className="mt-4 text-2xl font-extrabold">Algo deu errado</h1>
          <p className="mt-2 text-[0.9rem] text-[#52565e]">
            Não conseguimos carregar o site agora. Tente de novo em instantes.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-7 rounded-[10px] bg-[#14213d] px-7 py-3.5 text-[0.95rem] font-extrabold text-white"
          >
            Tentar de novo
          </button>
        </div>
      </body>
    </html>
  );
}

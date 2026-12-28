"use client";

import { useEffect } from "react";
// este arquivo substitui o layout raiz: precisa trazer os estilos por conta própria
import "./globals.css";
import { LogoTeiFood } from "@/components/ui/MarcaTeiFood";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="pt-BR">
      <body className="flex min-h-dvh items-center justify-center bg-(--mv-fundo) px-4 text-center font-sans text-[color:var(--mv-texto)]">
        <div className="w-full max-w-md rounded-2xl border border-[color:var(--mv-borda)] bg-white p-8">
          <LogoTeiFood className="mx-auto h-9" />
          <h1 className="mt-5 text-2xl font-extrabold">Algo deu errado</h1>
          <p className="mt-2 text-[0.9rem] text-[color:var(--mv-texto-2)]">
            Não conseguimos carregar o TeiFood agora. Tente de novo em instantes.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-7 rounded-mv bg-botao px-7 py-3.5 text-[0.95rem] font-extrabold text-botao-texto"
          >
            Tentar de novo
          </button>
        </div>
      </body>
    </html>
  );
}

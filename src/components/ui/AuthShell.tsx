import type { ReactNode } from "react";

/** Moldura das telas de conta que NÃO são o cartão de celular do cliente final
 * (esqueci/redefinir senha, erro, 404): tela inteira e responsiva, cartão
 * centralizado no computador e ocupando a largura no celular. O `PhoneShell`
 * (cartão de 430 px) fica só nas telas de pedido do cliente, onde é proposital. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-5 py-10 sm:px-8">
      <div className="w-full max-w-md rounded-2xl border border-line bg-white p-7 shadow-[0_8px_30px_rgba(0,0,0,.06)] sm:p-9">
        {children}
      </div>
    </main>
  );
}

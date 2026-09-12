import Link from "next/link";
import { PhoneShell } from "@/components/ui/PhoneShell";

export default function NotFound() {
  return (
    <PhoneShell>
      <div className="flex min-h-dvh flex-col items-center justify-center px-7 text-center">
        <span className="font-display text-5xl font-bold text-orange">404</span>
        <h1 className="mt-3 font-display text-xl font-bold text-dark">Página não encontrada</h1>
        <p className="mt-2 text-[0.9rem] text-ink-soft">
          Esse endereço não existe ou não está mais disponível.
        </p>
        <Link
          href="/cardapio"
          className="mt-7 rounded-full bg-orange px-7 py-3.5 text-[0.95rem] font-extrabold text-white shadow-[0_10px_22px_rgba(242,129,30,.35)]"
        >
          Ir para o cardápio
        </Link>
      </div>
    </PhoneShell>
  );
}

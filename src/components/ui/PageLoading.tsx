import { PhoneShell } from "@/components/ui/PhoneShell";
import { LoadingDots } from "@/components/ui/LoadingDots";

/** Tela em branco com três pontinhos, mostrada pelo Next.js (via loading.tsx)
 * enquanto a próxima página busca os dados — dá uma resposta imediata ao
 * clique, em vez de deixar a tela anterior "travada" durante a navegação. */
export function PageLoading() {
  return (
    <PhoneShell>
      <div className="flex min-h-dvh items-center justify-center">
        <LoadingDots />
      </div>
    </PhoneShell>
  );
}

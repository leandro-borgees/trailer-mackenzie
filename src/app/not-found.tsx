import Link from "next/link";
import { AuthShell } from "@/components/ui/AuthShell";
import { Button } from "@/components/ui/shadcn/button";

export default function NotFound() {
  return (
    <AuthShell>
      <p className="w-fit rounded-md bg-sit-concluido-suave px-2 py-0.5 text-sm font-extrabold text-sit-concluido">Erro 404</p>
      <h1 className="mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">Página não encontrada</h1>
      <p className="mt-2 text-admin-muted-foreground">Esse endereço não existe ou não está mais disponível.</p>
      <Button asChild className="mt-8 h-12 w-full rounded-lg text-base">
        <Link href="/" className="no-underline">Ir para o início</Link>
      </Button>
    </AuthShell>
  );
}

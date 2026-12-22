"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCw } from "lucide-react";
import { AuthShell } from "@/components/ui/AuthShell";
import { Button } from "@/components/ui/shadcn/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <AuthShell>
      <span className="grid size-14 place-items-center rounded-2xl bg-sit-erro-suave text-sit-erro">
        <AlertTriangle className="size-7" />
      </span>
      <h1 className="mt-5 text-2xl font-extrabold tracking-tight sm:text-3xl">Algo deu errado</h1>
      <p className="mt-2 text-admin-muted-foreground">Não conseguimos carregar essa página agora. Tente de novo em instantes.</p>
      <Button type="button" onClick={reset} className="mt-8 h-12 w-full rounded-lg text-base">
        <RotateCw /> Tentar de novo
      </Button>
    </AuthShell>
  );
}

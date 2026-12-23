"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCw } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { cn } from "@/lib/cn";

/** Recarrega os dados do servidor sem recarregar a página. */
export function Atualizar() {
  const router = useRouter();
  const [atualizando, iniciar] = useTransition();
  return (
    <Button type="button" variant="outline" className="h-11" disabled={atualizando} onClick={() => iniciar(() => router.refresh())}>
      <RotateCw className={cn(atualizando && "animate-spin motion-reduce:animate-none")} /> {atualizando ? "Atualizando..." : "Atualizar"}
    </Button>
  );
}

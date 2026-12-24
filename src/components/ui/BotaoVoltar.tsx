"use client";

import { Button } from "@/components/ui/shadcn/button";

export function BotaoVoltar() {
  return (
    <Button className="mt-8 h-12 w-full rounded-lg text-base" onClick={() => window.history.back()}>
      Voltar
    </Button>
  );
}

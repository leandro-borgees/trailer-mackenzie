"use client";

import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/shadcn/button";

const semAssinatura = () => () => {};

export function BotaoVoltar() {
  // link aberto direto não tem pra onde voltar
  const temHistorico = useSyncExternalStore(semAssinatura, () => window.history.length > 1, () => false);
  if (!temHistorico) return null;
  return (
    <Button className="mt-8 h-12 w-full rounded-lg text-base" onClick={() => window.history.back()}>
      Voltar
    </Button>
  );
}

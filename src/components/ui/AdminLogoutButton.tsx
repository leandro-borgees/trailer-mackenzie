"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { removerAparelhoDoPainel } from "@/lib/push/push-painel";

export function AdminLogoutButton() {
  const router = useRouter();

  async function sair() {
    if (isSupabaseConfigured) {
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      await removerAparelhoDoPainel();
      await supabase.auth.signOut();
    }
    router.push("/mesaviva/entrar");
  }

  return (
    <Button type="button" variant="outline" onClick={sair} className="h-11">
      <LogOut /> Sair
    </Button>
  );
}

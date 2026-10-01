"use client";

import { useRouter } from "next/navigation";
import { IconLogout } from "@/components/icons";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

export function AdminLogoutButton() {
  const router = useRouter();

  async function sair() {
    if (isSupabaseConfigured) {
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      await supabase.auth.signOut();
    }
    router.push("/mesaviva/entrar");
  }

  return (
    <button
      type="button"
      onClick={sair}
      aria-label="Sair"
      className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-[#F1E9DF] text-ink-soft"
    >
      <IconLogout className="h-[18px] w-[18px]" />
    </button>
  );
}

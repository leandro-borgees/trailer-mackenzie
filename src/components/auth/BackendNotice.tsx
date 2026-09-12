import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

export function BackendNotice() {
  if (isSupabaseConfigured) return null;
  return (
    <p className="mb-4 rounded-xl bg-amber-tint px-3 py-2 text-center text-[0.76rem] font-semibold text-amber">
      Backend ainda não conectado — isso aqui é só navegação de demonstração.
    </p>
  );
}

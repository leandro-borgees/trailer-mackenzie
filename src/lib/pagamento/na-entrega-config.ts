import { ehFormaNaEntrega, SEM_NA_ENTREGA, type ConfigNaEntrega, type FormaNaEntrega } from "./na-entrega";

/** Só servidor. Falha na leitura (inclusive banco sem a migration) = a loja não oferece. */
export async function lerNaEntrega(lojaId: string): Promise<ConfigNaEntrega> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("loja_config")
    .select("na_entrega_formas, na_entrega_aceite, na_entrega_valor_max, na_entrega_descontos")
    .eq("loja_id", lojaId)
    .maybeSingle();
  if (error) {
    console.error("lerNaEntrega:", error.message);
    return SEM_NA_ENTREGA;
  }
  const descontosBrutos = data?.na_entrega_descontos;
  const descontos: Partial<Record<FormaNaEntrega, number>> = {};
  if (descontosBrutos && typeof descontosBrutos === "object") {
    for (const [forma, pct] of Object.entries(descontosBrutos as Record<string, unknown>)) {
      if (ehFormaNaEntrega(forma) && typeof pct === "number" && pct > 0 && pct <= 100) descontos[forma] = pct;
    }
  }
  return {
    formas: ((data?.na_entrega_formas ?? []) as unknown[]).filter(ehFormaNaEntrega),
    aceite: data?.na_entrega_aceite ?? true,
    valorMax: data?.na_entrega_valor_max != null ? Number(data.na_entrega_valor_max) : null,
    descontos,
  };
}

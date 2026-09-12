import { getProdutos } from "@/lib/data/produtos";
import { requireCliente } from "@/lib/data/perfil";
import { getLojaAberta } from "@/lib/data/loja-config";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { LojaFechadaAviso } from "@/components/ui/LojaFechadaAviso";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { CardapioClient } from "./CardapioClient";

export default async function Cardapio() {
  const [produtos, perfil, lojaAberta] = await Promise.all([
    getProdutos(),
    requireCliente(),
    isSupabaseConfigured ? getLojaAberta() : Promise.resolve(true),
  ]);

  // admin sempre acessa o cardápio, mesmo fechado, pra poder reabrir a loja.
  if (!lojaAberta && !perfil.is_admin) {
    return (
      <PhoneShell>
        <div className="flex min-h-dvh items-center justify-center px-5">
          <LojaFechadaAviso />
        </div>
      </PhoneShell>
    );
  }

  return <CardapioClient produtos={produtos} nome={perfil.nome} />;
}

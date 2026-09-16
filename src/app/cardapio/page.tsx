import { getProdutos } from "@/lib/data/produtos";
import { getPerfilAtual } from "@/lib/data/perfil";
import { getLojaAberta } from "@/lib/data/loja-config";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { LojaFechadaAviso } from "@/components/ui/LojaFechadaAviso";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { CardapioClient } from "./CardapioClient";

// O cardápio é público — navegar e montar o carrinho não exige login, só
// "pedir de verdade" (ver PagamentoClient.irParaPagamento) pede pra entrar.
export default async function Cardapio() {
  const [produtos, perfil, lojaAberta] = await Promise.all([
    getProdutos(),
    getPerfilAtual(),
    isSupabaseConfigured ? getLojaAberta() : Promise.resolve(true),
  ]);

  // admin sempre acessa o cardápio, mesmo fechado, pra poder reabrir a loja.
  if (!lojaAberta && !perfil?.is_admin) {
    return (
      <PhoneShell>
        <div className="flex min-h-dvh items-center justify-center px-5">
          <LojaFechadaAviso />
        </div>
      </PhoneShell>
    );
  }

  return <CardapioClient produtos={produtos} nome={perfil?.nome ?? null} />;
}

import { notFound } from "next/navigation";
import { getProdutos } from "@/lib/data/produtos";
import { getPerfilAtual, souAdminDaLoja } from "@/lib/data/perfil";
import { getLojaAberta, getLojaDados, getTempoPreparoMinutos } from "@/lib/data/loja-config";
import { resumoHorario } from "@/lib/loja/horario";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { LojaFechadaAviso } from "@/components/ui/LojaFechadaAviso";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { CardapioClient } from "./CardapioClient";

// O cardápio é público — navegar e montar o carrinho não exige login, só
// "pedir de verdade" (ver PagamentoClient.irParaPagamento) pede pra entrar.
export default async function Cardapio({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [produtos, perfil, lojaAberta, admin, tempoPreparo, dados] = await Promise.all([
    getProdutos(loja.id),
    getPerfilAtual(),
    isSupabaseConfigured ? getLojaAberta(loja.id) : Promise.resolve(true),
    souAdminDaLoja(loja.id),
    isSupabaseConfigured ? getTempoPreparoMinutos(loja.id) : Promise.resolve(20),
    isSupabaseConfigured ? getLojaDados(loja.id) : Promise.resolve(null),
  ]);

  const e = dados?.endereco;
  const enderecoResumo = e?.logradouro
    ? [[e.logradouro, e.numero].filter(Boolean).join(", "), e.bairro, e.cidade].filter(Boolean).join(" · ")
    : null;
  const proximoHorario = dados?.aberturaAutomatica ? resumoHorario(dados.horario, e?.uf) : null;

  // admin sempre acessa o cardápio, mesmo fechado, pra poder reabrir a loja.
  if (!lojaAberta && !admin) {
    return (
      <PhoneShell>
        <div className="flex min-h-dvh items-center justify-center px-5">
          <LojaFechadaAviso proximoHorario={proximoHorario} />
        </div>
      </PhoneShell>
    );
  }

  return <CardapioClient produtos={produtos} nome={perfil?.nome ?? null} aberta={lojaAberta} tempoPreparo={tempoPreparo} enderecoResumo={enderecoResumo} />;
}

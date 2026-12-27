import { modoDemo, ID_VAZIO } from "@/lib/mock/demo/modo";
import { notFound } from "next/navigation";
import { getProdutos } from "@/lib/data/produtos";
import { getPerfilAtual } from "@/lib/data/perfil";
import { getLojaAberta, getLojaDados, getTempoPreparoMinutos } from "@/lib/data/loja-config";
import { resumoHorario } from "@/lib/loja/horario";
import { lerConfigEntrega } from "@/lib/entrega/cotar";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { lojaRecebePagamento } from "@/lib/pagamento/configuracao";
import { lerNaEntrega } from "@/lib/pagamento/na-entrega-config";
import { viewportCliente } from "@/components/cliente/viewport";
import { getAvaliacoesPublicas } from "@/lib/avaliacoes/dados";
import { getMidiaLoja } from "@/lib/loja/midia";
import { getProgresso } from "@/lib/fidelidade/progresso";
import { getAgenda } from "@/lib/agendamento/dados";
import { normalizarFaixas } from "@/lib/entrega/faixas";
import { textosDaEntrega } from "@/lib/entrega/resumo";
import { CardapioClient } from "./CardapioClient";

// O cardápio é público — navegar e montar o carrinho não exige login, só
// "pedir de verdade" (ver PagamentoClient.irParaPagamento) pede pra entrar.
export const viewport = viewportCliente;

export default async function Cardapio({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [produtos, perfil, lojaAberta, tempoPreparo, dados, cfgEntrega, recebePagamento, avaliacoes, midia] = await Promise.all([
    getProdutos(loja.id, { paraCliente: true }),
    getPerfilAtual(),
    isSupabaseConfigured || modoDemo ? getLojaAberta(loja.id) : Promise.resolve(true),
    isSupabaseConfigured || modoDemo ? getTempoPreparoMinutos(loja.id) : Promise.resolve(20),
    isSupabaseConfigured || modoDemo ? getLojaDados(loja.id) : Promise.resolve(null),
    isSupabaseConfigured ? lerConfigEntrega(loja.id) : Promise.resolve(null),
    isSupabaseConfigured
      ? lojaRecebePagamento(loja.id).then(async (online) => online || (await lerNaEntrega(loja.id)).formas.length > 0)
      : Promise.resolve(loja.id !== ID_VAZIO),
    getAvaliacoesPublicas(loja.id),
    getMidiaLoja(loja.id),
  ]);

  // mesma regra da tela de pagamento: entrega só aparece se a loja ligou, é própria e tem localização
  const comEntrega = (modoDemo && loja.id !== ID_VAZIO) || !!cfgEntrega && cfgEntrega.entrega_ativa && cfgEntrega.entrega_modo === "propria" && cfgEntrega.loja_lat != null;

  // só valores derivados vão para o navegador (nada de coordenadas da loja)
  const faixas = normalizarFaixas(cfgEntrega?.faixas_entrega);
  const entrega = !comEntrega
    ? null
    : modoDemo
      ? { taxa: "Entrega a partir de R$ 5,00", minimo: "Pedido mínimo R$ 20,00", acrescimoMin: 20 }
      : { ...textosDaEntrega(faixas, cfgEntrega!.pedido_minimo_entrega), acrescimoMin: cfgEntrega!.entrega_acrescimo_min };

  const fidelidade = await getProgresso(loja.id, perfil?.id ?? null);
  const agenda = !!(await getAgenda(loja.id));
  const e = dados?.endereco;
  const enderecoResumo = e?.logradouro
    ? [[e.logradouro, e.numero].filter(Boolean).join(", "), e.bairro, e.cidade].filter(Boolean).join(" · ")
    : null;
  const proximoHorario = dados?.aberturaAutomatica ? resumoHorario(dados.horario, e?.uf) : null;

  // loja fechada continua mostrando o cardápio, só sem adicionar (o servidor já recusa o pedido)
  return (
    <CardapioClient
      recebePagamento={recebePagamento}
      produtos={produtos}
      nome={perfil?.nome ?? null}
      aberta={lojaAberta}
      agenda={agenda}
      proximoHorario={proximoHorario}
      tempoPreparo={tempoPreparo}
      enderecoResumo={enderecoResumo}
      avaliacoes={avaliacoes}
      telefone={dados?.telefone || null}
      entrega={entrega}
      midia={midia}
      fidelidade={fidelidade}
    />
  );
}

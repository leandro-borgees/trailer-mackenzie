import { modoDemo, semItens, vazia } from "@/lib/mock/demo/modo";
import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getTransacoesAdmin } from "@/lib/data/financas-admin";
import { getIntegracoesDaLoja } from "@/lib/data/integracoes";
import { getDadosConciliacao, getResumoCanais } from "@/lib/data/conciliacao";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader } from "@/components/admin/mesaviva/shared";
import { dataSP } from "@/lib/fuso";
import { somarDias } from "@/lib/financas/periodo";
import { fusoDaLoja } from "@/lib/loja/horario";
import { mockConciliacao, mockResumo } from "@/lib/mock/financas";
import { AbasFinancas } from "./AbasFinancas";
import { Periodo } from "./Periodo";
import { ConciliacaoView } from "./ConciliacaoView";
import { FinancasView } from "./FinancasView";

export default async function GestaoFinancas({ params, searchParams }: { params: Promise<{ lojaSlug: string }>; searchParams: Promise<{ aba?: string; de?: string; ate?: string; conta?: string }> }) {
  const { lojaSlug } = await params;
  const { aba, de, ate, conta } = await searchParams;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  const conciliacao = aba === "conciliacao";
  const abaVendas = aba === "transacoes" ? "transacoes" : "resumo";
  const fim = ate && /^\d{4}-\d{2}-\d{2}$/.test(ate) ? ate : dataSP(new Date());
  const ini = de && /^\d{4}-\d{2}-\d{2}$/.test(de) ? de : somarDias(dataSP(new Date()), -29);

  const cabecalho = (
    <PageHeader title="Dinheiro" description="Acompanhe vendas, recebimentos e conciliação." action={<Periodo de={ini} ate={fim} hoje={dataSP(new Date())} />} />
  );

  if (!isSupabaseConfigured) {
    const semNada = modoDemo && vazia(loja.id);
    const resumo = semNada ? { ...mockResumo(), grupos: [] } : mockResumo();
    return conciliacao ? (
      <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
        <div className="space-y-6">
          {cabecalho}
          <AbasFinancas lojaSlug={lojaSlug} ativa="conciliacao" />
          <ConciliacaoView lojaSlug={lojaSlug} dados={semNada ? semItens(mockConciliacao()) : mockConciliacao()} demonstracao />
        </div>
      </AppShell>
    ) : (
      <FinancasView nomeLoja={loja.nome} transacoes={modoDemo ? await getTransacoesAdmin(loja.id) : []} temIfood={modoDemo && !semNada} aba={abaVendas} de={ini} ate={fim} fuso={fusoDaLoja(null)} resumo={resumo} demonstracao />
    );
  }

  const supabase = await createClient();
  const { data: cfg } = await supabase.from("loja_config").select("endereco_uf").eq("loja_id", loja.id).maybeSingle();
  const uf = (cfg?.endereco_uf as string | null) ?? null;

  if (conciliacao) {
    const dados = await getDadosConciliacao(loja.id, uf);
    if (!dados) notFound();
    return (
      <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
        <div className="space-y-6">
          {cabecalho}
          <AbasFinancas lojaSlug={lojaSlug} ativa="conciliacao" />
          <ConciliacaoView lojaSlug={lojaSlug} dados={dados} />
        </div>
      </AppShell>
    );
  }

  const [transacoes, integracoes, resumo] = await Promise.all([getTransacoesAdmin(loja.id), getIntegracoesDaLoja(loja.id), getResumoCanais(loja.id, uf, ini, fim, conta && /^[0-9a-f-]{36}$/.test(conta) ? conta : null)]);
  const temIfood = integracoes.some((i) => i.provedor === "ifood" && i.status === "conectada");
  return (
    <FinancasView
      nomeLoja={loja.nome}
      transacoes={transacoes}
      temIfood={temIfood}
      aba={abaVendas}
      de={ini}
      ate={fim}
      fuso={fusoDaLoja(uf)}
      resumo={resumo}
    />
  );
}

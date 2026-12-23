import { Bloco, Linha, listaCls } from "@/components/admin/visoes/blocos";
import { NomeCanal } from "@/components/admin/mesaviva/origem-badge";
import { getIntegracoesDaLoja } from "@/lib/data/integracoes";
import { getDadosConciliacao } from "@/lib/data/conciliacao";
import { problemaDaConta } from "@/lib/operacao/canais";

/** Falhas reais de integração e pendências de conciliação. Sem problema, não aparece nada. */
export async function Alertas({ lojaId, lojaSlug }: { lojaId: string; lojaSlug: string }) {
  const base = `/l/${lojaSlug}/gestao`;
  const [contas, conciliacao] = await Promise.all([
    getIntegracoesDaLoja(lojaId),
    getDadosConciliacao(lojaId, null).catch(() => null),
  ]);
  const falhas = contas.map((c) => ({ c, erro: problemaDaConta(c, new Date()) })).filter((f) => f.erro);
  const vencidos = conciliacao?.repasses.filter((r) => r.status === "vencido").length ?? 0;
  const diferencas = conciliacao?.repasses.filter((r) => r.status === "diferenca").length ?? 0;
  if (!falhas.length && !vencidos && !diferencas) return null;
  return (
    <Bloco titulo="Canais e recebimentos pedem atenção">
      <ul className={listaCls}>
        {falhas.map(({ c, erro }) => (
          <Linha key={c.id} href={`${base}/integracoes`} titulo={<NomeCanal texto={`${c.provedor === "ifood" ? "iFood" : "99Food"} · ${c.nome_curto || c.merchant_nome || "conta"}`} />} detalhe={erro} fim="ver canal" erro />
        ))}
        {vencidos > 0 && <Linha href={`${base}/financas?aba=conciliacao`} titulo="Repasses vencidos" fim={String(vencidos)} erro />}
        {diferencas > 0 && <Linha href={`${base}/financas?aba=conciliacao`} titulo="Repasses com diferença" fim={String(diferencas)} erro />}
      </ul>
    </Bloco>
  );
}

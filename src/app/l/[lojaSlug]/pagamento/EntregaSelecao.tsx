"use client";

import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";

export interface EntregaPayload {
  cep: string;
  numero: string;
  logradouro: string;
  bairro: string;
  complemento: string;
  referencia: string;
}

/** O que a tela de pagamento precisa saber: como o cliente quer receber e quanto custa. */
export interface SelecaoEntrega {
  modo: "retirada" | "entrega";
  taxa: number;
  distanciaKm: number | null;
  // false enquanto a entrega está incompleta/fora da área/abaixo do mínimo: trava o botão de continuar
  pronta: boolean;
  payload: EntregaPayload | null;
}

export const SELECAO_RETIRADA: SelecaoEntrega = { modo: "retirada", taxa: 0, distanciaKm: null, pronta: true, payload: null };

type Cotacao =
  | { estado: "vazio" }
  | { estado: "carregando" }
  | { estado: "ok"; taxa: number; minimo: number; km: number; aproximado: boolean; logradouro: string; bairro: string; cidade: string; uf: string }
  | { estado: "erro"; mensagem: string };

interface EnderecoSalvo {
  id: string;
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string | null;
  bairro: string;
  referencia: string | null;
}

const campo =
  "w-full rounded-xl border border-line/70 bg-bg px-3.5 py-3 font-body text-[0.95rem] text-dark placeholder:text-ink-soft focus:border-orange focus:bg-white focus:outline-none";

const formatarCep = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};

export function EntregaSelecao({
  lojaSlug,
  subtotal,
  pedidoMinimo,
  acrescimoMin,
  onChange,
  versao = 0,
}: {
  lojaSlug: string;
  subtotal: number;
  pedidoMinimo: number;
  acrescimoMin: number;
  onChange: (s: SelecaoEntrega) => void;
  /** muda quando a loja publicou outra regra com o checkout aberto: força cotar de novo */
  versao?: number;
}) {
  const [modo, setModo] = useState<"retirada" | "entrega">("retirada");
  const [cep, setCep] = useState("");
  const [numero, setNumero] = useState("");
  const [logradouro, setLogradouro] = useState("");
  const [bairro, setBairro] = useState("");
  const [complemento, setComplemento] = useState("");
  const [referencia, setReferencia] = useState("");
  // resposta do servidor + a consulta a que ela se refere (resposta de consulta antiga nunca vale pra tela nova)
  const [salvos, setSalvos] = useState<EnderecoSalvo[] | null>(null);
  const [resposta, setResposta] = useState<{ chave: string; cot: Cotacao } | null>(null);

  const cepLimpo = cep.replace(/\D/g, "");
  const incompleto = cepLimpo.length !== 8 || !numero.trim();
  const chave = `${versao}|${cepLimpo}|${numero.trim()}|${logradouro.trim()}|${bairro.trim()}`;
  const cotacao: Cotacao =
    modo !== "entrega" || incompleto ? { estado: "vazio" } : resposta?.chave === chave ? resposta.cot : { estado: "carregando" };

  // endereços usados em compras anteriores (RLS: só os do próprio cliente); melhor esforço
  useEffect(() => {
    if (modo !== "entrega" || salvos !== null) return;
    let cancelado = false;
    import("@/lib/supabase/client")
      .then(({ createClient }) =>
        createClient()
          .from("enderecos_cliente")
          .select("id, cep, logradouro, numero, complemento, bairro, referencia")
          .order("criado_em", { ascending: false })
          .limit(5),
      )
      .then(({ data }) => {
        if (!cancelado) setSalvos((data as EnderecoSalvo[] | null) ?? []);
      })
      .catch(() => {
        if (!cancelado) setSalvos([]);
      });
    return () => {
      cancelado = true;
    };
  }, [modo, salvos]);

  function usarSalvo(e: EnderecoSalvo) {
    setCep(formatarCep(e.cep));
    setNumero(e.numero);
    setLogradouro(e.logradouro);
    setBairro(e.bairro);
    setComplemento(e.complemento ?? "");
    setReferencia(e.referencia ?? "");
  }

  // CEP completo: preenche rua e bairro (ViaCEP; só o CEP sai do aparelho). O cliente pode corrigir.
  useEffect(() => {
    if (modo !== "entrega" || cepLimpo.length !== 8) return;
    let cancelado = false;
    fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`)
      .then((r) => r.json())
      .then((j) => {
        if (cancelado || j.erro) return;
        setLogradouro((atual) => atual || j.logradouro || "");
        setBairro((atual) => atual || j.bairro || "");
      })
      .catch(() => {
        // sem ViaCEP: o cliente digita rua e bairro
      });
    return () => {
      cancelado = true;
    };
  }, [modo, cepLimpo]);

  // cota a entrega (distância + taxa) assim que há CEP e número; espera o cliente parar de digitar
  useEffect(() => {
    if (modo !== "entrega" || incompleto) return;
    let cancelado = false;
    const t = setTimeout(async () => {
      let cot: Cotacao;
      try {
        const r = await fetch("/api/entrega/cotar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lojaSlug, cep: cepLimpo, numero: numero.trim(), logradouro: logradouro.trim(), bairro: bairro.trim() }),
        });
        const j = await r.json();
        cot =
          r.ok && j.ok
            ? {
                estado: "ok",
                taxa: j.taxa,
                minimo: Number(j.pedido_minimo ?? 0),
                km: j.distancia_km,
                aproximado: !!j.aproximado,
                logradouro: j.endereco.logradouro,
                bairro: j.endereco.bairro,
                cidade: j.endereco.cidade,
                uf: j.endereco.uf,
              }
            : { estado: "erro", mensagem: j.mensagem ?? j.error ?? "Não foi possível calcular a entrega." };
      } catch {
        cot = { estado: "erro", mensagem: "Não foi possível calcular a entrega agora. Tente de novo." };
      }
      if (!cancelado) setResposta({ chave, cot });
    }, 700);
    return () => {
      cancelado = true;
      clearTimeout(t);
    };
  }, [modo, incompleto, chave, cepLimpo, numero, logradouro, bairro, lojaSlug]);

  // com o endereço cotado vale o mínimo da faixa dele; antes disso, o geral da loja
  const minimo = cotacao.estado === "ok" ? cotacao.minimo : pedidoMinimo;
  const abaixoDoMinimo = modo === "entrega" && cotacao.estado === "ok" && subtotal < minimo;

  // valores simples (não o objeto `cotacao`, que é recriado a cada render): senão o efeito roda em laço
  const cotacaoOk = cotacao.estado === "ok";
  const taxaCot = cotacao.estado === "ok" ? cotacao.taxa : 0;
  const kmCot = cotacao.estado === "ok" ? cotacao.km : null;

  useEffect(() => {
    if (modo === "retirada") {
      onChange(SELECAO_RETIRADA);
      return;
    }
    onChange({
      modo: "entrega",
      taxa: taxaCot,
      distanciaKm: kmCot,
      pronta: cotacaoOk && !abaixoDoMinimo,
      payload: { cep: cepLimpo, numero: numero.trim(), logradouro: logradouro.trim(), bairro: bairro.trim(), complemento: complemento.trim(), referencia: referencia.trim() },
    });
    // onChange vem do pai e muda a cada render; só reage ao que o cliente mexe
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo, cotacaoOk, taxaCot, kmCot, abaixoDoMinimo, cepLimpo, numero, logradouro, bairro, complemento, referencia]);

  return (
    <div className="border border-line bg-card mx-5 mt-4 rounded-2xl p-4 lg:mt-0">
      <p className="mb-3 text-[0.82rem] font-bold text-dark">Como você quer receber?</p>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Como receber o pedido">
        {(
          [
            { id: "retirada", titulo: "Retirar", sub: "no local" },
            { id: "entrega", titulo: "Entrega", sub: "no seu endereço" },
          ] as const
        ).map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={modo === o.id}
            onClick={() => setModo(o.id)}
            className={cn(
              "rounded-xl border px-3 py-3 text-left",
              modo === o.id ? "border-orange bg-[#FFF6EC]" : "border-line/70 bg-bg",
            )}
          >
            <span className="block text-[0.95rem] font-extrabold text-dark">{o.titulo}</span>
            <span className="block text-[0.78rem] text-ink-soft">{o.sub}</span>
          </button>
        ))}
      </div>

      {modo === "entrega" && (
        <div className="mt-4 flex flex-col gap-3">
          {salvos && salvos.length > 0 && (
            <div>
              <p className="mb-1.5 text-[0.82rem] font-bold text-dark">Seus endereços</p>
              <div className="flex flex-col gap-2">
                {salvos.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => usarSalvo(e)}
                    className="rounded-xl border border-line/70 bg-bg px-3.5 py-2.5 text-left text-[0.85rem] text-dark hover:border-orange"
                  >
                    {e.logradouro}, {e.numero}
                    {e.complemento ? ` · ${e.complemento}` : ""} · {e.bairro}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex gap-3">
            <div className="flex-[1.4]">
              <label htmlFor="ent-cep" className="mb-1.5 block text-[0.82rem] font-bold text-dark">
                CEP
              </label>
              <input id="ent-cep" inputMode="numeric" placeholder="00000-000" value={cep} onChange={(e) => setCep(formatarCep(e.target.value))} className={campo} />
            </div>
            <div className="flex-1">
              <label htmlFor="ent-numero" className="mb-1.5 block text-[0.82rem] font-bold text-dark">
                Número
              </label>
              <input id="ent-numero" placeholder="123" value={numero} onChange={(e) => setNumero(e.target.value)} className={campo} />
            </div>
          </div>
          <div>
            <label htmlFor="ent-rua" className="mb-1.5 block text-[0.82rem] font-bold text-dark">
              Rua / Avenida
            </label>
            <input id="ent-rua" value={logradouro} onChange={(e) => setLogradouro(e.target.value)} className={campo} />
          </div>
          <div className="flex gap-3">
            <div className="flex-1">
              <label htmlFor="ent-bairro" className="mb-1.5 block text-[0.82rem] font-bold text-dark">
                Bairro
              </label>
              <input id="ent-bairro" value={bairro} onChange={(e) => setBairro(e.target.value)} className={campo} />
            </div>
            <div className="flex-1">
              <label htmlFor="ent-comp" className="mb-1.5 block text-[0.82rem] font-bold text-dark">
                Complemento
              </label>
              <input id="ent-comp" placeholder="Apto, bloco..." value={complemento} onChange={(e) => setComplemento(e.target.value)} className={campo} />
            </div>
          </div>
          <div>
            <label htmlFor="ent-ref" className="mb-1.5 block text-[0.82rem] font-bold text-dark">
              Ponto de referência (opcional)
            </label>
            <input id="ent-ref" placeholder="Ex.: portão azul" value={referencia} onChange={(e) => setReferencia(e.target.value)} className={campo} />
          </div>

          <div aria-live="polite" className="text-[0.85rem]">
            {cotacao.estado === "vazio" && <p className="text-ink-soft">Digite o CEP e o número para ver a taxa de entrega.</p>}
            {cotacao.estado === "carregando" && <p className="text-ink-soft">Calculando a entrega...</p>}
            {cotacao.estado === "erro" && <p className="font-bold text-red">{cotacao.mensagem}</p>}
            {cotacao.estado === "ok" && (
              <div className="rounded-xl bg-[#F3FBF6] px-3.5 py-3">
                <p className="font-extrabold text-dark">
                  Entrega: {cotacao.taxa > 0 ? formatMoney(cotacao.taxa) : "grátis"} · {cotacao.km.toFixed(1).replace(".", ",")} km
                </p>
                <p className="text-ink-soft">
                  {cotacao.logradouro}
                  {cotacao.bairro ? `, ${cotacao.bairro}` : ""} · {cotacao.cidade}/{cotacao.uf}
                </p>
                {acrescimoMin > 0 && <p className="text-ink-soft">+ cerca de {acrescimoMin} min de entrega</p>}
                {cotacao.aproximado && (
                  <p className="mt-1 text-[0.8rem] text-ink-soft">Não achamos a rua exata no mapa: o valor é uma estimativa pelo CEP.</p>
                )}
              </div>
            )}
            {abaixoDoMinimo && (
              <p className="mt-2 font-bold text-red">O pedido mínimo para entrega é {formatMoney(minimo)} (sem a taxa). Adicione mais itens.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

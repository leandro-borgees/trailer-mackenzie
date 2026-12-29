"use client";

import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import { campoTexto, cartao } from "@/components/cliente/botoes";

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
  /** por que o botão está travado, quando não é endereço incompleto */
  motivo?: string;
  payload: EntregaPayload | null;
}

export const SELECAO_RETIRADA: SelecaoEntrega = { modo: "retirada", taxa: 0, distanciaKm: null, pronta: true, payload: null };

type Cotacao =
  | { estado: "vazio" }
  | { estado: "carregando" }
  | { estado: "ok"; taxa: number; minimo: number; km: number; aproximado: boolean; logradouro: string; bairro: string; cidade: string; uf: string; nomeFaixa: string | null; tempoEstimadoMin: number | null }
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
  retirada,
  className,
}: {
  lojaSlug: string;
  subtotal: number;
  pedidoMinimo: number;
  acrescimoMin: number;
  onChange: (s: SelecaoEntrega) => void;
  /** muda quando a loja publicou outra regra com o checkout aberto: força cotar de novo */
  versao?: number;
  /** endereço de retirada da loja */
  retirada?: string | null;
  className?: string;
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

  // a escolha e o endereço sobrevivem ao login e ao recarregar a página
  const guardado = `trailler:entrega:${lojaSlug}`;
  const [restaurado, setRestaurado] = useState(false);
  const [cepInexistente, setCepInexistente] = useState<string | null>(null);
  useEffect(() => {
    try {
      const s = JSON.parse(window.localStorage.getItem(guardado) ?? "null") as (EntregaPayload & { modo: "retirada" | "entrega" }) | null;
      if (s) {
        /* eslint-disable react-hooks/set-state-in-effect -- lê o que ficou no aparelho só depois da hidratação */
        setModo(s.modo === "entrega" ? "entrega" : "retirada");
        setCep(formatarCep(s.cep ?? ""));
        setNumero(s.numero ?? "");
        setLogradouro(s.logradouro ?? "");
        setBairro(s.bairro ?? "");
        setComplemento(s.complemento ?? "");
        setReferencia(s.referencia ?? "");
        /* eslint-enable react-hooks/set-state-in-effect */
      }
    } catch {
      // sem localStorage: começa em retirada
    }
    setRestaurado(true);
  }, [guardado]);
  useEffect(() => {
    if (!restaurado) return;
    try {
      window.localStorage.setItem(guardado, JSON.stringify({ modo, cep, numero, logradouro, bairro, complemento, referencia }));
    } catch {
      // idem
    }
  }, [restaurado, guardado, modo, cep, numero, logradouro, bairro, complemento, referencia]);

  const cepLimpo = cep.replace(/\D/g, "");
  const incompleto = cepLimpo.length !== 8 || !numero.trim();
  const chave = `${versao}|${cepLimpo}|${numero.trim()}|${logradouro.trim()}|${bairro.trim()}`;
  const cotacao: Cotacao =
    modo === "entrega" && cepLimpo.length === 8 && cepInexistente === cepLimpo
      ? { estado: "erro", mensagem: "CEP não encontrado. Confira os números." }
      : modo !== "entrega" || incompleto
        ? { estado: "vazio" }
        : resposta?.chave === chave
          ? resposta.cot
          : { estado: "carregando" };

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

  function novoEndereco() {
    setCep("");
    setNumero("");
    setLogradouro("");
    setBairro("");
    setComplemento("");
    setReferencia("");
    document.getElementById("ent-cep")?.focus();
  }

  // CEP completo: preenche rua e bairro (ViaCEP; só o CEP sai do aparelho). O cliente pode corrigir.
  useEffect(() => {
    if (modo !== "entrega" || cepLimpo.length !== 8) return;
    let cancelado = false;
    fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`)
      .then((r) => r.json())
      .then((j) => {
        if (cancelado) return;
        if (j.erro) {
          setCepInexistente(cepLimpo);
          return;
        }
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
                nomeFaixa: j.nome_faixa ?? null,
                tempoEstimadoMin: j.tempo_estimado_min ?? null,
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
      motivo: abaixoDoMinimo
        ? `Pedido mínimo: ${formatMoney(minimo)}`
        : cotacao.estado === "erro"
          ? "Veja o aviso sobre a entrega"
          : undefined,
      payload: { cep: cepLimpo, numero: numero.trim(), logradouro: logradouro.trim(), bairro: bairro.trim(), complemento: complemento.trim(), referencia: referencia.trim() },
    });
    // onChange vem do pai e muda a cada render; só reage ao que o cliente mexe
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo, cotacaoOk, taxaCot, kmCot, abaixoDoMinimo, minimo, cotacao.estado, cepLimpo, numero, logradouro, bairro, complemento, referencia]);

  const rotulo = "mb-1.5 block text-[0.85rem] font-bold text-dark";
  const opcao = (ativo: boolean) =>
    cn("flex min-h-14 w-full items-center gap-3 rounded-mv border bg-card px-3.5 py-2.5 text-left", ativo ? "border-acao ring-1 ring-acao" : "border-line");
  const bolinha = (ativo: boolean) => (
    <span aria-hidden className={cn("h-5 w-5 flex-none rounded-full border bg-card", ativo ? "border-[6px] border-acao" : "border-campo")} />
  );
  const salvoEscolhido = salvos?.find((e) => formatarCep(e.cep) === cep && e.numero === numero && e.logradouro === logradouro)?.id;

  return (
    <div className={cn(cartao, "p-4", className)}>
      <h2 className="mb-3 font-display text-[1.1rem]">Entrega ou retirada</h2>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Como receber o pedido">
        {(
          [
            { id: "retirada", titulo: "Retirada" },
            { id: "entrega", titulo: "Entrega" },
          ] as const
        ).map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={modo === o.id} onClick={() => setModo(o.id)} className={opcao(modo === o.id)}>
            {bolinha(modo === o.id)}
            <span className="text-[0.95rem] font-extrabold">{o.titulo}</span>
          </button>
        ))}
      </div>

      {modo === "retirada" && retirada && <p className="mt-3 text-[0.85rem] text-ink-soft">{retirada}</p>}

      {modo === "entrega" && (
        <div className="mv-cascata mt-4 flex flex-col gap-3">
          {salvos && salvos.length > 0 && (
            <div role="radiogroup" aria-label="Seus endereços" className="flex flex-col gap-2">
              {salvos.map((e) => (
                <button key={e.id} type="button" role="radio" aria-checked={salvoEscolhido === e.id} onClick={() => usarSalvo(e)} className={opcao(salvoEscolhido === e.id)}>
                  {bolinha(salvoEscolhido === e.id)}
                  <span className="text-[0.85rem]">
                    {e.logradouro}, {e.numero}
                    {e.complemento ? ` · ${e.complemento}` : ""} · {e.bairro}
                  </span>
                </button>
              ))}
              <button type="button" role="radio" aria-checked={!salvoEscolhido} onClick={novoEndereco} className={opcao(!salvoEscolhido)}>
                {bolinha(!salvoEscolhido)}
                <span className="text-[0.85rem] font-bold">Novo endereço</span>
              </button>
            </div>
          )}
          <div className="max-w-44">
            <label htmlFor="ent-cep" className={rotulo}>CEP</label>
            <input
              id="ent-cep"
              inputMode="numeric"
              autoComplete="postal-code"
              placeholder="00000-000"
              value={cep}
              onChange={(e) => {
                const v = formatarCep(e.target.value);
                setCep(v);
                // outro CEP: rua e bairro do anterior não valem mais
                if (v !== cep) {
                  setLogradouro("");
                  setBairro("");
                }
                if (v.length === 9 && !numero) document.getElementById("ent-numero")?.focus();
              }}
              className={campoTexto}
            />
          </div>
          <div>
            <label htmlFor="ent-rua" className={rotulo}>Rua / Avenida</label>
            <input id="ent-rua" autoComplete="address-line1" value={logradouro} onChange={(e) => setLogradouro(e.target.value)} className={campoTexto} />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] gap-3">
            <div>
              <label htmlFor="ent-numero" className={rotulo}>Número</label>
              <input id="ent-numero" placeholder="123" value={numero} onChange={(e) => setNumero(e.target.value)} className={campoTexto} />
            </div>
            <div>
              <label htmlFor="ent-comp" className={rotulo}>Complemento</label>
              <input id="ent-comp" autoComplete="address-line2" placeholder="Apto, bloco" value={complemento} onChange={(e) => setComplemento(e.target.value)} className={campoTexto} />
            </div>
          </div>
          <div>
            <label htmlFor="ent-bairro" className={rotulo}>Bairro</label>
            <input id="ent-bairro" autoComplete="address-level3" value={bairro} onChange={(e) => setBairro(e.target.value)} className={campoTexto} />
          </div>
          <div>
            <label htmlFor="ent-ref" className={rotulo}>Ponto de referência (opcional)</label>
            <input id="ent-ref" placeholder="Ex.: portão azul" value={referencia} onChange={(e) => setReferencia(e.target.value)} className={campoTexto} />
          </div>

          <div aria-live="polite" className="text-[0.85rem]">
            {cotacao.estado === "carregando" && <p className="text-ink-soft">Calculando a entrega...</p>}
            {cotacao.estado === "erro" && <p className="font-bold text-sit-erro">{cotacao.mensagem}</p>}
            {cotacao.estado === "ok" && (
              <div className="rounded-mv bg-sit-pronto-suave px-3.5 py-3">
                <p className="font-extrabold text-dark">
                  Entrega: {cotacao.taxa > 0 ? formatMoney(cotacao.taxa) : "grátis"} · {cotacao.km.toFixed(1).replace(".", ",")} km
                  {cotacao.nomeFaixa ? ` · ${cotacao.nomeFaixa}` : ""}
                </p>
                <p className="text-ink-soft">
                  {cotacao.logradouro}
                  {cotacao.bairro ? `, ${cotacao.bairro}` : ""} · {cotacao.cidade}/{cotacao.uf}
                </p>
                {cotacao.tempoEstimadoMin ? (
                  <p className="text-ink-soft">+ cerca de {cotacao.tempoEstimadoMin} min de entrega</p>
                ) : (
                  acrescimoMin > 0 && <p className="text-ink-soft">+ cerca de {acrescimoMin} min de entrega</p>
                )}
                {cotacao.aproximado && (
                  <p className="mt-1 text-[0.8rem] text-ink-soft">Não achamos a rua exata no mapa: o valor é uma estimativa pelo CEP.</p>
                )}
              </div>
            )}
            {abaixoDoMinimo && (
              <p className="mt-2 font-bold text-sit-erro">O pedido mínimo para entrega é {formatMoney(minimo)} (sem a taxa). Adicione mais itens.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

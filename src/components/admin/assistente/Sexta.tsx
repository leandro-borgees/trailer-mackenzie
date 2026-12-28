"use client";

// O assistente puxando assunto: um botão com contador no topo; o cartão só abre quando tocado,
// pra nunca cobrir conteúdo. Some nas telas de operação. Nada é executado aqui.
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CircleAlert, Sparkles, Volume2, VolumeX, X } from "lucide-react";
import { EVENTO_ABRIR_ASSISTENTE, useGestao } from "@/components/admin/mesaviva/gestao-context";
import { formatMoney } from "@/lib/format";
import type { Aviso } from "@/lib/assistente/avisos";

interface Resposta {
  avisos: Aviso[];
  pedidosHoje: number;
  faturamentoHoje: number;
}

const INTERVALO = 3 * 60_000;
// a casca remonta a cada tela: a última leitura fica fora do componente
const cache = new Map<string, { em: number; dados: Resposta | null }>();
// última frase lida em voz alta: não repete a cada tela
let falado = "";

const ler = <T,>(chave: string, reserva: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(chave) ?? "null") as T) ?? reserva;
  } catch {
    return reserva;
  }
};
const gravar = (chave: string, valor: unknown) => {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
  } catch {}
};

function saudacao() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

export function Sexta({ lojaSlug }: { lojaSlug: string }) {
  const comConversa = useGestao()?.temAssistente;
  const emOperacao = /\/gestao\/(caixa|pedidos|producao|entregas)(\/|$)/.test(usePathname() ?? "");
  const [aberto, setAberto] = useState(false);
  const [dados, setDados] = useState<Resposta | null>(() => cache.get(lojaSlug)?.dados ?? null);
  const [adiados, setAdiados] = useState<Record<string, number>>({});
  const [voz, setVoz] = useState(false);
  const [desligado, setDesligado] = useState(false);
  const [resumo, setResumo] = useState(false);
  const [agora, setAgora] = useState(0);
  const chave = (nome: string) => `mv-sexta:${lojaSlug}:${nome}`;

  const buscar = useCallback(async () => {
    // voltar várias vezes para a aba não dispara várias leituras
    if (emOperacao || document.hidden) return;
    if (Date.now() - (cache.get(lojaSlug)?.em ?? 0) < 60_000) {
      // leitura recente (talvez pedida pela tela anterior): só mostra
      const guardados = cache.get(lojaSlug)?.dados;
      if (guardados) setDados(guardados);
      else setTimeout(() => setDados(cache.get(lojaSlug)?.dados ?? null), 2000);
      return;
    }
    cache.set(lojaSlug, { em: Date.now(), dados: cache.get(lojaSlug)?.dados ?? null });
    try {
      const r = await fetch(`/api/avisos?loja=${encodeURIComponent(lojaSlug)}`, { cache: "no-store" });
      if (!r.ok) return;
      const novos = (await r.json()) as Resposta;
      cache.set(lojaSlug, { em: Date.now(), dados: novos });
      setDados(novos);
      setAgora(Date.now());
    } catch {}
  }, [lojaSlug, emOperacao]);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- preferências do aparelho, lidas após hidratar */
    setAdiados(ler(`mv-sexta:${lojaSlug}:adiados`, {}));
    setVoz(ler(`mv-sexta:${lojaSlug}:voz`, false));
    setDesligado(ler(`mv-sexta:${lojaSlug}:off`, false));
    // o resumo do dia aparece uma vez por dia em cada aparelho
    const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    setResumo(ler(`mv-sexta:${lojaSlug}:dia`, "") !== hoje);
    setAgora(Date.now());
    /* eslint-enable react-hooks/set-state-in-effect */
    const primeira = setTimeout(buscar, 1500);
    const relogio = setInterval(buscar, INTERVALO);
    document.addEventListener("visibilitychange", buscar);
    return () => {
      clearTimeout(primeira);
      clearInterval(relogio);
      document.removeEventListener("visibilitychange", buscar);
    };
  }, [buscar, lojaSlug]);

  const pendentes = dados?.avisos.filter((a) => a.chaves.some((c) => (adiados[c] ?? 0) < agora)) ?? [];
  const aviso = pendentes[0];
  const mostrar = !desligado && !!dados && (!!aviso || resumo);
  const frase = !dados
    ? ""
    : resumo
      ? `${saudacao()}! ${dados.pedidosHoje === 0 ? "Ainda não entrou pedido hoje." : `Hoje já são ${dados.pedidosHoje} ${dados.pedidosHoje === 1 ? "pedido" : "pedidos"}, ${formatMoney(dados.faturamentoHoje)}.`}${aviso ? ` ${aviso.texto}` : " Está tudo em ordem."}`
      : (aviso?.texto ?? "");

  useEffect(() => {
    if (emOperacao || !voz || !mostrar || !frase || falado === frase || !("speechSynthesis" in window)) return;
    falado = frase;
    const fala = new SpeechSynthesisUtterance(frase);
    fala.lang = "pt-BR";
    speechSynthesis.cancel();
    speechSynthesis.speak(fala);
  }, [emOperacao, voz, mostrar, frase]);

  const visto = () => {
    setResumo(false);
    gravar(chave("dia"), new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }));
  };
  const adiar = (horas: number) => {
    visto();
    if (!aviso) return;
    const novo = { ...Object.fromEntries(Object.entries(adiados).filter(([, ate]) => ate > Date.now())), ...Object.fromEntries(aviso.chaves.map((c) => [c, Date.now() + horas * 3_600_000])) };
    setAdiados(novo);
    setAgora(Date.now());
    gravar(chave("adiados"), novo);
  };
  const ligar = (v: boolean) => {
    setDesligado(!v);
    gravar(chave("off"), !v);
  };

  if (emOperacao) return null;
  if (desligado)
    return (
      <button type="button" onClick={() => ligar(true)} aria-label="Ligar os avisos do assistente" title="Ligar os avisos" className="grid size-11 place-items-center rounded-lg text-admin-muted-foreground opacity-60 hover:bg-admin-muted">
        <CircleAlert className="size-5" />
      </button>
    );
  if (!mostrar) return null;
  const quantos = pendentes.length;

  const falar = () => {
    const novo = !voz;
    setVoz(novo);
    gravar(chave("voz"), novo);
    falado = "";
    if (!novo) speechSynthesis.cancel();
  };

  return (
    <>
    <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} aria-label={quantos === 1 ? "1 aviso" : `${quantos} avisos`} title="Avisos" className="relative grid size-11 place-items-center rounded-lg hover:bg-admin-muted">
      <CircleAlert className="size-5" />
      {quantos > 0 && <span className="absolute right-0.5 top-0.5 min-w-5 rounded-full bg-mostarda px-1 text-center text-xs font-bold leading-5 text-titulo">{quantos}</span>}
    </button>
    {aberto && (
    <aside role="status" aria-label="Aviso do assistente" className="fixed inset-x-3 top-16 z-40 max-h-[75dvh] overflow-y-auto rounded-2xl border border-admin-border bg-admin-card p-4 text-admin-foreground shadow-xl md:left-auto md:right-4 md:w-[360px]">
      <div className="flex items-center gap-2">
        <Sparkles className="size-5 text-admin-primary" />
        <p className="flex-1 text-sm font-extrabold">Assistente</p>
        <button type="button" onClick={falar} aria-pressed={voz} aria-label={voz ? "Desligar a voz" : "Ler os avisos em voz alta"} className="grid size-11 place-items-center rounded-lg hover:bg-admin-muted">
          {voz ? <Volume2 className="size-[18px]" /> : <VolumeX className="size-[18px]" />}
        </button>
        <button type="button" onClick={() => { adiar(12); setAberto(false); }} aria-label="Dispensar este aviso" className="grid size-11 place-items-center rounded-lg hover:bg-admin-muted">
          <X className="size-5" />
        </button>
      </div>
      <p className="mt-1 text-sm">{frase}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {aviso?.acao && (
          <Link href={aviso.acao.href} onClick={() => adiar(1)} className="flex h-11 items-center rounded-lg bg-admin-primary px-4 font-(family-name:--font-marca) text-sm font-semibold text-admin-primary-foreground no-underline">
            {aviso.acao.rotulo}
          </Link>
        )}
        <button type="button" onClick={() => adiar(4)} className="h-11 rounded-lg border border-admin-border px-3 font-(family-name:--font-marca) text-sm font-semibold">
          {aviso ? "Depois" : "Ok"}
        </button>
        {comConversa && (
          <button type="button" onClick={() => { visto(); window.dispatchEvent(new Event(EVENTO_ABRIR_ASSISTENTE)); }} className="h-11 rounded-lg px-3 font-(family-name:--font-marca) text-sm font-semibold hover:bg-admin-muted">
            Conversar
          </button>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3">
        <Link href={`/l/${lojaSlug}/gestao/avisos`} onClick={() => setAberto(false)} className="flex min-h-11 items-center text-sm font-extrabold text-acao">
          Ver todos os avisos
        </Link>
        <button type="button" onClick={() => ligar(false)} className="min-h-11 text-xs font-semibold text-admin-muted-foreground underline">
          Parar de avisar neste aparelho
        </button>
      </div>
    </aside>
    )}
    </>
  );
}

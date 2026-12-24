"use client";

// O assistente puxando assunto: um cartão por vez, com o que merece atenção agora.
// Nada é executado aqui; o botão só leva à tela certa.
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Sparkles, Volume2, VolumeX, X } from "lucide-react";
import { EVENTO_ABRIR_ASSISTENTE, useGestao } from "@/components/admin/mesaviva/gestao-context";
import { formatMoney } from "@/lib/format";
import type { Aviso } from "@/lib/assistente/avisos";

interface Resposta {
  avisos: Aviso[];
  pedidosHoje: number;
  faturamentoHoje: number;
}

const INTERVALO = 3 * 60_000;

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
  // no Caixa o cartão cobriria o botão de registrar a venda
  const noCaixa = usePathname()?.endsWith("/caixa");
  const [dados, setDados] = useState<Resposta | null>(null);
  const [adiados, setAdiados] = useState<Record<string, number>>({});
  const [voz, setVoz] = useState(false);
  const [desligado, setDesligado] = useState(false);
  const [resumo, setResumo] = useState(false);
  const [agora, setAgora] = useState(0);
  const falado = useRef("");
  const chave = (nome: string) => `mv-sexta:${lojaSlug}:${nome}`;

  const ultima = useRef(0);
  const buscar = useCallback(async () => {
    // voltar várias vezes para a aba não dispara várias leituras
    if (document.hidden || Date.now() - ultima.current < 60_000) return;
    ultima.current = Date.now();
    try {
      const r = await fetch(`/api/avisos?loja=${encodeURIComponent(lojaSlug)}`, { cache: "no-store" });
      if (!r.ok) return;
      setDados(await r.json());
      setAgora(Date.now());
    } catch {}
  }, [lojaSlug]);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- preferências do aparelho, lidas após hidratar */
    setAdiados(ler(`mv-sexta:${lojaSlug}:adiados`, {}));
    setVoz(ler(`mv-sexta:${lojaSlug}:voz`, false));
    setDesligado(ler(`mv-sexta:${lojaSlug}:off`, false));
    // o resumo do dia aparece uma vez por dia em cada aparelho
    const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    setResumo(ler(`mv-sexta:${lojaSlug}:dia`, "") !== hoje);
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

  const aviso = dados?.avisos.find((a) => a.chaves.some((c) => (adiados[c] ?? 0) < agora));
  const mostrar = !desligado && !!dados && (!!aviso || resumo);
  const frase = !dados
    ? ""
    : resumo
      ? `${saudacao()}! ${dados.pedidosHoje === 0 ? "Ainda não entrou pedido hoje." : `Hoje já são ${dados.pedidosHoje} ${dados.pedidosHoje === 1 ? "pedido" : "pedidos"}, ${formatMoney(dados.faturamentoHoje)}.`}${aviso ? ` ${aviso.texto}` : " Está tudo em ordem."}`
      : (aviso?.texto ?? "");

  useEffect(() => {
    if (!voz || !mostrar || !frase || falado.current === frase || !("speechSynthesis" in window)) return;
    falado.current = frase;
    const fala = new SpeechSynthesisUtterance(frase);
    fala.lang = "pt-BR";
    speechSynthesis.cancel();
    speechSynthesis.speak(fala);
  }, [voz, mostrar, frase]);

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

  if (desligado)
    return (
      <button type="button" onClick={() => ligar(true)} aria-label="Ligar os avisos do assistente" className="admin-theme fixed right-3 top-16 z-30 grid size-11 min-h-0! place-items-center rounded-full border border-admin-border bg-admin-card text-admin-muted-foreground shadow-md">
        <Sparkles className="size-5" />
      </button>
    );
  if (!mostrar || noCaixa) return null;

  const falar = () => {
    const novo = !voz;
    setVoz(novo);
    gravar(chave("voz"), novo);
    falado.current = "";
    if (!novo) speechSynthesis.cancel();
  };

  return (
    <aside role="status" aria-label="Aviso do assistente" className="admin-theme fixed inset-x-3 top-16 z-30 h-fit min-h-0! rounded-2xl border border-admin-border bg-admin-card p-4 text-admin-foreground shadow-xl md:bottom-24 md:left-auto md:right-4 md:top-auto md:w-[360px]">
      <div className="flex items-center gap-2">
        <Sparkles className="size-5 text-admin-primary" />
        <p className="flex-1 text-sm font-extrabold">Assistente</p>
        <button type="button" onClick={falar} aria-pressed={voz} aria-label={voz ? "Desligar a voz" : "Ler os avisos em voz alta"} className="grid size-11 place-items-center rounded-lg hover:bg-admin-muted">
          {voz ? <Volume2 className="size-[18px]" /> : <VolumeX className="size-[18px]" />}
        </button>
        <button type="button" onClick={() => adiar(12)} aria-label="Dispensar este aviso" className="grid size-11 place-items-center rounded-lg hover:bg-admin-muted">
          <X className="size-5" />
        </button>
      </div>
      <p className="mt-1 text-sm">{frase}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {aviso?.acao && (
          <Link href={aviso.acao.href} onClick={() => adiar(1)} className="flex h-11 items-center rounded-lg bg-admin-primary px-4 text-sm font-extrabold text-admin-primary-foreground no-underline">
            {aviso.acao.rotulo}
          </Link>
        )}
        <button type="button" onClick={() => adiar(4)} className="h-11 rounded-lg border border-admin-border px-3 text-sm font-bold">
          {aviso ? "Depois" : "Ok"}
        </button>
        {comConversa && (
          <button type="button" onClick={() => { visto(); window.dispatchEvent(new Event(EVENTO_ABRIR_ASSISTENTE)); }} className="h-11 rounded-lg px-3 text-sm font-bold hover:bg-admin-muted">
            Conversar
          </button>
        )}
      </div>
      <button type="button" onClick={() => ligar(false)} className="mt-2 min-h-11 text-xs font-semibold text-admin-muted-foreground underline">
        Parar de avisar neste aparelho
      </button>
    </aside>
  );
}

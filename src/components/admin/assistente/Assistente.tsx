"use client";

// Chat do Assistente de IA da Gestão (texto + áudio). "Feito" e os cartões de Confirmar vêm
// prontos do servidor; o texto do modelo é só conversa.
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Loader2, Mic, Send, Sparkles, Square, Trash2, X } from "lucide-react";
import { cn } from "@/lib/cn";

interface Cartao {
  token: string;
  titulo: string;
  linhas: string[];
  estado: "pendente" | "gravando" | "feito" | "cancelado" | "erro";
  detalhe?: string;
}

interface Item {
  de: "lojista" | "assistente";
  texto: string;
  audio?: boolean;
  feitos?: string[];
  cartoes?: Cartao[];
}

const MAX_GRAVACAO_MS = 120_000;

/** O que o modelo precisa lembrar de cada fala antiga, incluindo o que houve com os cartões. */
function paraHistorico(item: Item) {
  const notas = [
    ...(item.feitos ?? []).map((f) => `[feito: ${f}]`),
    ...(item.cartoes ?? []).map((c) => {
      const situacao = { pendente: "esperando Confirmar", gravando: "esperando Confirmar", feito: "confirmado e gravado", cancelado: "cancelado pelo lojista", erro: "não gravou" }[c.estado];
      return `[cartão "${c.titulo}" (${c.linhas.join("; ")}): ${situacao}]`;
    }),
  ];
  return { de: item.de, texto: [item.texto, ...notas].join("\n") };
}

export function Assistente({ lojaSlug, comAudio, acimaDoAviso }: { lojaSlug: string; comAudio: boolean; acimaDoAviso: boolean }) {
  const [aberto, setAberto] = useState(false);
  const [itens, setItens] = useState<Item[]>([]);
  const [rascunho, setRascunho] = useState("");
  const [ocupado, setOcupado] = useState<null | "pensando" | "ouvindo">(null);
  const [gravando, setGravando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const gravador = useRef<MediaRecorder | null>(null);
  const descartar = useRef(false);
  const mudou = useRef(false);
  const fim = useRef<HTMLDivElement>(null);
  const chave = `assistente:${lojaSlug}`;

  // a conversa sobrevive ao recarregamento que atualiza o painel depois de uma mudança
  useEffect(() => {
    try {
      const salvo = sessionStorage.getItem(chave);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- leitura única do sessionStorage após hidratar
      if (salvo) setItens(JSON.parse(salvo) as Item[]);
    } catch {}
  }, [chave]);
  useEffect(() => {
    try {
      if (itens.length > 0) sessionStorage.setItem(chave, JSON.stringify(itens.slice(-40)));
      else sessionStorage.removeItem(chave);
    } catch {}
  }, [itens, chave]);
  useEffect(() => {
    fim.current?.scrollIntoView({ block: "end" });
  }, [itens, ocupado, aberto]);

  // com o chat aberto, o botão flutuante do iFood ficaria em cima do "enviar"
  useEffect(() => {
    if (!aberto) return;
    document.body.dataset.assistente = "aberto";
    return () => {
      delete document.body.dataset.assistente;
    };
  }, [aberto]);

  const fechar = () => {
    if (gravador.current?.state === "recording") {
      descartar.current = true;
      gravador.current.stop();
    }
    setAberto(false);
    // as telas do painel guardam estado próprio: recarregar é o jeito de mostrarem o dado novo
    if (mudou.current) window.location.reload();
  };

  const enviar = useCallback(
    async (texto: string, audio = false) => {
      const novos: Item[] = [...itens, { de: "lojista", texto, audio }];
      setItens(novos);
      setAviso(null);
      setOcupado("pensando");
      try {
        const r = await fetch("/api/assistente", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug: lojaSlug, mensagens: novos.slice(-20).map(paraHistorico) }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error ?? "Não consegui responder agora.");
        const feitos = (d.feitos ?? []) as string[];
        if (feitos.length > 0) mudou.current = true;
        setItens((atual) => [
          ...atual,
          { de: "assistente", texto: d.texto, feitos, cartoes: (d.propostas ?? []).map((p: Omit<Cartao, "estado">) => ({ ...p, estado: "pendente" as const })) },
        ]);
      } catch (e) {
        setAviso(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Sem conexão. Confira no painel se algo mudou e tente de novo.");
      } finally {
        setOcupado(null);
      }
    },
    [itens, lojaSlug],
  );

  const enviarRef = useRef(enviar);
  useEffect(() => {
    enviarRef.current = enviar;
  }, [enviar]);

  const atualizarCartao = (token: string, patch: Partial<Cartao>) =>
    setItens((atual) => atual.map((i) => (i.cartoes ? { ...i, cartoes: i.cartoes.map((c) => (c.token === token ? { ...c, ...patch } : c)) } : i)));

  const confirmar = async (token: string) => {
    atualizarCartao(token, { estado: "gravando" });
    try {
      const r = await fetch("/api/assistente/confirmar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: lojaSlug, token }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Não consegui gravar.");
      mudou.current = true;
      atualizarCartao(token, { estado: "feito", detalhe: d.feito });
    } catch (e) {
      atualizarCartao(token, { estado: "erro", detalhe: e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Sem conexão. Confira no painel se gravou." });
    }
  };

  const gravar = async () => {
    setAviso(null);
    if (gravador.current?.state === "recording") {
      gravador.current.stop();
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setAviso("Não consegui usar o microfone. Libere o microfone pra este site nas permissões do navegador.");
      return;
    }
    const tipo = ["audio/webm", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
    const mr = new MediaRecorder(stream, tipo ? { mimeType: tipo } : undefined);
    const partes: Blob[] = [];
    const limite = setTimeout(() => mr.state === "recording" && mr.stop(), MAX_GRAVACAO_MS);
    descartar.current = false;
    mr.ondataavailable = (e) => partes.push(e.data);
    mr.onstop = async () => {
      clearTimeout(limite);
      stream.getTracks().forEach((t) => t.stop());
      setGravando(false);
      if (descartar.current) return;
      setOcupado("ouvindo");
      try {
        const form = new FormData();
        form.append("slug", lojaSlug);
        form.append("audio", new File(partes, "audio", { type: mr.mimeType }));
        const r = await fetch("/api/assistente/transcrever", { method: "POST", body: form });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error ?? "Não consegui ouvir o áudio.");
        await enviarRef.current(d.texto as string, true);
      } catch (e) {
        setAviso(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Sem conexão. Tente de novo.");
        setOcupado(null);
      }
    };
    gravador.current = mr;
    mr.start();
    setGravando(true);
  };

  const submeter = () => {
    const texto = rascunho.trim();
    if (!texto || ocupado || gravando) return;
    setRascunho("");
    void enviar(texto);
  };

  if (!aberto) {
    return (
      // `admin-theme` dá altura de página inteira: fica num invólucro sem caixa, só pelas variáveis
      <div className="admin-theme contents">
        <button
          type="button"
          onClick={() => setAberto(true)}
          className={cn(
            "fixed right-4 z-40 flex h-12 items-center gap-2 rounded-full bg-admin-primary px-4 text-sm font-extrabold text-admin-primary-foreground shadow-lg md:right-24",
            acimaDoAviso ? "bottom-48 md:bottom-24" : "bottom-36 md:bottom-6",
          )}
        >
          <Sparkles className="size-[18px]" />
          Assistente
        </button>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-label="Assistente"
      className="admin-theme fixed inset-0 z-50 flex h-dvh !min-h-0 flex-col bg-admin-background text-admin-foreground md:left-auto md:w-[400px] md:border-l md:border-admin-border md:shadow-2xl"
    >
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-admin-border px-4">
        <Sparkles className="size-5 text-admin-primary" />
        <h2 className="flex-1 text-base font-extrabold">Assistente</h2>
        {itens.length > 0 && !ocupado && (
          <button type="button" onClick={() => setItens([])} aria-label="Apagar conversa" className="grid size-10 place-items-center rounded-lg hover:bg-admin-muted">
            <Trash2 className="size-[18px]" />
          </button>
        )}
        <button type="button" onClick={fechar} aria-label="Fechar assistente" className="grid size-10 place-items-center rounded-lg hover:bg-admin-muted">
          <X className="size-5" />
        </button>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {itens.length === 0 && (
          <div className="space-y-2 pt-6 text-center text-sm text-admin-muted-foreground">
            <p className="font-bold text-admin-foreground">O que você quer mudar na loja?</p>
            <p>“Pausa a coxinha”</p>
            <p>“Sobe o X-bacon pra 28”</p>
            <p>“Fecha a loja”</p>
            <p>“Na sexta a gente abre até meia-noite”</p>
          </div>
        )}
        {itens.map((item, i) =>
          item.de === "lojista" ? (
            <div key={i} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-admin-primary px-3.5 py-2 text-sm text-admin-primary-foreground">
              {item.audio && <span className="mb-0.5 flex items-center gap-1 text-[11px] font-bold opacity-80"><Mic className="size-3" /> Você disse</span>}
              <span className="whitespace-pre-wrap break-words">{item.texto}</span>
            </div>
          ) : (
            <div key={i} className="max-w-[92%] space-y-2">
              <div className="w-fit whitespace-pre-wrap break-words rounded-2xl rounded-bl-md bg-admin-muted px-3.5 py-2 text-sm">{item.texto}</div>
              {item.feitos?.map((f, j) => (
                <div key={j} className="flex items-start gap-2 rounded-xl bg-admin-success-soft px-3 py-2 text-sm font-semibold">
                  <Check className="mt-0.5 size-4 shrink-0 text-admin-success" />
                  <span>{f}</span>
                </div>
              ))}
              {item.cartoes?.map((c) => (
                <div key={c.token} className={cn("rounded-xl border border-admin-border p-3 text-sm", c.estado === "cancelado" && "opacity-60")}>
                  <p className="font-extrabold">{c.titulo}</p>
                  <ul className="mt-1 space-y-0.5 break-words">
                    {c.linhas.map((l, j) => (
                      <li key={j}>{l}</li>
                    ))}
                  </ul>
                  {(c.estado === "pendente" || c.estado === "gravando") && (
                    <div className="mt-3 flex gap-2">
                      <button type="button" disabled={c.estado === "gravando"} onClick={() => confirmar(c.token)} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-admin-primary font-extrabold text-admin-primary-foreground disabled:opacity-60">
                        {c.estado === "gravando" && <Loader2 className="size-4 animate-spin" />}
                        Confirmar
                      </button>
                      <button type="button" disabled={c.estado === "gravando"} onClick={() => atualizarCartao(c.token, { estado: "cancelado" })} className="h-11 flex-1 rounded-lg border border-admin-border font-bold disabled:opacity-60">
                        Cancelar
                      </button>
                    </div>
                  )}
                  {c.estado === "feito" && <p className="mt-2 flex items-start gap-1.5 font-semibold text-admin-success"><Check className="mt-0.5 size-4 shrink-0" /> {c.detalhe}</p>}
                  {c.estado === "cancelado" && <p className="mt-2 text-admin-muted-foreground">Cancelado. Nada mudou.</p>}
                  {c.estado === "erro" && <p className="mt-2 font-semibold text-admin-primary">{c.detalhe}</p>}
                </div>
              ))}
            </div>
          ),
        )}
        {ocupado && (
          <p className="flex items-center gap-2 text-sm text-admin-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            {ocupado === "ouvindo" ? "Ouvindo o áudio…" : "Um instante…"}
          </p>
        )}
        {aviso && <p role="alert" className="text-sm font-semibold text-admin-primary">{aviso}</p>}
        <div ref={fim} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submeter();
        }}
        className="flex shrink-0 items-center gap-2 border-t border-admin-border p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
      >
        {gravando ? (
          <p className="flex h-11 flex-1 items-center gap-2 px-2 text-sm font-bold">
            <span className="size-2.5 animate-pulse rounded-full bg-admin-primary" /> Gravando… toque pra enviar
          </p>
        ) : (
          <input
            value={rascunho}
            onChange={(e) => setRascunho(e.target.value)}
            placeholder="Escreva aqui…"
            aria-label="Mensagem pro assistente"
            className="h-11 min-w-0 flex-1 rounded-xl border border-admin-border bg-transparent px-3 text-base outline-none focus:border-admin-primary"
          />
        )}
        {gravando ? (
          <button type="button" onClick={gravar} aria-label="Enviar áudio" className="grid size-11 shrink-0 place-items-center rounded-xl bg-admin-primary text-admin-primary-foreground">
            <Square className="size-[18px]" />
          </button>
        ) : comAudio && !rascunho.trim() ? (
          <button type="button" onClick={gravar} disabled={!!ocupado} aria-label="Gravar áudio" className="grid size-11 shrink-0 place-items-center rounded-xl bg-admin-primary text-admin-primary-foreground disabled:opacity-50">
            <Mic className="size-5" />
          </button>
        ) : (
          <button type="submit" disabled={!!ocupado || !rascunho.trim()} aria-label="Enviar" className="grid size-11 shrink-0 place-items-center rounded-xl bg-admin-primary text-admin-primary-foreground disabled:opacity-50">
            <Send className="size-[18px]" />
          </button>
        )}
      </form>
    </div>
  );
}

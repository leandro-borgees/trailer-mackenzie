"use client";

import { useCallback, useEffect, useState } from "react";
import { Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";

interface Conversa {
  id: string;
  telefone: string;
  nome_contato: string | null;
  estado: "bot" | "humano";
  motivo_humano: string | null;
}
interface Msg {
  id: string;
  direcao: "entrada" | "saida";
  tipo: string;
  texto: string | null;
}

export function Atendimento({ lojaId }: { lojaId: string }) {
  const [conversas, setConversas] = useState<Conversa[]>([]);
  const [aberta, setAberta] = useState<string | null>(null);
  const [mensagens, setMensagens] = useState<Msg[]>([]);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const atualizar = useCallback(async () => {
    const base = `/api/whatsapp/atendimento?lojaId=${lojaId}`;
    const r = await fetch(base).catch(() => null);
    if (!r?.ok) return setErro("Atendimento indisponível no momento.");
    setConversas((await r.json()).conversas);
    if (!aberta) return;
    const m = await fetch(`${base}&conversaId=${aberta}`).catch(() => null);
    if (m?.ok) setMensagens((await m.json()).mensagens);
  }, [lojaId, aberta]);

  useEffect(() => {
    const primeira = setTimeout(atualizar, 0);
    const t = setInterval(atualizar, 10_000);
    return () => {
      clearTimeout(primeira);
      clearInterval(t);
    };
  }, [atualizar]);

  async function agir(acao: "assumir" | "devolver" | "responder") {
    setErro(null);
    setOcupado(true);
    const r = await fetch("/api/whatsapp/atendimento", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lojaId, conversaId: aberta, acao, texto }),
    }).catch(() => null);
    setOcupado(false);
    if (!r?.ok) setErro(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? "Não deu certo. Tente de novo.");
    else if (acao === "responder") setTexto("");
    await atualizar();
  }

  const conversa = conversas.find((c) => c.id === aberta);

  return (
    <Panel>
      <PanelHeader eyebrow="Conversas" title="Atendimento humano" description="Assuma para responder; devolva para o robô voltar" />
      <div className="space-y-4 p-5">
        {erro && <p role="alert" className="text-sm font-semibold text-admin-destructive">{erro}</p>}
        {!conversas.length && <p className="text-sm text-admin-muted-foreground">Nenhuma conversa ainda.</p>}
        <ul className="max-h-64 divide-y divide-admin-input overflow-y-auto">
          {conversas.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => (setMensagens([]), setAberta(c.id))} className={`flex w-full justify-between gap-3 px-2 py-2.5 text-left text-sm ${aberta === c.id ? "bg-admin-muted" : ""}`}>
                <span className="min-w-0 truncate">
                  <span className="font-bold">{c.nome_contato ?? c.telefone}</span> <span className="text-admin-muted-foreground">{c.telefone}</span>
                </span>
                <span className={c.estado === "humano" ? "font-bold text-admin-destructive" : "text-admin-muted-foreground"}>{c.estado === "humano" ? "Com a loja" : "Robô"}</span>
              </button>
            </li>
          ))}
        </ul>
        {conversa && (
          <div className="space-y-3">
            {conversa.estado === "humano" && conversa.motivo_humano && <p className="text-xs text-admin-muted-foreground">{conversa.motivo_humano}</p>}
            <div className="max-h-80 space-y-2 overflow-y-auto rounded-xl bg-admin-muted/60 p-3">
              {mensagens.map((m) => (
                <p key={m.id} className={`w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-admin-card px-3 py-2 text-sm ${m.direcao === "saida" ? "ml-auto" : ""}`}>
                  {m.texto ?? (m.tipo === "audio" ? "[áudio]" : m.tipo === "image" ? "[foto]" : "[mensagem]")}
                </p>
              ))}
            </div>
            <Button variant="outline" disabled={ocupado} onClick={() => agir(conversa.estado === "bot" ? "assumir" : "devolver")}>
              {conversa.estado === "bot" ? "Assumir conversa" : "Devolver ao robô"}
            </Button>
            {conversa.estado === "humano" && (
              <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), agir("responder"))}>
                <Input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Responder o cliente" aria-label="Resposta" />
                <Button type="submit" disabled={ocupado || !texto.trim()}>
                  Enviar
                </Button>
              </form>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}

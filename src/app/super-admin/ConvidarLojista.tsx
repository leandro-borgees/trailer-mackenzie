"use client";

import { useState, type FormEvent } from "react";
import { useToast } from "@/components/ui/toast/toast-context";

export function ConvidarLojista({ lojaId, lojaNome }: { lojaId: string; lojaNome: string }) {
  const { mostrarToast } = useToast();
  const [aberto, setAberto] = useState(false);
  const [email, setEmail] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function gerar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    try {
      const r = await fetch("/api/super-admin/convite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lojaId, email }),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) return mostrarToast(json.error ?? "Não deu pra gerar o convite.", "erro");
      setLink(json.link);
    } catch {
      mostrarToast("Sem conexão. Tente de novo.", "erro");
    } finally {
      setEnviando(false);
    }
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(link!);
      mostrarToast("Link copiado");
    } catch {
      mostrarToast("Não deu pra copiar. Selecione o link e copie.", "erro");
    }
  }

  if (!aberto) {
    return (
      <button onClick={() => setAberto(true)} className="mt-2.5 text-[0.8rem] font-extrabold text-ink-soft underline">
        Convidar lojista
      </button>
    );
  }

  return (
    <div className="mt-3 border-t border-line pt-3">
      {link ? (
        <>
          <p className="text-[0.76rem] text-ink-soft">Mande esse link pro lojista. Vale 7 dias e só serve pra {email}.</p>
          <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Link do convite" className="mt-2 w-full rounded-[10px] border border-line bg-bg px-3 py-2 text-[0.78rem]" />
          <div className="mt-2 flex flex-wrap gap-3 text-[0.8rem] font-extrabold">
            <button onClick={copiar} className="underline">Copiar</button>
            <a href={`https://wa.me/?text=${encodeURIComponent(`Seu acesso ao painel de ${lojaNome}: ${link}`)}`} target="_blank" rel="noopener noreferrer" className="underline">
              Mandar no WhatsApp
            </a>
            <button onClick={() => { setLink(null); setAberto(false); }} className="text-ink-soft underline">Fechar</button>
          </div>
        </>
      ) : (
        <form onSubmit={gerar}>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail do lojista" aria-label="E-mail do lojista" className="w-full rounded-[10px] border border-line bg-bg px-3 py-2 text-[0.85rem]" />
          <div className="mt-2 flex gap-3 text-[0.8rem] font-extrabold">
            <button type="submit" disabled={enviando} className="underline disabled:opacity-60">{enviando ? "Gerando..." : "Gerar link"}</button>
            <button type="button" onClick={() => setAberto(false)} className="text-ink-soft underline">Cancelar</button>
          </div>
        </form>
      )}
    </div>
  );
}

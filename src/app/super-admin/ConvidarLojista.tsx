"use client";

import { useState, type FormEvent } from "react";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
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
      <Button type="button" variant="outline" size="sm" onClick={() => setAberto(true)} className="h-11 justify-self-start sm:h-9">
        <UserPlus /> Convidar lojista
      </Button>
    );
  }

  return (
    <div className="col-span-full w-full basis-full rounded-xl bg-admin-muted p-3">
      {link ? (
        <>
          <p className="text-sm text-admin-muted-foreground">Mande esse link pro lojista. Vale 7 dias e só serve pra {email}.</p>
          <Input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Link do convite" className="mt-2" />
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" onClick={copiar} className="h-11">Copiar</Button>
            <Button asChild variant="outline" className="h-11">
              <a href={`https://wa.me/?text=${encodeURIComponent(`Seu acesso ao painel de ${lojaNome}: ${link}`)}`} target="_blank" rel="noopener noreferrer" className="no-underline">
                <ChannelLogo origem="whatsapp" altura={18} />
                Mandar no WhatsApp
              </a>
            </Button>
            <Button type="button" variant="ghost" className="h-11" onClick={() => { setLink(null); setAberto(false); }}>Fechar</Button>
          </div>
        </>
      ) : (
        <form onSubmit={gerar}>
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail do lojista" aria-label="E-mail do lojista" />
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="submit" disabled={enviando} className="h-11">{enviando ? "Gerando..." : "Gerar link"}</Button>
            <Button type="button" variant="ghost" className="h-11" onClick={() => setAberto(false)}>Cancelar</Button>
          </div>
        </form>
      )}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { botaoPrincipal, campoTexto, cartao } from "@/components/cliente/botoes";
import { estrelas } from "@/lib/avaliacoes/tipos";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/cn";

type Feita = { nota: number; comentario: string | null };

/** Só aparece para o dono do pedido; sem a tabela no banco, não aparece. */
export function AvaliarPedido({ pedidoId, clienteId }: { pedidoId: string; clienteId: string | null }) {
  const [pode, setPode] = useState(!isSupabaseConfigured);
  const [feita, setFeita] = useState<Feita | null>(null);
  const [nota, setNota] = useState(0);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (!isSupabaseConfigured || !clienteId) return;
    let ativo = true;
    (async () => {
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getUser();
      if (auth.user?.id !== clienteId) return;
      const { data, error } = await supabase.from("avaliacoes").select("nota, comentario").eq("pedido_id", pedidoId).maybeSingle();
      if (!ativo || error) return;
      setFeita(data);
      setPode(true);
    })();
    return () => {
      ativo = false;
    };
  }, [pedidoId, clienteId]);

  async function enviar() {
    setEnviando(true);
    setErro("");
    const falha = isSupabaseConfigured
      ? (await createClient().rpc("avaliar_pedido", { p_pedido_id: pedidoId, p_nota: nota, p_comentario: texto })).error
      : null;
    setEnviando(false);
    if (falha) return setErro("Não foi possível enviar. Tente de novo.");
    setFeita({ nota, comentario: texto.trim() || null });
  }

  if (!pode) return null;
  return (
    <section className={cn(cartao, "p-4")}>
      <h2 className="font-display text-[1.2rem]">{feita ? "Sua avaliação" : "Como foi seu pedido?"}</h2>
      {feita ? (
        <>
          <p role="status" className="mt-1 text-[1.3rem] text-loja-texto" aria-label={`${feita.nota} de 5`}>{estrelas(feita.nota)}</p>
          {feita.comentario && <p className="break-words text-[0.9rem] text-ink-soft">{feita.comentario}</p>}
        </>
      ) : (
        <>
          <div className="mt-1 flex" role="radiogroup" aria-label="Nota">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={nota === n} aria-label={`${n} de 5`} onClick={() => setNota(n)} className="h-12 w-12 text-[1.8rem] text-loja-texto">
                {n <= nota ? "★" : "☆"}
              </button>
            ))}
          </div>
          <label className="mt-2 block text-[0.85rem] font-bold">
            Comentário (opcional)
            <textarea value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={500} rows={3} className={cn(campoTexto, "mt-1 h-auto py-2.5 font-normal")} />
          </label>
          <p className="mt-1 text-[0.75rem] text-ink-soft">Seu primeiro nome, a nota e o comentário ficam visíveis no cardápio.</p>
          {erro && <p role="alert" className="mt-2 text-[0.85rem] font-bold text-sit-erro">{erro}</p>}
          <button type="button" disabled={!nota || enviando} onClick={enviar} className={cn(botaoPrincipal, "mt-3 w-full")}>
            {enviando ? "Enviando..." : "Enviar avaliação"}
          </button>
        </>
      )}
    </section>
  );
}

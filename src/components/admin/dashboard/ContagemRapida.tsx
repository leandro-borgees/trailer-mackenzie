"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import type { ServicoContagem, SituacaoContagem } from "@/lib/data/contagem-client";

const CONFERIR_A_CADA_MS = 8_000;

const quando = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(iso));

/** Painel lateral no desktop, folha inferior no celular. */
export function ContagemRapida({
  produto,
  servico,
  fuso,
  onFechar,
  onSalvo,
}: {
  produto: { id: string; nome: string };
  servico: ServicoContagem;
  fuso: string;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  // o que o lojista está vendo na tela; é contra isto que o banco confere
  const [visto, setVisto] = useState<SituacaoContagem | null>(null);
  // o que o banco mostra agora, quando diverge de `visto`
  const [novo, setNovo] = useState<SituacaoContagem | null>(null);
  const [valor, setValor] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const chave = useRef(crypto.randomUUID());
  const vistoRef = useRef<SituacaoContagem | null>(null);
  useEffect(() => {
    vistoRef.current = visto;
  }, [visto]);

  const conferir = useCallback(async () => {
    try {
      const atual = await servico.ler(produto.id);
      const antes = vistoRef.current;
      if (!antes) setVisto(atual);
      else if (atual.saldo !== antes.saldo || atual.movimento !== antes.movimento) setNovo(atual);
      else setVisto(atual);
    } catch (e) {
      if (!vistoRef.current) setErro(e instanceof Error ? e.message : "Não deu pra ler o estoque agora.");
    }
  }, [servico, produto.id]);

  useEffect(() => {
    const primeira = window.setTimeout(conferir, 0);
    const t = window.setInterval(conferir, CONFERIR_A_CADA_MS);
    return () => {
      window.clearTimeout(primeira);
      window.clearInterval(t);
    };
  }, [conferir]);

  const contagem = /^\d{1,6}$/.test(valor.trim()) ? Number(valor.trim()) : null;

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!visto || novo || contagem === null || salvando) return;
    setSalvando(true);
    setErro(null);
    try {
      if ((await servico.salvar(produto.id, contagem, visto, chave.current)) === "mudou") {
        setNovo(await servico.ler(produto.id));
      } else {
        onSalvo();
      }
    } catch (e2) {
      // a chave continua a mesma: tentar de novo não duplica a movimentação
      setErro(e2 instanceof Error ? e2.message : "Não deu pra salvar a contagem.");
    } finally {
      setSalvando(false);
    }
  }

  function revisar() {
    if (!novo) return;
    setVisto(novo);
    setNovo(null);
    chave.current = crypto.randomUUID();
  }

  const diferenca = visto && contagem !== null ? contagem - visto.saldo : null;

  return (
    <aside
      role="dialog"
      aria-label={`Conferir saldo de ${produto.nome}`}
      className="fixed inset-x-0 bottom-0 z-50 max-h-[88dvh] overflow-y-auto rounded-t-2xl border border-admin-border bg-admin-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_-8px_30px_color-mix(in_srgb,var(--mv-titulo)_18%,transparent)] xl:static xl:z-auto xl:max-h-none xl:rounded-2xl xl:pb-5 xl:shadow-(--mv-sombra)"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-lg font-extrabold">Conferir saldo</h3>
          <p className="break-words font-bold">{produto.nome}</p>
        </div>
        <Button variant="ghost" size="icon" className="size-10 shrink-0" aria-label="Fechar contagem" onClick={onFechar}>
          <X />
        </Button>
      </div>

      {!visto ? (
        <p className="mt-4 text-sm text-admin-muted-foreground" role="status">
          {erro ?? "Lendo o estoque…"}
        </p>
      ) : (
        <form onSubmit={salvar} className="mt-4 space-y-4">
          <dl className="grid grid-cols-3 gap-2 text-center">
            {[
              ["Físico registrado", visto.saldo],
              ["Reservado", visto.reservado],
              ["Disponível", visto.saldo - visto.reservado],
            ].map(([rotulo, n]) => (
              <div key={rotulo} className="rounded-xl bg-admin-muted/60 px-1 py-2">
                <dt className="text-xs font-bold leading-tight text-admin-muted-foreground">{rotulo}</dt>
                <dd className="mt-1 text-2xl font-extrabold tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
          {visto.reservado > 0 && (
            <p className="text-xs text-admin-muted-foreground">Reservado = pedidos aguardando pagamento. As unidades continuam na prateleira: conte elas também.</p>
          )}
          {visto.naoSairam > 0 && (
            <p className="text-xs text-admin-muted-foreground">
              {visto.naoSairam} un. já foram baixadas por pedidos pagos que ainda não saíram. Se estiverem na prateleira, deixe fora da contagem.
            </p>
          )}
          <p className="text-xs text-admin-muted-foreground">{visto.contadoEm ? `Última contagem: ${quando(visto.contadoEm, fuso)}` : "Nenhuma contagem registrada ainda."}</p>

          {!visto.disponivel ? (
            <p role="status" className="rounded-xl border border-admin-border bg-admin-muted p-3 text-sm font-semibold">
              A contagem rápida ainda não está disponível neste ambiente. Os saldos acima continuam valendo.
            </p>
          ) : (
            <>
              {novo && (
                <div role="alert" className="rounded-xl border border-admin-warning/40 bg-admin-warning-soft p-3 text-sm">
                  <p className="flex items-start gap-2 font-extrabold">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    {novo.saldo !== visto.saldo ? `O saldo mudou de ${visto.saldo} para ${novo.saldo} enquanto você contava.` : "Houve uma movimentação enquanto você contava."}
                  </p>
                  <p className="mt-1 text-admin-muted-foreground">Nada foi salvo. Confira se a sua contagem ainda vale.</p>
                  <Button type="button" variant="outline" className="mt-2 h-11 w-full" onClick={revisar}>
                    Revisar com o saldo novo
                  </Button>
                </div>
              )}
              <label className="block text-sm font-bold">
                Quantidade contada
                <input
                  inputMode="numeric"
                  autoFocus
                  value={valor}
                  onChange={(e) => setValor(e.target.value)}
                  placeholder={String(visto.saldo)}
                  className="mt-1.5 h-12 w-full rounded-lg border border-admin-input bg-admin-card px-3 text-lg font-bold tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-admin-ring"
                />
              </label>
              {diferenca !== null && !novo && (
                <p className="text-xs font-semibold text-admin-muted-foreground" aria-live="polite">
                  {diferenca === 0 ? "Bate com o registrado: só a data da contagem será atualizada." : `Será registrado um ajuste de ${diferenca > 0 ? "+" : ""}${diferenca} un.`}
                </p>
              )}
              {erro && (
                <p role="alert" className="text-sm font-semibold text-admin-destructive">
                  {erro}
                </p>
              )}
              <Button type="submit" className="h-12 w-full" disabled={contagem === null || !!novo || salvando}>
                {salvando ? "Salvando…" : "Salvar contagem"}
              </Button>
            </>
          )}
        </form>
      )}
    </aside>
  );
}

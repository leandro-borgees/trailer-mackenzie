"use client";

import { useEffect, useState } from "react";
import { Panel, PanelHeader } from "@/components/admin/teifood/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Switch } from "@/components/ui/shadcn/switch";
import { IconePagamento } from "@/components/cliente/IconePagamento";
import { FORMAS_NA_ENTREGA, ehFormaNaEntrega, type FormaNaEntrega } from "@/lib/pagamento/na-entrega";
import { createClient } from "@/lib/supabase/client";
import { modoDemo } from "@/lib/mock/demo/modo";
import { cn } from "@/lib/cn";

export function PagarNaEntregaPanel({ lojaId }: { lojaId: string }) {
  const [formas, setFormas] = useState<FormaNaEntrega[]>([]);
  const [aceite, setAceite] = useState(true);
  const [maximo, setMaximo] = useState("");
  // texto livre por forma (vazio = sem desconto); só grava percentual > 0
  const [descontos, setDescontos] = useState<Partial<Record<FormaNaEntrega, string>>>({});
  const [carga, setCarga] = useState<"lendo" | "ok" | "indisponivel">(modoDemo ? "ok" : "lendo");
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ erro: boolean; texto: string } | null>(null);

  useEffect(() => {
    if (modoDemo) return;
    createClient()
      .from("loja_config")
      .select("na_entrega_formas, na_entrega_aceite, na_entrega_valor_max, na_entrega_descontos")
      .eq("loja_id", lojaId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) return setCarga("indisponivel");
        setFormas(((data?.na_entrega_formas ?? []) as unknown[]).filter(ehFormaNaEntrega));
        setAceite(data?.na_entrega_aceite ?? true);
        setMaximo(data?.na_entrega_valor_max != null ? String(data.na_entrega_valor_max).replace(".", ",") : "");
        const brutos = data?.na_entrega_descontos;
        const iniciais: Partial<Record<FormaNaEntrega, string>> = {};
        if (brutos && typeof brutos === "object") {
          for (const [forma, pct] of Object.entries(brutos as Record<string, unknown>)) {
            if (ehFormaNaEntrega(forma) && typeof pct === "number") iniciais[forma] = String(pct).replace(".", ",");
          }
        }
        setDescontos(iniciais);
        setCarga("ok");
      });
  }, [lojaId]);

  async function salvar() {
    const valor = maximo.trim() ? Number(maximo.replace(",", ".")) : null;
    if (valor !== null && !(valor > 0)) return setMsg({ erro: true, texto: "O valor máximo precisa ser um número maior que zero." });
    const descontosGravar: Partial<Record<FormaNaEntrega, number>> = {};
    for (const f of formas) {
      const texto = descontos[f]?.trim();
      if (!texto) continue;
      const pct = Number(texto.replace(",", "."));
      if (!Number.isFinite(pct) || pct <= 0 || pct > 100) return setMsg({ erro: true, texto: `O desconto de ${f} precisa ser entre 0 e 100%.` });
      descontosGravar[f] = pct;
    }
    setSalvando(true);
    setMsg(null);
    const { error } = modoDemo
      ? { error: null }
      : await createClient().from("loja_config").update({ na_entrega_formas: formas, na_entrega_aceite: aceite, na_entrega_valor_max: valor, na_entrega_descontos: descontosGravar }).eq("loja_id", lojaId);
    setSalvando(false);
    setMsg(error ? { erro: true, texto: "Não deu pra salvar agora. Tente de novo." } : { erro: false, texto: "Salvo." });
  }

  return (
    <Panel id="na-entrega">
      <PanelHeader title="Pagar na entrega ou retirada" />
      <div className="space-y-4 p-4">
        {carga === "indisponivel" ? (
          <p className="text-sm text-admin-muted-foreground">Indisponível no momento.</p>
        ) : (
          <>
            <p className="text-sm text-admin-muted-foreground">
              Marque o que a sua loja recebe (na sua maquininha ou em dinheiro). Sem nada marcado, o cliente só paga pelo TeiFood.
            </p>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2">
              {FORMAS_NA_ENTREGA.map((f) => (
                <div key={f.id} className="flex min-h-14 items-center gap-2 rounded-lg border border-admin-border px-3 py-2">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      className="size-5 flex-none accent-admin-primary"
                      checked={formas.includes(f.id)}
                      onChange={(e) => setFormas((a) => (e.target.checked ? [...a, f.id] : a.filter((x) => x !== f.id)))}
                    />
                    <IconePagamento forma={f.id} />
                    <span className="truncate text-sm font-bold">{f.titulo}</span>
                  </label>
                  {formas.includes(f.id) && (
                    <label className="flex flex-none items-center gap-1" title={`Desconto no total pra quem paga em ${f.titulo} (opcional)`}>
                      <Input
                        aria-label={`Desconto para ${f.titulo}`}
                        value={descontos[f.id] ?? ""}
                        onChange={(e) => setDescontos((a) => ({ ...a, [f.id]: e.target.value }))}
                        inputMode="decimal"
                        placeholder="0"
                        className="h-9 w-14 px-2 text-right"
                      />
                      <span className="text-xs font-bold text-admin-muted-foreground">%</span>
                    </label>
                  )}
                </div>
              ))}
            </div>
            <label className="flex items-start gap-3">
              <Switch checked={aceite} onCheckedChange={setAceite} />
              <span className="text-sm">
                <b>Aceitar antes de preparar</b>
                <span className="block text-admin-muted-foreground">
                  {aceite ? "O pedido cai em Novos e só vai para a cozinha quando você aceitar." : "O pedido vai direto para a cozinha, sem pagamento confirmado."}
                </span>
              </span>
            </label>
            <label className="block text-sm font-bold">
              Valor máximo por pedido (opcional)
              <Input value={maximo} onChange={(e) => setMaximo(e.target.value)} inputMode="decimal" placeholder="Sem limite" className="mt-1 w-40" />
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={salvar} disabled={salvando || carga !== "ok"}>
                {salvando ? "Salvando..." : "Salvar"}
              </Button>
              {msg && (
                <p role="status" className={cn("text-sm font-bold", msg.erro && "text-admin-destructive")}>
                  {msg.texto}
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}

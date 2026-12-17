"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { BarChart3, Plus, Trash2 } from "lucide-react";
import { Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Switch } from "@/components/ui/shadcn/switch";
import { cn } from "@/lib/cn";
import type { ConfigEntregaAdmin } from "@/lib/data/loja-config";
import { validarFaixas } from "@/lib/entrega/faixas";

interface FaixaEdicao {
  ate: string;
  taxa: string;
  /** pedido mínimo próprio da faixa (publicado em Frete e margem); só é carregado e devolvido */
  minimo?: number;
}

const paraTexto = (n: number) => String(n).replace(".", ",");
const paraNumero = (s: string) => Number(s.replace(",", "."));

export function EntregaPanel({ lojaId, inicial }: { lojaId: string; inicial: ConfigEntregaAdmin }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [visto, setVisto] = useState({ faixas: inicial.faixas, pedidoMinimo: inicial.pedidoMinimo });
  const [ativa, setAtiva] = useState(inicial.ativa);
  const [raio, setRaio] = useState(inicial.raioMaxKm != null ? paraTexto(inicial.raioMaxKm) : "");
  const [faixas, setFaixas] = useState<FaixaEdicao[]>(
    inicial.faixas.length > 0
      ? inicial.faixas.map((f) => ({ ate: paraTexto(f.ate_km), taxa: paraTexto(f.taxa), minimo: f.pedido_minimo }))
      : [
          { ate: "2", taxa: "5" },
          { ate: "5", taxa: "9" },
        ],
  );
  const [minimo, setMinimo] = useState(paraTexto(inicial.pedidoMinimo));
  const [acrescimo, setAcrescimo] = useState(String(inicial.acrescimoMin));
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);

  const setFaixa = (i: number, parcial: Partial<FaixaEdicao>) => setFaixas((f) => f.map((x, j) => (j === i ? { ...x, ...parcial } : x)));

  async function salvar() {
    const lista = faixas.map((f) => ({ ate_km: paraNumero(f.ate), taxa: paraNumero(f.taxa), ...(f.minimo !== undefined && { pedido_minimo: f.minimo }) }));
    const geral = minimo.trim() ? paraNumero(minimo) : 0;
    if (ativa) {
      const erro = validarFaixas(lista);
      if (erro) {
        setMsg({ tipo: "erro", texto: erro });
        return;
      }
    }
    setSalvando(true);
    setMsg(null);
    try {
      const r = await fetch("/api/gestao/entrega", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lojaId,
          ativa,
          modo: "propria",
          raioMaxKm: raio.trim() ? paraNumero(raio) : null,
          faixas: lista,
          pedidoMinimo: geral,
          visto,
          acrescimoMin: acrescimo.trim() ? Number(acrescimo) : 20,
        }),
      });
      const j = (await r.json().catch(() => ({}))) as { error?: string; aviso?: string | null };
      if (!r.ok) throw new Error(j.error ?? "Não deu pra salvar agora. Tente de novo.");
      setVisto({ faixas: lista, pedidoMinimo: geral });
      setMsg({
        tipo: j.aviso ? "erro" : "sucesso",
        texto: j.aviso
          ? `Entrega ligada, mas: ${j.aviso}`
          : ativa
            ? "Entrega ligada! O cliente já pode escolher entrega no pedido."
            : "Entrega desligada. A loja segue só com retirada.",
      });
    } catch (e) {
      setMsg({ tipo: "erro", texto: e instanceof Error ? e.message : "Não deu pra salvar agora. Tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Panel>
      <PanelHeader
        title="Entrega"
        description="Ofereça entrega além da retirada. A taxa é calculada pela distância entre o CEP da loja e o CEP do cliente, e o cliente paga online junto com o pedido."
      />
      <div className="space-y-5 p-5">
        <Button asChild variant="outline" className="h-11 w-full sm:w-auto">
          <Link href={`/l/${lojaSlug}/gestao/loja/frete`}>
            <BarChart3 /> Frete e margem por região
          </Link>
        </Button>
        <label className="flex items-center justify-between gap-4 rounded-lg border border-admin-border bg-admin-muted/50 p-4">
          <span>
            <span className="block text-sm font-bold text-admin-foreground">Fazer entrega</span>
            <span className="block text-xs text-admin-muted-foreground">
              {ativa ? "O cliente escolhe Retirada ou Entrega ao pedir." : "Desligada: a loja só aceita retirada no local."}
            </span>
          </span>
          <Switch aria-label="Fazer entrega" checked={ativa} onCheckedChange={setAtiva} />
        </label>

        <div className={cn("space-y-5", !ativa && "opacity-60")}>
          <div>
            <p className="mb-2 text-xs font-bold uppercase text-admin-muted-foreground">Quem entrega</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-lg border border-admin-primary p-3">
                <p className="text-sm font-bold text-admin-foreground">Entrega própria</p>
                <p className="text-xs text-admin-muted-foreground">A sua equipe entrega. No painel você marca Saiu para entrega e Entregue.</p>
              </div>
              <div className="rounded-lg border border-admin-border p-3 opacity-60" aria-disabled="true">
                <p className="text-sm font-bold text-admin-foreground">Entrega parceira (Loggi)</p>
                <p className="text-xs text-admin-muted-foreground">Em breve: depende da conta e do contrato com a Loggi.</p>
              </div>
            </div>
          </div>

          <div>
            <p className="mb-1 text-xs font-bold uppercase text-admin-muted-foreground">Taxa por distância</p>
            <p className="mb-3 text-xs text-admin-muted-foreground">
              Vale a primeira faixa que cobre a distância. Acima da última faixa, o cliente não consegue pedir entrega. A distância é em linha reta, pelo
              CEP, e pode variar 1 a 3 km em relação ao endereço exato: deixe folga nas faixas.
            </p>
            <div className="space-y-2">
              {faixas.map((f, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-admin-muted-foreground">Até</span>
                  <Input inputMode="decimal" value={f.ate} onChange={(e) => setFaixa(i, { ate: e.target.value })} className="w-24" aria-label={`Faixa ${i + 1}: distância em km`} />
                  <span className="text-sm text-admin-muted-foreground">km: R$</span>
                  <Input inputMode="decimal" value={f.taxa} onChange={(e) => setFaixa(i, { taxa: e.target.value })} className="w-24" aria-label={`Faixa ${i + 1}: taxa em reais`} />
                  {f.minimo !== undefined && <span className="text-xs text-admin-muted-foreground">mínimo R$ {paraTexto(f.minimo)}</span>}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remover faixa ${i + 1}`}
                    className="text-admin-destructive"
                    onClick={() => setFaixas((l) => l.filter((_, j) => j !== i))}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>
            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => setFaixas((l) => [...l, { ate: "", taxa: "" }])}>
              <Plus /> Adicionar faixa
            </Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-bold uppercase text-admin-muted-foreground">Raio máximo (km)</span>
              <Input inputMode="decimal" value={raio} onChange={(e) => setRaio(e.target.value)} placeholder="Opcional" />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-bold uppercase text-admin-muted-foreground">Pedido mínimo (R$)</span>
              <Input inputMode="decimal" value={minimo} onChange={(e) => setMinimo(e.target.value)} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-bold uppercase text-admin-muted-foreground">Tempo extra (min)</span>
              <Input inputMode="numeric" value={acrescimo} onChange={(e) => setAcrescimo(e.target.value)} />
            </label>
          </div>
          <p className="text-xs text-admin-muted-foreground">
            O pedido mínimo vale para entrega (não para retirada) e não conta a taxa. O tempo extra soma à previsão de preparo quando o pedido é de entrega.
          </p>
        </div>

        {ativa && !inicial.localizada && (
          <p className="text-xs text-admin-muted-foreground">Ao salvar, a localização da loja é descoberta pelo CEP do endereço cadastrado acima.</p>
        )}
        {msg && <p className={cn("text-sm font-bold", msg.tipo === "sucesso" ? "text-admin-success" : "text-admin-destructive")}>{msg.texto}</p>}
        <Button onClick={salvar} disabled={salvando}>
          {salvando ? "Salvando..." : "Salvar"}
        </Button>
      </div>
    </Panel>
  );
}

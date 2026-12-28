"use client";

import { useState } from "react";
import { Gift, Loader2, Plus } from "lucide-react";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { EmptyState, Panel } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { numeroDigitado } from "@/lib/numero";
import type { Sorteio } from "@/lib/sorteio/dados";
import type { ModoChance } from "@/lib/sorteio/regras";

const dia = (d: string) => d.split("-").reverse().join("/");
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

const MODOS: { id: ModoChance; rotulo: string; texto: string }[] = [
  { id: "cliente", rotulo: "Uma chance por cliente", texto: "Todo mundo que comprou tem a mesma chance." },
  { id: "pedido", rotulo: "Uma chance por pedido", texto: "Quem pediu mais vezes tem mais chances." },
  { id: "valor", rotulo: "Uma chance a cada R$", texto: "Quem gastou mais tem mais chances." },
];

export function Sorteios({ lojaSlug, nomeLoja, iniciais, inicio: inicioPadrao, fim: fimPadrao }: { lojaSlug: string; nomeLoja: string; iniciais: Sorteio[] | null; inicio: string; fim: string }) {
  const [lista, setLista] = useState(iniciais ?? []);
  const [premio, setPremio] = useState("");
  const [inicio, setInicio] = useState(inicioPadrao);
  const [fim, setFim] = useState(fimPadrao);
  const [modo, setModo] = useState<ModoChance>("cliente");
  const [minimo, setMinimo] = useState("");
  const [porChance, setPorChance] = useState("50");
  const [autorizacao, setAutorizacao] = useState("");
  const [ciente, setCiente] = useState(false);
  const [previa, setPrevia] = useState<{ participantes: number; chances: number } | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [chave, setChave] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);

  const chamar = async (corpo: object) => {
    const r = await fetch("/api/sorteios", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: lojaSlug, ...corpo }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error ?? "Não consegui agora.");
    return d;
  };
  const regras = () => ({ inicio, fim, modo, pedidoMinimo: numeroDigitado(minimo), valorPorChance: numeroDigitado(porChance) });
  const tentar = async (f: () => Promise<void>) => {
    setOcupado(true);
    setAviso(null);
    try {
      await f();
    } catch (e) {
      setAviso(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Sem conexão. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  };
  // mudou a regra: a prévia antiga não vale mais
  const mudar = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPrevia(null);
    setChave("");
  };

  const conferir = () => tentar(async () => setPrevia(await chamar({ acao: "previa", ...regras() })));
  const sortear = () =>
    tentar(async () => {
      try {
        const { sorteio } = await chamar({ acao: "sortear", ...regras(), premio, autorizacao, ciente, chave });
        setLista((l) => [sorteio, ...l.filter((s) => s.id !== sorteio.id)]);
        setPrevia(null);
        setChave("");
        setPremio("");
        setCiente(false);
        setCriando(false);
      } finally {
        setConfirmando(false);
      }
    });
  const entregar = (id: string) =>
    tentar(async () => {
      await chamar({ acao: "entregue", id });
      setLista((l) => l.map((s) => (s.id === id ? { ...s, entregue_em: new Date().toISOString() } : s)));
    });

  return (
    <div className="space-y-6">
      {iniciais === null && <p className="rounded-lg bg-sit-preparo-suave p-4 text-sm font-bold text-sit-preparo">O histórico de sorteios ainda não está ligado no banco. Dá para conferir os participantes, mas não sortear.</p>}

      {!criando && (
        <Button type="button" variant="aceitar" className="h-11 rounded-full px-5" onClick={() => setCriando(true)}>
          <Plus className="size-4" /> Novo sorteio
        </Button>
      )}
      {criando && (
      <Panel className="space-y-5 p-4 md:p-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_auto_auto]">
          <div className="space-y-1.5">
            <Label htmlFor="premio">Prêmio</Label>
            <Input id="premio" value={premio} maxLength={120} onChange={(e) => mudar(setPremio)(e.target.value)} placeholder="Ex.: 1 combo grátis" className="h-11" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="de">Compras de</Label>
            <Input id="de" type="date" value={inicio} max={fim} onChange={(e) => mudar(setInicio)(e.target.value)} className="h-11" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ate">até</Label>
            <Input id="ate" type="date" value={fim} min={inicio} onChange={(e) => mudar(setFim)(e.target.value)} className="h-11" />
          </div>
        </div>

        <fieldset className="grid gap-3 md:grid-cols-3">
          <legend className="mb-2 text-sm font-bold">Como as chances contam</legend>
          {MODOS.map((m) => (
            <label key={m.id} className={`cursor-pointer rounded-xl border p-3 text-sm ${modo === m.id ? "border-admin-primary bg-admin-muted" : "border-admin-border"}`}>
              <input type="radio" name="modo" checked={modo === m.id} onChange={() => mudar(setModo)(m.id)} className="mr-2 accent-(--mv-acao)" />
              <span className="font-bold">{m.rotulo}</span>
              <span className="mt-1 block text-xs text-admin-muted-foreground">{m.texto}</span>
            </label>
          ))}
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="min">Pedido mínimo (R$)</Label>
            <Input id="min" inputMode="decimal" value={minimo} onChange={(e) => mudar(setMinimo)(e.target.value)} placeholder="0" className="h-11" />
          </div>
          {modo === "valor" && (
            <div className="space-y-1.5">
              <Label htmlFor="pc">Uma chance a cada (R$)</Label>
              <Input id="pc" inputMode="decimal" value={porChance} onChange={(e) => mudar(setPorChance)(e.target.value)} className="h-11" />
            </div>
          )}
        </div>
        <p className="text-xs text-admin-muted-foreground">Entram os pedidos pagos feitos pelo seu cardápio. Pedidos do iFood e da 99Food não entram, porque não identificam o cliente.</p>

        <div className="space-y-2 rounded-xl bg-sit-preparo-suave p-4 text-sm">
          <p className="font-bold text-sit-preparo">Antes de divulgar um sorteio</p>
          <p>
            Sorteio ligado a compra precisa de autorização do Ministério da Fazenda (Lei 5.768/71), pedida de 40 a 120 dias antes, com taxa.{" "}
            <a href="https://www.gov.br/fazenda/pt-br/composicao/orgaos/secretaria-de-premios-e-apostas/promocao-comercial/promocao-comercial" target="_blank" rel="noreferrer" className="font-bold underline">
              Ver no site oficial
            </a>
            . Confirme com seu contador.
          </p>
          <Label htmlFor="aut">Número da autorização (se já tiver)</Label>
          <Input id="aut" value={autorizacao} maxLength={60} onChange={(e) => setAutorizacao(e.target.value)} className="h-11 bg-admin-card" />
          <label className="flex min-h-11 items-center gap-2 font-semibold">
            <input type="checkbox" className="size-5 shrink-0 accent-(--mv-acao)" checked={ciente} onChange={(e) => setCiente(e.target.checked)} />
            Li o aviso e a responsabilidade pela autorização é da minha loja.
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" onClick={conferir} disabled={ocupado} className="h-11">
            {ocupado && <Loader2 className="size-4 animate-spin" />} Ver quem participa
          </Button>
          <Button
            type="button"
            disabled={ocupado || iniciais === null || !previa?.chances || !ciente || premio.trim().length < 2}
            onClick={() => {
              // tentar de novo depois de uma falha usa a mesma chave: o servidor não sorteia duas vezes
              setChave((c) => c || crypto.randomUUID());
              setConfirmando(true);
            }}
            className="h-11"
          >
            <Gift className="size-4" /> Sortear
          </Button>
          {previa && (
            <p className="text-sm font-bold tabular-nums" role="status">
              {previa.participantes} {previa.participantes === 1 ? "cliente" : "clientes"}, {previa.chances} {previa.chances === 1 ? "chance" : "chances"}
            </p>
          )}
        </div>
        <Button type="button" variant="ghost" className="h-11" onClick={() => setCriando(false)}>Fechar</Button>
      </Panel>
      )}
      {aviso && <p role="alert" className="text-sm font-bold text-sit-erro">{aviso}</p>}

      {lista.length === 0 ? (
        <EmptyState illustration="receipt" title="Nenhum sorteio ainda" description="Crie o primeiro em “Novo sorteio”: entram os clientes que compraram no período." />
      ) : (
        <div className="space-y-3">
          {lista.map((s) => (
            <Panel key={s.id} className="flex flex-wrap items-center gap-3 p-4">
              <Gift className="size-6 text-admin-primary" />
              <div className="min-w-0 flex-1">
                <p className="font-extrabold">{s.ganhador_nome} ganhou {s.premio}</p>
                <p className="text-xs text-admin-muted-foreground tabular-nums">
                  Compras de {dia(s.inicio)} a {dia(s.fim)} · {s.participantes} participantes · número {s.numero_sorteado} de {s.total_chances} · {quando(s.criado_em)}
                </p>
              </div>
              {s.ganhador_celular && (
                <a
                  href={`https://wa.me/55${s.ganhador_celular.replace(/\D/g, "")}?text=${encodeURIComponent(`Oi ${s.ganhador_nome.split(" ")[0]}! Você ganhou ${s.premio} no sorteio da ${nomeLoja}. 🎉`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex h-11 items-center gap-2 rounded-lg border border-admin-border px-3 text-sm font-bold no-underline"
                >
                  <ChannelLogo origem="whatsapp" altura={18} />
                  Avisar no WhatsApp
                </a>
              )}
              {s.entregue_em ? (
                <span className="text-sm font-bold text-admin-success">Prêmio entregue</span>
              ) : (
                iniciais !== null && (
                  <Button type="button" variant="outline" className="h-11" disabled={ocupado} onClick={() => entregar(s.id)}>
                    Marcar como entregue
                  </Button>
                )
              )}
            </Panel>
          ))}
        </div>
      )}

      <Dialog open={confirmando} onOpenChange={setConfirmando}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sortear agora?</DialogTitle>
            <DialogDescription>
              {premio} entre {previa?.participantes} participantes. O resultado fica registrado e não pode ser trocado.
              {lista.some((s) => s.inicio === inicio && s.fim === fim) && <strong className="mt-2 block text-sit-erro">Já existe um sorteio com este mesmo período. Este será outro, com outro ganhador.</strong>}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmando(false)}>Voltar</Button>
            <Button type="button" onClick={sortear} disabled={ocupado}>
              {ocupado && <Loader2 className="size-4 animate-spin" />} Sortear
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

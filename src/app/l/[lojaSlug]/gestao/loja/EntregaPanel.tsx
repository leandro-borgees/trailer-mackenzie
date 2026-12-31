"use client";

import { useState } from "react";
import { MapPin, Plus, Trash2 } from "lucide-react";
import { Panel, PanelHeader } from "@/components/admin/teifood/shared";
import { CORES_ZONA } from "@/components/mapa/MapaZonasPintura";
import { EditorAreasEntrega, type CenarioEdicao, type ZonaEdicao } from "@/components/mapa/EditorAreasEntrega";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Switch } from "@/components/ui/shadcn/switch";
import type { ConfigEntregaAdmin } from "@/lib/data/loja-config";
import { validarFaixas } from "@/lib/entrega/faixas";
import { validarZonas, type ZonaEntrega } from "@/lib/entrega/zonas";

function zonaEntregaParaEdicao(z: ZonaEntrega): ZonaEdicao {
  return {
    nome: z.nome,
    taxa: paraTexto(z.taxa),
    minimo: z.pedido_minimo !== undefined ? paraTexto(z.pedido_minimo) : undefined,
    tempoMin: z.tempo_estimado_min != null ? String(z.tempo_estimado_min) : undefined,
    celulas: z.celulas,
    ativa: z.ativa !== false,
    ...(z.exclusao && { exclusao: true }),
  };
}

interface FaixaEdicao {
  ate: string;
  taxa: string;
  /** pedido mínimo próprio da faixa (publicado em Frete e margem); só é carregado e devolvido */
  minimo?: number;
  /** nome da região/bairro/condomínio (opcional, só exibição) */
  nome?: string;
  /** tempo estimado de entrega (min) só desta faixa (opcional) */
  tempoMin?: string;
}

const paraTexto = (n: number) => String(n).replace(".", ",");
const paraNumero = (s: string): number => Number(s.replace(",", "."));

export function EntregaPanel({ lojaId, inicial }: { lojaId: string; inicial: ConfigEntregaAdmin }) {
  const [visto, setVisto] = useState({ faixas: inicial.faixas, pedidoMinimo: inicial.pedidoMinimo });
  const [ativa, setAtiva] = useState(inicial.ativa);
  const [raio, setRaio] = useState(inicial.raioMaxKm != null ? paraTexto(inicial.raioMaxKm) : "");
  const [faixas, setFaixas] = useState<FaixaEdicao[]>(
    inicial.faixas.length > 0
      ? inicial.faixas.map((f) => ({ ate: paraTexto(f.ate_km), taxa: paraTexto(f.taxa), minimo: f.pedido_minimo, nome: f.nome, tempoMin: f.tempo_estimado_min != null ? String(f.tempo_estimado_min) : undefined }))
      : [
          { ate: "2", taxa: "5" },
          { ate: "5", taxa: "9" },
        ],
  );
  const [minimo, setMinimo] = useState(paraTexto(inicial.pedidoMinimo));
  const [acrescimo, setAcrescimo] = useState(String(inicial.acrescimoMin));
  const [zonas, setZonas] = useState<ZonaEdicao[]>(inicial.zonas.map(zonaEntregaParaEdicao));
  const [zonasAnterior, setZonasAnterior] = useState<ZonaEdicao[]>(inicial.zonasAnterior.map(zonaEntregaParaEdicao));
  const [cenarios, setCenarios] = useState<CenarioEdicao[]>(inicial.cenarios.map((c) => ({ nome: c.nome, zonas: c.zonas.map(zonaEntregaParaEdicao) })));
  const [editorAberto, setEditorAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);

  const atual = JSON.stringify([ativa, raio, faixas, minimo, acrescimo, zonas, cenarios]);
  const [salvo, setSalvo] = useState(atual);
  // sem localização, salvar de novo é o jeito de procurar pelo CEP
  const pendente = atual !== salvo || (ativa && !inicial.localizada);

  const setFaixa = (i: number, parcial: Partial<FaixaEdicao>) => setFaixas((f) => f.map((x, j) => (j === i ? { ...x, ...parcial } : x)));

  function paraZonasRaw(zs: ZonaEdicao[]) {
    return zs.map((z) => ({
      nome: z.nome.trim(),
      celulas: z.celulas,
      taxa: z.exclusao ? 0 : z.taxa.trim() ? paraNumero(z.taxa) : NaN,
      ...(z.exclusao && { exclusao: true }),
      ...(!z.exclusao && z.minimo?.trim() && { pedido_minimo: paraNumero(z.minimo) }),
      ...(!z.exclusao && z.tempoMin?.trim() && { tempo_estimado_min: Number(z.tempoMin) }),
      ativa: z.ativa,
    }));
  }

  async function salvar() {
    const lista = faixas.map((f) => ({
      ate_km: paraNumero(f.ate),
      taxa: paraNumero(f.taxa),
      ...(f.minimo !== undefined && { pedido_minimo: f.minimo }),
      ...(f.nome?.trim() && { nome: f.nome.trim() }),
      ...(f.tempoMin?.trim() && { tempo_estimado_min: Number(f.tempoMin) }),
    }));
    const listaZonas = paraZonasRaw(zonas);
    const listaCenarios = cenarios.map((c) => ({ nome: c.nome, zonas: paraZonasRaw(c.zonas) }));
    const geral = minimo.trim() ? paraNumero(minimo) : 0;
    if (ativa) {
      if (lista.length === 0 && listaZonas.length === 0) {
        setMsg({ tipo: "erro", texto: "Cadastre pelo menos uma faixa de distância ou desenhe uma área no mapa." });
        return;
      }
      if (lista.length > 0) {
        const erro = validarFaixas(lista);
        if (erro) {
          setMsg({ tipo: "erro", texto: erro });
          return;
        }
      }
      if (listaZonas.length > 0) {
        const erro = validarZonas(listaZonas);
        if (erro) {
          setMsg({ tipo: "erro", texto: erro });
          return;
        }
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
          zonas: listaZonas,
          cenarios: listaCenarios,
          pedidoMinimo: geral,
          visto,
          acrescimoMin: acrescimo.trim() ? Number(acrescimo) : 20,
        }),
      });
      const j = (await r.json().catch(() => ({}))) as {
        error?: string;
        aviso?: string | null;
        zonas?: ZonaEntrega[];
        zonasAnterior?: ZonaEntrega[];
        cenarios?: { nome: string; zonas: ZonaEntrega[] }[];
      };
      if (!r.ok) throw new Error(j.error ?? "Não deu pra salvar agora. Tente de novo.");
      setVisto({ faixas: lista, pedidoMinimo: geral });
      if (j.zonasAnterior) setZonasAnterior(j.zonasAnterior.map(zonaEntregaParaEdicao));
      setSalvo(atual);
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
    <div className="space-y-4">
      <Panel>
        <PanelHeader title="Entrega" />
        <div className="space-y-4 p-4">
          <label className="flex items-center justify-between gap-4 rounded-lg bg-admin-muted p-3">
            <span>
              <span className="block text-sm font-bold">Fazer entrega</span>
              <span className="block text-xs text-admin-muted-foreground">
                {ativa ? "O cliente escolhe Retirada ou Entrega. A sua equipe entrega." : "Desligada: a loja só aceita retirada no local."}
              </span>
            </span>
            <Switch aria-label="Fazer entrega" checked={ativa} onCheckedChange={setAtiva} />
          </label>

          {ativa && (
            <div className="space-y-5">
              <div>
                <p className="text-sm font-bold">Taxa por distância</p>
                <p className="mb-3 text-xs text-admin-muted-foreground">
                  Vale a primeira faixa que cobre a distância; acima da última, não há entrega. A distância é em linha reta, pelo CEP, e pode variar 1 a 3
                  km: deixe folga.
                </p>
                <ul className="space-y-2">
                  {faixas.map((f, i) => (
                    <li key={i} className="rounded-lg border border-admin-border p-2">
                      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
                        <label className="block space-y-1">
                          <span className="text-xs font-semibold text-admin-muted-foreground">Até (km)</span>
                          <Input inputMode="decimal" value={f.ate} onChange={(e) => setFaixa(i, { ate: e.target.value })} aria-label={`Faixa ${i + 1}: distância em km`} />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-xs font-semibold text-admin-muted-foreground">Taxa (R$)</span>
                          <Input inputMode="decimal" value={f.taxa} onChange={(e) => setFaixa(i, { taxa: e.target.value })} aria-label={`Faixa ${i + 1}: taxa em reais`} />
                        </label>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remover faixa ${i + 1}`}
                          className="size-11 text-admin-destructive md:size-9"
                          onClick={() => setFaixas((l) => l.filter((_, j) => j !== i))}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <label className="block space-y-1">
                          <span className="text-xs font-semibold text-admin-muted-foreground">Nome da região (opcional)</span>
                          <Input value={f.nome ?? ""} onChange={(e) => setFaixa(i, { nome: e.target.value })} placeholder="Ex.: Condomínio Vale Verde" aria-label={`Faixa ${i + 1}: nome da região`} />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-xs font-semibold text-admin-muted-foreground">Tempo estimado (min, opcional)</span>
                          <Input inputMode="numeric" value={f.tempoMin ?? ""} onChange={(e) => setFaixa(i, { tempoMin: e.target.value })} placeholder="Ex.: 55" aria-label={`Faixa ${i + 1}: tempo estimado em minutos`} />
                        </label>
                      </div>
                      {f.minimo !== undefined && <p className="mt-1 text-xs text-admin-muted-foreground">Mínimo desta faixa: R$ {paraTexto(f.minimo)}</p>}
                    </li>
                  ))}
                </ul>
                <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => setFaixas((l) => [...l, { ate: "", taxa: "" }])}>
                  <Plus /> Adicionar faixa
                </Button>
              </div>

              <div className="grid items-start gap-3 sm:grid-cols-3">
                <label className="block space-y-1.5">
                  <span className="text-sm font-bold">Raio máximo (km)</span>
                  <Input inputMode="decimal" value={raio} onChange={(e) => setRaio(e.target.value)} placeholder="Opcional" />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-bold">Pedido mínimo (R$)</span>
                  <Input inputMode="decimal" value={minimo} onChange={(e) => setMinimo(e.target.value)} />
                  <span className="block text-xs text-admin-muted-foreground">Só para entrega, sem contar a taxa.</span>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-bold">Tempo extra (min)</span>
                  <Input inputMode="numeric" value={acrescimo} onChange={(e) => setAcrescimo(e.target.value)} />
                </label>
              </div>
            </div>
          )}

          {ativa && !inicial.localizada && (
            <p className="text-xs text-admin-muted-foreground">Ao salvar, a localização da loja é descoberta pelo CEP cadastrado na aba Loja.</p>
          )}
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="Áreas no mapa (opcional)" />
        <div className="space-y-3 p-4">
          <p className="text-xs text-admin-muted-foreground">
            Pinte no mapa o bairro ou condomínio com um preço e tempo próprios — igual o editor do iFood. Quando o endereço do cliente cai
            numa célula pintada, essa área vence a faixa por distância.
          </p>

          {zonas.length > 0 && (
            <ul className="space-y-1.5">
              {zonas.map((z, i) => (
                <li key={i} className="flex items-center gap-2 rounded-lg border border-admin-border px-3 py-2 text-sm">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: CORES_ZONA[i % CORES_ZONA.length], opacity: z.ativa ? 1 : 0.4 }} />
                  <span className="flex-1 truncate font-bold">{z.nome || `Área ${i + 1}`}</span>
                  <span className="shrink-0 text-admin-muted-foreground">{z.taxa.trim() ? `R$ ${z.taxa}` : "sem taxa"}</span>
                  {z.tempoMin?.trim() && <span className="shrink-0 text-xs text-admin-muted-foreground">· {z.tempoMin} min</span>}
                  {z.minimo?.trim() && <span className="shrink-0 text-xs text-admin-muted-foreground">· mín R$ {z.minimo}</span>}
                  <span className="shrink-0 text-xs text-admin-muted-foreground">
                    · {z.celulas.length} célula{z.celulas.length === 1 ? "" : "s"}
                  </span>
                  {!z.ativa && <span className="shrink-0 text-xs text-admin-muted-foreground">(desativada)</span>}
                </li>
              ))}
            </ul>
          )}

          {!inicial.localizada ? (
            <p className="text-xs text-admin-muted-foreground">Salve o endereço da loja na aba Loja (com CEP) e depois salve a entrega aqui uma vez, pra liberar o mapa.</p>
          ) : !ativa ? (
            <p className="text-xs text-admin-muted-foreground">Dá pra pintar antes de ligar &quot;Fazer entrega&quot;, só não vale até lá.</p>
          ) : null}

          <Button type="button" variant="outline" onClick={() => setEditorAberto(true)} disabled={!inicial.localizada}>
            <MapPin /> {zonas.length > 0 ? "Editar áreas no mapa" : "Pintar áreas no mapa"}
          </Button>
        </div>
      </Panel>

      {editorAberto && (
        <EditorAreasEntrega
          origem={inicial.lojaLat != null && inicial.lojaLng != null ? { lat: inicial.lojaLat, lng: inicial.lojaLng } : null}
          zonasIniciais={zonas}
          zonasAnteriores={zonasAnterior}
          cenariosIniciais={cenarios}
          onFechar={() => setEditorAberto(false)}
          onSalvar={(novas, novosCenarios) => {
            setZonas(novas);
            setCenarios(novosCenarios);
            setEditorAberto(false);
          }}
        />
      )}

      {(pendente || msg) && (
        <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-2 rounded-full border border-admin-border bg-admin-card text-admin-foreground p-2 pl-5 shadow-lg max-sm:rounded-mv md:bottom-4">
          <p role="status" className="min-w-0 flex-1 text-sm font-bold">
            {msg?.texto ?? (atual !== salvo ? "Alterações não salvas" : "Falta localizar a loja")}
          </p>
          {pendente && (
            <Button variant="aceitar" className="min-h-11" onClick={salvar} disabled={salvando}>
              {salvando ? "Salvando..." : "Salvar entrega"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

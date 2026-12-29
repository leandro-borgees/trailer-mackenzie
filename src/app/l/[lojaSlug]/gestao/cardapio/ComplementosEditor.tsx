"use client";

// Editor de grupos de complementos de um produto (ex.: "Adicionais", "Escolha
// o molho"), usado dentro do diálogo de edição do cardápio. Controlado: quem
// usa guarda o rascunho e só grava ao salvar o produto.
import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ImagePlus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Switch } from "@/components/ui/shadcn/switch";
import { grupoVazio, type GrupoRascunho, type OpcaoRascunho } from "@/lib/complementos";
import { moverNaLista } from "@/lib/cardapio/ordenar";
import { cn } from "@/lib/cn";

export function ComplementosEditor({
  grupos,
  onChange,
  outrosProdutos,
}: {
  grupos: GrupoRascunho[];
  onChange: (grupos: GrupoRascunho[]) => void;
  /** produtos (menos este) com complementos, pra reaproveitar um grupo já pronto em vez de redigitar. */
  outrosProdutos?: { id: string; nome: string; grupos: GrupoRascunho[] }[];
}) {
  // grupos recolhidos (por posição); começam abertos
  const [fechados, setFechados] = useState<Set<number>>(new Set());
  const [copiarDe, setCopiarDe] = useState("");
  const comOutros = (outrosProdutos ?? []).filter((p) => p.grupos.length > 0);

  function copiarGrupo(produtoId: string, grupoIndex: number) {
    const grupo = comOutros.find((p) => p.id === produtoId)?.grupos[grupoIndex];
    if (!grupo) return;
    onChange([
      ...grupos,
      {
        nome: grupo.nome,
        minimo: grupo.minimo,
        maximo: grupo.maximo,
        opcoes: grupo.opcoes.map((o) => ({ nome: o.nome, preco: o.preco, disponivel: o.disponivel, imagem_url: o.imagem_url ?? null, limite: o.limite })),
      },
    ]);
    setCopiarDe("");
  }
  const alternar = (i: number) =>
    setFechados((atual) => {
      const n = new Set(atual);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });
  const atualizarGrupo = (i: number, campos: Partial<GrupoRascunho>) =>
    onChange(grupos.map((g, idx) => (idx === i ? { ...g, ...campos } : g)));

  const moverGrupo = (i: number, direcao: "cima" | "baixo") => onChange(moverNaLista(grupos, i, direcao));

  const atualizarOpcao = (gi: number, oi: number, campos: Partial<OpcaoRascunho>) =>
    atualizarGrupo(gi, { opcoes: grupos[gi].opcoes.map((o, idx) => (idx === oi ? { ...o, ...campos } : o)) });

  const rotulo = "mb-1 block text-xs font-bold text-admin-muted-foreground";

  return (
    <div className="space-y-3">
      <div>
        <span className="block text-sm font-semibold text-admin-foreground">Complementos</span>
        <span className="block text-xs text-admin-muted-foreground">
          Mínimo 0 = opcional.
        </span>
      </div>

      {grupos.map((g, gi) => {
        const fechado = fechados.has(gi);
        const obrigatorio = Number(g.minimo) > 0;
        return (
          <div key={g.id ?? `novo-${gi}`} className="rounded-lg border border-admin-border">
            <div className="flex items-center gap-1 pr-1">
              <button type="button" aria-expanded={!fechado} onClick={() => alternar(gi)} className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-admin-muted">
                <ChevronDown className={cn("size-4 flex-none transition-transform", fechado && "-rotate-90")} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-extrabold text-admin-foreground">{g.nome || "Grupo sem nome"}</span>
                  <span className="block text-xs text-admin-muted-foreground">
                    <b className={obrigatorio ? "text-sit-pendente" : undefined}>{obrigatorio ? "Obrigatório" : "Opcional"}</b> · escolhe até {g.maximo || "?"} · {g.opcoes.length} {g.opcoes.length === 1 ? "opção" : "opções"}
                  </span>
                </span>
              </button>
              <Button type="button" variant="ghost" size="icon" className="size-9 flex-none" disabled={gi === 0} onClick={() => moverGrupo(gi, "cima")} aria-label={`Mover grupo ${g.nome || gi + 1} pra cima`}>
                <ArrowUp className="size-4" />
              </Button>
              <Button type="button" variant="ghost" size="icon" className="size-9 flex-none" disabled={gi === grupos.length - 1} onClick={() => moverGrupo(gi, "baixo")} aria-label={`Mover grupo ${g.nome || gi + 1} pra baixo`}>
                <ArrowDown className="size-4" />
              </Button>
            </div>
            {!fechado && (
              <div className="space-y-3 border-t border-admin-border p-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_6rem]">
                  <label className="col-span-2 min-w-0 sm:col-span-1">
                    <span className={rotulo}>Nome do grupo</span>
                    <Input value={g.nome} onChange={(e) => atualizarGrupo(gi, { nome: e.target.value })} placeholder="Ex: Adicionais" />
                  </label>
                  <label>
                    <span className={rotulo}>Mínimo</span>
                    <Input type="number" min={0} step={1} value={g.minimo} onChange={(e) => atualizarGrupo(gi, { minimo: e.target.value })} />
                  </label>
                  <label>
                    <span className={rotulo}>Escolhe até</span>
                    <Input type="number" min={1} step={1} value={g.maximo} onChange={(e) => atualizarGrupo(gi, { maximo: e.target.value })} />
                  </label>
                </div>

                <ul className="space-y-2">
                  {g.opcoes.map((o, oi) => (
                    <li key={o.id ?? `nova-${oi}`} className="space-y-2 rounded-lg bg-admin-muted p-2">
                      <div className="flex gap-2">
                        <Input aria-label="Nome da opção" value={o.nome} onChange={(e) => atualizarOpcao(gi, oi, { nome: e.target.value })} placeholder="Ex: Bacon" className="min-w-0 flex-1 bg-admin-card" />
                        <Input aria-label="Preço da opção" type="text" inputMode="decimal" value={o.preco} onChange={(e) => atualizarOpcao(gi, oi, { preco: e.target.value })} placeholder="R$" className="w-24 flex-none bg-admin-card" />
                        {Number(g.maximo) > 1 && (
                          <Input
                            aria-label="Limite de repetição desta opção"
                            type="text"
                            inputMode="numeric"
                            value={o.limite ?? ""}
                            onChange={(e) => atualizarOpcao(gi, oi, { limite: e.target.value })}
                            placeholder="Limite"
                            title="Quantas vezes esta opção pode se repetir no item (opcional; vazio = só o máximo do grupo vale)"
                            className="w-20 flex-none bg-admin-card"
                          />
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-admin-border bg-admin-card px-3 text-xs font-bold text-admin-muted-foreground focus-within:ring-2 focus-within:ring-admin-ring" title={o.imagemArquivo ? o.imagemArquivo.name : "Foto do complemento (JPG ou PNG)"}>
                          <ImagePlus className="size-4" />
                          {o.imagemArquivo ? "Foto nova" : o.imagem_url ? "Foto ✓" : "Foto"}
                          <input type="file" accept="image/jpeg,image/png" aria-label={`Foto da opção ${o.nome || oi + 1}`} className="sr-only" onChange={(e) => atualizarOpcao(gi, oi, { imagemArquivo: e.target.files?.[0] ?? null })} />
                        </label>
                        <label className="flex min-h-11 cursor-pointer items-center gap-2">
                          <Switch aria-label={`Opção ${o.nome || oi + 1} disponível`} checked={o.disponivel} onCheckedChange={(v) => atualizarOpcao(gi, oi, { disponivel: v })} />
                          <span className={cn("text-xs font-bold", o.disponivel ? "text-sit-pronto" : "text-sit-erro")}>{o.disponivel ? "Disponível" : "Pausada"}</span>
                        </label>
                        <Button type="button" variant="ghost" size="icon" aria-label="Remover opção" className="ml-auto size-11 flex-none text-admin-destructive" onClick={() => atualizarGrupo(gi, { opcoes: g.opcoes.filter((_, idx) => idx !== oi) })}>
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button type="button" variant="outline" className="h-11" onClick={() => atualizarGrupo(gi, { opcoes: [...g.opcoes, { nome: "", preco: "0", disponivel: true }] })}>
                    <Plus /> Adicionar opção
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label={`Remover grupo ${g.nome || gi + 1}`}
                    className="h-11 text-admin-destructive"
                    onClick={() => {
                      setFechados(new Set());
                      onChange(grupos.filter((_, idx) => idx !== gi));
                    }}
                  >
                    <Trash2 /> Remover grupo
                  </Button>
                </div>
              </div>
            )}
          </div>
        );
      })}

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="h-11" onClick={() => onChange([...grupos, grupoVazio()])}>
          <Plus /> Adicionar grupo de complementos
        </Button>
        {comOutros.length > 0 && (
          <select
            aria-label="Copiar grupo de outro produto"
            value={copiarDe}
            onChange={(e) => {
              const [produtoId, indice] = e.target.value.split("::");
              if (produtoId && indice !== undefined) copiarGrupo(produtoId, Number(indice));
            }}
            className="h-11 min-w-0 flex-1 rounded-lg border border-admin-border bg-admin-card px-3 text-sm sm:flex-none"
          >
            <option value="">Copiar grupo de outro produto…</option>
            {comOutros.map((p) =>
              p.grupos.map((g, gi) => (
                <option key={`${p.id}::${gi}`} value={`${p.id}::${gi}`}>
                  {p.nome} · {g.nome || "Grupo sem nome"}
                </option>
              )),
            )}
          </select>
        )}
      </div>
    </div>
  );
}

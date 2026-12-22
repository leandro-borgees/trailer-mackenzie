"use client";

// Editor de grupos de complementos de um produto (ex.: "Adicionais", "Escolha
// o molho"), usado dentro do diálogo de edição do cardápio. Controlado: quem
// usa guarda o rascunho e só grava ao salvar o produto.
import { ImagePlus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Switch } from "@/components/ui/shadcn/switch";
import { grupoVazio, type GrupoRascunho, type OpcaoRascunho } from "@/lib/complementos";

export function ComplementosEditor({ grupos, onChange }: { grupos: GrupoRascunho[]; onChange: (grupos: GrupoRascunho[]) => void }) {
  const atualizarGrupo = (i: number, campos: Partial<GrupoRascunho>) =>
    onChange(grupos.map((g, idx) => (idx === i ? { ...g, ...campos } : g)));

  const atualizarOpcao = (gi: number, oi: number, campos: Partial<OpcaoRascunho>) =>
    atualizarGrupo(gi, { opcoes: grupos[gi].opcoes.map((o, idx) => (idx === oi ? { ...o, ...campos } : o)) });

  const rotulo = "mb-1 block text-[11px] font-bold text-admin-muted-foreground";

  return (
    <div className="space-y-3">
      <div>
        <span className="block text-sm font-semibold text-admin-foreground">Complementos</span>
        <span className="block text-xs text-admin-muted-foreground">
          Opções que o cliente escolhe ao pedir (adicionais, molhos, ponto da carne...). Mínimo 0 = opcional; mínimo 1 ou mais = obrigatório.
        </span>
      </div>

      {grupos.map((g, gi) => (
        <div key={g.id ?? `novo-${gi}`} className="space-y-3 rounded-md border border-admin-border p-3">
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <label className={rotulo}>Nome do grupo</label>
              <Input value={g.nome} onChange={(e) => atualizarGrupo(gi, { nome: e.target.value })} placeholder="Ex: Adicionais" />
            </div>
            <div className="w-20">
              <label className={rotulo}>Mínimo</label>
              <Input type="number" min={0} step={1} value={g.minimo} onChange={(e) => atualizarGrupo(gi, { minimo: e.target.value })} />
            </div>
            <div className="w-20">
              <label className={rotulo}>Máximo</label>
              <Input type="number" min={1} step={1} value={g.maximo} onChange={(e) => atualizarGrupo(gi, { maximo: e.target.value })} />
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={`Remover grupo ${g.nome || gi + 1}`}
              className="flex-none text-admin-destructive"
              onClick={() => onChange(grupos.filter((_, idx) => idx !== gi))}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>

          <div className="space-y-2">
            {g.opcoes.map((o, oi) => (
              <div key={o.id ?? `nova-${oi}`} className="flex items-center gap-2">
                <Input
                  aria-label="Nome da opção"
                  value={o.nome}
                  onChange={(e) => atualizarOpcao(gi, oi, { nome: e.target.value })}
                  placeholder="Ex: Bacon"
                  className="min-w-0 flex-1"
                />
                <Input
                  aria-label="Preço da opção"
                  type="number"
                  min={0}
                  step="0.01"
                  value={o.preco}
                  onChange={(e) => atualizarOpcao(gi, oi, { preco: e.target.value })}
                  placeholder="R$"
                  className="w-24 flex-none"
                />
                <label className="flex size-9 flex-none cursor-pointer items-center justify-center overflow-hidden rounded-md border border-admin-border" title={o.imagemArquivo ? o.imagemArquivo.name : "Foto do complemento (JPG ou PNG)"}>
                  {o.imagemArquivo || o.imagem_url ? <span className={`text-[10px] font-bold ${o.imagemArquivo ? "text-admin-primary" : "text-admin-muted-foreground"}`}>{o.imagemArquivo ? "Nova" : "Foto ✓"}</span> : <ImagePlus className="size-4" />}
                  <input type="file" accept="image/jpeg,image/png" aria-label={`Foto da opção ${o.nome || oi + 1}`} className="hidden" onChange={(e) => atualizarOpcao(gi, oi, { imagemArquivo: e.target.files?.[0] ?? null })} />
                </label>
                <Switch
                  aria-label={`Opção ${o.nome || oi + 1} disponível`}
                  checked={o.disponivel}
                  onCheckedChange={(v) => atualizarOpcao(gi, oi, { disponivel: v })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Remover opção"
                  className="flex-none text-admin-destructive"
                  onClick={() => atualizarGrupo(gi, { opcoes: g.opcoes.filter((_, idx) => idx !== oi) })}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => atualizarGrupo(gi, { opcoes: [...g.opcoes, { nome: "", preco: "0", disponivel: true }] })}
              className="text-xs font-bold text-admin-primary underline"
            >
              + Adicionar opção
            </button>
          </div>
        </div>
      ))}

      <Button type="button" variant="outline" className="h-10" onClick={() => onChange([...grupos, grupoVazio()])}>
        <Plus /> Adicionar grupo de complementos
      </Button>
    </div>
  );
}

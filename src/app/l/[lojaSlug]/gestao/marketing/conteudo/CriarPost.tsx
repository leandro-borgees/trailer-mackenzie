"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Download, Loader2, Share2, Sparkles } from "lucide-react";
import { EmptyState, Panel, Segmented } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Textarea } from "@/components/ui/shadcn/textarea";
import { useToast } from "@/components/ui/toast/toast-context";
import { desenhar, familiaDaArte } from "./arte";

interface Produto {
  id: string;
  nome: string;
  foto: string | null;
  preco: string;
  precoAntigo: string | null;
}

const CHAMADAS = ["Novidade", "Oferta de hoje", "O mais pedido", "Peça já"];

export function CriarPost({ lojaSlug, nomeLoja, cor, produtos, comIa }: { lojaSlug: string; nomeLoja: string; cor: string; produtos: Produto[]; comIa: boolean }) {
  const [id, setId] = useState(produtos[0]?.id ?? "");
  const [formato, setFormato] = useState("Feed");
  const [chamada, setChamada] = useState(produtos[0]?.precoAntigo ? "Oferta de hoje" : "Peça já");
  const [mostrarPreco, setMostrarPreco] = useState(true);
  const [escrita, setEscrita] = useState<{ para: string; texto: string } | null>(null);
  const [link, setLink] = useState("");
  const [semFoto, setSemFoto] = useState(false);
  const [escrevendo, setEscrevendo] = useState(false);
  const [podeCompartilhar, setPodeCompartilhar] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { mostrarToast } = useToast();
  const p = produtos.find((x) => x.id === id);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- só existem no navegador */
    setLink(`${location.origin}/l/${lojaSlug}/cardapio`);
    setPodeCompartilhar(typeof navigator.canShare === "function" && navigator.canShare({ files: [new File([""], "p.png", { type: "image/png" })] }));
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [lojaSlug]);

  const pintar = useCallback(
    (foto: HTMLImageElement | null) => {
      if (!canvas.current || !p) return;
      desenhar(canvas.current, { formato: formato === "Feed" ? "feed" : "story", chamada, nome: p.nome, preco: mostrarPreco ? p.preco : "", precoAntigo: mostrarPreco ? p.precoAntigo : null, loja: nomeLoja, cor, foto });
    },
    [p, formato, chamada, mostrarPreco, nomeLoja, cor],
  );

  useEffect(() => {
    let vale = true;
    pintar(null);
    let fotoPronta: HTMLImageElement | null = null;
    // o canvas não redesenha sozinho quando a fonte chega
    if (canvas.current) {
      const familia = familiaDaArte(canvas.current);
      Promise.all([500, 700, 800].map((peso) => document.fonts.load(`${peso} 40px ${familia}`)))
        .then(() => vale && pintar(fotoPronta))
        .catch(() => {});
    }
    if (p?.foto) {
      const img = new Image();
      // sem isto o navegador não deixa baixar o desenho
      img.crossOrigin = "anonymous";
      img.onload = () => {
        if (!vale) return;
        setSemFoto(false);
        fotoPronta = img;
        pintar(img);
      };
      img.onerror = () => vale && setSemFoto(true);
      img.src = p.foto;
    }
    return () => {
      vale = false;
    };
  }, [pintar, p]);

  if (!p) return <EmptyState illustration="menu" title="Nenhum produto publicado" description="Cadastre um produto no Cardápio para criar o post dele." />;

  const sugestao = `${chamada}! ${p.nome}${mostrarPreco ? ` por ${p.preco}` : ""}.\nPeça pelo nosso cardápio: ${link}\n\n#delivery #peçaonline`;
  const legenda = escrita?.para === p.id ? escrita.texto : sugestao;

  const arquivo = () =>
    new Promise<File>((ok, falhou) => canvas.current!.toBlob((b) => (b ? ok(new File([b], `post-${formato.toLowerCase()}.png`, { type: "image/png" })) : falhou(new Error("sem imagem"))), "image/png"));

  const baixar = async () => {
    const f = await arquivo();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(f);
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const copiar = async (texto: string, o: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      mostrarToast(`${o} copiado`);
    } catch {
      mostrarToast("Não consegui copiar. Selecione e copie à mão.", "erro");
    }
  };
  const compartilhar = async () => {
    try {
      // o Instagram ignora o texto enviado junto: a legenda vai copiada
      await navigator.clipboard.writeText(legenda).catch(() => {});
      await navigator.share({ files: [await arquivo()] });
    } catch {}
  };
  const escrever = async () => {
    setEscrevendo(true);
    try {
      const r = await fetch("/api/conteudo/legenda", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: lojaSlug, produtoId: p.id, preco: mostrarPreco ? p.preco : "", chamada }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Não consegui escrever agora.");
      setEscrita({ para: p.id, texto: `${d.legenda}\n\n${link}` });
    } catch (e) {
      mostrarToast(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Sem conexão.", "erro");
    } finally {
      setEscrevendo(false);
    }
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_minmax(0,400px)]">
      <Panel className="space-y-4 p-4 md:p-5">
        <div className="space-y-1.5">
          <Label htmlFor="produto">Produto</Label>
          <select id="produto" value={id} onChange={(e) => setId(e.target.value)} className="h-11 w-full rounded-lg border border-admin-input bg-admin-card px-3 text-base">
            {produtos.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nome}
              </option>
            ))}
          </select>
          {(!p.foto || semFoto) && <p className="text-xs font-semibold text-sit-preparo">{p.foto ? "Não consegui usar a foto deste produto." : "Este produto está sem foto. A arte fica melhor com uma."}</p>}
        </div>
        <Segmented items={["Feed", "Story"]} value={formato} onChange={setFormato} />
        <div className="space-y-1.5">
          <Label htmlFor="chamada">Chamada</Label>
          <Input id="chamada" value={chamada} maxLength={24} onChange={(e) => setChamada(e.target.value)} className="h-11" />
          <div className="flex flex-wrap gap-2">
            {CHAMADAS.map((c) => (
              <button key={c} type="button" onClick={() => setChamada(c)} className="min-h-11 rounded-full border border-admin-border px-3 text-sm font-bold">
                {c}
              </button>
            ))}
          </div>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
          <input type="checkbox" className="size-5 accent-(--mv-acao)" checked={mostrarPreco} onChange={(e) => setMostrarPreco(e.target.checked)} /> Mostrar o preço
        </label>
        <div className="space-y-1.5">
          <Label htmlFor="legenda">Legenda</Label>
          <Textarea id="legenda" rows={6} value={legenda} onChange={(e) => setEscrita({ para: p.id, texto: e.target.value })} />
          <div className="flex flex-wrap gap-2">
            {comIa && (
              <Button type="button" variant="outline" className="h-11" onClick={escrever} disabled={escrevendo}>
                {escrevendo ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Escrever com IA
              </Button>
            )}
            <Button type="button" variant="outline" className="h-11" onClick={() => copiar(legenda, "Legenda")}>
              <Copy className="size-4" /> Copiar legenda
            </Button>
            <Button type="button" variant="outline" className="h-11" onClick={() => copiar(link, "Link")}>
              <Copy className="size-4" /> Copiar link do cardápio
            </Button>
          </div>
        </div>
      </Panel>
      <div className="space-y-3">
        <canvas ref={canvas} role="img" aria-label={`Prévia do post de ${p.nome}`} className="mx-auto block max-h-[70vh] w-auto max-w-full rounded-xl border border-admin-border" />
        <div className="flex gap-2">
          {podeCompartilhar && (
            <Button type="button" className="h-11 flex-1" onClick={compartilhar}>
              <Share2 className="size-4" /> Postar pelo celular
            </Button>
          )}
          <Button type="button" variant={podeCompartilhar ? "outline" : "default"} className="h-11 flex-1" onClick={() => baixar().catch(() => mostrarToast("Não consegui gerar a imagem.", "erro"))}>
            <Download className="size-4" /> Baixar imagem
          </Button>
        </div>
      </div>
    </div>
  );
}

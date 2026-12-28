"use client";

/* eslint-disable @next/next/no-img-element */
import { Camera, Check, Eye, Loader2, MapPin, MessageCircle, ShoppingBag, Sparkles, Upload, Video, X } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Textarea } from "@/components/ui/shadcn/textarea";
import { CANAIS, DIVULGA, FORMATOS, GENEROS, LIMITES, OBJETIVOS, RASCUNHO, validarRascunho, type Canal, type Formato, type Interesse, type Objetivo, type Rascunho } from "@/lib/ads/campanha";
import { formatMoney } from "@/lib/format";
import { capaDoVideo, enviarArquivo, enviarFoto, fotoAceita, MB_MAXIMO } from "./arquivos";
import { Previa } from "./Previa";
import { api, cartao, seletor, type Loja } from "./tipos";

const PASSOS = ["Objetivo", "Público", "Anúncio", "Onde", "Investimento"];
const SOBRE: Record<Objetivo, { icone: typeof Eye; texto: string }> = {
  pedidos: { icone: ShoppingBag, texto: "Mostra para quem tem mais chance de comprar." },
  visitas: { icone: MapPin, texto: "Leva gente para o seu cardápio." },
  conhecer: { icone: Eye, texto: "Mostra a loja para o maior número de pessoas perto." },
  whatsapp: { icone: MessageCircle, texto: "O toque no anúncio abre a conversa com a loja." },
};
const VALORES = [30, 50, 100, 200];
const EXEMPLOS = ["Divulgar meu hambúrguer na sexta à noite", "Ficar conhecido no bairro gastando R$ 50", "Anunciar minha promoção para famílias"];

interface Props {
  lojaId: string;
  lojaSlug: string;
  nomeLoja: string;
  loja: Loja;
  onFechar: () => void;
  onCriada: (c: { id: string; nome: string; total: number; dias: number }) => void;
}

function Opcao({ marcada, onClick, disabled, children }: { marcada: boolean; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={marcada} disabled={disabled} onClick={onClick}
      className={`relative min-h-11 rounded-2xl border p-4 text-left text-sm transition-colors disabled:opacity-50 ${marcada ? "border-admin-primary bg-admin-secondary ring-1 ring-admin-primary" : "border-admin-border hover:bg-admin-secondary"}`}>
      {marcada && <Check className="absolute right-3 top-3 size-4" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function CriarCampanha({ lojaId, lojaSlug, nomeLoja, loja, onFechar, onCriada }: Props) {
  const [r, setR] = useState<Rascunho>(RASCUNHO);
  const [passo, setPasso] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [fazendo, setFazendo] = useState<"ia" | "midia" | "criar" | "interesses" | null>(null);
  const [aviso, setAviso] = useState("");
  const [pedido, setPedido] = useState("");
  const [videoLocal, setVideoLocal] = useState<string>();
  const [instagram, setInstagram] = useState<boolean | null>(null);
  const [termo, setTermo] = useState("");
  const [achados, setAchados] = useState<Interesse[]>([]);
  const mudar = (m: Partial<Rascunho>) => setR((antes) => ({ ...antes, ...m }));

  const fotoDoProduto = (id: string | null) => loja.produtos.find((p) => p.id === id)?.imagem_url ?? "";
  const fotoDaPromocao = (id: string) => {
    const promo = loja.promocoes.find((p) => p.id === id);
    if (!promo) return "";
    return fotoDoProduto(promo.produto_id) || (loja.produtos.find((p) => p.categoria === promo.categoria && p.imagem_url)?.imagem_url ?? "");
  };
  // foto que acompanha o que foi escolhido pra divulgar
  const fotoDe = (x: Pick<Rascunho, "divulga" | "produtoId" | "promocaoId">) =>
    x.divulga === "produto" ? fotoDoProduto(x.produtoId) : x.divulga === "promocao" ? fotoDaPromocao(x.promocaoId) : x.divulga === "loja" ? (loja.fotosDaLoja[0] ?? "") : "";
  const divulgar = (m: Partial<Rascunho>) =>
    setR((antes) => {
      const novo = { ...antes, ...m };
      return { ...novo, imagem: novo.midia === "video" ? novo.imagem : fotoDe(novo) };
    });

  async function tentar(tipo: NonNullable<typeof fazendo>, acao: () => Promise<void>) {
    setFazendo(tipo);
    setErro(null);
    try {
      await acao();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu certo agora. Tente de novo.");
    }
    setFazendo(null);
    setAviso("");
  }

  const buscar = (q: string) => api<{ interesses: Interesse[] }>("/api/anuncios", { lojaId, acao: "interesses", termo: q }).then((x) => x.interesses);

  const montarComIa = () =>
    tentar("ia", async () => {
      const s = await api<{ rascunho: Partial<Rascunho>; interesses: string[] }>("/api/anuncios/sugestao", { lojaId, pedido });
      // a IA sugere o tema; o identificador do interesse vem sempre da busca da Meta
      const interesses = (await Promise.all(s.interesses.map((n) => buscar(n).then((l) => l[0]).catch(() => undefined)))).filter((i): i is Interesse => Boolean(i));
      setR((antes) => {
        const novo = { ...antes, ...s.rascunho, ...(interesses.length && { interesses }) };
        return { ...novo, imagem: novo.midia === "video" ? novo.imagem : fotoDe(novo) || novo.imagem };
      });
      setPasso(2);
    });

  const escreverTexto = () =>
    tentar("ia", async () => {
      const oQue =
        r.divulga === "produto" ? loja.produtos.find((p) => p.id === r.produtoId)?.nome
        : r.divulga === "promocao" ? loja.promocoes.find((p) => p.id === r.promocaoId)?.nome
        : r.divulga === "loja" ? "a loja" : pedido;
      const s = await api<{ rascunho: Partial<Rascunho> }>("/api/anuncios/sugestao", { lojaId, pedido: `Escreva o texto do anúncio para divulgar ${oQue || "a loja"}. Objetivo: ${OBJETIVOS[r.objetivo]}.` });
      if (!s.rascunho.texto) throw new Error("Não consegui escrever agora. Tente de novo.");
      mudar({ texto: s.rascunho.texto });
    });

  const escolherFoto = (arquivo: File) => tentar("midia", async () => mudar({ imagem: await enviarFoto(lojaId, arquivo) }));

  const escolherVideo = (arquivo: File) =>
    tentar("midia", async () => {
      if (arquivo.size > MB_MAXIMO * 1024 * 1024) throw new Error(`O vídeo pode ter até ${MB_MAXIMO} MB.`);
      mudar({ videoId: "", imagem: "" });
      setAviso("Enviando o vídeo...");
      const capa = await capaDoVideo(arquivo);
      const [url, imagem] = await Promise.all([enviarArquivo(lojaId, arquivo, arquivo.type === "video/quicktime" ? "mov" : "mp4"), enviarArquivo(lojaId, capa, "jpg")]);
      setVideoLocal(URL.createObjectURL(arquivo));
      mudar({ imagem });
      const { videoId } = await api<{ videoId: string }>("/api/anuncios", { lojaId, acao: "video", url });
      setAviso("A Meta está preparando o vídeo...");
      for (let i = 0; i < 45; i++) {
        const { status } = await api<{ status: string }>("/api/anuncios", { lojaId, acao: "video-status", videoId });
        if (status === "pronto") return mudar({ videoId });
        if (status === "erro") break;
        await new Promise((ok) => setTimeout(ok, 4000));
      }
      throw new Error("A Meta não conseguiu preparar o vídeo. Envie de novo ou use outro.");
    });

  async function conferirInstagram() {
    if (instagram === null) {
      const sim = await api<{ instagram: boolean }>("/api/anuncios", { lojaId, acao: "identidade" }).then((x) => x.instagram).catch(() => false);
      setInstagram(sim);
      if (!sim) mudar({ canais: "facebook" });
    }
  }

  async function irPara(n: number) {
    setErro(null);
    setPasso(n);
    if (n === 3) await conferirInstagram();
  }

  const fotoRapida = (arquivo: File) =>
    tentar("midia", async () => mudar({ midia: "foto", videoId: "", divulga: r.produtoId ? "produto" : "outro", imagem: await enviarFoto(lojaId, arquivo) }));

  // foto (ou a do produto) e valor: o resto vem preenchido e o lojista só confere
  const montarRapido = () =>
    tentar("ia", async () => {
      const produto = loja.produtos.find((p) => p.id === r.produtoId);
      const s = await api<{ rascunho: Partial<Rascunho> }>("/api/anuncios/sugestao", { lojaId, pedido: `Anúncio para vender ${produto?.nome ?? "o que está na foto"}. Escreva o texto e o nome.` }).catch((e: Error) => {
        setErro(`${e.message} Escreva o texto no passo Anúncio.`);
        return null;
      });
      mudar({
        nome: s?.rascunho.nome ?? produto?.nome ?? "Anúncio rápido",
        texto: s?.rascunho.texto ?? r.texto,
        divulga: produto ? "produto" : "outro",
        imagem: r.imagem || (produto?.imagem_url ?? ""),
      });
      await conferirInstagram();
      setPasso(s ? 4 : 2);
    });

  const criar = () =>
    tentar("criar", async () => {
      const invalido = validarRascunho(r);
      if (invalido) throw new Error(invalido);
      const rascunho = { ...r, imagem: await fotoAceita(lojaId, r.imagem) };
      const c = await api<{ id: string; nome: string }>("/api/anuncios", { lojaId, acao: "criar", rascunho });
      onCriada({ ...c, total: r.total, dias: r.dias });
    });

  const promo = loja.promocoes.find((p) => p.id === r.promocaoId);
  // referência fixa do momento em que a tela abriu
  const [abriuEm] = useState(() => Date.now());
  const promoAcabaAntes = r.divulga === "promocao" && promo?.fim && Date.parse(promo.fim) < abriuEm + r.dias * 86_400_000;
  const ocupado = fazendo !== null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Nova campanha</h2>
        <Button className="h-11" variant="outline" onClick={onFechar}><X className="size-4" /> Fechar</Button>
      </div>

      <ol className="grid grid-cols-5 gap-1" aria-label="Passos">
        {PASSOS.map((nome, i) => (
          <li key={nome}>
            <button type="button" aria-current={i === passo ? "step" : undefined} onClick={() => void irPara(i)} className="flex min-h-11 w-full flex-col items-start gap-1 text-left">
              <span className={`h-1 w-full rounded-full ${i <= passo ? "bg-admin-primary" : "bg-admin-muted"}`} />
              <span className={`truncate text-xs ${i === passo ? "font-bold" : ""}`}><span className="hidden sm:inline">{i + 1}. </span>{nome}</span>
            </button>
          </li>
        ))}
      </ol>

      {erro && <p role="alert" className="text-sm font-semibold text-admin-destructive">{erro}</p>}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          {passo === 0 && (
            <>
              <section className={cartao}>
                <h3 className="flex items-center gap-2 font-bold"><Camera className="size-4" /> Anúncio rápido</h3>
                <div className="grid gap-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
                  <label className="relative flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-2xl border border-dashed border-admin-border p-3 text-center text-sm font-bold">
                    {r.imagem ? <img src={r.imagem} alt="Foto do anúncio" className="absolute inset-0 size-full object-cover" /> : fazendo === "midia" ? <Loader2 className="size-6 animate-spin" /> : <><Camera className="size-6" /> Foto do lanche</>}
                    <input type="file" accept="image/*" aria-label="Foto do lanche" className="sr-only" disabled={ocupado} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void fotoRapida(f); }} />
                  </label>
                  <div className="space-y-3">
                    <select aria-label="Qual produto é" className={seletor} value={r.produtoId} onChange={(e) => divulgar({ produtoId: e.target.value, divulga: "produto" })}>
                      <option value="">Qual produto é? (opcional)</option>
                      {loja.produtos.map((p) => <option key={p.id} value={p.id}>{p.nome} · {formatMoney(p.preco)}</option>)}
                    </select>
                    <div className="grid grid-cols-4 gap-2">
                      {VALORES.map((v) => <Opcao key={v} marcada={r.total === v} onClick={() => mudar({ total: v })}><span className="font-bold tabular-nums">R$ {v}</span></Opcao>)}
                    </div>
                    <Button className="h-11 w-full" disabled={ocupado || (!r.imagem && !fotoDoProduto(r.produtoId))} aria-busy={fazendo === "ia"} onClick={() => void montarRapido()}>
                      {fazendo === "ia" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Montar anúncio
                    </Button>
                  </div>
                </div>
              </section>
              <section className={cartao}>
                <h3 className="flex items-center gap-2 font-bold"><Sparkles className="size-4" /> Montar com IA</h3>
                <Textarea aria-label="O que você quer anunciar" placeholder="O que você quer anunciar?" maxLength={600} value={pedido} onChange={(e) => setPedido(e.target.value)} />
                <div className="flex flex-wrap gap-2">
                  {EXEMPLOS.map((e) => <button key={e} type="button" onClick={() => setPedido(e)} className="min-h-11 rounded-full border border-admin-border px-4 text-left text-xs">{e}</button>)}
                </div>
                <Button className="h-11" disabled={ocupado || !pedido.trim()} aria-busy={fazendo === "ia"} onClick={() => void montarComIa()}>
                  {fazendo === "ia" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Montar campanha
                </Button>
              </section>
              <section className={cartao}>
                <h3 className="font-bold">Qual é o objetivo?</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(Object.keys(OBJETIVOS) as Objetivo[]).map((o) => {
                    const Icone = SOBRE[o].icone;
                    return (
                      <Opcao key={o} marcada={r.objetivo === o} disabled={(o === "pedidos" && !loja.temPixel) || (o === "whatsapp" && !loja.whatsapp)} onClick={() => mudar({ objetivo: o })}>
                        <Icone className="mb-3 size-6" aria-hidden="true" />
                        <span className="block font-bold">{OBJETIVOS[o]}</span>
                        <span className="block text-xs">{SOBRE[o].texto}</span>
                      </Opcao>
                    );
                  })}
                </div>
                {!loja.whatsapp && <p className="text-xs">Pedidos no WhatsApp aguarda a liberação da Meta.</p>}
                {!loja.temPixel && <p className="text-xs">Mais pedidos precisa do Pixel da loja, em <Link className="underline" href={`/l/${lojaSlug}/gestao/integracoes`}>Integrações</Link>.</p>}
              </section>
            </>
          )}

          {passo === 1 && (
            <section className={cartao}>
              <h3 className="font-bold">Quem você quer atingir?</h3>
              <Label className="block space-y-2">
                <span className="flex justify-between"><span>Distância da loja</span><span className="font-bold tabular-nums">{r.raioKm} km</span></span>
                <input type="range" min={LIMITES.raioMin} max={30} value={Math.min(r.raioKm, 30)} onChange={(e) => mudar({ raioKm: Number(e.target.value) })} className="h-11 w-full accent-admin-primary" />
              </Label>
              <div className="grid grid-cols-2 gap-3">
                {([["idadeMin", "Idade de"], ["idadeMax", "até"]] as const).map(([campo, rotulo]) => (
                  <Label key={campo} className="space-y-1">{rotulo}
                    <Input className="h-11" type="number" min={LIMITES.idadeMin} max={LIMITES.idadeMax} value={r[campo]} onChange={(e) => mudar({ [campo]: Number(e.target.value) })} />
                  </Label>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2" role="group" aria-label="Gênero">
                {(Object.keys(GENEROS) as Rascunho["genero"][]).map((g) => <Opcao key={g} marcada={r.genero === g} onClick={() => mudar({ genero: g })}><span className="font-bold">{GENEROS[g]}</span></Opcao>)}
              </div>
              <div className="space-y-2">
                <Label htmlFor="interesse">Interesses (opcional)</Label>
                <div className="flex gap-2">
                  <Input id="interesse" className="h-11" placeholder="pizza, hambúrguer..." value={termo} onChange={(e) => setTermo(e.target.value)} />
                  <Button className="h-11" variant="outline" disabled={ocupado || termo.trim().length < 2} onClick={() => void tentar("interesses", async () => setAchados(await buscar(termo)))}>Buscar</Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {r.interesses.map((i) => (
                    <button key={i.id} type="button" onClick={() => mudar({ interesses: r.interesses.filter((x) => x.id !== i.id) })} className="flex min-h-11 items-center gap-1 rounded-full bg-admin-primary px-4 text-xs font-bold text-admin-primary-foreground">
                      {i.name} <X className="size-3" aria-label="tirar" />
                    </button>
                  ))}
                  {achados.filter((a) => !r.interesses.some((i) => i.id === a.id)).map((a) => (
                    <button key={a.id} type="button" disabled={r.interesses.length >= 5} onClick={() => mudar({ interesses: [...r.interesses, a] })} className="min-h-11 rounded-full border border-admin-border px-4 text-xs">+ {a.name}</button>
                  ))}
                </div>
              </div>
            </section>
          )}

          {passo === 2 && (
            <section className={cartao}>
              <h3 className="font-bold">O que você vai divulgar?</h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(Object.keys(DIVULGA) as Rascunho["divulga"][]).map((d) => (
                  <Opcao key={d} marcada={r.divulga === d} disabled={d === "promocao" && !loja.promocoes.length} onClick={() => divulgar({ divulga: d })}><span className="font-bold">{DIVULGA[d]}</span></Opcao>
                ))}
              </div>
              {r.divulga === "produto" && (
                <select aria-label="Produto" className={seletor} value={r.produtoId} onChange={(e) => divulgar({ produtoId: e.target.value })}>
                  <option value="">Escolha o produto</option>
                  {loja.produtos.map((p) => <option key={p.id} value={p.id}>{p.nome} · {formatMoney(p.preco)}</option>)}
                </select>
              )}
              {r.divulga === "promocao" && (
                <select aria-label="Promoção" className={seletor} value={r.promocaoId} onChange={(e) => divulgar({ promocaoId: e.target.value })}>
                  <option value="">Escolha a promoção</option>
                  {loja.promocoes.map((p) => <option key={p.id} value={p.id}>{p.nome} · {p.percentual}%</option>)}
                </select>
              )}
              {promoAcabaAntes && <p className="text-sm font-semibold text-admin-destructive">Essa promoção acaba antes do fim da campanha.</p>}

              <div className="grid grid-cols-2 gap-2">
                <Opcao marcada={r.midia === "foto"} onClick={() => mudar({ midia: "foto", videoId: "", imagem: fotoDe(r) })}><Camera className="mb-1 size-5" /><span className="font-bold">Foto</span></Opcao>
                <Opcao marcada={r.midia === "video"} onClick={() => mudar({ midia: "video", imagem: "" })}><Video className="mb-1 size-5" /><span className="font-bold">Vídeo</span></Opcao>
              </div>
              {r.midia === "foto" && loja.fotosDaLoja.length > 0 && r.divulga === "loja" && (
                <div className="flex gap-2">
                  {loja.fotosDaLoja.map((u) => (
                    <button key={u} type="button" aria-pressed={r.imagem === u} onClick={() => mudar({ imagem: u })} className={`size-16 overflow-hidden rounded-xl border-2 ${r.imagem === u ? "border-admin-primary" : "border-transparent"}`}><img src={u} alt="Foto da loja" className="size-full object-cover" /></button>
                  ))}
                </div>
              )}
              <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-admin-border p-4 text-center text-sm font-bold">
                {fazendo === "midia" ? <Loader2 className="size-5 animate-spin" /> : <Upload className="size-5" />}
                {aviso || (r.midia === "video" ? (r.videoId ? "Vídeo pronto. Trocar" : `Enviar vídeo (MP4 até ${MB_MAXIMO} MB)`) : "Enviar outra foto")}
                <input type="file" className="sr-only" disabled={ocupado} accept={r.midia === "video" ? "video/mp4,video/quicktime" : "image/*"}
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void (r.midia === "video" ? escolherVideo(f) : escolherFoto(f)); }} />
              </label>

              <Label className="block space-y-1">Texto do anúncio
                <Textarea maxLength={500} rows={4} value={r.texto} onChange={(e) => mudar({ texto: e.target.value })} />
              </Label>
              <Button className="h-11" variant="outline" disabled={ocupado} aria-busy={fazendo === "ia"} onClick={() => void escreverTexto()}>
                {fazendo === "ia" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Escrever com IA
              </Button>
            </section>
          )}

          {passo === 3 && (
            <section className={cartao}>
              <h3 className="font-bold">Onde vai aparecer?</h3>
              <div className="grid gap-2 sm:grid-cols-3">
                {(Object.keys(CANAIS) as Canal[]).map((c) => (
                  <Opcao key={c} marcada={r.canais === c} disabled={c !== "facebook" && instagram === false} onClick={() => mudar({ canais: c })}><span className="font-bold">{CANAIS[c]}</span></Opcao>
                ))}
              </div>
              {instagram === false && <p className="text-xs">O Instagram não está disponível para a Página escolhida.</p>}
              <div className="grid grid-cols-3 gap-2" role="group" aria-label="Formatos">
                {(Object.keys(FORMATOS) as Formato[]).map((f) => (
                  <Opcao key={f} marcada={r.formatos.includes(f)} onClick={() => mudar({ formatos: r.formatos.includes(f) ? r.formatos.filter((x) => x !== f) : [...r.formatos, f] })}><span className="font-bold">{FORMATOS[f]}</span></Opcao>
                ))}
              </div>
            </section>
          )}

          {passo === 4 && (
            <section className={cartao}>
              <h3 className="font-bold">Quanto e por quanto tempo?</h3>
              <div className="grid grid-cols-4 gap-2">
                {VALORES.map((v) => <Opcao key={v} marcada={r.total === v} onClick={() => mudar({ total: v })}><span className="font-bold tabular-nums">R$ {v}</span></Opcao>)}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Label className="space-y-1">Valor total (R$)
                  <Input className="h-11" type="number" min={LIMITES.diaMin} inputMode="numeric" value={r.total || ""} onChange={(e) => mudar({ total: Number(e.target.value) })} />
                </Label>
                <Label className="space-y-1">Duração (dias)
                  <Input className="h-11" type="number" min={1} max={LIMITES.diasMax} inputMode="numeric" value={r.dias || ""} onChange={(e) => mudar({ dias: Number(e.target.value) })} />
                </Label>
              </div>
              <Label className="block space-y-1">Nome da campanha
                <Input className="h-11" maxLength={80} value={r.nome} onChange={(e) => mudar({ nome: e.target.value })} />
              </Label>
              <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-admin-secondary p-4 text-sm">
                {([["Objetivo", OBJETIVOS[r.objetivo]], ["Público", `${r.idadeMin} a ${r.idadeMax} anos · ${r.raioKm} km`], ["Onde", CANAIS[r.canais]], ["Formatos", r.formatos.map((f) => FORMATOS[f]).join(", ")]] as const).map(([a, b]) => (
                  <div key={a}><dt className="text-xs">{a}</dt><dd className="font-bold">{b}</dd></div>
                ))}
              </dl>
              {r.total > 0 && r.dias > 0 && <p className="text-sm font-bold tabular-nums">Gasta no máximo {formatMoney(r.total)} em {r.dias} dias, cerca de {formatMoney(r.total / r.dias)} por dia.</p>}
            </section>
          )}

          <div className="flex justify-between gap-3">
            <Button className="h-11" variant="outline" disabled={passo === 0} onClick={() => void irPara(passo - 1)}>Voltar</Button>
            {passo < 4 ? (
              <Button className="h-11" disabled={fazendo === "midia"} onClick={() => void irPara(passo + 1)}>Continuar</Button>
            ) : (
              <Button className="h-11" disabled={ocupado} aria-busy={fazendo === "criar"} onClick={() => void criar()}>
                {fazendo === "criar" && <Loader2 className="size-4 animate-spin" />} Criar pausada
              </Button>
            )}
          </div>
        </div>

        <aside className="lg:sticky lg:top-20"><Previa r={r} loja={nomeLoja} videoLocal={videoLocal} /></aside>
      </div>
    </div>
  );
}

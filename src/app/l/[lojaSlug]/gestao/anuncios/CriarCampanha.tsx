"use client";

/* eslint-disable @next/next/no-img-element */
import { usePassoNaUrl } from "@/components/admin/usePassoNaUrl";
import { Camera, Check, Eye, Loader2, MapPin, MessageCircle, Percent, ShoppingBag, PenLine, Store, Ticket, TriangleAlert, Upload, Utensils, Video, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Textarea } from "@/components/ui/shadcn/textarea";
import { avisos, CANAIS, DIVULGA, emDias, erroNoPasso, FORMATOS, GENEROS, LIMITES, MODELOS_PADRAO, OBJETIVOS, RASCUNHO, type Canal, type Formato, type Interesse, type Objetivo, type Rascunho } from "@/lib/ads/campanha";
import { textoDoCupom } from "@/lib/fidelidade/calculo";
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
const EXEMPLOS = ["Divulgar meu hambúrguer na sexta à noite", "Primeira compra com frete grátis", "Ficar conhecido no bairro gastando R$ 50"];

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
      {marcada && <Check className="absolute right-1.5 top-1.5 size-3.5" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function CriarCampanha({ lojaId, lojaSlug, nomeLoja, loja, onFechar, onCriada }: Props) {
  // o rascunho fica guardado no aparelho: voltar ou recarregar não perde o que foi digitado.
  // Esta tela só é montada no navegador (depois de um toque ou de ler a URL).
  const chaveRascunho = `anuncio-rascunho:${lojaId}`;
  const [r, setR] = useState<Rascunho>(() => {
    try {
      return { ...RASCUNHO, ...JSON.parse(sessionStorage.getItem(chaveRascunho) ?? "{}") };
    } catch {
      return RASCUNHO;
    }
  });
  const [passo, setPasso] = useState(() => {
    const pedido = Number(new URL(window.location.href).searchParams.get("criar")) || 0;
    // link direto para um passo sem os dados: cai no primeiro que falta preencher
    const falta = erroNoPasso(r);
    return Math.min(Math.max(pedido, 0), falta ? falta.passo : 4);
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(chaveRascunho, JSON.stringify(r));
    } catch {}
  }, [chaveRascunho, r]);
  const sair = usePassoNaUrl("criar", true, passo, setPasso, onFechar);
  const [erro, setErro] = useState<string | null>(null);
  const [fazendo, setFazendo] = useState<"ia" | "midia" | "criar" | "interesses" | null>(null);
  const [aviso, setAviso] = useState("");
  const [pedido, setPedido] = useState("");
  const [videoLocal, setVideoLocal] = useState<string>();
  // foto que o lojista enviou não é trocada pela do cardápio
  const [fotoPropria, setFotoPropria] = useState(false);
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
    x.divulga === "produto" ? fotoDoProduto(x.produtoId) : x.divulga === "promocao" ? fotoDaPromocao(x.promocaoId) : x.divulga === "outro" ? "" : (loja.fotosDaLoja[0] ?? "");
  const divulgar = (m: Partial<Rascunho>) =>
    setR((antes) => {
      const novo = { ...antes, ...m };
      return { ...novo, imagem: fotoPropria || novo.midia === "video" ? novo.imagem : fotoDe(novo) };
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

  async function conferirInstagram() {
    if (instagram !== null) return;
    const sim = await api<{ instagram: boolean }>("/api/anuncios", { lojaId, acao: "identidade" }).then((x) => x.instagram).catch(() => false);
    setInstagram(sim);
    if (!sim) mudar({ canais: "facebook" });
  }

  const montarComIa = () =>
    tentar("ia", async () => {
      const s = await api<{ rascunho: Partial<Rascunho>; interesses: string[] }>("/api/anuncios/sugestao", { lojaId, pedido, imagem: fotoPropria ? r.imagem : "" });
      // a IA sugere o tema; o identificador do interesse vem sempre da busca da Meta
      const interesses = (await Promise.all(s.interesses.map((n) => buscar(n).then((l) => l[0]).catch(() => undefined)))).filter((i): i is Interesse => Boolean(i));
      setR((antes) => {
        const novo = { ...antes, ...s.rascunho, ...(interesses.length && { interesses }) };
        return { ...novo, imagem: fotoPropria || novo.midia === "video" ? novo.imagem : fotoDe(novo) || novo.imagem };
      });
      await conferirInstagram();
      setPasso(1);
    });

  const cupom = loja.cupons.find((c) => c.id === r.cupomId);
  const nomeDoCupom = (c: Loja["cupons"][number]) =>
    `${c.codigo} · ${textoDoCupom({ tipo: c.tipo, percentual: c.tipo === "percentual", valor: c.valor }, formatMoney)}${c.so_primeira_compra ? " · primeira compra" : ""}`;

  const escreverTexto = () =>
    tentar("ia", async () => {
      const oQue =
        r.divulga === "produto" ? loja.produtos.find((p) => p.id === r.produtoId)?.nome
        : r.divulga === "promocao" ? loja.promocoes.find((p) => p.id === r.promocaoId)?.nome
        : r.divulga === "cupom" && cupom ? `o cupom ${nomeDoCupom(cupom)}`
        : r.divulga === "loja" ? "a loja" : pedido;
      const s = await api<{ rascunho: Partial<Rascunho> }>("/api/anuncios/sugestao", { lojaId, pedido: `Escreva o texto do anúncio para divulgar ${oQue || "o que está na foto"}. Objetivo: ${OBJETIVOS[r.objetivo]}.`, imagem: fotoPropria ? r.imagem : "" });
      if (!s.rascunho.texto) throw new Error("Não consegui escrever agora. Tente de novo.");
      mudar({ texto: s.rascunho.texto });
    });

  const escolherFoto = (arquivo: File) =>
    tentar("midia", async () => {
      mudar({ imagem: await enviarFoto(lojaId, arquivo), midia: "foto", videoId: "" });
      setFotoPropria(true);
    });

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

  // avançar só com o passo atual completo; voltar é sempre livre
  async function irPara(n: number) {
    const falta = erroNoPasso(r);
    if (falta && falta.passo > 0 && falta.passo < n && n > passo) {
      setPasso(falta.passo);
      return setErro(falta.texto);
    }
    setErro(null);
    setPasso(n);
    if (n >= 3) await conferirInstagram();
  }

  const criar = () =>
    tentar("criar", async () => {
      const falta = erroNoPasso(r);
      if (falta) {
        setPasso(falta.passo);
        throw new Error(falta.texto);
      }
      const rascunho = { ...r, imagem: await fotoAceita(lojaId, r.imagem) };
      const c = await api<{ id: string; nome: string }>("/api/anuncios", { lojaId, acao: "criar", rascunho });
      sessionStorage.removeItem(chaveRascunho);
      const url = new URL(window.location.href);
      url.searchParams.delete("criar");
      window.history.replaceState(null, "", url);
      onCriada({ ...c, total: r.total, dias: r.dias });
    });

  const promo = loja.promocoes.find((p) => p.id === r.promocaoId);
  // referência fixa do momento em que a tela abriu
  const [abriuEm] = useState(() => Date.now());
  const alertas = avisos(r, {
    agora: abriuEm,
    raioEntrega: loja.raioEntrega,
    ofertaFim: r.divulga === "promocao" ? promo?.fim : r.divulga === "cupom" ? cupom?.expira_em : null,
    codigo: cupom?.codigo,
  });
  const ocupado = fazendo !== null;

  const comecar = (m: Partial<Rascunho>) => {
    setR((antes) => {
      const novo = { ...antes, ...m };
      return { ...novo, imagem: fotoPropria ? antes.imagem : fotoDe(novo) };
    });
    setErro(null);
    setPasso(1);
  };
  const primeiroComFoto = loja.produtos.find((p) => p.imagem_url);
  // só um cupom que combina com o cartão vem escolhido
  const cupomDeEntrada = loja.cupons.find((c) => c.so_primeira_compra || c.tipo === "frete");
  const MODELOS = [
    { nome: "Vender um produto", icone: Utensils, foto: primeiroComFoto?.imagem_url, abre: () => comecar({ ...MODELOS_PADRAO.produto, produtoId: "" }) },
    { nome: "Divulgar uma promoção", icone: Percent, foto: fotoDaPromocao(loja.promocoes[0]?.id ?? ""), falta: loja.promocoes.length ? null : { texto: "Criar promoção", href: "promocoes" }, abre: () => comecar({ ...MODELOS_PADRAO.promocao, promocaoId: loja.promocoes[0]?.id ?? "" }) },
    { nome: "Frete grátis ou primeira compra", icone: Ticket, foto: loja.fotosDaLoja[0], falta: cupomDeEntrada ? null : { texto: "Criar cupom", href: "marketing/fidelidade" }, abre: () => comecar({ ...MODELOS_PADRAO.cupom, cupomId: cupomDeEntrada?.id ?? "" }) },
    { nome: "Divulgar a loja", icone: Store, foto: loja.fotosDaLoja[0], abre: () => comecar(MODELOS_PADRAO.loja) },
    { nome: "Pedidos no WhatsApp", icone: MessageCircle, falta: loja.whatsapp ? null : { texto: "Aguarda a liberação da Meta" }, abre: () => comecar(MODELOS_PADRAO.whatsapp) },
    { nome: "Começar do zero", icone: ShoppingBag, abre: () => comecar({ divulga: "outro" }) },
  ];

  const listaDeAlertas = passo > 0 && alertas.length > 0 && (
    <ul className="space-y-2" aria-label="O que ajustar antes de publicar">
      {alertas.map((a) => (
        <li key={a.texto} className="space-y-2 rounded-2xl border border-admin-border bg-admin-secondary p-4 text-sm">
          <p className="flex gap-2 font-semibold"><TriangleAlert className="mt-0.5 size-4 shrink-0 text-sit-pendente" aria-hidden="true" />{a.texto}</p>
          {a.corrigir && <Button className="h-11" variant="outline" onClick={() => mudar(a.corrigir!)}>{a.botao}</Button>}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Nova campanha</h2>
        <Button className="h-11" variant="outline" onClick={() => {
          sair();
          sessionStorage.removeItem(chaveRascunho);
        }}><X className="size-4" /> Fechar</Button>
      </div>

      <ol className="grid grid-cols-5 gap-1" aria-label="Passos">
        {PASSOS.map((nome, i) => (
          <li key={nome}>
            <button type="button" aria-current={i === passo ? "step" : undefined} onClick={() => void irPara(i)} className="flex min-h-11 w-full min-w-0 flex-col items-start gap-1 text-left">
              <span className={`h-1 w-full rounded-full ${i <= passo ? "bg-botao" : "bg-admin-muted"}`} />
              <span className={`w-full truncate text-xs ${i === passo ? "font-bold" : ""}`}><span className="hidden sm:inline">{i + 1}. </span>{i === 4 ? <><span className="sm:hidden">Valor</span><span className="hidden sm:inline">{nome}</span></> : nome}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          {passo === 0 && (
            <>
              <section className="space-y-3">
                <h3 className="text-2xl font-bold">O que você quer fazer?</h3>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {MODELOS.map((m) => (
                    <li key={m.nome} className="relative overflow-hidden rounded-2xl border border-admin-border bg-admin-card">
                      <button type="button" disabled={Boolean(m.falta)} onClick={m.abre} className="group block w-full text-left disabled:opacity-60">
                        <span className="flex aspect-[4/3] items-center justify-center overflow-hidden bg-admin-secondary">
                          {m.foto ? <img src={m.foto} alt="" className="size-full object-cover transition-transform duration-300 group-enabled:group-hover:scale-105" /> : <m.icone className="size-10" aria-hidden="true" />}
                        </span>
                        <span className="flex min-h-14 items-center gap-2 p-3 text-sm font-bold"><m.icone className="size-4 shrink-0" aria-hidden="true" />{m.nome}</span>
                      </button>
                      {m.falta && ("href" in m.falta && m.falta.href
                        ? <Link className="block min-h-11 px-3 pb-3 text-xs font-bold underline" href={`/l/${lojaSlug}/gestao/${m.falta.href}`}>{m.falta.texto}</Link>
                        : <p className="px-3 pb-3 text-xs">{m.falta.texto}</p>)}
                    </li>
                  ))}
                </ul>
              </section>

              <section className={cartao}>
                <h3 className="flex items-center gap-2 font-bold"><PenLine className="size-4" /> Ou conte para a IA montar</h3>
                <Textarea aria-label="O que você quer anunciar" placeholder="Ex.: primeira compra com frete grátis neste fim de semana" maxLength={600} value={pedido} onChange={(e) => setPedido(e.target.value)} />
                <div className="flex flex-wrap gap-2">
                  {EXEMPLOS.map((e) => <button key={e} type="button" onClick={() => setPedido(e)} className="min-h-11 rounded-full border border-admin-border px-4 text-left text-xs">{e}</button>)}
                </div>
                <div className="flex flex-wrap gap-2">
                  <label className="flex h-11 cursor-pointer items-center gap-2 rounded-md border border-admin-border px-4 text-sm font-bold">
                    {fazendo === "midia" ? <Loader2 className="size-4 animate-spin" /> : fotoPropria ? <img src={r.imagem} alt="" className="size-7 rounded object-cover" /> : <Camera className="size-4" />}
                    {fotoPropria ? "Trocar foto" : "Anexar foto"}
                    <input type="file" accept="image/*" className="sr-only" disabled={ocupado} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void escolherFoto(f); }} />
                  </label>
                  <Button className="h-11" disabled={ocupado || !pedido.trim()} aria-busy={fazendo === "ia"} onClick={() => void montarComIa()}>
                    {fazendo === "ia" ? <Loader2 className="size-4 animate-spin" /> : <PenLine className="size-4" />} Montar campanha
                  </Button>
                </div>
              </section>
            </>
          )}

          {passo === 1 && (
            <section className={cartao}>
              <h3 className="font-bold">Qual é o objetivo?</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {(Object.keys(OBJETIVOS) as Objetivo[]).map((o) => {
                  const Icone = SOBRE[o].icone;
                  return (
                    <Opcao key={o} marcada={r.objetivo === o} disabled={(o === "pedidos" && !loja.temPixel) || (o === "whatsapp" && !loja.whatsapp)} onClick={() => mudar({ objetivo: o })}>
                      <span className="flex items-center gap-2 font-bold"><Icone className="size-4" aria-hidden="true" />{OBJETIVOS[o]}</span>
                      <span className="block text-xs">{SOBRE[o].texto}</span>
                    </Opcao>
                  );
                })}
              </div>
              {!loja.temPixel && <p className="text-xs">Mais pedidos precisa do Pixel da loja, em <Link className="underline" href={`/l/${lojaSlug}/gestao/integracoes`}>Integrações</Link>.</p>}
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
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {(Object.keys(DIVULGA) as Rascunho["divulga"][]).map((d) => (
                  <Opcao key={d} marcada={r.divulga === d} disabled={(d === "promocao" && !loja.promocoes.length) || (d === "cupom" && !loja.cupons.length)} onClick={() => divulgar({ divulga: d })}><span className="font-bold">{DIVULGA[d]}</span></Opcao>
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
              {r.divulga === "cupom" && (
                <>
                  <select aria-label="Cupom" className={seletor} value={r.cupomId} onChange={(e) => divulgar({ cupomId: e.target.value })}>
                    <option value="">Escolha o cupom</option>
                    {loja.cupons.map((c) => <option key={c.id} value={c.id}>{nomeDoCupom(c)}</option>)}
                  </select>
                  <p className="text-xs">Cupom com código vale só para quem pede com conta.</p>
                </>
              )}

              <div className="grid grid-cols-2 gap-2">
                <Opcao marcada={r.midia === "foto"} onClick={() => { if (r.midia !== "foto") mudar({ midia: "foto", videoId: "", imagem: fotoDe(r) }); }}><Camera className="mb-1 size-5" /><span className="font-bold">Foto</span></Opcao>
                <Opcao marcada={r.midia === "video"} onClick={() => { if (r.midia === "video") return; setFotoPropria(false); mudar({ midia: "video", imagem: "" }); }}><Video className="mb-1 size-5" /><span className="font-bold">Vídeo</span></Opcao>
              </div>
              {r.midia === "foto" && loja.fotosDaLoja.length > 0 && r.divulga === "loja" && (
                <div className="flex gap-2">
                  {loja.fotosDaLoja.map((u) => (
                    <button key={u} type="button" aria-pressed={r.imagem === u} onClick={() => { setFotoPropria(false); mudar({ imagem: u }); }} className={`size-16 overflow-hidden rounded-xl border-2 ${r.imagem === u ? "border-admin-primary" : "border-transparent"}`}><img src={u} alt="Foto da loja" className="size-full object-cover" /></button>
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
                {fazendo === "ia" ? <Loader2 className="size-4 animate-spin" /> : <PenLine className="size-4" />} Escrever com IA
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
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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
              {r.total > 0 && r.dias > 0 && <p className="text-sm font-bold tabular-nums">Gasta no máximo {formatMoney(r.total)} em {emDias(r.dias)}, cerca de {formatMoney(r.total / r.dias)} por dia.</p>}
            </section>
          )}

          <div className="lg:hidden">{listaDeAlertas}</div>

          {/* junto dos botões: no topo o aviso ficava fora da vista */}
          {erro && <p role="alert" className="text-sm font-semibold text-admin-destructive">{erro}</p>}

          <div className={passo === 0 ? "hidden" : "flex justify-between gap-3"}>
            <Button className="h-11" variant="outline" onClick={() => void irPara(passo - 1)}>Voltar</Button>
            {passo < 4 ? (
              <Button className="h-11" disabled={fazendo === "midia"} onClick={() => void irPara(passo + 1)}>Continuar</Button>
            ) : (
              <Button className="h-11" disabled={ocupado} aria-busy={fazendo === "criar"} onClick={() => void criar()}>
                {fazendo === "criar" && <Loader2 className="size-4 animate-spin" />} Publicar campanha
              </Button>
            )}
          </div>
        </div>

        <aside className={`space-y-4 lg:sticky lg:top-20 ${passo === 0 ? "hidden lg:block" : ""}`}>
          <div className="hidden lg:block">{listaDeAlertas}</div>
          <Previa r={r} loja={nomeLoja} videoLocal={videoLocal} />
        </aside>
      </div>
    </div>
  );
}

"use client";

// Visual novo (portado do protótipo Lovable "TeiFood", ver CLAUDE.md).
// Item "Configurações" do menu: cor da loja, telefone/endereço de retirada,
// horário de funcionamento (com abertura automática) e tempo de preparo.
// Entrega (taxa por distância) tem painel próprio em EntregaPanel.tsx; usuários da loja ainda não têm suporte.

// Cores prontas; qualquer outra pode ser escolhida no seletor livre. O texto sobre a
// cor é calculado em lib/loja/cores.ts (derivarTema), o mesmo que o cardápio usa.
export const CORES_PRONTAS: Array<{ nome: string; hex: string }> = [
  // as da identidade TeiFood primeiro
  { nome: "Café", hex: "#4a2c1d" },
  { nome: "Mostarda", hex: "#e0a526" },
  { nome: "Bordô", hex: "#7c1c1c" },
  { nome: "Verde", hex: "#1f7a4d" },
  { nome: "Amarelo", hex: "#b7791f" },
  { nome: "Laranja", hex: "#d9620b" },
  { nome: "Azul", hex: "#1f5fa8" },
  { nome: "Roxo", hex: "#6b3fa0" },
  { nome: "Rosa", hex: "#b83280" },
  { nome: "Grafite", hex: "#2b2b2b" },
];
import { useEffect, useState } from "react";
import { Check, Utensils } from "lucide-react";
import { formatMoney } from "@/lib/format";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { CartaoAppPainel } from "@/components/app/CartaoAppPainel";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader, Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { useToast } from "@/components/ui/toast/toast-context";
import { atualizarBrandingLojaSupabase } from "@/lib/data/loja-branding-admin";
import {
  atualizarDadosLojaSupabase,
  atualizarHorarioLojaSupabase,
  atualizarTempoPreparoSupabase,
} from "@/lib/data/loja-config-actions";
import type { ConfigEntregaAdmin, LojaDadosPublicos } from "@/lib/data/loja-config";
import { EntregaPanel } from "./EntregaPanel";
import { PagarNaEntregaPanel } from "./PagarNaEntregaPanel";
import { AgendamentoPanel } from "./AgendamentoPanel";
import { MidiaLoja } from "./MidiaLoja";
import type { MidiaLoja as Midia } from "@/lib/loja/midia";
import { NOMES_DIAS, validarHorario, type DiaHorario } from "@/lib/loja/horario";
import { Switch } from "@/components/ui/shadcn/switch";
import { cn } from "@/lib/cn";
import { celularValido } from "@/lib/validacao";
import { derivarTema } from "@/lib/loja/cores";

type Aba = "loja" | "entrega" | "aparencia";
// âncoras antigas (#marca, #contato...) continuam abrindo a seção certa
const ABA_DA_ANCORA: Record<string, Aba> = { marca: "aparencia", contato: "loja", horario: "loja", preparo: "loja", aplicativo: "loja", entrega: "entrega" };

type ProdutoExemplo = { nome: string; preco: number; imagem: string | null };

export function LojaBrandingView({
  lojaId,
  nomeLoja,
  corPrimariaInicial,
  tempoPreparoMinutosInicial,
  dadosIniciais,
  entregaInicial,
  midiaInicial,
  produtoExemplo,
}: {
  lojaId: string;
  nomeLoja: string;
  corPrimariaInicial: string;
  tempoPreparoMinutosInicial: number;
  dadosIniciais: LojaDadosPublicos;
  entregaInicial: ConfigEntregaAdmin;
  midiaInicial: Midia | null;
  produtoExemplo: ProdutoExemplo | null;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const secao = useSearchParams().get("secao");
  const router = useRouter();
  const [ancora, setAncora] = useState<Aba>("loja");
  const aba: Aba = secao === "entrega" || secao === "aparencia" ? secao : secao ? "loja" : ancora;
  const { mostrarToast } = useToast();
  useEffect(() => {
    const nome = window.location.hash.slice(1);
    // a âncora só existe no navegador
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (ABA_DA_ANCORA[nome]) setAncora(ABA_DA_ANCORA[nome]);
  }, []);
  // o que já está no banco: a barra Salvar só grava os blocos que mudaram
  const [salvo, setSalvo] = useState(() => ({
    cor: corPrimariaInicial,
    tempo: String(tempoPreparoMinutosInicial),
    contato: JSON.stringify([dadosIniciais.telefone, dadosIniciais.endereco]),
    horario: JSON.stringify([dadosIniciais.horario, dadosIniciais.aberturaAutomatica]),
  }));
  const [cor, setCor] = useState(corPrimariaInicial);
  const [midia, setMidia] = useState(midiaInicial);
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);

  const [tempoPreparo, setTempoPreparo] = useState(String(tempoPreparoMinutosInicial));
  const [salvandoTempo, setSalvandoTempo] = useState(false);
  const [mensagemTempo, setMensagemTempo] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);

  // --- contato e endereço de retirada ---
  const [telefone, setTelefone] = useState(dadosIniciais.telefone);
  const [end, setEnd] = useState(dadosIniciais.endereco);
  const [salvandoEnd, setSalvandoEnd] = useState(false);
  const [msgEnd, setMsgEnd] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);
  const setCampoEnd = (campo: keyof typeof end, valor: string) => setEnd((e) => ({ ...e, [campo]: valor }));

  // Preenche rua/bairro/cidade pelo CEP (ViaCEP, só o CEP é enviado).
  async function buscarCep() {
    const cep = end.cep.replace(/\D/g, "");
    if (cep.length !== 8) return;
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const j = await r.json();
      if (j.erro) return;
      setEnd((e) => ({
        ...e,
        logradouro: e.logradouro || j.logradouro || "",
        bairro: e.bairro || j.bairro || "",
        cidade: j.localidade || e.cidade,
        uf: j.uf || e.uf,
      }));
    } catch {
      // sem internet/serviço fora: o lojista preenche na mão
    }
  }

  async function salvarEndereco() {
    const problema = erroTelefone() ?? erroUf();
    if (problema) {
      setMsgEnd({ tipo: "erro", texto: problema });
      return;
    }
    setSalvandoEnd(true);
    setMsgEnd(null);
    try {
      await atualizarDadosLojaSupabase(lojaId, { telefone, ...end });
      setSalvo((v) => ({ ...v, contato: JSON.stringify([telefone, end]) }));
      mostrarToast("Contato e endereço salvos");
      setMsgEnd({ tipo: "sucesso", texto: "Dados salvos! O cliente já vê o endereço no cardápio." });
    } catch (e) {
      console.error(e);
      setMsgEnd({ tipo: "erro", texto: "Não deu pra salvar agora. Tente de novo." });
    } finally {
      setSalvandoEnd(false);
    }
  }

  // --- horário de funcionamento ---
  const [horario, setHorario] = useState<DiaHorario[]>(dadosIniciais.horario);
  const [auto, setAuto] = useState(dadosIniciais.aberturaAutomatica);
  const [salvandoHor, setSalvandoHor] = useState(false);
  const [msgHor, setMsgHor] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);
  const setDia = (dia: number, parcial: Partial<DiaHorario>) =>
    setHorario((h) => h.map((d) => (d.dia === dia ? { ...d, ...parcial } : d)));
  // copia o horário de um dia (o primeiro aberto) pros demais dias abertos
  const primeiroAberto = horario.find((d) => d.ativo);
  const copiarParaTodos = () => {
    if (!primeiroAberto) return;
    setHorario((h) => h.map((d) => (d.ativo ? { ...d, abre: primeiroAberto.abre, fecha: primeiroAberto.fecha } : d)));
  };

  async function salvarHorario() {
    const erro = auto ? validarHorario(horario) : null;
    if (erro) {
      setMsgHor({ tipo: "erro", texto: erro });
      return;
    }
    setSalvandoHor(true);
    setMsgHor(null);
    try {
      await atualizarHorarioLojaSupabase(lojaId, horario, auto);
      setSalvo((v) => ({ ...v, horario: JSON.stringify([horario, auto]) }));
      mostrarToast("Horário salvo");
      setMsgHor({ tipo: "sucesso", texto: auto ? "Horário salvo! A loja abre e fecha sozinha." : "Horário salvo." });
    } catch (e) {
      console.error(e);
      setMsgHor({ tipo: "erro", texto: "Não deu pra salvar agora. Tente de novo." });
    } finally {
      setSalvandoHor(false);
    }
  }

  async function salvar() {
    setSalvando(true);
    setMensagem(null);
    try {
      await atualizarBrandingLojaSupabase(lojaId, cor);
      setSalvo((v) => ({ ...v, cor }));
      mostrarToast("Cor salva");
      setMensagem({ tipo: "sucesso", texto: "Cor salva! Já vale pro cardápio inteiro da loja." });
    } catch (e) {
      console.error(e);
      setMensagem({ tipo: "erro", texto: "Não deu pra salvar agora. Tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  async function salvarTempoPreparo() {
    const minutos = Number(tempoPreparo);
    const problema = erroTempo();
    if (problema) {
      setMensagemTempo({ tipo: "erro", texto: problema });
      return;
    }
    setSalvandoTempo(true);
    setMensagemTempo(null);
    try {
      await atualizarTempoPreparoSupabase(lojaId, minutos);
      setSalvo((v) => ({ ...v, tempo: tempoPreparo }));
      mostrarToast("Tempo de preparo salvo");
      setMensagemTempo({ tipo: "sucesso", texto: "Tempo de preparo salvo!" });
    } catch (e) {
      console.error(e);
      setMensagemTempo({ tipo: "erro", texto: "Não deu pra salvar agora. Tente de novo." });
    } finally {
      setSalvandoTempo(false);
    }
  }

  const mudou = {
    contato: JSON.stringify([telefone, end]) !== salvo.contato,
    horario: JSON.stringify([horario, auto]) !== salvo.horario,
    tempo: tempoPreparo !== salvo.tempo,
    cor: cor !== salvo.cor,
  };
  const pendenteLoja = mudou.contato || mudou.horario || mudou.tempo;
  const salvandoLoja = salvandoEnd || salvandoHor || salvandoTempo;
  const erroTelefone = () => (telefone.trim() && !celularValido(telefone) ? "Telefone inválido. Use DDD + número, ex.: (11) 99999-9999, ou deixe em branco." : null);
  const erroUf = () => (end.uf && !/^[A-Za-z]{2}$/.test(end.uf) ? "Estado: use a sigla com 2 letras (ex.: SP)." : null);
  const erroTempo = () => {
    const m = Number(tempoPreparo);
    return Number.isInteger(m) && m > 0 && m <= 240 ? null : "Digite os minutos em número inteiro, de 1 a 240.";
  };
  const salvarAbaLoja = () => {
    // confere todos os blocos alterados antes de gravar qualquer um
    const contato = mudou.contato ? (erroTelefone() ?? erroUf()) : null;
    const hor = mudou.horario && auto ? validarHorario(horario) : null;
    const tempo = mudou.tempo ? erroTempo() : null;
    if (contato || hor || tempo) {
      setMsgEnd(contato ? { tipo: "erro", texto: contato } : null);
      setMsgHor(hor ? { tipo: "erro", texto: hor } : null);
      setMensagemTempo(tempo ? { tipo: "erro", texto: tempo } : null);
      return;
    }
    if (mudou.contato) void salvarEndereco();
    if (mudou.horario) void salvarHorario();
    if (mudou.tempo) void salvarTempoPreparo();
  };
  const tema = derivarTema(cor);
  // erro dos blocos alterados aparece também na barra, que está sempre à vista
  const errosLoja = [mudou.contato && msgEnd, mudou.horario && msgHor, mudou.tempo && mensagemTempo].flatMap((m) => (m && m.tipo === "erro" ? [m.texto] : []));

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader title="Ajustes da loja" />
        {/* as três abas ficam montadas: trocar de aba não perde o que foi digitado */}
        <div hidden={aba !== "loja"} className="space-y-4">
          <div className="grid items-start gap-4 xl:grid-cols-2">
            <div className="min-w-0 space-y-4">
            <CartaoAppPainel fixo />
            <Panel id="contato">
              <PanelHeader title="Contato" />
              <div className="p-4">
                <CampoTexto label="Telefone / WhatsApp da loja" value={telefone} onChange={setTelefone} placeholder="(11) 91234-5678" inputMode="tel" />
              </div>
            </Panel>

            <Panel>
              <PanelHeader title="Endereço de retirada" />
              <div className="space-y-4 p-4">
                <div className="sm:w-48">
                  <CampoTexto label="CEP" value={end.cep} onChange={(v) => setCampoEnd("cep", v)} onBlur={buscarCep} placeholder="00000-000" inputMode="numeric" />
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
                  <CampoTexto label="Rua / Avenida" value={end.logradouro} onChange={(v) => setCampoEnd("logradouro", v)} />
                  <CampoTexto label="Número" value={end.numero} onChange={(v) => setCampoEnd("numero", v)} />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <CampoTexto label="Complemento" value={end.complemento} onChange={(v) => setCampoEnd("complemento", v)} />
                  <CampoTexto label="Bairro" value={end.bairro} onChange={(v) => setCampoEnd("bairro", v)} />
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
                  <CampoTexto label="Cidade" value={end.cidade} onChange={(v) => setCampoEnd("cidade", v)} />
                  <CampoTexto label="Estado (UF)" value={end.uf} onChange={(v) => setCampoEnd("uf", v.toUpperCase().slice(0, 2))} />
                </div>
                <CampoTexto label="Ponto de referência" value={end.referencia} onChange={(v) => setCampoEnd("referencia", v)} placeholder="Ex.: em frente ao portão principal" />
                {msgEnd && <Mensagem m={msgEnd} />}
              </div>
            </Panel>
            </div>

            <div className="min-w-0 space-y-4">
            <Panel id="horario">
              <PanelHeader title="Horário de funcionamento" description="Com a chave do topo fechada, a loja não recebe pedido mesmo dentro do horário." />
              <div className="space-y-3 p-4">
                <label className="flex items-center justify-between gap-4 rounded-lg bg-admin-muted p-3">
                  <span>
                    <span className="block text-sm font-bold">Abertura automática</span>
                    <span className="block text-xs text-admin-muted-foreground">
                      {auto ? "Fora do horário o cardápio mostra Fechado." : "Desligada: vale só a chave Aberta/Fechada."}
                    </span>
                  </span>
                  <Switch aria-label="Abertura automática" checked={auto} onCheckedChange={setAuto} />
                </label>
                <div className={cn("divide-y divide-admin-border rounded-lg px-3", !auto && "bg-admin-muted/40")}>
                  {horario.map((d) => (
                    <div key={d.dia} className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center">
                      <label className="flex min-h-11 items-center gap-3 sm:w-28 sm:shrink-0">
                        <Switch aria-label={`${NOMES_DIAS[d.dia]} aberto`} checked={d.ativo} onCheckedChange={(v) => setDia(d.dia, { ativo: v })} />
                        <span className="text-sm font-bold">{NOMES_DIAS[d.dia]}</span>
                      </label>
                      {d.ativo ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Input type="time" value={d.abre} onChange={(e) => setDia(d.dia, { abre: e.target.value })} className="w-28" aria-label={`${NOMES_DIAS[d.dia]}: abre às`} />
                          <span className="text-sm text-admin-muted-foreground">até</span>
                          <Input type="time" value={d.fecha} onChange={(e) => setDia(d.dia, { fecha: e.target.value })} className="w-28" aria-label={`${NOMES_DIAS[d.dia]}: fecha às`} />
                          {d.fecha <= d.abre && <span className="text-xs text-admin-muted-foreground">(até o dia seguinte)</span>}
                        </div>
                      ) : (
                        <span className="text-sm text-admin-muted-foreground">Fechado</span>
                      )}
                    </div>
                  ))}
                </div>
                {primeiroAberto && horario.filter((d) => d.ativo).length > 1 && (
                  <Button type="button" variant="outline" size="sm" className="h-auto min-h-11 whitespace-normal py-2 md:min-h-9" onClick={copiarParaTodos}>
                    Repetir o horário de {NOMES_DIAS[primeiroAberto.dia]} nos outros dias abertos
                  </Button>
                )}
                {msgHor && <Mensagem m={msgHor} />}
              </div>
            </Panel>

            <Panel id="preparo">
              <PanelHeader title="Operação" />
              <div className="p-4">
                  <label className="text-sm font-bold" htmlFor="tempo-preparo">
                    Tempo médio de preparo
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    <Input id="tempo-preparo" type="number" min={1} value={tempoPreparo} onChange={(e) => setTempoPreparo(e.target.value)} className="w-24" />
                    <span className="text-sm text-admin-muted-foreground">minutos</span>
                  </div>
                  {mensagemTempo && <Mensagem m={mensagemTempo} />}
              </div>
            </Panel>

            <Panel className="p-4 sm:p-5">
              <h2 className="text-lg font-bold text-titulo">Atalhos</h2>
              <ul className="divide-y divide-admin-border">
                {[
                  ["Entrega", "Raio, taxas e mínimo", "?secao=entrega"],
                  ["Aparência do cardápio", "Cores, capa e logo", "?secao=aparencia"],
                  ["Pagamentos", "Mercado Pago", `/l/${lojaSlug}/gestao/pagamentos`],
                ].map(([titulo, sub, href]) => (
                  <li key={titulo} className="flex items-center justify-between gap-3 py-3">
                    <span className="min-w-0">
                      <span className="block text-sm font-bold">{titulo}</span>
                      <span className="block text-xs text-admin-muted-foreground">{sub}</span>
                    </span>
                    <Button type="button" variant="outline" size="sm" className="min-h-11 md:min-h-9" onClick={() => router.push(href)}>
                      Abrir
                    </Button>
                  </li>
                ))}
              </ul>
            </Panel>
            </div>
          </div>
          {pendenteLoja && <BarraSalvar salvando={salvandoLoja} onSalvar={salvarAbaLoja} erros={errosLoja} />}
        </div>

        <div hidden={aba !== "entrega"} className="space-y-4">
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(340px,1fr)]">
            <div className="min-w-0">
              <EntregaPanel lojaId={lojaId} inicial={entregaInicial} />
            </div>
            <div className="min-w-0 space-y-4">
              <PagarNaEntregaPanel lojaId={lojaId} />
              <AgendamentoPanel lojaId={lojaId} />
            </div>
          </div>
        </div>

        <div hidden={aba !== "aparencia"} className="space-y-4">
          <div className="grid items-start gap-4 lg:grid-cols-[1fr_340px]">
            <div className="min-w-0 space-y-4">
              <MidiaLoja lojaId={lojaId} inicial={midiaInicial} aoMudar={setMidia} />
              <Panel id="marca">
                <PanelHeader title="Cor da sua loja" />
                <div className="space-y-4 p-4">
                <div role="radiogroup" aria-label="Cores prontas" className="grid grid-cols-5 gap-x-1 gap-y-3">
                  {CORES_PRONTAS.map((c) => {
                    const ativa = cor.toLowerCase() === c.hex;
                    return (
                      <button key={c.hex} type="button" role="radio" aria-checked={ativa} aria-label={c.nome} onClick={() => setCor(c.hex)} className="flex flex-col items-center gap-1.5">
                        <span
                          style={{ backgroundColor: c.hex, color: derivarTema(c.hex).lojaOn }}
                          className={cn("flex size-12 items-center justify-center rounded-full ring-offset-2", ativa ? "ring-2 ring-admin-foreground" : "ring-1 ring-admin-border")}
                        >
                          {ativa && <Check className="size-5" />}
                        </span>
                        <span className="text-xs font-semibold text-admin-muted-foreground">{c.nome}</span>
                      </button>
                    );
                  })}
                </div>
                <label className="flex cursor-pointer items-center gap-3 border-t border-admin-border pt-4">
                  <input type="color" value={cor} onChange={(e) => setCor(e.target.value)} aria-label="Escolher outra cor" className="size-12 flex-none cursor-pointer rounded-md border border-admin-border bg-transparent p-1" />
                  <span>
                    <span className="block text-sm font-bold">Outra cor: {cor}</span>
                    <span className="block text-xs text-admin-muted-foreground">Em cores claras o texto dos botões fica escuro sozinho.</span>
                  </span>
                </label>
                {mensagem && <Mensagem m={mensagem} />}
                </div>
              </Panel>
            </div>
            <PreviaCardapio nome={nomeLoja} tema={tema} midia={midia} produto={produtoExemplo} />
          </div>
          {mudou.cor && <BarraSalvar salvando={salvando} onSalvar={salvar} erros={mensagem?.tipo === "erro" ? [mensagem.texto] : []} />}
        </div>
      </div>
    </AppShell>
  );
}

/** O cardápio do cliente em miniatura, com a cor ainda não salva. A cor da loja aparece na faixa do topo e no selo com as iniciais. */
function PreviaCardapio({ nome, tema, midia, produto }: { nome: string; tema: ReturnType<typeof derivarTema>; midia: Midia | null; produto: ProdutoExemplo | null }) {
  const capa = midia?.capa ?? produto?.imagem;
  return (
    <Panel className="p-4 lg:sticky lg:top-24">
      <p className="mb-3 text-sm font-bold">Prévia no cardápio</p>
      <div className="mx-auto max-w-[280px] overflow-hidden rounded-[28px] border border-admin-border bg-bege shadow-(--mv-sombra)">
        <span aria-hidden className="block h-1.5" style={{ backgroundColor: tema.loja }} />
        {capa && (
          // eslint-disable-next-line @next/next/no-img-element -- prévia no painel
          <img src={capa} alt="" className="aspect-[16/8] w-full object-cover" />
        )}
        <div className="flex items-center gap-2 border-b border-admin-border bg-admin-card p-3">
          {midia?.logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- prévia no painel
            <img src={midia.logo} alt="" className="size-10 flex-none rounded-full object-cover" />
          ) : (
            <span aria-hidden style={{ backgroundColor: tema.loja, color: tema.lojaOn }} className="grid size-10 flex-none place-items-center rounded-full text-xs font-extrabold">
              {nome.slice(0, 2).toUpperCase()}
            </span>
          )}
          <p className="min-w-0 truncate font-extrabold">{nome}</p>
        </div>
        {produto ? (
          <div className="m-3 overflow-hidden rounded-xl border border-admin-border bg-admin-card">
            {produto.imagem ? (
              // eslint-disable-next-line @next/next/no-img-element -- prévia no painel
              <img src={produto.imagem} alt="" className="aspect-[16/10] w-full object-cover" />
            ) : (
              <span className="grid aspect-[16/10] place-items-center text-admin-muted-foreground">
                <Utensils className="size-8" />
              </span>
            )}
            <div className="space-y-2 p-3">
              <p className="text-sm font-bold">{produto.nome}</p>
              <p className="text-sm font-extrabold tabular-nums">{formatMoney(produto.preco)}</p>
              <span className="block rounded-full bg-(--mv-aceitar) py-2 text-center text-sm font-extrabold text-navy">+ Adicionar</span>
            </div>
          </div>
        ) : (
          <p className="p-4 text-center text-sm text-admin-muted-foreground">Cadastre um produto para ver aqui.</p>
        )}
      </div>
    </Panel>
  );
}

/** Aparece só com alteração pendente; fica acima da barra inferior do celular. */
function BarraSalvar({ salvando, onSalvar, erros }: { salvando: boolean; onSalvar: () => void; erros: string[] }) {
  return (
    <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-2 rounded-full border border-admin-border bg-admin-card text-admin-foreground p-2 pl-5 shadow-lg max-sm:rounded-mv md:bottom-4">
      <span className="min-w-0 flex-1 text-sm font-bold">Alterações não salvas</span>
      {/* recarregar volta ao que está gravado */}
      <Button variant="outline" className="min-h-11 text-titulo" onClick={() => window.location.reload()} disabled={salvando}>
        Descartar
      </Button>
      <Button variant="aceitar" className="min-h-11" onClick={onSalvar} disabled={salvando}>
        {salvando ? "Salvando..." : "Salvar"}
      </Button>
      {erros.map((e) => (
        <p key={e} role="alert" className="w-full rounded-lg bg-admin-card px-3 py-2 text-sm font-bold text-admin-destructive">
          {e}
        </p>
      ))}
    </div>
  );
}

function Mensagem({ m }: { m: { tipo: "sucesso" | "erro"; texto: string } }) {
  return <p className={cn("text-sm font-bold", m.tipo === "sucesso" ? "text-admin-success" : "text-admin-destructive")}>{m.texto}</p>;
}

function CampoTexto({
  label,
  value,
  onChange,
  onBlur,
  placeholder,
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  inputMode?: "tel" | "numeric";
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-bold">{label}</span>
      <Input value={value} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} placeholder={placeholder} inputMode={inputMode} />
    </label>
  );
}

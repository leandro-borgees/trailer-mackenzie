"use client";

// Visual novo (portado do protótipo Lovable "MesaViva", ver CLAUDE.md).
// Item "Configurações" do menu: cor da loja, telefone/endereço de retirada,
// horário de funcionamento (com abertura automática) e tempo de preparo.
// Entrega (taxa por distância) tem painel próprio em EntregaPanel.tsx; usuários da loja ainda não têm suporte.

// Cores prontas (todas com bom contraste com texto branco). O bordô é o padrão
// das lojas novas (default de lojas.cor_primaria); qualquer outra cor pode ser
// escolhida no seletor livre.
export const CORES_PRONTAS: Array<{ nome: string; hex: string }> = [
  { nome: "Bordô", hex: "#7c1c1c" },
  { nome: "Verde", hex: "#1f7a4d" },
  { nome: "Amarelo", hex: "#b7791f" },
  { nome: "Laranja", hex: "#d9620b" },
  { nome: "Azul", hex: "#1f5fa8" },
  { nome: "Roxo", hex: "#6b3fa0" },
  { nome: "Rosa", hex: "#b83280" },
  { nome: "Grafite", hex: "#2b2b2b" },
];
import { useState } from "react";
import { Check } from "lucide-react";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader, Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { atualizarBrandingLojaSupabase } from "@/lib/data/loja-branding-admin";
import {
  atualizarDadosLojaSupabase,
  atualizarHorarioLojaSupabase,
  atualizarTempoPreparoSupabase,
} from "@/lib/data/loja-config-actions";
import type { ConfigEntregaAdmin, LojaDadosPublicos } from "@/lib/data/loja-config";
import { EntregaPanel } from "./EntregaPanel";
import { NOMES_DIAS, validarHorario, type DiaHorario } from "@/lib/loja/horario";
import { Switch } from "@/components/ui/shadcn/switch";
import { cn } from "@/lib/cn";

const SECOES: [string, string][] = [
  ["marca", "Cor da loja"],
  ["contato", "Contato e endereço"],
  ["horario", "Horário"],
  ["entrega", "Entrega"],
  ["preparo", "Tempo de preparo"],
];

/** Contraste do texto branco sobre a cor (WCAG): abaixo de 3 o texto some. */
function contrasteComBranco(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 21;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(m[1].slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

export function LojaBrandingView({
  lojaId,
  nomeLoja,
  corPrimariaInicial,
  tempoPreparoMinutosInicial,
  dadosIniciais,
  entregaInicial,
}: {
  lojaId: string;
  nomeLoja: string;
  corPrimariaInicial: string;
  tempoPreparoMinutosInicial: number;
  dadosIniciais: LojaDadosPublicos;
  entregaInicial: ConfigEntregaAdmin;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [cor, setCor] = useState(corPrimariaInicial);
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
    if (end.uf && !/^[A-Za-z]{2}$/.test(end.uf)) {
      setMsgEnd({ tipo: "erro", texto: "Estado: use a sigla com 2 letras (ex.: SP)." });
      return;
    }
    setSalvandoEnd(true);
    setMsgEnd(null);
    try {
      await atualizarDadosLojaSupabase(lojaId, { telefone, ...end });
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
      setMensagem({ tipo: "sucesso", texto: "Cor salva! Já vale pro site inteiro da loja." });
    } catch (e) {
      console.error(e);
      setMensagem({ tipo: "erro", texto: "Não deu pra salvar agora. Tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  async function salvarTempoPreparo() {
    const minutos = Number(tempoPreparo);
    if (!Number.isInteger(minutos) || minutos <= 0 || minutos > 240) {
      setMensagemTempo({ tipo: "erro", texto: "Digite os minutos em número inteiro, de 1 a 240." });
      return;
    }
    setSalvandoTempo(true);
    setMensagemTempo(null);
    try {
      await atualizarTempoPreparoSupabase(lojaId, minutos);
      setMensagemTempo({ tipo: "sucesso", texto: "Tempo de preparo salvo!" });
    } catch (e) {
      console.error(e);
      setMensagemTempo({ tipo: "erro", texto: "Não deu pra salvar agora. Tente de novo." });
    } finally {
      setSalvandoTempo(false);
    }
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader title="Configurações" description="Dados, horário e identidade visual do seu food truck." />

        <nav
          aria-label="Seções das configurações"
          className="sticky top-[68px] z-10 -mx-4 flex gap-2 overflow-x-auto border-b border-admin-border bg-admin-background/90 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
        >
          {SECOES.map(([id, rotulo]) => (
            <a
              key={id}
              href={`#${id}`}
              className="shrink-0 rounded-full border border-admin-border bg-admin-card px-3.5 py-1.5 text-sm font-bold text-admin-muted-foreground hover:border-admin-primary/40 hover:text-admin-primary"
            >
              {rotulo}
            </a>
          ))}
        </nav>

        <Panel id="marca" className="scroll-mt-32">
          <PanelHeader eyebrow="Identidade" title="Cor da sua loja" description="Usada nos botões e destaques do cardápio que o seu cliente vê." />
          <div className="space-y-5 p-5">
            <div>
              <p className="mb-3 text-xs font-bold uppercase text-admin-muted-foreground">Cores prontas</p>
              <div role="radiogroup" aria-label="Cores prontas" className="flex flex-wrap gap-3">
                {CORES_PRONTAS.map((c) => {
                  const ativa = cor.toLowerCase() === c.hex;
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      role="radio"
                      aria-checked={ativa}
                      aria-label={c.nome}
                      onClick={() => setCor(c.hex)}
                      className="flex w-16 flex-col items-center gap-1.5"
                    >
                      <span
                        style={{ backgroundColor: c.hex }}
                        className={cn(
                          "flex h-12 w-12 items-center justify-center rounded-full text-white ring-offset-2 transition-shadow",
                          ativa ? "ring-2 ring-admin-foreground" : "ring-1 ring-admin-border",
                        )}
                      >
                        {ativa && <Check className="size-5" />}
                      </span>
                      <span className="text-xs font-semibold text-admin-muted-foreground">{c.nome}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-4 border-t border-admin-border pt-5">
              <input
                type="color"
                value={cor}
                onChange={(e) => setCor(e.target.value)}
                aria-label="Escolher outra cor"
                className="h-12 w-12 flex-none cursor-pointer rounded-md border border-admin-border bg-transparent p-1"
              />
              <div className="flex-1">
                <p className="text-sm font-bold text-admin-foreground">Outra cor: {cor}</p>
                <p className="text-xs text-admin-muted-foreground">Prefira cores escuras o bastante para o texto branco ficar legível.</p>
              </div>
            </div>

            {contrasteComBranco(cor) < 3 && (
              <p className="text-sm font-bold text-admin-warning-foreground">
                Essa cor é muito clara: o texto branco dos botões fica difícil de ler. Escolha um tom mais escuro.
              </p>
            )}

            <div className="rounded-xl border border-admin-border bg-admin-muted/50 p-4">
              <p className="mb-3 text-xs font-bold uppercase text-admin-muted-foreground">Prévia no cardápio</p>
              <div className="mx-auto max-w-xs overflow-hidden rounded-2xl bg-white shadow-sm">
                <div style={{ backgroundColor: cor }} className="px-4 py-3 text-white">
                  <p className="text-[11px] font-bold uppercase opacity-80">Aberto agora</p>
                  <p className="text-base font-extrabold">{nomeLoja}</p>
                </div>
                <div className="flex items-center justify-between gap-3 border-b border-neutral-100 p-3">
                  <div>
                    <p className="text-sm font-bold text-neutral-900">Produto de exemplo</p>
                    <p style={{ color: cor }} className="text-sm font-extrabold">
                      R$ 24,90
                    </p>
                  </div>
                  <span style={{ backgroundColor: cor }} className="grid size-8 place-items-center rounded-full text-lg font-bold leading-none text-white">
                    +
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 p-3">
                  <span className="text-sm font-bold text-neutral-900">2 itens · R$ 58,20</span>
                  <span style={{ backgroundColor: cor }} className="rounded-lg px-4 py-2 text-sm font-extrabold text-white">
                    Ver carrinho
                  </span>
                </div>
              </div>
            </div>

            {mensagem && (
              <p className={cn("text-sm font-bold", mensagem.tipo === "sucesso" ? "text-admin-success" : "text-admin-destructive")}>{mensagem.texto}</p>
            )}

            <Button onClick={salvar} disabled={salvando}>
              {salvando ? "Salvando..." : "Salvar"}
            </Button>
          </div>
        </Panel>

        <Panel id="contato" className="scroll-mt-32">
          <PanelHeader
            eyebrow="Onde estamos"
            title="Contato e endereço de retirada"
            description="O cliente vê isso no cardápio e na tela do pedido pra saber onde retirar."
          />
          <div className="space-y-4 p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoTexto label="Telefone / WhatsApp da loja" value={telefone} onChange={setTelefone} placeholder="(11) 91234-5678" inputMode="tel" />
              <CampoTexto label="CEP" value={end.cep} onChange={(v) => setCampoEnd("cep", v)} onBlur={buscarCep} placeholder="00000-000" inputMode="numeric" />
            </div>
            <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
              <CampoTexto label="Rua / Avenida" value={end.logradouro} onChange={(v) => setCampoEnd("logradouro", v)} />
              <CampoTexto label="Número" value={end.numero} onChange={(v) => setCampoEnd("numero", v)} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoTexto label="Complemento" value={end.complemento} onChange={(v) => setCampoEnd("complemento", v)} />
              <CampoTexto label="Bairro" value={end.bairro} onChange={(v) => setCampoEnd("bairro", v)} />
            </div>
            <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
              <CampoTexto label="Cidade" value={end.cidade} onChange={(v) => setCampoEnd("cidade", v)} />
              <CampoTexto label="Estado (UF)" value={end.uf} onChange={(v) => setCampoEnd("uf", v.toUpperCase().slice(0, 2))} />
            </div>
            <CampoTexto
              label="Ponto de referência"
              value={end.referencia}
              onChange={(v) => setCampoEnd("referencia", v)}
              placeholder="Ex.: em frente ao portão principal"
            />
            {msgEnd && <Mensagem m={msgEnd} />}
            <Button onClick={salvarEndereco} disabled={salvandoEnd}>
              {salvandoEnd ? "Salvando..." : "Salvar"}
            </Button>
          </div>
        </Panel>

        <Panel id="horario" className="scroll-mt-32">
          <PanelHeader
            eyebrow="Quando abrimos"
            title="Horário de funcionamento"
            description="Ligue a abertura automática pra loja abrir e fechar sozinha nesses horários. A chave Aberta/Fechada do topo continua valendo: fechada nela, a loja não recebe pedido mesmo dentro do horário."
          />
          <div className="space-y-4 p-5">
            <label className="flex items-center justify-between gap-4 rounded-lg border border-admin-border bg-admin-muted/50 p-4">
              <span>
                <span className="block text-sm font-bold text-admin-foreground">Abertura automática</span>
                <span className="block text-xs text-admin-muted-foreground">
                  {auto ? "Fora do horário o cardápio mostra Fechado." : "Desligada: vale só a chave Aberta/Fechada."}
                </span>
              </span>
              <Switch aria-label="Abertura automática" checked={auto} onCheckedChange={setAuto} />
            </label>
            {primeiroAberto && horario.filter((d) => d.ativo).length > 1 && (
              <Button type="button" variant="outline" size="sm" onClick={copiarParaTodos}>
                Repetir o horário de {NOMES_DIAS[primeiroAberto.dia]} nos outros dias abertos
              </Button>
            )}
            <div className={cn("space-y-2", !auto && "opacity-60")}>
              {horario.map((d) => (
                <div key={d.dia} className="flex flex-wrap items-center gap-3 rounded-lg border border-admin-border p-3">
                  <Switch aria-label={`${NOMES_DIAS[d.dia]} aberto`} checked={d.ativo} onCheckedChange={(v) => setDia(d.dia, { ativo: v })} />
                  <span className="w-20 text-sm font-bold text-admin-foreground">{NOMES_DIAS[d.dia]}</span>
                  {d.ativo ? (
                    <div className="flex items-center gap-2">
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
            {msgHor && <Mensagem m={msgHor} />}
            <Button onClick={salvarHorario} disabled={salvandoHor}>
              {salvandoHor ? "Salvando..." : "Salvar"}
            </Button>
          </div>
        </Panel>

        <div id="entrega" className="scroll-mt-32">
          <EntregaPanel lojaId={lojaId} inicial={entregaInicial} />
        </div>

        <Panel id="preparo" className="scroll-mt-32">
          <PanelHeader
            eyebrow="Cozinha"
            title="Tempo médio de preparo"
            description="Usado pra calcular a previsão de horário mostrada ao cliente assim que o pedido entra em preparo."
          />
          <div className="space-y-4 p-5">
            <div className="flex items-center gap-3">
              <Input
                type="number"
                min={1}
                value={tempoPreparo}
                onChange={(e) => setTempoPreparo(e.target.value)}
                className="w-28"
                aria-label="Tempo médio de preparo em minutos"
              />
              <span className="text-sm text-admin-muted-foreground">minutos</span>
            </div>
            {mensagemTempo && (
              <p className={cn("text-sm font-bold", mensagemTempo.tipo === "sucesso" ? "text-admin-success" : "text-admin-destructive")}>
                {mensagemTempo.texto}
              </p>
            )}
            <Button onClick={salvarTempoPreparo} disabled={salvandoTempo}>
              {salvandoTempo ? "Salvando..." : "Salvar"}
            </Button>
          </div>
        </Panel>
      </div>
    </AppShell>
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
      <span className="text-xs font-bold uppercase text-admin-muted-foreground">{label}</span>
      <Input value={value} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} placeholder={placeholder} inputMode={inputMode} />
    </label>
  );
}

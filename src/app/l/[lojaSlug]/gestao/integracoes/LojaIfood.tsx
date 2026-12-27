"use client";

// A loja no iFood (módulo Merchant): status, pausas e horários. Nada é gravado sem um clique.
import { useState } from "react";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { useToast } from "@/components/ui/toast/toast-context";
import { DIAS_IFOOD, NOME_DIA, validarTurnos, type DiaIfood, type Turno } from "@/lib/ifood/horarios";
import type { DetalhesLoja, Pausa, StatusOperacao } from "@/lib/ifood/merchant";

interface Dados {
  lojas: { id: string; name: string; corporateName?: string }[];
  detalhes: DetalhesLoja | null;
  status: StatusOperacao[];
  pausas: Pausa[];
  turnos: Turno[];
}

const ESTADO: Record<string, string> = { OK: "Recebendo pedidos", WARNING: "Online com restrições", CLOSED: "Fechada", ERROR: "Com problema" };
const quando = (s: string) => (/(Z|[+-]\d\d:\d\d)$/.test(s) ? new Date(s).toLocaleString("pt-BR") : s.replace(/^\d{4}-(\d\d)-(\d\d)T(\d\d:\d\d).*/, "$2/$1 $3"));
/** A API devolve um objeto ou uma lista de operações; mostra os nomes. */
function nomesDasOperacoes(o: unknown): string | undefined {
  const lista = (Array.isArray(o) ? o : o ? [o] : []) as { name?: string }[];
  return lista.map((x) => x?.name).filter(Boolean).join(", ") || undefined;
}
const campo = "h-10 rounded-md border border-admin-input bg-admin-card px-3 text-sm text-admin-foreground";

export function LojaIfood({ lojaId, conexaoId }: { lojaId: string; conexaoId: string }) {
  const { mostrarToast } = useToast();
  const [dados, setDados] = useState<Dados | null>(null);
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [motivo, setMotivo] = useState("");
  const [minutos, setMinutos] = useState(30);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function pedir(url: string, init?: RequestInit) {
    const r = await fetch(url, init);
    const corpo = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(corpo.error ?? "Algo deu errado.");
    return corpo;
  }

  async function executar(acao: () => Promise<void>) {
    setOcupado(true);
    setErro(null);
    try {
      await acao();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Algo deu errado.");
    } finally {
      setOcupado(false);
    }
  }

  const ler = async () => {
    const d = (await pedir(`/api/integracoes/ifood/loja?${new URLSearchParams({ lojaId, conexaoId })}`)) as Dados;
    setDados(d);
    return d;
  };
  const abrir = () => executar(async () => setTurnos((await ler()).turnos));
  // depois de pausar ou remover, relê sem jogar fora o que está sendo editado nos horários
  const gravar = (corpo: Record<string, unknown>, aviso: string) =>
    executar(async () => {
      await pedir("/api/integracoes/ifood/loja", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lojaId, conexaoId, ...corpo }) });
      mostrarToast(aviso);
      // o iFood leva alguns segundos pra devolver os horários novos: a tela mantém o que foi enviado até "Atualizar"
      await ler();
    });

  const salvarHorarios = () => {
    const invalido = validarTurnos(turnos);
    if (invalido) return setErro(invalido);
    const fechados = DIAS_IFOOD.filter((d) => !turnos.some((t) => t.dia === d)).map((d) => NOME_DIA[d]);
    const aviso = fechados.length ? `Vão ficar FECHADOS no iFood: ${fechados.join(", ")}.` : "A semana inteira será substituída.";
    if (!window.confirm(`Alterar os horários da loja no iFood? ${aviso}`)) return;
    return gravar({ acao: "horarios", turnos }, "Horários enviados ao iFood.");
  };
  const mudar = (i: number, parte: Partial<Turno>) => setTurnos((l) => l.map((t, n) => (n === i ? { ...t, ...parte } : t)));

  if (!dados) {
    return (
      <div className="space-y-2">
        <Button variant="outline" onClick={abrir} disabled={ocupado} className="h-auto min-h-11 max-w-full whitespace-normal py-2 text-left max-sm:h-auto"><ChannelLogo origem="ifood" altura={18} />{ocupado ? "Consultando o iFood..." : "Loja no iFood: status, pausas e horários"}</Button>
        {erro && <p role="alert" className="text-sm text-admin-destructive">{erro}</p>}
      </div>
    );
  }

  const d = dados.detalhes;
  const e = d?.address;
  const detalhes: [string, string | undefined][] = [
    ["ID", d?.id],
    ["Razão social", d?.corporateName],
    ["Descrição", d?.description],
    ["Tipo", d?.type],
    ["Situação", d?.status],
    ["Ticket médio", d?.averageTicket != null ? String(d.averageTicket) : undefined],
    ["Exclusiva", d?.exclusive != null ? (d.exclusive ? "Sim" : "Não") : undefined],
    ["Criada em", d?.createdAt ? quando(d.createdAt) : undefined],
    ["Operações", nomesDasOperacoes(d?.operations)],
    ["Endereço", e ? [e.street, e.number, e.district, e.city, e.state, e.postalCode].filter(Boolean).join(", ") : undefined],
  ];
  return (
    <div className="space-y-4 rounded-lg border border-admin-border p-3 text-sm text-admin-foreground">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 font-semibold">{d?.name ?? "Loja no iFood"}</p>
        <Button variant="outline" onClick={() => executar(async () => setTurnos((await ler()).turnos))} disabled={ocupado}>Atualizar</Button>
      </div>

      <div className="space-y-1">
        <p className="font-semibold">Status</p>
        {dados.status.length === 0 && <p className="text-xs text-admin-muted-foreground">O iFood não informou o status.</p>}
        {dados.status.map((s) => (
          <div key={s.operation}>
            <p>{ESTADO[s.state] ?? s.state}{s.message?.subtitle ? ` — ${s.message.subtitle}` : ""}</p>
            <ul className="text-xs text-admin-muted-foreground">
              {s.validations?.filter((v) => v.state !== "OK").map((v) => (
                <li key={v.code}>{v.message?.title ?? v.code}{v.message?.subtitle ? `: ${v.message.subtitle}` : ""}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <p className="font-semibold">Pausas</p>
        {dados.pausas.length === 0 && <p className="text-xs text-admin-muted-foreground">Nenhuma pausa ativa.</p>}
        {dados.pausas.map((p) => (
          <div key={p.id} className="flex items-center justify-between gap-2">
            <span className="min-w-0">{p.description || "Pausa"} <span className="text-xs text-admin-muted-foreground">{quando(p.start)} até {quando(p.end)}</span></span>
            <Button variant="outline" onClick={() => gravar({ acao: "remover", pausaId: p.id }, "Pausa removida.")} disabled={ocupado}>Remover</Button>
          </div>
        ))}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input aria-label="Motivo da pausa" placeholder="Motivo (ex.: acabou o gás)" value={motivo} maxLength={255} onChange={(e) => setMotivo(e.target.value)} />
          <select aria-label="Duração da pausa" className={campo} value={minutos} onChange={(e) => setMinutos(Number(e.target.value))}>
            <option value={15}>15 minutos</option>
            <option value={30}>30 minutos</option>
            <option value={60}>1 hora</option>
            <option value={120}>2 horas</option>
            <option value={1440}>24 horas</option>
          </select>
          <Button onClick={() => gravar({ acao: "pausar", motivo, minutos }, "Loja pausada no iFood.")} disabled={ocupado || !motivo.trim()}>Pausar</Button>
        </div>
      </div>

      <div className="space-y-2">
        <p className="font-semibold">Horários no iFood</p>
        <p className="text-xs text-admin-muted-foreground">São os horários do iFood, separados dos horários do TeiFood. Dia sem turno fica fechado lá. Fechar antes de abrir significa virar a noite.</p>
        {turnos.map((t, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 border-b border-admin-border pb-2">
            <select aria-label="Dia" className={campo} value={t.dia} onChange={(e) => mudar(i, { dia: e.target.value as DiaIfood })}>
              {DIAS_IFOOD.map((d) => <option key={d} value={d}>{NOME_DIA[d]}</option>)}
            </select>
            <input type="time" aria-label="Abre" className={campo} value={t.abre} onChange={(e) => mudar(i, { abre: e.target.value })} />
            <input type="time" aria-label="Fecha" className={campo} value={t.fecha} onChange={(e) => mudar(i, { fecha: e.target.value })} />
            <Button variant="outline" onClick={() => setTurnos((l) => l.filter((_, n) => n !== i))}>Tirar</Button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setTurnos((l) => [...l, { dia: "MONDAY", abre: "18:00", fecha: "23:00" }])}>Adicionar turno</Button>
          <Button onClick={salvarHorarios} disabled={ocupado}>Salvar horários no iFood</Button>
        </div>
      </div>

      <details>
        <summary className="min-h-11 cursor-pointer py-3 font-semibold md:min-h-0 md:py-1">Detalhes da loja e lojas vinculadas</summary>
        <div className="space-y-3 pt-2">
      <div className="space-y-1">
        <p className="font-semibold">Lojas vinculadas neste login ({dados.lojas.length})</p>
        <ul className="text-xs text-admin-muted-foreground">
          {dados.lojas.map((l) => (
            <li key={l.id} className="break-all">{l.name}{l.corporateName ? ` · ${l.corporateName}` : ""} · {l.id}</li>
          ))}
        </ul>
      </div>

      <div className="space-y-1">
        <p className="font-semibold">Detalhes da loja</p>
        <dl className="text-xs">
          {detalhes.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="flex gap-2"><dt className="shrink-0 text-admin-muted-foreground">{k}:</dt><dd className="min-w-0 break-words">{v}</dd></div>
          ))}
        </dl>
      </div>
        </div>
      </details>

      {erro && <p role="alert" className="font-medium text-admin-destructive">{erro}</p>}
    </div>
  );
}

"use client";

// WhatsApp Business: só preferências. O provedor de envio ainda não foi
// escolhido, então NADA é enviado — a tela deixa pronto o número, as mensagens
// e o horário de atendimento que o bot vai usar quando for conectado.
import { useState } from "react";
import { useParams } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { Abas, PageHeader, Panel, PanelHeader, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Switch } from "@/components/ui/shadcn/switch";
import { Textarea } from "@/components/ui/shadcn/textarea";
import { useToast } from "@/components/ui/toast/toast-context";
import { salvarLojaWhatsappSupabase } from "@/lib/data/whatsapp-client";
import type { LojaWhatsapp } from "@/lib/data/whatsapp";
import { Atendimento } from "./Atendimento";
import { ConectarNumero, type Conexao } from "./ConectarNumero";

const padrao: LojaWhatsapp = {
  numero: null,
  chatbot_ativo: false,
  mensagem_boas_vindas: null,
  mensagem_fora_horario: null,
  horario_inicio: null,
  horario_fim: null,
  avisar_pedido_pronto: false,
  mensagem_pedido_pronto: null,
};

// o banco devolve "HH:MM:SS"; o <input type="time"> quer "HH:MM"
const hhmm = (v: string | null) => (v ? v.slice(0, 5) : "");

function Bolha({ texto, vazio }: { texto: string; vazio: string }) {
  return (
    <div className="rounded-xl bg-admin-muted/60 p-4">
      <p className="mb-2 text-xs font-bold uppercase text-admin-muted-foreground">Como o cliente recebe</p>
      <div className="max-w-xs rounded-2xl rounded-tl-sm bg-admin-card px-4 py-2.5 text-sm shadow-sm">
        {texto.trim() ? <p className="whitespace-pre-wrap">{texto}</p> : <p className="text-admin-muted-foreground">{vazio}</p>}
      </div>
    </div>
  );
}

export function WhatsappView({ lojaId, nomeLoja, configInicial, conexao }: { lojaId: string; nomeLoja: string; configInicial: LojaWhatsapp | null; conexao: Conexao | null }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const { mostrarToast } = useToast();
  const [cfg, setCfg] = useState<LojaWhatsapp>(configInicial ?? padrao);
  const [salvando, setSalvando] = useState(false);
  const [aba, setAba] = useState("conversas");

  const set = <K extends keyof LojaWhatsapp>(campo: K, valor: LojaWhatsapp[K]) => setCfg((c) => ({ ...c, [campo]: valor }));
  const texto = (campo: keyof LojaWhatsapp) => (cfg[campo] as string | null) ?? "";
  const numeroDigitos = texto("numero").replace(/\D/g, "");
  const numeroErro = numeroDigitos.length > 0 && (numeroDigitos.length < 10 || numeroDigitos.length > 13);

  async function salvar() {
    if (numeroErro) {
      mostrarToast("O número de WhatsApp parece incompleto.", "erro");
      return;
    }
    setSalvando(true);
    try {
      await salvarLojaWhatsappSupabase(lojaId, cfg);
      mostrarToast("Preferências do WhatsApp salvas");
    } catch (e) {
      console.error(e);
      mostrarToast("Não deu pra salvar. Tente de novo.", "erro");
    } finally {
      setSalvando(false);
    }
  }

  const mensagens = (
    <div className="space-y-4">
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Panel>
          <PanelHeader title="Chatbot de atendimento" description="Responde o cliente automaticamente" />
          <div className="space-y-5 p-5">
            <label className="flex cursor-pointer items-center gap-3">
              <span className="flex-1 text-sm font-bold">Chatbot ligado</span>
              <Switch checked={cfg.chatbot_ativo} onCheckedChange={(v) => set("chatbot_ativo", v)} aria-label="Chatbot ligado" />
            </label>
            <div>
              <Label htmlFor="wa-boasvindas">Mensagem de boas-vindas</Label>
              <Textarea id="wa-boasvindas" className="mt-2 min-h-24" placeholder="Olá! Bem-vindo ao nosso food truck. Veja o cardápio e faça seu pedido pelo link..." value={texto("mensagem_boas_vindas")} onChange={(e) => set("mensagem_boas_vindas", e.target.value)} />
            </div>
            <Bolha texto={texto("mensagem_boas_vindas")} vazio="Escreva a mensagem de boas-vindas para ver a prévia." />
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="wa-inicio">Atende a partir de</Label>
                <input id="wa-inicio" type="time" className="mt-2 w-full rounded-md border border-admin-input bg-admin-card px-3 py-2 text-sm text-admin-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring" value={hhmm(cfg.horario_inicio)} onChange={(e) => set("horario_inicio", e.target.value || null)} />
              </div>
              <div>
                <Label htmlFor="wa-fim">Atende até</Label>
                <input id="wa-fim" type="time" className="mt-2 w-full rounded-md border border-admin-input bg-admin-card px-3 py-2 text-sm text-admin-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring" value={hhmm(cfg.horario_fim)} onChange={(e) => set("horario_fim", e.target.value || null)} />
              </div>
            </div>
            <div>
              <Label htmlFor="wa-fora">Mensagem fora do horário</Label>
              <Textarea id="wa-fora" className="mt-2 min-h-20" placeholder="No momento estamos fechados. Voltamos às 18h!" value={texto("mensagem_fora_horario")} onChange={(e) => set("mensagem_fora_horario", e.target.value)} />
            </div>
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="Aviso de pedido pronto" description="Manda uma mensagem quando o pedido é marcado como pronto" />
          <div className="space-y-5 p-5">
            <label className="flex cursor-pointer items-center gap-3">
              <span className="flex-1 text-sm font-bold">Avisar o cliente quando o pedido ficar pronto</span>
              <Switch checked={cfg.avisar_pedido_pronto} onCheckedChange={(v) => set("avisar_pedido_pronto", v)} aria-label="Avisar pedido pronto" />
            </label>
            <div>
              <Label htmlFor="wa-pronto">Mensagem</Label>
              <Textarea id="wa-pronto" className="mt-2 min-h-20" placeholder="Seu pedido está pronto! Pode retirar no balcão." value={texto("mensagem_pedido_pronto")} onChange={(e) => set("mensagem_pedido_pronto", e.target.value)} />
            </div>
            <Bolha texto={texto("mensagem_pedido_pronto")} vazio="Escreva a mensagem de pedido pronto para ver a prévia." />
          </div>
        </Panel>
      </div>
      <div className="sticky bottom-20 rounded-xl border border-admin-border bg-admin-card p-3 shadow-lg md:bottom-4">
        <Button onClick={salvar} disabled={salvando}>
          {salvando ? "Salvando..." : "Salvar preferências"}
        </Button>
      </div>
    </div>
  );

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader title="WhatsApp Business" />

        {conexao ? (
          <>
            <Panel>
              <PanelHeader title="Número que atende" description="Conexão oficial do WhatsApp Business" />
              <div className="p-4">
                <ConectarNumero lojaId={lojaId} conexao={conexao} />
              </div>
            </Panel>
            <Abas
              itens={[
                { valor: "conversas", rotulo: "Conversas" },
                { valor: "mensagens", rotulo: "Mensagens automáticas" },
              ]}
              valor={aba}
              onChange={setAba}
            />
            <div hidden={aba !== "conversas"}>
              <Atendimento lojaId={lojaId} />
            </div>
            <div hidden={aba !== "mensagens"}>{mensagens}</div>
          </>
        ) : (
          <>
            <Panel>
              <PanelHeader title="Conexão" description="Número que vai atender os clientes" action={<StatusBadge status="Pendente" />} />
              <div className="space-y-4 p-4">
                <div className="flex items-start gap-3 rounded-lg bg-sit-pendente-suave p-3 text-sm text-sit-pendente">
                  <AlertTriangle className="mt-0.5 size-5 shrink-0" />
                  <div>
                    <p className="font-bold">Não conectado: envio ainda indisponível</p>
                    <p className="mt-1">As preferências ficam salvas, mas nenhuma mensagem é enviada até o WhatsApp Business ser conectado ao sistema.</p>
                  </div>
                </div>
            <div className="max-w-sm">
              <Label htmlFor="wa-numero">Número do WhatsApp da loja</Label>
              <Input id="wa-numero" className="mt-2" type="tel" inputMode="numeric" placeholder="(11) 99999-9999" value={texto("numero")} onChange={(e) => set("numero", e.target.value)} />
              {numeroErro && <p className="mt-1.5 text-xs font-semibold text-admin-destructive">Número incompleto.</p>}
            </div>
                <Button onClick={salvar} disabled={salvando}>
                  {salvando ? "Salvando..." : "Salvar número"}
                </Button>
              </div>
            </Panel>
            <details>
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold">Preparar mensagens automáticas (ainda não são enviadas)</summary>
              {mensagens}
            </details>
          </>
        )}
      </div>
    </AppShell>
  );
}

"use client";

import { useState } from "react";
import { BellRing, Check } from "lucide-react";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { Button } from "@/components/ui/shadcn/button";
import { useToast } from "@/components/ui/toast/toast-context";
import { aplicarVariaveis, linkWhatsappMensagem, pertenceAoPublico, type ClienteCampanha } from "@/lib/marketing/campanha";
import type { Campanha, EnvioCampanha } from "@/lib/data/campanhas-admin";
import { registrarEnvioWhatsapp } from "@/lib/data/campanhas-admin-client";

/** Envio da campanha: WhatsApp assistido (abre o WhatsApp com a mensagem pronta, um cliente por vez)
 * e push (dispara pra todos os inscritos do público, pelo servidor). */
export function EnviarCampanha({
  campanha,
  lojaId,
  clientes,
  envios,
  comPush,
  onEnvio,
}: {
  campanha: Campanha;
  lojaId: string;
  clientes: ClienteCampanha[];
  envios: EnvioCampanha[];
  comPush: Set<string>;
  onEnvio: (novos: EnvioCampanha[]) => void;
}) {
  const { mostrarToast } = useToast();
  const [confirmandoPush, setConfirmandoPush] = useState(false);
  const [enviandoPush, setEnviandoPush] = useState(false);

  const mensagem = campanha.mensagem?.trim() ?? "";
  const encerrada = campanha.status === "cancelada" || campanha.status === "concluida";
  const publico = clientes.filter((c) => pertenceAoPublico(c, campanha.publico_alvo));
  const doCanal = (canal: "whatsapp" | "push") => new Set(envios.filter((e) => e.campanha_id === campanha.id && e.canal === canal).map((e) => e.cliente_id));
  const jaWhats = doCanal("whatsapp");
  const jaPush = doCanal("push");
  const pushPendentes = publico.filter((c) => comPush.has(c.id) && !jaPush.has(c.id)).length;

  if (!mensagem) return <p className="text-xs text-admin-muted-foreground">Escreva uma mensagem (Editar) para poder enviar.</p>;
  if (encerrada) return null;
  if (campanha.publico_alvo === "aniversariantes") {
    return <p className="text-xs text-admin-muted-foreground">Esse público não pode ser enviado: o cadastro não guarda data de nascimento.</p>;
  }

  async function marcarWhatsapp(c: ClienteCampanha) {
    if (jaWhats.has(c.id)) return;
    try {
      await registrarEnvioWhatsapp(lojaId, campanha.id, c.id);
      onEnvio([{ campanha_id: campanha.id, cliente_id: c.id, canal: "whatsapp" }]);
    } catch (e) {
      console.error(e);
      mostrarToast("Abriu o WhatsApp, mas não deu pra marcar como enviado.", "erro");
    }
  }

  async function enviarPush() {
    setEnviandoPush(true);
    try {
      const res = await fetch("/api/marketing/enviar-push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campanhaId: campanha.id }),
      });
      const json = (await res.json().catch(() => ({}))) as { enviadas?: number; falhas?: number; error?: string; motivo?: string };
      if (!res.ok) throw new Error(json.error ?? "Falha no envio.");
      if (!json.enviadas) {
        mostrarToast(json.motivo === "todos_ja_receberam" ? "Todos já receberam essa campanha." : "Ninguém desse público ativou os avisos.", "erro");
      } else {
        const novos = publico.filter((c) => comPush.has(c.id) && !jaPush.has(c.id)).map((c) => ({ campanha_id: campanha.id, cliente_id: c.id, canal: "push" as const }));
        onEnvio(novos);
        mostrarToast(`Push enviado para ${json.enviadas} cliente${json.enviadas === 1 ? "" : "s"}`);
      }
    } catch (e) {
      console.error(e);
      mostrarToast(e instanceof Error ? e.message : "Não deu pra enviar o push.", "erro");
    } finally {
      setEnviandoPush(false);
      setConfirmandoPush(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-admin-border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <BellRing className="size-4" /> Push
            </p>
            <p className="text-xs text-admin-muted-foreground">
              {pushPendentes} de {publico.length} cliente{publico.length === 1 ? "" : "s"} do público podem receber (ativaram os avisos). {jaPush.size > 0 && `${jaPush.size} já receberam.`}
            </p>
          </div>
          {confirmandoPush ? (
            <div className="flex gap-2">
              <Button variant="outline" className="h-11" onClick={() => setConfirmandoPush(false)} disabled={enviandoPush}>
                Voltar
              </Button>
              <Button className="h-11" onClick={enviarPush} disabled={enviandoPush}>
                {enviandoPush ? "Enviando..." : `Confirmar envio (${pushPendentes})`}
              </Button>
            </div>
          ) : (
            <Button className="h-11" disabled={pushPendentes === 0} onClick={() => setConfirmandoPush(true)}>
              Enviar push ({pushPendentes})
            </Button>
          )}
        </div>
      </div>

      <div className="rounded-md border border-admin-border">
        <p className="flex items-center gap-2 border-b border-admin-border px-3 py-2 text-sm font-semibold">
          <ChannelLogo origem="whatsapp" altura={16} /> WhatsApp
          <span className="text-xs font-normal text-admin-muted-foreground">
            {jaWhats.size} de {publico.length} enviado{jaWhats.size === 1 ? "" : "s"}
          </span>
        </p>
        {publico.length === 0 ? (
          <p className="p-3 text-xs text-admin-muted-foreground">Nenhum cliente nesse público hoje.</p>
        ) : (
          <ul className="divide-y divide-admin-border">
            {publico.map((c) => {
              const link = linkWhatsappMensagem(c.celular, aplicarVariaveis(mensagem, c.nome));
              const feito = jaWhats.has(c.id);
              return (
                <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="line-clamp-2 font-medium break-words">{c.nome}</p>
                    <p className="text-xs text-admin-muted-foreground">{c.celular || "Sem celular"}</p>
                  </div>
                  {!link ? (
                    <span className="text-xs text-admin-muted-foreground">Sem WhatsApp</span>
                  ) : (
                    <Button asChild variant={feito ? "ghost" : "outline"} className="h-11 shrink-0">
                      <a href={link} target="_blank" rel="noopener noreferrer" onClick={() => marcarWhatsapp(c)}>
                        {feito ? (
                          <>
                            <Check /> Enviado
                          </>
                        ) : (
                          "Enviar"
                        )}
                      </a>
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

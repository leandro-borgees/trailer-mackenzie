"use client";

// Visual novo (portado do protótipo Lovable "MesaViva", ver CLAUDE.md).
// Corresponde ao item "Configurações" do menu — só existe branding
// (cor de destaque) hoje; horário/entrega/usuários ainda não têm suporte
// no schema, ver resumo da PR.
import { useState } from "react";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader, Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { atualizarBrandingLojaSupabase } from "@/lib/data/loja-branding-admin";
import { atualizarTempoPreparoSupabase } from "@/lib/data/loja-config-actions";
import { cn } from "@/lib/cn";

export function LojaBrandingView({
  lojaId,
  nomeLoja,
  corPrimariaInicial,
  tempoPreparoMinutosInicial,
}: {
  lojaId: string;
  nomeLoja: string;
  corPrimariaInicial: string;
  tempoPreparoMinutosInicial: number;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [cor, setCor] = useState(corPrimariaInicial);
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);

  const [tempoPreparo, setTempoPreparo] = useState(String(tempoPreparoMinutosInicial));
  const [salvandoTempo, setSalvandoTempo] = useState(false);
  const [mensagemTempo, setMensagemTempo] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);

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
    if (!minutos || minutos <= 0) {
      setMensagemTempo({ tipo: "erro", texto: "Digite um número de minutos válido." });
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
        <PageHeader title="Configurações" description="Dados e identidade visual do seu food truck." />

        <Panel>
          <PanelHeader title="Cor de destaque" description="Usada nos botões, gradientes e destaques do site inteiro dessa loja." />
          <div className="space-y-4 p-5">
            <div className="flex items-center gap-4">
              <input
                type="color"
                value={cor}
                onChange={(e) => setCor(e.target.value)}
                aria-label="Cor de destaque da loja"
                className="h-14 w-14 flex-none cursor-pointer rounded-md border border-admin-border bg-transparent p-1"
              />
              <div className="flex-1">
                <p className="text-sm font-bold text-admin-foreground">{cor}</p>
                <button type="button" style={{ backgroundColor: cor }} className="mt-2 rounded-full px-4 py-2 text-xs font-extrabold text-white">
                  Prévia do botão
                </button>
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

        <Panel>
          <PanelHeader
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

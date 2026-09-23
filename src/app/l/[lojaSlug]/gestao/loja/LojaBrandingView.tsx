"use client";

// Visual novo (portado do protótipo Lovable "MesaViva", ver CLAUDE.md).
// Corresponde ao item "Configurações" do menu — só existe branding
// (cor de destaque) hoje; horário/entrega/usuários ainda não têm suporte
// no schema, ver resumo da PR.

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
          <PanelHeader title="Cor da sua loja" description="Usada nos botões e destaques do cardápio que o seu cliente vê." />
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

            <div className="rounded-lg border border-admin-border bg-admin-muted/50 p-4">
              <p className="mb-3 text-xs font-bold uppercase text-admin-muted-foreground">Prévia no cardápio</p>
              <div className="flex items-center justify-between gap-3 rounded-xl bg-white p-3 shadow-sm">
                <span className="text-sm font-bold text-admin-foreground">2 itens · R$ 58,20</span>
                <span style={{ backgroundColor: cor }} className="rounded-lg px-4 py-2.5 text-sm font-extrabold text-white">
                  Ver carrinho
                </span>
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

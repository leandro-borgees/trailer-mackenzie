"use client";

// Visual novo (portado do protótipo Lovable "MesaViva", ver CLAUDE.md).
import { useState } from "react";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader, Panel, PanelHeader, Segmented } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { atualizarConfiguracaoPagamentoSupabase } from "@/lib/data/pagamentos-admin";
import { cn } from "@/lib/cn";
import type { GatewayPagamento } from "@/lib/pagamento/tipos";

const gatewayLabel: Record<GatewayPagamento, string> = { pagbank: "PagBank", mercado_pago: "Mercado Pago" };

const fieldClass =
  "w-full rounded-md border border-admin-input bg-admin-card px-3 py-2 text-sm text-admin-foreground placeholder:text-admin-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring";

interface PagamentosViewProps {
  lojaId: string;
  nomeLoja: string;
  indisponivel?: boolean;
  gatewayAtivoInicial?: GatewayPagamento;
  mercadoPagoPublicKeyInicial?: string;
  pagbankAmbienteInicial?: "sandbox" | "producao";
  pagbankTokenMascarado?: string | null;
  mercadoPagoAccessTokenMascarado?: string | null;
  mercadoPagoWebhookSecretMascarado?: string | null;
}

export function PagamentosView({
  lojaId,
  nomeLoja,
  indisponivel,
  gatewayAtivoInicial = "pagbank",
  mercadoPagoPublicKeyInicial = "",
  pagbankAmbienteInicial = "sandbox",
  pagbankTokenMascarado = null,
  mercadoPagoAccessTokenMascarado = null,
  mercadoPagoWebhookSecretMascarado = null,
}: PagamentosViewProps) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [gatewayAtivo, setGatewayAtivo] = useState<GatewayPagamento>(gatewayAtivoInicial);
  const [pagbankToken, setPagbankToken] = useState("");
  const [pagbankAmbiente, setPagbankAmbiente] = useState<"sandbox" | "producao">(pagbankAmbienteInicial);
  const [mercadoPagoAccessToken, setMercadoPagoAccessToken] = useState("");
  const [mercadoPagoPublicKey, setMercadoPagoPublicKey] = useState(mercadoPagoPublicKeyInicial);
  const [mercadoPagoWebhookSecret, setMercadoPagoWebhookSecret] = useState("");

  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);

  async function salvar() {
    setSalvando(true);
    setMensagem(null);
    try {
      await atualizarConfiguracaoPagamentoSupabase(lojaId, {
        gatewayAtivo,
        mercadoPagoPublicKey,
        pagbankAmbiente,
        pagbankToken: pagbankToken || undefined,
        mercadoPagoAccessToken: mercadoPagoAccessToken || undefined,
        mercadoPagoWebhookSecret: mercadoPagoWebhookSecret || undefined,
      });
      setPagbankToken("");
      setMercadoPagoAccessToken("");
      setMercadoPagoWebhookSecret("");
      setMensagem({ tipo: "sucesso", texto: "Configuração salva!" });
    } catch (e) {
      console.error(e);
      setMensagem({ tipo: "erro", texto: "Não deu pra salvar agora. Tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  if (indisponivel) {
    return (
      <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
        <PageHeader title="Pagamentos" description="Configuração de pagamentos disponível só com o backend conectado." />
      </AppShell>
    );
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader title="Pagamentos" description="Configure o gateway de pagamento do seu food truck." />

        <Panel>
          <PanelHeader title="Gateway ativo" description="É esse gateway que processa os pedidos dos clientes agora." />
          <div className="p-5">
            <Segmented
              items={Object.values(gatewayLabel)}
              value={gatewayLabel[gatewayAtivo]}
              onChange={(v) => setGatewayAtivo((Object.keys(gatewayLabel) as GatewayPagamento[]).find((k) => gatewayLabel[k] === v)!)}
            />
          </div>
        </Panel>

        {gatewayAtivo === "pagbank" ? (
          <Panel>
            <PanelHeader title="Configuração do PagBank" />
            <div className="space-y-4 p-5">
              <div>
                <label htmlFor="pagbankToken" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                  Token de API
                </label>
                <Input
                  id="pagbankToken"
                  type="password"
                  placeholder={pagbankTokenMascarado ? `Salvo: ${pagbankTokenMascarado}` : "Cole o token aqui"}
                  value={pagbankToken}
                  onChange={(e) => setPagbankToken(e.target.value)}
                />
                <p className="mt-1.5 text-xs text-admin-muted-foreground">Deixe em branco pra manter o token já salvo.</p>
              </div>
              <div>
                <label htmlFor="pagbankAmbiente" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                  Ambiente
                </label>
                <select id="pagbankAmbiente" value={pagbankAmbiente} onChange={(e) => setPagbankAmbiente(e.target.value as "sandbox" | "producao")} className={fieldClass}>
                  <option value="sandbox">Sandbox (testes, sem dinheiro real)</option>
                  <option value="producao">Produção (dinheiro real)</option>
                </select>
              </div>
            </div>
          </Panel>
        ) : (
          <Panel>
            <PanelHeader title="Configuração do Mercado Pago" />
            <div className="space-y-4 p-5">
              <div>
                <label htmlFor="mpToken" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                  Access Token
                </label>
                <Input
                  id="mpToken"
                  type="password"
                  placeholder={mercadoPagoAccessTokenMascarado ? `Salvo: ${mercadoPagoAccessTokenMascarado}` : "Cole o access token aqui"}
                  value={mercadoPagoAccessToken}
                  onChange={(e) => setMercadoPagoAccessToken(e.target.value)}
                />
                <p className="mt-1.5 text-xs text-admin-muted-foreground">Deixe em branco pra manter o token já salvo.</p>
              </div>
              <div>
                <label htmlFor="mpPublicKey" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                  Public Key
                </label>
                <Input id="mpPublicKey" value={mercadoPagoPublicKey} onChange={(e) => setMercadoPagoPublicKey(e.target.value)} placeholder="Cole a public key aqui" />
              </div>
              <div>
                <label htmlFor="mpWebhookSecret" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                  Webhook Secret
                </label>
                <Input
                  id="mpWebhookSecret"
                  type="password"
                  placeholder={mercadoPagoWebhookSecretMascarado ? `Salvo: ${mercadoPagoWebhookSecretMascarado}` : "Cole a chave secreta do webhook aqui"}
                  value={mercadoPagoWebhookSecret}
                  onChange={(e) => setMercadoPagoWebhookSecret(e.target.value)}
                />
                <p className="mt-1.5 text-xs text-admin-muted-foreground">Deixe em branco pra manter a chave já salva.</p>
              </div>
            </div>
          </Panel>
        )}

        {mensagem && (
          <p className={cn("text-sm font-bold", mensagem.tipo === "sucesso" ? "text-admin-success" : "text-admin-destructive")}>{mensagem.texto}</p>
        )}

        <Button onClick={salvar} disabled={salvando}>
          {salvando ? "Salvando..." : "Salvar"}
        </Button>
      </div>
    </AppShell>
  );
}

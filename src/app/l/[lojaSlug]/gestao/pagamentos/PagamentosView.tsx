"use client";

// Visual novo (portado do protótipo Lovable "MesaViva", ver CLAUDE.md).
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader, Panel, PanelHeader, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { atualizarConfiguracaoPagamentoSupabase } from "@/lib/data/pagamentos-admin";
import { cn } from "@/lib/cn";
import type { GatewayPagamento } from "@/lib/pagamento/tipos";

const gatewayLabel: Record<GatewayPagamento, string> = { pagbank: "PagBank", mercado_pago: "Mercado Pago" };

function WebhookUrl({ caminho }: { caminho: string }) {
  const [origem, setOrigem] = useState("");
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    // origem só existe no navegador; ler no useState causaria erro de hidratação.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrigem(window.location.origin);
  }, []);
  const url = `${origem}${caminho}`;

  async function copiar() {
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 1500);
    } catch {
      // sem permissão de área de transferência: a URL continua visível.
    }
  }

  return (
    <div>
      <span className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">URL do webhook (cole no painel do gateway)</span>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-md bg-admin-muted px-3 py-2 text-xs">{origem ? url : caminho}</code>
        <Button type="button" variant="outline" size="icon" aria-label="Copiar URL do webhook" onClick={copiar}>
          {copiado ? <Check /> : <Copy />}
        </Button>
      </div>
    </div>
  );
}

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
  pagbankTokenMascarado: pagbankTokenMascaradoInicial = null,
  mercadoPagoAccessTokenMascarado: mercadoPagoAccessTokenMascaradoInicial = null,
  mercadoPagoWebhookSecretMascarado = null,
}: PagamentosViewProps) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [gatewayAtivo, setGatewayAtivo] = useState<GatewayPagamento>(gatewayAtivoInicial);
  const [pagbankToken, setPagbankToken] = useState("");
  const [pagbankAmbiente, setPagbankAmbiente] = useState<"sandbox" | "producao">(pagbankAmbienteInicial);
  const [mercadoPagoAccessToken, setMercadoPagoAccessToken] = useState("");
  const [mercadoPagoPublicKey, setMercadoPagoPublicKey] = useState(mercadoPagoPublicKeyInicial);
  const [mercadoPagoWebhookSecret, setMercadoPagoWebhookSecret] = useState("");

  // depois de salvar um token novo ele passa a contar como "salvo" sem recarregar a tela
  const [pagbankTokenMascarado, setPagbankTokenMascarado] = useState(pagbankTokenMascaradoInicial);
  const [mercadoPagoAccessTokenMascarado, setMercadoPagoAccessTokenMascarado] = useState(mercadoPagoAccessTokenMascaradoInicial);
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);

  async function salvar() {
    setMensagem(null);
    const temCredencial =
      gatewayAtivo === "pagbank"
        ? !!(pagbankToken.trim() || pagbankTokenMascarado)
        : !!(mercadoPagoAccessToken.trim() || mercadoPagoAccessTokenMascarado);
    if (!temCredencial) {
      setMensagem({ tipo: "erro", texto: `Informe as credenciais do ${gatewayLabel[gatewayAtivo]} antes de ativá-lo, senão os clientes não conseguem pagar.` });
      return;
    }
    setSalvando(true);
    try {
      await atualizarConfiguracaoPagamentoSupabase(lojaId, {
        gatewayAtivo,
        mercadoPagoPublicKey,
        pagbankAmbiente,
        pagbankToken: pagbankToken || undefined,
        mercadoPagoAccessToken: mercadoPagoAccessToken || undefined,
        mercadoPagoWebhookSecret: mercadoPagoWebhookSecret || undefined,
      });
      if (pagbankToken.trim()) setPagbankTokenMascarado(`•••• ${pagbankToken.trim().slice(-4)}`);
      if (mercadoPagoAccessToken.trim()) setMercadoPagoAccessTokenMascarado(`•••• ${mercadoPagoAccessToken.trim().slice(-4)}`);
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
          <PanelHeader eyebrow="Cobrança" title="Gateway ativo" description="É esse gateway que processa os pedidos dos clientes agora." />
          <div className="grid gap-3 p-5 sm:grid-cols-2">
            {(Object.keys(gatewayLabel) as GatewayPagamento[]).map((g) => {
              const configurado = g === "pagbank" ? !!pagbankTokenMascarado : !!mercadoPagoAccessTokenMascarado;
              const ativo = gatewayAtivo === g;
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGatewayAtivo(g)}
                  className={cn(
                    "rounded-lg border p-4 text-left transition-colors",
                    ativo ? "border-admin-primary ring-1 ring-admin-primary" : "border-admin-border hover:bg-admin-muted/50",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold">{gatewayLabel[g]}</span>
                    {ativo && <StatusBadge status="Ativo" />}
                  </div>
                  <p className="mt-1 text-xs text-admin-muted-foreground">
                    {configurado ? "Credenciais salvas" : "Sem credenciais salvas"}
                  </p>
                  <p className="mt-2 text-xs text-admin-muted-foreground">
                    {g === "mercado_pago" ? "Pix validado em produção. Cartão ainda não testado." : "Ainda não testado em produção."}
                  </p>
                </button>
              );
            })}
          </div>
        </Panel>

        {gatewayAtivo === "pagbank" ? (
          <Panel>
            <PanelHeader eyebrow="Credenciais" title="Configuração do PagBank" />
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
              <WebhookUrl caminho={`/api/webhooks/pagbank/${lojaId}`} />
              <div>
                <label htmlFor="pagbankAmbiente" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                  Ambiente
                </label>
                <select id="pagbankAmbiente" value={pagbankAmbiente} onChange={(e) => setPagbankAmbiente(e.target.value as "sandbox" | "producao")} className={fieldClass}>
                  <option value="sandbox">Sandbox (testes, sem dinheiro real)</option>
                  <option value="producao">Produção (dinheiro real)</option>
                </select>
                {pagbankAmbiente === "sandbox" && (
                  <p className="mt-1.5 text-xs font-semibold text-admin-warning-foreground">Ambiente de testes: os pagamentos não são reais.</p>
                )}
              </div>
            </div>
          </Panel>
        ) : (
          <Panel>
            <PanelHeader eyebrow="Credenciais" title="Configuração do Mercado Pago" />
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
              <WebhookUrl caminho={`/api/webhooks/mercadopago/${lojaId}`} />
              <p className="text-xs text-admin-muted-foreground">No painel do Mercado Pago, ative o evento Orders para esta URL.</p>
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

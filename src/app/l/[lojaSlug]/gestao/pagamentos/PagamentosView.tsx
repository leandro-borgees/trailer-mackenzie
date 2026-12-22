"use client";

// Visual novo (portado do protótipo Lovable "MesaViva", ver CLAUDE.md).
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader, Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { atualizarConfiguracaoPagamentoSupabase } from "@/lib/data/pagamentos-admin";
import { cn } from "@/lib/cn";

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

interface PagamentosViewProps {
  lojaId: string;
  nomeLoja: string;
  indisponivel?: boolean;
  mercadoPagoPublicKeyInicial?: string;
  mercadoPagoAccessTokenMascarado?: string | null;
  mercadoPagoWebhookSecretMascarado?: string | null;
}

export function PagamentosView({
  lojaId,
  nomeLoja,
  indisponivel,
  mercadoPagoPublicKeyInicial = "",
  mercadoPagoAccessTokenMascarado: mercadoPagoAccessTokenMascaradoInicial = null,
  mercadoPagoWebhookSecretMascarado = null,
}: PagamentosViewProps) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [mercadoPagoAccessToken, setMercadoPagoAccessToken] = useState("");
  const [mercadoPagoPublicKey, setMercadoPagoPublicKey] = useState(mercadoPagoPublicKeyInicial);
  const [mercadoPagoWebhookSecret, setMercadoPagoWebhookSecret] = useState("");

  // depois de salvar um token novo ele passa a contar como "salvo" sem recarregar a tela
  const [mercadoPagoAccessTokenMascarado, setMercadoPagoAccessTokenMascarado] = useState(mercadoPagoAccessTokenMascaradoInicial);
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);

  async function salvar() {
    setMensagem(null);
    if (!(mercadoPagoAccessToken.trim() || mercadoPagoAccessTokenMascarado)) {
      setMensagem({ tipo: "erro", texto: "Informe as credenciais do Mercado Pago, senão os clientes não conseguem pagar." });
      return;
    }
    setSalvando(true);
    try {
      await atualizarConfiguracaoPagamentoSupabase(lojaId, {
        mercadoPagoPublicKey,
        mercadoPagoAccessToken: mercadoPagoAccessToken || undefined,
        mercadoPagoWebhookSecret: mercadoPagoWebhookSecret || undefined,
      });
      if (mercadoPagoAccessToken.trim()) setMercadoPagoAccessTokenMascarado(`•••• ${mercadoPagoAccessToken.trim().slice(-4)}`);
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
        <PageHeader title="Pagamentos" description="Configure o Mercado Pago da sua loja." />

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

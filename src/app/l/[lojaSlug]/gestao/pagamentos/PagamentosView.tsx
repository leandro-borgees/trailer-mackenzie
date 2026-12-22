"use client";

// Visual novo (portado do protótipo Lovable "MesaViva", ver CLAUDE.md).
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { useGestao } from "@/components/admin/mesaviva/gestao-context";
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

const RETORNOS: Record<string, string> = {
  ok: "Mercado Pago conectado!",
  negado: "A autorização foi cancelada no Mercado Pago.",
  erro: "Não deu pra conectar. Tente de novo.",
};

interface PagamentosViewProps {
  lojaId: string;
  nomeLoja: string;
  indisponivel?: boolean;
  /** taxa fixa da plataforma por venda online nesta loja; 0 = desligada */
  comissaoCentavos?: number;
  contaConectada?: { nome: string | null; id: string; validade: string } | null;
  podeConectar?: boolean;
  retornoConexao?: string;
  mercadoPagoPublicKeyInicial?: string;
  mercadoPagoAccessTokenMascarado?: string | null;
  mercadoPagoWebhookSecretMascarado?: string | null;
}

export function PagamentosView({
  lojaId,
  nomeLoja,
  indisponivel,
  comissaoCentavos = 0,
  contaConectada = null,
  podeConectar = false,
  retornoConexao,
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

  const router = useRouter();
  // o mesmo "recebe ou não" do aviso no topo do painel (calculado no servidor)
  const gestao = useGestao();
  const [conectando, setConectando] = useState(false);

  async function chamarConexao(acao: "conectar" | "desconectar") {
    if (acao === "desconectar" && !window.confirm("Desconectar o Mercado Pago? A loja pode parar de receber pagamentos.")) return;
    setMensagem(null);
    setConectando(true);
    try {
      const r = await fetch(`/api/integracoes/mercadopago/${acao}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lojaId }),
      });
      const dados = await r.json().catch(() => null);
      if (!r.ok) throw new Error(dados?.error ?? "Não deu certo agora. Tente de novo.");
      if (acao === "conectar") {
        window.location.assign(dados.url);
        return;
      }
      router.replace(`/l/${lojaSlug}/gestao/pagamentos`);
      router.refresh();
    } catch (e) {
      setMensagem({ tipo: "erro", texto: e instanceof Error ? e.message : "Não deu certo agora. Tente de novo." });
    }
    setConectando(false);
  }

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
      router.refresh();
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

        {retornoConexao && RETORNOS[retornoConexao] && (
          <p className={cn("text-sm font-bold", retornoConexao === "ok" ? "text-admin-success" : "text-admin-destructive")}>
            {RETORNOS[retornoConexao]}
          </p>
        )}

        {gestao && (
          <p role="status" className={cn("rounded-xl px-4 py-3 text-base font-extrabold", gestao.recebePagamento ? "bg-sit-pronto-suave text-sit-pronto" : "bg-sit-erro-suave text-sit-erro")}>
            {gestao.recebePagamento ? "Recebendo pagamentos online" : "Não recebe pagamentos online ainda"}
          </p>
        )}

        {mensagem && (
          <p className={cn("text-sm font-bold", mensagem.tipo === "sucesso" ? "text-admin-success" : "text-admin-destructive")}>{mensagem.texto}</p>
        )}

        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className="space-y-4">
        {(contaConectada || podeConectar) && (
          <Panel>
            <PanelHeader eyebrow="Conta" title="Mercado Pago" />
            <div className="space-y-3 p-5">
              {contaConectada ? (
                <>
                  <p className="text-sm font-bold break-words">
                    Conectado: {contaConectada.nome ?? "conta"} (ID {contaConectada.id})
                  </p>
                  {new Date(contaConectada.validade) <= new Date() && (
                    <p className="text-sm font-bold text-admin-destructive">O acesso venceu. Conecte de novo pra voltar a receber.</p>
                  )}
                  <p className="text-xs text-admin-muted-foreground">Acesso válido até {new Date(contaConectada.validade).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}.</p>
                  <div className="flex flex-wrap gap-2">
                    {podeConectar && (
                      <Button variant="outline" onClick={() => chamarConexao("conectar")} disabled={conectando}>
                        Conectar de novo
                      </Button>
                    )}
                    <Button variant="ghost" onClick={() => chamarConexao("desconectar")} disabled={conectando}>
                      Desconectar
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-sm text-admin-muted-foreground">Entre na sua conta e autorize. Não precisa copiar token.</p>
                  <Button className="w-full sm:w-auto" onClick={() => chamarConexao("conectar")} disabled={conectando}>
                    Conectar Mercado Pago
                  </Button>
                </>
              )}
            </div>
          </Panel>
        )}

        {comissaoCentavos > 0 && (
          <Panel>
            <PanelHeader eyebrow="Taxa" title="Taxa da MesaViva" />
            <p className="p-5 text-sm">
              A cada venda paga online (Pix ou cartão) são retidos <b>{(comissaoCentavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</b> para a MesaViva,
              além da taxa do próprio Mercado Pago. O valor é descontado na hora, e o restante fica na sua conta. Aparece separado em Dinheiro.
            </p>
          </Panel>
        )}

          </div>
        {!contaConectada && (
        <Panel>
          <details open={!podeConectar || !!mercadoPagoAccessTokenMascaradoInicial}>
          <summary className="cursor-pointer px-4 py-3 text-base font-extrabold">{podeConectar ? "Avançado: colar credenciais na mão" : "Credenciais do Mercado Pago"}</summary>
                    <div className="space-y-4 border-t border-admin-border p-5">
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
          <div className="px-5 pb-5">
            <Button variant={podeConectar ? "outline" : "default"} className="w-full sm:w-auto" onClick={salvar} disabled={salvando}>
              {salvando ? "Salvando..." : "Salvar"}
            </Button>
          </div>
          </details>
        </Panel>
        )}

        </div>
      </div>
    </AppShell>
  );
}

"use client";

// Visual novo (portado do protótipo Lovable "TeiFood", ver CLAUDE.md).
import { useEffect, useState, type ReactNode } from "react";
import { useParams, useRouter } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { useGestao } from "@/components/admin/mesaviva/gestao-context";
import { FUNDO_SITUACAO, PageHeader, Panel, PanelHeader, type Situacao } from "@/components/admin/mesaviva/shared";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { atualizarConfiguracaoPagamentoSupabase } from "@/lib/data/pagamentos-admin";
import { cn } from "@/lib/cn";

function Selo({ situacao, children }: { situacao: Situacao; children: ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-[5px] px-2.5 py-1 text-xs font-bold", FUNDO_SITUACAO[situacao])}>{children}</span>;
}

/** Linha "rótulo à esquerda, valor à direita". */
function Linha({ rotulo, detalhe, children }: { rotulo: string; detalhe?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
      <div className="min-w-0 flex-1 basis-40">
        <p className="text-sm font-bold">{rotulo}</p>
        {detalhe && <p className="mt-0.5 max-w-2xl text-xs text-admin-muted-foreground">{detalhe}</p>}
      </div>
      {children && <div className="min-w-0 break-words text-right text-sm">{children}</div>}
    </div>
  );
}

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
        <code className="min-w-0 flex-1 truncate rounded-md bg-admin-muted px-3 py-3 text-xs">{origem ? url : caminho}</code>
        <Button type="button" variant="outline" size="icon" className="size-11 shrink-0" aria-label="Copiar URL do webhook" onClick={copiar}>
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

  const vencida = !!contaConectada && new Date(contaConectada.validade) <= new Date();

  if (indisponivel) {
    return (
      <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
        <PageHeader title="Pagamentos" description="Configuração de pagamentos disponível só com o backend conectado." />
      </AppShell>
    );
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader title="Pagamentos" description="Gerencie a conta de recebimento." />

        {retornoConexao && RETORNOS[retornoConexao] && (
          <p role={retornoConexao === "ok" ? "status" : "alert"} className={cn("rounded-lg px-4 py-3 text-sm font-bold", FUNDO_SITUACAO[retornoConexao === "ok" ? "pronto" : "erro"])}>
            {RETORNOS[retornoConexao]}
          </p>
        )}

        {mensagem && (
          <p role={mensagem.tipo === "sucesso" ? "status" : "alert"} className={cn("rounded-lg px-4 py-3 text-sm font-bold", FUNDO_SITUACAO[mensagem.tipo === "sucesso" ? "pronto" : "erro"])}>
            {mensagem.texto}
          </p>
        )}

        <Panel>
          <PanelHeader
            title="Mercado Pago"
            // eslint-disable-next-line @next/next/no-img-element -- logo local pequena
            icone={<img src="/pagamentos/mercadopago.svg" alt="" width={24} height={24} className="shrink-0" />}
          />
          <div className="divide-y divide-admin-border px-4">
            {gestao && (
              <Linha rotulo="Recebimento online">
                <span role="status">
                  <Selo situacao={gestao.recebePagamento ? "pronto" : "erro"}>
                    {gestao.recebePagamento ? "Recebendo pagamentos online" : "Não recebe pagamentos online ainda"}
                  </Selo>
                </span>
              </Linha>
            )}
            {contaConectada ? (
              <>
                <Linha rotulo="Conta vinculada" detalhe={`Conectado: ${contaConectada.nome ?? "conta"} (ID ${contaConectada.id})`}>
                  <Selo situacao={vencida ? "erro" : "pronto"}>{vencida ? "Acesso vencido" : "Conectada"}</Selo>
                </Linha>
                <Linha rotulo="Acesso válido até" detalhe={vencida ? <span className="font-bold text-sit-erro">O acesso venceu. Conecte de novo pra voltar a receber.</span> : undefined}>
                  <span className="tabular-nums">{new Date(contaConectada.validade).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span>
                </Linha>
              </>
            ) : (
              podeConectar && <Linha rotulo="Conta vinculada" detalhe="Entre na sua conta e autorize. Não precisa copiar token." />
            )}
            {comissaoCentavos > 0 && (
              <Linha
                rotulo="Taxa do TeiFood"
                detalhe={`A cada venda paga online (Pix ou cartão) são retidos ${(comissaoCentavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} para a TeiFood, além da taxa do próprio Mercado Pago. O valor é descontado na hora, e o restante fica na sua conta. Aparece separado em Dinheiro.`}
              />
            )}
          </div>
          {(contaConectada || podeConectar) && (
            <div className="flex flex-wrap gap-2 border-t border-admin-border p-4">
              {contaConectada ? (
                <>
                  {podeConectar && (
                    <Button variant="outline" className="h-11" onClick={() => chamarConexao("conectar")} disabled={conectando}>
                      Conectar de novo
                    </Button>
                  )}
                  <Button variant="ghost" className="h-11" onClick={() => chamarConexao("desconectar")} disabled={conectando}>
                    Desconectar
                  </Button>
                </>
              ) : (
                <Button className="h-11 w-full sm:w-auto" onClick={() => chamarConexao("conectar")} disabled={conectando}>
                  Conectar Mercado Pago
                </Button>
              )}
            </div>
          )}
        </Panel>

        {!contaConectada && (
          <Panel>
            <details open={!podeConectar || !!mercadoPagoAccessTokenMascaradoInicial}>
              <summary className="min-h-11 cursor-pointer px-4 py-3 text-base font-extrabold">
                {podeConectar ? "Avançado: colar credenciais na mão" : "Credenciais do Mercado Pago"}
              </summary>
              <div className="grid gap-4 border-t border-admin-border p-4 md:grid-cols-2">
            <div>
              <label htmlFor="mpToken" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                Access Token
              </label>
              <Input
                className="h-11"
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
              <Input className="h-11" id="mpPublicKey" value={mercadoPagoPublicKey} onChange={(e) => setMercadoPagoPublicKey(e.target.value)} placeholder="Cole a public key aqui" />
            </div>
            <div>
              <label htmlFor="mpWebhookSecret" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                Webhook Secret
              </label>
              <Input
                className="h-11"
                id="mpWebhookSecret"
                type="password"
                placeholder={mercadoPagoWebhookSecretMascarado ? `Salvo: ${mercadoPagoWebhookSecretMascarado}` : "Cole a chave secreta do webhook aqui"}
                value={mercadoPagoWebhookSecret}
                onChange={(e) => setMercadoPagoWebhookSecret(e.target.value)}
              />
              <p className="mt-1.5 text-xs text-admin-muted-foreground">Deixe em branco pra manter a chave já salva.</p>
            </div>
            <div className="min-w-0 self-start">
            <WebhookUrl caminho={`/api/webhooks/mercadopago/${lojaId}`} />
            <p className="mt-1.5 text-xs text-admin-muted-foreground">No painel do Mercado Pago, ative o evento Orders para esta URL.</p>
            </div>
          </div>
          <div className="px-4 pb-4">
            <Button variant={podeConectar ? "outline" : "default"} className="h-11 w-full sm:w-auto" onClick={salvar} disabled={salvando}>
              {salvando ? "Salvando..." : "Salvar"}
            </Button>
          </div>
          </details>
        </Panel>
        )}
      </div>
    </AppShell>
  );
}

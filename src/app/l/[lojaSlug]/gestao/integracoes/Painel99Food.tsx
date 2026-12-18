"use client";

// Contas da 99Food da loja. Cada loja na 99Food é uma CONTA com o seu identificador de vínculo (`app_shop_id`),
// que o lojista cadastra no portal da 99Food. A conta antiga usa o id da loja; as novas, o id da própria conta.
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { useToast } from "@/components/ui/toast/toast-context";
import type { IntegracaoLoja } from "@/lib/data/integracoes";

const nomeDaConta = (c: IntegracaoLoja) => c.nome_curto?.trim() || c.merchant_nome?.trim() || "Conta da 99Food";

export function Painel99Food({
  lojaId,
  lojaDeTeste,
  contas,
  multiplasContas,
}: {
  lojaId: string;
  lojaDeTeste: boolean;
  contas: IntegracaoLoja[];
  multiplasContas: boolean;
}) {
  const router = useRouter();
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const { mostrarToast } = useToast();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [nomes, setNomes] = useState<Record<string, string>>({});
  const [novoNome, setNovoNome] = useState("");
  const conectadas = contas.filter((c) => c.status === "conectada");
  const podeAdicionar = contas.length === 0 || multiplasContas;

  async function chamar(caminho: string, corpo: Record<string, unknown>, mensagem: string): Promise<boolean> {
    setOcupado(true);
    setErro(null);
    try {
      const r = await fetch(`/api/integracoes/99food/${caminho}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lojaId, ...corpo }),
      });
      const dados = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(dados.error ?? "Não foi possível concluir.");
      mostrarToast(mensagem);
      router.refresh();
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível concluir.");
      return false;
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Panel>
      <PanelHeader
        eyebrow="Delivery"
        title="99Food"
        description={conectadas.length > 1 ? `${conectadas.length} lojas da 99Food neste painel.` : "Receba os pedidos da 99Food no mesmo painel."}
        action={
          <span className="inline-flex items-center rounded-full bg-admin-muted px-2.5 py-1 text-xs font-semibold text-admin-muted-foreground">
            {conectadas.length > 0 ? "Conectada" : "Desconectada"}
          </span>
        }
      />
      <div className="space-y-4 p-5">
        {contas.map((c) => {
          const conectada = c.status === "conectada";
          return (
            <div key={c.id} className="space-y-3 rounded-lg border border-admin-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="truncate text-sm font-semibold text-admin-foreground">{nomeDaConta(c)}</p>
                <span className="text-xs font-semibold text-admin-muted-foreground">{conectada ? "Conectada" : c.status === "aguardando_autorizacao" ? "Aguardando vínculo" : "Desconectada"}</span>
              </div>

              <div className="space-y-1">
                <p className="text-xs text-admin-muted-foreground">
                  Identificador desta loja (app_shop_id): cadastre no portal da 99Food ao vincular a loja ao app.
                </p>
                <div className="flex items-center gap-2">
                  <code className="block min-w-0 flex-1 break-all rounded-md bg-admin-muted px-3 py-2 text-xs">{c.app_shop_id ?? lojaId}</code>
                  <Button variant="outline" onClick={() => navigator.clipboard?.writeText(c.app_shop_id ?? lojaId).then(() => mostrarToast("Identificador copiado."))}>
                    Copiar
                  </Button>
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Input
                  aria-label={`Nome curto da conta ${nomeDaConta(c)}`}
                  value={nomes[c.id] ?? c.nome_curto ?? ""}
                  onChange={(e) => setNomes((n) => ({ ...n, [c.id]: e.target.value }))}
                  placeholder="Nome curto (ex.: Centro)"
                  maxLength={24}
                  className="sm:max-w-xs"
                />
                <Button variant="outline" disabled={ocupado || !(nomes[c.id] ?? "").trim() || (nomes[c.id] ?? "") === (c.nome_curto ?? "")} onClick={() => chamar("conexao", { acao: "nome", conexaoId: c.id, nomeCurto: nomes[c.id] }, "Nome da conta salvo.")}>
                  Salvar nome
                </Button>
              </div>

              {conectada ? (
                <>
                  <label className="flex cursor-pointer items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={c.auto_confirmar}
                      disabled={ocupado}
                      onChange={(e) => chamar("conexao", { acao: "auto", conexaoId: c.id, valor: e.target.checked }, e.target.checked ? "Aceite automático ligado." : "Aceite automático desligado.")}
                    />
                    <span>
                      <span className="block font-semibold text-admin-foreground">Aceitar pedidos desta conta automaticamente</span>
                      <span className="text-xs text-admin-muted-foreground">
                        Desligado, o pedido chega em Novos e alguém precisa tocar em Aceitar. Sem resposta em 5 minutos, a 99Food cancela.
                      </span>
                    </span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" asChild>
                      <a href={`/l/${lojaSlug}/gestao/integracoes/vinculos?conta=${c.id}`}>Vincular produtos</a>
                    </Button>
                    {lojaDeTeste && (
                      <Button
                        variant="outline"
                        disabled={ocupado}
                        onClick={() => {
                          if (window.confirm(`Isso substitui o cardápio inteiro de "${nomeDaConta(c)}" na 99Food pelos produtos daqui. Enviar?`)) {
                            chamar("cardapio", { conexaoId: c.id }, "Cardápio enviado. A 99Food leva alguns minutos para processar.");
                          }
                        }}
                      >
                        Enviar cardápio para a 99Food
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      disabled={ocupado}
                      onClick={() => {
                        if (window.confirm(`Desconectar a conta "${nomeDaConta(c)}" da 99Food? As outras contas continuam, e os pedidos antigos ficam no histórico.`)) {
                          chamar("conexao", { acao: "desconectar", conexaoId: c.id }, "99Food desconectada.");
                        }
                      }}
                    >
                      Desconectar
                    </Button>
                  </div>
                </>
              ) : (
                <Button disabled={ocupado} onClick={() => chamar("conexao", { acao: "conectar", conexaoId: c.id }, "99Food conectada!")}>
                  {ocupado ? "Conferindo..." : "Conferir vínculo e conectar"}
                </Button>
              )}
            </div>
          );
        })}

        {contas.length === 0 && (
          <p className="text-sm text-admin-foreground">Crie a conta, vincule a loja ao app no portal da 99Food usando o identificador que aparecer e depois toque em Conectar.</p>
        )}

        {podeAdicionar ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input aria-label="Nome curto da nova conta da 99Food" value={novoNome} onChange={(e) => setNovoNome(e.target.value)} placeholder="Nome curto (opcional)" maxLength={24} className="sm:max-w-xs" />
            <Button
              variant={contas.length === 0 ? "default" : "outline"}
              disabled={ocupado}
              onClick={async () => {
                if (await chamar("conexao", { acao: "criar", ...(novoNome.trim() ? { nomeCurto: novoNome } : {}) }, "Conta criada. Cadastre o identificador na 99Food e conecte.")) setNovoNome("");
              }}
            >
              {contas.length === 0 ? "Criar conta da 99Food" : "Adicionar outra loja da 99Food"}
            </Button>
          </div>
        ) : (
          <p className="text-xs text-admin-muted-foreground">Ligar uma segunda conta ainda não está disponível: falta uma atualização do banco de dados. Avise o suporte do Trailler.</p>
        )}
        {erro && (
          <p role="alert" className="text-sm text-admin-destructive">
            {erro}
          </p>
        )}
      </div>
    </Panel>
  );
}

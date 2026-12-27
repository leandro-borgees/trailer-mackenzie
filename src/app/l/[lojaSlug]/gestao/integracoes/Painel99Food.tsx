"use client";

// Contas da 99Food da loja. Cada loja na 99Food é uma CONTA com o seu identificador de vínculo (`app_shop_id`),
// que o lojista cadastra no portal da 99Food. A conta antiga usa o id da loja; as novas, o id da própria conta.
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/shadcn/dropdown-menu";
import { Abas, Panel, PanelHeader, FUNDO_SITUACAO } from "@/components/admin/mesaviva/shared";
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
  const [aba, setAba] = useState("conexao");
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

  const abas = [
    { valor: "conexao", rotulo: "Conexão" },
    ...(conectadas.length && lojaDeTeste ? [{ valor: "cardapio", rotulo: "Cardápio" }] : []),
    ...(conectadas.length ? [{ valor: "vinculos", rotulo: "Vínculos" }] : []),
  ];
  const abaAtual = abas.some((a) => a.valor === aba) ? aba : "conexao";

  return (
    <Panel>
      <PanelHeader
        title="99Food"
        icone={<ChannelLogo origem="99food" />}
        description={conectadas.length > 1 ? `${conectadas.length} lojas da 99Food neste painel.` : "Receba os pedidos da 99Food no mesmo painel."}
        action={
          <span className={`inline-flex items-center rounded-[5px] px-2.5 py-1 text-xs font-bold ${FUNDO_SITUACAO[conectadas.length > 0 ? "pronto" : "concluido"]}`}>
            {conectadas.length > 0 ? "Conectada" : "Desconectada"}
          </span>
        }
      />
      <div className="space-y-4 p-4">
        {abas.length > 1 && <Abas itens={abas} valor={abaAtual} onChange={setAba} />}
        {erro && (
          <p role="alert" className="text-sm text-admin-destructive">
            {erro}
          </p>
        )}

        <div hidden={abaAtual !== "conexao"} className="space-y-3">
        {contas.map((c) => {
          const conectada = c.status === "conectada";
          const identificador = (
            <div className="space-y-1">
              <p className="text-xs text-admin-muted-foreground">Identificador desta loja (app_shop_id): cadastre no portal da 99Food ao vincular a loja ao app.</p>
              <div className="flex items-center gap-2">
                <code className="block min-w-0 flex-1 break-all rounded-md bg-admin-muted px-3 py-2 text-xs">{c.app_shop_id ?? lojaId}</code>
                <Button variant="outline" onClick={() => navigator.clipboard?.writeText(c.app_shop_id ?? lojaId).then(() => mostrarToast("Identificador copiado."))}>
                  Copiar
                </Button>
              </div>
            </div>
          );
          return (
            <div key={c.id} className="space-y-3 rounded-lg border border-admin-border p-3">
              <div className="flex items-center gap-2">
                <p className="min-w-0 flex-1 truncate text-sm font-semibold">{nomeDaConta(c)}</p>
                <span className={`text-xs font-bold ${conectada ? "text-sit-pronto" : c.status === "aguardando_autorizacao" ? "text-sit-pendente" : "text-admin-muted-foreground"}`}>
                  {conectada ? "Conectada" : c.status === "aguardando_autorizacao" ? "Aguardando vínculo" : "Desconectada"}
                </span>
                {conectada && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="size-11 md:size-9" aria-label={`Mais ações da conta ${nomeDaConta(c)}`}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        className="text-admin-destructive"
                        disabled={ocupado}
                        onSelect={() => {
                          if (window.confirm(`Desconectar a conta "${nomeDaConta(c)}" da 99Food? As outras contas continuam, e os pedidos antigos ficam no histórico.`)) {
                            chamar("conexao", { acao: "desconectar", conexaoId: c.id }, "99Food desconectada.");
                          }
                        }}
                      >
                        Desconectar
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>

              {!conectada && (
                <>
                  {identificador}
                  <Button disabled={ocupado} onClick={() => chamar("conexao", { acao: "conectar", conexaoId: c.id }, "99Food conectada!")}>
                    {ocupado ? "Conferindo..." : "Conferir vínculo e conectar"}
                  </Button>
                </>
              )}

              {conectada && (
                <label className="flex cursor-pointer items-start gap-3 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-5 shrink-0 accent-admin-primary"
                    checked={c.auto_confirmar}
                    disabled={ocupado}
                    onChange={(e) => chamar("conexao", { acao: "auto", conexaoId: c.id, valor: e.target.checked }, e.target.checked ? "Aceite automático ligado." : "Aceite automático desligado.")}
                  />
                  <span>
                    <span className="block font-semibold">Aceitar pedidos desta conta automaticamente</span>
                    <span className="text-xs text-admin-muted-foreground">Desligado, o pedido chega em Novos e alguém precisa tocar em Aceitar. Sem resposta em 5 minutos, a 99Food cancela.</span>
                  </span>
                </label>
              )}

              <details>
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold md:min-h-0 md:py-1">{conectada ? "Nome curto e identificador" : "Nome curto da conta"}</summary>
                <div className="space-y-3 pt-1">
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
                  {conectada && identificador}
                </div>
              </details>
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
          <p className="text-xs text-admin-muted-foreground">Ligar uma segunda conta está indisponível agora. Fale com o suporte.</p>
        )}
        </div>

        {lojaDeTeste && (
          <div hidden={abaAtual !== "cardapio"} className="space-y-2">
            <p className="text-sm text-admin-muted-foreground">Envia os produtos daqui e substitui o cardápio inteiro da conta na 99Food.</p>
            {conectadas.map((c) => (
              <Button
                key={c.id}
                variant="outline"
                className="h-auto min-h-11 w-full justify-start whitespace-normal py-2 max-sm:h-auto"
                disabled={ocupado}
                onClick={() => {
                  if (window.confirm(`Isso substitui o cardápio inteiro de "${nomeDaConta(c)}" na 99Food pelos produtos daqui. Enviar?`)) {
                    chamar("cardapio", { conexaoId: c.id }, "Cardápio enviado. A 99Food leva alguns minutos para processar.");
                  }
                }}
              >
                <ChannelLogo origem="99food" altura={16} />
                Enviar cardápio para a 99Food{conectadas.length > 1 ? ` · ${nomeDaConta(c)}` : ""}
              </Button>
            ))}
          </div>
        )}

        <div hidden={abaAtual !== "vinculos"} className="space-y-2">
          <p className="text-sm text-admin-muted-foreground">Ligue os itens que chegam da 99Food aos produtos do seu cardápio.</p>
          {conectadas.map((c) => (
            <Button key={c.id} variant="outline" asChild className="h-auto min-h-11 w-full justify-start whitespace-normal py-2 max-sm:h-auto">
              <a href={`/l/${lojaSlug}/gestao/integracoes/vinculos?conta=${c.id}`}>Vincular produtos{conectadas.length > 1 ? ` · ${nomeDaConta(c)}` : ""}</a>
            </Button>
          ))}
        </div>
      </div>
    </Panel>
  );
}

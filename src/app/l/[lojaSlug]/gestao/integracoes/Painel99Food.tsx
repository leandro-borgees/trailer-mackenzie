"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { useToast } from "@/components/ui/toast/toast-context";
import type { IntegracaoLoja } from "@/lib/data/integracoes";

/** Conexão com a 99Food. O vínculo da loja é feito no portal deles, usando o id desta loja. */
export function Painel99Food({ lojaId, lojaDeTeste, conexao }: { lojaId: string; lojaDeTeste: boolean; conexao: IntegracaoLoja | null }) {
  const router = useRouter();
  const { mostrarToast } = useToast();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [auto, setAuto] = useState(conexao?.auto_confirmar ?? true);
  const conectada = conexao?.status === "conectada";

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
        description="Receba os pedidos da 99Food no mesmo painel."
        action={
          <span className="inline-flex items-center rounded-full bg-admin-muted px-2.5 py-1 text-xs font-semibold text-admin-muted-foreground">
            {conectada ? "Conectada" : "Desconectada"}
          </span>
        }
      />
      <div className="space-y-4 p-5">
        {conectada ? (
          <>
            <label className="flex cursor-pointer items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={auto}
                disabled={ocupado}
                onChange={async (e) => {
                  const valor = e.target.checked;
                  if (await chamar("conexao", { acao: "auto", valor }, valor ? "Aceite automático ligado." : "Aceite automático desligado.")) setAuto(valor);
                }}
              />
              <span>
                <span className="block font-semibold text-admin-foreground">Aceitar pedidos automaticamente</span>
                <span className="text-xs text-admin-muted-foreground">
                  Desligado, o pedido chega em Novos e alguém precisa tocar em Aceitar. Sem resposta em 5 minutos, a 99Food cancela.
                </span>
              </span>
            </label>
            <div className="flex flex-wrap gap-2">
              {lojaDeTeste && (
                <Button
                  variant="outline"
                  disabled={ocupado}
                  onClick={() => {
                    if (window.confirm("Isso substitui o cardápio inteiro desta loja na 99Food pelos produtos daqui. Enviar?")) chamar("cardapio", {}, "Cardápio enviado. A 99Food leva alguns minutos para processar.");
                  }}
                >
                  Enviar cardápio para a 99Food
                </Button>
              )}
              <Button variant="outline" disabled={ocupado} onClick={() => chamar("conexao", { acao: "desconectar" }, "99Food desconectada.")}>
                Desconectar
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-admin-foreground">
              Vincule a loja ao app no portal da 99Food usando o código abaixo como ID da loja no seu sistema (app_shop_id) e depois toque em Conectar.
            </p>
            <code className="block break-all rounded-md bg-admin-muted px-3 py-2 text-xs">{lojaId}</code>
            <Button disabled={ocupado} onClick={() => chamar("conexao", { acao: "conectar" }, "99Food conectada!")}>
              {ocupado ? "Conferindo..." : "Conectar 99Food"}
            </Button>
          </>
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

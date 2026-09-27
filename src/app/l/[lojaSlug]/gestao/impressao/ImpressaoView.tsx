"use client";

// Configuração de impressão DESTE aparelho. A impressora é do aparelho (o
// tablet/computador do balcão), então tudo aqui fica no localStorage.
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Printer } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader, Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Switch } from "@/components/ui/shadcn/switch";
import { imprimirComanda, montarComandaHtml } from "@/lib/impressao/comanda";
import { CONFIG_PADRAO, chaveAutoImprimir, lerConfigImpressao, salvarConfigImpressao, type ConfigImpressao } from "@/lib/impressao/config";
import { cn } from "@/lib/cn";
import type { PedidoAdmin } from "@/lib/types";

const pedidoExemplo: PedidoAdmin = {
  id: "00000000-0000-4000-8000-000000000000",
  cliente_id: "exemplo",
  cliente_nome: "Cliente de Exemplo",
  cliente_celular: "(11) 99999-9999",
  status: "em_preparo",
  valor_total: 37.9,
  pagamento_gateway: "mercado_pago",
  pagamento_metodo: "pix",
  pagamento_referencia: null,
  criado_em: new Date().toISOString(),
  atualizado_em: new Date().toISOString(),
  pronto_estimado_em: new Date(Date.now() + 20 * 60_000).toISOString(),
  itens: [
    { id: "1", pedido_id: "0", produto_id: "0", nome_produto_no_momento: "Espetinho de Carne", tamanho_nome: null, quantidade: 2, preco_no_momento: 12, observacoes: "bem passado" },
    { id: "2", pedido_id: "0", produto_id: "0", nome_produto_no_momento: "Batata com Cheddar", tamanho_nome: "Grande", quantidade: 1, preco_no_momento: 13.9, observacoes: null },
  ],
};

export function ImpressaoView({ nomeLoja }: { nomeLoja: string }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [config, setConfig] = useState<ConfigImpressao>(CONFIG_PADRAO);
  const [auto, setAuto] = useState(false);
  const [carregado, setCarregado] = useState(false);

  useEffect(() => {
    // localStorage só existe no navegador; ler no useState causaria erro de hidratação.
    /* eslint-disable react-hooks/set-state-in-effect */
    setConfig(lerConfigImpressao(lojaSlug));
    try {
      setAuto(localStorage.getItem(chaveAutoImprimir(lojaSlug)) === "1");
    } catch {
      // localStorage indisponível: segue desligado.
    }
    setCarregado(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [lojaSlug]);

  function mudar(parcial: Partial<ConfigImpressao>) {
    const nova = { ...config, ...parcial };
    setConfig(nova);
    salvarConfigImpressao(lojaSlug, nova);
  }

  function mudarAuto(valor: boolean) {
    setAuto(valor);
    try {
      localStorage.setItem(chaveAutoImprimir(lojaSlug), valor ? "1" : "0");
    } catch {
      // ignora
    }
  }

  const opcao = (ativo: boolean) =>
    cn(
      "flex-1 rounded-md border px-4 py-2 text-sm font-bold transition-colors",
      ativo ? "border-admin-primary bg-admin-primary-soft text-admin-primary" : "border-admin-border hover:bg-admin-muted",
    );

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader
          title="Impressão"
          description="Configure a comanda dos pedidos. Vale só para este aparelho (a impressora é a do balcão)."
          action={
            <Button className="h-11" onClick={() => imprimirComanda(pedidoExemplo, nomeLoja, config)}>
              <Printer /> Imprimir teste
            </Button>
          }
        />

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-6">
            <Panel>
              <PanelHeader title="Impressão automática" description="Imprime sozinho cada pedido novo que chega" />
              <label className="flex cursor-pointer items-center gap-3 p-5">
                <span className="flex-1 text-sm font-bold">Imprimir pedidos novos neste aparelho</span>
                <Switch checked={auto} onCheckedChange={mudarAuto} aria-label="Imprimir pedidos novos automaticamente" />
              </label>
              <p className="border-t border-admin-border p-5 text-xs text-admin-muted-foreground">
                Funciona com a tela de Pedidos Novos aberta. Para imprimir direto, sem a janela de impressão, abra o Chrome deste aparelho com{" "}
                <code>--kiosk-printing</code> e deixe a impressora térmica como padrão.
              </p>
            </Panel>

            <Panel>
              <PanelHeader title="Comanda" description="O que sai no papel" />
              <div className="space-y-5 p-5">
                <div>
                  <Label>Largura do papel</Label>
                  <div className="mt-2 flex gap-2">
                    {([80, 58] as const).map((l) => (
                      <button key={l} type="button" className={opcao(config.largura === l)} onClick={() => mudar({ largura: l })}>
                        {l} mm
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <Label>Cópias por pedido</Label>
                  <div className="mt-2 flex gap-2">
                    {([1, 2, 3] as const).map((c) => (
                      <button key={c} type="button" className={opcao(config.copias === c)} onClick={() => mudar({ copias: c })}>
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex cursor-pointer items-center gap-3">
                  <span className="flex-1 text-sm font-semibold">Mostrar previsão de retirada</span>
                  <Switch checked={config.mostrarPrevisao} onCheckedChange={(v) => mudar({ mostrarPrevisao: v })} aria-label="Mostrar previsão de retirada" />
                </label>
                <label className="flex cursor-pointer items-center gap-3">
                  <span className="flex-1 text-sm font-semibold">Mostrar telefone do cliente</span>
                  <Switch checked={config.mostrarTelefone} onCheckedChange={(v) => mudar({ mostrarTelefone: v })} aria-label="Mostrar telefone do cliente" />
                </label>
                <div>
                  <Label htmlFor="rodape">Mensagem no rodapé</Label>
                  <Input id="rodape" className="mt-2" maxLength={80} placeholder="Ex.: Obrigado, volte sempre!" value={config.rodape} onChange={(e) => mudar({ rodape: e.target.value })} />
                  <p className="mt-1.5 text-xs text-admin-muted-foreground">Deixe em branco para não imprimir rodapé.</p>
                </div>
              </div>
            </Panel>
          </div>

          <Panel className="self-start">
            <PanelHeader title="Pré-visualização" description="Pedido de exemplo" />
            <div className="p-4">
              {carregado && (
                <iframe
                  title="Pré-visualização da comanda"
                  srcDoc={montarComandaHtml(pedidoExemplo, nomeLoja, { ...config, copias: 1 })}
                  className="h-[520px] w-full rounded-md border border-admin-border bg-white"
                />
              )}
            </div>
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}

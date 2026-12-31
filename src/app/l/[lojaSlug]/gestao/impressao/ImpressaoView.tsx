"use client";

// Configuração de impressão DESTE aparelho. A impressora é do aparelho (o
// tablet/computador do balcão), então tudo aqui fica no localStorage.
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Printer, Search } from "lucide-react";
import { AppShell } from "@/components/admin/teifood/app-shell";
import { PageHeader, Panel, PanelHeader } from "@/components/admin/teifood/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Label } from "@/components/ui/shadcn/label";
import { Switch } from "@/components/ui/shadcn/switch";
import { imprimirComanda, montarComandaHtml } from "@/lib/impressao/comanda";
import {
  CONFIG_PADRAO,
  chaveAutoImprimir,
  lerConfigImpressao,
  lerImpressoraQz,
  salvarConfigImpressao,
  salvarImpressoraQz,
  type ConfigImpressao,
} from "@/lib/impressao/config";
import { colunasAutomaticas, montarComandaEscPos } from "@/lib/impressao/escpos";
import { imprimirQz, listarImpressoras, MSG_QZ_OFF } from "@/lib/impressao/qz";
import { cn } from "@/lib/cn";
import { plural } from "@/lib/format";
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
    { id: "2", pedido_id: "0", produto_id: "0", nome_produto_no_momento: "Batata com Cheddar", tamanho_nome: "Grande", quantidade: 1, preco_no_momento: 13.9, observacoes: null, opcoes: [{ nome: "Bacon extra", quantidade: 1, preco: 4 }] },
  ],
};

type TipoExemplo = "Retirada" | "Entrega" | "iFood";
const tiposExemplo: TipoExemplo[] = ["Retirada", "Entrega", "iFood"];

function exemploDoTipo(tipo: TipoExemplo): PedidoAdmin {
  if (tipo === "Entrega") {
    return {
      ...pedidoExemplo,
      tipo_entrega: "entrega",
      distancia_km: 2.4,
      taxa_entrega: 6,
      valor_total: 43.9,
      endereco_entrega: { cep: "74230030", logradouro: "Avenida T 4", numero: "100", complemento: "Apto 1", bairro: "Setor Bueno", cidade: "Goiânia", uf: "GO", referencia: "Portão azul" },
    };
  }
  if (tipo === "iFood") {
    return { ...pedidoExemplo, origem: "ifood", origem_codigo: "1234", cliente_nome: "Cliente iFood (exemplo)", origem_dados: { tipo: "retirada", pagamento: "Pago no iFood" } as PedidoAdmin["origem_dados"] };
  }
  return pedidoExemplo;
}

export function ImpressaoView({ nomeLoja }: { nomeLoja: string }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [config, setConfig] = useState<ConfigImpressao>(CONFIG_PADRAO);
  const [auto, setAuto] = useState(false);
  const [tipoExemplo, setTipoExemplo] = useState<TipoExemplo>("Retirada");
  const exemplo = exemploDoTipo(tipoExemplo);
  const [carregado, setCarregado] = useState(false);
  const [verPrevia, setVerPrevia] = useState(false);
  const [impressoras, setImpressoras] = useState<string[]>([]);
  const [impressora, setImpressora] = useState("");
  const [buscandoQz, setBuscandoQz] = useState(false);
  const [testandoQz, setTestandoQz] = useState(false);
  const [avisoQz, setAvisoQz] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  useEffect(() => {
    // localStorage só existe no navegador; ler no useState causaria erro de hidratação.
    /* eslint-disable react-hooks/set-state-in-effect */
    setConfig(lerConfigImpressao(lojaSlug));
    setImpressora(lerImpressoraQz(lojaSlug));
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

  function escolherImpressora(nome: string) {
    setImpressora(nome);
    salvarImpressoraQz(lojaSlug, nome);
  }

  async function buscarImpressorasQz() {
    setAvisoQz(null);
    setBuscandoQz(true);
    try {
      const { lista, padrao } = await listarImpressoras();
      setImpressoras(lista);
      const escolhida = impressora && lista.includes(impressora) ? impressora : lista.includes(padrao) ? padrao : (lista[0] ?? "");
      escolherImpressora(escolhida);
      setAvisoQz({ tipo: "ok", texto: lista.length ? `${plural(lista.length, "impressora encontrada", "impressoras encontradas")}.` : "Nenhuma impressora encontrada." });
    } catch (e) {
      setAvisoQz({ tipo: "erro", texto: e instanceof Error ? e.message : MSG_QZ_OFF });
    } finally {
      setBuscandoQz(false);
    }
  }

  async function testarImpressoraQz() {
    setAvisoQz(null);
    setTestandoQz(true);
    try {
      await imprimirQz(impressora, montarComandaEscPos(exemplo, nomeLoja, config));
      setAvisoQz({ tipo: "ok", texto: "Teste enviado. Confira se o papel saiu certo (acentos e corte)." });
    } catch (e) {
      setAvisoQz({ tipo: "erro", texto: e instanceof Error ? e.message : MSG_QZ_OFF });
    } finally {
      setTestandoQz(false);
    }
  }

  const opcao = (ativo: boolean) =>
    cn(
      "min-h-11 flex-1 rounded-md border px-2 text-sm font-bold transition-colors",
      ativo ? "border-botao bg-destaque-suave text-navy" : "border-admin-border hover:bg-admin-muted",
    );

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader title="Impressão" description="Impressora, cópias e o que sai na comanda — configuração deste aparelho" />

        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]">
          <div className="min-w-0 space-y-4">
          <Panel>
            <PanelHeader title="Impressora" />
            <div className="space-y-3 p-4">
              <div className="flex items-center justify-between gap-3 border-b border-admin-border pb-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold">QZ Tray</p>
                  <p className="text-xs text-admin-muted-foreground">
                    Pra imprimir direto na térmica, sem janela.{" "}
                    <a href="https://qz.io/download" target="_blank" rel="noreferrer" className="font-semibold text-acao underline">
                      Instalar QZ Tray
                    </a>
                  </p>
                </div>
                {impressoras.length > 0 && <span className="rounded-[5px] bg-sit-pronto-suave px-2.5 py-1 text-xs font-bold text-sit-pronto">Conectado</span>}
              </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" variant="outline" className="h-11" onClick={buscarImpressorasQz} disabled={buscandoQz}>
                    <Search className="size-4" /> {buscandoQz ? "Buscando..." : "Buscar"}
                  </Button>
                  {(impressoras.length > 0 || impressora) && (
                    <select
                      value={impressora}
                      onChange={(e) => escolherImpressora(e.target.value)}
                      aria-label="Impressora"
                      className="h-11 min-w-0 flex-1 rounded-md border border-admin-input bg-admin-card px-3 text-sm text-admin-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring"
                    >
                      {[...new Set([...(impressora ? [impressora] : []), ...impressoras])].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  )}
                  {impressora && (
                    <Button type="button" variant="outline" className="h-11" onClick={testarImpressoraQz} disabled={testandoQz}>
                      <Printer className="size-4" /> {testandoQz ? "Enviando..." : "Testar"}
                    </Button>
                  )}
                </div>
                {avisoQz && <p role="status" className={cn("text-sm font-semibold", avisoQz.tipo === "erro" ? "text-admin-destructive" : "text-admin-success")}>{avisoQz.texto}</p>}
              <Button
                variant="outline"
                className="h-11 w-full sm:w-auto"
                onClick={() =>
                  imprimirComanda(exemplo, nomeLoja, config).catch((e) =>
                    setAvisoQz({ tipo: "erro", texto: e instanceof Error ? e.message : MSG_QZ_OFF }),
                  )
                }
              >
                <Printer /> Imprimir teste
              </Button>
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Prévia da comanda"
              action={
                <select
                  value={tipoExemplo}
                  onChange={(e) => setTipoExemplo(e.target.value as TipoExemplo)}
                  aria-label="Tipo de pedido de exemplo"
                  className="h-11 rounded-md border border-admin-input bg-admin-card px-2 text-xs font-semibold text-admin-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring"
                >
                  {tiposExemplo.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              }
            />
            <div className="p-4">
              <Button type="button" variant="outline" className="h-11 w-full xl:hidden" aria-expanded={verPrevia} onClick={() => setVerPrevia((v) => !v)}>
                {verPrevia ? "Esconder prévia" : "Ver prévia"}
              </Button>
              <div className={cn("rounded-md border border-dashed border-admin-input bg-coluna p-3 max-xl:mt-3", !verPrevia && "max-xl:hidden")}>
                {carregado && (
                  <iframe
                    title="Pré-visualização da comanda"
                    srcDoc={montarComandaHtml(exemplo, nomeLoja, { ...config, copias: 1 })}
                    className="mx-auto block h-[420px] w-full max-w-[340px] bg-white"
                  />
                )}
              </div>
            </div>
          </Panel>
          </div>
        <Panel>
          <PanelHeader title="O que imprime" />
          <div className="space-y-2 p-4">
                <label className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-admin-border pb-3">
                  <span className="flex-1 text-sm font-bold">Imprimir pedidos novos automaticamente</span>
                  <Switch checked={auto} onCheckedChange={mudarAuto} aria-label="Imprimir pedidos novos automaticamente" />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label>Largura</Label>
                    <div className="mt-1.5 flex gap-2">
                      {([80, 58] as const).map((l) => (
                        <button key={l} type="button" aria-pressed={config.largura === l} className={opcao(config.largura === l)} onClick={() => mudar({ largura: l })}>
                          {l} mm
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <Label>Cópias</Label>
                    <div className="mt-1.5 flex gap-2">
                      {([1, 2, 3] as const).map((c) => (
                        <button key={c} type="button" aria-pressed={config.copias === c} className={opcao(config.copias === c)} onClick={() => mudar({ copias: c })}>
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <Label>Tamanho da fonte</Label>
                    <div className="mt-1.5 flex gap-2">
                      {([
                        ["normal", "Normal"],
                        ["grande", "Grande"],
                      ] as const).map(([valor, rotulo]) => (
                        <button key={valor} type="button" aria-pressed={config.tamanhoFonte === valor} className={opcao(config.tamanhoFonte === valor)} onClick={() => mudar({ tamanhoFonte: valor })}>
                          {rotulo}
                        </button>
                      ))}
                    </div>
                    {config.tamanhoFonte === "grande" && (
                      <p className="mt-1 text-xs text-admin-muted-foreground">Letra com o dobro do tamanho (as colunas já baixam sozinhas pra caber no papel).</p>
                    )}
                  </div>
                  <div>
                    <Label htmlFor="impressao-colunas">Colunas</Label>
                    <input
                      id="impressao-colunas"
                      type="number"
                      inputMode="numeric"
                      min={20}
                      max={64}
                      placeholder={String(colunasAutomaticas(config))}
                      value={config.colunas ?? ""}
                      onChange={(e) => {
                        const n = e.target.value === "" ? null : Math.round(Number(e.target.value));
                        mudar({ colunas: n !== null && Number.isFinite(n) ? Math.min(64, Math.max(20, n)) : null });
                      }}
                      className="mt-1.5 h-11 w-full rounded-md border border-admin-input bg-admin-card px-3 text-sm text-admin-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring"
                    />
                    <p className="mt-1 text-xs text-admin-muted-foreground">
                      Vazio = automático ({colunasAutomaticas(config)} agora). Só mude se o texto cortar na impressora.
                    </p>
                  </div>
                </div>
                <label className="flex min-h-11 cursor-pointer items-center gap-3">
                  <span className="flex-1 text-sm font-semibold">Mostrar previsão de retirada</span>
                  <Switch checked={config.mostrarPrevisao} onCheckedChange={(v) => mudar({ mostrarPrevisao: v })} aria-label="Mostrar previsão de retirada" />
                </label>
                <label className="flex min-h-11 cursor-pointer items-center gap-3">
                  <span className="flex-1 text-sm font-semibold">Mostrar telefone do cliente</span>
                  <Switch checked={config.mostrarTelefone} onCheckedChange={(v) => mudar({ mostrarTelefone: v })} aria-label="Mostrar telefone do cliente" />
                </label>
                <label className="flex min-h-11 cursor-pointer items-center gap-3">
                  <span className="flex-1 text-sm font-semibold">Destacar complementos (&quot;+ bacon&quot;) na comanda</span>
                  <Switch checked={config.complementosDestacados} onCheckedChange={(v) => mudar({ complementosDestacados: v })} aria-label="Destacar complementos na comanda" />
                </label>
          </div>
        </Panel>
        </div>
      </div>
    </AppShell>
  );
}

"use client";

// Integrações com apps de delivery. O iFood é real (conexão por código de
// vínculo, ver src/lib/ifood); os demais apps ainda só registram interesse.
import { Painel99Food } from "./Painel99Food";
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Bike, ExternalLink, ShoppingBag, Users, type LucideIcon } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader, Panel, PanelHeader, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Switch } from "@/components/ui/shadcn/switch";
import { Input } from "@/components/ui/shadcn/input";
import { useToast } from "@/components/ui/toast/toast-context";
import type { IntegracaoLoja } from "@/lib/data/integracoes";
import {
  autorizarConexaoIfood,
  configurarIfood,
  desconectarIfood,
  importarCardapioIfood,
  iniciarConexaoIfood,
  previaCardapioIfood,
  vincularLojaIfood,
  type PreviaCardapio,
} from "@/lib/data/integracoes-actions";
import { formatMoney } from "@/lib/format";

// Apps que ainda não têm integração — clicar só manda um "pedido de interesse".
const outrosApps: { nome: string; Icone: LucideIcon }[] = [
  { nome: "Bigdim", Icone: ShoppingBag },
  { nome: "Consumer", Icone: Users },
  { nome: "Rappi", Icone: Bike },
];

interface CodigoVinculo {
  userCode: string;
  verificationUrl: string;
}

export function IntegracoesView({
  nomeLoja,
  lojaId,
  ifood,
  comCatalogo = true,
  comMerchant = true,
  food99 = null,
}: {
  food99?: { conexao: IntegracaoLoja | null; lojaDeTeste: boolean } | null;
  nomeLoja: string;
  lojaId: string;
  ifood: IntegracaoLoja | null;
  // módulos do iFood liberados no app em uso (ver src/lib/ifood/modulos.ts); sem eles a função some da tela
  comCatalogo?: boolean;
  comMerchant?: boolean;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const router = useRouter();
  const { mostrarToast } = useToast();

  const status = ifood?.status ?? "desconectada";
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [codigo, setCodigo] = useState<CodigoVinculo | null>(null);
  const [autorizacao, setAutorizacao] = useState("");
  const [escolher, setEscolher] = useState<{ id: string; nome: string }[] | null>(null);
  const [pedirMerchant, setPedirMerchant] = useState(false);
  const [merchantManual, setMerchantManual] = useState("");
  const [previa, setPrevia] = useState<PreviaCardapio | null>(null);
  const [sincAberto, setSincAberto] = useState(ifood?.sincronizar_aberto ?? false);

  async function executar(acao: () => Promise<void>) {
    setOcupado(true);
    setErro(null);
    try {
      await acao();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Algo deu errado.");
    } finally {
      setOcupado(false);
    }
  }

  const conectar = () =>
    executar(async () => {
      const r = await iniciarConexaoIfood(lojaId);
      setCodigo({ userCode: r.userCode, verificationUrl: r.verificationUrl });
      setAutorizacao("");
      router.refresh();
    });

  const enviarAutorizacao = () =>
    executar(async () => {
      const r = await autorizarConexaoIfood(lojaId, autorizacao);
      if (r.escolher) {
        setEscolher(r.escolher);
        return;
      }
      if (r.informarMerchant) {
        setPedirMerchant(true);
        return;
      }
      mostrarToast("iFood conectado!");
      router.refresh();
    });

  const enviarMerchantManual = () =>
    executar(async () => {
      await vincularLojaIfood(lojaId, merchantManual, true);
      setPedirMerchant(false);
      setMerchantManual("");
      mostrarToast("iFood conectado!");
      router.refresh();
    });

  const escolherLoja = (merchantId: string) =>
    executar(async () => {
      await vincularLojaIfood(lojaId, merchantId);
      setEscolher(null);
      mostrarToast("iFood conectado!");
      router.refresh();
    });

  const verPrevia = () =>
    executar(async () => {
      setPrevia(await previaCardapioIfood(lojaId));
    });

  const importar = () =>
    executar(async () => {
      const r = await importarCardapioIfood(lojaId);
      setPrevia(null);
      const partes = [`${r.criados} novo(s)`, `${r.atualizados} atualizado(s)`];
      mostrarToast(r.erros.length ? `Importado com falhas em: ${r.erros.join(", ")}` : `Cardápio importado: ${partes.join(", ")}.`);
    });

  const alternarSincAberto = (valor: boolean) =>
    executar(async () => {
      await configurarIfood(lojaId, { sincronizarAberto: valor });
      setSincAberto(valor);
      mostrarToast(valor ? "O iFood vai acompanhar o aberto/fechado da loja." : "Sincronização de aberto/fechado desligada.");
    });

  const desconectar = () =>
    executar(async () => {
      await desconectarIfood(lojaId);
      setCodigo(null);
      mostrarToast("iFood desconectado.");
      router.refresh();
    });

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader title="Integrações" description="Conecte a loja a apps de delivery." />

        <Panel>
          <PanelHeader
            eyebrow="Delivery" title="iFood"
            description="Traga sua loja do iFood para o painel."
            action={
              status === "conectada" ? (
                <StatusBadge status="Ativo" />
              ) : status === "aguardando_autorizacao" ? (
                <StatusBadge status="Pendente" />
              ) : status === "erro" ? (
                <span className="inline-flex items-center rounded-full bg-admin-destructive-soft px-2.5 py-1 text-xs font-semibold text-admin-destructive">
                  Com erro
                </span>
              ) : (
                <StatusBadge status="Inativo" />
              )
            }
          />
          <div className="space-y-4 p-5">
            {status === "conectada" && (
              <>
                <p className="text-sm text-admin-foreground">
                  Loja conectada: <strong>{ifood?.merchant_nome}</strong>
                </p>
                <p className="text-xs text-admin-muted-foreground">
                  Os pedidos do iFood aparecem em Pedidos, com alerta sonoro e impressão de comanda, e são confirmados automaticamente.
                </p>
                {comMerchant ? (
                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-admin-border p-3">
                  <Switch
                    checked={sincAberto}
                    onCheckedChange={alternarSincAberto}
                    disabled={ocupado}
                    aria-label="Fechar no iFood quando a loja estiver fechada aqui"
                    className="mt-0.5"
                  />
                  <span className="text-sm">
                    <span className="block font-semibold text-admin-foreground">Fechar no iFood quando a loja estiver fechada aqui</span>
                    <span className="block text-xs text-admin-muted-foreground">
                      Ao fechar a loja no painel, pausamos o recebimento de pedidos no iFood (leva até 30 segundos); ao abrir, voltamos.
                      Não mexemos nos horários de funcionamento do iFood.
                    </span>
                  </span>
                </label>
                ) : (
                  <p className="text-xs text-admin-muted-foreground">
                    Fechar o iFood junto com a loja ainda não está liberado. Se precisar pausar o iFood, feche pelo Portal do Parceiro.
                  </p>
                )}
                {comCatalogo ? (
                  <p className="text-xs text-admin-muted-foreground">
                    Pausar um produto como indisponível em Cardápio também o pausa no iFood (produtos importados de lá).
                  </p>
                ) : (
                  <p className="text-xs text-admin-muted-foreground">
                    Importar o cardápio do iFood e pausar itens por aqui ainda não está liberado. Pedidos do iFood funcionam normalmente.
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {comCatalogo && (
                    <Button onClick={verPrevia} disabled={ocupado}>
                      {ocupado && !previa ? "Lendo cardápio..." : "Importar cardápio do iFood"}
                    </Button>
                  )}
                  <Button variant="outline" onClick={desconectar} disabled={ocupado}>
                    Desconectar
                  </Button>
                </div>

                {previa && (
                  <div className="space-y-3 rounded-lg border border-admin-border p-4">
                    <p className="text-sm font-semibold text-admin-foreground">
                      {previa.itens.filter((i) => i.situacao === "novo").length} novo(s) ·{" "}
                      {previa.itens.filter((i) => i.situacao === "atualizado").length} a atualizar ·{" "}
                      {previa.itens.filter((i) => i.situacao === "igual").length} sem mudança
                    </p>
                    <ul className="max-h-64 divide-y divide-admin-border overflow-y-auto text-sm">
                      {previa.itens.map((i) => (
                        <li key={`${i.categoria}-${i.nome}`} className="flex items-center justify-between gap-3 py-2">
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-admin-foreground">{i.nome}</span>
                            <span className="block truncate text-xs text-admin-muted-foreground">
                              {i.categoria}
                              {i.grupos > 0 ? ` · ${i.grupos} grupo(s) de complementos` : ""}
                            </span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block">{formatMoney(i.preco)}</span>
                            <span className="text-xs text-admin-muted-foreground">
                              {i.situacao === "novo" ? "novo" : i.situacao === "atualizado" ? "atualiza" : "igual"}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                    {previa.removidos.length > 0 && (
                      <p className="text-xs text-admin-muted-foreground">
                        Não vieram mais do iFood (continuam aqui): {previa.removidos.join(", ")}.
                      </p>
                    )}
                    {previa.avisos.map((a) => (
                      <p key={a} className="text-xs text-admin-warning-foreground">
                        {a}
                      </p>
                    ))}
                    <p className="text-xs text-admin-muted-foreground">
                      Produtos novos entram <strong>inativos</strong>: revise preços (no iFood costumam incluir a margem do app) e ative em Cardápio.
                    </p>
                    <div className="flex gap-2">
                      <Button onClick={importar} disabled={ocupado || previa.itens.every((i) => i.situacao === "igual")}>
                        {ocupado ? "Importando..." : "Confirmar importação"}
                      </Button>
                      <Button variant="outline" onClick={() => setPrevia(null)} disabled={ocupado}>
                        Cancelar
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}

            {status === "erro" && (
              <>
                <p className="text-sm text-admin-destructive">{ifood?.ultimo_erro ?? "A conexão com o iFood falhou."}</p>
                <Button onClick={conectar} disabled={ocupado}>
                  Reconectar
                </Button>
              </>
            )}

            {status === "desconectada" && (
              <>
                <p className="text-sm text-admin-muted-foreground">
                  Você vai autorizar o Trailler no Portal do Parceiro do iFood usando um código de vínculo.
                </p>
                <Button onClick={conectar} disabled={ocupado}>
                  {ocupado ? "Gerando código..." : "Conectar iFood"}
                </Button>
              </>
            )}

            {status === "aguardando_autorizacao" && pedirMerchant && (
              <div className="space-y-2">
                <p className="text-sm text-admin-foreground">
                  O iFood autorizou, mas não deixou listar suas lojas. Informe o ID da loja (Portal do Parceiro, formato 8-4-4-4-12):
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    aria-label="ID da loja no iFood"
                    value={merchantManual}
                    onChange={(e) => setMerchantManual(e.target.value)}
                    placeholder="00000000-0000-0000-0000-000000000000"
                    className="sm:max-w-sm"
                  />
                  <Button onClick={enviarMerchantManual} disabled={ocupado || !merchantManual.trim()}>
                    {ocupado ? "Conectando..." : "Vincular loja"}
                  </Button>
                </div>
              </div>
            )}

            {status === "aguardando_autorizacao" && !escolher && !pedirMerchant && (
              <>
                {codigo ? (
                  <ol className="list-decimal space-y-3 pl-5 text-sm text-admin-foreground">
                    <li>
                      Abra o Portal do Parceiro do iFood e informe o código{" "}
                      <strong className="rounded bg-admin-muted px-2 py-0.5 font-mono tracking-widest">{codigo.userCode}</strong>.{" "}
                      <a
                        href={codigo.verificationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-admin-primary underline"
                      >
                        Abrir portal <ExternalLink className="size-3.5" />
                      </a>
                    </li>
                    <li>Autorize o acesso. O iFood vai mostrar um código de autorização.</li>
                    <li>
                      Cole esse código aqui:
                      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                        <Input
                          aria-label="Código de autorização do iFood"
                          value={autorizacao}
                          onChange={(e) => setAutorizacao(e.target.value)}
                          placeholder="Código de autorização"
                          className="sm:max-w-sm"
                        />
                        <Button onClick={enviarAutorizacao} disabled={ocupado || !autorizacao.trim()}>
                          {ocupado ? "Conectando..." : "Concluir conexão"}
                        </Button>
                      </div>
                    </li>
                  </ol>
                ) : (
                  <p className="text-sm text-admin-muted-foreground">
                    Uma conexão ficou pela metade. Gere um novo código para continuar.
                  </p>
                )}
                <Button variant="outline" onClick={codigo ? desconectar : conectar} disabled={ocupado}>
                  {codigo ? "Cancelar" : "Gerar novo código"}
                </Button>
              </>
            )}

            {escolher && (
              <div className="space-y-2">
                <p className="text-sm text-admin-foreground">Sua conta tem mais de uma loja no iFood. Qual vincular a esta loja?</p>
                {escolher.map((m) => (
                  <Button key={m.id} variant="outline" className="w-full justify-start" onClick={() => escolherLoja(m.id)} disabled={ocupado}>
                    {m.nome}
                  </Button>
                ))}
              </div>
            )}

            {erro && (
              <p role="alert" className="text-sm font-medium text-admin-destructive">
                {erro}
              </p>
            )}
          </div>
        </Panel>

        {food99 ? <Painel99Food lojaId={lojaId} lojaDeTeste={food99.lojaDeTeste} conexao={food99.conexao} /> : (
        <Panel>
          <PanelHeader
            eyebrow="Delivery" title="99Food"
            description="Receba os pedidos da 99Food no mesmo painel."
            action={<span className="inline-flex items-center rounded-full bg-admin-muted px-2.5 py-1 text-xs font-semibold text-admin-muted-foreground">Em preparação</span>}
          />
          <div className="space-y-2 p-5">
            <p className="text-sm text-admin-foreground">
              Estamos aguardando a liberação do acesso à API pela 99Food (contrato e qualificação). Assim que sair, você conecta a
              loja por aqui, como no iFood.
            </p>
            <p className="text-xs text-admin-muted-foreground">
              Para usar, sua loja também precisa estar cadastrada como cliente da 99Food.
            </p>
          </div>
        </Panel>
        )}

        <Panel>
          <PanelHeader
            eyebrow="Delivery" title="Keeta"
            description="Receba os pedidos da Keeta no mesmo painel."
            action={<span className="inline-flex items-center rounded-full bg-admin-muted px-2.5 py-1 text-xs font-semibold text-admin-muted-foreground">Em preparação</span>}
          />
          <div className="space-y-2 p-5">
            <p className="text-sm text-admin-foreground">
              Estamos aguardando a liberação do acesso à API pela Keeta. Assim que sair, você conecta a loja por aqui.
            </p>
            <p className="text-xs text-admin-muted-foreground">
              A Keeta ainda está em expansão no Brasil; a disponibilidade depende da sua região.
            </p>
          </div>
        </Panel>

        <Panel>
          <PanelHeader eyebrow="Em breve" title="Outros apps de delivery" description="Solicite uma integração clicando no ícone do app" />
          <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-3">
            {outrosApps.map(({ nome, Icone }) => (
              <button
                key={nome}
                type="button"
                onClick={() => mostrarToast(`Solicitação de integração com ${nome} enviada!`)}
                className="flex flex-col items-center gap-2 rounded-lg border border-admin-border p-4 text-center transition-colors hover:border-admin-primary hover:bg-admin-muted/50"
              >
                <span className="grid size-12 place-items-center rounded-xl bg-admin-primary-soft text-admin-primary">
                  <Icone className="size-6" />
                </span>
                <span className="text-sm font-semibold text-admin-foreground">{nome}</span>
              </button>
            ))}
          </div>
        </Panel>
      </div>
    </AppShell>
  );
}

"use client";

// Contas do iFood da loja. Cada loja do iFood é uma CONTA (conexão) própria: tem nome curto, estado, última
// consulta e é conectada/desconectada sozinha. Vários logins e várias lojas por login são aceitos.
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ExternalLink, MoreHorizontal } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/shadcn/dropdown-menu";
import { Abas, Panel, PanelHeader, StatusBadge } from "@/components/admin/mesaviva/shared";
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
  previaTrocaFonte,
  trocarFonteCatalogo,
  type PreviaTrocaFonte,
  vincularLojasIfood,
  type LojaIfoodParaEscolher,
  type PreviaCardapio,
} from "@/lib/data/integracoes-actions";
import { formatMoney, plural } from "@/lib/format";
import { LojaIfood } from "./LojaIfood";

interface Fluxo {
  sessaoId: string;
  userCode: string;
  verificationUrl: string;
  /** conta que está sendo reautorizada (nulo = conta nova) */
  conexaoId: string | null;
}

export function haQuanto(iso: string | null): string {
  if (!iso) return "ainda não consultou";
  const seg = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seg < 90) return "agora há pouco";
  if (seg < 3600) return `há ${Math.round(seg / 60)} min`;
  if (seg < 86400) return `há ${Math.round(seg / 3600)} h`;
  return `há ${plural(Math.round(seg / 86400), "dia", "dias")}`;
}

const nomeDaConta = (c: IntegracaoLoja) => c.nome_curto?.trim() || c.merchant_nome?.trim() || "Conta sem nome";

export function PainelIfood({
  lojaId,
  contas,
  multiplasContas,
  comCatalogo,
  comMerchant,
}: {
  lojaId: string;
  contas: IntegracaoLoja[];
  /** o banco já aceita 2+ contas do mesmo canal na loja (migration B aplicada) */
  multiplasContas: boolean;
  comCatalogo: boolean;
  comMerchant: boolean;
}) {
  const router = useRouter();
  const { mostrarToast } = useToast();
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [fluxo, setFluxo] = useState<Fluxo | null>(null);
  const [autorizacao, setAutorizacao] = useState("");
  const [escolher, setEscolher] = useState<LojaIfoodParaEscolher[] | null>(null);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [pedirMerchant, setPedirMerchant] = useState(false);
  const [merchantManual, setMerchantManual] = useState("");
  const [previa, setPrevia] = useState<PreviaCardapio | null>(null);
  const [novaFonte, setNovaFonte] = useState<string>("");
  const [trocaPrevia, setTrocaPrevia] = useState<PreviaTrocaFonte | null>(null);
  const [nomes, setNomes] = useState<Record<string, string>>({});
  const [aba, setAba] = useState("conexao");

  const ativas = contas.filter((c) => c.status !== "desconectada");
  const conectadas = contas.filter((c) => c.status === "conectada");
  const desfeitas = contas.filter((c) => c.status === "desconectada" && c.merchant_id);
  const emFluxo = !!fluxo || !!escolher || pedirMerchant;
  // com 1 conta e o banco ainda sem a migration B, a 2ª não pode ser ligada
  const podeAdicionar = conectadas.length === 0 || multiplasContas;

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

  const reiniciar = () => {
    setFluxo(null);
    setEscolher(null);
    setPedirMerchant(false);
    setAutorizacao("");
    setMerchantManual("");
    setMarcadas(new Set());
  };

  const conectar = (conexaoId?: string) =>
    executar(async () => {
      const r = await iniciarConexaoIfood(lojaId, conexaoId);
      setFluxo({ sessaoId: r.sessaoId, userCode: r.userCode, verificationUrl: r.verificationUrl, conexaoId: conexaoId ?? null });
      setAutorizacao("");
    });

  const concluir = (r: { conectada?: boolean; contas?: number }) => {
    reiniciar();
    mostrarToast(r.contas && r.contas > 1 ? `${r.contas} contas do iFood conectadas!` : "iFood conectado!");
    router.refresh();
  };

  const enviarAutorizacao = () =>
    executar(async () => {
      if (!fluxo) return;
      const r = await autorizarConexaoIfood(lojaId, fluxo.sessaoId, autorizacao);
      if (r.escolher) {
        setEscolher(r.escolher);
        // já marca as que ainda não estão ligadas
        setMarcadas(new Set(r.escolher.filter((m) => !m.jaConectada).map((m) => m.id)));
        return;
      }
      if (r.informarMerchant) {
        setPedirMerchant(true);
        return;
      }
      concluir(r);
    });

  const vincular = (ids: string[], manual = false) =>
    executar(async () => {
      if (!fluxo) return;
      const r = await vincularLojasIfood(lojaId, fluxo.sessaoId, ids, manual);
      if (r.duplicadas > 0) mostrarToast(`${plural(r.duplicadas, "loja já estava ligada a outra loja e foi pulada", "lojas já estavam ligadas a outra loja e foram puladas")}.`);
      concluir(r);
    });

  const alternarSincAberto = (conta: IntegracaoLoja, valor: boolean) =>
    executar(async () => {
      await configurarIfood(lojaId, conta.id, { sincronizarAberto: valor });
      mostrarToast(valor ? `${nomeDaConta(conta)}: o iFood vai acompanhar o aberto/fechado.` : "Sincronização de aberto/fechado desligada.");
      router.refresh();
    });

  const renomear = (conta: IntegracaoLoja) =>
    executar(async () => {
      await configurarIfood(lojaId, conta.id, { nomeCurto: nomes[conta.id] ?? "" });
      mostrarToast("Nome da conta salvo.");
      router.refresh();
    });

  const desconectar = (conta: IntegracaoLoja) => {
    if (!window.confirm(`Desconectar a conta "${nomeDaConta(conta)}" do iFood? Só ela é desligada: as outras contas continuam, e os pedidos antigos ficam no histórico.`)) return;
    return executar(async () => {
      await desconectarIfood(lojaId, conta.id);
      mostrarToast(`${nomeDaConta(conta)} desconectada.`);
      router.refresh();
    });
  };

  const fonteAtual = conectadas.find((c) => c.fonte_catalogo) ?? null;
  const semFonteEscolhida = conectadas.length > 1 && !fonteAtual;
  const verPreviaTroca = () => executar(async () => setTrocaPrevia(await previaTrocaFonte(lojaId, novaFonte)));
  const confirmarTroca = () =>
    executar(async () => {
      await trocarFonteCatalogo(lojaId, novaFonte, fonteAtual?.id ?? null);
      setTrocaPrevia(null);
      setNovaFonte("");
      setPrevia(null);
      mostrarToast("Fonte do cardápio alterada. Produtos, estoque e histórico foram mantidos.");
      router.refresh();
    });
  const verPrevia = () => executar(async () => setPrevia(await previaCardapioIfood(lojaId)));
  const importar = () =>
    executar(async () => {
      const r = await importarCardapioIfood(lojaId);
      setPrevia(null);
      mostrarToast(r.erros.length ? `Importado com falhas em: ${r.erros.join(", ")}` : `Cardápio importado: ${plural(r.criados, "novo", "novos")}, ${plural(r.atualizados, "atualizado", "atualizados")}.`);
    });

  const abas = [
    { valor: "conexao", rotulo: "Conexão" },
    ...(conectadas.length && comMerchant ? [{ valor: "loja", rotulo: "Loja no canal" }] : []),
    ...(conectadas.length && comCatalogo ? [{ valor: "cardapio", rotulo: "Cardápio" }] : []),
    ...(conectadas.length ? [{ valor: "vinculos", rotulo: "Vínculos" }] : []),
  ];
  const abaAtual = abas.some((a) => a.valor === aba) ? aba : "conexao";

  const campoNome = (c: IntegracaoLoja) => (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <Input
        aria-label={`Nome curto da conta ${nomeDaConta(c)}`}
        value={nomes[c.id] ?? c.nome_curto ?? ""}
        onChange={(e) => setNomes((n) => ({ ...n, [c.id]: e.target.value }))}
        placeholder="Nome curto (ex.: Burgers)"
        maxLength={24}
        className="sm:max-w-xs"
      />
      <Button variant="outline" onClick={() => renomear(c)} disabled={ocupado || !(nomes[c.id] ?? "").trim() || (nomes[c.id] ?? "") === (c.nome_curto ?? "")}>
        Salvar nome
      </Button>
    </div>
  );

  return (
    <Panel>
      <PanelHeader title="iFood" icone={<ChannelLogo origem="ifood" />} description={conectadas.length > 1 ? `${conectadas.length} lojas do iFood neste painel.` : undefined} />
      <div className="space-y-4 p-4">
        {abas.length > 1 && <Abas itens={abas} valor={abaAtual} onChange={setAba} />}
        {erro && (
          <p role="alert" className="text-sm font-medium text-admin-destructive">
            {erro}
          </p>
        )}

        <div hidden={abaAtual !== "conexao"} className="space-y-3">
          {ativas.map((c) => (
            <div key={c.id} className="space-y-3 rounded-lg border border-admin-border p-3">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{nomeDaConta(c)}</p>
                  <p className="text-xs text-admin-muted-foreground">
                    Loja no iFood: {c.merchant_nome ?? "—"} · última consulta {haQuanto(c.ultimo_polling_em)}
                  </p>
                </div>
                {c.status === "conectada" ? <StatusBadge status="Ativo" /> : c.status === "erro" ? (
                  <span className="inline-flex items-center whitespace-nowrap rounded-full bg-admin-destructive-soft px-2.5 py-1 text-xs font-semibold text-admin-destructive">Com erro</span>
                ) : (
                  <StatusBadge status="Pendente" />
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="size-11 md:size-9" aria-label={`Mais ações da conta ${nomeDaConta(c)}`}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => conectar(c.id)} disabled={ocupado || emFluxo}>
                      Reautorizar
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => desconectar(c)} disabled={ocupado} className="text-admin-destructive">
                      Desconectar
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {c.ultimo_erro && <p className="text-xs text-admin-destructive">{c.ultimo_erro}</p>}
              {c.status !== "conectada" && (
                <Button variant="outline" onClick={() => conectar(c.id)} disabled={ocupado || emFluxo}>
                  Reautorizar
                </Button>
              )}

              {ativas.length > 1 ? (
                campoNome(c)
              ) : (
                <details>
                  <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold md:min-h-0 md:py-1">Nome curto da conta</summary>
                  <div className="pt-1">{campoNome(c)}</div>
                </details>
              )}

              {c.status === "conectada" && (
                <p className="text-xs text-admin-muted-foreground">
                  Recebe pedidos · {comCatalogo ? "pausa item pelo painel" : "pausa de item: só direto no iFood"} · {c.fonte_catalogo || (comCatalogo && conectadas.length === 1) ? "fornece o cardápio" : "não fornece o cardápio"}
                </p>
              )}
            </div>
          ))}

        {/* Adicionar / conectar */}
        {!emFluxo && (
          <div className="space-y-2">
            {conectadas.length === 0 ? (
              <p className="text-sm text-admin-muted-foreground">Você vai autorizar o Trailler no Portal do Parceiro do iFood usando um código de vínculo.</p>
            ) : (
              <p className="text-xs text-admin-muted-foreground">
                Tem outra loja no iFood (inclusive de outro CNPJ)? Ligue-a aqui: os pedidos dela entram na mesma fila. Se ela estiver em outro login do iFood, você
                autoriza esse login no Portal do Parceiro.
              </p>
            )}
            {podeAdicionar ? (
              <Button onClick={() => conectar()} disabled={ocupado}>
                {ocupado ? "Gerando código..." : conectadas.length === 0 ? "Conectar iFood" : "Adicionar outra loja do iFood"}
              </Button>
            ) : (
              <p className="text-xs text-admin-muted-foreground">
                Ligar uma segunda conta está indisponível agora. Fale com o suporte.
              </p>
            )}
            {desfeitas.length > 0 && (
              <p className="text-xs text-admin-muted-foreground">
                Contas desconectadas (os pedidos antigos continuam no histórico): {desfeitas.map((d) => nomeDaConta(d)).join(", ")}. Para ligar de novo, use &ldquo;Adicionar
                outra loja&rdquo; e escolha a mesma loja.
              </p>
            )}
          </div>
        )}

        {fluxo && !escolher && !pedirMerchant && (
          <div className="space-y-3 rounded-lg border border-admin-border p-4">
            <ol className="list-decimal space-y-3 pl-5 text-sm text-admin-foreground">
              <li>
                Abra o Portal do Parceiro do iFood (no login da loja que quer ligar) e informe o código{" "}
                <strong className="rounded bg-admin-muted px-2 py-0.5 font-mono tracking-widest">{fluxo.userCode}</strong>.{" "}
                <a href={fluxo.verificationUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-admin-primary underline">
                  Abrir portal <ExternalLink className="size-3.5" />
                </a>
              </li>
              <li>Autorize o acesso. O iFood vai mostrar um código de autorização.</li>
              <li>
                Cole esse código aqui:
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <Input aria-label="Código de autorização do iFood" value={autorizacao} onChange={(e) => setAutorizacao(e.target.value)} placeholder="Código de autorização" className="sm:max-w-sm" />
                  <Button onClick={enviarAutorizacao} disabled={ocupado || !autorizacao.trim()}>
                    {ocupado ? "Conectando..." : "Concluir conexão"}
                  </Button>
                </div>
              </li>
            </ol>
            <Button variant="outline" onClick={reiniciar} disabled={ocupado}>Cancelar</Button>
          </div>
        )}

        {pedirMerchant && (
          <div className="space-y-2">
            <p className="text-sm text-admin-foreground">O iFood autorizou, mas não deixou listar suas lojas. Informe o ID da loja (Portal do Parceiro, formato 8-4-4-4-12):</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input aria-label="ID da loja no iFood" value={merchantManual} onChange={(e) => setMerchantManual(e.target.value)} placeholder="00000000-0000-0000-0000-000000000000" className="sm:max-w-sm" />
              <Button onClick={() => vincular([merchantManual], true)} disabled={ocupado || !merchantManual.trim()}>
                {ocupado ? "Conectando..." : "Vincular loja"}
              </Button>
              <Button variant="outline" onClick={reiniciar} disabled={ocupado}>Cancelar</Button>
            </div>
          </div>
        )}

        {escolher && (
          <div className="space-y-3 rounded-lg border border-admin-border p-4">
            <p className="text-sm text-admin-foreground">Este login tem mais de uma loja no iFood. Quais ligar a esta loja?</p>
            {escolher.map((m) => (
              <label key={m.id} className="flex cursor-pointer items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={marcadas.has(m.id)}
                  disabled={ocupado}
                  onChange={(e) =>
                    setMarcadas((atual) => {
                      const novo = new Set(atual);
                      if (e.target.checked) novo.add(m.id);
                      else novo.delete(m.id);
                      return novo;
                    })
                  }
                />
                <span>
                  <span className="font-medium text-admin-foreground">{m.nome}</span>
                  {m.jaConectada && <span className="ml-2 text-xs text-admin-muted-foreground">já ligada{m.nomeConta ? ` (${m.nomeConta})` : ""}: será reautorizada</span>}
                </span>
              </label>
            ))}
            <div className="flex gap-2">
              <Button onClick={() => vincular([...marcadas])} disabled={ocupado || marcadas.size === 0}>
                {ocupado ? "Conectando..." : `Ligar ${plural(marcadas.size, "loja", "lojas")}`}
              </Button>
              <Button variant="outline" onClick={reiniciar} disabled={ocupado}>Cancelar</Button>
            </div>
          </div>
        )}

          <details className="text-xs text-admin-muted-foreground">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold text-admin-foreground md:min-h-0 md:py-1">Como funciona</summary>
            <div className="space-y-2 pt-1">
              <p>Com duas ou mais contas do iFood, o nome curto aparece junto do selo em Pedidos (ex.: &ldquo;iFood · nome&rdquo;).</p>
              {conectadas.length > 0 && (
                <p>
                  Os pedidos de cada conta aparecem na mesma fila de Pedidos, com alerta sonoro e impressão de comanda, e são confirmados automaticamente.
                  {comCatalogo
                    ? " Pausar um produto como indisponível em Cardápio também o pausa no iFood (em cada conta onde ele estiver vinculado)."
                    : " Importar o cardápio do iFood e pausar itens por aqui ainda não está liberado."}
                </p>
              )}
            </div>
          </details>
        </div>

        {comMerchant && (
          <div hidden={abaAtual !== "loja"} className="space-y-3">
            {conectadas.map((c) => (
              <div key={c.id} className="space-y-3 rounded-lg border border-admin-border p-3">
                <p className="text-sm font-semibold">{nomeDaConta(c)}</p>
                <label className="flex cursor-pointer items-start gap-3 rounded-lg bg-admin-muted p-3">
                  <Switch
                    checked={c.sincronizar_aberto}
                    onCheckedChange={(v) => alternarSincAberto(c, v)}
                    disabled={ocupado}
                    aria-label={`Fechar no iFood (${nomeDaConta(c)}) quando a loja estiver fechada aqui`}
                    className="mt-0.5"
                  />
                  <span className="text-sm">
                    <span className="block font-semibold">Fechar esta conta no iFood quando a loja estiver fechada aqui</span>
                    <span className="block text-xs text-admin-muted-foreground">
                      Pausamos só esta conta (leva até 30 segundos); ao abrir, voltamos. Este interruptor não mexe nos horários do iFood.
                    </span>
                  </span>
                </label>
                <LojaIfood lojaId={lojaId} conexaoId={c.id} />
              </div>
            ))}
          </div>
        )}

        <div hidden={abaAtual !== "cardapio"} className="space-y-3">
        {comCatalogo && conectadas.length >= 1 && (
          <div className="space-y-3 rounded-lg border border-admin-border p-4">
            <p className="text-sm font-semibold text-admin-foreground">Fonte do cardápio</p>
            <p className="text-xs text-admin-muted-foreground">
              O cardápio é um só, daqui. Só <strong>uma</strong> conta do iFood por vez fornece os produtos na importação; as outras recebem pedidos e ligam seus itens aos
              produtos daqui em &ldquo;Vincular produtos&rdquo;.
              {fonteAtual ? ` Fonte atual: ${nomeDaConta(fonteAtual)}.` : conectadas.length === 1 ? ` Fonte: ${nomeDaConta(conectadas[0])}.` : " Nenhuma conta escolhida ainda."}
            </p>
            {!semFonteEscolhida && (
              <Button onClick={verPrevia} disabled={ocupado}>
                {ocupado && !previa ? "Lendo cardápio..." : `Importar cardápio de ${nomeDaConta(fonteAtual ?? conectadas[0])}`}
              </Button>
            )}
            {conectadas.length > 1 && (
              <div className="space-y-2">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <select
                    aria-label="Nova fonte do cardápio"
                    value={novaFonte}
                    onChange={(e) => { setNovaFonte(e.target.value); setTrocaPrevia(null); }}
                    className="h-10 rounded-md border border-admin-input bg-admin-card px-3 text-sm text-admin-foreground"
                  >
                    <option value="">{semFonteEscolhida ? "Escolher a conta fonte..." : "Trocar a fonte para..."}</option>
                    {conectadas.filter((c) => c.id !== fonteAtual?.id).map((c) => (
                      <option key={c.id} value={c.id}>{nomeDaConta(c)}</option>
                    ))}
                  </select>
                  <Button variant="outline" disabled={ocupado || !novaFonte} onClick={verPreviaTroca}>
                    Ver o que muda
                  </Button>
                </div>
                {trocaPrevia && (
                  <div className="space-y-2 rounded-md bg-admin-muted p-3 text-xs text-admin-foreground">
                    <p>
                      <strong>{trocaPrevia.atual ? `${trocaPrevia.atual.nome} → ` : "Nova fonte: "}{trocaPrevia.nova.nome}</strong>. Nada é apagado: produtos, estoque, ficha técnica e histórico ficam.
                    </p>
                    <p>{plural(trocaPrevia.vinculados.length, "item da nova fonte já ligado", "itens da nova fonte já ligados")} a produtos daqui · {trocaPrevia.semVinculo.length} sem vínculo.</p>
                    {trocaPrevia.semVinculo.filter((i) => i.sugestao).length > 0 && (
                      <p>
                        Conflito (mesmo nome, não confirmado): {trocaPrevia.semVinculo.filter((i) => i.sugestao).map((i) => i.item).join(", ")}. Confirme em &ldquo;Vincular produtos&rdquo; antes de importar.
                      </p>
                    )}
                    {trocaPrevia.paraRevisao.length > 0 && <p>Para revisão (não vêm da nova fonte, continuam aqui): {trocaPrevia.paraRevisao.join(", ")}.</p>}
                    <Button onClick={confirmarTroca} disabled={ocupado}>Confirmar troca de fonte</Button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {previa && (
          <div className="space-y-3 rounded-lg border border-admin-border p-4">
            <p className="text-xs text-admin-muted-foreground">
              Fonte: <strong>{previa.fonte.nome}</strong>. Atualiza nos produtos já ligados: {previa.campos.join("; ")}. Estoque, ficha técnica, custos e pausas manuais não são tocados.
            </p>
            {previa.conflitos.length > 0 && (
              <p className="text-xs text-admin-warning-foreground">
                Mesmo nome de produto daqui sem vínculo (a importação criaria outro produto): {previa.conflitos.join(", ")}. Se for o mesmo, ligue em &ldquo;Vincular produtos&rdquo; antes.
              </p>
            )}
            <p className="text-sm font-semibold text-admin-foreground">
              {plural(previa.itens.filter((i) => i.situacao === "novo").length, "novo", "novos")} · {previa.itens.filter((i) => i.situacao === "atualizado").length} a atualizar ·{" "}
              {previa.itens.filter((i) => i.situacao === "igual").length} sem mudança
            </p>
            <ul className="max-h-64 divide-y divide-admin-border overflow-y-auto text-sm">
              {previa.itens.map((i) => (
                <li key={`${i.categoria}-${i.nome}`} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-admin-foreground">{i.nome}</span>
                    <span className="block truncate text-xs text-admin-muted-foreground">
                      {i.categoria}
                      {i.grupos > 0 ? ` · ${plural(i.grupos, "grupo", "grupos")} de complementos` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block">{formatMoney(i.preco)}</span>
                    <span className="text-xs text-admin-muted-foreground">{i.situacao === "novo" ? "novo" : i.situacao === "atualizado" ? "atualiza" : "igual"}</span>
                  </span>
                </li>
              ))}
            </ul>
            {previa.removidos.length > 0 && <p className="text-xs text-admin-muted-foreground">Não aparecem mais no catálogo desta fonte (ficam para revisão, nada é removido): {previa.removidos.join(", ")}.</p>}
            {previa.avisos.map((a) => (
              <p key={a} className="text-xs text-admin-warning-foreground">{a}</p>
            ))}
            <p className="text-xs text-admin-muted-foreground">
              Produtos novos entram <strong>inativos</strong>: revise preços (no iFood costumam incluir a margem do app) e ative em Cardápio.
            </p>
            <div className="flex gap-2">
              <Button onClick={importar} disabled={ocupado || previa.itens.every((i) => i.situacao === "igual")}>
                {ocupado ? "Importando..." : "Confirmar importação"}
              </Button>
              <Button variant="outline" onClick={() => setPrevia(null)} disabled={ocupado}>Cancelar</Button>
            </div>
          </div>
        )}

        </div>

        <div hidden={abaAtual !== "vinculos"} className="space-y-2">
          <p className="text-sm text-admin-muted-foreground">Ligue os itens que chegam do iFood aos produtos do seu cardápio.</p>
          {conectadas.map((c) => (
            <Button key={c.id} variant="outline" asChild className="h-auto min-h-11 w-full justify-start whitespace-normal py-2">
              <a href={`/l/${lojaSlug}/gestao/integracoes/vinculos?conta=${c.id}`}>Vincular produtos{conectadas.length > 1 ? ` · ${nomeDaConta(c)}` : ""}</a>
            </Button>
          ))}
        </div>
      </div>
    </Panel>
  );
}

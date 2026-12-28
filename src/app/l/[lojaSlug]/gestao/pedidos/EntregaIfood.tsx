"use client";

// Entregador do iFood para pedido de entrega do SITE (Shipping, Sob Demanda). Cada ação é um clique do lojista; o servidor
// revalida pedido, loja e conta, e o valor do frete (nada daqui é confiado). Mostra o custo ANTES de chamar.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bike, Check, Copy, ExternalLink, MapPin, RefreshCw } from "lucide-react";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { formatMoney } from "@/lib/format";
import type { PedidoAdmin } from "@/lib/types";
import { enderecoPendenteIfood, entregaIfoodAtiva, entregaIfoodPodeCancelar, rotuloEntregaIfood } from "@/lib/ifood/shipping-tipos";
import {
  atualizarEntregaIfood,
  cancelarEntregaDoIfood,
  chamarEntregadorIfood,
  cotarEntregadorIfood,
  motivosCancelarEntregaIfood,
  responderEnderecoEntregaIfood,
  type CotacaoEntregaIfood,
} from "@/lib/data/integracoes-actions";

const erroDe = (e: unknown) => (e instanceof Error ? e.message : "Algo deu errado. Tente de novo.");

export function EntregaIfood({ pedido }: { pedido: PedidoAdmin }) {
  const router = useRouter();
  const dados = pedido.entrega_dados?.ifood;
  const ativa = entregaIfoodAtiva(dados);
  // O aviso vale só para o estado em que foi dado: quando o iFood responde e o estado muda, a mensagem velha ("Aguarde a confirmação") some.
  const [avisoBruto, setAvisoBruto] = useState<{ tipo: "ok" | "erro"; texto: string; estado: string | undefined } | null>(null);
  const setAviso = (a: { tipo: "ok" | "erro"; texto: string } | null) => setAvisoBruto(a ? { ...a, estado: dados?.estado } : null);
  const aviso = avisoBruto && avisoBruto.estado === dados?.estado ? avisoBruto : null;
  const [ocupado, setOcupado] = useState(false);
  const [cotando, setCotando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [cotacao, setCotacao] = useState<{ c: CotacaoEntregaIfood; conexaoId: string } | null>(null);
  const [motivos, setMotivos] = useState<{ codigo: string; descricao: string }[] | null>(null);

  const noPedidoCerto = pedido.tipo_entrega === "entrega" && pedido.origem === "proprio";
  const podeChamar = noPedidoCerto && !ativa && ["em_preparo", "recebido", "finalizado"].includes(pedido.status) && (pedido.entrega_status ?? "aguardando_despacho") === "aguardando_despacho";
  if (!noPedidoCerto || (!ativa && !podeChamar && !dados?.erro)) return null;

  async function rodar(fn: () => Promise<unknown>, ok: string) {
    setOcupado(true);
    setAviso(null);
    try {
      await fn();
      setAviso({ tipo: "ok", texto: ok });
      router.refresh();
    } catch (e) {
      setAviso({ tipo: "erro", texto: erroDe(e) });
    } finally {
      setOcupado(false);
    }
  }

  async function abrirCotacao() {
    setCotando(true);
    setAviso(null);
    try {
      const r = await cotarEntregadorIfood(pedido.id);
      setCotacao({ c: r.cotacao, conexaoId: r.conexaoId });
    } catch (e) {
      setAviso({ tipo: "erro", texto: erroDe(e) });
    } finally {
      setCotando(false);
    }
  }

  async function confirmar() {
    if (!cotacao) return;
    setOcupado(true);
    try {
      await chamarEntregadorIfood(pedido.id, cotacao.c.valorFrete, cotacao.conexaoId);
      setCotacao(null);
      setAviso({ tipo: "ok", texto: "Entregador chamado. Acompanhe por aqui." });
      router.refresh();
    } catch (e) {
      // o valor mudou desde a tela: mostra o novo e pede confirmação de novo
      const nova = (e as { dados?: { cotacao?: CotacaoEntregaIfood; conexaoId?: string } }).dados;
      if (nova?.cotacao && nova.conexaoId) setCotacao({ c: nova.cotacao, conexaoId: nova.conexaoId });
      setAviso({ tipo: "erro", texto: erroDe(e) });
    } finally {
      setOcupado(false);
    }
  }

  async function abrirCancelamento() {
    setOcupado(true);
    setAviso(null);
    try {
      const r = await motivosCancelarEntregaIfood(pedido.id);
      if (r.motivos.length === 0) setAviso({ tipo: "erro", texto: "O iFood não aceita mais cancelar esta entrega." });
      else setMotivos(r.motivos);
    } catch (e) {
      setAviso({ tipo: "erro", texto: erroDe(e) });
    } finally {
      setOcupado(false);
    }
  }

  const endereco = enderecoPendenteIfood(dados);
  const link = dados?.trackingUrl ?? null;

  return (
    <section aria-label="Entregador do iFood" className="space-y-3 rounded-lg border border-admin-border p-4">
      <h3 className="flex items-center gap-2 text-sm font-extrabold">
        <ChannelLogo origem="ifood" altura={18} /> Entregador do iFood
      </h3>

      {ativa ? (
        <>
          <p className="text-sm font-extrabold text-sit-entrega" aria-live="polite">{rotuloEntregaIfood(dados?.estado)}</p>
          {typeof dados?.valorFrete === "number" && <p className="text-xs text-admin-muted-foreground">Frete cobrado da loja pelo iFood: {formatMoney(dados.valorFrete)}</p>}
          {dados?.codigo && dados.estado !== "concluida" && (
            <p className="rounded-lg bg-admin-muted px-3 py-2 text-sm">
              Código de entrega do cliente: <b className="text-lg tabular-nums">{dados.codigo}</b>
            </p>
          )}
          {dados?.confianca && <p className="text-xs text-admin-muted-foreground">Confiança da entrega: {dados.confianca === "VERY_HIGH" ? "muito alta" : dados.confianca === "HIGH" ? "alta" : dados.confianca === "MODERATE" ? "moderada" : "baixa"}</p>}
          {dados?.localizacao && (
            <a className="flex items-center gap-1.5 text-xs font-bold underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${dados.localizacao.lat},${dados.localizacao.lng}`}>
              <MapPin className="size-3.5" /> Ver o entregador no mapa
            </a>
          )}
          {link && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" asChild>
                <a href={link} target="_blank" rel="noreferrer"><ExternalLink /> Abrir rastreio</a>
              </Button>
              <Button variant="outline" size="sm" onClick={() => void navigator.clipboard?.writeText(link).then(() => {
                setCopiado(true);
                setTimeout(() => setCopiado(false), 2000);
              })}>
                {copiado ? <><Check /> Copiado</> : <><Copy /> Copiar link</>}
              </Button>
            </div>
          )}

          {endereco && (
            <div className="space-y-2 rounded-lg bg-sit-pendente-suave p-3 text-sm font-semibold text-sit-pendente">
              <p>O cliente pediu para mudar o endereço de entrega. Responda em até {endereco.restanteMin} min (depois o iFood recusa sozinho).</p>
              <div className="flex gap-2">
                <Button size="sm" disabled={ocupado} onClick={() => rodar(() => responderEnderecoEntregaIfood(pedido.id, "aceitar"), "Mudança de endereço aceita.")}>Aceitar</Button>
                <Button size="sm" variant="outline" disabled={ocupado} onClick={() => rodar(() => responderEnderecoEntregaIfood(pedido.id, "negar"), "Mudança de endereço recusada.")}>Recusar</Button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={ocupado} onClick={() => rodar(() => atualizarEntregaIfood(pedido.id), "Atualizado.")}>
              <RefreshCw /> Atualizar
            </Button>
            {entregaIfoodPodeCancelar(dados) && (
              <Button variant="outline" size="sm" disabled={ocupado} onClick={abrirCancelamento}>Cancelar entrega</Button>
            )}
          </div>
        </>
      ) : (
        <>
          {dados?.estado === "falhou" && dados.erro && <p className="rounded-lg bg-sit-erro-suave p-3 text-sm font-semibold text-sit-erro">Da última vez: {dados.erro}</p>}
          {dados?.estado === "cancelada" && <p className="text-sm text-admin-muted-foreground">A entrega anterior foi cancelada. Dá para chamar outro entregador.</p>}
          <p className="text-xs text-admin-muted-foreground">O iFood cobra o frete da loja. Você vê o valor antes de confirmar.</p>
          <Button variant="outline" className="h-11 w-full" disabled={cotando || ocupado} onClick={abrirCotacao}>
            <Bike /> {cotando ? "Consultando o iFood…" : "Chamar entregador iFood"}
          </Button>
        </>
      )}

      {aviso && <p role={aviso.tipo === "erro" ? "alert" : "status"} className={aviso.tipo === "erro" ? "text-sm font-semibold text-sit-erro" : "text-sm font-semibold text-sit-pronto"}>{aviso.texto}</p>}

      <Dialog open={!!cotacao} onOpenChange={(o) => !o && !ocupado && setCotacao(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="flex items-center gap-2"><ChannelLogo origem="ifood" altura={20} /> Chamar entregador do iFood</DialogTitle>
            <DialogDescription>Confira o custo. Ao confirmar, o pedido é registrado no iFood e o entregador é chamado.</DialogDescription>
          </DialogHeader>
          {cotacao && (
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between"><dt>Frete cobrado da loja</dt><dd className="font-extrabold">{formatMoney(cotacao.c.valorFrete)}</dd></div>
              <div className="flex justify-between"><dt>Taxa paga pelo cliente</dt><dd>{formatMoney(Number(pedido.taxa_entrega ?? 0))}</dd></div>
              <div className="flex justify-between"><dt>Distância</dt><dd>{cotacao.c.distanciaKm.toLocaleString("pt-BR")} km</dd></div>
              <div className="flex justify-between"><dt>Prazo estimado</dt><dd>{cotacao.c.prazoMinMin} a {cotacao.c.prazoMaxMin} min</dd></div>
            </dl>
          )}
          {aviso?.tipo === "erro" && <p role="alert" className="text-sm font-semibold text-sit-erro">{aviso.texto}</p>}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="ghost" disabled={ocupado} onClick={() => setCotacao(null)}>Voltar</Button>
            <Button disabled={ocupado} onClick={confirmar}>{ocupado ? "Chamando…" : "Confirmar e chamar"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!motivos} onOpenChange={(o) => !o && !ocupado && setMotivos(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="flex items-center gap-2"><ChannelLogo origem="ifood" altura={20} /> Cancelar a entrega no iFood</DialogTitle>
            <DialogDescription>Escolha o motivo. A lista vem do iFood para este pedido.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {(motivos ?? []).map((m) => (
              <Button key={m.codigo} variant="outline" className="h-auto w-full justify-start whitespace-normal py-2 text-left" disabled={ocupado} onClick={async () => {
                await rodar(() => cancelarEntregaDoIfood(pedido.id, m.codigo), "Cancelamento pedido ao iFood. Aguarde a confirmação.");
                setMotivos(null);
              }}>
                {m.descricao}
              </Button>
            ))}
          </div>
          <DialogFooter><Button variant="ghost" disabled={ocupado} onClick={() => setMotivos(null)}>Voltar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

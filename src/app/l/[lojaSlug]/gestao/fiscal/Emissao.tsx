"use client";

// Partes da tela Fiscal que falam com o emissor: certificado/CSC, padrão dos produtos e notas dos pedidos.
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { useToast } from "@/components/ui/toast/toast-context";
import { salvarPadraoFiscalSupabase, salvarProdutoFiscalSupabase } from "@/lib/data/fiscal-client";
import type { PadraoFiscalLoja, ProdutoFiscal } from "@/lib/data/fiscal";
import type { EstadoFiscal, NotaFiscal } from "@/lib/fiscal/tipos";
import { podeCancelar } from "@/lib/fiscal/cancelamento";
import { formatDataHora, formatMoney } from "@/lib/format";
import { modoDemo } from "@/lib/mock/demo/modo";
import { lerConfigImpressaoAtual, lerImpressoraQz } from "@/lib/impressao/config";
import { montarCupomEscPos } from "@/lib/impressao/danfe";
import { imprimirQz } from "@/lib/impressao/qz";
import { codigoPedido } from "@/lib/pedidos/codigo";
import type { PedidoAdmin } from "@/lib/types";

const campo = "min-h-11 w-full rounded-md border border-admin-input bg-admin-card px-3 py-2 text-sm";

const demo: EstadoFiscal = {
  ativo: true,
  cadastrada: true,
  certificadoValidade: "2027-06-30",
  cscProducao: false,
  cscHomologacao: true,
  tokenHomologacao: true,
  tokenProducao: false,
  notas: [],
};

export function useEmissor(slug: string) {
  const { mostrarToast } = useToast();
  const [estado, setEstado] = useState<EstadoFiscal | null>(modoDemo ? demo : null);
  const [aviso, setAviso] = useState("");
  const [erros, setErros] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    if (modoDemo) return;
    const r = await fetch(`/api/fiscal?loja=${encodeURIComponent(slug)}`, { cache: "no-store" }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (r?.ok) setEstado(j);
    else setAviso(j?.error ?? "Não foi possível falar com o emissor.");
  }, [slug]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();
  }, [carregar]);

  async function acao(dados: Record<string, string> | FormData): Promise<boolean> {
    if (modoDemo) {
      mostrarToast("Na demonstração nada é enviado.");
      return false;
    }
    setOcupado(true);
    setAviso("");
    setErros([]);
    let corpo: BodyInit;
    if (dados instanceof FormData) {
      dados.set("slug", slug);
      corpo = dados;
    } else corpo = JSON.stringify({ ...dados, slug });
    const r = await fetch("/api/fiscal", { method: "POST", body: corpo, headers: dados instanceof FormData ? undefined : { "Content-Type": "application/json" } }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (r?.ok) mostrarToast(j.mensagem);
    else {
      setAviso(j?.error ?? "Sem resposta. Confira a nota antes de tentar de novo.");
      setErros(j?.erros ?? []);
    }
    await carregar();
    setOcupado(false);
    return !!r?.ok;
  }

  async function imprimirCupom(nota: NotaFiscal) {
    const config = lerConfigImpressaoAtual();
    const impressora = lerImpressoraQz(slug);
    // sem QZ Tray: abre o cupom do emissor (tem que ser direto no clique, senão o navegador bloqueia)
    if (!impressora) {
      if (nota.cupom) window.open(nota.cupom, "_blank", "noopener");
      else mostrarToast("O emissor não devolveu o cupom desta nota.", "erro");
      return;
    }
    try {
      const r = await fetch("/api/fiscal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "cupom", notaId: nota.id, slug }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      await imprimirQz(impressora, montarCupomEscPos(j.cupom, config.largura));
    } catch (e) {
      mostrarToast(e instanceof Error && e.message ? e.message : "Não deu para imprimir. Use Abrir cupom.", "erro");
    }
  }

  return { estado, aviso, erros, ocupado, acao, imprimirCupom };
}
type Emissor = ReturnType<typeof useEmissor>;

export function AvisoEmissor({ emissor }: { emissor: Emissor }) {
  if (!emissor.aviso) return null;
  return (
    <Panel className="p-4">
      <p role="alert" className="text-sm font-bold">{emissor.aviso}</p>
      {emissor.erros.length > 0 && (
        <ul className="mt-2 list-disc pl-5 text-sm">
          {emissor.erros.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function CertificadoCsc({ emissor }: { emissor: Emissor }) {
  const [ambiente, setAmbiente] = useState("homologacao");
  const [csc, setCsc] = useState("");
  const [idToken, setIdToken] = useState("");
  const { estado, ocupado, acao } = emissor;

  if (!estado?.ativo) return <p className="text-sm text-admin-muted-foreground">O emissor de notas ainda não foi ativado para esta loja.</p>;

  return (
    <div className="space-y-4">
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const dados = new FormData(form);
          dados.set("acao", "certificado");
          if (await acao(dados)) form.reset();
        }}
      >
        <p className="text-xs text-admin-muted-foreground">
          {estado.certificadoValidade ? `Certificado enviado, válido até ${estado.certificadoValidade.split("-").reverse().join("/")}.` : "Nenhum certificado enviado."} O arquivo e a senha não são guardados no TeiFood.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="certificado">Certificado A1 (.pfx ou .p12)</Label>
            <input id="certificado" name="certificado" type="file" accept=".pfx,.p12" required className={`${campo} mt-2 py-1 file:mr-3 file:cursor-pointer file:rounded-md file:border file:border-solid file:border-borda-forte file:bg-admin-card file:px-3 file:py-1 file:text-sm file:font-bold`} />
          </div>
          <div>
            <Label htmlFor="senha">Senha do certificado</Label>
            <Input id="senha" name="senha" type="password" autoComplete="off" required className="mt-2 h-11" />
          </div>
        </div>
        <Button type="submit" className="h-11" disabled={ocupado}>
          Enviar certificado
        </Button>
      </form>
      <div className="space-y-3 border-t border-admin-border pt-4">
        <p className="text-xs text-admin-muted-foreground">
          CSC da NFC-e (gerado no site da Secretaria da Fazenda do estado). Teste: {estado.cscHomologacao ? "salvo" : "falta"}. Produção: {estado.cscProducao ? "salvo" : "falta"}.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="csc_amb">Ambiente</Label>
            <select id="csc_amb" className={`${campo} mt-2`} value={ambiente} onChange={(e) => setAmbiente(e.target.value)}>
              <option value="homologacao">Teste</option>
              <option value="producao">Produção</option>
            </select>
          </div>
          <div>
            <Label htmlFor="csc">CSC</Label>
            <Input id="csc" className="mt-2 h-11" autoComplete="off" value={csc} onChange={(e) => setCsc(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="csc_id">ID do token</Label>
            <Input id="csc_id" className="mt-2 h-11" inputMode="numeric" value={idToken} onChange={(e) => setIdToken(e.target.value)} />
          </div>
        </div>
        <Button className="h-11" disabled={ocupado || !csc || !idToken} onClick={async () => (await acao({ acao: "csc", ambiente, csc, idToken })) && setCsc("")}>
          Salvar CSC
        </Button>
      </div>
    </div>
  );
}

const CAMPOS_PADRAO = [
  ["padrao_cfop", "CFOP", 4],
  ["padrao_origem", "Origem (0 a 8)", 1],
  ["padrao_situacao", "CST ou CSOSN", 3],
  ["padrao_unidade", "Unidade (ex.: UN)", 6],
  ["padrao_pis", "Situação do PIS", 2],
  ["padrao_cofins", "Situação do COFINS", 2],
] as const;

const CAMPOS_PRODUTO = [
  ["ncm", "NCM", 10],
  ["cfop", "CFOP", 4],
  ["origem_mercadoria", "Origem", 1],
  ["cst_csosn", "CST/CSOSN", 3],
  ["unidade_comercial", "Unidade", 6],
  ["cest", "CEST", 10],
] as const;

export function DadosDosProdutos({ lojaId, produtos, padrao }: { lojaId: string; produtos: ProdutoFiscal[]; padrao: PadraoFiscalLoja }) {
  const { mostrarToast } = useToast();
  const router = useRouter();
  const [geral, setGeral] = useState(padrao);
  const [editando, setEditando] = useState<ProdutoFiscal | null>(null);
  const [busca, setBusca] = useState("");
  const [soSemNcm, setSoSemNcm] = useState(false);
  const semNcm = produtos.filter((p) => !p.ncm).length;
  const visiveis = produtos.filter((p) => (!soSemNcm || !p.ncm) && p.nome.toLowerCase().includes(busca.trim().toLowerCase()));

  async function salvar(acao: () => Promise<void>) {
    if (modoDemo) return mostrarToast("Na demonstração nada é salvo.");
    try {
      await acao();
      mostrarToast("Salvo");
      setEditando(null);
      router.refresh();
    } catch (e) {
      console.error(e);
      mostrarToast(e instanceof Error && e.message ? e.message : "Não deu pra salvar.", "erro");
    }
  }

  return (
    <Panel>
      <details>
      <summary className="flex min-h-14 cursor-pointer flex-wrap items-center gap-x-3 px-4 text-base font-extrabold text-titulo">
        Impostos dos produtos
        {semNcm > 0 && <span className="text-xs font-bold text-sit-preparo">{semNcm} sem NCM</span>}
      </summary>
      <div className="space-y-4 border-t border-admin-border p-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {CAMPOS_PADRAO.map(([chave, rotulo, max]) => (
            <div key={chave}>
              <Label htmlFor={chave}>{rotulo}</Label>
              <Input id={chave} className="mt-2 h-11" maxLength={max} value={geral[chave] ?? ""} onChange={(e) => setGeral({ ...geral, [chave]: e.target.value })} />
            </div>
          ))}
        </div>
        <Button className="h-11" onClick={() => salvar(() => salvarPadraoFiscalSupabase(lojaId, geral))}>
          Salvar padrão da loja
        </Button>
        <div className="flex flex-wrap items-center gap-3">
          <Input aria-label="Buscar produto" placeholder="Buscar produto" className="h-11 min-w-48 flex-1 lg:max-w-[560px]" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
            <input type="checkbox" className="h-5 w-5 accent-(--mv-acao)" checked={soSemNcm} onChange={(e) => setSoSemNcm(e.target.checked)} />
            Só sem NCM ({semNcm})
          </label>
        </div>
        {visiveis.length === 0 && <p className="text-sm text-admin-muted-foreground">Nenhum produto encontrado.</p>}
        <ul className="divide-y divide-admin-border border-t border-admin-border">
          {visiveis.map((p) => (
            <li key={p.id} className="py-2">
              <button type="button" className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm" aria-expanded={editando?.id === p.id} onClick={() => setEditando(editando?.id === p.id ? null : p)}>
                <span className="font-bold">{p.nome}</span>
                <span className="text-xs text-admin-muted-foreground">{p.ncm ? `NCM ${p.ncm}` : "Falta o NCM"}</span>
              </button>
              {editando?.id === p.id && (
                <div className="space-y-3 pb-2">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[...CAMPOS_PRODUTO, ["pis_situacao", "PIS", 2], ["cofins_situacao", "COFINS", 2]].map(([chave, rotulo, max]) => {
                      const k = chave as keyof ProdutoFiscal;
                      return (
                        <div key={k}>
                          <Label htmlFor={`${p.id}-${k}`}>{rotulo}</Label>
                          <Input id={`${p.id}-${k}`} className="mt-2 h-11" maxLength={max as number} value={editando[k] ?? ""} onChange={(e) => setEditando({ ...editando, [k]: e.target.value })} />
                        </div>
                      );
                    })}
                  </div>
                  <Button variant="outline" className="h-11" onClick={() => salvar(() => salvarProdutoFiscalSupabase(p.id, editando))}>
                    Salvar produto
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
      </details>
    </Panel>
  );
}

const rotuloNota: Record<NotaFiscal["status"], string> = {
  pendente: "Sem resposta",
  processando: "Processando",
  autorizada: "Autorizada",
  rejeitada: "Rejeitada",
  cancelada: "Cancelada",
};

export function NotasDosPedidos({ pedidos, emissor }: { pedidos: PedidoAdmin[]; emissor: Emissor }) {
  const [cpf, setCpf] = useState<Record<string, string>>({});
  const [cancelando, setCancelando] = useState<string | null>(null);
  const [emitindo, setEmitindo] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const [agora] = useState(() => new Date());
  const { estado, ocupado, acao, imprimirCupom } = emissor;

  return (
    <Panel>
      <PanelHeader title="Notas dos pedidos" />
      {pedidos.length === 0 && <p className="p-4 text-sm text-admin-muted-foreground">Os pedidos pagos aparecem aqui.</p>}
      <ul className="divide-y divide-admin-border">
        {pedidos.map((p) => {
          const nota = estado?.notas.find((n) => n.pedido_id === p.id);
          const viva = nota && ["pendente", "processando", "autorizada"].includes(nota.status);
          const cancelado = p.status === "cancelado";
          if (cancelado && !nota) return null;
          return (
            <li key={p.id} className="space-y-2 px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold">
                    {formatMoney(p.valor_total)} · {p.cliente_nome}
                  </p>
                  <p className="text-xs text-admin-muted-foreground">
                    {codigoPedido(p)} · {formatDataHora(p.criado_em)}
                  </p>
                </div>
                <p className="text-xs font-bold">
                  {nota ? `${rotuloNota[nota.status]}${nota.numero ? ` nº ${nota.numero}` : ""}${nota.ambiente === "homologacao" ? " (teste)" : ""}` : "Sem nota"}
                </p>
              </div>
              {cancelado && nota?.status === "autorizada" && <p className="text-xs font-bold">Pedido cancelado com nota válida: cancele a nota.</p>}
              {nota?.motivo_rejeicao && nota.status === "rejeitada" && <p className="text-xs">{nota.motivo_rejeicao}</p>}
              <div className="flex flex-wrap items-center gap-2">
                {!viva &&
                  !cancelado &&
                  (emitindo === p.id ? (
                    <>
                      <Input autoFocus aria-label="CPF na nota (opcional)" placeholder="CPF na nota (opcional)" inputMode="numeric" className="h-11 w-52" value={cpf[p.id] ?? ""} onChange={(e) => setCpf({ ...cpf, [p.id]: e.target.value })} />
                      <Button className="h-11" disabled={ocupado} onClick={() => acao({ acao: "emitir", pedidoId: p.id, documento: cpf[p.id] ?? "" })}>
                        Emitir
                      </Button>
                      <Button variant="ghost" className="h-11" onClick={() => setEmitindo(null)}>
                        Voltar
                      </Button>
                    </>
                  ) : (
                    <Button variant="outline" className="h-11" disabled={!estado?.ativo} onClick={() => setEmitindo(p.id)}>
                      Emitir NFC-e
                    </Button>
                  ))}
                {nota && viva && (
                  <Button variant="outline" className="h-11" disabled={ocupado} onClick={() => acao({ acao: "atualizar", notaId: nota.id })}>
                    Atualizar
                  </Button>
                )}
                {nota?.status === "autorizada" && (
                  <Button variant="outline" className="h-11" onClick={() => imprimirCupom(nota)}>
                    Imprimir cupom
                  </Button>
                )}
                {nota?.cupom && nota.status === "autorizada" && (
                  <Button asChild variant="outline" className="h-11">
                    <a href={nota.cupom} target="_blank" rel="noreferrer">
                      Abrir cupom
                    </a>
                  </Button>
                )}
                {nota && podeCancelar("nfce", nota.status, nota.autorizada_em, agora).pode && (
                  <Button variant="ghost" className="h-11" onClick={() => { setCancelando(nota.id); setMotivo(""); }}>
                    Cancelar nota
                  </Button>
                )}
              </div>
              {nota && cancelando === nota.id && nota.status === "autorizada" && (
                <div className="flex flex-wrap items-center gap-2">
                  <Input aria-label="Motivo do cancelamento" placeholder="Motivo (mínimo 15 letras)" className="h-11 min-w-56 flex-1" maxLength={255} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                  <Button variant="destructive" className="h-11" disabled={ocupado || motivo.trim().length < 15} onClick={() => acao({ acao: "cancelar", notaId: nota.id, justificativa: motivo })}>
                    Confirmar cancelamento
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** No Caixa, logo depois da venda: emitir a NFC-e (sempre no botão) e imprimir o cupom. */
export function NotaDaVenda({ slug, pedidoId }: { slug: string; pedidoId: string }) {
  const emissor = useEmissor(slug);
  const [cpf, setCpf] = useState("");
  const { estado, ocupado, acao, imprimirCupom } = emissor;
  if (!estado?.ativo || !estado.cadastrada) return null;
  const nota = estado.notas.find((n) => n.pedido_id === pedidoId);
  const viva = nota && ["pendente", "processando", "autorizada"].includes(nota.status);

  return (
    <div className="space-y-2">
      <AvisoEmissor emissor={emissor} />
      {!viva && (
        <div className="flex flex-wrap gap-2">
          <Input aria-label="CPF na nota (opcional)" placeholder="CPF na nota (opcional)" inputMode="numeric" className="h-11 min-w-40 flex-1" value={cpf} onChange={(e) => setCpf(e.target.value)} />
          <Button variant="outline" className="h-11" disabled={ocupado} onClick={() => acao({ acao: "emitir", pedidoId, documento: cpf })}>
            Emitir NFC-e
          </Button>
        </div>
      )}
      {nota?.status === "autorizada" && (
        <Button variant="outline" className="h-11 w-full" onClick={() => imprimirCupom(nota)}>
          Imprimir cupom fiscal
        </Button>
      )}
      {nota?.status === "autorizada" && nota.cupom && (
        <Button asChild variant="ghost" className="h-11 w-full">
          <a href={nota.cupom} target="_blank" rel="noreferrer">
            Abrir cupom
          </a>
        </Button>
      )}
      {nota && viva && nota.status !== "autorizada" && (
        <Button variant="outline" className="h-11 w-full" disabled={ocupado} onClick={() => acao({ acao: "atualizar", notaId: nota.id })}>
          Atualizar nota
        </Button>
      )}
    </div>
  );
}

"use client";

// Fiscal, fase 1: cadastro da empresa, dados fiscais dos produtos e fila de
// pedidos que poderão receber nota. A EMISSÃO ainda não existe (depende de
// conta no provedor fiscal e certificado digital) — nenhum valor tributário
// é preenchido por nós: NCM, CFOP e CST/CSOSN vêm do lojista/contador.
// Layout do modal "Conta" (seções em acordeão) espelha o mesmo padrão usado
// no DepoX, só com a paleta do admin (cores --admin-*) e sem a integração
// real com emissor fiscal (Focus NFe) — isso ainda não existe aqui.
import { useState, type ReactNode } from "react";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  Building2,
  ChevronDown,
  FileCheck2,
  Landmark,
  Pencil,
  ShieldCheck,
} from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { EmptyState, KpiCard, PageHeader, Panel, PanelHeader, Segmented, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { useToast } from "@/components/ui/toast/toast-context";
import { cn } from "@/lib/cn";
import { cnpjValido, soDigitos } from "@/lib/documento";
import { formatDataHora, formatMoney } from "@/lib/format";
import { salvarLojaFiscalSupabase, salvarProdutoFiscalSupabase, salvarTiposNotaSupabase } from "@/lib/data/fiscal-client";
import type { LojaFiscal, ProdutoFiscal, RegimeTributario } from "@/lib/data/fiscal";
import type { PedidoAdmin } from "@/lib/types";

const fieldClass =
  "w-full rounded-md border border-admin-input bg-admin-card px-3 py-2 text-sm text-admin-foreground placeholder:text-admin-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring";

const regimeLabel: Record<RegimeTributario, string> = {
  mei: "MEI",
  simples_nacional: "Simples Nacional",
  simples_nacional_excesso: "Simples Nacional (excesso de sublimite)",
  regime_normal: "Regime normal (Lucro Presumido/Real)",
};

const vazia: LojaFiscal = {
  razao_social: null,
  nome_fantasia: null,
  cnpj: null,
  inscricao_estadual: null,
  regime_tributario: null,
  cep: null,
  logradouro: null,
  numero: null,
  complemento: null,
  bairro: null,
  municipio: null,
  uf: null,
  ambiente: "homologacao",
  habilita_nfe: false,
  habilita_nfce: false,
  habilita_nfse: false,
};

const produtoCompleto = (p: ProdutoFiscal) => !!(p.ncm && p.cfop && p.unidade_comercial && p.origem_mercadoria && p.cst_csosn);

// Seção em acordeão do modal "Conta" — mesma ideia visual do DepoX (ícone +
// título + descrição, clica pra abrir), só com os tokens de cor do admin.
function SecaoConta({
  icon,
  titulo,
  descricao,
  aberto,
  onToggle,
  children,
}: {
  icon: ReactNode;
  titulo: string;
  descricao?: string;
  aberto: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-admin-border">
      <button type="button" onClick={onToggle} aria-expanded={aberto} className="flex w-full items-center gap-3 bg-admin-card px-4 py-3.5 text-left">
        <span className="grid size-9 shrink-0 place-items-center rounded-md bg-admin-primary-soft text-admin-primary">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-admin-foreground">{titulo}</span>
          {descricao && <span className="block text-xs text-admin-muted-foreground">{descricao}</span>}
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-admin-muted-foreground transition-transform", aberto && "rotate-180")} />
      </button>
      {aberto && <div className="space-y-4 border-t border-admin-border p-4">{children}</div>}
    </div>
  );
}

export function FiscalView({
  lojaId,
  nomeLoja,
  fiscalInicial,
  produtosIniciais,
  cadastroPronto,
  pedidos,
}: {
  lojaId: string;
  nomeLoja: string;
  fiscalInicial: LojaFiscal | null;
  produtosIniciais: ProdutoFiscal[];
  cadastroPronto: boolean;
  pedidos: PedidoAdmin[];
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const { mostrarToast } = useToast();
  const [tab, setTab] = useState("Produtos");
  const [fiscal, setFiscal] = useState<LojaFiscal>(fiscalInicial ?? vazia);
  const [modalConta, setModalConta] = useState(false);
  const [secaoAberta, setSecaoAberta] = useState("cadastro");
  const [salvandoEmpresa, setSalvandoEmpresa] = useState(false);
  const [salvandoTipos, setSalvandoTipos] = useState(false);
  const [produtos, setProdutos] = useState(produtosIniciais);
  const [editando, setEditando] = useState<ProdutoFiscal | null>(null);
  const [rascunho, setRascunho] = useState<ProdutoFiscal | null>(null);
  const [salvandoProduto, setSalvandoProduto] = useState(false);

  const alternarSecao = (secao: string) => setSecaoAberta((atual) => (atual === secao ? "" : secao));

  const set = <K extends keyof LojaFiscal>(campo: K, valor: LojaFiscal[K]) => setFiscal((f) => ({ ...f, [campo]: valor }));
  const texto = (campo: keyof LojaFiscal) => (fiscal[campo] as string | null) ?? "";

  const cnpjDigitado = soDigitos(texto("cnpj"));
  const cnpjErro = cnpjDigitado.length > 0 && !cnpjValido(cnpjDigitado);
  const empresaCompleta = !!(
    cnpjValido(cnpjDigitado) && fiscal.razao_social && fiscal.inscricao_estadual && fiscal.regime_tributario && fiscal.cep && fiscal.logradouro && fiscal.numero && fiscal.bairro && fiscal.municipio && fiscal.uf
  );
  const cadastroIniciado = !!fiscal.razao_social;
  const produtosCompletos = produtos.filter(produtoCompleto).length;

  async function salvarEmpresa() {
    if (cnpjErro) {
      mostrarToast("O CNPJ informado não é válido.", "erro");
      return;
    }
    setSalvandoEmpresa(true);
    try {
      await salvarLojaFiscalSupabase(lojaId, fiscal);
      mostrarToast("Dados salvos");
    } catch (e) {
      console.error(e);
      mostrarToast("Não deu pra salvar. Tente de novo.", "erro");
    } finally {
      setSalvandoEmpresa(false);
    }
  }

  async function salvarTiposNota() {
    setSalvandoTipos(true);
    try {
      await salvarTiposNotaSupabase(lojaId, {
        habilita_nfe: fiscal.habilita_nfe,
        habilita_nfce: fiscal.habilita_nfce,
        habilita_nfse: fiscal.habilita_nfse,
      });
      mostrarToast("Tipos de nota salvos");
    } catch (e) {
      console.error(e);
      mostrarToast("Não deu pra salvar. Tente de novo.", "erro");
    } finally {
      setSalvandoTipos(false);
    }
  }

  function abrirProduto(p: ProdutoFiscal) {
    setEditando(p);
    setRascunho({ ...p });
  }

  const ncmErro = !!rascunho?.ncm && soDigitos(rascunho.ncm).length !== 8;
  const cfopErro = !!rascunho?.cfop && soDigitos(rascunho.cfop).length !== 4;

  async function salvarProduto() {
    if (!rascunho || ncmErro || cfopErro) return;
    setSalvandoProduto(true);
    try {
      await salvarProdutoFiscalSupabase(rascunho.id, rascunho);
      setProdutos((atual) => atual.map((p) => (p.id === rascunho.id ? { ...rascunho } : p)));
      setEditando(null);
      mostrarToast("Dados fiscais do produto salvos");
    } catch (e) {
      console.error(e);
      mostrarToast("Não deu pra salvar. Tente de novo.", "erro");
    } finally {
      setSalvandoProduto(false);
    }
  }

  const rot = (id: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} className="mt-2" {...props} />
    </div>
  );

  const situacao = !cadastroIniciado ? "Incompleto" : empresaCompleta ? "Cadastro completo" : "Incompleto";

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader
          title="Fiscal"
          description="Regime tributário, tipos de nota e cadastro para emissão."
          action={
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="h-11" disabled title="Disponível quando o emissor fiscal estiver conectado">
                Emitir nota
              </Button>
              <Button className="h-11" onClick={() => setModalConta(true)}>
                Conta
              </Button>
            </div>
          }
        />

        <div className="grid gap-4 sm:grid-cols-3">
          <KpiCard label="Situação" value={situacao} caption={empresaCompleta ? "pronto pra conectar o emissor" : "complete o cadastro em Conta"} icon={<Building2 />} />
          <KpiCard label="Ambiente" value={fiscal.ambiente === "producao" ? "Produção" : "Homologação"} caption={fiscal.ambiente === "producao" ? "valor fiscal real" : "testes, sem valor fiscal"} icon={<Landmark />} />
          <KpiCard label="Certificado válido até" value="Não enviado" caption="emissor fiscal ainda não conectado" icon={<ShieldCheck />} />
        </div>

        {!cadastroIniciado && (
          <Panel className="p-5">
            <p className="font-extrabold text-admin-foreground">Preencha os dados da empresa primeiro</p>
            <p className="mt-1 text-sm text-admin-muted-foreground">
              Abra &quot;Conta&quot; acima: razão social, CNPJ e endereço vêm antes. Depois volte à mesma janela pra escolher o
              regime tributário e os tipos de nota.
            </p>
          </Panel>
        )}

        <Segmented items={["Produtos", "Notas"]} value={tab} onChange={setTab} />

        {tab === "Produtos" && (
          <Panel>
            <PanelHeader
              title="Dados fiscais dos produtos"
              description={produtos.length > 0 ? `${produtosCompletos} de ${produtos.length} completos — informados por você ou pelo seu contador` : "Informados por você ou pelo seu contador. Nada vem preenchido."}
            />
            {!cadastroPronto && (
              <p className="border-b border-admin-border bg-admin-warning-soft px-5 py-3 text-sm text-admin-warning-foreground">
                O cadastro fiscal de produtos ainda não está habilitado no banco de dados.
              </p>
            )}
            {produtos.length === 0 ? (
              <EmptyState title="Nenhum produto" description="Cadastre produtos no Cardápio primeiro." />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">Produto</TableHead>
                      <TableHead>NCM</TableHead>
                      <TableHead>CFOP</TableHead>
                      <TableHead>Unidade</TableHead>
                      <TableHead>Situação</TableHead>
                      <TableHead className="pr-5 text-right">Editar</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {produtos.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="pl-5 font-semibold">{p.nome}</TableCell>
                        <TableCell>{p.ncm ?? "-"}</TableCell>
                        <TableCell>{p.cfop ?? "-"}</TableCell>
                        <TableCell>{p.unidade_comercial ?? "-"}</TableCell>
                        <TableCell>
                          <StatusBadge status={produtoCompleto(p) ? "Completo" : "Pendente"} />
                        </TableCell>
                        <TableCell className="pr-5 text-right">
                          <Button variant="ghost" size="icon" aria-label={`Editar dados fiscais de ${p.nome}`} disabled={!cadastroPronto} onClick={() => abrirProduto(p)}>
                            <Pencil className="size-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </Panel>
        )}

        {tab === "Notas" && (
          <Panel>
            <PanelHeader title="Pedidos" description="Pedidos pagos que poderão receber nota fiscal" />
            {pedidos.length === 0 ? (
              <EmptyState title="Nenhum pedido pago" description="Os pedidos aprovados aparecem aqui." />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">Pedido</TableHead>
                      <TableHead>Data</TableHead>
                      <TableHead>Cliente</TableHead>
                      <TableHead>Total</TableHead>
                      <TableHead className="pr-5">Nota</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pedidos.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="pl-5 font-bold">#{p.id.slice(0, 8)}</TableCell>
                        <TableCell className="text-admin-muted-foreground">{formatDataHora(p.criado_em)}</TableCell>
                        <TableCell>{p.cliente_nome}</TableCell>
                        <TableCell className="font-semibold">{formatMoney(p.valor_total)}</TableCell>
                        <TableCell className="pr-5">
                          <StatusBadge status="Não emitida" />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            <p className="border-t border-admin-border p-4 text-xs text-admin-muted-foreground">A emissão de notas será liberada quando o emissor fiscal e o certificado digital estiverem conectados.</p>
          </Panel>
        )}
      </div>

      {/* Modal "Conta": dados da empresa, regime, tipos de nota e certificado — mesmo padrão do DepoX, em acordeão. */}
      <Dialog open={modalConta} onOpenChange={setModalConta}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          <DialogHeader className="text-left">
            <DialogTitle>Conta</DialogTitle>
            <DialogDescription>Dados da empresa, regime tributário, tipos de nota e certificado.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <SecaoConta
              icon={<Building2 className="size-4.5" />}
              titulo="Dados da empresa"
              descricao="Identificação e endereço, como constam no CNPJ"
              aberto={secaoAberta === "cadastro"}
              onToggle={() => alternarSecao("cadastro")}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                {rot("razao", "Razão social", { value: texto("razao_social"), onChange: (e) => set("razao_social", e.target.value) })}
                {rot("fantasia", "Nome fantasia", { value: texto("nome_fantasia"), onChange: (e) => set("nome_fantasia", e.target.value) })}
                <div>
                  <Label htmlFor="cnpj">CNPJ</Label>
                  <Input id="cnpj" className="mt-2" inputMode="numeric" placeholder="Somente números" value={texto("cnpj")} onChange={(e) => set("cnpj", e.target.value)} />
                  {cnpjErro && <p className="mt-1.5 text-xs font-semibold text-admin-destructive">CNPJ inválido.</p>}
                </div>
                {rot("ie", "Inscrição estadual", { value: texto("inscricao_estadual"), onChange: (e) => set("inscricao_estadual", e.target.value) })}
                {rot("cep", "CEP", { inputMode: "numeric", value: texto("cep"), onChange: (e) => set("cep", e.target.value) })}
                {rot("logradouro", "Logradouro", { value: texto("logradouro"), onChange: (e) => set("logradouro", e.target.value) })}
                {rot("numero", "Número", { value: texto("numero"), onChange: (e) => set("numero", e.target.value) })}
                {rot("complemento", "Complemento", { value: texto("complemento"), onChange: (e) => set("complemento", e.target.value) })}
                {rot("bairro", "Bairro", { value: texto("bairro"), onChange: (e) => set("bairro", e.target.value) })}
                {rot("municipio", "Município", { value: texto("municipio"), onChange: (e) => set("municipio", e.target.value) })}
                {rot("uf", "UF", { maxLength: 2, value: texto("uf"), onChange: (e) => set("uf", e.target.value.toUpperCase()) })}
                <div>
                  <Label htmlFor="ambiente">Ambiente</Label>
                  <select id="ambiente" className={cn(fieldClass, "mt-2")} value={fiscal.ambiente} onChange={(e) => set("ambiente", e.target.value as LojaFiscal["ambiente"])}>
                    <option value="homologacao">Homologação (testes, sem valor fiscal)</option>
                    <option value="producao">Produção (valor fiscal real)</option>
                  </select>
                </div>
              </div>
              <Button className="h-11" onClick={salvarEmpresa} disabled={salvandoEmpresa}>
                {salvandoEmpresa ? "Salvando..." : "Salvar cadastro"}
              </Button>
            </SecaoConta>

            <SecaoConta icon={<Landmark className="size-4.5" />} titulo="Regime tributário" aberto={secaoAberta === "regime"} onToggle={() => alternarSecao("regime")}>
              {cadastroIniciado ? (
                <>
                  <div>
                    <Label htmlFor="regime">Regime tributário</Label>
                    <select id="regime" className={cn(fieldClass, "mt-2")} value={fiscal.regime_tributario ?? ""} onChange={(e) => set("regime_tributario", (e.target.value || null) as RegimeTributario | null)}>
                      <option value="">Selecione</option>
                      {(Object.keys(regimeLabel) as RegimeTributario[]).map((r) => (
                        <option key={r} value={r}>
                          {regimeLabel[r]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Button className="h-11" onClick={salvarEmpresa} disabled={salvandoEmpresa}>
                    {salvandoEmpresa ? "Salvando..." : "Salvar regime"}
                  </Button>
                </>
              ) : (
                <p className="text-sm text-admin-muted-foreground">Salve a seção &ldquo;Dados da empresa&rdquo; primeiro.</p>
              )}
            </SecaoConta>

            <SecaoConta
              icon={<FileCheck2 className="size-4.5" />}
              titulo="Tipo de nota"
              descricao="Marque só os que sua empresa emite"
              aberto={secaoAberta === "tipo_nota"}
              onToggle={() => alternarSecao("tipo_nota")}
            >
              {cadastroIniciado ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {(
                      [
                        { campo: "habilita_nfe" as const, titulo: "NF-e", descricao: "Venda com destinatário identificado." },
                        { campo: "habilita_nfce" as const, titulo: "NFC-e", descricao: "Consumidor final, venda de balcão." },
                        { campo: "habilita_nfse" as const, titulo: "NFS-e", descricao: "Serviços, como frete ou instalação." },
                      ]
                    ).map((op) => (
                      <label
                        key={op.campo}
                        className={cn(
                          "flex cursor-pointer items-start gap-3 rounded-md border p-4 transition-colors",
                          fiscal[op.campo] ? "border-admin-primary bg-admin-primary-soft/40" : "border-admin-border hover:bg-admin-muted/50",
                        )}
                      >
                        <input type="checkbox" className="sr-only" checked={fiscal[op.campo]} onChange={(e) => set(op.campo, e.target.checked)} />
                        <span>
                          <span className="block text-sm font-bold text-admin-foreground">{op.titulo}</span>
                          <span className="mt-0.5 block text-xs leading-5 text-admin-muted-foreground">{op.descricao}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  <Button className="h-11" onClick={salvarTiposNota} disabled={salvandoTipos}>
                    {salvandoTipos ? "Salvando..." : "Salvar tipos de nota"}
                  </Button>
                </>
              ) : (
                <p className="text-sm text-admin-muted-foreground">Salve a seção &ldquo;Dados da empresa&rdquo; primeiro.</p>
              )}
            </SecaoConta>

            <SecaoConta icon={<ShieldCheck className="size-4.5" />} titulo="Certificado Digital A1" aberto={secaoAberta === "certificado"} onToggle={() => alternarSecao("certificado")}>
              {cadastroIniciado ? (
                <>
                  <p className="flex items-start gap-2 text-xs text-admin-muted-foreground">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-admin-warning-foreground" />
                    Disponível quando o emissor fiscal estiver conectado. Por enquanto, nada enviado aqui é salvo.
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="certificado">Arquivo (.pfx ou .p12)</Label>
                      <input id="certificado" type="file" accept=".pfx,.p12" disabled className={cn(fieldClass, "mt-2 cursor-not-allowed opacity-60")} />
                    </div>
                    <div>
                      <Label htmlFor="senha_certificado">Senha do certificado</Label>
                      <Input id="senha_certificado" className="mt-2" type="password" autoComplete="off" disabled placeholder="Indisponível por enquanto" />
                    </div>
                  </div>
                  <Button className="h-11" disabled>
                    Salvar certificado
                  </Button>
                </>
              ) : (
                <p className="text-sm text-admin-muted-foreground">Salve a seção &ldquo;Dados da empresa&rdquo; primeiro.</p>
              )}
            </SecaoConta>
          </div>
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setModalConta(false)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editando} onOpenChange={(v) => !v && setEditando(null)}>
        {editando && rascunho && (
          <DialogContent className="max-w-md">
            <DialogHeader className="text-left">
              <DialogTitle>{editando.nome}</DialogTitle>
              <DialogDescription>Dados fiscais do produto. Confirme com o seu contador.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="p-ncm">NCM</Label>
                <Input id="p-ncm" className="mt-2" inputMode="numeric" placeholder="8 dígitos" value={rascunho.ncm ?? ""} onChange={(e) => setRascunho({ ...rascunho, ncm: e.target.value })} />
                {ncmErro && <p className="mt-1.5 text-xs font-semibold text-admin-destructive">O NCM tem 8 dígitos.</p>}
              </div>
              <div>
                <Label htmlFor="p-cfop">CFOP</Label>
                <Input id="p-cfop" className="mt-2" inputMode="numeric" placeholder="4 dígitos" value={rascunho.cfop ?? ""} onChange={(e) => setRascunho({ ...rascunho, cfop: e.target.value })} />
                {cfopErro && <p className="mt-1.5 text-xs font-semibold text-admin-destructive">O CFOP tem 4 dígitos.</p>}
              </div>
              <div>
                <Label htmlFor="p-un">Unidade comercial</Label>
                <Input id="p-un" className="mt-2" placeholder="Ex.: UN" value={rascunho.unidade_comercial ?? ""} onChange={(e) => setRascunho({ ...rascunho, unidade_comercial: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="p-origem">Origem da mercadoria</Label>
                <Input id="p-origem" className="mt-2" placeholder="Código, de 0 a 8" value={rascunho.origem_mercadoria ?? ""} onChange={(e) => setRascunho({ ...rascunho, origem_mercadoria: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="p-cst">CST / CSOSN</Label>
                <Input id="p-cst" className="mt-2" placeholder="Conforme o regime da empresa" value={rascunho.cst_csosn ?? ""} onChange={(e) => setRascunho({ ...rascunho, cst_csosn: e.target.value })} />
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" className="h-11" onClick={() => setEditando(null)}>
                Cancelar
              </Button>
              <Button className="h-11" onClick={salvarProduto} disabled={salvandoProduto || ncmErro || cfopErro}>
                {salvandoProduto ? "Salvando..." : "Salvar"}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </AppShell>
  );
}

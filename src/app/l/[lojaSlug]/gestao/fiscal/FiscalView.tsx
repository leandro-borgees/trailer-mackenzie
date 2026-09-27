"use client";

// Fiscal, fase 1: cadastro da empresa, dados fiscais dos produtos e fila de
// pedidos que poderão receber nota. A EMISSÃO ainda não existe (depende de
// conta no provedor fiscal e certificado digital) — nenhum valor tributário
// é preenchido por nós: NCM, CFOP e CST/CSOSN vêm do lojista/contador.
import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, Pencil } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { EmptyState, PageHeader, Panel, PanelHeader, Segmented, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { useToast } from "@/components/ui/toast/toast-context";
import { cn } from "@/lib/cn";
import { cnpjValido, soDigitos } from "@/lib/documento";
import { formatDataHora, formatMoney } from "@/lib/format";
import { salvarLojaFiscalSupabase, salvarProdutoFiscalSupabase } from "@/lib/data/fiscal-client";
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
};

const produtoCompleto = (p: ProdutoFiscal) => !!(p.ncm && p.cfop && p.unidade_comercial && p.origem_mercadoria && p.cst_csosn);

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
  const [tab, setTab] = useState("Empresa");
  const [fiscal, setFiscal] = useState<LojaFiscal>(fiscalInicial ?? vazia);
  const [salvandoEmpresa, setSalvandoEmpresa] = useState(false);
  const [produtos, setProdutos] = useState(produtosIniciais);
  const [editando, setEditando] = useState<ProdutoFiscal | null>(null);
  const [rascunho, setRascunho] = useState<ProdutoFiscal | null>(null);
  const [salvandoProduto, setSalvandoProduto] = useState(false);

  const set = <K extends keyof LojaFiscal>(campo: K, valor: LojaFiscal[K]) => setFiscal((f) => ({ ...f, [campo]: valor }));
  const texto = (campo: keyof LojaFiscal) => (fiscal[campo] as string | null) ?? "";

  const cnpjDigitado = soDigitos(texto("cnpj"));
  const cnpjErro = cnpjDigitado.length > 0 && !cnpjValido(cnpjDigitado);
  const empresaCompleta = !!(
    cnpjValido(cnpjDigitado) && fiscal.razao_social && fiscal.inscricao_estadual && fiscal.regime_tributario && fiscal.cep && fiscal.logradouro && fiscal.numero && fiscal.bairro && fiscal.municipio && fiscal.uf
  );
  const produtosCompletos = produtos.filter(produtoCompleto).length;

  async function salvarEmpresa() {
    if (cnpjErro) {
      mostrarToast("O CNPJ informado não é válido.", "erro");
      return;
    }
    setSalvandoEmpresa(true);
    try {
      await salvarLojaFiscalSupabase(lojaId, fiscal);
      mostrarToast("Dados fiscais salvos");
    } catch (e) {
      console.error(e);
      mostrarToast("Não deu pra salvar os dados fiscais. Tente de novo.", "erro");
    } finally {
      setSalvandoEmpresa(false);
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

  const checklist = useMemo(
    () => [
      { ok: empresaCompleta, texto: "Dados da empresa completos" },
      { ok: produtos.length > 0 && produtosCompletos === produtos.length, texto: `Dados fiscais dos produtos (${produtosCompletos} de ${produtos.length})` },
      { ok: false, texto: "Conexão com o emissor de notas e certificado digital" },
    ],
    [empresaCompleta, produtos.length, produtosCompletos],
  );

  const rot = (id: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} className="mt-2" {...props} />
    </div>
  );

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader title="Fiscal" description="Cadastro fiscal para emissão de nota fiscal." />

        <Panel className="p-5">
          <p className="mb-3 text-sm font-extrabold">Antes de emitir a primeira nota</p>
          <ul className="space-y-2 text-sm">
            {checklist.map((c) => (
              <li key={c.texto} className="flex items-center gap-2">
                {c.ok ? <CheckCircle2 className="size-4 text-admin-success" /> : <AlertTriangle className="size-4 text-admin-warning-foreground" />}
                <span className={c.ok ? "" : "text-admin-muted-foreground"}>{c.texto}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-admin-muted-foreground">
            A emissão ainda não está disponível. Confirme NCM, CFOP e CST/CSOSN com o seu contador: o sistema não preenche nem sugere valores tributários.
          </p>
        </Panel>

        <Segmented items={["Empresa", "Produtos", "Notas"]} value={tab} onChange={setTab} />

        {tab === "Empresa" && (
          <Panel>
            <PanelHeader title="Dados da empresa" description="Como constam no cadastro do CNPJ" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {rot("razao", "Razão social", { value: texto("razao_social"), onChange: (e) => set("razao_social", e.target.value) })}
              {rot("fantasia", "Nome fantasia", { value: texto("nome_fantasia"), onChange: (e) => set("nome_fantasia", e.target.value) })}
              <div>
                <Label htmlFor="cnpj">CNPJ</Label>
                <Input id="cnpj" className="mt-2" inputMode="numeric" placeholder="Somente números" value={texto("cnpj")} onChange={(e) => set("cnpj", e.target.value)} />
                {cnpjErro && <p className="mt-1.5 text-xs font-semibold text-admin-destructive">CNPJ inválido.</p>}
              </div>
              {rot("ie", "Inscrição estadual", { value: texto("inscricao_estadual"), onChange: (e) => set("inscricao_estadual", e.target.value) })}
              <div className="sm:col-span-2">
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
            <div className="border-t border-admin-border p-5">
              <Button className="h-11" onClick={salvarEmpresa} disabled={salvandoEmpresa}>
                {salvandoEmpresa ? "Salvando..." : "Salvar dados da empresa"}
              </Button>
            </div>
          </Panel>
        )}

        {tab === "Produtos" && (
          <Panel>
            <PanelHeader title="Dados fiscais dos produtos" description="Informados por você ou pelo seu contador. Nada vem preenchido." />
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

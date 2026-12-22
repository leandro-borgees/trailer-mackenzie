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
import { AlertTriangle, Building2, Check, ChevronDown, FileCheck2, Landmark, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { EmptyState, FUNDO_SITUACAO, PageHeader, Panel, PanelHeader, StatusBadge, type Situacao } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { useToast } from "@/components/ui/toast/toast-context";
import { cn } from "@/lib/cn";
import { cnpjValido, soDigitos } from "@/lib/documento";
import { formatDataHora, formatMoney } from "@/lib/format";
import { salvarLojaFiscalSupabase, salvarTiposNotaSupabase } from "@/lib/data/fiscal-client";
import type { LojaFiscal, RegimeTributario } from "@/lib/data/fiscal";
import type { PedidoAdmin } from "@/lib/types";

const fieldClass =
  "min-h-11 w-full rounded-md border border-admin-input bg-admin-card px-3 py-2 text-sm text-admin-foreground placeholder:text-admin-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring";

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

function Selo({ situacao, children }: { situacao: Situacao; children: ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-[5px] px-2.5 py-1 text-xs font-bold", FUNDO_SITUACAO[situacao])}>{children}</span>;
}

/** Linha "rótulo à esquerda, valor à direita". */
function Linha({ rotulo, detalhe, children }: { rotulo: string; detalhe?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
      <div className="min-w-0">
        <p className="text-sm font-bold">{rotulo}</p>
        {detalhe && <p className="mt-0.5 text-xs text-admin-muted-foreground">{detalhe}</p>}
      </div>
      <div className="min-w-0 break-words text-right text-sm tabular-nums">{children}</div>
    </div>
  );
}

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
        <span className="grid size-9 shrink-0 place-items-center rounded-md bg-admin-muted text-admin-foreground">{icon}</span>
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
  pedidos,
}: {
  lojaId: string;
  nomeLoja: string;
  fiscalInicial: LojaFiscal | null;
  pedidos: PedidoAdmin[];
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const { mostrarToast } = useToast();
  const [fiscal, setFiscal] = useState<LojaFiscal>(fiscalInicial ?? vazia);
  // o que está gravado: os resumos da página leem daqui, não do que se digita no modal
  const [salvo, setSalvo] = useState<LojaFiscal>(fiscalInicial ?? vazia);
  const [modalConta, setModalConta] = useState(false);
  const [secaoAberta, setSecaoAberta] = useState("cadastro");
  const [salvandoEmpresa, setSalvandoEmpresa] = useState(false);
  const [salvandoTipos, setSalvandoTipos] = useState(false);

  const alternarSecao = (secao: string) => setSecaoAberta((atual) => (atual === secao ? "" : secao));

  const set = <K extends keyof LojaFiscal>(campo: K, valor: LojaFiscal[K]) => setFiscal((f) => ({ ...f, [campo]: valor }));
  const texto = (campo: keyof LojaFiscal) => (fiscal[campo] as string | null) ?? "";

  const cnpjDigitado = soDigitos(texto("cnpj"));
  const cnpjErro = cnpjDigitado.length > 0 && !cnpjValido(cnpjDigitado);
  const cnpjSalvo = soDigitos(salvo.cnpj ?? "");
  const faltando = [
    !salvo.razao_social && "razão social",
    !cnpjValido(cnpjSalvo) && "CNPJ",
    !salvo.inscricao_estadual && "inscrição estadual",
    !salvo.regime_tributario && "regime tributário",
    !(salvo.cep && salvo.logradouro && salvo.numero && salvo.bairro && salvo.municipio && salvo.uf) && "endereço",
  ].filter(Boolean) as string[];
  const empresaCompleta = faltando.length === 0;
  // libera regime/tipos de nota só depois de salvar o cadastro de verdade
  const [cadastroSalvo, setCadastroSalvo] = useState(!!fiscalInicial?.razao_social);
  const cadastroIniciado = cadastroSalvo;

  // Preenche rua/bairro/cidade pelo CEP (ViaCEP, só o CEP é enviado).
  async function buscarCep() {
    const cep = soDigitos(texto("cep"));
    if (cep.length !== 8) return;
    try {
      const j = await (await fetch(`https://viacep.com.br/ws/${cep}/json/`)).json();
      if (j.erro) return;
      setFiscal((f) => ({
        ...f,
        logradouro: f.logradouro || j.logradouro || null,
        bairro: f.bairro || j.bairro || null,
        municipio: j.localidade || f.municipio,
        uf: j.uf || f.uf,
      }));
    } catch {
      // sem internet/serviço fora: preenche na mão
    }
  }

  async function salvarEmpresa() {
    if (cnpjErro) {
      mostrarToast("O CNPJ informado não é válido.", "erro");
      return;
    }
    setSalvandoEmpresa(true);
    try {
      await salvarLojaFiscalSupabase(lojaId, fiscal);
      setCadastroSalvo(!!fiscal.razao_social);
      setSalvo(fiscal);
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
      setSalvo((s) => ({ ...s, habilita_nfe: fiscal.habilita_nfe, habilita_nfce: fiscal.habilita_nfce, habilita_nfse: fiscal.habilita_nfse }));
      mostrarToast("Tipos de nota salvos");
    } catch (e) {
      console.error(e);
      mostrarToast("Não deu pra salvar. Tente de novo.", "erro");
    } finally {
      setSalvandoTipos(false);
    }
  }

  const abrir = (secao: string) => {
    setSecaoAberta(secao);
    setModalConta(true);
  };

  const rot = (id: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} className="mt-2 h-11" {...props} />
    </div>
  );

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader title="Fiscal" description="A emissão de notas ainda não está disponível. Por enquanto, dá para deixar o cadastro pronto." />

        <Panel>
          <PanelHeader title="Conexão fiscal" />
          <div className="divide-y divide-admin-border px-4">
            <Linha rotulo="Provedor de emissão">
              <Selo situacao="preparo">Não configurado</Selo>
            </Linha>
            <Linha rotulo="Certificado digital">
              <Selo situacao="concluido">Indisponível</Selo>
            </Linha>
            <Linha rotulo="Ambiente" detalhe={salvo.ambiente === "producao" ? "valor fiscal real" : "sem valor fiscal"}>
              {salvo.ambiente === "producao" ? "Produção" : "Teste"}
            </Linha>
            <Linha rotulo="Cadastro" detalhe={empresaCompleta ? "Pronto para conectar o emissor." : `Falta: ${faltando.join(", ")}.`}>
              <Selo situacao={empresaCompleta ? "pronto" : "preparo"}>{empresaCompleta ? "Completo" : "Incompleto"}</Selo>
            </Linha>
          </div>
          <div className="border-t border-admin-border p-4">
            <Button className="h-11 w-full sm:w-auto" onClick={() => setModalConta(true)}>
              Dados da empresa
            </Button>
          </div>
        </Panel>

        {!cadastroIniciado && (
          <Panel className="p-4">
            <p className="font-extrabold text-admin-foreground">Preencha os dados da empresa primeiro</p>
            <p className="mt-1 text-sm text-admin-muted-foreground">
              Abra &quot;Dados da empresa&quot;: razão social, CNPJ e endereço vêm antes. Depois volte à mesma janela pra escolher o
              regime tributário e os tipos de nota.
            </p>
          </Panel>
        )}

        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Panel>
            <PanelHeader title="Dados fiscais" />
            <div className="divide-y divide-admin-border px-4">
              <Linha rotulo="CNPJ">{cnpjSalvo ? cnpjSalvo.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : "Não informado"}</Linha>
              <Linha rotulo="Razão social">{salvo.razao_social || "Não informada"}</Linha>
              <Linha rotulo="Inscrição estadual">{salvo.inscricao_estadual || "Não informada"}</Linha>
              <Linha rotulo="Regime tributário">{salvo.regime_tributario ? regimeLabel[salvo.regime_tributario] : "Não informado"}</Linha>
            </div>
            <div className="border-t border-admin-border p-4">
              <Button variant="outline" className="h-11 w-full sm:w-auto" onClick={() => abrir("cadastro")}>
                Editar dados
              </Button>
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Documentos fiscais" />
            <div className="divide-y divide-admin-border px-4">
              {(
                [
                  ["NF-e", salvo.habilita_nfe],
                  ["NFC-e", salvo.habilita_nfce],
                  ["NFS-e", salvo.habilita_nfse],
                ] as const
              ).map(([nome, ligado]) => (
                <Linha key={nome} rotulo={nome}>
                  <Selo situacao={ligado ? "entrega" : "concluido"}>{ligado ? "Selecionada" : "Não selecionada"}</Selo>
                </Linha>
              ))}
            </div>
            <div className="space-y-2 border-t border-admin-border p-4">
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" className="h-11 max-sm:w-full" onClick={() => abrir("tipo_nota")}>
                  Escolher tipos
                </Button>
                <Button variant="outline" className="h-11 max-sm:w-full" disabled>
                  Emitir nota
                </Button>
              </div>
              <p className="text-xs text-admin-muted-foreground">A emissão de notas será liberada quando o emissor fiscal e o certificado digital estiverem conectados.</p>
            </div>
          </Panel>
        </div>

        <Panel>
          <PanelHeader title="Pedidos" description="Pedidos pagos que poderão receber nota fiscal" />
          {pedidos.length === 0 ? (
            <EmptyState illustration="receipt" title="Nenhum pedido pago" description="Os pedidos aprovados aparecem aqui." />
          ) : (
            <>
            <ul className="divide-y divide-admin-border md:hidden">
              {pedidos.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-bold">{formatMoney(p.valor_total)} · {p.cliente_nome}</p>
                    <p className="text-xs text-admin-muted-foreground">#{p.id.slice(0, 8)} · {formatDataHora(p.criado_em)}</p>
                  </div>
                  <StatusBadge status="Não emitida" />
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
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
                      <TableCell className="whitespace-nowrap text-admin-muted-foreground">{formatDataHora(p.criado_em)}</TableCell>
                      <TableCell>{p.cliente_nome}</TableCell>
                      <TableCell className="whitespace-nowrap font-semibold">{formatMoney(p.valor_total)}</TableCell>
                      <TableCell className="pr-5">
                        <StatusBadge status="Não emitida" />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            </>
          )}
        </Panel>
      </div>

      {/* Modal "Conta": dados da empresa, regime, tipos de nota e certificado — mesmo padrão do DepoX, em acordeão. */}
      <Dialog open={modalConta} onOpenChange={setModalConta}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          <DialogHeader className="text-left">
            <DialogTitle>Dados da empresa</DialogTitle>
            <DialogDescription>Dados da empresa, regime tributário, tipos de nota e certificado.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <SecaoConta
              icon={<Building2 className="size-4.5" />}
              titulo="Identificação e endereço"
              descricao="Como constam no CNPJ"
              aberto={secaoAberta === "cadastro"}
              onToggle={() => alternarSecao("cadastro")}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                {rot("razao", "Razão social", { value: texto("razao_social"), onChange: (e) => set("razao_social", e.target.value) })}
                {rot("fantasia", "Nome fantasia", { value: texto("nome_fantasia"), onChange: (e) => set("nome_fantasia", e.target.value) })}
                <div>
                  <Label htmlFor="cnpj">CNPJ</Label>
                  <Input id="cnpj" className="mt-2 h-11" inputMode="numeric" placeholder="Somente números" value={texto("cnpj")} onChange={(e) => set("cnpj", e.target.value)} />
                  {cnpjErro && <p className="mt-1.5 text-xs font-semibold text-admin-destructive">CNPJ inválido.</p>}
                </div>
                {rot("ie", "Inscrição estadual", { value: texto("inscricao_estadual"), onChange: (e) => set("inscricao_estadual", e.target.value) })}
                {rot("cep", "CEP", { inputMode: "numeric", value: texto("cep"), onChange: (e) => set("cep", e.target.value), onBlur: buscarCep })}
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
                <p className="text-sm text-admin-muted-foreground">Salve a seção &ldquo;Identificação e endereço&rdquo; primeiro.</p>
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
                          "flex cursor-pointer items-start gap-3 rounded-md border p-4 transition-colors focus-within:ring-2 focus-within:ring-admin-ring",
                          fiscal[op.campo] ? "border-admin-primary bg-admin-primary-soft/40" : "border-admin-border hover:bg-admin-muted/50",
                        )}
                      >
                        <input type="checkbox" className="sr-only" checked={fiscal[op.campo]} onChange={(e) => set(op.campo, e.target.checked)} />
                        <span
                          aria-hidden
                          className={cn("grid size-5 shrink-0 place-items-center rounded border", fiscal[op.campo] ? "border-acao bg-acao text-white" : "border-campo")}
                        >
                          {fiscal[op.campo] && <Check className="size-3.5" />}
                        </span>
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
                <p className="text-sm text-admin-muted-foreground">Salve a seção &ldquo;Identificação e endereço&rdquo; primeiro.</p>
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
                      <Input id="senha_certificado" className="mt-2 h-11" type="password" autoComplete="off" disabled placeholder="Indisponível por enquanto" />
                    </div>
                  </div>
                  <Button className="h-11" disabled>
                    Salvar certificado
                  </Button>
                </>
              ) : (
                <p className="text-sm text-admin-muted-foreground">Salve a seção &ldquo;Identificação e endereço&rdquo; primeiro.</p>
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
    </AppShell>
  );
}

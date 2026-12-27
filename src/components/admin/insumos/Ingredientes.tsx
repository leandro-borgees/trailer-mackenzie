"use client";

// Aba "Ingredientes" de Gestão > Estoque: lista, cadastro e detalhe (dados, movimentações, produtos afetados).
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ChevronRight, Info, Plus } from "lucide-react";
import { Abas, COR_SITUACAO, EmptyState, FUNDO_SITUACAO, Panel, SearchBox } from "@/components/admin/mesaviva/shared";
import { NomeCanal } from "@/components/admin/mesaviva/origem-badge";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Input } from "@/components/ui/shadcn/input";
import { useToast } from "@/components/ui/toast/toast-context";
import { listarMovimentosIngrediente, movimentarIngrediente, removerIngrediente, resolverCancelamentoInsumos, salvarIngrediente, type MovimentoIngrediente } from "@/lib/data/insumos-actions";
import { capacidade, disponivel, estoqueBaixo, formatarQtd, lerNumero, linhasDoTamanho, simbolo, UNIDADES, type Ingrediente, type Unidade } from "@/lib/insumos/calculo";
import type { DadosInsumos, ProdutoFicha } from "@/lib/insumos/tipos";
import { cn } from "@/lib/cn";
import { CARTAO_MOVEL, LINHA_CABECA, PAINEL_LISTA } from "@/components/admin/estoque/tabela";

const campoSelect = "h-11 w-full rounded-md border border-admin-input bg-admin-card px-3 text-sm text-admin-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring";
const rotuloCampo = "mb-1.5 block text-xs font-bold text-admin-muted-foreground";
const fmtData = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const ROTULO_MOV: Record<string, string> = { inicial: "Contagem inicial", entrada: "Entrada", perda: "Perda", ajuste: "Conferência", venda: "Venda", retorno: "Retorno", perda_cancelamento: "Perda por cancelamento", regularizacao: "Regularização" };
const TODAS: Unidade[] = ["kg", "g", "L", "ml", "un"];

function Selo({ i }: { i: Ingrediente }) {
  const d = disponivel(i);
  const [texto, cor] = d < 0 ? ["Saldo negativo", FUNDO_SITUACAO.erro] : d === 0 ? ["Sem estoque", FUNDO_SITUACAO.erro] : estoqueBaixo(i) ? ["Estoque baixo", FUNDO_SITUACAO.pendente] : ["Em estoque", FUNDO_SITUACAO.pronto];
  return <span className={cn("inline-flex items-center rounded-[5px] px-2.5 py-1 text-xs font-bold", cor)}>{texto}</span>;
}

/** R$ por kg/L/un para exibir e editar; o banco guarda por unidade base. */
const unidadeDeCusto = (i: Ingrediente): { unidade: Unidade; fator: number } => (i.base === "g" ? { unidade: "kg", fator: 1000 } : i.base === "ml" ? { unidade: "L", fator: 1000 } : { unidade: "un", fator: 1 });
const paraCampo = (n: number) => String(Math.round(n * 1e6) / 1e6).replace(".", ",");

function FormIngrediente({ lojaId, ingrediente, onSalvo, demo }: { lojaId: string; ingrediente: Ingrediente | null; onSalvo: () => void; demo: boolean }) {
  const router = useRouter();
  const { mostrarToast } = useToast();
  const custoEm = ingrediente ? unidadeDeCusto(ingrediente) : null;
  const [nome, setNome] = useState(ingrediente?.nome ?? "");
  const [unidade, setUnidade] = useState<Unidade>(custoEm?.unidade ?? "kg");
  const [contagem, setContagem] = useState("");
  const [minimo, setMinimo] = useState(ingrediente?.minimo != null ? paraCampo(ingrediente.minimo / custoEm!.fator) : "");
  const [custo, setCusto] = useState(ingrediente?.custo != null ? paraCampo(ingrediente.custo * custoEm!.fator) : "");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);

  async function executar(operacao: () => Promise<void>, sucesso: string) {
    if (demo) return setErro("Modo demonstração: nada é salvo.");
    setSalvando(true);
    setErro(null);
    try {
      await operacao();
      mostrarToast(sucesso);
      router.refresh();
      onSalvo();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu pra salvar. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  function salvar(e: FormEvent) {
    e.preventDefault();
    if (salvando) return;
    if (!nome.trim()) return setErro("Informe o nome do ingrediente.");
    const c = ingrediente ? null : lerNumero(contagem);
    if (!ingrediente && c === null) return setErro("Informe quanto você tem agora (pode ser zero).");
    const min = lerNumero(minimo);
    const cus = lerNumero(custo);
    if ((minimo.trim() && min === null) || (custo.trim() && cus === null)) return setErro("Mínimo e custo precisam ser números.");
    void executar(() => salvarIngrediente(lojaId, ingrediente?.id ?? null, nome.trim(), unidade, c, min, cus), ingrediente ? "Ingrediente atualizado" : "Ingrediente cadastrado");
  }

  const opcoes = ingrediente ? UNIDADES[ingrediente.base] : TODAS;
  return (
    <form onSubmit={salvar} className="space-y-4">
      <div>
        <label htmlFor="insumo-nome" className={rotuloCampo}>Nome</label>
        <Input id="insumo-nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} placeholder="Ex: Cheddar" className="h-11" />
      </div>
      <div className={cn("grid gap-4", !ingrediente && "grid-cols-[1fr_7rem]")}>
        {!ingrediente && (
          <div>
            <label htmlFor="insumo-contagem" className={rotuloCampo}>Quanto você tem agora?</label>
            <Input id="insumo-contagem" inputMode="decimal" value={contagem} onChange={(e) => setContagem(e.target.value)} placeholder="Ex: 1" className="h-11" />
          </div>
        )}
        <div>
          <label htmlFor="insumo-unidade" className={rotuloCampo}>Unidade</label>
          <select id="insumo-unidade" value={unidade} onChange={(e) => setUnidade(e.target.value as Unidade)} className={campoSelect}>
            {opcoes.map((u) => (
              <option key={u} value={u}>{simbolo(u)}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="insumo-minimo" className={rotuloCampo}>Estoque mínimo, em {simbolo(unidade)} (opcional)</label>
        <Input id="insumo-minimo" inputMode="decimal" value={minimo} onChange={(e) => setMinimo(e.target.value)} className="h-11" />
      </div>
      <div>
        <label htmlFor="insumo-custo" className={rotuloCampo}>Custo de referência: R$ por {simbolo(unidade)} (opcional)</label>
        <Input id="insumo-custo" inputMode="decimal" value={custo} onChange={(e) => setCusto(e.target.value)} placeholder="Ex: 32,90" className="h-11" />
      </div>
      {erro && <p role="alert" className="text-sm font-medium text-admin-destructive">{erro}</p>}
      <Button type="submit" disabled={salvando} className="h-11 w-full">
        {salvando ? "Salvando..." : ingrediente ? "Salvar dados" : "Cadastrar ingrediente"}
      </Button>
      {ingrediente && (
        <Button type="button" variant="ghost" disabled={salvando} className="h-11 w-full text-admin-muted-foreground" onClick={() => (confirmando ? void executar(() => removerIngrediente(ingrediente.id), "Ingrediente removido") : setConfirmando(true))}>
          {confirmando ? "Confirmar remoção" : "Remover ingrediente"}
        </Button>
      )}
    </form>
  );
}

type Acao = "entrada" | "ajuste" | "perda";
const acoes: Record<Acao, { botao: string; campo: string; confirmar: string }> = {
  entrada: { botao: "Registrar entrada", campo: "Quanto entrou", confirmar: "Confirmar entrada" },
  ajuste: { botao: "Conferir saldo", campo: "Quanto você contou no total", confirmar: "Salvar contagem" },
  perda: { botao: "Registrar perda", campo: "Quanto se perdeu", confirmar: "Confirmar perda" },
};

function FormMovimento({ i, acao, onFim, demo }: { i: Ingrediente; acao: Acao; onFim: () => void; demo: boolean }) {
  const router = useRouter();
  const { mostrarToast } = useToast();
  const [quantidade, setQuantidade] = useState("");
  const [unidade, setUnidade] = useState<Unidade>(i.base);
  const [emPacotes, setEmPacotes] = useState(false);
  const [pacotes, setPacotes] = useState("");
  const [motivo, setMotivo] = useState("");
  const [chave] = useState(() => crypto.randomUUID());
  // o saldo que estava na tela ao abrir a contagem: se mudar até salvar, o banco recusa
  const [saldoVisto] = useState(i.saldo);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (salvando) return;
    if (demo) return setErro("Modo demonstração: nada é salvo.");
    const q = lerNumero(quantidade);
    if (q === null || (q === 0 && acao !== "ajuste")) return setErro("Informe a quantidade.");
    const n = emPacotes ? lerNumero(pacotes) : null;
    if (emPacotes && (n === null || !Number.isInteger(n) || n < 1)) return setErro("Informe quantas embalagens entraram.");
    setSalvando(true);
    setErro(null);
    try {
      await movimentarIngrediente(i.id, acao, q, unidade, n, motivo, chave, acao === "ajuste" ? saldoVisto : null);
      mostrarToast("Movimentação registrada");
      router.refresh();
      onFim();
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não deu pra salvar. Tente de novo.");
      router.refresh();
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form onSubmit={salvar} className="space-y-4 rounded-lg bg-admin-muted p-4">
      {acao === "entrada" && (
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold text-admin-foreground">
          <input type="checkbox" checked={emPacotes} onChange={(e) => setEmPacotes(e.target.checked)} className="size-5 accent-[var(--admin-primary)]" />
          Veio em embalagens
        </label>
      )}
      {emPacotes && (
        <div>
          <label htmlFor="mov-pacotes" className={rotuloCampo}>Quantas embalagens</label>
          <Input id="mov-pacotes" inputMode="numeric" value={pacotes} onChange={(e) => setPacotes(e.target.value)} placeholder="Ex: 4" className="h-11 bg-admin-card" />
        </div>
      )}
      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <div>
          <label htmlFor="mov-quantidade" className={rotuloCampo}>{emPacotes ? "Quanto vem em cada embalagem" : acoes[acao].campo}</label>
          <Input id="mov-quantidade" inputMode="decimal" autoFocus value={quantidade} onChange={(e) => setQuantidade(e.target.value)} className="h-11 bg-admin-card" />
        </div>
        <div>
          <label htmlFor="mov-unidade" className={rotuloCampo}>Unidade</label>
          <select id="mov-unidade" value={unidade} onChange={(e) => setUnidade(e.target.value as Unidade)} className={campoSelect}>
            {UNIDADES[i.base].map((u) => (
              <option key={u} value={u}>{simbolo(u)}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="mov-motivo" className={rotuloCampo}>Motivo (opcional)</label>
        <Input id="mov-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} className="h-11 bg-admin-card" />
      </div>
      {erro && <p role="alert" className="text-sm font-medium text-admin-destructive">{erro}</p>}
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-11" onClick={onFim}>Cancelar</Button>
        <Button type="submit" disabled={salvando} className="h-11 flex-1">{salvando ? "Salvando..." : acoes[acao].confirmar}</Button>
      </div>
    </form>
  );
}

function Movimentacoes({ i, demo }: { i: Ingrediente; demo: boolean }) {
  const [movs, setMovs] = useState<MovimentoIngrediente[] | null>(demo ? [] : null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    if (demo) return;
    let vivo = true;
    listarMovimentosIngrediente(i.id).then((m) => vivo && setMovs(m)).catch(() => vivo && setErro(true));
    return () => {
      vivo = false;
    };
  }, [i.id, i.saldo, demo]);

  if (erro) return <p className="text-sm text-admin-destructive">Não deu pra carregar as movimentações. Feche e abra de novo.</p>;
  if (!movs) return <p className="text-sm text-admin-muted-foreground">Carregando...</p>;
  if (movs.length === 0) return <p className="text-sm text-admin-muted-foreground">Nenhuma movimentação.</p>;
  return (
    <ul className="divide-y divide-admin-border">
      {movs.map((m) => (
        <li key={m.id} className="flex items-start gap-3 py-3 text-sm">
          <span className="min-w-0 flex-1">
            <span className="block font-bold text-admin-foreground">{ROTULO_MOV[m.tipo] ?? m.tipo}</span>
            <span className="mt-0.5 block text-xs text-admin-muted-foreground">
              {fmtData.format(new Date(m.criadoEm))} · {m.motivo} · {m.pedidoId ? `pedido #${m.codigo ?? m.pedidoId.slice(0, 8)}` : m.porUsuario ? "pelo painel" : "automático"}
            </span>
          </span>
          <span className="flex-none text-right tabular-nums">
            <span className={cn("block font-extrabold", m.delta < 0 ? "text-sit-erro" : "text-sit-pronto")}>
              {m.delta > 0 ? "+" : ""}{formatarQtd(m.delta, i.base)}
            </span>
            <span className="block text-xs text-admin-muted-foreground">saldo {formatarQtd(m.saldoDepois, i.base)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

interface Afetado {
  chave: string;
  titulo: string;
  consumo: string;
  capacidade: string;
  nota: string | null;
  esgotado: boolean;
}

function afetadosPor(i: Ingrediente, produtos: ProdutoFicha[], porId: Map<string, Ingrediente>): Afetado[] {
  const lista: Afetado[] = [];
  for (const p of produtos) {
    const estado = p.modo !== "ficha" ? "Ficha desligada: não consome nem bloqueia vendas" : p.pausado ? "Pausado por você no cardápio" : null;
    const partes: { id: string | null; nome: string }[] = p.tamanhos.length > 0 ? p.tamanhos : [{ id: null, nome: "" }];
    for (const t of partes) {
      const linhas = linhasDoTamanho(p.linhas, t.id);
      const minha = linhas.filter((l) => l.ingredienteId === i.id);
      if (minha.length === 0) continue;
      const q = minha.reduce((s, l) => s + l.quantidade, 0);
      const so = capacidade(minha, porId)!;
      const total = capacidade(linhas, porId)!;
      const limite = total.limitante !== i.id && total.unidades < so.unidades ? `Na ficha completa: até ${total.unidades}, por causa de ${porId.get(total.limitante)?.nome}` : null;
      lista.push({
        chave: `${p.id}|${t.id}`,
        titulo: t.id ? `${p.nome} (${t.nome})` : p.nome,
        consumo: `${formatarQtd(q, i.base)} por unidade`,
        capacidade: `Até ${so.unidades}`,
        nota: [estado, limite].filter(Boolean).join(" · ") || null,
        esgotado: so.unidades === 0 && p.modo === "ficha",
      });
    }
    for (const l of p.linhas) {
      if (!l.opcaoId || l.ingredienteId !== i.id) continue;
      const so = capacidade([l], porId)!;
      lista.push({
        chave: `${p.id}|o|${l.opcaoId}`,
        titulo: `Adicional ${p.opcoes.find((o) => o.id === l.opcaoId)?.nome ?? ""} em ${p.nome}`,
        consumo: `${formatarQtd(l.quantidade, i.base)} por adicional`,
        capacidade: `Até ${so.unidades}`,
        nota: estado,
        esgotado: so.unidades === 0 && p.modo === "ficha",
      });
    }
  }
  return lista;
}

type AbaDetalhe = "saldo" | "movimentacoes" | "afetados" | "dados";

function Detalhe({ i, dados, porId }: { i: Ingrediente; dados: DadosInsumos; porId: Map<string, Ingrediente> }) {
  const [aba, setAba] = useState<AbaDetalhe>("saldo");
  const [acao, setAcao] = useState<Acao | null>(null);
  const demo = !!dados.demonstracao;
  const afetados = afetadosPor(i, dados.produtos, porId);
  return (
    <div className="min-w-0 space-y-4">
      <div className="[&>[role=tablist]]:overflow-y-hidden [&>[role=tablist]]:[scrollbar-width:none]">
      <Abas
        itens={[{ valor: "saldo", rotulo: "Saldo" }, { valor: "movimentacoes", rotulo: "Movimentações" }, { valor: "afetados", rotulo: "Produtos afetados" }, { valor: "dados", rotulo: "Dados" }]}
        valor={aba}
        onChange={(v) => setAba(v as AbaDetalhe)}
      />
      </div>

      {aba === "dados" && <FormIngrediente key={i.id} lojaId={dados.lojaId} ingrediente={i} onSalvo={() => {}} demo={demo} />}
      {aba === "movimentacoes" && <Movimentacoes i={i} demo={demo} />}
      {aba === "saldo" && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-admin-border p-3">
              <p className="text-xs font-bold text-admin-muted-foreground">Saldo disponível</p>
              <p className={cn("mt-1 text-2xl font-extrabold tabular-nums", disponivel(i) <= 0 ? COR_SITUACAO.erro : estoqueBaixo(i) ? COR_SITUACAO.pendente : "text-admin-foreground")}>{formatarQtd(disponivel(i), i.base)}</p>
              {i.reservado > 0 && <p className="mt-1 text-xs text-admin-muted-foreground">{formatarQtd(i.saldo, i.base)} em estoque, {formatarQtd(i.reservado, i.base)} reservados</p>}
            </div>
            <div className="rounded-lg border border-admin-border p-3">
              <p className="text-xs font-bold text-admin-muted-foreground">Estoque mínimo</p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums text-admin-foreground">{i.minimo === null ? "—" : formatarQtd(i.minimo, i.base)}</p>
              <div className="mt-1"><Selo i={i} /></div>
            </div>
          </div>
          {i.saldo < 0 && (
            <p className="flex gap-2 rounded-lg bg-admin-destructive-soft p-3 text-xs text-admin-destructive">
              <AlertTriangle className="size-4 flex-none" /> O saldo ficou negativo, em geral por venda de marketplace já confirmada. Confira o que você tem e faça uma conferência de saldo.
            </p>
          )}
        </>
      )}
      {aba === "afetados" && (
        <>
          {afetados.length === 0 ? (
            <p className="text-sm text-admin-muted-foreground">Nenhuma ficha técnica usa este ingrediente ainda. Abra um produto no cardápio, na aba Ficha técnica.</p>
          ) : (
            <ul className="divide-y divide-admin-border rounded-lg border border-admin-border">
              {afetados.map((a) => (
                <li key={a.chave} className="flex items-start justify-between gap-3 px-3 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="block break-words font-extrabold text-admin-foreground">{a.titulo}</span>
                    <span className="mt-0.5 block text-xs text-admin-muted-foreground">{a.consumo}</span>
                    {a.nota && <span className="mt-0.5 block text-xs text-admin-muted-foreground">{a.nota}</span>}
                  </span>
                  <span className={cn("flex-none text-right text-xs font-bold", a.esgotado ? "text-admin-destructive" : "text-admin-foreground")}>
                    {a.capacidade}
                    {a.esgotado && <span className="block font-semibold">não vende no seu cardápio</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="flex gap-2 rounded-lg bg-admin-muted p-3 text-xs text-admin-muted-foreground">
            <Info className="size-4 flex-none" />
            <span>Os produtos compartilham o mesmo saldo, então as quantidades acima não se somam. Em <NomeCanal texto="iFood" /> e <NomeCanal texto="99Food" /> nada é pausado sozinho: se faltar, pause o item por lá.</span>
          </p>
        </>
      )}

      {(aba === "saldo" || aba === "movimentacoes") &&
        (acao ? (
          <FormMovimento key={acao} i={i} acao={acao} demo={demo} onFim={() => setAcao(null)} />
        ) : (
          <div className="grid gap-2 sm:grid-cols-3">
            {(Object.keys(acoes) as Acao[]).map((k) => (
              <Button key={k} type="button" variant={k === "entrada" ? "default" : "outline"} className="h-11" onClick={() => setAcao(k)}>
                {acoes[k].botao}
              </Button>
            ))}
          </div>
        ))}
    </div>
  );
}

export function Ingredientes({ dados }: { dados: DadosInsumos }) {
  const router = useRouter();
  const [busca, setBusca] = useState("");
  const [abertoId, setAbertoId] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);
  const porId = useMemo(() => new Map(dados.ingredientes.map((i) => [i.id, i])), [dados.ingredientes]);
  const q = busca.trim().toLowerCase();
  const lista = dados.ingredientes.filter((i) => !q || i.nome.toLowerCase().includes(q));
  const aberto = abertoId ? porId.get(abertoId) : undefined;

  if (!dados.disponivel) {
    return (
      <Panel>
        <EmptyState illustration="clipboard" title="Não deu pra carregar os ingredientes" description="Tente de novo em instantes." action={<Button className="h-11" onClick={() => router.refresh()}>Tentar de novo</Button>} />
      </Panel>
    );
  }

  return (
    <div className="space-y-3">
      {dados.demonstracao && <p className="w-fit rounded-full bg-admin-muted px-3 py-1 text-xs font-bold text-admin-muted-foreground">Demonstração</p>}
      <div className="flex flex-col gap-3 sm:flex-row">
        <SearchBox placeholder="Buscar ingrediente" value={busca} onChange={setBusca} className="sm:w-auto sm:flex-1" />
        <Button className="h-11" onClick={() => setCriando(true)}>
          <Plus /> Novo ingrediente
        </Button>
      </div>
      <Panel className={PAINEL_LISTA}>
        {lista.length === 0 ? (
          <EmptyState illustration="menu" title={q ? "Nada encontrado" : "Nenhum ingrediente cadastrado"} description={q ? "Ajuste a busca." : "Cadastre o pão, a carne, o queijo... Depois monte a ficha técnica de cada produto no cardápio."} />
        ) : (
          <>
            <table className="hidden w-full text-sm lg:table">
              <thead>
                <tr className={LINHA_CABECA}>
                  <th scope="col" className="px-4 py-3 font-bold">Ingrediente</th>
                  <th scope="col" className="px-3 py-3 font-bold">Disponível</th>
                  <th scope="col" className="px-3 py-3 font-bold">Mínimo</th>
                  <th scope="col" className="px-3 py-3 font-bold">Situação</th>
                  <th scope="col" className="w-10 px-3 py-3">
                    <span className="sr-only">Abrir</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lista.map((i) => (
                  <tr key={i.id} onClick={() => setAbertoId(i.id)} className="cursor-pointer border-b border-admin-border last:border-b-0 hover:bg-admin-muted/50">
                    <th scope="row" className="px-4 py-1 text-left">
                      <button type="button" className="min-h-11 break-words text-left font-bold text-admin-foreground">{i.nome}</button>
                    </th>
                    <td className="px-3 py-2 tabular-nums">
                      {formatarQtd(disponivel(i), i.base)}
                      {i.reservado > 0 && <span className="block text-xs text-admin-muted-foreground">{formatarQtd(i.reservado, i.base)} reservados</span>}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{i.minimo === null ? "—" : formatarQtd(i.minimo, i.base)}</td>
                    <td className="px-3 py-2"><Selo i={i} /></td>
                    <td className="px-3 py-2"><ChevronRight aria-hidden className="size-4 text-admin-muted-foreground" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="space-y-2 lg:hidden">
              {lista.map((i) => (
                <li key={i.id} className={CARTAO_MOVEL}>
                  <button type="button" onClick={() => setAbertoId(i.id)} className="block w-full px-3 py-2.5 text-left">
                    <span className="flex items-center gap-2 border-b border-admin-border pb-2">
                      <span className="min-w-0 flex-1 break-words font-bold text-admin-foreground">{i.nome}</span>
                      <Selo i={i} />
                      <ChevronRight aria-hidden className="size-4 flex-none text-admin-muted-foreground" />
                    </span>
                    {[
                      ["Disponível", formatarQtd(disponivel(i), i.base)],
                      ...(i.reservado > 0 ? [["Reservado", formatarQtd(i.reservado, i.base)]] : []),
                      ["Mínimo", i.minimo === null ? "—" : formatarQtd(i.minimo, i.base)],
                    ].map(([rotulo, valor]) => (
                      <span key={rotulo} className="flex items-baseline justify-between gap-3 pt-1.5">
                        <span className="text-xs text-admin-muted-foreground">{rotulo}</span>
                        <span className="tabular-nums text-admin-foreground">{valor}</span>
                      </span>
                    ))}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>

      <Dialog open={!!aberto} onOpenChange={(v) => !v && setAbertoId(null)}>
        {aberto && (
          <DialogContent className="max-h-[92vh] max-w-xl grid-cols-[minmax(0,1fr)] overflow-y-auto">
            <DialogHeader className="text-left">
              <DialogTitle>{aberto.nome}</DialogTitle>
              <DialogDescription>Ingrediente</DialogDescription>
            </DialogHeader>
            <Detalhe key={aberto.id} i={aberto} dados={dados} porId={porId} />
          </DialogContent>
        )}
      </Dialog>
      <Dialog open={criando} onOpenChange={setCriando}>
        {criando && (
          <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
            <DialogHeader className="text-left">
              <DialogTitle>Novo ingrediente</DialogTitle>
            </DialogHeader>
            <FormIngrediente lojaId={dados.lojaId} ingrediente={null} demo={!!dados.demonstracao} onSalvo={() => setCriando(false)} />
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

/** Aviso no topo do Estoque: pedido pago e cancelado, ingredientes já baixados. */
export function CancelamentosIngredientes({ dados }: { dados: DadosInsumos }) {
  const router = useRouter();
  const { mostrarToast } = useToast();
  const [ocupado, setOcupado] = useState(false);
  if (dados.cancelamentos.length === 0) return null;

  async function resolver(pedidoId: string, destino: "retorno" | "perda") {
    setOcupado(true);
    try {
      await resolverCancelamentoInsumos(pedidoId, destino);
      mostrarToast(destino === "retorno" ? "Ingredientes devolvidos ao estoque" : "Perda registrada");
      router.refresh();
    } catch (e) {
      mostrarToast(e instanceof Error ? e.message : "Não deu pra salvar. Tente de novo.", "erro");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className={cn("rounded-mv p-4", FUNDO_SITUACAO.pendente)}>
      <h2 className="text-sm font-extrabold">Pedidos cancelados depois de pagos: os ingredientes voltam?</h2>
      <p className="mt-1 text-xs text-admin-warning-foreground">Se ainda não tinha sido preparado, devolva ao estoque. Se já foi pra chapa, registre como perda.</p>
      <ul className="mt-2 divide-y divide-admin-warning/20">
        {dados.cancelamentos.map((c) => (
          <li key={c.pedidoId} className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="min-w-0 text-sm text-admin-warning-foreground">
              <b>#{c.codigo ?? c.pedidoId.slice(0, 8)}</b> · {c.itens} · {fmtData.format(new Date(c.criadoEm))}
            </span>
            <span className="flex gap-2">
              <Button size="sm" variant="outline" className="h-11 flex-1" disabled={ocupado} onClick={() => resolver(c.pedidoId, "retorno")}>Voltar ao estoque</Button>
              <Button size="sm" variant="outline" className="h-11 flex-1" disabled={ocupado} onClick={() => resolver(c.pedidoId, "perda")}>Registrar perda</Button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

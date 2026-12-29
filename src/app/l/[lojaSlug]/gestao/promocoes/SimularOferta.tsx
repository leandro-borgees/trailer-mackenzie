"use client";

// Simulador de contribuição de uma promoção por produto, no site próprio. Nada aqui muda o preço público:
// só o botão Publicar, que grava em `promocoes` pelo mesmo caminho do cadastro.
import { useRef, useState } from "react";
import { AlertTriangle, ArrowRight, ArrowUp, ChevronDown, Info } from "lucide-react";
import { Panel, StatusBadge } from "@/components/admin/teifood/shared";
import { ChannelLogo } from "@/components/admin/teifood/origem-badge";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { useToast } from "@/components/ui/toast/toast-context";
import { cn } from "@/lib/cn";
import { excluirRascunho, salvarCusto, salvarRascunho, type CustoCadastrado, type DadosRascunho, type Rascunho } from "@/lib/data/promocoes-margem-client";
import { atualizarPromocaoSupabase, criarPromocaoSupabase } from "@/lib/data/promocoes-admin-client";
import type { PromocaoAdmin } from "@/lib/data/promocoes-admin";
import { empate, faltando, unitario, usaEstimativa, type Custo, type CustosItem, type Unitario } from "@/lib/promocoes/contribuicao";
import { paraCentavos, percentualParaPreco, precoComDescontoCentavos, PERCENTUAL_MAX, PERCENTUAL_MIN } from "@/lib/promocoes/preco";

export interface ProdutoSimulavel {
  id: string;
  nome: string;
  categoria: string | null;
  /** preço normal, sem promoção */
  preco: number;
  tamanhos: { nome: string; preco: number }[];
  /** custo dos ingredientes pela ficha técnica, por nome de tamanho ("" = sem tamanhos) */
  custosFicha?: Record<string, { centavos: number; semCusto: string[] }>;
  /** saldo menos reservas, só pra produto com estoque gerenciado */
  disponivel: number | null;
}

/** Pré-preenchimento vindo da lista ou do formulário de promoção. */
export interface InicialSimulacao {
  /** "p:<id>" de uma promoção cadastrada */
  origem?: string;
  produtoId?: string;
  percentual?: number;
  nome?: string;
  inicio?: string;
  fim?: string;
}

const campo =
  "h-11 w-full min-w-0 rounded-lg border border-admin-input bg-admin-card px-3 text-base text-admin-foreground placeholder:text-admin-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring sm:text-sm";
const rotulo = "mb-1.5 block text-sm font-bold";

const brl = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

/** "28", "28,50", "1.234,5" -> número; vazio ou inválido -> null */
function ler(texto: string): number | null {
  const t = texto.trim().replace(/[R$%\s]/g, "");
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
const escrever = (n: number | null) => (n === null ? "" : n.toFixed(2).replace(".", ","));

const vazio: DadosRascunho = { tamanho: "", modo: "preco", valor: "", insumos: "", embalagem: "", outros: "", taxaModo: "", taxa: "", referencia: "", cenario: "" };

function situacao(p: PromocaoAdmin, agora: number) {
  if (!p.ativa) return "Pausada";
  if (p.inicio && new Date(p.inicio).getTime() > agora) return "Agendada";
  if (p.fim && new Date(p.fim).getTime() <= agora) return "Encerrada";
  return "Ativa";
}

function custosDe(custos: CustoCadastrado[], id: string, tamanho: string) {
  const k = custos.find((x) => x.produto_id === id && x.tamanho_nome === tamanho);
  return { insumos: escrever(k?.insumos ?? null), embalagem: escrever(k?.embalagem ?? null), outros: escrever(k?.outros ?? null) };
}

function custo(texto: string, registrado: number | null | undefined): Custo {
  const n = ler(texto);
  return n === null ? null : { valor: n, origem: registrado === n ? "cadastrado" : "estimativa" };
}

function Cartao({ titulo, u }: { titulo: string; u: Unitario | null }) {
  return (
    <div className="min-w-0 rounded-lg bg-admin-muted px-4 py-3">
      <p className="text-sm font-bold">{titulo}</p>
      <p className={cn("mt-1 text-2xl font-extrabold tabular-nums sm:text-3xl", u && (u.contribuicao <= 0 ? "text-sit-erro" : "text-sit-pronto"))}>{u ? brl(u.contribuicao) : "—"}</p>
      {u && (
        <p className="mt-1 text-xs text-admin-muted-foreground">
          {u.margem === null ? "" : `${pct(Math.round(u.margem * 10) / 10)} de ${brl(u.preco)}`}
          {u.taxa > 0 && ` · taxa ${brl(u.taxa)}`}
        </p>
      )}
    </div>
  );
}

export function SimularOferta({
  inicial,
  lojaId,
  produtos,
  promocoes,
  agora,
  demonstracao,
  salvamentoDisponivel,
  custos,
  onCustos,
  rascunhos,
  onRascunhos,
  onPromocao,
}: {
  inicial?: InicialSimulacao;
  lojaId: string;
  produtos: ProdutoSimulavel[];
  promocoes: PromocaoAdmin[];
  agora: number;
  demonstracao: boolean;
  salvamentoDisponivel: boolean;
  custos: CustoCadastrado[];
  onCustos: (c: CustoCadastrado[]) => void;
  rascunhos: Rascunho[];
  onRascunhos: (r: Rascunho[]) => void;
  onPromocao: (p: PromocaoAdmin) => void;
}) {
  const { mostrarToast } = useToast();
  const topo = useRef<HTMLDivElement>(null);
  /** o que carregar de uma promoção cadastrada; null se ela não tem mais produto */
  function dadosDaPromocao(valor: string, produtoAtual: string) {
    const p = promocoes.find((x) => x.id === valor.slice(2));
    if (!p) return null;
    const alvo = p.escopo === "produto" ? produtos.find((x) => x.id === p.produto_id) : (produtos.find((x) => x.id === produtoAtual && x.categoria === p.categoria) ?? produtos.find((x) => x.categoria === p.categoria));
    if (!alvo) return null;
    const t = alvo.tamanhos[0]?.nome ?? "";
    return { produtoId: alvo.id, parte: { tamanho: t, modo: "percentual" as const, valor: String(p.percentual).replace(".", ","), ...custosDe(custos, alvo.id, t) } };
  }

  const [comeco] = useState(() => {
    const daPromocao = inicial?.origem ? dadosDaPromocao(inicial.origem, produtos[0]?.id ?? "") : null;
    const id = daPromocao?.produtoId ?? inicial?.produtoId ?? produtos[0]?.id ?? "";
    const t = produtos.find((x) => x.id === id)?.tamanhos[0]?.nome ?? "";
    const oferta = inicial?.percentual ? { modo: "percentual" as const, valor: String(inicial.percentual).replace(".", ",") } : {};
    return {
      origem: daPromocao ? inicial!.origem! : "nova",
      produtoId: id,
      d: { ...vazio, tamanho: t, ...custosDe(custos, id, t), ...oferta, ...daPromocao?.parte } as DadosRascunho,
    };
  });
  const [origem, setOrigem] = useState(comeco.origem); // "nova" | "r:<id>" | "p:<id>"
  const [produtoId, setProdutoId] = useState(comeco.produtoId);
  const [d, setD] = useState<DadosRascunho>(comeco.d);
  // nome e datas já digitados no formulário, para o diálogo de publicar
  const [herdado, setHerdado] = useState({ nome: inicial?.nome ?? "", inicio: inicial?.inicio ?? "", fim: inicial?.fim ?? "" });
  const [custosAbertos, setCustosAbertos] = useState(() => !comeco.d.insumos || !comeco.d.taxaModo);
  const [ocupado, setOcupado] = useState(false);
  const [publicando, setPublicando] = useState(false);
  const [nome, setNome] = useState("");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");

  const muda = (parte: Partial<DadosRascunho>) => setD((atual) => ({ ...atual, ...parte }));

  const produto = produtos.find((p) => p.id === produtoId) ?? produtos[0];
  if (!produto) {
    return <Panel className="p-8 text-center text-sm text-admin-muted-foreground">Cadastre um produto no Cardápio para simular uma oferta.</Panel>;
  }

  const tamanho = produto.tamanhos.find((t) => t.nome === d.tamanho) ?? produto.tamanhos[0];
  const chaveTamanho = tamanho?.nome ?? "";
  const cadastrado = custos.find((c) => c.produto_id === produto.id && c.tamanho_nome === chaveTamanho);
  const base = paraCentavos(tamanho ? tamanho.preco : produto.preco);

  const promo = origem.startsWith("p:") ? promocoes.find((p) => p.id === origem.slice(2)) : undefined;
  const rascunho = origem.startsWith("r:") ? rascunhos.find((r) => r.id === origem.slice(2)) : undefined;
  const estado = promo ? situacao(promo, agora) : "Rascunho";

  // o sistema guarda desconto em %: qualquer modo vira percentual e o preço exibido é o que o checkout vai cobrar
  const digitado = ler(d.valor);
  let percentual: number | null = null;
  if (digitado !== null) {
    if (d.modo === "percentual") {
      const p = Math.round(digitado * 100) / 100;
      percentual = p >= PERCENTUAL_MIN && p <= PERCENTUAL_MAX ? p : null;
    } else {
      percentual = percentualParaPreco(base, d.modo === "preco" ? paraCentavos(digitado) : base - paraCentavos(digitado));
    }
  }
  const promocional = percentual === null ? null : precoComDescontoCentavos(base, percentual);
  const desejado = digitado === null || d.modo === "percentual" ? null : d.modo === "preco" ? paraCentavos(digitado) : base - paraCentavos(digitado);

  const taxa = ler(d.taxa);
  const itens: CustosItem = {
    insumos: custo(d.insumos, cadastrado?.insumos),
    embalagem: custo(d.embalagem, cadastrado?.embalagem),
    outros: custo(d.outros, cadastrado?.outros),
    taxa: d.taxaModo === "incluida" ? { modo: "incluida" } : d.taxaModo === "percentual" && taxa !== null && taxa < 100 ? { modo: "percentual", valor: taxa, origem: "estimativa" } : null,
  };
  const falta = faltando(itens);
  const antes = unitario(base, itens);
  const depois = promocional === null ? null : unitario(promocional, itens);
  const ref = ler(d.referencia);
  const referencia = ref !== null && Number.isInteger(ref) && ref > 0 ? ref : null;
  const c = ler(d.cenario);
  const cenario = c !== null && Number.isInteger(c) && c > 0 ? c : null;
  const resultado = antes && depois ? empate(antes, depois, referencia) : null;
  const volumeNecessario = resultado?.tipo === "ok" ? resultado.unidades : cenario;

  const concorrentes = promocoes.filter(
    (p) =>
      p.id !== promo?.id &&
      ["Ativa", "Agendada"].includes(situacao(p, agora)) &&
      (p.escopo === "produto" ? p.produto_id === produto.id : p.categoria !== null && p.categoria === produto.categoria),
  );

  function escolherProduto(id: string) {
    const t = produtos.find((x) => x.id === id)?.tamanhos[0]?.nome ?? "";
    setProdutoId(id);
    muda({ tamanho: t, ...custosDe(custos, id, t) });
  }
  function carregar(valor: string) {
    setOrigem(valor);
    setHerdado({ nome: "", inicio: "", fim: "" });
    if (valor === "nova") {
      const t = produto.tamanhos[0]?.nome ?? "";
      return setD({ ...vazio, tamanho: t, ...custosDe(custos, produto.id, t) });
    }
    if (valor.startsWith("r:")) {
      const r = rascunhos.find((x) => x.id === valor.slice(2));
      if (!r) return;
      setProdutoId(r.produto_id);
      return setD({ ...vazio, ...r.dados });
    }
    const dados = dadosDaPromocao(valor, produtoId);
    if (!dados) return;
    setProdutoId(dados.produtoId);
    muda(dados.parte);
  }

  async function executar(f: () => Promise<void>, falhou: string) {
    if (ocupado || demonstracao) return;
    setOcupado(true);
    try {
      await f();
    } catch (e) {
      console.error(e);
      mostrarToast(falhou, "erro");
    } finally {
      setOcupado(false);
    }
  }

  const guardar = () =>
    executar(async () => {
      const titulo = `${produto.nome}${chaveTamanho ? ` (${chaveTamanho})` : ""}${percentual ? ` · ${pct(percentual)}` : ""}`.slice(0, 120);
      const salvo = await salvarRascunho(lojaId, rascunho?.id ?? null, produto.id, titulo, { ...d, tamanho: chaveTamanho });
      onRascunhos([salvo, ...rascunhos.filter((r) => r.id !== salvo.id)]);
      setOrigem(`r:${salvo.id}`);
      mostrarToast("Rascunho salvo. O preço no cardápio não mudou.");
    }, "Não deu pra salvar o rascunho. Tente de novo.");

  const apagar = () =>
    executar(async () => {
      if (!rascunho) return;
      await excluirRascunho(lojaId, rascunho.id);
      onRascunhos(rascunhos.filter((r) => r.id !== rascunho.id));
      setOrigem("nova");
      mostrarToast("Rascunho excluído");
    }, "Não deu pra excluir o rascunho. Tente de novo.");

  const cadastrarCusto = () =>
    executar(async () => {
      const insumos = ler(d.insumos);
      if (insumos === null) return;
      const novo = { produto_id: produto.id, tamanho_nome: chaveTamanho, insumos, embalagem: ler(d.embalagem), outros: ler(d.outros) };
      await salvarCusto(lojaId, novo);
      onCustos([...custos.filter((x) => !(x.produto_id === novo.produto_id && x.tamanho_nome === novo.tamanho_nome)), novo]);
      mostrarToast("Custo guardado no produto. Vale para as próximas vendas.");
    }, "Não deu pra guardar o custo. Tente de novo.");

  const editavel = promo?.escopo === "produto" ? promo : undefined;
  const paraIso = (local: string) => (local ? `${local}:00-03:00` : null);
  const publicar = () =>
    executar(async () => {
      if (percentual === null) return;
      const comum = { percentual, escopo: "produto" as const, produtoId: produto.id, categoria: null };
      const salva = editavel
        ? await atualizarPromocaoSupabase(editavel.id, { ...comum, nome: editavel.nome, inicio: editavel.inicio, fim: editavel.fim, permiteCupom: editavel.permite_cupom, freteGratis: editavel.frete_gratis })
        : await criarPromocaoSupabase(lojaId, { ...comum, nome: nome.trim(), inicio: paraIso(inicio), fim: paraIso(fim), permiteCupom: true, freteGratis: false });
      onPromocao(salva);
      setOrigem(`p:${salva.id}`);
      setPublicando(false);
      mostrarToast(editavel ? "Promoção atualizada" : "Promoção publicada");
    }, "Não deu pra publicar a promoção. Tente de novo.");

  const podeCadastrar = salvamentoDisponivel && !demonstracao && !!itens.insumos && [itens.insumos, itens.embalagem, itens.outros].some((x) => x?.origem === "estimativa");
  const comSinal = (centavos: number) => (centavos === 0 ? "igual à referência" : `${brl(Math.abs(centavos))} ${centavos < 0 ? "abaixo" : "acima"} da referência`);
  const linhasDeCusto = [
    ["insumos", "Insumos", "obrigatório"],
    ["embalagem", "Embalagem", "se houver"],
    ["outros", "Outros", "se houver"],
  ] as const;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2 lg:grid-rows-[auto_1fr]">
      <div ref={topo} className="min-w-0 scroll-mt-20 lg:col-start-1 lg:row-start-1">
        <Panel className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold">Configurar oferta</h2>
            <StatusBadge status={estado} />
          </div>

          <div className="mt-4 space-y-4">
            {(rascunhos.length > 0 || promocoes.length > 0) && (
              <label className="block">
                <span className={rotulo}>Começar de</span>
                <select className={campo} value={origem} onChange={(e) => carregar(e.target.value)}>
                  <option value="nova">Uma oferta nova</option>
                  {rascunhos.length > 0 && (
                    <optgroup label="Rascunhos">
                      {rascunhos.map((r) => (
                        <option key={r.id} value={`r:${r.id}`}>{r.nome}</option>
                      ))}
                    </optgroup>
                  )}
                  {promocoes.length > 0 && (
                    <optgroup label="Promoções cadastradas">
                      {promocoes.map((p) => (
                        <option key={p.id} value={`p:${p.id}`}>{`${p.nome} · ${pct(p.percentual)} · ${situacao(p, agora)}`}</option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>
            )}

            <label className="block">
              <span className={rotulo}>Produto</span>
              <select className={campo} value={produto.id} disabled={!!editavel} onChange={(e) => escolherProduto(e.target.value)}>
                {produtos
                  .filter((p) => !promo || promo.escopo === "produto" || p.categoria === promo.categoria)
                  .map((p) => (
                    <option key={p.id} value={p.id}>{p.nome}</option>
                  ))}
              </select>
            </label>

            {produto.tamanhos.length > 0 && (
              <label className="block">
                <span className={rotulo}>Variação</span>
                <select className={campo} value={chaveTamanho} onChange={(e) => muda({ tamanho: e.target.value, ...custosDe(custos, produto.id, e.target.value) })}>
                  {produto.tamanhos.map((t) => (
                    <option key={t.nome} value={t.nome}>{t.nome}</option>
                  ))}
                </select>
              </label>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className={rotulo}>Canal</span>
                <span className="relative block">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2"><ChannelLogo origem="proprio" altura={18} /></span>
                  <input className={cn(campo, "bg-admin-muted pl-10")} value="TeiFood" readOnly />
                </span>
              </label>
              <label className="block">
                <span className={rotulo}>Preço atual</span>
                <input className={cn(campo, "bg-admin-muted")} value={brl(base)} readOnly />
              </label>
            </div>

            <div>
              <label className={rotulo} htmlFor="sim-valor">Oferta</label>
              <div className="flex gap-2">
                <select aria-label="Tipo de desconto" className={cn(campo, "w-[13rem] max-w-[60%] shrink-0")} value={d.modo} onChange={(e) => muda({ modo: e.target.value as DadosRascunho["modo"], valor: "" })}>
                  <option value="preco">Preço promocional</option>
                  <option value="reais">Desconto em R$</option>
                  <option value="percentual">Desconto em %</option>
                </select>
                <input id="sim-valor" className={campo} inputMode="decimal" placeholder={d.modo === "percentual" ? "12,5" : d.modo === "preco" ? "28,00" : "4,00"} value={d.valor} onChange={(e) => muda({ valor: e.target.value })} />
              </div>
              {promocional !== null && percentual !== null ? (
                <p className="mt-1.5 text-xs font-semibold text-admin-muted-foreground" aria-live="polite">
                  No checkout: <b className="text-admin-foreground">{brl(promocional)}</b> ({pct(percentual)} de desconto).
                  {desejado !== null && desejado !== promocional && ` O sistema guarda o desconto em %, então ${brl(desejado)} exato não é possível.`}
                </p>
              ) : d.valor.trim() ? (
                <p className="mt-1.5 text-xs font-semibold text-admin-destructive">Informe um desconto entre 0,01% e 90% do preço atual.</p>
              ) : null}
            </div>

          </div>
        </Panel>
      </div>

      <div className="min-w-0 lg:sticky lg:top-20 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start" aria-live="polite">
        <Panel className="p-4 sm:p-5">
          <h2 className="text-lg font-extrabold">Impacto da promoção</h2>
          <p className="mt-2 text-sm">
            Contribuição por unidade
            {antes && usaEstimativa(itens) && <span className="ml-2 rounded-full bg-admin-warning-soft px-2 py-0.5 text-xs font-semibold text-admin-warning-foreground">com estimativas</span>}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Cartao titulo="Sem oferta" u={antes} />
            <Cartao titulo="Com oferta" u={depois} />
          </div>

          {falta.length > 0 ? (
            <div className="mt-4 rounded-lg border border-admin-border p-4 text-sm">
              <p className="font-bold">Falta informar pra calcular:</p>
              <ul className="mt-1 list-disc pl-5">
                {falta.includes("insumos") && <li>o custo de insumos (pode ser uma estimativa)</li>}
                {falta.includes("taxa") && <li>a taxa de pagamento: um percentual, ou marque que já está nos custos</li>}
              </ul>
            </div>
          ) : promocional === null ? (
            <p className="mt-4 rounded-lg border border-admin-border p-4 text-sm">Informe o preço ou o desconto da oferta.</p>
          ) : resultado?.tipo === "ok" ? (
            <div className="mt-4 rounded-lg border-2 border-admin-primary/40 bg-admin-primary-soft px-4 py-4 text-center">
              <p className="text-lg font-extrabold sm:text-xl">
                {resultado.aumento > 0 ? `Precisa vender ${pct(Math.round(resultado.aumento * 10) / 10)} a mais para empatar` : "Empata vendendo o mesmo que hoje"}
              </p>
              <p className="mt-1 flex items-center justify-center gap-2 text-sm tabular-nums">
                {referencia} unidades <ArrowRight className="size-4" aria-label="para" /> {resultado.unidades} unidades
              </p>
            </div>
          ) : resultado ? (
            <p className="mt-4 flex items-start gap-2 rounded-lg bg-admin-warning-soft p-4 text-sm font-semibold text-admin-warning-foreground">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              {resultado.tipo === "sem_referencia"
                ? "Informe quantas unidades você vende hoje (número inteiro, maior que zero) para calcular o aumento necessário."
                : resultado.tipo === "referencia_nao_positiva"
                  ? "Sem a oferta, este item já não deixa contribuição: o preço atual não cobre os custos informados. Revise preço ou custos antes de calcular o empate."
                  : "Com esta oferta, cada unidade deixa zero ou dá prejuízo. Vender mais unidades nessa condição não recupera a contribuição de hoje."}
            </p>
          ) : null}

          {antes && depois && (referencia || cenario) && (
            <dl className="mt-4 divide-y divide-admin-border border-t border-admin-border text-sm">
              {referencia && (
                <div className="py-3">
                  <dt className="font-bold">Hoje: {referencia} unidades sem oferta</dt>
                  <dd className="mt-0.5 tabular-nums">{brl(antes.contribuicao * referencia)} de contribuição</dd>
                </div>
              )}
              {cenario && (
                <div className="py-3">
                  <dt className="font-bold">Cenário de {cenario} unidades com oferta</dt>
                  <dd className="mt-0.5">
                    <span className="text-base font-extrabold tabular-nums">{brl(depois.contribuicao * cenario)} de contribuição</span>
                    {referencia && <span className="block text-admin-muted-foreground">{comSinal(depois.contribuicao * cenario - antes.contribuicao * referencia)}</span>}
                  </dd>
                </div>
              )}
            </dl>
          )}

          {produto.disponivel !== null && volumeNecessario ? (
            <div className="mt-2 rounded-lg bg-admin-muted p-3 text-sm">
              <p className="font-bold">
                {produto.disponivel >= volumeNecessario ? "Saldo cobre o cenário" : `Faltam ${volumeNecessario - Math.max(0, produto.disponivel)} unidades`}
              </p>
              <p className="mt-0.5 text-xs text-admin-muted-foreground">
                {resultado?.tipo === "ok" ? `Comparado às ${volumeNecessario} unidades para empatar.` : `Comparado às ${volumeNecessario} unidades do cenário.`} Há {Math.max(0, produto.disponivel)} disponíveis agora, e esse saldo também pode ser usado por outras vendas.
              </p>
            </div>
          ) : null}

          {concorrentes.length > 0 && percentual !== null && (
            <p className="mt-3 text-xs font-semibold text-admin-warning-foreground">
              Já vale ou está agendada para este produto: {concorrentes.map((p) => `${p.nome} (${pct(p.percentual)})`).join(", ")}. Os descontos não somam: o cliente paga pelo maior.
            </p>
          )}

          <Button variant="outline" className="mt-4 h-11 w-full lg:hidden" onClick={() => topo.current?.scrollIntoView({ behavior: "smooth" })}>
            <ArrowUp /> Ajustar valores
          </Button>
        </Panel>
      </div>

      <div className="min-w-0 lg:col-start-1 lg:row-start-2">
        <Panel className="p-4 sm:p-5">
          <div className="space-y-4">
            <fieldset className="rounded-lg border border-admin-border px-3 pb-1">
              <legend className="sr-only">Custos variáveis por unidade</legend>
              <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 text-left text-sm font-bold" aria-expanded={custosAbertos} onClick={() => setCustosAbertos((v) => !v)}>
                <span>
                  Custos variáveis por unidade
                  {falta.length > 0 && <span className="block text-xs font-semibold text-sit-pendente">Falta informar {[falta.includes("insumos") && "insumos", falta.includes("taxa") && "a taxa"].filter(Boolean).join(" e ")}</span>}
                </span>
                <ChevronDown className={cn("size-4 shrink-0", custosAbertos && "rotate-180")} />
              </button>
              <div className={cn("space-y-3 pb-2", !custosAbertos && "hidden")}>
              {linhasDeCusto.map(([k, titulo, dica]) => (
                <label key={k} className="block">
                  <span className="mb-1 block text-sm font-semibold">
                    {titulo}
                    {itens[k] && <span className={cn("ml-2 text-xs font-semibold", itens[k].origem === "cadastrado" ? "text-admin-success" : "text-admin-warning-foreground")}>{itens[k].origem}</span>}
                  </span>
                  <input className={campo} inputMode="decimal" placeholder={dica} value={d[k]} onChange={(e) => muda({ [k]: e.target.value })} />
                </label>
              ))}
              {produto.custosFicha?.[chaveTamanho] && (
                <div className="rounded-lg bg-admin-muted p-3 text-xs">
                  <p>
                    Origem: <b>ficha técnica</b> do produto. Ingredientes por unidade: <b>{brl(produto.custosFicha[chaveTamanho].centavos)}</b>
                    {produto.custosFicha[chaveTamanho].semCusto.length > 0 && ` (parcial: sem custo de ${produto.custosFicha[chaveTamanho].semCusto.join(", ")})`}. Não inclui embalagem, taxas nem adicionais.
                  </p>
                  <Button type="button" variant="outline" className="mt-2 h-11 w-full" onClick={() => muda({ insumos: escrever(produto.custosFicha![chaveTamanho].centavos / 100) })}>
                    Usar em Insumos
                  </Button>
                </div>
              )}
              <div>
                <label className="mb-1 block text-sm font-semibold" htmlFor="sim-taxa">Taxa de pagamento</label>
                <div className="flex gap-2">
                  <select id="sim-taxa" className={campo} value={d.taxaModo} onChange={(e) => muda({ taxaModo: e.target.value as DadosRascunho["taxaModo"] })}>
                    <option value="">Escolha</option>
                    <option value="percentual">% sobre o preço (estimativa)</option>
                    <option value="incluida">Já está nos custos acima</option>
                  </select>
                  {d.taxaModo === "percentual" && <input aria-label="Taxa de pagamento em %" className={cn(campo, "w-24")} inputMode="decimal" placeholder="1" value={d.taxa} onChange={(e) => muda({ taxa: e.target.value })} />}
                </div>
              </div>
              {podeCadastrar && (
                <Button type="button" variant="outline" className="h-auto min-h-11 w-full whitespace-normal" disabled={ocupado} onClick={cadastrarCusto}>
                  Guardar como custo cadastrado deste produto
                </Button>
              )}
              <p className="flex items-start gap-1.5 text-xs text-admin-muted-foreground">
                <Info className="mt-0.5 size-3.5 shrink-0" /> Só o custo cadastrado entra nos Resultados das próximas vendas. Complementos não entram nesta conta.
              </p>
              </div>
            </fieldset>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className={rotulo}>Vende hoje (unid.)</span>
                <input className={campo} inputMode="numeric" placeholder="100" value={d.referencia} onChange={(e) => muda({ referencia: e.target.value })} />
              </label>
              <label className="block">
                <span className={rotulo}>Venderia na oferta</span>
                <input className={campo} inputMode="numeric" placeholder="130" value={d.cenario} onChange={(e) => muda({ cenario: e.target.value })} />
              </label>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button className="h-11 sm:flex-1" disabled={ocupado || demonstracao || !salvamentoDisponivel} onClick={guardar}>
                Salvar rascunho
              </Button>
              {promo?.escopo !== "categoria" && (
                <Button variant="outline" className="h-11 sm:flex-1" disabled={ocupado || demonstracao || percentual === null} onClick={() => { setNome(herdado.nome); setInicio(herdado.inicio); setFim(herdado.fim); setPublicando(true); }}>
                  {editavel ? "Aplicar nesta promoção" : "Publicar promoção"}
                </Button>
              )}
            </div>
            <p className="text-xs text-admin-muted-foreground">
              {demonstracao
                ? "Demonstração: nada é salvo nem publicado."
                : !salvamentoDisponivel
                  ? "Salvar rascunho está indisponível agora. A simulação funciona normalmente."
                  : promo?.escopo === "categoria"
                    ? "Esta promoção vale para uma categoria inteira. Para mudar o desconto dela, edite na aba Promoções."
                    : "Salvar rascunho não muda o preço no cardápio."}
            </p>
            {rascunho && (
              <Button variant="ghost" className="h-11 w-full text-admin-destructive" disabled={ocupado} onClick={apagar}>
                Excluir este rascunho
              </Button>
            )}
          </div>
        </Panel>
      </div>

      <Dialog open={publicando} onOpenChange={setPublicando}>
        <DialogContent>
          <DialogHeader className="text-left">
            <DialogTitle>{editavel ? `Aplicar em "${editavel.nome}"?` : "Publicar promoção"}</DialogTitle>
            <DialogDescription>
              {produto.nome}: {percentual !== null && pct(percentual)} de desconto{promocional !== null && `, de ${brl(base)} por ${brl(promocional)}`}.
              {produto.tamanhos.length > 1 && " O percentual vale para todas as variações do produto."}
              {editavel ? ` O desconto passa de ${pct(editavel.percentual)} para o novo valor; datas e situação (${estado}) continuam como estão.` : " Ela muda o preço no cardápio assim que começar a valer."}
            </DialogDescription>
          </DialogHeader>
          {!editavel && (
            <div className="grid gap-3">
              <label>
                <span className={rotulo}>Nome da promoção</span>
                <input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: X-Bacon da semana" />
              </label>
              <label>
                <span className={rotulo}>Começa em (opcional)</span>
                <input type="datetime-local" className={campo} value={inicio} onChange={(e) => setInicio(e.target.value)} />
              </label>
              <label>
                <span className={rotulo}>Termina em (opcional)</span>
                <input type="datetime-local" className={campo} value={fim} onChange={(e) => setFim(e.target.value)} />
              </label>
              <p className="text-xs text-admin-muted-foreground">Horário de Brasília. Sem datas, começa agora e vale até você desligar.</p>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" className="h-11" onClick={() => setPublicando(false)}>Cancelar</Button>
            <Button className="h-11" disabled={ocupado || (!editavel && (!nome.trim() || (!!inicio && !!fim && fim <= inicio)))} onClick={publicar}>
              {editavel ? "Aplicar" : "Publicar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

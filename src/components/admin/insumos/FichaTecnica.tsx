"use client";

// Aba "Ficha técnica" do produto no Cardápio: composição por parte vendida e modo de controle de estoque.
import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { useToast } from "@/components/ui/toast/toast-context";
import { definirControle, salvarFicha, salvarRendimento } from "@/lib/data/insumos-actions";
import { formatMoney } from "@/lib/format";
import { capacidade, custoDaFicha, lerNumero, linhasDoTamanho, paraBase, simbolo, UNIDADES, type LinhaFicha, type Unidade } from "@/lib/insumos/calculo";
import type { DadosInsumos, ProdutoFicha } from "@/lib/insumos/tipos";

const campoSelect = "h-11 w-full min-w-0 rounded-md border border-admin-input bg-admin-card px-3 text-sm text-admin-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring";
const rotuloCampo = "mb-1.5 block text-xs font-bold text-admin-muted-foreground";

interface Rascunho {
  chave: string;
  ingredienteId: string;
  tamanhoId: string | null;
  opcaoId: string | null;
  quantidade: string;
  unidade: Unidade;
}

const rascunhoDe = (l: LinhaFicha, dados: DadosInsumos, rende: number): Rascunho => ({
  chave: crypto.randomUUID(),
  ingredienteId: l.ingredienteId,
  tamanhoId: l.tamanhoId,
  opcaoId: l.opcaoId,
  // adicional é sempre por unidade; o resto volta na medida da receita inteira
  quantidade: String(Math.round(l.quantidade * (l.opcaoId ? 1 : rende) * 100) / 100).replace(".", ","),
  unidade: dados.ingredientes.find((i) => i.id === l.ingredienteId)?.base ?? "g",
});

const MODOS = {
  sem: { rotulo: "Sem controle", efeito: "O produto vende normalmente e nada é descontado. A ficha continua salva, só para ver o custo." },
  pronto: { rotulo: "Saldo de produto pronto", efeito: "Cada venda baixa uma unidade do produto. Os ingredientes não são descontados, mesmo com a ficha salva." },
  ficha: { rotulo: "Consumo pela ficha técnica", efeito: "Cada venda no seu cardápio reserva e baixa os ingredientes desta ficha. O saldo de unidades deste produto deixa de contar (o histórico fica guardado)." },
} as const;

function Controle({ produto, demo }: { produto: ProdutoFicha; demo: boolean }) {
  const router = useRouter();
  const { mostrarToast } = useToast();
  const [escolha, setEscolha] = useState(produto.modo);
  const [contagem, setContagem] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function trocar() {
    if (demo) return setErro("Modo demonstração: nada é salvo.");
    const n = /^\d+$/.test(contagem.trim()) ? Number(contagem.trim()) : null;
    if (escolha === "pronto" && n === null) return setErro("Informe quantas unidades prontas você tem agora.");
    setSalvando(true);
    setErro(null);
    try {
      await definirControle(produto.id, escolha, escolha === "pronto" ? n : null);
      mostrarToast("Controle de estoque atualizado");
      router.refresh();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu pra salvar. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-admin-border p-4">
      <div>
        <label htmlFor="ficha-controle" className={rotuloCampo}>Como controlar o estoque deste produto</label>
        <select id="ficha-controle" value={escolha} onChange={(e) => { setEscolha(e.target.value as ProdutoFicha["modo"]); setErro(null); }} className={campoSelect}>
          {(Object.keys(MODOS) as ProdutoFicha["modo"][]).map((m) => (
            <option key={m} value={m}>{MODOS[m].rotulo}{m === produto.modo ? " (atual)" : ""}</option>
          ))}
        </select>
      </div>
      <p className="text-xs text-admin-muted-foreground">{MODOS[escolha].efeito}</p>
      {escolha !== produto.modo && (
        <>
          {produto.modo === "pronto" && produto.unidadesProntas !== null && (
            <p className="text-xs text-admin-muted-foreground">Hoje o saldo é de {produto.unidadesProntas} unidades. Ele para de ser usado e fica no histórico.</p>
          )}
          <p className="text-xs text-admin-muted-foreground">Pedidos já pagos não mudam. Se houver pedido aguardando pagamento com este produto, a troca espera ele ser resolvido.</p>
          {escolha === "pronto" && (
            <div>
              <label htmlFor="ficha-contagem" className={rotuloCampo}>Quantas unidades prontas você tem agora?</label>
              <Input id="ficha-contagem" inputMode="numeric" value={contagem} onChange={(e) => setContagem(e.target.value)} className="h-11" />
            </div>
          )}
          <Button type="button" className="h-11 w-full" disabled={salvando} onClick={trocar}>
            {salvando ? "Salvando..." : "Confirmar troca"}
          </Button>
        </>
      )}
      {erro && <p role="alert" className="text-sm font-medium text-admin-destructive">{erro}</p>}
    </div>
  );
}

export function FichaTecnica({ produtoId, dados }: { produtoId: string; dados: DadosInsumos }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const router = useRouter();
  const { mostrarToast } = useToast();
  const produto = dados.produtos.find((p) => p.id === produtoId);
  const [linhas, setLinhas] = useState<Rascunho[]>(() => (produto?.linhas ?? []).map((l) => rascunhoDe(l, dados, produto?.rende ?? 1)));
  const [rendeTexto, setRendeTexto] = useState(String(produto?.rende ?? 1));
  const rende = Math.min(1000, Math.max(1, Math.floor(Number(rendeTexto)) || 1));
  const [parte, setParte] = useState("base");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const demo = !!dados.demonstracao;

  if (!dados.disponivel) return <p className="text-sm text-admin-muted-foreground">A ficha técnica não está disponível no momento.</p>;
  if (!produto) return <p className="text-sm text-admin-muted-foreground">Recarregue a página para montar a ficha deste produto.</p>;
  if (dados.ingredientes.length === 0) {
    return (
      <div className="space-y-3 text-sm text-admin-muted-foreground">
        <p>Primeiro cadastre os ingredientes (pão, carne, queijo...). Depois volte aqui para dizer quanto de cada um vai neste produto.</p>
        <Button asChild className="h-11"><Link href={`/l/${lojaSlug}/gestao/estoque?aba=ingredientes`}>Cadastrar ingredientes</Link></Button>
      </div>
    );
  }

  const tamanhoId = parte.startsWith("t:") ? parte.slice(2) : null;
  const opcaoId = parte.startsWith("o:") ? parte.slice(2) : null;
  const daParte = linhas.filter((l) => l.tamanhoId === tamanhoId && l.opcaoId === opcaoId);
  const porId = new Map(dados.ingredientes.map((i) => [i.id, i]));
  const convertidas: LinhaFicha[] = linhas.flatMap((l) => {
    const ing = porId.get(l.ingredienteId);
    const n = lerNumero(l.quantidade);
    const q = ing && n !== null ? paraBase(n, l.unidade, ing.base) : null;
    return q !== null && q > 0 ? [{ ingredienteId: l.ingredienteId, tamanhoId: l.tamanhoId, opcaoId: l.opcaoId, quantidade: q / (l.opcaoId ? 1 : rende) }] : [];
  });
  const linhasCalculo = opcaoId ? convertidas.filter((l) => l.opcaoId === opcaoId) : linhasDoTamanho(convertidas, tamanhoId);
  const custo = custoDaFicha(linhasCalculo, porId);
  const cap = capacidade(linhasCalculo, porId);

  const mudar = (chave: string, patch: Partial<Rascunho>) => {
    setErro(null);
    setLinhas((atual) => atual.map((l) => (l.chave === chave ? { ...l, ...patch } : l)));
  };

  async function salvar() {
    if (salvando) return;
    if (demo) return setErro("Modo demonstração: nada é salvo.");
    const envio = [];
    for (const l of linhas) {
      const n = lerNumero(l.quantidade);
      if (!l.ingredienteId || n === null || n <= 0) return setErro("Preencha o ingrediente e uma quantidade maior que zero em todas as linhas.");
      envio.push({ ingrediente_id: l.ingredienteId, tamanho_id: l.tamanhoId, opcao_id: l.opcaoId, quantidade: n / (l.opcaoId ? 1 : rende), unidade: l.unidade });
    }
    setSalvando(true);
    setErro(null);
    try {
      await salvarFicha(produtoId, envio);
      await salvarRendimento(produtoId, rende > 1 ? rende : null);
      mostrarToast("Ficha técnica salva");
      router.refresh();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu pra salvar. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="min-w-0 space-y-5">
      {demo && <p className="w-fit rounded-full bg-admin-muted px-3 py-1 text-xs font-bold text-admin-muted-foreground">Demonstração</p>}
      <Controle key={produto.modo} produto={produto} demo={demo} />
      {(produto.tamanhos.length > 0 || produto.opcoes.length > 0) && (
        <div>
          <label htmlFor="ficha-parte" className={rotuloCampo}>Ficha de</label>
          <select id="ficha-parte" value={parte} onChange={(e) => setParte(e.target.value)} className={campoSelect}>
            <option value="base">{produto.tamanhos.length > 0 ? "Produto (tamanhos sem ficha própria)" : "Produto"}</option>
            {produto.tamanhos.map((t) => (
              <option key={t.id} value={`t:${t.id}`}>Tamanho {t.nome}</option>
            ))}
            {produto.opcoes.map((o) => (
              <option key={o.id} value={`o:${o.id}`}>Adicional {o.nome}</option>
            ))}
          </select>
        </div>
      )}
      <p className="text-xs text-admin-muted-foreground">
        {opcaoId ? "O que este adicional gasta, por unidade escolhida. Soma com a ficha do produto." : tamanhoId ? "O que uma unidade deste tamanho gasta. Se tiver linhas aqui, elas substituem a ficha do produto; sem linhas, vale a do produto." : "O que uma unidade vendida gasta. Num combo, coloque tudo que vai no combo."}
      </p>

      {!opcaoId && (
        <div>
          <label htmlFor="ficha-rende" className={rotuloCampo}>Esta receita rende quantas unidades?</label>
          <Input id="ficha-rende" inputMode="numeric" value={rendeTexto} onChange={(e) => setRendeTexto(e.target.value.replace(/\D/g, ""))} className="h-11" />
          <p className="mt-1 text-xs text-admin-muted-foreground">{rende > 1 ? `Escreva as quantidades da receita inteira. Cada venda desconta 1/${rende} delas.` : "Deixe 1 se as quantidades são de uma unidade só."}</p>
        </div>
      )}

      {daParte.length === 0 ? (
        <p className="rounded-lg bg-admin-muted p-4 text-sm text-admin-muted-foreground">Nenhum ingrediente nesta parte.</p>
      ) : (
        <ul className="space-y-3">
          {daParte.map((l) => {
            const ing = porId.get(l.ingredienteId);
            const n = lerNumero(l.quantidade);
            const q = ing && n !== null ? paraBase(n, l.unidade, ing.base) : null;
            return (
              <li key={l.chave} className="space-y-2 rounded-lg border border-admin-border p-3">
                <select aria-label="Ingrediente" value={l.ingredienteId} onChange={(e) => { const novo = porId.get(e.target.value); mudar(l.chave, { ingredienteId: e.target.value, unidade: novo && !UNIDADES[novo.base].includes(l.unidade) ? novo.base : l.unidade }); }} className={campoSelect}>
                  {dados.ingredientes.map((i) => (
                    <option key={i.id} value={i.id}>{i.nome}</option>
                  ))}
                </select>
                <div className="grid grid-cols-[minmax(0,1fr)_5rem_2.75rem] items-center gap-2">
                  <Input aria-label={`Quantidade de ${ing?.nome ?? "ingrediente"}`} inputMode="decimal" value={l.quantidade} onChange={(e) => mudar(l.chave, { quantidade: e.target.value })} placeholder="0" className="h-11 min-w-0" />
                  <select aria-label="Unidade" value={l.unidade} onChange={(e) => mudar(l.chave, { unidade: e.target.value as Unidade })} className={campoSelect}>
                    {UNIDADES[ing?.base ?? "g"].map((u) => (
                      <option key={u} value={u}>{simbolo(u)}</option>
                    ))}
                  </select>
                  <Button type="button" variant="ghost" size="icon" className="size-11 text-admin-destructive" aria-label={`Remover ${ing?.nome ?? "linha"}`} onClick={() => setLinhas((atual) => atual.filter((x) => x.chave !== l.chave))}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                <p className="flex justify-between text-xs text-admin-muted-foreground">
                  {rende > 1 && !l.opcaoId ? "Custo desta linha na receita" : "Custo desta linha"}
                  <b className="tabular-nums text-admin-foreground">{!ing || q === null ? "—" : ing.custo === null ? "sem custo" : formatMoney(ing.custo * q)}</b>
                </p>
              </li>
            );
          })}
        </ul>
      )}

      <Button
        type="button"
        variant="outline"
        className="h-11 w-full"
        onClick={() => {
          const livre = dados.ingredientes.find((i) => !daParte.some((l) => l.ingredienteId === i.id));
          if (!livre) return setErro("Todos os ingredientes cadastrados já estão nesta parte da ficha.");
          setErro(null);
          setLinhas((atual) => [...atual, { chave: crypto.randomUUID(), ingredienteId: livre.id, tamanhoId, opcaoId, quantidade: "", unidade: livre.base }]);
        }}
      >
        <Plus /> Adicionar ingrediente
      </Button>

      <div className="rounded-lg bg-admin-muted p-4">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm font-bold text-admin-foreground">{rende > 1 && !opcaoId ? "Custo por unidade" : "Custo dos ingredientes"}</span>
          <span className="text-lg font-extrabold tabular-nums text-admin-foreground">
            {linhasCalculo.length === 0 ? "—" : formatMoney(custo.centavos / 100)}
            {custo.semCusto.length > 0 && <span className="ml-1 text-xs font-bold text-admin-muted-foreground">(parcial)</span>}
          </span>
        </div>
        {custo.semCusto.length > 0 && <p className="mt-1 text-xs text-admin-muted-foreground">Sem custo informado: {custo.semCusto.join(", ")}. O total real é maior.</p>}
        <p className="mt-1 text-xs text-admin-muted-foreground">Não inclui embalagem, taxas nem outros custos.</p>
        {cap && !opcaoId && (
          <p className="mt-2 text-xs text-admin-foreground">
            Com o estoque de hoje: até <b>{cap.unidades}</b> {cap.unidades === 1 ? "unidade" : "unidades"}. Acaba primeiro: <b>{porId.get(cap.limitante)?.nome}</b>.
          </p>
        )}
      </div>

      {erro && <p role="alert" className="text-sm font-medium text-admin-destructive">{erro}</p>}
      <Button type="button" className="h-11 w-full" disabled={salvando} onClick={salvar}>
        {salvando ? "Salvando..." : "Salvar ficha"}
      </Button>
    </div>
  );
}

"use client";

// Aba "Estoque" de um produto: usada no diálogo do Cardápio e em Gestão > Estoque.
import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Switch } from "@/components/ui/shadcn/switch";
import { useToast } from "@/components/ui/toast/toast-context";
import { ativarEstoque, configurarEstoque, movimentarEstoque } from "@/lib/data/estoque-actions";
import { cn } from "@/lib/cn";
import type { ProdutoEstoque } from "@/lib/estoque/tipos";
import { SeloSituacao } from "./SeloSituacao";

export type AcaoEstoque = "entrada" | "ajuste" | "perda";

const acoes: Record<AcaoEstoque, { botao: string; campo: string; confirmar: string }> = {
  entrada: { botao: "Registrar entrada", campo: "Quantas unidades entraram", confirmar: "Confirmar entrada" },
  ajuste: { botao: "Conferir saldo", campo: "Quantas unidades você contou", confirmar: "Salvar contagem" },
  perda: { botao: "Registrar perda", campo: "Quantas unidades se perderam", confirmar: "Confirmar perda" },
};

function inteiro(texto: string): number | null {
  return /^\d+$/.test(texto.trim()) ? Number(texto.trim()) : null;
}

function Campo({ id, rotulo, ajuda, children }: { id: string; rotulo: string; ajuda?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
        {rotulo}
      </label>
      {children}
      {ajuda && <p className="mt-1 text-xs text-admin-muted-foreground">{ajuda}</p>}
    </div>
  );
}

export function EstoqueProduto({
  produto,
  acaoInicial = null,
}: {
  produto: ProdutoEstoque;
  acaoInicial?: AcaoEstoque | null;
}) {
  const router = useRouter();
  const { mostrarToast } = useToast();
  const [ligando, setLigando] = useState(false);
  const [contagem, setContagem] = useState("");
  const [minimo, setMinimo] = useState(produto.minimo?.toString() ?? "");
  const [prazo, setPrazo] = useState(produto.prazoDias?.toString() ?? "");
  const [acao, setAcao] = useState<AcaoEstoque | null>(acaoInicial);
  const [quantidade, setQuantidade] = useState("");
  const [motivo, setMotivo] = useState("");
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function executar(operacao: () => Promise<void>, sucesso: string) {
    setSalvando(true);
    setErro(null);
    try {
      await operacao();
      mostrarToast(sucesso);
      router.refresh();
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu pra salvar. Tente de novo.");
      return false;
    } finally {
      setSalvando(false);
    }
  }

  const min = minimo.trim() ? inteiro(minimo) : null;
  const dias = prazo.trim() ? inteiro(prazo) : null;
  const opcionaisValidos = (!minimo.trim() || min !== null) && (!prazo.trim() || (dias !== null && dias <= 365));

  async function ligar(e: FormEvent) {
    e.preventDefault();
    const n = inteiro(contagem);
    if (n === null) return setErro("Informe a contagem inicial em unidades inteiras.");
    if (!opcionaisValidos) return setErro("Mínimo e prazo precisam ser números inteiros.");
    await executar(() => ativarEstoque(produto.produtoId, n, min, dias), "Controle de estoque ligado");
  }

  async function movimentar(e: FormEvent) {
    e.preventDefault();
    if (!acao || salvando) return;
    const n = inteiro(quantidade);
    if (n === null || (n === 0 && acao !== "ajuste")) return setErro("Informe a quantidade em unidades inteiras.");
    const ok = await executar(() => movimentarEstoque(produto.produtoId, acao, n, motivo, chave), "Movimentação registrada");
    if (ok) {
      setAcao(null);
      setQuantidade("");
      setMotivo("");
      setChave(crypto.randomUUID());
    }
  }

  const camposOpcionais = (
    <div className="grid gap-4 sm:grid-cols-2">
      <Campo id="estoque-minimo" rotulo="Estoque mínimo (opcional)" ajuda="Avisa quando o disponível chegar aqui.">
        <Input id="estoque-minimo" inputMode="numeric" value={minimo} onChange={(e) => setMinimo(e.target.value)} placeholder="Ex: 10" className="h-11" />
      </Campo>
      <Campo id="estoque-prazo" rotulo="Prazo de reposição, em dias (opcional)" ajuda="Tempo entre pedir ao fornecedor e receber.">
        <Input id="estoque-prazo" inputMode="numeric" value={prazo} onChange={(e) => setPrazo(e.target.value)} placeholder="Ex: 3" className="h-11" />
      </Campo>
    </div>
  );

  const avisoErro = erro && (
    <p role="alert" className="text-sm font-medium text-admin-destructive">
      {erro}
    </p>
  );
  const escopo = produto.temTamanhos
    ? "Saldo do produto, somando todos os tamanhos. Complementos não são contados."
    : "Saldo do produto, em unidades. Complementos não são contados.";

  if (!produto.ativo) {
    return (
      <form onSubmit={ligar} className="space-y-4">
        <div className="flex items-center justify-between gap-3 rounded-lg bg-admin-muted px-3 py-3">
          <div>
            <span className="block text-sm font-semibold text-admin-foreground">Gerenciar estoque</span>
            <span className="block text-xs text-admin-muted-foreground">{ligando ? "Informe a contagem para ligar." : "Desligado: o produto vende normalmente, sem contar unidades."}</span>
          </div>
          <Switch aria-label="Gerenciar estoque" checked={ligando} onCheckedChange={setLigando} />
        </div>
        {ligando && (
          <>
            <p className="text-xs text-admin-muted-foreground">{escopo}</p>
            <Campo id="estoque-inicial" rotulo="Quantas unidades você tem agora?">
              <Input id="estoque-inicial" inputMode="numeric" value={contagem} onChange={(e) => setContagem(e.target.value)} placeholder="Ex: 48" className="h-11" />
            </Campo>
            {camposOpcionais}
            {avisoErro}
            <Button type="submit" disabled={salvando} className="h-11 w-full">
              {salvando ? "Ligando..." : "Ligar controle de estoque"}
            </Button>
          </>
        )}
      </form>
    );
  }

  const p = produto.previsao;
  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-admin-border p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-admin-muted-foreground">Disponível para vender</p>
            <p className={cn("text-3xl font-extrabold tabular-nums", produto.saldo < 0 ? "text-admin-destructive" : "text-admin-foreground")}>
              {p.disponivel} <span className="text-sm font-semibold text-admin-muted-foreground">un.</span>
            </p>
            {produto.reservado > 0 && (
              <p className="mt-1 text-xs text-admin-muted-foreground">
                {produto.saldo} em estoque, {produto.reservado} reservadas por pedidos aguardando pagamento
              </p>
            )}
          </div>
          <SeloSituacao situacao={p.situacao} />
        </div>
        <p className="mt-3 text-sm text-admin-foreground">{p.motivo}</p>
        {p.avisos.map((a) => (
          <p key={a} className="mt-1 text-xs text-admin-muted-foreground">
            {a}
          </p>
        ))}
        <p className="mt-3 text-xs text-admin-muted-foreground">{escopo} O saldo só muda por uma movimentação.</p>
      </div>

      {acao ? (
        <form onSubmit={movimentar} className="space-y-4 rounded-lg bg-admin-muted p-4">
          <Campo id="estoque-quantidade" rotulo={acoes[acao].campo}>
            <Input id="estoque-quantidade" inputMode="numeric" autoFocus value={quantidade} onChange={(e) => setQuantidade(e.target.value)} className="h-11 bg-admin-card" />
          </Campo>
          <Campo id="estoque-motivo" rotulo="Motivo (opcional)">
            <Input id="estoque-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} className="h-11 bg-admin-card" />
          </Campo>
          {avisoErro}
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="h-11" onClick={() => { setAcao(null); setErro(null); }}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvando} className="h-11 flex-1">
              {salvando ? "Salvando..." : acoes[acao].confirmar}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-3">
            {(Object.keys(acoes) as AcaoEstoque[]).map((k) => (
              <Button key={k} type="button" variant={k === "entrada" ? "default" : "outline"} className="h-11" onClick={() => { setAcao(k); setErro(null); }}>
                {acoes[k].botao}
              </Button>
            ))}
          </div>
          <div className="space-y-4 border-t border-admin-border pt-4">
            {camposOpcionais}
            {avisoErro}
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                className="h-11 flex-1"
                disabled={salvando}
                onClick={() =>
                  opcionaisValidos
                    ? executar(() => configurarEstoque(produto.produtoId, true, min, dias), "Mínimo e prazo salvos")
                    : setErro("Mínimo e prazo precisam ser números inteiros.")
                }
              >
                Salvar mínimo e prazo
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="h-11 text-admin-muted-foreground"
                disabled={salvando}
                onClick={() => executar(() => configurarEstoque(produto.produtoId, false, produto.minimo, produto.prazoDias), "Controle de estoque desligado")}
              >
                Desligar controle
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

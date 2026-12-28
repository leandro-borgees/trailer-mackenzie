"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Panel } from "@/components/admin/mesaviva/shared";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { formatMoney } from "@/lib/format";
import { numeroDigitado } from "@/lib/numero";
import { calcular, lucroNoPreco } from "@/lib/precificacao/calculo";

export interface ItemCalculo {
  chave: string;
  nome: string;
  /** centavos */
  preco: number;
  custo: number | null;
  origem: "ficha" | "digitado" | null;
  falta: string[];
}

const texto = (centavos: number) => (centavos / 100).toFixed(2).replace(".", ",");
const reais = (centavos: number) => formatMoney(centavos / 100);

function Campo({ id, rotulo, valor, mudar, ajuda }: { id: string; rotulo: string; valor: string; mudar: (v: string) => void; ajuda?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      <Input id={id} inputMode="decimal" value={valor} onChange={(e) => mudar(e.target.value)} className="h-11 tabular-nums" placeholder="0" />
      {ajuda && <p className="text-xs text-admin-muted-foreground">{ajuda}</p>}
    </div>
  );
}

export function Calculadora({ lojaSlug, itens }: { lojaSlug: string; itens: ItemCalculo[] }) {
  const [chave, setChave] = useState("");
  const [ingredientes, setIngredientes] = useState("");
  const [embalagem, setEmbalagem] = useState("");
  const [outros, setOutros] = useState("");
  const [fixo, setFixo] = useState("");
  const [unidades, setUnidades] = useState("");
  const [taxa, setTaxa] = useState("");
  const [margem, setMargem] = useState("30");
  const item = itens.find((i) => i.chave === chave) ?? null;
  const chaveFixos = `mv-calc:${lojaSlug}`;

  // custos fixos, taxa e margem mudam pouco: ficam guardados neste aparelho
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(chaveFixos) ?? "null");
      if (!s) return;
      /* eslint-disable react-hooks/set-state-in-effect -- leitura única do aparelho após hidratar */
      setFixo(s.fixo ?? "");
      setUnidades(s.unidades ?? "");
      setTaxa(s.taxa ?? "");
      setMargem(s.margem ?? "30");
      /* eslint-enable react-hooks/set-state-in-effect */
    } catch {}
  }, [chaveFixos]);
  const guardar = (campo: string, mudar: (v: string) => void) => (v: string) => {
    mudar(v);
    try {
      localStorage.setItem(chaveFixos, JSON.stringify({ fixo, unidades, taxa, margem, [campo]: v }));
    } catch {}
  };

  const escolher = (k: string) => {
    setChave(k);
    const i = itens.find((x) => x.chave === k);
    setIngredientes(i?.custo != null ? texto(i.custo) : "");
    setEmbalagem("");
    setOutros("");
  };

  const entrada = {
    ingredientes: Math.round(numeroDigitado(ingredientes) * 100),
    embalagem: Math.round(numeroDigitado(embalagem) * 100),
    outros: Math.round(numeroDigitado(outros) * 100),
    fixoMensal: Math.round(numeroDigitado(fixo) * 100),
    unidadesMes: numeroDigitado(unidades),
    taxaPct: numeroDigitado(taxa),
    margemPct: numeroDigitado(margem),
  };
  const r = calcular(entrada);
  // numeroDigitado trata negativo como zero: sem este aviso o preço sairia errado em silêncio
  const negativo = [ingredientes, embalagem, outros, fixo, unidades, taxa, margem].some((v) => v.includes("-"));
  // sem o custo dos ingredientes não há preço: campo vazio não é custo zero
  const temCusto = ingredientes.trim() !== "" && !negativo;
  const hoje = item && temCusto ? lucroNoPreco(item.preco, r.custoUnidade, entrada.taxaPct) : null;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
      <Panel className="space-y-5 p-4 md:p-5">
        <div className="space-y-1.5">
          <Label htmlFor="produto">Produto</Label>
          <select id="produto" value={chave} onChange={(e) => escolher(e.target.value)} className="h-11 w-full rounded-lg border border-admin-input bg-admin-card px-3 text-base">
            <option value="">Produto novo ou avulso</option>
            {itens.map((i) => (
              <option key={i.chave} value={i.chave}>
                {i.nome}
              </option>
            ))}
          </select>
          {item && (
            <p className="text-xs text-admin-muted-foreground">
              Preço hoje: {reais(item.preco)}.{" "}
              {item.origem === "ficha" ? "Custo trazido da ficha técnica." : item.origem === "digitado" ? "Custo trazido de Promoções: já inclui a embalagem e os outros custos digitados lá, não repita." : item.falta.length ? `Falta o custo de: ${item.falta.join(", ")}.` : "Sem custo cadastrado: digite abaixo."}
            </p>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo id="ing" rotulo="Ingredientes (R$)" valor={ingredientes} mudar={setIngredientes} />
          <Campo id="emb" rotulo="Embalagem (R$)" valor={embalagem} mudar={setEmbalagem} />
          <Campo id="out" rotulo="Outros por unidade (R$)" valor={outros} mudar={setOutros} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo id="margem" rotulo="Lucro que você quer (%)" valor={margem} mudar={guardar("margem", setMargem)} />
          <Campo id="taxa" rotulo="Taxa de pagamento ou canal (%)" valor={taxa} mudar={guardar("taxa", setTaxa)} />
        </div>
        <details className="rounded-lg border border-admin-border">
          <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-2 px-3 text-sm font-bold">
            Custos fixos do mês
            {(fixo || unidades) && <span className="font-semibold text-admin-muted-foreground tabular-nums">R$ {fixo || "0"} em {unidades || "0"} unidades</span>}
          </summary>
          <div className="grid gap-4 p-3 pt-1 sm:grid-cols-2">
            <Campo id="fixo" rotulo="Custos fixos do mês (R$)" valor={fixo} mudar={guardar("fixo", setFixo)} />
            <Campo id="uni" rotulo="Unidades vendidas no mês" valor={unidades} mudar={guardar("unidades", setUnidades)} />
          </div>
        </details>
      </Panel>

      <div className="space-y-4 rounded-mv border border-admin-border border-t-4 border-t-botao bg-admin-card p-4 text-admin-foreground shadow-(--mv-sombra) max-lg:order-first md:p-5 lg:sticky lg:top-24">
        <div>
          <p className="text-sm font-bold text-admin-muted-foreground">Preço sugerido</p>
          <p className="text-4xl font-extrabold text-navy tabular-nums">{!temCusto || r.precoSugerido === null ? "—" : reais(r.precoSugerido)}</p>
          {negativo ? <p role="alert" className="text-sm font-bold">Não use valores negativos.</p> : !temCusto && <p className="text-sm text-admin-muted-foreground">Informe o custo dos ingredientes.</p>}
          {temCusto && r.precoSugerido === null && <p role="alert" className="text-sm font-bold">Taxa mais lucro chegam a 100% ou mais. Reduza um dos dois.</p>}
        </div>
        <dl className="space-y-1.5 text-sm tabular-nums">
          <div className="flex justify-between gap-3"><dt>Custo por unidade</dt><dd className="font-bold">{temCusto ? reais(r.custoUnidade) : "—"}</dd></div>
          <div className="flex justify-between gap-3"><dt>Parte dos custos fixos</dt><dd className="font-bold">{reais(r.rateio)}</dd></div>
          {temCusto && r.precoSugerido !== null && (
            <div className="flex justify-between gap-3"><dt>Sobra no preço sugerido</dt><dd className="font-bold">{reais(lucroNoPreco(r.precoSugerido, r.custoUnidade, entrada.taxaPct).lucro)}</dd></div>
          )}
        </dl>
        {hoje && item && (
          <div className="border-t border-admin-border pt-3 text-sm">
            <p className="font-bold">No preço de hoje ({reais(item.preco)})</p>
            <p className={hoje.lucro < 0 ? "font-bold text-sit-erro" : ""}>
              {hoje.lucro < 0 ? "Prejuízo" : "Sobra"} de {reais(Math.abs(hoje.lucro))} por unidade
              {hoje.margemPct !== null && ` (${Math.round(hoje.margemPct)}%)`}.
            </p>
          </div>
        )}
        <Link href={`/l/${lojaSlug}/gestao/cardapio`} className="flex h-11 items-center justify-center rounded-lg bg-(--mv-aceitar) text-sm font-extrabold text-navy no-underline">
          Mudar preço no Cardápio
        </Link>
      </div>
    </div>
  );
}

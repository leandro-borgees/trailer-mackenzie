"use client";

import { useState } from "react";
import { Button } from "@/components/ui/shadcn/button";
import { formatMoney } from "@/lib/format";
import { numeroDigitado } from "@/lib/numero";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { createClient } from "@/lib/supabase/client";
import { modoDemo } from "@/lib/mock/demo/modo";
import type { CupomCodigo } from "@/lib/fidelidade/codigos";
import { textoDoCupom } from "@/lib/fidelidade/calculo";

const VAZIO = { codigo: "", tipo: "valor", valor: "", minimo: "0", validade: "", total: "", cliente: "1", produto: "", primeira: "", vitrine: "" };
const campo = "mt-1 h-11 w-full rounded-md border border-admin-input bg-card px-3 tabular-nums";

// AAAA-MM-DD do vencimento, no fuso de Brasília (inverso de "${validade}T23:59:59-03:00").
function dataSPInput(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
}

export function CuponsCodigo({ lojaId, iniciais, produtos }: { lojaId: string; iniciais: CupomCodigo[] | null; produtos: { id: string; nome: string }[] }) {
  const [lista, setLista] = useState(iniciais);
  const [f, setF] = useState(VAZIO);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [aviso, setAviso] = useState("");
  const [salvando, setSalvando] = useState(false);

  if (!lista) return <p className="text-sm">Cupons com código indisponíveis por enquanto.</p>;
  const semBanco = !isSupabaseConfigured || modoDemo;

  // Cupom não tem tela de exclusão (mantém o histórico de uso) — só editar ou desativar. O código
  // não muda na edição: já pode estar divulgado/impresso, trocar confundiria quem já tem ele.
  function iniciarEdicao(c: CupomCodigo) {
    setEditandoId(c.id);
    setF({
      codigo: c.codigo,
      tipo: c.tipo,
      valor: c.tipo === "frete" || c.tipo === "brinde" ? "" : String(c.valor),
      minimo: String(c.minimo_produtos),
      validade: dataSPInput(c.expira_em),
      total: c.limite_total != null ? String(c.limite_total) : "",
      cliente: String(c.limite_por_cliente),
      produto: c.produto_id ?? "",
      primeira: c.so_primeira_compra ? "1" : "",
      vitrine: c.no_cardapio ? "1" : "",
    });
    setAviso("");
  }

  function cancelarEdicao() {
    setEditandoId(null);
    setF(VAZIO);
    setAviso("");
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const codigo = f.codigo.trim().toUpperCase();
    const valor = numeroDigitado(f.valor);
    const minimo = numeroDigitado(f.minimo || "0");
    const limiteTotal = f.total.trim() ? Number(f.total) : null;
    const porCliente = Number(f.cliente);
    if (!/^[A-Z0-9]{3,20}$/.test(codigo)) return setAviso("O código usa de 3 a 20 letras ou números, sem espaço.");
    const semValor = f.tipo === "frete" || f.tipo === "brinde";
    if (f.tipo === "brinde" && !f.produto) return setAviso("Escolha o produto do brinde.");
    if (!semValor && (f.tipo === "percentual" ? !(Number.isInteger(valor) && valor >= 1 && valor <= 90) : !(valor > 0 && valor <= 500)))
      return setAviso(f.tipo === "percentual" ? "Use um percentual inteiro de 1 a 90." : "Use um valor de até R$ 500.");
    if (!(minimo >= 0)) return setAviso("Confira o mínimo em produtos.");
    // vale até o fim do dia escolhido, no horário de Brasília
    const expira = new Date(`${f.validade}T23:59:59-03:00`);
    if (!f.validade || !(expira.getTime() > Date.now())) return setAviso("Escolha a validade, a partir de hoje.");
    if (limiteTotal != null && !(Number.isInteger(limiteTotal) && limiteTotal > 0)) return setAviso("Confira o limite total.");
    if (!(Number.isInteger(porCliente) && porCliente >= 1 && porCliente <= 100)) return setAviso("Usos por cliente: de 1 a 100.");

    const campos = { tipo: f.tipo as CupomCodigo["tipo"], valor: semValor ? 0 : valor, produto_id: f.tipo === "brinde" ? f.produto : null, so_primeira_compra: !!f.primeira, no_cardapio: !!f.vitrine, minimo_produtos: minimo, expira_em: expira.toISOString(), limite_total: limiteTotal, limite_por_cliente: porCliente };
    setSalvando(true);

    if (editandoId) {
      if (!semBanco) {
        const { error } = await createClient().from("cupom_codigos").update(campos).eq("id", editandoId);
        if (error) {
          setSalvando(false);
          return setAviso("Não foi possível salvar. Tente de novo.");
        }
      }
      setSalvando(false);
      setLista((l) => (l ?? []).map((x) => (x.id === editandoId ? { ...x, ...campos } : x)));
      setEditandoId(null);
      setF(VAZIO);
      setAviso(`Cupom ${codigo} atualizado.`);
      return;
    }

    const novo = { codigo, ativo: true, ...campos };
    let id: string = crypto.randomUUID();
    if (!semBanco) {
      const { data, error } = await createClient().from("cupom_codigos").insert({ loja_id: lojaId, ...novo }).select("id").single();
      if (error) {
        setSalvando(false);
        return setAviso(error.code === "23505" ? "Já existe um cupom com este código." : "Não foi possível criar. Tente de novo.");
      }
      id = data.id;
    }
    setSalvando(false);
    setLista((l) => [{ id, usados: 0, ...novo }, ...(l ?? [])]);
    setF(VAZIO);
    setAviso(`Cupom ${codigo} criado.`);
  }

  async function alternar(c: CupomCodigo) {
    if (!semBanco) {
      const { error } = await createClient().from("cupom_codigos").update({ ativo: !c.ativo }).eq("id", c.id);
      if (error) return setAviso("Não foi possível mudar o cupom. Tente de novo.");
    }
    setLista((l) => (l ?? []).map((x) => (x.id === c.id ? { ...x, ativo: !c.ativo } : x)));
  }

  const texto = (k: keyof typeof VAZIO, rotulo: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="text-sm font-medium">
      {rotulo}
      <input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={campo} {...props} />
    </label>
  );

  return (
    <section className="max-w-xl space-y-4">
      <h2 className="text-lg font-extrabold">Cupons com código</h2>
      <form onSubmit={salvar} className="grid gap-3 sm:grid-cols-2">
        {editandoId && <p className="sm:col-span-2 text-sm font-semibold">Editando o cupom {f.codigo}</p>}
        {texto("codigo", "Código", { maxLength: 20, autoCapitalize: "characters", placeholder: "BEMVINDO10", disabled: !!editandoId, readOnly: !!editandoId })}
        <label className="text-sm font-medium">
          Tipo de desconto
          <select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} className={campo}>
            <option value="valor">Valor em reais</option>
            <option value="percentual">Percentual</option>
            <option value="frete">Frete grátis</option>
            <option value="brinde">Brinde (um item grátis)</option>
          </select>
        </label>
        {(f.tipo === "valor" || f.tipo === "percentual") && texto("valor", f.tipo === "percentual" ? "Desconto (%)" : "Desconto (R$)", { inputMode: "decimal" })}
        {f.tipo === "brinde" && (
          <label className="text-sm font-medium">
            Produto de brinde
            <select value={f.produto} onChange={(e) => setF({ ...f, produto: e.target.value })} className={campo}>
              <option value="">Escolha</option>
              {produtos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </label>
        )}
        {texto("minimo", "Mínimo em produtos (R$)", { inputMode: "decimal" })}
        {texto("validade", "Vale até", { type: "date" })}
        {texto("total", "Limite total de usos (vazio = sem limite)", { inputMode: "numeric" })}
        {texto("cliente", "Usos por cliente", { inputMode: "numeric" })}
        {([["primeira", "Só na primeira compra"], ["vitrine", "Mostrar no cardápio"]] as const).map(([k, rotulo]) => (
          <label key={k} className="flex min-h-11 items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="size-5" checked={!!f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked ? "1" : "" })} />
            {rotulo}
          </label>
        ))}
        <div className="flex items-end gap-2">
          <Button type="submit" className="min-h-11" disabled={salvando}>
            {salvando ? "Salvando..." : editandoId ? "Salvar alterações" : "Criar cupom"}
          </Button>
          {editandoId && (
            <Button type="button" variant="outline" className="min-h-11" onClick={cancelarEdicao} disabled={salvando}>
              Cancelar
            </Button>
          )}
        </div>
      </form>
      <p className="text-sm text-muted-foreground">Um cupom por pedido, só no TeiFood. Desconto e brinde não somam com promoção; o brinde precisa estar no carrinho.</p>
      {aviso && (
        <p role="status" className="text-sm font-semibold">
          {aviso}
        </p>
      )}
      <ul className="divide-y divide-admin-border">
        {lista.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0 text-sm">
              <p className="font-semibold break-all">
                {c.codigo} · {textoDoCupom({ tipo: c.tipo, percentual: c.tipo === "percentual", valor: c.valor, produto: produtos.find((p) => p.id === c.produto_id)?.nome }, formatMoney)}
              </p>
              <p className="text-muted-foreground tabular-nums">
                Até {new Date(c.expira_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} · {c.usados}
                {c.limite_total ? ` de ${c.limite_total}` : ""} {c.usados === 1 ? "uso" : "usos"}
                {c.minimo_produtos > 0 ? ` · mínimo ${formatMoney(c.minimo_produtos)}` : ""}
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="min-h-11" onClick={() => iniciarEdicao(c)}>
                Editar
              </Button>
              <Button variant="outline" className="min-h-11" onClick={() => alternar(c)}>
                {c.ativo ? "Desativar" : "Ativar"}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

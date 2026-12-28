"use client";

import { cn } from "@/lib/cn";
import { useState } from "react";
import { Button } from "@/components/ui/shadcn/button";
import { Indicadores } from "@/components/admin/mesaviva/shared";
import { Bloco, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { Campo, campo, useGravar } from "@/components/admin/visoes/forms";
import { atualizarLancamento, criarLancamento } from "@/lib/data/operacao-client";
import { CATEGORIA_INSUMOS, situacaoDoLancamento, type Lancamento } from "@/lib/operacao/analise";
import { formatMoney } from "@/lib/format";
import { numeroDigitado } from "@/lib/numero";

const CATEGORIAS = ["Aluguel", "Energia e água", "Equipe", "Embalagens", "Marketing", "Impostos e taxas", "Manutenção", "Entrega", CATEGORIA_INSUMOS, "Outras despesas", "Outras receitas"];
const ROTULO = { aberto: "A vencer", vencido: "Vencido", pago: "Pago", cancelado: "Cancelado" };
const dataBr = (d: string) => d.split("-").reverse().join("/");

export function ContasView({ lojaId, demo, lancamentos, hoje }: { lojaId: string; demo: boolean; lancamentos: Lancamento[]; hoje: string }) {
  const { gravar, ocupado, mensagem } = useGravar(demo);
  const inicial = { tipo: "despesa", categoria: CATEGORIAS[0], descricao: "", valor: "", vencimento: hoje, pago: false };
  const [f, setF] = useState(inicial);
  const [erro, setErro] = useState("");
  const [novo, setNovo] = useState(false);
  const [filtro, setFiltro] = useState<"abertos" | "pagos" | "todos">("abertos");
  const comSituacao = lancamentos.map((l) => ({ ...l, situacao: situacaoDoLancamento(l, hoje) }));
  const soma = (cond: (l: (typeof comSituacao)[number]) => boolean) => comSituacao.filter(cond).reduce((s, l) => s + l.valor, 0);
  const visiveis = comSituacao
    .filter((l) => (filtro === "todos" ? true : filtro === "pagos" ? l.situacao === "pago" : l.situacao === "aberto" || l.situacao === "vencido"))
    .sort((a, b) => (filtro === "abertos" ? a.vencimento.localeCompare(b.vencimento) : b.vencimento.localeCompare(a.vencimento)));

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const valor = f.valor.includes("-") ? 0 : numeroDigitado(f.valor);
    if (!(valor > 0)) return setErro("O valor precisa ser um número maior que zero.");
    setErro("");
    if (await gravar(() => criarLancamento(lojaId, { tipo: f.tipo, categoria: f.categoria, descricao: f.descricao.trim(), valor, vencimento: f.vencimento, pago_em: f.pago ? f.vencimento : null }), "Lançamento salvo.")) {
      setF(inicial);
      setNovo(false);
    }
  }

  return (
    <div className="space-y-6">
      {mensagem}
      <Indicadores
        itens={[
          { rotulo: "A pagar", valor: formatMoney(soma((l) => l.tipo === "despesa" && (l.situacao === "aberto" || l.situacao === "vencido"))) },
          { rotulo: "Vencido", valor: formatMoney(soma((l) => l.tipo === "despesa" && l.situacao === "vencido")), situacao: comSituacao.some((l) => l.situacao === "vencido") ? "erro" : undefined },
          { rotulo: "A receber (manual)", valor: formatMoney(soma((l) => l.tipo === "receita" && (l.situacao === "aberto" || l.situacao === "vencido"))) },
        ]}
      />
      {!novo ? (
        <Button variant="aceitar" className="h-11" onClick={() => setNovo(true)}>
          + Nova conta
        </Button>
      ) : (
      <Bloco titulo="Nova conta" acao={<Button variant="ghost" className="h-11" onClick={() => setNovo(false)}>Fechar</Button>} detalhe="Registro para o seu controle: não move dinheiro. Vendas do sistema já entram sozinhas, não lance de novo.">
        <form onSubmit={salvar} className="grid items-end gap-4 md:grid-cols-3 xl:grid-cols-6">
          <Campo rotulo="Tipo">
            <select className={campo} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value, categoria: e.target.value === "receita" ? "Outras receitas" : CATEGORIAS[0] })}>
              <option value="despesa">Despesa</option>
              <option value="receita">Receita</option>
            </select>
          </Campo>
          <Campo rotulo="Categoria">
            <select className={campo} value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>
              {CATEGORIAS.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Descrição" className="xl:col-span-2"><input required maxLength={160} className={campo} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Campo>
          <Campo rotulo="Valor (R$)"><input required inputMode="decimal" className={campo} value={f.valor} onChange={(e) => { setF({ ...f, valor: e.target.value }); setErro(""); }} /></Campo>
          <Campo rotulo="Vencimento"><input required type="date" className={campo} value={f.vencimento} onChange={(e) => setF({ ...f, vencimento: e.target.value })} /></Campo>
          <label className="flex min-h-11 items-center gap-2 text-sm font-bold">
            <input type="checkbox" className="size-5 accent-(--mv-acao)" checked={f.pago} onChange={(e) => setF({ ...f, pago: e.target.checked })} /> Já pago
          </label>
          <Button type="submit" className="h-11" disabled={ocupado}>Lançar</Button>
          {erro && <p role="alert" className="text-sm font-bold text-sit-erro md:col-span-3 xl:col-span-6">{erro}</p>}
        </form>
      </Bloco>
      )}
      <Bloco
        titulo="Lançamentos"
        acao={
          <select aria-label="Mostrar" className={cn(campo, "w-auto")} value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)}>
            <option value="abertos">Em aberto</option>
            <option value="pagos">Pagos</option>
            <option value="todos">Todos</option>
          </select>
        }
      >
        {visiveis.length === 0 ? (
          <Vazio>Nenhum lançamento aqui.</Vazio>
        ) : (
          <ul className={listaCls}>
            {visiveis.slice(0, 200).map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{l.descricao}</span>
                  <span className="block text-sm text-admin-muted-foreground">{l.categoria} · vence {dataBr(l.vencimento)} · <span className={l.situacao === "vencido" ? "font-bold text-sit-erro" : ""}>{ROTULO[l.situacao]}</span></span>
                </span>
                <span className="font-bold tabular-nums">{l.tipo === "despesa" ? "− " : "+ "}{formatMoney(l.valor)}</span>
                {l.situacao !== "cancelado" && (
                  <span className="flex gap-2">
                    <Button variant="outline" className="h-11" disabled={ocupado} onClick={() => gravar(() => atualizarLancamento(lojaId, l.id, { pago_em: l.pago_em ? null : hoje }), l.pago_em ? "Voltou para em aberto." : "Marcado como pago hoje.")}>{l.pago_em ? "Reabrir" : "Marcar pago"}</Button>
                    <Button variant="ghost" className="h-11" disabled={ocupado} onClick={() => window.confirm("Cancelar este lançamento?") && gravar(() => atualizarLancamento(lojaId, l.id, { cancelado_em: new Date().toISOString() }), "Lançamento cancelado.")}>Cancelar</Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Bloco>
    </div>
  );
}

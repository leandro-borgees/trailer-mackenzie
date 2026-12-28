"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Button } from "@/components/ui/shadcn/button";
import { SearchBox } from "@/components/admin/mesaviva/shared";
import { linkWhatsapp } from "@/lib/loja/whatsapp-link";
import { Bloco, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { Campo, campo, useGravar } from "@/components/admin/visoes/forms";
import { cancelarCompra, receberCompra, salvarCompra, salvarFornecedor } from "@/lib/data/operacao-client";
import type { Compra, Fornecedor } from "@/lib/data/operacao";
import { formatMoney } from "@/lib/format";
import { numeroDigitado } from "@/lib/numero";

export interface ItemComprável {
  id: string;
  tipo: "ingrediente" | "produto";
  nome: string;
  unidades: string[];
}

// sinal ou letra vira NaN (erro na tela); "1.5" é um e meio, "1.250,5" é mil duzentos e cinquenta e meio
const numero = (t: string) => (/^\s*\d[\d.]*(,\d+)?\s*$/.test(t) ? numeroDigitado(t) : NaN);
const dataBr = (d: string) => d.split("-").reverse().join("/");
const total = (c: Compra) => c.itens.reduce((s, i) => s + (i.custo_total ?? 0), 0);

export function Compras({ lojaId, demo, itens, fornecedores, compras, hoje }: { lojaId: string; demo: boolean; itens: ItemComprável[]; fornecedores: Fornecedor[]; compras: Compra[]; hoje: string }) {
  const { gravar, ocupado, mensagem } = useGravar(demo);
  // o id nasce aqui: tocar duas vezes em salvar não cria duas compras
  const [id, setId] = useState(() => crypto.randomUUID());
  const [fornecedor, setFornecedor] = useState("");
  const [data, setData] = useState(hoje);
  const [referencia, setReferencia] = useState("");
  const vazio = { item: "", quantidade: "", unidade: "", custo: "" };
  const [linhas, setLinhas] = useState([vazio]);
  const [atualizarCusto, setAtualizarCusto] = useState(true);
  const [lancar, setLancar] = useState<"nao" | "pagar" | "pago">("pagar");
  const [vencimento, setVencimento] = useState(hoje);
  const [aberto, setAberto] = useState(false);
  const [entrando, setEntrando] = useState<Compra | null>(null);
  const porId = new Map(itens.map((i) => [i.id, i]));
  const nomeFornecedor = (f: string | null) => fornecedores.find((x) => x.id === f)?.nome ?? "Sem fornecedor";
  const mudar = (n: number, parte: Partial<typeof vazio>) => setLinhas((v) => v.map((l, i) => (i === n ? { ...l, ...parte } : l)));

  function limpar() {
    setId(crypto.randomUUID());
    setFornecedor("");
    setReferencia("");
    setLinhas([vazio]);
  }

  function fechar() {
    limpar();
    setAberto(false);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const enviar = async () => {
      const corpo = linhas
        .filter((l) => l.item)
        .map((l) => {
          const item = porId.get(l.item)!;
          const quantidade = numero(l.quantidade);
          if (!(quantidade > 0)) throw new Error(`${item.nome}: a quantidade precisa ser um número maior que zero.`);
          if (item.tipo === "produto" && !Number.isInteger(quantidade)) throw new Error(`${item.nome}: entra em unidades inteiras.`);
          const custo = l.custo.trim() ? numero(l.custo) : null;
          if (custo !== null && !(custo >= 0)) throw new Error(`${item.nome}: o valor total precisa ser um número, sem sinal.`);
          return {
            [item.tipo === "ingrediente" ? "ingrediente_id" : "produto_id"]: l.item,
            quantidade,
            unidade: l.unidade || item.unidades[0],
            custo_total: custo,
          };
        });
      await salvarCompra(lojaId, id, { fornecedor_id: fornecedor || null, data, referencia, itens: corpo });
    };
    if (await gravar(enviar, "Rascunho salvo. Confira e dê a entrada na lista abaixo.")) fechar();
  }

  function editar(c: Compra) {
    setId(c.id);
    setFornecedor(c.fornecedor_id ?? "");
    setData(c.data);
    setReferencia(c.referencia ?? "");
    setLinhas(c.itens.map((i) => ({ item: i.ingrediente_id ?? i.produto_id ?? "", quantidade: String(i.quantidade).replace(".", ","), unidade: i.unidade, custo: i.custo_total === null ? "" : String(i.custo_total).replace(".", ",") })));
    setAberto(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="space-y-6">
      {mensagem}
      {!aberto && (
        <Button variant="aceitar" className="h-11 rounded-full px-5" onClick={() => setAberto(true)}>
          <Plus /> Nova compra
        </Button>
      )}
      {aberto && (
      <Bloco titulo="Registrar compra" detalhe="Salvar cria um rascunho. O estoque só muda quando você der a entrada.">
        {itens.length === 0 ? (
          <Vazio>Cadastre ingredientes (ou ligue o controle de estoque de um produto) antes de registrar compras.</Vazio>
        ) : (
          <form onSubmit={salvar} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-3">
              <Campo rotulo="Fornecedor">
                <select className={campo} value={fornecedor} onChange={(e) => setFornecedor(e.target.value)}>
                  <option value="">Sem fornecedor</option>
                  {fornecedores.filter((f) => f.ativo).map((f) => (
                    <option key={f.id} value={f.id}>{f.nome}</option>
                  ))}
                </select>
              </Campo>
              <Campo rotulo="Data"><input type="date" required className={campo} value={data} onChange={(e) => setData(e.target.value)} /></Campo>
              <Campo rotulo="Nota ou referência"><input className={campo} maxLength={120} value={referencia} onChange={(e) => setReferencia(e.target.value)} /></Campo>
            </div>
            {linhas.map((l, n) => (
              <div key={n} className="grid grid-cols-2 gap-3 rounded-lg bg-admin-muted p-3 md:grid-cols-[minmax(0,3fr)_1fr_1fr_1fr_auto]">
                <Campo rotulo="Item" className="col-span-2 md:col-span-1">
                  <select className={campo} required={n === 0} value={l.item} onChange={(e) => mudar(n, { item: e.target.value, unidade: porId.get(e.target.value)?.unidades[0] ?? "" })}>
                    <option value="">Escolha</option>
                    {itens.map((i) => (
                      <option key={i.id} value={i.id}>{i.nome}</option>
                    ))}
                  </select>
                </Campo>
                <Campo rotulo="Quantidade"><input inputMode="decimal" required={!!l.item} className={campo} value={l.quantidade} onChange={(e) => mudar(n, { quantidade: e.target.value })} /></Campo>
                <Campo rotulo="Unidade">
                  <select className={campo} value={l.unidade} onChange={(e) => mudar(n, { unidade: e.target.value })}>
                    {(porId.get(l.item)?.unidades ?? []).map((u) => (
                      <option key={u}>{u}</option>
                    ))}
                  </select>
                </Campo>
                <Campo rotulo="Valor total (R$)"><input inputMode="decimal" className={campo} value={l.custo} onChange={(e) => mudar(n, { custo: e.target.value })} /></Campo>
                <Button type="button" variant="ghost" className="h-11 self-end" disabled={linhas.length === 1} onClick={() => setLinhas((v) => v.filter((_, i) => i !== n))}>Tirar</Button>
              </div>
            ))}
            <div className="flex flex-wrap gap-3">
              <Button type="button" variant="outline" className="h-11" onClick={() => setLinhas((v) => [...v, vazio])}>Adicionar item</Button>
              <Button type="submit" className="h-11" disabled={ocupado}>Salvar rascunho</Button>
              <Button type="button" variant="ghost" className="h-11" onClick={fechar}>Cancelar</Button>
            </div>
          </form>
        )}
      </Bloco>
      )}
      <Bloco titulo="Compras" detalhe="As 100 mais recentes.">
        {compras.length === 0 ? (
          <Vazio>Nenhuma compra registrada. A primeira é lançada no formulário acima.</Vazio>
        ) : (
          <ul className={listaCls}>
            {compras.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{nomeFornecedor(c.fornecedor_id)} · {dataBr(c.data)}{c.referencia ? ` · ${c.referencia}` : ""}</span>
                  <span className="block text-sm text-admin-muted-foreground">
                    {c.itens.map((i) => `${String(i.quantidade).replace(".", ",")} ${i.unidade} de ${porId.get(i.ingrediente_id ?? i.produto_id ?? "")?.nome ?? "item removido"}`).join(", ")}
                  </span>
                </span>
                <span className="font-bold tabular-nums">{c.itens.some((i) => i.custo_total !== null) ? formatMoney(total(c)) : "valor não informado"}</span>
                {c.status === "rascunho" ? (
                  <span className="flex gap-2">
                    <Button variant="outline" className="h-11" disabled={ocupado} onClick={() => setEntrando(c)}>Dar entrada</Button>
                    <Button variant="outline" className="h-11" onClick={() => editar(c)}>Editar</Button>
                    <Button variant="ghost" className="h-11" disabled={ocupado} onClick={() => window.confirm("Cancelar este rascunho?") && gravar(() => cancelarCompra(c.id), "Rascunho cancelado.")}>Cancelar</Button>
                  </span>
                ) : (
                  <span className={c.status === "recebida" ? "rounded-md bg-sit-pronto-suave px-2 py-1 text-xs font-bold text-sit-pronto" : "rounded-md bg-admin-muted px-2 py-1 text-xs font-bold"}>{c.status === "recebida" ? "Recebida" : "Cancelada"}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Bloco>
      <Dialog open={!!entrando} onOpenChange={(v) => !v && setEntrando(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Dar entrada</DialogTitle>
            <DialogDescription>{entrando && `${nomeFornecedor(entrando.fornecedor_id)} · ${dataBr(entrando.data)}`}</DialogDescription>
          </DialogHeader>
        <div className="grid gap-3">
            <label className="flex min-h-11 items-center gap-2 text-sm font-bold">
              <input type="checkbox" className="size-5 accent-(--mv-acao)" checked={atualizarCusto} onChange={(e) => setAtualizarCusto(e.target.checked)} />
              Atualizar o custo do ingrediente na entrada
            </label>
            <Campo rotulo="No financeiro">
              <select className={campo} value={lancar} onChange={(e) => setLancar(e.target.value as typeof lancar)}>
                <option value="pagar">Lançar como conta a pagar</option>
                <option value="pago">Lançar como já paga</option>
                <option value="nao">Não lançar</option>
              </select>
            </Campo>
            {lancar !== "nao" && (
              <Campo rotulo={lancar === "pago" ? "Data do pagamento" : "Vencimento"}><input type="date" className={campo} value={vencimento} onChange={(e) => setVencimento(e.target.value)} /></Campo>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setEntrando(null)}>Voltar</Button>
            <Button
              variant="aceitar"
              className="h-11"
              disabled={ocupado}
              onClick={async () => {
                await gravar(() => receberCompra(entrando!.id, atualizarCusto, lancar === "nao" ? null : vencimento, lancar === "pago"), "Entrada feita: saldo atualizado.");
                setEntrando(null);
              }}
            >
              Dar entrada
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function Fornecedores({ lojaId, demo, fornecedores }: { lojaId: string; demo: boolean; fornecedores: Fornecedor[] }) {
  const { gravar, ocupado, mensagem } = useGravar(demo);
  const vazio = { id: undefined as string | undefined, nome: "", contato: "", prazo: "", ativo: true };
  const [f, setF] = useState(vazio);
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const achados = fornecedores.filter((x) => x.nome.toLocaleLowerCase("pt-BR").includes(busca.trim().toLocaleLowerCase("pt-BR")));
  const fechar = () => {
    setF(vazio);
    setAberto(false);
  };
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const prazo = f.prazo.trim() ? Math.round(numero(f.prazo)) : null;
    if (await gravar(() => salvarFornecedor(lojaId, { id: f.id, nome: f.nome.trim(), contato: f.contato.trim() || null, prazo_dias: prazo, ativo: f.ativo }), "Fornecedor salvo.")) fechar();
  }
  return (
    <div className="space-y-6">
      {mensagem}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {fornecedores.length > 0 ? <SearchBox placeholder="Buscar fornecedor" value={busca} onChange={setBusca} className="sm:w-80" /> : <span />}
        {!aberto && (
          <Button variant="aceitar" className="h-11 px-5" onClick={() => setAberto(true)}>
            <Plus /> Novo fornecedor
          </Button>
        )}
      </div>
      {aberto && (
      <Bloco titulo={f.id ? "Editar fornecedor" : "Novo fornecedor"}>
        <form onSubmit={salvar} className="grid items-end gap-4 md:grid-cols-[2fr_2fr_1fr_auto_auto]">
          <Campo rotulo="Nome"><input required maxLength={120} className={campo} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Campo>
          <Campo rotulo="Contato"><input maxLength={120} className={campo} value={f.contato} onChange={(e) => setF({ ...f, contato: e.target.value })} /></Campo>
          <Campo rotulo="Prazo de entrega (dias)"><input type="number" min={0} max={365} className={campo} value={f.prazo} onChange={(e) => setF({ ...f, prazo: e.target.value })} /></Campo>
          <Button type="submit" className="h-11" disabled={ocupado}>Salvar</Button>
          <Button type="button" variant="ghost" className="h-11" onClick={fechar}>Cancelar</Button>
        </form>
      </Bloco>
      )}
      <Bloco titulo="Fornecedores">
        {achados.length === 0 ? (
          <Vazio>{busca ? "Nenhum fornecedor com esse nome." : "Nenhum fornecedor cadastrado. Use “Novo fornecedor”."}</Vazio>
        ) : (
          <ul className={listaCls}>
            {achados.map((x) => {
              const zap = linkWhatsapp(x.contato, `Olá! Aqui é da loja, gostaria de fazer um pedido.`);
              return (
                <Linha
                  key={x.id}
                  titulo={x.nome + (x.ativo ? "" : " (inativo)")}
                  detalhe={[x.contato, x.prazo_dias === null ? "prazo não informado" : `entrega em ${x.prazo_dias} dias`].filter(Boolean).join(" · ")}
                  fim={
                    <span className="flex flex-wrap justify-end gap-2">
                      {zap && (
                        <a href={zap} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center rounded-full bg-sit-pronto px-4 text-sm font-bold text-white no-underline">
                          WhatsApp
                        </a>
                      )}
                      <Button variant="outline" className="h-11" onClick={() => { setF({ id: x.id, nome: x.nome, contato: x.contato ?? "", prazo: x.prazo_dias?.toString() ?? "", ativo: x.ativo }); setAberto(true); }}>Editar</Button>
                      <Button variant="ghost" className="h-11" disabled={ocupado} onClick={() => gravar(() => salvarFornecedor(lojaId, { ...x, ativo: !x.ativo }), x.ativo ? "Fornecedor desativado." : "Fornecedor reativado.")}>{x.ativo ? "Desativar" : "Reativar"}</Button>
                    </span>
                  }
                />
              );
            })}
          </ul>
        )}
      </Bloco>
    </div>
  );
}

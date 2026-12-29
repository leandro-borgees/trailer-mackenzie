"use client";

import { useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { History, Trash2, Upload, Users } from "lucide-react";
import { AppShell } from "@/components/admin/teifood/app-shell";
import { ConfirmarExclusao } from "@/components/admin/teifood/confirmar-exclusao";
import { PageHeader, Panel, Indicadores, EmptyState } from "@/components/admin/teifood/shared";
import { Bloco, Linha, listaCls } from "@/components/admin/visoes/blocos";
import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { Button } from "@/components/ui/shadcn/button";
import { useToast } from "@/components/ui/toast/toast-context";
import { formatDataHora, formatMoney, plural } from "@/lib/format";
import { lerCsvInteligente } from "@/lib/importacao/ler-csv-inteligente-client";
import { motivoDuplicado } from "@/lib/duplicados";
import type { ClienteManual } from "@/lib/data/clientes-manuais";
import { inserirClientesManuaisEmLoteSupabase } from "@/lib/data/clientes-manuais-client";
import type { PedidoImportado } from "@/lib/data/historico-importado";
import { agruparHistoricoCsv, desfazerLoteImportadoSupabase, importarHistoricoPedidosSupabase, type LinhaHistoricoCsv, type PedidoAgrupado } from "@/lib/data/historico-importado-client";

// Importação em lote de clientes e do histórico de pedidos de um sistema anterior (ex.: BigDim),
// pra quem está migrando pro TeiFood não perder a base. Pedido importado é SÓ histórico (nunca
// vira `pedidos`: não houve pagamento/estoque/nota aqui — ver migration
// 2027-01-30_importacao_historico_pedidos). Cada arquivo importado vira um "lote" que dá pra desfazer
// inteiro se algo sair errado.

// Lista única de colunas: fonte pra lerCsvInteligente (por `chave`, o campo interno que o resto
// do código usa) E pra <ColunasAceitas> (mostra `nome`, o cabeçalho esperado — igual ao do
// CSV-modelo baixável). Assim a tela nunca mostra uma coluna diferente da que o código de fato
// aceita. A ordem do arquivo não importa — a coluna é achada pelo NOME (com os aliases), e só se
// nem isso bater é que a IA tenta pelos dados.
type ColunaRef = { chave: string; nome: string; aliases: string[]; descricao: string; obrigatoria?: boolean };

const COLUNAS_CLIENTES: ColunaRef[] = [
  { chave: "nome", nome: "nome", aliases: ["nome", "cliente"], descricao: "Nome do cliente", obrigatoria: true },
  { chave: "celular", nome: "celular", aliases: ["celular", "telefone", "whatsapp"], descricao: "Celular/WhatsApp com DDD" },
  { chave: "email", nome: "email", aliases: ["email", "e-mail"], descricao: "E-mail do cliente" },
  { chave: "endereco", nome: "endereco", aliases: ["endereco", "endereço"], descricao: "Endereço completo (rua e número)" },
  { chave: "bairro", nome: "bairro", aliases: ["bairro"], descricao: "Bairro (se vier separado do endereço)" },
  { chave: "cidade", nome: "cidade", aliases: ["cidade"], descricao: "Cidade (se vier separada do endereço)" },
  { chave: "cep", nome: "cep", aliases: ["cep"], descricao: "CEP (se vier separado do endereço)" },
  { chave: "cpf", nome: "cpf", aliases: ["cpf"], descricao: "CPF do cliente" },
  { chave: "data_nascimento", nome: "nascimento", aliases: ["nascimento", "data_nascimento", "data de nascimento"], descricao: "Data de nascimento (dd/mm/aaaa)" },
  { chave: "observacoes", nome: "observacoes", aliases: ["observacoes", "observações", "obs"], descricao: "Observações livres sobre o cliente" },
];

const COLUNAS_HISTORICO: ColunaRef[] = [
  { chave: "numero_pedido", nome: "numero_pedido", aliases: ["numero_pedido", "número do pedido", "pedido", "numero"], descricao: "Código do pedido no sistema antigo (repete em cada item do mesmo pedido)" },
  { chave: "data", nome: "data", aliases: ["data", "data do pedido", "data_pedido"], descricao: "Data em que o pedido foi feito", obrigatoria: true },
  { chave: "cliente_nome", nome: "cliente", aliases: ["cliente", "cliente_nome", "nome do cliente", "nome"], descricao: "Nome do cliente que fez o pedido", obrigatoria: true },
  { chave: "cliente_celular", nome: "cliente_celular", aliases: ["celular", "telefone", "whatsapp", "cliente_celular"], descricao: "Celular do cliente (pra vincular ao cadastro)" },
  { chave: "produto", nome: "produto", aliases: ["produto", "item", "descricao", "descrição"], descricao: "Nome do item vendido nessa linha (pode faltar se o arquivo só tem o total do pedido)" },
  { chave: "quantidade", nome: "quantidade", aliases: ["quantidade", "qtd", "qtde"], descricao: "Quantidade do item nessa linha (padrão 1)" },
  { chave: "preco_unitario", nome: "preco_unitario", aliases: ["preco_unitario", "preço unitário", "valor_unitario", "valor unitário"], descricao: "Preço unitário do item" },
  { chave: "valor_total", nome: "valor_total", aliases: ["valor_total", "valor total", "total"], descricao: "Valor total do pedido/linha, se não tiver preço unitário" },
  { chave: "forma_pagamento", nome: "forma_pagamento", aliases: ["forma_pagamento", "forma de pagamento", "pagamento"], descricao: "Forma de pagamento (pix, dinheiro, cartão...)" },
  { chave: "canal", nome: "canal", aliases: ["canal", "origem"], descricao: "Canal de venda (balcão, ifood, whatsapp...)" },
  { chave: "status", nome: "status", aliases: ["status", "situacao", "situação"], descricao: "Status do pedido (concluído, cancelado...)" },
  { chave: "endereco_entrega", nome: "endereco_entrega", aliases: ["endereco_entrega", "endereço de entrega", "endereco", "endereço"], descricao: "Endereço de entrega, se foi entrega" },
  { chave: "frete", nome: "frete", aliases: ["frete", "taxa_entrega", "taxa de entrega"], descricao: "Valor do frete, uma vez por pedido" },
  { chave: "desconto", nome: "desconto", aliases: ["desconto", "cupom_desconto"], descricao: "Valor de desconto, uma vez por pedido" },
  { chave: "observacoes", nome: "observacoes", aliases: ["observacoes", "observações", "obs"], descricao: "Observações do pedido" },
];

// O retorno é assertado pro tipo que lerCsvInteligente pede: as duas listas acima são a fonte real
// das chaves, então fica sob o chamador garantir que o <K> passado bate com os `chave` da lista.
function paraColunasDef<K extends string>(lista: ColunaRef[]) {
  return Object.fromEntries(lista.map((c) => [c.chave, { aliases: c.aliases, descricao: c.descricao, obrigatoria: c.obrigatoria }])) as Record<
    K,
    { aliases: string[]; descricao: string; obrigatoria?: boolean }
  >;
}

/** Documentação visível na própria tela (não só no CSV-modelo baixável): quais colunas o arquivo
 * pode ter, em qualquer ordem, e o que cada uma espera. Faltou isso antes (relatório da migração
 * BigDim, 29/12/2026: "sem modelo/colunas documentadas na tela"). */
function ColunasAceitas({ colunas }: { colunas: ColunaRef[] }) {
  return (
    <details className="group text-sm">
      <summary className="cursor-pointer font-semibold text-admin-foreground marker:content-none">
        <span className="inline-flex items-center gap-1">Ver colunas aceitas (qualquer ordem) <span className="text-xs text-admin-muted-foreground group-open:hidden">▸ mostrar</span></span>
      </summary>
      <ul className={listaCls + " mt-2"}>
        {colunas.map((c) => (
          <Linha
            key={c.nome}
            titulo={<code className="font-mono text-xs">{c.nome}</code>}
            detalhe={`${c.descricao}${c.aliases.length > 1 ? ` · também aceita: ${c.aliases.filter((a) => a !== c.nome).join(", ")}` : ""}`}
            fim={c.obrigatoria ? "obrigatória" : ""}
            erro={c.obrigatoria}
          />
        ))}
      </ul>
      <p className="mt-2 text-xs text-admin-muted-foreground">
        A ordem das colunas não importa — cada uma é achada pelo nome. Se o nome não bater com nenhum desses, a IA tenta reconhecer pelos dados
        de dentro da coluna antes de recusar o arquivo.
      </p>
    </details>
  );
}

export function ImportacaoView({
  lojaId,
  nomeLoja,
  manuaisIniciais,
  historicoInicial,
}: {
  lojaId: string;
  nomeLoja: string;
  manuaisIniciais: ClienteManual[];
  historicoInicial: PedidoImportado[];
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const { mostrarToast } = useToast();
  const [manuais, setManuais] = useState(manuaisIniciais);
  const [historico, setHistorico] = useState(historicoInicial);
  const [importandoClientes, setImportandoClientes] = useState(false);
  const [importandoHistorico, setImportandoHistorico] = useState(false);
  const [desfazendo, setDesfazendo] = useState<string | null>(null);
  const [previa, setPrevia] = useState<{ pedidos: PedidoAgrupado[]; problemas: string[] } | null>(null);
  const [relatorioClientes, setRelatorioClientes] = useState<{ entraram: number; pulados: { nome: string; motivo: string }[] } | null>(null);
  // window.confirm() nativo fica mudo (sempre cancela, sem erro) em navegador automatizado de
  // teste — por isso usa diálogo próprio em vez de confirm() nesses dois casos.
  const [confirmarImportacaoClientes, setConfirmarImportacaoClientes] = useState<{ novos: { nome: string; celular: string; email: string; endereco: string; observacoes: string; cpf: string; data_nascimento: string }[]; pulados: { nome: string; motivo: string }[] } | null>(null);
  const [confirmarDesfazer, setConfirmarDesfazer] = useState<{ lote: string; pedidos: PedidoImportado[] } | null>(null);
  const inputClientesRef = useRef<HTMLInputElement>(null);
  const inputHistoricoRef = useRef<HTMLInputElement>(null);

  const lotes = useMemo(() => {
    const porLote = new Map<string, PedidoImportado[]>();
    for (const p of historico) porLote.set(p.lote_importacao, [...(porLote.get(p.lote_importacao) ?? []), p]);
    return [...porLote.entries()]
      .map(([lote, pedidos]) => ({ lote, pedidos, importado_em: pedidos[0].importado_em }))
      .sort((a, b) => new Date(b.importado_em).getTime() - new Date(a.importado_em).getTime());
  }, [historico]);

  const totalImportado = historico.reduce((soma, p) => soma + p.valor_total, 0);
  const clientesDistintos = new Set(historico.map((p) => p.cliente_nome.toLowerCase())).size;

  // mesmo formato de "Importar CSV" já usado em Gestão > Clientes (item 4 do relatório
  // BigDim->TeiFood): nome/celular/email/endereco/observacoes, duplicado ignorado. Se o
  // cabeçalho do arquivo não bater com nenhum desses nomes, a IA tenta reconhecer a coluna
  // certa pelos dados (ver lerCsvInteligente).
  async function importarClientes(arquivo: File) {
    type Chave = "nome" | "celular" | "email" | "endereco" | "bairro" | "cidade" | "cep" | "cpf" | "data_nascimento" | "observacoes";
    const { linhas: lidas, erro } = await lerCsvInteligente<Chave>(lojaSlug, await arquivo.text(), paraColunasDef<Chave>(COLUNAS_CLIENTES));
    if (erro) return mostrarToast(erro, "erro");
    const brutas = lidas.filter((l) => l.nome.trim());
    if (brutas.length === 0) return mostrarToast("Nenhuma linha com nome encontrada no arquivo.", "erro");

    // bairro/cidade/cep vêm de planilhas que separam o endereço em colunas (ex.: BigDim): junta
    // tudo no mesmo campo de texto livre, já que clientes_manuais não guarda endereço estruturado.
    const linhas = brutas.map(({ bairro, cidade, cep, ...l }) => ({
      ...l,
      endereco: [l.endereco, bairro, cidade, cep].filter((p) => p?.trim()).join(", "),
    }));

    const novos: typeof linhas = [];
    const pulados: { nome: string; motivo: string }[] = [];
    for (const l of linhas) {
      const motivo = motivoDuplicado([...manuais, ...novos], l.nome, l.celular, l.email);
      if (motivo) pulados.push({ nome: l.nome, motivo });
      else novos.push(l);
    }
    if (novos.length === 0) return mostrarToast(`Todas as ${linhas.length} linhas já existem como cliente (${pulados.length} duplicada(s)).`, "erro");
    setConfirmarImportacaoClientes({ novos, pulados });
  }

  async function confirmarImportacaoClientesDeFato() {
    if (!confirmarImportacaoClientes) return;
    const { novos, pulados } = confirmarImportacaoClientes;
    setConfirmarImportacaoClientes(null);
    setImportandoClientes(true);
    try {
      const inseridos = await inserirClientesManuaisEmLoteSupabase(lojaId, novos);
      setManuais((atual) => [...inseridos, ...atual]);
      setRelatorioClientes({ entraram: inseridos.length, pulados });
    } catch (err) {
      console.error(err);
      mostrarToast("Não deu pra importar o arquivo. Tente de novo.", "erro");
    } finally {
      setImportandoClientes(false);
    }
  }

  async function lerHistorico(arquivo: File) {
    // se o cabeçalho do arquivo (ex.: exportação do BigDim) não bater com nenhum nome
    // conhecido, a IA tenta achar a coluna certa pelo que tem dentro dela (ver lerCsvInteligente).
    const { linhas, erro } = await lerCsvInteligente<keyof LinhaHistoricoCsv>(lojaSlug, await arquivo.text(), paraColunasDef<keyof LinhaHistoricoCsv>(COLUNAS_HISTORICO));
    if (erro) return mostrarToast(erro, "erro");
    const resultado = agruparHistoricoCsv(linhas);
    if (resultado.pedidos.length === 0) return mostrarToast("Nenhum pedido válido encontrado no arquivo.", "erro");
    setPrevia(resultado);
  }

  async function confirmarImportacaoHistorico() {
    if (!previa) return;
    setImportandoHistorico(true);
    try {
      // casa pelo celular (prioridade) ou pelo nome exato (minúsculo) com um cliente já cadastrado;
      // quem não bater fica só com o nome em texto, sem vínculo — igual ao cliente externo do iFood.
      const porNome = new Map(manuais.map((m) => [m.nome.toLowerCase(), m.id]));
      const porCelular = new Map(manuais.filter((m) => m.celular).map((m) => [m.celular!.replace(/\D/g, ""), m.id]));
      const { loteId, total } = await importarHistoricoPedidosSupabase(lojaId, previa.pedidos, porNome, porCelular);
      mostrarToast(`${total} pedido(s) do histórico importado(s).`);
      setPrevia(null);
      // a leitura real (com o id de cada linha) é server-side; aqui só refletimos na hora, com
      // um id provisório — o id de verdade aparece na próxima vez que a tela recarregar.
      setHistorico((atual) => [
        ...previa.pedidos.map((p, i) => ({
          id: `${loteId}-${i}`,
          cliente_manual_id: (p.cliente_celular && porCelular.get(p.cliente_celular.replace(/\D/g, ""))) || porNome.get(p.cliente_nome.toLowerCase()) || null,
          cliente_nome: p.cliente_nome,
          numero_externo: p.numero_externo,
          feito_em: p.feito_em,
          valor_total: p.valor_total,
          forma_pagamento: p.forma_pagamento,
          canal: p.canal,
          observacoes: p.observacoes,
          cancelado: p.cancelado,
          endereco_entrega: p.endereco_entrega,
          frete: p.frete,
          desconto: p.desconto,
          lote_importacao: loteId,
          importado_em: new Date().toISOString(),
          itens: p.itens,
        })),
        ...atual,
      ]);
    } catch (err) {
      console.error(err);
      mostrarToast("Não deu pra importar o histórico. Tente de novo.", "erro");
    } finally {
      setImportandoHistorico(false);
    }
  }

  async function desfazerLoteDeFato(lote: string) {
    setConfirmarDesfazer(null);
    setDesfazendo(lote);
    try {
      await desfazerLoteImportadoSupabase(lote);
      setHistorico((atual) => atual.filter((p) => p.lote_importacao !== lote));
      mostrarToast("Importação desfeita.");
    } catch (err) {
      console.error(err);
      mostrarToast("Não deu pra desfazer. Tente de novo.", "erro");
    } finally {
      setDesfazendo(null);
    }
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader title="Importação" description="Traga a base de clientes e o histórico de pedidos de outro sistema para o TeiFood." />

        <Indicadores
          itens={[
            { rotulo: "Clientes importados", valor: manuais.length },
            { rotulo: "Pedidos no histórico", valor: historico.length },
            { rotulo: "Valor do histórico", valor: formatMoney(totalImportado) },
            { rotulo: "Clientes no histórico", valor: clientesDistintos },
          ]}
        />

        <div className="grid gap-4 lg:grid-cols-2">
          <Bloco
            titulo="Clientes"
            detalhe="Um cliente por linha: nome, celular, e-mail, endereço (ou bairro/cidade/cep em colunas separadas), CPF, data de nascimento e observações. Só o nome é obrigatório; quem já existe (mesmo nome, celular ou e-mail) é ignorado."
            acao={
              <div className="flex gap-2">
                <BaixarCsv
                  nome="modelo-clientes"
                  linhas={[
                    ["nome", "celular", "email", "endereco", "bairro", "cidade", "cep", "cpf", "nascimento", "observacoes"],
                    ["Maria Silva", "11999998888", "maria@email.com", "Rua das Flores, 10", "Centro", "São Paulo", "01000-000", "", "", ""],
                  ]}
                />
              </div>
            }
          >
            <div className="flex flex-col gap-3">
              <p className="text-sm text-admin-muted-foreground">Exporte o modelo, preencha com a base do sistema anterior e importe aqui.</p>
              <Button variant="outline" className="h-11 w-fit" disabled={importandoClientes} onClick={() => inputClientesRef.current?.click()}>
                <Upload /> {importandoClientes ? "Importando..." : "Importar clientes (CSV)"}
              </Button>
              <input
                ref={inputClientesRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const arquivo = e.target.files?.[0];
                  e.target.value = "";
                  if (arquivo) void importarClientes(arquivo);
                }}
              />
              <ColunasAceitas colunas={COLUNAS_CLIENTES} />
            </div>
          </Bloco>

          <Bloco
            titulo="Histórico de pedidos"
            detalhe="Uma linha por item vendido: número do pedido, data, cliente (nome e celular, pra vincular ao cadastro), produto, quantidade, preço, status, endereço de entrega, frete e desconto (opcionais, 1 vez por pedido). Linhas com o mesmo número de pedido viram um só pedido."
            acao={
              <BaixarCsv
                nome="modelo-historico-pedidos"
                linhas={[
                  ["numero_pedido", "data", "cliente", "cliente_celular", "produto", "quantidade", "preco_unitario", "forma_pagamento", "canal", "status", "endereco_entrega", "frete", "desconto", "observacoes"],
                  ["1001", "15/11/2026", "Maria Silva", "11999998888", "X-Burger", "2", "25,00", "Pix", "Balcão", "concluido", "", "", "", ""],
                  ["1001", "15/11/2026", "Maria Silva", "11999998888", "Coca-Cola 350ml", "1", "6,00", "Pix", "Balcão", "concluido", "", "", "", ""],
                ]}
              />
            }
          >
            <div className="flex flex-col gap-3">
              <p className="text-sm text-admin-muted-foreground">
                Não vira pedido de verdade na loja (nunca entra no Caixa). Entra em Relatórios, Produtos, Margem e Financeiro &gt; Resultado como
                &quot;Histórico importado&quot; — menos o que estiver marcado como cancelado, que fica só no histórico do cliente.
              </p>
              <Button variant="outline" className="h-11 w-fit" disabled={importandoHistorico} onClick={() => inputHistoricoRef.current?.click()}>
                <Upload /> Escolher arquivo (CSV)
              </Button>
              <input
                ref={inputHistoricoRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const arquivo = e.target.files?.[0];
                  e.target.value = "";
                  if (arquivo) void lerHistorico(arquivo);
                }}
              />
              <ColunasAceitas colunas={COLUNAS_HISTORICO} />
            </div>
          </Bloco>
        </div>

        {relatorioClientes && (
          <Bloco
            titulo="Importação de clientes concluída"
            detalhe={`${relatorioClientes.entraram} cliente(s) importado(s)${relatorioClientes.pulados.length ? ` · ${relatorioClientes.pulados.length} ignorado(s) por duplicidade` : ""}`}
            acao={
              <Button variant="outline" className="h-11" onClick={() => setRelatorioClientes(null)}>
                Fechar
              </Button>
            }
          >
            {relatorioClientes.pulados.length > 0 && (
              <ul className={listaCls}>
                {relatorioClientes.pulados.slice(0, 20).map((p, i) => (
                  <Linha key={i} titulo={p.nome} detalhe={p.motivo} erro />
                ))}
              </ul>
            )}
          </Bloco>
        )}

        {previa && (
          <Bloco
            titulo="Conferir antes de importar"
            detalhe={`${previa.pedidos.length} pedido(s) · total ${formatMoney(previa.pedidos.reduce((s, p) => s + p.valor_total, 0))}${previa.problemas.length ? ` · ${previa.problemas.length} linha(s) ignorada(s)` : ""}`}
            acao={
              <div className="flex gap-2">
                <Button variant="outline" className="h-11" disabled={importandoHistorico} onClick={() => setPrevia(null)}>
                  Cancelar
                </Button>
                <Button className="h-11" disabled={importandoHistorico} onClick={confirmarImportacaoHistorico}>
                  {importandoHistorico ? "Importando..." : `Importar ${previa.pedidos.length} pedido(s)`}
                </Button>
              </div>
            }
          >
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <h3 className="mb-1 text-sm font-extrabold">Prévia dos pedidos</h3>
                <ul className={listaCls}>
                  {previa.pedidos.slice(0, 10).map((p, i) => (
                    <Linha
                      key={i}
                      titulo={`${p.cliente_nome}${p.cancelado ? " · Cancelado" : ""}`}
                      detalhe={`${formatDataHora(p.feito_em)} · ${p.itens.map((it) => `${it.quantidade}× ${it.produto_nome}`).join(", ")}${p.frete ? ` · frete ${formatMoney(p.frete)}` : ""}${p.desconto ? ` · desconto ${formatMoney(p.desconto)}` : ""}`}
                      fim={formatMoney(p.valor_total)}
                      erro={p.cancelado}
                    />
                  ))}
                </ul>
                {previa.pedidos.length > 10 && <p className="pt-2 text-sm text-admin-muted-foreground">e mais {previa.pedidos.length - 10} pedido(s)...</p>}
              </div>
              {previa.problemas.length > 0 && (
                <div>
                  <h3 className="mb-1 text-sm font-extrabold">Linhas ignoradas</h3>
                  <ul className={listaCls}>
                    {previa.problemas.slice(0, 10).map((p, i) => (
                      <Linha key={i} titulo={p} erro />
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Bloco>
        )}

        <Bloco titulo="Importações feitas" detalhe="Cada arquivo importado vira um lote. Dá pra desfazer o lote inteiro se algo sair errado.">
          {lotes.length === 0 ? (
            <EmptyState title="Nada importado ainda" description="Importe clientes ou histórico de pedidos acima para começar." illustration="clipboard" />
          ) : (
            <ul className={listaCls}>
              {lotes.map(({ lote, pedidos, importado_em }) => (
                <Linha
                  key={lote}
                  titulo={`${plural(pedidos.length, "pedido", "pedidos")} · ${plural(new Set(pedidos.map((p) => p.cliente_nome.toLowerCase())).size, "cliente", "clientes")}`}
                  detalhe={`Importado em ${formatDataHora(importado_em)}`}
                  fim={formatMoney(pedidos.reduce((s, p) => s + p.valor_total, 0))}
                  acao={
                    <Button variant="outline" size="sm" disabled={desfazendo === lote} onClick={() => setConfirmarDesfazer({ lote, pedidos })}>
                      {desfazendo === lote ? "Desfazendo..." : "Desfazer"}
                    </Button>
                  }
                />
              ))}
            </ul>
          )}
        </Bloco>

        {historico.length === 0 && manuais.length === 0 && (
          <Panel className="p-4">
            <div className="flex items-center gap-3 text-sm text-admin-muted-foreground">
              <Users className="size-5 shrink-0" />
              <span>Veja a lista completa de clientes em Gestão &gt; Clientes.</span>
              <History className="size-5 shrink-0" />
              <span>O histórico importado aparece no perfil de cada cliente.</span>
            </div>
          </Panel>
        )}
      </div>
      <ConfirmarExclusao
        aberto={!!confirmarImportacaoClientes}
        titulo="Importar clientes?"
        descricao={`Importar ${confirmarImportacaoClientes?.novos.length ?? 0} cliente(s) novo(s)${confirmarImportacaoClientes?.pulados.length ? ` (${confirmarImportacaoClientes.pulados.length} duplicado(s), serão ignorados)` : ""}?`}
        rotulo="Importar"
        icone={Upload}
        onCancelar={() => setConfirmarImportacaoClientes(null)}
        onConfirmar={confirmarImportacaoClientesDeFato}
      />
      <ConfirmarExclusao
        aberto={!!confirmarDesfazer}
        titulo="Desfazer importação?"
        descricao={`${plural(confirmarDesfazer?.pedidos.length ?? 0, "pedido será", "pedidos serão")} removido(s). Isso não afeta pedidos reais da loja.`}
        rotulo="Desfazer"
        icone={Trash2}
        onCancelar={() => setConfirmarDesfazer(null)}
        onConfirmar={() => confirmarDesfazer && void desfazerLoteDeFato(confirmarDesfazer.lote)}
      />
    </AppShell>
  );
}

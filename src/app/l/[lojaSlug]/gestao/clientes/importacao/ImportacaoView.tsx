"use client";

import { useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { History, Upload, Users } from "lucide-react";
import { AppShell } from "@/components/admin/teifood/app-shell";
import { PageHeader, Panel, Indicadores, EmptyState } from "@/components/admin/teifood/shared";
import { Bloco, Linha, listaCls } from "@/components/admin/visoes/blocos";
import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { Button } from "@/components/ui/shadcn/button";
import { useToast } from "@/components/ui/toast/toast-context";
import { formatDataHora, formatMoney, plural } from "@/lib/format";
import { lerCsvComCabecalho } from "@/lib/csv";
import { motivoDuplicado } from "@/lib/duplicados";
import type { ClienteManual } from "@/lib/data/clientes-manuais";
import { inserirClientesManuaisEmLoteSupabase } from "@/lib/data/clientes-manuais-client";
import type { PedidoImportado } from "@/lib/data/historico-importado";
import { agruparHistoricoCsv, desfazerLoteImportadoSupabase, importarHistoricoPedidosSupabase, type PedidoAgrupado } from "@/lib/data/historico-importado-client";

// Importação em lote de clientes e do histórico de pedidos de um sistema anterior (ex.: BigDim),
// pra quem está migrando pro TeiFood não perder a base. Pedido importado é SÓ histórico (nunca
// vira `pedidos`: não houve pagamento/estoque/nota aqui — ver migration
// 2027-01-30_importacao_historico_pedidos). Cada arquivo importado vira um "lote" que dá pra desfazer
// inteiro se algo sair errado.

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
  // BigDim->TeiFood): nome/celular/email/endereco/observacoes, duplicado ignorado.
  async function importarClientes(arquivo: File) {
    const brutas = lerCsvComCabecalho(await arquivo.text(), {
      nome: ["nome", "cliente"],
      celular: ["celular", "telefone", "whatsapp"],
      email: ["email", "e-mail"],
      endereco: ["endereco", "endereço"],
      bairro: ["bairro"],
      cidade: ["cidade"],
      cep: ["cep"],
      observacoes: ["observacoes", "observações", "obs"],
      cpf: ["cpf"],
      data_nascimento: ["nascimento", "data_nascimento", "data de nascimento"],
    }).filter((l) => l.nome.trim());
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
    if (!window.confirm(`Importar ${novos.length} cliente(s) novo(s)${pulados.length ? ` (${pulados.length} duplicado(s), serão ignorados)` : ""}?`)) return;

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
    const linhas = lerCsvComCabecalho(await arquivo.text(), {
      numero_pedido: ["numero_pedido", "número do pedido", "pedido", "numero"],
      data: ["data", "data do pedido", "data_pedido"],
      cliente_nome: ["cliente", "cliente_nome", "nome do cliente", "nome"],
      cliente_celular: ["celular", "telefone", "whatsapp", "cliente_celular"],
      produto: ["produto", "item", "descricao", "descrição"],
      quantidade: ["quantidade", "qtd", "qtde"],
      preco_unitario: ["preco_unitario", "preço unitário", "valor_unitario", "valor unitário"],
      valor_total: ["valor_total", "valor total", "total"],
      forma_pagamento: ["forma_pagamento", "forma de pagamento", "pagamento"],
      canal: ["canal", "origem"],
      status: ["status", "situacao", "situação"],
      endereco_entrega: ["endereco_entrega", "endereço de entrega", "endereco", "endereço"],
      frete: ["frete", "taxa_entrega", "taxa de entrega"],
      desconto: ["desconto", "cupom_desconto"],
      observacoes: ["observacoes", "observações", "obs"],
    });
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

  async function desfazerLote(lote: string, pedidos: PedidoImportado[]) {
    if (!window.confirm(`Desfazer essa importação? ${plural(pedidos.length, "pedido será", "pedidos serão")} removido(s). Isso não afeta pedidos reais da loja.`)) return;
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
                    <Button variant="outline" size="sm" disabled={desfazendo === lote} onClick={() => desfazerLote(lote, pedidos)}>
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
    </AppShell>
  );
}

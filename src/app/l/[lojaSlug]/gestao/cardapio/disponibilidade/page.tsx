import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader } from "@/components/admin/mesaviva/shared";
import { Bloco, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getProdutos } from "@/lib/data/produtos";
import { ListaDisponibilidade } from "./ListaDisponibilidade";
import { getDadosDeEstoque } from "@/lib/data/estoque-operacao";
import { semIngredienteParaVender } from "@/lib/insumos/disponibilidade";

export default async function Disponibilidade({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [produtos, { estoque, insumos }] = await Promise.all([getProdutos(loja.id, { incluirRascunhos: true }), getDadosDeEstoque(loja.id)]);
  const base = `/l/${lojaSlug}/gestao`;
  const semIngrediente = semIngredienteParaVender(insumos);
  const pausados = produtos.filter((p) => p.ativo && !p.disponivel_hoje);
  const rascunhos = produtos.filter((p) => !p.ativo);
  const faltaIngrediente = produtos.filter((p) => p.ativo && semIngrediente.has(p.id));
  const semSaldo = estoque.produtos.filter((p) => p.ativo && p.saldo - p.reservado <= 0);
  const acabando = estoque.produtos.filter((p) => p.ativo && p.minimo !== null && p.saldo - p.reservado > 0 && p.saldo <= p.minimo);
  const semFoto = produtos.filter((p) => p.ativo && !p.imagem_url);

  // grupo vazio não aparece: a tela mostra só o que pede ação
  const bloco = (titulo: string, detalhe: string, itens: { id: string; nome: string; fim?: string }[], href: string) =>
    itens.length > 0 && (
      <Bloco titulo={`${titulo} (${itens.length})`} detalhe={detalhe}>
        <ul className={listaCls}>
          {itens.map((i) => (
            <Linha key={i.id} href={href} titulo={i.nome} fim={i.fim} />
          ))}
        </ul>
      </Bloco>
    );
  const semPendencia = [faltaIngrediente, semSaldo, acabando, rascunhos, semFoto].every((l) => l.length === 0);

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="max-w-[1100px] space-y-6">
        <PageHeader title="Disponibilidade do cardápio" action={<BaixarCsv nome="disponibilidade" linhas={[["Situação", "Produto"], ...([["Falta ingrediente", faltaIngrediente.map((p) => p.nome)], ["Sem unidades", semSaldo.map((p) => p.nome)], ["Pausado", pausados.map((p) => p.nome)], ["Acabando", acabando.map((p) => p.nome)], ["Rascunho", rascunhos.map((p) => p.nome)], ["Sem foto", semFoto.map((p) => p.nome)]] as [string, string[]][]).flatMap(([s, l]) => l.map((n) => [s, n]))]} />} />
        {semPendencia && pausados.length === 0 && <Vazio>Tudo à venda. Nada pedindo sua atenção.</Vazio>}
        <ListaDisponibilidade iniciais={produtos.filter((p) => p.ativo)} semEstoque={[...semIngrediente, ...semSaldo.map((p) => p.produtoId)]} />
        <div className="grid items-start gap-6 lg:grid-cols-2">
          {bloco("Falta ingrediente", "", faltaIngrediente, `${base}/estoque`)}
          {bloco("Sem unidades", "", semSaldo.map((p) => ({ id: p.produtoId, nome: p.nome, fim: `${p.saldo - p.reservado} un` })), `${base}/estoque`)}
          {bloco("Acabando", "No estoque mínimo ou abaixo.", acabando.map((p) => ({ id: p.produtoId, nome: p.nome, fim: `${p.saldo} un` })), `${base}/compras?aba=reposicao`)}
          {bloco("Rascunhos", "", rascunhos, `${base}/cardapio`)}
          {bloco("Sem foto", "", semFoto, `${base}/cardapio`)}
        </div>
      </div>
    </AppShell>
  );
}

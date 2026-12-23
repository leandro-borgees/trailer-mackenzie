import { BaixarCsv } from "@/components/admin/visoes/BaixarCsv";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { Indicadores, PageHeader } from "@/components/admin/mesaviva/shared";
import { Bloco, Linha, Vazio, listaCls } from "@/components/admin/visoes/blocos";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getProdutos } from "@/lib/data/produtos";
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

  const bloco = (titulo: string, detalhe: string, itens: { id: string; nome: string; fim?: string }[], href: string, vazio: string) => (
    <Bloco titulo={`${titulo} (${itens.length})`} detalhe={detalhe}>
      {itens.length === 0 ? (
        <Vazio>{vazio}</Vazio>
      ) : (
        <ul className={listaCls}>
          {itens.map((i) => (
            <Linha key={i.id} href={href} titulo={i.nome} fim={i.fim} />
          ))}
        </ul>
      )}
    </Bloco>
  );

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={loja.nome}>
      <div className="space-y-6">
        <PageHeader title="Disponibilidade do cardápio" description="Tudo que está fora do ar ou perto de sair, num lugar só. Pausar e editar continuam em Produtos e Estoque." action={<BaixarCsv nome="disponibilidade" linhas={[["Situação", "Produto"], ...([["Falta ingrediente", faltaIngrediente.map((p) => p.nome)], ["Sem unidades", semSaldo.map((p) => p.nome)], ["Pausado", pausados.map((p) => p.nome)], ["Acabando", acabando.map((p) => p.nome)], ["Rascunho", rascunhos.map((p) => p.nome)], ["Sem foto", semFoto.map((p) => p.nome)]] as [string, string[]][]).flatMap(([s, l]) => l.map((n) => [s, n]))]} />} />
        <Indicadores
          itens={[
            { rotulo: "Pausados à mão", valor: pausados.length, situacao: pausados.length ? "preparo" : undefined },
            { rotulo: "Sem estoque ou ingrediente", valor: semSaldo.length + faltaIngrediente.length, situacao: semSaldo.length + faltaIngrediente.length ? "erro" : undefined },
            { rotulo: "Acabando", valor: acabando.length },
          ]}
        />
        <div className="grid gap-6 lg:grid-cols-2">
          {bloco("Falta ingrediente", "O cardápio do cliente já mostra como indisponível.", faltaIngrediente, `${base}/estoque`, "Nenhum produto sem ingrediente.")}
          {bloco("Sem unidades", "Controle por produto pronto, saldo livre zerado.", semSaldo.map((p) => ({ id: p.produtoId, nome: p.nome, fim: `${p.saldo - p.reservado} un` })), `${base}/estoque`, "Nenhum produto zerado.")}
          {bloco("Pausados à mão", "Voltam quando alguém reativar.", pausados, `${base}/cardapio`, "Nada pausado.")}
          {bloco("Acabando", "No estoque mínimo ou abaixo.", acabando.map((p) => ({ id: p.produtoId, nome: p.nome, fim: `${p.saldo} un` })), `${base}/compras?aba=reposicao`, "Nada no mínimo.")}
          {bloco("Rascunhos", "Ainda não aparecem para o cliente.", rascunhos, `${base}/cardapio`, "Nenhum rascunho.")}
          {bloco("Sem foto", "Produto com foto costuma vender mais.", semFoto, `${base}/cardapio`, "Todos com foto.")}
        </div>
      </div>
    </AppShell>
  );
}

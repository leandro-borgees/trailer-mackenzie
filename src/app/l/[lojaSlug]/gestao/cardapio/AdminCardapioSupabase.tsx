"use client";

import { useState } from "react";
import {
  inserirProdutoSupabase,
  uploadImagemProdutoSupabase,
  atualizarImagemProdutoSupabase,
  removerProdutoSupabase,
  atualizarProdutoSupabase,
  publicarProdutoSupabase,
  salvarComplementosSupabase,
  atualizarTamanhosSupabase,
  duplicarProdutoSupabase,
  salvarOrdemProdutosSupabase,
  salvarOrdemCategoriasSupabase,
} from "@/lib/data/produtos-admin";
import { casarFotosComProdutos } from "@/lib/cardapio/fotos";
import { useToast } from "@/components/ui/toast/toast-context";
import { sincronizarPrecoIfood, sincronizarComplementosIfood } from "@/lib/data/integracoes-actions";
import { AdminCardapioView, type EdicaoProdutoInput, type NovoProdutoInput } from "./AdminCardapioView";
import type { InfoIfoodCardapio } from "@/lib/data/ifood-cardapio";
import type { Produto } from "@/lib/types";
import type { DadosEstoque } from "@/lib/estoque/tipos";
import { useDisponibilidade } from "./useDisponibilidade";
import type { DadosInsumos } from "@/lib/insumos/tipos";

export function AdminCardapioSupabase({
  lojaId,
  nomeLoja,
  produtosIniciais,
  vendasPorProduto,
  estoque,
  insumos,
  ifood,
  ordemCategoriasInicial,
}: {
  ifood?: InfoIfoodCardapio;
  estoque: DadosEstoque;
  insumos: DadosInsumos;
  lojaId: string;
  nomeLoja: string;
  produtosIniciais: Produto[];
  vendasPorProduto: Record<string, number>;
  ordemCategoriasInicial: string[] | null;
}) {
  const [produtos, setProdutos] = useState(produtosIniciais);
  const [ordemCategorias, setOrdemCategorias] = useState(ordemCategoriasInicial);
  const [enviando, setEnviando] = useState(false);
  const [vinculados, setVinculados] = useState(ifood?.vinculados ?? []);
  const { mostrarToast } = useToast();
  const onToggleDisponivel = useDisponibilidade(produtos, setProdutos);

  async function onAdicionar(input: NovoProdutoInput) {
    setEnviando(true);
    try {
      const imagem_url = input.imagemArquivo
        ? await uploadImagemProdutoSupabase(lojaId, input.imagemArquivo)
        : (input.imagemUrl ?? null);
      const novo = await inserirProdutoSupabase(lojaId, {
        nome: input.nome,
        categoria: input.categoria,
        preco: input.preco,
        descricao: input.descricao,
        imagem_url,
        tamanhos: input.tamanhos,
      });
      let produtoFinal = novo;
      let complementosOk = true;
      if (input.grupos && input.grupos.length > 0) {
        try {
          produtoFinal = { ...novo, grupos: await salvarComplementosSupabase(lojaId, novo.id, input.grupos) };
        } catch (e) {
          // o produto já existe; só os complementos falharam — dá pra refazer em Editar
          console.error(e);
          complementosOk = false;
          mostrarToast("Produto cadastrado, mas os complementos não foram salvos. Abra Editar e tente de novo.", "erro");
        }
      }
      setProdutos((atual) => [...atual, produtoFinal]);
      if (complementosOk) mostrarToast("Produto cadastrado!");
      // se o lojista pediu, avisa quem ativou "novidades do cardápio"; falha aqui não deve
      // travar o cadastro do produto, só fica sem notificar dessa vez.
      if (input.avisarClientes) {
        fetch("/api/notificar-cardapio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nomeProduto: novo.nome, lojaId }),
        }).catch((e) => console.error("notificar-cardapio:", e));
      }
      return null;
    } catch (e) {
      console.error(e);
      return "Não deu pra cadastrar o produto. Tente de novo.";
    } finally {
      setEnviando(false);
    }
  }

  async function onEditar(id: string, input: EdicaoProdutoInput) {
    const anterior = produtos;
    // Cada passo grava direto no banco (não há uma transação só pra tudo); se um passo do
    // meio falhar, os anteriores JÁ foram salvos. Por isso nunca descartamos tudo de volta
    // pro estado antigo: aplicamos o que deu certo e avisamos exatamente o que não salvou,
    // em vez de passar a impressão de que a edição inteira não pegou (ela pode ter pegado
    // em parte, e um "desfazer" só local mentiria sobre o que está no banco).
    let imagem_url: string | undefined;
    try {
      imagem_url = input.imagemArquivo
        ? await uploadImagemProdutoSupabase(lojaId, input.imagemArquivo)
        : (input.imagemUrl ?? undefined);
    } catch (e) {
      console.error(e);
      mostrarToast("Não deu pra enviar a foto nova. Tente de novo.", "erro");
      return;
    }
    const campos = {
      nome: input.nome,
      categoria: input.categoria,
      descricao: input.descricao.trim() || null,
      ...(input.preco !== undefined ? { preco: input.preco } : {}),
      ...(imagem_url ? { imagem_url } : {}),
    };
    try {
      await atualizarProdutoSupabase(id, campos);
    } catch (e) {
      console.error(e);
      mostrarToast("Não deu pra salvar a edição. Tente de novo.", "erro");
      return;
    }
    // a partir daqui, nome/categoria/descrição/preço/foto já estão gravados: aplica já,
    // pra tela nunca ficar desatualizada em relação ao banco mesmo se o próximo passo falhar.
    const mudouPreco = input.preco !== undefined;
    setProdutos((atual) => atual.map((p) => (p.id === id ? { ...p, ...campos, ...(mudouPreco ? { preco_original: undefined } : {}) } : p)));

    let tamanhos: Awaited<ReturnType<typeof atualizarTamanhosSupabase>> | undefined;
    if (input.tamanhos) {
      try {
        tamanhos = await atualizarTamanhosSupabase(id, input.tamanhos);
        setProdutos((atual) => atual.map((p) => (p.id === id ? { ...p, tamanhos: tamanhos!, preco: Math.min(...tamanhos!.map((t) => t.preco)), preco_original: undefined } : p)));
      } catch (e) {
        console.error(e);
        mostrarToast("Nome, categoria e descrição foram salvos, mas os tamanhos não. Abra Editar e tente de novo.", "erro");
        return;
      }
    }

    let grupos: Awaited<ReturnType<typeof salvarComplementosSupabase>> | undefined;
    if (input.grupos) {
      try {
        grupos = await salvarComplementosSupabase(lojaId, id, input.grupos);
        setProdutos((atual) => atual.map((p) => (p.id === id ? { ...p, grupos: grupos! } : p)));
      } catch (e) {
        console.error(e);
        mostrarToast("O resto foi salvo, mas os complementos não. Abra Editar e tente de novo.", "erro");
        return;
      }
    }

    mostrarToast("Produto atualizado");
    // complementos com preço ou pausa alterados: o iFood recebe por PATCH (nome e foto pedem "Reenviar item")
    if (grupos) {
      const antes = new Map((anterior.find((p) => p.id === id)?.grupos ?? []).flatMap((g) => g.opcoes).map((o) => [o.id, o]));
      const agora = grupos.flatMap((g) => g.opcoes).filter((o) => antes.has(o.id));
      const precos = agora.filter((o) => Number(antes.get(o.id)!.preco) !== Number(o.preco)).map((o) => o.id);
      const pausas = agora.filter((o) => antes.get(o.id)!.disponivel !== o.disponivel).map((o) => o.id);
      if (precos.length || pausas.length) {
        const falhas = await sincronizarComplementosIfood(id, precos, pausas).catch((e: Error) => [e.message]);
        if (falhas.length) mostrarToast(falhas.join(" · "), "erro");
      }
    }
    // marketplaces: leva o preço novo ao iFood depois de gravar aqui; falha avisa, nunca desfaz a edição
    if (mudouPreco || tamanhos) {
      const contas = await sincronizarPrecoIfood(id).catch(() => []);
      const ruins = contas.filter((c) => c.estado !== "confirmado");
      if (ruins.length > 0) mostrarToast(ruins.map((c) => `${c.conta}: ${c.detalhe ?? (c.estado === "manual" ? "ajuste no iFood" : "falhou")}`).join(" · "), "erro");
    }
  }

  async function onPublicar(id: string) {
    const anterior = produtos;
    setProdutos((atual) => atual.map((p) => (p.id === id ? { ...p, ativo: true, rascunho: false } : p)));
    try {
      await publicarProdutoSupabase(id);
      mostrarToast("Produto publicado no cardápio");
    } catch (e) {
      setProdutos(anterior);
      console.error(e);
      mostrarToast("Não deu pra publicar o produto. Tente de novo.", "erro");
    }
  }

  async function onDuplicar(id: string) {
    const produto = produtos.find((p) => p.id === id);
    if (!produto) return;
    try {
      const copia = await duplicarProdutoSupabase(lojaId, produto);
      setProdutos((atual) => [...atual, copia]);
      mostrarToast(`Produto duplicado: ${copia.nome}`);
    } catch (e) {
      console.error(e);
      mostrarToast("Não deu pra duplicar o produto. Tente de novo.", "erro");
    }
  }

  async function onRemover(id: string) {
    const anterior = produtos;
    setProdutos((atual) => atual.filter((p) => p.id !== id));
    try {
      await removerProdutoSupabase(id);
      mostrarToast("Produto removido");
    } catch (e) {
      setProdutos(anterior);
      console.error(e);
      mostrarToast("Não deu pra remover o produto. Tente de novo.", "erro");
    }
  }

  async function onMoverProduto(itens: { id: string; ordem: number }[]) {
    const anterior = produtos;
    const ordemPorId = new Map(itens.map((i) => [i.id, i.ordem]));
    setProdutos((atual) => atual.map((p) => (ordemPorId.has(p.id) ? { ...p, ordem: ordemPorId.get(p.id)! } : p)));
    try {
      await salvarOrdemProdutosSupabase(itens);
    } catch (e) {
      setProdutos(anterior);
      console.error(e);
      mostrarToast("Não deu pra mudar a ordem. Tente de novo.", "erro");
    }
  }

  // Importação de fotos em lote (item "Fotos dos produtos" do relatório BigDim->TeiFood,
  // 29/12/2026): casa cada arquivo pelo nome com um produto já cadastrado e sobe a foto, sem
  // precisar fazer upload um a um. Nome repetido entre produtos fica ambíguo e não casa sozinho.
  async function onImportarFotos(arquivos: File[]): Promise<{ casados: { arquivo: string; produto: string }[]; naoCasados: string[] }> {
    const casamentos = casarFotosComProdutos(
      arquivos.map((a) => a.name),
      produtos.map((p) => ({ id: p.id, nome: p.nome })),
    );
    const casados: { arquivo: string; produto: string }[] = [];
    const naoCasados: string[] = [];
    for (let i = 0; i < arquivos.length; i++) {
      const c = casamentos[i];
      if (!c.produtoId) {
        naoCasados.push(c.arquivo);
        continue;
      }
      try {
        const url = await uploadImagemProdutoSupabase(lojaId, arquivos[i]);
        await atualizarImagemProdutoSupabase(c.produtoId, url);
        setProdutos((atual) => atual.map((p) => (p.id === c.produtoId ? { ...p, imagem_url: url } : p)));
        casados.push({ arquivo: c.arquivo, produto: c.produtoNome! });
      } catch (e) {
        console.error(e);
        naoCasados.push(`${c.arquivo} (não subiu — tente de novo)`);
      }
    }
    return { casados, naoCasados };
  }

  async function onMoverCategoria(nova: string[]) {
    const anterior = ordemCategorias;
    setOrdemCategorias(nova);
    try {
      await salvarOrdemCategoriasSupabase(lojaId, nova);
    } catch (e) {
      setOrdemCategorias(anterior);
      console.error(e);
      mostrarToast("Não deu pra mudar a ordem da categoria. Tente de novo.", "erro");
    }
  }

  return (
    <AdminCardapioView
      nomeLoja={nomeLoja}
      produtos={produtos}
      vendasPorProduto={vendasPorProduto}
      onAdicionar={onAdicionar}
      onToggleDisponivel={onToggleDisponivel}
      onDuplicar={onDuplicar}
      onRemover={onRemover}
      onEditar={onEditar}
      onPublicar={onPublicar}
      onMoverProduto={onMoverProduto}
      onMoverCategoria={onMoverCategoria}
      onImportarFotos={onImportarFotos}
      ordemCategorias={ordemCategorias}
      comComplementos
      estoque={estoque}
      insumos={insumos}
      enviando={enviando}
      ifood={ifood?.disponivel ? { lojaId, vinculados, aoConcluir: (id, msg) => { setVinculados((v) => (v.includes(id) ? v : [...v, id])); mostrarToast(msg); }, aoVincular: (id) => setVinculados((v) => (v.includes(id) ? v : [...v, id])) } : undefined}
    />
  );
}

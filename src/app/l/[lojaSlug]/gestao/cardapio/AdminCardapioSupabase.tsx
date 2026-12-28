"use client";

import { useState } from "react";
import {
  inserirProdutoSupabase,
  uploadImagemProdutoSupabase,
  atualizarDisponibilidadeSupabase,
  removerProdutoSupabase,
  atualizarProdutoSupabase,
  publicarProdutoSupabase,
  salvarComplementosSupabase,
  atualizarTamanhosSupabase,
} from "@/lib/data/produtos-admin";
import { useToast } from "@/components/ui/toast/toast-context";
import { sincronizarDisponibilidadeIfood, sincronizarPrecoIfood, sincronizarComplementosIfood } from "@/lib/data/integracoes-actions";
import { AdminCardapioView, type EdicaoProdutoInput, type NovoProdutoInput } from "./AdminCardapioView";
import type { InfoIfoodCardapio } from "@/lib/data/ifood-cardapio";
import type { Produto } from "@/lib/types";
import type { DadosEstoque } from "@/lib/estoque/tipos";
import type { DadosInsumos } from "@/lib/insumos/tipos";

export function AdminCardapioSupabase({
  lojaId,
  nomeLoja,
  produtosIniciais,
  vendasPorProduto,
  estoque,
  insumos,
  ifood,
}: {
  ifood?: InfoIfoodCardapio;
  estoque: DadosEstoque;
  insumos: DadosInsumos;
  lojaId: string;
  nomeLoja: string;
  produtosIniciais: Produto[];
  vendasPorProduto: Record<string, number>;
}) {
  const [produtos, setProdutos] = useState(produtosIniciais);
  const [enviando, setEnviando] = useState(false);
  const [vinculados, setVinculados] = useState(ifood?.vinculados ?? []);
  const { mostrarToast } = useToast();

  async function onAdicionar(input: NovoProdutoInput) {
    setEnviando(true);
    try {
      const imagem_url = input.imagemArquivo
        ? await uploadImagemProdutoSupabase(lojaId, input.imagemArquivo)
        : null;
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

  function onToggleDisponivel(id: string) {
    const alvo = produtos.find((p) => p.id === id);
    if (alvo) mudarDisponivel(alvo, !alvo.disponivel_hoje, true);
  }

  // o "Desfazer" do aviso passa por aqui de novo: avisa os marketplaces antes de gravar
  async function mudarDisponivel(alvo: (typeof produtos)[number], novoValor: boolean, comDesfazer: boolean) {
    const id = alvo.id;
    setProdutos((atual) => atual.map((p) => (p.id === id ? { ...p, disponivel_hoje: novoValor } : p)));
    try {
      // marketplaces: resultado POR CONTA (uma falha não bloqueia as outras nem a mudança aqui)
      let semAviso = false;
      const contas = await sincronizarDisponibilidadeIfood(id, novoValor).catch((e) => {
        console.error(e);
        semAviso = true;
        return [];
      });
      await atualizarDisponibilidadeSupabase(id, novoValor);
      const ruins = contas.filter((c) => c.estado !== "confirmado");
      if (semAviso) mostrarToast(`${novoValor ? "Voltou a vender" : "Pausado"} aqui, mas não consegui avisar o iFood. Confira no iFood.`, "erro");
      else if (ruins.length > 0) mostrarToast(ruins.map((c) => `${c.conta}: ${c.estado === "manual" ? "ação manual necessária" : "falhou"}`).join(" · "), "erro");
      else mostrarToast(novoValor ? "Item à venda de novo" : "Item pausado", "sucesso", comDesfazer ? { rotulo: "Desfazer", aoClicar: () => mudarDisponivel(alvo, !novoValor, false) } : undefined);
    } catch (e) {
      setProdutos((atual) => atual.map((p) => (p.id === id ? { ...p, disponivel_hoje: !novoValor } : p)));
      console.error(e);
      mostrarToast(e instanceof Error && alvo.ifood_item_id ? e.message : "Não deu pra atualizar a disponibilidade. Tente de novo.", "erro");
    }
  }

  async function onEditar(id: string, input: EdicaoProdutoInput) {
    const anterior = produtos;
    try {
      const imagem_url = input.imagemArquivo ? await uploadImagemProdutoSupabase(lojaId, input.imagemArquivo) : undefined;
      const campos = {
        nome: input.nome,
        categoria: input.categoria,
        descricao: input.descricao.trim() || null,
        ...(input.preco !== undefined ? { preco: input.preco } : {}),
        ...(imagem_url ? { imagem_url } : {}),
      };
      await atualizarProdutoSupabase(id, campos);
      const tamanhos = input.tamanhos ? await atualizarTamanhosSupabase(id, input.tamanhos) : undefined;
      const grupos = input.grupos ? await salvarComplementosSupabase(lojaId, id, input.grupos) : undefined;
      // o preço salvo é o BASE: some a marca de promoção (preco_original) até a página recarregar.
      const mudouPreco = input.preco !== undefined || !!tamanhos;
      setProdutos((atual) =>
        atual.map((p) =>
          p.id === id
            ? {
                ...p,
                ...campos,
                ...(mudouPreco ? { preco_original: undefined } : {}),
                ...(tamanhos ? { tamanhos, preco: Math.min(...tamanhos.map((t) => t.preco)) } : {}),
                ...(grupos ? { grupos } : {}),
              }
            : p,
        ),
      );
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
      if (mudouPreco) {
        const contas = await sincronizarPrecoIfood(id).catch(() => []);
        const ruins = contas.filter((c) => c.estado !== "confirmado");
        if (ruins.length > 0) mostrarToast(ruins.map((c) => `${c.conta}: ${c.detalhe ?? (c.estado === "manual" ? "ajuste no iFood" : "falhou")}`).join(" · "), "erro");
      }
    } catch (e) {
      setProdutos(anterior);
      console.error(e);
      mostrarToast("Não deu pra salvar a edição. Tente de novo.", "erro");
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

  return (
    <AdminCardapioView
      nomeLoja={nomeLoja}
      produtos={produtos}
      vendasPorProduto={vendasPorProduto}
      onAdicionar={onAdicionar}
      onToggleDisponivel={onToggleDisponivel}
      onRemover={onRemover}
      onEditar={onEditar}
      onPublicar={onPublicar}
      comComplementos
      estoque={estoque}
      insumos={insumos}
      enviando={enviando}
      ifood={ifood?.disponivel ? { lojaId, vinculados, aoConcluir: (id, msg) => { setVinculados((v) => (v.includes(id) ? v : [...v, id])); mostrarToast(msg); }, aoVincular: (id) => setVinculados((v) => (v.includes(id) ? v : [...v, id])) } : undefined}
    />
  );
}

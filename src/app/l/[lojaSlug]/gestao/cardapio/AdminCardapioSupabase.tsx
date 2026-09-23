"use client";

import { useState } from "react";
import {
  inserirProdutoSupabase,
  uploadImagemProdutoSupabase,
  atualizarDisponibilidadeSupabase,
  removerProdutoSupabase,
  atualizarProdutoSupabase,
} from "@/lib/data/produtos-admin";
import { useToast } from "@/components/ui/toast/toast-context";
import { AdminCardapioView, type NovoProdutoInput } from "./AdminCardapioView";
import type { Produto } from "@/lib/types";

export function AdminCardapioSupabase({
  lojaId,
  nomeLoja,
  produtosIniciais,
}: {
  lojaId: string;
  nomeLoja: string;
  produtosIniciais: Produto[];
}) {
  const [produtos, setProdutos] = useState(produtosIniciais);
  const [enviando, setEnviando] = useState(false);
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
      setProdutos((atual) => [...atual, novo]);
      mostrarToast("Produto cadastrado!");
      // avisa quem ativou "novidades do cardápio" — falha aqui não deve
      // travar o cadastro do produto, só fica sem notificar dessa vez.
      fetch("/api/notificar-cardapio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nomeProduto: novo.nome, lojaId }),
      }).catch((e) => console.error("notificar-cardapio:", e));
    } catch (e) {
      console.error(e);
      mostrarToast("Não deu pra cadastrar o produto. Tente de novo.", "erro");
    } finally {
      setEnviando(false);
    }
  }

  async function onToggleDisponivel(id: string) {
    const alvo = produtos.find((p) => p.id === id);
    if (!alvo) return;
    const novoValor = !alvo.disponivel_hoje;
    setProdutos((atual) => atual.map((p) => (p.id === id ? { ...p, disponivel_hoje: novoValor } : p)));
    try {
      await atualizarDisponibilidadeSupabase(id, novoValor);
    } catch (e) {
      setProdutos((atual) => atual.map((p) => (p.id === id ? { ...p, disponivel_hoje: !novoValor } : p)));
      console.error(e);
      mostrarToast("Não deu pra atualizar a disponibilidade. Tente de novo.", "erro");
    }
  }

  async function onEditar(id: string, campos: { nome: string; preco?: number }) {
    const anterior = produtos;
    setProdutos((atual) => atual.map((p) => (p.id === id ? { ...p, ...campos } : p)));
    try {
      await atualizarProdutoSupabase(id, campos);
      mostrarToast("Produto atualizado");
    } catch (e) {
      setProdutos(anterior);
      console.error(e);
      mostrarToast("Não deu pra salvar a edição. Tente de novo.", "erro");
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
      onAdicionar={onAdicionar}
      onToggleDisponivel={onToggleDisponivel}
      onRemover={onRemover}
      onEditar={onEditar}
      enviando={enviando}
    />
  );
}

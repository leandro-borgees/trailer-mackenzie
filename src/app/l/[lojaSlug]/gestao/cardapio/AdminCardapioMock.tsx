"use client";

import { estoqueMock } from "@/lib/mock/estoque";
import { insumosMock } from "@/lib/mock/insumos";
import { useState } from "react";
import { useToast } from "@/components/ui/toast/toast-context";
import { useProdutosAdmin } from "@/lib/produtos/produtos-store";
import { AdminCardapioView, type NovoProdutoInput } from "./AdminCardapioView";

export function AdminCardapioMock({ nomeLoja, vazio }: { nomeLoja: string; vazio?: boolean }) {
  const { produtos, adicionarProduto, alternarDisponivel, remover } = useProdutosAdmin();

  const [estoque] = useState(estoqueMock);
  const { mostrarToast } = useToast();
  function alternar(id: string) {
    const pausando = !!produtos.find((p) => p.id === id)?.disponivel_hoje;
    alternarDisponivel(id);
    mostrarToast(pausando ? "Item pausado" : "Item à venda de novo", "sucesso", { rotulo: "Desfazer", aoClicar: () => alternarDisponivel(id) });
  }
  // Sem Supabase Storage configurado, usa uma URL local (blob:) só pra
  // preview nesta sessão do navegador — não sobrevive a um reload.
  function onAdicionar(input: NovoProdutoInput) {
    const imagem_url = input.imagemArquivo ? URL.createObjectURL(input.imagemArquivo) : null;
    adicionarProduto({
      nome: input.nome,
      categoria: input.categoria,
      preco: input.preco,
      descricao: input.descricao,
      imagem_url,
      tamanhos: input.tamanhos,
    });
  }

  return (
    <AdminCardapioView
      nomeLoja={nomeLoja}
      produtos={vazio ? [] : produtos}
      estoque={vazio ? undefined : estoque}
      insumos={vazio ? undefined : insumosMock}
      onAdicionar={onAdicionar}
      onToggleDisponivel={alternar}
      onRemover={remover}
    />
  );
}

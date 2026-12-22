"use client";

import { estoqueMock } from "@/lib/mock/estoque";
import { insumosMock } from "@/lib/mock/insumos";
import { useState } from "react";
import { useProdutosAdmin } from "@/lib/produtos/produtos-store";
import { AdminCardapioView, type NovoProdutoInput } from "./AdminCardapioView";

export function AdminCardapioMock({ nomeLoja }: { nomeLoja: string }) {
  const { produtos, adicionarProduto, alternarDisponivel, remover } = useProdutosAdmin();

  const [estoque] = useState(estoqueMock);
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
      produtos={produtos}
      estoque={estoque}
      insumos={insumosMock}
      onAdicionar={onAdicionar}
      onToggleDisponivel={alternarDisponivel}
      onRemover={remover}
    />
  );
}

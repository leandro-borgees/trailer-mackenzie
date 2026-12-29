-- Aplicada em 29/12/2026 (produção, projeto "Trailer Vila Mackenzie").
-- Pedido do dono (29/12/2026): permitir preço R$ 0,00 em produto/tamanho (ex.: item cortesia,
-- brinde do cardápio). produtos.preco já aceitava >= 0; só produto_tamanhos exigia > 0.
alter table produto_tamanhos drop constraint produto_tamanhos_preco_check;
alter table produto_tamanhos add constraint produto_tamanhos_preco_check check (preco >= 0);

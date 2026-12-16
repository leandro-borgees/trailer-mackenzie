# Rastreio da entrega: plano de implementação

> Execução: inline, nesta sessão (worktree `C:\Users\User\trailer-rastreio`, branch `rastreio-entrega`).

**Spec:** `docs/superpowers/specs/2026-12-15-rastreio-entrega-design.md`
**Restrições:** nada publicado sem "publica"; migration só aditiva (banco é o de produção); testes com dado só na `loja-teste`, apagado no fim.
**Review focus:** posição chegando depois do "Entregue" (não pode recriar a linha); outro cliente lendo a posição; endereço sem coordenada ou só de CEP (sem ETA); GPS negado; posição velha (não mostrar minutos).

1. **Banco** — `supabase/migrations-aplicadas/2026-12-15_rastreio_entrega.sql`: tabela, RLS, RPC, trigger, coluna `avisos_pedido`. Verificar por SQL em transação revertida; atualizar o snapshot do schema.
2. **ETA** — `src/lib/entrega/rastreio.ts`: `estimarChegada(pos, destino, agoraMs): {tipo:"minutos",min:number}|{tipo:"chegando"}|{tipo:"sem_estimativa"}|{tipo:"desatualizada",haMin:number}` + `rastreio.test.ts`.
3. **Token e rotas** — `src/lib/entrega/rastreio-token.ts` (HMAC, padrão de `convite.ts`), `GET /api/entrega/rastreio/link?pedidoId=` (admin), `POST /api/entrega/rastreio/posicao` (`{token,lat,lng}`; 410 se encerrada).
4. **Página do entregador** — `src/app/entregar/[token]/`.
5. **Cliente** — `RastreioEntrega.tsx` + `MapaRastreio.tsx` (Leaflet, só client) em `pedido/[id]/`; push de pedido em `push-client.ts` e `avisar-entrega`.
6. **Painel** — `gestao/pedidos/RastreioBotoes.tsx`, inserido no cartão da coluna "entrega".
7. **Verificação** — `tsc`, `eslint`, `next build`; ponta a ponta no navegador com GPS simulado e pedido de teste na `loja-teste`; conferir que "Entregue" apaga a posição.

# Entrega para a segunda auditoria — MesaViva, fases 8 e 9 (17/12/2026)

Nesta rodada: sem push, sem deploy, sem nova migração em produção, sem cobrança real. Leituras em produção foram só `select`.

## 1. Produção, migrações e `_criar_pedido_core`
- **Deploy ativo (Vercel):** a API de deployments do GitHub lista como mais recente, ambiente Production, o SHA `af300c514156b82d2093d7c8576f43d68bc44dae` (2026-12-17 20:32Z), com status Vercel "success"; o site responde HTTP 200. Não abri o painel da Vercel (sem acesso), então é a confirmação indireta do GitHub, não a leitura do próprio deployment.
- **Migrações no Supabase (`schema_migrations`, mais recentes):** `extratos_conciliacao`, `ingredientes_checkout`, `ingredientes`, `frete_margem`, `promocoes_margem`, `expedicao`, `estoque_99food`, `estoque_contagem`, `estoque_por_produto`, `integracao_99food`, `assistente`, `rastreio_entrega`, `preco_original_pedido_itens`, … Todas as das fases 2–9 estão aplicadas.
- **Achado:** `estoque_99food` estava aplicada em produção **sem arquivo no repositório**. Recuperei o texto exato do histórico do Supabase e versionei em `supabase/migrations-aplicadas/2026-12-17_estoque_99food.sql` (commit `ea7b225`, fora das fases 8 e 9). A Fase 8 depende dela (ela altera `_estoque_99food_ao_aceitar`).
- **`_criar_pedido_core` — três definições comparadas por md5 de `pg_get_functiondef` (Postgres 17):**
  | Definição | md5 |
  |---|---|
  | Commit publicado `af300c5` (migrations 12-17 a 12-21 aplicadas em banco descartável) | `d4961ea06a7fa6081ca6f9f49399dfc6` |
  | Fase 8 (mais as migrations `2026-12-22_*` no banco descartável) | `b3e52877b7aa114935d7be09624f0fbe` |
  | **Produção hoje** | `b3e52877b7aa114935d7be09624f0fbe` |
  Conclusão: **o checkout em produção já roda a definição da Fase 8**, enquanto o app publicado é o do `af300c5` (sem a Fase 8). A migração do código ficou à frente do deploy.
- **O que a Fase 8 mudou no checkout** (diff de definições, no log de `supabase/tests/insumos/rodar.mjs`): (a) trava `for update` ordenada nos ingredientes das fichas ativas dos produtos do carrinho; (b) o snapshot de cada adicional em `pedido_itens.opcoes` ganha o campo `opcao_id`; (c) `pedido_itens.tamanho_id` passa a ser gravado. Também altera `_estoque_falta`, `_estoque_ao_mudar_status`, `_estoque_baixar_externo`, `_estoque_99food_ao_aceitar` e `estoque_liberar_reserva`, e cria gatilhos em `pedido_itens` e `pedidos`.
- **Compatibilidade com o app publicado:** o app antigo lê `opcoes` só por nome/quantidade/preço (tela de pedidos, `criar/route.ts`); campo a mais é ignorado. `tamanho_id` é coluna nova anulável. Sem ficha ativa, nada muda no cálculo. Demonstrado no banco descartável, seção 2 da suíte `supabase/tests/insumos`: pedido sem ficha é criado com o mesmo total (2 × R$ 30 = R$ 60), não cria composição de insumos, confirma, entra em preparo, uma transação, webhook repetido não duplica. **Não** testado com o app antigo de ponta a ponta contra a produção (isso exigiria pedido real).

## 2. Commits locais (nada enviado ao remoto)
| SHA | Conteúdo |
|---|---|
| `ea7b225` | recupera `2026-12-17_estoque_99food.sql` (fora das fases) |
| `8a46526` | **Fase 8**: 25 arquivos, +2.961/−24 |
| `11d2f21` | **Fase 9** (inclui as correções do Financeiro): 21 arquivos, +2.355/−6 |
| (a criar) | docs: relatórios de auditoria e de entrega |
`origin/master` continua em `af300c5`.

Diffs completos (incluem arquivos novos e migrações), fora do repositório, em `…\side-session-notes\local_de26aa6f-…\`: `fase8.diff` (196 KB), `fase9.diff` (160 KB), `recuperada-99food.diff`. Reproduzir: `git diff ea7b225 8a46526`, `git diff 8a46526 11d2f21`, `git diff af300c5 ea7b225`.
Migrações: Fase 8 `2026-12-22_ingredientes.sql`, `2026-12-22_ingredientes_checkout.sql` (+ `_rollback_2026-12-22_ingredientes.sql`); Fase 9 `2026-12-23_extratos_conciliacao.sql` (+ rollback). Todas já aplicadas em produção.

## 3. Mudanças da rodada
- **Suíte de insumos versionada:** `supabase/tests/insumos/rodar.mjs` — Postgres 17 descartável, 99 casos (migrações em ordem de produção, compatibilidade do checkout, ficha/unidades, reserva, concorrência com conexões independentes, baixa e reenvio, histórico e cancelamento, pagamento tardio, tamanho/adicional, pausa manual, estoque simples, iFood, permissões entre lojas, rollback). Confere o md5 contra a produção quando `DEFINICAO_PRODUCAO_MD5` está definido. Portou os 79 cenários antes feitos contra o Supabase real e acrescentou compatibilidade e transação.
- **Saída dos testes:** os harnesses de extratos e insumos agora encerram todas as conexões, saem naturalmente com código 0 quando tudo passa e 1 quando algo falha (demonstrado: md5 errado → "98 passaram, 1 falharam", exit 1). Também removi duas variáveis sem uso (aviso do eslint) e a colisão de porta entre suítes.
- **Financeiro:**
  1. *Filtro de período* na tela do Resumo (7/30/90 dias e datas De/Até, na URL).
  2. *Ajustes na composição*: coluna "Ajustes (extrato)" e linhas no detalhe; só lançamentos do tipo `ajuste`, ativos, **uma vez por id**, pela **data do lançamento**, fora do bruto, das taxas e dos cancelados; taxa e estorno do extrato **não** são somados (já entram como taxa do gateway e cancelados dos pedidos). Regra pura e testada em `src/lib/financas/resumo.ts`.
  3. *Borda de data no fuso da loja*: `src/lib/financas/periodo.ts` (início do dia no fuso, inclusive virada de horário de verão); a busca usa o intervalo `[início, fim)` da loja.
  4. *Vínculo manual de pedido antigo*: prefixo do id vira faixa de uuid consultada no banco; ou referência exata (`origem_codigo`, `origem_pedido_id`, `pagamento_referencia`); acima de 1 resultado pede mais caracteres. Sem varrer 2.000 pedidos.
- **Ajuste fora das fases 8/9:** só a migration recuperada `ea7b225`. Nenhum outro arquivo de produto fora das duas fases foi alterado (conferido por `git diff --name-only af300c5 HEAD`).

## 4. Resultados (sobre os commits exatos)
| Commit | tsc | eslint | vitest | build |
|---|---|---|---|---|
| `11d2f21` (Fase 9, árvore limpa) | 0 erros | 0 erros, 0 avisos | 23 arquivos, **222 testes** passam | compila |
| `8a46526` (Fase 8, worktree isolado) | 0 erros (após `next typegen`) | 0 erros | 20 arquivos, **201 testes** passam | compila* |
*No worktree o build exigiu copiar o cache de fontes do `.next` da árvore principal (o Google Fonts não resolvia fora dela); é limitação do ambiente, não do código.

Suítes em banco descartável (Postgres 17, rodadas em `11d2f21`): estoque **150**, expedição **39**, promoções **37**, insumos **99**, extratos **50** — todas passam, saída 0.

Percurso na suíte de extratos (seções 11–12), banco descartável, conexões independentes:
- carrinho (`_criar_pedido_core`) → pagamento confirmado pelo mesmo RPC do webhook → baixa de estoque → transação → extrato importado → conciliação: taxa do MP pendente + dinheiro no extrato **não** fica conciliado (dados insuficientes); depois que `registrar_taxa_gateway` informa R$ 0,30, o repasse de R$ 5,70 fecha como conciliado (esperado vindo dos pedidos); reenvio do extrato não duplica;
- webhook repetido: uma transação e uma baixa; pagamento tardio com a última unidade já vendida: pedido espera o lojista, sem baixa, fora de transações e fora do esperado;
- duas sessões do mesmo admin agindo ao mesmo tempo no mesmo pedido (finalizar×finalizar, cancelar×concluir): estado final consistente, uma transação.

## 5. O que continua sem comprovação
- **Gateway sandbox:** não há gateway configurado em loja de teste; o "pagamento" é a chamada à mesma função que o webhook usa, não uma cobrança real nem o endpoint HTTP do webhook com assinatura. O trecho Mercado Pago → webhook HTTP → banco não foi exercitado nesta rodada.
- **Resumo por canal em dado real e tela logada:** o código de leitura (`getResumoCanais`) roda só em modo demonstração e foi verificado por tipos/lint/testes das regras puras; nunca contra o banco com login. Idem a Conciliação logada.
- **Duas sessões na fila da Fase 1 (tela, Realtime, reconexão):** não verifiquei. Só fiz a corrida de duas sessões no banco. Para validar: dois navegadores/perfis com contas admin da mesma loja de teste, um pedido de teste e mudanças de status em ambos.
- **Fase 7 e `criar_pedido_entrega`:** continuam sem suíte descartável.
- iFood real, PagBank, celular físico: sem alteração.

## 6. Pendências abertas (não resolvidas)
- Commits locais ainda não enviados; `origin/master` e produção seguem em `af300c5` até a ordem de publicar.
- O snapshot `schema-ifood-condominio.sql` não inclui `2026-12-17_estoque_99food.sql`.

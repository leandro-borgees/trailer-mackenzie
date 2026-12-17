# Auditoria de entrega — MesaViva, fases 1 a 9

Data: 2026-12-17. Auditor: a mesma sessão que implementou as fases 8 e 9 (não é revisão independente; veja "Limites" no fim). Nada de produto foi alterado nesta rodada, exceto o que está dito em E.4.

## A. Resumo executivo

- **Publicadas e no remoto:** Fases 1, 2, 3, 5, 6 e 7 (HEAD = `origin/master` = `af300c5`, CI verde no último push). A Fase 4 não tem tela própria, por decisão aprovada (cozinha dentro de Pedidos).
- **Só no workspace (sem commit):** código das Fases 8 e 9 (14 arquivos modificados + diretórios novos, ~1.022 linhas a mais nos arquivos já rastreados).
- **No banco de produção, com código ainda não publicado:** as migrations da Fase 8 (arquivos `2026-12-22_*`, aplicadas na sessão anterior) e da Fase 9 (aplicada hoje com autorização do dono). O app em produção não usa essas tabelas ainda; elas só existem no banco.
- **Verificação hoje:** `tsc` 0 erros; `eslint` 0 erros e 2 avisos; `vitest` 22 arquivos / 215 testes passando; banco descartável (Postgres 17) com 4 suítes passando: estoque 150, expedição 39, promoções 37, extratos 37 casos. `npm run build` passou na Fase 9 (antes das últimas edições só de comentário/documentação).
- **Maior lacuna:** nenhuma fase foi exercitada com pagamento real (Mercado Pago/PagBank), iFood real ou celular físico; a Conciliação e o Resumo por canal **nunca rodaram logados com dado real** (só modo demonstração e banco descartável). Não consegui comprovar o fluxo carrinho → pagamento → relatório financeiro de ponta a ponta (ver E.3).
- **Produção:** SHA em produção **não verificado** diretamente; só sei que o último push no `master` (`af300c5`) teve CI verde e que a Vercel faz deploy a cada push.

## B. Versão auditada

| Item | Valor |
|---|---|
| Branch | `master` |
| HEAD local | `af300c514156b82d2093d7c8576f43d68bc44dae` |
| `origin/master` (após `git fetch` hoje) | `af300c514156b82d2093d7c8576f43d68bc44dae` (0 commits à frente/atrás) |
| Produção (Vercel) | não verificado |
| CI | `gh run list`: último run "Frete e margem por região…" = success (2026-12-17 20:31Z) |
| Alterações sem commit | 14 arquivos rastreados modificados (CLAUDE.md, schema snapshot, cardápio, estoque, promoções, produto, `produtos.ts`, financas page/view etc.) + novos: `src/components/admin/insumos/`, `src/lib/{insumos,financas}/`, `src/lib/data/{insumos,insumos-actions,conciliacao}.ts`, `src/lib/mock/{insumos,financas}.ts`, `src/app/api/financas/`, `gestao/financas/{ResumoCanal,ConciliacaoView,AbasFinancas}.tsx`, `supabase/tests/extratos/`, `docs/auditoria-entrega-fases-1-9.md`, 3 migrations + 2 rollbacks de Fase 8/9 |
| AGENTS.md | não existe no repositório (nenhum rastreado); o CLAUDE.md contém o aviso do Next.js 16 |

Commits por fase (remoto): Fase 1 `b6ad85c`; Fase 2 `43b8ede`; Fase 3 `fcaeb0e`; Fase 5 `6568e71`; Fase 6 `45838b4`; Fase 7 `af300c5`. Fase 4: sem commit próprio (parte de Pedidos, `AdminPedidosView.tsx`). Fases 8 e 9: **sem commit**.

Migrations, em ordem de dependência (todas em `supabase/migrations-aplicadas/`):
1. `2026-12-17_estoque.sql` (Fase 2) — aplicada em produção (CLAUDE.md).
2. `2026-12-18_estoque_contagem.sql` (Fase 3) — aplicada em 17/12 (CLAUDE.md).
3. `2026-12-19_expedicao.sql` (Fase 5) — aplicada.
4. `2026-12-20_promocoes_margem.sql` (Fase 6) — aplicada.
5. `2026-12-21_frete_margem.sql` (Fase 7) — aplicada.
6. `2026-12-22_ingredientes.sql` + `2026-12-22_ingredientes_checkout.sql` (Fase 8) — aplicadas em produção (depende de 1, de `_criar_pedido_core`).
7. `2026-12-23_extratos_conciliacao.sql` (Fase 9) — aplicada hoje; independente das anteriores (só usa `lojas`, `pedidos`, `is_admin_da_loja`).
Rollbacks: Fase 8 e 9 têm `_rollback_*.sql`.
Fonte da evidência de aplicação: execução da sessão (apply_migration) e CLAUDE.md; **não** reconferi cada migration das fases 2–7 contra a tabela `supabase_migrations` hoje.

Inacessível/não usado: produção (Vercel) e painel do iFood/MP; mockups originais das Fases 1–7 (só os das 8 e 9 estavam anexados nas mensagens).

## C. Matriz de requisitos

Legenda: **EV** entregue e verificado; **IS** implementado, sem verificação suficiente; **P** parcial; **A** ausente; **FE** fora do escopo aprovado.
"Teste auto" = rodado hoje (vitest/DB descartável). Linhas/arquivos citados são os do HEAD/workspace.

| Fase | Requisito | Estado | Evidência no código | Evidência de teste | Pendência/desvio |
|---|---|---|---|---|---|
| 1 | Quadro único (Novos/Em preparo/Prontos/Em entrega), regras puras | IS | `src/lib/pedidos/quadro.ts`, `AdminPedidosView.tsx` | `quadro.test.ts`, `quadro-coleta.test.ts` passam | Conferido só em mock (CLAUDE.md); "Novos" fica vazia por desenho |
| 1 | Histórico, busca por código interno e do canal, selos de origem | IS | `codigo.ts`, `OrigemBadge` | testes de `codigo`? não há dedicado | não exercitado logado |
| 1 | Tempo real, reconexão, 2 sessões, falha isolada por pedido | **Sem verificação** | realtime existente | nenhum | CLAUDE.md admite "realtime, 2 operadores e iFood não exercitados" |
| 2 | Controle opcional, saldo, movimentação, reserva 20 min, baixa, reversão | EV (banco) | `2026-12-17_estoque.sql` | `supabase/tests/estoque/rodar.mjs`: 150 casos OK hoje | |
| 2 | Última unidade simultânea, reenvio de evento, pagamento após reserva expirada, iFood com/sem vínculo | EV (banco) | idem (`confirmar_pagamento_pedido`, `ifood_registrar_pedido`) | mesma suíte (conexões independentes) | iFood "baixa só se items[].id = ifood_item_id" **não confirmado com pedido real** |
| 2 | Taxa de gateway quando Pix/cartão passa de pendente a confirmado | Implementado, parcial | `registrar_taxa_gateway`, `src/lib/pagamento/taxa.ts` | `taxa.test.ts` + suíte estoque | MP validado em produção em 10/2026; fluxo com a Fase 2 só por webhook simulado; PagBank sem leitura de taxa |
| 2 | Previsão com janela de 15 dias | IS | `src/lib/estoque/previsao.ts` | `previsao.test.ts` passa | confirmar o valor "15" na leitura (não reconferido linha a linha hoje) |
| 3 | Indicadores abrem a lista certa, faixa selecionável, comparação com histórico, dados insuficientes | IS | `src/lib/estoque/pico.ts`, Início | `pico.test.ts` passa | telas não exercitadas logadas |
| 3 | Contagem rápida usa movimentação, preserva reservas | EV (banco) | `estoque_contar` (`2026-12-18`) | suíte estoque | |
| 4 | Cozinha dentro de Pedidos: itens, adicionais, obs, prazo, "Marcar como pronto" | IS | `AdminPedidosView.tsx` (texto "Marcar como pronto") | sem teste dedicado | tela independente de cozinha = FE (decisão aprovada) |
| 5 | Filtro Expedição, responsável não move, saída move, "Prontos sem coleta" | EV (regra+banco) | `src/lib/pedidos/expedicao.ts`, `2026-12-19_expedicao.sql` | `expedicao.test.ts`; `supabase/tests/expedicao`: 39 casos OK hoje | link do entregador/cliente e GPS só testados com GPS simulado |
| 5 | Localização ausente/antiga | IS | `src/lib/entrega/rastreio.ts` | `rastreio.test.ts` | celular real não testado |
| 6 | Simulação, rascunho, paridade de arredondamento com checkout, resultados | EV (banco) | `src/lib/promocoes/{contribuicao,preco}.ts`, `2026-12-20` | `supabase/tests/promocoes`: 37 casos OK (inclui 33.000+ combinações preço×percentual vs Postgres) | |
| 6 | R$ 12 → R$ 8 de contribuição: 100 de referência exige 150 | EV | `contribuicao.ts` (`empate`) | teste `expect(empate(u(32),u(28),100)).toEqual({unidades:150, aumento:50})` passa | |
| 6 | Custo ausente, margem ≤ 0, estorno, histórico preservado | IS | `pedido_item_promocoes`, `promocao_resultados` | casos na suíte promoções | estorno real não testado |
| 7 | Relatório por faixa, custo real×estimado, simulador, pedido mínimo | IS | `src/lib/entrega/margem.ts`, `2026-12-21` | `margem.test.ts` passa | o próprio CLAUDE.md lista pendente: conferir pedido de entrega real e o diálogo "valor da entrega mudou" |
| 7 | Checkout aberto durante mudança de regra, preservar histórico | IS | `criar_pedido_entrega` (`entrega_regra_mudou`) | testado na época (sessão anterior, banco real com lojas `zz-`) | **não reexecutado hoje** (sem harness descartável para a Fase 7) |
| 8 | Ficha técnica, unidades, conversões, custo, tamanho substitui base, adicional soma | EV (produção, lojas zz-) | `src/lib/insumos/calculo.ts`, `2026-12-22_ingredientes*.sql` | `calculo.test.ts` passa hoje; 79 cenários de banco rodados na sessão anterior (`f8.cjs`, fora do repositório) | o script de 79 cenários **não está no repo** e não foi reexecutado hoje |
| 8 | Carrinho soma consumo do mesmo ingrediente, concorrência ×5, reenvio, histórico após mudar ficha | EV (produção, lojas zz-) | `_criar_pedido_core`, `pedido_item_insumos` | mesmos 79 cenários (sessão anterior) | idem: não reproduzível por terceiro sem o script |
| 8 | Disponibilidade no canal próprio, pausa manual separada, convivência com estoque por unidade | IS | `insumos_indisponiveis`, `disponibilidade.ts`; gatilho de modos excludentes | cenários da sessão anterior | iFood/99Food: só pendência; nada pausado nos marketplaces (por desenho) |
| 9 | Resumo por canal × gateway, origem de cada valor, composição, data da venda e fuso | Parcial | `src/lib/data/conciliacao.ts` (`getResumoCanais`), `ResumoCanal.tsx` | só modo demonstração (desktop+celular) | sem seletor de período na tela (só `?de=&ate=`); sem linha "outros ajustes"; origem "extrato/manual" não entra no resumo; nunca rodou logado |
| 9 | Taxa pendente ≠ zero; PagBank sem `gateway_taxas` = desconhecida | IS | `conciliacao.ts` (`taxas.has(id)` → null) | testes `conciliacao.test.ts` (taxa null/0) | não conferido com dado real |
| 9 | CSV padrão + modelo + limites + prévia (período, válidas, duplicadas, erros por linha) | EV (parser) / IS (tela) | `src/lib/financas/extrato.ts`, `ConciliacaoView.tsx` | `extrato.test.ts` (7); prévia na RPC testada no banco | tela de importação não exercitada com arquivo real |
| 9 | Deduplicação: reenvio, período sobreposto, linhas iguais, concorrência | EV (banco descartável) | `extrato_importar` (`2026-12-23`) | `supabase/tests/extratos`: 37 casos, incluindo 2 importações simultâneas em conexões independentes | |
| 9 | Desfazer preserva original | EV (banco) | `extrato_desfazer` | caso 9 da suíte | |
| 9 | Status Conciliado/A receber/Diferença/Sem vínculo/Insuficientes/Vencido | EV (lógica pura) | `conciliacao.ts` | `conciliacao.test.ts` (7), caso 540/510 = −R$ 30 | evidências "saldo liberado do gateway" e "crédito bancário" só distinguidas pela origem do arquivo |
| 9 | Repasse agregado sem inventar distribuição; estorno posterior ajusta | EV (lógica pura) | `semDistribuicao`, `composicao` | testes acima | |
| 9 | Anotação não confirma recebimento; vínculo manual com motivo e trilha | EV (banco) | `extrato_revisar`, `extrato_vincular` | caso 10 da suíte | |
| 9 | Permissões entre lojas, RLS | EV (banco descartável) | políticas `is_admin_da_loja` | casos 2 e 7 | também confirmado `anon` sem execute em produção |
| 9 | Filtros na URL, detalhe preserva filtros, estados vazio/indisponível, celular | IS | `ConciliacaoView.tsx` | demonstração: sem rolagem lateral a 375 px | filtro por gateway só via "Origem" |
| 9 | Integrações pausadas (99Food/Keeta/multiunidade) fora | EV | nenhum arquivo dessas áreas alterado nas Fases 8/9 | `git diff --stat` | |

## D. Achados priorizados

**Alto**
1. **Fases 8 e 9 estão no banco de produção e não no Git.** Impacto: se este diretório for perdido (está num OneDrive, com 14 arquivos modificados e dezenas de novos), o banco fica à frente do código e do histórico; nenhum commit documenta o estado. Reproduzir: `git status`. Correção: commitar as Fases 8 e 9 em commits separados (aguardando "publica").
2. **Script de 79 cenários da Fase 8 não está no repositório** (`f8.cjs` no scratchpad temporário). Impacto: a prova mais forte da Fase 8 (concorrência no checkout com ingredientes) não é reproduzível por um segundo auditor. Correção: converter para uma suíte descartável como `supabase/tests/estoque` (a base já existe) e versionar.

**Médio**
3. **Resumo por canal sem controle de período e sem ajustes.** Esperado: filtro de período na tela e uma linha para ajustes. Observado: só `?de=&ate=` na URL; ajustes ausentes. Correção: seletor de período + somar lançamentos `ajuste` do extrato à composição.
4. **Vínculo manual por código de pedido varre até 2.000 pedidos no servidor** (`src/app/api/financas/conciliacao/route.ts`, filtro de prefixo em memória). Lojas maiores podem não achar pedidos antigos. Correção: consulta por intervalo de UUID ou campo de código curto indexado.
5. **Recorte de data do resumo usa `inicioDoDiaSPemUTC` (São Paulo) para a busca e o fuso da loja só depois** (`getResumoCanais`): em lojas fora do fuso de SP pode faltar ou sobrar pedido na borda do período. Correção: calcular o início no fuso da loja.
6. **Fase 7 e `criar_pedido_entrega` sem suíte de banco descartável**: a prova foi feita em sessão anterior contra o banco real. Correção: harness próprio, rodado antes de qualquer mudança no checkout.
7. **Realtime, reconexão e duas sessões (Fase 1) nunca exercitados** — pelo CLAUDE.md. Requisito explícito do pedido de auditoria; sem evidência.

**Baixo**
8. Harness `supabase/tests/extratos/rodar.mjs` não encerra o processo sozinho (conexão principal fica aberta; o `timeout 250` do comando devolve 124 mesmo com 37/37 passando). Correção: `process.exit(0)` ao final.
9. Eslint: 2 avisos de variável sem uso em `supabase/tests/extratos/rodar.mjs` (`comprar`, `confirmar`, linhas 81 e 83; sobras copiadas do harness de promoções).
10. Decisões tomadas por falta de detalhe: (a) "Repasses confirmados" soma o dinheiro que chegou também nos repasses com diferença (a diferença aparece à parte em "Divergência"); (b) divergência = soma dos módulos; (c) CSV com `;` e `sentido` opcional; (d) o iFood nunca recebe líquido estimado.
11. O formato real de extrato de nenhum provedor foi implementado (falta amostra).

**Críticos:** nenhum encontrado, com a ressalva de que fluxos reais de pagamento não foram exercitados.

## E. Testes executados e bloqueios

### E.1 Comandos (hoje)
| Comando | Resultado |
|---|---|
| `npx tsc --noEmit` | exit 0 |
| `npx eslint .` | exit 0; 0 erros, 2 avisos (D.9) |
| `npx vitest run` | 22 arquivos, **215 testes passam** |
| `npm run build` | compilou com sucesso (Fase 9, antes dos ajustes só de texto); não repeti o build completo após esses ajustes |
| `node supabase/tests/estoque/rodar.mjs` | 150 passaram, 0 falharam |
| `.../expedicao/rodar.mjs` | 39 passaram, 0 falharam |
| `.../promocoes/rodar.mjs` | 37 passaram, 0 falharam |
| `.../extratos/rodar.mjs` | 37 passaram, 0 falharam (processo não encerra sozinho) |
| CI do GitHub | último push em `master` = success |
Observação de ambiente: as suítes exigem `PG_BIN`/`PG_DEPS` (README em `supabase/tests/estoque`). As duas primeiras execuções de expedição/extratos falharam por **colisão de porta 54996** (extratos copiou a porta de expedição); corrigi extratos para 54997. É problema do harness, não do banco.

### E.2 Concorrência
As suítes de banco abrem conexões independentes (estoque: última unidade; extratos: duas importações simultâneas, caso 8). Teste sequencial não foi usado como prova. **Concorrência real em produção/MP/iFood: não verificada.**

### E.3 Fluxo carrinho → pagamento → financeiro
**Não comprovado de ponta a ponta.** Sem gateway na `loja-teste` e proibição de criar cobrança no Erivan, o trecho "pagamento confirma → `transacoes` → Resumo por canal" só existe por (a) webhooks com assinatura simulada (sessão da Fase 2), (b) funções SQL no banco descartável, (c) leitura de código. Para validar: loja de teste com gateway em modo sandbox + 1 pedido Pix aprovado + importar um extrato de teste com `pedido=<id>`.

### E.4 O que NÃO foi verificado
- Telas logadas com dado real: Fase 1 (tempo real), Fase 3 (Início), Fase 9 (Resumo e Conciliação).
- Celular físico (rastreio), iFood real (`readyToPickup`/baixa por `items[].id`), PagBank (taxa), Pix/cartão na Fase 8 e 9.
- Mockups aprovados das Fases 1–7 (não anexados nesta rodada); a comparação visual só foi feita para 8 e 9, e na 9 apenas em modo demonstração.
- Produção: SHA e deploy.
- Alterei apenas `supabase/tests/extratos/rodar.mjs` (porta) e este relatório; nenhum código de produto.

## F. Ordem sugerida de correção e validação

1. **Antes de qualquer publicação:** commitar Fase 8 e Fase 9 separadamente (migrations já estão no banco; o código novo só lê tabelas que já existem, e a aba Conciliação degrada se faltar tabela).
2. Versionar o script de 79 cenários da Fase 8 como suíte descartável (D.2) e rodar junto com estoque.
3. Corrigir D.5 (fuso da borda) e D.4 (busca de pedido) antes de lojas fora de SP/com volume usarem a Conciliação.
4. Acrescentar o seletor de período e a linha de ajustes ao Resumo (D.3).
5. Validar com login real de lojista (uma sessão autorizada): Resumo, importação de um CSV de teste, vínculo manual, desfazer.
6. Validar Fase 7 e checkout em loja de teste com gateway sandbox (E.3).
Fases que podem sair separadas: 8 e 9 são independentes entre si no código, mas a 8 altera o checkout/cardápio (`_criar_pedido_core`, produto/cardápio) e deve sair primeiro e sozinha; a 9 só adiciona tabelas/rotas/telas.

## G. Material para a segunda auditoria

- Fases 1–7: `git log b6ad85c^..af300c5` (diffs por commit: `b6ad85c`, `43b8ede`, `fcaeb0e`, `6568e71`, `45838b4`, `af300c5`).
- Fases 8 e 9 (só locais): `git diff` (arquivos rastreados) e `git status --short` para os novos; arquivos críticos:
  - Fase 8: `supabase/migrations-aplicadas/2026-12-22_ingredientes*.sql`, `src/lib/insumos/*`, `src/lib/data/insumos*.ts`, `src/components/admin/insumos/*`.
  - Fase 9: `supabase/migrations-aplicadas/2026-12-23_extratos_conciliacao.sql`, `src/lib/financas/*`, `src/lib/data/conciliacao.ts`, `src/app/api/financas/*`, `src/app/l/[lojaSlug]/gestao/financas/*`, `supabase/tests/extratos/rodar.mjs`.
- Reproduzir testes: `npx vitest run`; `npx tsc --noEmit`; `npx eslint .`; suítes de banco conforme `supabase/tests/estoque/README.md` (npm i do `@embedded-postgres/windows-x64` e `pg`).
- Evidência visual: capturas da Conciliação e do Resumo em modo demonstração (sem dado pessoal) foram vistas na sessão de implementação, mas **não estão salvas em arquivo**.

## Limites desta auditoria

Quem audita é a sessão que implementou as Fases 8 e 9 e conduziu as anteriores; as linhas das Fases 1–7 se apoiam no CLAUDE.md, nos commits, nos testes reexecutados hoje e na memória dessas sessões, não em nova leitura integral do código. Recomenda-se que o segundo revisor refaça por conta própria ao menos: a suíte de banco, a leitura de `_criar_pedido_core` pós-Fase 8 e a rota `/api/financas/extrato`.

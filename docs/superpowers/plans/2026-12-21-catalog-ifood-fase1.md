# Catalog do iFood, Fase 1: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lojista envia produto do Trailler ao iFood (categoria + item + complementos + preço/status por canal), preço e status em lote ficam sincronizados (até 2 s; 100+ itens em até 10 s), a disponibilidade pode ser agendada, e o painel lista catálogo e itens do iFood, com repetição em erro temporário. Cobre todos os critérios obrigatórios da página oficial (`docs/plano-catalogo-escrita.md`).

**Architecture:** Conversor puro (produto Trailler → corpo iFood) + camada de servidor que resolve a conta fonte, chama a API e grava o vínculo; rotas `/api/integracoes/ifood/cardapio/*` no padrão das existentes; botão e selo no editor do Cardápio. Resultado por conta, falha no iFood nunca desfaz a mudança local (padrão de `pausar-item.ts`).

**Tech Stack:** Next.js 16, TypeScript, Supabase (service role no servidor), vitest.

**Spec:** `docs/superpowers/specs/2026-12-21-catalog-ifood-design.md`

## Global Constraints

- Critérios oficiais (21/12): além do planejado, SÃO OBRIGATÓRIOS `contextModifiers` por canal (DEFAULT, WHITELABEL, INDOOR), agendamento de disponibilidade, preço/status em lote com acompanhamento de `batchId`, validação de limites (título ≤ 100, descrição ≤ 500, preço > 0, status AVAILABLE/UNAVAILABLE) e textos em pt-BR, es-CO e en-US. Pizza, combo e multi-catálogo continuam "se aplicável" (Fase 4).

- Módulo só ativo com `moduloIfoodAtivo("catalog")`; rotas respondem 403 com `MENSAGEM_MODULO_INDISPONIVEL` sem ele.
- Loja vem do servidor: `exigirAdminDaLoja(lojaId)`; todo id do cliente é conferido contra a loja. Nunca confiar em `loja_id` do cliente.
- Desenvolvimento e teste SOMENTE na `loja-teste`; nunca na loja real `trailer-do-erivan`; nunca conectar/renovar token da `loja-teste` pelo dev local (mesmo banco do cron de produção): chamadas reais ao iFood só pelo deploy de produção com chaves de teste.
- Nada é publicado (push) sem o dono dizer "publica"; nenhuma migration aplicada sem OK explícito.
- Erro 4xx do iFood nunca é repetido; 5xx e falha de rede repetem com backoff (spec do chamado).
- Envio só quando o lojista clica; nunca altera o cardápio do Trailler.
- Padrão de dados: leitura em `src/lib/data/*.ts` sem "use client"; escrita client-side em arquivo separado com "use client".
- Verificação: `npx tsc --noEmit`, `npx eslint src`, `npx vitest run` limpos antes de cada commit. Commits terminam com `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Produto sem categoria preenchida: usa categoria "Geral" (não falha e não cria categoria vazia duplicada a cada envio).
2. Enviar duas vezes o mesmo produto: segunda vez atualiza o item vinculado, nunca cria duplicata.
3. Nome de categoria com maiúscula/acento diferente de uma já existente no iFood: reaproveita a existente.
4. iFood fora do ar ou 5xx no meio do envio: lojista vê mensagem clara, vínculo só é gravado após sucesso.
5. Conta fonte desconectada ou várias contas sem fonte definida: erro claro, nada é chamado.

---

### Task 1: Descobrir o formato real da escrita no catálogo

**Files:**
- Create: `docs/plano-catalogo-escrita.md` (formato confirmado de `POST /categories`, `PUT /items`, preço, status, `GET /items`)

**Interfaces:**
- Produces: corpos JSON de exemplo e respostas de erro reais, que as Tasks 3, 4 e 5 usam como fixtures.

- [ ] **Step 1:** Abrir pelo navegador embutido a documentação do módulo Catalog em `developer.ifood.com.br/pt-BR/docs/food/guides/modules/catalog` (criar categoria, criar/atualizar item, preço, status). Se o Cloudflare barrar, NÃO contornar: seguir para o passo 2.
- [ ] **Step 2:** Se a documentação não abrir, pedir ao dono o texto das páginas "Criar categoria" e "Criar item" (colar no chat) e usar também o JSON real já lido da loja de teste (`catalogo-mapper.test.ts` tem fixture do GET).
- [ ] **Step 3:** Escrever `docs/plano-catalogo-escrita.md` com: corpo mínimo de cada chamada, campos obrigatórios, onde vai o `merchantId`/`catalogId`, forma da resposta e do erro. Marcar o que ficou sem confirmação (validado só na Task 8).
- [ ] **Step 4:** Commit `docs: formato da escrita no catálogo do iFood`.

### Task 2: Repetição com backoff compartilhada (sem repetir 4xx)

**Files:**
- Create: `src/lib/ifood/repetir.ts`, `src/lib/ifood/repetir.test.ts`
- Modify: `src/lib/ifood/merchant.ts:11-24` (passar a importar a função daqui)

**Interfaces:**
- Produces: `repetirSeTemporario<T>(acao: () => Promise<T>, opcoes?: { tentativas?: number; baseMs?: number; esperar?: (ms: number) => Promise<void> }): Promise<T>`. Repete só em `ErroIfood` com `statusOrigem >= 500` ou erro de rede (não `ErroIfood`); 429 respeita `detalhe.esperaSegundos` (máx. 5 s) e repete; demais 4xx lança na hora.

- [ ] **Step 1:** Escrever `repetir.test.ts` com `esperar` falso: (a) 500, 500, depois sucesso → 3 chamadas, resolve; (b) 400 → 1 chamada, lança; (c) 404 → 1 chamada; (d) 500 sempre → 3 chamadas (tentativas = 3) e lança; (e) erro de rede (`TypeError`) repete; (f) 429 com `esperaSegundos: 2` espera 2000 ms.
- [ ] **Step 2:** Rodar `npx vitest run src/lib/ifood/repetir.test.ts`; esperado: FALHA (módulo não existe).
- [ ] **Step 3:** Implementar `repetirSeTemporario` em `repetir.ts` (a lógica de `comRepeticao` atual, com as regras acima); em `merchant.ts` trocar `comRepeticao` por um alias de import para não mudar o comportamento das leituras.
- [ ] **Step 4:** Rodar o teste e `npx vitest run src/lib/ifood`; esperado: tudo passa.
- [ ] **Step 5:** Commit `iFood: repeticao com backoff compartilhada (sem repetir 4xx)`.

### Task 3: Conversor produto → corpo do iFood (puro)

**Files:**
- Create: `src/lib/ifood/catalogo-escrita.ts`, `src/lib/ifood/catalogo-escrita.test.ts`

**Interfaces:**
- Consumes: formatos de `docs/plano-catalogo-escrita.md` (Task 1).
- Produces: `interface ProdutoParaIfood { id: string; nome: string; descricao: string | null; categoria: string | null; preco: number; disponivel: boolean; tamanhos: { nome: string; preco: number }[]; grupos: { ifood_grupo_id: string | null; nome: string; minimo: number; maximo: number; opcoes: { ifood_opcao_id: string | null; nome: string; preco: number; disponivel: boolean }[] }[] }`; `nomeDaCategoria(p: ProdutoParaIfood): string` (vazio vira "Geral"); `normalizarNome(s: string): string` (minúsculas, sem acento, espaços colapsados); `acharCategoria(categorias: { id: string; name: string }[], nome: string): { id: string; name: string } | undefined`; `corpoDaCategoria(nome: string)`; `corpoDoItem(p: ProdutoParaIfood, categoriaId: string, itemIdExistente?: string)`.

- [ ] **Step 1:** Escrever testes: categoria vazia → "Geral"; `acharCategoria` casa "Lanches" com " lanches " e "LANCHES" e "Lanchés"; `corpoDoItem` com preço 12.5 e 2 grupos grava preços como números com 2 casas, mínimo/máximo dos grupos, opção indisponível com status `UNAVAILABLE`; com `itemIdExistente` o corpo usa esse id (atualização, nunca novo id); tamanhos viram um grupo obrigatório (mín 1, máx 1) chamado "Tamanho"; produto sem grupos nem tamanhos gera item sem `optionGroups`; nome com mais caracteres que o limite do iFood é recusado com erro claro (limite confirmado na Task 1).
- [ ] **Step 2:** Rodar os testes; esperado: FALHA.
- [ ] **Step 3:** Implementar as funções acima, sem I/O.
- [ ] **Step 4:** Rodar os testes; esperado: passam. `npx tsc --noEmit` limpo.
- [ ] **Step 5:** Commit `iFood Catalog: conversor produto -> item (puro, testado)`.

### Task 4: Publicar item (servidor) e rota

**Files:**
- Modify: `src/lib/ifood/client.ts` (acrescentar `ifoodPut<T>(conexao, caminho, corpo)`)
- Create: `src/lib/ifood/publicar-item.ts`, `src/app/api/integracoes/ifood/cardapio/publicar/route.ts`

**Interfaces:**
- Consumes: `resolverFonte(lojaId)`, `lerCatalogoDaConta`, `comoConexaoId` (existentes), Task 2 e Task 3.
- Produces: `publicarProduto(lojaId: string, produtoId: string): Promise<{ itemId: string; categoriaId: string; criado: boolean }>`; rota `POST` com corpo `{ lojaId, produtoId }` devolvendo `{ ok: true, itemId, criado }` ou `{ error }` com status 403/404/409/502.

- [ ] **Step 1:** Implementar `ifoodPut` igual a `ifoodPost` com método PUT.
- [ ] **Step 2:** Implementar `publicarProduto`: lê o produto (`produtos` + `produto_tamanhos` + `produto_grupos`/`produto_opcoes`) com service role filtrando `loja_id`; resolve a fonte (erro 409 se nenhuma conta serve); lista catálogos e categorias; `acharCategoria` ou `POST /categories`; `PUT /items` via `repetirSeTemporario`; SÓ DEPOIS de sucesso grava vínculo (`produto_vinculos_externos` tipo `item`, e `produtos.ifood_item_id` quando a loja tem uma conta só) e os `ifood_grupo_id`/`ifood_opcao_id` devolvidos.
- [ ] **Step 3:** Rota: `moduloIfoodAtivo("catalog")`, `exigirAdminDaLoja`, confere que o produto pertence à loja, chama `publicarProduto`, converte `ErroIfood` em mensagem para o lojista.
- [ ] **Step 4:** Teste de `publicarProduto` com o cliente HTTP e o banco substituídos: já vinculado → só `PUT /items`, sem `POST /categories` e sem novo vínculo; falha 500 → nada é gravado no banco; sem fonte → erro 409 e nenhuma chamada.
- [ ] **Step 5:** `npx tsc --noEmit`, `npx eslint src`, `npx vitest run`; commit `iFood Catalog: enviar produto ao iFood`.

### Task 5: Preço do produto vai ao iFood

**Files:**
- Create: `src/lib/ifood/preco-item.ts`, `src/lib/ifood/preco-item.test.ts`, `src/app/api/integracoes/ifood/cardapio/preco/route.ts`
- Modify: `src/lib/data/integracoes-actions.ts` (função cliente que chama a rota, no padrão de `cardapio/status`), e o ponto de salvar produto no Cardápio (localizar com `grep -rn "preco" src/app/l/[lojaSlug]/gestao/cardapio/AdminCardapioSupabase.tsx`)

**Interfaces:**
- Produces: `sincronizarPrecoPorConta(lojaId: string, produtoId: string, preco: number): Promise<ResultadoConta[]>` (tipo de `pausar-item.ts`), mesmo contrato: conta desconectada ou sem módulo = "manual"; falha = "falhou"; nunca lança.

- [ ] **Step 1:** Testes (cliente HTTP falso): duas contas vinculadas, uma falha → resultado "confirmado" + "falhou", sem lançar; sem vínculo → lista vazia; preço enviado com 2 casas.
- [ ] **Step 2:** Rodar; esperado: FALHA. Implementar `preco-item.ts` espelhando `pausar-item.ts` (endpoint de preço conforme `docs/plano-catalogo-escrita.md`) com `repetirSeTemporario`.
- [ ] **Step 3:** Rota `preco` (mesmo padrão de `cardapio/status/route.ts`: autentica, confere que o produto é de loja administrada, módulo `catalog`). No salvar do produto, chamar a rota DEPOIS de gravar localmente e mostrar o resultado por conta; falha do iFood nunca desfaz o preço local.
- [ ] **Step 4:** Rodar tudo (tsc, eslint, vitest); commit `iFood Catalog: preco sincroniza com o iFood`.

### Task 6: Listar catálogos e itens do iFood

**Files:**
- Create: `src/app/api/integracoes/ifood/cardapio/catalogo/route.ts`
- Modify: `src/app/l/[lojaSlug]/gestao/integracoes/PainelIfood.tsx` (bloco "Cardápio no iFood")

**Interfaces:**
- Produces: `GET`-equivalente via `POST { lojaId }` devolvendo `{ catalogos: {id, contexto}[], categorias: {id, nome, itens: {id, nome, preco, status}[]}[] }` lido com `lerCatalogoDaConta` (autenticação, `GET /catalogs`, `GET /items` aparecem nos logs).

- [ ] **Step 1:** Rota com `exigirAdminDaLoja` e módulo; leitura via fonte; formato de saída enxuto.
- [ ] **Step 2:** Bloco no `PainelIfood.tsx`: botão "Ver cardápio no iFood" que abre a lista (categorias e itens, status e preço), com estado vazio e erro.
- [ ] **Step 3:** tsc, eslint, vitest; commit `iFood Catalog: lista catalogo e itens do iFood no painel`.

### Task 7: Botão "Enviar ao iFood" e selo no Cardápio

**Files:**
- Modify: `src/app/l/[lojaSlug]/gestao/cardapio/AdminCardapioSupabase.tsx` (e o dialog "Editar produto"), `src/lib/data/integracoes-actions.ts`

**Interfaces:**
- Consumes: rota `cardapio/publicar` (Task 4).
- Produces: `enviarProdutoAoIfood(lojaId: string, produtoId: string): Promise<{ ok: true; criado: boolean } | { ok: false; erro: string }>` (arquivo "use client").

- [ ] **Step 1:** Botão visível só com loja que tem conta iFood conectada e módulo ativo; ao clicar, confirma ("Vai criar/atualizar este produto no iFood") e chama `enviarProdutoAoIfood`.
- [ ] **Step 2:** Selo por produto: "No iFood" (vinculado), "Não enviado", e mensagem de erro após falha; sem alterar o produto local.
- [ ] **Step 3:** Conferir no navegador embutido em modo mock/sem módulo: sem erro de console e sem o botão quando o módulo está desligado.
- [ ] **Step 4:** tsc, eslint, vitest; commit `iFood Catalog: botao Enviar ao iFood no Cardapio`.

### Task 7b: Canais (contextModifiers), lote e agendamento

**Files:**
- Modify: `src/lib/ifood/catalogo-escrita.ts` (+ teste), `src/lib/ifood/preco-item.ts`
- Create: `src/lib/ifood/lote-catalogo.ts`, `src/lib/ifood/lote-catalogo.test.ts`, `src/lib/ifood/validar-catalogo.ts` (+ teste)

**Interfaces:**
- Produces: `validarItem(p: ProdutoParaIfood): string[]` (lista de problemas em português; vazia = ok; limites da spec); `atualizarEmLote(conexao, merchantId, mudancas: { externalCode: string; preco?: number; status?: "AVAILABLE" | "UNAVAILABLE"; contexto?: "DEFAULT" | "WHITELABEL" | "INDOOR" }[]): Promise<{ batchId: string; ok: number; falhas: number }>` (acompanha `GET /batch/{batchId}` até `COMPLETED`, sem polling agressivo); opção de enviar preço/status por canal via `contextModifiers` em `corpoDoItem`.
- Agendamento de disponibilidade: o formato (turnos/dias/datas) NÃO está descrito nas páginas lidas: descobrir na loja de teste (Task 8) e só então fechar a interface `agendarDisponibilidade`.

- [ ] **Step 1:** Testes de `validarItem`: título 101 caracteres, descrição 501, preço 0 e negativo, status inválido, textos em es-CO/en-US com acentos passam.
- [ ] **Step 2:** Teste de `atualizarEmLote` com cliente falso: 150 itens viram chamadas em blocos sem repetir `externalCode`, espera o lote COMPLETED com intervalo crescente e curto, conta falhas por item.
- [ ] **Step 3:** Implementar, rodar tsc/eslint/vitest; commit `iFood Catalog: canais, lote e validacao`.

### Task 8: Validar na loja de teste e reunir evidência

**Files:**
- Create: `docs/roteiro-videos-catalog-ifood.md`

- [ ] **Step 1:** Pedir ao dono o "publica"; só então fazer push e aguardar o deploy verde (`gh run list --limit 3`).
- [ ] **Step 2:** Na `loja-teste` (pelo site de produção, chaves de teste), exercitar: enviar produto novo com complemento, reenviar (atualiza), mudar preço, pausar/reativar, erro tratado (conta desconectada). Conferir no Portal do Parceiro. Corrigir `docs/plano-catalogo-escrita.md` com o que o iFood realmente aceitou.
- [ ] **Step 3:** Escrever o roteiro de vídeos (cenários da spec, horários, endpoints esperados nos logs) e a regra de exportar o log logo depois (60 registros por página).
- [ ] **Step 4:** Atualizar `CLAUDE.md` (seção iFood) com o que existe e o que não foi testado; commit.

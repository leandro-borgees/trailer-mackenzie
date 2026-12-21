# Catalog do iFood: publicar o cardápio do Trailler (desenho)

Data: 2026-12-21. Estado: escopo ampliado em 21/12, aguardando aprovação do dono. Nada construído.

## Intenção e porquê

Homologar o módulo **Catalog** do iFood para completar o ecossistema (Orders, Events e Merchant já homologados).
Decisão do dono: não é para um lojista específico; o alvo é passar na homologação com algo que funcione de verdade.
A homologação do Catalog é por chamado, com vídeo de cada cenário e logs do portal; só se pede agenda com tudo pronto
(o iFood manda os checklists oficiais nesse momento).

## O que o iFood exige (resposta do chamado de dúvidas, gerada por IA: NÃO é a lista oficial)

- Obrigatório: autenticação, `GET /catalogs`, `GET /items`, criar categoria (`POST /categories`) e item (`PUT /items`) pela
  nossa aplicação (ler e mudar preço/status não basta), atualizar preço e status refletindo no iFood em até 2 s, tratar
  erros com nova tentativa espaçada (backoff) nos erros temporários e sem repetir em 4xx.
- Só se fizer sentido para o negócio: complementos (`contextModifiers`), disponibilidade agendada, pizza.

## Objetivos

1. No editor do produto (Cardápio), botão **"Enviar ao iFood"**: cria a categoria (se não existir) e o item na conta
   fonte do catálogo, com os grupos de complementos que o produto já tem. Grava o vínculo (`produto_vinculos_externos`,
   `produtos.ifood_item_id`), como a importação já faz.
2. Produto vinculado: mudar **preço** aqui envia o preço novo ao iFood (até 2 s); **disponibilidade** já sincroniza
   (`pausar-item.ts`).
3. Tela/ação para **listar** catálogos e itens do iFood (exigência `GET /catalogs` e `GET /items`): a prévia de
   importação já lê; reaproveitar e mostrar o que está publicado.
4. Erros do iFood viram mensagem clara ao lojista; erro temporário (5xx, 429, rede) repete com backoff; 4xx não repete.
5. Gravar evidência para o chamado: roteiro de vídeo e conferência dos logs do portal por cenário.

## Escopo ampliado pelo dono (21/12): nada fica de fora

Entram também: pizza, disponibilidade agendada, apagar item, editar categoria depois de criada, preço por tamanho de opção
e sincronização nos dois sentidos. Entregue em **fases**, cada uma publicável e testada na `loja-teste` antes da seguinte:

1. **Fase 1 (núcleo da homologação):** enviar produto ao iFood (categoria + item + complementos), preço, status, listar
   catálogos/itens, tratamento de erro e repetição com backoff, mais o roteiro de vídeos.
2. **Fase 2:** apagar item no iFood, editar/renomear categoria, disponibilidade agendada (dias e horários do item).
3. **Fase 3:** sincronização nos dois sentidos: mudança feita no iFood chega ao Trailler. Depende de existir evento ou
   leitura periódica do catálogo (a confirmar); regra de conflito: vale a última alteração e o lojista vê o que mudou.
4. **Fase 4 (pizza):** preço de opção por tamanho, meio a meio, mexe em `criar_pedido`/`_criar_pedido_core` (RPC de
   pagamento): migration com backup da função, testes em Postgres descartável (padrão `supabase/tests/*`) e só publica
   com o dono aprovando. Formato do iFood já documentado em `docs/plano-fase4-ifood.md`.

Anti-objetivos mantidos: o botão nunca altera o cardápio do Trailler sem o lojista pedir, e nada é enviado ao iFood
sozinho sem ação do lojista (a sincronização da fase 3 é só de leitura do iFood para cá, com aviso).

## Restrições

- Módulo só liga com `catalog` em `IFOOD_MODULOS_ATIVOS` (hoje produção não tem; desenvolvimento nas chaves de teste,
  somente na `loja-teste`, nunca na loja real).
- Loja com várias contas do iFood: enviar sempre para a **fonte do catálogo** (`fonte_catalogo`); sem fonte definida, pedir
  para escolher (comportamento já existente em `resolverFonte`).
- Segurança: loja vem do servidor e `is_admin_da_loja`, como as demais rotas `/api/integracoes/ifood/*`. Todo id vindo do
  cliente é conferido contra a loja.
- O produto com `ficha técnica`, estoque ou custo não muda por causa do envio.
- O formato exato do corpo de `PUT /items` e `POST /categories` **ainda não está confirmado** (documentação do portal fica
  atrás do Cloudflare): será descoberto contra a loja de teste, como foi feito com a pizza (`docs/plano-fase4-ifood.md`).

## Abordagens consideradas

- **A. Publicar do Trailler para o iFood (escolhida pelo dono).** Reaproveita produtos, complementos e vínculos. Trade-off:
  converter produto/tamanho/complemento para o formato do iFood é o maior pedaço.
- B. Tela separada "Catálogo do iFood" editando direto no iFood. Mais barata, mas vira um segundo editor sem uso. Descartada.
- C. Sincronização completa nos dois sentidos. Grande demais; contra a decisão de fonte única do cardápio. Descartada.

## Desenho

- `src/lib/ifood/catalogo-escrita.ts` (puro, testado): produto Trailler → corpo de categoria/item do iFood, e o inverso
  mínimo para conferir. Tamanhos do Trailler (`produto_tamanhos`): proposta é publicar o produto com o preço base e os
  tamanhos como um grupo de opções obrigatório (mín 1, máx 1); conferir com a loja de teste que o iFood aceita.
- `src/lib/ifood/publicar-item.ts` (servidor): resolve a conta fonte, cria a categoria se faltar (reaproveita pelo nome),
  chama `PUT /items`, grava vínculo e ids dos grupos/opções (`ifood_grupo_id`, `ifood_opcao_id`).
- `src/lib/ifood/preco-item.ts`: `PATCH` de preço em lote do item (endpoint a confirmar), chamado pelo salvar do produto;
  mesma regra de `pausar-item`: resultado por conta, falha no iFood nunca desfaz a mudança local (o lojista vê o aviso).
- Cliente HTTP: acrescentar `ifoodPut` e `comRepeticao` com backoff (já existe `comRepeticao` em `merchant.ts`; revisar se
  não repete 4xx).
- Rotas: `POST /api/integracoes/ifood/cardapio/publicar` e `.../cardapio/preco`. UI: botão no editor do produto e selo
  "No iFood / Não enviado / Falhou" no Cardápio.
- Sem migration nova prevista (colunas e vínculos já existem). Se o PATCH de preço exigir id de contexto, decidir ao
  construir.

## Teste e evidência

- Tudo na `loja-teste`; roteiro de 4 vídeos (publicar produto novo com complemento; mudar preço; pausar/reativar; erro tratado)
  e conferência dos logs do portal por horário, como no Merchant (exportar log imediatamente, 60 registros por página).
- Testes unitários do conversor e da regra de repetição (vitest).

## Deixado ao construtor

Corpo exato dos endpoints, tratamento de foto (se o iFood exigir imagem para criar item), regra de nome de categoria
repetida, textos das mensagens.

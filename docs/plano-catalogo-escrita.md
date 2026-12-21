# Catalog do iFood: formato da escrita e critérios de homologação

Lido em 21/12/2026 nas páginas públicas do Portal do Desenvolvedor (módulo Catalog: Como funciona, Fundamentos, Padrões
comuns, Disponibilidade, Endpoints e Critérios de homologação), pelo Chrome do dono. Resumo próprio, sem copiar o texto.
**A documentação é inconsistente entre páginas** (ver "Divergências"): o que vale é o que a API aceitar na loja de teste.

## Critérios oficiais de homologação (página "Critérios de homologação")

Pré-requisitos: aplicação pronta (a avaliação usa a interface final, não curl; chamada curl cancela a reunião), conta
CNPJ, credenciais e merchant de teste. Processo Food: abrir chamado depois de pronto, o analista manda o checklist,
gravar vídeo de cada cenário mostrando data e hora do computador, o time confere vídeos e logs, resposta em até 5 dias úteis.

Obrigatórios (sem "se aplicável"):
1. Categorias (`POST /categories`), item simples (`PUT /items`), listar catálogos (`GET /catalogs`) e itens (`GET /items`).
2. Complementos: grupos de opções com preço e mín/máx.
3. Atualização em massa de preço (`PATCH /items/price`) e de status (`PATCH /items/status`).
4. **Customização por contexto** (`contextModifiers`: preço e status diferentes em DEFAULT=Entrega, WHITELABEL=Cardápio
   Digital, INDOOR=Consumo no Local).
5. **Agendamento de disponibilidade** (regras por período: horários, dias da semana, datas especiais). O texto que li
   do guia de disponibilidade não descreve os campos de turno: confirmar no formato real.
6. Qualidade: título ≤ 100 caracteres, descrição ≤ 500, preço número positivo, status só AVAILABLE/UNAVAILABLE; tratar
   erros da API (CONFLICT, NOT_FOUND, VALIDATION_ERROR) com mensagem clara, sem falha silenciosa; retry com backoff em
   timeout/5xx e nunca em 4xx; preço e status refletidos em até 2 s; 100+ itens em até 10 s sem requisição duplicada nem polling excessivo.

"Se aplicável": pizza (SIZE, CRUST, EDGE, TOPPING), combo, multi-catálogo (multisetup).

Checklist de testes (o analista pode pedir para repetir ao vivo): autenticar; listar catálogos; recuperar itens; criar
categoria e ver no catálogo; item simples; item com pelo menos 2 grupos de modificadores; mudar preço (propaga em 2 s);
mudar status; item com `contextModifiers` em vários canais; erro com `error_code`; preços diferentes por contexto e
disponibilidade por contexto; item criado num contexto não afeta os outros; grupos aninhados; título/descrição com 50+
caracteres e caracteres especiais; campos obrigatórios faltando; JSON inválido (400); item inexistente (404);
requisições concorrentes; rate limit; timeout acima de 30 s; títulos em pt-BR, es-CO e en-US com acentos.

## Endpoints e corpos (base `https://merchant-api.ifood.com.br/catalog/v2.0/merchants/{merchantId}`)

- `GET /catalogs` → `[{catalogId, context: ["DEFAULT"], status, modifiedAt}]`.
- `GET /categories?include_items=true` (o código atual usa `/catalogs/{catalogId}/categories?includeItems=true`, validado).
- `POST /categories` corpo `{name, status: "AVAILABLE", template: "DEFAULT"}` → `{id, name, status, template}`.
- `PUT /items` (idempotente; reenviar com o mesmo id atualiza; campo omitido é REMOVIDO). Corpo: `item` {`id` (UUID v4 que NÓS
  geramos; id fora do formato dá 404), `type` DEFAULT, `categoryId`, `status`, `price {value, originalValue?}`,
  `externalCode` (único por merchant; reenviar o mesmo reaproveita o item), `contextModifiers[] {catalogContext, price?,
  status?, externalCode?}`}; `products[] {id, name, description, externalCode, optionGroups[] {id, min, max}}`;
  `optionGroups[] {id, name, status, optionGroupType (OFFER_UNIT, SPECIFICATION, INGREDIENTS, CUTLERY; pizza usa SIZE/CRUST/EDGE/TOPPING), min, max, optionIds[]}`;
  `options[] {id, productId, status, price {value}, externalCode?}`. Cada opção aponta para um `product`.
- `PATCH /items/price` e `/items/status`: formatos divergentes entre páginas (ver abaixo). O nosso `items/status`
  com `{itemId, status}` já foi validado na loja de teste e continua valendo.
- `PATCH /options/price`, `/options/status`, `/optionGroups/status` (`{optionGroupId, status}`).
- Lote: `PATCH /products/price` e `/products/status` (lista de `{externalCode|productId, price|status, resources: ["ITEM"|"OPTION"], catalogContext?}`) → `{batchId}`; acompanhar com `GET /batch/{batchId}` até `COMPLETED`.
- Estoque: `POST /inventory {productId, quantity}` (zero pausa sozinho), `GET /inventory/{productId}`.
- Diagnóstico: `GET /catalogs/{id}/sellableItems` e `/unsellableItems` (motivos: CATEGORY_PAUSED, ITEM_PAUSED, ITEM_PRICE_MISSING, OPTION_GROUP_WITHOUT_AVAILABLE_OPTIONS, OPTION_PAUSED).

## Divergências entre as páginas (resolver na loja de teste)

- `products` aparece DENTRO de `item` (Como funciona) e ao lado de `item` (Endpoints, Padrões comuns).
- `PATCH /items/price`: `{itemId, price {value}, priceByCatalog[]}` (Endpoints) × `{prices: [{productId, price}]}` (Padrões comuns);
  `PATCH /items/status`: `{itemId, status, statusByCatalog[]}` × `{items: [{id, status}]}`.
- Preço em lote: `PATCH /products/price` (lista com `externalCode`) × `PATCH /items/price`.
- Preferir os formatos já validados no nosso código (`items/status` objeto) e testar os demais antes de assumir.

## Confirmado na loja de teste (21/12/2026, via produção, `loja-teste`)
- `PUT /items`: `item` precisa de `productId` (sem ele: "FullItemDto is not valid"); `products`, `optionGroups` e `options` ficam AO LADO de `item`. Item novo com categoria nova criada por `POST /categories`: ok.
- `item.contextModifiers[]`: `status` é OBRIGATÓRIO em cada canal (mesmo só com preço); mandamos o do canal ou herdamos o do item.
- Reenviar o mesmo produto atualiza (continua 1 item); com grupo de complementos: aceito.
- `PATCH /items/price` `{itemId, price:{value}}` e `PATCH /products/price|status` em lote + `GET /batch/{id}` até COMPLETED: ok (pausar, reativar, +10%).
- `PATCH /items/price|status` com `priceByCatalog`/`statusByCatalog`: aceito (200), mas a conta de teste só tem o catálogo DEFAULT, então o efeito por canal não foi observado.
- Não confirmado: conferir o grupo de complementos no iFood (a tela "Ver no iFood" lista só itens), disponibilidade agendada, erro do iFood com 100+ itens.
- Disponibilidade agendada (21/12): `item.shifts[] {startTime:"HH:mm:ss", endTime, monday..sunday: boolean}` no `PUT /items` é aceito e o iFood devolve igual na leitura das categorias (testado: 18:00–23:00, todos os dias). A documentação pública NÃO descreve isso (guias, busca e assistente do portal não têm). Ainda sem formato conhecido para datas especiais (feriados); mudar só o horário exige reenviar o item inteiro.

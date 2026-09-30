# Plano — Fase 3: cardápio do iFood + complementos

Status: **proposta**. 2026-09-30. Decisões do dono: importar iFood → Trailler (sem
sincronizar de volta agora) e **modelar complementos agora** no cardápio do Trailler.

## 0. O que já sabemos (formato REAL, lido da loja de teste)

`GET /catalog/v2.0/merchants/{m}/catalogs` → `[{catalogId, context:["DEFAULT"], status, groupId}]`
`GET /catalog/v2.0/merchants/{m}/catalogs/{catalogId}/categories?includeItems=true` →

```
[{ id, name, status, index, template:"DEFAULT",
   items:[{ id, name, description, status:"AVAILABLE", index, productId, imagePath, price:{value},
            serving, hasOptionGroups,
            optionGroups:[{ id, name, min, max, index, status,
                            options:[{ id, name, productId, status, index, price:{value} }] }] }] }]
```

- Não há conceito de "tamanho" no template DEFAULT: tamanho vira **grupo de opções** (min 1, max 1).
  Pizza (`template: "PIZZA"`) tem estrutura própria — **fora desta fase**.
- Escrita usada só pra criar dados de teste: `PUT .../items` (1 item por chamada, corpo
  `{item, products, optionGroups, options}`); um produto não pode repetir na mesma opção de grupo.
- Loja de teste do iFood já tem categoria "Lanches (teste Trailler)" com X-Burger (2 grupos) e
  Refrigerante — dado de teste que vamos importar.
- ⚠️ `imagePath` veio vazio no teste; em loja real deve ser um caminho no CDN do iFood
  (conferir a URL base com um cardápio real antes de confiar).

## 1. Fase 3A — Complementos no banco (migration aditiva)

```sql
create table produto_grupos (
  id uuid primary key default gen_random_uuid(),
  produto_id uuid not null references produtos(id) on delete cascade,
  nome text not null,
  minimo int not null default 0 check (minimo >= 0),
  maximo int not null default 1 check (maximo >= 1),
  ordem int not null default 0,
  ifood_grupo_id text,
  check (maximo >= minimo)
);
create table produto_opcoes (
  id uuid primary key default gen_random_uuid(),
  grupo_id uuid not null references produto_grupos(id) on delete cascade,
  nome text not null,
  preco numeric(10,2) not null default 0 check (preco >= 0),
  disponivel boolean not null default true,
  ordem int not null default 0,
  ifood_opcao_id text
);
alter table produtos add column ifood_item_id text;
create unique index uq_produtos_ifood on produtos (loja_id, ifood_item_id) where ifood_item_id is not null;
```

RLS igual `produto_tamanhos`: leitura pública, escrita só `is_admin_da_loja` do dono do produto
(via `produtos.loja_id`). Índices em `produto_id` / `grupo_id`.

## 2. Fase 3B — Pedido com complementos (server-side, retrocompatível)

`criar_pedido` (RPC usada no pagamento real) passa a aceitar em cada item
`opcoes: [{opcao_id, quantidade}]` **opcional** — item sem `opcoes` funciona igual hoje.
Regras, TODAS no servidor (nunca confiar em preço do client):
- opção precisa pertencer a um grupo do MESMO produto, estar `disponivel`, e o produto da loja informada;
- por grupo: soma das quantidades entre `minimo` e `maximo`;
- `preco_no_momento` = (preço base com promoção) + Σ(preço da opção × qtd). Promoção incide só
  no preço base (decisão: complemento tem preço fixo).
- grava snapshot em `pedido_itens.opcoes` (coluna já existe, mesmo formato `{nome, quantidade, preco}`
  que o iFood usa → tela de pedido, detalhe e comanda **já renderizam**).

## 3. Fase 3C — Site do cliente (mexe no fluxo real de compra)

- `Produto` ganha `grupos[]`; `getProdutos/getProduto` trazem `produto_grupos(*, produto_opcoes(*))`.
- `ProdutoClient`: por grupo, `maximo = 1` → escolha única (radio); `maximo > 1` → seleção com
  contador; valida mínimo/máximo antes de "Adicionar"; total recalcula.
- Carrinho: item guarda `opcoes` escolhidas; a chave de agrupar linha inclui as opções; preço
  unitário = base/tamanho + opções. **localStorage antigo continua válido** (item sem `opcoes` = `[]`).
- Card do cardápio: produto com grupo obrigatório NÃO permite adição rápida (abre a página do produto).
- `/api/pagamento/criar` e `criarPedidoSupabase` repassam `opcoes`; o total continua vindo do servidor.
- Modo mock (sem Supabase): manter funcionando sem complementos.

## 4. Fase 3D — Admin edita complementos

Em Gestão > Cardápio, no editor do produto: seção **Complementos** (criar/editar/remover grupos e
opções, mínimo/máximo, preço, disponível). Sem isso, loja que não usa iFood não teria como usar
o recurso, e o lojista não ajustaria o que veio importado.

## 5. Fase 3E — Importação do iFood

Arquivos: `src/lib/ifood/catalogo.ts` (busca), `catalogo-mapper.ts` (puro, com teste usando o
JSON real acima), rotas admin `POST /api/integracoes/ifood/cardapio/previa` e `.../importar`,
e botão "Importar cardápio do iFood" em Integrações (só com iFood conectado).

Comportamento:
1. Escolhe o catálogo com `context` contendo `DEFAULT`.
2. **Prévia antes de gravar**: X novos, Y atualizados, Z sem mudança, lista de avisos.
3. Upsert de `produtos` por `(loja_id, ifood_item_id)` — sobrescreve nome, descrição, preço, categoria
   (= nome da categoria do iFood) e imagem; **preserva** `ativo`, `disponivel_hoje` e estoque locais.
4. Grupos/opções do item são **substituídos** na reimportação (pedidos antigos têm snapshot próprio,
   nada quebra).
5. Item que sumiu do iFood: NÃO apaga (só aparece na prévia como "não veio mais").
6. Produto novo entra **inativo** por padrão (o lojista revisa e ativa) — evita publicar cardápio
   inteiro do iFood, com preços de marketplace, por engano. Item `UNAVAILABLE` entra sem
   `disponivel_hoje`.
7. Preço vem como está no iFood (costuma ter margem de marketplace); tela avisa pra revisar.
8. Escrita via service role DEPOIS de `is_admin_da_loja`; `loja_id` do servidor, nunca do client.

Fora do escopo: pizza/`template: PIZZA`, sincronizar Trailler → iFood (preço/pausa), múltiplos
catálogos/turnos (`shifts`), combos.

## 6. Ordem, testes e riscos

Ordem: **3A** (migration) → **3E** (importar; valida contra o dado real) → **3B** (RPC) → **3C**
(site) → **3D** (admin). 3A+3E não tocam o fluxo de compra; 3B/3C sim.

- Cada migration em produção precisa de aprovação explícita (o Claude Code bloqueia por padrão).
- `criar_pedido` é a RPC do pagamento real: migrar com `create or replace` retrocompatível e testar
  antes com carrinho SEM complemento (regressão) e COM complemento em loja de teste. **Nunca criar
  pedido/cobrança de teste na loja real** sem autorização.
- Testes de tela do cliente e do admin exigem login (você); eu leio logs e banco.
- Vitest não roda nesta máquina; lógica pura validada com `node --experimental-strip-types`.

## 7. Decisões abertas

- **D1 — Loja de teste do Trailler.** Hoje o iFood de teste está conectado à loja REAL
  (`trailer-do-erivan`). Importar o cardápio de teste ali põe produtos "(teste)" no banco da loja
  real (inativos, mas lá). Recomendo criar uma loja Trailler só de teste (RPC `criar_loja`) e
  mover a conexão do iFood pra ela antes de importar.
- **D2** — Produto importado entra inativo (recomendado) ou ativo?
- **D3** — Complemento com promoção: promoção só no preço base (proposto) ou no total?
- **D4** — Imagens: usar direto a URL do CDN do iFood (simples) ou copiar pro nosso bucket
  `produtos-imagens` (independente do iFood, mais trabalho)?

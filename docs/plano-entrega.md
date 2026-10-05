# Entrega (delivery) no Trailler — plano (2026-09-30)

Decisões do dono do projeto: taxa **por distância (km)**; entrega **própria** da loja E **parceira**;
pagamento **só online** (taxa entra no valor cobrado pelo gateway, sem mudar o fluxo de pagamento);
**cada loja liga a sua** (loja que não ligar segue só retirada; o Trailer do Erivan não muda nada).

## Princípio de segurança (por que não é só "mais um campo no criar_pedido")

A taxa depende da distância, e a distância depende de coordenadas do endereço do cliente. Se o
client mandasse lat/lng ou a taxa, qualquer cliente poderia forjar um endereço "colado na loja" e
pagar taxa menor. Por isso:

- **Geocodificação e cálculo da taxa acontecem no servidor Next** (rota de API), nunca no browser.
- `criar_pedido` atual continua **só retirada** e intocado. Pedido de entrega entra por uma RPC nova
  **só service_role** (`criar_pedido_entrega`), chamada apenas pela rota do servidor depois de
  autenticar o usuário, geocodificar, checar raio, pedido mínimo, loja aberta e calcular a taxa
  (mesmo padrão das RPCs do iFood).
- O valor cobrado no gateway é o `valor_total` gravado no banco (itens + taxa), como hoje.

## Modelo de dados (migration aditiva)

- `loja_config`: `entrega_ativa` (padrão false), `entrega_modo` (`propria` | `parceira`), `loja_lat`,
  `loja_lng` (geocodificados do endereço da loja ao salvar), `raio_max_km`, `faixas_entrega` jsonb
  (`[{ate_km, taxa}]`, ex.: até 2 km R$ 5, até 5 km R$ 9), `pedido_minimo_entrega`,
  `entrega_acrescimo_preparo_min`, `entrega_parceira` (provedor escolhido, nulo se própria).
- `pedidos`: `tipo_entrega` (`retirada` padrão | `entrega`), `endereco_entrega` jsonb (rua, número,
  complemento, bairro, cidade, UF, CEP, referência, lat, lng), `distancia_km`, `taxa_entrega`
  (numérica, já somada em `valor_total`), `entrega_status` (`aguardando_despacho` | `a_caminho` |
  `entregue`, só quando `tipo_entrega = 'entrega'`), `entregador_nome`/`entrega_dados` jsonb
  (parceira: id da corrida, link de rastreio).
- `enderecos_cliente` (RLS: dono): endereços salvos do cliente.
- Status do pedido NÃO muda (aguardando_pagamento → em_preparo → finalizado/cancelado): para entrega,
  "finalizado" = pronto pra despachar; o andamento da entrega vive em `entrega_status`. Assim
  não mexemos em constraints, trigger de transações/clientes, impressão nem iFood.

## Fases

1. **Base + lojista:** migration; Gestão > Configurações > Entrega (ativar, modo, raio, faixas por km,
   mínimo); geocodificar o endereço da loja (já existe o cadastro de endereço).
2. **Cliente:** escolha Retirada/Entrega no carrinho; endereço (CEP -> ViaCEP + número, endereços
   salvos); cotação (`/api/entrega/cotar`: distância, taxa, fora do raio); resumo com taxa;
   `criar_pedido_entrega`; pagamento inalterado.
3. **Operação:** pedido de entrega no painel com endereço/taxa/distância e botões "Saiu para entrega"
   / "Entregue"; comanda impressa com endereço; acompanhamento do cliente (status da entrega).
4. **Parceira:** adaptador por provedor (`src/lib/entrega/parceiros/`): cotar, despachar, cancelar,
   webhook de status. Cada provedor exige contrato + credenciais (ver decisões abaixo).

## Decisões tomadas e achados (atualizado)

- **Geocodificação: por RUA, não por CEP.** Testado: a BrasilAPI devolve a coordenada do CENTRO DA CIDADE
  (igual pra todo CEP) em várias cidades (ex.: Goiânia), o que zeraria a distância. Por isso `src/lib/entrega/
  geocodificar.ts` usa o OpenStreetMap (Nominatim: rua + número + cidade, 1 req/s, cache em memória, aceita só
  resultado da mesma cidade) e deixa a coordenada do CEP só como reserva (`precisao: "cep"`, avisa o lojista).
  Precisão ~rua; o número raramente existe no OSM. Pra volume alto ou precisão de porta, trocar por Google
  Geocoding reimplementando só `geocodificarEndereco`.
- **Distância:** linha reta (Haversine) entre loja e cliente; faixas com folga (ver painel).
- **Entrega parceira: provedor AINDA NÃO ESCOLHIDO** (a Loggi foi um clique acidental do dono). Hoje o painel mostra um
  rótulo "em breve" e a API recusa modo != própria. Pesquisa de 2026-10-04 e ranking (Uber Direct > iFood Entrega Fácil >
  Lalamove/Box, que são pré-pagos > Loggi; Borzo saiu do Brasil) estão no CLAUDE.md, seção "Entrega". Fase 4.

## Andamento

- Fase 1 FEITA: migration, `src/lib/entrega/{faixas,geocodificar,cotar}.ts`, `/api/entrega/cotar`,
  `/api/gestao/entrega`, painel Entrega em Configurações. Validado na `loja-teste` (Goiânia).
- Fase 2 FEITA: `_criar_pedido_core` (lógica única do pedido; `criar_pedido` de retirada virou invólucro fino),
  `criar_pedido_entrega` (SÓ service_role), `/api/pagamento/criar` aceita `entrega` (taxa recalculada no servidor, taxa
  vai como linha da cobrança), tela do cliente `pagamento/EntregaSelecao.tsx` (Retirar/Entrega, CEP -> ViaCEP, cotação
  ao vivo, total com taxa, trava se fora da área/abaixo do mínimo), endereço salvo em `enderecos_cliente` após pagar.
  Previsão de pronto soma `entrega_acrescimo_min`. Testado na `loja-teste`: entrega R$ 6 + taxa R$ 9 = R$ 15; fora da
  área 422; sem número 400; mínimo/loja sem entrega bloqueiam (SQL).
- Fase 3 FEITA: `vw_pedidos_admin` recriada com as colunas de entrega (ela lista colunas à mão: coluna nova em `pedidos`
  NÃO aparece na view sozinha), RPC `atualizar_entrega_pedido` (admin; a_caminho -> status `finalizado`+`a_caminho`;
  entregue só depois de a_caminho -> status `retirado`+`entregue`), painel de Pedidos com endereço/referência/mapa/taxa/km,
  botões "Saiu para entrega"/"Entregue ao cliente", rótulos (`src/lib/entrega/pedido.ts`), comanda (HTML e ESC/POS) com
  endereço+taxa, acompanhamento do cliente com etapas Pronto/A caminho/Entregue em tempo real, cardápio diz "Retirada ou
  entrega". Testado ponta a ponta na `loja-teste` (previsão de pronto = 20 preparo + 20 extra = 40 min).
- Falta: Fase 4 (Loggi), endereços salvos pré-preenchendo o formulário, Relatórios/Finanças separando receita de taxa de
  entrega (hoje a taxa entra no valor do pedido), notificação ao cliente.
- **Aprendizado de segurança (Supabase):** função nova em `public` nasce com execute para `anon`/`authenticated`;
  `revoke ... from public` NÃO basta. RPC "só service_role" precisa `revoke all ... from anon, authenticated` e conferir
  com `has_function_privilege`.

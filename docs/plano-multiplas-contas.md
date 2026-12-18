# Várias lojas de iFood e 99Food na mesma loja do MesaViva

Estado: código e migrations prontos NO REPOSITÓRIO (commits locais), nada aplicado em produção, nada publicado. Fora desta fase: Keeta e visão consolidada entre lojas internas.

## Desenho
- **Autorização** (login/token do marketplace; pode enxergar várias lojas) ≠ **conexão** (uma loja externa = uma linha de `loja_integracoes`, cujo `id` é a identidade estável).
  Tabelas novas: `integracao_autorizacoes` (tokens, só service role), `integracao_sessoes` (pareamento em andamento, uma por pedido de autorização), `produto_vinculos_externos` (item externo → produto, por conexão).
- `pedidos.integracao_id` + `pedidos.origem_nome`: a conta do pedido. Também em `ifood_eventos`, `food99_eventos`, `ifood_disputas`.
- iFood: um polling por autorização com todos os merchants; evento roteado pelo `merchantId`; ACK único em lote; se a autorização der 403, cai para polling por conta. Erro de uma conta não derruba as outras.
- 99Food: o webhook acha a conta por `app_shop_id`. A conta antiga mantém `app_shop_id` = id da loja (vínculo explícito); contas novas usam o próprio id. Evento desconhecido é guardado e nunca cria/atualiza pedido.
- Toda ação externa (pronto, cancelar, disputa, despacho) usa a conexão gravada NO PEDIDO e confere o operador no servidor. Pedido antigo sem prova de conta: aparece, mas ação externa é bloqueada quando o canal tem 2+ contas (409).
- Estoque: item externo resolvido pelo vínculo da conexão; sem vínculo, com 2+ contas, não baixa e vira pendência.
- Tela de Pedidos: selo do canal; com 2+ contas ativas no canal mostra "iFood · Nome" (contagem feita ANTES do filtro); sem prova = "Conta não identificada". Filtro "Todas as contas" por id da conexão, agrupado por canal; busca, histórico, CSV e comanda mostram a conta.
- Finanças/extratos: sem vínculo automático entre contas (conferido: não há referência a integração nesses módulos).

## Ordem de publicação
1. Aplicar `2026-12-24_multiplas_contas_a.sql` (só adiciona; o código atual continua funcionando).
2. Publicar o código novo (push no `master`).
3. Conferir um ciclo de polling (`net._http_response`, `ultimo_polling_em`) e, com 1 pedido de teste na `loja-teste`, a latência de CFM/DDCR (caminho de homologação).
4. Aplicar `2026-12-24_multiplas_contas_b.sql`: só então "Adicionar outra loja" funciona (o banco passa a aceitar 2+ contas; `integracao_multiplas_contas_ativas()` libera o botão).
Rollbacks: `_rollback_2026-12-24_multiplas_contas_{a,b}.sql` (o da B recusa se já houver 2+ contas; o da A documenta as funções antigas a recriar).

## Validado
- Banco descartável (Postgres 17): `supabase/tests/multiplas-contas/rodar.mjs`, 44 casos: dados legados com e sem prova, 3 iFood + 3 99Food, mesmo código curto em contas diferentes, reenvio idempotente, conta de outra loja/canal recusada, merchant duplicado, nome repetido, disputa, estoque compartilhado e sem vínculo, desconexão, permissões, rollback. O esquema de partida é um RESUMO da produção.
- Vitest (234), eslint, tsc e `next build` verdes. Regras de nome/filtro em `src/lib/integracoes/nomes.test.ts`.
## NÃO validado
- Nenhuma conta real extra de iFood/99Food; nenhum sandbox. Rotas e telas novas só por tipos/build, sem clique logado. 403 do iFood com merchant não autorizado: formato desconhecido (qualquer 403 cai no polling por conta). 99Food: caminhos só com fixtures. Dois operadores simultâneos: só no banco (travas), não na tela.

Migration C (fonte_catalogo_vinculos) APLICADA em 2026-12-18; restrição antiga de produto_vinculos_externos mantida. Ordem: publicar o código, depois supabase/migrations-pendentes/fonte_catalogo_d_remover_restricao_antiga.sql.

### Fase seguinte (18/12): em commit local, NÃO publicada; migrations `2026-12-26_a|b|c` APLICADAS em 18/12
- Ficha técnica na regularização (só ficha base) e estorno de pedido regularizado (`2026-12-26_a`). Extrato do iFood por conta, com filtro em Finanças (`_b`). Pausa por falta de estoque em Gestão > Estoque, manual x estoque (`_c`; nada é pausado sozinho). Selo/linha "Sem cobertura" (saldo negativo). Capacidades por conta em Integrações.
- Ordem: aplicar `_a`, `_b`, `_c` -> publicar (o financeiro exige `_b` antes) -> depois `fonte_catalogo_d`.
- Falta: vínculo de tamanhos/adicionais (nada os consome ainda), 99Food por conta no financeiro (não há extrato 99Food), telas não abertas logado.

### Tamanhos/adicionais, regularização com escolha e extrato 99Food (18/12): commit local; NADA aplicado nem publicado
- Migration `migrations-pendentes/2026-12-27_tamanhos_adicionais_99food.sql` (+ rollback). Vínculo de tamanho/adicional usa a chave `<item externo>><opção externa>` (tamanho do item: `<item>>`); não precisa da migration `fonte_catalogo_d`.
- Ordem: aplicar a 2026-12-27 e DEPOIS publicar (extrato 99food e regularização com escolha dependem dela).
- O pedido do iFood passa a guardar `id_externo` de cada opção. Na conta fonte, o código tenta casar o adicional importado por `ifood_opcao_id`: NÃO confirmado (nos pedidos de teste, 0 de 16 opções casaram; são de outra conta que não a do cardápio importado, então não prova nem desmente).
- 99Food: o pedido não traz id das opções, então adicional da 99 não se vincula; vira pendência e se regulariza escolhendo à mão.
- Extrato 99Food usa o CSV padrão MesaViva (não há leitor do formato próprio da 99). Nada testado com pedido ou extrato real; telas não abertas logado.

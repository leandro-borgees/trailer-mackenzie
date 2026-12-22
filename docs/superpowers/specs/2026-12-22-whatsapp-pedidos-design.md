# Pedidos pelo WhatsApp (fase 1)

Chatbot que atende o cliente da loja pelo WhatsApp (texto, áudio e foto), monta o pedido com o cardápio do sistema e o
grava como pedido próprio. Inspirado no robô do Pulso (app-agendamentos).

## Situação

Fase 1: banco (migration **pendente**, não aplicada) e motor da conversa, testados sem Meta. **Nada atende cliente ainda**:
não há webhook, envio, download de mídia nem cobrança.

## Decisões

- **Meta Cloud API oficial, sem app novo.** Reaproveita o app Meta já aprovado ("Leandro Borges Tecnologia", o mesmo do
  Depox/Pulso, `Documentos\app-deposito`). O webhook deste sistema entra por **override de webhook por WABA/número**
  (developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/override), sem mexer no Depox.
  Embedded Signup deve ser **v4**. Fase posterior (override e v4 ainda não conferidos na documentação).
- Pagamento só online (Pix no chat, cartão por link). Cartão nunca no chat (números são mascarados antes de gravar e de ir
  ao modelo). Não existe ferramenta que marque pedido como pago; foto de comprovante não vale nada.
- `pedidos.origem = 'proprio'`, `pedidos.canal = 'whatsapp'` (nulo = site e marketplaces).
- Liberado só para as lojas em `WHATSAPP_LOJAS` (slugs; padrão `loja-teste`). `WHATSAPP_BOT_PAUSADO=1` pausa tudo.
- A tabela `loja_whatsapp` (preferências que o painel já grava: mensagens, horário, `chatbot_ativo`) ainda não é lida.

## Fluxo

1. `receberMensagem` (`entrada.ts`, a única porta: mascara cartão antes de gravar) chama `whatsapp_receber_mensagem`, que grava a entrada (mesmo `wamid` = ignorada).
2. `processarConversa` (`src/lib/whatsapp/motor.ts`): trava por conversa com dono, espera 4 s de silêncio, pega **todas** as
   mensagens pendentes, transcreve todos os áudios e manda as fotos ao modelo como imagem.
3. O modelo (Responses API, padrão de `src/lib/assistente`) só tem ferramentas de cardápio, carrinho, retirada/entrega,
   forma de pagamento, resumo, status e chamar atendente. Loja, telefone, preço e total nunca vêm dele.
4. `resumo_pedido`: o **servidor** escreve o resumo com o total de `whatsapp_cotar` (roda o núcleo real do checkout e desfaz)
   e guarda versão, total e mensagem.
5. "Sim": decidido pelo servidor, sem modelo. Todas as mensagens do lote têm que ser confirmação (lista fechada de palavras) e o resumo tem que ser a
   última fala do bot. `whatsapp_criar_pedido` (só service_role) trava o rascunho, confere versão/total/mensagem, cria pelo
   `_criar_pedido_core` / `criar_pedido_entrega`, aborta se o total mudou e marca o rascunho usado. Repetir devolve o mesmo pedido.

O checkout do site não foi alterado.

## Cliente

`perfis.celular` é digitado no cadastro e **não é verificado**, então o telefone do WhatsApp não vincula conta existente.
Cada conversa (loja + telefone) ganha um usuário técnico: sem senha conhecida, `celular` = `whatsapp-000000000000000000-<uuid>`
(não bloqueia cadastro futuro nem casa com login por celular). Nome e telefone reais vão em
`pedidos.cliente_*_externo`, que o painel já mostra.

**E-mail do pagador:** o Mercado Pago recebe `payer.email` (a referência geral diz opcional, o guia de Pix pede; o site
sempre manda). O técnico usa `wa-<uuid>@$WHATSAPP_EMAIL_DOMINIO`. Sem a env, não cria pedido. O domínio precisa ser nosso
(quem o controlar pode redefinir a senha dessas contas). Não testado contra o Mercado Pago.

## Limites e retenção

30 usos por conversa em 15 min e `WHATSAPP_LIMITE_TOKENS_MES` (padrão 1.000.000) por loja/mês, somados em SQL
(`whatsapp_reservar_uso`). Áudio e imagem contam no limite por conversa; só o modelo de texto soma tokens.
Mensagens expiram em 90 dias (`whatsapp_limpar_expirados`; agendar no `pg_cron` junto do webhook). Mídia não é guardada.

## IA

`WHATSAPP_BOT_MODELO` (cai em `ASSISTENTE_MODELO`, padrão `gpt-6.2-sol`, que aceita imagem:
developers.openai.com/api/docs/models/gpt-6.2-sol e /guides/images-vision). Áudio: `ASSISTENTE_MODELO_AUDIO`.

## Fases seguintes (previstas em `Deps`, não implementadas)

1. Extrair a cobrança de `/api/pagamento/criar` para uma função usada pelo site e pelo bot (`Deps.cobrar`). Hoje, sem ela,
   o bot registra o pedido, diz que falta o pagamento e chama a loja.
2. Página assinada de cartão para pedido já existente.
3. Evitar pagamento duplo (uma cobrança ativa por pedido; reenviar o mesmo Pix). Se o processo cair entre criar o pedido e
   cobrar, o "sim" repetido não recobra: é preciso esse passo para recuperar.
4. Aviso "pago" disparado pela mudança real para `em_preparo`, nunca pela conversa.
5. Webhook (assinatura, 200 rápido, processar em `after()`), envio, download de mídia, janela de 24 h.
6. Atendimento humano: tela da loja, devolver a conversa ao bot (hoje `estado='humano'` é definitivo, só muda no banco).
7. `vw_pedidos_admin` lista colunas à mão: incluir `canal` para o painel mostrar o selo "WhatsApp".
8. Atualizar `schema-ifood-condominio.sql` ao aplicar a migration.

## Cuidados para as próximas fases

- O `perfis.celular` do cliente técnico não é telefone. Gestão > Clientes (`clientes-admin.ts`) mostraria o marcador;
  `/api/pagamento/criar` o recusaria em `celularValido` (a cobrança extraída precisa usar o telefone da conversa). Pedido
  no painel usa `cliente_celular_externo`; o Shipping do iFood (`shipping-pedido.ts`) lê `perfis.celular`: antes de chamar entregador para pedido
  do WhatsApp, usar `pedidos.cliente_celular_externo`.
- O webhook deve tentar de novo quando `processarConversa` devolver `"ocupada"`: uma mensagem que chega entre a última
  leitura e a soltura da trava ficaria sem resposta.
- Um turno tem orçamento de 42 s (função de 60 s) e a trava dura 180 s.

## Testes

- `supabase/tests/whatsapp/rodar.mjs` (Postgres 17 descartável; variáveis do README de `../estoque`).
- `src/lib/whatsapp/*.test.ts` (modelo roteirizado, banco em memória).
- Sem teste: `banco-supabase.ts`, `llm.ts` e `pagamento.ts` (precisam de Supabase/OpenAI reais).

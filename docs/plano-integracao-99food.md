# Integração 99Food — levantamento (2026-09-30)

Fonte: portal oficial https://developer-food.99app.com/pt-BR/openapi (partes públicas).
Só leitura; nada foi cadastrado, enviado ou baixado.

## Veredito

**Tecnicamente é possível** (a 99Food tem API de pedidos, cardápio e loja, com webhook,
sandbox e token por loja, parecido com o iFood). **Mas não dá para codar ainda**: o acesso à
API é comercial, exige NDA e aprovação da empresa. A documentação técnica (endpoints e formato
do JSON) fica no YAML OpenAPI, que o portal só entrega a parceiros qualificados.

## Caminho oficial (o que tem que acontecer)

1. **Contato comercial** com BDM/KAM/time de integração da 99Food (perguntam: tipo de parceiro
   loja ou POS, quantas lojas, pedidos por dia). Formulário "Seja um desenvolvedor" na home do
   portal: razão social, contato, celular, e-mail, CNPJ, tipo de serviço, marca preferida.
2. **NDA** via DocuSign, assinado pelo dono da empresa ou procurador.
3. **Criar conta no portal** e pedir **Qualificação** (formulário com dados da empresa, os
   mesmos do NDA). A 99Food audita; pode aprovar ou reprovar (dá pra reaplicar).
4. **App de teste + loja de teste** criados sozinho no portal (Gerenciamento de aplicativo).
   Nome do app: `BR_T_Trailler` (teste) / `BR_P_Trailler` (produção). Loja de teste fica em
   Goiânia; o cliente de teste (conta fake no app do consumidor) é fornecido pela 99Food.
5. **Desenvolvimento e QA** com YAML OpenAPI (Swagger/Postman), Sandbox de callbacks e
   cliente de teste. Eles marcam reunião de kickoff e criam grupo de WhatsApp.
6. **App de produção** + 1 ou 2 **lojas-piloto**. Cada loja precisa passar na auditoria da
   99Food e ter contrato comercial/cooperação assinado. Uma loja só pode estar em UM app de
   produção.
7. **Expansão**: novas lojas por autoatendimento (loja autoriza via página de autorização ou
   endpoint Bind/Unbind Store; ou em lote pela ferramenta do portal) ou pela equipe da 99Food.

Observação: cada loja do Trailler (inclusive a do Erivan) também precisa ser cliente 99Food
(contrato comercial deles) para ser vinculada. O Trailler seria "POS/parceiro tecnológico",
como Saipos, Cardápio Web, Menu Integrado etc. (todos listados na home).

## Requisitos técnicos antes de ir pra produção ("Before Going Live")

Obrigatórios:
- **Token**: obter e renovar o token da loja; renovar sozinho ao receber erro de `auth_token`
  expirado (Authorization API).
- **Webhook `orderNew`**: receber e responder corretamente (injeção do pedido). Responder a
  TODOS os webhooks no formato esperado.
- **IDs de 64 bits** (ex.: `5764607801871631353`): em JS perdem precisão com `JSON.parse`;
  usar `json-bigint` ou tratar como string. No banco: texto/bigint, nunca number.
- Mostrar no sistema e no recibo **`order_id` e `order_index`**.
- Processar `shop_paid_money` (pedido pago em dinheiro).
- JSON de preço/endereço difere entre **entrega 99Food** e **entrega própria** (nosso caso
  seria só retirada/entrega própria; conferir).
- Processar **promoções** e a estrutura completa de preço.
- **Confirmar pedido** por API (Confirm Order).
- Recusar/cancelar por API (Cancel Order): altamente recomendado.
- Guardar os **request ids** (mandam um por chamada/webhook) por alguns dias, para suporte.

Outros pontos:
- Recebimento de eventos: webhook (callback configurado no app) e/ou polling.
- Modo de aceite do pedido por loja: pelo app do lojista (B-App) ou por OpenAPI. Recomendam
  começar com B-App e trocar para OpenAPI após 2 dias de operação estável.
- Abrir/fechar loja: automático por horário (recomendado) ou fecha sozinho e abre manual.
- Endpoints versionados na URL; recursos novos por whitelist de app_id (teste e produção
  podem se comportar diferente: avisar o time).
- Portal tem monitor de pedidos em tempo real, de chamadas de API (erros, payloads) e de lojas.

## O que reaproveitaríamos do iFood

- Pedido externo em `pedidos` com `origem = '99food'`, `cliente_id` nulo, dados em
  `*_externo` / `origem_dados`, itens com `produto_id` nulo.
- RPCs só service_role (registrar pedido / atualizar status), tabela de eventos com
  idempotência, pg_cron + pg_net se usarmos polling, rota de status que avisa a 99Food ANTES
  de gravar, Realtime + alerta sonoro, trava "mesmo merchant em duas lojas".
- UI: aba em Gestão > Integrações.
- Diferenças a tratar: IDs bigint (texto), token por loja, página/endpoint de autorização.

## Em aberto (só o YAML responde)

- Formato exato de `orderNew`, itens, complementos, pagamento, retirada.
- Se a 99Food tem endpoint de cardápio para IMPORTAR (como o iFood) ou só para ENVIAR.
- Segurança do webhook (assinatura?) e limites de taxa.
- Custos/comissão para o parceiro e para a loja.
- Se uma loja de food truck só com retirada é aceita no programa.

## Decisões para o dono do projeto

1. Quem assina o NDA e tem CNPJ (empresa do Trailler ou de outra pessoa)? Mesma pendência
   da homologação do iFood.
2. O Erivan quer/tem 99Food? Sem loja cadastrada na 99Food não há o que vincular.
3. Fazer o pedido pelo formulário do portal ou por contato direto (KAM/BDM)?

## Próximo passo de código (só depois do acesso)

Pedir o YAML, escrever `docs/plano-fase1-99food.md` com os endpoints reais e implementar em
`src/lib/99food` no mesmo molde de `src/lib/ifood`. Preparação possível antes: migration
genérica de origem e aba "99Food" em estado "aguardando credenciais".

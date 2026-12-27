# App no celular e aviso de pedido novo — desenho

Data: 27/12/2026. Situação: aprovado pelo dono em 27/12/2026.

## Intenção

- O dono quer que, ao usar o site, a pessoa receba o convite para instalá-lo como app, que se atualiza sozinho.
- Vale para os dois: cliente e lojista.
- O lojista precisa ser avisado de pedido novo com o app fechado (hoje o alerta só toca com o painel aberto).

## O que já existe

- Manifest por loja (`/l/<slug>/manifest.webmanifest`, com `?app=painel` para a Gestão). O app instalado é o próprio site, então publicar já atualiza.
- `public/sw.js` só trata notificações (sem cache). Só é registrado quando alguém ativa avisos.
- Push para o cliente: promoções e "saiu para entrega". Nada avisa o lojista.
- `pg_net` + segredo `cron_secret_ifood` no Vault, igual ao `CRON_SECRET` da Vercel (polling do iFood).

## Fora do escopo

App na Play Store/App Store, funcionamento sem internet, alarme que toca sem parar, aviso de atraso ou de cancelamento.

## Abordagens (disparo do aviso)

| Caminho | Troca | Decisão |
| --- | --- | --- |
| O banco avisa (gatilho em `pedidos`) | Um lugar só, canal novo já coberto; exige migration | **Escolhido pelo dono** |
| Cada canal chama o envio no código | Sem gatilho, mais fácil de testar; um ponto esquecido deixa pedido mudo | Não |
| App nativo nas lojas | Alarme melhor; conta de desenvolvedor, aprovação e outro projeto | Não |

## 1. Convite para instalar

**Comum aos dois**
- Android/Chrome: guardar o evento `beforeinstallprompt` já no layout (ele dispara cedo) e mostrar o botão "Instalar".
- iPhone: passo a passo "Compartilhar > Adicionar à Tela de Início".
- Navegador do Instagram/WhatsApp: pedir para abrir no Chrome ou Safari.
- Já instalado (modo standalone): não mostrar.
- "Agora não" esconde por 14 dias (proposta).

**Cliente** (proposta): o convite aparece na tela do pedido, depois de feito, e há um item fixo "Instalar app" no Perfil. Não aparece no login, porque o cliente só entra na hora de pagar e o pedido sem conta nem passa por login.

**Lojista** (proposta): cartão no Início da Gestão, em dois passos: instalar e "Ativar avisos de pedido neste aparelho". Fica também em Configurações, com desligar. No iPhone, o passo 2 só aparece com o app já instalado, e a permissão exige um toque.

**Identidade**: o app do painel passa a se chamar "<loja> (painel)" também no iPhone, para não se confundir com o do cliente. Ícone: TeiFood nesta versão (proposta); logo da loja fica para depois, porque exige imagem quadrada em tamanhos fixos.

## 2. Aviso de pedido novo

**Quando avisa** (gatilho `after insert or update` em `pedidos`)
- Pedido entra em `recebido` ou `em_preparo` vindo de nada (iFood, 99Food) ou de `aguardando_pagamento` (site, WhatsApp, pagar na entrega).
- `estoque_pendente_em` passa a ter valor (pago sem estoque): "precisa de você". Ao liberar depois, não avisa de novo.
- Não avisa: `origem = 'balcao'` (o próprio lojista lançou), aceite (`recebido` → `em_preparo`), pedido que já chega encerrado, reenvio de webhook.

**Caminho**: gatilho → `net.http_post` para `https://teifood.com.br/api/push/pedido-novo` com `Authorization: Bearer` do segredo que já existe (o dono não cadastra nada) → a rota lê o pedido com service role e envia aos aparelhos da loja.

**Segurança e falhas**
- O gatilho nunca derruba um pedido: `security definer`, `search_path` fixo, erro engolido com `warning`; sem segredo no Vault, não faz nada. Sem execute para `public`, `anon`, `authenticated`.
- O corpo leva só o id do pedido. A rota confere o segredo e o estado.
- Falha de envio vai para `eventos_saude` (tipo novo `push_pedido`). Inscrição 404/410 é apagada.

**Inscrições do lojista**: tabela nova `push_inscricoes_painel` (`loja_id`, `user_id`, `endpoint`, chaves), RLS por `user_id = auth.uid()` e `is_admin_da_loja(loja_id)`. No envio, confere de novo se a pessoa ainda é admin. Sair do painel remove o aparelho.
- Não reaproveitar `push_subscriptions`: mesmo aparelho tem um endpoint só, e o lojista passaria a receber promoções.
- Desligar (cliente ou painel) só apaga a linha do banco; a inscrição do navegador nunca é cancelada, porque os dois a dividem.

**Mensagem**: "Pedido novo #1023", canal e valor. Sem nome nem endereço (aparece na tela bloqueada). Toque abre Gestão > Pedidos. `urgency: high`, validade de 10 minutos. O `sw.js` passa a usar uma marca por pedido e vibração.

**Limite**: é uma notificação comum, toca uma vez; economia de bateria pode atrasar.

## Fica para quem constrói

- Se o Android exige o `sw.js` registrado para oferecer a instalação; se sim, registrar no layout.
- Os dois manifests usam `scope: "/"`. Testar em Android se, com um app instalado, o outro (ou o de outra loja) ainda instala e se links abrem no app certo; ajustar o escopo sem deixar o login fora do app.

## Testes e ordem

- `supabase/tests/aviso-pedido/rodar.mjs` com `net.http_post` simulado: cada canal, reenvio, aceite, balcão, sem estoque e falha do envio sem derrubar o pedido.
- Migration com rollback e snapshot do schema. Ordem: tabela → publicar → gatilho.
- Ensaiar só na `loja-teste`.
- **Do dono:** prova em aparelho real (Android e iPhone, app fechado). No iPhone pode ser preciso entrar de novo dentro do app.

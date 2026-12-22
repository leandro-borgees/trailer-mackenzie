# Integração Keeta: pesquisa (22/12/2026)

Cadastro de desenvolvedor ENVIADO em 22/12/2026 (confirmação na tela; retorno por e-mail em até 5 dias úteis). Nenhum código ainda. Fontes públicas; depois da NDA, não commitar material da Keeta (repositório público).

## Caminho até entrar no ar
1. Cadastro de desenvolvedor: https://developers.mykeeta.com/#/signup (retorno em até 5 dias úteis).
2. NDA.
3. Keeta entrega conta de desenvolvedor e loja de teste. Conta no app Keeta para simular pedidos.
4. Desenvolvimento (Basic, Order, Store, Menu: o escopo se combina com eles).
5. SIT (teste nosso + reunião de revisão).
6. Registro da marca.
7. UAT por marca, em produção. Marca reprovada não entra.

## Formulário de cadastro
Obrigatórios: nome, sobrenome, e-mail, telefone, empresa, site, áreas de operação, endereço.
Opcionais: volume médio diário, marcas, proposta de colaboração. Exige aceitar a política de privacidade.

## Técnica
Docs: https://api-docs.mykeeta.com (API própria em `https://open.mykeeta.com/api/open`).
- Pedidos chegam por webhook (evento 1001 novo, 1004 cancelado, 1006 entrega...). Sem polling.
- Sem confirmação em 5 minutos o pedido é cancelado: precisa confirmar sozinho.
- Webhook: validar `sig`, aceitar pacote vazio (heartbeat), idempotente (até 3 reenvios, 1 min).
- OAuth 2.0: o lojista autoriza no portal da Keeta; token de 90 dias com renovação.
- Há pedido em dinheiro e endpoints próprios para entrega feita pela loja (dispatched, delivered, courier).
- Cardápio: nós enviamos para a Keeta (`/product/menu/sync`), por código de item.
- Assinatura: o Authorization Guide usa SHA-256 com o secret no fim; outra página fala em HMAC-SHA256. Validar na ferramenta deles.

## O que já existe no Trailler
Origem `keeta` no banco (check de `pedidos`, migration 2026-12-17_99food), nos tipos, no selo e no cartão de Integrações.
Falta: cliente/assinatura, webhook, mapper de pedido, OAuth/renovação, ações (confirmar, pronto, cancelar, despachar), loja e cardápio.
A estrutura de `src/lib/99food` serve de molde.

## Perguntas para a Keeta
- O UAT/registro de marca é por lojista? (afeta um sistema com várias lojas)
- Para o Brasil, usar a API própria ou Open Delivery? Há sistemas que integram via Open Delivery
  (ex.: https://ajuda.pdvlegal.com.br/integracoes/integracao-com-keeta). Não assumir que um conector serve 99Food e Keeta.

## Cobertura
São Paulo capital já anunciada no site oficial; em outubro de 2026 foram anunciadas mais 21 cidades
(https://www.mobiletime.com.br/noticias/06/10/2026/keeta-expande-21-cidades/).

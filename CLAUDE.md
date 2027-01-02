# Trailler — Vila Mackenzie

Plataforma de pedidos multi-tenant (SaaS), do dono do projeto e do sogro, para vender a várias lojas. Cada loja é um tenant
isolado por `loja_id`, acessível em `/l/[lojaSlug]/*`. Começou como sistema de um único trailer; NÃO é mais um sistema para um
cliente específico (decisão do dono em 22/12/2026). O slug `trailer-do-erivan` segue no banco como a loja de produção antiga;
citações a ela mais abaixo são histórico. A conta Mercado Pago em uso é a do dono do projeto, para testes.

> **Próximos passos: ver "PLANO DE DESENVOLVIMENTO" (fila ativa por prioridade, mais abaixo). Comece por lá.**

## Stack

Next.js 16 (App Router) + TypeScript + Tailwind v4 · Supabase (Postgres + Auth)
· gateway por loja: Mercado Pago ou PagBank (`loja_config.gateway_pagamento_ativo`,
código em `src/lib/pagamento`) · produção: Vercel, `https://teifood.com.br` (o endereço antigo, trailer-mackenzie.vercel.app, redireciona só as páginas; `/api` continua respondendo nele)
(deploy a cada push no `master`).

## Multi-tenant

- `lojas` é a raiz; `loja_id` está em produtos, pedidos, loja_config, etc.
- Admin de loja: `loja_admins`; super-admin: `perfis.is_super_admin` (painel `/super-admin`,
  layout comum/responsivo desde 2026-09-30 — antes usava por engano o `PhoneShell`
  do site do cliente, o mesmo bug de "vira layout de celular" já achado no admin
  de loja; sem modo mock nessa tela, só testa com login real de super-admin).
- NUNCA proteger dado só com `auth.role() = 'authenticated'` — sempre
  `is_admin_da_loja(loja_id)` ou `is_super_admin()`.
- RPCs revalidam `loja_id` no servidor; não confiar em `loja_id` vindo do client.
- Convite de lojista (2026-12-15): botão "Convidar lojista" no `/super-admin` gera link assinado (HMAC, 7 dias, preso ao e-mail, sem tabela;
  `src/lib/loja/convite.ts`); o lojista cria a conta (ou entra na que já tem) em `/teifood/convite` e vira `loja_admins`. Exercitado em 15/12 por script na `loja-teste` (conta descartável, apagada); falta só o clique do super admin no botão.
- Loja sem pagamento configurado (`lojaRecebePagamento` em `src/lib/pagamento/configuracao.ts`; MP exige token + public key + webhook secret,
  PagBank exige token) não cria pedido: `/api/pagamento/criar` devolve 409; cardápio, tela de pagamento e painel avisam.
- Branding por loja: `lojas.cor_primaria` (`src/lib/loja/cores.ts`). Padrão das lojas
  novas: café `#4a2c1d` (desde 27/12/2026; antes bordô); o lojista escolhe em Gestão > Configurações (cores prontas
  ou livre). A loja `trailer-do-erivan` segue laranja `#ff7a00`.

## Banco (Supabase `Trailer Vila Mackenzie`, ref `ggixuniprvuulopbdtgs`)

Fonte de verdade = migrations do Supabase. `schema-ifood-condominio.sql` é um
snapshot ATUAL do schema (atualizar junto a cada migration).
Tabelas: lojas, loja_admins, loja_config (inclui `tempo_preparo_minutos`),
configuracoes_pagamento_secretas, perfis, perfis_mercadopago_clientes, produtos,
produto_tamanhos, pedidos (inclui `pronto_estimado_em`), pedido_itens,
push_subscriptions, clientes_loja, transacoes, campanhas, produto_grupos + produto_opcoes
(complementos do cardápio), loja_integracoes + loja_integracoes_secretas + ifood_eventos
(integração iFood), + clientes_manuais, promocoes, loja_fiscal, whatsapp_config, ifood_disputas, campanha_envios, enderecos_cliente
(endereços salvos do cliente, gravados ao pagar uma entrega e oferecidos no formulário de entrega seguinte). RLS em todas.
`pedido_itens.preco_original` (2026-10-17): preço unitário SEM promoção (já com complementos), gravado por `_criar_pedido_core`; nulo em pedidos
antigos e do iFood. Backup da função anterior: `migrations-aplicadas/_backup__criar_pedido_core_antes_preco_original.sql`.
`clientes_loja` e `transacoes` são mantidas por trigger em `pedidos` (app só lê).
RPCs: criar_pedido, atualizar_status_pedido (finalizar/cancelar), confirmar_pagamento_pedido
(só webhook; entra em preparo com a previsão), buscar_email_login,
criar_loja, atualizar_branding_loja, ifood_registrar_pedido / ifood_atualizar_status (só service_role),
loja_aberta_agora (regra de aberto + horário), clientes_emails / clientes_externos (Clientes), atualizar_entrega_pedido (admin:
a_caminho/entregue), criar_pedido_entrega (SÓ service_role) e `_criar_pedido_core` (lógica única do pedido; `criar_pedido` é só um
invólucro de retirada). Backups: `_backup_criar_pedido_antes_*.sql` em `migrations-aplicadas/`.
`criar_pedido` aceita `opcoes: [{opcao_id, quantidade}]` por item e valida/precifica tudo no
servidor (ver "Complementos"); backup da versão anterior em
`supabase/migrations-aplicadas/_backup_criar_pedido_antes_3B.sql`.
Loja de teste do Trailler: `loja-teste` (a conexão iFood de teste vive nela, NÃO na loja de produção).
Projeto pode estar pausado (limite do plano free) — reativar antes de
investigar como bug.
**A loja de produção já tem produtos reais e gateway em PRODUÇÃO configurado:
nunca criar pedido/cobrança de teste sem autorização explícita.**

## Fluxo do pedido

Status: `aguardando_pagamento` → `em_preparo` → `finalizado`
("Pronto para retirada" pro cliente) → `retirado` (fim; na entrega própria também fecha como `retirado`, com
`entrega_status = entregue`) ou `cancelado`. Entrega: o andamento fica em `pedidos.entrega_status`
(aguardando_despacho → a_caminho → entregue), o status do pedido não muda de conjunto. O pedido pago JÁ ENTRA em
`em_preparo` (`confirmar_pagamento_pedido` também grava `pronto_estimado_em`);
não há etapa de aceite. `recebido` só existe em pedidos antigos (a UI trata como
em preparo). Pedido só aparece pro admin depois de pago. Navegar/montar carrinho
é livre; login só antes do pagamento. Cliente do site recebe push quando a entrega própria sai (ver "Entrega"). Admin: fila só com Em preparo/Prontos,
alerta sonoro no pedido novo e impressão de comanda 80 mm (`src/lib/impressao`),
manual ou automática por aparelho. Impressão: se o aparelho tiver o QZ Tray
instalado e uma impressora escolhida em Gestão > Impressão, imprime direto nela
via ESC/POS (`src/lib/impressao/escpos.ts` + `qz.ts`, mesmo padrão do DepoX —
`Documentos\app-deposito\src\lib\impressao\qz.ts`), sem abrir janela nenhuma.
Sem impressora QZ escolhida, ou se o QZ falhar, NÃO imprime (lança erro pro lojista ver): não existe mais
reserva pelo navegador (removida em 31/12/2026, ver "Impressão: tirada a reserva pelo navegador").
Impressora do QZ fica em localStorage (por aparelho); largura/cópias/toggles
continuam por loja, também em localStorage. Campo de "mensagem no rodapé" foi
removido a pedido do usuário.

## Pagamento (Mercado Pago, validado em produção com Pix)

- Pix: botão próprio na tela (sem Brick, sem pedir e-mail); cartão: Brick do MP.
  O pagador é o e-mail da conta logada.
- API `/v1/orders` REJEITA `notification_url` no corpo. O webhook é só pelo
  painel do MP (evento Orders): `/api/webhooks/mercadopago/<loja_id>`.
- QR vem em `transactions.payments[0].payment_method.qr_code(_base64)`; erros
  vêm em `errors[]`. O e-mail com o código Pix é enviado pelo próprio MP.
- Falha de cobrança: ver log da Vercel (`falha ao criar cobrança`).
- Testado em produção: Pix e cartão de crédito (MP), 2026-10-05, R$ 1,00 (cartão gravou taxa 0,03). A Orders API EXIGE `payment_method.id` (bandeira) no cartão: vem do Brick (`formData.payment_method_id`) via `cartao.bandeira`. PagBank ainda não testado.

## Relatórios (menu "Relatórios", `/gestao/relatorios`, 2026-09-30)

Desempenho de vendas dos últimos 90 dias (pedidos pagos, site + iFood): pedidos, faturamento,
ticket médio, itens, mais vendidos (top 10), dia da semana, horários de pico (fuso de Brasília),
origem e forma de pagamento; comparação com o período anterior (exceto 90 dias). Agregação pura em
`src/lib/relatorios.ts`, busca paginada em `src/lib/data/relatorios-admin.ts`. Só leitura, sem migration própria.
Desde 2026-10-17: o cartão Faturamento mostra quanto é taxa de entrega (`taxasEntrega`, `pedidosEntrega`; `valor_total` já inclui a taxa) e o
cartão Ticket médio mostra o desconto dado em promoções (`descontoDado` = soma de (`preco_original` − `preco_no_momento`) × quantidade;
só pedidos novos, antigos e do iFood não têm `preco_original`); os dois também vão no CSV. Receita NÃO mudou. Não conferido logado.
NÃO verificado logado no navegador (precisa de login de lojista). `taxa_gateway` de `transacoes`
segue em 0 (nenhum webhook grava a taxa), então "valor líquido" da Receita = bruto.

## Financeiro (menu "Pagamentos" → configuração de gateway)

**Decisão revertida**: a ideia de carteira digital própria (saldo do lojista
dentro do Trailler) foi cancelada pelo dono do projeto — a integração
financeira continua sendo direto via gateway de pagamento (Mercado Pago e
PagBank), como era antes. A tela de solicitação de saque (`FinanceiroView.tsx`,
tabela `saques`) foi removida por completo (tabela dropada, sem dado real
perdido — nunca teve linha). O menu voltou a ser **"Pagamentos"**
(`PagamentosView.tsx`, mesma rota `/gestao/pagamentos`): configuração de
credenciais do gateway ativo (token do PagBank, access token/public key/
webhook secret do Mercado Pago, ambiente sandbox/produção), igual era antes
da tentativa de carteira digital. Código em `src/lib/data/pagamentos-admin.ts`
(nunca saiu do lugar) + tabelas `loja_config`/`configuracoes_pagamento_secretas`.

## Cadastro / login

Nome, sobrenome, e-mail, celular, senha — SEM CPF (decisão explícita, não
reverter sem confirmar). Login: e-mail OU celular + senha (Supabase Auth).
Ideia futura (ainda não implementada): antes do pagamento, oferecer opção
"continuar sem cadastro" (guest) além do login atual; CPF só seria pedido se
o cliente optar por cadastro. Endereço do cliente: não existe em `perfis`; o endereço de entrega é digitado no resumo do
pedido e guardado em `pedidos.endereco_entrega`, e salvo em `enderecos_cliente` depois que o pagamento dá certo; nas próximas compras o formulário de entrega
(`EntregaSelecao.tsx`) lista até 5 endereços salvos e um toque preenche tudo (2026-10-17, não testado com dado real).

## Front

**Identidade atual (27/12/2026): TeiFood, creme, café e mostarda** no sistema inteiro (painel, cliente, acesso, links e site), com branco e quase preto.
Poppins em títulos, botões e marca; Plus Jakarta em texto e valores. Logo: `components/ui/MarcaTeiFood.tsx`. Mostarda nunca com texto branco. Ver `docs/redesign/base-v2.md`.
Canal (iFood, 99Food, WhatsApp, Site) aparece sempre com logo. As cores e fontes citadas nos itens abaixo (laranja, bordô, navy) são histórico; a cor configurada por cada loja continua valendo.

- Cliente (`/l/[slug]/cardapio|produto|pagamento|pedido|perfil`): Baloo 2 +
  Nunito, laranja `#F2811E`, fundo `#FAF8F6`. Não mexer sem pedido (a escolha de
  complementos na página do produto foi pedida e feita em 2026-09-30). Revisado
  no pente fino de UI de 2026-09-30 (login, cardápio, produto, pedido,
  pagamento, perfil, meus pedidos): todas seguem a paleta certo, sem bug de
  layout. O `PhoneShell` (cartão de celular, `src/components/ui/PhoneShell.tsx`)
  aqui é proposital — é a experiência mobile-first de quem pede pelo celular.
- Gestão > Pedidos (Fase 1, 2026-12-17): quadro único Novos / Em preparo / Prontos / Em entrega (sem coluna "Concluídos hoje": concluídos e
  cancelados ficam na busca e no Histórico), faixa "Precisa de atenção", detalhe em painel lateral, Modo Balcão claro, laranja `#c2410c` só nas
  ações de Pedidos (exceção pedida pelo dono ao "bordô FIXO"). "Novos" fica vazia hoje (pedido pago já entra em preparo); o selo "Novo" = não aberto
  neste aparelho (localStorage). Regras puras em `src/lib/pedidos/quadro.ts`. Conferido só em modo mock; realtime, 2 operadores e iFood não exercitados.
- Admin (`/l/[slug]/gestao/*`): REDESIGN "Balcão Vivo" CONCLUÍDO e no `master` (2026-10-01; desenho do Lovable, projeto
  "Restaurant Hub", plano em `.lovable/plan.md` de lá). Bordô `#7c1c1c` (saiu do laranja), menu agrupado em 4 grupos
  (`teifood/nav.ts`), busca Ctrl+K, atalhos G+tecla, barra inferior + "Mais" no celular, `PageHeader` com sobretítulo,
  estados vazio/erro com ilustração. Por tela: Pedidos (cronômetro de preparo vs `pronto_estimado_em`, atrasados em destaque,
  Modo Balcão tecla F, abas no celular, N avança), Início (hoje vs ontem/média, "Precisa de você" com dado real; SEM meta
  do dia/projeção porque não existem no banco), Cardápio (banner de rascunhos iFood, caixas que filtram), Promoções em
  cartões, Relatórios (frases de destaque + mapa de calor dia×hora em `mapaDeCalor`), Receita e Clientes (cartões no
  celular), Configurações (âncoras por seção), telas enxutas com sobretítulos. Só visual: lógica de iFood/disputas/
  impressão/realtime intacta. O painel usa bordô FIXO (não a cor da loja, pois a da loja `trailer-do-erivan` é laranja).
  Conferido logado (leitura) em 2026-10-01: as 15 telas abrem com dado real, sem erro de console nem rolagem lateral.
  NÃO exercitado: ações que gravam (pausar, salvar, publicar, imprimir), cartão do iFood com cancelamento, "Sair".
  `overflow-x: hidden` no body quebrava o cabeçalho sticky (agora `clip`). Visual "TeiFood" (do Lovable), escopado em
  `.admin-theme` no `globals.css`, componentes em `src/components/admin/teifood`
  e `src/components/ui/shadcn`. 14 telas, todas com dado real. Fonte própria
  (Manrope, `--font-manrope`) separada do Nunito lúdico do site do cliente —
  pente fino pedido pelo dono pra deixar o painel com cara mais premium
  (também: sombra sutil nos `Panel`/`KpiCard`, hover leve nos KpiCard).
  `loading.tsx` de navegação usa `AdminPageLoading` (fundo do admin + pontinhos),
  NUNCA o `PageLoading`/`PhoneShell` do site do cliente — isso já causou um bug
  visual real (refresh no admin piscando um layout de celular).
- Padrão de dados: leitura server-side em `src/lib/data/x.ts` (sem "use
  client"); escrita client-side em arquivo separado com "use client". Nunca
  misturar os dois no mesmo módulo (quebra o build por `next/headers`).
- Protótipos HTML estáticos na raiz (1-capa … 10-admin-cardapio) são só referência.

## Site de venda (TeiFood) — redesenhado em 2026-10-01 (Lovable + port)

Conceito "Todos os seus pedidos. Uma fila só." (diferencial = centralizar cardápio próprio + iFood + balcão).
Ordem da home: hero, provas, ANTES×DEPOIS (a pedido do dono, logo no começo), centralização, painel ao vivo, 4 passos,
recursos, "O que muda" (antes "Soa familiar?": reescrita em tom positivo e descida, pra não parecer que o sistema é
bagunçado), painel no celular, planos, FAQ, CTA. Referência de estrutura: www.depox.com.br (projeto irmão do dono).
`/teifood` = home (noindex; `/` continua redirecionando pro trailer da loja `trailer-do-erivan` por causa de QR codes
físicos), `/teifood/entrar` = login do lojista (real, Supabase), `/teifood/esqueci-senha` (real),
fluxo de assinatura `/teifood/assinar` (plano, `?plano=&periodo=`) → `/assinar/conta` → `/assinar/pagamento`.
Código em `src/components/marketing/*` (LandingPage, SiteHeader, Visuals, Pricing, Signup, AuthLayout) e dados em
`src/lib/marketing/planos.ts`. Usa os tokens `admin-*` (`.admin-theme`), mesma identidade do painel.
- **O fluxo de assinatura é SÓ INTERFACE**: nenhuma conta é criada e nada é cobrado (botão final desabilitado, aviso
  de pré-lançamento). Falta: criar conta + loja (`criar_loja`) e cobrança recorrente (gateway a definir).
- **PREÇOS/PLANOS SÃO ILUSTRATIVOS** (Início R$79, Balcão R$129, Completo R$199, Turbo R$299; semestral -15%, anual -24%)
  e a FAQ promete "sem percentual sobre pedidos do cardápio próprio" — o dono precisa confirmar os dois antes de divulgar
  (TODOs em `planos.ts`). Só prometer o que existe: nada de nota fiscal, WhatsApp automático, 99Food/Rappi.
- **Bug do "visual de celular" (corrigido):** `PhoneShell` (cartão de 430 px) é só do site do cliente final
  (`/l/[slug]/*` e `/login?loja=`). Sair do painel / sessão expirada de lojista agora vai pra `/teifood/entrar`
  (`requireAdminDaLoja`, `requireSuperAdmin`, botões de sair); `/login` e `/cadastro` sem `?loja=`/`next=/l/…`
  redirecionam pra login/assinar do lojista; `/esqueci-senha`, `/redefinir-senha`, 404 e erro usam `AuthShell` (responsivo).
  Também: `overflow-x: hidden` no body quebrava `position: sticky` (agora `clip`).
- Armadilha: `backdrop-filter` num pai vira o bloco de referência de filhos `fixed` (menu mobile do header ficava
  encolhido) — drawer fica fora do `<header>`.

## Integração iFood (Gestão > Integrações) — plano em `docs/plano-integracao-ifood.md`

App **distribuído** do Portal do Desenvolvedor (credenciais `IFOOD_CLIENT_ID`/
`IFOOD_CLIENT_SECRET` só em env, hoje as do app de TESTE). Código em `src/lib/ifood`.
- **Fase 1 (feita, validada):** conexão por código de vínculo (`/api/integracoes/ifood/
  iniciar|autorizar|vincular|desconectar`), tabelas `loja_integracoes` (status) e
  `loja_integracoes_secretas` (tokens; RLS sem policy, só service role). Token renova
  sozinho (`getAccessToken`).
- **Fase 2 (feita, validada com pedido de teste):** polling de eventos
  (`/api/integracoes/ifood/poll`, protegida por `CRON_SECRET`) → `ifood_eventos`
  (idempotência, guarda o JSON cru) → RPCs só-service-role `ifood_registrar_pedido` /
  `ifood_atualizar_status`. Pedido do iFood vira linha em `pedidos` com `origem='ifood'`,
  `cliente_id` NULO (nome/telefone em `cliente_*_externo`, detalhes em `origem_dados`),
  itens com `produto_id` nulo e `opcoes`. O trigger de `transacoes`/`clientes_loja`
  ignora pedido de fora (iFood não entra em Finanças; entra nos totais do Dashboard sem
  distinção — decisão do dono pendente). Confirma o pedido no iFood sozinho (`auto_confirmar`;
  o iFood cancela em ~8 min sem confirmação). Admin: "Pronto"/"Cancelar" de pedido iFood
  passam por `/api/integracoes/ifood/pedido-status` (avisa o iFood ANTES de gravar).
  Eventos tratados: PLC, CFM, RTP, DSP, CON, CAN; os demais (DDCR, CAR…) só registram + ack.
- **Fase 3 (feita, validada na `loja-teste`) — cardápio + complementos:** plano em
  `docs/plano-fase3-cardapio-ifood.md`.
  - *Importação iFood → Trailler* (botão em Integrações, com prévia): `src/lib/ifood/
    catalogo-mapper.ts` (puro, testado contra o JSON real do catálogo v2) +
    `importar-cardapio.ts`; rotas `cardapio/previa` e `cardapio/importar`. Upsert por
    `produtos.ifood_item_id` (índice único por loja). Preserva `ativo`/`disponivel_hoje`/estoque
    e a foto local; produto NOVO entra como **rascunho** (`produtos.rascunho = true`,
    `ativo = false`: aparece só no painel, com botão "Publicar"). Reimportar SUBSTITUI os
    grupos/opções do produto (opção criada só no Trailler se perde). Categoria de pizza
    (`template != DEFAULT`) é ignorada com aviso. Item que sumiu do iFood não é apagado.
  - *Complementos* (`produto_grupos` mínimo/máximo + `produto_opcoes` com preço/disponível):
    escolha na página do produto (radio se máx = 1, contador se > 1), carrinho com `opcoes`
    (`precoUnitarioItem` em `cart-context`), `criar_pedido` valida no servidor (opção do mesmo
    produto, disponível, mín/máx por grupo; promoção só no preço base) e grava snapshot em
    `pedido_itens.opcoes` (mesmo formato do iFood). Produto com grupo obrigatório não tem
    adição rápida no cardápio. Editor no admin: `ComplementosEditor.tsx` no diálogo Editar
    produto (`src/lib/complementos.ts` valida). O diálogo "Cadastrar produto" ainda NÃO tem o
    editor (criar e depois editar).
  - `produtos.ativo = false` significa REMOVIDO (soft delete); rascunho é outra coisa.
- **Trava:** o mesmo merchant do iFood não pode estar em duas lojas (índice único
  `uq_loja_integracoes_merchant` + mensagem amigável). Já aconteceu de a importação cair na
  loja real por a conexão ter sido refeita lá — sempre conferir o slug na URL ao testar.
- **Não testado contra o iFood real:** `readyToPickup` e `requestCancellation` pelo painel
  (só o caminho iFood→painel foi validado). Também NÃO testado: pedido real de ponta a ponta
  (site → pagamento) com complementos — só a RPC no banco (9 cenários) e a tela até o resumo.
- **Publicado em produção (2026-09-30, deploy do commit 5b71f2d) e polling automático
  ativo:** job `ifood-poll` no `pg_cron` do Supabase chama a cada 30 s
  `https://teifood.com.br/api/integracoes/ifood/poll` via `pg_net`; o segredo
  fica no Vault (`cron_secret_ifood`) e tem que ser igual ao `CRON_SECRET` da Vercel (trocar:
  ver `supabase/migrations-aplicadas/2026-09-30_ifood_polling_cron.sql`, que também diz como
  pausar e como ver as execuções). **Já parou uma vez por 401 (01–05/10: `CRON_SECRET` sumiu da Vercel); diagnóstico em 10 s:
`select status_code, count(*) from net._http_response group by 1` e `loja_integracoes.ultimo_polling_em` (horário em UTC: converter pra
Brasília). Se o cron parar, a tela `/super-admin/saude` mostra PARADO, mas ninguém é avisado.** Variáveis na Vercel: `IFOOD_CLIENT_ID`, `IFOOD_CLIENT_SECRET`,
  `CRON_SECRET`. Validado: 2 ciclos seguidos, 30 s de intervalo, HTTP 200.
- **Fase 4 (plano em `docs/plano-fase4-ifood.md`):**
  - *4A feita:* Dashboard mostra o recorte "via iFood" (pedidos e receita) dentro dos totais;
    Finanças (só `transacoes`) avisa que o iFood fica fora quando a loja tem iFood conectado.
  - *4C feita (escrita contra a documentação, sem caso real ainda):* cancelamento negociado
    (handshake). Evento `HSD` grava `ifood_disputas` (RPC `ifood_registrar_disputa`, idempotente),
    `HSS` fecha (`ifood_fechar_disputa`, só sai de "pendente"); `CAN` guarda quem cancelou/motivo
    em `pedidos.origem_dados.cancelamento`. Pedidos: faixa vermelha + contagem regressiva +
    Aceitar/Recusar (motivo obrigatório) via `/api/integracoes/ifood/disputa`, que avisa o iFood
    ANTES de fechar localmente; Realtime em `ifood_disputas` + som (`AdminRealtimeAlerta`).
    Endpoints `POST /order/v1.0/disputes/{id}/accept|reject` CONFERIDOS (existem; id precisa ser
    UUID, senão o gateway devolve "no Route matched"). O formato do evento HSD/HSS é o da
    documentação: validar quando aparecer um cancelamento real (o sandbox não tem simulador
    conhecido). Se ninguém responder, o iFood aplica `acao_timeout` (em geral aceita).
  - *4B feita (validada na loja de teste do iFood):* (1) **item pausado:** o "Disponível hoje"
    de produto importado (com `ifood_item_id`) chama `/api/integracoes/ifood/cardapio/status`
    ANTES de gravar (iFood recusou → nada muda); `PATCH /catalog/v2.0/merchants/{m}/items/status`
    com CORPO OBJETO `{itemId, status}` (lista dá 400). (2) **aberto/fechado:** opcional por loja,
    DESLIGADO por padrão (`loja_integracoes.sincronizar_aberto`, chave em Integrações). A cada
    ciclo do polling, `reconciliarAberto` (`src/lib/ifood/loja-aberta.ts`): loja fechada aqui + sync
    ligada → `POST .../interruptions` de 24 h ("Trailler: loja fechada", id em `interrupcao_id`);
    aberta ou sync desligada → `DELETE` da pausa que NÓS criamos (nunca mexe em horário nem em
    pausa do lojista no iFood). O iFood devolve 409 `RecentlyCreatedInterruption` se removermos
    cedo demais: o ciclo seguinte tenta de novo. **O iFood ignora o fuso enviado e usa o da
    loja:** mandamos hora local sem "Z" (`fuso.ts`, fuso pela UF do endereço; a loja de teste é
    no Acre). Efeito leva até 30 s. Preço Trailler → iFood está FORA do escopo.
  - *4D (pizza) investigada e ADIADA:* formato real documentado em `docs/plano-fase4-ifood.md`
    (criar = `PUT /items` com `type: "PIZZA"` sem `categoryId`; sabor ligado a cada tamanho por
    `contextModifiers[].parentOptionId`; preço do sabor VARIA por tamanho). O Trailler não tem
    preço de opção por tamanho nem meio a meio, então importar pizza cobraria errado: a importação
    continua IGNORANDO categorias PIZZA com aviso. Retomar só com um lojista de pizzaria.
- **Chat com o cliente do iFood (widget, feito 2026-09-30, validado na `loja-teste`):** não existe
  API REST de chat; o iFood oferece o Widget (botão flutuante, iframe do iFood). `IfoodWidget.tsx`
  é carregado no layout da Gestão só se a loja tem iFood "conectada" (usa `loja_integracoes.merchant_id`).
  `widgetId` em `NEXT_PUBLIC_IFOOD_WIDGET_ID` (criado em Portal do Desenvolvedor > Widgets; não
  exige homologação; precisa estar também na Vercel). Autorização é POR APARELHO, no Portal do
  Parceiro (perfil Dono/Administrador/Financeiro): botão do widget > "Ir para o Portal do Parceiro"
  > código > colar no widget. Sessão vale 7 dias sem uso e depende de cookies (não bloquear
  cookies de terceiros). Limitações: conversa fica no iFood (sem histórico nosso), não dá pra
  estilizar/reposicionar. NÃO testado: conversa com cliente real (só pedido real).
- **Homologação (ticket aberto no iFood em 2026-09-30, aguardando resposta):** pedido de app
  de produção distribuído com módulos Order, Events, Merchant, Catalog e Widget (Shipping
  desmarcado de propósito: só retirada). Evidências em `docs/evidencias-homologacao-ifood.md`;
  roteiro do pedido de teste completo (Pronto/DSP/CON, Cancelar, handshake) em
  `docs/roteiro-pedido-teste-ifood.md`, ainda NÃO executado; um pedido de teste gerado depois
  não apareceu no banco (não investigado). Quando o iFood aprovar: `client id/secret` novos só
  na Vercel e `.env.local` (nunca no chat) e reconectar as lojas.
- **Resposta do iFood (2026-10-04):** nenhum módulo é obrigatório; dá pra homologar só **Orders + Events** direto no Portal do
  Desenvolvedor > Homologação (o widget não precisa de homologação); qualquer outro módulo (Catálogo etc.) exige cumprir TODOS os critérios
  dele. **Decisão do dono: opção 1 — homologar só Orders + Events primeiro**; Catálogo e Merchant numa 2ª rodada. Pra isso existe
  `src/lib/ifood/modulos.ts`: env `IFOOD_MODULOS_ATIVOS` (padrão = tudo ligado, como no app de teste). Com as credenciais de PRODUÇÃO,
  definir na Vercel `IFOOD_MODULOS_ATIVOS=orders,events,widget`: some o botão de importar cardápio e o interruptor de aberto/fechado em
  Integrações, as rotas `cardapio/previa|importar` e `config` (ligar sync) respondem 403, `cardapio/status` devolve `sincronizado:false`
  (pausar produto segue só local, nunca trava) e o polling não chama `reconciliarAberto`. Acrescentar `catalog`/`merchant` conforme
  cada módulo for homologado. **RISCO A CONFERIR no teste de homologação:** a conexão da loja (`autorizar`) usa
  `GET /merchant/v1.0/merchants` (`listarMerchants` em `client.ts`) pra descobrir o merchantId; se o app só com Orders+Events levar 403
  nisso, precisa de fallback (lojista informar o merchantId à mão). **Próximo passo:** o dono manda a lista de critérios de Orders+Events
  do portal; comparar com o código, rodar `docs/roteiro-pedido-teste-ifood.md`, reunir prints (`docs/evidencias-homologacao-ifood.md`).
  Módulo de entrega (Shipping, p/ iFood Entrega Fácil): mesma regra, 3ª rodada.
- **Pendente:** ver Fase 4 acima;
  homologação exige conta CNPJ com CNAE de tecnologia (app de produção separado do de teste;
  hoje as credenciais são do app de TESTE); decidir se o faturamento do iFood aparece separado
  no Dashboard/Finanças; pedido real de ponta a ponta (site → pagamento) com complementos
  NÃO foi exercitado (o dono dispensou o teste; o fluxo sem complemento foi conferido até o
  resumo do carrinho).
- Cuidado ao testar: nunca conectar a loja de teste do iFood à loja real (pedido de teste cai
  na fila de produção).
- Vitest voltou a rodar nesta máquina (conferido em 17/12; antes o Windows Application Control bloqueava o binário nativo do
  rollup) — validar lógica pura com `node --experimental-strip-types`. O CI do GitHub (`.github/workflows/ci.yml`, desde 2026-10-17)
  roda `next typegen` + `tsc` + `eslint` + `vitest` a cada push/PR; o `typegen` é obrigatório porque `LayoutProps` é tipo gerado
  pelo Next (sem ele o `tsc` falha num checkout limpo). Olhe o resultado com `gh run list --limit 3`.
- Git/GitHub: o `gh` tem 2 contas logadas (`leandro-borgees`, a do repositório e do push, com escopo `workflow`; e `leandroppas`).
  Se um push for recusado, confira a conta ativa com `gh auth status`.

## PLANO DE DESENVOLVIMENTO (fila ativa, definida em 2026-10-04)

Esta é a fila de trabalho: seguir na ordem, marcando `[x]` ao concluir e registrando o resultado numa linha. A seção
"Pendências" mais abaixo é o histórico; quando um item daqui afetar uma pendência, atualize as duas. O dono trabalha fora do
PC e fala comigo pelo celular (Remote Control): respostas CURTAS, português simples, um passo por vez.

**Como trabalhar pelo celular**
- "faz o 3" = executar o item 3 do plano. "próximo" = o primeiro item aberto cuja marca seja AUTÔNOMO.
- Marcas: **AUTÔNOMO** = eu faço sozinho (código, testes, commit local, pesquisa). **PRECISA DO DONO** = depende de conta, CNPJ,
  decisão, dinheiro ou clique no portal de terceiros: eu preparo tudo e peço UMA coisa objetiva.
- Regras fixas: desde 27/12/2026 o dono pediu desenvolver e PUBLICAR direto (push no `master`), sem gravar vídeo de demonstração; ele avalia no site e pede correção; nunca criar pedido/cobrança de teste na loja de produção sem
  autorização explícita (testar na `loja-teste`); nunca pedir senha/token/chave no chat (vão só na Vercel/`.env.local`); depois de
  cada tarefa, 3 a 5 linhas: o que mudou, como conferi, o que falta. Se o dono sumir, seguir sozinho só nos itens AUTÔNOMO e
  deixar commits locais.
- Esperas externas com prazo (começar cedo): resposta/critérios de homologação do iFood (item 7), cadastro no provedor de entrega
  (item 10), definição de preços (item 15).

**Onde paramos (16/12/2026):** publicados convite de lojista, rastreio ao vivo da entrega própria e assistente de IA (todas as lojas).
Esperando o dono: (a) gerar um pedido de teste no portal do iFood pra medir o polling extra (item 7); (b) mandar a 1ª mensagem real pro
Assistente na `loja-teste` (prova a chave da OpenAI); (c) testar o rastreio com um celular na rua; (d) clicar em "Convidar lojista" no
`/super-admin`. Integrações além do iFood seguem pausadas.

**Pendências que dependem do dono (10/10, histórico):** (1) tentativa 5 da homologação iFood ~16h (ver item 7); (2) ~~CI (item 2)~~ feito em 17/10; (3) ligar "leaked password protection" no painel do Supabase Auth (item 1); (4) QA pelas telas do
painel com o Chrome conectado (item 3).

### Fase 0 — Proteger o que já existe (rápido, AUTÔNOMO)
- [x] 1. **Auditoria de permissões do banco** (feita 2026-10-06, migration aplicada em produção; relatório em `docs/auditoria-seguranca.md`: achado CRÍTICO corrigido, qualquer cliente logado podia virar super admin via PATCH em `perfis`; `anon` sem escrita nas tabelas e sem as RPCs de admin; função nova nasce sem permissão. Sobrou só o toggle "leaked password" do painel, que é do dono, e a enumeração de e-mail em `buscar_email_login`, documentada). Descobrimos que função nova no Supabase nasce com `execute` para `anon` e
  `authenticated`. Listar TODAS as funções de `public` com `has_function_privilege`, revogar o que não deve ser chamável pelo
  cliente, revisar RLS de cada tabela (principalmente `pedidos`, `enderecos_cliente`, `campanha_envios`) e rodar o
  `get_advisors` de segurança. Registrar o resultado em `docs/auditoria-seguranca.md`.
- [x] 2. **CI no GitHub** (FEITO 2026-10-17: no `master`, roda `next typegen` + `tsc` + `eslint` + `vitest` a cada push/PR; 1ª execução verde, e o Vitest rodou de verdade no GitHub. Histórico: PRONTO, FALTA SÓ O PUSH: o arquivo `.github/workflows/ci.yml` (`tsc`, `eslint`, `vitest run` em push no master e PR) está no commit `2cd9aea`, na branch LOCAL `ci-workflow`. O push foi RECUSADO pelo GitHub: o token usado pelo git não tem o escopo `workflow`. O dono precisa rodar `gh auth refresh -h github.com -s workflow` (ou subir o arquivo pelo site do GitHub); depois `git merge ci-workflow` no master e push. `tsc` e `eslint` já passam local (eslint agora ignora `.vercel/` e `fotos_produtos/`); Vitest só vai rodar de verdade no CI) (workflow que roda `tsc`, `eslint` e Vitest a cada push): o Vitest não roda nesta máquina (bloqueio do
  Windows), então hoje os testes `*.test.ts` nunca rodam de verdade. Deixar o resultado visível no commit/deploy.
- [ ] 3. **QA das ações que gravam no painel** (PARCIAL em 2026-10-06: feito o QA no nível do banco, em transação revertida, com `loja-teste`: admin muda status/marca/entrega e recebe erro certo em dado inválido; cliente comum NÃO muda status, marca, nem cria loja, nem vira admin, só edita o próprio nome, não vê pedido alheio nem segredos; anon não cria pedido nem escreve. Tudo ok, nada ficou gravado. NÃO feito: QA pela tela (clicar em pausar produto, salvar, promoções, campanhas, Configurações, impressão), porque o Chrome do dono não estava conectado e o navegador embutido não tem login de lojista.) (redesign de 01/10 só foi conferido em leitura): na `loja-teste`, exercitar
  pausar produto, salvar/publicar, promoções, campanhas, clientes, Configurações (horário/endereço/entrega), Kanban de pedidos
  (avançar, cancelar, entrega) e impressão (comanda de exemplo). Corrigir o que quebrar.

### Fase 1 — primeira loja vendendo de verdade
- [x] 4. **Checklist de lançamento da primeira loja** (concluído 2026-10-05, com pendências): Pix e cartão de crédito (MP) validados com pedidos reais de R$ 1 (pedido entra em preparo, previsão, taxa gravada, alerta sonoro ok); telefone, endereço (Av. Alexandre Mackenzie, 443, Jaguaré, SP) e horário 12h–20h seg–sáb gravados em `loja_config` (abertura automática DESLIGADA); produto de teste desativado. PENDENTE (adiado pelo dono): impressão na Epson 80 mm, teste do PagBank, estornar no painel do MP os 4 pedidos de teste de R$ 1 e trocar os QR codes físicos para `/l/trailer-do-erivan` (só então a landing pode ocupar `/`).
- [x] 5. **Taxa real do gateway** (feito e VALIDADO em produção 2026-10-05, só Mercado Pago/Pix): a API de Orders NÃO traz taxa nem `fee_details`; o que funcionou foi `GET /v1/payments/search?external_reference=<pedidoId>` e taxa = `transaction_amount − transaction_details.net_received_amount` (`src/lib/pagamento/taxa.ts`, melhor esforço, roda no webhook depois de confirmar). Pix de R$ 1,00 gravou taxa 0,01 / líquido 0,99. Se não achar, guarda a resposta crua em `eventos_saude` (diagnóstico). Cartão MP também gravou taxa (0,03 em R$ 1,00). PagBank: NÃO validado (nem tem leitura de taxa ainda).
- [x] 6. **Alertas de falha** (feito 2026-10-04, local, sem push): falhas de cobrança (`pagamento/criar`), de confirmar pedido nos webhooks MP/PagBank e do polling do iFood vão pra tabela `eventos_saude` via `registrarFalha` (`src/lib/saude/registrar.ts`, nunca lança); tela `/super-admin/saude` mostra últimas 50 falhas e o último polling por loja (PARADO se >3 min). Aviso ativo é opcional: env `ALERTA_WEBHOOK_URL` (POST texto, ex. ntfy.sh/Slack; mesmo tipo+loja só avisa 1x/15 min). SEM a env nada é enviado. Não há alerta se o próprio cron parar (só aparece PARADO na tela). Não exercitado com falha real.

### Fase 2 — iFood em produção (homologação só de Orders + Events, decidido em 04/10)
- [ ] 7. **Preparar a homologação** (EM ANDAMENTO; estado em 2026-10-10: tentativa 4 reprovou só em "Despachado Agendado", correção e etapa "Saiu para entrega" já no `master`; falta a tentativa 5).
  **Como a homologação funciona** (conferido na doc, `developer.ifood.com.br/pt-BR/docs/food/guides/modules/{events,order}/homologation`;
  abrir pelo navegador embutido, `WebFetch` toma 403 e o Cloudflare às vezes barra: nunca contornar): assistente automático em Portal do
  Desenvolvedor > Homologação > Nova homologação, só o DONO do app, 1 tentativa por app a cada 4 h. Só lista o app "App" (PDV, distribuído,
  "Em desenvolvimento"). Passos: app, loja de testes, tipo de evento (escolher **POLLING**; o padrão vem em WEBHOOK), testar conectividade,
  confirmar, cancelar, despachar, concluir. Rodamos com o app de TESTE **Teste (D)** (distribuído, `IFOOD_CLIENT_ID` começa `7ca206…`; o código
  usa o fluxo de código de vínculo, por isso não serve o Teste (C), centralizado). O app "App" só ganha credenciais DEPOIS de homologado:
  NÃO trocar credenciais na Vercel antes disso.
  **Tentativa 2 (05/10, ~09h25–09h35 Brasília): 49/60 (81%), reprovada SÓ no cenário "Pedido Cancelado" (0/10)**; heartbeat 10/10,
  confirmado 10/10, despacho imediato e agendado 10/10, eventos 9/10 (parcial, aprovado). Causa (CONFIRMADA pelo dono): o cancelamento do
  pedido 1445 foi feito pelo Portal do Parceiro, não pelo nosso app (o CAR veio com `CLIENT_ID ifood:partner_app_integration` e motivo
  "teste"); a auditoria não viu nenhum `requestCancellation` do nosso app. **Na próxima tentativa, cancelar o pedido PELO NOSSO PAINEL**
  (Gestão > Pedidos da `loja-teste` > Cancelar, escolhendo o motivo da lista), nunca pelo portal. `requestCancellation` ainda nunca foi
  exercitado contra o iFood real. Pedido iFood concluído ficou com `entrega_status` nulo (cosmético). Próxima tentativa: após 4 h do envio.
  **Tentativa 4 (10/10 ~09h50–10h, Brasília): REJECTED, 59/60 menos 1 cenário.** Cancelamento agora PASSOU 10/10 (cancelado pelo painel: CAR com o
  `CLIENT_ID` do nosso app, motivo da lista; botão Cancelar validado contra o iFood real). Heartbeat 10/10, eventos 9/10 (parcial, aprovado),
  confirmado 10/10, despachado imediato 10/10. **Falhou só "Pedido Despachado Agendado" (0/10): "despachado antes da janela de entrega".**
  O pedido agendado (`orderTiming: SCHEDULED`, `schedule.deliveryDateTimeStart` ~5 h depois da criação) recebeu RTP+DSP na hora. Correção feita
  em `despacharSeEntregaPropria` (`acoes.ts`): pedido SCHEDULED só despacha a partir de `deliveryDateTimeStart`; antes disso o painel mostra
  "Pedido agendado: só pode sair a partir de HH:mm" (HTTP 409, nada muda). NÃO validado contra o iFood: no teste a janela fica horas à frente;
  se o assistente exigir despachar DENTRO da janela, será preciso esperar até o início dela (conferir `schedule` do PLC em `ifood_eventos`).
  **Tentativa 5 (10/10 ~16h): REJECTED, 59/60.** Todos os cenários de pedido 10/10 (cancelado, despacho imediato e AGENDADO passaram); só "Eventos no Firefly Audit" 9/10 (parcial), e o iFood parece exigir nota cheia. O relatório não diz qual evento perdeu o ponto (`Downloads/report (1).pdf`). Hipótese: ACK lento; o commit `af472f7` (ACK único em lote) só foi publicado em 17/10.
  **Tentativa 6 (17/10 ~15h): REJECTED, 59/60 de novo, de novo SÓ Eventos 9/10 (`Downloads/report (2).pdf`)** mesmo com o ACK em lote: a hipótese de ACK lento NÃO se confirmou. Conferido no banco: polling a cada 30,0 s (52 ciclos, 100% HTTP 200, máx 30,3 s), todos os eventos do pedido processados em <2,1 s, nenhum sem processar, nenhum com erro, sem id duplicado. O relatório não diz qual evento perdeu o ponto; a doc do portal (Cloudflare) não abre no navegador embutido. Próximo: pedir ao dono o texto dos critérios de Events na página de homologação ou abrir ticket no iFood perguntando qual evento. Detalhes da tentativa: deploy com `af472f7`; cancelou o 4679 pelo painel (CAR com origem RESTAURANT), despachou o 4964 pelo painel (RTP/DSP/CON, tudo processado em <1 s), etapa 5 validada com captura do Modo Balcão. Se vier Events 9/10 de novo, cruzar `recebido_em`/`processado_em` de `ifood_eventos` por pedido. Agendado `9726b03a` (janela 20h05 Brasília) ficou sem mexer.
  **Retomada em 15/12 (diagnóstico, sem chamado no iFood por decisão do dono):** polling saudável e `loja-teste` conectada. Nas tentativas 5 e 6 os
  eventos CFM e DDCR (criados logo após o auto-confirmar) só foram recebidos 27–29 s depois de criados (ciclo de 30 s), perto dos 30 s somando o ACK:
  **hipótese** pro ponto perdido em Events, não confirmada. O polling extra ~3 s após ação nossa (`fececed`) está publicado, mas foi commitado às
  15h27 de 17/10, DEPOIS da tentativa 6: **nunca foi exercitado** (nenhum evento desde então). Próximo: dono gera 1 pedido de teste no portal (o
  navegador embutido cai na verificação anti-robô; pedido inserido no banco não serve), medir `recebido_em` − `evento_json->>'createdAt'`; se
  CFM/DDCR vierem em poucos segundos, fazer a tentativa 7; se não, corrigir antes.
  **Tentativa 7 (17/12 ~16h10): 6 sucessos, 0 falhas, 100% no assistente.** Antes de abrir, um pedido de teste confirmou o polling extra (CFM/DDCR
  recebidos em 3–6 s, antes 27–29 s). Cancelado 6766 e despachado 5696 pelo painel. Para a etapa 5, o detalhe de pedido de integração finalizado passou a
  dizer "Concluído" (`cb9a02b`). Falta a análise final dos especialistas do iFood e a liberação das credenciais de produção (item 8).
  Antes de começar: conferir polling (`net._http_response`), deploy do `master` e que a `loja-teste` está `conectada`.
  **Etapa "Saiu para entrega" para pedido iFood com entrega da loja (feita 10/10, no `master`):** Pronto (`readyToPickup`) → "Saiu para entrega"
  (`a_caminho`: dispatch no iFood, respeita a janela de agendado; rota `pedido-status` com `novoStatus: a_caminho|entregue`) → "Entregue".
  Aparece só se `origem_dados.entregue_por = MERCHANT` (campo novo, só em pedidos novos; vem de `delivery.deliveredBy`). Migration
  `2026-10-10_entrega_ifood_propria.sql` (RPC `atualizar_entrega_pedido` aceita iFood; constraint `pedidos_entrega_conforme` aceita
  `entrega_status` em origem iFood). Testado no banco em transação revertida; NÃO exercitado contra o iFood real (1ª vez será na homologação).
  **Tentativa 3 (06/10, EM ANDAMENTO, parada na etapa 3 Cancelar):** pedidos 3843, 9518, 4412, 5853 na `loja-teste` (confirmados pelo app, em
  preparo); o assistente indicou o 6497 na etapa 3 da rodada anterior de 06/10 (outra sessão). Pendente: cancelar o pedido indicado PELO PAINEL
  da `loja-teste` (`/l/loja-teste/gestao/pedidos`; o dono tentou no Erivan, que está desconectado de propósito, e a trava do merchant
  recusou). Se o login do dono não for admin da `loja-teste`, conferir `loja_admins`. NUNCA gravar cancelamento direto no banco (não chega
  ao iFood e seria prova falsa).
  **Tentativa 1 (04/10, cancelada em 05/10):** o "Testar conexão" falhou com "Origem do heartbeat vazia ou inválida. Esperado: POLLING.
  Recebido: POLLING." A causa provável é nossa: o cron `ifood-poll` estava dando **401** desde 01/10 (19h27 Brasília) porque o `CRON_SECRET`
  não existia na Vercel (presença por polling = polling a cada 30 s ativo; sem ele o iFood não vê a loja). Corrigido em 05/10 às 05h33
  (Brasília): Vault `cron_secret_ifood` regenerado pelo dono + `CRON_SECRET` criado na Vercel; polling voltou (200 seguidos). Ainda NÃO
  re-testado no assistente: precisa esperar a janela de 4 h e criar nova homologação (me avisar antes, conferir polling e deploy).
  **Critérios do Order/Events x código:** polling 30 s, `x-polling-merchants`, ACK de TODOS os eventos logo após gravá-los em
  `ifood_eventos` (reprocessa os que falharam, até 8 h, 20 por ciclo, em `eventos.ts`), confirmação em até 8 min (auto-confirmar), dedup,
  sincronização de status, handshake, bandeira/troco/observações: ok. Novos em 05/10: "Pronto" = `readyToPickup`; entrega própria
  (DELIVERY + `deliveredBy: MERCHANT`) também `dispatch` DEPOIS, ao concluir (`despacharSeEntregaPropria` em `acoes.ts`); cancelar pedido
  iFood mostra os motivos de `cancellationReasons` (`/api/integracoes/ifood/cancelamento-motivos`, código revalidado no servidor); pedido
  iFood novo guarda cupom + quem paga (`origem_dados.cupom`), código de coleta (`delivery.pickupCode`), CPF/CNPJ (`customer.documentNumber`),
  mostrados no detalhe e na comanda (campos conforme a doc, NÃO conferidos com pedido real; pedidos antigos não têm). Fallback do
  `merchantId` à mão feito (`autorizar` devolve `informarMerchant` se a API Merchant der 401/403/404). `startPreparation` existe e não é
  chamado (não sabemos se o assistente exige). A página do portal escreve PUT em readyToPickup/dispatch e usamos POST (acreditamos ser erro
  da página). NADA disso foi exercitado contra o iFood real: o assistente é o primeiro teste. Reprovou? Ver relatório, corrigir, esperar 4 h.
  Roteiro de ensaio manual (desatualizado em parte): `docs/roteiro-pedido-teste-ifood.md`; evidências: `docs/evidencias-homologacao-ifood.md`.
  **Regras práticas:** o Claude Code NÃO consegue escrever no Vault (classificador bloqueia; o dono roda o SQL no painel). Mostrar horários
  sempre em Brasília (UTC−3). Se o dono mandar texto colado de "critérios", conferir se é do portal mesmo (um veio de IA e misturava o módulo
  Shipping/Logística; o do Catalog e o do Order eram genuínos).
- [ ] 8. **Virar a chave pra produção** (só DEPOIS da aprovação: o app "App" não tem credenciais até lá; PRECISA DO DONO: credenciais novas; nunca no chat): colocar `IFOOD_CLIENT_ID/SECRET`
  novos e `IFOOD_MODULOS_ATIVOS=orders,events,widget` na Vercel e no `.env.local`, reconectar as lojas, acompanhar o 1º pedido real.
- [ ] 9. **2ª rodada: Catálogo e Merchant** (depois da aprovação): cumprir os critérios de cada módulo, homologar, acrescentar
  `catalog`/`merchant` em `IFOOD_MODULOS_ATIVOS` e religar importação de cardápio e aberto/fechado.
  **DECISÃO PENDENTE DO DONO (Catalog):** a homologação do Catalog é por TICKET + vídeos de cada cenário (resposta em até 5 dias úteis) e
  testa a aplicação completa; exige criar categoria/item (`POST /categories`, `PUT /items`), preço e status em lote, `contextModifiers`,
  agendamento de disponibilidade, retry com backoff e sincronia em até 2 s, ou seja, um editor que ESCREVE no iFood (hoje só lemos o cardápio
  e pausamos item). Sugestão do Claude: NÃO usar o Catalog em produção por ora (cardápio cadastrado no Trailler; importação só na
  `loja-teste`), voltando ao tema só se um lojista pedir. Custo: perde a importação automática e o pausar item pelo painel.

### Fase 3 — Entrega parceira com rastreio (pesquisa e ranking na seção "Entrega")
- [ ] 10. **Escolher o provedor e abrir a conta** (PRECISA DO DONO): sugestão Uber Direct (cartão por corrida, sem saldo, link de
  rastreio). O dono cadastra em direct.uber.com e cota 2-3 rotas do Vila Mackenzie; me passa só os preços (chaves NUNCA no chat).
- [ ] 11. **Camada de provedor de entrega + integração no sandbox** (AUTÔNOMO assim que houver credenciais de teste na Vercel): cotar,
  chamar, cancelar e receber status por webhook, com credenciais por loja, seguindo o padrão do iFood/gateway.
- [ ] 12. **Rastreio** (AUTÔNOMO): mostrar o `tracking_url` e os status do provedor no painel e na tela do cliente.
- [x] 13. **Acabamento da entrega** (FEITO e publicado 2026-10-17, NÃO testado com dado real: formulário de entrega oferece até 5 endereços salvos; Relatórios mostra a taxa de entrega dentro do faturamento e no CSV (Receita não mudou); push "saiu para entrega" via `/api/pedidos/avisar-entrega`, só pra quem ativou notificações, iFood não avisa). Original: (AUTÔNOMO, pode ir antes do 10): endereços salvos preenchendo o formulário, taxa de entrega
  separada em Relatórios/Receita, aviso ao cliente quando "saiu para entrega".
- [ ] 14. **Teste real da entrega** (PRECISA DO DONO: um lojista que ligue a entrega e um pedido de verdade): é o único jeito de
  validar entrega + pagamento juntos (a `loja-teste` não tem gateway).

### Fase 4 — Monetização do TeiFood
- [ ] 15. **Definir planos, preços e a promessa "sem percentual sobre pedidos"** (PRECISA DO DONO): os preços de `planos.ts` são
  ilustrativos. Só divulgar depois disto.
- [ ] 16. **Cobrança recorrente + criar conta e loja automaticamente** (AUTÔNOMO depois do 15; gateway de assinatura a definir):
  checkout → webhook → `criar_loja` + conta do lojista + e-mail de boas-vindas, e onboarding guiado (endereço, horário, cardápio,
  gateway).
- [ ] 17. **Divulgação**: landing em `/` (só depois dos QR codes físicos antigos trocados), revisão de textos e termos de uso.

### Fase 5 — Crescimento (ordem sugerida, rever a cada fase)
- [ ] 18. **WhatsApp automático** ("pedido pronto" e Marketing real): provedor ainda não escolhido (PRECISA DO DONO); NÃO supor.
- [ ] 19. **Pedido sem cadastro** (guest) e **cupom de fidelidade** (regra já anotada em memória: 5 pedidos/30 dias = R$ 25).
- [ ] 20. **Outras integrações**: 99Food (exige NDA, CNPJ e qualificação; ver `docs/plano-integracao-99food.md`) e Keeta, só depois
  do iFood estar estável em produção.
  **Estado em 17/12/2026 (99Food):** qualificação aprovada; integração publicada, ainda NÃO exercitada contra a API real nem homologada. Webhook assinado
  `/api/webhooks/99food`, código em `src/lib/99food`, ações em `/api/integracoes/99food/*`, migration `2026-12-17_99food.sql` (tabela `food99_eventos` + RPCs só
  service_role). Envs `FOOD99_APP_ID`/`FOOD99_APP_SECRET`; conexão visível só nas lojas de `FOOD99_LOJAS` (padrão `loja-teste`). Pedido da 99 não dá baixa de estoque.
  A documentação deles é confidencial e este repositório é público: não commitar texto, amostras ou critérios de lá. O parágrafo de 10/10 abaixo é histórico.
  **Estado em 2026-10-10:** *99Food:* qualificação ENVIADA pelo dono no portal (empresa Depox, CNPJ 69.285.669/0001-73), "Em análise"
  (até 3 dias úteis, ~15/10); depois: criar app `BR_T_Trailler` + loja de teste e o dono me manda o YAML (nunca segredo no chat).
  *Keeta:* docs oficiais em `api-docs.mykeeta.com` (cadastro de desenvolvedor, resposta em até 5 dias úteis → NDA → conta + loja de
  teste → escopos Basic/Order/Product/Store → SIT → registro da marca → UAT). OAuth 2.0 e pedidos por WEBHOOK (sem polling).
  99Food e Keeta concluíram em 03/11/2025 a integração ao padrão **Open Delivery** (Abrasel): conferir no YAML se o formato é o
  mesmo e, se for, fazer UM conector para as duas. Keeta ainda só em Santos/São Vicente (SP). **Dono: pedir o cadastro de
  desenvolvedor da Keeta** (ainda não feito). Tela Integrações já tem os cartões "99Food" e "Keeta" como "Em preparação"; migration
  `2026-10-10_pedidos_origem_99food.sql` escrita e NÃO aplicada (aceita `99food`/`keeta` em `pedidos.origem`).
- [ ] 21. **Fiscal (NFC-e)** com emissor (Focus NFe), seguindo o padrão do DepoX; hoje a tela é só visual.
- [ ] 22. **Itens menores**: `preco_original` em `pedido_itens` (coluna gravada e "desconto dado" em Relatórios desde 17/10; falta só na Receita), Dashboard/Receita separando faturamento do
  iFood (decisão do dono), pizza do iFood (só com um lojista de pizzaria), mapa ao vivo do entregador próprio (ex.: Foody).

**Ao concluir um item:** marcar `[x]`, anotar data e resultado em uma linha, atualizar a seção correspondente deste arquivo e o
snapshot `schema-ifood-condominio.sql` se houve migration. Reavaliar a ordem se algo mudar (ex.: iFood aprovar antes do esperado).

## Pendências (atualizado em 2026-10-04)

Redesign Lovable (projeto "Restaurant Hub", id `53cc8ce0-dd49-4420-9e26-6ef29d36fded`;
preview exige login do dono; `send_message` deve dizer "não mostre plano, implemente
direto" senão o agente para esperando aprovação). Portado p/ Next e no `master`: telas do
cliente, landing/login/planos em `/teifood`, admin: Pedidos. Portado na branch
`admin-dashboard-nav` (falta merge): Dashboard + navegação.

1. Portar do Lovable: (Cardápio: edição rápida de nome/preço feita, só falta conferir no navegador) Loja/Config
   (prévia da cor), Clientes, Finanças, Marketing. Só visual; sem tocar em banco/pagamento.
   ("Pagamentos" saiu dessa lista: virou "Financeiro"/saque, ver seção acima —
   não é mais o port do Lovable original.)
2. Assinatura de comerciante (Assinar → plano → pagar → criar conta+loja): falta o dono
   definir planos/preços (`src/lib/marketing/planos.ts`, hoje "A definir"), forma de
   cobrança (assinatura recorrente MP? checar doc atual) e quando criar a loja
   (webhook). Exige tabelas novas + migration.
3. Trocar QR codes físicos do Trailer p/ `/l/trailer-do-erivan`; só então a landing
   pode ocupar `/`. Revisar promessa "sem comissão" antes de divulgar `/teifood`.
4. Testar de ponta a ponta no 1º pedido real: pedido entra em preparo, alerta sonoro,
   previsão pro cliente, impressão Epson 80 mm (driver + Chrome `--kiosk-printing`).
5. (Feito 2026-09-30) Dados da loja: Gestão > Configurações tem telefone, endereço de retirada
   (CEP preenche via ViaCEP), horário semanal e "abertura automática", tudo em `loja_config`
   (migration `2026-09-30_loja_dados_horario.sql`). Regra única `lojaEstaAberta`
   (`src/lib/loja/horario.ts`, fuso pela UF): chave manual ligada E, se automática, dentro do horário.
   Cardápio do cliente mostra endereço e "Abre hoje às…"; o sync de aberto/fechado do iFood usa a
   mesma regra. No servidor, `criar_pedido` recusa pedido com loja fechada
   (`loja_aberta_agora()`, mesma regra em SQL; backup da versão anterior em
   `migrations-aplicadas/_backup_criar_pedido_antes_loja_aberta.sql`). Mapa não existe. Cadastro de produto agora também tem o editor
   de complementos.
6. Testar em produção: PagBank e cartão (MP). Impedir e-mail do MP c/ código Pix.
7. Toggle "leaked password protection" do Supabase Auth (painel; baixa prioridade).
8. WhatsApp "pedido pronto": stand-by (provedor não escolhido; NÃO supor).
9. (Banco FEITO em 2026-10-17: `pedido_itens.preco_original` = preço unitário sem promoção, gravado por `_criar_pedido_core`; testado em transação revertida na `loja-teste` (6,00/6,00 sem promoção, 3,00/6,00 com 50%); pedidos antigos e do iFood ficam nulos; backup em `migrations-aplicadas/_backup__criar_pedido_core_antes_preco_original.sql`. O "desconto dado" já aparece em Relatórios desde 17/10; Receita não mostra.) Antes: `pedido_itens` não guardava o preço original quando há promoção (só o preço
   já com desconto em `preco_no_momento`) — não dá pra calcular "desconto
   total dado" com precisão para pedidos passados. Se quiser esse indicador
   na tela de Receita, precisa de migration pra também gravar `preco_original`
   por item no momento do pedido.
10. Tela Fiscal (`FiscalView.tsx`) tem o mesmo padrão visual da tela fiscal do
    DepoX (`Documentos\app-deposito`, projeto irmão do dono): cards de
    Situação/Ambiente/Certificado, botões "Emitir nota" + "Conta" no topo, e
    modal "Conta" com 4 seções em acordeão (Dados da empresa, Regime
    tributário, Tipo de nota, Certificado Digital A1) — só que com a paleta
    do admin, sem a integração real com Focus NFe que o DepoX tem. Por
    decisão explícita: "Emitir nota" fica sempre desabilitado, e a seção de
    Certificado é só visual (inputs desabilitados) — nada de certificado/
    senha é aceito ainda, porque não existe onde mandar isso com segurança
    sem um emissor fiscal conectado. Regime e Tipo de nota (NF-e/NFC-e/NFS-e)
    já salvam de verdade na tabela `loja_fiscal`, mas sem nenhum efeito além
    de guardar a preferência. Se um dia conectar um emissor de verdade,
    seguir o padrão do DepoX (`src/lib/fiscal/focus.ts`,
    `src/lib/fiscal/sincronizar-empresa.ts`, tabelas `fiscal_config`/
    `fiscal_credenciais`/`notas_fiscais`) como referência.
11. (Resolvido) Achado no pente fino de UI de 2026-09-30: havia um pedido preso em
    `em_preparo` há muito tempo (o card de alerta do dashboard chegou a mostrar
    "231 dias"). Conferido depois no banco: não existe mais nenhum pedido em
    `em_preparo`/`recebido`, então não há o que decidir. A correção de exibição
    do tempo (dias em vez de "Nh Nmin") continua valendo.
12. Pente fino de UI de 2026-09-30 (autônomo, madrugada) revisou as 14 telas de
    gestão, o site TeiFood (landing/entrar/assinar), o `/super-admin` e as
    telas do cliente final. Resumo do que foi corrigido: `loading.tsx` da
    Gestão e o `/super-admin` paravam de usar por engano o `PhoneShell`
    (layout de celular) fora do site do cliente; fonte Manrope + sombra/hover
    nos cards do admin; tempo de espera do pedido preso formatado em dias
    (ver item 11 acima). Nada mais foi encontrado de errado nas outras telas
    revisadas — não precisam de retrabalho por enquanto.
13. (2026-10-04) Homologação do iFood só de Orders + Events: ver "Resposta do iFood" em "Integração iFood". Falta o dono mandar a
    lista de critérios do portal; depois comparar com o código, rodar o roteiro de pedido de teste e reunir prints. Antes de usar as
    credenciais de produção: `IFOOD_MODULOS_ATIVOS=orders,events,widget` na Vercel.
14. (2026-10-04) Escolher o provedor da entrega parceira (ver "Entrega") e testar a entrega com pagamento real quando um lojista a ligar.

- Revisão logada (2026-09-30) de Configurações, Relatórios, Clientes, Marketing, Promoções e cadastro de
  produto no trailer da loja `trailer-do-erivan`: sem erro de console. Ajustes: confirmação antes de excluir promoção/campanha/
  cliente (`confirmar-exclusao.tsx`), WhatsApp e telefone formatado em Clientes, aviso de que Marketing
  ainda NÃO envia nada (status só organiza). Promoção já pode ser editada. E-mails da lista de Clientes
  vêm da RPC `clientes_emails` (1 consulta, só admin da loja), não mais 1 chamada ao Auth por cliente.

- **Clientes de integrações (2026-09-30):** Gestão > Clientes junta site + integrações + cadastro manual, com
  filtro por origem. Pedido de fora não tem `cliente_id`; o cliente é reconhecido por
  `origem_dados->>'cliente_externo_id'` (iFood: `customer.id`, gravado pelo `pedido-mapper`; pedidos antigos
  preenchidos por migration) ou, sem ele, pelo nome. Telefone NÃO serve (iFood manda 0800 virtual com código
  do pedido; sem botão de WhatsApp pra esses). RPC `clientes_externos(loja_id)` (security invoker, só pedidos
  pagos, sem cancelado). **Integração nova (99Food…):** gravar `origem` + `cliente_externo_id` no pedido,
  acrescentar o valor no check `pedidos_origem_check` e o nome em `src/lib/integracoes/origens.ts`; a tela e a
  RPC não mudam. Fora do escopo ainda: Dashboard/Marketing/Relatórios contam só cliente do site (`clientes_loja`).

## Entrega (própria pronta; parceira em decisão; atualizado 2026-10-04) — plano e achados em `docs/plano-entrega.md`

Taxa por distância (km, linha reta) entre o endereço da loja e o do cliente; entrega própria pronta, parceira ainda sem provedor;
pagamento só online. Cada loja liga a sua (`loja_config.entrega_ativa`, padrão false; a loja `trailer-do-erivan` segue só retirada).
Feito: migration base (`loja_config` com faixas/raio/mínimo/coords, `pedidos.tipo_entrega`/`endereco_entrega`/
`taxa_entrega`/`entrega_status`, `enderecos_cliente`), geocodificação por RUA via OpenStreetMap (o CEP da BrasilAPI
é o centro da cidade em vários lugares — não usar como ponto principal), `/api/entrega/cotar`, painel Entrega em
Configurações. Princípio: taxa SEMPRE calculada no servidor; pedido de entrega entrará por RPC só service_role
(`criar_pedido_entrega`), `criar_pedido` segue só retirada. A `loja-teste` está com entrega ligada (Goiânia, dado de teste).
Fase 2 feita (cliente escolhe Retirar/Entrega no resumo, taxa pelo servidor, `criar_pedido_entrega` só service_role,
`_criar_pedido_core` compartilhado). Fase 3 feita (painel, comanda e acompanhamento do cliente com endereço/taxa e "Saiu para entrega"/"Entregue").
Publicado em produção (2026-09-30). **Nenhuma loja real tem entrega ligada; a entrega NÃO foi testada com pagamento real**
(a `loja-teste` não tem gateway). `vw_pedidos_admin` lista colunas à mão: coluna nova em `pedidos` precisa ser acrescentada na view.
RPC só-service_role: revogar de `anon` E `authenticated` (o `revoke from public` não basta no Supabase).

**Entrega parceira — pesquisa de 2026-10-04 (NADA integrado; o `Loggi` do painel é só um rótulo "em breve", o dono clicou sem querer):**
o dono NÃO gosta de carteira pré-paga (Lalamove e Box Delivery são pré-pagos) e quer poder RASTREAR as entregas. Ranking atual:
1) **Uber Direct** — autocadastro em direct.uber.com, cartão de crédito por corrida (sem saldo), API REST (OAuth, sandbox) com
cotação (vale 15 min) → criar entrega → `tracking_url` + webhooks; preço no Brasil não é público (só cotando com conta; dado de 2023,
confirmar); cada lojista com a própria conta. 2) **iFood Entrega Fácil** — só pra loja com iFood conectado (API é sempre em nome do
merchantId); exige incluir o módulo Shipping na homologação; frete cobrado do lojista; páginas técnicas do iFood bloqueiam leitor
automático (Cloudflare), rastreio por API a confirmar. 3) Lalamove (API v3 com sandbox, localização do motorista, mas carteira
pré-paga) e Box Delivery (API pública, token por loja emitido pela Box, pré-pago por Pix + mensalidade; Rappi comprou em 2023).
4) Loggi — API documentada é de encomendas (peso/dimensões, prazo em dias); Loggi Expresso (motoboy local) é pelo app e não há API
pública conhecida pra ele: só vale se as vendas deles confirmarem. **Borzo (ex-Click Entregas) saiu do Brasil em set/2025** (site
global só lista Índia e Indonésia; encerramento não confirmado na fonte original). Foody Delivery e Machine são SOFTWARE de gestão
de frota (não fornecem motoboy): Foody serve pra rastrear motoboy PRÓPRIO (a partir de R$ 129,46/mês). Plano: camada de "provedor de
entrega" (`src/lib/entrega/parceiros/`: cotar, chamar, cancelar, status) e cada lojista com credenciais próprias. **Decisão pendente do
dono:** provedor (sugestão: Uber Direct; dono cadastra e cota 2-3 rotas do Vila Mackenzie). Rastreio hoje = só o andamento
(pronto/saiu/entregue); mapa ao vivo ainda não existe.
Acabamento feito em 2026-10-17 (publicado, nada testado com pedido real): endereços salvos no formulário; taxa de entrega visível em
Relatórios (Receita não); aviso por push "Seu pedido saiu para entrega!" (`/api/pedidos/avisar-entrega`, chamado por
`avancarEntregaSupabase` DEPOIS de gravar `a_caminho`; só vai pra cliente do site que ativou as notificações do cardápio
(`perfis.notificacoes_cardapio` + `push_subscriptions`); pedido do iFood não avisa). Sobra: provedor de entregador parceiro (item 10).

**Rastreio ao vivo da entrega própria (2026-12-15):** em "Em entrega" o painel tem "Mandar pro entregador" (link assinado `/entregar/<token>`, sem login,
GPS do navegador; só funciona com a página aberta e a tela ligada) e "Avisar cliente" (WhatsApp). O cliente vê mapa (Leaflet + tiles do OSM) e minutos
estimados (linha reta, `src/lib/entrega/rastreio.ts`) na tela do pedido. `entrega_rastreio` guarda só a última posição, escrita pela RPC só-service_role
`registrar_posicao_entrega`, e o trigger `pedidos_apagar_rastreio` apaga ao sair de `a_caminho`. Push só do pedido: `push_subscriptions.avisos_pedido`.
Publicado em 15/12 (`43bee5e`, junto com a correção do push de promoções, que passou a ler as inscrições dos clientes no servidor).
Testado na `loja-teste` com GPS simulado; NÃO testado com celular real na rua nem push num aparelho real. Desenho em `docs/superpowers/specs/2026-12-15-rastreio-entrega-design.md`.

## Assistente de IA do lojista (2026-12-15, publicado em 16/12)

Chat (texto + áudio) na Gestão que executa ações na loja da tela. Desenho em `docs/superpowers/specs/2026-12-15-assistente-lojista-design.md`.
Código: `src/lib/assistente/*`, `/api/assistente` (+ `/confirmar`, `/transcrever`), `src/components/admin/assistente/Assistente.tsx`.
- Na hora: pausar/reativar produto, abrir a loja, tempo de preparo, campanha em rascunho. Fechar a loja pede "Confirmar" (no painel também). Com cartão "Confirmar" (token HMAC, 10 min, uso único): produto
  novo/editar/preço, promoção, horário, entrega. Fora: pagamentos, pedidos, fiscal, apagar, enviar campanha.
- A loja vem do servidor (slug + `is_admin_da_loja`) e todo id do modelo é conferido contra ela: a RLS não basta (super admin, admin de 2 lojas). Manter isso em ferramenta nova.
- Só OpenAI (decisão do dono em 16/12): Responses API + transcrição. Ligado pra TODAS as lojas (decisão do dono em 16/12); só some sem `OPENAI_API_KEY`. Opcionais:
  `ASSISTENTE_MODELO` (padrão `gpt-6.2-sol`), `ASSISTENTE_MODELO_AUDIO` (padrão `gpt-transcribe`), `ASSISTENTE_LIMITE_DIA` (150 por loja/24 h). Uso em `agente_uso`.
- Verificado na `loja-teste` (rotas, banco e tela no celular) com modelo e transcrição SIMULADOS. Publicado em 16/12 (`a7875ae`);
  falta confirmar a 1ª mensagem real (texto e áudio) com a OpenAI. Atenção: na loja de produção ele muda o cardápio de verdade; testar na `loja-teste`.

## Estoque por produto (Fase 2, 2026-12-17) — publicado em 17/12 (migration aplicada no mesmo dia)

Telas: Cardápio > Editar > aba Estoque e Gestão > Estoque (Reposição, Saldo, Movimentações). `migrations-aplicadas/2026-12-17_estoque.sql` (+ `_rollback_…`).
- Checkout: `_criar_pedido_core` trava os saldos do carrinho em ordem de `produto_id`; trigger em `pedido_itens` reserva por 20 min.
- `confirmar_pagamento_pedido` confere o saldo. Sem unidade: o pedido FICA em `aguardando_pagamento` com `pedidos.estoque_pendente_em`
  (fora da fila e de `transacoes`) até o lojista liberar ou cancelar. Venda do site não deixa saldo negativo; iFood pode.
- Cancelar um pendente marca `pedidos.estorno_pendente_em`; o estorno é manual e só vira "feito" quando o lojista confirma (`estoque_confirmar_estorno`).
- Taxa do MP: `registrar_taxa_gateway` (service_role) guarda em `gateway_taxas`, uma vez por pedido, antes ou depois de existir a transação.
  Sem taxa, `transacoes.taxa_pendente = true`; Receita > "Buscar taxas" (`/api/pagamento/conciliar-taxa`) completa depois.
- iFood baixa só se `items[].id` = `produtos.ifood_item_id` (NÃO confirmado com pedido real); sem vínculo vira linha em `estoque_sem_vinculo`.
- Regressão: `supabase/tests/estoque/` (Postgres 17 descartável, 131 casos, ver README) e `src/lib/pagamento/taxa.test.ts`.
- Nunca testado com pagamento de verdade (MP/PagBank); os webhooks foram testados com assinatura simulada.

## Visão do turno e "Antes do pico" (Fase 3, 2026-12-17) — publicada em 17/12 (migration aplicada no mesmo dia)

Topo do Início: Pedidos em atenção (`?foco=atencao`), Prontos sem coleta (`?filtro=coleta`, só entregas; `aguardandoColeta` em `quadro.ts`) e
Itens em risco. Estimativa pura e documentada em `src/lib/estoque/pico.ts` (mesma faixa e dia da semana, 8 semanas, quartis, mínimo de 4 turnos).
- Contagem rápida usa a RPC `estoque_contar` (`migrations-aplicadas/2026-12-18_estoque_contagem.sql`, aplicada em 17/12): recusa gravar se o saldo
  ou a última movimentação mudou. Não trocar por `estoque_movimentar('ajuste')`, que apagaria uma venda feita durante a contagem.
- Sem a migration o painel abre e mostra "contagem indisponível".

## Expedição, retirada e rastreio (Fase 5, 2026-12-17) — publicado em 17/12 (migration aplicada no mesmo dia)

Filtro "Expedição" em Gestão > Pedidos (`?filtro=expedicao`; busca, canal e pedido aberto ficam na URL). Regras puras em `src/lib/pedidos/expedicao.ts`.
- Pedido pronto só vai pra Em entrega com a saída registrada pela loja (`entrega_status = a_caminho`) ou confirmada pelo canal (`pedidos.saiu_em`, evento DSP do iFood). Ter entregador definido não move.
- `migrations-aplicadas/2026-12-19_expedicao.sql` (aplicada; rollback ao lado): `pronto_em`/`saiu_em`/`concluido_em` por trigger, `pedido_definir_responsavel`
  (nome em `pedidos.entrega_dados`, que o cliente lê: nunca guardar telefone ali), `ifood_registrar_saida` (service_role) e trava de linha nas RPCs de status/entrega (pedido encerrado não muda mais).
- Teste: `supabase/tests/expedicao/rodar.mjs` (Postgres 17 descartável, 39 casos).

## Promoções com margem (Fase 6, 2026-12-17) — publicado em 17/12 (migration aplicada no mesmo dia)

Gestão > Promoções ganhou as abas "Simular oferta" e "Resultados" (`?aba=`). Cálculo em centavos em `src/lib/promocoes/contribuicao.ts`.
- Preço com desconto SEMPRE por `precoComDesconto` (`src/lib/promocoes/preco.ts`): igual ao `round()` do checkout; a conta em float divergia 1 centavo.
- O sistema só tem desconto percentual (2 casas): preço-alvo e desconto em R$ viram percentual. Custo ausente nunca vira zero.
- `migrations-aplicadas/2026-12-20_promocoes_margem.sql` (aplicada; rollback ao lado): `produto_custos`, `promocao_rascunhos`, `pedido_item_promocoes`
  (promoção + custo na hora da venda, por gatilho em `pedido_itens`; o checkout não muda) e RPCs `promocao_resultados` / `promocao_comparativo`.
- Teste: `supabase/tests/promocoes/rodar.mjs` (Postgres 17 descartável, 37 casos, rodar com `node --experimental-strip-types`).

## Frete e margem por região (Fase 7, 2026-12-17) — publicado em 17/12 (migration aplicada no mesmo dia)

Configurações > Entrega > "Frete e margem por região" (`/gestao/loja/frete`): resultado por faixa, simulador de frete/mínimo e publicação com revisão.
Cálculo puro em `src/lib/entrega/margem.ts`. Custo real da entrega é digitado no detalhe do pedido; custo de referência por faixa conta como estimado.
- Pedido mínimo por faixa = `pedido_minimo` dentro do item de `loja_config.faixas_entrega` (ausente = mínimo geral). Quem regrava faixas tem que preservá-lo.
- `migrations-aplicadas/2026-12-21_frete_margem.sql` (rollback ao lado): `criar_pedido_entrega` recusa taxa diferente da regra vigente (`entrega_regra_mudou`; a rota
  devolve 409 e o checkout pede confirmação do novo total); faixa e custo dos itens são gravados na venda; `entrega_publicar_faixa` recusa edição simultânea.

## Área de entrega: pincel 3D no mapa (31/12/2026) — publicado e migration aplicada em 31/12

Reescrita do editor abaixo (era clique-a-clique de polígono): agora PINTA com pincel numa grade,
mapa 3D (prédios extrudados, cores TeiFood), igual o editor do Portal do Parceiro do iFood — pedido do
dono, parte 1 de um prompt maior com 4 lotes (mapa, papel Operador, Fila de Pedidos em tela cheia,
comanda — os outros 3 ainda não feitos). `MapaZonasPintura.tsx` usa MapLibre GL + tiles vetoriais do
OpenFreeMap (`tiles.openfreemap.org`, grátis), estilo próprio (`estiloTeiFood()`: fundo creme, prédios
extrudados em areia/sombra, água/parque discretos, rótulo de bairro). Abre em 3D (pitch 55°, botão
2D/3D); degrada pra 2D sozinho sem WebGL ou `hardwareConcurrency <= 2`.
**Troca de formato:** `zonas_entrega` passou de `pontos` (polígono) pra `celulas` (grade ancorada na
loja, célula de 120 m, chave `"linha,coluna"`) — nenhuma zona real de produção usava o formato antigo
ainda. `src/lib/entrega/zonas.ts` reescrito (`celulaDoPonto`/`chaveCelula`/`limitesCelula`/
`zonaDoPonto`); migration `2027-01-36_zonas_entrega_grade.sql` (+ rollback) troca `_ponto_em_poligono`/
`_entrega_zona` pela versão em grade; `criar_pedido_entrega` mantém o mesmo `entrega_regra_mudou`.
**Bug achado no teste real:** `loja_config.loja_lat/loja_lng` são `double precision`, a função nova
esperava `numeric` — corrigido com `::numeric` na chamada (já corrigido na migration aplicada).
Editor: modos Pintar/Apagar/Mover, 3 tamanhos de pincel, "Pintar raio" (2/3,5/5 km), "Limpar tudo",
Desfazer (1 nível), chips de zona coloridos, tooltip (nome · taxa · tempo) ao passar sobre célula
pintada. A seção "Áreas no mapa" agora sempre aparece (mesmo com entrega desligada), com aviso, em vez
de sumir. **Bug de infraestrutura corrigido:** o maplibre-gl calcula sozinho a URL do seu worker a
partir de `import.meta.url`, mas esse arquivo fica em `node_modules` e o Next não o serve (mapa ficava
só com o fundo creme, sem rua/prédio nenhum): corrigido com `maplibregl.setWorkerUrl(...)` apontando
pra uma cópia estática em `public/vendor/maplibre-gl-worker.mjs`, mantida pelo postinstall
`scripts/copiar-maplibre-worker.mjs`.
Testado em 31/12 (1ª versão): no banco (`loja-teste`, transação revertida) pedido dentro da zona grava
`zona_nome` e taxa certa, taxa errada dá `entrega_regra_mudou`, fora de toda zona cai na faixa por
distância de sempre. No navegador (Playwright contra `node scripts/demo.mjs`): mapa 3D renderizou
prédios/ruas/bairro reais, tooltip apareceu, desktop e celular (390px) ok. `tsc`/`eslint`/`vitest`
limpos.

**Correção (31/12, mesmo dia, o dono reprovou o visual e pediu refeito igual ao Google Maps):** o
editor embutido num card pequeno do formulário, bege lavado e com chips espalhados virou um EDITOR EM
TELA CHEIA (`src/components/mapa/EditorAreasEntrega.tsx`), aberto por um botão "Editar/Pintar áreas no
mapa" em Ajustes > Entrega (que agora só mostra um resumo das zonas); fecha com X/Esc/Descartar sem
salvar, ou "Salvar áreas" que devolve a lista pro painel (ainda dentro do "Salvar entrega" de sempre).
Interface flutuante como no Google Maps: busca "Buscar bairro ou endereço" topo-esquerda, pílula
Pintar/Apagar/Mover topo-centro, card branco "Suas zonas" (nome/taxa, tamanho do pincel, "Mais opções"
com pintar raio/desfazer/limpar) à esquerda (vira folha inferior no celular), zoom flutuante
inferior-direita, Descartar/Salvar pílula inferior-centro. Abre com flyTo suave até o zoom de bairro,
pin "Sua loja" no centro.
**Visual simplificado a pedido do dono (sem prédio 3D):** depois de ver o resultado, o dono pediu
"mais funcional, tipo o iFood", sem prédio nenhum — removido o `fill-extrusion` (ficou um contorno
simples de quarteirão) e todo o 3D/inclinação/rotação (sem pitch, sem bearing, sem botão 2D/3D, sem
bússola): o mapa é plano, de cima, só ruas/avenidas/parque/água, igual ao pedido. `MapaZonasPintura.tsx`
virou um componente "burro" (só mapa + grade + tooltip) comandado por `ref` (`irPara`/`zoomIn`/
`zoomOut`) pelo editor em tela cheia.
**Célula menor:** 120 m → 110 m (pedido "célula menor, pintura mais legível"); sem migração de dado —
nenhuma loja tinha zona pintada ainda (conferido no banco antes de mudar), só trocou a constante em
`zonas.ts` e a função `_celula_do_ponto` (migration `2027-01-37_celula_110m.sql` + rollback).
**Bug real achado e corrigido nesta correção:** a pintura não gravava nenhuma célula no editor novo
(ficava sempre "0 células"). Causa: `MapaZonasPintura` monta seus listeners do mapa (mousedown/
mousemove) uma única vez (`useEffect` com `[]`), e esse efeito fechava sobre a função `onPintar` da
1ª renderização — nessa 1ª renderização ainda não existia nenhuma zona (`zonaAtivaIdx` era `null`), e
a função antiga "presa" no closure sempre caía no `if (idx == null) return`, mesmo depois de criar e
selecionar uma zona. Corrigido com uma `ref` (`onPintarRef`) atualizada a cada render, chamada em vez
da função fechada — mesmo padrão que o `estado` ref já usava pra zonas/modo/pincel.
Testado de novo (31/12): Playwright contra `node scripts/demo.mjs` confirmou a pintura gravando células
de verdade ("1 área · 9 células" depois de um arraste), tooltip escuro aparecendo, mapa plano sem
prédio, tela cheia desktop e celular (390px, sem sobreposição entre o card de zonas e os botões de
zoom). `tsc`/`eslint` (0 erros)/`vitest` (730 testes) limpos. **NÃO testado:** geocodificar endereço
real de cliente dentro de uma zona pintada; toque real em celular físico.

**Retorno do dono reprovando essa versão (nota 4/10, mesmo dia): "a casca tá certa, o mapa não tá
pronto" — pedindo de volta o visual tipo Google Maps com prédio 3D (contradiz o "sem prédio" acima; o
pedido mais recente venceu).** Causa raiz dos 2 problemas bloqueantes (mapa abrindo no Brasil inteiro;
pintura não registrando nenhuma célula, em silêncio): os dois vinham do MESMO lugar — o botão "Editar/
Pintar áreas no mapa" em `EntregaPanel.tsx` só ficava desabilitado quando `ativa && !inicial.localizada`,
ou seja, com "Fazer entrega" desligado o botão abria mesmo sem a loja geocodificada (`origem = null`);
sem `origem`, o mapa cai no fallback de centro do Brasil (zoom 4) e `celulaDoEvento`/`celulasDoPincel`
retornam `null`/`[]` de cara, sem nenhum aviso. Corrigido trocando pra `disabled={!inicial.localizada}`
(nunca mais abre sem endereço geocodificado, independente de "Fazer entrega" estar ligado) e o
`EditorAreasEntrega` ganhou uma tela de bloqueio própria (defesa extra) caso `origem` ainda chegue nulo,
pedindo pra confirmar o endereço antes.
Resto do retorno, tudo implementado no mesmo `MapaZonasPintura.tsx`/`EditorAreasEntrega.tsx`: prédio 3D
de volta (`fill-extrusion`, cinza-areia com sombra, a partir do zoom 15) + um novo estilo **Satélite**
(raster do Esri World Imagery, botão de alternar tipo Google) + controles flutuantes no canto
inferior-direito (Satélite/Mapa, bússola — só aparece em 3D —, 3D/2D, zoom), todos com `easeTo` suave
(nunca por arrasto: pintar nunca se confunde com girar o mapa). Pincel virou um ANEL na cor da zona
ativa (antes era um círculo tracejado cinza fixo), com a cor acompanhando ao vivo qual zona está
selecionada (`corPincel`, nova prop). Busca ganhou sugestões ao digitar (debounce 300ms, lista do
Nominatim, Enter continua escolhendo a 1ª); corrigido um bug real de camada achado no teste: a lista de
sugestões aparecia atrás do card "Suas zonas" (z-index do container da busca era igual ao do card —
corrigido subindo pra `z-20`). Fechar com alteração não salva agora pede confirmação (compara `zonas`
com `zonasIniciais`), em vez de perder tudo na hora.
**Testado de verdade em 31/12 (2ª rodada):** Playwright contra `node scripts/demo.mjs` (loja geocodificada,
Goiânia) — editor abre já centrado na loja com o pin "Sua loja", pintura registra células de verdade
(prints: "1 área · 12 células"), tooltip aparece, anel do pincel na cor da zona, prédios 3D e rótulos
tipo Google Maps renderizam bem (desktop 1920px e celular 390px). 3D (`Ver em 3D`) e Satélite testados e
funcionando (satélite precisou liberar `server.arcgisonline.com` na rede deste ambiente de
desenvolvimento pra testar — a Vercel em produção já tem internet livre, não precisa de nada extra lá).
Busca com autocomplete testada (sugestões aparecem, corrigido o bug de camada). Testado também o
bloqueio: com a loja mockada como NÃO geocodificada (`localizada: false`), o botão fica desabilitado de
verdade (confirmado via Playwright). `tsc`/`eslint` (0 erros)/`vitest` (730 testes) limpos.
**NÃO testado ainda:** geocodificar endereço real de cliente dentro de uma zona pintada; toque real em
celular físico; fechar com alteração não salva mostrando o diálogo de confirmação de verdade no
navegador (só revisado no código, não exercitado via Playwright nesta rodada).

**Retorno de 31/12 (nota baixa: funcionamento 6,5, beleza 7, utilidade 7) — correções desta rodada,
testadas e publicadas:** 4 pedidos, em ordem de prioridade do dono.
1. **Satélite:** trocado de Esri (só 2 tiles carregavam, resto preto) pra **MapTiler Satellite**
   (`estiloSatelite()`, `NEXT_PUBLIC_MAPTILER_KEY`; conta gratuita, até 100 mil carregamentos/mês,
   chave salva neste ambiente de desenvolvimento via credencial — falta o dono pôr a mesma chave na
   Vercel como `NEXT_PUBLIC_MAPTILER_KEY`, senão cai pro Esri de reserva, igual era). **Pendência em
   aberto, não resolvida nesta rodada:** a chave do MapTiler vai direto na URL do tile
   (`...?key=`), visível no tráfego do navegador de quem abre o editor — decidir ainda se restringe
   "Allowed HTTP Origins" da chave a `teifood.com.br` (mais simples) ou se vira um proxy server-side
   (esconde a chave, mas adiciona carga no servidor pro volume de tiles).
2. **Busca com autocomplete de verdade:** `/api/entrega/buscar-endereco` passou a devolver `tipo`
   (município/bairro/rua/ponto, pelo `addresstype` do Nominatim — `class`/`type` vêm genéricos
   demais, "boundary"/"administrative", pra qualquer divisão) e `bbox`; o editor mostra ícone por
   tipo + distância da loja em cada sugestão, e **achar um município ENQUADRA a cidade inteira**
   (zoom de região, mostra os municípios vizinhos nomeados ao redor — testado com Goiânia: aparecem
   Goianira, Trindade, Senador Canedo, Aparecida de Goiânia etc.). **Bug real achado e corrigido no
   teste:** o bbox do Nominatim vem `[sul, norte, oeste, leste]`; o `fitBounds` do MapLibre espera
   `[lng,lat]` em cada ponta — a 1ª versão mandou `[lat,lng]` e o mapa saltava pro meio do oceano, na
   latitude/longitude trocadas. Corrigido trocando a ordem na API.
3. **Desfazer/Refazer visível e por traço:** 2 botões (ícone, sempre visíveis no topo, nunca dentro
   de "Mais opções") com pilha de verdade (`desfazerPilha`/`refazerPilha` em `EditorAreasEntrega.tsx`,
   até 50 níveis): 1 traço de pincel inteiro (do apertar ao soltar, via `onFimTraco` novo no
   `MapaZonasPintura`) vira 1 nível, não 1 célula por célula; desfazer depois de apagar restaura
   exatamente o que foi apagado (não zera a sessão inteira, que era o bug do botão antigo).
4. **Célula menor:** 110 m → **100 m** (migration `2027-01-38_celula_100m.sql`, SEM migração de dado:
   confirmado de novo, igual na troca anterior, que nenhuma loja real tem zona pintada).
5. **Tooltip completo:** agora mostra distância da loja também ("Área 1 · 0,1 km · R$ 0,00"), não só
   taxa e tempo.
6. **Cartografia mais perto do Google:** fundo mais claro (`#F6F6F6`), ruas/avenidas brancas com
   contorno azulado (`#CBD6E2`, em vez da avenida pintada de amarelo antes), prédios 3D só a partir
   do zoom de rua (16z, cor `#E8E9ED`), verde "não urbanizado" mais claro (`#D4FCE4`, landcover)
   separado do parque/praça mais saturado (`#BFE8C8`), água mais clara (`#90DAEE`), rótulo de
   MUNICÍPIO (cinza escuro) separado do rótulo de BAIRRO (cinza claro, TUDO MAIÚSCULO, letras mais
   espaçadas) — antes os dois usavam a mesma camada/estilo. Escala no canto inferior direito
   (`ScaleControl` do MapLibre, muda com o zoom). Botão de localização (voltar pra loja) novo nos
   controles flutuantes.
   **Não feito nesta rodada (fora do escopo por ora, sem dataset disponível):** ícone de placa
   amarela de rodovia com número de rota (o tile vetorial livre não marca isso de um jeito
   utilizável); contorno tracejado de município ao selecionar e "Pintar o município inteiro" — o
   OpenFreeMap/OpenMapTiles só tem fronteira administrativa como LINHA (`boundary`), não como
   polígono preenchível, então pintar a área toda exigiria um dataset à parte (ex.: malha do IBGE),
   não incluído aqui; pedir separado se for prioridade.
7. Testado via Playwright contra `node scripts/demo.mjs` (loja mock geocodificada em Goiânia):
   abertura já centrada na loja com escala/localização/camadas/3D/zoom visíveis, pintura registrando
   células reais com tooltip de distância, desfazer/refazer aparecendo e funcionando, autocomplete
   com ícone+distância, enquadramento de município mostrando cidades vizinhas, mobile (390px) sem
   sobreposição. `tsc`/`eslint` limpos; `vitest` de `src/lib/entrega` (43 testes) passando.
   **NÃO testado:** satélite com a chave real do MapTiler (precisa da env na Vercel); toque real em
   celular físico; comparação lado a lado com o Google Maps real (pedida como critério de aceite,
   não feita nesta rodada); trava de origem nula dentro do editor em vez de fora dele (mantida como
   estava: tela de bloqueio pedindo o endereço, não um formulário embutido pedindo-o na hora).

**Chave do MapTiler colocada na Vercel (31/12, mesmo dia):** o dono criou a conta e colou a chave no chat; salva como
`NEXT_PUBLIC_MAPTILER_KEY` em produção direto pela ferramenta da Vercel (sem precisar do navegador), com redeploy pra
pegar a env (ela só é lida em build). Confirmado com um request real contra a `api.maptiler.com` (tile 200 OK) e o
deploy `READY` com `teifood.com.br` apontando pra ele. Pendência: a chave não está restrita por "Allowed HTTP Origins"
no MapTiler ainda (decisão de segurança em aberto: client exposto vs. proxy server-side).

**Correção grande (31/12, mesmo dia, nota 6/8/6 — "a pintura some ao trocar satélite", "zoom de município sem
contorno", "pincel com buraco", "autocomplete ruim"):**
1. **Bug real achado: a pintura sumia ao alternar Mapa↔Satélite e nunca mais voltava.** Causa: o listener de
   `style.load` em `MapaZonasPintura.tsx` tinha um guard `if (!m.isStyleLoaded()) return;` que podia dar `false`
   bem na hora em que o evento dispara (a troca ruas↔satélite mistura fonte vetorial e raster) — abortava a
   remontagem das camadas de trabalho (grade pintada, mancha, pincel, limite) em silêncio, pra sempre. Corrigido
   removendo o guard (as checagens `!m.getSource(...)` dentro da função já são idempotentes) + um listener extra de
   `idle` como defesa redundante. O pin "Sua loja" também passou de `Popup` (que fecha sozinho em qualquer clique no
   mapa — `closeOnClick` é `true` por padrão, esse era o motivo do rótulo sumir ao pintar) pra um marcador DOM
   próprio, sempre visível.
2. **2º bug real achado, só aparecia bem afastado (zoom de município/região): a "mancha" da zona (fecho convexo dos
   cantos das células, pra zona pintada continuar visível quando longe demais pra ver a grade) sumia por completo,
   não só ficava sem opacidade.** Causa: o `geojson-vt` (lib interna de tiles do MapLibre) SIMPLIFICA/descarta
   geometria pequena demais pro nível de zoom — um polígono de poucas centenas de metros é descartado inteiro numa
   tile de zoom de cidade. Corrigido com `tolerance: 0` nas fontes `zonas-mancha` e `grade-pintada` (desliga a
   simplificação). Confirmado com `queryRenderedFeatures` que a geometria realmente rendeiriza; numa área pequena
   (1 zona, 48 células) ela fica só um pontinho de poucos pixels no zoom de região — isso é esperado (do tamanho
   real da área vs. a escala), não bug: numa zona do tamanho de um bairro de verdade ela aparece proporcionalmente
   maior.
3. **Limite do município + "Pintar o município inteiro":** não precisou de base de dados nova — o próprio Nominatim
   aceita `polygon_geojson=1` e devolve o contorno real do município na mesma busca já usada pro autocomplete
   (decimado a ≤300 pontos no servidor, pra não mandar polígono de milhares de vértices). Contorno pontilhado
   coral desenhado no mapa (persistente, redesenhado em todo `style.load`); botão em "Mais opções" preenche as
   células dentro do polígono (ray casting pelo centro de cada célula na bbox do município). Testado com Goiânia
   de verdade: 73.122 células preenchidas batendo com o contorno, em poucos segundos (limite subiu de 60 mil pra
   400 mil células de bbox, senão cidade grande batia no teto e não pintava nada, em silêncio — 2º bug real achado
   no teste, não só o 1º).
4. **Autocomplete com viés de proximidade:** a API (`buscar-endereco/route.ts`) agora recebe `lat`/`lng` da loja,
   manda `viewbox`+`bounded=0` pro Nominatim pesar (não restringir) pelos ~2° ao redor da loja, ordena os resultados
   pela distância real (haversine) no servidor e tira duplicata (mesmo nome+lat/lng arredondado). "Osasco" agora
   mostra o bairro (0,2 km) antes do município (4,2 km), nunca uma cidade homônima longe.
5. **Pincel contínuo (sem buraco):** a pintura agora interpola o segmento entre o ponto anterior e o atual do
   `mousemove` (passos de meia célula), em vez de só marcar onde o cursor realmente passou — arrastar rápido não
   deixa mais cruzes isoladas.
6. Testado via Playwright contra `node scripts/demo.mjs`: pintura sobrevivendo a 3 trocas de satélite (antes
   sumia, confirmado o bug e a correção lado a lado); pincel contínuo formando bloco sólido sem buraco; busca de
   município desenhando o contorno e enquadrando a cidade com as vizinhas nomeadas ao redor; "Pintar o município
   inteiro" preenchendo de verdade. `tsc`/`eslint` limpos; `vitest` de `src/lib/entrega` (43 testes) passando.
   **NÃO testado:** satélite com rótulos por cima (estilo híbrido) contra o MapTiler real (só testado o fallback
   Esri, bloqueado neste ambiente de desenvolvimento); POIs/hierarquia de vias mais fina e miniatura de camadas
   (item "o que falta pra ser Google" do retorno) ficaram de fora desta rodada, por tempo — pedir separado se for
   prioridade; escudo de rodovia e preencher o polígono do município (contorno, mas sem fill automático direto do
   polígono, só via "pintar inteiro") seguem sem dataset de polígono administrativo de verdade.

**Mecânica do dia a dia + satélite padrão (31/12, 4º retorno do mapa, implementado após plano aprovado):**
- **Satélite virou o padrão** ao abrir o editor (antes era "ruas"); a escolha do lojista (satélite/mapa)
  fica salva no aparelho (`localStorage`, chave `teifood_editor_mapa_estilo`), não precisa trocar de
  novo toda vez. Simplificação: a preferência é por APARELHO, não por loja+usuário (um dado a mais pra
  guardar por loja que não valia o custo nesta rodada).
- **Zona de exclusão** ("não entrego aqui"): toggle na zona (esconde taxa/tempo/mínimo quando ligado),
  vence QUALQUER outra zona ou faixa por distância, em qualquer posição da lista — não precisa estar
  "por cima" das outras. Migration `2027-01-39_zona_exclusao_cenarios_historico.sql` (aplicada):
  `_entrega_zona` checa exclusão primeiro (sempre), `criar_pedido_entrega` recusa o pedido
  (`entrega_fora_da_area`) quando a zona vigente é de exclusão. Testado no banco: pedido dentro de
  zona de exclusão é recusado de verdade (`entrega_fora_da_area`), mesmo pedido em transação revertida.
- **Cenários (pré-configurações):** `loja_config.zonas_entrega_cenarios` (jsonb, até 10, mesma
  migration). O editor deixa salvar o conjunto de áreas de agora com um nome ("Chuva forte", "Evento")
  e trocar pra outro em 1 clique (substitui as áreas da tela; só grava de verdade ao clicar em "Salvar
  áreas"/"Salvar entrega", igual qualquer outra mudança no editor — não é uma troca instantânea no
  banco). Testado via Playwright: salvar um cenário e ver aparecer na lista.
- **Desfazer a última publicação (histórico simples, pedido do dono: "a versão simples resolve"):**
  `loja_config.zonas_entrega_anterior` guarda o `zonas_entrega` de ANTES de cada salvamento
  (`salvarConfigEntrega` sempre faz esse snapshot); o editor oferece "Desfazer a última publicação"
  (1 nível só, não é log de quem mudou e quando). Confirmação pelo `ConfirmarExclusao` de sempre.
- **Resumo de cobertura + avisos ao editar:** `resumoCobertura()` em `zonas.ts` (testado) mostra no
  rodapé do card "N áreas · M células · ~X km² · R$ menor–maior" e avisos que não bloqueiam (zona sem
  taxa, zona com só 1 célula — sinal de que faltou pintar o resto). Zona de exclusão não entra na
  contagem de áreas/taxa do resumo.
- **"Testar um endereço" dentro do editor:** botão flutuante no topo-direito; digita um endereço e
  mostra em qual área ELE CAIRIA (testando contra o que está na tela agora, ainda não salvo) ou se fica
  fora das áreas pintadas — útil pra conferir sem fazer pedido de verdade. Só testa contra zonas (não
  vê as faixas por distância, que este editor não carrega); avisa isso explicitamente quando não acha
  zona cobrindo.
- **Limite de bairro (além de município):** a busca de endereço já desenhava o contorno pontilhado +
  "pintar o município inteiro" via `polygon_geojson` do Nominatim; agora o mesmo mecanismo vale pra
  bairro/suburb (campo `limite` da API passou a vir também pra `tipo === "bairro"`).
- **Fora do escopo desta rodada, nunca prometido:** POIs coloridos por categoria e escudo de rodovia
  numerado (sem dataset utilizável nos tiles vetoriais grátis que o editor usa), distância real por rua
  (exigiria contratar um serviço de rota), histórico completo com quem mudou e quando (só o 1 nível
  pedido), compressão da grade pra município gigantesco (testado até ~193 mil células de bbox sem
  travar, não testado além disso).
- Testado: `tsc`/`eslint` limpos, `vitest` de `src/lib/entrega` (48 testes, incluindo exclusão e
  resumoCobertura novos) passando, migration testada no banco real (`loja-teste`, transação revertida):
  exclusão bloqueando pedido de verdade. Playwright confirmou satélite como padrão na abertura, toggle
  de exclusão escondendo os campos certos e marcando "sem entrega" no card, "Testar endereço" acertando
  a zona de exclusão, e "Salvar cenário" aparecendo na lista. **NÃO testado:** cenários/desfazer
  publicação persistindo de ponta a ponta contra o Supabase real (só a lógica de salvar-config.ts, que
  reaproveita o mesmo caminho de sempre); toque físico em celular.

**POIs por categoria e escudo de rodovia (31/12, mesmo dia, item que faltava do retorno):** confirmado
ao vivo, nos próprios tiles, que o OpenFreeMap (tile vetorial grátis usado até aqui) **não publica
nenhum POI** (camada `poi` veio com 0 feições testando em zoom de rua numa área urbana) nem o número de
rota de rodovia (`ref` em `transportation_name`), mesmo existindo no esquema OpenMapTiles — por isso o
dono tinha razão em pedir a troca. Trocado: quando `NEXT_PUBLIC_MAPTILER_KEY` existe, a fonte vetorial
de base (ruas e também a sobreposição do satélite) passa a ser a MapTiler (mesmo esquema OpenMapTiles,
então nada das camadas antigas — vias/água/prédio/rótulo — precisou mudar), e duas camadas novas:
POI com círculo colorido por categoria (`COR_POI` em `MapaZonasPintura.tsx`: restaurante, mercado,
farmácia, banco, posto, hotel, escola etc., cada categoria numa cor) e "escudo" de rodovia (retângulo
amarelo arredondado desenhado num canvas e registrado como imagem 9-slice via `icon-text-fit: "both"`,
com o número da rota dentro) pra motorway/trunk com `ref`. Sem a chave, cai no OpenFreeMap de sempre,
sem POI/escudo (como já era). Alternador Mapa/Satélite virou um botão com rótulo no canto
INFERIOR-ESQUERDO (estilo Google: "Satélite"/"Mapa"), saindo do ícone genérico que ficava no canto
inferior-direito. **NÃO testado com a chave real da MapTiler** (este ambiente de desenvolvimento não
tem a env; só a produção, na Vercel, tem — confirmar depois do deploy que a conta MapTiler aceita
tile vetorial, não só o satélite raster que já estava em uso). `tsc`/`eslint`/`vitest` limpos.

**Limite de bairro ligado de ponta a ponta + botão visível (31/12, mesmo dia):** a rota
`/api/entrega/buscar-endereco` só calculava o contorno (`limite`) pra `tipo === "municipio"`; o editor já
aceitava bairro desde a correção anterior, mas a rota nunca mandava o polígono — corrigido (1 linha).
"Pintar X inteiro" saiu de dentro de "Mais opções" e virou um botão sempre visível ao lado da busca,
assim que o contorno é desenhado (pedido explícito do retorno: "o botão tem que ser diretamente
visível"). **Achado testando de verdade:** nem todo bairro tem polígono no OpenStreetMap — alguns só
existem como um PONTO (ex. "Setor Bueno, Goiânia" é um `node`, sem área), e aí não tem contorno nem
botão de preencher (sem bug nenhum do nosso lado: testado com "Moema, São Paulo", que é mapeado como
área de verdade, e o fluxo completo funcionou — contorno pontilhado, "Pintar Moema inteiro" visível,
864 células preenchidas batendo com o contorno). Quando o bairro é só um ponto, o lojista ainda pode
pintar à mão com o pincel a partir de onde a busca centralizou o mapa. `tsc`/`eslint`/`vitest` limpos;
testado via Playwright (screenshot confirmando o preenchimento real).

**Contorno mais fino perto de rio/divisa irregular (31/12, mesmo dia):** o polígono do Nominatim vinha
bem simplificado (`polygon_threshold=0.004` — só 135 pontos pro contorno inteiro de São Paulo, uma
cidade bem recortada por rio), o suficiente pra cortar uma curva de rio em linha reta e "vazar" pro
município vizinho. Afinado pra `0.0008` (conferido ao vivo: ~1200+ pontos pra São Paulo) e o limite de
decimação (`decimar()`) subiu de 300 pra 1200 pontos, então o contorno real chega quase inteiro até o
navegador. Testado: "Pintar São Paulo inteiro" (município bem grande e recortado) preencheu 160.125
células em ~4,2 s, sem travar a aba. `tsc`/`eslint`/`vitest` limpos.

**Alvos de toque 44px+ nos elementos novos (31/12, mesmo dia):** botão de excluir cenário (era 32px),
item de aplicar cenário, "Cenários"/"Desfazer a última publicação" no menu, chip do limite e "Pintar X
inteiro", linha inteira do toggle de exclusão e o botão/fechar do "Testar endereço" — todos subiram pra
44px (`min-h-11`/`size-11`). **Bug real achado testando no celular (390px):** o botão "Testar endereço"
ficava em cima da barra Pintar/Apagar/Mover (os dois usavam a mesma posição `top-16` no celular) —
corrigido descendo "Testar endereço" pra `top-28` só no celular (no desktop já não colidia). Testado
via Playwright em 390×844: sem sobreposição, card do toggle de exclusão e o de testar endereço legíveis
e clicáveis. `tsc`/`eslint`/`vitest` limpos.

## Área de entrega desenhada no mapa (29/12/2026) — publicado e migration aplicada em 29/12 (histórico: o editor de polígono abaixo foi SUBSTITUÍDO em 31/12 pelo pincel 3D acima)

Configurações > Entrega ganhou "Áreas no mapa (opcional)": desenhar o contorno de um bairro/condomínio
(clique a clique num mapa Leaflet/OSM, como o editor do Portal do Parceiro do iFood), com nome, taxa,
pedido mínimo e tempo próprios, em vez de só faixa por distância em linha reta. Pedido do dono depois de
ver o editor do iFood num vídeo (bairro por bairro, cada um com preço/tempo). Código: `src/lib/entrega/
zonas.ts` (puro, testado: `normalizarZonas`/`validarZonas`/`pontoEmPoligono`/`zonaDoPonto`, ray casting
em lat/lng — ok em escala de cidade), `src/components/mapa/MapaZonas.tsx` (editor), `EntregaPanel.tsx`.
- **Prioridade:** quando o endereço do cliente cai dentro de uma zona ATIVA (a primeira, na ordem salva,
  cujo polígono cobre o ponto), ela vence a faixa por distância; sem zona cobrindo, cai nas faixas de
  sempre (`cotarEntrega` em `src/lib/entrega/cotar.ts`). Dá pra ligar a entrega só com zonas (sem faixa
  nenhuma) ou só com faixas (como já era) — `salvarConfigEntrega` exige pelo menos uma das duas.
- **Taxa sempre no servidor:** a mesma regra existe em SQL — `_ponto_em_poligono`/`_entrega_zona`
  (migration `2027-01-35_zonas_entrega.sql`, aplicada) — e `criar_pedido_entrega` confere a zona (ou a
  faixa, se nenhuma zona cobrir) antes de criar o pedido, com o mesmo `entrega_regra_mudou` de sempre se
  a taxa vista pelo cliente não bate mais com a regra vigente.
- `loja_config.zonas_entrega` (jsonb, `[{nome, pontos:[[lat,lng],...], taxa, pedido_minimo?,
  tempo_estimado_min?, ativa}]`). `pedido_entrega_faixas.de_km`/`ate_km` ficaram opcionais e ganhou
  `zona_nome`: pedido vindo de zona grava só o nome; o Resultado por faixa (`src/lib/entrega/margem.ts`)
  não precisou mudar, porque sem faixa salva ele reagrupa pela distância do pedido, igual já fazia com
  faixa antiga removida.
- Teste: `src/lib/entrega/zonas.test.ts` (18 casos). Verificado: `tsc`/`eslint` limpos, `vitest run`
  113/113 arquivos. **Testado de verdade na `loja-teste` (30/12, transação revertida, nada gravado):**
  `_entrega_zona`/`_ponto_em_poligono` com as coordenadas reais da loja; `criar_pedido_entrega` dentro
  da zona cria o pedido e grava `zona_nome` (com `de_km`/`ate_km` nulos); taxa errada dentro da zona dá
  `entrega_regra_mudou`; endereço fora de todas as zonas cai certo na faixa por distância de sempre
  (`de_km`/`ate_km` gravados, `zona_nome` nulo). O mapa também foi verificado mostrando ruas/bairros reais
  (Leaflet/OSM, mesmos tiles já usados no rastreio) com uma zona desenhada por cima, igual ao editor do
  iFood.
- **Ajustes de 30/12 (pedido do dono, pra ficar igual ao iFood):** ponto do contorno agora é arrastável
  (ajusta o traçado sem refazer do zero) e clicável (apaga, até do meio); busca de endereço no mapa
  (`/api/entrega/buscar-endereco`, proxy pro Nominatim) pra centralizar antes de desenhar. **Bug real achado
  e corrigido testando com Playwright:** o arraste só movia o ponto 1 pixel e parava — o estado (React)
  mudava a cada tick do arraste, o que recriava os marcadores do Leaflet no meio do gesto; agora só atualiza
  o estado ao soltar o ponto (`dragend`), e o polígono/linha seguem o dedo ao vivo sem mexer no React.
  Verificado no navegador local (Playwright: desenhar, arrastar ponto de verdade — posição conferida em
  pixel — e apagar). A busca de endereço funciona (confirmado por fora, consulta direta ao Nominatim);
  **não deu pra testar end-to-end neste ambiente de teste** porque o `fetch` do Node aqui não passa pelo
  proxy de rede do sandbox (diferente do navegador/curl) — isso é só uma limitação deste ambiente de
  desenvolvimento, não afeta a Vercel em produção (acesso direto à internet, sem proxy).
  Ainda fora do escopo: arrastar fora de um ponto existente pra inserir um novo no meio do traçado.

## Central de entregas e rastreio (23/12/2026) — publicado em 23/12
Gestão > Entregas, rastreio público `/acompanhar/<token>` e painel `/entregar/<token>`. Detalhes, env `ORS_API_KEY` e migration (aplicada) em `docs/entregas-rastreio.md`.

## Projeto irmão (não confundir)

"Spa O Ametista Beauty" (site + agendamento) — outro projeto, identidade diferente.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Ingredientes e ficha técnica (Fase 8, 2026-12-22) — NO BANCO DE PRODUÇÃO, código NÃO publicado

Gestão > Estoque > aba "Ingredientes" (lista, detalhe com Dados / Movimentações / Produtos afetados) e Cardápio > Editar > aba "Ficha técnica" (linhas por produto, tamanho ou adicional; custo; modo de controle).
Cálculo puro em `src/lib/insumos/calculo.ts` (testado); `disponibilidade.ts` (cardápio do cliente, custo na simulação de Promoções).
- Modo por produto: sem controle / saldo de produto pronto (Fase 2) / consumo pela ficha. Excludentes (gatilho em `estoque_produtos`); troca recusada com checkout aberto. Produto pronto NUNCA baixa ingrediente.
- Tamanho com linhas próprias SUBSTITUI a ficha base; adicional SOMA. Combo = produto comum com ficha própria (não há entidade combo).
- Checkout: `_criar_pedido_core` trava os ingredientes em ordem de id; gatilho copia a composição em `pedido_item_insumos` (reserva 20 min). `_estoque_falta`/`_estoque_ao_mudar_status` conferem e baixam por essa cópia: editar a ficha depois não muda o histórico. Cancelamento pago: `insumos_resolver_cancelamento` (retorno ou perda).
- Cardápio do cliente: RPC `insumos_indisponiveis` (anon) só marca falta de ingrediente, nunca grava `disponivel_hoje`; a pausa manual continua separada.
- iFood: só ficha base por `ifood_item_id`; tamanho/adicional com ficha vira pendência (`estoque_sem_vinculo`); saldo pode ficar negativo. 99Food com ficha vira pendência. Nada é pausado nos marketplaces.
- Migrations `migrations-aplicadas/2026-12-22_ingredientes.sql` e `_ingredientes_checkout.sql` (rollback `_rollback_2026-12-22_ingredientes.sql`).
- Suíte versionada: `supabase/tests/insumos/rodar.mjs` (Postgres 17 descartável, 99 casos: compatibilidade do checkout sem ficha, concorrência com conexões independentes, pagamento tardio, iFood, permissões, rollback; confere o md5 de `_criar_pedido_core` contra a produção via `DEFINICAO_PRODUCAO_MD5`).
- Testado contra o Supabase real em lojas `zz-` descartáveis (79 cenários: conversão, 240 g → 8/4, concorrência x5, reenvio, histórico, iFood). NÃO testado: pagamento real, iFood/99Food reais, celular físico.

## Finanças por canal e conciliação de repasses (Fase 9, 2026-12-23) — migration APLICADA no banco em 17/12, código NÃO publicado

`/gestao/financas` ganhou abas (`?aba=`): "Resumo por canal" (default, em cima da Receita que já existia, com CSV/"Buscar taxas"/gráfico intactos) e "Conciliação".
- Resumo: bruto, desconto da loja, taxas, frete e líquido esperado por canal+gateway, pela data da venda no fuso da loja (`getResumoCanais`). Taxa só é "conhecida" se existe linha em `gateway_taxas` (0 informado vale; ausente = pendente, inclusive PagBank). iFood nunca tem líquido estimado: sem extrato = "Dados insuficientes". Desconto sem `preco_original` = desconhecido, não 0.
- Extrato: CSV padrão TeiFood (colunas, sinais e limites documentados no topo de `src/lib/financas/extrato.ts`; modelo baixável na tela). Nenhum formato real de provedor foi implementado (falta amostra de cada um). Prévia e confirmação reanalisam o arquivo no servidor (`/api/financas/extrato`) e a RPC `extrato_importar` revalida tudo.
- Duplicidade: com `id_externo`, o id decide; sem id, conta ocorrências (arquivo tem k iguais, banco tem m → entram k−m, marcadas "possível duplicidade"). Lock `pg_advisory_xact_lock` por loja+origem. Desfazer um lote só marca `desfeito_em` (original preservado).
- Conciliação pura em `src/lib/financas/conciliacao.ts` (centavos, status Conciliado/A receber/Repasse vencido/Diferença/Sem vínculo/Dados insuficientes). Pedido aprovado sem lançamento de repasse nunca vira "confirmado"; anotação de revisão nunca confirma; "vencido" só com extrato cobrindo a data prevista.
- Migration `supabase/migrations-aplicadas/2026-12-23_extratos_conciliacao.sql` (+ `_rollback_`): `extrato_lotes`, `extrato_lancamentos`, `extrato_vinculos`, `extrato_revisoes`, RPCs `extrato_importar|desfazer|vincular|desvincular|revisar`. Sem a migration a aba mostra "Conciliação indisponível" e o Resumo funciona.
- Teste: `supabase/tests/extratos/rodar.mjs` (Postgres 17 descartável, 37 casos, inclui duas importações simultâneas) + vitest `src/lib/financas/*.test.ts`. Telas conferidas só em modo demonstração (sem login), desktop e celular.
- Correções de 17/12 (auditoria): seletor de período no Resumo; coluna/linha "Ajustes (extrato)" (só tipo `ajuste`, uma vez por lançamento, pela data do lançamento, fora do bruto/taxas/cancelados: `src/lib/financas/resumo.ts`); período no fuso da LOJA (`periodo.ts`); vínculo manual acha pedido por faixa de uuid ou referência exata, no banco, sem varrer lista. Migration `2026-12-17_estoque_99food.sql` recuperada do histórico do Supabase (estava aplicada em produção sem arquivo no repositório).

## Várias contas de iFood/99Food por loja (2026-12-17) — migrations A e B APLICADAS e código PUBLICADO em 17/12
Plano, ordem e o que foi/não foi validado: `docs/plano-multiplas-contas.md`. Teste: `supabase/tests/multiplas-contas/rodar.mjs` (44 casos). Nenhuma 2ª conta real foi ligada; pedido de teste CFM/DDCR pós-publicação ainda pendente.
**Fase seguinte (fonte única de catálogo, vínculos, regularização):** migration `2026-12-25_fonte_catalogo_vinculos.sql` APLICADA em 18/12; rotas e telas em commit local, NÃO publicadas. A restrição antiga de vínculo foi mantida (o importador no ar usa); remover depois de publicar (`supabase/migrations-pendentes/`). `loja_integracoes.fonte_catalogo` (1 por loja, troca por `integracao_definir_fonte_catalogo`), vínculos por tipo/origem ('sugerido' nunca baixa), `estoque_regularizar_item` (movimento 'regularizacao' por item + `estoque_regularizacoes`; produto com ficha ainda recusado). Teste: `supabase/tests/fonte-catalogo/rodar.mjs` (36 casos, funções reais de estoque). Falta: publicar, pausa com motivo, filtro de conta no financeiro, regularização de produto com ficha, 99Food na baixa por ficha, vínculo de variação na tela.

### Fase seguinte (18/12): em commit local, NÃO publicada; migrations `2026-12-26_a|b|c` APLICADAS em 18/12
- Ficha técnica na regularização (só ficha base) e estorno de pedido regularizado (`2026-12-26_a`). Extrato do iFood por conta, com filtro em Finanças (`_b`). Pausa por falta de estoque em Gestão > Estoque, manual x estoque (`_c`; nada é pausado sozinho). Selo/linha "Sem cobertura" (saldo negativo). Capacidades por conta em Integrações.
- Ordem: aplicar `_a`, `_b`, `_c` -> publicar (o financeiro exige `_b` antes) -> depois `fonte_catalogo_d`.
- Falta: vínculo de tamanhos/adicionais (nada os consome ainda), 99Food por conta no financeiro (não há extrato 99Food), telas não abertas logado.

### Tamanhos/adicionais, regularização com escolha e extrato 99Food (18/12): migration aplicada e código publicado em 18/12
- Migration `migrations-aplicadas/2026-12-27_tamanhos_adicionais_99food.sql` (+ rollback). Vínculo de tamanho/adicional usa a chave `<item externo>><opção externa>` (tamanho do item: `<item>>`); não precisa da migration `fonte_catalogo_d`.
- Ordem cumprida: banco primeiro, depois publicação.
- O pedido do iFood passa a guardar `id_externo` de cada opção. Na conta fonte, o código tenta casar o adicional importado por `ifood_opcao_id`: NÃO confirmado (nos pedidos de teste, 0 de 16 opções casaram; são de outra conta que não a do cardápio importado, então não prova nem desmente).
- 99Food: o pedido não traz id das opções, então adicional da 99 não se vincula; vira pendência e se regulariza escolhendo à mão.
- Extrato 99Food usa o CSV padrão TeiFood (não há leitor do formato próprio da 99). Nada testado com pedido ou extrato real; telas não abertas logado.

## iFood Catalog — escrita (21/12) — publicado até o horário agendado; erros/volume em commit local
Cardápio > "Enviar ao iFood" (produto, canais, horário `shifts`), "Atualizar em lote" e "Ver no iFood" (`IfoodCardapio.tsx`; só com `catalog` em `IFOOD_MODULOS_ATIVOS` e conta conectada). Código em `src/lib/ifood/` (`catalogo-escrita`, `publicar-item`, `preco-item`, `lote-catalogo`, `erros-catalogo`, `repetir`); formatos CONFIRMADOS na `loja-teste` em `docs/plano-catalogo-escrita.md`; roteiro dos vídeos em `docs/roteiro-videos-catalog-ifood.md`.
- Trailler continua a fonte do preço base; preço/status por canal vivem só no iFood. Produto importado do iFood fica fora do lote (só vínculo `confirmado`, `TRL-<id>`). Reenviar reescreve o item inteiro.
- Falta: datas especiais do agendamento (sem formato conhecido), catálogos WHITELABEL/INDOOR na conta de teste, 100+ itens reais, abrir o chamado de homologação (o analista manda o checklist).

## iFood Shipping, pedido fora da plataforma (21/12) — migration aplicada e código publicado em 21/12
**HOMOLOGADO pelo iFood** (mensagem colada pelo dono em 22/12/2026: app marcado "Homologado", módulo Shipping; próximo passo deles é solicitar acesso ao parceiro). O histórico abaixo, com "aguardando", é anterior a isso.
Gestão > Pedidos > detalhe de pedido de ENTREGA do site (pago, sem saída): "Chamar entregador iFood" (`EntregaIfood.tsx`): cotação com o frete que o iFood cobra da loja, confirma, registra e acompanha (rastreio do iFood, código de entrega, mudança de endereço em 15 min, cancelar com motivos do iFood). Cliente vê o link de rastreio na tela do pedido. Desenho: `docs/superpowers/specs/2026-12-21-shipping-ifood-design.md`; pesquisa e critérios: `docs/plano-shipping-ifood.md`.
- Código: `src/lib/ifood/shipping*.ts` (corpo/cotação/erros/eventos puros e testados; chamadas; dados do pedido), rota `/api/integracoes/ifood/shipping` (ações cotar, registrar, motivos, cancelar, endereco, atualizar), eventos de entrega tratados no polling (`eventos.ts` só aplica se algum pedido nosso tem aquele id de entrega: `CANCELLED` também é cancelamento de pedido comum). Módulo `shipping` em `IFOOD_MODULOS_ATIVOS` (precisa estar na lista da Vercel).
- Migration `supabase/migrations-aplicadas/2026-12-28_entrega_ifood_shipping.sql` (+ rollback): 3 RPCs só service_role (`entrega_ifood_iniciar|mesclar|aplicar`) e tipo `ifood_shipping` em `eventos_saude`. Testada em transação revertida na produção (reserva única, em trânsito/concluída movem o pedido, evento repetido não duplica, permissões). Só pedido PAGO ONLINE (não manda `payments`); manual (botão), sem chamada automática.
- Testado na `loja-teste` em 22/12 (produção, loja do iFood de teste em Bujari/AC, Sob Demanda contratado): cotar (R$ 12,99, 1,1 km), chamar, atualizar, motivos, cancelar e chamar de novo funcionam. Achados: (1) o iFood também publica a entrega como pedido comum (PLC/CFM `salesChannel POS`, mesmo id): `entregaIfoodEhNossa` ignora esse eco, senão vira pedido duplicado do iFood; (2) o cancelamento só aceitou `cancellationCode` em TEXTO (a doc mostra número; o código tenta número e cai pro texto); (3) nomes curtos: cancelamento = `CAN` (`CANCELLED`); (4) o sandbox NÃO atribui entregador (nenhum ASSIGN_DRIVER/trânsito/concluída em 2 min), então esses eventos seguem sem teste. Raio: o iFood recusa endereço a mais de ~10 km da loja.
- NÃO validado contra o iFood: eventos de entregador (ASSIGN_DRIVER, trânsito, concluída): o suporte do iFood confirmou (22/12) que o teste não atribui entregador e não dá para forçar; vale prova por testes automatizados e logs (a confirmar com o analista da homologação). O cabeçalho de idempotência é `Idempotency-Key` (mandamos também `x-idempotency-key`). Exige serviço Sob Demanda contratado no Portal do Parceiro (`MerchantEasyDeliveryDisabled`). Faltam: modo "na plataforma" (`requestDriver`) e chamada automática. Páginas de homologação, endpoints e boas práticas já lidas.
- **Cancelamento:** `cancellationCode` vai SEMPRE em texto (confirmado pelo iFood; a doc mostra número, mas número dá 400). Código sem tentativa dupla (commit 3a69e56).
- **Homologação do Shipping (22/12):** documento de submissão em `docs/homologacao-shipping-ifood.md` (critério x implementação, testes reais, desvios; tem trechos entre [colchetes] a completar). Observabilidade publicada: tabela `ifood_shipping_operacoes` (migration `2026-12-29`, aplicada) com cada operação (status, duração), painel "Entrega do iFood (Shipping)" em `/super-admin/saude` (erro >5% e p95 >30 s em vermelho), retry de `HighDemand` na cotação e jitter em `repetirSeTemporario`. Teste real das 5 operações na `loja-teste` em 22/12, todas 200.
- **Estado do processo (22/12):** chamado de homologação aberto, com os 4 vídeos do modo "fora da plataforma" (cenário 3) e o documento `docs/homologacao-shipping-ifood.md`. O analista (Lucas Mendes) REPROVOU só os cenários 1 (logs de polling e acknowledgment), 2 (pedido que nasceu no iFood: `deliveryAvailabilities` e `requestDriver`) e 4 (aceitar/negar mudança de endereço). Resposta enviada no MESMO chamado, texto em `docs/mensagem-chamado-shipping-ifood.md`: vídeo do cenário 2 (pedido #3925, 11:35:47 a 11:36:12 Brasília), logs `application-logs (6).json` (polling a cada 30 s + ack + Shipping, 11:13 a 11:42), e para o cenário 4 a pergunta se há como gerar no sandbox ou se aceitam teste automatizado e tela. AGUARDANDO resposta (até 5 dias úteis). Se pedirem mais, comparar com o que existe e preparar só o que faltar. Resposta (22/12, analista João Paulo): mudança de endereço só em pedido EXTERNO e com "Entrega Sob Demanda" contratada na loja (Portal do Parceiro > Produtos iFood). Na loja de teste o Portal mostra "Quero contratar" (a API aceita as entregas mesmo assim) e o rastreio não tem a opção (novo teste 22/12 15:03). Contratar é decisão do dono; rascunho de resposta em `docs/mensagem-chamado-shipping-ifood-resposta-joao.md` (não enviado). ATUALIZAÇÃO 22/12 ~15:10: Sob Demanda CONTRATADA na loja de teste (termos aceitos com autorização do dono) e o rastreio passou a mostrar "Alterar endereço"; a mudança pede um código de 6 dígitos enviado por WhatsApp ao telefone do pedido (só o dono digita). Cenário 4 EXECUTADO 22/12 (aceitar 15:14:56, recusar 15:17:48-58, pedidos externos; GIFs `shipping-cenario4-*.gif` em Downloads). Aceite agora grava o endereço novo no pedido (`gravarEnderecoAceito`). Resposta ao João com as evidências em `docs/mensagem-chamado-shipping-ifood-resposta-joao.md` (ENVIADA no chamado 38339829 em 22/12 às 15:28, pelo Claude a pedido do dono; aguardando análise). O Catalog NÃO precisa de roteiro de vídeo (dono, 22/12): `docs/roteiro-videos-catalog-ifood.md` ficou sem uso.
- **Shipping "na plataforma" (22/12, publicado, `4f40fd2` e depois):** botão "Chamar entregador do iFood" no detalhe de pedido que NASCEU no iFood com entrega da loja (`origem_dados.entregue_por = MERCHANT`), em `EntregaIfoodPlataforma.tsx`. Cotar `GET /shipping/v1.0/orders/{orderId}/deliveryAvailabilities`, pedir `POST .../requestDriver` (body `quoteId`, assíncrono), cancelar `POST .../cancelRequestDriver` (só antes do aceite). Estado em `pedidos.entrega_dados.ifood_plataforma` (separado de `ifood`, que é do pedido do site; sem migration); eventos `REQUEST_DRIVER(_SUCCESS|_FAILED)`, `DELIVERY_CANCELLATION_REQUEST(ED|_ACCEPTED|_REJECTED)` tratados em `shipping-plataforma(-regras).ts` e `eventos.ts`, sem mexer no status do pedido. Rotas na mesma `/api/integracoes/ifood/shipping` (ações `cotarPlataforma|solicitarPlataforma|cancelarPlataforma`); a conta é a gravada no pedido. **O iFood aceita UM `requestDriver` por pedido, mesmo depois de cancelado** (recusa com "a driver request has already been made"): a tela não oferece de novo. Testado na `loja-teste` (200/202, eventos confirmados). **Pedido de teste do Portal do Desenvolvedor é concluído sozinho 30 min depois de criado** e não aparece no Gestor de Pedidos do Portal do Parceiro; para gravar vídeo, gerar o pedido e gravar em até ~25 min. Cenário 4 (mudança de endereço): código e testes existem, mas o sandbox não deixa gerar a mudança (página de rastreio sem a opção, sem entregador atribuído).

## iFood Merchant (19/12) — publicado em 19/12, nunca testado contra o iFood (homologação é por chamado de suporte)
Integrações > conta iFood > "Loja no iFood: status, pausas e horários" (`LojaIfood.tsx`, rota `/api/integracoes/ifood/loja`, `src/lib/ifood/merchant.ts` + `horarios.ts`). Só aparece com `merchant` em `IFOOD_MODULOS_ATIVOS` (produção hoje não tem). O PUT de horários substitui a semana inteira. Critérios: developer.ifood.com.br/pt-BR/docs/food/guides/modules/merchant/homologacao.
Pra testar: chaves do app de teste na Vercel + `merchant` nos módulos + reconectar a `loja-teste` pela produção (nunca pelo dev local: o banco é o mesmo e o cron quebraria o token).

## Pagamento: só Mercado Pago + "Conectar Mercado Pago" (2026-12-22)
Vale sobre o que este arquivo diz antes sobre PagBank: o PagBank saiu do código (colunas continuam no banco; remover só numa migration posterior).
Cada loja pode conectar a conta por OAuth (app "TeiFood", envs `MERCADOPAGO_CLIENT_ID/SECRET/WEBHOOK_SECRET` na Vercel; webhook `/api/webhooks/mercadopago`; tabelas `mercadopago_conexoes` e `mercadopago_oauth_estados`, só service_role; migration `2026-12-22_mercadopago_oauth.sql`, aplicada). Quem não conectou segue com o token colado.
TESTADO em 22/12 na `loja-teste`, com dinheiro real (R$ 1): conectar, Pix (taxa 0,01) e crédito (taxa 0,03) entraram sozinhos em preparo. NÃO testado: renovação do token, desconectar e revogação. Mercado Pago não aceita vale online; Pagar.me/Stone em avaliação.

## Chatbot de pedidos por WhatsApp (22/12/2026)
Desenho: `docs/superpowers/specs/2026-12-22-whatsapp-pedidos-design.md`; código em `src/lib/whatsapp`; tela Gestão > WhatsApp; cartão por `/pagar/[token]`.
Migrations `whatsapp_pedidos` e `whatsapp_fase2` APLICADAS; a do cron segue em `migrations-pendentes`. Desligado até existirem `WHATSAPP_APP_SECRET` e `WHATSAPP_VERIFY_TOKEN` (lista de lojas em `WHATSAPP_LOJAS`, padrão `loja-teste`).
Reaproveita o app Meta já aprovado (o do Depox) com override de webhook por número: NÃO conectar número que já funciona no Depox/Pulso. NADA testado contra Meta/OpenAI reais.

## iFood Catalog: itens do checklist de homologação (22/12, publicado e testado na loja-teste)
Checklist recebido no chamado 38307465. Feito: foto de produto e de complemento sobe ao iFood (`/image/upload`, só JPG/PNG até 5 MB) no "Enviar ao iFood"; preço e pausa de complemento salvos no Cardápio vão por `PATCH /options/price|status`; nome e foto pedem "Reenviar item". Coluna `produto_opcoes.imagem_url` aplicada; envio com fotos, PATCH de opção e de item e reenvio responderam ok na `loja-teste`. Falta gravar os 3 vídeos e juntar os logs. Sobrou o "Produto Ensaio 2" na loja-teste e no iFood de teste.

## Sorteios, calculadora de preço, criar post e avisos do assistente (23/12/2026) — publicado em 23/12
- Fichas técnicas > Calculadora de preço (`src/lib/precificacao`). Marketing > Criar post (arte em canvas + legenda por IA, `/api/conteudo/legenda`) e > Sorteios (`src/lib/sorteio`, `/api/sorteios`; sorteio no servidor, lista congelada).
- Migration `migrations-aplicadas/2026-12-31_sorteios.sql` aplicada e publicado em 23/12. Teste: `supabase/tests/sorteios/rodar.mjs` (9 casos).
- Avisos proativos: regras fixas sem modelo (`src/lib/assistente/avisos.ts`, `/api/avisos`, `Sexta.tsx`); nada executa sozinho.
- Pendente no radar: avaliações de pedido, fidelidade/cupom, paridade com o Consumer (`docs/comparativo-consumer.md`, local) e divulgação no Instagram (`docs/divulgacao.md`).

## Avaliações do pedido (23/12/2026) — publicado em 23/12
Cliente avalia pedido retirado; média no cardápio; Marketing > Avaliações (loja só esconde o texto). Migration `migrations-aplicadas/2026-12-31_avaliacoes.sql` aplicada. Teste: `supabase/tests/avaliacoes/rodar.mjs` (16 casos). Paridade com o Consumer: mesas e garçom fora (decisão do dono).

## Fidelidade e cupom (23/12/2026) — publicado em 23/12
Regra em Marketing > Fidelidade (padrão: 5 pedidos retirados em 30 dias = R$ 25; desligada). Cupom entra depois de criar o pedido (`cupom_aplicar`, service_role), sem mexer em `_criar_pedido_core`; só checkout do site. Migration `migrations-aplicadas/2027-01-01_cupom_fidelidade.sql` aplicada em 23/12. Teste: `supabase/tests/cupom/rodar.mjs` (26 casos). Nunca testado com pagamento real.

## Caixa: venda de balcão, fechamento e fiado (23/12/2026) — publicado em 24/12
Gestão > Caixa. Venda de balcão é `pedidos.origem = balcao` (sem cliente do site, fora de `transacoes`/Receita; dinheiro em `caixa_movimentos`). RPC `balcao_vender` repete a validação de preço de `_criar_pedido_core` (mudou uma, mude a outra), exige caixa aberto (não exige loja aberta) e usa chave contra clique duplo. Cancelar (por qualquer caminho) estorna no caixa aberto. Pix/cartão só são anotados. Migration `migrations-aplicadas/2027-01-02_caixa_fiado.sql` aplicada em 24/12. Teste: `supabase/tests/caixa/rodar.mjs` (39 casos). Telas só em demonstração. Faltam: pedido por telefone com entrega, desconto manual, perfil de operador.

## Nota fiscal NFC-e (24/12/2026) — publicado em 24/12
Gestão > Fiscal, emissão manual pelo Focus NFe (uma empresa por loja na conta da plataforma). Código em `src/lib/fiscal`, rota `/api/fiscal`; segredos (token, CSC) só em `fiscal_empresas` (service_role); certificado e senha nunca são gravados. Só pedidos pagos de retirada, do site e do balcão (entrega exige CPF e endereço do cliente: fica para depois). Liberação: env `FISCAL_LOJAS` (padrão `loja-teste`) e `FISCAL_PRODUCAO=1` para nota com valor fiscal. Falta a env `FOCUS_NFE_TOKEN_PRINCIPAL` na Vercel (o dono coloca). Migration `migrations-aplicadas/2027-01-03_fiscal_nfce.sql` aplicada em 24/12. Teste: `supabase/tests/fiscal/rodar.mjs` (13 casos) e `src/lib/fiscal/*.test.ts`.
NÃO confirmado contra o Focus/SEFAZ (testar em homologação): criação da empresa, Pix como 99 com descrição, `tipo_integracao` 2 na maquininha. Faltam: NF-e, NFS-e, webhook.

## Revisão geral (25/12/2026)
Planos e assinatura desativados (redirect em `next.config.ts`). Pagamento: preço do carrinho conferido, Pix reaberto/cancelado pela tela do pedido, cancelamento de pedido pago deixa estorno manual pendente, webhook antigo confere na API. Novo: desconto/observação no caixa, pedido por telefone com entrega, motivo do cancelamento, capa/logo, cupom com código, pedir de novo, editar item. Migrations `2027-01-04` a `07` APLICADAS. Só desenho: pagar na entrega, agendar, balcão no Financeiro, acesso por funcionário. Telas novas quase não testadas com dado real.

## Número curto do pedido (26/12/2026)
`pedidos.numero` (sequência única do banco, a partir de 1001; não é seguida por loja). Texto pela função `numeroCurto` (`src/lib/pedidos/codigo.ts`); pedido de integração usa `origem_codigo`. Migration `migrations-aplicadas/2027-01-08_numero_pedido.sql` aplicada em 26/12; publicado em 26/12. Finanças, Conciliação (inclusive o vínculo manual) e Estoque também mostram o número. Teste: `supabase/tests/numero-pedido/rodar.mjs`.

## Comanda mais parecida com a do iFood (31/12/2026)
Pedido do dono (foto da notinha do iFood x a nossa): comanda (HTML e térmica ESC/POS) ganhou um cabeçalho de seção
"ITENS DO PEDIDO (n)" antes da lista de itens e uma linha "Valor dos itens" (subtotal) antes das taxas/descontos,
igual o bloco de valores do iFood (Valor total do pedido / Taxa de entrega / Descontos / Pagamento via). Sem
mudança de conteúdo, só deixa o corpo da comanda mais estruturado/legível. Sem migration. `tsc`/`eslint`/vitest
(18 testes de impressão) passam limpos. Não testado numa impressora física.

## Cupom fiscal na térmica e impressão automática (26/12/2026)
Cupom da NFC-e em ESC/POS (`src/lib/impressao/danfe.ts`), montado com a consulta completa do Focus (`?completa=1`) da nota autorizada; sem QZ Tray, "Imprimir cupom" abre o DANFCe do emissor. Botões em Fiscal e no Caixa (emissão continua manual). Impressão automática das comandas passou para `components/admin/AutoImpressao.tsx`, no layout da Gestão (qualquer tela); não criar outro disparo automático.
NÃO testado: Focus/SEFAZ reais (falta `FOCUS_NFE_TOKEN_PRINCIPAL`, certificado e CSC) nem impressora física. Campos obrigatórios do cupom não conferidos contra o manual do DANFE NFC-e (falta, p. ex., a linha de tributos aproximados da Lei 12.741): conferir ANTES de ligar `FISCAL_PRODUCAO`, comparando com o DANFCe do Focus.

## Pedido sem conta (26/12/2026) — publicado em 26/12, DESLIGADO até ligar no painel
Sem sessão, o checkout pede nome, WhatsApp e e-mail (o Mercado Pago exige e-mail) e cria login anônimo do Supabase (`DadosConvidado.tsx`, `src/lib/auth/convidado.ts`). `cliente_id` continua existindo, então RLS, acompanhamento e push não mudam. Sem cupom com código e sem cartão salvo para convidado. Aparece sozinho quando "Anonymous sign-ins" estiver ligado no painel do Supabase; desligado, vale o login de sempre.
Migration `migrations-aplicadas/2027-01-09_pedido_sem_conta.sql` aplicada e app publicado; falta só o dono ligar "Anonymous sign-ins" no painel do Supabase. NÃO ligar captcha no Supabase Auth: ele vale para todo login/cadastro e o código não envia o token. Teste: `supabase/tests/convidado/rodar.mjs`. Nunca testado contra o Supabase real.
Pagar na entrega: ver a seção abaixo.

## Pagar na entrega ou retirada (26/12/2026) — publicado em 26/12
Cada loja marca em Configurações > Entrega o que recebe (dinheiro, débito, crédito, VR/VA Alelo e Pluxee, Ticket), se exige aceite antes do preparo (padrão sim) e um valor máximo. Sem nada marcado, nada muda. Loja sem Mercado Pago, mas com formas marcadas, vende.
O pedido nasce pelo `criar_pedido` de sempre e vira `pagamento_gateway = 'na_entrega'` com `recebimento_pendente` (`pedido_confirmar_na_entrega`, service_role). Só conta como venda (transacoes, relatórios, caixa, nota) depois de `pedido_registrar_recebimento`; o banco recusa concluir antes disso. Um pedido a receber em aberto por celular e loja. Recusar antes de preparar devolve o estoque.
Limites: entregador pelo link não conclui pedido a receber; iFood Shipping é recusado nesse caso; nota de "Ticket" é recusada (falta saber se é refeição ou alimentação); promoções e frete/margem contam o pedido ainda em andamento; vale não entra no caixa. Códigos NFC-e 10/11 dos vales não conferidos em homologação.
Migration `migrations-aplicadas/2027-01-10_pagar_na_entrega.sql` aplicada em 26/12. Logos das bandeiras em `public/pagamentos` (ver `ORIGEM.txt`). Nenhuma loja ligou ainda. Teste: `supabase/tests/na-entrega/rodar.mjs` (26 casos, tabelas mínimas). Testado só em demonstração e banco descartável.

## App no celular e aviso de pedido novo (27/12/2026) — publicado em 27/12
Convite pra instalar o site como app (tela do pedido, Perfil, Início e Configurações do painel) em `src/components/app` e `src/lib/app`. No painel, "Ativar avisos de pedido" grava em `push_inscricoes_painel` (não usar `push_subscriptions`). O gatilho `pedidos_avisar_novo` chama `/api/push/pedido-novo` (mesmo segredo do polling do iFood) quando o pedido entra na fila, de qualquer canal menos o balcão. Desligar apaga só a linha: nunca chamar `unsubscribe()`, cliente e painel dividem a inscrição do navegador.
Migrations `2027-01-12_push_painel` e `2027-01-13_aviso_pedido_novo` APLICADAS. Teste: `supabase/tests/aviso-pedido/rodar.mjs` (30 casos). Conferido em produção: o banco chama a rota e recebe 200. NÃO testado: instalação real e chegada do aviso em Android/iPhone; efeito do `scope: "/"` com dois apps no mesmo celular. Desenho e plano em `docs/superpowers/`.
Ajustes do dono (27/12): o app instalado se chama **TeiFood** (cliente e painel), botão "Download TeiFood" com ícone do Android, só Android por enquanto. O app é o próprio site: mudança publicada aparece sozinha. Ícone: se `public/marca/marca.webp` mudar, rodar `node scripts/gerar-icones.mjs` (um teste falha se esquecer); o Android leva até um dia ou mais pra trocar nome/ícone já instalado.
Movimento e visual no celular (27/12): ver "Visual e movimento no celular", abaixo.

## Visual e movimento no celular (27/12/2026) — publicado em 27/12

Vale para cliente e painel. Sem biblioteca de animação: CSS em `globals.css` (bloco "App no celular"), View Transitions e componentes em `src/components/app`. Regras de desenho em `docs/redesign/base-v2.md`.

- **Menu inferior** (`MenuBarra.tsx`, usado por `BottomNav` e pelo `app-shell` do painel): barra escura flutuante e RETA, só ícones, bolinha mostarda que desliza por dentro. O dono recusou antes: pílula, curva branca com nomes, e recorte com aba levantada. Não voltar a nenhum deles.
- **Telas:** abertura com o símbolo (só no app instalado), deslize entre abas (`mv-frente`/`mv-tras`, `lib/app/troca.ts`), topo parado, produto em folha que sobe (`JanelaProduto`; voltar do Android fecha) com a foto do cartão crescendo (`comFotoCompartilhada.ts`).
- **Cardápio:** capa com foto e nome por cima, categorias em pílula com foto e fundo que desliza, cartões que entram com a rolagem, item sozinho em cartão largo, foto quebrada vira ícone de talheres.
- **Carrinho e pedido:** a foto do item voa até o carrinho; item removido sai na hora e só uma cópia visual desliza (`despedir.ts`); folhas com entrada e saída (`Folha.tsx`); botão enviando usa `aria-busy`; "✓" no pedido confirmado; cena animada e etapas no acompanhamento (`lib/app/cena.ts`).
- **Contas e carregamento:** marca e campos animados, erro treme; esqueletos com brilho (`Esqueleto`, `EsqueletoLoja`); abas com `useIndicador` + `mv-ind`; aviso (toast) desce e sobe.
- **App instalável e aviso de pedido:** ver "App no celular e aviso de pedido novo". Só Android por enquanto.
- **Cuidados:** não repetir nome de `@keyframes` (já quebrou o fechar da gaveta e o fundo das janelas do painel); tudo respeita "reduzir movimento"; `next dev` e o build alteram o `tsconfig.json` sozinhos (entradas `.next-demo`): não commitar.
- **Gestos** (`components/app/arrastar.ts`, regras em `lib/app/gesto.ts`): produto e folhas que fecham tocando fora também fecham puxando pra baixo; linha do carrinho sai arrastando pra esquerda (tira a linha inteira). A janela de taxa nova não fecha por gesto.
- **Vibração** (`lib/app/vibrar.ts`, só Android): item na sacola, troca de aba, remover por arrasto, pedido confirmado (com confete, `festejar.ts`, uma vez por pedido) e etapa nova no acompanhamento.
- **Sem internet:** `public/sw.js` só intercepta navegação (rede primeiro) e mostra `public/offline.html`; não guarda páginas nem `/api`.
- **Velocidade:** só a aba Cardápio usa `prefetch` completo, com `staleTimes.static` 60 s (não usar em telas que dependem do login); fotos com `sizes` real e cache de 31 dias (nomes únicos). Banco em ca-central-1 e funções em iad1: levar os dois pra São Paulo seria o maior ganho, mas é migração e decisão do dono.
- A abertura do app dura cerca de 2,2 s (dono pediu 1 s a mais em 27/12).
- **Não testado:** Android real (gestos e vibração só com toque simulado), loja sem nenhuma foto, toques muito rápidos, pagamento real com as telas novas.


## Ajustes no cardápio e pagamento (27/12/2026)
- Sem selo do Mercado Pago e sem frases de apoio sob as opções (o dono acha que polui: não voltar a pôr). Cartão online tem desenho próprio em `IconePagamento`.
- Observação do pedido inteiro: `pedidos.observacao` (migration `2027-01-14`, aplicada), gravada por `/api/pagamento/criar`; aparece no painel, na comanda e no acompanhamento. Não testada com pedido real.
- Item em oferta no cardápio: moldura e selo mostarda (`.mv-oferta`).
- Regra do dono (27/12): sem texto de apoio que só repete o título ou explica o óbvio, em tela nenhuma (ficam avisos, erros e a base de cálculo de números). Débito e crédito levam sempre o cartão desenhado. Visual novo (creme, café, mostarda) em tudo; a cor das duas lojas passou a café.

## Pixel, sugestão no carrinho e tipos de cupom (27/12/2026) — publicado em 27/12
- Pixel da Meta por loja (`loja_config.meta_pixel_id`, Gestão > Integrações), só nas telas do cliente; eventos PageView, AddToCart, InitiateCheckout e Purchase (uma vez por aparelho). Sem dado do cliente. NÃO conferido no Gerenciador de Eventos da Meta.
- Resumo do pedido sugere sobremesa e bebida que entram com um toque (`lib/cardapio/sugestao.ts`, pelo nome da categoria).
- Cupom com código ganhou frete grátis, brinde (abate uma unidade do produto, que precisa estar no carrinho), "só na primeira compra" e "mostrar no cardápio". Migrations `2027-01-15_meta_pixel` e `2027-01-16_cupom_tipos` APLICADAS. Teste: `supabase/tests/cupom/rodar.mjs` (36 casos). Sem pagamento real.
- Fila pedida pelo dono (comparação com a Brendi): agendamento, cashback/pontos e recuperação de cliente; WhatsApp e anúncios por último, só quando ele mandar.

## Cupom com código: editar sem precisar desativar e recriar (29/12/2026) — publicado em 29/12
Marketing > Fidelidade > Cupons com código ganhou botão "Editar" por cupom (`CuponsCodigo.tsx`): abre o mesmo formulário
preenchido, muda pra "Salvar alterações" e grava um `update` em vez de `insert`. Só o **código não muda** na edição (campo
travado) — já pode estar divulgado/impresso, e trocar confundiria quem já tem ele; todo o resto (tipo, valor, mínimo,
validade, limite total de usos, usos por cliente, só primeira compra, mostrar no cardápio, produto do brinde) é editável.
O banco já permitia isso (RLS/grant de `update` em `cupom_codigos` desde a migration original, 2027-01-06); faltava só a
tela — motivo do pedido: baixar o limite total de um cupom já criado (ex. pra 1 uso) sem perder o histórico de uso
desativando e recriando igual. Sem migration. `tsc`/`eslint` limpos; não testado contra o Supabase real.

## Cashback (27/12/2026) — publicado em 27/12
Marketing > Fidelidade > Cashback (desligado; porcentagem dos produtos). Credita ao concluir o pedido (gatilho `pedidos_cashback`, só cliente com conta), saldo sem validade, usado no checkout no lugar do cupom (um desconto por pedido, reaproveita `pedidos.cupom_desconto` e `cupom_soltar`). Sem sistema de pontos à parte. Migration `2027-01-17_cashback` APLICADA; teste em `supabase/tests/cupom/rodar.mjs` (52 casos). Sem pagamento real.

## Cliente sumido (27/12/2026) — publicado em 27/12
Marketing > Fidelidade > Cliente sumido (desligado). `pg_cron` `recuperacao-clientes` (minuto 17) chama `/api/recuperacao/rodar` (segredo `CRON_SECRET`): notificação, com cupom pessoal opcional de 7 dias (`cupons.origem = 'recuperacao'`), 11h–20h no fuso da loja, uma vez por sumiço, só quem ativou notificações. WhatsApp fica para a fase do WhatsApp. Migrations `2027-01-18_recuperacao` e `_cron` APLICADAS. Teste: `supabase/tests/cupom/rodar.mjs` e `src/lib/recuperacao`. Nunca testado com notificação real.

## Pedido agendado no site (27/12/2026) — publicado em 27/12
Configurações > Pedido agendado (desligado): antecedência e dias à frente; horários de meia em meia hora dentro do `horario_funcionamento`. Permite pedir com a loja fechada pelo horário (não com a chave manual desligada). O horário vai em `pedidos.origem_dados.agendado_para` (mesmo campo dos agendados do iFood); o servidor cria por `criar_pedido_agendado` (service_role) e o gatilho `pedidos_previsao_agendado` usa o horário como previsão. Aparece no pagamento, acompanhamento, painel e comanda. Pedido agendado entra já em "Em preparo", com o selo. Migration `2027-01-19_agendamento` APLICADA; teste `supabase/tests/agendamento/rodar.mjs` (11 casos, funções de pedido em versão mínima). Sem pedido real.
- Ajustes de revisão (27/12): o brinde abate só o produto (adicional e tamanho maior continuam cobrados; migration `2027-01-20` APLICADA); agendado para depois do tempo de preparo fica na lista "Agendados" da Produção; o aviso de pedido novo diz o horário marcado. Agendamento e brinde conferidos com as funções reais na `loja-teste`, em transação desfeita.

## Meta: WhatsApp e anúncios (levantamento de 27/12/2026)
- WhatsApp (Tech Provider) aprovado. Anúncios (`ads_management`/`ads_read`) NUNCA enviados para análise: há só rascunho no portal; não enviar o rascunho atual (mistura Instagram e nível de acesso).
- Conectar WhatsApp: tela própria antes da janela da Meta (`ConectarNumero.tsx`). Domínio teifood.com.br liberado nos domínios do SDK em 27/12 (OK do dono). Faltam as envs na Vercel (não conferidas); nada testado com a Meta real.
- Conexão sem conta do Facebook existe só em beta ("WhatsApp Business app login"), precisa de liberação da Meta e a conta não aparece no Gerenciador de Anúncios.
- Base para anúncios: OAuth/autorização de gasto do app de agendamentos e `ads/meta.ts` do radar-b2b (nunca rodado ao vivo). Faltam no TeiFood páginas de privacidade, termos e exclusão de dados.

## Anúncios na Meta (27/12/2026) — publicado, DESLIGADO até existir a configuração
Gestão > Marketing > Anúncios (`/gestao/anuncios`), só `ADS_LOJAS` (padrão `loja-teste`; a aba usa o mesmo slug fixo em `nav.ts`). Conectar conta, escolher conta e Página, criar PAUSADO a partir de um produto com foto (raio em volta da loja), ativar com confirmação (orçamento TOTAL no conjunto: é o teto), resultado, pausar, desconectar. `src/lib/ads`, `/api/anuncios`, migration `2027-01-21_anuncios_meta` APLICADA.
Configuração de login "Anuncios" criada (token de usuário; ads_management, ads_read, pages_read_engagement, pages_show_list; ids no código). `META_APP_SECRET` já está na Vercel. Testado em 27/12 na `loja-teste`, contra a Meta real: conectar (token direto do login, não `code`), escolher conta e Página, criar pausado e ler resultado. Desconectar testado em 27/12 (sem anúncio ativo). NÃO testado: ativar e pausar. Rascunho da análise só com as 4 permissões dos anúncios e as descrições salvas, não enviado (falta o vídeo). O app é o universal "Leandro Borges Tecnologia" (políticas em `/empresa`). Na análise: deixar o Marketing API Access Tier pra depois (exige 500 chamadas).

### Gerenciador de anúncios (27/12/2026, publicado sem esperar a Meta, a pedido do dono)
Vale sobre o parágrafo acima. Tela em passos: "O que você quer fazer?" (produto, promoção, cupom de frete/primeira compra, loja, WhatsApp, do zero) ou IA que monta a campanha (com a foto); público, foto ou vídeo, Instagram/Facebook e formatos, investimento; avisos com conserto de um toque; métricas gerais e por campanha. Regras puras em `src/lib/ads/campanha.ts`. Migration `2027-01-22_anuncios_campanhas` aplicada (coluna `config`, bucket `anuncios-midia`). Continua só em `ADS_LOJAS`.
- "Pedidos no WhatsApp" travado: exige a permissão `pages_manage_ads` (fora do rascunho) e `ADS_WHATSAPP=1`. Pedidos pelo WhatsApp ainda não são atribuídos ao anúncio.
- NÃO testado contra a Meta real: Instagram, vídeo, interesses, objetivos novos, métricas novas e publicar/pausar.
- O vídeo e as instruções da análise da Meta mostram a tela antiga: regravar e atualizar antes de enviar.

## Envs e login (27/12/2026), vale sobre os trechos anteriores
Supabase: "Anonymous sign-ins" (pedido sem conta ativo) e bloqueio de senha vazada LIGADOS. Vercel: envs do WhatsApp (`WHATSAPP_APP_SECRET|VERIFY_TOKEN|URL_BASE|EMAIL_DOMINIO`, `NEXT_PUBLIC_META_APP_ID|WHATSAPP_CONFIG_ID`) e `FOCUS_NFE_TOKEN_PRINCIPAL` cadastradas; cron `whatsapp-fila` aplicado e respondendo 200. Não testado: conexão real de número, mensagem real e emissão no Focus. Falta certificado A1 e CSC na `loja-teste`.

## Redesenho pelos mockups de 28/12/2026
Mapa das 59 telas, tokens, lotes e conflitos abertos: `docs/redesign/2026-12-28-mapa-telas.md`. O login do lojista é `/entrar` (vale sobre `/teifood/entrar`, que só redireciona). Lote P0-A feito: vínculos sem conta dentro do painel, 404 no painel, busca sem "fechar a loja", credenciais do pagamento fechadas.
Lote P0-B (parte 1): cores dos mockups (creme #FFF8EC, tinta #2B1A12, mostarda #F2A007, linha #F0DFC6); menu do painel em 6 grupos; barra do celular DO PAINEL com nomes (Início, Pedidos, Cardápio, Marketing, Mais) a pedido do dono, o cardápio do cliente segue só com ícones; "Mais" com busca.
Lote P0-B (parte 2): o Início é o painel do dia (faixa da operação, pendências, fila de agora, vendas por hora, canais; "mais vendidos" ficou só em Relatórios). A fila no celular abre em Novos se houver pedido lá, senão em Em preparo. P0 concluído; o P1 é o próximo.
P1, lote 1 (28/12): largura máxima 1180 (leitura/formulário) ou 1560 (operação); Cardápio com um filtro só e "Desfazer" na pausa; Estoque sem os cartões repetidos; Compras, Fornecedores e Sorteios abrem na lista (formulário no botão "Novo"); opções de entrada da compra numa janela. A demonstração NÃO funciona com `next build` (desliga sozinha em produção).
P1, lote 2 (28/12): período dos Relatórios fica em ?dias= e acompanha as abas (Operação segue fixa em 30 dias); Disponibilidade mostra só o que pede ação; Caixa com fotos, aviso de fechado e "Mais opções" (desconto, dividir, entrega, nome).
P1, lote 3 (28/12): Segmentos sem cartões repetidos; Fidelidade com cada regra recolhida e selo Ligado/Desligado; botão "Adicionar" do cardápio do cliente em mostarda (barra inferior só com ícones mantida, decisão do dono). Não feito por não existir no sistema: agendar post, responder ou pedir avaliação, retorno de anúncio. Próximo: P2. Para testar a demonstração em modo de produção é preciso forçar modoDemo temporariamente (nunca commitar).
P2 (28/12, publicado em 3 lotes): entregador (avisos separados de GPS impreciso, sem sinal, sem internet e falha no envio; "Entreguei" em destaque), calculadora, aparência com prévia, frete, histórico, ocorrências, fichas, contas, produção em cartões e fiscal. Conferidas na demonstração e mantidas: 02, 14, 15, 18, 19, 27, 28, 31, 43, 45, 50, 53, 54, 56, 57 e 55. Em seguida: 07, 08, 21 e 46 conferidas, "Meus pedidos" compacto, período em Relatórios Operação (até 30 dias) e Clientes, e limite de largura no computador para buscas e campos longos e para os gráficos (920 px). Sem regra global de largura em campos: ela cola o rótulo ao lado. Frase curta da loja, frete grátis acima de um valor e sugestão de frete não existem.

## Importação de clientes e histórico de pedidos (29/12/2026) — publicado e migration aplicada em 29/12

Gestão > Clientes > "Importação" (`/gestao/clientes/importacao`): importa clientes (reaproveita o formato CSV do item 4 do
relatório BigDim->TeiFood) e, novo, o **histórico de pedidos** de um sistema anterior. CSV com uma linha por item vendido
(`numero_pedido, data, cliente, produto, quantidade, preco_unitario, forma_pagamento, canal, observacoes`); linhas com o
mesmo `numero_pedido` viram um só pedido, com prévia (pedidos agrupados + linhas ignoradas e o motivo) antes de confirmar.
Lógica pura e testada em `src/lib/data/historico-importado-client.ts` (`agruparHistoricoCsv`, `src/lib/data/
historico-importado-client.test.ts`).
- **Pedido importado NUNCA vira `pedidos`**: não passou por pagamento/estoque/nota, e forçar isso distorceria Receita,
  Relatórios, Caixa e Fiscal com algo que nunca aconteceu no Trailler. Fica em `pedidos_importados` +
  `pedido_itens_importados` (migration `2027-01-30_importacao_historico_pedidos.sql`, aplicada), só leitura/consulta, RLS
  `is_admin_da_loja`. Vincula a um `clientes_manuais` quando o nome bate (senão fica só com `cliente_nome` em texto, igual
  ao cliente externo do iFood).
- Cada arquivo importado vira um **lote** (`lote_importacao`), com "Desfazer" pra apagar o lote inteiro se a importação
  sair errada — nunca mexe em pedido real da loja.
- O histórico importado aparece no perfil do cliente manual, em Gestão > Clientes (não entra nos indicadores/segmentos de
  cliente, que continuam só com pedido real do site/marketplace).
- Nada testado com arquivo real de outro sistema (só dado sintético, em `tsc`/`eslint`/vitest).
- **Pedido importado entra em Relatórios/Produtos/Margem/Resultado/Fichas (29/12/2026):** `getPedidosParaRelatorio`
  (`src/lib/data/relatorios-admin.ts`), fonte única dessas 5 telas, agora também lê `pedidos_importados` dos últimos 90
  dias e devolve junto, como a origem nova `"importado"` (`src/lib/relatorios.ts`; rótulo "Histórico importado" em
  `src/lib/integracoes/origens.ts`). Conta em pedidos/faturamento/ticket médio/mais vendidos/por dia/por hora/por origem;
  a forma de pagamento do CSV aparece como texto livre em "Formas de pagamento" (campo `metodoLivre`, já que não é um
  gateway de verdade). **Continua FORA do Caixa e de Finanças > Resumo por canal/Conciliação** (`getResumoCanais`,
  `src/lib/data/conciliacao.ts`): essa tela reconcilia com extrato real de gateway, e pedido importado não tem gateway
  nem taxa — colocar lá inventaria uma reconciliação que nunca existiu. Teste: `src/lib/relatorios.test.ts`.
- **Relatório "o que falta pra migrar do BigDim" (29/12/2026) — publicado em 29/12:**
  - **Clientes:** `clientes_manuais` ganhou `cpf` e `data_nascimento` (texto livre, sem validar dígito; migration
    `2027-01-32_clientes_manuais_cpf_nascimento.sql`), campos no cadastro manual e no CSV (cabeçalho `cpf`/`nascimento`).
    O CSV de clientes (cadastro e importação dedicada) também aceita `bairro`/`cidade`/`cep` em colunas separadas (junta
    tudo no campo `endereco`, que continua texto livre). Duplicado passou a comparar e-mail também, não só nome/celular
    (`motivoDuplicado` em `src/lib/duplicados.ts`), e a importação mostra um relatório com quem entrou e quem foi
    ignorado, e por quê (mesmo nome/celular/e-mail). Teste: `src/lib/duplicados.test.ts`. Formato próprio do BigDim
    (TXT) continua sem suporte — só CSV com cabeçalho reconhecido.
  - **Histórico de pedidos:** ganhou `status` (coluna `cancelado` em `pedidos_importados`, migration
    `2027-01-33_pedidos_importados_status_entrega.sql`) e `endereco_entrega`. Pedido cancelado fica fora da agregação de
    Relatórios/Produtos/Margem/Resultado/Fichas (`getHistoricoImportadoParaRelatorio` filtra `cancelado = false`), mas
    continua visível no histórico do cliente, marcado "Cancelado". O CSV ganhou a coluna `cliente_celular`: o vínculo com
    o cadastro manual agora tenta por celular antes do nome (mais confiável que nome exato). Teste:
    `src/lib/data/historico-importado-client.test.ts`.
  - Verificado em transação revertida contra o Supabase real (`loja-teste`); não testado com arquivo real de terceiro.
  - **Fotos dos produtos:** Gestão > Cardápio ganhou o botão "Importar fotos" — escolhe várias fotos de uma vez e casa
    cada arquivo com um produto pelo nome (ignora extensão, acento, maiúscula/minúscula; underscore vira espaço, hífen
    fica), sem precisar subir uma por uma (pensado pros 83 produtos citados no relatório). Lógica pura em
    `src/lib/cardapio/fotos.ts` (`casarFotosComProdutos`); produto sem arquivo correspondente, ou nome repetido entre
    produtos (ambíguo), fica fora e aparece no relatório depois de importar, pra completar à mão. Usa o upload que já
    existia (`uploadImagemProdutoSupabase`) + `atualizarImagemProdutoSupabase` (só a foto, sem mexer em mais nada do
    produto). Não é uma galeria reutilizável (cada foto é 1 upload ligado a 1 produto, sem reaproveitar entre produtos
    diferentes) — ficou de fora por ser bem maior; pedir separado se precisar. Teste: `src/lib/cardapio/fotos.test.ts`.
    Verificado o `update` contra o Supabase real (transação revertida); upload em si (Storage) não exercitado aqui.
  - **Correção (29/12, achada ao revisar):** o histórico importado só entrava em Relatórios/Produtos/Margem/Resultado/
    Fichas dentro dos mesmos 90 dias dos pedidos reais — migração de outro sistema costuma ser bem mais antiga que isso,
    então quase nada aparecia. `getHistoricoImportadoParaRelatorio` perdeu o corte de 90 dias (o volume é só o que foi
    importado, não cresce sozinho); Relatórios, Produtos e Margem ganharam o período "Tudo" no seletor (`?dias=tudo`)
    pra realmente ver essa venda antiga. Resultado (Financeiro) e Fichas continuam só até 90 dias — não são o foco
    principal de "ver venda antiga" e mexer neles tem mais risco (Resultado já tem seletor de mês próprio). Verificado
    com pedido importado de 400 dias atrás, em transação revertida na `loja-teste`.
  - **Frete e desconto separados no histórico (29/12, publicado):** CSV ganhou as colunas opcionais `frete`/`desconto`
    (1 vez por pedido, não por item); `pedidos_importados.frete`/`desconto` (migration `2027-01-34`, aplicada);
    `valor_total` do pedido = itens + frete − desconto, igual ao checkout real. Em Relatórios/Margem entram como
    `taxa_entrega`/`cupom_desconto` do pedido (mesmos cartões "taxa de entrega" e "desconto dado" dos pedidos reais).
    Teste: `src/lib/data/historico-importado-client.test.ts`. Verificado gravando de verdade (rollback) na `loja-teste`.
  - **Correção (29/12, bug real achado antes de importar em massa o BigDim): preço com ponto decimal (ex. "25.90") era lido
    como R$ 2.590,00, inflando o valor 100x.** `numeroDigitadoLocal` (`historico-importado-client.ts`, usado em preço, valor
    total, frete e desconto) tratava QUALQUER ponto como separador de milhar; corrigido pra seguir a mesma regra de
    `numeroDigitado` (`src/lib/numero.ts`): com vírgula, ponto é milhar; sem vírgula, ponto com 1-2 casas é decimal. Testado
    com os dois formatos (25.90 e 25,90) e com milhar+vírgula (2.590,00). Conferido no banco: nenhum histórico real foi
    importado ainda (`pedidos_importados` vazia na produção) — o bug não chegou a distorcer faturamento de ninguém.
  - **Ranking de clientes (29/12, publicado):** não virou tela nova — a tabela de Gestão > Clientes já junta site +
    integrações + cadastro manual numa lista só, e já tinha "Ordenar por: Maior gasto" (renomeado pra "Ranking: maior
    gasto"). O que faltava: cliente manual com histórico importado vinculado sempre aparecia com total gasto e pedidos
    ZERADOS (só contava pedido real/iFood), então não entrava no ranking por gasto. Corrigido: `totalGastoDe`/
    `pedidosDe`/`ultimaCompraDe` (`ClientesView.tsx`) agora somam o histórico importado não cancelado desse cliente
    manual. Exportar CSV de Clientes também reflete. Verificado na `loja-teste` (rollback): cliente manual com 2
    pedidos importados (R$ 83 no total) soma certo.

## Importação de clientes/histórico: cabeçalho reconhecido por IA (29/12/2026) — publicado em 29/12

Problema real (relato do dono via WhatsApp, testando um arquivo de 538 clientes e 7.921 pedidos do BigDim): o arquivo não vinha
com um cabeçalho que batesse com os nomes aceitos. Agora, quando falta uma coluna OBRIGATÓRIA (nome do cliente na importação de
clientes; data e nome do cliente no histórico), em vez de só recusar o arquivo, `lerCsvInteligente` (`src/lib/importacao/
ler-csv-inteligente-client.ts`) manda o cabeçalho + até 6 linhas de exemplo pra `/api/importacao/mapear-colunas`, que pede pra
IA (mesma OpenAI do Assistente, `src/lib/importacao/mapear-colunas.ts`) achar a coluna certa pelo NOME e pelos DADOS (ex.: uma
coluna "Fone" cheia de números de 11 dígitos é celular, mesmo sem se chamar "celular"). Se mesmo a IA não achar uma coluna
obrigatória, mostra um aviso em português dizendo como o cabeçalho deveria ser, em vez de falhar calado. Conta no teto diário
do Assistente (`agente_uso`, tipo "mensagem"); sem `OPENAI_API_KEY` cai no comportamento de antes (exige o cabeçalho certo).
`src/lib/csv.ts` ganhou `indicesDeCabecalho`/`linhasPorIndice` (usados tanto pelo caminho normal quanto pelo da IA) — não quebra
quem já usava `lerCsvComCabecalho`. Nada testado com arquivo real do BigDim ainda (só `tsc`/`eslint`/vitest, 112/711 passando).

## Causa real achada: "botão não reage" na importação (29/12/2026) — publicado em 29/12

Investigando os relatos da migração BigDim (cadastro manual de cliente com nome repetido "não faz nada, sem erro"; botão
"Importar clientes (CSV)" "anexa o arquivo e nada acontece, sem prévia, sem confirmação, sem erro"), achei a causa real: os
dois fluxos terminavam num `window.confirm(...)` nativo antes de gravar. `window.confirm`/`alert` ficam MUDOS (o navegador
cancela sozinho, sem lançar erro) dentro de um navegador automatizado/de teste — por isso "nada acontecia, sem erro
nenhum": o fluxo parava exatamente no confirm. Troquei os 4 `window.confirm` dos fluxos de Clientes pelo diálogo já existente
`ConfirmarExclusao` (`src/components/admin/teifood/confirmar-exclusao.tsx`, componente genérico apesar do nome, já usado pra
excluir promoção/campanha/cliente): `ClientesView.tsx` (cliente manual duplicado ao salvar; CSV "Importar clientes" na própria
tela) e `ImportacaoView.tsx` (`/gestao/clientes/importacao`: "Importar clientes" e "Desfazer" lote). **Ainda sobram outros
`window.confirm` no resto do app** (Cardápio, Compras, Contas, Integrações iFood/99Food, Pagamentos, WhatsApp) com o mesmo
risco em teste automatizado — não trocados agora por não serem os relatados; trocar se aparecer o mesmo sintoma neles.
Nada testado logado no navegador (só `tsc`/`eslint`/vitest, 715 passando) — o diálogo próprio deve também funcionar normal
pra gente real, exatamente como o de excluir cliente já funciona.

**Colunas do CSV documentadas na tela (29/12, mesmo dia):** relatório da migração BigDim também apontava "sem modelo/colunas
documentadas na tela" como falha grave. `/gestao/clientes/importacao` ganhou, em cada bloco (Clientes e Histórico), um
"Ver colunas aceitas (qualquer ordem)" que lista toda coluna aceita, a(s) obrigatória(s) marcada(s) e os nomes alternativos
(aliases), além do CSV-modelo baixável que já existia. `COLUNAS_CLIENTES`/`COLUNAS_HISTORICO` (em `ImportacaoView.tsx`) são a
única fonte: tanto o texto da tela quanto a chamada a `lerCsvInteligente` usam a mesma lista, então a tela nunca promete uma
coluna que o código não aceita de verdade.

## Redesenho pelos modelos (28/12/2026) — publicado em 28/12
Telas do painel, cliente e acesso refeitas sobre os 59 modelos do dono, sem mudar banco, API, pagamento ou fluxo de pedido. Novo: `/gestao/avisos` (lista o que `/api/avisos` já devolvia) e `components/ui/PainelAcesso.tsx` (entrar e recuperar senha). Desvios de propósito: barra do cliente só com ícones; sem textos de apoio; sem "marcar como lidos", "12 pedidos, cliente desde" nem interruptor de canal (não há dado); sugestões do assistente só preenchem o campo (algumas mudanças valem na hora). Conferido só em modo demonstração.

## Super admin: vendas por loja (02/01/2027) — publicado e migration aplicada em 02/01

Pedido do dono: enxergar todas as lojas que usam o sistema, vendas de cada uma e o que mais vendem, pra conhecer melhor
os clientes (lojistas). `/super-admin/vendas`: lista todas as lojas com pedidos/faturamento/ticket médio do período
(7/30/90 dias); cada linha expande e mostra mais vendidos, canal (site/iFood/balcão/…) e forma de pagamento daquela
loja. RPCs `super_admin_resumo_lojas(dias)` e `super_admin_detalhe_loja(loja_id, dias)` (security definer, checam
`is_super_admin()` por dentro — a RLS normal de `pedidos` só deixa o admin DA loja ver, então o super admin precisa
dessas funções pra ver todas de uma vez; nunca expõem linha de pedido nem dado de cliente, só números agregados).
Migration `supabase/migrations-aplicadas/2027-02-03_super_admin_vendas.sql` aplicada em produção. Testado com sessão
simulada no banco real (super admin vê as 4 lojas com dado real; outro usuário é recusado). NÃO testado logado pelo
navegador.

**Tela de detalhe por loja (02/01/2027, mesmo dia, retorno do dono: "essa visãozinha tá muito porca"):** a lista
passou a levar pra `/super-admin/vendas/[slug]`, uma página própria por loja (PageHeader, Indicadores, painéis —
sem cartão dentro de cartão), em vez do accordion inline. RPC `super_admin_detalhe_loja` ganhou `mes_atual`
(faturamento/pedidos do mês corrente, calendário, fuso de São Paulo — fixo, não muda com o período escolhido) e
`por_dia` (série diária do período 7/30/90, um dia por `generate_series`, pra um gráfico de barras tipo o de
Relatórios). Migration `2027-02-04_super_admin_detalhe_loja_por_dia.sql` aplicada e testada com dado real (AÇAÍ:
mês corrente bateu com a soma dos dias do período de 7 dias). NÃO testado logado pelo navegador (só `tsc`/`eslint`/
`vitest`).

## Proporção das cores (28/12/2026), vale sobre o que diz antes sobre botão e navegação em café

Pedido do dono: menos marrom. Mostarda (`--mv-botao`, texto café) é a cor de AÇÃO, um botão principal por tela; os demais são `outline`.
Café fica em texto, ícones, logo, avatar e liga/desliga, nunca em bloco grande. Item de menu ativo: mostarda claro com barra de 3px; aba: sublinhado mostarda;
filtro selecionado: mostarda claro. Barras inferiores do celular são claras. `.tema-cafe` (landing) redefine `--mv-botao` para continuar como era.

## Item da negociação de cancelamento parcial do iFood (28/12/2026) — publicado e migration aplicada em 29/12/2026

O iFood não tem "trocar item": o que existe é negociação de CANCELAMENTO (total, parcial, por atraso ou durante o preparo — já
implementado desde dezembro, ver "iFood Shipping"/Fase 4C). Quando é cancelamento PARCIAL (`action: PARTIAL_CANCELLATION`), o
evento HSD traz `metadata.metadata.item`/`garnishItems` (ids do pedido); a tela de Pedidos mostra qual item/complemento
o cliente quer cancelar (nome + quantidade + motivo), em vez de só "cliente pediu para cancelar". `src/lib/ifood/disputa-itens.ts`
(puro, resolve o id do iFood pro nome via `pedido_itens.origem_item_id`/`opcoes[].id_externo`) + `src/lib/data/disputas-resolver.ts`
(busca os itens do pedido e resolve, serve server e client). Migration `migrations-aplicadas/2027-01-23_disputa_itens_cancelamento_parcial.sql`
(`ifood_disputas.itens` jsonb + `ifood_registrar_disputa` grava). Teste: `src/lib/ifood/disputa-itens.test.ts` + `disputa-mapper.test.ts`
(ambos passando). Nunca testado com negociação real.

## Duplicar produto e IA mais presente (29/12/2026) — publicado e migration aplicada em 29/12/2026

- **Duplicar produto:** item "Duplicar" no menu do produto e no editor do Cardápio. Copia nome (`"<nome> (cópia)"`), preço/tamanhos,
  descrição, foto e complementos; nunca copia vínculo com o iFood. `duplicarProdutoSupabase` em `src/lib/data/produtos-admin.ts`. A
  mesma ação virou ferramenta do Assistente (`duplicar_produto`, com cartão de confirmação, em `src/lib/assistente/acoes.ts`).
- **Assistente mais presente:** banner "Conversar com a IA" (`SugestaoAssistente.tsx`) aparece sozinho ao abrir "Nova promoção"
  (Promoções) e "Repor" estoque (Estoque), já com uma mensagem de contexto; tocar abre o chat (`Assistente.tsx`) e manda essa
  mensagem na hora, sem o lojista repetir o que quer. Cadastrar produto ganhou ferramenta nova pro Assistente agir de verdade:
  `registrar_entrada_estoque` (soma ao saldo de um produto com estoque ligado; executa na hora, como pausar produto).
- **Foto do prato preenche o cadastro:** no diálogo "Cadastrar produto", botão "Usar foto do prato" manda a foto pra
  `/api/assistente/foto-produto` (visão da OpenAI, mesmo modelo `ASSISTENTE_MODELO`) e preenche nome, categoria, descrição e
  preço sugerido (só sugestão: nada é salvo até o lojista tocar em "Cadastrar produto"); a própria foto vira a foto do produto.
  Migration `supabase/migrations-aplicadas/2027-01-24_assistente_uso_foto.sql` (deixa `agente_uso.tipo` aceitar `'foto'`, pro teto
  diário contar).
- Nada testado contra a OpenAI real (nem a visão, nem a ferramenta de estoque). `tsc` e `eslint` passam limpos.
- **Relatório de limitações (29/12, migração real da loja AÇAÍ do BigDim):** `docs/relatorio-limitacoes-bigdim-29-12.md`. Em andamento, item por item:
  1. Duplicar: corrigido (ver abaixo). 2. Cupom com código em R$ fixo até R$500 e com código JÁ EXISTE (`CuponsCodigo.tsx`), só não estava em Promoções — Promoções agora linka pra Marketing > Fidelidade.
  3. Copiar grupo de complementos de outro produto: feito (`ComplementosEditor.tsx` ganhou um seletor "Copiar grupo de outro produto…", nos dois diálogos de Cardápio).
  7. Endereço no cadastro manual de cliente: feito e migration aplicada em produção (`clientes_manuais.endereco`, `supabase/migrations-aplicadas/2027-01-25_clientes_manuais_endereco.sql`).
  10. Aviso falso de preço: causa real encontrada — os campos de preço do Cardápio (produto, tamanho, opção de complemento) eram `<input type="number">` com `Number(...)`; em celular/teclado que digita vírgula
  (padrão BR, ex. "29,99"), isso vira `NaN`/vazio e acusa erro mesmo com o campo parecendo preenchido. Trocado pra texto + `inputMode="decimal"` com o parser `numeroDigitado` (`src/lib/numero.ts`, já usado em Cupons) em
  `AdminCardapioView.tsx`, `ComplementosEditor.tsx` e `produtos-admin.ts`; `validarGrupos` (`complementos.ts`) ganhou um parser próprio que aceita vírgula mas continua recusando texto inválido. `tsc`/`eslint`/vitest (675
  testes) passam limpos; não testado digitando de verdade num celular.
  12. Foto por URL: feito — "Cadastrar produto" e "Editar produto" ganharam "Ou cole o link da foto (opcional)" ao lado do upload (campo novo `imagemUrl` em `NovoProdutoInput`/`EdicaoProdutoInput`; se vier
  preenchido e nenhum arquivo for escolhido, usa o link direto como `imagem_url`, sem subir nada pro bucket). Só produto; complemento continua só upload.
  4. Importação em lote: feito por CSV (`src/lib/csv.ts`, `lerCsv`/`lerCsvComCabecalho`, aceita vírgula ou ponto-e-vírgula) — "Importar CSV" em Clientes (nome/celular/email/endereco/observacoes,
  ignora duplicado pelo nome/celular) e em Cardápio (nome/categoria/preco/descricao; só campos básicos, tamanho/complemento/foto continuam à parte depois; nome repetido é ignorado). Cardápio completo
  (tamanhos, complementos, fotos) e histórico de pedidos/vendas continuam sem importação em lote — não há API do BigDim pra puxar de lá.
  5. Frete por região/tempo por faixa: feito — cada faixa de `loja_config.faixas_entrega` ganhou `nome` (ex.: "Condomínio Vale Verde", só exibição) e `tempo_estimado_min` (opcionais, em
  `src/lib/entrega/faixas.ts`); Configurações > Entrega tem os dois campos por faixa; a cotação (`cotarEntrega`) devolve `nome_faixa`/`tempo_estimado_min` e o resumo do pedido mostra os dois
  quando preenchidos (senão continua no "tempo extra" geral da loja). Sem migration (campo dentro do jsonb que já existia).
  6. Pix na entrega: feito e migration aplicada em produção — nova forma `pix_entrega` em `FORMAS_NA_ENTREGA` (`src/lib/pagamento/na-entrega.ts`, ícone do Pix reaproveitado em
  `IconePagamento.tsx`); `supabase/migrations-aplicadas/2027-01-26_pix_na_entrega.sql` (`loja_config.na_entrega_formas` e `pedidos.pagamento_metodo_check` aceitam o valor novo;
  `pedido_registrar_recebimento` atualizada). Sem integração com o gateway: é só mais uma forma marcável, igual dinheiro/vale, sem desconto automático.
  8. Limite de repetição por opção: feito e migration aplicada em produção — `produto_opcoes.limite_repeticao` (opcional, por opção, além do máximo do grupo), campo no editor de
  complementos, checagem no carrinho do cliente (`ProdutoDetalhe.tsx`) e no servidor (`_criar_pedido_core`, dentro do loop de opções escolhidas; `supabase/migrations-aplicadas/
  2027-01-27_limite_repeticao_opcao.sql`). Atenção: mudou a definição de `_criar_pedido_core` (acrescentou a checagem), então `supabase/tests/insumos/rodar.mjs` (que compara o md5 da
  função contra `DEFINICAO_PRODUCAO_MD5`) vai precisar de um `DEFINICAO_PRODUCAO_MD5` novo na próxima vez que rodar — ainda não atualizado.
  9. Performance ao salvar produto grande: feito — `salvarComplementosSupabase` gravava grupo por grupo e opção por opção, um de cada vez (`await` sequencial); agora cada grupo, e dentro
  dele cada opção, grava em paralelo (`Promise.all`), bem mais rápido com 50-100+ opções. Rascunho recuperável: "Cadastrar produto" salva o que foi digitado no localStorage do aparelho a
  cada meio segundo (nome/categoria/preço/descrição/tamanhos/grupos; a FOTO não sobrevive, não dá pra guardar um `File` ali) e oferece de volta se a aba fechar/travar no meio do
  preenchimento; some depois de cadastrar com sucesso. Nada testado com 100+ opções reais nem com uma queda de sessão de verdade.
  11. Reordenar categorias/produtos/grupos: CONFIRMADO que não existe (item do relatório original só suspeitava) — categoria segue uma ordem fixa (categorias padrão, depois as que o
  lojista criou, nessa ordem de criação) e produto dentro da categoria ordena por mais vendido, sem arrastar nem campo de ordem manual pelo lojista. NÃO feito: implementar isso é uma
  feature de arrastar-e-soltar própria (ordem manual por categoria/produto/grupo), maior que as outras e sem pedido explícito do dono ainda — fica pro próximo item de verdade do plano, não
  deste relatório.
- **Correção (29/12, relato real de uso):** editar um produto (nome/preço) às vezes "não salvava" e duplicar às vezes saía cortado (poucos grupos). Causa: cada passo da edição (dados básicos, tamanhos, complementos) grava
  numa chamada separada, sem transação única; quando um passo do meio falhava, o código de volta jogava a TELA inteira pro estado antigo, mesmo que os passos anteriores já tivessem gravado no banco — parecia que nada
  salvou, mas em parte tinha salvo. `onEditar` (`AdminCardapioSupabase.tsx`) agora aplica cada passo que deu certo e avisa exatamente qual não salvou, sem fingir que desfez o que já está no banco. `duplicarProdutoSupabase`
  agora apaga o produto novo se tamanhos/complementos falharem no meio, pra nunca sobrar uma cópia pela metade. `tsc`/`eslint` passam limpos. Verificado em 29/12 contra o Supabase real (`loja-teste`, transação revertida): 15 grupos ×
  8 opções (120 linhas) gravam de uma vez, sem truncar nem esbarrar em limite do banco — a causa do "poucos grupos" do relatório era mesmo a sequência/rollback de tela já corrigida, não um limite de banco. Ainda sem reprodução ao vivo do
  erro original pelo navegador (produto com 100+ opções, sessão caindo no meio).

## Preço zero em produto/tamanho (29/12/2026) — publicado e migration aplicada em 29/12
Pedido do dono: liberar R$ 0,00 no preço do produto (sem tamanho) e de cada tamanho (ex.: item cortesia/brinde do cardápio). `produtos.preco` já aceitava `>= 0` no banco; só faltava
no client (`AdminCardapioView.tsx`, cadastro e edição, trocado de `> 0` pra `>= 0`) e em `produto_tamanhos.preco`, que exigia `> 0` no banco — migration `2027-01-28_preco_zero_produto.sql`
aplicada. Preço 0 em complemento/opção já era permitido antes (sem mudança ali). Cálculos de margem/promoção já tratavam preço 0 sem dividir por zero (retornam `null`/recusam promoção).
A importação em lote por CSV (item 4) continua exigindo preço > 0 (preço ausente num CSV normalmente é erro de digitação, não item grátis de propósito); se quiser CSV com item grátis, pedir
separado. iFood Catalog (`catalogo-escrita.ts`/`preco-status.ts`) também segue exigindo preço > 0 pra exportar: produto grátis fica só local, não é enviado ao iFood (o iFood provavelmente
recusaria um preço 0 de qualquer forma; não testado). Nada testado com pedido real de item grátis.

## Desconto por forma de pagamento na entrega (29/12/2026) — publicado e migration aplicada em 29/12

Relatório TeiFood x BigDim, item 6. Configurações > "Pagar na entrega ou retirada": campo de % opcional ao lado de cada forma marcada
(`loja_config.na_entrega_descontos`, jsonb forma→percentual). `pedido_confirmar_na_entrega` desconta o total ANTES de conferir o troco
(troco cobre o valor já com desconto, não o cheio); `pedidos.desconto_forma_pagamento` guarda quanto foi abatido, pra relatório/comanda.
Cliente vê o % no botão da forma e o total com desconto na confirmação e na barra de pagar. `totalComDescontoNaEntrega` (puro, testado)
em `src/lib/pagamento/na-entrega.ts`. Testado em transação revertida na `loja-teste` (Pix 2% e dinheiro com troco). Itens 5 e 7 do mesmo
relatório (formas de pagamento configuráveis e vale-refeição por marca) JÁ existiam antes deste relatório — não eram bug.

## Flags por promoção: aceita cupom e entrega grátis (29/12/2026) — publicado e migration aplicada em 29/12

Relatório TeiFood x BigDim, item 9. Gestão > Promoções: cada promoção ganhou dois toggles, "Aceita cupom" (`promocoes.permite_cupom`,
padrão ligado) e "Entrega grátis" (`promocoes.frete_gratis`, padrão desligado). O preço riscado direto no produto já existia (desde a
Fase 6); isso só acrescenta as duas flags. "Aceita cupom" desligado bloqueia cupom, código e cashback em QUALQUER pedido que tenha um
item dessa promoção (`_promocao_bloqueia_cupom`, checado em `cupom_aplicar`/`cupom_codigo_aplicar`/`cashback_aplicar`, usa
`pedido_item_promocoes.promocao_id` pra saber qual promoção valeu em cada item). "Entrega grátis" zera a taxa de entrega direto no
trigger `_promocao_vincular_item` (não mexe em `_criar_pedido_core`: menor risco). Cliente vê o selo "Entrega grátis" junto do -X% no
cardápio (`Produto.frete_gratis_promocao`, só exibição; o servidor decide de verdade). Testado em transação revertida na `loja-teste`
(pedido com entrega saiu com taxa zerada e promoção vinculada; cupom tentado depois voltou `cupom_desconto = 0`, bloqueado).

## Impressão: complemento destacado na comanda (29/12/2026) — publicado em 29/12

Relatório TeiFood x BigDim, item 12. "Imprimir automático ao aceitar" e "duas vias" JÁ existiam (impressão automática já espera o
aceite do pedido a receber na entrega; "Cópias" em Gestão > Impressão já vai até 3) — não eram bugs, só não foram achados. O que
faltava: complemento ("+ bacon") saía bem menor que o resto da comanda, fácil de passar batido na cozinha. Novo toggle "Destacar
complementos" em Gestão > Impressão (`ConfigImpressao.complementosDestacados`, padrão ligado, por aparelho/localStorage, sem
migration): liga negrito e tamanho igual ao item, tanto na comanda HTML (`.obs-grande` em `comanda.ts`) quanto na térmica ESC/POS
(`escpos.ts`). Testado com vitest (comanda com e sem a flag); não testado numa impressora física.

## Papéis da equipe: dono, gerente, atendente (29/12/2026) — publicado e migration aplicada em 29/12

Relatório TeiFood x BigDim, item 13. Gestão > Configurações > Equipe: dono convida (link assinado, mesmo padrão do convite de
lojista), vê a lista, troca papel e remove; gerente/atendente só se veem. `loja_admins.papel` (dono/gerente/atendente, padrão
'dono' — ninguém que já existia mudou). **Escopo do que "atendente não vê" nesta 1ª versão: só transações (`transacoes`) e as
credenciais do gateway (`configuracoes_pagamento_secretas`), via RLS (`is_admin_financeiro_da_loja`); e só preço de produto/
tamanho (`produto_opcoes`, promoções, cupons, extratos, fichas/custos, contas a pagar, resultado do mês e `loja_config` INTEIRO
continuam abertos pro atendente — pausar/abrir a loja usa `loja_config`, por isso essa tabela não foi tocada).** Preço: trigger
`_bloquear_preco_atendente_produtos/tamanhos` BLOQUEIA (não só esconde) cadastrar produto novo ou mudar preço existente pro
atendente; pausar/reativar (`ativo`, `disponivel_hoje`) continua liberado, porque não mexe em preço. No app: `papelDaLoja`/
`bloquearAtendente` (`src/lib/data/perfil.ts`), papel entra no `GestaoProvider` e esconde o grupo Financeiro + "Pagamentos" do
menu (`nav.ts`); páginas de Finanças/Relatórios/Desempenho/Pagamentos têm guarda no servidor (redireciona pro Início), não só
o menu escondido. No Cardápio (`AdminCardapioView.tsx`), além do banco: pro atendente o botão "Cadastrar produto" some (cadastro é bloqueado por
inteiro), e no diálogo de editar o campo de preço e o preço de cada tamanho ficam desabilitados, com "Adicionar tamanho"
escondido (adicionar tamanho novo também é um insert, bloqueado). Preço de complemento/opção (`produto_opcoes`) e o assistente
de IA (que usa a sessão real do lojista, então já esbarra no mesmo gatilho do banco) continuam fora dessa 1ª passada de UI. Equipe: RPCs `loja_equipe`/
`loja_equipe_mudar_papel`/`loja_equipe_remover` (só dono chama; nunca deixa a loja sem nenhum dono). Testado em transações
revertidas na `loja-teste` com usuário real (não como `postgres`, que ignora RLS): atendente bloqueado em preço/insert/
financeiro, dono intacto, ninguém se auto-promove. Migration em 3 passos porque a 1ª tentativa de `revoke ... from anon` não
bastou — função nova ganha `execute` pra `PUBLIC` (não só anon/authenticated): revogar precisa ser `from public`.

**Papel "operador": gestor de pedidos simplificado (31/12/2026)** — publicado, migration `2027-02-02_papel_operador.sql`
aplicada. Pedido do dono depois de comparar com o Gestor de Pedidos do BigDim (vídeo mostrando a tela enxuta de lá, bem mais
simples que o painel completo). Mais restrito que o atendente: as mesmas travas de hoje (sem financeiro via
`is_admin_financeiro_da_loja`, sem mexer em preço via `_bloquear_preco_atendente_produtos/tamanhos`) agora também valem pra
ele (`not in ('atendente','operador')` nas duas funções). No menu (`gruposNav` em `nav.ts`), operador só vê: Pedidos,
Produção, Cardápio, Acréscimo de tempo (tela nova e enxuta, `/gestao/tempo-entrega` + `TempoEntregaView.tsx`, só o campo de
minutos — não abre a tela cheia de Ajustes > Entrega, que tem faixas/zonas/raio), Relatórios e Impressão (direto, sem passar
por Ajustes da loja). "Ajustes da loja" some do menu de conta pro operador. **Guarda no servidor nas telas financeiras
(31/12/2026, fechado):** `bloquearAtendente` virou `bloquearPapel(lojaSlug, lojaId, [...papéis])`, com um atalho novo
`bloquearFinanceiro` (bloqueia atendente E operador) usado em `financas/layout.tsx`, `pagamentos/page.tsx` e
`desempenho/page.tsx` (antes só bloqueava atendente — operador conseguia abrir essas 3 telas digitando a URL direto).
`relatorios/layout.tsx` continua só com atendente bloqueado (operador tem Relatórios no próprio menu, de propósito).
`equipe/page.tsx` ganhou guarda própria (só operador: `bloquearPapel(..., ["operador"])`) porque a RPC `loja_equipe`
devolve nome+e-mail de TODO MUNDO que administra a loja pra qualquer admin — testado contra o banco real (sessão
simulada do papel operador) e confirmado o vazamento antes da guarda; gerente/atendente continuam vendo a lista (sem
mexer em ninguém), como já era, decisão não mexida. **Resto das telas fora do menu do operador (Clientes, Compras,
Ajustes da loja genéricos etc.) continua sem guarda de rota — decisão mantida**, porque não são dado sensível (preço e
financeiro já travam no banco) e travar TODAS exigiria um guard central por prefixo (maior, não pedido desta vez).
**Convite: cards de papel redesenhados (31/12/2026):** os 3 cards (Gerente/Atendente/Operador) eram um grid de 3
colunas apertado (ruim no celular); viraram uma lista empilhada e larga (mesmo layout em desktop e celular, com
"respiro"), com um rádio-círculo de seleção. Ganhou uma PRÉVIA AO VIVO do menu que aquele papel vai ver
(`gruposNav(lojaSlug, papelConvite)`, a mesma função que monta a barra lateral de verdade — nunca uma lista digitada à
parte, que desatualizaria), e, só pro Operador, uma linha explicando por que "Acréscimo de tempo" e "Relatórios" ficam
no menu dele (são só operacionais, sem preço nem financeiro).
**Testado de verdade (31/12/2026):** criado e removido um usuário real de teste na `loja-teste` (conta descartável
`operador-teste-31dez@teifood-interno.com`, apagada depois), com sessão simulada (`set_config('request.jwt.claims',
…)`, não como `postgres`): `admin_papel_da_loja` devolve `'operador'` pra esse usuário (confirma que
`papelDaLoja()`/as guardas novas vão funcionar pra ele), `is_admin_financeiro_da_loja` = false, e a RPC `loja_equipe`
devolveu nome+e-mail de todo mundo (prova do vazamento corrigido pela guarda nova). **NÃO testado: login de verdade
pelo navegador** — este ambiente de desenvolvimento não tem as credenciais reais do Supabase (só o projeto na
Vercel/produção tem), então não dá pra abrir uma sessão de navegador autenticada de verdade aqui; a validação do
servidor foi por simulação de RLS, que é a mesma regra que as páginas usam.
**Sirene (som de pedido novo) virou liga/desliga por aparelho**, pra toda a equipe, não só operador — igual ao interruptor
do BigDim (`src/lib/pedidos/sirene.ts`, localStorage por loja; switch na barra lateral e no "Mais" do celular,
`app-shell.tsx`; `AdminRealtimeAlerta.tsx` confere antes de tocar).
Equipe (`EquipeView.tsx`, `equipe-admin.ts`, rota `/api/equipe/convidar`, `loja_equipe_mudar_papel`) e convite
(`src/lib/loja/convite.ts`) aceitam o papel novo. **Testado em transações revertidas na `loja-teste`, com sessão simulada de
usuário real** (`set_config('request.jwt.claims', …)`, não como `postgres`): `is_admin_financeiro_da_loja` = false pro
operador, pausar/reativar produto continua liberado, mudar preço é recusado (`atendente_nao_pode_mudar_preco`),
`loja_equipe_mudar_papel` aceita `'operador'` sem erro. NÃO testado: pelo navegador de verdade (tela nova, barra inferior
com menu curto, switch da sirene).
**"Fila de Pedidos" em aba separada (31/12/2026):** item novo no menu (ícone de expandir), pra qualquer papel — abre
`/gestao/pedidos?modo=balcao` numa ABA NOVA (`target="_blank"`), o Modo Balcão que já existia (tela cheia, sem menu,
relógio e contadores grandes), pensado pro dono deixar isso ligado numa TV/tablet da cozinha enquanto o painel completo
continua aberto noutra aba/aparelho. `AdminNavItem.externo` (novo campo em `nav.ts`) marca o item pra abrir em aba nova
tanto na barra lateral quanto no "Mais" do celular. Nome ainda não validado com o dono (pode trocar depois). Sem
migration, sem tela nova de verdade (reaproveita o Modo Balcão existente). Não testado no navegador.
**Modo Balcão: Concluídos de volta (31/12/2026):** o Modo Balcão (`?modo=balcao`, `AdminPedidosView.tsx`) tirava a
coluna Concluídos e a de Novos ficava sempre vazia (pedido pago já entra direto em Em preparo). Trocado: agora tira
"Novos" (que não serve pra TV, fica vazia o dia inteiro) e mantém "Concluídos" — 4 colunas iguais, sem rolagem
horizontal, confirmando visualmente que o pedido saiu da fila. Estado vazio de coluna ganhou um tamanho maior
(`grande`: texto grande, mais respiro) pra ficar legível de longe também quando a coluna está sem pedido. Barra de
cima já era compacta (um relógio de tamanho normal + contadores grandes, sem "relógio gigante marrom"). Testado via
Playwright contra `node scripts/demo.mjs`: TV (1920×1080) e celular (390px), pedidos de exemplo em toda coluna
(inclusive Concluídos). Não testado numa TV/tablet físico de cozinha.

## Reordenar categoria, produto e grupo de complementos (29/12/2026) — publicado e migration aplicada em 29/12
Relatório TeiFood x BigDim (29/12/2026, item 4): botões "mover pra cima/baixo" (sem drag-and-drop, funciona igual no celular) em vez de arrastar.
Lógica pura em `src/lib/cardapio/ordenar.ts` (testada): `moverNaLista` troca com o vizinho; `ordenarCategorias` aplica a ordem salva e manda categoria nova pro fim; `ordenarProdutosDaCategoria`
põe os produtos com `ordem` manual primeiro (na ordem salva), os demais depois por mais vendido; `reindexarOrdem` grava `ordem` 0..n-1 em todos os produtos da categoria ao mover um deles (a categoria
inteira vira manual a partir daí). `produtos.ordem` (nullable) e `loja_config.ordem_categorias` (jsonb) — migration `2027-01-29_ordenar_cardapio.sql` (`produto_grupos.ordem` já existia e já era
respeitado no carregamento/salvamento; só faltava o botão no editor). Os botões de mover só aparecem na visão sem filtro/busca em Cardápio (senão a reindexação ignoraria o que está escondido).
Grupo de complementos: botões no `ComplementosEditor.tsx`, reordenam o rascunho local (persistem no próximo salvar, igual já funcionava pro array de opções). Nada testado logado no navegador.

## Títulos dos cartões de Entregas sem caixa alta (31/12/2026) — publicado em 31/12

Reclamação do dono: "AGUARDANDO COLETA", "EM ROTA", "ATRASADAS", "ENTREGUES HOJE", "TEMPO MEDIANO" em
Gestão > Entregas ficavam em CAIXA ALTA (classe `uppercase` do componente genérico `Indicadores`, usado em
mais 15 telas — Clientes, Caixa, Relatórios, Frete, Fichas etc.). Só nessa tela, não nas outras (nenhum pedido
de redesenho geral): `Indicadores` ganhou a prop `caixaAlta` (padrão `true`, preserva todas as outras telas),
e `CentralEntregas.tsx` passa `caixaAlta={false}`. Testado: `tsc`/`eslint`/`vitest` (736 testes) limpos,
conferido na demonstração (mobile e desktop).

## Aba/tela de impressão renomeada (31/12/2026) — publicado em 31/12

Reclamação do dono: "Este aparelho" (aba de Ajustes, item no menu do avatar) não dizia o que tinha dentro
(impressora térmica/QZ Tray/comanda) — difícil de achar. Renomeado pra "Impressão" nos 3 lugares (aba de
Ajustes, item do menu do avatar, título da página; a busca Ctrl+K e a barra lateral usam a mesma lista, então
atualizam sozinhas), com uma linha de descrição abaixo do título explicando que é a configuração deste
aparelho. Rota (`/gestao/impressao`) e tudo o mais continuam iguais. Testado: `tsc`/`eslint`/`vitest` (736
testes) limpos, conferido na demonstração.

## Menu "Ajustes rápidos" na fila de Pedidos (31/12/2026) — publicado em 31/12

Botão "Ajustes rápidos" em Gestão > Pedidos (ao lado de "Modo balcão"): menu com atalhos pro dia a dia
sem sair da fila — Impressão, Cardápio (pausar/reativar), Frete e margem, Acréscimo de tempo e
Horário/abertura da loja (lista em `AJUSTES_RAPIDOS`, `AdminPedidosView.tsx`). Cada item abre um modal
grande (`Dialog`) com um `<iframe>` da tela real de Gestão — **só o conteúdo**, sem duplicar o
cabeçalho/menu lateral: o `AppShell` ganhou um modo embutido (`?embutido=1` na URL), que some com
header/sidebar/barra inferior e mostra só o `<main>`; sem o parâmetro, a navegação normal não muda em
nada. Testado via Playwright contra `node scripts/demo.mjs`. Não testado no celular nem logado com
dado real.

## Impressão: tamanho da fonte, colunas e prévia desligada por padrão (31/12/2026) — publicado em 31/12

Pedido do dono depois de comparar com a tela "Configurar Impressão" de um sistema de referência (foto
com campos de fonte/margens/colunas/setores). Criados na tela de Impressão: **"Tamanho da fonte"**
(Normal/Grande — no Grande, ESC/POS desenha cada caractere com o dobro da largura/altura,
`e.size()` em `escpos.ts`) e **"Colunas"** (ajuste manual de quantos caracteres cabem numa linha;
vazio = automático). `colunasAutomaticas` (`construir-comanda.ts`) já baixa a automática pela metade
quando a fonte é Grande, senão o texto passaria da borda do papel — por isso a prévia em HTML
(`comanda.ts`) NÃO precisa de nenhum multiplicador extra pro "Grande": o tamanho da fonte na tela já
vem só da conta `largura ÷ colunas`, e colunas (automática ou manual) já reflete o modo escolhido.
**Bug real achado testando antes de publicar:** a 1ª versão aplicava um `*2` extra na prévia HTML só
por causa do "Grande", em cima da fonte que o `colunas` reduzido já tinha dobrado sozinho — dobrava
duas vezes e cortava o texto na tela mesmo com as colunas já ajustadas. Corrigido removendo o `*2`
(ver acima: só o `colunas` decide o tamanho da fonte na prévia).
Setores de impressão (Delivery/Local/Mesas/Notas Fiscais/Garçom) do sistema de referência NÃO foram
criados — o Trailler não tem mesas/garçom (decisão antiga) nem fluxo de impressão separado por tipo de
pedido; e o campo "Rodapé" também ficou de fora (foi removido a pedido do dono antes, ver "App no
celular" mais abaixo — confirmar com ele antes de recriar).
**"Mostrar previsão de retirada" passou a vir DESLIGADA por padrão**, inclusive nos aparelhos que já
tinham essa opção ligada de antes: migração única em `lerConfigImpressao` (`config.ts`) que ignora o
valor salvo e desliga uma vez só (marca `trailler:impressao:migrou-previsao-off:<slug>` no
localStorage pra não desligar de novo a cada leitura); o lojista pode ligar de novo à vontade depois.
Testado: `tsc`/`eslint`/`vitest` (736 testes) limpos; Playwright confirmou o padrão desligado e a
prévia do "Grande" cabendo certinho no papel sem cortar. NÃO testado numa impressora física nem
logado com dado real.

## Impressão: tirada a reserva pelo navegador, só QZ Tray (31/12/2026) — publicado em 31/12

Pedido do dono depois do teste real na impressora Epson: a impressão caiu pro modo de reserva (janela de
impressão do Chrome, pedindo confirmação na mão, com o texto desbotado) em vez de ir direto pelo QZ Tray.
Em vez de insistir em diagnosticar aquele aparelho, o dono pediu pra TIRAR a reserva pelo navegador do
código: agora é SÓ QZ Tray. `imprimirComanda` (`src/lib/impressao/comanda.ts`) não tem mais o iframe +
`window.print()`: sem impressora QZ escolhida em Gestão > Impressão, ou se o QZ falhar, lança erro — quem
chamou mostra a mensagem ao lojista, em vez de abrir a janela do navegador sozinho.
- `Caixa.tsx`, `PreviaComanda.tsx` e o botão "Imprimir teste" (`ImpressaoView.tsx`) agora mostram o erro na
  tela (igual o botão "Testar" já fazia) em vez de deixar cair silenciosamente pro navegador.
- `AutoImpressao.tsx` (impressão automática) passou a isolar a falha por pedido (`try/catch` dentro do
  laço): se faltar impressora, um pedido não impresso não trava os próximos da mesma fila.
- `montarComandaHtml` (a PRÉVIA em tela, usada em Gestão > Impressão e no diálogo antes de imprimir)
  continua existindo — só a impressão de verdade pelo navegador foi removida.
- A documentação do rodapé ("abra o Chrome com `--kiosk-printing`...") saiu do código: não existe mais
  esse caminho.
Testado: `tsc`/`eslint`/`vitest` (736 testes) limpos; conferido na demonstração que, sem impressora QZ
escolhida, "Imprimir teste" mostra o aviso em vez de abrir qualquer janela. NÃO testado contra o QZ Tray
de verdade (mesma limitação de sempre: sem Windows/impressora física neste ambiente de desenvolvimento).

## Impressão térmica (QZ Tray): conexão mais robusta (31/12/2026) — publicado em 31/12

Revisão geral pedida pelo dono (depois dos acertos na comanda): comparei `qz.ts` com o do DepoX, que é bem
mais maduro nesse ponto, e portei 3 consertos reais:
1. **Tentava só 1 vez e desistia na hora** (`retries: 1`): clique manual em "Imprimir" cai pro navegador se o
   QZ Tray só estiver um pouco lento pra responder (comum logo depois de abrir o programa). Agora um clique
   manual tenta por ~20 s antes de desistir (igual o DepoX); só a impressão AUTOMÁTICA (`AutoImpressao.tsx`,
   ninguém olhando) continua rápida (`{ rapido: true }`, 1 tentativa), pra nunca travar a tela por pedido.
2. **Socket meio-aberto depois de uma falha:** uma tentativa de conexão que falhasse deixava o WebSocket da
   biblioteca num estado que fazia o PRÓXIMO clique falhar igual, só resolvendo com F5. Agora desconecta antes
   de tentar de novo.
3. **Sem mensagem própria pro bloqueio do navegador:** Chrome/Edge recentes bloqueiam um site falar com
   programa local (o QZ Tray) sem permissão explícita, e falhava na hora parecendo "QZ não instalado". Agora
   detecta esse caso (`permissaoRedeLocal`) e explica como liberar (cadeado > Configurações do site > Rede
   local > Permitir).
`imprimirQz`/`imprimirComanda` ganharam o parâmetro opcional `{ rapido }` (retrocompatível, default = tentativa
completa). Testado: `tsc`/`eslint`/`vitest` (736 testes) limpos, tela de Impressão conferida na demonstração.
NÃO testado contra o QZ Tray de verdade (não tem como instalar um programa de Windows neste ambiente de
desenvolvimento) — o dono confirma clicando em "Buscar"/"Testar" normalmente.

## Comanda: impressão desbotada na térmica (31/12/2026) — publicado em 31/12

Foto mandada pelo dono de um pedido impresso de verdade: o texto saiu todo clarinho/desbotado (impressora
com cabeça ou fita gasta). Igual o DepoX já faz (comentário de lá: "térmica com fita/cabeça já gastas
imprimem o traço normal muito clarinho"), `escpos.ts` agora liga `e.bold(true)` pra TODO o texto, não só
pras linhas marcadas como destaque — negrito cobre o traço mais forte mesmo com a impressora gasta. A
prévia em HTML não muda (isso é só do papel térmico; a tela já renderiza normal/negrito certinho). Testado:
`tsc`/`eslint`/`vitest` (736 testes) limpos. NÃO testado numa impressora física de verdade (só os bytes
ESC/POS gerados) — o dono confirma no próximo pedido impresso.

## Comanda: seção "PAGAMENTO" com o que falta cobrar (31/12/2026) — publicado em 31/12

Pedido do dono (mais detalhe de pagamento, igual a notinha do iFood): depois do TOTAL, a comanda agora abre
uma seção com cabeçalho "PAGAMENTO" (em `construir-comanda.ts`, igual o DepoX já faz) antes da linha de forma
de pagamento. Pedido já pago online ganhou uma linha nova "Cobrar do cliente: R$ 0,00" (deixa explícito que
não falta nada, igual a notinha de expedição do iFood); pedido a receber na entrega continua mostrando o
valor e o troco de sempre (`textoCobrar`), sem a linha "Cobrar do cliente" duplicada. Taxas e descontos já
saíam antes do TOTAL (ver item anterior); esta rodada só organizou o bloco de pagamento em si.
Testado: `tsc`/`eslint`/`vitest` (736 testes) limpos; Playwright confirmou o "PAGAMENTO"/"Cobrar do cliente"
na prévia (Entrega e iFood). NÃO testado numa impressora física.

## Comanda: endereço em linhas separadas + taxas do iFood (31/12/2026) — publicado em 31/12

Pedido do dono (foto de uma notinha de expedição do iFood, pedindo esse nível de detalhe): dois consertos
de dado em `construir-comanda.ts`, construídos em cima do motor único do item anterior.
1. Endereço da entrega própria agora sai em linhas separadas — `End:`, `Compl:`, `Bairro:`, `Cidade: UF -
   CEP` — em vez de tudo junto numa linha só, igual a notinha de expedição.
2. **Bug real achado comparando com a foto:** taxa de entrega e taxa de serviço do iFood (`dados.taxa_entrega`/
   `dados.taxa_servico`, que o `pedido-mapper.ts` do iFood JÁ grava) só saíam na comanda quando `pedido.origem
   === "99food"` — pedido do iFood com taxa nunca mostrava, mesmo com o dado certinho no banco. Meti as duas
   linhas fora do bloco exclusivo do 99Food (que ficou só com o que é mesmo exclusivo dele: ID, localizador,
   código de retirada, talheres).
Testado: `tsc`/`eslint`/`vitest` (736 testes, novo teste cobrindo taxa do iFood) limpos; Playwright confirmou
o endereço granular na prévia. NÃO testado numa impressora física nem com pedido real do iFood com taxa de
serviço. Itens da foto NÃO replicados (fora do escopo desta rodada, por falta de dado ou feature nova):
"Primeiro pedido!" (exigiria consultar histórico do cliente), "Entrega prevista: HH:MM" (não temos esse campo
separado do "Pronto às"), footer com versão do sistema (é branding do iFood, não nosso).

## Comanda: motor único de linhas, igual à térmica/iFood (31/12/2026) — publicado em 31/12

Pedido do dono (foto comparando "a nossa" x uma notinha real do iFood): a prévia em HTML e o papel ESC/POS
eram DOIS códigos escritos à mão (`comanda.ts` em caixas flexíveis com fonte comum, `escpos.ts` em colunas
fixas) — podiam ficar diferentes, e a prévia nem usava a mesma contagem de colunas da térmica. Resultado real
visto no teste: o nome do produto quebrava numa largura diferente da térmica e SEM RECUO ("(Grande)" caía
sozinho na coluna 0, parecendo um item novo). Resolvido olhando como o DepoX (projeto irmão) faz: um motor só
(`construir-comanda.ts`, `construirLinhasComanda`) monta uma lista de linhas (texto + alinhamento/negrito/
tamanho, tipo `LinhaComanda` em `linha-comanda.ts`) a partir do pedido, em COLUNAS FIXAS (48 pro papel de 80mm,
32 pro de 58mm, `colunasPorLargura`); `escpos.ts` manda essas linhas pra térmica, `comanda.ts` desenha as
MESMAS linhas em HTML com fonte monoespaçada calculada pra caber exatamente as colunas do papel (igual ao
`navegador.ts` do DepoX) — preview e papel agora são garantidamente iguais. Quebra de nome de produto ganhou
recuo de 2 espaços na continuação (como as opções "+" e "OBS:" já tinham), pra nunca mais parecer um item
solto. Testado via Playwright contra `node scripts/demo.mjs`: exemplo "Entrega" (nome que quebra + endereço +
taxa) e "iFood" batem com a notinha real mandada pelo dono (mesmos rótulos "ITENS DO PEDIDO (n)"/"Valor dos
itens", alinhamento de preço à direita, sem linha solta). `tsc`/`eslint`/`vitest` (735 testes) limpos. NÃO
testado numa impressora física (só a prévia em HTML e os bytes ESC/POS gerados).

## Comanda: prévia antes de imprimir e rótulos unificados (31/12/2026) — publicado em 31/12

Lote 4 de um pedido maior de correção/melhoria em 4 lotes (mapa, operador e Modo Balcão já feitos antes). "Imprimir
comanda" (Pedidos e Histórico) imprimia DIRETO, sem chance de conferir — agora abre `PreviaComandaDialog`
(`src/components/admin/teifood/PreviaComanda.tsx`), o mesmo iframe de prévia que já existia em Gestão > Impressão, só
que com o pedido real em vez do exemplo sintético; o botão "Imprimir" dentro do diálogo chama `imprimirComanda` de
verdade (QZ Tray ou janela do navegador, sem mudar nada da lógica de impressão em si). A impressão automática de
pedido novo (`AutoImpressao.tsx`) continua direta, sem prévia — ela já é pra rodar sozinha, sem ninguém pra conferir.
Rótulos da tela (`DetalhePedidoCorpo`, `pedido-comum.tsx`) unificados com os do papel: "Itens" virou "Itens do pedido
(n)" e "Subtotal" virou "Valor dos itens", nomes iguais aos da comanda impressa (`comanda.ts`/`escpos.ts`).
**Bug real corrigido:** o valor de cada linha da comanda HTML (`.item`, `.total`) podia quebrar entre "R$" e o número
em telas estreitas, porque o span do valor não tinha `white-space: nowrap`/`flex-shrink: 0` dentro do flex — corrigido
em `comanda.ts` (afeta a prévia em tela e a impressão de papel igual). Testado via Playwright contra
`node scripts/demo.mjs`: abrir o Histórico, clicar num pedido, "Imprimir comanda" abre a prévia com os mesmos
rótulos do papel, valor não quebra linha, desktop e celular. `tsc`/`eslint`/`vitest` (730 testes, 18 deles de
impressão) limpos. Não testado numa impressora física.

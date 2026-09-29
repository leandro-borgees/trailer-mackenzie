# Trailler — Vila Mackenzie

Plataforma de pedidos multi-tenant (SaaS). Cada loja é um tenant isolado por
`loja_id`, acessível em `/l/[lojaSlug]/*`. Primeira loja: food truck do
Vila Mackenzie (`trailer-do-erivan`), retirada presencial, sem entrega.
O dono do food truck é outra pessoa (não o dono do projeto).

## Stack

Next.js 16 (App Router) + TypeScript + Tailwind v4 · Supabase (Postgres + Auth)
· gateway por loja: Mercado Pago ou PagBank (`loja_config.gateway_pagamento_ativo`,
código em `src/lib/pagamento`) · produção: Vercel, `https://trailer-mackenzie.vercel.app`
(deploy a cada push no `master`).

## Multi-tenant

- `lojas` é a raiz; `loja_id` está em produtos, pedidos, loja_config, etc.
- Admin de loja: `loja_admins`; super-admin: `perfis.is_super_admin` (painel `/super-admin`).
- NUNCA proteger dado só com `auth.role() = 'authenticated'` — sempre
  `is_admin_da_loja(loja_id)` ou `is_super_admin()`.
- RPCs revalidam `loja_id` no servidor; não confiar em `loja_id` vindo do client.
- Branding por loja: `lojas.cor_primaria` (`src/lib/loja/cores.ts`). Padrão das lojas
  novas: bordô `#7c1c1c`; o lojista escolhe em Gestão > Configurações (cores prontas
  ou livre). O Trailer do Erivan segue laranja `#ff7a00`.

## Banco (Supabase `Trailer Vila Mackenzie`, ref `ggixuniprvuulopbdtgs`)

Fonte de verdade = migrations do Supabase. `schema-ifood-condominio.sql` é um
snapshot ATUAL do schema (atualizar junto a cada migration).
Tabelas: lojas, loja_admins, loja_config (inclui `tempo_preparo_minutos`),
configuracoes_pagamento_secretas, perfis, perfis_mercadopago_clientes, produtos,
produto_tamanhos, pedidos (inclui `pronto_estimado_em`), pedido_itens,
push_subscriptions, clientes_loja, transacoes, campanhas, saques. RLS em todas.
`clientes_loja` e `transacoes` são mantidas por trigger em `pedidos` (app só lê).
RPCs: criar_pedido, atualizar_status_pedido (finalizar/cancelar), confirmar_pagamento_pedido
(só webhook; entra em preparo com a previsão), buscar_email_login,
criar_loja, atualizar_branding_loja.
Projeto pode estar pausado (limite do plano free) — reativar antes de
investigar como bug.
**A loja de produção já tem produtos reais e gateway em PRODUÇÃO configurado:
nunca criar pedido/cobrança de teste sem autorização explícita.**

## Fluxo do pedido

Status: `aguardando_pagamento` → `em_preparo` → `finalizado`
("Pronto para retirada" pro cliente) ou `cancelado`. O pedido pago JÁ ENTRA em
`em_preparo` (`confirmar_pagamento_pedido` também grava `pronto_estimado_em`);
não há etapa de aceite. `recebido` só existe em pedidos antigos (a UI trata como
em preparo). Pedido só aparece pro admin depois de pago. Navegar/montar carrinho
é livre; login só antes do pagamento. Admin: fila só com Em preparo/Prontos,
alerta sonoro no pedido novo e impressão de comanda 80 mm (`src/lib/impressao`),
manual ou automática por aparelho. Impressão: se o aparelho tiver o QZ Tray
instalado e uma impressora escolhida em Gestão > Impressão, imprime direto nela
via ESC/POS (`src/lib/impressao/escpos.ts` + `qz.ts`, mesmo padrão do DepoX —
`Documentos\app-deposito\src\lib\impressao\qz.ts`), sem abrir janela nenhuma.
Sem QZ configurado (ou se a impressão via QZ falhar), cai pro modo antigo:
janela de impressão do navegador (`--kiosk-printing` pra pular a janela).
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
- Testado em produção: só Pix (MP). Cartão (MP) e PagBank ainda não.

## Financeiro / carteira digital (planejado, decisão do dono do projeto)

O dono do projeto (não o do food truck) vai implementar uma carteira digital
própria na arquitetura do sistema — os lojistas passam a ter saldo dentro do
próprio Trailler, em vez de só configurar credenciais de um gateway externo.
Por causa disso, **a tela de configuração de gateway (antiga `PagamentosView`,
menu "Pagamentos") foi removida** — não existe mais UI pra trocar token do
Mercado Pago/PagBank; pra mudar credencial hoje em dia é direto na tabela
`configuracoes_pagamento_secretas` via Supabase. O código de leitura/escrita
dessa config continua em `src/lib/data/pagamentos-admin.ts`, só sem tela.
O menu (mesma rota `/gestao/pagamentos`) virou **"Financeiro"**
(`FinanceiroView.tsx`): tela de solicitação de saque — indicadores (disponível,
em processamento, já sacado), botão "Nova solicitação" e lista de saques
(tabela `saques`, RLS igual às demais). **Por enquanto é só registro**: a
transferência de dinheiro de verdade acontece fora do app; ninguém marca
"concluído" ainda pela UI (nem lojista nem super-admin) — falta decidir quem
processa e como (pendência aberta, ver lista de pendências abaixo).
"Disponível pra saque" é calculado a partir de `transacoes.valor_liquido`
menos os saques já solicitados/concluídos — puramente derivado, não é um
saldo de verdade guardado em lugar nenhum ainda.

## Cadastro / login

Nome, sobrenome, e-mail, celular, senha — SEM CPF (decisão explícita, não
reverter sem confirmar). Login: e-mail OU celular + senha (Supabase Auth).
Ideia futura (ainda não implementada): antes do pagamento, oferecer opção
"continuar sem cadastro" (guest) além do login atual; CPF só seria pedido se
o cliente optar por cadastro. Endereço do cliente também está planejado (o
dono vai adicionar modelo de entrega em breve, além da retirada presencial),
mas hoje não existe em `perfis` nem em nenhum formulário.

## Front

- Cliente (`/l/[slug]/cardapio|produto|pagamento|pedido|perfil`): Baloo 2 +
  Nunito, laranja `#F2811E`, fundo `#FAF8F6`. Não mexer sem pedido.
- Admin (`/l/[slug]/gestao/*`): visual "MesaViva" (do Lovable), escopado em
  `.admin-theme` no `globals.css`, componentes em `src/components/admin/mesaviva`
  e `src/components/ui/shadcn`. 8 telas, todas com dado real.
- Padrão de dados: leitura server-side em `src/lib/data/x.ts` (sem "use
  client"); escrita client-side em arquivo separado com "use client". Nunca
  misturar os dois no mesmo módulo (quebra o build por `next/headers`).
- Protótipos HTML estáticos na raiz (1-capa … 10-admin-cardapio) são só referência.

## Site de venda (MesaViva)

`/mesaviva` = landing p/ comerciante (noindex, sem links; `/` continua redirecionando
pro Trailer do Erivan por causa de QR codes físicos), `/mesaviva/entrar` = login do
comerciante (leva à gestão da loja), `/mesaviva/assinar` = escolha de plano. Preços
em `src/lib/marketing/planos.ts` (todos "A definir"); checkout/criação de conta
por assinatura AINDA NÃO existe (depende de decisão de cobrança).

## Pendências (atualizado em 2026-09-23)

Redesign Lovable (projeto "Restaurant Hub", id `53cc8ce0-dd49-4420-9e26-6ef29d36fded`;
preview exige login do dono; `send_message` deve dizer "não mostre plano, implemente
direto" senão o agente para esperando aprovação). Portado p/ Next e no `master`: telas do
cliente, landing/login/planos em `/mesaviva`, admin: Pedidos. Portado na branch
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
   pode ocupar `/`. Revisar promessa "sem comissão" antes de divulgar `/mesaviva`.
4. Testar de ponta a ponta no 1º pedido real: pedido entra em preparo, alerta sonoro,
   previsão pro cliente, impressão Epson 80 mm (driver + Chrome `--kiosk-printing`).
5. Endereço da loja (mapa/retirada) não existe em `lojas`: exige migration.
6. Testar em produção: PagBank e cartão (MP). Impedir e-mail do MP c/ código Pix.
7. Toggle "leaked password protection" do Supabase Auth (painel; baixa prioridade).
8. WhatsApp "pedido pronto": stand-by (provedor não escolhido; NÃO supor).
9. `pedido_itens` não guarda o preço original quando há promoção (só o preço
   já com desconto em `preco_no_momento`) — não dá pra calcular "desconto
   total dado" com precisão para pedidos passados. Se quiser esse indicador
   na tela de Receita, precisa de migration pra também gravar `preco_original`
   por item no momento do pedido.
10. Carteira digital (ver seção "Financeiro" acima): arquitetura ainda não
    definida, mas já DECIDIDO que o `status` de `saques` vai ser atualizado
    automaticamente pela própria arquitetura (não é o lojista nem o
    super-admin que marca "concluído" na UI) — quando o dinheiro cair de
    verdade na conta, o sistema muda o status sozinho. Continua em aberto
    apenas o "como" (que arquitetura/gatilho faz essa atualização), e se
    "disponível" continua calculado a partir de `transacoes` ou vira um saldo
    de verdade guardado numa tabela própria.
11. Configuração de gateway (Mercado Pago/PagBank) não tem mais UI — só a
    tabela `configuracoes_pagamento_secretas` direto no Supabase. Precisa de
    uma tela nova (dentro de Loja/Config, por exemplo) quando isso for
    decidido, ou pode ficar assim se a carteira digital substituir o gateway
    por completo.
12. Tela Fiscal (`FiscalView.tsx`) tem o mesmo padrão visual da tela fiscal do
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

## Projeto irmão (não confundir)

"Spa O Ametista Beauty" (site + agendamento) — outro projeto, identidade diferente.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

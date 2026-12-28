# Análise da Meta: anúncios (TeiFood)

## 1. Falta você fazer
- [ ] Ter uma **Página do Facebook** e uma **conta de anúncios** com forma de pagamento (pode ser do seu perfil).
- [ ] Vercel > projeto > Settings > Environment Variables: `META_APP_SECRET` = chave secreta do app (developers.facebook.com > app > Configurações do app > Básico > Mostrar). Não mandar no chat. Depois, publicar de novo.

## 2. Testes (loja-teste > Marketing > Anúncios)
- [x] Conectar conta de anúncios (aceitar as 4 permissões). (27/12)
- [x] Escolher conta e Página. (27/12)
- [x] Criar anúncio pausado (produto com foto). (27/12)
- [x] Campanha no Gerenciador de Anúncios, desativada e R$ 0 (27/12). Raio, orçamento e link ainda não conferidos lá.
- [x] Resultado (zerado vale). (27/12)
- [ ] Ativar e pausar em seguida (gasta centavos; só se quiser mostrar no vídeo).
- [ ] Desconectar e conectar de novo (desconectar feito em 27/12; a loja ficou desconectada pro vídeo começar em "Conectar").

As chamadas contam como teste das permissões; o painel da Meta pode levar até um dia pra marcar.

## 3. Vídeo (tela inteira, sem cortes, legendas em inglês)
| Cena | Legenda |
|---|---|
| Entrar no painel da loja | Store owner signs in to TeiFood, a food ordering platform |
| Marketing > Anúncios > Conectar | The owner connects their own ad account |
| Janela da Meta, permissões visíveis | Facebook Login for Business, permissions requested |
| Escolher conta e Página | ads_read lists ad accounts, pages_show_list lists Pages |
| Preencher e criar pausado | ads_management creates campaign, ad set and ad, all PAUSED |
| Mostrar no Gerenciador de Anúncios | The same objects in Ads Manager |
| Ativar e ler o aviso (pode clicar em Voltar, sem gastar) | Nothing runs without explicit confirmation of the maximum spend |
| Resultado | ads_read shows spend, reach and clicks |
| Desconectar | The owner can disconnect at any time |

Antes de gravar:
- Ensaiar uma conexão (reconectar depois de desconectar nunca foi testado) e desconectar de novo.
- Na janela da Meta, se aparecer só "Continuar/Reconectar", abrir a opção de editar o acesso pra mostrar as permissões. Não remover o app nas integrações do Facebook (é o mesmo app do WhatsApp).
- No Gerenciador de Anúncios: conta "Leandro Borges" (não a "Neo"), abrir a campanha nova do hambúrguer. A do teste antigo continua lá, pausada. Não clicar em "Conferir e publicar".

## 4. Textos pra colar na análise
**ads_management** — TeiFood is an ordering platform for small restaurants. The store owner connects their own ad account and creates a local ad for one menu item. We create the campaign, ad set, creative and ad in PAUSED status, with a total (lifetime) budget and a radius around the store. It only runs after the owner confirms the maximum spend, and can be paused at any time.

**ads_read** — Used to list the ad accounts the owner can use and to show spend, reach, impressions and clicks of the ads created in TeiFood.

**pages_show_list** — Used to list the Pages the owner manages, so they choose which Page the ad is published under.

**pages_read_engagement** — Used to read the chosen Page and use it as the identity of the ad. *(Provisório: no 1º teste, ver se o anúncio é criado sem ela; se for, tirar da configuração e do rascunho.)*

**Instruções pro analista** — 1) Sign in at https://teifood.com.br/mesaviva/entrar with the test account. 2) Open Marketing > Anúncios. 3) Connect an ad account. 4) Choose ad account and Page. 5) Create the ad (paused). 6) Activate (confirmation shows the maximum spend), pause, disconnect.

Conta de teste do analista: só na `loja-teste`; a senha é você que digita no formulário.

## 5. Tratamento de dados (conferir antes de marcar)
- Guardamos: token de acesso, id e nome da conta e da Página, ids das campanhas (estes ficam mesmo após Desconectar, até pedido de exclusão). Sem dados de quem vê o anúncio.
- Onde: Supabase (banco) e Vercel (servidor), operadores nossos. Sem venda nem compartilhamento pra publicidade.
- Exclusão: botão Desconectar e https://teifood.com.br/empresa/exclusao-de-dados

## 6. Antes de enviar
- [x] (27/12) Tirar do rascunho: itens do Instagram e "Marketing API Access Tier" (exige 500 chamadas; fica pra 2ª rodada, e até lá o volume é limitado).
- [x] (27/12) Descrições das 4 permissões salvas no rascunho (`ads_management` exige `pages_read_engagement`, que exige `pages_show_list`).
- [x] (27/12) Vídeo gravado, legendado e salvo nas 4 permissões.
- [x] (27/12) "Concordo" marcado nas 4 permissões (autorizado pelo dono).
- [x] (28/12) Chamadas de teste de `ads_read` e `ads_management` contadas como concluídas.
- [x] (27/12) Aba Renovação: 3 "Certifico" marcados (autorizado pelo dono).
- [x] (27/12) Tratamento de dados salvo, com Supabase e Vercel como operadores.
- [x] (27/12) Instruções para o analista trocadas pelo roteiro do TeiFood no rascunho.
- [x] (27/12) Login de teste preenchido nas instruções (conta que não é super admin, com acesso à `loja-teste`).
- [x] (28/12) Itens do WhatsApp enviados como renovação, sem mudança.
- [x] (28/12) Lista final mostrada ao dono e envio autorizado.
- [x] (28/12) Vídeo regravado na tela nova, trocado nas 4 permissões, e instruções do analista atualizadas.
- [x] (27/12) Dono decidiu: `pages_manage_ads` (anúncio para o WhatsApp) fica para a 2ª rodada. Não incluir neste envio.
- [ ] Conferir se o Instagram exige permissão além das 4 (não confirmado na documentação).
- [ ] Depois de publicar, testar na `loja-teste` com anúncio pausado: botão de IA, um pedido vindo do anúncio até aparecer no painel, os números do painel contra o Gerenciador de Anúncios (inclusive se o dia da conta de anúncios bate com o da loja) e a criação com Pixel contra a Meta.

**ENVIADO em 28/12/2026. Situação na Meta: análise em andamento (a Meta informa até 20 dias). Não dá para editar enquanto estiver em análise.**

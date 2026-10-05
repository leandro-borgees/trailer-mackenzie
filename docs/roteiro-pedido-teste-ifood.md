# Roteiro – pedido de teste completo no iFood (loja-teste)

Objetivo: gerar evidência do ciclo inteiro (PLC → CFM → RTP → DSP/CON) e dos botões
"Pronto" e "Cancelar" do painel, que ainda não foram vistos contra o iFood.

**Onde:** só na `loja-teste` (conta de teste do iFood). NUNCA conectar essa conta à loja real.
Confira o slug na URL: `/l/loja-teste/gestao`.

**Atualização (2026-10-05):** a homologação de Orders + Events agora é um assistente no portal
(Homologação > Nova homologação, só o dono do app, 1 tentativa a cada 4 h, escolher POLLING). Ele
cria os pedidos de teste sozinho, em 5 etapas: conectividade, receber/confirmar, cancelar,
despachar, concluir. Este roteiro serve de ensaio manual. Antes de começar: conferir que o
polling roda (`ultimo_polling_em` em `loja_integracoes` recente; o job `ifood-poll` dava 401 por
falta do `CRON_SECRET` na Vercel, corrigido hoje). O botão "Pronto" faz sempre `readyToPickup`; o `dispatch` sai ao concluir quando o
pedido é entrega da própria loja (`deliveredBy: MERCHANT`), nessa ordem (critério oficial); nenhum
dos dois foi validado contra o iFood ainda. Critérios oficiais do Order lidos em 2026-10-05.

Os nomes exatos dos menus do Portal do Desenvolvedor abaixo são do plano do projeto e
não foram conferidos; ajuste se estiverem diferentes.

## Preparação

1. Gestão da `loja-teste` > Integrações: status "conectada", confirmação automática ligada.
2. Gestão > Pedidos aberta em uma aba (com som ligado), para ver o pedido entrar.
3. Abra o Supabase ou peça ao Claude para rodar a consulta dos eventos depois (passo final).

## Pedido 1 – ciclo completo (Pronto)

1. No Portal do Desenvolvedor, menu de **Testes / simulador de pedido**, crie um pedido
   para a loja de teste. Anote o horário.
2. Em até 30 s o pedido deve aparecer em Gestão > Pedidos (evento **PLC**) com alerta sonoro.
   Print: pedido na fila.
3. O Trailler confirma sozinho (evento **CFM**). Print: pedido "em preparo".
4. Clique em **Pronto** no painel. O Trailler avisa o iFood ANTES de gravar
   (`readyToPickup`). Esperado: evento **RTP**; se der erro na tela, copie a mensagem.
5. No simulador/portal do iFood, avance o pedido (despachado/concluído), se houver a
   opção. Esperado: eventos **DSP** e **CON**.
6. Print do pedido finalizado no Trailler e do mesmo pedido no iFood.

## Pedido 2 – cancelamento pelo painel

1. Crie outro pedido de teste no simulador e espere ele entrar em preparo.
2. No painel, clique em **Cancelar** e informe o motivo (`requestCancellation`).
3. Esperado: evento **CAN** e o pedido "cancelado" no Trailler. Copie qualquer erro.

## Pedido 3 – cancelamento pelo cliente (handshake), se o simulador permitir

1. Procure no menu de testes do portal uma opção de simular "cliente pede cancelamento".
2. Se existir: o painel deve mostrar faixa vermelha com contagem regressiva e os botões
   Aceitar/Recusar (eventos **HSD**/**HSS**). Teste Aceitar em um pedido e Recusar (com
   motivo) em outro.
3. Se NÃO existir simulador: registre isso e diga no ticket que o fluxo foi implementado
   pela documentação e será validado com caso real.

## Ao final

1. Peça ao Claude para reconsultar `ifood_eventos` da `loja-teste` e atualizar
   `docs/evidencias-homologacao-ifood.md` com os novos eventos (RTP, DSP, CON, CAN, HSD/HSS).
2. Reúna os prints da seção 5 do arquivo de evidências.
3. Cubra nome/telefone de clientes reais nos prints (em pedido de teste normalmente são fictícios).

## Se algo falhar

- Pedido não aparece em 30 s: conferir "último polling" em Integrações e os logs do job
  `ifood-poll` no Supabase.
- "Pronto" dá erro: copiar a mensagem exata; o painel só grava depois do iFood aceitar.
- iFood devolve 409 ou "no Route matched": anotar o id usado (precisa ser UUID em disputas).

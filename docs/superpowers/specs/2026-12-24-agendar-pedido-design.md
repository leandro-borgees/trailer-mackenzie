# Agendar pedido (desenho, sem código)

Desligado por padrão, ligável por loja, só pedido pago online, dentro do horário de funcionamento.

## Por que não foi direto para o código
`confirmar_pagamento_pedido` coloca o pedido pago em `em_preparo`, a cozinha recebe som e impressão na hora e o
cronômetro de atraso começa. Sem um estado "pago, ainda não liberado" a comida sairia horas antes.

## Modelo proposto
- `loja_config.agendamento_ativo boolean default false`, antecedência mínima (ex.: 30 min) e máxima (ex.: 2 dias).
- `pedidos.agendado_para timestamptz` e `pedidos.liberar_em timestamptz` (= agendado_para − preparo − trajeto).
- RPC `pedido_agendar` (service_role), chamada depois de criar o pedido, como o cupom: confere o horário com
  `horario_aberto(horario, uf, agendado_para)`, que já aceita data futura.
- Status novo `agendado` entre `aguardando_pagamento` e `em_preparo`. Um job do `pg_cron` (a cada minuto) passa para
  `em_preparo` quando `now() >= liberar_em`; som e impressão acontecem nessa virada, como um pedido novo.
- Painel: faixa "Agendados" com horário, liberar antes à mão e cancelar (com estorno).
- Estoque: a baixa acontece no pagamento (a unidade fica garantida para o horário).
- Rever: check de `pedidos.status`, `vw_pedidos_admin`, quadro, timeline do cliente, WhatsApp e relatórios (contam
  pela data do pagamento).

## Limite da primeira versão
Loja precisa estar aberta na hora de fazer o pedido (`criar_pedido` recusa loja fechada). Encomendar com a loja fechada
exige mudar essa trava e fica para depois.

## Decisões do dono
Quantos dias à frente? Limite de pedidos por faixa de horário? Entrega agendada entra junto?

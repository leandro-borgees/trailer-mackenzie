-- Fase 4B: fechar/abrir a loja no iFood conforme a loja está aberta/fechada no
-- Trailler. Opcional por loja e DESLIGADO por padrão (o lojista liga em
-- Gestão > Integrações). Só colunas novas: nada existente muda.
alter table loja_integracoes
  add column sincronizar_aberto boolean not null default false,
  -- pausa ("interruption") que o Trailler criou no iFood e ainda está valendo
  add column interrupcao_id text,
  add column interrupcao_ate timestamptz;

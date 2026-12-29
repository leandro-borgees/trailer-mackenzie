-- Aplicada em 29/12/2026 (produção, projeto "Trailer Vila Mackenzie").
-- Deixa o teto diário do Assistente (agente_uso) também contar fotos analisadas
-- (preenchimento de cadastro a partir de foto do prato), igual já conta mensagem e áudio.
alter table agente_uso drop constraint agente_uso_tipo_check;
alter table agente_uso add constraint agente_uso_tipo_check check (tipo in ('mensagem', 'audio', 'foto'));

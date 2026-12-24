-- Capa e logo da loja (URL pública do bucket produtos-imagens, prefixo <loja_id>/).
-- loja_config já tem leitura pública e escrita só do admin da loja.
alter table loja_config add column logo_url text, add column capa_url text;

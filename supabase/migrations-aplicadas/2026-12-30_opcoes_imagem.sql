-- Foto do complemento (exigida na homologação do Catalog do iFood). Coluna opcional; a RLS de produto_opcoes já vale.
alter table produto_opcoes add column if not exists imagem_url text;

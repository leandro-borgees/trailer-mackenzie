-- Fase 3D: produto importado do iFood entra como RASCUNHO (rascunho = true,
-- ativo = false): aparece no painel do lojista pra revisar e publicar, mas
-- não no cardápio do cliente. Precisa de flag própria porque `ativo = false`
-- já significa "removido" (soft delete) e some do painel.
-- Aditiva: produtos existentes ficam com rascunho = false.
alter table produtos add column rascunho boolean not null default false;

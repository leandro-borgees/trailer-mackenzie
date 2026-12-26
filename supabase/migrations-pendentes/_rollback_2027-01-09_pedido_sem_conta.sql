-- Volta ao celular único para todos. FALHA se já existir convidado com celular repetido:
-- nesse caso desligue o "Anonymous sign-ins" e mantenha a migration.
drop index perfis_celular_key;
alter table perfis add constraint perfis_celular_key unique (celular);
alter table perfis drop column convidado;
-- depois, reaplicar handle_new_user e buscar_email_login do schema-ifood-condominio.sql anterior.

-- Pedido sem conta: o convidado é um usuário anônimo do Supabase Auth.
-- O celular continua único só entre CONTAS; convidado pode repetir o número (inclusive o de uma conta).
alter table perfis add column convidado boolean not null default false;
alter table perfis drop constraint perfis_celular_key;
create unique index perfis_celular_key on perfis (celular) where not convidado;

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  insert into perfis (id, nome, sobrenome, celular, convidado)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nome', ''),
    coalesce(new.raw_user_meta_data->>'sobrenome', ''),
    coalesce(new.raw_user_meta_data->>'celular', ''),
    coalesce(new.is_anonymous, false)
  );
  return new;
end;
$function$;

-- login por celular nunca cai num convidado
create or replace function public.buscar_email_login(p_identificador text) returns text language plpgsql security definer set search_path to 'public' as $function$
declare
  v_email text;
  v_so_digitos text;
begin
  if p_identificador ~ '^[^@]+@[^@]+\.[^@]+$' then
    return p_identificador;
  end if;

  v_so_digitos := regexp_replace(p_identificador, '\D', '', 'g');

  select u.email into v_email
  from perfis p join auth.users u on u.id = p.id
  where regexp_replace(p.celular, '\D', '', 'g') = v_so_digitos and not p.convidado
  limit 1;

  return v_email;
end;
$function$;

-- E-mail dos clientes da loja numa consulta só (antes: 1 chamada ao Auth por cliente).
-- E-mail mora em auth.users, que o app não lê; SECURITY DEFINER com duas travas:
-- só o admin da loja (is_admin_da_loja) e só clientes que já pediram naquela loja.
create or replace function clientes_emails(p_loja_id uuid)
returns table (cliente_id uuid, email text)
language sql
stable
security definer
set search_path to 'public'
as $$
  select c.cliente_id, u.email::text
  from clientes_loja c
  join auth.users u on u.id = c.cliente_id
  where c.loja_id = p_loja_id
    and is_admin_da_loja(p_loja_id);
$$;

revoke all on function clientes_emails(uuid) from public;
grant execute on function clientes_emails(uuid) to authenticated;

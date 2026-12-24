-- Avaliação do pedido pelo próprio cliente. Uma por pedido retirado.
create table avaliacoes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  pedido_id uuid not null unique references pedidos(id) on delete cascade,
  cliente_id uuid not null,
  nota smallint not null check (nota between 1 and 5),
  comentario text check (char_length(comentario) <= 500),
  comentario_oculto boolean not null default false,
  criado_em timestamptz not null default now()
);
create index avaliacoes_loja on avaliacoes (loja_id, criado_em desc);
alter table avaliacoes enable row level security;
create policy avaliacoes_le on avaliacoes for select to authenticated
  using (cliente_id = auth.uid() or is_admin_da_loja(loja_id));
-- escrita só pelas funções abaixo
revoke all on avaliacoes from anon, authenticated;
grant select on avaliacoes to authenticated;
grant all on avaliacoes to service_role;

create function avaliar_pedido(p_pedido_id uuid, p_nota int, p_comentario text default null)
returns void language plpgsql security definer set search_path = public as $$
declare p record;
begin
  select loja_id, cliente_id, status into p from pedidos where id = p_pedido_id;
  if p.cliente_id is null or p.cliente_id is distinct from auth.uid() then
    raise exception 'pedido_nao_encontrado';
  end if;
  if p.status <> 'retirado' then raise exception 'pedido_nao_concluido'; end if;
  if p_nota is null or p_nota < 1 or p_nota > 5 then raise exception 'nota_invalida'; end if;
  insert into avaliacoes (loja_id, pedido_id, cliente_id, nota, comentario)
  values (p.loja_id, p_pedido_id, p.cliente_id, p_nota, nullif(left(btrim(p_comentario), 500), ''))
  on conflict (pedido_id) do nothing;
end $$;

-- A loja esconde o texto ofensivo; a nota continua contando na média.
create function avaliacao_ocultar(p_id uuid, p_oculto boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  update avaliacoes set comentario_oculto = p_oculto where id = p_id and is_admin_da_loja(loja_id);
  if not found then raise exception 'avaliacao_nao_encontrada'; end if;
end $$;

-- Vitrine pública: só média, quantidade, primeiro nome, nota, texto e data.
create function avaliacoes_publicas(p_loja_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'total', (select count(*) from avaliacoes where loja_id = p_loja_id),
    'media', (select round(avg(nota), 1) from avaliacoes where loja_id = p_loja_id),
    'itens', coalesce((
      select jsonb_agg(x order by x.criado_em desc) from (
        select a.nota, case when a.comentario_oculto then null else a.comentario end as comentario,
               coalesce(split_part(btrim(f.nome), ' ', 1), 'Cliente') as nome, a.criado_em
        from avaliacoes a left join perfis f on f.id = a.cliente_id
        where a.loja_id = p_loja_id
        order by a.criado_em desc limit 30
      ) x), '[]'::jsonb))
$$;

revoke all on function avaliar_pedido(uuid, int, text), avaliacao_ocultar(uuid, boolean), avaliacoes_publicas(uuid) from public, anon, authenticated;
grant execute on function avaliar_pedido(uuid, int, text), avaliacao_ocultar(uuid, boolean) to authenticated;
grant execute on function avaliacoes_publicas(uuid) to anon, authenticated;

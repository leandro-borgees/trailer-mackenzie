-- Rastreio ao vivo da entrega própria: guarda só a ÚLTIMA posição do entregador, só enquanto o pedido está "a_caminho".

create table public.entrega_rastreio (
  pedido_id uuid primary key references public.pedidos(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  atualizado_em timestamptz not null default now()
);

alter table public.entrega_rastreio enable row level security;
revoke all on public.entrega_rastreio from anon, authenticated;
grant select on public.entrega_rastreio to authenticated;

create policy "entrega_rastreio: dono do pedido ou admin da loja le"
  on public.entrega_rastreio for select to authenticated
  using (exists (
    select 1 from public.pedidos p
    where p.id = pedido_id
      and p.entrega_status = 'a_caminho'
      and (p.cliente_id = (select auth.uid()) or public.is_admin_da_loja(p.loja_id))
  ));

-- Única porta de escrita (chamada pela rota do link do entregador). O "for share" serializa com o
-- update que marca Entregue: posição atrasada não recria a linha depois da limpeza.
create function public.registrar_posicao_entrega(p_pedido uuid, p_lat double precision, p_lng double precision)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  perform 1 from pedidos
    where id = p_pedido and tipo_entrega = 'entrega' and status = 'finalizado' and entrega_status = 'a_caminho'
    for share;
  if not found then
    return false;
  end if;
  insert into entrega_rastreio (pedido_id, lat, lng, atualizado_em) values (p_pedido, p_lat, p_lng, now())
  on conflict (pedido_id) do update set lat = excluded.lat, lng = excluded.lng, atualizado_em = now();
  return true;
end;
$$;

revoke all on function public.registrar_posicao_entrega(uuid, double precision, double precision) from public, anon, authenticated;
grant execute on function public.registrar_posicao_entrega(uuid, double precision, double precision) to service_role;

create function public._apagar_rastreio_entrega()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.entrega_status is distinct from 'a_caminho' or new.status <> 'finalizado' then
    delete from entrega_rastreio where pedido_id = new.id;
  end if;
  return null;
end;
$$;

revoke all on function public._apagar_rastreio_entrega() from public, anon, authenticated;

create trigger pedidos_apagar_rastreio
  after update of status, entrega_status on public.pedidos
  for each row
  when (old.entrega_status = 'a_caminho')
  execute function public._apagar_rastreio_entrega();

-- "Me avise sobre este pedido": inscrição de push para avisos de entrega, separada das promoções.
alter table public.push_subscriptions add column avisos_pedido boolean not null default false;

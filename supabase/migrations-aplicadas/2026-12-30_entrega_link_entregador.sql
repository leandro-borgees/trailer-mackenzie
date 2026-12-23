-- Confirmar entrega e registrar problema pelo link do entregador (só service_role). Aplicada em 23/12/2026.
create table public.entrega_ocorrencias (
  id bigint generated always as identity primary key,
  pedido_id uuid not null references public.pedidos(id) on delete cascade,
  motivo text not null check (motivo in ('ausente', 'endereco', 'impossivel', 'devolucao')),
  criado_em timestamptz not null default now(),
  unique (pedido_id, motivo)
);
alter table public.entrega_ocorrencias enable row level security;
revoke all on public.entrega_ocorrencias from anon, authenticated;
grant select on public.entrega_ocorrencias to authenticated;
create policy "entrega_ocorrencias: admin da loja le"
  on public.entrega_ocorrencias for select to authenticated
  using (exists (select 1 from public.pedidos p where p.id = pedido_id and public.is_admin_da_loja(p.loja_id)));

create function public.entregar_pedido_por_link(p_pedido uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  p pedidos%rowtype;
begin
  select * into p from pedidos where id = p_pedido for update;
  if p.id is null or p.tipo_entrega <> 'entrega' then return 'indisponivel'; end if;
  -- pedido do iFood/99 se conclui pelo canal, nunca pelo link
  if coalesce(p.origem, 'proprio') <> 'proprio' then return 'indisponivel'; end if;
  if p.status = 'retirado' and p.entrega_status = 'entregue' then return 'ja_entregue'; end if;
  if p.status <> 'finalizado' or p.entrega_status is distinct from 'a_caminho' then return 'indisponivel'; end if;
  -- entregador do iFood chamado: quem conclui é o iFood
  if coalesce(p.entrega_dados->'ifood'->>'estado', '') not in ('', 'cancelada', 'falhou') then return 'indisponivel'; end if;
  update pedidos set status = 'retirado', entrega_status = 'entregue', atualizado_em = now() where id = p_pedido;
  return 'ok';
end;
$$;
revoke all on function public.entregar_pedido_por_link(uuid) from public, anon, authenticated;
grant execute on function public.entregar_pedido_por_link(uuid) to service_role;

create function public.registrar_ocorrencia_entrega(p_pedido uuid, p_motivo text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform 1 from pedidos where id = p_pedido and tipo_entrega = 'entrega' and status = 'finalizado' and entrega_status = 'a_caminho' for share;
  if not found then return false; end if;
  insert into entrega_ocorrencias (pedido_id, motivo) values (p_pedido, p_motivo)
  on conflict (pedido_id, motivo) do update set criado_em = now();
  return true;
end;
$$;
revoke all on function public.registrar_ocorrencia_entrega(uuid, text) from public, anon, authenticated;
grant execute on function public.registrar_ocorrencia_entrega(uuid, text) to service_role;

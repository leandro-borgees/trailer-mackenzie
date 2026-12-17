-- Recuperada do histórico do Supabase (supabase_migrations.schema_migrations, nome "estoque_99food", versão 20261217185739),
-- aplicada em produção em 17/12/2026 sem arquivo no repositório. Texto idêntico ao registrado; só este comentário foi acrescentado.
-- Ordem: depois de 2026-12-17_estoque.sql e 2026-12-17_99food.sql, antes de 2026-12-22_ingredientes_checkout.sql (que a altera).
set local lock_timeout = '3s';
create or replace function public._estoque_99food_ao_aceitar()
returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare r record;
begin
  begin
    for r in select produto_id, sum(quantidade)::int as qtd from pedido_itens where pedido_id = new.id and produto_id is not null group by produto_id order by produto_id loop
      perform _estoque_baixar(new.id, new.loja_id, r.produto_id, r.qtd);
    end loop;
    if exists (select 1 from estoque_produtos where loja_id = new.loja_id and ativo) then
      insert into estoque_sem_vinculo (loja_id, pedido_id, pedido_item_id, nome, quantidade)
      select new.loja_id, new.id, i.id, i.nome_produto_no_momento, i.quantidade from pedido_itens i
      where i.pedido_id = new.id and i.produto_id is null on conflict (pedido_item_id) do nothing;
    end if;
  exception when others then
    raise warning 'estoque: falha na baixa do pedido 99Food %: %', new.id, sqlerrm;
  end;
  return null;
end; $f$;
revoke all on function public._estoque_99food_ao_aceitar() from public, anon, authenticated;
drop trigger if exists pedidos_estoque_99food on public.pedidos;
create trigger pedidos_estoque_99food after update of status on public.pedidos for each row
  when (new.origem = '99food' and old.status = 'recebido' and new.status not in ('recebido', 'cancelado'))
  execute function public._estoque_99food_ao_aceitar();

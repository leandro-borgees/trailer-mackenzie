-- Aplicada em produção em 2026-12-17. Fase 3 (contagem rápida no Dashboard). Depende de 2026-12-17_estoque.sql.
-- Só acrescenta: duas colunas e uma função. O código publicado antes dela continua funcionando,
-- e o Dashboard mostra "contagem indisponível" enquanto ela não existir.
--
-- Por que não usar estoque_movimentar('ajuste'): aquele grava o valor absoluto. Se uma venda entrar
-- entre o lojista abrir o formulário e salvar, a contagem apagaria a baixa. Aqui o formulário diz o que
-- viu (saldo e última movimentação) e, se algo mudou, nada é gravado.

begin;
set local lock_timeout = '5s';

alter table estoque_produtos
  add column contado_em timestamptz,
  add column contado_por uuid;

create function estoque_contar(p_produto_id uuid, p_contagem integer, p_saldo_visto integer, p_mov_visto bigint, p_chave uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_loja uuid;
  v_saldo integer;
  v_mov bigint;
  v_delta integer;
begin
  select loja_id, saldo into v_loja, v_saldo from estoque_produtos where produto_id = p_produto_id and ativo for update;
  if v_loja is null or not is_admin_da_loja(v_loja) then
    raise exception 'Produto não encontrado ou sem controle de estoque.';
  end if;
  if p_chave is null then
    raise exception 'Chave da operação ausente.';
  end if;
  if p_contagem is null or p_contagem < 0 then
    raise exception 'Informe a quantidade contada (zero ou mais).';
  end if;
  if exists (select 1 from estoque_movimentos where chave = p_chave and loja_id = v_loja) then
    return jsonb_build_object('status', 'ok', 'saldo', v_saldo);
  end if;

  select coalesce(max(id), 0) into v_mov from estoque_movimentos where produto_id = p_produto_id;
  if p_saldo_visto is distinct from v_saldo or p_mov_visto is distinct from v_mov then
    return jsonb_build_object('status', 'mudou', 'saldo', v_saldo);
  end if;

  v_delta := p_contagem - v_saldo;
  if v_delta <> 0 then
    insert into estoque_movimentos (loja_id, produto_id, tipo, delta, saldo_depois, motivo, usuario_id, chave)
    values (v_loja, p_produto_id, 'ajuste', v_delta, p_contagem, 'Contagem rápida', auth.uid(), p_chave);
  end if;
  update estoque_produtos set saldo = p_contagem, contado_em = now(), contado_por = auth.uid() where produto_id = p_produto_id;
  return jsonb_build_object('status', 'ok', 'saldo', p_contagem);
end;
$$;

revoke all on function estoque_contar(uuid, integer, integer, bigint, uuid) from public, anon;
grant execute on function estoque_contar(uuid, integer, integer, bigint, uuid) to authenticated, service_role;

commit;

-- O brinde abate só o produto: adicionais pagos e a diferença pra um tamanho maior continuam cobrados.
do $$
declare v_def text; v_novo text;
begin
  v_def := pg_get_functiondef('cupom_codigo_aplicar(uuid,text)'::regprocedure);
  v_novo := replace(v_def, 'select min(preco_no_momento) into v_desc from pedido_itens',
    'select min(least(
        preco_no_momento - coalesce((select sum((o->>''preco'')::numeric * coalesce((o->>''quantidade'')::int, 1)) from jsonb_array_elements(coalesce(opcoes, ''[]''::jsonb)) o), 0),
        (select min(t.preco) from produto_tamanhos t where t.produto_id = c.produto_id))) into v_desc from pedido_itens');
  if v_novo = v_def then raise exception 'cupom_codigo_aplicar mudou: conferir o brinde'; end if;
  execute v_novo;
end $$;

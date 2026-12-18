-- APLICADA em 2026-12-18. Extrato do iFood por conta (conexão). A duplicidade passa a ser por conta.
-- Aplicar ANTES de publicar o código. O código publicado segue funcionando (parâmetro novo com padrão).
set local lock_timeout = '5s';

alter table public.extrato_lotes add column integracao_id uuid references public.loja_integracoes(id) on delete set null;
alter table public.extrato_lancamentos add column integracao_id uuid references public.loja_integracoes(id) on delete set null;
drop index public.uq_extrato_lotes_hash;
create unique index uq_extrato_lotes_hash on public.extrato_lotes (loja_id, origem, integracao_id, arquivo_hash) nulls not distinct where desfeito_em is null;
drop index public.uq_extrato_lanc_id_externo;
create unique index uq_extrato_lanc_id_externo on public.extrato_lancamentos (loja_id, origem, integracao_id, id_externo) nulls not distinct where id_externo is not null and desfeito_em is null;

-- a função nasce da definição VIVA; cada âncora tem que aparecer o número esperado de vezes
do $p$
declare
  v_def text := pg_get_functiondef('public.extrato_importar(uuid,text,text,text,jsonb,boolean)'::regprocedure);
  r record;
  v_n int;
begin
  for r in select * from (values
    ('p_confirmar boolean)', 'p_confirmar boolean, p_integracao_id uuid DEFAULT NULL::uuid)', 1),
    ('v_total := jsonb_array_length(p_linhas);', 'v_total := jsonb_array_length(p_linhas);
  if p_integracao_id is not null and not exists (select 1 from loja_integracoes where id = p_integracao_id and loja_id = p_loja_id and provedor = p_origem) then raise exception ''Conta inválida para esta origem.''; end if;', 1),
    ('l.origem = p_origem and l.id_externo = x.id_externo', 'l.origem = p_origem and l.integracao_id is not distinct from p_integracao_id and l.id_externo = x.id_externo', 2),
    ('l.origem = p_origem and l.fingerprint = x.fp', 'l.origem = p_origem and l.integracao_id is not distinct from p_integracao_id and l.fingerprint = x.fp', 1),
    ('origem = p_origem and arquivo_hash = p_hash', 'origem = p_origem and integracao_id is not distinct from p_integracao_id and arquivo_hash = p_hash', 1),
    ('linhas_duplicadas, importado_por)', 'linhas_duplicadas, importado_por, integracao_id)', 1),
    ('auth.uid()) returning id into v_lote', 'auth.uid(), p_integracao_id) returning id into v_lote', 1),
    ('possivel_duplicidade, bruto)', 'possivel_duplicidade, bruto, integracao_id)', 1),
    ('(id_externo is null and k > 1), bruto', '(id_externo is null and k > 1), bruto, p_integracao_id', 1)
  ) as t(velho, novo, vezes)
  loop
    v_n := (length(v_def) - length(replace(v_def, r.velho, ''))) / length(r.velho);
    if v_n <> r.vezes then raise exception 'extratos: âncora "%" apareceu % vez(es)', r.velho, v_n; end if;
    v_def := replace(v_def, r.velho, r.novo);
  end loop;
  drop function public.extrato_importar(uuid, text, text, text, jsonb, boolean);
  execute v_def;
end $p$;
revoke all on function public.extrato_importar(uuid, text, text, text, jsonb, boolean, uuid) from public, anon;
grant execute on function public.extrato_importar(uuid, text, text, text, jsonb, boolean, uuid) to authenticated, service_role;

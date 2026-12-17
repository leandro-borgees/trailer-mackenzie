-- Fase 9: extratos importados e conciliação de repasses. APLICADA em produção em 2026-12-17 (autorizada pelo dono); código ainda não publicado.
-- Só cria tabelas e funções novas; não altera pedidos, transações nem o checkout. Rollback ao lado.
-- Sem begin/commit: roda dentro da transação do apply_migration.

set local lock_timeout = '5s';

create table extrato_lotes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  origem text not null check (origem in ('ifood','mercado_pago','pagbank','banco')),
  arquivo_nome text not null check (length(arquivo_nome) between 1 and 200),
  arquivo_hash text not null check (arquivo_hash ~ '^[0-9a-f]{64}$'),
  periodo_ini date not null,
  periodo_fim date not null,
  linhas_validas integer not null,
  linhas_novas integer not null,
  linhas_duplicadas integer not null,
  importado_por uuid,
  criado_em timestamptz not null default now(),
  desfeito_em timestamptz,
  desfeito_por uuid,
  desfeito_motivo text
);
create index idx_extrato_lotes_loja on extrato_lotes (loja_id, origem, periodo_ini);
-- o mesmo arquivo não vira dois lotes ativos
create unique index uq_extrato_lotes_hash on extrato_lotes (loja_id, origem, arquivo_hash) where desfeito_em is null;

create table extrato_lancamentos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  lote_id uuid not null references extrato_lotes(id) on delete cascade,
  origem text not null check (origem in ('ifood','mercado_pago','pagbank','banco')),
  linha integer not null,
  data date not null,
  tipo text not null check (tipo in ('previsto','repasse','taxa','estorno','ajuste')),
  -- centavos com sinal: crédito > 0, débito < 0
  valor_centavos bigint not null check (valor_centavos <> 0 and abs(valor_centavos) < 100000000000),
  descricao text check (length(descricao) <= 200),
  id_externo text check (length(id_externo) <= 120),
  repasse text check (length(repasse) <= 120),
  pedido_ref text check (length(pedido_ref) <= 120),
  previsto_para date,
  fingerprint text not null,
  possivel_duplicidade boolean not null default false,
  -- a linha como veio no arquivo: nunca é alterada
  bruto jsonb not null,
  criado_em timestamptz not null default now(),
  desfeito_em timestamptz,
  check (tipo <> 'previsto' or valor_centavos > 0)
);
create index idx_extrato_lanc_loja on extrato_lancamentos (loja_id, origem, data);
create index idx_extrato_lanc_lote on extrato_lancamentos (lote_id);
create index idx_extrato_lanc_fp on extrato_lancamentos (loja_id, origem, fingerprint) where desfeito_em is null;
create unique index uq_extrato_lanc_id_externo on extrato_lancamentos (loja_id, origem, id_externo) where id_externo is not null and desfeito_em is null;

-- vínculo manual de um lançamento a um pedido e/ou a um repasse; o histórico fica (desfeito_em)
create table extrato_vinculos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  lancamento_id uuid not null references extrato_lancamentos(id) on delete cascade,
  pedido_id uuid references pedidos(id),
  repasse_chave text check (length(repasse_chave) <= 120),
  motivo text not null check (length(trim(motivo)) >= 3 and length(motivo) <= 300),
  usuario_id uuid,
  criado_em timestamptz not null default now(),
  desfeito_em timestamptz,
  desfeito_motivo text,
  check (pedido_id is not null or repasse_chave is not null)
);
create unique index uq_extrato_vinculo_ativo on extrato_vinculos (lancamento_id) where desfeito_em is null;
create index idx_extrato_vinculos_loja on extrato_vinculos (loja_id);

-- anotações de revisão: NUNCA confirmam recebimento, só registram o que o lojista conferiu
create table extrato_revisoes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  repasse_id text not null check (length(repasse_id) <= 300),
  nota text not null check (length(trim(nota)) >= 3 and length(nota) <= 500),
  usuario_id uuid,
  criado_em timestamptz not null default now()
);
create index idx_extrato_revisoes on extrato_revisoes (loja_id, repasse_id, criado_em desc);

alter table extrato_lotes enable row level security;
alter table extrato_lancamentos enable row level security;
alter table extrato_vinculos enable row level security;
alter table extrato_revisoes enable row level security;
create policy "extrato_lotes: admin da loja le" on extrato_lotes for select using (is_admin_da_loja(loja_id));
create policy "extrato_lancamentos: admin da loja le" on extrato_lancamentos for select using (is_admin_da_loja(loja_id));
create policy "extrato_vinculos: admin da loja le" on extrato_vinculos for select using (is_admin_da_loja(loja_id));
create policy "extrato_revisoes: admin da loja le" on extrato_revisoes for select using (is_admin_da_loja(loja_id));
revoke all on extrato_lotes, extrato_lancamentos, extrato_vinculos, extrato_revisoes from anon, authenticated;
grant select on extrato_lotes, extrato_lancamentos, extrato_vinculos, extrato_revisoes to authenticated;
grant all on extrato_lotes, extrato_lancamentos, extrato_vinculos, extrato_revisoes to service_role;

-- Prévia (p_confirmar = false) e importação (true), pela MESMA regra. O servidor da aplicação reanalisa o arquivo e manda as
-- linhas aqui; esta função valida tudo de novo. Linhas: [{linha, data, tipo, valor_centavos, descricao, id_externo, repasse,
-- pedido, previsto_para, bruto}].
-- Duplicidade: com id_externo, o id decide. Sem id, conta ocorrências: se o arquivo tem k linhas iguais e o banco já tem m
-- ativas, entram k - m. Isso cobre reenvio do mesmo arquivo, períodos sobrepostos e duas linhas legitimamente iguais.
create function extrato_importar(p_loja_id uuid, p_origem text, p_nome text, p_hash text, p_linhas jsonb, p_confirmar boolean)
returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  r record;
  v_erros jsonb := '[]'::jsonb;
  v_lote uuid;
  v_ini date;
  v_fim date;
  v_validas int := 0;
  v_novas int := 0;
  v_dups int := 0;
  v_possiveis int := 0;
  v_ja boolean;
  v_total int;
begin
  if not coalesce(is_admin_da_loja(p_loja_id), false) then raise exception 'Sem acesso a esta loja.'; end if;
  if p_origem is null or p_origem not in ('ifood','mercado_pago','pagbank','banco') then raise exception 'Origem inválida.'; end if;
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'Identificação do arquivo inválida.'; end if;
  if nullif(trim(p_nome), '') is null or length(p_nome) > 200 then raise exception 'Nome do arquivo inválido.'; end if;
  if jsonb_typeof(p_linhas) is distinct from 'array' then raise exception 'Linhas inválidas.'; end if;
  v_total := jsonb_array_length(p_linhas);
  if v_total = 0 or v_total > 5000 then raise exception 'O arquivo precisa ter de 1 a 5000 linhas.'; end if;

  -- importações da mesma loja e origem entram uma de cada vez: a contagem de duplicadas depende do que já está gravado
  perform pg_advisory_xact_lock(hashtextextended(p_loja_id::text || '|' || p_origem, 0));

  drop table if exists pg_temp._ext;
  create temp table _ext on commit drop as
  select
    (e->>'linha')::int as linha,
    (e->>'data')::date as data,
    e->>'tipo' as tipo,
    (e->>'valor_centavos')::bigint as valor,
    nullif(left(e->>'descricao', 200), '') as descricao,
    nullif(left(e->>'id_externo', 120), '') as id_externo,
    nullif(left(e->>'repasse', 120), '') as repasse,
    nullif(left(e->>'pedido', 120), '') as pedido,
    (e->>'previsto_para')::date as previsto_para,
    coalesce(e->'bruto', '{}'::jsonb) as bruto,
    null::text as erro,
    null::text as fp,
    0 as ordem,
    0 as k,
    false as nova
  from jsonb_array_elements(p_linhas) e;

  update _ext set erro = case
    when tipo is null or tipo not in ('previsto','repasse','taxa','estorno','ajuste') then 'Tipo inválido.'
    when valor is null or valor = 0 or abs(valor) >= 100000000000 then 'Valor inválido.'
    when tipo = 'previsto' and valor < 0 then 'Valor previsto não pode ser débito.'
    when data < date '2000-01-01' or data > date '2100-12-31' then 'Data fora do intervalo aceito.'
    else null end;

  update _ext set fp = md5(concat_ws('|', p_origem, data::text, tipo, valor::text, lower(trim(coalesce(descricao, ''))),
    lower(coalesce(repasse, '')), lower(coalesce(pedido, '')), coalesce(previsto_para::text, '')))
  where erro is null;

  -- id_externo repetido dentro do arquivo: só a primeira vale
  update _ext x set erro = 'id_externo repetido no arquivo (linha ' || y.primeira || ').'
  from (select id_externo, min(linha) as primeira from _ext where erro is null and id_externo is not null group by id_externo having count(*) > 1) y
  where x.erro is null and x.id_externo = y.id_externo and x.linha > y.primeira;

  -- id_externo já importado: igual = duplicada; com outro conteúdo = conflito (não grava)
  update _ext x set erro = 'id_externo já importado com valores diferentes (conferir o arquivo).'
  from extrato_lancamentos l
  where x.erro is null and x.id_externo is not null and l.loja_id = p_loja_id and l.origem = p_origem and l.id_externo = x.id_externo and l.desfeito_em is null and l.fingerprint <> x.fp;

  update _ext x set nova = not exists (select 1 from extrato_lancamentos l where l.loja_id = p_loja_id and l.origem = p_origem and l.id_externo = x.id_externo and l.desfeito_em is null)
  where x.erro is null and x.id_externo is not null;

  -- sem id: ocorrência dentro do arquivo versus o que o banco já tem
  update _ext x set ordem = o.n, k = o.total
  from (select linha, row_number() over (partition by fp order by linha) n, count(*) over (partition by fp) total from _ext where erro is null and id_externo is null) o
  where x.linha = o.linha and x.erro is null and x.id_externo is null;
  update _ext x set nova = x.ordem > (select count(*) from extrato_lancamentos l where l.loja_id = p_loja_id and l.origem = p_origem and l.fingerprint = x.fp and l.id_externo is null and l.desfeito_em is null)
  where x.erro is null and x.id_externo is null;

  select count(*), min(data), max(data) into v_validas, v_ini, v_fim from _ext where erro is null;
  select count(*) filter (where nova), count(*) filter (where not nova), count(*) filter (where nova and id_externo is null and k > 1)
    into v_novas, v_dups, v_possiveis from _ext where erro is null;
  select coalesce(jsonb_agg(jsonb_build_object('linha', linha, 'motivo', erro) order by linha), '[]'::jsonb) into v_erros from _ext where erro is not null;
  v_ja := exists (select 1 from extrato_lotes where loja_id = p_loja_id and origem = p_origem and arquivo_hash = p_hash and desfeito_em is null);

  if p_confirmar and v_validas > 0 and not v_ja then
    insert into extrato_lotes (loja_id, origem, arquivo_nome, arquivo_hash, periodo_ini, periodo_fim, linhas_validas, linhas_novas, linhas_duplicadas, importado_por)
    values (p_loja_id, p_origem, trim(p_nome), p_hash, v_ini, v_fim, v_validas, v_novas, v_dups, auth.uid()) returning id into v_lote;
    insert into extrato_lancamentos (loja_id, lote_id, origem, linha, data, tipo, valor_centavos, descricao, id_externo, repasse, pedido_ref, previsto_para, fingerprint, possivel_duplicidade, bruto)
    select p_loja_id, v_lote, p_origem, linha, data, tipo, valor, descricao, id_externo, repasse, pedido, previsto_para, fp, (id_externo is null and k > 1), bruto
    from _ext where erro is null and nova;
  end if;

  return jsonb_build_object('periodo_ini', v_ini, 'periodo_fim', v_fim, 'validas', v_validas, 'novas', v_novas, 'duplicadas', v_dups,
    'possiveis_duplicidades', v_possiveis, 'erros', v_erros, 'arquivo_ja_importado', v_ja, 'lote_id', v_lote, 'confirmado', v_lote is not null);
end $$;

-- desfaz um lote: as linhas ficam (com desfeito_em) e saem dos totais; um novo envio do mesmo arquivo passa a valer
create function extrato_desfazer(p_lote_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_loja uuid;
begin
  select loja_id into v_loja from extrato_lotes where id = p_lote_id and desfeito_em is null for update;
  if v_loja is null or not coalesce(is_admin_da_loja(v_loja), false) then raise exception 'Lote não encontrado.'; end if;
  if nullif(trim(p_motivo), '') is null or length(trim(p_motivo)) < 3 then raise exception 'Informe o motivo.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_loja::text || '|' || (select origem from extrato_lotes where id = p_lote_id), 0));
  update extrato_lotes set desfeito_em = now(), desfeito_por = auth.uid(), desfeito_motivo = left(trim(p_motivo), 300) where id = p_lote_id;
  update extrato_lancamentos set desfeito_em = now() where lote_id = p_lote_id and desfeito_em is null;
  update extrato_vinculos set desfeito_em = now(), desfeito_motivo = 'lote desfeito' where desfeito_em is null and lancamento_id in (select id from extrato_lancamentos where lote_id = p_lote_id);
end $$;

-- vínculo manual: pedido e/ou repasse, sempre com motivo
create function extrato_vincular(p_lancamento_id uuid, p_pedido_id uuid, p_repasse text, p_motivo text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_loja uuid;
begin
  select loja_id into v_loja from extrato_lancamentos where id = p_lancamento_id and desfeito_em is null for update;
  if v_loja is null or not coalesce(is_admin_da_loja(v_loja), false) then raise exception 'Lançamento não encontrado.'; end if;
  if nullif(trim(p_motivo), '') is null or length(trim(p_motivo)) < 3 then raise exception 'Informe o motivo do vínculo.'; end if;
  if p_pedido_id is null and nullif(trim(p_repasse), '') is null then raise exception 'Escolha um pedido ou um repasse.'; end if;
  if p_pedido_id is not null and not exists (select 1 from pedidos where id = p_pedido_id and loja_id = v_loja) then raise exception 'Pedido não encontrado nesta loja.'; end if;
  update extrato_vinculos set desfeito_em = now(), desfeito_motivo = 'substituído' where lancamento_id = p_lancamento_id and desfeito_em is null;
  insert into extrato_vinculos (loja_id, lancamento_id, pedido_id, repasse_chave, motivo, usuario_id)
  values (v_loja, p_lancamento_id, p_pedido_id, nullif(left(trim(p_repasse), 120), ''), left(trim(p_motivo), 300), auth.uid());
end $$;

create function extrato_desvincular(p_lancamento_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_loja uuid;
begin
  select loja_id into v_loja from extrato_lancamentos where id = p_lancamento_id for update;
  if v_loja is null or not coalesce(is_admin_da_loja(v_loja), false) then raise exception 'Lançamento não encontrado.'; end if;
  if nullif(trim(p_motivo), '') is null or length(trim(p_motivo)) < 3 then raise exception 'Informe o motivo.'; end if;
  update extrato_vinculos set desfeito_em = now(), desfeito_motivo = left(trim(p_motivo), 300) where lancamento_id = p_lancamento_id and desfeito_em is null;
end $$;

create function extrato_revisar(p_loja_id uuid, p_repasse_id text, p_nota text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not coalesce(is_admin_da_loja(p_loja_id), false) then raise exception 'Sem acesso a esta loja.'; end if;
  if nullif(trim(p_nota), '') is null or length(trim(p_nota)) < 3 then raise exception 'Escreva a anotação.'; end if;
  insert into extrato_revisoes (loja_id, repasse_id, nota, usuario_id) values (p_loja_id, left(p_repasse_id, 300), left(trim(p_nota), 500), auth.uid());
end $$;

revoke all on function extrato_importar(uuid, text, text, text, jsonb, boolean) from public, anon;
revoke all on function extrato_desfazer(uuid, text) from public, anon;
revoke all on function extrato_vincular(uuid, uuid, text, text) from public, anon;
revoke all on function extrato_desvincular(uuid, text) from public, anon;
revoke all on function extrato_revisar(uuid, text, text) from public, anon;
grant execute on function extrato_importar(uuid, text, text, text, jsonb, boolean) to authenticated, service_role;
grant execute on function extrato_desfazer(uuid, text) to authenticated, service_role;
grant execute on function extrato_vincular(uuid, uuid, text, text) to authenticated, service_role;
grant execute on function extrato_desvincular(uuid, text) to authenticated, service_role;
grant execute on function extrato_revisar(uuid, text, text) to authenticated, service_role;

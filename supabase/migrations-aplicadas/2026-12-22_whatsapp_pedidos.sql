-- Pedidos pelo WhatsApp, fase 1. APLICADA em 22/12/2026. Desenho: docs/superpowers/specs/2026-12-22-whatsapp-pedidos-design.md
-- Depende das migrations até 2026-12-28 (usa _criar_pedido_core e criar_pedido_entrega, sem alterá-los).
-- Tudo aqui é só service_role: RLS ligada sem policy e execute revogado de anon/authenticated.
-- Sem begin/commit: aplicar com apply_migration, que já roda numa transação.

set local lock_timeout = '5s';

-- canal é separado de origem: o pedido do WhatsApp continua 'proprio'. Nulo = site (e marketplaces).
alter table pedidos add column canal text;
alter table pedidos add constraint pedidos_canal_check check (canal is null or (canal = 'whatsapp' and origem = 'proprio'));

create table whatsapp_conversas (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  telefone text not null check (telefone ~ '^[0-9]{8,15}$'),
  nome_contato text,
  -- cliente TÉCNICO criado pelo bot; nunca uma conta existente achada pelo telefone
  cliente_id uuid references perfis(id) on delete set null,
  estado text not null default 'bot' check (estado in ('bot', 'humano')),
  motivo_humano text,
  trava_token uuid,
  trava_ate timestamptz,
  criado_em timestamptz not null default now(),
  unique (loja_id, telefone),
  unique (id, loja_id)
);

create table whatsapp_mensagens (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  loja_id uuid not null,
  conversa_id uuid not null,
  wamid text unique,
  direcao text not null check (direcao in ('entrada', 'saida')),
  tipo text not null default 'text' check (tipo in ('text', 'audio', 'image', 'outro')),
  texto text check (length(texto) <= 4000),
  -- só o id da mídia na Meta; o arquivo nunca é guardado
  midia_id text,
  midia_mime text,
  processada_em timestamptz,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null default now() + interval '90 days',
  foreign key (conversa_id, loja_id) references whatsapp_conversas (id, loja_id) on delete cascade
);
create index idx_whatsapp_mensagens_conversa on whatsapp_mensagens (conversa_id, seq);
create index idx_whatsapp_mensagens_expira on whatsapp_mensagens (expira_em);

create table whatsapp_rascunhos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null,
  conversa_id uuid not null,
  status text not null default 'aberto' check (status in ('aberto', 'usado', 'descartado')),
  versao integer not null default 1,
  itens jsonb not null default '[]'::jsonb check (jsonb_typeof(itens) = 'array'),
  tipo_entrega text not null default 'retirada' check (tipo_entrega in ('retirada', 'entrega')),
  entrega jsonb,
  taxa numeric(10,2) not null default 0,
  distancia numeric(6,2),
  metodo text check (metodo in ('pix', 'cartao')),
  -- o que o cliente VIU: o "sim" vale só pra essa versão, esse total e essa mensagem
  resumo_versao integer,
  resumo_total numeric(10,2),
  resumo_mensagem_id uuid references whatsapp_mensagens(id) on delete set null,
  pedido_id uuid references pedidos(id) on delete set null,
  usado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  foreign key (conversa_id, loja_id) references whatsapp_conversas (id, loja_id) on delete cascade
);
create unique index uq_whatsapp_rascunho_aberto on whatsapp_rascunhos (conversa_id) where status = 'aberto';
create index idx_whatsapp_rascunhos_conversa on whatsapp_rascunhos (conversa_id, criado_em desc);

create table whatsapp_uso (
  id bigint generated always as identity primary key,
  loja_id uuid not null references lojas(id) on delete cascade,
  conversa_id uuid references whatsapp_conversas(id) on delete set null,
  tipo text not null check (tipo in ('llm', 'audio', 'imagem')),
  tokens_entrada integer not null default 0,
  tokens_saida integer not null default 0,
  criado_em timestamptz not null default now()
);
create index idx_whatsapp_uso_loja on whatsapp_uso (loja_id, criado_em);
create index idx_whatsapp_uso_conversa on whatsapp_uso (conversa_id, criado_em);

-- qualquer mudança no conteúdo sobe a versão e invalida o resumo: o código não tem como esquecer
create function _whatsapp_rascunho_versao() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if (new.itens, new.tipo_entrega, new.entrega, new.taxa, new.distancia, new.metodo)
     is distinct from (old.itens, old.tipo_entrega, old.entrega, old.taxa, old.distancia, old.metodo) then
    new.versao := old.versao + 1;
    new.resumo_versao := null;
    new.resumo_total := null;
    new.resumo_mensagem_id := null;
  end if;
  new.atualizado_em := now();
  return new;
end $$;
create trigger whatsapp_rascunhos_versao before update on whatsapp_rascunhos
  for each row execute function _whatsapp_rascunho_versao();

-- entrada de mensagem (o webhook da fase seguinte chama isto). Reenvio da Meta (mesmo wamid) não duplica.
create function whatsapp_receber_mensagem(
  p_loja_id uuid, p_telefone text, p_nome text, p_wamid text, p_tipo text, p_texto text, p_midia_id text, p_midia_mime text
) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  v_conversa uuid;
  v_msg uuid;
begin
  insert into whatsapp_conversas (loja_id, telefone, nome_contato) values (p_loja_id, p_telefone, left(p_nome, 80))
  on conflict (loja_id, telefone) do update set nome_contato = coalesce(excluded.nome_contato, whatsapp_conversas.nome_contato)
  returning id into v_conversa;
  insert into whatsapp_mensagens (loja_id, conversa_id, wamid, direcao, tipo, texto, midia_id, midia_mime)
  values (p_loja_id, v_conversa, p_wamid, 'entrada', p_tipo, left(p_texto, 4000), p_midia_id, p_midia_mime)
  on conflict (wamid) do nothing
  returning id into v_msg;
  return jsonb_build_object('conversa_id', v_conversa, 'nova', v_msg is not null);
end $$;

create function whatsapp_travar(p_conversa_id uuid, p_token uuid, p_segundos integer) returns boolean
language plpgsql security definer set search_path to 'public' as $$
begin
  update whatsapp_conversas set trava_token = p_token, trava_ate = now() + make_interval(secs => p_segundos)
   where id = p_conversa_id and (trava_ate is null or trava_ate < now());
  return found;
end $$;

-- só solta a própria trava
create function whatsapp_destravar(p_conversa_id uuid, p_token uuid) returns void
language sql security definer set search_path to 'public' as $$
  update whatsapp_conversas set trava_token = null, trava_ate = null where id = p_conversa_id and trava_token = p_token;
$$;

-- reserva atômica de uso: null = estourou o limite da conversa (15 min) ou o teto de tokens da loja no mês
create function whatsapp_reservar_uso(p_conversa_id uuid, p_tipo text, p_limite_conversa integer, p_limite_tokens_mes bigint)
returns bigint
language plpgsql security definer set search_path to 'public' as $$
declare
  v_loja uuid;
  v_id bigint;
begin
  select loja_id into v_loja from whatsapp_conversas where id = p_conversa_id;
  if v_loja is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('whatsapp_uso:' || v_loja::text, 0));
  if (select count(*) from whatsapp_uso where conversa_id = p_conversa_id and criado_em > now() - interval '15 minutes') >= p_limite_conversa then
    return null;
  end if;
  if (select coalesce(sum(tokens_entrada::bigint + tokens_saida), 0) from whatsapp_uso
       where loja_id = v_loja and criado_em >= date_trunc('month', now())) >= p_limite_tokens_mes then
    return null;
  end if;
  insert into whatsapp_uso (loja_id, conversa_id, tipo) values (v_loja, p_conversa_id, p_tipo) returning id into v_id;
  return v_id;
end $$;

-- cria o pedido pelo MESMO núcleo do site. Loja e cliente saem da conversa, nunca de quem chama.
create function _whatsapp_gerar_pedido(p_rascunho_id uuid) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare
  d whatsapp_rascunhos%rowtype;
  v_cliente uuid;
  v_metodo text;
begin
  select * into d from whatsapp_rascunhos where id = p_rascunho_id;
  select cliente_id into v_cliente from whatsapp_conversas where id = d.conversa_id and loja_id = d.loja_id;
  if v_cliente is null then raise exception 'whatsapp_sem_cliente'; end if;
  if jsonb_array_length(d.itens) = 0 then raise exception 'whatsapp_carrinho_vazio'; end if;
  -- cartão é por link: débito ou crédito só se decide na página de pagamento
  v_metodo := case when d.metodo = 'pix' then 'pix' end;
  if d.tipo_entrega = 'entrega' then
    return criar_pedido_entrega(v_cliente, d.loja_id, d.itens, 'mercado_pago', v_metodo, d.entrega, d.taxa, d.distancia);
  end if;
  return _criar_pedido_core(v_cliente, d.loja_id, d.itens, 'mercado_pago', v_metodo);
end $$;

-- preço de verdade sem gravar nada: cria o pedido num bloco e desfaz (as variáveis sobrevivem ao rollback)
create function whatsapp_cotar(p_rascunho_id uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  v_id uuid;
  v_r jsonb;
begin
  begin
    v_id := _whatsapp_gerar_pedido(p_rascunho_id);
    select jsonb_build_object('total', p.valor_total, 'taxa', p.taxa_entrega, 'itens',
             (select coalesce(jsonb_agg(jsonb_build_object('nome', i.nome_produto_no_momento, 'tamanho', i.tamanho_nome,
                       'quantidade', i.quantidade, 'preco', i.preco_no_momento, 'opcoes', i.opcoes, 'observacoes', i.observacoes)), '[]'::jsonb)
                from pedido_itens i where i.pedido_id = p.id))
      into v_r from pedidos p where p.id = v_id;
    raise exception 'whatsapp_desfazer' using errcode = 'WA001';
  exception when sqlstate 'WA001' then
    null;
  end;
  return v_r;
end $$;

-- o "sim": vale para UMA versão, UM total e a mensagem de resumo que o cliente viu. Repetir devolve o mesmo pedido.
create function whatsapp_criar_pedido(p_rascunho_id uuid, p_versao integer, p_total numeric, p_mensagem_id uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  d whatsapp_rascunhos%rowtype;
  c whatsapp_conversas%rowtype;
  v_resumo record;
  v_pedido uuid;
  v_total numeric(10,2);
begin
  select * into d from whatsapp_rascunhos where id = p_rascunho_id for update;
  if not found then raise exception 'whatsapp_rascunho_mudou'; end if;
  if d.status = 'usado' and d.resumo_versao = p_versao and d.pedido_id is not null then
    select valor_total into v_total from pedidos where id = d.pedido_id;
    return jsonb_build_object('pedido_id', d.pedido_id, 'novo', false, 'total', v_total);
  end if;
  if d.status <> 'aberto' or d.versao <> p_versao or d.resumo_versao is distinct from d.versao
     or d.resumo_total is distinct from p_total then
    raise exception 'whatsapp_rascunho_mudou';
  end if;
  select * into c from whatsapp_conversas where id = d.conversa_id and loja_id = d.loja_id;
  if c.estado <> 'bot' then raise exception 'whatsapp_com_atendente'; end if;

  select seq, criado_em into v_resumo from whatsapp_mensagens
   where id = d.resumo_mensagem_id and conversa_id = d.conversa_id and direcao = 'saida';
  if not found or v_resumo.criado_em < now() - interval '1 hour'
     or exists (select 1 from whatsapp_mensagens where conversa_id = d.conversa_id and direcao = 'saida' and seq > v_resumo.seq)
     or not exists (select 1 from whatsapp_mensagens where id = p_mensagem_id and conversa_id = d.conversa_id
                       and direcao = 'entrada' and tipo in ('text', 'audio') and seq > v_resumo.seq) then
    raise exception 'whatsapp_sem_confirmacao';
  end if;

  v_pedido := _whatsapp_gerar_pedido(d.id);
  select valor_total into v_total from pedidos where id = v_pedido;
  -- raise (e não return): desfaz o pedido, os itens e as reservas
  if v_total is distinct from p_total then raise exception 'whatsapp_total_mudou'; end if;

  -- o painel já prefere estes campos ao perfil; o perfil técnico não tem telefone de verdade
  update pedidos set canal = 'whatsapp', cliente_nome_externo = c.nome_contato, cliente_celular_externo = c.telefone
   where id = v_pedido;
  update whatsapp_rascunhos set status = 'usado', pedido_id = v_pedido, usado_em = now() where id = d.id;
  return jsonb_build_object('pedido_id', v_pedido, 'novo', true, 'total', v_total);
end $$;

-- retenção. Agendar no pg_cron só quando o webhook existir (ver a spec).
create function whatsapp_limpar_expirados() returns integer
language plpgsql security definer set search_path to 'public' as $$
declare v_n integer;
begin
  delete from whatsapp_mensagens where expira_em < now();
  get diagnostics v_n = row_count;
  delete from whatsapp_rascunhos where atualizado_em < now() - interval '90 days';
  delete from whatsapp_uso where criado_em < now() - interval '90 days';
  return v_n;
end $$;

do $$
declare t text; f text;
begin
  foreach t in array array['whatsapp_conversas', 'whatsapp_mensagens', 'whatsapp_rascunhos', 'whatsapp_uso'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from public, anon, authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
  foreach f in array array[
    '_whatsapp_rascunho_versao()', 'whatsapp_receber_mensagem(uuid,text,text,text,text,text,text,text)',
    'whatsapp_travar(uuid,uuid,integer)', 'whatsapp_destravar(uuid,uuid)', 'whatsapp_reservar_uso(uuid,text,integer,bigint)',
    '_whatsapp_gerar_pedido(uuid)', 'whatsapp_cotar(uuid)', 'whatsapp_criar_pedido(uuid,integer,numeric,uuid)',
    'whatsapp_limpar_expirados()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f not like '\_%' then execute format('grant execute on function %s to service_role', f); end if;
  end loop;
end $$;

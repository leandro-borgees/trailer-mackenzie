-- WhatsApp fase 2: número conectado, cobrança única por pedido, aviso de pagamento e atendimento humano. APLICADA em 22/12/2026.
-- Aplicar DEPOIS de 2026-12-22_whatsapp_pedidos.sql. Tudo só service_role. Sem begin/commit (apply_migration já usa transação).

set local lock_timeout = '5s';

create table whatsapp_numeros (
  loja_id uuid primary key references lojas(id) on delete cascade,
  waba_id text not null,
  phone_number_id text not null unique,
  numero_exibicao text,
  -- true: o número continua no app WhatsApp Business do celular
  coexistencia boolean not null default false,
  conectado_em timestamptz not null default now()
);

create table whatsapp_numeros_secretos (
  loja_id uuid primary key references whatsapp_numeros(loja_id) on delete cascade,
  access_token text not null,
  pin text
);

create table whatsapp_cobrancas (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  pedido_id uuid not null references pedidos(id) on delete cascade,
  tipo text not null check (tipo in ('pix', 'cartao')),
  status text not null default 'criando'
    check (status in ('criando', 'aberta', 'em_analise', 'aprovada', 'incerta', 'recusada', 'cancelada', 'falhou')),
  -- X-Idempotency-Key enviada ao Mercado Pago
  chave uuid not null default gen_random_uuid(),
  referencia text,
  qr_code text,
  expira_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
-- UMA cobrança viva por pedido
create unique index uq_whatsapp_cobranca_viva on whatsapp_cobrancas (pedido_id)
  where status in ('criando', 'aberta', 'em_analise', 'aprovada', 'incerta');

create table whatsapp_avisos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  pedido_id uuid not null references pedidos(id) on delete cascade,
  tipo text not null default 'pago' check (tipo in ('pago')),
  status text not null default 'pendente' check (status in ('pendente', 'enviando', 'enviado', 'falhou', 'incerto')),
  tentativas integer not null default 0,
  erro text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (pedido_id, tipo)
);

-- o aviso nasce da mudança REAL do pedido. security definer: quem dispara pode ser o lojista (liberar sem estoque).
-- Nunca pode derrubar a confirmação do pagamento.
create function _whatsapp_avisar_pago() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  begin
    insert into whatsapp_avisos (loja_id, pedido_id) values (new.loja_id, new.id) on conflict (pedido_id, tipo) do nothing;
  exception when others then
    raise warning 'whatsapp: aviso não enfileirado (%): %', new.id, sqlerrm;
  end;
  return null;
end $$;
create trigger whatsapp_pedidos_pago after update of status on pedidos for each row
  when (old.status = 'aguardando_pagamento' and new.status = 'em_preparo' and new.canal = 'whatsapp')
  execute function _whatsapp_avisar_pago();

-- quem pode cobrar agora. Trava o pedido: duas chamadas ao mesmo tempo viram uma cobrança.
-- acao: nova | reusar | cancelar_pix | ocupada | paga | indisponivel
create function whatsapp_reservar_cobranca(p_pedido_id uuid, p_tipo text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  p pedidos%rowtype;
  c whatsapp_cobrancas%rowtype;
begin
  select * into p from pedidos where id = p_pedido_id for update;
  if not found or p.canal is distinct from 'whatsapp' or p.status = 'cancelado' then
    return jsonb_build_object('acao', 'indisponivel');
  end if;
  -- pago sem estoque continua "aguardando_pagamento": também não se cobra de novo
  if p.status <> 'aguardando_pagamento' or p.estoque_pendente_em is not null then
    return jsonb_build_object('acao', 'paga');
  end if;
  if p.criado_em < now() - interval '1 hour' then return jsonb_build_object('acao', 'indisponivel'); end if;

  select * into c from whatsapp_cobrancas
   where pedido_id = p.id and status in ('criando', 'aberta', 'em_analise', 'aprovada', 'incerta') for update;
  if found then
    if c.status = 'criando' and c.atualizado_em < now() - interval '2 minutes' then
      -- Pix que ninguém recebeu não pode ser pago; cartão pode ter sido cobrado
      update whatsapp_cobrancas set status = case when c.tipo = 'pix' then 'falhou' else 'incerta' end, atualizado_em = now() where id = c.id;
      if c.tipo = 'cartao' then return jsonb_build_object('acao', 'ocupada'); end if;
    elsif c.status = 'aberta' then
      if p_tipo = 'pix' and c.expira_em > now() then
        return jsonb_build_object('acao', 'reusar', 'id', c.id, 'qr_code', c.qr_code);
      end if;
      return jsonb_build_object('acao', 'cancelar_pix', 'id', c.id, 'referencia', c.referencia);
    else
      return jsonb_build_object('acao', 'ocupada', 'id', c.id, 'status', c.status, 'referencia', c.referencia);
    end if;
  end if;

  update pedidos set pagamento_metodo = case when p_tipo = 'pix' then 'pix' else 'credito' end where id = p.id;
  insert into whatsapp_cobrancas (loja_id, pedido_id, tipo) values (p.loja_id, p.id, p_tipo) returning * into c;
  return jsonb_build_object('acao', 'nova', 'id', c.id, 'chave', c.chave);
end $$;

-- pega avisos pra enviar. Quem ficou em "enviando" (processo morreu) vira incerto e NÃO é reenviado.
create function whatsapp_reivindicar_avisos(p_limite integer) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v_r jsonb;
begin
  update whatsapp_avisos set status = 'incerto', atualizado_em = now()
   where status = 'enviando' and atualizado_em < now() - interval '5 minutes';
  with escolhidos as (
    select id from whatsapp_avisos where status = 'pendente' order by criado_em limit p_limite for update skip locked
  ), marcados as (
    update whatsapp_avisos a set status = 'enviando', tentativas = a.tentativas + 1, atualizado_em = now()
      from escolhidos e where a.id = e.id returning a.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'loja_id', m.loja_id, 'loja_slug', l.slug, 'pedido_id', m.pedido_id,
           'tentativas', m.tentativas, 'conversa_id', w.id, 'telefone', w.telefone,
           'ultima_entrada', (select max(criado_em) from whatsapp_mensagens g where g.conversa_id = w.id and g.direcao = 'entrada'))), '[]'::jsonb)
    into v_r
    from marcados m
    join lojas l on l.id = m.loja_id
    left join lateral (
      select c.id, c.telefone from whatsapp_rascunhos r join whatsapp_conversas c on c.id = r.conversa_id
       where r.pedido_id = m.pedido_id limit 1
    ) w on true;
  return v_r;
end $$;

-- resposta que o dono mandou pelo celular (coexistência): grava e tira o robô da conversa
create function whatsapp_registrar_eco(p_loja_id uuid, p_telefone text, p_wamid text, p_tipo text, p_texto text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_conversa uuid;
begin
  if exists (select 1 from whatsapp_mensagens where wamid = p_wamid) then return; end if;
  insert into whatsapp_conversas (loja_id, telefone, estado, motivo_humano) values (p_loja_id, p_telefone, 'humano', 'Respondido pelo celular')
  on conflict (loja_id, telefone) do update set estado = 'humano', motivo_humano = 'Respondido pelo celular'
  returning id into v_conversa;
  insert into whatsapp_mensagens (loja_id, conversa_id, wamid, direcao, tipo, texto, processada_em)
  values (p_loja_id, v_conversa, p_wamid, 'saida', p_tipo, left(p_texto, 4000), now())
  on conflict (wamid) do nothing;
end $$;

-- assumir / devolver. Devolver descarta o que chegou durante o atendimento, pro robô não responder mensagem velha.
create function whatsapp_definir_atendimento(p_loja_id uuid, p_conversa_id uuid, p_humano boolean) returns boolean
language plpgsql security definer set search_path to 'public' as $$
begin
  update whatsapp_conversas set estado = case when p_humano then 'humano' else 'bot' end,
         motivo_humano = case when p_humano then 'Assumido pela loja' end
   where id = p_conversa_id and loja_id = p_loja_id;
  if not found then return false; end if;
  if not p_humano then
    update whatsapp_mensagens set processada_em = now() where conversa_id = p_conversa_id and direcao = 'entrada' and processada_em is null;
  end if;
  return true;
end $$;

do $$
declare t text; f text;
begin
  foreach t in array array['whatsapp_numeros', 'whatsapp_numeros_secretos', 'whatsapp_cobrancas', 'whatsapp_avisos'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from public, anon, authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
  foreach f in array array[
    '_whatsapp_avisar_pago()', 'whatsapp_reservar_cobranca(uuid,text)', 'whatsapp_reivindicar_avisos(integer)',
    'whatsapp_registrar_eco(uuid,text,text,text,text)', 'whatsapp_definir_atendimento(uuid,uuid,boolean)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f not like '\_%' then execute format('grant execute on function %s to service_role', f); end if;
  end loop;
end $$;

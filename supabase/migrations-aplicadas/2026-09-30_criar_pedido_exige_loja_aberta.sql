-- Loja fechada não recebe pedido: a regra "aberta agora" passa a valer no servidor
-- (antes só a UI escondia o cardápio; um cliente com a tela já aberta ainda conseguia pedir).
-- Regra (espelha src/lib/loja/horario.ts): chave manual `aberto` ligada E, se
-- `abertura_automatica`, dentro do horário semanal no fuso da UF da loja.
-- Aplicada em 2 migrations no Supabase: `loja_aberta_agora` (este arquivo, funções abaixo)
-- e `criar_pedido_exige_loja_aberta`, que só ACRESCENTA, logo depois do teste de loja
-- ativa dentro de criar_pedido:
--
--   if not loja_aberta_agora(p_loja_id) then
--     raise exception 'A loja está fechada no momento e não está recebendo pedidos.';
--   end if;
--
-- Corpo completo da criar_pedido: ver schema-ifood-condominio.sql (última versão).
-- Versão anterior (para reverter): _backup_criar_pedido_antes_loja_aberta.sql.
-- Pedido do iFood NÃO passa por aqui (vem por ifood_registrar_pedido).

create or replace function horario_aberto(p_horario jsonb, p_uf text, p_agora timestamptz default now())
returns boolean
language plpgsql
stable
set search_path to 'public'
as $$
declare
  v_tz text;
  v_local timestamp;
  v_dia int;
  v_min int;
  v_h jsonb;
  e jsonb;
  v_abre int;
  v_fecha int;
  v_hora_re text := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
begin
  v_tz := case upper(coalesce(p_uf, ''))
    when 'AC' then 'America/Rio_Branco'
    when 'AM' then 'America/Manaus'
    when 'RO' then 'America/Porto_Velho'
    when 'RR' then 'America/Boa_Vista'
    when 'MT' then 'America/Cuiaba'
    when 'MS' then 'America/Campo_Grande'
    else 'America/Sao_Paulo'
  end;
  v_local := p_agora at time zone v_tz;
  v_dia := extract(dow from v_local)::int;
  v_min := extract(hour from v_local)::int * 60 + extract(minute from v_local)::int;

  -- sem horário salvo o app assume o padrão (segunda a sábado, 18:00-23:00)
  if p_horario is null or jsonb_typeof(p_horario) <> 'array' then
    v_h := '[{"dia":1,"ativo":true,"abre":"18:00","fecha":"23:00"},{"dia":2,"ativo":true,"abre":"18:00","fecha":"23:00"},{"dia":3,"ativo":true,"abre":"18:00","fecha":"23:00"},{"dia":4,"ativo":true,"abre":"18:00","fecha":"23:00"},{"dia":5,"ativo":true,"abre":"18:00","fecha":"23:00"},{"dia":6,"ativo":true,"abre":"18:00","fecha":"23:00"}]'::jsonb;
  else
    v_h := p_horario;
  end if;

  for e in select x from jsonb_array_elements(v_h) x loop
    if jsonb_typeof(e) = 'object'
       and coalesce(e->>'dia', '') ~ '^[0-6]$'
       and (e->>'ativo') = 'true'
       and coalesce(e->>'abre', '') ~ v_hora_re
       and coalesce(e->>'fecha', '') ~ v_hora_re then
      v_abre := split_part(e->>'abre', ':', 1)::int * 60 + split_part(e->>'abre', ':', 2)::int;
      v_fecha := split_part(e->>'fecha', ':', 1)::int * 60 + split_part(e->>'fecha', ':', 2)::int;
      if (e->>'dia')::int = v_dia then
        if v_fecha > v_abre then
          if v_min >= v_abre and v_min < v_fecha then return true; end if;
        elsif v_min >= v_abre then
          return true;
        end if;
      end if;
      -- expediente de ontem que vira a noite
      if (e->>'dia')::int = (v_dia + 6) % 7 and v_fecha <= v_abre and v_min < v_fecha then
        return true;
      end if;
    end if;
  end loop;
  return false;
end;
$$;

create or replace function loja_aberta_agora(p_loja_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  c loja_config%rowtype;
begin
  select * into c from loja_config where loja_id = p_loja_id;
  if not found then return true; end if;
  if not c.aberto then return false; end if;
  if not c.abertura_automatica then return true; end if;
  return horario_aberto(c.horario_funcionamento, c.endereco_uf, now());
end;
$$;

revoke all on function loja_aberta_agora(uuid) from public;
grant execute on function loja_aberta_agora(uuid) to authenticated, service_role;

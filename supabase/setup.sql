-- Navidad Familiar: esquema inicial para Supabase
-- Ejecuta este archivo completo en Supabase > SQL Editor > New query.

create table if not exists public.app_config (
  id integer primary key check (id = 1),
  stage text not null default 'round1' check (stage in ('round1','final','closed')),
  final_options jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
insert into public.app_config (id, stage, final_options)
values (1, 'round1', '[]'::jsonb)
on conflict (id) do nothing;

create table if not exists public.participants (
  id uuid primary key default gen_random_uuid(),
  display_name text not null,
  normalized_name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.votes (
  id bigint generated always as identity primary key,
  participant_id uuid not null references public.participants(id) on delete cascade,
  stage text not null check (stage in ('round1','final')),
  color text not null check (color in ('Azul','Blanca','Negra','Roja','Verde','FINAL')),
  design_id text not null,
  created_at timestamptz not null default now(),
  constraint votes_one_per_color unique (participant_id, stage, color),
  constraint votes_stage_color check (
    (stage = 'round1' and color in ('Azul','Blanca','Negra','Roja','Verde')) or
    (stage = 'final' and color = 'FINAL')
  )
);

alter table public.app_config enable row level security;
alter table public.participants enable row level security;
alter table public.votes enable row level security;

drop policy if exists "Public can read voting stage" on public.app_config;
create policy "Public can read voting stage" on public.app_config for select to anon, authenticated using (true);
-- No se habilita lectura directa de participantes ni votos. Las estadísticas se entregan
-- mediante una función agregada que no revela nombres ni elecciones individuales.

create or replace function public.save_round1_votes(p_name text, p_votes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_normalized text;
  v_participant uuid;
  v_color text;
  v_design text;
  v_count integer;
  v_stage text;
begin
  v_name := trim(regexp_replace(coalesce(p_name,''), '\s+', ' ', 'g'));
  if length(v_name) < 2 or length(v_name) > 60 then
    raise exception 'Escribe tu nombre y apellido (entre 2 y 60 caracteres).';
  end if;
  v_normalized := lower(v_name);
  select stage into v_stage from public.app_config where id = 1;
  if v_stage <> 'round1' then raise exception 'La primera ronda no está abierta.'; end if;
  if jsonb_typeof(p_votes) <> 'object' or (select count(*) from jsonb_object_keys(p_votes)) <> 5 then
    raise exception 'Debes elegir una camiseta de cada uno de los cinco colores.';
  end if;
  foreach v_color in array array['Azul','Blanca','Negra','Roja','Verde'] loop
    if not (p_votes ? v_color) then raise exception 'Falta elegir una camiseta de color %.', v_color; end if;
    v_design := p_votes ->> v_color;
    if v_design !~ ('^' || v_color || '-[0-9]{2}$') then
      raise exception 'El diseño seleccionado no corresponde al color %.', v_color;
    end if;
  end loop;
  select id into v_participant from public.participants where normalized_name = v_normalized;
  if v_participant is not null and exists (select 1 from public.votes where participant_id = v_participant and stage = 'round1') then
    raise exception 'Este nombre ya registró sus cinco elecciones.';
  end if;
  if v_participant is null then
    insert into public.participants(display_name, normalized_name) values (v_name, v_normalized) returning id into v_participant;
  end if;

  for v_color, v_design in select key, value from jsonb_each_text(p_votes) loop
    insert into public.votes(participant_id, stage, color, design_id)
    values (v_participant, 'round1', v_color, v_design)
    on conflict (participant_id, stage, color) do update set design_id = excluded.design_id, created_at = now();
  end loop;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.vote_final(p_name text, p_design_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_normalized text;
  v_participant uuid;
  v_stage text;
  v_options jsonb;
begin
  v_name := trim(regexp_replace(coalesce(p_name,''), '\s+', ' ', 'g'));
  if length(v_name) < 2 or length(v_name) > 60 then raise exception 'Escribe tu nombre y apellido.'; end if;
  v_normalized := lower(v_name);
  select stage, final_options into v_stage, v_options from public.app_config where id = 1;
  if v_stage <> 'final' then raise exception 'La votación final no está abierta.'; end if;
  if not exists (select 1 from jsonb_array_elements_text(v_options) as x(value) where x.value = p_design_id) then
    raise exception 'Este diseño no está habilitado para la votación final.';
  end if;
  select id into v_participant from public.participants where normalized_name = v_normalized;
  if v_participant is not null and exists (select 1 from public.votes where participant_id = v_participant and stage = 'final') then
    raise exception 'Este nombre ya registró su voto final.';
  end if;
  if v_participant is null then
    insert into public.participants(display_name, normalized_name) values (v_name, v_normalized) returning id into v_participant;
  end if;
  insert into public.votes(participant_id, stage, color, design_id)
  values (v_participant, 'final', 'FINAL', p_design_id)
  on conflict (participant_id, stage, color) do update set design_id = excluded.design_id, created_at = now();
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.get_public_stats()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'stage', (select stage from public.app_config where id = 1),
    'final_options', (select final_options from public.app_config where id = 1),
    'participant_count', (select count(*) from public.participants),
    'vote_totals', coalesce((
      select jsonb_agg(jsonb_build_object('stage', stage, 'color', color, 'design_id', design_id, 'total', total))
      from (select stage, color, design_id, count(*) as total from public.votes group by stage, color, design_id) s
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.save_round1_votes(text,jsonb) from public;
revoke all on function public.vote_final(text,text) from public;
revoke all on function public.get_public_stats() from public;
grant execute on function public.save_round1_votes(text,jsonb) to anon, authenticated;
grant execute on function public.vote_final(text,text) to anon, authenticated;
grant execute on function public.get_public_stats() to anon, authenticated;
grant select on public.app_config to anon, authenticated;

-- ADMINISTRACIÓN MANUAL (ejecuta estas instrucciones desde SQL Editor):
-- 1) Consultar resultados de primera ronda:
-- select color, design_id, count(*) as votos from public.votes where stage='round1' group by color, design_id order by color, votos desc;
-- 2) Abrir ronda final (reemplaza los IDs por los cinco ganadores):
-- update public.app_config set stage='final', final_options='["Azul-01","Blanca-01","Negra-01","Roja-01","Verde-01"]'::jsonb, updated_at=now() where id=1;
-- 3) Cerrar votaciones:
-- update public.app_config set stage='closed', updated_at=now() where id=1;
-- 4) Para volver a iniciar desde cero (BORRA todos los votos y participantes):
-- truncate public.votes, public.participants restart identity cascade;
-- update public.app_config set stage='round1', final_options='[]'::jsonb, updated_at=now() where id=1;

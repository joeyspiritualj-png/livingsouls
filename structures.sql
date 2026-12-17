-- Run after schema.sql, centres.sql and assign-centres.sql
create table structures(id uuid primary key default gen_random_uuid(), name text not null, type text not null check(type in ('NPO','NPC','NGO','Church','Trust')),
  reg_no text not null, address text not null, phone text not null, municipality text not null, wards text,
  status text not null default 'pending' check(status in ('pending','approved','returned','declined')));
alter table profiles add column structure_id uuid references structures, add column platform_admin boolean not null default false;
create function is_platform() returns boolean language sql security definer set search_path=public as $$ select coalesce((select platform_admin from profiles where id=auth.uid()),false) $$;
create function my_structure() returns uuid language sql security definer set search_path=public as $$ select p.structure_id from profiles p join structures s on s.id=p.structure_id where p.id=auth.uid() and p.approved and s.status='approved' $$;
create or replace function my_role() returns app_role language sql security definer set search_path=public as $$ select role from profiles where id=auth.uid() and my_structure() is not null $$;
alter table structures enable row level security;
create policy s_read on structures for select to authenticated using (is_platform() or id=(select structure_id from profiles where id=auth.uid()));
create function list_structures() returns table(id uuid,name text,municipality text) language sql security definer set search_path=public as $$ select id,name,municipality from structures where status='approved' order by name $$;
create function join_structure(s uuid) returns void language sql security definer set search_path=public as $$
  update profiles set structure_id=s, role='volunteer', approved=false where id=auth.uid() and structure_id is null and exists(select 1 from structures where id=s and status='approved') $$;
create function register_structure(d jsonb) returns void language plpgsql security definer set search_path=public as $$
declare n uuid; begin
  if auth.uid() is null or exists(select 1 from profiles where id=auth.uid() and structure_id is not null) then raise exception 'Not allowed'; end if;
  insert into structures(name,type,reg_no,address,phone,municipality,wards) values(d->>'name',d->>'type',d->>'reg_no',d->>'address',d->>'phone',d->>'municipality',d->>'wards') returning id into n;
  update profiles set structure_id=n, role='admin', approved=false where id=auth.uid();
end $$;
create function decide_structure(s uuid, decision text) returns void language plpgsql security definer set search_path=public as $$ begin
  if not is_platform() then raise exception 'Not allowed'; end if;
  update structures set status=decision where id=s;
  if decision='approved' then update profiles set approved=true where structure_id=s and role='admin'; end if;
end $$;
-- Restrictive policies: these apply on top of the role rules
do $$ declare t text; begin
  foreach t in array array['donations','goods','distributions','trips','payments'] loop
    execute format('alter table %I add column structure_id uuid references structures default my_structure()', t);
    execute format('create policy iso on %I as restrictive for all to authenticated using (structure_id=my_structure()) with check (structure_id=my_structure())', t);
  end loop;
end $$;
alter table volunteers add column structure_id uuid references structures;
create function set_vol_structure() returns trigger language plpgsql security definer set search_path=public as $$ begin new.structure_id := (select structure_id from profiles where id=new.id); return new; end $$;
create trigger vol_structure before insert on volunteers for each row execute function set_vol_structure();
create policy iso on volunteers as restrictive for all to authenticated using (id=auth.uid() or structure_id=my_structure()) with check (id=auth.uid() or structure_id=my_structure());
create policy iso on slots as restrictive for all to authenticated using (volunteer_id=auth.uid() or exists(select 1 from volunteers v where v.id=volunteer_id and v.structure_id=my_structure()));
create policy iso on profiles as restrictive for all to authenticated using (id=auth.uid() or structure_id=my_structure());
revoke update on profiles from anon, authenticated;
grant update(role, approved) on profiles to authenticated;
create table needs(id bigint generated always as identity primary key, structure_id uuid not null references structures default my_structure(), municipality text not null, ward text not null, data jsonb not null, updated_at timestamptz not null default now());
alter table needs enable row level security;
create policy nr on needs for select to authenticated using (structure_id=my_structure() or is_platform());
create policy ni on needs for insert to authenticated with check (structure_id=my_structure() and my_role() in ('admin','operations','scheduler'));
-- First platform admin, after signing up:
-- update profiles set platform_admin=true where email='your@email';

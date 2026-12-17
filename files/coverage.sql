-- Run after households.sql
create table audit_log(id bigint generated always as identity primary key, structure_id uuid, user_id uuid, table_name text, action text, old_row jsonb, new_row jsonb, at timestamptz not null default now());
alter table audit_log enable row level security;
create policy a on audit_log for select to authenticated using (structure_id=my_structure() and my_role()='admin');
revoke insert, update, delete on audit_log from anon, authenticated;
create function audit() returns trigger language plpgsql security definer set search_path=public as $$
declare o jsonb; n jsonb; begin
  if tg_op<>'INSERT' then o := to_jsonb(old); end if;
  if tg_op<>'DELETE' then n := to_jsonb(new); end if;
  insert into audit_log(structure_id,user_id,table_name,action,old_row,new_row) values((coalesce(n,o)->>'structure_id')::uuid, auth.uid(), tg_table_name, tg_op, o, n);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['households','donations','payments','goods','distributions','trips'] loop
    execute format('create trigger audit after insert or update or delete on %I for each row execute function audit()', t);
  end loop;
end $$;
create table capacity(structure_id uuid references structures default my_structure(), municipality text, parcels int not null check(parcels>=0), updated_at timestamptz not null default now(), primary key(structure_id,municipality));
alter table capacity enable row level security;
create policy c on capacity for all to authenticated using (structure_id=my_structure()) with check (structure_id=my_structure() and my_role() in ('admin','scheduler'));
-- Totals only. Where structures report the same ward, the highest figure is used
create function coverage() returns table(municipality text, structures bigint, need numeric, capacity numeric, flag text) language sql security definer set search_path=public as $$
  with ok as (select id, s.municipality from structures s where status='approved'),
  latest as (select distinct on (n.structure_id,n.municipality,lower(trim(n.ward))) n.municipality, lower(trim(n.ward)) w, nullif(n.data->>'Family parcels','')::numeric p
    from needs n join ok on ok.id=n.structure_id order by n.structure_id,n.municipality,lower(trim(n.ward)),n.updated_at desc, n.id desc),
  nd as (select x.municipality, sum(x.p) need from (select l.municipality, l.w, max(l.p) p from latest l group by 1,2) x group by 1),
  cp as (select c.municipality, sum(c.parcels) cap from capacity c join ok on ok.id=c.structure_id group by 1),
  st as (select u.municipality, count(distinct u.id) n from (select id, ok.municipality from ok union select c.structure_id, c.municipality from capacity c join ok on ok.id=c.structure_id where c.parcels>0) u group by 1),
  m as (select nd.municipality from nd union select st.municipality from st)
  select m.municipality, coalesce(st.n,0), nd.need, coalesce(cp.cap,0),
    case when st.n is null then 'Gap' when coalesce(nd.need,0)=0 then 'Needs analysis missing'
      when coalesce(cp.cap,0) < nd.need*0.5 then 'Under-served' when cp.cap > nd.need*1.2 then 'Concentrated' else 'Balanced' end
  from m left join nd using(municipality) left join st using(municipality) left join cp using(municipality)
  where is_platform() or my_role()='admin' order by 1 $$;
create function overlaps() returns table(place text, day int, organisations text) language sql security definer set search_path=public as $$
  select sl.place, sl.day, string_agg(distinct s.name, ', ') from slots sl join volunteers v on v.id=sl.volunteer_id join structures s on s.id=v.structure_id
  where s.status='approved' and sl.place not in ('Home','To be assigned') and (is_platform() or my_role()='admin')
  group by 1,2 having count(distinct s.id)>1 $$;

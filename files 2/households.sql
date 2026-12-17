-- Run after structures.sql
create table households(id bigint generated always as identity primary key, structure_id uuid not null references structures default my_structure(),
  municipality text not null, address text not null, address_key text, possible_duplicate boolean not null default false,
  child_headed boolean not null default false, adult_name text, phone text,
  consent text not null default 'Pending' check(consent in ('Pending','Given')), consent_at timestamptz,
  -- follow-up, used only for child-headed households
  case_status text check(case_status in ('Call social worker','Social worker called','Assessed','Referred','Closed')), social_worker text, consent_by text, follow_up date,
  created_at timestamptz not null default now(),
  check(not child_headed or adult_name is null));
create function household_rules() returns trigger language plpgsql security definer set search_path=public as $$ begin
  new.address_key := lower(regexp_replace(new.municipality||new.address,'[^[:alnum:]]','','g'));
  if tg_op='INSERT' then
    new.possible_duplicate := exists(select 1 from households where address_key=new.address_key);
    new.case_status := case when new.child_headed then 'Call social worker' end;
  end if;
  if new.consent='Given' then
    if new.child_headed and coalesce(trim(new.consent_by),'')='' then raise exception 'Record who consented for this household'; end if;
    new.consent_at := coalesce(new.consent_at, now());
  end if;
  return new;
end $$;
create trigger household_rules before insert or update on households for each row execute function household_rules();
alter table households enable row level security;
create policy h on households for all to authenticated
  using (structure_id=my_structure() and my_role() in ('admin','operations'))
  with check (structure_id=my_structure() and my_role() in ('admin','operations'));
revoke delete, update on households from anon, authenticated;
grant update(consent, case_status, social_worker, consent_by, follow_up) on households to authenticated;

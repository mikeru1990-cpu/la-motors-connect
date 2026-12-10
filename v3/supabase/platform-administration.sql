-- Build 339: separate platform operator identities, MFA-gated metadata only.
-- No accounts seeded. Provision the verified platform owner's user UUID offline.
begin;
create table private.platform_operators(
 user_id uuid primary key references auth.users(id),
 role text not null check(role in ('platform_owner','platform_support')),
 active boolean not null default true,
 granted_at timestamptz not null default now()
);
alter table private.platform_operators enable row level security;
revoke all on private.platform_operators from public,anon,authenticated;
create table private.platform_access_audit(
 id uuid primary key default gen_random_uuid(),
 actor uuid not null references auth.users(id),
 event text not null check(event in ('directory_read')),
 occurred_at timestamptz not null default clock_timestamp()
);
alter table private.platform_access_audit enable row level security;
revoke all on private.platform_access_audit from public,anon,authenticated;
create or replace function private.read_platform_directory()
returns table(garage_id uuid,slug text,name text,status text,plan text,created_at timestamptz,trial_ends_at timestamptz)
language plpgsql security definer set search_path=''
as $$
begin
 if auth.uid() is null or coalesce(auth.jwt()->>'aal','') <> 'aal2' or not exists(
 select 1 from private.platform_operators p where p.user_id=auth.uid() and p.active and p.role in ('platform_owner','platform_support')
 ) then raise exception 'Platform access requires an active administrator and MFA' using errcode='42501'; end if;
 insert into private.platform_access_audit(actor,event) values(auth.uid(),'directory_read');
 return query select g.id,g.slug,g.name,g.status,g.plan,g.created_at,g.trial_ends_at from public.garages g order by g.created_at,g.id;
end;
$$;
revoke all on function private.read_platform_directory() from public,anon,authenticated;
grant execute on function private.read_platform_directory() to authenticated;
create or replace function public.platform_directory()
returns table(garage_id uuid,slug text,name text,status text,plan text,created_at timestamptz,trial_ends_at timestamptz)
language sql security invoker set search_path=''
as $$ select * from private.read_platform_directory() $$;
revoke all on function public.platform_directory() from public,anon,authenticated;
grant execute on function public.platform_directory() to authenticated;
commit;

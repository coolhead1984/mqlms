-- Install or upgrade in a Supabase project. Existing real workspace data is retained.
begin;

create table if not exists public.quote_studio_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table if not exists public.quote_studio_viewers (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table if not exists public.quote_studio_workspace (
  id boolean primary key default true check (id),
  revision bigint not null check (revision > 0),
  data jsonb not null check (jsonb_typeof(data) = 'object')
);

-- Provision demo admins here using an existing auth.users UUID. Legacy real
-- admins/viewers remain in their original tables. Conflicting contexts fail closed.
create table if not exists public.quote_studio_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  workspace text not null check (workspace in ('real', 'demo')),
  role text not null check (role in ('admin', 'designer', 'sales', 'accountant', 'viewer'))
);

create table if not exists public.quote_studio_demo_workspace (
  id boolean primary key default true check (id),
  revision bigint not null check (revision > 0),
  data jsonb not null check (jsonb_typeof(data) = 'object')
);
revoke all on public.quote_studio_admins, public.quote_studio_viewers,
  public.quote_studio_members, public.quote_studio_demo_workspace
  from public, anon, authenticated;
alter table public.quote_studio_admins enable row level security;
alter table public.quote_studio_viewers enable row level security;
alter table public.quote_studio_members enable row level security;
alter table public.quote_studio_demo_workspace enable row level security;
alter table public.quote_studio_workspace enable row level security;
revoke all on public.quote_studio_workspace from public, anon, authenticated;
grant select on public.quote_studio_workspace to authenticated;

create or replace function public.quote_studio_identity()
returns table(workspace text, role text)
language sql volatile security definer set search_path = ''
as $$
  select 'demo'::text, 'admin'::text
  from public.quote_studio_members m
  where m.user_id = auth.uid() and m.workspace = 'demo' and m.role = 'admin'
    and not exists (select 1 from public.quote_studio_admins a where a.user_id = m.user_id)
    and not exists (select 1 from public.quote_studio_viewers v where v.user_id = m.user_id)
  union all
  select 'real'::text,
    case when exists (select 1 from public.quote_studio_admins a where a.user_id = auth.uid())
      then 'admin' else 'viewer' end
  where auth.uid() is not null
    and not exists (select 1 from public.quote_studio_members m
      where m.user_id = auth.uid() and (m.workspace <> 'real' or m.role not in ('admin', 'viewer')))
    and (exists (select 1 from public.quote_studio_admins a where a.user_id = auth.uid())
      or exists (select 1 from public.quote_studio_viewers v where v.user_id = auth.uid()))
  union all
  select 'real'::text, m.role from public.quote_studio_members m
  where m.user_id = auth.uid() and m.workspace = 'real' and m.role in ('admin', 'viewer')
    and not exists (select 1 from public.quote_studio_admins a where a.user_id = m.user_id)
    and not exists (select 1 from public.quote_studio_viewers v where v.user_id = m.user_id);
$$;
revoke all on function public.quote_studio_identity() from public, anon, authenticated;

create or replace function public.quote_studio_current_role()
returns text language sql volatile security definer set search_path = ''
as $$ select i.role from public.quote_studio_identity() i; $$;
create or replace function public.quote_studio_context()
returns text language sql volatile security definer set search_path = ''
as $$ select i.workspace from public.quote_studio_identity() i; $$;
create or replace function public.quote_studio_is_admin()
returns boolean language sql volatile security definer set search_path = ''
as $$ select coalesce(public.quote_studio_current_role() = 'admin', false); $$;
revoke all on function public.quote_studio_current_role(), public.quote_studio_context(),
  public.quote_studio_is_admin() from public, anon;
grant execute on function public.quote_studio_current_role(), public.quote_studio_context(),
  public.quote_studio_is_admin() to authenticated;

drop policy if exists quote_studio_admin_read on public.quote_studio_workspace;
create policy quote_studio_admin_read on public.quote_studio_workspace for select to authenticated
using (public.quote_studio_is_admin() and public.quote_studio_context() = 'real');

-- The original real-viewer projection is intentionally unchanged.
create or replace function public.quote_studio_read_workspace()
returns table(revision bigint, data jsonb)
language plpgsql stable security definer set search_path = ''
as $$
declare member_role text := public.quote_studio_current_role();
begin
  if member_role is null then
    raise exception 'Workspace access denied' using errcode = '42501';
  end if;
  if public.quote_studio_context() = 'real' then
    return query
      select workspace.revision,
        case when member_role = 'admin' then workspace.data else
          (select coalesce(jsonb_object_agg(field.key, field.value), '{}'::jsonb)
           from jsonb_each(workspace.data) as field
           where field.key = any (array[
             'version', 'workspaceResetId', 'sampleData', 'nextSequence', 'nextInvoiceSequence',
             'quotes', 'invoices', 'customers', 'leads', 'projects',
             'deletedQuoteIds', 'deletedInvoiceIds', 'deletedLeadIds', 'deletedProjectIds',
             'deletedCatalogItemIds'
           ]))
          || jsonb_build_object('settings',
            (select coalesce(jsonb_object_agg(setting.key, setting.value), '{}'::jsonb)
             from jsonb_each(coalesce(workspace.data -> 'settings', '{}'::jsonb)) as setting
             where setting.key = any (array[
               'companyName', 'companyEmail', 'companyPhone', 'companyAddress', 'currency',
               'defaultValidity', 'defaultTax', 'authorizedSignatureImage', 'authorizedSignatureUpdatedAt',
               'instagramQrImage', 'instagramQrUpdatedAt', 'googleMapsQrImage', 'googleMapsQrUpdatedAt',
               'quotationTemplate', 'invoiceTemplate', 'watermarks', 'updatedAt', 'terms', 'termsHtml',
               'salesExecutives', 'leadPipelineStages', 'deletedLeadPipelineStageIds', 'packages', 'items'
             ])))
        end
      from public.quote_studio_workspace as workspace
      where workspace.id;
  elsif public.quote_studio_context() = 'demo' then
    return query select w.revision, w.data from public.quote_studio_demo_workspace w where w.id;
  end if;
end;
$$;

create or replace function public.quote_studio_save_workspace_internal(expected_revision bigint, workspace_data jsonb, allow_demo_reset boolean)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare saved_revision bigint; ctx text; old_data jsonb;
begin
  ctx := public.quote_studio_context();
  perform pg_catalog.pg_advisory_xact_lock(190014, case when ctx = 'demo' then 2 else 1 end);
  if ctx is null or public.quote_studio_context() is distinct from ctx or not public.quote_studio_is_admin() then
    raise exception 'Workspace access denied' using errcode = '42501';
  end if;
  if workspace_data is null or jsonb_typeof(workspace_data) <> 'object'
    or expected_revision is null or expected_revision < 0 then
    raise exception 'Invalid workspace or revision' using errcode = '22023';
  end if;
  if ctx = 'real' then
    if expected_revision = 0 then
      insert into public.quote_studio_workspace (id, revision, data) values (true, 1, workspace_data)
      on conflict (id) do nothing returning revision into saved_revision;
    else
      update public.quote_studio_workspace set data = workspace_data, revision = revision + 1
      where id and revision = expected_revision returning revision into saved_revision;
    end if;
  else
    select w.data into old_data from public.quote_studio_demo_workspace w where w.id;
    if not allow_demo_reset and (
      coalesce(workspace_data ->> 'workspaceResetId', '') <> coalesce(old_data ->> 'workspaceResetId', '')
      or (workspace_data -> 'sampleData' = 'true'::jsonb and coalesce(old_data -> 'sampleData', 'false'::jsonb) <> 'true'::jsonb)
    ) then
      raise exception 'Use the demo reset RPC for reset or sample replacement' using errcode = '42501';
    end if;
    if expected_revision = 0 then
      insert into public.quote_studio_demo_workspace (id, revision, data) values (true, 1, workspace_data)
      on conflict (id) do nothing returning revision into saved_revision;
    else
      update public.quote_studio_demo_workspace set data = workspace_data, revision = revision + 1
      where id and revision = expected_revision returning revision into saved_revision;
    end if;
  end if;
  if saved_revision is null then
    raise exception 'Workspace changed; reload before saving' using errcode = '40001';
  end if;
  return saved_revision;
end;
$$;
revoke all on function public.quote_studio_save_workspace_internal(bigint, jsonb, boolean) from public, anon, authenticated;

create or replace function public.quote_studio_save_workspace(expected_revision bigint, workspace_data jsonb)
returns bigint language sql security definer set search_path = ''
as $$ select public.quote_studio_save_workspace_internal(expected_revision, workspace_data, false); $$;

create or replace function public.quote_studio_reset_demo(expected_revision bigint, workspace_data jsonb)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare result bigint;
begin
  perform pg_catalog.pg_advisory_xact_lock(190014, 2);
  if public.quote_studio_context() is distinct from 'demo' or not public.quote_studio_is_admin() then
    raise exception 'Workspace access denied' using errcode = '42501';
  end if;
  result := public.quote_studio_save_workspace_internal(expected_revision, workspace_data, true);
  return result;
end;
$$;

revoke all on function public.quote_studio_read_workspace(), public.quote_studio_save_workspace(bigint, jsonb),
  public.quote_studio_reset_demo(bigint, jsonb) from public, anon;
grant execute on function public.quote_studio_read_workspace(), public.quote_studio_save_workspace(bigint, jsonb),
  public.quote_studio_reset_demo(bigint, jsonb) to authenticated;
commit;

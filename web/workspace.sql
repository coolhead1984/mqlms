-- Run in a new Supabase project. Existing Google Drive data is not imported.
create table public.quote_studio_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

revoke all on public.quote_studio_admins from public, anon, authenticated;

create table public.quote_studio_viewers (
  user_id uuid primary key references auth.users(id) on delete cascade
);

revoke all on public.quote_studio_viewers from public, anon, authenticated;

create function public.quote_studio_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.quote_studio_admins where user_id = auth.uid()
  );
$$;

revoke all on function public.quote_studio_is_admin() from public, anon;
grant execute on function public.quote_studio_is_admin() to authenticated;

create function public.quote_studio_current_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.quote_studio_admins where user_id = auth.uid()) then 'admin'
    when exists (select 1 from public.quote_studio_viewers where user_id = auth.uid()) then 'viewer'
    else null
  end;
$$;

revoke all on function public.quote_studio_current_role() from public, anon;
grant execute on function public.quote_studio_current_role() to authenticated;

create table public.quote_studio_workspace (
  id boolean primary key default true check (id),
  revision bigint not null check (revision > 0),
  data jsonb not null check (jsonb_typeof(data) = 'object')
);

alter table public.quote_studio_workspace enable row level security;
revoke all on public.quote_studio_workspace from public, anon, authenticated;
grant select on public.quote_studio_workspace to authenticated;

create policy quote_studio_admin_read
on public.quote_studio_workspace for select to authenticated
using (public.quote_studio_is_admin());

create function public.quote_studio_read_workspace()
returns table(revision bigint, data jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  member_role text := public.quote_studio_current_role();
begin
  if member_role is null then
    raise exception 'Workspace access denied' using errcode = '42501';
  end if;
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
end;
$$;

revoke all on function public.quote_studio_read_workspace() from public, anon;
grant execute on function public.quote_studio_read_workspace() to authenticated;

create function public.quote_studio_save_workspace(
  expected_revision bigint,
  workspace_data jsonb
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_revision bigint;
begin
  if not public.quote_studio_is_admin() then
    raise exception 'Workspace access denied' using errcode = '42501';
  end if;
  if workspace_data is null or jsonb_typeof(workspace_data) <> 'object'
    or expected_revision is null or expected_revision < 0 then
    raise exception 'Invalid workspace or revision' using errcode = '22023';
  end if;

  if expected_revision = 0 then
    insert into public.quote_studio_workspace (id, revision, data)
    values (true, 1, workspace_data)
    on conflict (id) do nothing
    returning revision into saved_revision;
  else
    update public.quote_studio_workspace
    set data = workspace_data, revision = revision + 1
    where id and revision = expected_revision
    returning revision into saved_revision;
  end if;

  if saved_revision is null then
    raise exception 'Workspace changed; reload before saving' using errcode = '40001';
  end if;
  return saved_revision;
end;
$$;

revoke all on function public.quote_studio_save_workspace(bigint, jsonb) from public, anon;
grant execute on function public.quote_studio_save_workspace(bigint, jsonb) to authenticated;

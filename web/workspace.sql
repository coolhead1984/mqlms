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
alter table public.quote_studio_members add column if not exists active boolean not null default true;
alter table public.quote_studio_members drop constraint if exists quote_studio_members_role_check;
alter table public.quote_studio_members add constraint quote_studio_members_role_check
  check (role ~ '^[a-z][a-z0-9_-]{0,39}$');

create table if not exists public.quote_studio_roles (
  workspace text not null check (workspace in ('real', 'demo')),
  id text not null check (id ~ '^[a-z][a-z0-9_-]{0,39}$'),
  name text not null check (length(btrim(name)) between 1 and 80),
  modules jsonb not null check (jsonb_typeof(modules) = 'object'),
  primary key (workspace, id)
);
create table if not exists public.quote_studio_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (username ~ '^[a-z][a-z0-9._-]{2,39}$')
);
insert into public.quote_studio_roles(workspace,id,name,modules)
select ctx, id, name, modules::jsonb from (values ('real'),('demo')) contexts(ctx)
cross join (values
  ('admin','Admin','{"dashboard":"view","quotes":"edit","invoices":"edit","customers":"edit","leads":"edit","projects":"edit","bookkeeping":"edit","reports":"view","catalog":"edit","settings":"edit"}'),
  ('designer','Design','{"quotes":"edit","invoices":"edit"}'),
  ('sales','Sales','{"leads":"edit"}'),
  ('auditor','Auditor','{}'),
  ('viewer','Viewer','{"dashboard":"view","quotes":"view","invoices":"view","customers":"view","leads":"view","projects":"view","catalog":"view","reports":"view"}')
) defaults(id,name,modules) on conflict do nothing;
revoke all on public.quote_studio_roles, public.quote_studio_users from public, anon, authenticated;
alter table public.quote_studio_roles enable row level security;
alter table public.quote_studio_users enable row level security;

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

create or replace function public.quote_studio_identity_for_user(subject uuid)
returns table(workspace text, role text)
language sql volatile security definer set search_path = ''
as $$
  select m.workspace, m.role
  from public.quote_studio_members m
  join public.quote_studio_roles r on r.workspace = m.workspace and r.id = m.role
  where m.user_id = subject and m.active
    and not exists (select 1 from public.quote_studio_admins a where a.user_id = m.user_id
      and (m.workspace <> 'real' or m.role <> 'admin'))
    and not exists (select 1 from public.quote_studio_viewers v where v.user_id = m.user_id
      and (m.workspace <> 'real' or m.role <> 'viewer'))
  union all
  select 'real'::text,
    case when exists (select 1 from public.quote_studio_admins a where a.user_id = subject)
      then 'admin' else 'viewer' end
  where subject is not null
    and not exists (select 1 from public.quote_studio_members m where m.user_id = subject)
    and (exists (select 1 from public.quote_studio_admins a where a.user_id = subject)
      or exists (select 1 from public.quote_studio_viewers v where v.user_id = subject));
$$;
revoke all on function public.quote_studio_identity_for_user(uuid) from public, anon, authenticated;
create or replace function public.quote_studio_identity()
returns table(workspace text, role text)
language sql volatile security definer set search_path = ''
as $$ select * from public.quote_studio_identity_for_user(auth.uid()); $$;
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

-- Site photo categories are separate from workspace history so renaming or disabling a
-- category does not remove its identity from future project uploads.
create table if not exists public.quote_studio_site_photo_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  active boolean not null default true,
  revision bigint not null default 1 check (revision > 0)
);
create unique index if not exists quote_studio_site_photo_categories_name
  on public.quote_studio_site_photo_categories (lower(name));
alter table public.quote_studio_site_photo_categories enable row level security;
revoke all on public.quote_studio_site_photo_categories from public, anon, authenticated;
grant select on public.quote_studio_site_photo_categories to service_role;

create or replace function public.quote_studio_site_photo_categories_list()
returns table(id uuid, name text, active boolean, revision bigint)
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if public.quote_studio_context() is distinct from 'real'
    or public.quote_studio_current_role() is distinct from 'admin' then
    raise exception 'Only real-workspace Admins can manage site photo categories.' using errcode = '42501';
  end if;
  return query select c.id, c.name, c.active, c.revision
    from public.quote_studio_site_photo_categories c order by lower(c.name), c.id;
end;
$$;
create or replace function public.quote_studio_site_photo_category_save(
  p_id uuid, p_name text, p_active boolean, p_revision bigint
) returns void language plpgsql volatile security definer set search_path = ''
as $$
declare clean_name text := btrim(p_name);
begin
  if public.quote_studio_context() is distinct from 'real'
    or public.quote_studio_current_role() is distinct from 'admin' then
    raise exception 'Only real-workspace Admins can manage site photo categories.' using errcode = '42501';
  end if;
  if clean_name is null or char_length(clean_name) not between 1 and 80
    or clean_name ~ '[[:cntrl:]]' or p_active is null then
    raise exception 'Enter a category name of 1-80 characters without control characters.' using errcode = '22023';
  end if;
  if p_id is null then
    if p_revision is not null then raise exception 'Invalid category revision.' using errcode = '22023'; end if;
    insert into public.quote_studio_site_photo_categories(name, active) values (clean_name, p_active);
  else
    if p_revision is null or p_revision < 1 then raise exception 'Invalid category revision.' using errcode = '22023'; end if;
    update public.quote_studio_site_photo_categories
      set name = clean_name, active = p_active, revision = revision + 1
      where id = p_id and revision = p_revision;
    if not found then
      raise exception 'The category changed or no longer exists. Reload before saving.' using errcode = '40001';
    end if;
  end if;
exception when unique_violation then
  raise exception 'A site photo category with that name already exists.' using errcode = '23505';
end;
$$;
revoke all on function public.quote_studio_site_photo_categories_list(),
  public.quote_studio_site_photo_category_save(uuid,text,boolean,bigint) from public, anon;
grant execute on function public.quote_studio_site_photo_categories_list(),
  public.quote_studio_site_photo_category_save(uuid,text,boolean,bigint) to authenticated;

-- Project Files is a real-workspace integration, independent of history saves
-- and configurable role modules. Only the Edge Function reads/writes its settings.
create table if not exists public.quote_studio_project_files_config (
  id boolean primary key default true check (id),
  folder_id text not null check (folder_id ~ '^[A-Za-z0-9_-]{1,200}$')
);
alter table public.quote_studio_project_files_config
  add column if not exists google_refresh_token text;
-- Admin-defined folder names (team folders and the subfolders of every new Designer project or
-- Auditor period); null uses the built-in defaults.
alter table public.quote_studio_project_files_config
  add column if not exists folder_layout jsonb
  check (folder_layout is null or jsonb_typeof(folder_layout) = 'object');
alter table public.quote_studio_project_files_config enable row level security;
revoke all on public.quote_studio_project_files_config from public, anon, authenticated;
grant select, insert, update on public.quote_studio_project_files_config to service_role;

-- Active real-workspace Designer and Auditor logins that an Admin can assign a Project Files folder to.
create or replace function public.quote_studio_project_files_members()
returns table(user_id uuid, label text, role text)
language sql volatile security definer set search_path = ''
as $$
  select m.user_id, coalesce(u.username, m.user_id::text), m.role
  from public.quote_studio_members m
  left join public.quote_studio_users u on u.user_id = m.user_id
  where m.workspace = 'real' and m.role in ('designer','auditor') and m.active
    and exists (select 1 from public.quote_studio_identity_for_user(m.user_id) i
      where i.workspace = 'real' and i.role = m.role)
  order by 3, 2;
$$;
revoke all on function public.quote_studio_project_files_members() from public, anon, authenticated;
grant execute on function public.quote_studio_project_files_members() to service_role;

create or replace function public.quote_studio_project_files_identity()
returns table(user_id uuid, role text)
language sql volatile security definer set search_path = ''
as $$ select auth.uid(), i.role from public.quote_studio_identity() i
  where i.workspace = 'real' and i.role in ('admin','designer','auditor'); $$;
revoke all on function public.quote_studio_project_files_identity() from public, anon;
grant execute on function public.quote_studio_project_files_identity() to authenticated;

create or replace function public.quote_studio_role_modules()
returns jsonb language sql volatile security definer set search_path = ''
as $$ select case when i.role = 'sales' then jsonb_strip_nulls(jsonb_build_object('leads',r.modules->'leads')) else r.modules end
  from public.quote_studio_identity() i
  join public.quote_studio_roles r on r.workspace = i.workspace and r.id = i.role; $$;
revoke all on function public.quote_studio_role_modules() from public, anon;
grant execute on function public.quote_studio_role_modules() to authenticated;

create or replace function public.quote_studio_scope_fields(access jsonb, writable boolean)
returns text[] language sql immutable set search_path = ''
as $$ select coalesce(array_agg(distinct field),array[]::text[]) from (
  select unnest(case module
    when 'quotes' then array['quotes','deletedQuoteIds','nextSequence']
    when 'invoices' then array['invoices','deletedInvoiceIds','nextInvoiceSequence']
    when 'customers' then array['customers','deletedCustomerIds']
    when 'leads' then array['leads','deletedLeadIds']
    when 'projects' then array['projects','deletedProjectIds']
    when 'bookkeeping' then case when writable then array['bookkeeping'] else array['bookkeeping','ledgerVendors'] end
    when 'settings' then array['ledgerVendors','deletedCatalogItemIds']
    when 'catalog' then array['deletedCatalogItemIds']
    else array[]::text[] end) as field
  from jsonb_each_text(access) permissions(module,level)
  where not writable or level = 'edit'
  union all select unnest(array['customers','deletedCustomerIds','ledgerEnabled'])
    where not writable and (access ? 'quotes' or access ? 'invoices')
) fields; $$;
revoke all on function public.quote_studio_scope_fields(jsonb,boolean) from public, anon, authenticated;

create or replace function public.quote_studio_project_workspace(contents jsonb, access jsonb)
returns jsonb language sql immutable set search_path = ''
as $$ select
  (select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) from jsonb_each(contents)
    where key = any(public.quote_studio_scope_fields(access,false)
      || array['version','workspaceResetId','bookkeepingResetId','sampleData']))
  || jsonb_build_object('settings',
    (select coalesce(jsonb_object_agg(key,value),'{}'::jsonb)
      from jsonb_each(coalesce(contents->'settings','{}'::jsonb))
      where key <> all(array['roleAssignments','googleDriveClientId']) and (
        access ? 'settings' or key = any(array['companyName','currency'])
        or (access ?| array['quotes','invoices'] and key = any(array[
          'companyEmail','companyPhone','companyAddress','defaultValidity','defaultTax','authorizedSignatureImage',
          'authorizedSignatureUpdatedAt','authorizedSignatureImage2','authorizedSignatureUpdatedAt2','instagramQrImage','instagramQrUpdatedAt','googleMapsQrImage','googleMapsQrUpdatedAt',
          'quotationTemplate','invoiceTemplate','watermarks','terms','termsHtml','termsImage','termsImageUpdatedAt','packages','items']))
        or (access ? 'catalog' and key = any(array['packages','items']))
        or (access ? 'invoices' and key = any(array['invoiceTeam','invoiceProcess']))
        or (access ? 'projects' and key = 'projectMilestones')
        or (access ? 'bookkeeping' and key = 'expenseCategories')
        or (access ? 'leads' and key = any(array['salesExecutives','leadPipelineStages','deletedLeadPipelineStageIds']))
      ))); $$;
revoke all on function public.quote_studio_project_workspace(jsonb,jsonb) from public, anon, authenticated;

drop policy if exists quote_studio_admin_read on public.quote_studio_workspace;
create policy quote_studio_admin_read on public.quote_studio_workspace for select to authenticated
using (public.quote_studio_is_admin() and public.quote_studio_context() = 'real');

-- The original real-viewer projection is intentionally unchanged.
create or replace function public.quote_studio_sales_workspace(contents jsonb, access jsonb)
returns jsonb language sql stable set search_path = ''
as $$ select (public.quote_studio_project_workspace(contents,access) - 'leads' - 'deletedLeadIds')
  || jsonb_build_object('salesLeadScope',true,'salesFollowUpDates',true,'leads',
    coalesce((select jsonb_agg(lead) from jsonb_array_elements(coalesce(contents->'leads','[]')) lead
      where access ? 'leads' and lead->>'ownerUserId' = auth.uid()::text),'[]'))
  || jsonb_build_object('settings', jsonb_strip_nulls(jsonb_build_object(
    'companyName',contents->'settings'->'companyName','currency',contents->'settings'->'currency',
    'leadPipelineStages',contents->'settings'->'leadPipelineStages',
    'deletedLeadPipelineStageIds',contents->'settings'->'deletedLeadPipelineStageIds'))); $$;
revoke all on function public.quote_studio_sales_workspace(jsonb,jsonb) from public, anon, authenticated;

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
        case when member_role = 'admin' then workspace.data
        when member_role = 'sales' then public.quote_studio_sales_workspace(workspace.data,public.quote_studio_role_modules())
        when member_role <> 'viewer' then public.quote_studio_project_workspace(workspace.data,public.quote_studio_role_modules())
        else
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
               'defaultValidity', 'defaultTax', 'authorizedSignatureImage', 'authorizedSignatureUpdatedAt', 'authorizedSignatureImage2', 'authorizedSignatureUpdatedAt2',
               'instagramQrImage', 'instagramQrUpdatedAt', 'googleMapsQrImage', 'googleMapsQrUpdatedAt',
               'quotationTemplate', 'invoiceTemplate', 'watermarks', 'updatedAt', 'terms', 'termsHtml', 'termsImage', 'termsImageUpdatedAt', 'invoiceTeam', 'invoiceProcess',
               'salesExecutives', 'leadPipelineStages', 'deletedLeadPipelineStageIds', 'packages', 'items'
             ])))
        end
      from public.quote_studio_workspace as workspace
      where workspace.id;
  elsif public.quote_studio_context() = 'demo' then
    return query select w.revision, case when member_role = 'admin' then w.data
      when member_role = 'sales' then public.quote_studio_sales_workspace(w.data,public.quote_studio_role_modules())
      else public.quote_studio_project_workspace(w.data,public.quote_studio_role_modules()) end
      from public.quote_studio_demo_workspace w where w.id;
  end if;
end;
$$;

create or replace function public.quote_studio_record_removed(contents jsonb, records text, deleted text, record_id text)
returns boolean language sql immutable set search_path = '' as $$
  select not exists(select 1 from jsonb_array_elements(coalesce(contents->records,'[]')) record where record->>'id'=record_id)
    or exists(select 1 from jsonb_array_elements_text(coalesce(contents->deleted,'[]')) id where id=record_id);
$$;
revoke all on function public.quote_studio_record_removed(jsonb,text,text,text) from public,anon,authenticated;

create or replace function public.quote_studio_apply_scope(previous jsonb, patch jsonb, access jsonb)
returns jsonb language plpgsql immutable set search_path = ''
as $$
declare allowed text[] := public.quote_studio_scope_fields(access,true); merged jsonb; settings_keys text[]; counter text;
begin
  if access ->> 'settings' = 'edit' or access ->> 'catalog' = 'edit' then allowed := allowed || array['settings']; end if;
  if exists(select 1 from jsonb_object_keys(patch) key where not key = any(allowed)) then
    raise exception 'The role cannot change these workspace fields' using errcode = '42501';
  end if;
  if patch ? 'settings' then
    settings_keys := case when access ->> 'settings' = 'edit' then array[
      'companyName','companyEmail','companyPhone','companyAddress','currency','defaultValidity','defaultTax',
      'authorizedSignatureImage','authorizedSignatureUpdatedAt','authorizedSignatureImage2','authorizedSignatureUpdatedAt2','instagramQrImage','instagramQrUpdatedAt',
      'googleMapsQrImage','googleMapsQrUpdatedAt','quotationTemplate','invoiceTemplate','watermarks','updatedAt',
      'terms','termsHtml','termsImage','termsImageUpdatedAt','invoiceTeam','invoiceProcess','salesExecutives','leadPipelineStages','deletedLeadPipelineStageIds','projectMilestones',
      'expenseCategories','packages','items'] else array['items'] end;
    if jsonb_typeof(patch->'settings') <> 'object'
      or exists(select 1 from jsonb_object_keys(patch->'settings') key where not key = any(settings_keys)) then
      raise exception 'The role cannot change these settings' using errcode = '42501';
    end if;
  end if;
  if exists(select 1 from jsonb_each(patch) field where field.key = any(array[
    'quotes','invoices','customers','leads','projects','ledgerVendors','deletedQuoteIds','deletedInvoiceIds',
    'deletedCustomerIds','deletedLeadIds','deletedProjectIds','deletedCatalogItemIds']) and jsonb_typeof(field.value) <> 'array') then
    raise exception 'Workspace collections must be arrays' using errcode = '22023';
  end if;
  if exists(select 1 from jsonb_each(patch) field,
    lateral jsonb_array_elements(case when field.key=any(array['quotes','invoices','customers','leads','projects','ledgerVendors'])
      then field.value else '[]'::jsonb end) entry
    where jsonb_typeof(entry) is distinct from 'object' or jsonb_typeof(entry->'id') is distinct from 'string'
      or length(entry->>'id') not between 1 and 260) then
    raise exception 'Workspace records require valid IDs' using errcode='22023';
  end if;
  merged := previous || (patch - 'settings');
  foreach counter in array array['nextSequence','nextInvoiceSequence'] loop
    if patch ? counter then
      if jsonb_typeof(patch->counter)<>'number' or patch->>counter !~ '^[1-9][0-9]*$'
        or (patch->>counter)::numeric>9007199254740991 then
        raise exception 'Invalid document sequence' using errcode='22023';
      end if;
      merged := jsonb_set(merged,array[counter],to_jsonb(greatest(coalesce((previous->>counter)::bigint,1),(patch->>counter)::bigint)));
    end if;
  end loop;
  if patch ? 'customers' and exists(select 1 from jsonb_array_elements(coalesce(previous->'customers','[]')) old
    where public.quote_studio_record_removed(merged,'customers','deletedCustomerIds',old->>'id')) then
    raise exception 'Only Admin can delete customers and their linked history' using errcode = '42501';
  end if;
  if patch ? 'deletedCustomerIds' and exists(select 1 from jsonb_array_elements(coalesce(previous->'customers','[]')) old
    where public.quote_studio_record_removed(merged,'customers','deletedCustomerIds',old->>'id')) then
    raise exception 'Only Admin can delete customers and their linked history' using errcode='42501';
  end if;
  if patch ? 'bookkeeping' then
    if jsonb_typeof(patch->'bookkeeping') is distinct from 'object'
      or patch->'bookkeeping'->'version' is distinct from '1'::jsonb
      or jsonb_typeof(patch->'bookkeeping'->'accounts') is distinct from 'array'
      or jsonb_typeof(patch->'bookkeeping'->'entries') is distinct from 'array' then
      raise exception 'Only Admin can reset bookkeeping; provide complete bookkeeping data' using errcode='42501';
    end if;
    if previous->'bookkeeping' is not null and previous->'bookkeeping' <> 'null'::jsonb and (
      ((patch->'bookkeeping')-'entries') is distinct from ((previous->'bookkeeping')-'entries')
      or exists(select 1 from jsonb_array_elements(previous->'bookkeeping'->'entries') old
        where not exists(select 1 from jsonb_array_elements(patch->'bookkeeping'->'entries') entry where entry=old))) then
      raise exception 'Only Admin can reset opening balances or remove/change bookkeeping history; add reversals instead' using errcode='42501';
    end if;
  end if;
  if previous->'ledgerEnabled' = 'true'::jsonb and patch ?| array['invoices','deletedInvoiceIds']
    and exists(select 1 from jsonb_array_elements(coalesce(previous->'invoices','[]')) old
      where public.quote_studio_record_removed(merged,'invoices','deletedInvoiceIds',old->>'id')) then
    raise exception 'Active financial ledger invoices cannot be deleted' using errcode = '42501';
  end if;
  if patch ?| array['invoices','deletedInvoiceIds'] and exists(select 1 from jsonb_array_elements(coalesce(previous->'projects','[]')) project
    where coalesce(project->>'sourceInvoiceId','')<>''
      and public.quote_studio_record_removed(merged,'invoices','deletedInvoiceIds',project->>'sourceInvoiceId')) then
    raise exception 'Remove the linked project first.' using errcode='42501';
  end if;
  if patch ?| array['quotes','deletedQuoteIds'] and exists(select 1 from jsonb_array_elements(coalesce(previous->'quotes','[]')) old
    where jsonb_array_length(coalesce(old->'approvals','[]'))>0
      and public.quote_studio_record_removed(merged,'quotes','deletedQuoteIds',old->>'id')) then
    raise exception 'Approved quotation history is protected.' using errcode='42501';
  end if;
  if patch ? 'settings' then merged := jsonb_set(merged,'{settings}',coalesce(previous->'settings','{}') || (patch->'settings')); end if;
  return merged;
end;
$$;
revoke all on function public.quote_studio_apply_scope(jsonb,jsonb,jsonb) from public, anon, authenticated;

create or replace function public.quote_studio_append_sales_leads(previous jsonb, patch jsonb)
returns jsonb language plpgsql stable set search_path = ''
as $$
declare existing jsonb := coalesce(previous->'leads','[]'); actor text := auth.uid()::text;
  added jsonb := '[]'; entry jsonb; old jsonb; lead_id text; lead_status text;
  follow_up text; follow_up_changed boolean; parsed_follow_up date;
  username text := (select u.username from public.quote_studio_users u where u.user_id = auth.uid());
  deleted_stages jsonb := coalesce(previous->'settings'->'deletedLeadPipelineStageIds','[]');
  stages text[] := array(
    select stage from unnest(array['new','contacted','qualified','proposal','lost']) stage
    union all
    select custom->>'id' from jsonb_array_elements(coalesce(previous->'settings'->'leadPipelineStages','[]')) custom
  );
begin
  if coalesce(patch->'deletedLeadIds','[]') <> '[]' then
    raise exception 'Sales can only add leads' using errcode = '42501';
  end if;
  for entry in select value from jsonb_array_elements(coalesce(patch->'leads','[]')) loop
    lead_id := entry->>'id';
    lead_status := coalesce(nullif(entry->>'status',''),'new');
    select item into old from jsonb_array_elements(existing || added) item where item->>'id' = lead_id;
    if found and old->>'ownerUserId' is distinct from actor then
      raise exception 'Sales can only change their own leads' using errcode = '42501';
    end if;
    follow_up := coalesce(entry->>'followUpDate','');
    follow_up_changed := entry ? 'followUpDate'
      and (old is null or follow_up is distinct from coalesce(old->>'followUpDate',''));
    if follow_up_changed then
      if jsonb_typeof(entry->'followUpDate') is distinct from 'string'
        or (follow_up <> '' and (follow_up !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or follow_up < '1000-01-01')) then
        raise exception 'Invalid Sales lead follow-up date' using errcode = '22023';
      end if;
      if follow_up <> '' then
        begin
          parsed_follow_up := follow_up::date;
        exception when datetime_field_overflow or invalid_datetime_format then
          raise exception 'Invalid Sales lead follow-up date' using errcode = '22023';
        end;
        if to_char(parsed_follow_up,'YYYY-MM-DD') <> follow_up then
          raise exception 'Invalid Sales lead follow-up date' using errcode = '22023';
        end if;
      end if;
    end if;
    if (not found or old->>'status' is distinct from lead_status)
      and (not (lead_status = any(stages)) or deleted_stages ? lead_status) then
      raise exception 'Invalid Sales lead status' using errcode = '22023';
    end if;
    if found then
      if old->>'status' is distinct from lead_status or follow_up_changed then
        if old->>'status' = 'converted' then
          raise exception 'Converted leads cannot be changed by Sales' using errcode = '42501';
        end if;
        existing := (select jsonb_agg(case when item->>'id' = lead_id
          then item || jsonb_build_object('status',lead_status,'updatedAt',now())
            || case when follow_up_changed then jsonb_build_object('followUpDate',follow_up) else '{}'::jsonb end
          else item end)
          from jsonb_array_elements(existing) item);
      end if;
      continue;
    end if;
    if length(btrim(coalesce(entry->>'name',''))) not between 1 and 120
      or coalesce(entry->>'phone','') !~ '^[0-9]{10}$'
      or coalesce(entry->>'leadDate','') !~ '^([0-9]{4}-[0-9]{2}-[0-9]{2})?$'
      or coalesce(entry->>'googleLocation','') !~ '^https://www\.google\.com/maps/search/\?api=1&query=-?[0-9]{1,3}\.[0-9]{6},-?[0-9]{1,3}\.[0-9]{6}$'
      or length(coalesce(entry->>'notes','')) > 3000
      or length(coalesce(entry->>'buildingImage','')) > 174800
      or coalesce(entry->>'buildingImage','') !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$' then
      raise exception 'Invalid Sales lead details' using errcode = '22023';
    end if;
    added := added || jsonb_build_object('id',lead_id,'ownerUserId',actor,
      'name',btrim(entry->>'name'),'phone',entry->>'phone','googleLocation',entry->>'googleLocation',
      'buildingImage',entry->>'buildingImage','notes',btrim(coalesce(entry->>'notes','')),'salesperson',coalesce(username,actor),
      'status',lead_status,'createdAt',now(),'updatedAt',now(),
      'followUpDate',follow_up,
      'leadDate',to_char(coalesce(nullif(entry->>'leadDate','')::date,current_date),'YYYY-MM-DD'));
  end loop;
  return jsonb_set(previous,'{leads}',existing || added);
end;
$$;
revoke all on function public.quote_studio_append_sales_leads(jsonb,jsonb) from public,anon,authenticated;

create or replace function public.quote_studio_save_workspace_internal(expected_revision bigint, workspace_data jsonb, allow_demo_reset boolean)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare saved_revision bigint; ctx text; old_data jsonb; scoped_data jsonb;
begin
  ctx := public.quote_studio_context();
  perform pg_catalog.pg_advisory_xact_lock(190014, case when ctx = 'demo' then 2 else 1 end);
  if ctx is null or public.quote_studio_context() is distinct from ctx then
    raise exception 'Workspace access denied' using errcode = '42501';
  end if;
  if workspace_data is null or jsonb_typeof(workspace_data) <> 'object'
    or expected_revision is null or expected_revision < 0 then
    raise exception 'Invalid workspace or revision' using errcode = '22023';
  end if;
  if not public.quote_studio_is_admin() then
    if public.quote_studio_current_role() = 'viewer' then
      raise exception 'Workspace access denied' using errcode='42501';
    end if;
    if cardinality(public.quote_studio_scope_fields(public.quote_studio_role_modules(),true))=0
      and public.quote_studio_role_modules()->>'settings' is distinct from 'edit'
      and public.quote_studio_role_modules()->>'catalog' is distinct from 'edit' then
      raise exception 'Workspace access denied: this role is read-only' using errcode='42501';
    end if;
    if ctx = 'real' then select w.data into old_data from public.quote_studio_workspace w where w.id;
    else select w.data into old_data from public.quote_studio_demo_workspace w where w.id; end if;
    if old_data is null then
      raise exception 'An administrator must initialize the workspace; viewers cannot save' using errcode = '42501';
    end if;
    scoped_data := public.quote_studio_apply_scope(old_data,workspace_data,public.quote_studio_role_modules());
    if public.quote_studio_current_role() = 'sales' then
      workspace_data := public.quote_studio_append_sales_leads(old_data,workspace_data);
    else
      workspace_data := scoped_data;
    end if;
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

create or replace function public.quote_studio_list_roles()
returns table(id text,name text,modules jsonb)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.quote_studio_is_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
  return query select r.id,r.name,r.modules from public.quote_studio_roles r
    where r.workspace=public.quote_studio_context() order by r.id;
end; $$;
create or replace function public.quote_studio_configure_role(role_id text,role_name text,role_modules jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.quote_studio_is_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
  if role_id='admin' then raise exception 'Admin always retains full access' using errcode='42501'; end if;
  if role_id='viewer' then raise exception 'Legacy Viewer is read-only; create a custom role instead' using errcode='42501'; end if;
  if role_id is null or role_id !~ '^[a-z][a-z0-9_-]{0,39}$' or role_name is null or length(btrim(role_name)) not between 1 and 80
    or role_modules is null or jsonb_typeof(role_modules)<>'object' then
    raise exception 'Invalid role configuration' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_each_text(role_modules) p where p.key <> all(array[
    'dashboard','quotes','invoices','customers','leads','projects','bookkeeping','reports','catalog','settings'])
    or p.value is null or p.value not in ('view','edit'))
    or (role_modules ? 'bookkeeping' and not role_modules ? 'invoices') then
    raise exception 'Invalid modules; bookkeeping requires invoice access' using errcode='22023';
  end if;
  insert into public.quote_studio_roles values(public.quote_studio_context(),role_id,btrim(role_name),role_modules)
    on conflict(workspace,id) do update set name=excluded.name,modules=excluded.modules;
end; $$;
create or replace function public.quote_studio_list_users()
returns table(user_id uuid,username text,role text,active boolean)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.quote_studio_is_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
  return query
    select m.user_id,coalesce(u.username,''),m.role,m.active from public.quote_studio_members m
      left join public.quote_studio_users u on u.user_id=m.user_id where m.workspace=public.quote_studio_context()
    union all
    select a.user_id,coalesce(u.username,''),'admin',true from public.quote_studio_admins a
      left join public.quote_studio_users u on u.user_id=a.user_id
      where public.quote_studio_context()='real' and not exists(select 1 from public.quote_studio_members m where m.user_id=a.user_id)
    union all
    select v.user_id,coalesce(u.username,''),'viewer',true from public.quote_studio_viewers v
      left join public.quote_studio_users u on u.user_id=v.user_id
      where public.quote_studio_context()='real' and not exists(select 1 from public.quote_studio_members m where m.user_id=v.user_id)
      and not exists(select 1 from public.quote_studio_admins a where a.user_id=v.user_id);
end; $$;
create or replace function public.quote_studio_validate_user(actor_id uuid,target_id uuid,user_username text,user_role text,user_active boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare ctx text; old_ctx text;
begin
  select i.workspace into ctx from public.quote_studio_identity_for_user(actor_id) i where i.role='admin';
  if ctx is null then raise exception 'Admin access required' using errcode='42501'; end if;
  select m.workspace into old_ctx from public.quote_studio_members m where m.user_id=target_id;
  if (old_ctx is not null and old_ctx<>ctx) or (ctx='demo' and (
    exists(select 1 from public.quote_studio_admins a where a.user_id=target_id)
    or exists(select 1 from public.quote_studio_viewers v where v.user_id=target_id))) then
    raise exception 'Cannot configure users in another workspace' using errcode='42501';
  end if;
  if user_username is null or user_username !~ '^[a-z][a-z0-9._-]{2,39}$'
    or user_active is null or not exists(select 1 from public.quote_studio_roles r where r.workspace=ctx and r.id=user_role) then
    raise exception 'Invalid user configuration' using errcode='22023';
  end if;
  if actor_id=target_id and (user_role<>'admin' or not user_active) then
    raise exception 'You cannot disable or demote your own Admin account' using errcode='42501';
  end if;
  if exists(select 1 from public.quote_studio_users u where u.username=user_username and u.user_id is distinct from target_id) then
    raise exception 'Username is already assigned' using errcode='23505';
  end if;
  return ctx;
end; $$;
create or replace function public.quote_studio_configure_user(actor_id uuid,target_id uuid,user_username text,user_role text,user_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare ctx text;
begin
  ctx := public.quote_studio_validate_user(actor_id,target_id,user_username,user_role,user_active);
  insert into public.quote_studio_users values(target_id,user_username)
    on conflict(user_id) do update set username=excluded.username;
  delete from public.quote_studio_admins where user_id=target_id;
  delete from public.quote_studio_viewers where user_id=target_id;
  insert into public.quote_studio_members values(target_id,ctx,user_role,user_active)
    on conflict(user_id) do update set role=excluded.role,active=excluded.active;
end; $$;
revoke all on function public.quote_studio_list_roles(),public.quote_studio_list_users(),
  public.quote_studio_configure_role(text,text,jsonb) from public,anon;
grant execute on function public.quote_studio_list_roles(),public.quote_studio_list_users(),
  public.quote_studio_configure_role(text,text,jsonb) to authenticated;
revoke all on function public.quote_studio_configure_user(uuid,uuid,text,text,boolean) from public,anon,authenticated;
revoke all on function public.quote_studio_validate_user(uuid,uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.quote_studio_configure_user(uuid,uuid,text,text,boolean),
  public.quote_studio_validate_user(uuid,uuid,text,text,boolean) to service_role;
commit;

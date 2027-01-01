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
do $$
begin
  if exists (select 1 from public.quote_studio_roles
    where workspace = 'real' and id = 'site_engineer' and modules <> '{}'::jsonb) then
    raise exception 'The existing site_engineer role has workspace module access. Move its users to another role or clear that access before upgrading.';
  end if;
end; $$;
insert into public.quote_studio_roles(workspace,id,name,modules)
values ('real','site_engineer','Site Engineer','{}') on conflict do nothing;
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

create table if not exists public.quote_studio_project_files_audits (
  root_id text not null check (root_id ~ '^[A-Za-z0-9_-]{1,200}$'),
  file_id text not null check (file_id ~ '^[A-Za-z0-9_-]{1,200}$'),
  status text not null check (status in ('Not reviewed', 'Reviewed', 'Needs attention')),
  notes text not null check (length(notes) <= 3000),
  revision bigint not null check (revision > 0),
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  primary key (root_id, file_id)
);
alter table public.quote_studio_project_files_audits enable row level security;
revoke all on public.quote_studio_project_files_audits from public, anon, authenticated;
grant select, insert, update on public.quote_studio_project_files_audits to service_role;

create or replace function public.quote_studio_project_files_audit_save(
  p_root text, p_file text, p_status text, p_notes text, p_revision bigint, p_actor uuid
) returns setof public.quote_studio_project_files_audits
language plpgsql security definer set search_path = '' as $$
begin
  if p_root is null or p_root !~ '^[A-Za-z0-9_-]{1,200}$' or p_file is null or p_file !~ '^[A-Za-z0-9_-]{1,200}$'
    or p_status is null or p_status not in ('Not reviewed', 'Reviewed', 'Needs attention')
    or p_notes is null or length(p_notes) > 3000 or p_revision is null or p_revision < 0 or p_actor is null then
    raise exception 'Invalid audit record' using errcode = '22023';
  end if;
  if p_revision = 0 then
    return query insert into public.quote_studio_project_files_audits
      (root_id,file_id,status,notes,revision,updated_by)
      values (p_root,p_file,p_status,p_notes,1,p_actor)
      on conflict (root_id,file_id) do nothing returning *;
  else
    return query update public.quote_studio_project_files_audits a
      set status = p_status, notes = p_notes, revision = a.revision + 1, updated_by = p_actor, updated_at = now()
      where a.root_id = p_root and a.file_id = p_file and a.revision = p_revision returning a.*;
  end if;
end;
$$;
revoke all on function public.quote_studio_project_files_audit_save(text,text,text,text,bigint,uuid) from public, anon, authenticated;
grant execute on function public.quote_studio_project_files_audit_save(text,text,text,text,bigint,uuid) to service_role;

-- WhatsApp Business (Cloud API) for the real workspace. Only the whatsapp and whatsapp-webhook
-- Edge Functions read/write these tables; role access is checked there with quote_studio_role_modules().
create table if not exists public.quote_studio_whatsapp_config (
  id boolean primary key default true check (id),
  templates jsonb not null default '{}'::jsonb check (jsonb_typeof(templates) = 'object'),
  updated_at timestamptz not null default now()
);
alter table public.quote_studio_whatsapp_config enable row level security;
revoke all on public.quote_studio_whatsapp_config from public, anon, authenticated;
grant select, insert, update on public.quote_studio_whatsapp_config to service_role;

create table if not exists public.quote_studio_whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  wa_message_id text unique check (wa_message_id is null or length(wa_message_id) between 1 and 256),
  direction text not null check (direction in ('out','in')),
  contact text not null check (contact ~ '^[1-9][0-9]{7,14}$'),
  contact_name text check (contact_name is null or length(contact_name) <= 200),
  kind text not null check (kind ~ '^[a-z_]{1,40}$'),
  record_type text check (record_type is null or record_type in ('invoice','quote','project','lead','payment')),
  record_id text check (record_id is null or length(record_id) <= 200),
  template text check (template is null or length(template) <= 512),
  body text not null default '' check (length(body) <= 4096),
  status text not null check (status in ('accepted','sent','delivered','read','failed','received')),
  error text check (error is null or length(error) <= 1000),
  created_by text check (created_by is null or length(created_by) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists quote_studio_whatsapp_messages_contact_idx
  on public.quote_studio_whatsapp_messages (contact, created_at desc);
alter table public.quote_studio_whatsapp_messages enable row level security;
revoke all on public.quote_studio_whatsapp_messages from public, anon, authenticated;
grant select, insert, update on public.quote_studio_whatsapp_messages to service_role;

-- Webhook status updates arrive out of order; only move forward (failed can replace any outgoing status).
create or replace function public.quote_studio_whatsapp_status(p_wa_message_id text, p_status text, p_error text)
returns void language sql volatile security definer set search_path = ''
as $$
  update public.quote_studio_whatsapp_messages m
  set status = p_status, error = left(p_error, 1000), updated_at = now()
  where m.wa_message_id = p_wa_message_id and m.direction = 'out'
    and p_status in ('sent','delivered','read','failed')
    and (p_status = 'failed' and m.status <> 'read'
      or array_position(array['accepted','sent','delivered','read'], p_status)
        > coalesce(array_position(array['accepted','sent','delivered','read'], m.status), 99));
$$;
revoke all on function public.quote_studio_whatsapp_status(text,text,text) from public, anon, authenticated;
grant execute on function public.quote_studio_whatsapp_status(text,text,text) to service_role;

-- WhatsApp group messages (Cloud API Groups) carry the group id; the payment inbox reads payment posts from them.
alter table public.quote_studio_whatsapp_messages add column if not exists group_id text
  check (group_id is null or group_id ~ '^[A-Za-z0-9_=+/-]{1,256}$');
create index if not exists quote_studio_whatsapp_messages_group_idx
  on public.quote_studio_whatsapp_messages (created_at desc) where group_id is not null and direction = 'in';

-- Shared booking status of WhatsApp payment posts. No row means "new". A message can be claimed by one
-- bookkeeping editor at a time ('booking'), so two people cannot book the same payment.
create table if not exists public.quote_studio_payment_inbox (
  message_id uuid primary key references public.quote_studio_whatsapp_messages(id) on delete cascade,
  status text not null check (status in ('booking','booked','ignored')),
  actor_id uuid not null,
  actor text check (actor is null or length(actor) <= 200),
  entry_ref text check (entry_ref is null or length(entry_ref) <= 300),
  replied boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.quote_studio_payment_inbox enable row level security;
revoke all on public.quote_studio_payment_inbox from public, anon, authenticated;
grant select, insert, update, delete on public.quote_studio_payment_inbox to service_role;

create or replace function public.quote_studio_payment_inbox_list(p_since timestamptz)
returns table(id uuid, wa_message_id text, contact text, contact_name text, body text, created_at timestamptz,
  status text, actor_id uuid, actor text, entry_ref text, replied boolean, updated_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.wa_message_id, m.contact, m.contact_name, m.body, m.created_at,
    coalesce(i.status, 'new'), i.actor_id, i.actor, i.entry_ref, coalesce(i.replied, false), i.updated_at
  from public.quote_studio_whatsapp_messages m
  left join public.quote_studio_payment_inbox i on i.message_id = m.id
  where m.direction = 'in' and m.group_id is not null and m.created_at >= p_since
    and m.body ~* '^\s*(\[[a-z_]+\]\s*)?(paid|pay|exp|expense|recd|rcvd|received|move|transfer)\M'
  order by m.created_at desc
  limit 500;
$$;
revoke all on function public.quote_studio_payment_inbox_list(timestamptz) from public, anon, authenticated;
grant execute on function public.quote_studio_payment_inbox_list(timestamptz) to service_role;

-- Allowed moves: new -> booking/booked/ignored; booking -> anything by the same person (or anyone after 10 minutes);
-- ignored/booked -> new (reopen). Returns the resulting status so the caller can report who holds the message.
create or replace function public.quote_studio_payment_inbox_set(p_message uuid, p_status text, p_actor_id uuid,
  p_actor text, p_entry_ref text)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  previous public.quote_studio_payment_inbox%rowtype;
  existing boolean;
  holder boolean;
begin
  if p_status not in ('new','booking','booked','ignored') or p_actor_id is null then
    raise exception 'Invalid payment inbox change' using errcode = '22023';
  end if;
  perform 1 from public.quote_studio_whatsapp_messages m
    where m.id = p_message and m.direction = 'in' and m.group_id is not null for update;
  if not found then return jsonb_build_object('ok', false, 'status', 'missing'); end if;
  select * into previous from public.quote_studio_payment_inbox where message_id = p_message;
  existing := found;
  holder := existing and previous.status = 'booking'
    and (previous.actor_id = p_actor_id or previous.updated_at < now() - interval '10 minutes');
  if not (
    (p_status = 'new' and existing and (holder or previous.status in ('ignored','booked')))
    or (p_status in ('booking','ignored') and (not existing or holder))
    or (p_status = 'booked' and (not existing or holder or previous.status = 'ignored'))
  ) then
    return jsonb_build_object('ok', false, 'status', coalesce(previous.status, 'new'), 'actor', previous.actor,
      'updated_at', previous.updated_at);
  end if;
  if p_status = 'new' then
    delete from public.quote_studio_payment_inbox where message_id = p_message;
  else
    insert into public.quote_studio_payment_inbox as i (message_id, status, actor_id, actor, entry_ref, replied, updated_at)
    values (p_message, p_status, p_actor_id, left(p_actor, 200), left(p_entry_ref, 300), false, now())
    on conflict (message_id) do update set status = excluded.status, actor_id = excluded.actor_id, actor = excluded.actor,
      entry_ref = excluded.entry_ref, replied = case when excluded.status = 'booked' then i.replied else false end,
      updated_at = now();
  end if;
  return jsonb_build_object('ok', true, 'status', p_status, 'actor', left(p_actor, 200));
end;
$$;
revoke all on function public.quote_studio_payment_inbox_set(uuid,text,uuid,text,text) from public, anon, authenticated;
grant execute on function public.quote_studio_payment_inbox_set(uuid,text,uuid,text,text) to service_role;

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
as $$ select case when i.role = 'sales' then jsonb_strip_nulls(jsonb_build_object('leads',r.modules->'leads'))
    when i.workspace = 'real' and i.role = 'site_engineer' then '{}'::jsonb else r.modules end
  from public.quote_studio_identity() i
  join public.quote_studio_roles r on r.workspace = i.workspace and r.id = i.role; $$;
revoke all on function public.quote_studio_role_modules() from public, anon;
grant execute on function public.quote_studio_role_modules() to authenticated;

create or replace function public.quote_studio_scope_fields(access jsonb, writable boolean)
returns text[] language sql immutable set search_path = ''
as $$ select coalesce(array_agg(distinct field),array[]::text[]) from (
  select unnest(case module
    when 'quotes' then array['quotes','deletedQuoteIds','approvedQuoteDeletions','nextSequence']
    when 'invoices' then array['invoices','deletedInvoiceIds','nextInvoiceSequence']
    when 'customers' then array['customers','deletedCustomerIds']
    when 'leads' then array['leads','deletedLeadIds']
    when 'projects' then array['projects','deletedProjectIds']
    when 'inventory' then array['inventory']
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
        access ? 'settings' or key = any(array['companyName','currency','siteWorkPhrases'])
        or (access ?| array['quotes','invoices'] and key = any(array[
          'companyEmail','companyPhone','companyAddress','companyGstin','agreementClauses','agreementClausesHtml','agreementTemplate','defaultValidity','defaultTax','authorizedSignatureImage',
          'authorizedSignatureUpdatedAt','authorizedSignatureImage2','authorizedSignatureUpdatedAt2','instagramQrImage','instagramQrUpdatedAt','googleMapsQrImage','googleMapsQrUpdatedAt',
          'quotationTemplate','invoiceTemplate','watermarks','terms','termsHtml','termsImage','termsImageUpdatedAt','packages','items']))
        or (access ? 'catalog' and key = any(array['packages','items']))
        or (access ? 'invoices' and key = any(array['invoiceTeam','invoiceProcess']))
        or (access ? 'projects' and key = 'projectMilestones')
        or (access ? 'inventory' and key = 'inventoryCategories')
        or (access ? 'bookkeeping' and key = any(array['expenseCategories','deletedLedgerAccountIds','deletedVendorIds','expenseSubheads','expenseGuide']))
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
             'deletedQuoteIds', 'approvedQuoteDeletions', 'deletedInvoiceIds', 'deletedLeadIds', 'deletedProjectIds',
             'deletedCatalogItemIds'
           ]))
          || jsonb_build_object('settings',
            (select coalesce(jsonb_object_agg(setting.key, setting.value), '{}'::jsonb)
             from jsonb_each(coalesce(workspace.data -> 'settings', '{}'::jsonb)) as setting
             where setting.key = any (array[
               'companyName', 'companyEmail', 'companyPhone', 'companyAddress', 'companyGstin', 'agreementClauses', 'agreementClausesHtml', 'agreementTemplate', 'currency',
               'defaultValidity', 'defaultTax', 'authorizedSignatureImage', 'authorizedSignatureUpdatedAt', 'authorizedSignatureImage2', 'authorizedSignatureUpdatedAt2',
               'instagramQrImage', 'instagramQrUpdatedAt', 'googleMapsQrImage', 'googleMapsQrUpdatedAt',
               'quotationTemplate', 'invoiceTemplate', 'watermarks', 'updatedAt', 'terms', 'termsHtml', 'termsImage', 'termsImageUpdatedAt', 'invoiceTeam', 'invoiceProcess',
               'salesExecutives', 'leadPipelineStages', 'deletedLeadPipelineStageIds', 'inventoryCategories', 'packages', 'items'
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
      'companyName','companyEmail','companyPhone','companyAddress','companyGstin','agreementClauses','agreementClausesHtml','agreementTemplate','currency','defaultValidity','defaultTax',
      'authorizedSignatureImage','authorizedSignatureUpdatedAt','authorizedSignatureImage2','authorizedSignatureUpdatedAt2','instagramQrImage','instagramQrUpdatedAt',
      'googleMapsQrImage','googleMapsQrUpdatedAt','quotationTemplate','invoiceTemplate','watermarks','updatedAt',
      'terms','termsHtml','termsImage','termsImageUpdatedAt','invoiceTeam','invoiceProcess','salesExecutives','leadPipelineStages','deletedLeadPipelineStageIds','projectMilestones',
      'expenseCategories','deletedLedgerAccountIds','deletedVendorIds','expenseSubheads','expenseGuide','siteWorkPhrases','inventoryCategories','packages','items'] else array['items'] end;
    if jsonb_typeof(patch->'settings') <> 'object'
      or exists(select 1 from jsonb_object_keys(patch->'settings') key where not key = any(settings_keys)) then
      raise exception 'The role cannot change these settings' using errcode = '42501';
    end if;
  end if;
  if exists(select 1 from jsonb_each(patch) field where field.key = any(array[
    'quotes','invoices','customers','leads','projects','ledgerVendors','deletedQuoteIds','approvedQuoteDeletions','deletedInvoiceIds',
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
  if coalesce(patch->'approvedQuoteDeletions',previous->'approvedQuoteDeletions','[]'::jsonb)
    is distinct from coalesce(previous->'approvedQuoteDeletions','[]'::jsonb) then
    raise exception 'Only Admin can change approved quotation deletion history' using errcode='42501';
  end if;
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
    if exists(select 1 from jsonb_array_elements(patch->'bookkeeping'->'entries') entry
      where not exists(select 1 from jsonb_array_elements(coalesce(previous->'bookkeeping'->'entries','[]')) old where old=entry)
        and (entry->>'type'='day-close' or (entry->>'type'='void' and exists(select 1 from jsonb_array_elements(patch->'bookkeeping'->'entries') target
          where target->>'id'=entry->>'targetId' and target->>'type'='day-close')))) then
      raise exception 'Only Admin can close or reopen bookkeeping days' using errcode='42501';
    end if;
    if exists(select 1 from jsonb_array_elements(patch->'bookkeeping'->'entries') entry
      where not exists(select 1 from jsonb_array_elements(coalesce(previous->'bookkeeping'->'entries','[]')) old where old=entry)
        and (coalesce(entry->>'sourceId','') like 'balance-adjustment-%' or (entry->>'type'='void' and exists(select 1 from jsonb_array_elements(patch->'bookkeeping'->'entries') target
          where target->>'id'=entry->>'targetId' and coalesce(target->>'sourceId','') like 'balance-adjustment-%')))) then
      raise exception 'Only Admin can record or reverse bank/cash balance adjustments' using errcode='42501';
    end if;
    if exists(select 1 from jsonb_array_elements(patch->'bookkeeping'->'entries') entry
      where not exists(select 1 from jsonb_array_elements(coalesce(previous->'bookkeeping'->'entries','[]')) old where old=entry)
        and (entry->>'type'=any(array['opening-stock','opening-asset','opening-liability'])
          or (entry->>'type'='void' and exists(select 1 from jsonb_array_elements(patch->'bookkeeping'->'entries') target
            where target->>'id'=entry->>'targetId' and target->>'type'=any(array['opening-stock','opening-asset','opening-liability']))))) then
      raise exception 'Only Admin can record or reverse opening balances' using errcode='42501';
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

create or replace function public.quote_studio_activity_records(contents jsonb, record_path text[], deleted_key text)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(entry->>'id',entry),'{}'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(contents #> record_path)='array'
    then contents #> record_path else '[]'::jsonb end) entry
  where coalesce(entry->>'id','')<>''
    and not (coalesce(contents->deleted_key,'[]'::jsonb) ? (entry->>'id'));
$$;
revoke all on function public.quote_studio_activity_records(jsonb,text[],text) from public,anon,authenticated;

create or replace function public.quote_studio_record_staff_activity(previous jsonb, incoming jsonb)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare spec record; changed record; old_records jsonb; new_records jsonb; additions jsonb := '[]';
  actor_name text; actor_email text; stamp text; action text; label text; item jsonb; history jsonb;
begin
  select coalesce(nullif(u.username,''),nullif(to_jsonb(a)->>'email',''),auth.uid()::text),
    coalesce(to_jsonb(a)->>'email','') into actor_name,actor_email
    from auth.users a left join public.quote_studio_users u on u.user_id=a.id where a.id=auth.uid();
  stamp := to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  for spec in select * from (values
    (array['quotes'],'deletedQuoteIds','quotation','Quotation'),
    (array['invoices'],'deletedInvoiceIds','invoice','Invoice'),
    (array['customers'],'deletedCustomerIds','customer','Customer'),
    (array['leads'],'deletedLeadIds','lead','Lead'),
    (array['projects'],'deletedProjectIds','project','Project'),
    (array['ledgerVendors'],'','vendor','Vendor'),
    (array['settings','items'],'deletedCatalogItemIds','catalog-item','Library item'),
    (array['bookkeeping','accounts'],'','bookkeeping-account','Bank/cash account'),
    (array['bookkeeping','entries'],'','bookkeeping','Bookkeeping entry'),
    (array['inventory','items'],'','inventory-item','Inventory item'),
    (array['inventory','movements'],'','inventory-movement','Inventory movement')
  ) kinds(record_path,deleted_key,entity_type,entity_label) loop
    exit when jsonb_array_length(additions)>=500;
    if (previous #> spec.record_path) is not distinct from (incoming #> spec.record_path)
      and (previous->spec.deleted_key) is not distinct from (incoming->spec.deleted_key) then continue; end if;
    old_records := public.quote_studio_activity_records(previous,spec.record_path,spec.deleted_key);
    new_records := public.quote_studio_activity_records(incoming,spec.record_path,spec.deleted_key);
    for changed in select coalesce(old.key,new.key) id,old.value before,new.value after
      from jsonb_each(old_records) old full join jsonb_each(new_records) new on old.key=new.key
      where old.value is distinct from new.value order by coalesce(old.key,new.key)
      limit 500-jsonb_array_length(additions) loop
      action := case when changed.before is null then 'created' when changed.after is null then 'deleted' else 'updated' end;
      item := coalesce(changed.after,changed.before);
      label := spec.entity_label || ' ' || coalesce(nullif(item->>'number',''),nullif(item->>'name',''),
        nullif(item->>'ledgerAccountName',''),nullif(item->>'party',''),nullif(item->>'description',''),
        nullif(item->>'type',''),changed.id);
      if spec.entity_type='lead' and changed.before is not null and changed.after is not null
        and changed.before->'status' is distinct from changed.after->'status' then
        label := label || ' (status: ' || coalesce(changed.before->>'status','') || ' -> ' || coalesce(changed.after->>'status','') || ')';
      elsif spec.entity_type='invoice' and changed.before is not null and changed.after is not null
        and changed.before->'payments' is distinct from changed.after->'payments' then
        label := label || ' (payments changed)';
      end if;
      additions := additions || jsonb_build_array(jsonb_build_object('id','activity-' || pg_catalog.gen_random_uuid()::text,
        'action',action,'entityType',spec.entity_type,'entityId',changed.id,'label',left(label,260),
        'actor',actor_name,'actorEmail',actor_email,'at',stamp));
    end loop;
  end loop;
  if jsonb_array_length(additions)<500
    and ((previous->'settings') - array['items','updatedAt']) is distinct from ((incoming->'settings') - array['items','updatedAt']) then
    additions := additions || jsonb_build_array(jsonb_build_object('id','activity-' || pg_catalog.gen_random_uuid()::text,
      'action','updated','entityType','settings','entityId','','label','Workspace settings',
      'actor',actor_name,'actorEmail',actor_email,'at',stamp));
  end if;
  if additions='[]'::jsonb then return incoming; end if;
  select jsonb_agg(entry.value order by entry.ordinality) into history
    from (select value,ordinality from jsonb_array_elements(additions || coalesce(previous->'activityLog','[]'::jsonb))
      with ordinality order by ordinality limit 500) entry;
  return jsonb_set(incoming,'{activityLog}',history);
end;
$$;
revoke all on function public.quote_studio_record_staff_activity(jsonb,jsonb) from public,anon,authenticated;

-- Project milestone changes need a Super admin (settings.superAdminUsers usernames). If none of them is still an active Admin
-- of this workspace (none flagged, or all deleted, deactivated or demoted), every Admin approves so the workspace is never locked.
create or replace function public.quote_studio_super_admin_users(settings jsonb)
returns jsonb language sql immutable set search_path = ''
as $$ select case when jsonb_typeof(settings->'superAdminUsers') = 'array' then settings->'superAdminUsers' else '[]'::jsonb end; $$;
revoke all on function public.quote_studio_super_admin_users(jsonb) from public, anon, authenticated;

create or replace function public.quote_studio_milestone_approver(settings jsonb)
returns boolean language sql volatile security definer set search_path = ''
as $$ select coalesce(public.quote_studio_is_admin(), false) and (
  not exists(select 1 from public.quote_studio_users u
    cross join lateral public.quote_studio_identity_for_user(u.user_id) i
    where i.workspace = public.quote_studio_context() and i.role = 'admin'
      and public.quote_studio_super_admin_users(settings) ? lower(u.username))
  or exists(select 1 from public.quote_studio_users u where u.user_id = auth.uid()
    and public.quote_studio_super_admin_users(settings) ? lower(u.username))); $$;
revoke all on function public.quote_studio_milestone_approver(jsonb) from public, anon, authenticated;

-- Current milestone = latest non-deleted progress entry by date, time and id (as the app orders it), else the first milestone.
create or replace function public.quote_studio_project_milestone(project jsonb, first_milestone text)
returns text language sql immutable set search_path = ''
as $$ select coalesce((select entry->>'milestoneId'
    from jsonb_array_elements(case when jsonb_typeof(project->'progress'->'history') = 'array'
      then project->'progress'->'history' else '[]'::jsonb end) entry
    where not coalesce(case when jsonb_typeof(project->'progress'->'deletedIds') = 'array'
      then project->'progress'->'deletedIds' else '[]'::jsonb end ? (entry->>'id'), false)
    order by entry->>'date' collate "C" desc, entry->>'at' collate "C" desc, entry->>'id' collate "C" desc limit 1),
  first_milestone); $$;
revoke all on function public.quote_studio_project_milestone(jsonb,text) from public, anon, authenticated;

create or replace function public.quote_studio_guard_milestones(previous jsonb, incoming jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare first_milestone text; new_project jsonb; old_project jsonb; old_list jsonb := previous->'settings'->'superAdminUsers';
  new_list jsonb := incoming->'settings'->'superAdminUsers'; old_requests jsonb; new_requests jsonb; old_history jsonb; new_history jsonb;
begin
  if previous is null then return incoming; end if;
  if public.quote_studio_milestone_approver(previous->'settings') then
    if new_list is not null and new_list is distinct from old_list and (jsonb_typeof(new_list) is distinct from 'array'
      or jsonb_array_length(new_list) > 20 or exists(select 1 from jsonb_array_elements(new_list) name
        where jsonb_typeof(name) is distinct from 'string' or length(name#>>'{}') not between 1 and 254)) then
      raise exception 'The Super admin list is invalid' using errcode = '22023';
    end if;
    return incoming;
  end if;
  -- Only a Super admin changes who approves; other saves keep the stored list.
  if new_list is distinct from old_list then
    incoming := jsonb_set(incoming, '{settings}', case when old_list is null
      then coalesce(incoming->'settings', '{}'::jsonb) - 'superAdminUsers'
      else coalesce(incoming->'settings', '{}'::jsonb) || jsonb_build_object('superAdminUsers', old_list) end);
  end if;
  if previous->'projects' is not distinct from incoming->'projects' then return incoming; end if;
  first_milestone := coalesce((select case when first->'workWeight' is not null then 'P0' else first->>'id' end
    from jsonb_array_elements(case when jsonb_typeof(previous->'settings'->'projectMilestones') = 'array'
      then previous->'settings'->'projectMilestones' else '[]'::jsonb end) with ordinality milestone(first, position)
    order by position limit 1), 'P0');
  for new_project in select entry from jsonb_array_elements(case when jsonb_typeof(incoming->'projects') = 'array'
      then incoming->'projects' else '[]'::jsonb end) entry loop
    select entry into old_project from jsonb_array_elements(case when jsonb_typeof(previous->'projects') = 'array'
      then previous->'projects' else '[]'::jsonb end) entry where entry->>'id' = new_project->>'id' limit 1;
    if old_project is not null and old_project = new_project then continue; end if;
    if old_project is null then
      if public.quote_studio_project_milestone(new_project, first_milestone) is distinct from first_milestone then
        raise exception 'Only a Super admin can create a project past the first milestone; send the change for approval' using errcode = '42501';
      end if;
    elsif jsonb_typeof(old_project->'progress') = 'object'
      and public.quote_studio_project_milestone(old_project, first_milestone)
        is distinct from public.quote_studio_project_milestone(new_project, first_milestone) then
      raise exception 'Only a Super admin can change a project milestone; send the change for approval' using errcode = '42501';
    end if;
    old_requests := case when jsonb_typeof(old_project->'progress'->'requests') = 'array' then old_project->'progress'->'requests' else '[]'::jsonb end;
    new_requests := case when jsonb_typeof(new_project->'progress'->'requests') = 'array' then new_project->'progress'->'requests' else '[]'::jsonb end;
    if exists(select 1 from jsonb_array_elements(old_requests) old where not exists(
        select 1 from jsonb_array_elements(new_requests) entry where entry = old)) then
      raise exception 'Only a Super admin can approve, reject or remove milestone change requests' using errcode = '42501';
    end if;
    if exists(select 1 from jsonb_array_elements(new_requests) entry
      where not exists(select 1 from jsonb_array_elements(old_requests) old where old->>'id' = entry->>'id')
        and (entry->>'status' is distinct from 'pending' or coalesce(entry->>'decidedBy', '') <> ''
          or coalesce(entry->>'decidedAt', '') <> '' or coalesce(entry->'approval'->>'approvedBy', '') <> '')) then
      raise exception 'New milestone change requests must wait for Super admin approval' using errcode = '42501';
    end if;
    old_history := case when jsonb_typeof(old_project->'progress'->'history') = 'array' then old_project->'progress'->'history' else '[]'::jsonb end;
    new_history := case when jsonb_typeof(new_project->'progress'->'history') = 'array' then new_project->'progress'->'history' else '[]'::jsonb end;
    if exists(select 1 from jsonb_array_elements(new_history) entry
      where coalesce(entry->'approval'->>'approvedBy', '') <> ''
        and not exists(select 1 from jsonb_array_elements(old_history) old where old = entry)) then
      raise exception 'Only a Super admin can record an approved milestone change' using errcode = '42501';
    end if;
  end loop;
  return incoming;
end;
$$;
revoke all on function public.quote_studio_guard_milestones(jsonb,jsonb) from public, anon, authenticated;

create or replace function public.quote_studio_save_workspace_internal(expected_revision bigint, workspace_data jsonb, allow_demo_reset boolean)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare saved_revision bigint; ctx text; old_data jsonb; scoped_data jsonb; provision_invoices boolean := false;
  deletion jsonb; approved_quote jsonb; old_ledger_deletions jsonb; new_ledger_deletions jsonb;
  old_ledger jsonb; removed_id text;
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
  if expected_revision > 0 then
    if ctx = 'real' then select w.data into old_data from public.quote_studio_workspace w where w.id;
    else select w.data into old_data from public.quote_studio_demo_workspace w where w.id; end if;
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
  if not allow_demo_reset then
    workspace_data := public.quote_studio_guard_milestones(old_data, workspace_data);
  end if;
  if coalesce(old_data->>'workspaceResetId','') = coalesce(workspace_data->>'workspaceResetId','')
    and old_data->'settings' ? 'expenseGuide' and not workspace_data->'settings' ? 'expenseGuide' then
    workspace_data := jsonb_set(workspace_data,'{settings}',coalesce(workspace_data->'settings','{}'::jsonb)
      || jsonb_build_object('expenseGuide',old_data->'settings'->'expenseGuide'));
  end if;
  if coalesce(old_data->>'workspaceResetId','') = coalesce(workspace_data->>'workspaceResetId','')
    and old_data->'settings' ? 'siteWorkPhrases' and not workspace_data->'settings' ? 'siteWorkPhrases' then
    workspace_data := jsonb_set(workspace_data,'{settings}',coalesce(workspace_data->'settings','{}'::jsonb)
      || jsonb_build_object('siteWorkPhrases',old_data->'settings'->'siteWorkPhrases'));
  end if;
  if old_data is not null and coalesce(old_data->>'workspaceResetId','') = coalesce(workspace_data->>'workspaceResetId','') then
    if coalesce(old_data->>'bookkeepingResetId','') = coalesce(workspace_data->>'bookkeepingResetId','')
      and exists(select 1 from jsonb_array_elements(coalesce(old_data->'bookkeeping'->'entries','[]'::jsonb)) entry
        where (entry->>'type'=any(array['opening-stock','opening-asset','opening-liability'])
          or (entry->>'type'='void' and exists(select 1 from jsonb_array_elements(coalesce(old_data->'bookkeeping'->'entries','[]'::jsonb)) target
            where target->>'id'=entry->>'targetId' and target->>'type'=any(array['opening-stock','opening-asset','opening-liability']))))
          and not exists(select 1 from jsonb_array_elements(coalesce(workspace_data->'bookkeeping'->'entries','[]'::jsonb)) saved where saved=entry)) then
      raise exception 'Opening balance history cannot be removed or changed; reconnect and review before saving' using errcode='42501';
    end if;
    if exists(select 1 from jsonb_array_elements(case when jsonb_typeof(old_data->'ledgerJournals')='array'
        then old_data->'ledgerJournals' else '[]'::jsonb end) entry
      where entry->>'id' like 'ledger-opening-%'
        and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(workspace_data->'ledgerJournals')='array'
          then workspace_data->'ledgerJournals' else '[]'::jsonb end) saved where saved=entry)) then
      raise exception 'Financial opening journal history cannot be removed or changed; reconnect and review before saving' using errcode='42501';
    end if;
    old_ledger_deletions := coalesce(old_data->'settings'->'deletedLedgerAccountIds','[]'::jsonb);
    new_ledger_deletions := coalesce(workspace_data->'settings'->'deletedLedgerAccountIds','[]'::jsonb);
    if jsonb_typeof(old_ledger_deletions) is distinct from 'array' or jsonb_typeof(new_ledger_deletions) is distinct from 'array' then
      raise exception 'Ledger deletion history is invalid' using errcode='22023';
    end if;
    if exists(select 1 from jsonb_array_elements(new_ledger_deletions) entry
        where jsonb_typeof(entry) is distinct from 'string' or length(entry#>>'{}') not between 1 and 200)
      or (select count(*)<>count(distinct entry) from jsonb_array_elements(new_ledger_deletions) entry)
      or exists(select 1 from jsonb_array_elements(old_ledger_deletions) entry where not new_ledger_deletions @> jsonb_build_array(entry)) then
      raise exception 'Ledger deletion history cannot be removed or invalid' using errcode='42501';
    end if;
    if new_ledger_deletions is distinct from old_ledger_deletions and not public.quote_studio_is_admin() then
      raise exception 'Only Admin can delete ledger accounts' using errcode='42501';
    end if;
    if new_ledger_deletions is distinct from old_ledger_deletions and (
      jsonb_array_length(new_ledger_deletions) <> jsonb_array_length(old_ledger_deletions) + 1
      or (coalesce(nullif(old_data->'bookkeeping','null'::jsonb),'{}'::jsonb) - 'entries')
        is distinct from (coalesce(nullif(workspace_data->'bookkeeping','null'::jsonb),'{}'::jsonb) - 'entries')
      or jsonb_array_length(coalesce(old_data->'bookkeeping'->'entries','[]'::jsonb))
        <> jsonb_array_length(coalesce(workspace_data->'bookkeeping'->'entries','[]'::jsonb))
      or exists(select 1 from jsonb_array_elements(coalesce(old_data->'bookkeeping'->'entries','[]'::jsonb)) entry
        where not new_ledger_deletions @> jsonb_build_array(entry->>'ledgerAccountId')
          and not new_ledger_deletions @> jsonb_build_array(entry->>'expenseCategoryId')
          and not exists(select 1 from jsonb_array_elements(coalesce(workspace_data->'bookkeeping'->'entries','[]'::jsonb)) saved where saved=entry))) then
      raise exception 'Ledger deletion cannot change unrelated bookkeeping history' using errcode='42501';
    end if;
    if old_data->'settings'->'expenseCategories' is distinct from workspace_data->'settings'->'expenseCategories' then
      if jsonb_typeof(old_data->'settings'->'expenseCategories') = 'array'
        and jsonb_typeof(workspace_data->'settings'->'expenseCategories') is distinct from 'array' then
        raise exception 'Ledger accounts cannot be removed from settings' using errcode='42501';
      end if;
      if exists(select 1 from jsonb_array_elements(coalesce(old_data->'settings'->'expenseCategories','[]'::jsonb)) account
        where account->>'id'=any(array['general-expense','vendor-expense','office-expense','salary','other-income','loans',
          'bank-cash-adjustment-income','bank-cash-adjustment-expense'])
          and not exists(select 1 from jsonb_array_elements(coalesce(workspace_data->'settings'->'expenseCategories','[]'::jsonb)) item
            where item->>'id'=account->>'id'
              and (case when item->>'type'=any(array['vendor-expense','office-expense','salary']) then 'expense' else item->>'type' end)
                = (case when account->>'type'=any(array['vendor-expense','office-expense','salary']) then 'expense' else account->>'type' end))) then
        raise exception 'System-generated ledger accounts cannot be deleted' using errcode='42501';
      end if;
    end if;
    for removed_id in select value from jsonb_array_elements_text(new_ledger_deletions)
      where not old_ledger_deletions @> jsonb_build_array(value) loop
      select item into old_ledger from jsonb_array_elements(coalesce(old_data->'settings'->'expenseCategories','[]'::jsonb)) item
        where item->>'id'=removed_id;
      if old_ledger is null or removed_id=any(array['general-expense','vendor-expense','office-expense','salary','other-income','loans',
          'bank-cash-adjustment-income','bank-cash-adjustment-expense'])
        or (lower(old_ledger->>'name')=any(array['bank/cash adjustment income','bank/cash adjustment expense'])
          and not exists(select 1 from jsonb_array_elements(coalesce(old_data->'settings'->'expenseCategories','[]'::jsonb)) item
            where item->>'id'=('bank-cash-adjustment-' || (old_ledger->>'type'))))
        or exists(select 1 from jsonb_array_elements(coalesce(workspace_data->'settings'->'expenseCategories','[]'::jsonb)) item
          where item->>'id'=removed_id) then
        raise exception 'Only user-created ledger accounts can be deleted' using errcode='42501';
      end if;
      if coalesce(workspace_data->>'bookkeepingResetId','') = coalesce(old_data->>'bookkeepingResetId','')
        or coalesce(workspace_data->>'bookkeepingResetId','') not like 'book-reset-%' then
        raise exception 'Ledger deletion requires a new bookkeeping revision' using errcode='42501';
      end if;
      if exists(select 1 from jsonb_array_elements(coalesce(old_data->'bookkeeping'->'entries','[]'::jsonb)) old
        where (old->>'ledgerAccountId'=removed_id or old->>'expenseCategoryId'=removed_id)
          and not exists(select 1 from jsonb_array_elements(coalesce(workspace_data->'bookkeeping'->'entries','[]'::jsonb)) entry
            join jsonb_array_elements(coalesce(workspace_data->'settings'->'expenseCategories','[]'::jsonb)) replacement
              on replacement->>'id'=coalesce(entry->>'ledgerAccountId',entry->>'expenseCategoryId')
            where entry->>'id'=old->>'id' and replacement->>'type'=
              case when old_ledger->>'type'=any(array['vendor-expense','office-expense','salary']) then 'expense' else old_ledger->>'type' end
              and replacement->>'active'='true'
              and (entry ? 'ledgerAccountId') = (old ? 'ledgerAccountId')
              and (entry ? 'expenseCategoryId') = (old ? 'expenseCategoryId')
              and coalesce(entry->>'ledgerAccountName',entry->>'expenseCategoryName')=replacement->>'name'
              and (entry - array['ledgerAccountId','ledgerAccountName','expenseCategoryId','expenseCategoryName'])
                = (old - array['ledgerAccountId','ledgerAccountName','expenseCategoryId','expenseCategoryName']))) then
        raise exception 'Ledger entries must move unchanged to an active account of the same type' using errcode='42501';
      end if;
    end loop;
    if old_data->'settings'->'expenseCategories' is distinct from workspace_data->'settings'->'expenseCategories'
      and exists(select 1 from jsonb_array_elements(coalesce(old_data->'settings'->'expenseCategories','[]'::jsonb)) account
      where not exists(select 1 from jsonb_array_elements(coalesce(workspace_data->'settings'->'expenseCategories','[]'::jsonb)) item
        where item->>'id'=account->>'id' or item=account)
      and not new_ledger_deletions @> jsonb_build_array(account->>'id')) then
      raise exception 'Ledger removal requires deletion history' using errcode='42501';
    end if;
    if new_ledger_deletions <> '[]'::jsonb
      and (old_ledger_deletions is distinct from new_ledger_deletions
        or old_data->'settings'->'expenseCategories' is distinct from workspace_data->'settings'->'expenseCategories')
      and exists(select 1 from jsonb_array_elements(coalesce(workspace_data->'settings'->'expenseCategories','[]'::jsonb)) item
      where new_ledger_deletions @> jsonb_build_array(item->>'id')) then
      raise exception 'A deleted ledger account cannot be restored by a stale session' using errcode='42501';
    end if;
    if new_ledger_deletions <> '[]'::jsonb
      and (old_ledger_deletions is distinct from new_ledger_deletions
        or old_data->'bookkeeping' is distinct from workspace_data->'bookkeeping')
      and exists(select 1 from jsonb_array_elements(coalesce(workspace_data->'bookkeeping'->'entries','[]'::jsonb)) entry
      where new_ledger_deletions @> jsonb_build_array(entry->>'ledgerAccountId')
        or new_ledger_deletions @> jsonb_build_array(entry->>'expenseCategoryId')) then
      raise exception 'Bookkeeping entries cannot use a deleted ledger account' using errcode='42501';
    end if;
  end if;
  if coalesce(old_data->>'workspaceResetId','') = coalesce(workspace_data->>'workspaceResetId','') then
    if old_data ? 'approvedQuoteDeletions' and not workspace_data ? 'approvedQuoteDeletions' then
      workspace_data := workspace_data || jsonb_build_object('approvedQuoteDeletions',old_data->'approvedQuoteDeletions');
    end if;
    if coalesce(workspace_data->'approvedQuoteDeletions','[]'::jsonb) is distinct from coalesce(old_data->'approvedQuoteDeletions','[]'::jsonb) then
      if jsonb_typeof(workspace_data->'approvedQuoteDeletions') is distinct from 'array' then
        raise exception 'Approved quotation deletion history is invalid' using errcode='22023';
      end if;
      if exists(select 1 from jsonb_array_elements(workspace_data->'approvedQuoteDeletions') entry
        where jsonb_typeof(entry->'id') is distinct from 'string' or length(entry->>'id') not between 1 and 260
          or jsonb_typeof(entry->'approvals') is distinct from 'array'
          or case when jsonb_typeof(entry->'approvals')='array' then jsonb_array_length(entry->'approvals')=0 else true end)
        or (select count(*)<>count(distinct entry->>'id') from jsonb_array_elements(workspace_data->'approvedQuoteDeletions') entry) then
        raise exception 'Approved quotation deletion history is invalid' using errcode='22023';
      end if;
      if exists(select 1 from jsonb_array_elements(coalesce(old_data->'approvedQuoteDeletions','[]')) old
        where not exists(select 1 from jsonb_array_elements(workspace_data->'approvedQuoteDeletions') entry where entry=old)) then
        raise exception 'Approved quotation deletion history cannot be rewritten' using errcode='42501';
      end if;
      for deletion in select entry from jsonb_array_elements(workspace_data->'approvedQuoteDeletions') entry
        where not exists(select 1 from jsonb_array_elements(coalesce(old_data->'approvedQuoteDeletions','[]')) old where old=entry) loop
        select entry into approved_quote from jsonb_array_elements(coalesce(old_data->'quotes','[]')) entry where entry->>'id'=deletion->>'id';
        if old_data is not null and (not public.quote_studio_is_admin() or approved_quote is null
          or jsonb_array_length(coalesce(approved_quote->'approvals','[]'))=0
          or deletion->'approvals' is distinct from approved_quote->'approvals'
          or not public.quote_studio_record_removed(workspace_data,'quotes','deletedQuoteIds',deletion->>'id')) then
          raise exception 'Approved quotation deletion requires matching approval history and Admin access' using errcode='42501';
        end if;
      end loop;
    end if;
    if old_data->'quotes' is distinct from workspace_data->'quotes' or old_data->'deletedQuoteIds' is distinct from workspace_data->'deletedQuoteIds' then
      for approved_quote in select entry from jsonb_array_elements(coalesce(old_data->'quotes','[]')) entry
        where jsonb_array_length(coalesce(entry->'approvals','[]'))>0
          and public.quote_studio_record_removed(workspace_data,'quotes','deletedQuoteIds',entry->>'id') loop
        if not public.quote_studio_is_admin()
          or not exists(select 1 from jsonb_array_elements(coalesce(workspace_data->'approvedQuoteDeletions','[]')) entry
            where entry->>'id'=approved_quote->>'id' and entry->'approvals'=approved_quote->'approvals')
          or exists(select 1 from jsonb_array_elements(coalesce(old_data->'invoices','[]') || coalesce(workspace_data->'invoices','[]')) invoice
            where invoice->>'quoteId'=approved_quote->>'id') then
          raise exception 'Only Admin can delete approved quotations without linked invoices or projects and with matching approval history' using errcode='42501';
        end if;
      end loop;
    end if;
  end if;
  if old_data ? 'inventory' and not workspace_data ? 'inventory'
    and coalesce(old_data->>'workspaceResetId', '') = coalesce(workspace_data->>'workspaceResetId', '') then
    workspace_data := workspace_data || jsonb_build_object('inventory', old_data->'inventory');
  end if;
  if workspace_data ? 'inventory' then
    if jsonb_typeof(workspace_data->'inventory') is distinct from 'object'
      or jsonb_typeof(workspace_data->'inventory'->'items') is distinct from 'array'
      or jsonb_typeof(workspace_data->'inventory'->'movements') is distinct from 'array'
      or jsonb_typeof(coalesce(workspace_data->'inventory'->'prices', '[]'::jsonb)) is distinct from 'array'
      or (workspace_data->'inventory' ? 'resetId' and
        (jsonb_typeof(workspace_data->'inventory'->'resetId') is distinct from 'string'
          or length(workspace_data->'inventory'->>'resetId') not between 1 and 100)) then
      raise exception 'Stock register data is invalid' using errcode='22023';
    end if;
    if old_data ? 'inventory'
      and coalesce(old_data->>'workspaceResetId', '') = coalesce(workspace_data->>'workspaceResetId', '')
      and coalesce(old_data->'inventory'->>'resetId','') is distinct from coalesce(workspace_data->'inventory'->>'resetId','')
      and (not public.quote_studio_is_admin()
        or coalesce(workspace_data->'inventory'->>'resetId','') not like 'stock-reset-%'
        or workspace_data->'inventory'->'movements' <> '[]'::jsonb
        or old_data->'inventory'->'items' is distinct from workspace_data->'inventory'->'items'
        or coalesce(old_data->'inventory'->'prices','[]'::jsonb) is distinct from coalesce(workspace_data->'inventory'->'prices','[]'::jsonb)) then
      raise exception 'Only Admin can reset stock movements while keeping items and prices unchanged' using errcode='42501';
    end if;
    if old_data ? 'inventory' and old_data->'inventory' is distinct from workspace_data->'inventory'
      and coalesce(old_data->>'workspaceResetId', '') = coalesce(workspace_data->>'workspaceResetId', '')
      and (exists(select 1 from jsonb_array_elements(old_data->'inventory'->'items') old
          where not exists(select 1 from jsonb_array_elements(workspace_data->'inventory'->'items') item where item=old))
        or (coalesce(old_data->'inventory'->>'resetId','') = coalesce(workspace_data->'inventory'->>'resetId','')
          and exists(select 1 from jsonb_array_elements(old_data->'inventory'->'movements') old
          where not exists(select 1 from jsonb_array_elements(workspace_data->'inventory'->'movements') movement where movement=old)))
        or exists(select 1 from jsonb_array_elements(coalesce(old_data->'inventory'->'prices', '[]'::jsonb)) old
          where not exists(select 1 from jsonb_array_elements(coalesce(workspace_data->'inventory'->'prices', '[]'::jsonb)) price where price=old))) then
      raise exception 'Stock register history cannot be removed or changed; record a correction instead' using errcode='42501';
    end if;
  end if;
  if ctx = 'real' then
    if expected_revision > 0 then
      select w.data into old_data from public.quote_studio_workspace w where w.id;
      provision_invoices := old_data is not null
        and coalesce(old_data->>'workspaceResetId', '') = coalesce(workspace_data->>'workspaceResetId', '');
      if provision_invoices then
        workspace_data := public.quote_studio_prepare_invoice_projects(old_data, workspace_data);
      end if;
    end if;
    if not public.quote_studio_is_admin() then
      workspace_data := public.quote_studio_record_staff_activity(old_data,workspace_data);
    end if;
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
    if not public.quote_studio_is_admin() then
      workspace_data := public.quote_studio_record_staff_activity(old_data,workspace_data);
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
  if provision_invoices then
    perform public.quote_studio_register_invoice_projects(old_data, workspace_data);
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

create or replace function public.quote_studio_restore_workspace(expected_revision bigint, workspace_data jsonb,
  expected_actor uuid, expected_workspace text)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare ctx text; previous jsonb; reset_id text; collection text; preserved_settings jsonb;
begin
  ctx := public.quote_studio_context();
  if not public.quote_studio_is_admin() or expected_actor is distinct from auth.uid()
    or expected_workspace is distinct from ctx or ctx is null then
    raise exception 'Verified Admin access to the expected workspace is required' using errcode='42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(190014,case when ctx='demo' then 2 else 1 end);
  if workspace_data is null or jsonb_typeof(workspace_data) is distinct from 'object'
    or workspace_data->'version' is distinct from '1'::jsonb
    or jsonb_typeof(workspace_data->'settings') is distinct from 'object'
    or jsonb_typeof(workspace_data->'settings'->'packages') is distinct from 'array'
    or jsonb_typeof(workspace_data->'settings'->'items') is distinct from 'array'
    or jsonb_typeof(workspace_data->'ledgerEnabled') is distinct from 'boolean'
    or jsonb_typeof(workspace_data->'sampleData') is distinct from 'boolean'
    or jsonb_typeof(workspace_data->'inventory') is distinct from 'object'
    or jsonb_typeof(workspace_data->'inventory'->'items') is distinct from 'array'
    or jsonb_typeof(workspace_data->'inventory'->'movements') is distinct from 'array'
    or jsonb_typeof(coalesce(workspace_data->'inventory'->'prices', '[]'::jsonb)) is distinct from 'array'
    or jsonb_typeof(workspace_data->'bookkeeping') not in ('object','null')
    or not workspace_data ? 'bookkeeping'
    or jsonb_typeof(workspace_data->'nextSequence') is distinct from 'number'
    or jsonb_typeof(workspace_data->'nextInvoiceSequence') is distinct from 'number'
    or (case when coalesce(workspace_data->>'nextSequence','') ~ '^[1-9][0-9]{0,15}$'
      then (workspace_data->>'nextSequence')::numeric>9007199254740991 else true end)
    or (case when coalesce(workspace_data->>'nextInvoiceSequence','') ~ '^[1-9][0-9]{0,15}$'
      then (workspace_data->>'nextInvoiceSequence')::numeric>9007199254740991 else true end)
    or pg_catalog.octet_length(workspace_data::text)>104857600
    or expected_revision is null or expected_revision<1 then
    raise exception 'A complete compatible business backup and current revision are required' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_object_keys(workspace_data) key where not key=any(array[
    'version','settings','sampleData','nextSequence','nextInvoiceSequence','bookkeeping','inventory','ledgerEnabled',
    'quotes','invoices','customers','leads','projects','accountingEntries','ledgerAccounts','ledgerJournals','ledgerVendors',
    'hrEvents','activityLog','deletedQuoteIds','approvedQuoteDeletions','deletedInvoiceIds','deletedCustomerIds',
    'deletedLeadIds','deletedProjectIds','deletedAccountingEntryIds','deletedActivityIds','deletedCatalogItemIds'])) then
    raise exception 'The backup contains unsupported workspace fields' using errcode='22023';
  end if;
  foreach collection in array array[
    'quotes','invoices','customers','leads','projects','accountingEntries','ledgerAccounts','ledgerJournals','ledgerVendors',
    'hrEvents','activityLog','deletedQuoteIds','approvedQuoteDeletions','deletedInvoiceIds','deletedCustomerIds',
    'deletedLeadIds','deletedProjectIds','deletedAccountingEntryIds','deletedActivityIds','deletedCatalogItemIds'] loop
    if jsonb_typeof(workspace_data->collection) is distinct from 'array' then
      raise exception 'The backup is missing a business collection' using errcode='22023';
    end if;
  end loop;
  if ctx='real' then select w.data into previous from public.quote_studio_workspace w where w.id and w.revision=expected_revision;
  else select w.data into previous from public.quote_studio_demo_workspace w where w.id and w.revision=expected_revision; end if;
  if previous is null then raise exception 'Workspace changed; reload before restoring' using errcode='40001'; end if;
  if not public.quote_studio_milestone_approver(previous->'settings') then
    raise exception 'Only a Super admin can restore a business backup while Super admins are set' using errcode='42501';
  end if;
  select coalesce(jsonb_object_agg(setting.key,setting.value),'{}'::jsonb) into preserved_settings
    from jsonb_each(coalesce(previous->'settings','{}'::jsonb)) setting
    where setting.key=any(array['roleAssignments','googleDriveClientId','superAdminUsers']);
  reset_id := 'restore-' || pg_catalog.gen_random_uuid()::text;
  workspace_data := workspace_data || jsonb_build_object('workspaceResetId',reset_id,'bookkeepingResetId',reset_id,
    'settings',((workspace_data->'settings') - array['roleAssignments','googleDriveClientId','superAdminUsers']) || preserved_settings);
  return public.quote_studio_save_workspace_internal(expected_revision,workspace_data,true);
end;
$$;
revoke all on function public.quote_studio_restore_workspace(bigint,jsonb,uuid,text) from public,anon;
grant execute on function public.quote_studio_restore_workspace(bigint,jsonb,uuid,text) to authenticated;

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
  if public.quote_studio_context() = 'real' and role_id='site_engineer' and role_modules <> '{}'::jsonb then
    raise exception 'Site Engineer access is limited to assigned projects' using errcode='42501';
  end if;
  if role_id is null or role_id !~ '^[a-z][a-z0-9_-]{0,39}$' or role_name is null or length(btrim(role_name)) not between 1 and 80
    or role_modules is null or jsonb_typeof(role_modules)<>'object' then
    raise exception 'Invalid role configuration' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_each_text(role_modules) p where p.key <> all(array[
    'dashboard','quotes','invoices','customers','leads','projects','inventory','bookkeeping','reports','catalog','settings','whatsapp'])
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
create or replace function public.quote_studio_prepare_user_deletion(actor_id uuid,target_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare ctx text; target_ctx text; target_role text;
begin
  select i.workspace into ctx from public.quote_studio_identity_for_user(actor_id) i where i.role='admin';
  if ctx is null then raise exception 'Admin access required' using errcode='42501'; end if;
  if actor_id=target_id then raise exception 'You cannot delete your own Admin account' using errcode='42501'; end if;
  select m.workspace,m.role into target_ctx,target_role from public.quote_studio_members m where m.user_id=target_id;
  if target_ctx is null then
    if exists(select 1 from public.quote_studio_admins a where a.user_id=target_id) then
      target_ctx := 'real'; target_role := 'admin';
    elsif exists(select 1 from public.quote_studio_viewers v where v.user_id=target_id) then
      target_ctx := 'real'; target_role := 'viewer';
    end if;
  end if;
  if target_ctx is null or target_ctx<>ctx or (target_ctx='demo' and (
    exists(select 1 from public.quote_studio_admins a where a.user_id=target_id)
    or exists(select 1 from public.quote_studio_viewers v where v.user_id=target_id))) then
    raise exception 'User is not in this workspace' using errcode='42501';
  end if;
  insert into public.quote_studio_members values(target_id,ctx,target_role,false)
    on conflict(user_id) do update set active=false;
  delete from public.quote_studio_admins where user_id=target_id;
  delete from public.quote_studio_viewers where user_id=target_id;
end; $$;
revoke all on function public.quote_studio_list_roles(),public.quote_studio_list_users(),
  public.quote_studio_configure_role(text,text,jsonb) from public,anon;
grant execute on function public.quote_studio_list_roles(),public.quote_studio_list_users(),
  public.quote_studio_configure_role(text,text,jsonb) to authenticated;
revoke all on function public.quote_studio_configure_user(uuid,uuid,text,text,boolean) from public,anon,authenticated;
revoke all on function public.quote_studio_validate_user(uuid,uuid,text,text,boolean) from public,anon,authenticated;
revoke all on function public.quote_studio_prepare_user_deletion(uuid,uuid) from public,anon,authenticated;
grant execute on function public.quote_studio_configure_user(uuid,uuid,text,text,boolean),
  public.quote_studio_validate_user(uuid,uuid,text,text,boolean),
  public.quote_studio_prepare_user_deletion(uuid,uuid) to service_role;

-- Customer links and assignments are kept outside the shared workspace projection.
create table if not exists public.quote_studio_portal_projects (
  project_id text primary key check (char_length(project_id) between 1 and 200),
  revision bigint not null check (revision > 0),
  customer_token text unique check (customer_token is null or customer_token ~ '^[0-9a-f]{64}$'),
  public_update text not null default '' check (char_length(public_update) <= 2000),
  reminder_amount numeric(14,2) not null default 0 check (reminder_amount >= 0),
  reminder_message text not null default '' check (char_length(reminder_message) <= 1000)
);
alter table public.quote_studio_portal_projects add column if not exists storage_id uuid not null default gen_random_uuid();
alter table public.quote_studio_portal_projects add column if not exists drive_folder_id text;
alter table public.quote_studio_portal_projects add column if not exists drive_root_id text;
create unique index if not exists quote_studio_portal_projects_storage_id
  on public.quote_studio_portal_projects(storage_id);
create table if not exists public.quote_studio_portal_assignments (
  project_id text not null references public.quote_studio_portal_projects(project_id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (project_id, user_id)
);
create table if not exists public.quote_studio_portal_updates (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.quote_studio_portal_projects(project_id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  message text not null check (char_length(btrim(message)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists quote_studio_portal_updates_project_date
  on public.quote_studio_portal_updates(project_id, created_at desc, id);
create table if not exists public.quote_studio_portal_files (
  id uuid primary key,
  project_id text not null references public.quote_studio_portal_projects(project_id) on delete cascade,
  drive_id text not null unique check (drive_id ~ '^[A-Za-z0-9_-]{1,200}$'),
  author_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('photo', 'document')),
  name text not null check (char_length(btrim(name)) between 1 and 200 and name !~ '[[:cntrl:]]'),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/octet-stream')),
  size bigint not null check (size between 1 and 20000000),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  category_id uuid references public.quote_studio_site_photo_categories(id),
  ready boolean not null default false,
  customer_shared boolean not null default false,
  created_at timestamptz not null default now(),
  check ((kind = 'photo' and category_id is not null and mime_type in ('image/jpeg', 'image/png', 'image/webp'))
    or (kind = 'document' and category_id is null))
);
create index if not exists quote_studio_portal_files_project_date
  on public.quote_studio_portal_files(project_id, created_at desc, id);
alter table public.quote_studio_portal_projects enable row level security;
alter table public.quote_studio_portal_assignments enable row level security;
alter table public.quote_studio_portal_updates enable row level security;
alter table public.quote_studio_portal_files enable row level security;
revoke all on public.quote_studio_portal_projects, public.quote_studio_portal_assignments,
  public.quote_studio_portal_updates, public.quote_studio_portal_files from public, anon, authenticated;
grant select on public.quote_studio_portal_projects, public.quote_studio_portal_assignments to service_role;

create or replace function public.quote_studio_portal_cleanup()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    delete from public.quote_studio_portal_projects where project_id is not null;
    return old;
  end if;
  -- Business restores retain separate portal history for projects that still exist.
  if coalesce(old.data->>'workspaceResetId', '') is distinct from coalesce(new.data->>'workspaceResetId', '')
    and coalesce(new.data->>'workspaceResetId','') not like 'restore-%' then
    delete from public.quote_studio_portal_projects where project_id is not null;
  elsif old.data->'projects' is not distinct from new.data->'projects' then
    return new;
  else
    delete from public.quote_studio_portal_projects p
    where not exists (
      select 1 from jsonb_array_elements(case when jsonb_typeof(new.data->'projects') = 'array'
        then new.data->'projects' else '[]'::jsonb end) entry
      where entry->>'id' = p.project_id
    );
  end if;
  return new;
end; $$;
revoke all on function public.quote_studio_portal_cleanup() from public, anon, authenticated;
drop trigger if exists quote_studio_portal_cleanup on public.quote_studio_workspace;
create trigger quote_studio_portal_cleanup after update of data or delete on public.quote_studio_workspace
for each row execute function public.quote_studio_portal_cleanup();

create or replace function public.quote_studio_prepare_invoice_projects(previous jsonb, incoming jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare old_invoices jsonb := case when jsonb_typeof(previous->'invoices') = 'array' then previous->'invoices' else '[]'::jsonb end;
  new_invoices jsonb := case when jsonb_typeof(incoming->'invoices') = 'array' then incoming->'invoices' else '[]'::jsonb end;
  old_projects jsonb := case when jsonb_typeof(previous->'projects') = 'array' then previous->'projects' else '[]'::jsonb end;
  new_projects jsonb := case when jsonb_typeof(incoming->'projects') = 'array' then incoming->'projects' else '[]'::jsonb end;
  deleted_projects jsonb := case when jsonb_typeof(incoming->'deletedProjectIds') = 'array' then incoming->'deletedProjectIds' else '[]'::jsonb end;
  invoice jsonb; project_id text; invoice_id text; project jsonb; linked_count bigint; id_count bigint; project_index bigint;
  snapshot jsonb; client_name text; client_area text; project_name text; created_at text; changed boolean := false;
  trim_chars text := E' \t\n\r\f\013' || U&'\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
begin
  if old_invoices = new_invoices then return incoming; end if;
  if exists (select 1 from jsonb_array_elements(old_invoices) old_invoice
    join jsonb_array_elements(new_invoices) new_invoice on old_invoice->>'id' = new_invoice->>'id'
    where old_invoice->>'portalProjectId' is distinct from new_invoice->>'portalProjectId') then
    raise exception 'An invoice project link cannot be changed. Update all installations before saving.' using errcode = '22023';
  end if;
  for invoice in select item.value from jsonb_array_elements(new_invoices) as item(value)
    where item.value ? 'portalProjectId' and not exists (
      select 1 from jsonb_array_elements(old_invoices) as old_invoice(value)
      where old_invoice.value->>'id' = item.value->>'id')
  loop
    project_id := invoice->>'portalProjectId';
    invoice_id := invoice->>'id';
    snapshot := invoice->'snapshot';
    client_name := btrim(snapshot->>'clientName', trim_chars);
    client_area := btrim(coalesce(snapshot->>'clientAddress', ''), trim_chars);
    project_name := btrim(snapshot->>'projectName');
    created_at := invoice->>'createdAt';
    if invoice_id is null or invoice_id = '' or project_id is null or project_id !~ '^project-[a-z0-9-]{1,190}$'
      or jsonb_typeof(snapshot) is distinct from 'object' or client_name is null or client_name = ''
      or coalesce(snapshot->>'clientPhone', '') !~ '^[0-9]{10}$'
      or created_at is null or created_at = ''
      or (select count(*) from jsonb_array_elements(new_invoices) item where item->>'id' = invoice_id) <> 1
      or coalesce(invoice->>'quoteId', '') = ''
      or (select count(*) from jsonb_array_elements(new_invoices) item where item->>'quoteId' = invoice->>'quoteId') <> 1
      or exists (select 1 from jsonb_array_elements_text(deleted_projects) id where id = project_id)
      or exists (select 1 from jsonb_array_elements(old_projects) item
        where item->>'id' = project_id or item->>'sourceInvoiceId' = invoice_id) then
      raise exception 'The new invoice project could not be created safely.' using errcode = '22023';
    end if;
    if invoice ? 'projectCostEstimate' then
      if jsonb_typeof(invoice->'projectCostEstimate') is distinct from 'number' then
        raise exception 'The project cost estimate is invalid.' using errcode = '22023';
      end if;
      if (invoice->>'projectCostEstimate')::numeric < 0
        or (invoice->>'projectCostEstimate')::numeric > 90071992547409.91
        or trunc((invoice->>'projectCostEstimate')::numeric, 2) <> (invoice->>'projectCostEstimate')::numeric then
        raise exception 'The project cost estimate is invalid.' using errcode = '22023';
      end if;
    end if;
    select count(*) into linked_count from jsonb_array_elements(new_projects) item where item->>'sourceInvoiceId' = invoice_id;
    select count(*) into id_count from jsonb_array_elements(new_projects) item where item->>'id' = project_id;
    if linked_count > 1 or id_count > 1 or linked_count <> id_count or
      (linked_count = 1 and not exists (select 1 from jsonb_array_elements(new_projects) item
        where item->>'id' = project_id and item->>'sourceInvoiceId' = invoice_id)) then
      raise exception 'The invoice or project is already linked elsewhere.' using errcode = '22023';
    end if;
    if client_area <> '' then
      project_name := client_name || '_' || client_area || '_' || (snapshot->>'clientPhone');
    end if;
    if linked_count = 0 then
      project := jsonb_build_object('id', project_id, 'sourceLeadId', '', 'sourceInvoiceId', invoice_id,
        'name', case when coalesce(project_name, '') = '' then 'Invoice ' || coalesce(invoice->>'number', '') else project_name end,
        'clientName', client_name, 'phone', snapshot->>'clientPhone',
        'email', coalesce(snapshot->>'clientEmail', ''), 'address', coalesce(snapshot->>'clientAddress', ''),
        'googleLocation', '', 'salesperson', '', 'status', 'planning', 'startDate', '', 'targetDate', '',
        'budget', 0, 'internalCostEstimate', invoice->'projectCostEstimate',
        'progress', jsonb_build_object('history', '[]'::jsonb, 'deletedIds', '[]'::jsonb),
        'amountPaid', 0, 'payments', '[]'::jsonb, 'notes', '', 'tasks', '[]'::jsonb,
        'createdAt', created_at, 'updatedAt', created_at);
      new_projects := new_projects || jsonb_build_array(project);
      changed := true;
    elsif client_area <> '' or invoice ? 'projectCostEstimate' then
      select item.ordinality - 1 into project_index
        from jsonb_array_elements(new_projects) with ordinality as item(value, ordinality)
        where item.value->>'id' = project_id;
      if client_area <> '' then
        new_projects := jsonb_set(new_projects, array[project_index::text, 'name'], to_jsonb(project_name));
      end if;
      if invoice ? 'projectCostEstimate' then
        new_projects := jsonb_set(new_projects, array[project_index::text, 'internalCostEstimate'], invoice->'projectCostEstimate');
      end if;
      changed := true;
    end if;
  end loop;
  return case when changed then jsonb_set(incoming, '{projects}', new_projects, true) else incoming end;
end; $$;

create or replace function public.quote_studio_register_invoice_projects(previous jsonb, saved jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare old_invoices jsonb := case when jsonb_typeof(previous->'invoices') = 'array' then previous->'invoices' else '[]'::jsonb end;
  new_invoices jsonb := case when jsonb_typeof(saved->'invoices') = 'array' then saved->'invoices' else '[]'::jsonb end;
  invoice jsonb; project_id text;
begin
  if old_invoices = new_invoices then return; end if;
  for invoice in select item.value from jsonb_array_elements(new_invoices) as item(value)
    where item.value ? 'portalProjectId' and not exists (
      select 1 from jsonb_array_elements(old_invoices) as old_invoice(value)
      where old_invoice.value->>'id' = item.value->>'id')
  loop
    project_id := invoice->>'portalProjectId';
    insert into public.quote_studio_portal_projects(project_id, revision, customer_token)
      values (project_id, 1, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''));
    if public.quote_studio_current_role() = 'designer' then
      insert into public.quote_studio_portal_assignments(project_id, user_id) values (project_id, auth.uid());
    end if;
  end loop;
  -- Linked invoice employees (Settings > Invoice) on a new or changed escalation matrix get Site work access.
  insert into public.quote_studio_portal_assignments(project_id, user_id)
  select distinct linked.project_id, linked.user_id from (
    select inv.value->>'portalProjectId' as project_id,
      case when emp.value->>'userId' ~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$'
        then (emp.value->>'userId')::uuid end as user_id
    from jsonb_array_elements(new_invoices) as inv(value)
    cross join lateral jsonb_array_elements(case when jsonb_typeof(inv.value->'snapshot'->'escalation') = 'array'
      then inv.value->'snapshot'->'escalation' else '[]'::jsonb end) as esc(value)
    join jsonb_array_elements(case when jsonb_typeof(saved->'settings'->'invoiceTeam'->'employees') = 'array'
      then saved->'settings'->'invoiceTeam'->'employees' else '[]'::jsonb end) as emp(value)
      on emp.value->>'id' = esc.value->>'employeeId'
    where inv.value ? 'portalProjectId'
      and inv.value->'snapshot'->'escalation' is distinct from (select old_invoice.value->'snapshot'->'escalation'
        from jsonb_array_elements(old_invoices) as old_invoice(value) where old_invoice.value->>'id' = inv.value->>'id' limit 1)
  ) linked
  where linked.user_id is not null
    and exists (select 1 from public.quote_studio_portal_projects p where p.project_id = linked.project_id)
    and exists (select 1 from public.quote_studio_identity_for_user(linked.user_id) i
      where i.workspace = 'real' and i.role in ('designer', 'site_engineer'))
  on conflict do nothing;
end; $$;
revoke all on function public.quote_studio_prepare_invoice_projects(jsonb,jsonb),
  public.quote_studio_register_invoice_projects(jsonb,jsonb) from public, anon, authenticated;

create or replace function public.quote_studio_portal_people()
returns table(user_id uuid, username text, role text)
language plpgsql volatile security definer set search_path = '' as $$
begin
  if public.quote_studio_context() is distinct from 'real' or not public.quote_studio_is_admin() then
    raise exception 'Real-workspace Admin access required.' using errcode = '42501';
  end if;
  return query select m.user_id, coalesce(u.username, m.user_id::text), m.role
    from public.quote_studio_members m left join public.quote_studio_users u on u.user_id = m.user_id
    where m.role in ('designer', 'site_engineer')
      and exists (select 1 from public.quote_studio_identity_for_user(m.user_id) i
        where i.workspace = 'real' and i.role = m.role)
    order by m.role, coalesce(u.username, m.user_id::text);
end; $$;

create or replace function public.quote_studio_portal_projects_list()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare ctx text := public.quote_studio_context(); actor_role text := public.quote_studio_current_role();
  contents jsonb; result jsonb;
begin
  if ctx is distinct from 'real' or actor_role not in ('admin', 'designer', 'site_engineer') or actor_role is null then
    raise exception 'Project portal access denied.' using errcode = '42501';
  end if;
  select w.data into contents from public.quote_studio_workspace w where w.id;
  if contents is null then raise exception 'The workspace is unavailable.' using errcode = '55000'; end if;
  select coalesce(jsonb_agg(case when actor_role = 'admin' then
    jsonb_build_object('id', entry->>'id', 'name', entry->>'name', 'clientName', entry->>'clientName',
      'revision', coalesce(p.revision, 0), 'token', p.customer_token,
      'update', coalesce(p.public_update, ''), 'reminderAmount', coalesce(p.reminder_amount, 0),
      'reminderMessage', coalesce(p.reminder_message, ''),
      'assignees', coalesce((select jsonb_agg(a.user_id order by a.user_id)
        from public.quote_studio_portal_assignments a where a.project_id = p.project_id), '[]'::jsonb))
    else jsonb_build_object('id', entry->>'id', 'name', entry->>'name') end
    order by lower(entry->>'name'), entry->>'id'), '[]'::jsonb) into result
  from jsonb_array_elements(case when jsonb_typeof(contents->'projects') = 'array'
    then contents->'projects' else '[]'::jsonb end) entry
  left join public.quote_studio_portal_projects p on p.project_id = entry->>'id'
  where actor_role = 'admin' or exists (select 1 from public.quote_studio_portal_assignments a
    where a.project_id = p.project_id and a.user_id = auth.uid());
  return result;
end; $$;

create or replace function public.quote_studio_portal_save(
  p_project_id text, p_revision bigint, p_assignees uuid[], p_enabled boolean,
  p_update text, p_reminder_amount numeric, p_reminder_message text
) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare contents jsonb; saved public.quote_studio_portal_projects%rowtype; total_projects bigint;
begin
  if public.quote_studio_context() is distinct from 'real' or not public.quote_studio_is_admin() then
    raise exception 'Real-workspace Admin access required.' using errcode = '42501';
  end if;
  if p_project_id is null or char_length(p_project_id) not between 1 and 200
    or p_revision is null or p_revision < 0 or p_assignees is null or cardinality(p_assignees) > 100
    or p_enabled is null or p_update is null or char_length(p_update) > 2000
    or p_reminder_message is null or char_length(p_reminder_message) > 1000
    or p_reminder_amount is null or p_reminder_amount < 0 or p_reminder_amount > 999999999999.99
    or p_reminder_amount <> round(p_reminder_amount, 2)
    or (p_reminder_amount > 0 and btrim(p_reminder_message) = '')
    or exists (select 1 from unnest(p_assignees) id where id is null)
    or cardinality(p_assignees) <> (select count(distinct id) from unnest(p_assignees) id) then
    raise exception 'Invalid project portal settings.' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(p_assignees) id where not exists (
    select 1 from public.quote_studio_identity_for_user(id) i
    where i.workspace = 'real' and i.role in ('designer', 'site_engineer'))) then
    raise exception 'Assign only active real-workspace Designers or Site Engineers.' using errcode = '22023';
  end if;
  select w.data into contents from public.quote_studio_workspace w where w.id for share;
  select count(*) into total_projects from jsonb_array_elements(case when jsonb_typeof(contents->'projects') = 'array'
    then contents->'projects' else '[]'::jsonb end) entry where entry->>'id' = p_project_id;
  if total_projects <> 1 then raise exception 'The project is unavailable or duplicated.' using errcode = '22023'; end if;
  if p_revision = 0 then
    insert into public.quote_studio_portal_projects(project_id, revision, customer_token, public_update, reminder_amount, reminder_message)
    values (p_project_id, 1, case when p_enabled then replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '') end,
      btrim(p_update), p_reminder_amount, btrim(p_reminder_message))
    on conflict do nothing returning * into saved;
  else
    update public.quote_studio_portal_projects
      set revision = revision + 1,
        customer_token = case when not p_enabled then null
          else coalesce(customer_token, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')) end,
        public_update = btrim(p_update), reminder_amount = p_reminder_amount, reminder_message = btrim(p_reminder_message)
      where project_id = p_project_id and revision = p_revision returning * into saved;
  end if;
  if saved.project_id is null then raise exception 'Project portal settings changed. Reload before saving.' using errcode = '40001'; end if;
  delete from public.quote_studio_portal_assignments a where a.project_id = p_project_id;
  insert into public.quote_studio_portal_assignments(project_id, user_id)
    select p_project_id, id from unnest(p_assignees) id;
  return jsonb_build_object('revision', saved.revision, 'token', saved.customer_token);
end; $$;

create or replace function public.quote_studio_portal_actor_can_access(p_project_id text, p_actor uuid)
returns boolean language sql volatile security definer set search_path = '' as $$
  select exists (
    select 1 from public.quote_studio_identity_for_user(p_actor) i
    join public.quote_studio_portal_projects p on p.project_id = p_project_id
    where i.workspace = 'real' and (i.role = 'admin' or
      (i.role in ('designer', 'site_engineer') and exists (
        select 1 from public.quote_studio_portal_assignments a
        where a.project_id = p.project_id and a.user_id = p_actor)))
  );
$$;
revoke all on function public.quote_studio_portal_actor_can_access(text,uuid) from public, anon, authenticated;
create or replace function public.quote_studio_portal_can_access(p_project_id text)
returns boolean language sql volatile security definer set search_path = '' as $$
  select public.quote_studio_portal_actor_can_access(p_project_id, auth.uid());
$$;
revoke all on function public.quote_studio_portal_can_access(text) from public, anon, authenticated;

create or replace function public.quote_studio_invoice_portal_link(p_invoice_id text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare contents jsonb; invoice jsonb; project jsonb; linked_id text; token text; actor_role text;
begin
  actor_role := public.quote_studio_current_role();
  if public.quote_studio_context() is distinct from 'real'
    or actor_role not in ('admin', 'designer') or actor_role is null
    or (actor_role <> 'admin' and coalesce(public.quote_studio_role_modules()->>'invoices', '') not in ('view', 'edit')) then
    raise exception 'Invoice portal access denied.' using errcode = '42501';
  end if;
  select w.data into contents from public.quote_studio_workspace w where w.id;
  if (select count(*) from jsonb_array_elements(coalesce(contents->'invoices', '[]')) item
      where item->>'id' = p_invoice_id) <> 1 then
    raise exception 'The invoice is not saved or is unavailable.' using errcode = '22023';
  end if;
  select item into invoice from jsonb_array_elements(contents->'invoices') item where item->>'id' = p_invoice_id;
  if (select count(*) from jsonb_array_elements(coalesce(contents->'projects', '[]')) item
      where item->>'sourceInvoiceId' = p_invoice_id) > 1 then
    raise exception 'The invoice has multiple linked projects.' using errcode = '22023';
  end if;
  select item into project from jsonb_array_elements(coalesce(contents->'projects', '[]')) item
    where item->>'sourceInvoiceId' = p_invoice_id;
  if project is null then
    if invoice ? 'portalProjectId' then
      raise exception 'The invoice project is unavailable. Ask an Admin to review it.' using errcode = '22023';
    end if;
    return jsonb_build_object('status', 'unlinked');
  end if;
  linked_id := project->>'id';
  if invoice ? 'portalProjectId' and invoice->>'portalProjectId' is distinct from linked_id then
    raise exception 'The invoice project link is inconsistent.' using errcode = '22023';
  end if;
  if actor_role <> 'admin' and not public.quote_studio_portal_can_access(linked_id) then
    raise exception 'The project portal is unavailable for this account.' using errcode = '42501';
  end if;
  select p.customer_token into token from public.quote_studio_portal_projects p where p.project_id = linked_id;
  if token is null then return jsonb_build_object('status', 'disabled'); end if;
  return jsonb_build_object('status', 'active', 'token', token);
end; $$;
revoke all on function public.quote_studio_invoice_portal_link(text) from public, anon, authenticated;
grant execute on function public.quote_studio_invoice_portal_link(text) to authenticated;

create or replace function public.quote_studio_portal_updates_list(p_project_id text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.quote_studio_portal_can_access(p_project_id) then
    raise exception 'Project updates are unavailable for this account.' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'message', u.message, 'createdAt', u.created_at)
    order by u.created_at desc, u.id desc), '[]'::jsonb) into result
  from public.quote_studio_portal_updates u where u.project_id = p_project_id;
  return result;
end; $$;

create or replace function public.quote_studio_portal_update_post(p_project_id text, p_message text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_message is null or char_length(btrim(p_message)) not between 1 and 2000 then
    raise exception 'Enter a project update of 1-2000 characters.' using errcode = '22023';
  end if;
  perform 1 from public.quote_studio_portal_projects p where p.project_id = p_project_id for update;
  if not public.quote_studio_portal_can_access(p_project_id) then
    raise exception 'Project updates are unavailable for this account.' using errcode = '42501';
  end if;
  insert into public.quote_studio_portal_updates(project_id, author_id, message)
    values (p_project_id, auth.uid(), btrim(p_message));
end; $$;

create or replace function public.quote_studio_portal_update_delete(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if public.quote_studio_context() is distinct from 'real' or not public.quote_studio_is_admin() then
    raise exception 'Real-workspace Admin access required.' using errcode = '42501';
  end if;
  delete from public.quote_studio_portal_updates where id = p_id;
  if not found then raise exception 'The progress update no longer exists.' using errcode = '22023'; end if;
end; $$;

create or replace function public.quote_studio_portal_customer(p_token text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare contents jsonb; portal public.quote_studio_portal_projects%rowtype; project jsonb; matches bigint;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'This project link is invalid or has been revoked.' using errcode = '42501';
  end if;
  select p.* into portal from public.quote_studio_portal_projects p where p.customer_token = p_token;
  select w.data into contents from public.quote_studio_workspace w where w.id;
  select count(*), (jsonb_agg(entry)->0) into matches, project
    from jsonb_array_elements(case when jsonb_typeof(contents->'projects') = 'array'
    then contents->'projects' else '[]'::jsonb end) entry where entry->>'id' = portal.project_id;
  if matches <> 1 then raise exception 'This project link is invalid or has been revoked.' using errcode = '42501'; end if;
  return jsonb_build_object('projectName', project->>'name', 'clientName', project->>'clientName',
    'companyName', contents->'settings'->>'companyName', 'currency', contents->'settings'->>'currency',
    'update', portal.public_update, 'reminderAmount', portal.reminder_amount, 'reminderMessage', portal.reminder_message,
    -- Milestone progress recorded in Projects; internal notes are never exposed to customers.
    'progress', coalesce((select jsonb_agg(jsonb_build_object('date', e->>'date',
        'milestone', coalesce((select m->>'name' from jsonb_array_elements(case when jsonb_typeof(contents->'settings'->'projectMilestones') = 'array'
          then contents->'settings'->'projectMilestones' else '[]'::jsonb end) m
          where m->>'id' = e->>'milestoneId' and jsonb_typeof(m->'name') = 'string' limit 1),
          regexp_replace(e->>'milestoneLabel', '^P[0-9]+ - ', '')),
        'workPercent', (e->>'workPercent')::numeric)
      order by e->>'date', coalesce(e->>'at', ''), e->>'id')
      from jsonb_array_elements(case when jsonb_typeof(project->'progress'->'history') = 'array'
        then project->'progress'->'history' else '[]'::jsonb end) e
      where jsonb_typeof(e) = 'object' and coalesce(e->>'date', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        and jsonb_typeof(e->'id') = 'string' and jsonb_typeof(e->'milestoneLabel') = 'string'
        and jsonb_typeof(e->'workPercent') = 'number' and (e->>'workPercent')::numeric between 0 and 100
        and not coalesce(case when jsonb_typeof(project->'progress'->'deletedIds') = 'array'
          then project->'progress'->'deletedIds' else '[]'::jsonb end ? (e->>'id'), false)), '[]'::jsonb),
    'updates', coalesce((select jsonb_agg(jsonb_build_object('message', u.message, 'createdAt', u.created_at)
      order by u.created_at desc, u.id desc) from public.quote_studio_portal_updates u
      where u.project_id = portal.project_id), '[]'::jsonb));
end; $$;

create or replace function public.quote_studio_portal_storage_identity(p_project_id text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare project_name text; matches bigint;
begin
  if not public.quote_studio_portal_can_access(p_project_id) then
    raise exception 'Project files are unavailable for this account.' using errcode = '42501';
  end if;
  select count(*), min(entry->>'name') into matches, project_name
    from public.quote_studio_workspace w,
      jsonb_array_elements(case when jsonb_typeof(w.data->'projects') = 'array'
        then w.data->'projects' else '[]'::jsonb end) entry
    where w.id and entry->>'id' = p_project_id;
  if matches <> 1 or project_name is null then
    raise exception 'The project is unavailable or duplicated.' using errcode = '22023';
  end if;
  return jsonb_build_object('userId', auth.uid(), 'role', public.quote_studio_current_role(), 'projectName', project_name);
end; $$;

create or replace function public.quote_studio_portal_file_categories(p_project_id text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.quote_studio_portal_can_access(p_project_id) then
    raise exception 'Project files are unavailable for this account.' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name)
    order by lower(c.name), c.id), '[]'::jsonb)
    from public.quote_studio_site_photo_categories c where c.active);
end; $$;

create or replace function public.quote_studio_portal_folder_reserve(
  p_project_id text, p_actor uuid, p_root_id text, p_folder_id text
) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare portal public.quote_studio_portal_projects%rowtype;
begin
  if p_root_id is null or p_root_id !~ '^[A-Za-z0-9_-]{1,200}$'
    or p_folder_id is null or p_folder_id !~ '^[A-Za-z0-9_-]{1,200}$' then
    raise exception 'Invalid Drive folder.' using errcode = '22023';
  end if;
  select * into portal from public.quote_studio_portal_projects where project_id = p_project_id for update;
  if not public.quote_studio_portal_actor_can_access(p_project_id, p_actor) then
    raise exception 'Project files are unavailable for this account.' using errcode = '42501';
  end if;
  if portal.drive_folder_id is null and portal.drive_root_id is null then
    update public.quote_studio_portal_projects set drive_folder_id = p_folder_id, drive_root_id = p_root_id
      where project_id = p_project_id returning * into portal;
  elsif portal.drive_folder_id is null or portal.drive_root_id is distinct from p_root_id then
    raise exception 'This project belongs to a different Drive connection. Reconnect the original folder.' using errcode = '55000';
  end if;
  return jsonb_build_object('folderId', portal.drive_folder_id, 'storageId', portal.storage_id);
end; $$;

create or replace function public.quote_studio_portal_file_reserve(
  p_project_id text, p_actor uuid, p_id uuid, p_drive_id text, p_kind text,
  p_name text, p_mime_type text, p_size bigint, p_sha256 text, p_category_id uuid
) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare file public.quote_studio_portal_files%rowtype; actor_role text;
begin
  if p_id is null or p_drive_id is null or p_drive_id !~ '^[A-Za-z0-9_-]{1,200}$'
    or p_kind is null or p_kind not in ('photo', 'document')
    or p_name is null or char_length(btrim(p_name)) not between 1 and 200 or p_name ~ '[[:cntrl:]]'
    or p_mime_type is null or p_mime_type not in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/octet-stream')
    or p_size is null or p_size not between 1 and 20000000
    or p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$'
    or (p_kind = 'photo' and (p_category_id is null or p_mime_type not in ('image/jpeg', 'image/png', 'image/webp')))
    or (p_kind = 'document' and p_category_id is not null) then
    raise exception 'Invalid project file.' using errcode = '22023';
  end if;
  perform 1 from public.quote_studio_portal_projects where project_id = p_project_id for update;
  select i.role into actor_role from public.quote_studio_identity_for_user(p_actor) i where i.workspace = 'real';
  if not public.quote_studio_portal_actor_can_access(p_project_id, p_actor)
    or (p_kind = 'photo' and actor_role not in ('admin', 'site_engineer'))
    or (p_kind = 'document' and actor_role not in ('admin', 'designer')) then
    raise exception 'You cannot upload this file for this project.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.quote_studio_portal_projects p
    where p.project_id = p_project_id and p.drive_folder_id is not null and p.drive_root_id is not null) then
    raise exception 'The project Drive folder is unavailable.' using errcode = '55000';
  end if;
  select * into file from public.quote_studio_portal_files where id = p_id;
  if not found then
    if p_kind = 'photo' and not exists (select 1 from public.quote_studio_site_photo_categories c
      where c.id = p_category_id and c.active) then
      raise exception 'Choose an active site photo category.' using errcode = '22023';
    end if;
    insert into public.quote_studio_portal_files(id, project_id, drive_id, author_id, kind, name, mime_type, size, sha256, category_id)
      values (p_id, p_project_id, p_drive_id, p_actor, p_kind, btrim(p_name), p_mime_type, p_size, p_sha256, p_category_id)
      on conflict (id) do nothing;
    select * into file from public.quote_studio_portal_files where id = p_id;
  end if;
  if file.project_id is distinct from p_project_id or file.author_id is distinct from p_actor
    or file.kind is distinct from p_kind or file.name is distinct from btrim(p_name)
    or file.mime_type is distinct from p_mime_type or file.size is distinct from p_size
    or file.sha256 is distinct from p_sha256
    or file.category_id is distinct from p_category_id then
    raise exception 'This upload identifier is already in use.' using errcode = '22023';
  end if;
  return jsonb_build_object('driveId', file.drive_id, 'ready', file.ready);
end; $$;

create or replace function public.quote_studio_portal_file_finish(p_id uuid, p_actor uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare file public.quote_studio_portal_files%rowtype; actor_role text;
begin
  select * into file from public.quote_studio_portal_files where id = p_id;
  perform 1 from public.quote_studio_portal_projects where project_id = file.project_id for update;
  select i.role into actor_role from public.quote_studio_identity_for_user(p_actor) i where i.workspace = 'real';
  if not public.quote_studio_portal_actor_can_access(file.project_id, p_actor)
    or (file.author_id is distinct from p_actor and actor_role is distinct from 'admin')
    or (file.kind = 'photo' and actor_role not in ('admin', 'site_engineer'))
    or (file.kind = 'document' and actor_role not in ('admin', 'designer')) then
    raise exception 'You cannot finish this upload.' using errcode = '42501';
  end if;
  update public.quote_studio_portal_files set ready = true,
    customer_shared = case when not ready and kind = 'photo' then true else customer_shared end
    where id = p_id;
  if not found then raise exception 'The project file no longer exists.' using errcode = '22023'; end if;
end; $$;

create or replace function public.quote_studio_portal_files_list(p_project_id text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare actor_role text := public.quote_studio_current_role();
begin
  if not public.quote_studio_portal_can_access(p_project_id) then
    raise exception 'Project files are unavailable for this account.' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'kind', f.kind,
    'mimeType', f.mime_type, 'size', f.size, 'categoryId', f.category_id, 'category', c.name, 'ready', f.ready,
    'shared', f.customer_shared, 'canRetry', coalesce(f.author_id = auth.uid(), false), 'createdAt', f.created_at)
    order by f.created_at desc, f.id desc), '[]'::jsonb)
    from public.quote_studio_portal_files f left join public.quote_studio_site_photo_categories c on c.id = f.category_id
    where f.project_id = p_project_id and (actor_role <> 'site_engineer' or f.kind = 'photo')
      and (f.ready or f.author_id = auth.uid() or actor_role = 'admin'));
end; $$;

create or replace function public.quote_studio_portal_file_share(p_id uuid, p_shared boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare file public.quote_studio_portal_files%rowtype; actor_role text := public.quote_studio_current_role();
begin
  if p_shared is null then raise exception 'Choose whether to share this file.' using errcode = '22023'; end if;
  select * into file from public.quote_studio_portal_files where id = p_id;
  perform 1 from public.quote_studio_portal_projects where project_id = file.project_id for update;
  if not public.quote_studio_portal_can_access(file.project_id)
    or not (actor_role = 'admin' or (actor_role = 'designer' and file.kind = 'document')) then
    raise exception 'You cannot change sharing for this file.' using errcode = '42501';
  end if;
  update public.quote_studio_portal_files set customer_shared = p_shared where id = p_id and ready;
  if not found then raise exception 'The file is unavailable or its upload is incomplete.' using errcode = '22023'; end if;
end; $$;

create or replace function public.quote_studio_portal_file_staff_info(p_id uuid, p_actor uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare file public.quote_studio_portal_files%rowtype; portal public.quote_studio_portal_projects%rowtype; actor_role text;
begin
  select * into file from public.quote_studio_portal_files where id = p_id and ready;
  select i.role into actor_role from public.quote_studio_identity_for_user(p_actor) i where i.workspace = 'real';
  if not public.quote_studio_portal_actor_can_access(file.project_id, p_actor)
    or (actor_role = 'site_engineer' and file.kind <> 'photo') then
    raise exception 'Project file is unavailable.' using errcode = '42501';
  end if;
  select * into portal from public.quote_studio_portal_projects where project_id = file.project_id;
  return jsonb_build_object('driveId', file.drive_id, 'folderId', portal.drive_folder_id,
    'rootId', portal.drive_root_id, 'storageId', portal.storage_id, 'name', file.name,
    'mimeType', file.mime_type, 'size', file.size, 'sha256', file.sha256, 'id', file.id, 'projectId', file.project_id);
end; $$;

create or replace function public.quote_studio_portal_customer_files(p_token text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare portal_project_id text;
begin
  perform public.quote_studio_portal_customer(p_token);
  select p.project_id into portal_project_id from public.quote_studio_portal_projects p where p.customer_token = p_token;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'kind', f.kind,
    'mimeType', f.mime_type, 'size', f.size, 'category', c.name, 'createdAt', f.created_at)
    order by f.created_at desc, f.id desc), '[]'::jsonb)
    from public.quote_studio_portal_files f left join public.quote_studio_site_photo_categories c on c.id = f.category_id
    where f.project_id = portal_project_id and f.ready and f.customer_shared);
end; $$;

create or replace function public.quote_studio_portal_file_customer_info(p_id uuid, p_token text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare file public.quote_studio_portal_files%rowtype; portal public.quote_studio_portal_projects%rowtype;
begin
  perform public.quote_studio_portal_customer(p_token);
  select * into portal from public.quote_studio_portal_projects where customer_token = p_token;
  select * into file from public.quote_studio_portal_files
    where id = p_id and project_id = portal.project_id and ready and customer_shared;
  if not found then raise exception 'Project file is unavailable.' using errcode = '42501'; end if;
  return jsonb_build_object('driveId', file.drive_id, 'folderId', portal.drive_folder_id,
    'rootId', portal.drive_root_id, 'storageId', portal.storage_id, 'name', file.name,
    'mimeType', file.mime_type, 'size', file.size, 'sha256', file.sha256, 'id', file.id);
end; $$;

revoke all on function public.quote_studio_portal_storage_identity(text), public.quote_studio_portal_file_categories(text),
  public.quote_studio_portal_files_list(text), public.quote_studio_portal_file_share(uuid,boolean),
  public.quote_studio_portal_customer_files(text),
  public.quote_studio_portal_folder_reserve(text,uuid,text,text),
  public.quote_studio_portal_file_reserve(text,uuid,uuid,text,text,text,text,bigint,text,uuid),
  public.quote_studio_portal_file_finish(uuid,uuid), public.quote_studio_portal_file_staff_info(uuid,uuid),
  public.quote_studio_portal_file_customer_info(uuid,text) from public, anon, authenticated;
grant execute on function public.quote_studio_portal_storage_identity(text), public.quote_studio_portal_file_categories(text),
  public.quote_studio_portal_files_list(text), public.quote_studio_portal_file_share(uuid,boolean) to authenticated;
grant execute on function public.quote_studio_portal_customer_files(text) to anon, authenticated;
grant execute on function public.quote_studio_portal_folder_reserve(text,uuid,text,text),
  public.quote_studio_portal_file_reserve(text,uuid,uuid,text,text,text,text,bigint,text,uuid),
  public.quote_studio_portal_file_finish(uuid,uuid), public.quote_studio_portal_file_staff_info(uuid,uuid),
  public.quote_studio_portal_file_customer_info(uuid,text) to service_role;

revoke all on function public.quote_studio_portal_people(), public.quote_studio_portal_projects_list(),
  public.quote_studio_portal_save(text,bigint,uuid[],boolean,text,numeric,text),
  public.quote_studio_portal_updates_list(text), public.quote_studio_portal_update_post(text,text),
  public.quote_studio_portal_update_delete(uuid),
  public.quote_studio_portal_customer(text) from public, anon, authenticated;
grant execute on function public.quote_studio_portal_people(), public.quote_studio_portal_projects_list(),
  public.quote_studio_portal_save(text,bigint,uuid[],boolean,text,numeric,text),
  public.quote_studio_portal_updates_list(text), public.quote_studio_portal_update_post(text,text),
  public.quote_studio_portal_update_delete(uuid) to authenticated;
grant execute on function public.quote_studio_portal_customer(text) to anon, authenticated;
commit;

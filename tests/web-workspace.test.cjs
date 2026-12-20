'use strict';

const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const { PGlite } = require('@electric-sql/pglite');

const admin = '11111111-1111-4111-8111-111111111111';
const viewer = '22222222-2222-4222-8222-222222222222';
const demoAdmin = '33333333-3333-4333-8333-333333333333';
const sqlFile = path.join(__dirname, '..', 'web', 'workspace.sql');

async function database() {
  const db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
  `);
  await db.exec(await readFile(sqlFile, 'utf8'));
  await db.query('insert into auth.users values ($1), ($2), ($3)', [admin, viewer, demoAdmin]);
  await db.query('insert into public.quote_studio_admins values ($1)', [admin]);
  await db.query('insert into public.quote_studio_viewers values ($1)', [viewer]);
  await db.query("insert into public.quote_studio_members values ($1, 'demo', 'admin')", [demoAdmin]);
  return db;
}

async function asUser(db, user) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
  await db.exec('set role authenticated');
}

test('real admins retain original save, clear and replacement behavior with revision checks', async (t) => {
  const db = await database();
  t.after(() => db.close());
  await asUser(db, admin);
  const save = (revision, data) => db.query(
    'select public.quote_studio_save_workspace($1, $2::jsonb) as revision',
    [revision, JSON.stringify(data)]
  );
  const original = { version: 1, workspaceResetId: '', sampleData: false, quotes: [{ id: 'real' }] };
  await assert.rejects(save(0, []), /Invalid workspace/);
  await save(0, original);
  await assert.rejects(save(0, original), /Workspace changed/);
  const cleared = { ...original, workspaceResetId: 'cleared', quotes: [] };
  assert.equal(Number((await save(1, cleared)).rows[0].revision), 2);
  await assert.rejects(save(1, original), /Workspace changed/);
  const replacement = { ...cleared, sampleData: true, workspaceResetId: 'replacement' };
  await save(2, replacement);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data, replacement);
  await assert.rejects(db.exec("update public.quote_studio_workspace set data = '{}'"), /permission denied/);
});

test('demo and real workspaces are isolated and only demo admins can replace demo history', async (t) => {
  const db = await database();
  t.after(() => db.close());
  await asUser(db, admin);
  await db.query("select public.quote_studio_save_workspace(0, '{\"quotes\":[\"real\"]}'::jsonb)");
  await assert.rejects(db.query("select public.quote_studio_reset_demo(0, '{}'::jsonb)"), /Workspace access denied/);
  await asUser(db, viewer);
  await assert.rejects(db.query("select public.quote_studio_reset_demo(0, '{}'::jsonb)"), /Workspace access denied/);
  await asUser(db, demoAdmin);
  assert.equal((await db.query('select public.quote_studio_context() as context')).rows[0].context, 'demo');
  assert.deepEqual((await db.query('select * from public.quote_studio_workspace')).rows, []);
  assert.deepEqual((await db.query('select * from public.quote_studio_read_workspace()')).rows, []);
  await assert.rejects(db.query("select public.quote_studio_save_workspace(0, '{\"sampleData\":true}'::jsonb)"), /demo reset RPC/);
  await db.query("select public.quote_studio_reset_demo(0, '{\"sampleData\":true,\"workspaceResetId\":\"demo\"}'::jsonb)");
  await assert.rejects(db.query("select public.quote_studio_reset_demo(0, '{}'::jsonb)"), /Workspace changed/);
  assert.equal((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.workspaceResetId, 'demo');
  await db.query("select public.quote_studio_save_workspace(1, '{\"sampleData\":true,\"workspaceResetId\":\"demo\",\"quotes\":[\"edited\"]}'::jsonb)");
  await assert.rejects(db.query("select public.quote_studio_reset_demo(1, '{}'::jsonb)"), /Workspace changed/);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.quotes, ['edited']);
  const secondDemoAdmin = '44444444-4444-4444-8444-444444444444';
  await db.exec('reset role');
  await db.query('insert into auth.users values ($1)', [secondDemoAdmin]);
  await db.query("insert into public.quote_studio_members values ($1, 'demo', 'admin')", [secondDemoAdmin]);
  await asUser(db, secondDemoAdmin);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.quotes, ['edited']);
  await db.query("select public.quote_studio_reset_demo(2, '{\"quotes\":[\"replacement\"]}'::jsonb)");
  await asUser(db, demoAdmin);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.quotes, ['replacement']);
  await asUser(db, admin);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data, { quotes: ['real'] });
});

test('legacy viewer projection and read-only behavior remain unchanged', async (t) => {
  const db = await database();
  t.after(() => db.close());
  await asUser(db, admin);
  const data = {
    version: 1, quotes: [{ id: 'quote', approvals: [{ snapshot: { accounting: 'nested' } }] }],
    invoices: [{ id: 'invoice' }], bookkeeping: { entries: ['private'] },
    accountingEntries: ['private'], hrEvents: ['private'], futurePrivateField: 'private',
    settings: { companyName: 'Studio', items: [], roleAssignments: ['private'], futurePrivateSetting: 'private' }
  };
  await db.query('select public.quote_studio_save_workspace(0, $1::jsonb)', [JSON.stringify(data)]);
  await asUser(db, viewer);
  assert.equal((await db.query('select public.quote_studio_current_role() as role')).rows[0].role, 'viewer');
  assert.deepEqual((await db.query('select * from public.quote_studio_workspace')).rows, []);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data, {
    version: 1, quotes: data.quotes, invoices: data.invoices, settings: { companyName: 'Studio', items: [] }
  });
  await assert.rejects(db.query("select public.quote_studio_save_workspace(1, '{}'::jsonb)"), /Workspace access denied/);
  await assert.rejects(db.query('insert into public.quote_studio_members values ($1, $2, $3)', [viewer, 'demo', 'admin']), /permission denied/);
  await assert.rejects(db.query("select public.quote_studio_save_workspace_internal(1, '{}'::jsonb, true)"), /permission denied/);
  await db.exec('reset role; set role anon');
  await assert.rejects(db.query('select * from public.quote_studio_workspace'), /permission denied/);
  await assert.rejects(db.query("select public.quote_studio_save_workspace(0, '{}'::jsonb)"), /permission denied/);
  await assert.rejects(db.query("select public.quote_studio_reset_demo(0, '{}'::jsonb)"), /permission denied/);
});

test('unsupported roles and conflicting real/demo memberships fail closed', async (t) => {
  const db = await database();
  t.after(() => db.close());
  for (const role of ['designer', 'sales', 'accountant', 'viewer']) {
    await db.query("update public.quote_studio_members set role = $1 where user_id = $2", [role, demoAdmin]);
    await asUser(db, demoAdmin);
    assert.equal((await db.query('select public.quote_studio_current_role() as role')).rows[0].role, null);
    await assert.rejects(db.query('select * from public.quote_studio_read_workspace()'), /Workspace access denied/);
    await assert.rejects(db.query("select public.quote_studio_reset_demo(0, '{}'::jsonb)"), /Workspace access denied/);
    await db.exec('reset role');
  }
  for (const role of ['designer', 'sales', 'accountant']) {
    await db.query("update public.quote_studio_members set workspace = 'real', role = $1 where user_id = $2", [role, demoAdmin]);
    await asUser(db, demoAdmin);
    assert.equal((await db.query('select public.quote_studio_current_role() as role')).rows[0].role, null);
    await assert.rejects(db.query('select * from public.quote_studio_read_workspace()'), /Workspace access denied/);
    await db.exec('reset role');
  }
  await db.query("update public.quote_studio_members set workspace = 'demo', role = 'admin' where user_id = $1", [demoAdmin]);
  await db.query('insert into public.quote_studio_viewers values ($1)', [demoAdmin]);
  await asUser(db, demoAdmin);
  assert.equal((await db.query('select public.quote_studio_context() as context')).rows[0].context, null);
  await assert.rejects(db.query("select public.quote_studio_reset_demo(0, '{}'::jsonb)"), /Workspace access denied/);
});

test('upgrade retains legacy users, data and unrelated database objects', async (t) => {
  const db = await database();
  t.after(() => db.close());
  await db.query('insert into public.quote_studio_workspace values (true, 7, $1::jsonb)',
    [JSON.stringify({ workspaceResetId: 'legacy', quotes: ['preserved'] })]);
  await db.exec(`
    create table public.quote_studio_modules (data text);
    insert into public.quote_studio_modules values ('recoverable');
    create function public.quote_studio_read_module(text) returns text language sql as $$ select 'disconnected'::text $$;
    grant execute on function public.quote_studio_read_module(text) to authenticated;
  `);
  await db.exec(await readFile(sqlFile, 'utf8'));
  assert.equal((await db.query('select data from public.quote_studio_modules')).rows[0].data, 'recoverable');
  assert.notEqual((await db.query("select to_regprocedure('public.quote_studio_read_module(text)') as fn")).rows[0].fn, null);
  await asUser(db, admin);
  const workspace = (await db.query('select * from public.quote_studio_read_workspace()')).rows[0];
  assert.equal(Number(workspace.revision), 7);
  assert.deepEqual(workspace.data.quotes, ['preserved']);
  await asUser(db, viewer);
  assert.equal((await db.query('select public.quote_studio_current_role() as role')).rows[0].role, 'viewer');
  await db.exec('reset role');
  await db.query('delete from public.quote_studio_viewers where user_id = $1', [viewer]);
  await asUser(db, viewer);
  assert.equal((await db.query('select public.quote_studio_current_role() as role')).rows[0].role, null);
});

test('upgrading original schema retains existing real data, roles and viewer projection', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table public.quote_studio_admins (user_id uuid primary key references auth.users(id) on delete cascade);
    create table public.quote_studio_viewers (user_id uuid primary key references auth.users(id) on delete cascade);
    create table public.quote_studio_workspace (
      id boolean primary key default true check (id), revision bigint not null check (revision > 0),
      data jsonb not null check (jsonb_typeof(data) = 'object')
    );
    create function public.quote_studio_is_admin() returns boolean language sql stable as $$ select false $$;
    create function public.quote_studio_current_role() returns text language sql stable as $$ select null::text $$;
    create function public.quote_studio_read_workspace() returns table(revision bigint, data jsonb)
      language sql stable as $$ select null::bigint, null::jsonb where false $$;
    create function public.quote_studio_save_workspace(expected_revision bigint, workspace_data jsonb)
      returns bigint language sql as $$ select 0::bigint $$;
    create policy quote_studio_admin_read on public.quote_studio_workspace for select to authenticated using (false);
  `);
  await db.query('insert into auth.users values ($1), ($2)', [admin, viewer]);
  await db.query('insert into public.quote_studio_admins values ($1)', [admin]);
  await db.query('insert into public.quote_studio_viewers values ($1)', [viewer]);
  await db.exec(`insert into public.quote_studio_workspace values
    (true, 7, '{"quotes":["preserved"],"bookkeeping":{"secret":"private"}}'::jsonb)`);
  const script = await readFile(sqlFile, 'utf8');
  await db.exec(script);
  await db.exec(script);
  await asUser(db, viewer);
  assert.deepEqual((await db.query('select * from public.quote_studio_read_workspace()')).rows.map((row) => ({
    revision: Number(row.revision), data: row.data
  })), [{ revision: 7, data: { quotes: ['preserved'], settings: {} } }]);
  await asUser(db, admin);
  assert.equal((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.bookkeeping.secret, 'private');
});

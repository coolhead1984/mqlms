'use strict';

const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const { PGlite } = require('@electric-sql/pglite');

const admin = '11111111-1111-4111-8111-111111111111';
const outsider = '22222222-2222-4222-8222-222222222222';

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
  await db.exec(await readFile(path.join(__dirname, '..', 'web', 'workspace.sql'), 'utf8'));
  await db.query('insert into auth.users (id) values ($1), ($2)', [admin, outsider]);
  await db.query('insert into public.quote_studio_admins (user_id) values ($1)', [admin]);
  return db;
}

async function asUser(db, user) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
  await db.exec('set role authenticated');
}

test('only provisioned admins can read or write the workspace', async (t) => {
  const db = await database();
  t.after(() => db.close());
  await asUser(db, admin);
  const saved = await db.query('select public.quote_studio_save_workspace($1, $2::jsonb) as revision', [0, JSON.stringify({ quotes: ['private'] })]);
  assert.equal(Number(saved.rows[0].revision), 1);
  assert.equal((await db.query('select data from public.quote_studio_workspace')).rows.length, 1);
  await assert.rejects(db.exec("update public.quote_studio_workspace set data = '{}'"), /permission denied/);
  await assert.rejects(db.query('insert into public.quote_studio_admins values ($1)', [outsider]), /permission denied/);

  await asUser(db, outsider);
  assert.equal((await db.query('select data from public.quote_studio_workspace')).rows.length, 0);
  await assert.rejects(db.query('select public.quote_studio_save_workspace($1, $2::jsonb)', [1, '{}']), /Workspace access denied/);

  await db.exec('reset role');
  await db.query('delete from public.quote_studio_admins where user_id = $1', [admin]);
  await asUser(db, admin);
  assert.equal((await db.query('select data from public.quote_studio_workspace')).rows.length, 0);
  await assert.rejects(db.query('select public.quote_studio_save_workspace($1, $2::jsonb)', [1, '{}']), /Workspace access denied/);

  await db.exec('reset role; set role anon');
  await assert.rejects(db.exec('select data from public.quote_studio_workspace'), /permission denied/);
  await assert.rejects(db.exec("select public.quote_studio_save_workspace(1, '{}'::jsonb)"), /permission denied/);
});

test('saves reject invalid and stale revisions without overwriting data', async (t) => {
  const db = await database();
  t.after(() => db.close());
  await asUser(db, admin);
  const save = (revision, data) => db.query(
    'select public.quote_studio_save_workspace($1, $2::jsonb) as revision',
    [revision, JSON.stringify(data)]
  );
  await assert.rejects(save(0, []), /Invalid workspace/);
  await save(0, { quotes: ['first'] });
  await assert.rejects(save(0, { quotes: ['duplicate'] }), /Workspace changed/);
  const updated = await save(1, { quotes: ['updated'] });
  assert.equal(Number(updated.rows[0].revision), 2);
  await assert.rejects(save(1, { quotes: ['stale'] }), /Workspace changed/);
  assert.deepEqual((await db.query('select data from public.quote_studio_workspace')).rows[0].data, { quotes: ['updated'] });
});

test('viewer access exposes only permitted sales data and never allows writes', async (t) => {
  const db = await database();
  t.after(() => db.close());
  await db.query('insert into public.quote_studio_viewers (user_id) values ($1)', [outsider]);
  await asUser(db, admin);
  const data = {
    version: 1,
    quotes: [{ id: 'quote' }],
    invoices: [{ id: 'invoice' }],
    bookkeeping: { entries: [{ party: 'private salary' }] },
    accountingEntries: [{ id: 'accounting-secret' }],
    ledgerJournals: [{ id: 'journal-secret' }],
    hrEvents: [{ id: 'hr-secret' }],
    activityLog: [{ id: 'activity-secret' }],
    futurePrivateField: 'private',
    settings: { companyName: 'Studio', items: [], roleAssignments: [{ email: 'private@example.test' }], futurePrivateSetting: 'private' }
  };
  await db.query('select public.quote_studio_save_workspace($1, $2::jsonb)', [0, JSON.stringify(data)]);
  await asUser(db, outsider);
  assert.equal((await db.query('select public.quote_studio_current_role() as role')).rows[0].role, 'viewer');
  const rows = (await db.query('select * from public.quote_studio_read_workspace()')).rows;
  assert.deepEqual(rows[0].data, {
    version: 1,
    quotes: [{ id: 'quote' }],
    invoices: [{ id: 'invoice' }],
    settings: { companyName: 'Studio', items: [] }
  });
  assert.equal((await db.query('select * from public.quote_studio_workspace')).rows.length, 0);
  await assert.rejects(db.query('select public.quote_studio_save_workspace($1, $2::jsonb)', [1, JSON.stringify(data)]), /Workspace access denied/);
  await assert.rejects(db.query('insert into public.quote_studio_viewers values ($1)', [admin]), /permission denied/);
  await db.exec('reset role');
  await db.query('delete from public.quote_studio_viewers where user_id = $1', [outsider]);
  await asUser(db, outsider);
  await assert.rejects(db.query('select * from public.quote_studio_read_workspace()'), /Workspace access denied/);
});

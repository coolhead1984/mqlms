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
    create role service_role;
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

test('site photo categories are real-admin-only, retain identities and reject stale edits', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const list = () => db.query('select * from public.quote_studio_site_photo_categories_list()');
  const save = (id, name, active, revision) => db.query(
    'select public.quote_studio_site_photo_category_save($1, $2, $3, $4)', [id, name, active, revision]
  );
  await asUser(db, admin);
  assert.deepEqual((await list()).rows, []);
  await save(null, '  Master bedroom  ', true, null);
  const original = (await list()).rows[0];
  assert.equal(original.name, 'Master bedroom');
  assert.equal(original.active, true);
  await assert.rejects(save(null, 'master bedroom', true, null), /already exists/);
  await assert.rejects(save(null, '  ', true, null), /category name/);
  await assert.rejects(save(null, 'bad\nname', true, null), /category name/);
  await save(original.id, 'Main bedroom', false, original.revision);
  const changed = (await list()).rows[0];
  assert.equal(changed.id, original.id);
  assert.equal(changed.name, 'Main bedroom');
  assert.equal(changed.active, false);
  await assert.rejects(save(original.id, 'Stale edit', true, original.revision), /changed or no longer exists/);
  await assert.rejects(db.query('select * from public.quote_studio_site_photo_categories'), /permission denied/);
  await asUser(db, viewer);
  await assert.rejects(list(), /Only real-workspace Admins/);
  await assert.rejects(save(null, 'Unauthorized', true, null), /Only real-workspace Admins/);
  await asUser(db, demoAdmin);
  await assert.rejects(list(), /Only real-workspace Admins/);
  await assert.rejects(save(null, 'Demo', true, null), /Only real-workspace Admins/);
  const inactive = '77777777-7777-4777-8777-777777777777';
  await db.exec('reset role');
  await db.query('insert into auth.users values ($1)', [inactive]);
  await db.query("insert into public.quote_studio_members(user_id, workspace, role, active) values ($1, 'real', 'admin', false)", [inactive]);
  await asUser(db, inactive);
  await assert.rejects(list(), /Only real-workspace Admins/);
  await db.exec('reset role; set role anon');
  await assert.rejects(list(), /permission denied/);
  await db.exec('reset role');
  await db.exec(await readFile(sqlFile, 'utf8'));
  await asUser(db, admin);
  assert.equal((await list()).rows[0].name, 'Main bedroom');
});

test('Project Files identity excludes demo, inactive and other roles and keeps configuration private', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const designer = '55555555-5555-4555-8555-555555555555';
  const auditor = '66666666-6666-4666-8666-666666666666';
  await db.query('insert into auth.users values ($1), ($2)', [designer, auditor]);
  await db.query("insert into public.quote_studio_members values ($1, 'real', 'designer'), ($2, 'real', 'auditor')", [designer, auditor]);
  const identity = async (user) => {
    await asUser(db, user);
    return (await db.query('select * from public.quote_studio_project_files_identity()')).rows;
  };
  assert.deepEqual(await identity(admin), [{ user_id: admin, role: 'admin' }]);
  await assert.rejects(db.query('select * from public.quote_studio_project_files_config'), /permission denied/);
  assert.deepEqual(await identity(designer), [{ user_id: designer, role: 'designer' }]);
  assert.deepEqual(await identity(auditor), [{ user_id: auditor, role: 'auditor' }]);
  assert.deepEqual(await identity(viewer), []);
  assert.deepEqual(await identity(demoAdmin), []);
  await db.exec('reset role');
  await db.query("insert into public.quote_studio_users values ($1, 'ravi.design'), ($2, 'asha.audit')", [designer, auditor]);
  await db.exec('set role service_role');
  assert.deepEqual((await db.query('select * from public.quote_studio_project_files_members()')).rows,
    [{ user_id: auditor, label: 'asha.audit', role: 'auditor' }, { user_id: designer, label: 'ravi.design', role: 'designer' }]);
  await asUser(db, designer);
  await assert.rejects(db.query('select * from public.quote_studio_project_files_members()'), /permission denied/);
  await db.exec('reset role');
  await db.query('update public.quote_studio_members set active = false where user_id = $1', [designer]);
  assert.deepEqual(await identity(designer), []);
  await db.exec('reset role; set role service_role');
  assert.deepEqual((await db.query('select * from public.quote_studio_project_files_members()')).rows,
    [{ user_id: auditor, label: 'asha.audit', role: 'auditor' }]);
  await db.exec('reset role; set role anon');
  await assert.rejects(db.query('select * from public.quote_studio_project_files_identity()'), /permission denied/);
});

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

test('second signature is available to invoice readers and writable only through settings access', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const designer = '55555555-5555-4555-8555-555555555555';
  await db.query('insert into auth.users values ($1)', [designer]);
  await db.query("insert into public.quote_studio_members(user_id,workspace,role) values ($1,'real','designer')", [designer]);
  await asUser(db, admin);
  const settings = { authorizedSignatureImage2: 'data:image/png;base64,b25l', authorizedSignatureUpdatedAt2: '2026-01-01' };
  await db.query('select public.quote_studio_save_workspace(0,$1::jsonb)', [JSON.stringify({ version: 1, quotes: [], invoices: [], settings })]);
  await db.query(`select public.quote_studio_configure_role('designer','Designer','{"invoices":"view"}')`);
  await asUser(db, designer);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.settings, settings);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)', [JSON.stringify({ settings })]), /read-only/);
  await asUser(db, viewer);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.settings, settings);
  await asUser(db, admin);
  await db.query(`select public.quote_studio_configure_role('designer','Designer','{"invoices":"view","settings":"edit"}')`);
  await asUser(db, designer);
  const next = { authorizedSignatureImage2: 'data:image/png;base64,dHdv', authorizedSignatureUpdatedAt2: '2026-01-02' };
  const access = require('../web/access.js');
  const patch = access.writeData({ settings: next }, { invoices: 'view', settings: 'edit' });
  assert.deepEqual(patch.settings, next);
  await db.query('select public.quote_studio_save_workspace(1,$1::jsonb)', [JSON.stringify(patch)]);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.settings, next);
});

test('terms images and invoice teams follow document read and settings write permissions', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const designer = '55555555-5555-4555-8555-555555555555';
  await db.query('insert into auth.users values ($1)', [designer]);
  await db.query("insert into public.quote_studio_members(user_id,workspace,role) values ($1,'real','designer')", [designer]);
  const settings = {
    termsImage: 'data:image/png;base64,b25l', termsImageUpdatedAt: '2026-01-01',
    invoiceTeam: { revision: 'team', ancestors: [], employees: [{ id: 'e', name: 'Sample', phone: '1234567890' }], roles: [] },
    invoiceProcess: { revision: 'process', ancestors: [], title: 'Project Crew Process',
      milestones: [{ id: 'p1', code: 'P1', description: 'Finish', basisPoints: 10000 }] }
  };
  await asUser(db, admin);
  await db.query('select public.quote_studio_save_workspace(0,$1::jsonb)', [JSON.stringify({ version: 1, quotes: [], invoices: [], settings })]);
  await db.query(`select public.quote_studio_configure_role('designer','Designer','{"quotes":"view"}')`);
  await asUser(db, designer);
  const quoteSettings = (await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.settings;
  assert.equal(quoteSettings.termsImage, settings.termsImage);
  assert.equal(quoteSettings.invoiceTeam, undefined);
  assert.equal(quoteSettings.invoiceProcess, undefined);
  await asUser(db, admin);
  await db.query(`select public.quote_studio_configure_role('designer','Designer','{"invoices":"view"}')`);
  await asUser(db, designer);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.settings, settings);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)', [JSON.stringify({ settings })]), /read-only/);
  await asUser(db, admin);
  await db.query(`select public.quote_studio_configure_role('designer','Designer','{"invoices":"view","settings":"edit"}')`);
  await asUser(db, designer);
  const access = require('../web/access.js');
  const patch = access.writeData({ settings }, { invoices: 'view', settings: 'edit' });
  assert.deepEqual(patch.settings, settings);
  await db.query('select public.quote_studio_save_workspace(1,$1::jsonb)', [JSON.stringify(patch)]);
});

test('unsupported roles and conflicting real/demo memberships fail closed', async (t) => {
  const db = await database();
  t.after(() => db.close());
  for (const role of ['accountant', 'unknown_role']) {
    await db.query("update public.quote_studio_members set role = $1 where user_id = $2", [role, demoAdmin]);
    await asUser(db, demoAdmin);
    assert.equal((await db.query('select public.quote_studio_current_role() as role')).rows[0].role, null);
    await assert.rejects(db.query('select * from public.quote_studio_read_workspace()'), /Workspace access denied/);
    await assert.rejects(db.query("select public.quote_studio_reset_demo(0, '{}'::jsonb)"), /Workspace access denied/);
    await db.exec('reset role');
  }
  for (const role of ['accountant', 'unknown_role']) {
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

test('Design and Sales reads and writes are scoped on the server without erasing other modules', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const design = '55555555-5555-4555-8555-555555555555';
  const sales = '66666666-6666-4666-8666-666666666666';
  const otherSales = '66666666-6666-4666-8666-777777777777';
  await db.query('insert into auth.users values ($1),($2),($3)',[design,sales,otherSales]);
  await db.query("insert into public.quote_studio_members(user_id,workspace,role) values ($1,'real','designer'),($2,'real','sales'),($3,'real','sales')",[design,sales,otherSales]);
  const original = {version:1,quotes:[{id:'q'}],invoices:[{id:'i'}],leads:[{id:'l'},{id:'other',ownerUserId:otherSales,status:'converted'}],projects:[{id:'p'}],
    customers:[{id:'c',name:'Customer'}],bookkeeping:{private:'balances'},ledgerJournals:[{private:'journal'}],
    settings:{companyName:'Studio',items:[],roleAssignments:[{private:'roles'}],expenseCategories:[{private:'category'}]}};
  await asUser(db,admin);
  await db.query('select public.quote_studio_save_workspace(0,$1::jsonb)',[JSON.stringify(original)]);
  await db.query(`select public.quote_studio_configure_role('sales','Sales','{"leads":"edit","invoices":"edit"}')`);
  await asUser(db,design);
  const projected = (await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data;
  assert.deepEqual(projected.quotes,original.quotes);
  assert.deepEqual(projected.invoices,original.invoices);
  for (const key of ['leads','projects','bookkeeping','ledgerJournals']) assert.equal(projected[key],undefined);
  assert.equal(projected.settings.roleAssignments,undefined);
  assert.equal(projected.settings.expenseCategories,undefined);
  await assert.rejects(db.query("select public.quote_studio_save_workspace(1,'{\"leads\":[]}'::jsonb)"),/cannot change/);
  await db.query("select public.quote_studio_save_workspace(1,'{\"quotes\":[{\"id\":\"new-quote\"}]}'::jsonb)");
  await asUser(db,sales);
  const leadData = (await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data;
  assert.deepEqual(leadData.leads,[]);
  assert.equal(leadData.salesLeadScope,true);
  assert.equal(leadData.salesFollowUpDates,true);
  for (const key of ['quotes','invoices','customers','bookkeeping','projects']) assert.equal(leadData[key],undefined);
  await assert.rejects(db.query("select public.quote_studio_save_workspace(2,'{\"invoices\":[]}'::jsonb)"),/cannot change/);
  await assert.rejects(db.query("select public.quote_studio_save_workspace(2,'{\"settings\":{\"roleAssignments\":[]}}'::jsonb)"),/cannot change/);
  await assert.rejects(db.query(`select public.quote_studio_save_workspace(2,'{"leads":[{"id":"other"}]}'::jsonb)`),/only change their own/);
  await assert.rejects(db.query(`select public.quote_studio_save_workspace(2,'{"deletedLeadIds":["other"]}'::jsonb)`),/only add leads/);
  const location = 'https://www.google.com/maps/search/?api=1&query=12.971599,77.594566';
  const valid = {id:'new-lead',name:'Test lead',phone:'1234567890',ownerUserId:otherSales,status:'contacted',
    googleLocation:location,buildingImage:'data:image/jpeg;base64,AAAA',notes:' Corner plot ',followUpDate:'2026-03-01'};
  for (const invalid of [{googleLocation:''},{buildingImage:''},{status:'converted'},{status:'unknown'},
    {followUpDate:'2026-02-31'},{followUpDate:'0001-01-01'},{followUpDate:null}]) {
    await assert.rejects(db.query('select public.quote_studio_save_workspace(2,$1::jsonb)',[JSON.stringify({leads:[{...valid,...invalid}]})]),/Invalid Sales lead/);
  }
  await db.query('select public.quote_studio_save_workspace(2,$1::jsonb)',[JSON.stringify({leads:[valid]})]);
  assert.equal((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.leads[0].followUpDate,'2026-03-01');
  await db.query('select public.quote_studio_save_workspace(3,$1::jsonb)',[JSON.stringify({leads:[{...valid,status:'lost',name:'Renamed',followUpDate:'2026-04-01'}]})]);
  assert.equal((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.leads[0].followUpDate,'2026-04-01');
  await db.query('select public.quote_studio_save_workspace(4,$1::jsonb)',[JSON.stringify({leads:[{id:'new-lead',status:'qualified'}]})]);
  assert.equal((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.leads[0].followUpDate,'2026-04-01');
  await assert.rejects(db.query('select public.quote_studio_save_workspace(5,$1::jsonb)',[JSON.stringify({leads:[{...valid,status:'qualified',followUpDate:'2026-02-29'}]})]),/Invalid Sales lead follow-up date/);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(5,$1::jsonb)',[JSON.stringify({leads:[{...valid,status:'converted'}]})]),/Invalid Sales lead status/);
  await db.query('select public.quote_studio_save_workspace(5,$1::jsonb)',[JSON.stringify({leads:[{id:'new-lead',status:'qualified',followUpDate:''}]})]);
  await assert.rejects(db.query("select public.quote_studio_save_workspace(2,'{\"leads\":[]}'::jsonb)"),/Workspace changed/);
  await assert.rejects(db.query('select * from public.quote_studio_list_users()'),/Admin access required/);
  await assert.rejects(db.query("select public.quote_studio_configure_role('sales','Sales','{}')"),/Admin access required/);
  await assert.rejects(db.query('select * from public.quote_studio_roles'),/permission denied/);
  const own = (await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.leads;
  assert.deepEqual(own.map(lead=>lead.id),['new-lead']);
  assert.equal(own[0].ownerUserId,sales);
  assert.equal(own[0].status,'qualified');
  assert.equal(own[0].name,'Test lead');
  assert.equal(own[0].buildingImage,'data:image/jpeg;base64,AAAA');
  assert.equal(own[0].googleLocation,location);
  assert.equal(own[0].notes,'Corner plot');
  assert.equal(own[0].followUpDate,'');
  await asUser(db,otherSales);
  const other = (await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data;
  assert.deepEqual(other.leads,original.leads.slice(1));
  await assert.rejects(db.query(`select public.quote_studio_save_workspace(6,'{"leads":[{"id":"other","status":"lost"}]}'::jsonb)`),/Converted leads cannot be changed/);
  await assert.rejects(db.query(`select public.quote_studio_save_workspace(6,'{"leads":[{"id":"other","status":"converted","followUpDate":"2026-04-01"}]}'::jsonb)`),/Converted leads cannot be changed/);
  await db.query(`select public.quote_studio_save_workspace(6,'{"leads":[]}'::jsonb)`);
  await asUser(db,admin);
  const final = (await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data;
  assert.deepEqual(final.quotes,[{id:'new-quote'}]);
  assert.deepEqual(final.leads,[...original.leads,...own]);
  for (const key of ['invoices','customers','projects','bookkeeping','ledgerJournals','settings']) assert.deepEqual(final[key],original[key]);
});

test('custom roles, user activation and workspace boundaries are enforced independently of browser state', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const target = '77777777-7777-4777-8777-777777777777';
  await db.query('insert into auth.users values ($1)',[target]);
  await asUser(db,admin);
  await db.query("select public.quote_studio_save_workspace(0,'{\"quotes\":[{\"id\":\"q\"}],\"leads\":[{\"id\":\"l\"}]}'::jsonb)");
  await db.query("select public.quote_studio_configure_role('reviewer','Quote reviewer','{\"quotes\":\"view\"}')");
  await assert.rejects(db.query("select public.quote_studio_configure_role('admin','Limited','{}')"),/full access/);
  await assert.rejects(db.query("select public.quote_studio_configure_role('finance','Finance','{\"bookkeeping\":\"edit\"}')"),/requires invoice access/);
  await assert.rejects(db.query("select public.quote_studio_configure_role('broken','Broken','{\"quotes\":null}')"),/Invalid modules/);
  await assert.rejects(db.query("select public.quote_studio_configure_user($1,$2,'reviewuser','reviewer',true)",[admin,target]),/permission denied/);
  await db.exec('reset role');
  await db.query("select public.quote_studio_configure_user($1,$2,'reviewuser','reviewer',true)",[admin,target]);
  await assert.rejects(db.query("select public.quote_studio_configure_user($1,$1,'myadmin','sales',true)",[admin]),/cannot disable or demote/);
  await assert.rejects(db.query("select public.quote_studio_validate_user($1,$2,'reviewuser','designer',true)",[demoAdmin,target]),/another workspace/);
  await asUser(db,target);
  assert.deepEqual((await db.query('select public.quote_studio_role_modules() as modules')).rows[0].modules,{quotes:'view'});
  assert.equal((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.leads,undefined);
  await assert.rejects(db.query("select public.quote_studio_save_workspace(1,'{\"quotes\":[]}'::jsonb)"),/read-only/);
  await assert.rejects(db.query("select public.quote_studio_save_workspace(1,'{}'::jsonb)"),/read-only/);
  await asUser(db,admin);
  await db.query("select public.quote_studio_configure_role('reviewer','Lead reviewer','{\"leads\":\"view\"}')");
  await asUser(db,target);
  const changed = (await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data;
  assert.equal(changed.quotes,undefined);
  assert.deepEqual(changed.leads,[{id:'l'}]);
  await db.exec('reset role');
  await db.query("select public.quote_studio_configure_user($1,$2,'reviewuser','reviewer',false)",[admin,target]);
  await asUser(db,target);
  assert.equal((await db.query('select public.quote_studio_current_role() as role')).rows[0].role,null);
  await assert.rejects(db.query('select * from public.quote_studio_read_workspace()'),/access denied/);
});

test('restricted document writes enforce protected tombstones and valid identifiers/counters',async (t) => {
  const db = await database();
  t.after(()=>db.close());
  const design = '88888888-8888-4888-8888-888888888888';
  await db.query('insert into auth.users values ($1)',[design]);
  await db.query("insert into public.quote_studio_members(user_id,workspace,role) values ($1,'real','designer')",[design]);
  await asUser(db,admin);
  await db.query("select public.quote_studio_save_workspace(0,$1::jsonb)",[JSON.stringify({
    quotes:[{id:'q',approvals:[{id:'approval'}]}],invoices:[{id:'i'}],customers:[{id:'c'}],projects:[{id:'p',sourceInvoiceId:'i'}],nextSequence:5
  })]);
  await asUser(db,design);
  await assert.rejects(db.query("select public.quote_studio_save_workspace(1,'{\"deletedInvoiceIds\":[\"i\"]}'::jsonb)"),/linked project/);
  await assert.rejects(db.query("select public.quote_studio_save_workspace(1,'{\"deletedQuoteIds\":[\"q\"]}'::jsonb)"),/Approved quotation/);
  await assert.rejects(db.query("select public.quote_studio_save_workspace(1,'{\"quotes\":[{\"id\":\"\"}]}'::jsonb)"),/valid IDs/);
  await assert.rejects(db.query("select public.quote_studio_save_workspace(1,'{\"nextSequence\":0}'::jsonb)"),/document sequence/);
  await db.query("select public.quote_studio_save_workspace(1,'{\"nextSequence\":2}'::jsonb)");
  assert.equal((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.nextSequence,5);
  await asUser(db,admin);
  await db.query("select public.quote_studio_configure_role('customer-editor','Customer editor','{\"customers\":\"edit\"}')");
  await db.exec('reset role');
  await db.query("update public.quote_studio_members set role='customer-editor' where user_id=$1",[design]);
  await asUser(db,design);
  await assert.rejects(db.query("select public.quote_studio_save_workspace(2,'{\"deletedCustomerIds\":[\"c\"]}'::jsonb)"),/Only Admin can delete customers/);
});

test('bookkeeping editors append entries but cannot reset or rewrite financial history',async (t) => {
  const db = await database();
  t.after(()=>db.close());
  const editor = '99999999-9999-4999-8999-999999999999';
  await db.query('insert into auth.users values ($1)',[editor]);
  await asUser(db,admin);
  await db.query("select public.quote_studio_configure_role('finance','Finance','{\"bookkeeping\":\"edit\",\"invoices\":\"view\"}')");
  await db.exec('reset role');
  await db.query("insert into public.quote_studio_members(user_id,workspace,role) values ($1,'real','finance')",[editor]);
  const book = {version:1,openingDate:'2026-01-01',currency:'INR',
    accounts:['bank1','bank2','cash'].map((id)=>({id,name:id,openingCents:0})),
    entries:[{id:'expense',type:'office-expense',date:'2026-01-02',createdAt:'2026-01-02T12:00:00.000Z',
      accountId:'cash',toAccountId:'',billId:'',invoiceId:'',paymentId:'',targetId:'',party:'Office',description:'Rent',amountCents:100}]};
  await asUser(db,admin);
  await db.query("select public.quote_studio_save_workspace(0,$1::jsonb)",[JSON.stringify({bookkeeping:book,invoices:[]})]);
  await asUser(db,editor);
  for (const changed of [{},null,{...book,entries:[]},{...book,currency:'USD'},
    {...book,accounts:[...book.accounts,{id:'bank3',name:'New bank',openingCents:100,openingDate:'2026-02-01'}]},
    {...book,accounts:book.accounts.map((account) => account.id === 'bank1' ? {...account,name:'Renamed',openingCents:100} : account)},
    {...book,entries:[{...book.entries[0],amountCents:1}]}]) {
    await assert.rejects(db.query("select public.quote_studio_save_workspace(1,$1::jsonb)",[JSON.stringify({bookkeeping:changed})]),/Only Admin can reset/);
  }
  const next = {...book,entries:[...book.entries,{...book.entries[0],id:'next-expense'}]};
  await db.query("select public.quote_studio_save_workspace(1,$1::jsonb)",[JSON.stringify({bookkeeping:next})]);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.bookkeeping,next);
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
    create role service_role;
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

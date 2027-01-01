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

test('business restore is atomic, Admin-only and scoped, retaining accounts, messages and surviving portal records', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const arrays = ['quotes','invoices','customers','leads','projects','accountingEntries','ledgerAccounts','ledgerJournals',
    'ledgerVendors','hrEvents','activityLog','deletedQuoteIds','approvedQuoteDeletions','deletedInvoiceIds','deletedCustomerIds',
    'deletedLeadIds','deletedProjectIds','deletedAccountingEntryIds','deletedActivityIds','deletedCatalogItemIds'];
  const backup = {version:1,sampleData:false,ledgerEnabled:false,nextSequence:1,nextInvoiceSequence:1,bookkeeping:null,
    inventory:{items:[],movements:[]},settings:{packages:[],items:[],companyName:'Earlier business'},
    ...Object.fromEntries(arrays.map((key) => [key,[]]))};
  backup.projects=[{id:'kept',name:'Restored project'}];
  backup.quotes=[{id:'approved',approvals:[{id:'earlier-approval'}]}];
  const current = {...backup,workspaceResetId:'old',bookkeepingResetId:'old',quotes:[{id:'approved',approvals:[{id:'newer-approval'}]}],
    projects:[...backup.projects,{id:'removed',name:'Newer project'}],
    settings:{...backup.settings,companyName:'Current business',roleAssignments:[{email:'preserved@example.test',role:'admin'}],
      googleDriveClientId:'preserved-client'}};
  await db.query('insert into public.quote_studio_workspace(id,revision,data) values(true,4,$1)',[JSON.stringify(current)]);
  await db.exec("insert into public.quote_studio_portal_projects(project_id,revision) values('kept',1),('removed',1)");
  await db.query("insert into public.quote_studio_portal_updates(project_id,author_id,message) values('kept',$1,'Keep this separate history')",[admin]);
  await db.exec("insert into public.quote_studio_whatsapp_messages(direction,contact,kind,body,status) values('in','12025550123','text','Retain message','received')");
  const usersBefore = (await db.query('select id from auth.users order by id')).rows;
  const messagesBefore = (await db.query('select * from public.quote_studio_whatsapp_messages')).rows;
  const restore = (revision,data=backup,actor=admin,workspace='real') => db.query(
    'select public.quote_studio_restore_workspace($1,$2::jsonb,$3,$4) revision',[revision,JSON.stringify(data),actor,workspace]);
  await asUser(db,viewer);
  await assert.rejects(restore(4),/Verified Admin/);
  await asUser(db,admin);
  await assert.rejects(restore(4,backup,viewer),/Verified Admin/);
  await assert.rejects(restore(4,backup,admin,'demo'),/Verified Admin/);
  await assert.rejects(restore(3),/changed/);
  await assert.rejects(restore(4,{...backup,invoices:undefined}),/missing a business collection/);
  await assert.rejects(restore(4,{...backup,version:2}),/compatible business backup/);
  await assert.rejects(restore(4,{...backup,inventory:{}}),/compatible business backup/);
  await assert.rejects(restore(4,{...backup,users:[]}),/unsupported workspace fields/);
  assert.equal((await restore(4)).rows[0].revision,5);
  const restored = (await db.query('select data from public.quote_studio_workspace')).rows[0].data;
  assert.match(restored.workspaceResetId,/^restore-/);
  assert.equal(restored.bookkeepingResetId,restored.workspaceResetId);
  assert.deepEqual(restored.quotes,backup.quotes);
  assert.equal(restored.settings.companyName,'Earlier business');
  assert.deepEqual(restored.settings.roleAssignments,current.settings.roleAssignments);
  assert.equal(restored.settings.googleDriveClientId,'preserved-client');
  await assert.rejects(restore(4),/changed/);
  await db.exec('reset role');
  assert.deepEqual((await db.query('select id from auth.users order by id')).rows,usersBefore);
  assert.deepEqual((await db.query('select * from public.quote_studio_whatsapp_messages')).rows,messagesBefore);
  assert.deepEqual((await db.query('select project_id from public.quote_studio_portal_projects')).rows,[{project_id:'kept'}]);
  assert.equal((await db.query('select message from public.quote_studio_portal_updates')).rows[0].message,'Keep this separate history');
  await db.query('insert into public.quote_studio_demo_workspace(id,revision,data) values(true,2,$1)',[JSON.stringify(current)]);
  await asUser(db,demoAdmin);
  assert.equal((await restore(2,backup,demoAdmin,'demo')).rows[0].revision,3);
  await db.exec('reset role');
  assert.equal((await db.query('select revision from public.quote_studio_workspace')).rows[0].revision,5);
});

test('ledger deletion protects system accounts and requires Admin, same-type migration and durable history', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const staff = '44444444-4444-4444-8444-444444444444';
  await db.query('insert into auth.users values ($1)',[staff]);
  await db.query("insert into public.quote_studio_members values ($1,'real','designer',true)",[staff]);
  const categories = [
    {id:'general-expense',name:'General expense',type:'expense',active:true,updatedAt:''},
    {id:'custom',name:'Rent',type:'expense',active:true,updatedAt:''},
    {id:'other-income',name:'Other income',type:'income',active:true,updatedAt:''}
  ];
  const old = {workspaceResetId:'',bookkeepingResetId:'',quotes:[],invoices:[],projects:[],
    settings:{expenseCategories:categories,deletedLedgerAccountIds:[]},
    bookkeeping:{version:1,accounts:[],entries:[
      {id:'one',type:'expense',amountCents:100,ledgerAccountId:'custom',ledgerAccountName:'Rent'},
      {id:'two',type:'income',amountCents:200,ledgerAccountId:'other-income',ledgerAccountName:'Other income'}
    ]}};
  await db.query('insert into public.quote_studio_workspace(id,revision,data) values(true,1,$1)',[JSON.stringify(old)]);
  await asUser(db,admin);
  await db.query(`select public.quote_studio_configure_role('designer','Designer','{"settings":"edit"}')`);
  const save = (data) => db.query('select public.quote_studio_save_workspace(1,$1::jsonb)',[JSON.stringify(data)]);
  const systemRemoved = structuredClone(old);
  systemRemoved.settings.expenseCategories = categories.filter((entry)=>entry.id!=='general-expense');
  await assert.rejects(save(systemRemoved),/System-generated ledger accounts cannot be deleted/);
  const migrated = structuredClone(old);
  migrated.settings.expenseCategories = categories.filter((entry)=>entry.id!=='custom');
  migrated.settings.deletedLedgerAccountIds = ['custom'];
  migrated.bookkeepingResetId = 'book-reset-new';
  migrated.bookkeeping.entries[0] = {...migrated.bookkeeping.entries[0],ledgerAccountId:'general-expense',ledgerAccountName:'General expense'};
  const wrongType = structuredClone(migrated);
  wrongType.bookkeeping.entries[0] = {...wrongType.bookkeeping.entries[0],ledgerAccountId:'other-income',ledgerAccountName:'Other income'};
  await assert.rejects(save(wrongType),/same type/);
  const damaged = structuredClone(migrated);
  damaged.bookkeeping.entries[0].amountCents++;
  await assert.rejects(save(damaged),/same type/);
  const unrelated = structuredClone(migrated);
  unrelated.bookkeeping.entries[1].amountCents++;
  await assert.rejects(save(unrelated),/unrelated bookkeeping history/);
  await asUser(db,staff);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)',[JSON.stringify({settings:migrated.settings})]),/Only Admin/);
  await asUser(db,admin);
  assert.equal((await save(migrated)).rows[0].quote_studio_save_workspace,2);
  const stale = structuredClone(migrated);
  delete stale.settings.deletedLedgerAccountIds;
  await assert.rejects(db.query('select public.quote_studio_save_workspace(2,$1::jsonb)',[JSON.stringify(stale)]),/deletion history/);
  const resurrected = structuredClone(migrated);
  resurrected.bookkeeping.entries.push(old.bookkeeping.entries[0]);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(2,$1::jsonb)',[JSON.stringify(resurrected)]),/deleted ledger account/);
  const restoredCategory = structuredClone(migrated);
  restoredCategory.settings.expenseCategories.push(categories[1]);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(2,$1::jsonb)',[JSON.stringify(restoredCategory)]),/deleted ledger account/);
  await db.exec('reset role');
  const beforeBooks = structuredClone(old);
  delete beforeBooks.bookkeeping;
  await db.query('update public.quote_studio_workspace set revision=1,data=$1::jsonb where id',[JSON.stringify(beforeBooks)]);
  await asUser(db,admin);
  const unused = {...beforeBooks,bookkeeping:null,bookkeepingResetId:'book-reset-empty',
    settings:{...beforeBooks.settings,expenseCategories:categories.filter((entry)=>entry.id!=='custom'),deletedLedgerAccountIds:['custom']}};
  assert.equal((await save(unused)).rows[0].quote_studio_save_workspace,2);
});

test('opening bookkeeping balances and their reversals require Admin', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const staff = '44444444-4444-4444-8444-444444444444';
  await db.query('insert into auth.users values ($1)', [staff]);
  await db.query("insert into public.quote_studio_members values ($1,'real','designer',true)", [staff]);
  const base = {quotes:[], invoices:[], projects:[], settings:{}, ledgerJournals:[],
    bookkeeping:{version:1,openingDate:'2025-01-01',currency:'INR',accounts:[],entries:[]}};
  await db.query('insert into public.quote_studio_workspace(id,revision,data) values(true,1,$1)', [JSON.stringify(base)]);
  await asUser(db,admin);
  await db.query(`select public.quote_studio_configure_role('designer','Designer','{"bookkeeping":"edit","invoices":"view"}')`);
  const opening = {id:'opening',type:'opening-stock',amountCents:1000};
  const journal = {id:'ledger-opening-test',date:'2025-01-01',lines:[]};
  const changed = {...base,ledgerJournals:[journal],bookkeeping:{...base.bookkeeping,entries:[opening]}};
  await asUser(db,staff);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)', [JSON.stringify({bookkeeping:changed.bookkeeping})]),
    /Only Admin can record or reverse opening balances/);
  await asUser(db,admin);
  assert.equal((await db.query('select public.quote_studio_save_workspace(1,$1::jsonb)', [JSON.stringify(changed)])).rows[0].quote_studio_save_workspace, 2);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(2,$1::jsonb)', [JSON.stringify(base)]),
    /Opening balance history cannot be removed/);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(2,$1::jsonb)', [JSON.stringify({...changed,ledgerJournals:[]})]),
    /Financial opening journal history cannot be removed/);
  await asUser(db,staff);
  const reversal = {...changed.bookkeeping,entries:[opening,{id:'reverse',type:'void',targetId:'opening'}]};
  await assert.rejects(db.query('select public.quote_studio_save_workspace(2,$1::jsonb)', [JSON.stringify({bookkeeping:reversal})]),
    /Only Admin can record or reverse opening balances/);
});

test('user deletion is workspace-scoped, protects the actor, revokes access and retains business history', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const target = '44444444-4444-4444-8444-444444444444';
  await db.query('insert into auth.users values ($1)',[target]);
  await db.query("insert into public.quote_studio_members values ($1,'real','designer',true)",[target]);
  await db.query("insert into public.quote_studio_users values ($1,'design.one')",[target]);
  const history = {projects:[{id:'p1'}],leads:[{id:'retained-lead',createdByUserId:target}]};
  await db.query('insert into public.quote_studio_workspace(id,revision,data) values (true,1,$1::jsonb)',[JSON.stringify(history)]);
  await db.exec("insert into public.quote_studio_portal_projects(project_id,revision) values ('p1',1)");
  await db.query("insert into public.quote_studio_portal_assignments values ('p1',$1)",[target]);
  await db.query("insert into public.quote_studio_portal_updates(project_id,author_id,message) values ('p1',$1,'Work completed')",[target]);
  const prepare = (actor, user) => db.query('select public.quote_studio_prepare_user_deletion($1,$2)',[actor,user]);
  await asUser(db,admin);
  await assert.rejects(prepare(admin,target),/permission denied/);
  await db.exec('reset role; set role service_role');
  await assert.rejects(prepare(viewer,target),/Admin access required/);
  await assert.rejects(prepare(admin,admin),/cannot delete your own/);
  await assert.rejects(prepare(admin,demoAdmin),/not in this workspace/);
  await assert.rejects(prepare(demoAdmin,target),/not in this workspace/);
  await assert.rejects(prepare(admin,'99999999-9999-4999-8999-999999999999'),/not in this workspace/);
  await prepare(admin,target);
  await prepare(admin,target);
  await db.exec('reset role');
  assert.equal((await db.query('select active from public.quote_studio_members where user_id=$1',[target])).rows[0].active,false);
  assert.equal((await db.query('select username from public.quote_studio_users where user_id=$1',[target])).rows[0].username,'design.one');
  await asUser(db,target);
  await assert.rejects(db.query('select * from public.quote_studio_read_workspace()'),/access denied/);
  await db.exec('reset role');
  await db.query('delete from auth.users where id=$1',[target]);
  assert.equal((await db.query('select * from public.quote_studio_members where user_id=$1',[target])).rows.length,0);
  assert.equal((await db.query('select * from public.quote_studio_users where user_id=$1',[target])).rows.length,0);
  assert.equal((await db.query('select * from public.quote_studio_portal_assignments')).rows.length,0);
  assert.equal((await db.query('select author_id from public.quote_studio_portal_updates')).rows[0].author_id,null);
  assert.deepEqual((await db.query('select data from public.quote_studio_workspace')).rows[0].data,history);
  await prepare(admin,viewer);
  assert.equal((await db.query('select * from public.quote_studio_viewers where user_id=$1',[viewer])).rows.length,0);
  assert.equal((await db.query('select active from public.quote_studio_members where user_id=$1',[viewer])).rows[0].active,false);
});

test('project file audits are private and use revision-checked shared saves', async (t) => {
  const db = await database();
  t.after(() => db.close());
  await asUser(db, admin);
  await assert.rejects(db.query('select * from public.quote_studio_project_files_audits'), /permission denied/);
  await assert.rejects(db.query("select * from public.quote_studio_project_files_audit_save('root','file','Reviewed','',0,$1)", [admin]), /permission denied/);
  await db.exec('reset role; set role service_role');
  const save = async (status, notes, revision) => (await db.query(
    'select status,notes,revision from public.quote_studio_project_files_audit_save($1,$2,$3,$4,$5,$6)',
    ['root','file',status,notes,revision,admin])).rows;
  assert.deepEqual(await save('Reviewed', 'Checked', 0), [{status:'Reviewed',notes:'Checked',revision:1}]);
  assert.deepEqual(await save('Needs attention', 'Stale', 0), []);
  assert.deepEqual(await save('Needs attention', 'Updated', 1), [{status:'Needs attention',notes:'Updated',revision:2}]);
  await assert.rejects(save('Unknown', '', 2), /Invalid audit record/);
});

test('workspace reset and deletion qualify portal cleanup deletes and remove all portal records', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const definition = (await db.query(
    "select pg_get_functiondef('public.quote_studio_portal_cleanup()'::regprocedure) as definition"
  )).rows[0].definition;
  const deletes = [...definition.matchAll(/delete\s+from\s+public\.quote_studio_portal_projects\b([^;]*);/gi)];
  assert.equal(deletes.length, 3);
  assert.ok(deletes.every((statement) => /\bwhere\b/i.test(statement[1])));

  await db.query("insert into public.quote_studio_workspace(id,revision,data) values (true,1,$1::jsonb)",
    [JSON.stringify({ workspaceResetId: '', projects: [{ id: 'p1' }, { id: 'p2' }] })]);
  await db.exec("insert into public.quote_studio_portal_projects(project_id,revision) values ('p1',1),('p2',1)");
  await db.query("update public.quote_studio_workspace set data = $1::jsonb where id",
    [JSON.stringify({ workspaceResetId: '', settings: { companyName: 'Updated studio' }, projects: [{ id: 'p1' }, { id: 'p2' }] })]);
  assert.equal((await db.query('select count(*)::int as count from public.quote_studio_portal_projects')).rows[0].count, 2);
  await db.query("update public.quote_studio_workspace set data = $1::jsonb where id",
    [JSON.stringify({ workspaceResetId: 'same-project-reset', projects: [{ id: 'p1' }, { id: 'p2' }] })]);
  assert.equal((await db.query('select count(*)::int as count from public.quote_studio_portal_projects')).rows[0].count, 0);
  await db.exec("insert into public.quote_studio_portal_projects(project_id,revision) values ('p1',1),('p2',1)");
  await db.query("update public.quote_studio_workspace set data = $1::jsonb where id",
    [JSON.stringify({ workspaceResetId: 'reset', projects: [] })]);
  assert.equal((await db.query('select count(*)::int as count from public.quote_studio_portal_projects')).rows[0].count, 0);

  await db.exec("insert into public.quote_studio_portal_projects(project_id,revision) values ('p3',1)");
  await db.exec('delete from public.quote_studio_workspace where id');
  assert.equal((await db.query('select count(*)::int as count from public.quote_studio_portal_projects')).rows[0].count, 0);
});

test('project portal assignments and customer tokens are isolated, revocable and removed with projects', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const engineer = '88888888-8888-4888-8888-888888888888';
  const otherEngineer = '99999999-9999-4999-8999-999999999999';
  const designer = '55555555-5555-4555-8555-555555555555';
  const inactive = '66666666-6666-4666-8666-666666666666';
  await db.query('insert into auth.users values ($1), ($2), ($3), ($4)', [engineer, otherEngineer, designer, inactive]);
  await db.query(`insert into public.quote_studio_members(user_id, workspace, role, active) values
    ($1, 'real', 'site_engineer', true), ($2, 'real', 'site_engineer', true),
    ($3, 'real', 'designer', true), ($4, 'real', 'site_engineer', false)`,
  [engineer, otherEngineer, designer, inactive]);
  const workspace = {settings:{companyName:'Studio',currency:'INR'}, projects:[
    {id:'p1',name:'First project',clientName:'First customer'},
    {id:'p2',name:'Second project',clientName:'Second customer'}
  ]};
  const projects = async () => (await db.query('select public.quote_studio_portal_projects_list() as result')).rows[0].result;
  const save = async (id, revision, users, enabled = true, update = 'Walls complete', amount = 100, message = 'Payment due') =>
    (await db.query('select public.quote_studio_portal_save($1,$2,$3::uuid[],$4,$5,$6,$7) as result',
      [id, revision, users, enabled, update, amount, message])).rows[0].result;
  await asUser(db, admin);
  await db.query('select public.quote_studio_save_workspace(0,$1::jsonb)', [JSON.stringify(workspace)]);
  assert.equal((await projects()).length, 2);
  await assert.rejects(save('missing', 0, []), /unavailable or duplicated/);
  await assert.rejects(save('p1', 0, [inactive]), /active real-workspace/);
  await assert.rejects(save('p1', 0, [engineer, engineer]), /Invalid project portal settings/);
  await assert.rejects(save('p1', 0, [], true, '', 1, ''), /Invalid project portal settings/);
  const first = await save('p1', 0, [engineer, designer]);
  assert.match(first.token, /^[0-9a-f]{64}$/);
  const secondProject = await save('p2', 0, [otherEngineer], true, 'Other private update', 0, '');
  await assert.rejects(save('p1', 0, [engineer]), /changed/);
  assert.deepEqual((await projects())[0].assignees.sort(), [engineer, designer].sort());
  await assert.rejects(db.query('select * from public.quote_studio_portal_projects'), /permission denied/);
  await assert.rejects(db.query("select public.quote_studio_configure_role('site_engineer','Site Engineer','{\"projects\":\"view\"}')"), /limited to assigned projects/);
  await asUser(db, engineer);
  assert.deepEqual((await db.query('select public.quote_studio_role_modules() as modules')).rows[0].modules, {});
  assert.deepEqual(await projects(), [{id:'p1',name:'First project'}]);
  await assert.rejects(save('p1', 1, [engineer]), /Admin access required/);
  await assert.rejects(db.query("select public.quote_studio_save_workspace(1, '{}'::jsonb)"), /read-only/);
  await asUser(db, designer);
  assert.deepEqual(await projects(), [{id:'p1',name:'First project'}]);
  await db.exec('reset role');
  await db.query("update public.quote_studio_members set role = 'sales' where user_id = $1", [designer]);
  await asUser(db, designer);
  await assert.rejects(projects(), /access denied/);
  await asUser(db, otherEngineer);
  assert.deepEqual(await projects(), [{id:'p2',name:'Second project'}]);
  await db.exec('reset role');
  await db.query('update public.quote_studio_members set active = false where user_id = $1', [otherEngineer]);
  await asUser(db, otherEngineer);
  await assert.rejects(projects(), /access denied/);
  await asUser(db, inactive);
  await assert.rejects(projects(), /access denied/);
  await asUser(db, demoAdmin);
  await assert.rejects(projects(), /access denied/);
  await db.exec('reset role; set role anon');
  const customer = async (token) => (await db.query('select public.quote_studio_portal_customer($1) as result', [token])).rows[0].result;
  assert.deepEqual(await customer(first.token), {projectName:'First project',clientName:'First customer',
    companyName:'Studio',currency:'INR',update:'Walls complete',reminderAmount:100,reminderMessage:'Payment due',updates:[],progress:[]});
  assert.equal((await customer(secondProject.token)).projectName, 'Second project');
  await assert.rejects(customer('not-a-token'), /invalid or has been revoked/);
  await assert.rejects(db.query('select * from public.quote_studio_portal_assignments'), /permission denied/);
  await asUser(db, admin);
  await save('p1', 1, [engineer], false);
  await db.exec('reset role');
  await assert.rejects(customer(first.token), /invalid or has been revoked/);
  await asUser(db, admin);
  const second = await save('p1', 2, [engineer]);
  assert.notEqual(first.token, second.token);
  await db.query('select public.quote_studio_save_workspace(1,$1::jsonb)', [JSON.stringify({...workspace,workspaceResetId:''})]);
  assert.equal((await projects()).find((project) => project.id === 'p1').revision, 3);
  await db.query('select public.quote_studio_save_workspace(2,$1::jsonb)', [JSON.stringify({...workspace,workspaceResetId:'',projects:[workspace.projects[1]]})]);
  await db.exec('reset role');
  await assert.rejects(customer(second.token), /invalid or has been revoked/);
  assert.equal((await db.query("select count(*)::int as count from public.quote_studio_portal_assignments where project_id='p1'")).rows[0].count, 0);
  await asUser(db, admin);
  await db.query('select public.quote_studio_save_workspace(3,$1::jsonb)',
    [JSON.stringify({...workspace,workspaceResetId:'reset',projects:[workspace.projects[1]]})]);
  await db.exec('reset role; set role anon');
  await assert.rejects(customer(secondProject.token), /invalid or has been revoked/);
});

test('only assigned active project staff can post updates, visible only through the matching active link', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const engineer = '88888888-8888-4888-8888-888888888888';
  const designer = '55555555-5555-4555-8555-555555555555';
  await db.query('insert into auth.users values ($1), ($2)', [engineer, designer]);
  await db.query(`insert into public.quote_studio_members(user_id, workspace, role, active) values
    ($1, 'real', 'site_engineer', true), ($2, 'real', 'designer', true)`, [engineer, designer]);
  await asUser(db, admin);
  await db.query('select public.quote_studio_save_workspace(0,$1::jsonb)', [JSON.stringify({
    settings:{companyName:'Studio',currency:'INR',projectMilestones:[{id:'m1',name:'Design',workPercent:10},{id:'m2',name:'Installation',workPercent:80}]}, projects:[
      {id:'p1',name:'First',clientName:'One',progress:{deletedIds:['gone'],history:[
        {id:'b',date:'2026-02-01',at:'2026-02-01T10:00:00Z',milestoneId:'m2',milestoneLabel:'P1 - Old name',workPercent:65.5,note:'Internal note'},
        {id:'a',date:'2026-01-05',at:'2026-01-05T10:00:00Z',milestoneId:'removed',milestoneLabel:'P0 - Bidding',workPercent:0,note:''},
        {id:'gone',date:'2026-01-20',at:'2026-01-20T10:00:00Z',milestoneId:'m1',milestoneLabel:'P0 - Design',workPercent:10,note:''}]}},
      {id:'p2',name:'Second',clientName:'Two'}]
  })]);
  const save = async (id, revision, users, enabled) => (await db.query(
    "select public.quote_studio_portal_save($1,$2,$3::uuid[],$4,'',0,'') as result",
    [id, revision, users, enabled])).rows[0].result;
  const first = await save('p1', 0, [engineer], true);
  const second = await save('p2', 0, [designer], true);
  const post = (project, message) => db.query('select public.quote_studio_portal_update_post($1,$2)', [project, message]);
  const list = async (project) => (await db.query('select public.quote_studio_portal_updates_list($1) as result', [project])).rows[0].result;
  await asUser(db, engineer);
  await post('p1', '  Painting complete  ');
  const firstUpdate = (await list('p1'))[0];
  assert.equal(firstUpdate.message, 'Painting complete');
  await assert.rejects(db.query('select public.quote_studio_portal_update_delete($1)', [firstUpdate.id]), /Admin access required/);
  await assert.rejects(post('p1', '   '), /Enter a project update/);
  await assert.rejects(post('p2', 'Private'), /unavailable/);
  await assert.rejects(list('p2'), /unavailable/);
  await assert.rejects(db.query('select * from public.quote_studio_portal_updates'), /permission denied/);
  await asUser(db, designer);
  await post('p2', 'Design approved');
  await db.exec('reset role; set role anon');
  const customer = async (token) => (await db.query('select public.quote_studio_portal_customer($1) as result', [token])).rows[0].result;
  assert.equal((await customer(first.token)).updates[0].message, 'Painting complete');
  assert.equal((await customer(second.token)).updates[0].message, 'Design approved');
  assert.deepEqual((await customer(first.token)).progress, [
    {date:'2026-01-05',milestone:'Bidding',workPercent:0}, {date:'2026-02-01',milestone:'Installation',workPercent:65.5}]);
  assert.deepEqual((await customer(second.token)).progress, []);
  await assert.rejects(post('p1', 'Unauthorized'), /permission denied/);
  await asUser(db, admin);
  await db.query('select public.quote_studio_portal_update_delete($1)', [firstUpdate.id]);
  await assert.rejects(db.query('select public.quote_studio_portal_update_delete($1)', [firstUpdate.id]), /no longer exists/);
  await post('p1', 'Corrected update');
  await save('p1', 1, [], false);
  await db.exec('reset role; set role anon');
  await assert.rejects(customer(first.token), /invalid or has been revoked/);
  await asUser(db, engineer);
  await assert.rejects(post('p1', 'After removal'), /unavailable/);
  await db.exec('reset role');
  await db.query('update public.quote_studio_members set active = false where user_id = $1', [designer]);
  await asUser(db, designer);
  await assert.rejects(list('p2'), /unavailable/);
  await asUser(db, admin);
  await db.query('select public.quote_studio_save_workspace(1,$1::jsonb)', [JSON.stringify({
    settings:{companyName:'Studio',currency:'INR'}, projects:[{id:'p2',name:'Second',clientName:'Two'}]
  })]);
  await db.exec('reset role');
  assert.equal((await db.query("select count(*)::int as count from public.quote_studio_portal_updates where project_id='p1'")).rows[0].count, 0);
});

test('new cloud invoices atomically create one project, customer link and Designer assignment', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const designer = '55555555-5555-4555-8555-555555555555';
  await db.query('insert into auth.users values ($1)', [designer]);
  await db.query("insert into public.quote_studio_members values ($1,'real','designer',true)", [designer]);
  await asUser(db, admin);
  const workspace = {settings:{companyName:'Studio',currency:'INR'},quotes:[],invoices:[],projects:[],deletedProjectIds:[]};
  await db.query('select public.quote_studio_save_workspace(0,$1::jsonb)', [JSON.stringify(workspace)]);
  const invoice = {id:'invoice-1',quoteId:'quote-1',number:'INV-0001',portalProjectId:'project-abc-123',projectCostEstimate:12345.67,
    createdAt:'2026-01-01T10:00:00Z',snapshot:{projectName:'House',clientName:'Customer',clientPhone:'9876543210',
      clientEmail:'customer@example.test',clientAddress:'Address'}};
  await asUser(db, designer);
  for (const projectCostEstimate of [-1, 1.234, 'bad']) {
    await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)',
      [JSON.stringify({invoices:[{...invoice,projectCostEstimate}]})]), /project cost estimate is invalid/);
  }
  await db.query('select public.quote_studio_save_workspace(1,$1::jsonb)', [JSON.stringify({invoices:[invoice]})]);
  const assigned = (await db.query('select public.quote_studio_portal_projects_list() as value')).rows[0].value;
  assert.deepEqual(assigned, [{id:'project-abc-123',name:'Customer_Address_9876543210'}]);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)', [JSON.stringify({invoices:[invoice]})]), /changed/);
  await db.exec('reset role');
  const saved = (await db.query('select data from public.quote_studio_workspace')).rows[0].data;
  assert.equal(saved.projects.length, 1);
  assert.equal(saved.projects[0].sourceInvoiceId, invoice.id);
  assert.equal(saved.projects[0].internalCostEstimate, 12345.67);
  const portal = (await db.query("select customer_token from public.quote_studio_portal_projects where project_id='project-abc-123'")).rows[0];
  assert.match(portal.customer_token, /^[0-9a-f]{64}$/);
  const customerView = (await db.query('select public.quote_studio_portal_customer($1) as value', [portal.customer_token])).rows[0].value;
  assert.equal('internalCostEstimate' in customerView, false);
  assert.equal('projectCostEstimate' in customerView, false);
  await asUser(db, designer);
  const invoiceLink = async () => (await db.query("select public.quote_studio_invoice_portal_link('invoice-1') as value")).rows[0].value;
  assert.deepEqual(await invoiceLink(), {status:'active',token:portal.customer_token});
  await assert.rejects(db.query('select public.quote_studio_save_workspace(2,$1::jsonb)',
    [JSON.stringify({invoices:[{...invoice,portalProjectId:'project-other'}]})]), /project link cannot be changed/);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(2,$1::jsonb)',
    [JSON.stringify({invoices:[invoice,{...invoice,id:'invoice-2',portalProjectId:'project-def-456'}]})]), /could not be created safely/);
  await db.exec('reset role');
  assert.equal((await db.query('select revision from public.quote_studio_workspace')).rows[0].revision, 2);
  assert.equal((await db.query('select count(*)::int as count from public.quote_studio_portal_projects')).rows[0].count, 1);
  await asUser(db, designer);
  const second = {...invoice,id:'invoice-2',quoteId:'quote-2',portalProjectId:'project-def-456',
    snapshot:{...invoice.snapshot,clientAddress:''}};
  await db.query('select public.quote_studio_save_workspace(2,$1::jsonb)', [JSON.stringify({invoices:[invoice,second]})]);
  await db.query('select public.quote_studio_save_workspace(3,$1::jsonb)', [JSON.stringify({invoices:[invoice,second]})]);
  await db.exec('reset role');
  const projects = (await db.query('select data->\'projects\' as projects from public.quote_studio_workspace')).rows[0].projects;
  assert.equal(projects.find((project) => project.id === 'project-abc-123').name, 'Customer_Address_9876543210');
  assert.equal(projects.find((project) => project.id === 'project-def-456').name, 'House');
  assert.equal((await db.query('select count(*)::int as count from public.quote_studio_portal_projects')).rows[0].count, 2);
  assert.equal((await db.query('select count(*)::int as count from public.quote_studio_portal_assignments')).rows[0].count, 2);
  await asUser(db, admin);
  await db.query("select public.quote_studio_portal_save('project-abc-123',1,$1::uuid[],false,'',0,'')", [[designer]]);
  await asUser(db, designer);
  assert.deepEqual(await invoiceLink(), {status:'disabled'});
  await asUser(db, viewer);
  await assert.rejects(invoiceLink(), /access denied/);
  await asUser(db, admin);
  await db.query("select public.quote_studio_portal_save('project-abc-123',2,'{}'::uuid[],true,'',0,'')");
  await asUser(db, designer);
  await assert.rejects(invoiceLink(), /unavailable/);
  await db.exec('reset role; set role anon');
  await assert.rejects(invoiceLink(), /permission denied/);
});

test('invoice escalation employees linked to logins are assigned to the invoice project in Site work', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const engineer = '66666666-6666-4666-8666-666666666666';
  const designer = '77777777-7777-4777-8777-777777777777';
  const inactive = '88888888-8888-4888-8888-888888888888';
  for (const id of [engineer, designer, inactive]) await db.query('insert into auth.users values ($1)', [id]);
  await db.query("insert into public.quote_studio_members values ($1,'real','site_engineer',true),($2,'real','designer',true),($3,'real','site_engineer',false)",
    [engineer, designer, inactive]);
  const invoiceTeam = {revision:'team',ancestors:[],roles:[{id:'r1',name:'Site Engineer'},{id:'r2',name:'3D Designer'}],employees:[
    {id:'e1',name:'Engineer',phone:'1234567890',userId:engineer},{id:'e2',name:'Designer',phone:'1234567891',userId:designer},
    {id:'e3',name:'Gone',phone:'1234567892',userId:inactive},{id:'e4',name:'Unlinked',phone:'1234567893',userId:'not-a-login'}]};
  await asUser(db, admin);
  let projects = [];
  const save = (revision, invoices) => db.query('select public.quote_studio_save_workspace($1,$2::jsonb)', [revision, JSON.stringify(
    {settings:{companyName:'Studio',currency:'INR',invoiceTeam},quotes:[],invoices,projects,deletedProjectIds:[]})]);
  await save(0, []);
  const contact = (roleId, employeeId) => ({roleId,role:'Role',employeeId,name:'Person',phone:'1234567890'});
  const invoice = {id:'invoice-1',quoteId:'quote-1',number:'INV-0001',portalProjectId:'project-team-1',createdAt:'2026-01-01T10:00:00Z',
    snapshot:{clientName:'Customer',clientPhone:'9876543210',escalation:[contact('r1','e1'),contact('r2','e3'),contact('r3','e4')]}};
  const assigned = async () => {
    await db.exec('reset role');
    const rows = (await db.query("select user_id::text from public.quote_studio_portal_assignments where project_id='project-team-1' order by user_id")).rows;
    projects = (await db.query('select data from public.quote_studio_workspace')).rows[0].data.projects;
    await asUser(db, admin);
    return rows.map((row) => row.user_id);
  };
  await save(1, [invoice]);
  assert.deepEqual(await assigned(), [engineer]);
  await db.query("select public.quote_studio_portal_save('project-team-1',1,'{}'::uuid[],true,'',0,'')");
  await save(2, [{...invoice,number:'INV-0001A'}]);
  assert.deepEqual(await assigned(), [], 'unchanged escalation keeps manual Site work removals');
  const edited = {...invoice,snapshot:{...invoice.snapshot,escalation:[contact('r1','e1'),contact('r2','e2')]}};
  await save(3, [edited]);
  assert.deepEqual(await assigned(), [engineer, designer]);
  await asUser(db, engineer);
  assert.deepEqual((await db.query('select public.quote_studio_portal_projects_list() as value')).rows[0].value.map((entry) => entry.id), ['project-team-1']);
});

test('cloud saves name submitted new projects from invoice snapshots without changing legacy projects', async (t) => {
  const db = await database();
  t.after(() => db.close());
  await asUser(db, admin);
  const oldProject = {id:'project-old',sourceInvoiceId:'old-invoice',name:'Existing name'};
  const workspace = {settings:{companyName:'Studio'},quotes:[],invoices:[],projects:[oldProject],deletedProjectIds:[]};
  await db.query('select public.quote_studio_save_workspace(0,$1::jsonb)', [JSON.stringify(workspace)]);
  const area = 'A'.repeat(200);
  const invoice = {id:'invoice-1',quoteId:'quote-1',number:'INV-0001',portalProjectId:'project-new',projectCostEstimate:1500,
    createdAt:'2026-01-01T10:00:00Z',snapshot:{projectName:'House',clientName:'\t Customer \u00a0',
      clientPhone:'9876543210',clientAddress:`\u00a0${area}\t`}};
  const legacy = {...invoice,id:'invoice-2',quoteId:'quote-2',portalProjectId:'project-legacy',
    snapshot:{...invoice.snapshot,clientAddress:''}};
  const projects = [oldProject,{id:'project-new',sourceInvoiceId:invoice.id,name:'Outdated name'},
    {id:'project-legacy',sourceInvoiceId:legacy.id,name:'Legacy submitted name'}];
  await db.query('select public.quote_studio_save_workspace(1,$1::jsonb)',
    [JSON.stringify({...workspace,invoices:[invoice,legacy],projects})]);
  await db.exec('reset role');
  const saved = (await db.query("select data->'projects' as projects from public.quote_studio_workspace")).rows[0].projects;
  assert.equal(saved[0].name, 'Existing name');
  assert.equal(saved[1].name, `Customer_${area}_9876543210`);
  assert.equal(saved[1].internalCostEstimate, 1500);
  assert.equal(saved[2].internalCostEstimate, 1500);
  assert.equal(saved[2].name, 'Legacy submitted name');
});

test('project files require current assignments and explicit document sharing', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const engineer = '88888888-8888-4888-8888-888888888888';
  const designer = '55555555-5555-4555-8555-555555555555';
  const photo = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const document = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  await db.query('insert into auth.users values ($1), ($2)', [engineer, designer]);
  await db.query(`insert into public.quote_studio_members(user_id, workspace, role, active) values
    ($1, 'real', 'site_engineer', true), ($2, 'real', 'designer', true)`, [engineer, designer]);
  await asUser(db, admin);
  await db.query('select public.quote_studio_save_workspace(0,$1::jsonb)', [JSON.stringify({
    settings:{companyName:'Studio',currency:'INR'}, projects:[
      {id:'p1',name:'First',clientName:'One'}, {id:'p2',name:'Second',clientName:'Two'}]
  })]);
  await db.query("select public.quote_studio_site_photo_category_save(null,'Bedroom',true,null)");
  const category = (await db.query('select id from public.quote_studio_site_photo_categories_list()')).rows[0].id;
  const save = async (id, revision, users, enabled) => (await db.query(
    "select public.quote_studio_portal_save($1,$2,$3::uuid[],$4,'',0,'') as result",
    [id, revision, users, enabled])).rows[0].result;
  const first = await save('p1', 0, [engineer, designer], true);
  const second = await save('p2', 0, [], true);
  await asUser(db, engineer);
  assert.equal((await db.query('select public.quote_studio_portal_file_categories($1) as value', ['p1'])).rows[0].value[0].name, 'Bedroom');
  await assert.rejects(db.query('select public.quote_studio_portal_file_categories($1)', ['p2']), /unavailable/);
  await assert.rejects(db.query("select public.quote_studio_portal_folder_reserve('p1',$1,'root','folder')", [engineer]), /permission denied/);
  await db.exec('reset role; set role service_role');
  const reserveFolder = (actor, folder) => db.query("select public.quote_studio_portal_folder_reserve('p1',$1,'root',$2) as value", [actor, folder]);
  assert.equal((await reserveFolder(engineer, 'folder1')).rows[0].value.folderId, 'folder1');
  assert.equal((await reserveFolder(designer, 'folder2')).rows[0].value.folderId, 'folder1');
  await assert.rejects(db.query("select public.quote_studio_portal_folder_reserve('p1',$1,'another-root','folder3')", [engineer]), /different Drive connection/);
  const reserve = (actor, id, driveId, kind, mime, categoryId) => db.query(
    "select public.quote_studio_portal_file_reserve('p1',$1,$2,$3,$4,'test',$5,100,repeat('a',64),$6) as value",
    [actor, id, driveId, kind, mime, categoryId]);
  await assert.rejects(reserve(engineer, document, 'drive-doc', 'document', 'application/pdf', null), /cannot upload/);
  assert.equal((await reserve(engineer, photo, 'drive-photo', 'photo', 'image/jpeg', category)).rows[0].value.driveId, 'drive-photo');
  assert.equal((await reserve(engineer, photo, 'other-generated-id', 'photo', 'image/jpeg', category)).rows[0].value.driveId, 'drive-photo');
  await assert.rejects(reserve(designer, photo, 'drive-other', 'document', 'application/pdf', null), /already in use/);
  await reserve(designer, document, 'drive-doc', 'document', 'application/pdf', null);
  await db.query('select public.quote_studio_portal_file_finish($1,$2)', [photo, engineer]);
  await db.query('select public.quote_studio_portal_file_finish($1,$2)', [document, designer]);
  await asUser(db, engineer);
  const staff = (await db.query("select public.quote_studio_portal_files_list('p1') as value")).rows[0].value;
  assert.deepEqual(staff.map((f) => f.id), [photo]);
  await assert.rejects(db.query('select public.quote_studio_portal_file_share($1,true)', [photo]), /cannot change sharing/);
  await asUser(db, designer);
  await db.query('select public.quote_studio_portal_file_share($1,true)', [document]);
  await db.exec('reset role; set role anon');
  const customerFiles = async (token) => (await db.query('select public.quote_studio_portal_customer_files($1) as value', [token])).rows[0].value;
  assert.deepEqual(new Set((await customerFiles(first.token)).map((f) => f.id)), new Set([photo, document]));
  assert.deepEqual(await customerFiles(second.token), []);
  await assert.rejects(db.query('select public.quote_studio_portal_file_customer_info($1,$2)', [photo, first.token]), /permission denied/);
  await asUser(db, designer);
  await db.query('select public.quote_studio_portal_file_share($1,false)', [document]);
  await db.exec('reset role; set role service_role');
  await assert.rejects(db.query('select public.quote_studio_portal_file_customer_info($1,$2)', [document, first.token]), /unavailable/);
  assert.equal((await db.query('select public.quote_studio_portal_file_customer_info($1,$2) as value', [photo, first.token])).rows[0].value.driveId, 'drive-photo');
  await asUser(db, admin);
  await save('p1', 1, [designer], false);
  await db.exec('reset role; set role service_role');
  await assert.rejects(db.query('select public.quote_studio_portal_file_finish($1,$2)', [photo, engineer]), /cannot finish/);
  await assert.rejects(db.query('select public.quote_studio_portal_file_customer_info($1,$2)', [photo, first.token]), /invalid or has been revoked/);
});

test('migration refuses to silently narrow an existing Site Engineer role', async (t) => {
  const db = await database();
  t.after(() => db.close());
  await db.query("update public.quote_studio_roles set modules = '{\"projects\":\"view\"}'::jsonb where workspace = 'real' and id = 'site_engineer'");
  await assert.rejects(db.exec(await readFile(sqlFile, 'utf8')), /existing site_engineer role has workspace module access/);
});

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
    agreementClausesHtml: '<ol><li><strong>Clause 1</strong></li></ol>',
    inventoryCategories: ['Hardware', 'Plywood', 'Electrical'],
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
  assert.equal(quoteSettings.agreementClausesHtml, settings.agreementClausesHtml);
  assert.equal(quoteSettings.termsImage, settings.termsImage);
  assert.equal(quoteSettings.invoiceTeam, undefined);
  assert.equal(quoteSettings.invoiceProcess, undefined);
  await asUser(db, admin);
  await db.query(`select public.quote_studio_configure_role('designer','Designer','{"inventory":"view"}')`);
  await asUser(db, designer);
  const inventorySettings = (await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.settings;
  assert.deepEqual(inventorySettings.inventoryCategories, settings.inventoryCategories);
  await asUser(db, admin);
  await db.query(`select public.quote_studio_configure_role('designer','Designer','{"invoices":"view"}')`);
  await asUser(db, designer);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.settings, {
    agreementClausesHtml: settings.agreementClausesHtml,
    termsImage: settings.termsImage,
    termsImageUpdatedAt: settings.termsImageUpdatedAt,
    invoiceTeam: settings.invoiceTeam,
    invoiceProcess: settings.invoiceProcess
  });
  await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)', [JSON.stringify({ settings })]), /read-only/);
  await asUser(db, admin);
  await db.query(`select public.quote_studio_configure_role('designer','Designer','{"invoices":"view","settings":"edit"}')`);
  await asUser(db, designer);
  const access = require('../web/access.js');
  const patch = access.writeData({ settings }, { invoices: 'view', settings: 'edit' });
  assert.deepEqual(patch.settings, settings);
  await db.query('select public.quote_studio_save_workspace(1,$1::jsonb)', [JSON.stringify(patch)]);
});

test('expense sub-head settings are readable by bookkeeping and writable only with settings edit access', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const designer = '55555555-5555-4555-8555-555555555555';
  await db.query('insert into auth.users values ($1)', [designer]);
  await db.query("insert into public.quote_studio_members(user_id,workspace,role) values ($1,'real','designer')", [designer]);
  const settings = {expenseCategories:[{id:'rent',expenseSubheadId:'admin'}],
    expenseSubheads:[{id:'admin',name:'Administration',active:true,updatedAt:''}],
    expenseGuide:{revision:'guide-1',ancestors:[],title:'Guide',vendorNote:'Vendor note',accent:'blue',examples:{rent:'Rent example'}}};
  await asUser(db, admin);
  await db.query('select public.quote_studio_save_workspace(0,$1::jsonb)', [JSON.stringify({version:1,settings})]);
  await db.query(`select public.quote_studio_configure_role('designer','Designer','{"invoices":"view","bookkeeping":"edit"}')`);
  await asUser(db, designer);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.settings, settings);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)', [JSON.stringify({settings})]), /cannot change/);
  await asUser(db, admin);
  await db.query(`select public.quote_studio_configure_role('designer','Designer','{"invoices":"view","bookkeeping":"view","settings":"edit"}')`);
  await asUser(db, designer);
  const access = require('../web/access.js');
  const patch = access.writeData({settings}, {invoices:'view',bookkeeping:'view',settings:'edit'});
  assert.deepEqual(patch.settings, settings);
  await db.query('select public.quote_studio_save_workspace(1,$1::jsonb)', [JSON.stringify(patch)]);
  await asUser(db,admin);
  const olderSettings = {...settings}; delete olderSettings.expenseGuide;
  await db.query('select public.quote_studio_save_workspace(2,$1::jsonb)',[JSON.stringify({version:1,settings:olderSettings})]);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.settings.expenseGuide,settings.expenseGuide);
});

test('site work message lines are readable by project staff and kept when an older app saves without them', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const engineer = '66666666-6666-4666-8666-666666666666';
  await db.query('insert into auth.users values ($1)', [engineer]);
  await db.query("insert into public.quote_studio_members(user_id,workspace,role) values ($1,'real','site_engineer')", [engineer]);
  const siteWorkPhrases = {revision:'phrases-1',ancestors:[],progress:['POP done','Electrician work is blocked'],update:['On schedule'],reminder:['Payment due']};
  await asUser(db, admin);
  await db.query('select public.quote_studio_save_workspace(0,$1::jsonb)', [JSON.stringify({version:1,settings:{companyName:'Studio',siteWorkPhrases,expenseGuide:{secret:true}}})]);
  await asUser(db, engineer);
  const read = (await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.settings;
  assert.deepEqual(read.siteWorkPhrases, siteWorkPhrases);
  assert.equal(read.expenseGuide, undefined);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)', [JSON.stringify({settings:{siteWorkPhrases:{...siteWorkPhrases,progress:[]}}})]), /cannot change|read-only/);
  assert.deepEqual(require('../web/access.js').writeData({settings:{siteWorkPhrases}}, {settings:'edit'}).settings, {siteWorkPhrases});
  await asUser(db, admin);
  await db.query('select public.quote_studio_save_workspace(1,$1::jsonb)', [JSON.stringify({version:1,settings:{companyName:'Studio'}})]);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.settings.siteWorkPhrases, siteWorkPhrases);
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

test('staff activity is attributed by the server, retained for Admins and committed only with accepted changes', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const staff = '55555555-5555-4555-8555-555555555555';
  await db.exec('alter table auth.users add column email text');
  await db.query('insert into auth.users(id,email) values ($1,$2)',[staff,'staff@example.test']);
  await db.query('insert into public.quote_studio_users values ($1,$2)',[staff,'staff.one']);
  await db.query("insert into public.quote_studio_members values ($1,'real','operations')",[staff]);
  await asUser(db,admin);
  await db.query(`select public.quote_studio_configure_role('operations','Operations',
    '{"quotes":"edit","invoices":"edit","customers":"edit","leads":"edit","projects":"edit","inventory":"edit","bookkeeping":"edit","catalog":"edit","settings":"edit"}')`);
  const originalActivity = {id:'admin-event',action:'created',entityType:'quotation',entityId:'q',
    label:'Quotation Q-1',actor:'Admin',actorEmail:'admin@example.test',at:'2025-01-01T00:00:00.000Z'};
  const original = {version:1,quotes:[{id:'q',number:'Q-1'}],invoices:[{id:'i',number:'INV-1',payments:[]}],
    customers:[],leads:[],projects:[],ledgerVendors:[],inventory:{items:[],movements:[]},
    settings:{companyName:'Studio',items:[]},activityLog:[originalActivity]};
  await db.query('select public.quote_studio_save_workspace(0,$1::jsonb)',[JSON.stringify(original)]);
  await asUser(db,staff);
  assert.equal((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.activityLog,undefined);
  await assert.rejects(db.query(`select public.quote_studio_record_staff_activity('{}','{}')`),/permission denied/);
  await assert.rejects(db.query(`select public.quote_studio_save_workspace(1,'{"activityLog":[{"actor":"Admin"}]}'::jsonb)`),/cannot change/);
  const patch = {quotes:[{id:'q',number:'Q-1',clientName:'Customer'},{id:'new-q',number:'Q-2'}],
    invoices:[{...original.invoices[0],payments:[{id:'payment',amount:100}]}],
    customers:[{id:'customer',name:'Customer'}],leads:[{id:'lead',name:'Lead'}],projects:[{id:'project',name:'Project'}],
    ledgerVendors:[{id:'vendor',name:'Vendor'}],settings:{companyName:'Updated studio',items:[{id:'library',name:'Cabinet'}]},
    bookkeeping:{version:1,accounts:[{id:'bank',name:'Bank',openingCents:0}],
      entries:[{id:'expense',type:'expense',ledgerAccountName:'Office expenses',actor:'Forged',at:'1900-01-01'}]},
    inventory:{items:[{id:'stock',name:'Plywood'}],movements:[{id:'movement',itemId:'stock',type:'opening',quantity:10}]}};
  await db.query('select public.quote_studio_save_workspace(1,$1::jsonb)',[JSON.stringify(patch)]);
  assert.equal((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.activityLog,undefined);
  await asUser(db,admin);
  const saved = (await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data;
  const events = saved.activityLog.filter(entry=>entry.id!==originalActivity.id);
  assert.equal(events.length,13);
  assert.deepEqual(saved.activityLog.at(-1),originalActivity);
  for (const entry of events) {
    assert.equal(entry.actor,'staff.one');
    assert.equal(entry.actorEmail,'staff@example.test');
    assert.match(entry.at,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.ok(Date.parse(entry.at)>Date.parse(originalActivity.at));
  }
  assert.equal(events.find(entry=>entry.entityId==='q').action,'updated');
  assert.equal(events.find(entry=>entry.entityId==='new-q').action,'created');
  assert.match(events.find(entry=>entry.entityId==='i').label,/INV-1.*payments changed/);
  assert.equal(events.find(entry=>entry.entityId==='expense').entityType,'bookkeeping');
  assert.equal(new Set(events.map(entry=>entry.id)).size,events.length);
  await asUser(db,staff);
  await db.query('select public.quote_studio_save_workspace(2,$1::jsonb)',[JSON.stringify({
    quotes:[...patch.quotes].reverse(),settings:{updatedAt:'2026-01-01T00:00:00.000Z'}})]);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(2,$1::jsonb)',[JSON.stringify({quotes:[]})]),/Workspace changed/);
  await assert.rejects(db.query(`select public.quote_studio_save_workspace(3,'{"customers":[]}'::jsonb)`),/Only Admin/);
  await db.query(`select public.quote_studio_save_workspace(3,'{"deletedQuoteIds":["new-q"]}'::jsonb)`);
  await asUser(db,admin);
  const final = (await db.query('select data,revision from public.quote_studio_read_workspace()')).rows[0];
  assert.equal(final.revision,4);
  assert.equal(final.data.activityLog.length,saved.activityLog.length+1);
  assert.deepEqual(final.data.activityLog.slice(1),saved.activityLog);
  assert.equal(final.data.activityLog[0].action,'deleted');
  assert.equal(final.data.activityLog[0].entityId,'new-q');
  await db.query('select public.quote_studio_save_workspace(4,$1::jsonb)',[JSON.stringify(final.data)]);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.activityLog,final.data.activityLog);
});

test('staff bulk activity keeps only 500 entries and does not affect the real workspace from demo', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const staff = '55555555-5555-4555-8555-555555555555';
  await db.query('insert into auth.users values ($1)',[staff]);
  await db.query("insert into public.quote_studio_members values ($1,'demo','designer')",[staff]);
  await asUser(db,admin);
  const real = {version:1,quotes:[{id:'real-quote'}],settings:{companyName:'Real studio'}};
  await db.query('select public.quote_studio_save_workspace(0,$1::jsonb)',[JSON.stringify(real)]);
  await asUser(db,demoAdmin);
  await db.query(`select public.quote_studio_save_workspace(0,'{"version":1,"quotes":[],"settings":{},"activityLog":[{"id":"old"}]}'::jsonb)`);
  await asUser(db,staff);
  const quotes = Array.from({length:550},(_,index)=>({id:`q-${String(index).padStart(3,'0')}`}));
  await db.query('select public.quote_studio_save_workspace(1,$1::jsonb)',[JSON.stringify({quotes})]);
  await asUser(db,demoAdmin);
  const saved = (await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data;
  assert.equal(saved.quotes.length,550);
  assert.equal(saved.activityLog.length,500);
  assert.equal(new Set(saved.activityLog.map(entry=>entry.entityId)).size,500);
  assert.ok(saved.activityLog.every(entry=>entry.actor===staff && entry.action==='created'));
  await asUser(db,admin);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data,real);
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
  assert.equal(final.activityLog.length,6);
  const salesEvents = final.activityLog.filter(entry=>entry.actor===sales);
  assert.equal(salesEvents.length,4);
  assert.ok(salesEvents.every(entry=>entry.entityId==='new-lead' && entry.label.includes('Test lead')));
  assert.equal(salesEvents.filter(entry=>entry.action==='created').length,1);
  assert.ok(salesEvents.some(entry=>entry.label.includes('lost -> qualified')));
  assert.ok(final.activityLog.every(entry=>entry.actor===design || entry.actor===sales));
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

test('only Admin can delete unlinked approved quotations and cannot forge deletion history or remove linked quotes',async (t) => {
  const db = await database();
  t.after(()=>db.close());
  const designer = '88888888-8888-4888-8888-888888888888';
  await db.query('insert into auth.users values ($1)',[designer]);
  await db.query("insert into public.quote_studio_members values ($1,'real','designer',true)",[designer]);
  const q = {id:'approved',approvals:[{id:'approval'}]};
  const linked = {id:'linked',approvals:[{id:'linked-approval'}]};
  const original = {quotes:[q,linked],invoices:[{id:'invoice',quoteId:'linked'}],projects:[{id:'project',sourceInvoiceId:'invoice'}]};
  await asUser(db,admin);
  await db.query('select public.quote_studio_save_workspace(0,$1::jsonb)',[JSON.stringify(original)]);
  const deletion = {...original,quotes:[linked],deletedQuoteIds:[q.id],approvedQuoteDeletions:[{id:q.id,approvals:q.approvals}]};
  await asUser(db,designer);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)',[JSON.stringify({
    quotes:[linked],deletedQuoteIds:[q.id],approvedQuoteDeletions:deletion.approvedQuoteDeletions
  })]),/Only Admin/);
  await asUser(db,admin);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)',[JSON.stringify({...deletion,approvedQuoteDeletions:[]})]),/matching approval history/);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)',[JSON.stringify({
    ...deletion,approvedQuoteDeletions:[{id:q.id,approvals:[{id:'forged'}]}]
  })]),/matching approval history/);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)',[JSON.stringify({
    ...original,quotes:[],invoices:[],projects:[],deletedQuoteIds:[linked.id],
    approvedQuoteDeletions:[{id:linked.id,approvals:linked.approvals}]
  })]),/linked invoices or projects/);
  await db.query('select public.quote_studio_save_workspace(1,$1::jsonb)',[JSON.stringify(deletion)]);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data,deletion);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(2,$1::jsonb)',[JSON.stringify({...deletion,approvedQuoteDeletions:[]})]),/cannot be rewritten/);
  const {approvedQuoteDeletions,...olderClient} = deletion;
  await db.query('select public.quote_studio_save_workspace(2,$1::jsonb)',[JSON.stringify(olderClient)]);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.approvedQuoteDeletions,approvedQuoteDeletions);
});

test('stock register access is scoped and stock history survives old clients and rejects rewrites', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const editor = '99999999-9999-4999-8999-999999999999';
  const reader = '88888888-8888-4888-8888-888888888888';
  await db.query('insert into auth.users values ($1), ($2)', [editor, reader]);
  await asUser(db, admin);
  await db.query("select public.quote_studio_configure_role('stock-editor','Stock editor','{\"inventory\":\"edit\"}')");
  await db.query("select public.quote_studio_configure_role('stock-reader','Stock reader','{\"inventory\":\"view\"}')");
  await db.exec('reset role');
  await db.query("insert into public.quote_studio_members(user_id,workspace,role) values ($1,'real','stock-editor'),($2,'real','stock-reader')", [editor, reader]);
  const inventory = {items:[{id:'p',name:'Plywood',category:'Plywood',unit:'sheets'}],
    movements:[{id:'m',itemId:'p',type:'opening',quantity:2000,date:'2026-01-01',createdAt:'2026-01-01T10:00:00Z',project:'',notes:'',actor:'User'}]};
  await asUser(db, admin);
  await db.query('select public.quote_studio_save_workspace(0,$1::jsonb)', [JSON.stringify({workspaceResetId:'',quotes:[{id:'private'}],inventory})]);
  await asUser(db, reader);
  let data = (await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data;
  assert.deepEqual(data.inventory, inventory);
  assert.equal(data.quotes, undefined);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)', [JSON.stringify({inventory})]), /read-only/);
  await asUser(db, viewer);
  data = (await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data;
  assert.equal(data.inventory, undefined);
  await asUser(db, editor);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)',
    [JSON.stringify({inventory:{...inventory,movements:[]}})]), /history cannot be removed/);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)',
    [JSON.stringify({inventory:{...inventory,items:[{...inventory.items[0],name:'Changed'}]}})]), /history cannot be removed/);
  const next = {...inventory,movements:[...inventory.movements,{...inventory.movements[0],id:'return',type:'return'}],
    prices:[{id:'price',itemId:'p',amount:245000,date:'2026-01-01',createdAt:'2026-01-01T10:00:00Z',actor:'User'}]};
  await db.query('select public.quote_studio_save_workspace(1,$1::jsonb)', [JSON.stringify({inventory:next})]);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(2,$1::jsonb)',
    [JSON.stringify({inventory:{...next,prices:[]}})]), /history cannot be removed/);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(2,$1::jsonb)',
    [JSON.stringify({inventory:{...next,prices:{}}})]), /data is invalid/);
  await asUser(db, admin);
  await db.query('select public.quote_studio_save_workspace(2,$1::jsonb)', [JSON.stringify({workspaceResetId:'',quotes:[]})]);
  data = (await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data;
  assert.deepEqual(data.inventory, next);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(3,$1::jsonb)',
    [JSON.stringify({...data,inventory:{items:[],movements:[]}})]), /history cannot be removed/);
  await db.query('select public.quote_studio_save_workspace(3,$1::jsonb)',
    [JSON.stringify({...data,workspaceResetId:'reset',inventory:{items:[],movements:[]}})]);
});

test('only Admin can reset stock movements and stale clients cannot restore them', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const editor = '99999999-9999-4999-8999-999999999999';
  await db.query('insert into auth.users values ($1)',[editor]);
  await asUser(db,admin);
  await db.query(`select public.quote_studio_configure_role('stock-editor','Stock editor','{"inventory":"edit"}')`);
  await db.exec('reset role');
  await db.query("insert into public.quote_studio_members values ($1,'real','stock-editor')",[editor]);
  const inventory = {items:[{id:'p',name:'Plywood',category:'Plywood',unit:'sheets'}],
    movements:[{id:'m',itemId:'p',type:'opening',quantity:2000,date:'2026-01-01',createdAt:'2026-01-01T10:00:00Z',project:'',notes:'',actor:'User'}],
    prices:[{id:'price',itemId:'p',amount:245000,date:'2026-01-01',createdAt:'2026-01-01T10:00:00Z',actor:'User'}]};
  const initial = {workspaceResetId:'',quotes:[{id:'unchanged'}],inventory};
  await asUser(db,admin);
  await db.query('select public.quote_studio_save_workspace(0,$1::jsonb)',[JSON.stringify(initial)]);
  const reset = {...inventory,movements:[],resetId:'stock-reset-unique'};
  await asUser(db,editor);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)',[JSON.stringify({inventory:reset})]),/Only Admin/);
  await asUser(db,admin);
  for (const invalid of [{...reset,items:[]},{...reset,prices:[]},{...reset,movements:inventory.movements}]) {
    await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)',[JSON.stringify({...initial,inventory:invalid})]),/Only Admin/);
  }
  await db.query('select public.quote_studio_save_workspace(1,$1::jsonb)',[JSON.stringify({...initial,inventory:reset})]);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(1,$1::jsonb)',[JSON.stringify({...initial,inventory:reset})]),/Workspace changed/);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(2,$1::jsonb)',[JSON.stringify(initial)]),/Only Admin/);
  await asUser(db,editor);
  await assert.rejects(db.query('select public.quote_studio_save_workspace(2,$1::jsonb)',[JSON.stringify({inventory})]),/Only Admin/);
  const next = {...reset,movements:[{...inventory.movements[0],id:'new'}]};
  await db.query('select public.quote_studio_save_workspace(2,$1::jsonb)',[JSON.stringify({inventory:next})]);
  await asUser(db,admin);
  const saved = (await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data;
  assert.deepEqual(saved.inventory,next);
  assert.deepEqual(saved.quotes,initial.quotes);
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
  const bill = {id:'bill',type:'bill',date:'2026-01-03',createdAt:'2026-01-03T12:00:00Z',
    accountId:'',toAccountId:'',billId:'',invoiceId:'',paymentId:'',targetId:'',party:'Vendor',description:'Original',amountCents:1000};
  const payment = {...bill,id:'payment',type:'vendor-payment',billId:'bill',accountId:'cash',amountCents:400};
  const withBill = {...next,entries:[...next.entries,bill,payment]};
  await db.query('select public.quote_studio_save_workspace(2,$1::jsonb)',[JSON.stringify({bookkeeping:withBill})]);
  const voidBill = {...bill,id:'void-bill',type:'void',targetId:'bill',amountCents:0};
  const voidPayment = {...voidBill,id:'void-payment',targetId:'payment'};
  const correctedBill = {...bill,id:'corrected',amountCents:1200,sourceId:'bill-correction:bill'};
  const repostedPayment = {...payment,id:'reposted',billId:'corrected'};
  const corrected = {...withBill,entries:[...withBill.entries,voidBill,voidPayment,correctedBill,repostedPayment]};
  await db.query('select public.quote_studio_save_workspace(3,$1::jsonb)',[JSON.stringify({bookkeeping:corrected})]);
  await asUser(db,admin);
  assert.deepEqual((await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data.bookkeeping,corrected);
});

test('finance editors can save invoice receipts and bookkeeping allocations together', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const editor = '99999999-9999-4999-8999-999999999999';
  await db.query('insert into auth.users values ($1)',[editor]);
  await asUser(db,admin);
  await db.query(`select public.quote_studio_configure_role('finance','Finance','{"bookkeeping":"edit","invoices":"edit","projects":"view"}')`);
  await db.exec('reset role');
  await db.query("insert into public.quote_studio_members(user_id,workspace,role) values ($1,'real','finance')",[editor]);
  const oldEntry = {id:'income',type:'income',date:'2026-01-02',createdAt:'2026-01-02T12:00:00Z',
    accountId:'bank1',toAccountId:'',billId:'',invoiceId:'',paymentId:'',targetId:'',party:'Customer',description:'',amountCents:3200000};
  const book = {version:1,openingDate:'2026-01-01',currency:'INR',
    accounts:['bank1','bank2','cash'].map((id) => ({id,name:id,openingCents:0})),entries:[oldEntry]};
  const invoice = {id:'invoice',number:'INV-1',payments:[]};
  const projects = [{id:'project',name:'Project',sourceInvoiceId:'invoice'}];
  await asUser(db,admin);
  await db.query('select public.quote_studio_save_workspace(0,$1::jsonb)',
    [JSON.stringify({bookkeeping:book,invoices:[invoice],projects})]);
  const receipt = {id:'receipt',date:'2026-01-02',amount:32000,mode:'Bank Transfer',note:''};
  const allocation = {...oldEntry,id:'allocation',type:'allocation',amountCents:0,invoiceId:'invoice',paymentId:'receipt'};
  const nextBook = {...book,entries:[oldEntry,allocation]};
  await asUser(db,editor);
  await db.query('select public.quote_studio_save_workspace(1,$1::jsonb)',
    [JSON.stringify({bookkeeping:nextBook,invoices:[{...invoice,payments:[receipt]}]})]);
  const data = (await db.query('select data from public.quote_studio_read_workspace()')).rows[0].data;
  assert.deepEqual(data.bookkeeping,nextBook);
  assert.deepEqual(data.invoices[0].payments,[receipt]);
  assert.deepEqual(data.projects,projects);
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

test('WhatsApp messages are service-only and delivery status only moves forward', async (t) => {
  const db = await database();
  t.after(() => db.close());
  await asUser(db, admin);
  await assert.rejects(db.query('select * from public.quote_studio_whatsapp_messages'), /permission denied/);
  await assert.rejects(db.query("select public.quote_studio_whatsapp_status('wamid.1','read',null)"), /permission denied/);
  await db.exec('reset role; alter role service_role bypassrls; set role service_role');
  await db.query("insert into public.quote_studio_whatsapp_messages (wa_message_id, direction, contact, kind, body, status) values ('wamid.1','out','919876543210','invoice_pdf','Invoice','accepted')");
  const status = async () => (await db.query("select status, error from public.quote_studio_whatsapp_messages where wa_message_id = 'wamid.1'")).rows[0];
  await db.query("select public.quote_studio_whatsapp_status('wamid.1','delivered',null)");
  await db.query("select public.quote_studio_whatsapp_status('wamid.1','sent',null)");
  assert.deepEqual(await status(), {status:'delivered', error:null});
  await db.query("select public.quote_studio_whatsapp_status('wamid.1','read',null)");
  await db.query("select public.quote_studio_whatsapp_status('wamid.1','failed','late failure')");
  assert.deepEqual(await status(), {status:'read', error:null});
  await assert.rejects(db.query("insert into public.quote_studio_whatsapp_messages (wa_message_id, direction, contact, kind, body, status) values ('wamid.1','in','919876543210','inbound','dup','received')"), /duplicate key/);
});

test('project milestone changes and approvals are enforced for Super admins on the server', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const boss = '55555555-5555-4555-8555-555555555555';
  const deputy = '66666666-6666-4666-8666-666666666666';
  const designer = '77777777-7777-4777-8777-777777777777';
  for (const [id, username, role] of [[boss, 'boss', 'admin'], [deputy, 'deputy', 'admin'], [designer, 'maya', 'designer']]) {
    await db.query('insert into auth.users values ($1)', [id]);
    await db.query("insert into public.quote_studio_members values ($1,'real',$2,true)", [id, role]);
    await db.query('insert into public.quote_studio_users values ($1,$2)', [id, username]);
  }
  const entry = (id, milestoneId, workPercent, extra = {}) => ({ id, date: '2026-12-01', at: `2026-12-01T00:00:0${id.length % 10}.000Z`,
    milestoneId, milestoneLabel: `${milestoneId} - Stage`, workPercent, note: '', ...extra });
  const request = (status, extra = {}) => ({ ...entry('req', 'P2', 40), at: '2026-12-02T00:00:00.000Z', date: '2026-12-02',
    approval: { reason: 'Client signed off 3D', checklist: [{ item: '3D sign-off', done: true }], requestedBy: 'maya', approvedBy: '', approvedAt: '' },
    status, decidedBy: '', decidedAt: '', decisionNote: '', ...extra });
  const project = (history, requests, id = 'villa') => ({ id, name: 'Villa', progress: { history, deletedIds: [], ...(requests ? { requests } : {}) } });
  const workspace = { workspaceResetId: '', quotes: [], invoices: [], customers: [], projects: [project([entry('h1', 'P1', 10)])],
    settings: { superAdminUsers: ['boss'], projectMilestones: [{ id: 'P0', name: 'Bidding', workPercent: 0 },
      { id: 'P1', name: 'Design', workPercent: 10 }, { id: 'P2', name: 'Procurement', workPercent: 40 }] } };
  await db.query('insert into public.quote_studio_workspace(id,revision,data) values(true,1,$1)', [JSON.stringify(workspace)]);
  await asUser(db, admin);
  await db.query(`select public.quote_studio_configure_role('designer','Designer','{"projects":"edit"}')`);
  let revision = 1;
  const current = async () => { await db.exec('reset role'); return (await db.query('select data from public.quote_studio_workspace')).rows[0].data; };
  const save = async (user, data) => {
    await asUser(db, user);
    const result = await db.query('select public.quote_studio_save_workspace($1,$2::jsonb) revision', [revision, JSON.stringify(data)]);
    revision = result.rows[0].revision;
  };
  const designerSave = (projects) => save(designer, { projects });

  await assert.rejects(designerSave([project([entry('h1', 'P1', 10), entry('h2', 'P2', 40)])]), /Only a Super admin can change a project milestone/);
  await assert.rejects(designerSave([{ ...project([]), progress: { history: [], deletedIds: ['h1'] } }]), /Only a Super admin can change a project milestone/);
  await assert.rejects(designerSave([project([entry('h1', 'P1', 10)]), project([entry('h3', 'P2', 40)], null, 'new')]), /past the first milestone/);
  await assert.rejects(designerSave([project([entry('h1', 'P1', 10)], [request('approved', { decidedBy: 'maya' })])]), /must wait for Super admin approval/);
  await assert.rejects(designerSave([project([entry('h1', 'P1', 10),
    { ...entry('h4', 'P1', 15), approval: { ...request('pending').approval, approvedBy: 'maya' } }])]), /record an approved milestone change/);
  await designerSave([project([entry('h1', 'P1', 10), entry('h5', 'P1', 20)], [request('pending')]), project([], null, 'new')]);
  const pending = (await current()).projects;
  assert.equal(pending[0].progress.requests[0].status, 'pending');

  const approved = [project([...pending[0].progress.history, { ...entry('req', 'P2', 40), date: '2026-12-02', at: '2026-12-03T00:00:00.000Z',
    approval: { ...request('pending').approval, approvedBy: 'boss', approvedAt: '2026-12-03T00:00:00.000Z' } }],
  [request('approved', { decidedBy: 'boss', decidedAt: '2026-12-03T00:00:00.000Z' })]), pending[1]];
  await assert.rejects(designerSave(approved), /Only a Super admin/);
  const latest = await current();
  await assert.rejects(save(deputy, { ...latest, projects: approved }), /Only a Super admin/);
  await save(deputy, { ...latest, settings: { ...latest.settings, superAdminUsers: ['deputy'], companyName: 'Kept change' } });
  assert.deepEqual((await current()).settings.superAdminUsers, ['boss']);
  assert.equal((await current()).settings.companyName, 'Kept change');
  await asUser(db, deputy);
  const backup = { version: 1, sampleData: false, ledgerEnabled: false, nextSequence: 1, nextInvoiceSequence: 1, bookkeeping: null,
    inventory: { items: [], movements: [] }, settings: { packages: [], items: [], superAdminUsers: [] },
    ...Object.fromEntries(['quotes', 'invoices', 'customers', 'leads', 'projects', 'accountingEntries', 'ledgerAccounts', 'ledgerJournals',
      'ledgerVendors', 'hrEvents', 'activityLog', 'deletedQuoteIds', 'approvedQuoteDeletions', 'deletedInvoiceIds', 'deletedCustomerIds',
      'deletedLeadIds', 'deletedProjectIds', 'deletedAccountingEntryIds', 'deletedActivityIds', 'deletedCatalogItemIds'].map((key) => [key, []])) };
  await assert.rejects(db.query('select public.quote_studio_restore_workspace($1,$2::jsonb,$3,$4)', [revision, JSON.stringify(backup), deputy, 'real']),
    /Only a Super admin can restore/);

  const beforeApproval = await current();
  await save(boss, { ...beforeApproval, projects: approved });
  const decided = (await current()).projects[0];
  assert.equal(decided.progress.requests[0].status, 'approved');
  assert.equal(decided.progress.history.at(-1).milestoneId, 'P2');

  await db.exec('reset role');
  await db.query('update public.quote_studio_members set active = false where user_id = $1', [boss]);
  const fallback = await current();
  await save(deputy, { ...fallback, projects: [project([...decided.progress.history,
    entry('h6', 'P1', 12, { date: '2026-12-04', at: '2026-12-04T00:00:00.000Z' })], decided.progress.requests), fallback.projects[1]] });
  assert.equal((await current()).projects[0].progress.history.at(-1).milestoneId, 'P1');
});

'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { QuoteStudioWebClient, validatePublishableKey } = require('../web/client.js');

function createClient(replies) {
  const calls = [];
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key)
  };
  const fetch = async (url, options) => {
    calls.push({ url, options });
    const reply = replies.shift();
    assert.ok(reply, 'Unexpected request');
    return {
      ok: reply.status >= 200 && reply.status < 300,
      status: reply.status,
      json: async () => reply.body
    };
  };
  return { client: new QuoteStudioWebClient({ url: 'https://project.example', key: 'sb_publishable_test', storage, fetch }), calls, values };
}

function session(expiresAt = Date.now() / 1000 + 3600) {
  return { access_token: 'access', refresh_token: 'refresh', expires_at: expiresAt, user: { id: 'admin-id', email: 'admin@example.test' } };
}

test('signs in, verifies authorization and saves a revision using the signed-in token', async () => {
  const { client, calls } = createClient([
    { status: 200, body: session() },
    { status: 200, body: 'admin' },
    { status: 200, body: 'real' },
    { status: 200, body: {} },
    { status: 200, body: { id: 'admin-id', email: 'admin@example.test' } },
    { status: 200, body: [{ revision: 1, data: { quotes: [] } }] },
    { status: 200, body: 2 }
  ]);
  assert.equal((await client.signIn('admin@example.test', 'password')).email, 'admin@example.test');
  await client.verifyAccess();
  assert.deepEqual(await client.readWorkspace(), { revision: 1, data: { quotes: [] } });
  assert.equal(await client.saveWorkspace(1, { quotes: ['new'] }), 2);
  assert.equal(calls[6].options.headers.Authorization, 'Bearer access');
  assert.deepEqual(JSON.parse(calls[6].options.body), { expected_revision: 1, workspace_data: { quotes: ['new'] } });
});

test('business restore binds the signed-in actor, workspace and current revision to the Admin RPC', async () => {
  const {client,calls} = createClient([
    {status:200,body:session()},{status:200,body:'admin'},{status:200,body:'real'},
    {status:200,body:{}},{status:200,body:{id:'admin-id',email:'admin@example.test'}},{status:200,body:5}
  ]);
  await client.signIn('admin@example.test','password');
  await client.verifyAccess();
  assert.equal(await client.restoreWorkspace(4,{version:1},'admin-id','real'),5);
  assert.match(calls[5].url,/quote_studio_restore_workspace$/);
  assert.deepEqual(JSON.parse(calls[5].options.body),{
    expected_revision:4,workspace_data:{version:1},expected_actor:'admin-id',expected_workspace:'real'
  });
  client.role='accountant';
  await assert.rejects(client.restoreWorkspace(4,{version:1},'admin-id','real'),/verified Admin/);
  assert.equal(calls.length,6);
});

test('uses the verified server identity rather than locally stored session metadata', async () => {
  const { client } = createClient([
    { status: 200, body: session() },
    { status: 200, body: 'admin' },
    { status: 200, body: 'real' },
    { status: 200, body: {} },
    { status: 200, body: { id: 'actual-id', email: 'actual@example.test' } }
  ]);
  await client.signIn('admin@example.test', 'password');
  assert.equal((await client.verifyAccess()).id, 'actual-id');
});

test('revision-only checks avoid workspace downloads and preserve scoped read metadata', async () => {
  const { client, calls } = createClient([
    { status: 200, body: [{ revision: 7 }] },
    { status: 200, body: [] }
  ]);
  client.setSession(session());
  client.lastRead = { salesFollowUpDates: true };
  assert.equal(await client.readWorkspaceRevision(), 7);
  assert.equal(await client.readWorkspaceRevision(), 0);
  assert.ok(calls[0].url.endsWith('/quote_studio_read_workspace?select=revision'));
  assert.equal(calls[0].options.headers.Authorization, 'Bearer access');
  assert.deepEqual(client.lastRead, { salesFollowUpDates: true });
});

test('revision-only checks reject invalid responses and surface permission errors', async () => {
  const { client } = createClient([
    { status: 200, body: [{ revision: -1 }] },
    { status: 200, body: [{ revision: 1 }, { revision: 2 }] },
    { status: 403, body: { message: 'Workspace access denied' } }
  ]);
  client.setSession(session());
  await assert.rejects(client.readWorkspaceRevision(), /revision is invalid/);
  await assert.rejects(client.readWorkspaceRevision(), /invalid revision/);
  await assert.rejects(client.readWorkspaceRevision(), /not authorized/);
});

test('requires the workspace migration when the context RPC is unavailable', async () => {
  const { client } = createClient([
    { status: 200, body: session() },
    { status: 200, body: 'admin' },
    { status: 404, body: { code: 'PGRST202' } }
  ]);
  await client.signIn('admin@example.test', 'password');
  await assert.rejects(client.verifyAccess(), /latest web\/workspace.sql migration/);
});

test('refuses to load Sales records from a server without per-account lead scoping', async () => {
  const { client } = createClient([{status:200,body:[{revision:1,data:{leads:[{id:'workspace-lead'}]}}]}]);
  client.setSession(session());
  client.role = 'sales';
  await assert.rejects(client.readWorkspace(), /latest workspace migration before Sales/);
  assert.notEqual(client.lastRead?.leads?.[0]?.id, 'workspace-lead');
});

test('older Sales servers cannot silently discard changed follow-up dates', async () => {
  const {client,calls} = createClient([{status:200,body:2}]);
  client.setSession(session());
  client.role = 'sales';
  client.modules = {leads:'edit'};
  client.lastRead = {salesLeadScope:true,leads:[{id:'one',followUpDate:'2026-01-01'}]};
  await assert.rejects(client.saveWorkspace(1,{leads:[{id:'one',followUpDate:'2026-01-02'}]}),/workspace update/);
  await assert.rejects(client.saveWorkspace(1,{leads:[{id:'new',followUpDate:'2026-01-02'}]}),/workspace update/);
  assert.equal(calls.length,0);
  assert.equal(await client.saveWorkspace(1,{leads:[{id:'one',followUpDate:'2026-01-01',status:'contacted'}]}),2);
});

test('concurrent expired-session requests share one refresh', async () => {
  const { client, calls } = createClient([
    { status: 200, body: session(1) },
    { status: 200, body: session() }
  ]);
  await client.signIn('admin@example.test', 'password');
  assert.deepEqual(await Promise.all([client.accessToken(), client.accessToken()]), ['access', 'access']);
  assert.equal(calls.length, 2);
});

test('refuses unauthorized access and stale writes without reporting success', async () => {
  const { client } = createClient([
    { status: 200, body: session() },
    { status: 200, body: null },
    { status: 409, body: { code: '40001' } }
  ]);
  await client.signIn('admin@example.test', 'password');
  await assert.rejects(client.verifyAccess(), /not authorized/);
  await assert.rejects(client.saveWorkspace(1, {}), /changed elsewhere/);
});

test('site category requests use authenticated RPCs and report duplicate and stale changes', async () => {
  const {client, calls} = createClient([
    {status:200, body:[]},
    {status:400, body:{code:'23505', message:'A site photo category with that name already exists.'}},
    {status:409, body:{code:'40001'}}
  ]);
  client.setSession(session());
  assert.deepEqual(await client.listSitePhotoCategories(), []);
  await assert.rejects(client.saveSitePhotoCategory(null, 'Kitchen', true, null), /already exists/);
  await assert.rejects(client.saveSitePhotoCategory('id', 'Kitchen', false, 1), /category changed elsewhere/);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer access');
  assert.deepEqual(JSON.parse(calls[2].options.body), {p_id:'id', p_name:'Kitchen', p_active:false, p_revision:1});
});

test('sign-out removes the local session even if revocation fails', async () => {
  const { client, values } = createClient([
    { status: 200, body: session() },
    { status: 500, body: {} }
  ]);
  await client.signIn('admin@example.test', 'password');
  await assert.rejects(client.signOut(), /rejected/);
  assert.equal(values.size, 0);
  await assert.rejects(client.accessToken(), /Sign in/);
});

test('rejects secret keys while accepting publishable and legacy anon keys', () => {
  assert.doesNotThrow(() => validatePublishableKey('sb_publishable_test'));
  const key = (role) => `header.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.signature`;
  assert.doesNotThrow(() => validatePublishableKey(key('anon')));
  assert.throws(() => validatePublishableKey(key('service_role')), /never a secret/);
  assert.throws(() => validatePublishableKey('sb_secret_example'), /never a secret/);
});

test('reports an authentication timeout without creating a session', async () => {
  const { client } = createClient([]);
  client.fetch = async () => { throw Object.assign(new Error('timeout'), { name: 'TimeoutError' }); };
  await assert.rejects(client.signIn('admin@example.test', 'password'), /timed out/);
  assert.equal(client.session, null);
});

test('reports when the user management function has not been deployed', async () => {
  const { client } = createClient([{ status: 404, body: { code: 'NOT_FOUND' } }]);
  client.setSession(session());
  await assert.rejects(client.configureUser({ action: 'create' }), /Deploy the manage-users Edge Function/);
});

test('gives deployment and origin checks when the browser cannot reach user management', async () => {
  const { client } = createClient([]);
  client.setSession(session());
  client.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(client.configureUser({ action: 'create' }), /manage-users deployment, and its APP_ORIGIN/);
});

test('username login resolves to an internal authentication alias while legacy Admin email login stays supported',async () => {
  const {client,calls} = createClient([{status:200,body:session()},{status:200,body:session()}]);
  await client.signIn(' Design.One ','password');
  assert.deepEqual(JSON.parse(calls[0].options.body),{email:'design.one@users.quote-studio.invalid',password:'password'});
  await client.signIn('admin@example.test','password');
  assert.equal(JSON.parse(calls[1].options.body).email,'admin@example.test');
  await assert.rejects(client.signIn('invalid user','password'),/Username must/);
});

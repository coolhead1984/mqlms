'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const origin = 'https://studio.example';
const workspace = 'https://project.example';
const actor = '11111111-1111-4111-8111-111111111111';
const colleague = '22222222-2222-4222-8222-222222222222';
const third = '33333333-3333-4333-8333-333333333333';
const folderMime = 'application/vnd.google-apps.folder';
const uploadUrl = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=test';
const managed = (id, name, owner, parent = 'root', mimeType = 'video/mp4', extra = {}) => ({
  id, name, driveId: 'company-drive', parents: [parent], mimeType,
  appProperties: { quoteStudioOwner: owner, quoteStudioType: 'project-files', ...extra }
});
const structure = (admin) => ({
  team: managed('team', 'Designers', admin, 'root', folderMime, { quoteStudioRole: 'designers-root' }),
  myArea: managed('myArea', 'Me', admin, 'team', folderMime, { quoteStudioRole: 'designer', quoteStudioUser: actor }),
  myCurrent: managed('myCurrent', '01 Current Projects', admin, 'myArea', folderMime, { quoteStudioRole: 'current' }),
  myCompleted: managed('myCompleted', '02 Completed Projects', admin, 'myArea', folderMime, { quoteStudioRole: 'completed' }),
  myProject: managed('myProject', '2026-11-02 – Villa', actor, 'myCurrent', folderMime, { quoteStudioRole: 'project' }),
  mySection: managed('mySection', '03 2D Plans & Layouts', actor, 'myProject', folderMime, { quoteStudioRole: 'section', quoteStudioSection: 'd3' }),
  theirArea: managed('theirArea', 'Colleague', admin, 'team', folderMime, { quoteStudioRole: 'designer', quoteStudioUser: colleague }),
  theirCurrent: managed('theirCurrent', '01 Current Projects', admin, 'theirArea', folderMime, { quoteStudioRole: 'current' }),
  theirProject: managed('theirProject', 'Office', colleague, 'theirCurrent', folderMime, { quoteStudioRole: 'project' }),
  audits: managed('audits', 'Auditors', admin, 'root', folderMime, { quoteStudioRole: 'auditors-root' }),
  auditArea: managed('auditArea', 'Asha', admin, 'audits', folderMime, { quoteStudioRole: 'auditor', quoteStudioUser: actor }),
  auditPeriod: managed('auditPeriod', '2025-03-31 – Mehta Traders', actor, 'auditArea', folderMime, { quoteStudioRole: 'audit' }),
  auditSection: managed('auditSection', '03 Bank Statements', actor, 'auditPeriod', folderMime, { quoteStudioRole: 'section', quoteStudioSection: 'a3' }),
  otherAuditArea: managed('otherAuditArea', 'Ravi', admin, 'audits', folderMime, { quoteStudioRole: 'auditor', quoteStudioUser: colleague })
});

async function fixture({ role = 'designer', folderId = 'root', oauth = false, refreshToken, grant = {}, withStructure = false,
  layout, extra = {}, driveResponder, previewResponder, waitForDelay } = {}) {
  const { createProjectFilesHandler } = await import('../supabase/functions/project-files/handler.mjs');
  const items = {
    root: { id: 'root', mimeType: folderMime, driveId: 'company-drive', capabilities: { canAddChildren: true } },
    myDrive: { id: 'myDrive', mimeType: folderMime, ownedByMe: true, capabilities: { canAddChildren: true } },
    personalFile: { ...managed('personalFile', 'Video.mp4', colleague, 'myDrive'), driveId: undefined },
    myFile: { ...managed('myFile', 'Render.mp4', actor, 'designs'), size: '2048', modifiedTime: '2026-12-01T10:00:00.000Z' },
    otherFile: managed('otherFile', 'Walkthrough.mp4', colleague),
    designs: managed('designs', 'Plans', colleague, 'root', folderMime),
    external: managed('external', 'External.mp4', actor, 'externalFolder'),
    externalFolder: managed('externalFolder', 'Unconnected', actor, 'elsewhere', folderMime),
    elsewhere: { id: 'elsewhere', mimeType: folderMime, driveId: 'company-drive' },
    unmanaged: { id: 'unmanaged', name: 'Existing file', driveId: 'company-drive', parents: ['root'], mimeType: 'video/mp4' },
    ...(withStructure ? structure(third) : {}),
    ...extra
  };
  const changes = [];
  const grants = [];
  const driveRequests = [], delays = [], audits = new Map();
  let googleTokens = 0, created = 0;
  const handle = createProjectFilesHandler({
    url: workspace, publicKey: 'public', serviceKey: 'service', origin,
    ...(oauth ? { oauthClientId: 'oauth-client', oauthClientSecret: 'oauth-secret' } : {}),
    driveToken: async () => { googleTokens++; return 'drive-token'; },
    sleep: async (ms) => { delays.push(ms); if (waitForDelay) await waitForDelay(); },
    fetch: async (target, options) => {
      const { origin: host, pathname, searchParams } = new URL(target);
      if (host === 'https://oauth2.googleapis.com') {
        grants.push(Object.fromEntries(options.body));
        return Response.json({ access_token: 'oauth-access', refresh_token: 'offline-access',
          scope: 'https://www.googleapis.com/auth/drive.file', ...grant });
      }
      if (host === workspace) {
        if (pathname.endsWith('/quote_studio_project_files_audits')) {
          assert.equal(options.headers.Authorization, 'Bearer service');
          const value = audits.get(searchParams.get('file_id').slice(3));
          return Response.json(value ? [value] : []);
        }
        if (pathname.endsWith('/quote_studio_project_files_audit_save')) {
          assert.equal(options.headers.Authorization, 'Bearer service');
          const body = JSON.parse(options.body), existing = audits.get(body.p_file);
          if ((existing?.revision || 0) !== body.p_revision) return Response.json([]);
          const value = { status: body.p_status, notes: body.p_notes, revision: body.p_revision + 1 };
          audits.set(body.p_file, value);
          return Response.json([value]);
        }
        if (pathname.endsWith('/quote_studio_project_files_identity')) {
          assert.equal(options.headers.Authorization, 'Bearer signed-in-user');
          return Response.json(role ? [{ user_id: actor, role }] : []);
        }
        if (pathname.endsWith('/quote_studio_project_files_members')) {
          assert.equal(options.headers.Authorization, 'Bearer service');
          return Response.json([{ user_id: actor, label: 'me', role: 'designer' }, { user_id: colleague, label: 'colleague', role: 'designer' },
            { user_id: third, label: 'new.designer', role: 'designer' }, { user_id: actor, label: 'me', role: 'auditor' },
            { user_id: third, label: 'new.auditor', role: 'auditor' }]);
        }
        assert.ok(pathname.endsWith('/quote_studio_project_files_config'));
        assert.equal(options.headers.Authorization, 'Bearer service');
        if (options.method === 'POST') {
          assert.equal(options.headers.Prefer, folderId ? 'resolution=merge-duplicates,return=minimal' : 'return=minimal');
          const saved = JSON.parse(options.body);
          if ('folder_id' in saved) folderId = saved.folder_id;
          if ('google_refresh_token' in saved) refreshToken = saved.google_refresh_token;
          if ('folder_layout' in saved) layout = saved.folder_layout;
          return new Response(null, { status: 201 });
        }
        return Response.json(folderId ? [{ folder_id: folderId, google_refresh_token: refreshToken, folder_layout: layout ?? null }] : []);
      }
      if (host === 'https://lh3.googleusercontent.com') return previewResponder(target, options);
      assert.equal(host, 'https://www.googleapis.com');
      assert.equal(options.headers.Authorization, oauth ? 'Bearer oauth-access' : 'Bearer drive-token');
      assert.equal(searchParams.get('supportsAllDrives'), 'true');
      driveRequests.push({ pathname, searchParams, method: options.method });
      const overridden = await driveResponder?.({ pathname, searchParams, options, items, driveRequests });
      if (overridden) return overridden;
      if (options.method !== 'GET') {
        changes.push({ path: pathname, body: JSON.parse(options.body), headers: options.headers });
        if (oauth && options.method === 'POST' && pathname === '/drive/v3/files') return Response.json({ id: 'myDrive' });
        if (options.method === 'POST' && pathname === '/drive/v3/files') return Response.json({ id: `created-${++created}` });
        return options.headers['X-Upload-Content-Length']
          ? new Response(null, { headers: { Location: uploadUrl } }) : Response.json({ id: 'changed' });
      }
      if (pathname === '/drive/v3/files') {
        assert.equal(searchParams.get('driveId'), oauth ? null : 'company-drive');
        assert.equal(searchParams.get('corpora'), oauth ? 'user' : 'drive');
        const query = searchParams.get('q');
        const parent = /^'(.+?)' in parents/.exec(query)?.[1];
        const [, key, value] = /appProperties has \{ key='(\w+)' and value='([^']+)' \}/.exec(query.split(' and trashed')[0]) || [];
        return Response.json({ files: Object.values(items).filter((item) => (parent ? item.parents?.includes(parent)
          : item.appProperties?.[key] === value)) });
      }
      if (searchParams.get('alt') === 'media') return new Response('video bytes');
      const item = items[pathname.split('/').at(-1)];
      return item ? Response.json(item) : new Response(null, { status: 404 });
    }
  });
  return {
    changes, grants, driveRequests, delays, audits, tokenCount: () => googleTokens, layout: () => layout,
    request: (data, token = 'signed-in-user', extraHeaders = {}, signal) => handle(new Request(`${workspace}/functions/v1/project-files`, {
      method: 'POST', headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json', ...extraHeaders },
      body: JSON.stringify(data), signal
    }))
  };
}

test('only an Admin can authorize My Drive, and reconnecting keeps the original folder', async () => {
  const oauthHeaders = { 'X-Requested-With': 'XmlHttpRequest' };
  const data = { action: 'connect-personal', code: 'oauth-code', redirectUri: `${origin}/` };
  const designer = await fixture({ folderId: '', oauth: true });
  assert.equal((await designer.request(data, undefined, oauthHeaders)).status, 403);
  assert.equal(designer.grants.length, 0);

  const admin = await fixture({ role: 'admin', folderId: '', oauth: true });
  assert.equal((await admin.request(data)).status, 400);
  for (const redirectUri of [undefined, 'https://attacker.example/', `${origin}.attacker.example/`, `${origin}/?next=x`]) {
    assert.equal((await admin.request({ ...data, redirectUri }, undefined, oauthHeaders)).status, 400);
  }
  assert.equal(admin.grants.length, 0);
  assert.equal((await admin.request(data, undefined, oauthHeaders)).status, 200);
  assert.deepEqual(admin.changes.map(({ body }) => body), [{ name: 'MQLMS Project Files', mimeType: folderMime }]);
  assert.deepEqual(admin.grants[0], { client_id: 'oauth-client', client_secret: 'oauth-secret',
    grant_type: 'authorization_code', code: 'oauth-code', redirect_uri: `${origin}/` });
  assert.deepEqual(await (await admin.request({ action: 'config' })).json(),
    { folderId: 'myDrive', personal: true, oauthClientId: 'oauth-client' });
  assert.equal((await admin.request(data, undefined, oauthHeaders)).status, 200);
  assert.equal(admin.changes.length, 1);
});

test('My Drive connection without offline access saves nothing and creates no folder', async () => {
  const headers = { 'X-Requested-With': 'XmlHttpRequest' };
  const data = { action: 'connect-personal', code: 'oauth-code', redirectUri: origin };
  const noRefresh = await fixture({ role: 'admin', folderId: '', oauth: true, grant: { refresh_token: undefined } });
  const response = await noRefresh.request(data, undefined, headers);
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /offline access/);
  assert.equal(noRefresh.changes.length, 0);
  assert.deepEqual(await (await noRefresh.request({ action: 'config' })).json(), { folderId: '', oauthClientId: 'oauth-client' });

  const extraScopes = await fixture({ role: 'admin', folderId: '', oauth: true,
    grant: { scope: 'openid https://www.googleapis.com/auth/drive.file' } });
  assert.equal((await extraScopes.request(data, undefined, headers)).status, 200);
});

test('in a personal Drive, Designers cannot see, rename or trash files outside their folder, while Admins see them', async () => {
  const { request, grants, changes } = await fixture({ folderId: 'myDrive', oauth: true, refreshToken: 'offline-access' });
  const listing = await (await request({ action: 'list' })).json();
  assert.deepEqual(listing.items, []);
  assert.equal(grants[0].grant_type, 'refresh_token');
  assert.equal(grants[0].refresh_token, 'offline-access');
  for (const action of ['rename', 'trash', 'download']) {
    assert.equal((await request({ action, id: 'personalFile', name: 'Other.mp4' })).status, 403, action);
  }
  assert.equal(changes.length, 0);
  const admin = await fixture({ role: 'admin', folderId: 'myDrive', oauth: true, refreshToken: 'offline-access' });
  assert.deepEqual((await (await admin.request({ action: 'list' })).json()).items.map(({ id, canRename }) => [id, canRename]),
    [['personalFile', true]]);
});

test('Designers see and download only files in their own folder and rename only their own; Admins see everything', async () => {
  const extra = {
    sectionFile: { ...managed('sectionFile', 'Render.mp4', actor, 'mySection'), size: '2048', modifiedTime: '2026-12-01T10:00:00.000Z' },
    sharedFile: managed('sharedFile', 'Site.mp4', colleague, 'mySection')
  };
  const { request, changes } = await fixture({ withStructure: true, extra });
  assert.deepEqual((await (await request({ action: 'list' })).json()).items.map(({ id }) => id), ['team']);
  const section = await (await request({ action: 'list', parent: 'mySection' })).json();
  assert.deepEqual(section.items.map(({ id, mine, canRename }) => [id, mine, canRename]),
    [['sectionFile', true, true], ['sharedFile', false, false]]);
  assert.deepEqual(['size', 'modified', 'mimeType'].map((key) => section.items[0][key]), [2048, '2026-12-01T10:00:00.000Z', 'video/mp4']);
  assert.equal((await request({ action: 'rename', id: 'sectionFile', name: 'Updated.mp4' })).status, 200);
  assert.deepEqual(changes[0].body, { name: 'Updated.mp4' });
  assert.equal((await request({ action: 'rename', id: 'sharedFile', name: 'Changed' })).status, 403);
  const download = await request({ action: 'download', id: 'sharedFile' });
  assert.equal(download.headers.get('Content-Type'), 'application/octet-stream');
  assert.equal(await download.text(), 'video bytes');

  // Older files outside the Designer and Auditor folders are Admin-only, even the Designer's own.
  assert.equal((await request({ action: 'list', parent: 'designs' })).status, 403);
  for (const id of ['otherFile', 'myFile', 'designs', 'external', 'unmanaged', 'root']) {
    assert.equal((await request({ action: 'rename', id, name: 'Changed' })).status, 403, id);
  }
  for (const id of ['otherFile', 'myFile', 'external']) {
    assert.equal((await request({ action: 'download', id })).status, 403, id);
  }
  assert.equal(changes.length, 1);

  const admin = await fixture({ role: 'admin', withStructure: true });
  assert.deepEqual((await (await admin.request({ action: 'list' })).json()).items.map(({ id }) => id), ['otherFile', 'designs', 'team', 'audits']);
  assert.deepEqual((await (await admin.request({ action: 'list', parent: 'designs' })).json()).items.map(({ id, canRename }) => [id, canRename]),
    [['myFile', true]]);
  assert.equal(await (await admin.request({ action: 'download', id: 'otherFile' })).text(), 'video bytes');
});

test('folder deltas return authorized children and fall back safely for other changes', async () => {
  const changed = managed('changed', 'New plan.pdf', actor, 'mySection', 'application/pdf');
  const elsewhere = managed('other', 'Private.pdf', colleague, 'theirProject', 'application/pdf');
  let outside = false;
  const page = await fixture({ withStructure: true, driveResponder: ({ pathname }) => {
    if (pathname.endsWith('/changes/startPageToken')) return Response.json({ startPageToken: 'cursor-1' });
    if (pathname.endsWith('/changes')) return Response.json({ newStartPageToken: 'cursor-2', changes: outside
      ? [{ fileId:'other', file:elsewhere }, { fileId:'old', removed:true }]
      : [{ fileId:'changed', file:changed }] });
  } });
  const list = await (await page.request({ action:'list', parent:'mySection', includeCursor:true })).json();
  assert.equal(list.cursor, 'cursor-1');
  const delta = await (await page.request({ action:'delta', parent:'mySection', rootId:list.rootId, cursor:list.cursor, knownIds:['old'] })).json();
  assert.deepEqual(delta.items.map((item) => item.id), ['changed']);
  assert.deepEqual(delta.removed, []);
  assert.equal(delta.cursor, 'cursor-2');
  outside = true;
  assert.equal((await page.request({ action:'delta', parent:'mySection', rootId:list.rootId, cursor:list.cursor, knownIds:['other'] })).status, 410);
  assert.equal((await page.request({ action:'delta', parent:'mySection', rootId:'previous-root', cursor:list.cursor, knownIds:[] })).status, 410);
  assert.equal((await page.request({ action:'delta', parent:'theirProject', cursor:'cursor-1', knownIds:[] })).status, 403);
});

test('personal Drive listings and change cursors keep the refresh-token flow', async () => {
  const page = await fixture({ role: 'admin', folderId: 'myDrive', oauth: true, refreshToken: 'offline-access',
    driveResponder: ({ pathname }) => {
      if (pathname.endsWith('/changes/startPageToken')) return Response.json({ startPageToken: 'personal-one' });
      if (pathname.endsWith('/changes')) return Response.json({ newStartPageToken: 'personal-two', changes: [] });
    } });
  const listing = await (await page.request({ action: 'list', includeCursor: true })).json();
  assert.equal(listing.rootId, 'myDrive');
  const delta = await (await page.request({ action: 'delta', rootId: listing.rootId, cursor: listing.cursor })).json();
  assert.equal(delta.cursor, 'personal-two');
  assert.equal(page.grants[0].grant_type, 'refresh_token');
  assert.equal(page.driveRequests.find(({ pathname }) => pathname.endsWith('/changes')).searchParams.get('driveId'), null);
});

test('Drive read rate limits retry with backoff but denied and mutating requests do not', async () => {
  let attempts = 0;
  const page = await fixture({ withStructure:true, driveResponder: ({ pathname, options }) => {
    if (pathname.endsWith('/mySection') && options.method === 'GET') {
      attempts++;
      if (attempts === 1) return Response.json({error:{errors:[{reason:'userRateLimitExceeded'}]}}, {status:403});
      if (attempts === 2) return new Response(null, {status:429});
    }
  } });
  assert.equal((await page.request({action:'list',parent:'mySection'})).status, 200);
  assert.deepEqual(page.delays, [250, 500]);
  const denied = await fixture({ withStructure:true, driveResponder: ({ pathname }) =>
    pathname.endsWith('/mySection') ? Response.json({error:{errors:[{reason:'insufficientPermissions'}]}}, {status:403}) : null });
  assert.equal((await denied.request({action:'list',parent:'mySection'})).status, 403);
  assert.deepEqual(denied.delays, []);
  const mutation = await fixture({ role:'auditor', withStructure:true, driveResponder: ({ pathname, options }) =>
    pathname.endsWith('/auditPeriod') && options.method === 'PATCH' ? new Response(null, {status:429}) : null });
  assert.equal((await mutation.request({action:'rename',id:'auditPeriod',date:'2025-03-31',client:'Updated'})).status, 429);
  assert.deepEqual(mutation.delays, []);
  const exhausted = await fixture({ withStructure:true, driveResponder: ({ pathname }) =>
    pathname.endsWith('/mySection') ? new Response(null, {status:429}) : null });
  assert.equal((await exhausted.request({action:'list',parent:'mySection'})).status, 429);
  assert.deepEqual(exhausted.delays, [250, 500, 1000]);
  let release, started;
  const waiting = new Promise((resolve) => { started = resolve; });
  const delayed = await fixture({ withStructure:true, waitForDelay: () => { started(); return new Promise((resolve) => { release = resolve; }); },
    driveResponder: ({ pathname }) => pathname.endsWith('/mySection') ? new Response(null, {status:429}) : null });
  const controller = new AbortController();
  const interrupted = delayed.request({action:'list',parent:'mySection'}, undefined, {}, controller.signal);
  await waiting;
  controller.abort();
  assert.equal((await interrupted).status, 499);
  release();
  assert.deepEqual(delayed.delays, [250]);
});

test('audit records are shared only within the assigned audit area and reject conflicting saves', async () => {
  const auditFile = managed('auditFile', 'Statement.pdf', actor, 'auditSection', 'application/pdf');
  const page = await fixture({role:'auditor',withStructure:true,extra:{auditFile}});
  const get = () => page.request({action:'audit-get',id:'auditFile',rootId:'root'});
  const listing = await (await page.request({action:'list',parent:'auditSection'})).json();
  assert.equal(listing.items.find((item) => item.id === 'auditFile').canAudit, true);
  assert.deepEqual(await (await get()).json(), {status:'Not reviewed',notes:'',revision:0});
  const data = {action:'audit-save',id:'auditFile',rootId:'root',status:'Reviewed',notes:'Checked',revision:0};
  assert.deepEqual(await (await page.request(data)).json(), {status:'Reviewed',notes:'Checked',revision:1});
  assert.equal((await page.request(data)).status, 409);
  assert.deepEqual(await (await get()).json(), {status:'Reviewed',notes:'Checked',revision:1});
  assert.equal((await page.request({...data,status:'Unknown'})).status, 400);
  const other = await fixture({role:'designer',withStructure:true,extra:{auditFile}});
  assert.equal((await other.request({action:'audit-get',id:'auditFile',rootId:'root'})).status, 403);
  assert.equal((await page.request({...data,rootId:'old-root'})).status, 409);
  const admin = await fixture({role:'admin',withStructure:true,extra:{auditFile}});
  assert.equal((await admin.request(data)).status, 200);
});

test('thumbnails are proxied only for authorized files and trusted image responses', async () => {
  const file = { ...managed('previewFile', 'Plan.pdf', actor, 'mySection', 'application/pdf'),
    hasThumbnail: true, thumbnailLink: 'https://lh3.googleusercontent.com/preview' };
  let fetched = 0;
  const page = await fixture({ withStructure: true, extra: { previewFile: file },
    previewResponder: (_url, options) => {
      fetched++;
      assert.equal(options.headers.Authorization, 'Bearer drive-token');
      assert.equal(options.redirect, 'error');
      if (fetched === 1) return new Response(null, { status: 429 });
      return new Response('preview', { headers: { 'Content-Type': 'image/png' } });
    } });
  const response = await page.request({ action: 'thumbnail', id: 'previewFile' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'image/png');
  assert.equal(await response.text(), 'preview');
  assert.equal(fetched, 2);
  assert.deepEqual(page.delays, [250]);
  const other = await fixture({ role: 'auditor', withStructure: true, extra: { previewFile: file },
    previewResponder: () => { throw new Error('Unauthorized thumbnail fetched'); } });
  assert.equal((await other.request({ action: 'thumbnail', id: 'previewFile' })).status, 403);
  const unsafe = await fixture({ withStructure: true,
    extra: { previewFile: { ...file, thumbnailLink: 'https://evil.example/preview' } } });
  assert.equal((await unsafe.request({ action: 'thumbnail', id: 'previewFile' })).status, 502);
  const nonImage = await fixture({ withStructure: true, extra: { previewFile: file },
    previewResponder: () => new Response('<script>', { headers: { 'Content-Type': 'text/html' } }) });
  assert.equal((await nonImage.request({ action: 'thumbnail', id: 'previewFile' })).status, 502);
});

test('folder and upload creation bind ownership to the login and keep Drive credentials server-side', async () => {
  const { request, changes } = await fixture({ withStructure: true });
  const folder = await request({ action: 'folder', name: 'Elevations', parent: 'mySection', owner: colleague });
  assert.equal(folder.status, 201);
  assert.deepEqual(await folder.json(), { saved: true, id: 'created-1' });
  const upload = await request({ action: 'upload', name: 'Walkthrough.mp4', parent: 'mySection', size: 400_000_000, mimeType: 'video/mp4', owner: colleague });
  assert.equal(upload.status, 201);
  assert.deepEqual(await upload.json(), { uploadUrl, mimeType: 'video/mp4' });
  assert.equal(changes[1].headers['X-Upload-Content-Length'], '400000000');
  assert.equal(changes[1].headers.Origin, origin);
  assert.deepEqual(changes.map(({ body }) => body.appProperties.quoteStudioOwner), [actor, actor]);
  assert.deepEqual(changes.map(({ body }) => body.parents), [['mySection'], ['mySection']]);
  assert.equal((await request({ action: 'upload', name: 'Empty.mp4', parent: 'mySection', size: 0 })).status, 400);
  assert.equal(changes.length, 2);
});

test('Designers and Auditors see only their own area while Admins see every area', async () => {
  const designer = await fixture({ withStructure: true });
  const ids = async (client, parent) => (await (await client.request({ action: 'list', parent })).json()).items.map(({ id }) => id);
  assert.deepEqual(await ids(designer), ['team']);
  assert.deepEqual(await ids(designer, 'team'), ['myArea']);
  for (const parent of ['designs', 'theirArea', 'theirCurrent', 'audits', 'auditArea']) {
    assert.equal((await designer.request({ action: 'list', parent })).status, 403, parent);
  }
  for (const id of ['theirProject', 'auditSection']) {
    assert.equal((await designer.request({ action: 'rename', id, date: '2026-01-01', client: 'X' })).status, 403, id);
  }
  assert.equal((await designer.request({ action: 'download', id: 'otherFile' })).status, 403);

  const auditor = await fixture({ role: 'auditor', withStructure: true });
  assert.deepEqual(await ids(auditor), ['audits']);
  assert.deepEqual(await ids(auditor, 'audits'), ['auditArea']);
  for (const parent of ['designs', 'team', 'myProject', 'otherAuditArea']) {
    assert.equal((await auditor.request({ action: 'list', parent })).status, 403, parent);
  }
  assert.equal((await auditor.request({ action: 'download', id: 'otherFile' })).status, 403);

  const admin = await fixture({ role: 'admin', withStructure: true });
  assert.deepEqual(await ids(admin, 'team'), ['myArea', 'theirArea']);
  assert.deepEqual(await ids(admin, 'audits'), ['auditArea', 'otherAuditArea']);
  assert.equal(designer.changes.length + auditor.changes.length, 0);
});

test('Designers add only dated client folders, with standard subfolders, and change only their date and client', async () => {
  const { request, changes } = await fixture({ withStructure: true });
  const current = await (await request({ action: 'list', parent: 'myCurrent' })).json();
  assert.deepEqual([current.canCreateUnit, current.unitKind, current.canCreateFolder, current.canUpload], [true, 'designer', false, false]);
  assert.deepEqual(current.items.map(({ id, unit, canRename, canAddInto, canComplete }) => [id, unit, canRename, canAddInto, canComplete]),
    [['myProject', true, true, false, true]]);
  const project = await (await request({ action: 'list', parent: 'myProject' })).json();
  assert.deepEqual([project.canCreateUnit, project.canCreateFolder, project.canUpload], [false, false, false]);
  assert.deepEqual(project.items.map(({ id, locked, canRename, canAddInto }) => [id, locked, canRename, canAddInto]),
    [['mySection', true, false, true]]);

  for (const parent of [undefined, 'team', 'myArea', 'myCurrent', 'myCompleted', 'myProject', 'designs']) {
    assert.equal((await request({ action: 'folder', parent, name: 'Anything' })).status, 403, `folder in ${parent}`);
  }
  assert.equal((await request({ action: 'upload', parent: 'myProject', name: 'X.pdf', size: 10 })).status, 403);
  for (const parent of ['myArea', 'mySection', 'theirCurrent']) {
    assert.equal((await request({ action: 'unit', parent, date: '2024-03-15', client: 'Mehta' })).status, 403, `unit in ${parent}`);
  }
  for (const [date, client] of [['2024-02-30', 'Mehta'], ['15-03-2024', 'Mehta'], ['1980-01-01', 'Mehta'], ['2024-03-15', '  ']]) {
    assert.equal((await request({ action: 'unit', parent: 'myCurrent', date, client })).status, 400, `${date} ${client}`);
  }
  assert.equal((await request({ action: 'unit', parent: 'myCurrent', date: '2026-11-02', client: 'villa' })).status, 409);
  assert.equal(changes.length, 0);

  const old = await request({ action: 'unit', parent: 'myCompleted', date: '2019-06-01', client: '  Old   Bungalow ' });
  assert.equal(old.status, 201);
  assert.deepEqual(await old.json(), { saved: true, id: 'created-1', name: '2019-06-01 – Old Bungalow' });
  assert.deepEqual(changes.slice(0, 3).map(({ body }) => [body.name, body.parents[0], body.appProperties.quoteStudioRole, body.appProperties.quoteStudioSection]),
    [['2019-06-01 – Old Bungalow', 'myCompleted', 'project', undefined], ['01 Brief & Site Measurements', 'created-1', 'section', 'd1'],
      ['02 Concepts & Moodboards', 'created-1', 'section', 'd2']]);
  assert.equal(changes.length, 9);

  assert.equal((await request({ action: 'folder', parent: 'mySection', name: 'Revisions' })).status, 201);
  assert.equal((await request({ action: 'rename', id: 'myProject', name: 'Any name' })).status, 400);
  const renamed = await request({ action: 'rename', id: 'myProject', date: '2025-01-20', client: 'Villa Phase 2' });
  assert.deepEqual(await renamed.json(), { saved: true, name: '2025-01-20 – Villa Phase 2' });
  assert.deepEqual(changes.at(-1).body, { name: '2025-01-20 – Villa Phase 2' });
  for (const id of ['mySection', 'myArea', 'myCurrent', 'team']) {
    assert.equal((await request({ action: 'rename', id, name: 'Mine now' })).status, 403, id);
  }
});

test('Auditors add dated client folders with the audit subfolders and upload only inside them', async () => {
  const { request, changes } = await fixture({ role: 'auditor', withStructure: true });
  const area = await (await request({ action: 'list', parent: 'auditArea' })).json();
  assert.deepEqual([area.canCreateUnit, area.unitKind, area.canCreateFolder, area.canUpload], [true, 'auditor', false, false]);
  assert.deepEqual(area.items.map(({ id, unit, canRename, canAddInto, canComplete }) => [id, unit, canRename, canAddInto, canComplete]),
    [['auditPeriod', true, true, false, false]]);
  assert.equal((await request({ action: 'folder', parent: 'auditArea', name: 'Misc' })).status, 403);
  assert.equal((await request({ action: 'upload', parent: 'auditPeriod', name: 'Bank.pdf', size: 10 })).status, 403);
  assert.equal((await request({ action: 'unit', parent: 'otherAuditArea', date: '2025-03-31', client: 'Shah' })).status, 403);
  assert.equal(changes.length, 0);

  const created = await request({ action: 'unit', parent: 'auditArea', date: '2024-03-31', client: 'Mehta Traders' });
  assert.equal(created.status, 201);
  assert.deepEqual(changes.map(({ body }) => body.name), ['2024-03-31 – Mehta Traders', '01 Sales Invoices', '02 Purchase Bills & Expenses',
    '03 Bank Statements', '04 GST Returns', '05 TDS & Statutory', '06 Payroll', '07 Agreements & Contracts', '08 Audit Reports & Working Papers']);
  assert.equal(changes[0].body.appProperties.quoteStudioRole, 'audit');
  assert.equal((await request({ action: 'upload', parent: 'auditSection', name: 'Bank.pdf', size: 10 })).status, 201);
  assert.equal((await request({ action: 'rename', id: 'auditPeriod', date: '2025-04-01', client: 'Mehta Traders' })).status, 200);
  assert.equal((await request({ action: 'rename', id: 'auditSection', name: 'Bank' })).status, 403);
  assert.equal((await request({ action: 'complete', id: 'auditPeriod' })).status, 400);
});

test('Admin adds Designer and Auditor folders once per login and renames standard folders everywhere from the layout', async () => {
  const designer = await fixture({ withStructure: true });
  for (const action of ['people', 'add-person', 'layout']) {
    assert.equal((await designer.request({ action, kind: 'designer', name: 'X', userId: third, layout: {} })).status, 403);
  }
  const { request, changes, layout } = await fixture({ role: 'admin', withStructure: true });
  const people = await (await request({ action: 'people' })).json();
  assert.deepEqual(people.folders.map(({ name, kind, userId }) => [name, kind, userId]),
    [['Me', 'designer', actor], ['Colleague', 'designer', colleague], ['Asha', 'auditor', actor], ['Ravi', 'auditor', colleague]]);
  assert.equal(people.users.length, 5);
  assert.deepEqual(people.layout.auditor.map(({ key }) => key), ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8']);
  for (const [kind, userId, status] of [['designer', colleague, 409], ['auditor', colleague, 400], ['designer', '44444444-4444-4444-8444-444444444444', 400], ['other', third, 400]]) {
    assert.equal((await request({ action: 'add-person', kind, name: 'Again', userId })).status, status, `${kind} ${userId}`);
  }
  assert.equal(changes.length, 0);
  assert.equal((await request({ action: 'add-person', kind: 'designer', name: 'New Designer', userId: third })).status, 201);
  assert.equal((await request({ action: 'add-person', kind: 'auditor', name: 'New Auditor', userId: third })).status, 201);
  assert.deepEqual(changes.map(({ body }) => [body.name, body.parents[0], body.appProperties.quoteStudioRole, body.appProperties.quoteStudioUser]), [
    ['Company Templates & Standards', 'root', 'templates', undefined],
    ['New Designer', 'team', 'designer', third],
    ['01 Current Projects', 'created-2', 'current', undefined],
    ['02 Completed Projects', 'created-2', 'completed', undefined],
    ['New Auditor', 'audits', 'auditor', third]
  ]);
  assert.equal((await request({ action: 'rename', id: 'myCurrent', name: 'Ongoing' })).status, 403);
  assert.equal((await request({ action: 'rename', id: 'myArea', name: 'Me (Senior)' })).status, 200);

  const edited = structuredClone(people.layout);
  edited.names.completed = edited.names.current;
  assert.equal((await request({ action: 'layout', layout: edited })).status, 400);
  edited.names.completed = '02 Completed Projects';
  edited.names.current = '01 Ongoing Projects';
  edited.designer[2].name = '03 Plans';
  edited.designer.push({ name: '09 Extras' }, { key: 'a1', name: '10 Forged key' });
  changes.length = 0;
  const saved = await (await request({ action: 'layout', layout: edited })).json();
  assert.equal(saved.renamed, 3);
  assert.deepEqual(saved.layout.designer[2], { key: 'd3', name: '03 Plans' });
  assert.ok(saved.layout.designer.slice(8).every(({ key }) => /^s[0-9a-f]{12}$/.test(key)));
  assert.deepEqual(layout(), saved.layout);
  assert.deepEqual(changes.map(({ path, body }) => [path.split('/').at(-1), body.name]),
    [['myCurrent', '01 Ongoing Projects'], ['theirCurrent', '01 Ongoing Projects'], ['mySection', '03 Plans']]);

  changes.length = 0;
  assert.equal((await request({ action: 'unit', parent: 'theirCurrent', date: '2026-02-01', client: 'Rao' })).status, 201);
  assert.deepEqual(changes.slice(3, 4).concat(changes.slice(-2)).map(({ body }) => body.name), ['03 Plans', '09 Extras', '10 Forged key']);
});

test('a project moves between Current and Completed only for its Designer or an Admin', async () => {
  const designer = await fixture({ withStructure: true });
  assert.equal((await designer.request({ action: 'complete', id: 'theirProject' })).status, 403);
  assert.equal((await designer.request({ action: 'complete', id: 'mySection' })).status, 400);
  assert.equal((await designer.request({ action: 'reopen', id: 'myProject' })).status, 400);
  assert.equal(designer.changes.length, 0);
  assert.equal((await designer.request({ action: 'complete', id: 'myProject' })).status, 200);
  assert.deepEqual(designer.changes.map(({ path }) => path), ['/drive/v3/files/myProject']);
  const admin = await fixture({ role: 'admin', withStructure: true });
  assert.equal((await admin.request({ action: 'complete', id: 'theirProject' })).status, 409);
});

test('only Admin can configure the Shared Drive, rename others’ files, and trash an item', async () => {
  const designer = await fixture();
  for (const action of ['config', 'connect', 'trash']) {
    assert.equal((await designer.request({ action, id: 'myFile' })).status, 403);
  }
  assert.equal((await designer.request({ action: 'trash', id: 'designs' })).status, 403);
  assert.equal(designer.tokenCount(), 0);
  assert.equal((await (await fixture({ role: null })).request({ action: 'list' })).status, 403);
  assert.equal((await designer.request({ action: 'list' }, null)).status, 401);

  const admin = await fixture({ role: 'admin', folderId: '' });
  assert.deepEqual(await (await admin.request({ action: 'list' })).json(), { connected: false });
  const myDrive = await admin.request({ action: 'connect', id: 'myDrive' });
  assert.equal(myDrive.status, 409);
  assert.match((await myDrive.json()).error, /My Drive/);
  assert.equal((await admin.request({ action: 'connect', id: 'root' })).status, 200);
  assert.deepEqual(await (await admin.request({ action: 'config' })).json(), { folderId: 'root' });
  assert.equal((await admin.request({ action: 'rename', id: 'otherFile', name: 'Updated walkthrough.mp4' })).status, 200);
  assert.equal((await admin.request({ action: 'trash', id: 'otherFile' })).status, 200);
  assert.equal((await admin.request({ action: 'trash', id: 'designs' })).status, 200);
  assert.deepEqual(admin.changes.map(({ path, body }) => [path.split('/').at(-1), body]),
    [['otherFile', { name: 'Updated walkthrough.mp4' }], ['otherFile', { trashed: true }], ['designs', { trashed: true }]]);
});

function browser({ search = '', stored = null, fetchJson, dom = false }) {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const storage = new Map(stored ? [['quoteStudioProjectFilesOAuth', JSON.stringify(stored)]] : []);
  const status = { textContent: '' };
  const listeners = {};
  const content = { innerHTML: '', disabled: false, isConnected: true, parentElement: { querySelector: () => status },
    addEventListener: (type, listener) => { listeners[type] = listener; } };
  const host = () => ({ innerHTML: '', clientWidth: 500, clientHeight: 400, scrollTop: 0, listeners: {},
    classList: { toggle() {} }, querySelector: () => null, querySelectorAll: () => [],
    addEventListener(type, listener) { this.listeners[type] = listener; } });
  const items = host(), selection = host(), audit = host(), queue = host();
  if (dom) {
    content.querySelector = (selector) => ({ '[data-pf-items]': items, '[data-pf-selection]': selection,
      '[data-pf-audit]': audit, '[data-pf-queue]': queue })[selector] || null;
    content.querySelectorAll = () => [];
  }
  const panel = { dataset: {}, querySelector: (selector) => selector.includes('status') ? status : content };
  const designers = { status: { textContent: '' }, listeners: {} };
  designers.content = { innerHTML: '', disabled: false, isConnected: true,
    addEventListener: (type, listener) => { designers.listeners[type] = listener; } };
  const designersPanel = { dataset: {}, querySelector: (selector) => selector.includes('status') ? designers.status : designers.content };
  const page = { assigned: '', replaced: '', views: [], requests: [], puts: [], status, listeners, designers, content, items, selection, audit,
    identity: { user: actor, role: 'admin', workspace: 'real', version: 1 } };
  const context = vm.createContext({
    URLSearchParams, JSON, Array, Uint8Array, Response, AbortController, AbortSignal, DOMException, Error, TypeError, String,
    setTimeout, clearTimeout,
    CSS: { escape: (value) => value },
    FormData: class { constructor(form) { this.form = form; } get(key) { return this.form.values?.[key] ?? null; } },
    crypto: { getRandomValues: (bytes) => bytes.fill(7) },
    queueMicrotask, SETTINGS_PAGES: [['studio', 'Studio'], ['a', 'A'], ['b', 'B']],
    settingsPage: 'studio', pageContent: { querySelector: (selector) => (selector?.includes('designers') ? designersPanel : panel) },
    escapeHtml: (value) => String(value), renderSettings: () => '',
    showView: (view) => { page.views.push(view); },
    location: { origin, pathname: '/', search, hash: '', assign: (url) => { page.assigned = url; } },
    history: { state: null, replaceState: (_state, _title, url) => { page.replaced = url; } },
    sessionStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key) }
  });
  context.window = context;
  context.matchMedia = () => ({ matches: false });
  context.quoteStudioProjectFilesAvailable = () => true;
  vm.runInContext(fs.readFileSync(require.resolve('../web/project-files.js'), 'utf8'), context);
  context.installQuoteStudioProjectFiles({ isAdmin: () => page.identity.role === 'admin', userId:() => page.identity.user,
    workspace:() => page.identity.workspace, role:() => page.identity.role, sessionVersion:() => page.identity.version, client: {
    url: workspace, key: 'public', accessToken: async () => 'signed-in-user',
    fetch: async (url, options) => {
      if (options.method === 'PUT') {
        page.puts.push({ url, name: options.body.name });
        return Response.json({ id: `uploaded-${options.body.name}` });
      }
      const body = JSON.parse(options.body);
      page.requests.push({ body, headers: options.headers, signal: options.signal });
      const result = await fetchJson(body, options);
      return result instanceof Response ? result : Response.json(result);
    }
  } });
  page.context = context;
  page.storage = storage;
  page.settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  return page;
}

test('Connect My Google Drive requests offline access with forced consent', async () => {
  const page = browser({ fetchJson: () => ({ folderId: '', oauthClientId: 'oauth-client' }) });
  page.context.settingsPage = 'project-files-drive';
  page.context.renderSettings();
  await page.settle();
  page.listeners.click({ target: { closest: () => true } });
  const url = new URL(page.assigned);
  assert.equal(`${url.origin}${url.pathname}`, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.match(url.searchParams.get('prompt'), /\bconsent\b/);
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('scope'), 'https://www.googleapis.com/auth/drive.file');
  assert.equal(url.searchParams.get('redirect_uri'), `${origin}/`);
  assert.deepEqual(JSON.parse(page.storage.get('quoteStudioProjectFilesOAuth')),
    { state: url.searchParams.get('state'), redirectUri: `${origin}/` });
});

test('connected Drive settings link to the exact folder and do not request reconnection', async () => {
  const page = browser({ fetchJson: (body) => body.action === 'config'
    ? { folderId: 'actual-root', personal: true, oauthClientId: 'oauth-client' } : {} });
  page.context.settingsPage = 'project-files-drive';
  page.context.renderSettings();
  await page.settle();
  assert.match(page.content.innerHTML, /https:\/\/drive\.google\.com\/drive\/folders\/actual-root/);
  assert.match(page.content.innerHTML, /only if access expires/);
});

test('Project Files embeds the available Site Work photo view without granting auditors access', () => {
  const page = browser({ fetchJson: () => ({ connected: false }) });
  page.context.quoteStudioSiteWorkAvailable = () => true;
  page.context.renderQuoteStudioSiteWork = (photosOnly) => photosOnly ? '<div>Site photos by project</div>' : '';
  assert.match(page.context.renderQuoteStudioProjectFiles(), /Site photos by project/);
  page.context.quoteStudioSiteWorkAvailable = () => false;
  assert.doesNotMatch(page.context.renderQuoteStudioProjectFiles(), /Site photos by project/);
});

test('returning from Google opens Drive settings and exchanges the code once', async () => {
  const stored = { state: 'expected-state', redirectUri: `${origin}/` };
  let connected = false;
  const page = browser({ search: '?code=google-code&state=expected-state&scope=x', stored,
    fetchJson: (body) => {
      if (body.action === 'config') return { folderId: '', oauthClientId: 'oauth-client' };
      if (body.action === 'people') {
        if (!connected) throw new Error('An Admin must connect Project Files under Settings.');
        return { layout: { names: { 'designers-root': 'Designers', current: 'Current', completed: 'Completed', templates: 'Templates',
          'auditors-root': 'Auditors' }, designer: [{ key: 'brief', name: 'Brief' }], auditor: [{ key: 'bank', name: 'Bank' }] },
        folders: [], users: [] };
      }
      connected = true;
      return { folderId: 'made', personal: true };
    } });
  assert.equal(page.replaced, '/');
  assert.equal(page.storage.size, 0);
  page.context.showView('dashboard');
  assert.deepEqual(page.views, ['settings']);
  page.context.renderSettings();
  await page.settle();
  assert.deepEqual(page.requests.map(({ body }) => body).filter(({ action }) => action !== 'people'), [{ action: 'config' },
    { action: 'connect-personal', code: 'google-code', redirectUri: `${origin}/` }]);
  assert.equal(page.requests.find(({ body }) => body.action === 'connect-personal').headers['X-Requested-With'], 'XmlHttpRequest');
  assert.equal(page.status.textContent, 'My Google Drive connected.');
  assert.equal(page.requests.filter(({ body }) => body.action === 'people').length, 2);
  assert.match(page.designers.content.innerHTML, /Add a Designer/);
  page.context.showView('dashboard');
  assert.deepEqual(page.views, ['settings', 'dashboard']);

  const forged = browser({ search: '?code=google-code&state=other', stored, fetchJson: () => ({}) });
  assert.equal(forged.replaced, '');
  forged.context.showView('dashboard');
  assert.deepEqual(forged.views, ['dashboard']);
});

const clickAction = (page, action, id = '') => page.listeners.click({ target: {
  closest: (selector) => selector === '[data-project-files-action]' ? { dataset: { projectFilesAction: action, id } } : null
} });
const selectItem = (page, id) => page.listeners.click({ target: {
  closest: (selector) => selector === '[data-pf-item]' ? { dataset: { pfItem: id } } : null
} });

test('warm folder cache renders before delta and changing folders aborts stale requests', async () => {
  let aborted = false;
  const page = browser({ dom: true, fetchJson: (body, options) => {
    if (body.action === 'list') return { connected: true, rootId: 'root', cursor: 'one', path: [],
      items: body.parent ? [{ id: 'file', name: 'Folder file', folder: false }]
        : [{ id: 'folder', name: 'Cached folder', folder: true }], nextPageToken: null };
    if (body.action === 'delta' && !body.parent) return new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => { aborted = true; reject(new DOMException('Aborted', 'AbortError')); });
    });
    if (body.action === 'delta') return { cursor: 'two', path: [], items: [], removed: [] };
  } });
  page.context.renderQuoteStudioProjectFiles();
  await page.settle();
  clickAction(page, 'open', 'folder');
  await page.settle();
  assert.match(page.items.innerHTML, /Folder file/);
  clickAction(page, 'open');
  await page.settle();
  assert.match(page.items.innerHTML, /Cached folder/);
  assert.match(page.status.textContent, /cached files/i);
  clickAction(page, 'open', 'folder');
  await page.settle();
  assert.equal(aborted, true);
  assert.match(page.items.innerHTML, /Folder file/);
  assert.equal(page.requests.filter(({ body }) => body.action === 'list').length, 2);
});

test('duplicate navigation shares the same in-flight folder request', async () => {
  let finish;
  const page = browser({ dom: true, fetchJson: () => new Promise((resolve) => { finish = resolve; }) });
  page.context.renderQuoteStudioProjectFiles();
  await page.settle();
  clickAction(page, 'open');
  clickAction(page, 'open');
  assert.equal(page.requests.length, 1);
  finish({ connected: true, path: [], items: [] });
  await page.settle();
  assert.match(page.items.innerHTML, /This folder is empty/);
});

test('expired deltas reload and a changed user cannot reuse the previous folder cache', async () => {
  let lists = 0;
  const page = browser({ dom: true, fetchJson: (body) => {
    if (body.action === 'list') return { connected: true, rootId: 'root', cursor: 'one', path: [],
      items: body.parent ? [] : [{ id: 'folder', name: `Folder ${++lists}`, folder: true }], nextPageToken: null };
    if (body.action === 'delta') return Response.json({ error: 'expired' }, { status: 410 });
  } });
  page.context.renderQuoteStudioProjectFiles();
  await page.settle();
  clickAction(page, 'open', 'folder');
  await page.settle();
  clickAction(page, 'open');
  await page.settle();
  assert.match(page.items.innerHTML, /Folder 2/);
  page.identity.user = colleague;
  clickAction(page, 'open');
  await page.settle();
  assert.match(page.items.innerHTML, /Folder 3/);
  assert.equal(page.requests.filter(({ body }) => body.action === 'delta').length, 1);
});

test('audit drafts survive an uncertain save and conflicts require an explicit choice', async () => {
  let remote = { status: 'Not reviewed', notes: '', revision: 0 }, saveCalls = 0;
  const page = browser({ dom: true, fetchJson: (body) => {
    if (body.action === 'list') return { connected: true, path: [], items: [
      { id: 'auditFile', name: 'Bank.pdf', folder: false, canAudit: true }
    ] };
    if (body.action === 'audit-get') return remote;
    if (body.action === 'audit-save') {
      saveCalls++;
      return Response.json({ error: 'Connection interrupted' }, { status: 503 });
    }
  } });
  page.context.renderQuoteStudioProjectFiles();
  await page.settle();
  selectItem(page, 'auditFile');
  assert.match(page.selection.innerHTML, /Review file/);
  clickAction(page, 'audit-selected');
  await page.settle();
  assert.match(page.audit.innerHTML, /Synced/);
  const form = { dataset: { fileForm: 'audit' }, querySelector: (selector) =>
    ({ '[name="status"]': { value: 'Reviewed' }, '[name="notes"]': { value: 'Check total' } })[selector] };
  page.listeners.submit({ preventDefault() {}, target: form });
  await page.settle();
  assert.match(page.audit.innerHTML, /Needs review/);
  assert.equal(saveCalls, 1);
  assert.equal([...page.storage.keys()].filter((key) => key.startsWith('quoteStudioAuditDraft:')).length, 1);
  remote = { status: 'Needs attention', notes: 'Different update', revision: 1 };
  clickAction(page, 'audit-close');
  clickAction(page, 'audit-selected');
  await page.settle();
  assert.match(page.audit.innerHTML, /Different update/);
  assert.match(page.audit.innerHTML, /Overwrite with my draft/);
  assert.equal(saveCalls, 1);
  clickAction(page, 'audit-use-saved');
  assert.match(page.audit.innerHTML, /Synced/);
  assert.equal(page.storage.size, 0);
});

test('a concurrent audit save retains the local draft after a revision conflict', async () => {
  const page = browser({ dom: true, fetchJson: (body) => {
    if (body.action === 'list') return { connected: true, path: [], items: [
      { id: 'auditFile', name: 'Bank.pdf', folder: false, canAudit: true }
    ] };
    if (body.action === 'audit-get') return { status: 'Not reviewed', notes: '', revision: 0 };
    if (body.action === 'audit-save') return Response.json({ error: 'Changed elsewhere' }, { status: 409 });
  } });
  page.context.renderQuoteStudioProjectFiles();
  await page.settle();
  selectItem(page, 'auditFile');
  clickAction(page, 'audit-selected');
  await page.settle();
  page.listeners.submit({ preventDefault() {}, target: { dataset: { fileForm: 'audit' }, querySelector: (selector) =>
    ({ '[name="status"]': { value: 'Reviewed' }, '[name="notes"]': { value: 'My notes' } })[selector] } });
  await page.settle();
  assert.match(page.audit.innerHTML, /Needs review/);
  assert.equal([...page.storage.keys()].filter((key) => key.startsWith('quoteStudioAuditDraft:')).length, 1);
});

test('long lists render a bounded window and keyboard navigation reaches the end', async () => {
  const files = Array.from({ length: 300 }, (_, index) => ({
    id: `file${index}`, name: `File ${String(index).padStart(3, '0')}.pdf`, folder: false
  }));
  const page = browser({ dom: true, fetchJson: () => ({ connected: true, path: [], items: files }) });
  page.context.renderQuoteStudioProjectFiles();
  await page.settle();
  assert.ok((page.items.innerHTML.match(/data-pf-item=/g) || []).length < 100);
  assert.match(page.items.innerHTML, /File 000/);
  page.listeners.keydown({ target: { matches: () => false, closest: (selector) => selector === '[data-pf-items]' },
    key: 'End', preventDefault() {} });
  assert.match(page.items.innerHTML, /File 299/);
  assert.ok((page.items.innerHTML.match(/data-pf-item=/g) || []).length < 100);
});

test('dropping files and nested folders uploads them in one go, keeping the folder tree', async () => {
  const fileEntry = (name, size) => ({ isFile: true, name, file: (resolve) => resolve({ name, size, type: '' }) });
  const dirEntry = (name, children) => ({ isDirectory: true, name, createReader: () => {
    let read = false;
    return { readEntries: (resolve) => { resolve(read ? [] : children); read = true; } };
  } });
  const page = browser({ fetchJson: (body) => ({
    list: { connected: true, path: [], items: [{ id: 'existing', name: 'Site A', folder: true }], nextPageToken: null, admin: false },
    folder: { saved: true, id: `new-${body.name}` },
    upload: { uploadUrl: `https://www.googleapis.com/upload/drive/v3/files?upload_id=${body.name}`, mimeType: 'application/octet-stream' }
  })[body.action] });
  page.context.renderQuoteStudioProjectFiles();
  await page.settle();
  const tree = dirEntry('Site A', [fileEntry('plan.pdf', 10), dirEntry('Renders', [fileEntry('view.mp4', 20)]), dirEntry('Empty', []),
    fileEntry('blank.txt', 0)]);
  const drop = {
    preventDefault() {}, target: { closest: () => null },
    dataTransfer: { types: ['Files'], files: [], items: [{ kind: 'file', webkitGetAsEntry: () => tree },
      { kind: 'file', webkitGetAsEntry: () => fileEntry('notes.txt', 5) }] }
  };
  page.listeners.drop(drop);
  for (let tries = 0; tries < 50 && !/uploaded/.test(page.status.textContent); tries++) await page.settle();

  const sent = page.requests.map(({ body }) => body);
  assert.deepEqual(sent.filter(({ action }) => action === 'folder').map(({ parent, name }) => [parent, name]),
    [['existing', 'Renders'], ['existing', 'Empty']]);
  assert.deepEqual(sent.filter(({ action }) => action === 'upload').map(({ parent, name }) => [name, parent]).sort(),
    [['notes.txt', null], ['plan.pdf', 'existing'], ['view.mp4', 'new-Renders']]);
  assert.deepEqual(page.puts.map(({ name }) => name).sort(), ['notes.txt', 'plan.pdf', 'view.mp4']);
  assert.equal(page.status.textContent, '3 files uploaded with 3 folders; 1 not uploaded (see the upload list).');
  assert.equal(sent.at(-1).action, 'list');
});

test('Settings lists Designer and Auditor folders and saves folder names with their subfolder keys', async () => {
  const { defaultLayout } = await import('../supabase/functions/project-files/handler.mjs');
  const people = { layout: defaultLayout, users: [{ userId: third, label: 'asha.audit', role: 'auditor' }],
    folders: [{ id: 'area', name: 'Me', kind: 'designer', userId: actor }] };
  const page = browser({ fetchJson: (body) => ({
    config: { folderId: 'root' }, people, layout: { layout: body.layout, renamed: 2 }
  })[body.action] });
  page.context.settingsPage = 'project-files-drive';
  page.context.renderSettings();
  await page.settle();
  const { content, status, listeners } = page.designers;
  assert.match(content.innerHTML, /Create Auditor folder/);
  assert.match(content.innerHTML, /Add a user with the Designer role under Settings &gt; Users first|Add a user with the Designer role under Settings > Users first/);
  assert.match(content.innerHTML, /<strong>Me<\/strong><span>Designer · Not an active Designer login/);

  const input = (kind, key, value) => ({ dataset: key ? { key } : {}, value });
  const sections = { designer: [input('designer', 'd1', ' 01 Brief '), input('designer', '', '09 Extras'), input('designer', '', '  ')],
    auditor: [input('auditor', 'a1', '01 Sales')] };
  listeners.submit({ preventDefault() {}, target: {
    dataset: { pfForm: 'layout' }, values: { ...defaultLayout.names, current: ' 01 Ongoing ' },
    querySelectorAll: (selector) => sections[/"(\w+)"/.exec(selector)[1]]
  } });
  await page.settle();
  assert.deepEqual(page.requests.find(({ body }) => body.action === 'layout').body.layout, {
    names: { ...defaultLayout.names, current: '01 Ongoing' },
    designer: [{ key: 'd1', name: '01 Brief' }, { name: '09 Extras' }], auditor: [{ key: 'a1', name: '01 Sales' }]
  });
  assert.equal(status.textContent, 'Folder names saved; 2 folders renamed in Google Drive.');
  assert.match(content.innerHTML, /│       ├── 01 Ongoing\n│       │   └── YYYY-MM-DD – Client/);
});

test('Admins without Designer or Auditor folders are pointed to Folder setup in Settings', async () => {
  const page = browser({ fetchJson: (body) => ({
    list: { connected: true, admin: true, path: [], nextPageToken: null, items: [{ id: 'old', name: 'Old plans', folder: true }] }
  })[body.action] });
  page.context.renderQuoteStudioProjectFiles();
  await page.settle();
  const html = page.context.pageContent.querySelector().querySelector('[data-project-files-content]').innerHTML;
  assert.match(html, /No Designer or Auditor folders yet/);
  assert.match(html, /data-project-files-action="open-setup"/);
  page.listeners.click({ target: { closest: () => ({ dataset: { projectFilesAction: 'open-setup' } }) } });
  assert.equal(page.context.settingsPage, 'project-files-drive');
  assert.deepEqual(page.views, ['settings']);
});

test('in a bucket a Designer creates dated projects through the form and can drop only into standard subfolders', async () => {
  const fileEntry = (name) => ({ isFile: true, name, file: (resolve) => resolve({ name, size: 10, type: '' }) });
  let parentNow = 'current';
  const listings = {
    current: { connected: true, admin: false, canCreateFolder: false, canCreateUnit: true, unitKind: 'designer', canUpload: false,
      nextPageToken: null, reason: 'Use New project.', path: [{ id: 'current', name: '01 Current Projects' }],
      items: [{ id: 'project', name: '2024-03-15 – Mehta Villa', folder: true, unit: true, canRename: true, canAddInto: false, canComplete: true }] },
    project: { connected: true, admin: false, canCreateFolder: false, canUpload: false, nextPageToken: null,
      path: [{ id: 'current', name: '01 Current Projects' }, { id: 'project', name: '2024-03-15 – Mehta Villa' }],
      items: [{ id: 'plans', name: '03 2D Plans & Layouts', folder: true, locked: true, canAddInto: true }] }
  };
  const page = browser({ fetchJson: (body) => {
    if (body.action === 'list') parentNow = body.parent || 'current';
    return ({
      list: listings[parentNow] || listings.current,
      unit: { saved: true, id: 'created', name: `${body.date} – ${body.client}` },
      rename: { saved: true, name: `${body.date} – ${body.client}` },
      upload: { uploadUrl: `https://www.googleapis.com/upload/drive/v3/files?upload_id=${body.name}`, mimeType: 'application/octet-stream' }
    })[body.action];
  } });
  page.context.renderQuoteStudioProjectFiles();
  await page.settle();
  const html = () => page.context.pageContent.querySelector().querySelector('[data-project-files-content]').innerHTML;
  assert.match(html(), /data-project-files-action="new-unit"\s+title="New project" >/);
  assert.doesNotMatch(html(), /data-project-files-action="new-folder"/);
  assert.match(html(), /data-project-files-action="pick-files"\s+title="Upload files" disabled>/);

  let prevented = 0;
  const drop = (tileId) => ({
    preventDefault() { prevented++; },
    target: { closest: () => (tileId ? { dataset: { pfItem: tileId } } : null) },
    dataTransfer: { types: ['Files'], files: [], items: [{ kind: 'file', webkitGetAsEntry: () => fileEntry('plan.pdf') }] }
  });
  for (const tile of [null, 'project']) {
    page.listeners.dragenter(drop(tile));
    page.listeners.drop(drop(tile));
  }
  await page.settle();
  assert.equal(prevented, 0);
  assert.equal(page.requests.filter(({ body }) => body.action === 'upload').length, 0);

  const click = (action) => page.listeners.click({ target: { closest: (selector) => selector === '[data-project-files-action]'
    ? { dataset: { projectFilesAction: action } } : null } });
  const submit = (date, client) => page.listeners.submit({ preventDefault() {}, target: { dataset: { fileForm: 'unit' },
    querySelector: (selector) => ({ value: selector.includes('date') ? date : client }) } });
  click('new-unit');
  submit('2019-06-01', ' Old Bungalow ');
  await page.settle();
  assert.deepEqual(page.requests.filter(({ body }) => body.action === 'unit').map(({ body }) => body),
    [{ action: 'unit', parent: null, date: '2019-06-01', client: 'Old Bungalow' }]);
  assert.equal(page.status.textContent, '“2019-06-01 – Old Bungalow” created with its standard subfolders.');
  submit('2020-01-01', 'Ignored');
  await page.settle();
  assert.equal(page.requests.filter(({ body }) => body.action === 'unit').length, 1);

  page.listeners.click({ target: { closest: (selector) => selector === '[data-project-files-action]' ? { dataset: { projectFilesAction: 'open', id: 'project' } } : null } });
  await page.settle();
  page.listeners.drop(drop('plans'));
  for (let tries = 0; tries < 50 && !/uploaded/.test(page.status.textContent); tries++) await page.settle();
  assert.deepEqual(page.requests.filter(({ body }) => body.action === 'upload').map(({ body }) => [body.name, body.parent]),
    [['plan.pdf', 'plans']]);
});

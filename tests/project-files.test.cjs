'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const origin = 'https://studio.example';
const workspace = 'https://project.example';
const actor = '11111111-1111-4111-8111-111111111111';
const colleague = '22222222-2222-4222-8222-222222222222';
const folderMime = 'application/vnd.google-apps.folder';
const uploadUrl = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=test';
const managed = (id, name, owner, parent = 'root', mimeType = 'video/mp4') => ({
  id, name, driveId: 'company-drive', parents: [parent], mimeType,
  appProperties: { quoteStudioOwner: owner, quoteStudioType: 'project-files' }
});

async function fixture({ role = 'designer', folderId = 'root', oauth = false, refreshToken, grant = {} } = {}) {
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
    unmanaged: { id: 'unmanaged', name: 'Existing file', driveId: 'company-drive', parents: ['root'], mimeType: 'video/mp4' }
  };
  const changes = [];
  const grants = [];
  let googleTokens = 0;
  const handle = createProjectFilesHandler({
    url: workspace, publicKey: 'public', serviceKey: 'service', origin,
    ...(oauth ? { oauthClientId: 'oauth-client', oauthClientSecret: 'oauth-secret' } : {}),
    driveToken: async () => { googleTokens++; return 'drive-token'; },
    fetch: async (target, options) => {
      const { origin: host, pathname, searchParams } = new URL(target);
      if (host === 'https://oauth2.googleapis.com') {
        grants.push(Object.fromEntries(options.body));
        return Response.json({ access_token: 'oauth-access', refresh_token: 'offline-access',
          scope: 'https://www.googleapis.com/auth/drive.file', ...grant });
      }
      if (host === workspace) {
        if (pathname.endsWith('/quote_studio_project_files_identity')) {
          assert.equal(options.headers.Authorization, 'Bearer signed-in-user');
          return Response.json(role ? [{ user_id: actor, role }] : []);
        }
        assert.ok(pathname.endsWith('/quote_studio_project_files_config'));
        assert.equal(options.headers.Authorization, 'Bearer service');
        if (options.method === 'POST') {
          assert.equal(options.headers.Prefer, folderId ? 'resolution=merge-duplicates,return=minimal' : 'return=minimal');
          ({ folder_id: folderId, google_refresh_token: refreshToken } = JSON.parse(options.body));
          return new Response(null, { status: 201 });
        }
        return Response.json(folderId ? [{ folder_id: folderId, google_refresh_token: refreshToken }] : []);
      }
      assert.equal(host, 'https://www.googleapis.com');
      assert.equal(options.headers.Authorization, oauth ? 'Bearer oauth-access' : 'Bearer drive-token');
      assert.equal(searchParams.get('supportsAllDrives'), 'true');
      if (options.method !== 'GET') {
        changes.push({ path: pathname, body: JSON.parse(options.body), headers: options.headers });
        if (oauth && options.method === 'POST' && pathname === '/drive/v3/files') return Response.json({ id: 'myDrive' });
        return options.headers['X-Upload-Content-Length']
          ? new Response(null, { headers: { Location: uploadUrl } }) : Response.json({ id: 'changed' });
      }
      if (pathname === '/drive/v3/files') {
        assert.equal(searchParams.get('driveId'), oauth ? null : 'company-drive');
        assert.equal(searchParams.get('corpora'), oauth ? 'user' : 'drive');
        const query = searchParams.get('q');
        const parent = /^'(.+?)' in parents/.exec(query)[1];
        return Response.json({ files: Object.values(items).filter((item) => item.parents?.includes(parent)) });
      }
      if (searchParams.get('alt') === 'media') return new Response('video bytes');
      const item = items[pathname.split('/').at(-1)];
      return item ? Response.json(item) : new Response(null, { status: 404 });
    }
  });
  return {
    changes, grants, tokenCount: () => googleTokens,
    request: (data, token = 'signed-in-user', extraHeaders = {}) => handle(new Request(`${workspace}/functions/v1/project-files`, {
      method: 'POST', headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json', ...extraHeaders },
      body: JSON.stringify(data)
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

test('Designers can read personal Drive files but cannot rename others’ files or trash them', async () => {
  const { request, grants, changes } = await fixture({ folderId: 'myDrive', oauth: true, refreshToken: 'offline-access' });
  const listing = await (await request({ action: 'list' })).json();
  assert.deepEqual(listing.items.map(({ id, canRename }) => [id, canRename]), [['personalFile', false]]);
  assert.equal(grants[0].grant_type, 'refresh_token');
  assert.equal(grants[0].refresh_token, 'offline-access');
  assert.equal((await request({ action: 'rename', id: 'personalFile', name: 'Other.mp4' })).status, 403);
  assert.equal((await request({ action: 'trash', id: 'personalFile' })).status, 403);
  assert.equal(changes.length, 0);
});

test('Designer can browse all managed files and download files but can rename only their own', async () => {
  const { request, changes } = await fixture();
  const root = await (await request({ action: 'list' })).json();
  assert.deepEqual(root.items.map(({ id, canRename }) => [id, canRename]), [['otherFile', false], ['designs', false]]);
  const nested = await (await request({ action: 'list', parent: 'designs' })).json();
  assert.equal(nested.path[0].name, 'Plans');
  assert.equal(nested.items[0].canRename, true);
  assert.deepEqual([root.items[1].folder, root.items[1].size, root.items[0].mine], [true, null, false]);
  assert.deepEqual(['mine', 'size', 'modified', 'mimeType'].map((key) => nested.items[0][key]),
    [true, 2048, '2026-12-01T10:00:00.000Z', 'video/mp4']);
  assert.equal((await request({ action: 'rename', id: 'myFile', name: 'Updated.mp4' })).status, 200);
  assert.deepEqual(changes[0].body, { name: 'Updated.mp4' });
  for (const id of ['otherFile', 'external', 'unmanaged', 'root']) {
    assert.equal((await request({ action: 'rename', id, name: 'Changed' })).status, 403);
  }
  const download = await request({ action: 'download', id: 'otherFile' });
  assert.equal(download.headers.get('Content-Type'), 'application/octet-stream');
  assert.equal(await download.text(), 'video bytes');
  assert.equal((await request({ action: 'download', id: 'external' })).status, 403);
  assert.equal(changes.length, 1);
});

test('folder and upload creation bind ownership to the login and keep Drive credentials server-side', async () => {
  const { request, changes } = await fixture();
  const folder = await request({ action: 'folder', name: 'New project', parent: 'designs', owner: colleague });
  assert.equal(folder.status, 201);
  assert.deepEqual(await folder.json(), { saved: true, id: 'changed' });
  const upload = await request({ action: 'upload', name: 'Walkthrough.mp4', size: 400_000_000, mimeType: 'video/mp4', owner: colleague });
  assert.equal(upload.status, 201);
  assert.deepEqual(await upload.json(), { uploadUrl, mimeType: 'video/mp4' });
  assert.equal(changes[1].headers['X-Upload-Content-Length'], '400000000');
  assert.equal(changes[1].headers.Origin, origin);
  assert.deepEqual(changes.map(({ body }) => body.appProperties.quoteStudioOwner), [actor, actor]);
  assert.deepEqual(changes.map(({ body }) => body.parents), [['designs'], ['root']]);
  assert.equal((await request({ action: 'upload', name: 'Empty.mp4', size: 0 })).status, 400);
  assert.equal(changes.length, 2);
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

function browser({ search = '', stored = null, fetchJson }) {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const storage = new Map(stored ? [['quoteStudioProjectFilesOAuth', JSON.stringify(stored)]] : []);
  const status = { textContent: '' };
  const listeners = {};
  const content = { innerHTML: '', disabled: false, isConnected: true, parentElement: { querySelector: () => status },
    addEventListener: (type, listener) => { listeners[type] = listener; } };
  const panel = { dataset: {}, querySelector: (selector) => selector.includes('status') ? status : content };
  const page = { assigned: '', replaced: '', views: [], requests: [], puts: [], status, listeners };
  const context = vm.createContext({
    URLSearchParams, JSON, Array, Uint8Array, Response, AbortSignal, Error, TypeError, String,
    crypto: { getRandomValues: (bytes) => bytes.fill(7) },
    queueMicrotask, SETTINGS_PAGES: [['studio', 'Studio'], ['a', 'A'], ['b', 'B']],
    settingsPage: 'studio', pageContent: { querySelector: () => panel },
    escapeHtml: (value) => String(value), renderSettings: () => '',
    showView: (view) => { page.views.push(view); },
    location: { origin, pathname: '/', search, hash: '', assign: (url) => { page.assigned = url; } },
    history: { state: null, replaceState: (_state, _title, url) => { page.replaced = url; } },
    sessionStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key) }
  });
  context.window = context;
  context.quoteStudioProjectFilesAvailable = () => true;
  vm.runInContext(fs.readFileSync(require.resolve('../web/project-files.js'), 'utf8'), context);
  context.installQuoteStudioProjectFiles({ isAdmin: () => true, client: {
    url: workspace, key: 'public', accessToken: async () => 'signed-in-user',
    fetch: async (url, options) => {
      if (options.method === 'PUT') {
        page.puts.push({ url, name: options.body.name });
        return Response.json({ id: `uploaded-${options.body.name}` });
      }
      const body = JSON.parse(options.body);
      page.requests.push({ body, headers: options.headers });
      return Response.json(fetchJson(body));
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

test('returning from Google opens Drive settings and exchanges the code once', async () => {
  const stored = { state: 'expected-state', redirectUri: `${origin}/` };
  const page = browser({ search: '?code=google-code&state=expected-state&scope=x', stored,
    fetchJson: (body) => body.action === 'config' ? { folderId: '', oauthClientId: 'oauth-client' } : { folderId: 'made', personal: true } });
  assert.equal(page.replaced, '/');
  assert.equal(page.storage.size, 0);
  page.context.showView('dashboard');
  assert.deepEqual(page.views, ['settings']);
  page.context.renderSettings();
  await page.settle();
  assert.deepEqual(page.requests.map(({ body }) => body), [{ action: 'config' },
    { action: 'connect-personal', code: 'google-code', redirectUri: `${origin}/` }]);
  assert.equal(page.requests[1].headers['X-Requested-With'], 'XmlHttpRequest');
  assert.equal(page.status.textContent, 'My Google Drive connected.');
  page.context.showView('dashboard');
  assert.deepEqual(page.views, ['settings', 'dashboard']);

  const forged = browser({ search: '?code=google-code&state=other', stored, fetchJson: () => ({}) });
  assert.equal(forged.replaced, '');
  forged.context.showView('dashboard');
  assert.deepEqual(forged.views, ['dashboard']);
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

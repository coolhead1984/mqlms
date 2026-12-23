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

async function fixture({ role = 'designer', folderId = 'root' } = {}) {
  const { createProjectFilesHandler } = await import('../supabase/functions/project-files/handler.mjs');
  const items = {
    root: { id: 'root', mimeType: folderMime, driveId: 'company-drive', capabilities: { canAddChildren: true } },
    myDrive: { id: 'myDrive', mimeType: folderMime, capabilities: { canAddChildren: true } },
    myFile: managed('myFile', 'Render.mp4', actor, 'designs'),
    otherFile: managed('otherFile', 'Walkthrough.mp4', colleague),
    designs: managed('designs', 'Plans', colleague, 'root', folderMime),
    external: managed('external', 'External.mp4', actor, 'externalFolder'),
    externalFolder: managed('externalFolder', 'Unconnected', actor, 'elsewhere', folderMime),
    elsewhere: { id: 'elsewhere', mimeType: folderMime, driveId: 'company-drive' },
    unmanaged: { id: 'unmanaged', name: 'Existing file', driveId: 'company-drive', parents: ['root'], mimeType: 'video/mp4' }
  };
  const changes = [];
  let googleTokens = 0;
  const handle = createProjectFilesHandler({
    url: workspace, publicKey: 'public', serviceKey: 'service', origin,
    driveToken: async () => { googleTokens++; return 'drive-token'; },
    fetch: async (target, options) => {
      const { origin: host, pathname, searchParams } = new URL(target);
      if (host === workspace) {
        if (pathname.endsWith('/quote_studio_project_files_identity')) {
          assert.equal(options.headers.Authorization, 'Bearer signed-in-user');
          return Response.json(role ? [{ user_id: actor, role }] : []);
        }
        assert.ok(pathname.endsWith('/quote_studio_project_files_config'));
        assert.equal(options.headers.Authorization, 'Bearer service');
        if (options.method === 'POST') {
          ({ folder_id: folderId } = JSON.parse(options.body));
          assert.equal(options.headers.Prefer, 'resolution=merge-duplicates,return=minimal');
          return new Response(null, { status: 201 });
        }
        return Response.json(folderId ? [{ folder_id: folderId }] : []);
      }
      assert.equal(host, 'https://www.googleapis.com');
      assert.equal(options.headers.Authorization, 'Bearer drive-token');
      assert.equal(searchParams.get('supportsAllDrives'), 'true');
      if (options.method !== 'GET') {
        changes.push({ path: pathname, body: JSON.parse(options.body), headers: options.headers });
        return options.headers['X-Upload-Content-Length']
          ? new Response(null, { headers: { Location: uploadUrl } }) : Response.json({ id: 'changed' });
      }
      if (pathname === '/drive/v3/files') {
        assert.equal(searchParams.get('driveId'), 'company-drive');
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
    changes, tokenCount: () => googleTokens,
    request: (data, token = 'signed-in-user') => handle(new Request(`${workspace}/functions/v1/project-files`, {
      method: 'POST', headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }))
  };
}

test('Designer can browse all managed files and download files but can rename only their own', async () => {
  const { request, changes } = await fixture();
  const root = await (await request({ action: 'list' })).json();
  assert.deepEqual(root.items.map(({ id, canRename }) => [id, canRename]), [['otherFile', false], ['designs', false]]);
  const nested = await (await request({ action: 'list', parent: 'designs' })).json();
  assert.equal(nested.path[0].name, 'Plans');
  assert.equal(nested.items[0].canRename, true);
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

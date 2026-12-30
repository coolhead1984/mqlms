'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createHash } = require('node:crypto');

const origin = 'https://studio.example';
const workspace = 'https://project.example';
const actor = '11111111-1111-4111-8111-111111111111';
const storage = '22222222-2222-4222-8222-222222222222';
const fileId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const category = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const token = 'a'.repeat(64);
const folderMime = 'application/vnd.google-apps.folder';
const photo = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]);
const pdf = Buffer.from('%PDF-1.4 example');

async function fixture({ role = 'site_engineer', personal = false } = {}) {
  const { createPortalFilesHandler } = await import('../supabase/functions/portal-files/handler.mjs');
  const state = { role, assigned:true, link:true, shared:false, records:new Map(), items:new Map(),
    folder:null, createdFolders:0, createdFiles:0, calls:[], oauth:0, revokeOnDownload:false,
    revokeOnFinish:false, failAfterUpload:false, sequence:0 };
  const handle = createPortalFilesHandler({
    url:workspace, publicKey:'public', serviceKey:'service', origin, oauthClientId:'client', oauthClientSecret:'secret',
    driveToken:async () => 'drive-token',
    fetch:async (target, options) => {
      const url = new URL(target);
      state.calls.push({url:target, method:options.method});
      if (url.origin === 'https://oauth2.googleapis.com') {
        state.oauth++;
        return Response.json({access_token:'oauth-token'});
      }
      if (url.origin === workspace) {
        const key = url.pathname.split('/').at(-1);
        const params = options.body ? JSON.parse(options.body) : {};
        const privileged = options.headers.Authorization === 'Bearer service';
        const denied = () => Response.json({code:'42501',message:'Denied'}, {status:403});
        if (key === 'quote_studio_current_role') return Response.json(state.role);
        if (key === 'quote_studio_context') return Response.json('real');
        if (key === 'quote_studio_portal_storage_identity') {
          if (!state.assigned || params.p_project_id !== 'project') return denied();
          return Response.json({userId:actor,role:state.role,projectName:'House'});
        }
        assert.ok(privileged);
        if (key === 'quote_studio_project_files_config') return Response.json([{
          folder_id:'root', ...(personal ? {google_refresh_token:'refresh'} : {})
        }]);
        if (key === 'quote_studio_portal_folder_reserve') {
          if (!state.assigned) return denied();
          state.folder ||= params.p_folder_id;
          return Response.json({folderId:state.folder,storageId:storage});
        }
        if (key === 'quote_studio_portal_file_reserve') {
          if (!state.assigned) return denied();
          let record = state.records.get(params.p_id);
          if (!record) {
            record = {id:params.p_id,driveId:params.p_drive_id,folderId:state.folder,rootId:'root',
              storageId:storage,mimeType:params.p_mime_type,size:params.p_size,sha256:params.p_sha256,
              projectId:params.p_project_id,kind:params.p_kind,ready:false};
            state.records.set(params.p_id, record);
          } else if (record.sha256 !== params.p_sha256 || record.kind !== params.p_kind) {
            return Response.json({code:'22023',message:'This upload identifier is already in use.'}, {status:400});
          }
          return Response.json({driveId:record.driveId,ready:record.ready});
        }
        if (key === 'quote_studio_portal_file_finish') {
          if (state.revokeOnFinish) state.assigned = false;
          if (!state.assigned) return denied();
          const record = state.records.get(params.p_id);
          record.ready = true;
          if (record.kind === 'photo') state.shared = true;
          return new Response(null, {status:204});
        }
        if (key === 'quote_studio_portal_file_staff_info' || key === 'quote_studio_portal_file_customer_info') {
          const record = state.records.get(params.p_id);
          if (!record?.ready || (key.endsWith('customer_info')
            ? !state.link || params.p_token !== token || !state.shared
            : !state.assigned || (state.role === 'site_engineer' && record.kind !== 'photo'))) return denied();
          return Response.json(record);
        }
        throw new Error(`Unexpected RPC ${key}`);
      }
      assert.equal(url.origin, 'https://www.googleapis.com');
      assert.equal(options.headers.Authorization, personal ? 'Bearer oauth-token' : 'Bearer drive-token');
      if (url.pathname === '/drive/v3/files/generateIds') return Response.json({ids:[`generated-${++state.sequence}`]});
      if (url.pathname === '/drive/v3/files/root') return Response.json({
        id:'root',mimeType:folderMime,capabilities:{canAddChildren:true},...(personal ? {ownedByMe:true} : {driveId:'team'})
      });
      if (url.pathname === '/drive/v3/files' && options.method === 'POST') {
        const item = JSON.parse(options.body);
        state.createdFolders++;
        state.items.set(item.id, {...item,...(personal ? {} : {driveId:'team'})});
        return Response.json({id:item.id});
      }
      if (url.pathname === '/upload/drive/v3/files') {
        const raw = Buffer.from(await options.body.arrayBuffer());
        const first = raw.indexOf('\r\n\r\n') + 4, end = raw.indexOf('\r\n--', first);
        const metadata = JSON.parse(raw.subarray(first, end).toString());
        const dataStart = raw.indexOf('\r\n\r\n', end + 4) + 4;
        const dataEnd = raw.lastIndexOf('\r\n--');
        const bytes = raw.subarray(dataStart, dataEnd);
        state.createdFiles++;
        state.items.set(metadata.id, {...metadata,...(personal ? {} : {driveId:'team'}),size:String(bytes.length),
          sha256Checksum:createHash('sha256').update(bytes).digest('hex'),bytes});
        if (state.failAfterUpload) {
          state.failAfterUpload = false;
          return new Response(null, {status:500});
        }
        return Response.json({id:metadata.id});
      }
      const id = url.pathname.split('/').at(-1), item = state.items.get(id);
      if (!item) return new Response(null, {status:404});
      if (url.searchParams.get('alt') === 'media') {
        if (state.revokeOnDownload) state.link = false;
        return new Response(item.bytes);
      }
      return Response.json(item);
    }
  });
  const upload = (bytes = photo, kind = 'photo', mime = 'image/jpeg', id = fileId) => {
    const form = new FormData();
    form.set('action','upload'); form.set('projectId','project'); form.set('id',id); form.set('kind',kind);
    if (kind === 'photo') form.set('categoryId',category);
    form.set('file',new Blob([bytes], {type:mime}),kind === 'photo' ? 'site.jpg' : 'drawing.pdf');
    return handle(new Request(`${workspace}/functions/v1/portal-files`, {method:'POST',
      headers:{Origin:origin,Authorization:'Bearer signed-in','Content-Length':String(bytes.length + 1000)},body:form}));
  };
  const download = (action, data = {}) => handle(new Request(`${workspace}/functions/v1/portal-files`, {
    method:'POST',headers:{Origin:origin,Authorization:'Bearer signed-in','Content-Type':'application/json'},
    body:JSON.stringify({action,id:fileId,...data})
  }));
  return {state,upload,download};
}

test('site photos use a dedicated verified Drive folder and retry without duplicates', async () => {
  for (const personal of [false, true]) {
    const {state,upload,download} = await fixture({personal});
    assert.equal((await upload()).status, 201);
    assert.equal((await upload()).status, 201);
    assert.equal(state.createdFolders, 1);
    assert.equal(state.createdFiles, 1);
    if (personal) assert.ok(state.oauth >= 2);
    const response = await download('customer-download', {token});
    assert.equal(response.status, 200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), photo);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('Content-Disposition'), 'attachment');
    assert.equal(state.calls.some(({url}) => url.includes(token)), false);
    assert.equal((await upload(Buffer.from([0xff, 0xd8, 0xff, 9, 8, 7]))).status, 400);
  }
});

test('authorized folder provisioning is idempotent and rejects removed assignments', async () => {
  for (const personal of [false, true]) {
    const {state,download} = await fixture({role:'designer', personal});
    const first = await download('provision', {projectId:'project'});
    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), {saved:true});
    assert.equal((await download('provision', {projectId:'project'})).status, 200);
    assert.equal(state.createdFolders, 1);
    const folder = state.items.get(state.folder);
    assert.equal(folder.name, 'Project portal - House');
    assert.deepEqual(folder.parents, ['root']);
    state.assigned = false;
    assert.equal((await download('provision', {projectId:'project'})).status, 403);
  }
});

test('admins receive the verified project folder id for opening in Drive', async () => {
  const {state,download} = await fixture({role:'admin', personal:true});
  const response = await download('provision', {projectId:'project'});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {saved:true, folderId:state.folder});
  assert.equal((await download('provision', {projectId:'project'})).status, 200);
  assert.equal(state.createdFolders, 1);
});

test('ambiguous uploads can be retried without duplicates and removed assignments cannot finalize files', async () => {
  const retried = await fixture();
  retried.state.failAfterUpload = true;
  assert.equal((await retried.upload()).status, 502);
  assert.equal(retried.state.records.get(fileId).ready, false);
  assert.equal((await retried.upload()).status, 201);
  assert.equal(retried.state.createdFiles, 1);
  const revoked = await fixture();
  revoked.state.revokeOnFinish = true;
  assert.equal((await revoked.upload()).status, 403);
  assert.equal(revoked.state.records.get(fileId).ready, false);
  assert.equal((await revoked.download('customer-download', {token})).status, 403);
});

test('uploads enforce assignments, roles and photo signatures before writing to Drive', async () => {
  const {state,upload} = await fixture();
  state.assigned = false;
  assert.equal((await upload()).status, 403);
  assert.equal(state.createdFolders, 0);
  state.assigned = true;
  assert.equal((await upload(pdf, 'document', 'application/pdf')).status, 403);
  assert.equal((await upload(Buffer.from('not an image'))).status, 400);
  assert.equal(state.createdFiles, 0);
});

test('documents require explicit sharing, and revoked or changed files are never downloaded', async () => {
  const {state,upload,download} = await fixture({role:'designer'});
  assert.equal((await upload(pdf, 'document', 'application/pdf')).status, 201);
  assert.equal((await download('customer-download', {token})).status, 403);
  state.shared = true;
  assert.equal((await download('customer-download', {token})).status, 200);
  state.role = 'site_engineer';
  assert.equal((await download('download', {projectId:'project'})).status, 403);
  state.role = 'designer';
  state.revokeOnDownload = true;
  assert.equal((await download('customer-download', {token})).status, 403);
  state.link = true;
  state.revokeOnDownload = false;
  const item = state.items.get(state.records.get(fileId).driveId);
  item.bytes = Buffer.from('%PDF-1.4 altered');
  assert.equal((await download('customer-download', {token})).status, 409);
});

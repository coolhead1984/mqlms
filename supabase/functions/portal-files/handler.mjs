import { RequestError, requestDriveGrant } from '../project-files/handler.mjs';

const google = 'https://www.googleapis.com';
const folderMime = 'application/vnd.google-apps.folder';
const idPattern = /^[A-Za-z0-9_-]{1,200}$/;
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const tokenPattern = /^[0-9a-f]{64}$/;
const maxFileSize = 20000000;
const fields = 'id,name,mimeType,parents,trashed,driveId,appProperties,size,sha256Checksum';

function checkedId(value) {
  if (typeof value !== 'string' || !idPattern.test(value)) throw new RequestError(400, 'Invalid Drive item.');
  return value;
}

function checkedUuid(value) {
  if (typeof value !== 'string' || !uuidPattern.test(value)) throw new RequestError(400, 'Invalid project file identifier.');
  return value.toLowerCase();
}

function mimeFor(file, kind, bytes) {
  const mime = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type)
    ? file.type : 'application/octet-stream';
  const starts = (...expected) => expected.every((value, index) => bytes[index] === value);
  const valid = mime === 'image/jpeg' ? starts(0xff, 0xd8, 0xff)
    : mime === 'image/png' ? starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
    : mime === 'image/webp' ? starts(0x52, 0x49, 0x46, 0x46)
      && [0x57, 0x45, 0x42, 0x50].every((value, index) => bytes[index + 8] === value)
    : mime === 'application/pdf' ? starts(0x25, 0x50, 0x44, 0x46, 0x2d)
    : true;
  if (!valid || (kind === 'photo' && !['image/jpeg', 'image/png', 'image/webp'].includes(mime))) {
    throw new RequestError(400, 'Choose a valid JPEG, PNG or WebP site photo, or a valid document.');
  }
  return mime;
}

export function createPortalFilesHandler({ url, publicKey, serviceKey, origin, driveToken, oauthClientId, oauthClientSecret, fetch: fetchRequest = fetch }) {
  return async (request) => {
    const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
    const reply = (status, data) => Response.json(data, { status, headers });
    if (!url || !publicKey || !serviceKey || !origin) return reply(503, { error: 'Project files are not configured on the server.' });
    if (request.headers.get('Origin') !== origin) return reply(403, { error: 'This application origin is not allowed.' });
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Headers'] = 'authorization, apikey, content-type';
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { error: 'Use POST for project files.' });
    const authorization = request.headers.get('Authorization');
    const supabase = async (path, body, privileged = false) => {
      const response = await fetchRequest(`${url}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          apikey: privileged ? serviceKey : publicKey,
          Authorization: privileged ? `Bearer ${serviceKey}` : authorization,
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {})
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(20000)
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        if (!privileged && response.status === 401) throw new RequestError(401, 'Your session expired. Sign in again.');
        if (detail.code === '42501') throw new RequestError(403, 'Project file access is unavailable or has been revoked.');
        if (['22023', '55000'].includes(detail.code) && typeof detail.message === 'string') {
          throw new RequestError(detail.code === '22023' ? 400 : 409, detail.message);
        }
        throw new RequestError(503, 'Project file database is unavailable. Check that the latest workspace migration is installed.');
      }
      return response.status === 204 ? null : response.json();
    };
    const rpc = (name, body, privileged = false) => supabase(`/rest/v1/rpc/quote_studio_portal_${name}`, body, privileged);
    try {
      const multipart = request.headers.get('Content-Type')?.toLowerCase().startsWith('multipart/form-data;');
      let action, body, file, actor;
      if (multipart) {
        if (!authorization || !/^Bearer \S+$/.test(authorization)) throw new RequestError(401, 'Sign in to upload project files.');
        const [role, workspace] = await Promise.all([
          supabase('/rest/v1/rpc/quote_studio_current_role', {}),
          supabase('/rest/v1/rpc/quote_studio_context', {})
        ]);
        if (workspace !== 'real' || !['admin', 'designer', 'site_engineer'].includes(role)) {
          throw new RequestError(403, 'This account cannot upload project files.');
        }
        const length = Number(request.headers.get('Content-Length'));
        if (!Number.isSafeInteger(length) || length < 1 || length > maxFileSize + 100000) {
          throw new RequestError(413, 'Project files must be no larger than 20 MB.');
        }
        let form;
        try { form = await request.formData(); } catch { throw new RequestError(400, 'Invalid project upload.'); }
        action = form.get('action');
        body = { projectId: form.get('projectId'), id: form.get('id'), kind: form.get('kind'), categoryId: form.get('categoryId') || null };
        file = form.get('file');
        if (action !== 'upload' || typeof body.projectId !== 'string' || !body.projectId || body.projectId.length > 200
          || !['photo', 'document'].includes(body.kind) || !file || typeof file.name !== 'string'
          || typeof file.arrayBuffer !== 'function' || !Number.isSafeInteger(file.size) || file.size < 1 || file.size > maxFileSize
          || !file.name.trim() || file.name.trim().length > 200 || /[\x00-\x1f\x7f]/.test(file.name)) {
          throw new RequestError(400, 'Choose a valid project file up to 20 MB.');
        }
        body.id = checkedUuid(body.id);
        if (body.kind === 'photo') body.categoryId = checkedUuid(body.categoryId);
        else if (body.categoryId !== null) throw new RequestError(400, 'Documents do not have a site photo category.');
        actor = await rpc('storage_identity', { p_project_id: body.projectId });
        if (!actor || !uuidPattern.test(actor.userId)
          || (body.kind === 'photo' && !['admin', 'site_engineer'].includes(actor.role))
          || (body.kind === 'document' && !['admin', 'designer'].includes(actor.role))) {
          throw new RequestError(403, 'You cannot upload this file for this project.');
        }
      } else {
        try { body = await request.json(); } catch { throw new RequestError(400, 'Invalid project file request.'); }
        action = body?.action;
        if (!['download', 'customer-download', 'provision'].includes(action)) throw new RequestError(400, 'Choose a project file action.');
        if (action !== 'provision') body.id = checkedUuid(body.id);
        if (action === 'download' || action === 'provision') {
          if (!authorization || !/^Bearer \S+$/.test(authorization)) throw new RequestError(401, 'Sign in to open project files.');
          if (typeof body.projectId !== 'string' || !body.projectId || body.projectId.length > 200) {
            throw new RequestError(400, 'Choose a project.');
          }
          actor = await rpc('storage_identity', { p_project_id: body.projectId });
          if (!actor || !uuidPattern.test(actor.userId)) throw new RequestError(403, 'Project file access is unavailable.');
        } else if (typeof body.token !== 'string' || !tokenPattern.test(body.token)) {
          throw new RequestError(403, 'This project link is invalid or has been revoked.');
        }
      }

      let info;
      if (action === 'download') {
        info = await rpc('file_staff_info', { p_id: body.id, p_actor: actor.userId }, true);
        if (info?.projectId !== body.projectId) throw new RequestError(403, 'Project file access is unavailable.');
      } else if (action === 'customer-download') {
        info = await rpc('file_customer_info', { p_id: body.id, p_token: body.token }, true);
      }
      const configs = await supabase('/rest/v1/quote_studio_project_files_config?select=folder_id,google_refresh_token&id=eq.true', undefined, true);
      const rootId = configs?.[0]?.folder_id;
      const refreshToken = configs?.[0]?.google_refresh_token;
      if (!rootId) throw new RequestError(409, 'An Admin must connect Project Files under Settings.');
      checkedId(rootId);
      if (info && info.rootId !== rootId) throw new RequestError(409, 'Reconnect the original Project Files folder to open this project.');
      let accessToken;
      if (refreshToken) {
        const credentials = await requestDriveGrant({ fetchRequest, oauthClientId, oauthClientSecret,
          grant: { grant_type: 'refresh_token', refresh_token: refreshToken } });
        accessToken = credentials.access_token;
      } else {
        try { accessToken = await driveToken(); } catch {
          throw new RequestError(503, 'Google Drive authorization failed. Ask an Admin to check the server credentials.');
        }
      }
      if (typeof accessToken !== 'string' || !accessToken) throw new RequestError(503, 'Google Drive authorization failed.');
      const drive = async (path, params = {}, options = {}) => {
        const query = new URLSearchParams(params);
        const response = await fetchRequest(`${google}${path}?${query}`, {
          method: options.method || 'GET',
          headers: { Authorization: `Bearer ${accessToken}`, ...options.headers },
          ...(options.body !== undefined ? { body: options.body } : {}),
          redirect: 'error',
          signal: AbortSignal.timeout(120000)
        });
        if (options.allow?.includes(response.status)) return response;
        if (!response.ok) throw new RequestError(502, `Google Drive rejected the request (${response.status}). Check the Drive connection and permissions.`);
        return response;
      };
      const get = async (id) => {
        const response = await drive(`/drive/v3/files/${checkedId(id)}`, { supportsAllDrives:'true', fields }, { allow:[404] });
        return response.status === 404 ? null : response.json();
      };
      const rootResponse = await drive(`/drive/v3/files/${rootId}`, {
        supportsAllDrives:'true', fields:`${fields},ownedByMe,capabilities(canAddChildren)`
      });
      const root = await rootResponse.json();
      if (root.trashed || root.mimeType !== folderMime || !root.capabilities?.canAddChildren
        || (refreshToken ? root.driveId || !root.ownedByMe : !root.driveId)) {
        throw new RequestError(409, 'The connected Project Files folder is unavailable or cannot accept files.');
      }
      const generateId = async () => {
        const generated = await (await drive('/drive/v3/files/generateIds', { count:'1', space:'drive', type:'files' })).json();
        return checkedId(generated?.ids?.[0]);
      };
      const folderIsValid = (folder, storageId, folderId) => folder?.id === folderId && !folder.trashed
        && folder.mimeType === folderMime && folder.driveId === root.driveId
        && folder.parents?.length === 1 && folder.parents[0] === rootId
        && folder.appProperties?.quoteStudioPortalId === storageId
        && folder.appProperties?.quoteStudioPortalRole === 'project-folder';
      const fileIsValid = (item, expected) => item?.id === expected.driveId && !item.trashed
        && item.driveId === root.driveId && item.parents?.length === 1 && item.parents[0] === expected.folderId
        && item.appProperties?.quoteStudioPortalId === expected.storageId
        && item.appProperties?.quoteStudioPortalFile === expected.id && item.mimeType === expected.mimeType
        && Number(item.size) === expected.size && (!item.sha256Checksum || item.sha256Checksum === expected.sha256);
      const ensureFolder = async () => {
        const folder = await rpc('folder_reserve', {
          p_project_id: body.projectId, p_actor: actor.userId, p_root_id: rootId, p_folder_id: await generateId()
        }, true);
        checkedId(folder?.folderId);
        checkedUuid(folder?.storageId);
        let directory = await get(folder.folderId);
        if (!directory) {
          const created = await drive('/drive/v3/files', { supportsAllDrives:'true', fields:'id' }, {
            method:'POST', allow:[409], headers:{ 'Content-Type':'application/json' },
            body:JSON.stringify({ id:folder.folderId, name:`Project portal - ${String(actor.projectName || '').slice(0, 120)}`,
              parents:[rootId], mimeType:folderMime,
              appProperties:{ quoteStudioPortalId:folder.storageId, quoteStudioPortalRole:'project-folder' } })
          });
          if (!created.ok && created.status !== 409) throw new RequestError(502, 'The project folder could not be created.');
          directory = await get(folder.folderId);
        }
        if (!folderIsValid(directory, folder.storageId, folder.folderId)) {
          throw new RequestError(409, 'The project Drive folder could not be verified. Ask an Admin to check its location.');
        }
        return folder;
      };
      if (action === 'provision') {
        const folder = await ensureFolder();
        return reply(200, { saved:true, ...(actor.role === 'admin' ? { folderId:folder.folderId } : {}) });
      }

      if (action === 'upload') {
        const bytes = await file.arrayBuffer();
        if (bytes.byteLength !== file.size) throw new RequestError(400, 'The selected file could not be read completely.');
        const mimeType = mimeFor(file, body.kind, new Uint8Array(bytes, 0, Math.min(12, bytes.byteLength)));
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        const sha256 = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
        const folder = await ensureFolder();
        const saved = await rpc('file_reserve', {
          p_project_id:body.projectId, p_actor:actor.userId, p_id:body.id, p_drive_id:await generateId(),
          p_kind:body.kind, p_name:file.name.trim(), p_mime_type:mimeType, p_size:file.size,
          p_sha256:sha256, p_category_id:body.categoryId
        }, true);
        const expected = { id:body.id, driveId:checkedId(saved?.driveId), folderId:folder.folderId,
          storageId:folder.storageId, mimeType, size:file.size, sha256 };
        let item = await get(expected.driveId);
        if (!item) {
          const boundary = `mqlms_${crypto.randomUUID().replace(/-/g, '')}`;
          const metadata = JSON.stringify({ id:expected.driveId, name:file.name.trim(), mimeType, parents:[folder.folderId],
            appProperties:{ quoteStudioPortalId:folder.storageId, quoteStudioPortalFile:body.id } });
          const upload = new Blob([`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`,
            `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`, bytes, `\r\n--${boundary}--\r\n`]);
          await drive('/upload/drive/v3/files', { supportsAllDrives:'true', uploadType:'multipart', fields:'id' }, {
            method:'POST', allow:[409], headers:{ 'Content-Type':`multipart/related; boundary=${boundary}` }, body:upload
          });
          item = await get(expected.driveId);
        }
        if (!fileIsValid(item, expected)) throw new RequestError(409, 'The uploaded file could not be verified. Retry the same upload.');
        await rpc('file_finish', { p_id:body.id, p_actor:actor.userId }, true);
        return reply(201, { saved:true, id:body.id });
      }

      if (!info || !uuidPattern.test(info.storageId) || !uuidPattern.test(info.id)
        || !idPattern.test(info.driveId) || !idPattern.test(info.folderId)
        || !Number.isSafeInteger(info.size) || info.size < 1 || info.size > maxFileSize
        || typeof info.sha256 !== 'string' || !tokenPattern.test(info.sha256)) {
        throw new RequestError(503, 'Project file metadata is invalid.');
      }
      const folder = await get(info.folderId);
      if (!folderIsValid(folder, info.storageId, info.folderId) || !fileIsValid(await get(info.driveId), info)) {
        throw new RequestError(409, 'The project file is missing or has changed in Google Drive.');
      }
      const media = await drive(`/drive/v3/files/${info.driveId}`, { supportsAllDrives:'true', alt:'media' });
      if (!media.body) throw new RequestError(502, 'Google Drive returned an empty file.');
      const reader = media.body.getReader(), chunks = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > info.size) {
          await reader.cancel();
          throw new RequestError(409, 'The project file changed in Google Drive.');
        }
        chunks.push(value);
      }
      if (total !== info.size) throw new RequestError(409, 'The project file changed in Google Drive.');
      const bytes = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      if (Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('') !== info.sha256) {
        throw new RequestError(409, 'The project file changed in Google Drive.');
      }
      const current = action === 'download'
        ? await rpc('file_staff_info', { p_id:body.id, p_actor:actor.userId }, true)
        : await rpc('file_customer_info', { p_id:body.id, p_token:body.token }, true);
      if (!current || ['id','driveId','folderId','rootId','storageId','sha256','size']
        .some((key) => current[key] !== info[key])) {
        throw new RequestError(403, 'Project file access is unavailable or has been revoked.');
      }
      return new Response(bytes, { status:200, headers:{ ...headers,
        'Content-Type':'application/octet-stream', 'Content-Disposition':'attachment',
        'X-Content-Type-Options':'nosniff', 'Content-Security-Policy':"default-src 'none'; sandbox"
      } });
    } catch (error) {
      if (error instanceof RequestError) return reply(error.status, { error:error.message });
      console.error('Project file request failed:', error instanceof Error ? error.name : 'unknown error');
      return reply(503, { error:'Project files could not be reached. Check the connection and retry.' });
    }
  };
}

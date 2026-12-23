const google = 'https://www.googleapis.com';
const folderMime = 'application/vnd.google-apps.folder';
const configPath = '/rest/v1/quote_studio_project_files_config';
const properties = "appProperties has { key='quoteStudioType' and value='project-files' }";
const fields = 'id,name,mimeType,parents,trashed,driveId,appProperties';
const idPattern = /^[A-Za-z0-9_-]{1,200}$/;
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const actions = ['config', 'connect', 'list', 'folder', 'upload', 'rename', 'trash', 'download'];

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function checkedId(value) {
  if (typeof value !== 'string' || !idPattern.test(value)) throw new RequestError(400, 'Enter a valid Google Drive item ID.');
  return value;
}

function checkedName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || name.length > 200 || name === '.' || name === '..' || /[\\/\x00-\x1f\x7f]/.test(name)) {
    throw new RequestError(400, 'Enter a name of 1–200 characters without slashes or control characters.');
  }
  return name;
}

export function createProjectFilesHandler({ url, publicKey, serviceKey, origin, driveToken, fetch: fetchRequest = fetch }) {
  return async (request) => {
    const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
    const reply = (status, data) => Response.json(data, { status, headers });
    if (!url || !publicKey || !serviceKey || !origin) return reply(503, { error: 'Project Files is not configured on the server.' });
    if (request.headers.get('Origin') !== origin) return reply(403, { error: 'This application origin is not allowed.' });
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Headers'] = 'authorization, apikey, content-type';
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { error: 'Use POST for Project Files.' });
    const authorization = request.headers.get('Authorization');
    if (!authorization || !/^Bearer \S+$/.test(authorization)) return reply(401, { error: 'Sign in to open Project Files.' });

    const supabase = async (path, body, privileged = false) => {
      const response = await fetchRequest(`${url}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          apikey: privileged ? serviceKey : publicKey,
          Authorization: privileged ? `Bearer ${serviceKey}` : authorization,
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(path === configPath ? { Prefer: 'resolution=merge-duplicates,return=minimal' } : {})
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(15000)
      });
      if (response.status === 401 && !privileged) throw new RequestError(401, 'Your session expired. Sign in again.');
      if (!response.ok) throw new RequestError(503, 'Project Files database is unavailable. Check that the latest workspace migration is installed.');
      return response.status === 204 || (path === configPath && body !== undefined) ? null : response.json();
    };

    let body;
    try { body = await request.json(); } catch { return reply(400, { error: 'Invalid Project Files request.' }); }
    if (!body || !actions.includes(body.action)) return reply(400, { error: 'Choose a Project Files action.' });

    try {
      const identities = await supabase('/rest/v1/rpc/quote_studio_project_files_identity', {});
      const actor = identities.length === 1 ? identities[0] : null;
      if (!actor || !uuidPattern.test(actor.user_id) || !['admin', 'designer'].includes(actor.role)) {
        throw new RequestError(403, 'Only real-workspace Admins and Designers can open Project Files.');
      }
      const admin = actor.role === 'admin';
      if (['config', 'connect', 'trash'].includes(body.action) && !admin) {
        throw new RequestError(403, 'Only an Admin can perform this action.');
      }

      const configs = await supabase(`${configPath}?select=folder_id&id=eq.true`, undefined, true);
      const folderId = configs[0]?.folder_id || '';
      if (body.action === 'config') return reply(200, { folderId });
      const rootId = body.action === 'connect' ? checkedId(body.id) : folderId;
      if (!rootId && body.action === 'list') return reply(200, { connected: false });
      if (!rootId) throw new RequestError(409, 'An Admin must connect Project Files under Settings.');

      let token;
      try { token = await driveToken(); } catch {
        throw new RequestError(503, 'Google Drive authorization failed. Ask an Admin to check the server credentials.');
      }
      const drive = async (path, params, { method = 'GET', metadata, extraHeaders, streaming = false } = {}) => {
        const query = new URLSearchParams({ supportsAllDrives: 'true', ...params });
        const response = await fetchRequest(`${google}${path}?${query}`, {
          method, headers: {
            Authorization: `Bearer ${token}`,
            ...(metadata ? { 'Content-Type': 'application/json' } : {}),
            ...extraHeaders
          },
          ...(metadata ? { body: JSON.stringify(metadata) } : {}),
          redirect: 'error',
          ...(!streaming ? { signal: AbortSignal.timeout(20000) } : {})
        });
        if (response.status === 404) throw new RequestError(404, 'The Drive item is missing or not shared with the app.');
        if (!response.ok) throw new RequestError(502, `Google Drive rejected the request (${response.status}). Check the Shared Drive connection and permissions.`);
        return response;
      };
      const get = async (id, selection = fields) => (await drive(`/drive/v3/files/${checkedId(id)}`, { fields: selection })).json();
      const root = await get(rootId, `${fields},capabilities(canAddChildren)`);
      if (root.trashed || root.mimeType !== folderMime) {
        throw new RequestError(409, 'That link is not an active Google Drive folder. Paste the link of a folder, not a file.');
      }
      if (!root.driveId) {
        throw new RequestError(409, 'That folder is in My Drive. Create the folder inside a Shared Drive (Google Drive > Shared drives) and connect that one.');
      }
      if (!root.capabilities?.canAddChildren) {
        throw new RequestError(409, 'The service account cannot add files to that Shared Drive. Make it a Content manager under Manage members.');
      }
      if (body.action === 'connect') {
        await supabase(configPath, { id: true, folder_id: rootId }, true);
        return reply(200, { folderId: rootId });
      }

      const managed = (item) => item.driveId === root.driveId && !item.trashed
        && item.appProperties?.quoteStudioType === 'project-files' && uuidPattern.test(item.appProperties?.quoteStudioOwner);
      const chainToRoot = async (id) => {
        const chain = [];
        for (let next = id; next !== rootId;) {
          if (chain.length >= 100 || chain.some((item) => item.id === next)) throw new RequestError(403, 'This item is outside Project Files.');
          const item = await get(next);
          if (!managed(item) || item.parents?.length !== 1 || (chain.length && item.mimeType !== folderMime)) {
            throw new RequestError(403, 'This item is outside Project Files.');
          }
          chain.push(item);
          [next] = item.parents;
        }
        return chain;
      };
      const itemView = (item) => ({
        id: item.id, name: item.name, folder: item.mimeType === folderMime,
        canRename: admin || item.appProperties?.quoteStudioOwner === actor.user_id
      });
      const children = async (id, options = {}, managedOnly = true) => (await drive('/drive/v3/files', {
        q: `'${checkedId(id)}' in parents and trashed = false${managedOnly ? ` and ${properties}` : ''}`,
        corpora: 'drive', driveId: root.driveId, includeItemsFromAllDrives: 'true',
        fields: `nextPageToken,incompleteSearch,files(${fields})`, ...options
      })).json();

      if (['list', 'folder', 'upload'].includes(body.action)) {
        const parent = body.parent == null ? rootId : checkedId(body.parent);
        const chain = await chainToRoot(parent);
        if (chain.length && chain[0].mimeType !== folderMime) throw new RequestError(400, 'Choose a folder.');
        if (body.action === 'list') {
          if (body.pageToken != null && (typeof body.pageToken !== 'string' || body.pageToken.length > 8192)) {
            throw new RequestError(400, 'Invalid page token. Reload the folder.');
          }
          const result = await children(parent, { pageSize: '100', orderBy: 'folder,name_natural',
            ...(body.pageToken ? { pageToken: body.pageToken } : {}) });
          if (result.incompleteSearch) throw new RequestError(502, 'Google Drive returned an incomplete folder listing. Try again.');
          return reply(200, { connected: true, path: chain.reverse().map(itemView), items: result.files.filter(managed).map(itemView),
            nextPageToken: result.nextPageToken || null, admin });
        }
        const metadata = {
          name: checkedName(body.name), parents: [parent],
          appProperties: { quoteStudioOwner: actor.user_id, quoteStudioType: 'project-files' }
        };
        if (body.action === 'folder') {
          await drive('/drive/v3/files', { fields: 'id' }, { method: 'POST', metadata: { ...metadata, mimeType: folderMime } });
          return reply(201, { saved: true });
        }
        if (!Number.isSafeInteger(body.size) || body.size < 1 || body.size > 5 * 1024 ** 4) {
          throw new RequestError(400, 'Choose a nonempty file within Google Drive’s 5 TB limit.');
        }
        const mimeType = typeof body.mimeType === 'string' && /^[a-z0-9][a-z0-9.+_-]{0,80}\/[a-z0-9][a-z0-9.+_-]{0,80}$/i.test(body.mimeType)
          && !/^application\/vnd\.google-apps\./i.test(body.mimeType) ? body.mimeType : 'application/octet-stream';
        const upload = await drive('/upload/drive/v3/files', { uploadType: 'resumable', fields: 'id' }, {
          method: 'POST', metadata: { ...metadata, mimeType },
          extraHeaders: { Origin: origin, 'X-Upload-Content-Type': mimeType, 'X-Upload-Content-Length': String(body.size) }
        });
        const uploadUrl = upload.headers.get('Location');
        if (!uploadUrl || !/^https:\/\/www\.googleapis\.com\/(?:resumable\/)?upload\/drive\/v3\/files\?/.test(uploadUrl)) {
          throw new RequestError(502, 'Google Drive did not return a valid upload session.');
        }
        return reply(201, { uploadUrl, mimeType });
      }

      const [item] = await chainToRoot(checkedId(body.id));
      if (!item) throw new RequestError(403, 'The connected Project Files folder cannot be changed here.');
      const path = `/drive/v3/files/${item.id}`;
      if (body.action === 'rename') {
        if (!itemView(item).canRename) throw new RequestError(403, 'Designers can only rename their own files and folders.');
        await drive(path, { fields: 'id' }, { method: 'PATCH', metadata: { name: checkedName(body.name) } });
        return reply(200, { saved: true });
      }
      if (body.action === 'trash') {
        // Drive trashes a folder's descendants with it.
        await drive(path, { fields: 'id' }, { method: 'PATCH', metadata: { trashed: true } });
        return reply(200, { saved: true });
      }
      if (item.mimeType === folderMime) throw new RequestError(400, 'Choose a file to download.');
      const download = await drive(path, { alt: 'media' }, { streaming: true });
      return new Response(download.body, { headers: {
        ...headers, 'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff'
      } });
    } catch (error) {
      if (error instanceof RequestError) return reply(error.status, { error: error.message });
      console.error('Unexpected Project Files request failure', error?.name);
      return reply(502, { error: 'Project Files request failed. Check your connection and try again.' });
    }
  };
}

const google = 'https://www.googleapis.com';
const driveFileScope = 'https://www.googleapis.com/auth/drive.file';
const folderMime = 'application/vnd.google-apps.folder';
const configPath = '/rest/v1/quote_studio_project_files_config';
const properties = "appProperties has { key='quoteStudioType' and value='project-files' }";
const fields = 'id,name,mimeType,parents,trashed,driveId,appProperties,size,modifiedTime,md5Checksum,hasThumbnail,thumbnailVersion';
const idPattern = /^[A-Za-z0-9_-]{1,200}$/;
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const actions = ['config', 'connect', 'connect-personal', 'list', 'delta', 'folder', 'unit', 'upload', 'rename', 'trash', 'download',
  'thumbnail', 'audit-get', 'audit-save', 'complete', 'reopen', 'people', 'add-person', 'layout'];
const adminActions = ['config', 'connect', 'connect-personal', 'trash', 'people', 'add-person', 'layout'];
// Each team member gets an area folder (quoteStudioRole = the login role) under the team's top folder. Inside it they
// create "date – client" unit folders that receive the Admin-defined section subfolders.
const teams = {
  designer: { root: 'designers-root', unit: 'project', label: 'Designer', create: 'New project' },
  auditor: { root: 'auditors-root', unit: 'audit', label: 'Auditor', create: 'New period' }
};
// Structure folders carry a server-set quoteStudioRole; their names come from the Admin's folder layout in Settings.
const structureRoles = ['designers-root', 'current', 'completed', 'templates', 'auditors-root'];
const lockedRoles = new Set([...structureRoles, 'designer', 'auditor', 'section']);
const unitRoles = new Set(['project', 'audit']);
const sectionDefaults = {
  designer: ['01 Brief & Site Measurements', '02 Concepts & Moodboards', '03 2D Plans & Layouts', '04 3D Views & Walkthrough Videos',
    '05 Working Drawings', '06 BOQ & Quotations', '07 Site Photos & Progress', '08 Handover & Final Photos'],
  auditor: ['01 Sales Invoices', '02 Purchase Bills & Expenses', '03 Bank Statements', '04 GST Returns', '05 TDS & Statutory',
    '06 Payroll', '07 Agreements & Contracts', '08 Audit Reports & Working Papers']
};
export const defaultLayout = {
  names: {
    'designers-root': 'Designers', current: '01 Current Projects', completed: '02 Completed Projects',
    templates: 'Company Templates & Standards', 'auditors-root': 'Auditors'
  },
  designer: sectionDefaults.designer.map((name, index) => ({ key: `d${index + 1}`, name })),
  auditor: sectionDefaults.auditor.map((name, index) => ({ key: `a${index + 1}`, name }))
};
const sectionKey = /^[a-z][a-z0-9]{0,15}$/;

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function requestDriveGrant({ fetchRequest, oauthClientId, oauthClientSecret, grant }) {
  if (!oauthClientId || !oauthClientSecret) {
    throw new RequestError(503, 'Personal Google Drive OAuth credentials are missing on the server.');
  }
  const response = await fetchRequest('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: oauthClientId, client_secret: oauthClientSecret, ...grant }),
    redirect: 'error', signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) {
    throw new RequestError(503, 'Personal Google Drive authorization failed. Ask an Admin to reconnect the original Google account in Settings.');
  }
  const credentials = await response.json();
  if (typeof credentials.access_token !== 'string' || !credentials.access_token) {
    throw new RequestError(502, 'Google did not return a Drive access token.');
  }
  return credentials;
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

const distinct = (names, message) => {
  if (new Set(names.map((name) => name.toLocaleLowerCase())).size !== names.length) throw new RequestError(400, message);
};

// stored: trust saved section keys. Otherwise keep only keys of the previous layout, so a renamed subfolder
// keeps its key (and its existing Drive folders are renamed) while a new subfolder gets a fresh key.
function checkedLayout(value, previous, stored = false) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RequestError(400, 'Enter the folder names.');
  const names = Object.fromEntries(structureRoles.map((role) => [role, checkedName(value.names?.[role])]));
  distinct([names['designers-root'], names.templates, names['auditors-root']], 'The top-level folder names must be different.');
  distinct([names.current, names.completed], 'The current and completed project folder names must be different.');
  const used = new Set();
  const sections = (kind) => {
    const list = value[kind];
    if (!Array.isArray(list) || !list.length || list.length > 30) {
      throw new RequestError(400, `Enter 1–30 ${teams[kind].label} subfolder names.`);
    }
    const known = new Set((previous?.[kind] || []).map((entry) => entry.key));
    const result = list.map((entry) => {
      const reuse = typeof entry?.key === 'string' && !used.has(entry.key) && (stored ? sectionKey.test(entry.key) : known.has(entry.key));
      if (stored && !reuse) throw new RequestError(400, 'Invalid saved folder layout.');
      const key = reuse ? entry.key : `s${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      used.add(key);
      return { key, name: checkedName(entry?.name) };
    });
    distinct(result.map((entry) => entry.name), `${teams[kind].label} subfolder names must be different from each other.`);
    return result;
  };
  return { names, designer: sections('designer'), auditor: sections('auditor') };
}

const savedLayout = (value) => {
  try { return value ? checkedLayout(value, null, true) : defaultLayout; } catch { return defaultLayout; }
};

// Dated client folders are always named "YYYY-MM-DD – Client"; Designers and Auditors change only the date and client.
function unitName(date, client) {
  const match = typeof date === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) : null;
  const year = Number(match?.[1]);
  if (!match || new Date(Date.UTC(year, match[2] - 1, match[3])).toISOString().slice(0, 10) !== date
    || year < 1990 || year > new Date().getUTCFullYear() + 1) {
    throw new RequestError(400, 'Enter a valid date.');
  }
  const name = typeof client === 'string' ? client.trim().replace(/\s+/g, ' ') : '';
  if (!name || name.length > 150) throw new RequestError(400, 'Enter the client name (up to 150 characters).');
  return checkedName(`${date} – ${name}`);
}

export function createProjectFilesHandler({ url, publicKey, serviceKey, origin, driveToken, oauthClientId, oauthClientSecret,
  fetch: fetchRequest = fetch, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
  return async (request) => {
    const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
    const reply = (status, data) => Response.json(data, { status, headers });
    if (!url || !publicKey || !serviceKey || !origin) return reply(503, { error: 'Project Files is not configured on the server.' });
    if (request.headers.get('Origin') !== origin) return reply(403, { error: 'This application origin is not allowed.' });
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Headers'] = 'authorization, apikey, content-type, x-requested-with';
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { error: 'Use POST for Project Files.' });
    const authorization = request.headers.get('Authorization');
    if (!authorization || !/^Bearer \S+$/.test(authorization)) return reply(401, { error: 'Sign in to open Project Files.' });

    const supabase = async (path, body, privileged = false, insertOnly = false) => {
      const response = await fetchRequest(`${url}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          apikey: privileged ? serviceKey : publicKey,
          Authorization: privileged ? `Bearer ${serviceKey}` : authorization,
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(path === configPath ? { Prefer: insertOnly ? 'return=minimal' : 'resolution=merge-duplicates,return=minimal' } : {})
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(15000)
      });
      if (response.status === 401 && !privileged) throw new RequestError(401, 'Your session expired. Sign in again.');
      if (insertOnly && response.status === 409) throw new RequestError(409, 'Drive settings changed. Refresh Settings before connecting again.');
      if (!response.ok) throw new RequestError(503, 'Project Files database is unavailable. Check that the latest workspace migration is installed.');
      return response.status === 204 || (path === configPath && body !== undefined) ? null : response.json();
    };

    let body;
    try { body = await request.json(); } catch { return reply(400, { error: 'Invalid Project Files request.' }); }
    if (!body || !actions.includes(body.action)) return reply(400, { error: 'Choose a Project Files action.' });

    try {
      const identities = await supabase('/rest/v1/rpc/quote_studio_project_files_identity', {});
      const actor = identities.length === 1 ? identities[0] : null;
      if (!actor || !uuidPattern.test(actor.user_id) || !['admin', ...Object.keys(teams)].includes(actor.role)) {
        throw new RequestError(403, 'Only real-workspace Admins, Designers and Auditors can open Project Files.');
      }
      const admin = actor.role === 'admin';
      if (adminActions.includes(body.action) && !admin) {
        throw new RequestError(403, 'Only an Admin can perform this action.');
      }

      const configs = await supabase(`${configPath}?select=folder_id,google_refresh_token,folder_layout&id=eq.true`, undefined, true);
      const folderId = configs[0]?.folder_id || '';
      const refreshToken = configs[0]?.google_refresh_token;
      const layout = savedLayout(configs[0]?.folder_layout);
      const personal = Boolean(refreshToken);
      const oauthReady = oauthClientId && oauthClientSecret;
      if (body.action === 'config') {
        return reply(200, { folderId, ...(personal ? { personal } : {}), ...(oauthReady ? { oauthClientId } : {}) });
      }
      const connectingPersonal = body.action === 'connect-personal';
      if (connectingPersonal) {
        if (folderId && !personal) throw new RequestError(409, 'Project Files is already connected to a Shared Drive.');
        if (request.headers.get('X-Requested-With') !== 'XmlHttpRequest' || typeof body.code !== 'string'
          || !body.code || body.code.length > 4096) throw new RequestError(400, 'Start Google sign-in again from Settings.');
        if (typeof body.redirectUri !== 'string' || body.redirectUri.length > 2000 || /[?#\s]/.test(body.redirectUri)
          || !(body.redirectUri === origin || body.redirectUri.startsWith(`${origin}/`))) {
          throw new RequestError(400, 'Start Google sign-in again from Settings.');
        }
      }
      if (personal && body.action === 'connect') throw new RequestError(409, 'Project Files is already connected to My Drive.');
      let rootId = body.action === 'connect' ? checkedId(body.id) : folderId;
      if (!rootId && !connectingPersonal) {
        if (body.action === 'list') return reply(200, { connected: false });
        throw new RequestError(409, 'An Admin must connect Project Files under Settings.');
      }

      let token;
      let newRefreshToken;
      if (personal || connectingPersonal) {
        const grant = connectingPersonal
          ? { grant_type: 'authorization_code', code: body.code, redirect_uri: body.redirectUri }
          : { grant_type: 'refresh_token', refresh_token: refreshToken };
        const credentials = await requestDriveGrant({ fetchRequest, oauthClientId, oauthClientSecret, grant });
        token = credentials.access_token;
        if (connectingPersonal) {
          if (!String(credentials.scope || '').split(' ').includes(driveFileScope)) {
            throw new RequestError(403, 'Allow the requested Project Files access in the Google consent screen.');
          }
          newRefreshToken = credentials.refresh_token;
          if (typeof newRefreshToken !== 'string' || !newRefreshToken) {
            throw new RequestError(409, 'Google did not grant offline access. Connect My Google Drive again and approve every requested permission.');
          }
        }
      } else {
        try { token = await driveToken(); } catch {
          throw new RequestError(503, 'Google Drive authorization failed. Ask an Admin to check the server credentials.');
        }
      }
      const rateLimited = async (response) => response.status === 429 || (response.status === 403
        && (await response.clone().json().catch(() => null))?.error?.errors?.some(
          (entry) => ['rateLimitExceeded', 'userRateLimitExceeded'].includes(entry.reason)) === true);
      const waitForRetry = async (response, attempt) => {
        const retryAfter = Number(response.headers.get('Retry-After'));
        const delay = Math.max(250 * 2 ** attempt, Number.isFinite(retryAfter) ? Math.min(5000, retryAfter * 1000) : 0);
        await new Promise((resolve, reject) => {
          const abort = () => reject(new DOMException('Request canceled', 'AbortError'));
          if (request.signal.aborted) { abort(); return; }
          request.signal.addEventListener('abort', abort, { once: true });
          Promise.resolve().then(() => sleep(delay)).then(resolve, reject)
            .finally(() => request.signal.removeEventListener('abort', abort));
        });
      };
      const drive = async (path, params, { method = 'GET', metadata, extraHeaders, streaming = false } = {}) => {
        const query = new URLSearchParams({ supportsAllDrives: 'true', ...params });
        for (let attempt = 0; ; attempt++) {
          const response = await fetchRequest(`${google}${path}?${query}`, {
            method, headers: {
              Authorization: `Bearer ${token}`,
              ...(metadata ? { 'Content-Type': 'application/json' } : {}),
              ...extraHeaders
            },
            ...(metadata ? { body: JSON.stringify(metadata) } : {}),
            redirect: 'error',
            signal: streaming ? request.signal : AbortSignal.any([request.signal, AbortSignal.timeout(20000)])
          });
          const limited = method === 'GET' ? await rateLimited(response) : response.status === 429;
          if (limited && method === 'GET' && attempt < 3) {
            await waitForRetry(response, attempt);
            continue;
          }
          if (response.status === 404) throw new RequestError(404, 'The Drive item is missing or not shared with the app.');
          if (response.status === 410 || (response.status === 400 && path === '/drive/v3/changes')) {
            throw new RequestError(410, 'The Drive change cursor expired. Refresh the folder.');
          }
          if (limited) throw new RequestError(429, 'Google Drive is busy. Please retry shortly.');
          if (response.status === 401 || response.status === 403) {
            throw new RequestError(403, 'Google Drive access was denied. Check the Drive connection and permissions.');
          }
          if (!response.ok) throw new RequestError(502, `Google Drive rejected the request (${response.status}). Check the Drive connection and permissions.`);
          return response;
        }
      };
      const get = async (id, selection = fields) => (await drive(`/drive/v3/files/${checkedId(id)}`, { fields: selection })).json();
      if (connectingPersonal && !rootId) {
        const created = await (await drive('/drive/v3/files', { fields: 'id' }, {
          method: 'POST', metadata: { name: 'MQLMS Project Files', mimeType: folderMime }
        })).json();
        rootId = checkedId(created.id);
      }
      const root = await get(rootId, `${fields},ownedByMe,capabilities(canAddChildren)`);
      if (root.trashed || root.mimeType !== folderMime) {
        throw new RequestError(409, 'That link is not an active Google Drive folder. Paste the link of a folder, not a file.');
      }
      if (personal || connectingPersonal) {
        if (root.driveId || !root.ownedByMe || !root.capabilities?.canAddChildren) {
          throw new RequestError(409, 'Reconnect with the Google account that owns the Project Files folder.');
        }
      } else if (!root.driveId) {
        throw new RequestError(409, 'That folder is in My Drive. Create the folder inside a Shared Drive (Google Drive > Shared drives) and connect that one.');
      } else if (!root.capabilities?.canAddChildren) {
        throw new RequestError(409, 'The service account cannot add files to that Shared Drive. Make it a Content manager under Manage members.');
      }
      if (connectingPersonal) {
        await supabase(configPath, { id: true, folder_id: rootId, google_refresh_token: newRefreshToken }, true, !folderId);
        return reply(200, { folderId: rootId, personal: true });
      }
      if (body.action === 'connect') {
        await supabase(configPath, { id: true, folder_id: rootId }, true, !folderId);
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
      const roleOf = (item) => item?.appProperties?.quoteStudioRole || '';
      const areaOf = (chain) => chain.find((entry) => Object.hasOwn(teams, roleOf(entry)));
      const ownsArea = (area) => Boolean(area) && roleOf(area) === actor.role && area.appProperties?.quoteStudioUser === actor.user_id;
      // chain is nearest-first from an item up to (not including) the connected root. Designers and Auditors see only
      // their own area (reached through their team's top folder); everything else, including older files, is Admin-only.
      const hidden = (chain) => {
        if (admin || !chain.length) return false;
        const area = areaOf(chain);
        if (area) return !ownsArea(area);
        return !(chain.length === 1 && roleOf(chain[0]) === teams[actor.role]?.root);
      };
      const itemView = (item, ancestors) => {
        const role = roleOf(item);
        const locked = lockedRoles.has(role);
        const unit = unitRoles.has(role);
        const mine = item.appProperties?.quoteStudioOwner === actor.user_id;
        // Admins rename structure folders through the folder layout in Settings, so every copy stays consistent.
        const canRename = unit ? admin || ownsArea(areaOf(ancestors)) : Object.hasOwn(teams, role) ? admin : !locked && (admin || mine);
        return {
          id: item.id, name: item.name, folder: item.mimeType === folderMime, mimeType: item.mimeType || '',
          size: item.mimeType !== folderMime && Number.isSafeInteger(Number(item.size)) ? Number(item.size) : null,
          modified: typeof item.modifiedTime === 'string' ? item.modifiedTime : null,
          checksum: typeof item.md5Checksum === 'string' ? item.md5Checksum : null,
          hasThumbnail: item.hasThumbnail === true,
          thumbnailVersion: typeof item.thumbnailVersion === 'string' ? item.thumbnailVersion : null,
          mine, role, locked, unit, canRename
        };
      };
      const search = async (condition, options = {}) => (await drive('/drive/v3/files', {
        q: `${condition} and trashed = false and ${properties}`,
        ...(personal ? { corpora: 'user' } : { corpora: 'drive', driveId: root.driveId, includeItemsFromAllDrives: 'true' }),
        fields: `nextPageToken,incompleteSearch,files(${fields})`, ...options
      })).json();
      const children = (id, options) => search(`'${checkedId(id)}' in parents`, options);
      const everything = async (condition) => {
        const files = [];
        let pageToken = null;
        do {
          const page = await search(condition, { pageSize: '1000', ...(pageToken ? { pageToken } : {}) });
          if (page.incompleteSearch) throw new RequestError(502, 'Google Drive returned an incomplete folder listing. Try again.');
          files.push(...page.files.filter(managed));
          pageToken = page.nextPageToken;
        } while (pageToken);
        return files;
      };
      const allChildren = (id) => everything(`'${checkedId(id)}' in parents`);
      const createFolder = async (name, parent, appProperties = {}) => {
        const created = await (await drive('/drive/v3/files', { fields: 'id' }, { method: 'POST', metadata: {
          name, parents: [parent], mimeType: folderMime,
          appProperties: { quoteStudioOwner: actor.user_id, quoteStudioType: 'project-files', ...appProperties }
        } })).json();
        if (typeof created?.id !== 'string' || !idPattern.test(created.id)) throw new RequestError(502, 'Google Drive did not return the new folder.');
        return created.id;
      };
      const access = (chain) => {
        const here = roleOf(chain[0]);
        const area = areaOf(chain);
        const own = admin || ownsArea(area);
        const unitKind = (here === 'current' || here === 'completed') && roleOf(chain[1]) === 'designer' ? 'designer'
          : here === 'auditor' ? 'auditor' : '';
        const result = (canCreateFolder, canUpload, reason = '') => ({
          own, canCreateFolder, canUpload, canCreateUnit: Boolean(unitKind) && own, unitKind, reason
        });
        if (unitKind) {
          return result(false, false, own ? `Use ${teams[unitKind].create} to add a folder named by date and client, then add files inside its standard subfolders.`
            : 'You can add items only in your own folder.');
        }
        if (admin) return result(true, true);
        if (!own) {
          return result(false, false, area ? 'You can add items only in your own folder.'
            : `${teams[actor.role].label}s add items only inside their own folder. Ask an Admin to create it in Settings.`);
        }
        if (here === 'designer') return result(false, false, `Open ${layout.names.current} or ${layout.names.completed} and use New project there.`);
        if (unitRoles.has(here)) return result(false, false, 'Open one of the standard subfolders to add files.');
        return result(true, true);
      };
      const createUnit = async (kind, parent, name) => {
        if ((await allChildren(parent)).some((item) => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
          throw new RequestError(409, `“${name}” already exists here. Change the date or client name.`);
        }
        const id = await createFolder(name, parent, { quoteStudioRole: teams[kind].unit });
        for (const section of layout[kind]) {
          await createFolder(section.name, id, { quoteStudioRole: 'section', quoteStudioSection: section.key });
        }
        return id;
      };

      if (body.action === 'layout') {
        const next = checkedLayout(body.layout, layout);
        await supabase(configPath, { id: true, folder_id: folderId, folder_layout: next }, true);
        // Renames every existing copy whose name differs, so saving again also repairs an interrupted earlier save.
        const sectionNames = new Map([...next.designer, ...next.auditor].map(({ key, name }) => [key, name]));
        const pending = [];
        for (const role of [...structureRoles, 'section']) {
          for (const item of await everything(`appProperties has { key='quoteStudioRole' and value='${role}' }`)) {
            const name = role === 'section' ? sectionNames.get(item.appProperties.quoteStudioSection) : next.names[role];
            if (name && item.name !== name) pending.push([item.id, name]);
          }
        }
        for (let start = 0; start < pending.length; start += 8) {
          await Promise.all(pending.slice(start, start + 8).map(([id, name]) => drive(`/drive/v3/files/${checkedId(id)}`, { fields: 'id' },
            { method: 'PATCH', metadata: { name } })));
        }
        return reply(200, { layout: next, renamed: pending.length });
      }

      if (body.action === 'people' || body.action === 'add-person') {
        const topLevel = (await allChildren(rootId)).filter((item) => item.mimeType === folderMime);
        const users = (await supabase('/rest/v1/rpc/quote_studio_project_files_members', {}, true))
          .filter((user) => uuidPattern.test(user?.user_id) && Object.hasOwn(teams, user.role))
          .map((user) => ({ userId: user.user_id, label: String(user.label || user.user_id), role: user.role }));
        const tops = Object.fromEntries(Object.entries(teams).map(([kind, team]) => [kind, topLevel.find((item) => roleOf(item) === team.root)]));
        const areas = [];
        for (const [kind, top] of Object.entries(tops)) {
          if (top) areas.push(...(await allChildren(top.id)).filter((item) => roleOf(item) === kind && item.mimeType === folderMime));
        }
        if (body.action === 'people') {
          return reply(200, { layout, users, folders: areas.map((item) => ({
            id: item.id, name: item.name, kind: roleOf(item), userId: item.appProperties.quoteStudioUser || null
          })) });
        }
        const kind = Object.hasOwn(teams, body.kind) ? body.kind : '';
        if (!kind) throw new RequestError(400, 'Choose Designer or Auditor.');
        const name = checkedName(body.name);
        if (!users.some((user) => user.userId === body.userId && user.role === kind)) {
          throw new RequestError(400, `Choose an active ${teams[kind].label} login.`);
        }
        if (areas.some((item) => roleOf(item) === kind && item.appProperties.quoteStudioUser === body.userId)) {
          throw new RequestError(409, `That ${teams[kind].label} already has a folder. Rename it in Project Files if needed.`);
        }
        const topRole = teams[kind].root;
        const topId = tops[kind]?.id || await createFolder(layout.names[topRole], rootId, { quoteStudioRole: topRole });
        if (kind === 'designer' && !topLevel.some((item) => roleOf(item) === 'templates')) {
          await createFolder(layout.names.templates, rootId, { quoteStudioRole: 'templates' });
        }
        const id = await createFolder(name, topId, { quoteStudioRole: kind, quoteStudioUser: body.userId });
        if (kind === 'designer') {
          for (const role of ['current', 'completed']) await createFolder(layout.names[role], id, { quoteStudioRole: role });
        }
        return reply(201, { saved: true, id });
      }

      if (['list', 'delta', 'folder', 'unit', 'upload'].includes(body.action)) {
        const parent = body.parent == null ? rootId : checkedId(body.parent);
        const chain = await chainToRoot(parent);
        if (chain.length && chain[0].mimeType !== folderMime) throw new RequestError(400, 'Choose a folder.');
        if (hidden(chain)) throw new RequestError(403, 'This folder is outside your Project Files area.');
        const allowed = access(chain);
        const here = roleOf(chain[0]);
        const viewChild = (item) => ({
          ...itemView(item, chain),
          canAddInto: item.mimeType === folderMime && access([item, ...chain]).canUpload,
          canComplete: allowed.own && roleOf(chain[1]) === 'designer' && roleOf(item) === 'project' && here === 'current',
          canReopen: allowed.own && roleOf(chain[1]) === 'designer' && roleOf(item) === 'project' && here === 'completed',
          canAudit: item.mimeType !== folderMime && roleOf(areaOf(chain)) === 'auditor' && (admin || ownsArea(areaOf(chain)))
        });
        if (body.action === 'delta') {
          if (body.rootId !== rootId) throw new RequestError(410, 'The Project Files connection changed. Refresh the folder.');
          if (typeof body.cursor !== 'string' || !body.cursor || body.cursor.length > 8192) {
            throw new RequestError(400, 'Invalid folder change cursor. Refresh the folder.');
          }
          const changed = new Map();
          let cursor = body.cursor, complete = false;
          for (let pages = 0; pages < 5; pages++) {
            const page = await (await drive('/drive/v3/changes', {
              pageToken: cursor, pageSize: '1000', includeRemoved: 'true',
              ...(personal ? {} : { driveId: root.driveId, includeItemsFromAllDrives: 'true' }),
              fields: `nextPageToken,newStartPageToken,changes(fileId,removed,file(${fields}))`
            })).json();
            if (!Array.isArray(page.changes)) throw new RequestError(502, 'Google Drive returned invalid changes.');
            for (const change of page.changes) {
              const id = change.fileId;
              if (typeof id !== 'string' || !idPattern.test(id)) continue;
              const item = change.file;
              if (!change.removed && item && managed(item) && item.parents?.length === 1
                && item.parents[0] === parent && !hidden([item, ...chain])) {
                changed.set(id, viewChild(item));
              } else throw new RequestError(410, 'Drive changes require a fresh folder listing.');
            }
            if (page.nextPageToken) cursor = page.nextPageToken;
            else if (typeof page.newStartPageToken === 'string' && page.newStartPageToken) {
              cursor = page.newStartPageToken;
              complete = true;
              break;
            } else throw new RequestError(502, 'Google Drive did not return a change cursor.');
          }
          if (!complete) throw new RequestError(410, 'Too many Drive changes to synchronize. Refresh the folder.');
          return reply(200, {
            items: [...changed.values()], removed: [], cursor,
            path: chain.map((item, index) => itemView(item, chain.slice(index + 1))).reverse(),
            admin, canCreateFolder: allowed.canCreateFolder, canCreateUnit: allowed.canCreateUnit,
            unitKind: allowed.unitKind, canUpload: allowed.canUpload, reason: allowed.reason
          });
        }
        if (body.action === 'list') {
          if (body.pageToken != null && (typeof body.pageToken !== 'string' || body.pageToken.length > 8192)) {
            throw new RequestError(400, 'Invalid page token. Reload the folder.');
          }
          const cursor = body.includeCursor && !body.pageToken
            ? (await (await drive('/drive/v3/changes/startPageToken', {
              ...(personal ? {} : { driveId: root.driveId }), fields: 'startPageToken'
            })).json()).startPageToken : null;
          if (body.includeCursor && !body.pageToken && (typeof cursor !== 'string' || !cursor)) {
            throw new RequestError(502, 'Google Drive did not return a change cursor.');
          }
          const result = await children(parent, { pageSize: '100', orderBy: 'folder,name_natural',
            ...(body.pageToken ? { pageToken: body.pageToken } : {}) });
          if (result.incompleteSearch) throw new RequestError(502, 'Google Drive returned an incomplete folder listing. Try again.');
          return reply(200, {
            connected: true, rootId, path: chain.map((item, index) => itemView(item, chain.slice(index + 1))).reverse(),
            items: result.files.filter((item) => managed(item) && !hidden([item, ...chain])).map(viewChild),
            ...(cursor ? { cursor } : {}),
            nextPageToken: result.nextPageToken || null, admin,
            canCreateFolder: allowed.canCreateFolder, canCreateUnit: allowed.canCreateUnit, unitKind: allowed.unitKind,
            canUpload: allowed.canUpload, reason: allowed.reason
          });
        }
        if (body.action === 'unit') {
          if (!allowed.canCreateUnit) {
            throw new RequestError(403, allowed.reason || 'Dated client folders are created only in the standard project and audit folders.');
          }
          const name = unitName(body.date, body.client);
          return reply(201, { saved: true, id: await createUnit(allowed.unitKind, parent, name), name });
        }
        if (body.action === 'folder' ? !allowed.canCreateFolder : !allowed.canUpload) throw new RequestError(403, allowed.reason);
        const name = checkedName(body.name);
        if (body.action === 'folder') return reply(201, { saved: true, id: await createFolder(name, parent) });
        if (!Number.isSafeInteger(body.size) || body.size < 1 || body.size > 5 * 1024 ** 4) {
          throw new RequestError(400, 'Choose a nonempty file within Google Drive’s 5 TB limit.');
        }
        const mimeType = typeof body.mimeType === 'string' && /^[a-z0-9][a-z0-9.+_-]{0,80}\/[a-z0-9][a-z0-9.+_-]{0,80}$/i.test(body.mimeType)
          && !/^application\/vnd\.google-apps\./i.test(body.mimeType) ? body.mimeType : 'application/octet-stream';
        const upload = await drive('/upload/drive/v3/files', { uploadType: 'resumable', fields: 'id' }, {
          method: 'POST', metadata: {
            name, parents: [parent], mimeType,
            appProperties: { quoteStudioOwner: actor.user_id, quoteStudioType: 'project-files' }
          },
          extraHeaders: { Origin: origin, 'X-Upload-Content-Type': mimeType, 'X-Upload-Content-Length': String(body.size) }
        });
        const uploadUrl = upload.headers.get('Location');
        if (!uploadUrl || !/^https:\/\/www\.googleapis\.com\/(?:resumable\/)?upload\/drive\/v3\/files\?/.test(uploadUrl)) {
          throw new RequestError(502, 'Google Drive did not return a valid upload session.');
        }
        return reply(201, { uploadUrl, mimeType });
      }

      const chain = await chainToRoot(checkedId(body.id));
      const [item] = chain;
      if (!item) throw new RequestError(403, 'The connected Project Files folder cannot be changed here.');
      if (hidden(chain)) throw new RequestError(403, 'This item is outside your Project Files area.');
      const path = `/drive/v3/files/${item.id}`;
      if (body.action === 'audit-get' || body.action === 'audit-save') {
        if (body.rootId !== rootId) throw new RequestError(409, 'The Project Files connection changed. Reopen this review.');
        const area = areaOf(chain);
        if (item.mimeType === folderMime || roleOf(area) !== 'auditor' || (!admin && !ownsArea(area))) {
          throw new RequestError(403, 'Only the assigned Auditor or an Admin can review files in this audit area.');
        }
        let rows;
        if (body.action === 'audit-get') {
          const query = new URLSearchParams({ root_id: `eq.${rootId}`, file_id: `eq.${item.id}`,
            select: 'status,notes,revision,updated_at' });
          rows = await supabase(`/rest/v1/quote_studio_project_files_audits?${query}`, undefined, true);
        } else {
          if (!['Not reviewed', 'Reviewed', 'Needs attention'].includes(body.status)
            || typeof body.notes !== 'string' || body.notes.length > 3000
            || !Number.isSafeInteger(body.revision) || body.revision < 0) {
            throw new RequestError(400, 'Enter a valid audit status and notes of up to 3,000 characters.');
          }
          rows = await supabase('/rest/v1/rpc/quote_studio_project_files_audit_save', {
            p_root: rootId, p_file: item.id, p_status: body.status, p_notes: body.notes,
            p_revision: body.revision, p_actor: actor.user_id
          }, true);
          if (Array.isArray(rows) && rows.length === 0) {
            throw new RequestError(409, 'This audit record changed elsewhere. Review the saved version before retrying.');
          }
        }
        if (!Array.isArray(rows) || rows.length > 1 || (body.action === 'audit-save' && rows.length !== 1)) {
          throw new RequestError(502, 'The audit database returned an invalid response.');
        }
        const record = rows[0];
        return reply(200, record ? { status: record.status, notes: record.notes, revision: record.revision }
          : { status: 'Not reviewed', notes: '', revision: 0 });
      }
      if (body.action === 'thumbnail') {
        if (item.mimeType === folderMime || item.hasThumbnail !== true) throw new RequestError(404, 'Preview unavailable.');
        const metadata = await get(item.id, 'id,thumbnailLink');
        let thumbnail;
        try { thumbnail = new URL(metadata.thumbnailLink); } catch { throw new RequestError(404, 'Preview unavailable.'); }
        if (thumbnail.protocol !== 'https:' || !thumbnail.hostname.endsWith('.googleusercontent.com')
          || thumbnail.username || thumbnail.password || thumbnail.port) throw new RequestError(502, 'Google Drive returned an invalid preview link.');
        let preview;
        for (let attempt = 0; ; attempt++) {
          preview = await fetchRequest(thumbnail.href, {
            headers: { Authorization: `Bearer ${token}` }, redirect: 'error',
            signal: AbortSignal.any([request.signal, AbortSignal.timeout(20000)])
          });
          const limited = await rateLimited(preview);
          if (!limited) break;
          if (attempt === 3) throw new RequestError(429, 'Google Drive is busy. Please retry the preview shortly.');
          await waitForRetry(preview, attempt);
        }
        const type = preview.headers.get('Content-Type') || '';
        if (!preview.ok || !/^image\/(?:jpeg|png|webp)(?:;|$)/i.test(type)) throw new RequestError(502, 'The file preview could not be loaded.');
        return new Response(preview.body, { headers: { ...headers, 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' } });
      }
      if (body.action === 'rename') {
        const view = itemView(item, chain.slice(1));
        if (!view.canRename) {
          throw new RequestError(403, view.unit ? 'Only the folder’s Designer or Auditor, or an Admin, can change its date and client name.'
            : view.locked ? 'Standard folder names are set by an Admin under Settings > Google Drive (Project Files).'
              : 'You can only rename your own files and folders.');
        }
        const name = view.unit ? unitName(body.date, body.client) : checkedName(body.name);
        await drive(path, { fields: 'id' }, { method: 'PATCH', metadata: { name } });
        return reply(200, { saved: true, name });
      }
      if (body.action === 'complete' || body.action === 'reopen') {
        const [from, to] = body.action === 'complete' ? ['current', 'completed'] : ['completed', 'current'];
        if (roleOf(item) !== 'project' || roleOf(chain[1]) !== from || roleOf(chain[2]) !== 'designer') {
          throw new RequestError(400, `Choose a project folder in ${layout.names[from]}.`);
        }
        if (!access(chain.slice(1)).own) throw new RequestError(403, 'Only the project’s Designer or an Admin can move it.');
        const target = (await allChildren(chain[2].id)).find((entry) => roleOf(entry) === to);
        if (!target) throw new RequestError(409, `The Designer’s ${layout.names[to]} folder is missing. Ask an Admin to recreate it.`);
        await drive(path, { fields: 'id', addParents: target.id, removeParents: chain[1].id }, { method: 'PATCH', metadata: {} });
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
      if (request.signal.aborted) return reply(499, { error: 'Project Files request canceled.' });
      if (error instanceof RequestError) return reply(error.status, { error: error.message });
      console.error('Unexpected Project Files request failure', error?.name);
      return reply(502, { error: 'Project Files request failed. Check your connection and try again.' });
    }
  };
}

'use strict';

window.installQuoteStudioProjectFiles = ({ client, isAdmin, userId, workspace, role, sessionVersion }) => {
  const section = 'project-files-drive';
  SETTINGS_PAGES.splice(-2, 0, [section, 'Google Drive (Project Files)']);
  window.quoteStudioCanConfigureProjectFiles = isAdmin;
  const folderCache = new Map();
  const previewCache = new Map();
  let previewController = null;
  let previewObserver = null;
  const stopPreviews = () => {
    previewController?.abort();
    previewObserver?.disconnect();
    previewController = null;
    previewObserver = null;
  };
  let cacheIdentity = '';
  const identity = () => `${workspace()}:${userId()}:${role()}:${sessionVersion()}`;
  const checkCacheIdentity = () => {
    const current = identity();
    if (cacheIdentity !== current) {
      folderCache.clear();
      stopPreviews();
      for (const url of previewCache.values()) URL.revokeObjectURL(url);
      previewCache.clear();
      cacheIdentity = current;
    }
    return current;
  };
  let folderRequest = null;
  const previousProjectFilesView = showView;
  showView = (view, options) => {
    if (view !== 'project-files' && folderRequest) {
      folderRequest.abort();
      folderRequest = null;
    }
    if (view !== 'project-files') stopPreviews();
    return previousProjectFilesView(view, options);
  };

  function folderIdFrom(value) {
    const text = String(value || '').trim();
    const id = /\/folders\/([A-Za-z0-9_-]+)/.exec(text)?.[1]
      || /[?&]id=([A-Za-z0-9_-]+)/.exec(text)?.[1]
      || text;
    return /^[A-Za-z0-9_-]{1,200}$/.test(id) ? id : '';
  }

  async function request(action, data = {}, { signal } = {}) {
    const token = await client.accessToken();
    if (signal?.aborted) throw signal.reason || new DOMException('Request canceled', 'AbortError');
    const controller = new AbortController();
    const abort = () => controller.abort(signal.reason);
    signal?.addEventListener('abort', abort, { once: true });
    const timeout = action === 'download' ? null : setTimeout(() => {
      controller.abort(new DOMException('Project Files request timed out.', 'TimeoutError'));
    }, 60000);
    try {
      const response = await client.fetch(`${client.url}/functions/v1/project-files`, {
        method: 'POST',
        headers: { apikey: client.key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json',
          ...(action === 'connect-personal' ? { 'X-Requested-With': 'XmlHttpRequest' } : {}) },
        body: JSON.stringify({ action, ...data }),
        cache: 'no-store', signal: controller.signal
      });
      if (!response.ok) {
        const detail = response.headers.get('Content-Type')?.includes('application/json') ? await response.json() : {};
        if (response.status === 404 && !detail.error) throw new Error('Project Files is not deployed. Ask your Admin to deploy the Edge Function.');
        const error = new Error(detail.error || `Project Files request failed (${response.status}).`);
        error.status = response.status;
        throw error;
      }
      if (['connect', 'connect-personal', 'folder', 'unit', 'upload', 'rename', 'trash', 'complete', 'reopen', 'add-person', 'layout'].includes(action)) {
        folderCache.clear();
      }
      return await (action === 'download' || action === 'thumbnail' ? response.blob() : response.json());
    } catch (error) {
      // An undeployed function or a wrong APP_ORIGIN fails the CORS preflight, which browsers report only as a network error.
      if (error instanceof TypeError) {
        throw new Error('Cannot reach the Project Files server. Deploy the project-files Edge Function and set APP_ORIGIN to this site’s address (see README > Project Files).');
      }
      throw error;
    } finally {
      if (timeout !== null) clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
    }
  }

  const button = (label, action, id = '', extra = '') => `<button class="button button-secondary button-small" type="button"
    data-project-files-action="${action}" data-id="${escapeHtml(id)}" ${extra}>${escapeHtml(label)}</button>`;
  const nameInput = (label, value = '') => `<label class="field-group"><span class="field-label">${label}</span>
    <input class="form-control" name="name" required maxlength="200" value="${escapeHtml(value)}"></label>`;
  const submit = (label) => `<button class="button button-primary button-small" type="submit">${label}</button>`;

  // Google returns here after the full-page sign-in started by "Connect My Google Drive".
  const oauthKey = 'quoteStudioProjectFilesOAuth';
  let pendingGoogle = null;
  try {
    const params = new URLSearchParams(location.search);
    const started = JSON.parse(sessionStorage.getItem(oauthKey) || 'null');
    if (params.has('state') && started?.state && params.get('state') === started.state) {
      sessionStorage.removeItem(oauthKey);
      pendingGoogle = params.get('code')
        ? { code: params.get('code'), redirectUri: started.redirectUri }
        : { error: 'Google Drive access was not granted.' };
      ['code', 'state', 'scope', 'error', 'authuser', 'prompt', 'hd', 'iss'].forEach((key) => params.delete(key));
      const query = params.toString();
      history.replaceState(history.state, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash}`);
    }
  } catch {
    pendingGoogle = null;
  }
  if (pendingGoogle) {
    const previousShowView = showView;
    showView = (view, options) => {
      if (pendingGoogle && isAdmin()) {
        settingsPage = section;
        view = 'settings';
      }
      return previousShowView(view, options);
    };
  }

  function startGoogleSignIn(clientId) {
    const state = Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) => byte.toString(16).padStart(2, '0')).join('');
    const redirectUri = `${location.origin}${location.pathname}`;
    sessionStorage.setItem(oauthKey, JSON.stringify({ state, redirectUri }));
    location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
      client_id: clientId, redirect_uri: redirectUri, response_type: 'code',
      scope: 'https://www.googleapis.com/auth/drive.file',
      access_type: 'offline', prompt: 'consent select_account', include_granted_scopes: 'false', state
    })}`);
  }

  function mount(selector, start) {
    queueMicrotask(() => {
      const panel = pageContent.querySelector(selector);
      if (!panel || panel.dataset.mounted) return;
      panel.dataset.mounted = 'true';
      const status = panel.querySelector('[role="status"]');
      const content = panel.querySelector('fieldset');
      let busy = false;
      const run = async (label, callback) => {
        if (busy) return;
        busy = true;
        status.textContent = label;
        content.disabled = true;
        try {
          const message = await callback();
          status.textContent = message || '';
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Project Files request failed.';
          status.textContent = `${message} If the connection dropped after a change, refresh before retrying.`;
        } finally {
          busy = false;
          content.disabled = false;
        }
      };
      start(content, run, status);
    });
  }

  const panel = (id, label, intro) => `<section class="section-card" ${id}>
    <div class="section-card-heading"><div><h2>${label}</h2><p>${intro}</p></div></div>
    <div class="section-card-body">
      <p role="status" aria-live="polite"></p>
      <fieldset class="project-files-controls" aria-label="${label}"></fieldset>
    </div></section>`;

  const originalSettings = renderSettings;
  let reloadPeople = null;
  renderSettings = () => {
    if (settingsPage === section && !isAdmin()) settingsPage = 'studio';
    const base = originalSettings();
    if (settingsPage !== section) return base;
    mount('[data-project-files-config]', (content, run, status) => {
      let folderId = '', personal = false, oauthClientId = '';
      function render({ oauthMissing = false } = {}) {
        content.innerHTML = `<div class="settings-stack">${personal
          ? '<p>Project Files and Site Work use this connected My Drive folder. Reconnect with the original Google account only if access expires.</p>'
          : `<form class="settings-stack">
          <label class="field-group"><span class="field-label">Shared Drive folder link or ID</span>
            <input class="form-control" name="id" value="${escapeHtml(folderId)}" required maxlength="2000" spellcheck="false">
            <span class="field-help">Paste the folder’s Google Drive link, or the ID after /folders/. The workspace service account must have Content manager access to the Shared Drive.</span>
          </label>
          ${submit(folderId ? 'Verify and save folder' : 'Connect folder')}
        </form>`}
          ${/^[A-Za-z0-9_-]{1,200}$/.test(folderId) ? `<p><a href="https://drive.google.com/drive/folders/${escapeHtml(folderId)}" target="_blank" rel="noopener noreferrer">Open connected folder in Google Drive</a></p>` : ''}
          ${(!folderId || personal) && oauthClientId
            ? `<div>${button(personal ? 'Reconnect My Google Drive' : 'Connect My Google Drive', 'connect-personal')}</div>`
            : oauthMissing && (!folderId || personal)
              ? '<p class="field-help">For personal Google Drive, configure the Google OAuth client ID and secret in Supabase first.</p>' : ''}
        </div>`;
      }
      content.addEventListener('click', (event) => {
        if (!event.target.closest('[data-project-files-action="connect-personal"]') || !oauthClientId) return;
        status.textContent = 'Opening Google sign-in…';
        startGoogleSignIn(oauthClientId);
      });
      content.addEventListener('submit', (event) => {
        event.preventDefault();
        const id = folderIdFrom(new FormData(event.target).get('id'));
        if (!id) {
          content.parentElement.querySelector('[role="status"]').textContent = 'Paste a Google Drive folder link (…/folders/…) or its folder ID.';
          return;
        }
        if (folderId && folderId !== id && !window.confirm('Switch Project Files to this folder? Existing files remain in the previous folder.')) return;
        run('Verifying Google Drive folder…', async () => {
          ({ folderId } = await request('connect', { id }));
          render();
          reloadPeople?.();
          return 'Google Drive folder connected.';
        });
      });
      run('Loading Drive settings…', async () => {
        const config = await request('config');
        ({ folderId, personal } = config);
        oauthClientId = config.oauthClientId || '';
        render({ oauthMissing: !oauthClientId });
        const returned = pendingGoogle;
        pendingGoogle = null;
        if (!returned) return '';
        if (returned.error) throw new Error(returned.error);
        status.textContent = 'Connecting My Google Drive…';
        ({ folderId, personal } = await request('connect-personal', returned));
        render();
        reloadPeople?.();
        return 'My Google Drive connected.';
      });
    });
    mount('[data-project-files-designers]', (content, run, status) => {
      let data = null;
      const teams = {
        designer: { label: 'Designer', plural: 'Designers', unit: 'YYYY-MM-DD – Client  (Designer adds with New project)' },
        auditor: { label: 'Auditor', plural: 'Auditors', unit: 'YYYY-MM-DD – Client  (Auditor adds with New period)' }
      };
      const branch = (last) => (last ? '└── ' : '├── ');
      function tree() {
        const { names } = data.layout;
        const sections = (kind, indent) => data.layout[kind].map((entry, index, list) => `${indent}${branch(index === list.length - 1)}${entry.name}`);
        return [
          'MQLMS Project Files',
          `├── ${names['designers-root']}`, '│   └── Designer name',
          `│       ├── ${names.current}`, `│       │   └── ${teams.designer.unit}`, ...sections('designer', '│       │       '),
          `│       └── ${names.completed}  (same layout; old projects can be added here)`,
          `├── ${names.templates}`,
          `└── ${names['auditors-root']}`, '    └── Auditor name', `        └── ${teams.auditor.unit}`, ...sections('auditor', '            ')
        ].join('\n');
      }
      const sectionRow = (kind, entry = {}) => `<li class="pf-section-row">
        <input class="form-control" data-pf-section="${kind}" ${entry.key ? `data-key="${escapeHtml(entry.key)}"` : ''} required maxlength="200"
          value="${escapeHtml(entry.name || '')}" aria-label="${teams[kind].label} subfolder name" spellcheck="false">
        <button class="button button-secondary button-small" type="button" data-pf-row="remove" aria-label="Remove subfolder">Remove</button></li>`;
      const structureInput = (role, label) => `<label class="field-group"><span class="field-label">${label}</span>
        <input class="form-control" name="${role}" required maxlength="200" value="${escapeHtml(data.layout.names[role])}" spellcheck="false"></label>`;
      function render() {
        const loginOf = (folder) => data.users.find((user) => user.userId === folder.userId && user.role === folder.kind)?.label
          || `Not an active ${teams[folder.kind]?.label || ''} login`;
        const addForm = (kind) => {
          const assigned = new Set(data.folders.filter((folder) => folder.kind === kind).map((folder) => folder.userId));
          const all = data.users.filter((user) => user.role === kind);
          const free = all.filter((user) => !assigned.has(user.userId));
          return free.length ? `<form class="settings-stack" data-pf-form="add-person" data-kind="${kind}">
            ${nameInput(`${teams[kind].label} folder name`)}
            <label class="field-group"><span class="field-label">${teams[kind].label} login</span>
              <select class="form-control" name="userId" required>${free.map((user) => `<option value="${escapeHtml(user.userId)}">${escapeHtml(user.label)}</option>`).join('')}</select>
              <span class="field-help">Only this login can see and add files in the folder.</span>
            </label>
            <div>${submit(`Create ${teams[kind].label} folder`)}</div>
          </form>` : `<p class="field-help">${all.length ? `Every active ${teams[kind].label} login already has a folder.`
            : `Add a user with the ${teams[kind].label} role under Settings > Users first.`}</p>`;
        };
        content.innerHTML = `<div class="settings-stack">
          <p>Creates each person’s locked folder in Google Drive. Designers and Auditors add folders only as
            <strong>date – client name</strong> (New project, New period or Duplicate structure); the standard subfolders are added automatically.
            Each person sees only their own folder.</p>
          <pre class="pf-structure-preview" aria-label="Folder structure">${escapeHtml(tree())}</pre>
          ${data.folders.length ? `<ul class="pf-designer-list">${data.folders.map((folder) => `<li>
            <strong>${escapeHtml(folder.name)}</strong><span>${escapeHtml(teams[folder.kind]?.label || '')} · ${escapeHtml(loginOf(folder))}</span></li>`).join('')}</ul>`
            : '<p class="field-help">No Designer or Auditor folders yet.</p>'}
          <h3>Add a Designer</h3>${addForm('designer')}
          <h3>Add an Auditor</h3>${addForm('auditor')}
          <form class="settings-stack" data-pf-form="layout">
            <h3>Folder names</h3>
            <p class="field-help">Saving renames every existing copy of a changed folder in Google Drive. New subfolders are added to projects and periods created afterwards.</p>
            ${structureInput('designers-root', 'Designers top folder')}
            ${structureInput('current', 'Current projects folder')}
            ${structureInput('completed', 'Completed projects folder')}
            ${structureInput('templates', 'Company templates folder')}
            ${structureInput('auditors-root', 'Auditors top folder')}
            ${['designer', 'auditor'].map((kind) => `<fieldset class="pf-section-list"><legend class="field-label">${kind === 'designer' ? 'Project subfolders (Designers)' : 'Period subfolders (Auditors)'}</legend>
              <ol data-pf-sections="${kind}">${data.layout[kind].map((entry) => sectionRow(kind, entry)).join('')}</ol>
              <button class="button button-secondary button-small" type="button" data-pf-row="add" data-kind="${kind}">Add subfolder</button>
            </fieldset>`).join('')}
            <div>${submit('Save folder names')}</div>
          </form>
        </div>`;
      }
      content.addEventListener('click', (event) => {
        const control = event.target.closest?.('[data-pf-row]');
        if (!control) return;
        if (control.dataset.pfRow === 'add') {
          const list = content.querySelector(`[data-pf-sections="${control.dataset.kind}"]`);
          list.insertAdjacentHTML('beforeend', sectionRow(control.dataset.kind));
          list.lastElementChild.querySelector('input').focus();
        } else {
          const row = control.closest('li');
          if (row.parentElement.children.length > 1) row.remove();
          else status.textContent = 'Keep at least one subfolder.';
        }
      });
      content.addEventListener('submit', (event) => {
        event.preventDefault();
        const formElement = event.target;
        const form = new FormData(formElement);
        if (formElement.dataset.pfForm === 'layout') {
          const sections = (kind) => Array.from(formElement.querySelectorAll(`[data-pf-section="${kind}"]`))
            .map((input) => ({ ...(input.dataset.key ? { key: input.dataset.key } : {}), name: input.value.trim() }))
            .filter((entry) => entry.name);
          const layout = {
            names: Object.fromEntries(Object.keys(data.layout.names).map((role) => [role, String(form.get(role) || '').trim()])),
            designer: sections('designer'), auditor: sections('auditor')
          };
          run('Saving folder names and renaming folders in Google Drive…', async () => {
            const saved = await request('layout', { layout });
            data.layout = saved.layout;
            render();
            return saved.renamed ? `Folder names saved; ${saved.renamed} folder${saved.renamed === 1 ? '' : 's'} renamed in Google Drive.` : 'Folder names saved.';
          });
          return;
        }
        const kind = formElement.dataset.kind;
        const name = String(form.get('name') || '').trim();
        run(`Creating folders for ${name}…`, async () => {
          await request('add-person', { kind, name, userId: String(form.get('userId') || '') });
          data = await request('people');
          render();
          return `Folder for ${name} created in Google Drive.`;
        });
      });
      const load = () => run('Loading Designer and Auditor folders…', async () => {
        try {
          data = await request('people');
        } catch (error) {
          if (!/must connect/.test(error.message)) throw error;
          content.innerHTML = '<p>Connect Google Drive above, then reopen this page to set up Designer and Auditor folders.</p>';
          return '';
        }
        render();
        return '';
      });
      let loading = load();
      reloadPeople = () => { loading = loading.then(load); };
    });
    return base + panel('data-project-files-config', 'Project Files storage', 'Connect Google Drive for the real workspace.')
      + panel('data-project-files-designers', 'Designer & Auditor folders', 'Admin tool: give each Designer and Auditor a standard, locked folder structure and set the folder names.');
  };

  const viewKey = 'quoteStudioProjectFilesView';
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const kinds = [
    ['image', 'Image', /^(jpe?g|png|gif|webp|bmp|tiff?|heic|svg|psd)$/],
    ['video', 'Video', /^(mp4|mov|avi|mkv|wmv|webm|m4v|mpe?g)$/],
    ['pdf', 'PDF document', /^pdf$/],
    ['model', '3D model', /^(skp|obj|fbx|3ds|max|blend|glb|gltf|stl|dae|rvt|rfa|3dm|c4d|ma|mb|usdz?|ifc)$/],
    ['cad', 'CAD drawing', /^(dwg|dxf|dwf|dgn)$/],
    ['sheet', 'Spreadsheet', /^(xlsx?|csv|ods)$/],
    ['slides', 'Presentation', /^(pptx?|odp|key)$/],
    ['doc', 'Document', /^(docx?|odt|rtf|txt|md)$/],
    ['archive', 'Archive', /^(zip|rar|7z|tar|gz)$/],
    ['audio', 'Audio', /^(mp3|wav|m4a|aac|ogg|flac)$/]
  ];
  function fileKind(item) {
    if (item.folder) return { kind: 'folder', label: 'Folder', ext: '' };
    const ext = (/\.([A-Za-z0-9]{1,8})$/.exec(item.name)?.[1] || '').toLowerCase();
    const mime = item.mimeType || '';
    const [kind, label] = kinds.find(([, , pattern]) => pattern.test(ext))
      || kinds.find(([name]) => ['image', 'video', 'audio'].includes(name) && mime.startsWith(`${name}/`))
      || (mime === 'application/pdf' ? kinds[2] : ['other', 'File']);
    return { kind, label: ext ? `${label} (${ext.toUpperCase()})` : label, ext };
  }
  const formatSize = (bytes) => {
    if (!Number.isFinite(bytes)) return '';
    const units = ['bytes', 'KB', 'MB', 'GB', 'TB'];
    let value = bytes, unit = 0;
    while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
    return `${unit ? value.toFixed(value < 10 ? 1 : 0) : value} ${units[unit]}`;
  };
  const formatDate = (value) => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime())
      ? date.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  };
  const svg = (paths, viewBox = '0 0 24 24') => `<svg viewBox="${viewBox}" aria-hidden="true" focusable="false">${paths}</svg>`;
  const glyphs = {
    up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
    newFolder: '<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 10.5v6M9 13.5h6"/>',
    upload: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
    uploadFolder: '<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 16.5v-6M9.5 13 12 10.5l2.5 2.5"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.5M4.5 12h.5M4.5 18h.5"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'
  };
  const tool = (label, action, glyph, extra = '') => `<button class="pf-tool" type="button" data-project-files-action="${action}"
    title="${label}" ${extra}>${svg(glyph)}<span>${label}</span></button>`;
  function iconMarkup(item) {
    const { kind, ext } = fileKind(item);
    if (kind === 'folder') {
      return `<span class="pf-icon pf-icon-folder">${svg('<path class="pf-folder-back" d="M4 10a4 4 0 0 1 4-4h11l5 5h16a4 4 0 0 1 4 4v21a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/><path class="pf-folder-front" d="M4 18a3 3 0 0 1 3-3h34a3 3 0 0 1 3 3v18a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/>', '0 0 48 44')}</span>`;
    }
    return `<span class="pf-icon pf-icon-file pf-kind-${kind}">${svg('<path class="pf-sheet" d="M9 3h19l10 10v30a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path class="pf-fold" d="M28 3v8a2 2 0 0 0 2 2h8"/>', '0 0 44 48')}${ext
      ? `<span class="pf-ext">${escapeHtml(ext.slice(0, 4).toUpperCase())}</span>` : ''}${item.hasThumbnail
      ? `<img class="pf-thumbnail" data-pf-preview="${escapeHtml(item.id)}" alt="" hidden>` : ''}</span>`;
  }

  // Uploads outlive a single page render so leaving and returning to Project Files keeps the queue.
  const uploads = { queue: [], chain: Promise.resolve(), active: 0, view: null };
  window.addEventListener?.('beforeunload', (event) => {
    if (!uploads.active) return;
    event.preventDefault();
    event.returnValue = '';
  });
  const readEntries = (reader) => new Promise((resolve, reject) => reader.readEntries(resolve, reject));
  const entryFile = (entry) => new Promise((resolve, reject) => entry.file(resolve, reject));
  async function collectEntries(entries) {
    const files = [], folders = [];
    const walk = async (entry, dirs) => {
      if (entry.isFile) {
        try {
          files.push({ dirs, file: await entryFile(entry) });
        } catch {
          files.push({ dirs, name: entry.name, error: 'This file could not be read.' });
        }
      } else if (entry.isDirectory) {
        const path = [...dirs, entry.name];
        folders.push(path);
        const reader = entry.createReader();
        for (let batch = await readEntries(reader); batch.length; batch = await readEntries(reader)) {
          for (const child of batch) await walk(child, path);
        }
      }
    };
    for (const entry of entries) await walk(entry, []);
    return { files, folders };
  }
  function collectFiles(fileList) {
    const files = [], folders = [];
    for (const file of Array.from(fileList || [])) {
      const dirs = String(file.webkitRelativePath || '').split('/').filter(Boolean).slice(0, -1);
      for (let depth = 1; depth <= dirs.length; depth++) folders.push(dirs.slice(0, depth));
      files.push({ dirs, file });
    }
    return { files, folders };
  }
  function putFile(uploadUrl, mimeType, file, progress) {
    const checked = (uploaded) => {
      if (typeof uploaded?.id !== 'string' || !uploaded.id) throw new Error('Google Drive did not return the uploaded file ID.');
    };
    if (typeof XMLHttpRequest !== 'function') {
      return client.fetch(uploadUrl, {
        method: 'PUT', headers: { 'Content-Type': mimeType }, body: file, credentials: 'omit', redirect: 'error'
      }).then(async (response) => {
        if (!response.ok) throw new Error(`Google Drive did not confirm the upload (${response.status}).`);
        checked(await response.json());
      });
    }
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', uploadUrl);
      xhr.setRequestHeader('Content-Type', mimeType);
      xhr.upload.onprogress = (event) => { if (event.lengthComputable && event.total) progress(event.loaded / event.total); };
      xhr.onerror = () => reject(new Error('The upload was interrupted. Check your connection and try again.'));
      xhr.onload = () => {
        if (xhr.status < 200 || xhr.status >= 300) return reject(new Error(`Google Drive did not confirm the upload (${xhr.status}).`));
        try {
          checked(JSON.parse(xhr.responseText));
          resolve();
        } catch (error) {
          reject(error instanceof Error && error.message.startsWith('Google') ? error : new Error('Google Drive did not return the uploaded file ID.'));
        }
      };
      xhr.send(file);
    });
  }
  async function folderNames(parent) {
    const names = new Map();
    let pageToken = null;
    do {
      const page = await request('list', { parent, ...(pageToken ? { pageToken } : {}) });
      for (const item of page.items || []) if (item.folder && !names.has(item.name)) names.set(item.name, item.id);
      pageToken = page.nextPageToken;
    } while (pageToken);
    return names;
  }
  async function uploadBatch(target, { files, folders }) {
    const entries = files.map(({ dirs, file, name, error }) => ({
      path: [...dirs, file?.name || name].join(' / '), dirs, file, size: file?.size || 0, progress: 0,
      status: error ? 'failed' : file.size ? 'waiting' : 'skipped', error: error || (file.size ? '' : 'Empty files are skipped.')
    }));
    uploads.queue.push(...entries);
    uploads.view?.renderQueue();
    const ids = new Map();
    let existing = new Map(), folderErrors = 0;
    // Dropping a folder that already exists here adds to it, like copying into a folder in Explorer.
    if (folders.length) existing = await folderNames(target).catch(() => new Map());
    const folderId = (dirs) => {
      if (!dirs.length) return Promise.resolve(target);
      const key = dirs.join('/');
      if (!ids.has(key)) {
        ids.set(key, (async () => {
          const name = dirs.at(-1);
          if (dirs.length === 1 && existing.has(name)) return existing.get(name);
          return (await request('folder', { parent: await folderId(dirs.slice(0, -1)), name })).id;
        })());
      }
      return ids.get(key);
    };
    for (const dirs of folders) await folderId(dirs).catch(() => { folderErrors++; });
    let next = 0, painted = 0;
    const worker = async () => {
      while (next < entries.length) {
        const entry = entries[next++];
        if (entry.status !== 'waiting') continue;
        if (!window.quoteStudioProjectFilesAvailable()) {
          Object.assign(entry, { status: 'failed', error: 'Canceled because you signed out.' });
          continue;
        }
        entry.status = 'uploading';
        uploads.view?.renderQueue();
        try {
          const parent = await folderId(entry.dirs);
          const { uploadUrl, mimeType } = await request('upload', { parent, name: entry.file.name, size: entry.file.size, mimeType: entry.file.type });
          await putFile(uploadUrl, mimeType, entry.file, (fraction) => {
            entry.progress = Math.min(99, Math.round(fraction * 100));
            if (Date.now() - painted > 250) {
              painted = Date.now();
              uploads.view?.renderQueue();
            }
          });
          Object.assign(entry, { status: 'done', progress: 100 });
        } catch (error) {
          Object.assign(entry, { status: 'failed', error: error instanceof Error ? error.message : 'Upload failed.' });
        }
        uploads.view?.renderQueue();
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, entries.length) }, worker));
    const done = entries.filter((entry) => entry.status === 'done').length;
    const problems = entries.length - done;
    const created = folders.length - folderErrors;
    return [
      `${done} file${done === 1 ? '' : 's'} uploaded`,
      created ? ` with ${created} folder${created === 1 ? '' : 's'}` : '',
      problems ? `; ${problems} not uploaded (see the upload list)` : '',
      folderErrors ? `; ${folderErrors} folder${folderErrors === 1 ? '' : 's'} could not be created` : '',
      '.'
    ].join('');
  }
  function enqueue(target, collected) {
    uploads.active++;
    uploads.chain = uploads.chain.then(async () => {
      let message;
      try {
        const batch = await collected;
        message = batch.files.length || batch.folders.length ? await uploadBatch(target, batch) : 'Nothing to upload.';
      } catch {
        message = 'The dropped items could not be read. Try Upload files or Upload folder instead.';
      } finally {
        uploads.active--;
      }
      uploads.view?.finished(message, target);
    });
  }

  window.renderQuoteStudioProjectFiles = () => {
    mount('[data-project-files-browser]', (content, run, status) => {
      let parent = null, listing = null, items = [];
      const selected = new Set();
      let anchor = null, renaming = null, creating = false, unitForm = null, filter = '', dragDepth = 0, dropFolder = null, audit = null;
      let virtualKey = '', resizeObserver = null, loading = null;
      const sort = { key: 'name', dir: 1 };
      let view = 'grid';
      try { view = localStorage.getItem(viewKey) === 'list' ? 'list' : 'grid'; } catch { view = 'grid'; }
      const find = (id) => items.find((item) => item.id === id);
      // Folders accept drops where the server allows uploads inside them, e.g. a project's standard subfolders.
      const dropInto = (item) => Boolean(item?.folder && (item.canAddInto ?? listing?.canUpload !== false));
      const unitLabel = () => (listing?.unitKind === 'auditor' ? 'New period' : 'New project');
      const unitParts = (name) => {
        const match = /^(\d{4}-\d{2}-\d{2}) – (.+)$/.exec(name || '');
        return match ? { date: match[1], client: match[2] } : { date: '', client: name || '' };
      };
      const today = () => {
        const now = new Date();
        return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      };
      const hereName = () => listing?.path?.at(-1)?.name || 'All project files';
      const visible = () => {
        const term = filter.trim().toLocaleLowerCase();
        const value = (item) => sort.key === 'size' ? item.size || 0 : sort.key === 'modified' ? Date.parse(item.modified) || 0 : 0;
        return items.filter((item) => !term || item.name.toLocaleLowerCase().includes(term)).sort((a, b) => {
          if (a.folder !== b.folder) return a.folder ? -1 : 1;
          const diff = sort.key === 'type' ? collator.compare(fileKind(a).label, fileKind(b).label) : value(a) - value(b);
          return (diff || collator.compare(a.name, b.name)) * sort.dir;
        });
      };

      function render() {
        resizeObserver?.disconnect();
        resizeObserver = null;
        if (!listing.connected) {
          content.innerHTML = `<p>Project Files is not connected. ${isAdmin()
            ? 'Connect Google Drive under Settings > Google Drive (Project Files).'
            : 'Ask an Admin to connect Google Drive.'}</p>${button('Refresh', 'refresh')}`;
          return;
        }
        const crumb = (label, id, current) => `<button class="pf-crumb" type="button" data-project-files-action="open" data-id="${escapeHtml(id)}"
          ${current ? 'aria-current="page"' : ''}>${escapeHtml(label)}</button>`;
        content.innerHTML = `<div class="pf-explorer" data-pf-explorer>
          <div class="pf-toolbar">
            <div class="pf-location">
              <button class="pf-tool pf-tool-icon" type="button" data-project-files-action="up" title="Up one level" aria-label="Up one level"
                ${parent ? '' : 'disabled'}>${svg(glyphs.up)}</button>
              <nav class="pf-breadcrumbs" aria-label="Folder path">
                ${crumb('All project files', '', !parent)}
                ${listing.path.map((part) => `<span class="pf-crumb-separator" aria-hidden="true">›</span>${crumb(part.name, part.id, part.id === parent)}`).join('')}
              </nav>
              ${tool('Refresh', 'refresh', glyphs.refresh, 'aria-label="Refresh"')}
              <input class="form-control pf-search" type="search" placeholder="Search this folder" aria-label="Search this folder"
                value="${escapeHtml(filter)}" data-pf-search>
            </div>
            <div class="pf-tools">
              ${listing.canCreateUnit ? tool(unitLabel(), 'new-unit', glyphs.newFolder)
                : tool('New folder', 'new-folder', glyphs.newFolder, listing.canCreateFolder === false ? 'disabled' : '')}
              ${tool('Upload files', 'pick-files', glyphs.upload, listing.canUpload === false ? 'disabled' : '')}
              ${tool('Upload folder', 'pick-folder', glyphs.uploadFolder, listing.canUpload === false ? 'disabled' : '')}
              <span class="pf-tools-spacer"></span>
              ${listing.admin ? tool('Folder setup', 'open-setup', glyphs.lock, 'aria-label="Designer and Auditor folder setup"') : ''}
              <div class="pf-segmented" role="group" aria-label="View">
                ${tool('Large icons', 'view-grid', glyphs.grid, `aria-pressed="${view === 'grid'}"`)}
                ${tool('Details', 'view-list', glyphs.list, `aria-pressed="${view === 'list'}"`)}
              </div>
            </div>
          </div>
          ${listing.admin && !parent && !items.some((item) => item.locked) ? `<p class="pf-setup-hint">No Designer or Auditor folders yet.
            ${button('Set up Designer & Auditor folders', 'open-setup')}</p>` : ''}
          <div class="pf-selection" data-pf-selection></div>
          <div class="pf-pane" data-pf-pane>
            <div class="pf-items pf-view-${view}" role="listbox" aria-multiselectable="true" aria-label="Items in ${escapeHtml(hereName())}"
              tabindex="0" data-pf-items></div>
            <div class="pf-drop-overlay" aria-hidden="true"><div>${svg(glyphs.upload)}<strong>Drop to upload</strong>
              <span data-pf-drop-label>into ${escapeHtml(hereName())}</span></div></div>
          </div>
          ${listing.nextPageToken ? `<div class="pf-more">${button('Load more', 'more')}</div>` : ''}
          <div class="pf-audit" data-pf-audit></div>
          <div class="pf-queue" data-pf-queue></div>
          <input type="file" multiple hidden data-pf-input="files">
          <input type="file" multiple hidden webkitdirectory data-pf-input="folder">
        </div>`;
        const itemsHost = content.querySelector?.('[data-pf-items]');
        itemsHost?.addEventListener('scroll', (event) => {
          const next = virtualRange(event.currentTarget, visible().length);
          if (next && next.key !== virtualKey) renderItems();
        }, { passive: true });
        if (itemsHost && typeof ResizeObserver === 'function') {
          resizeObserver = new ResizeObserver(() => {
            if (!content.isConnected) { resizeObserver?.disconnect(); return; }
            const next = virtualRange(itemsHost, visible().length);
            if ((next?.key || '') !== virtualKey) renderItems();
          });
          resizeObserver.observe(itemsHost);
        }
        renderItems();
        renderAudit();
        renderQueue();
      }

      function nameForm(action, value, id = '') {
        return `<form class="pf-name-form" data-file-form="${action}" data-id="${escapeHtml(id)}">
          <input class="form-control" name="name" required maxlength="200" value="${escapeHtml(value)}" aria-label="${action === 'folder' ? 'New folder name' : 'New name'}"
            spellcheck="false" data-pf-name-input></form>`;
      }
      function unitFormMarkup() {
        const title = unitForm.mode === 'rename' ? 'Change date or client name'
          : unitForm.mode === 'duplicate' ? 'Duplicate structure' : unitLabel();
        return `<form class="pf-unit-form" data-file-form="unit" aria-label="${title}">
          <strong>${title}</strong>
          <label class="field-group"><span class="field-label">Date</span>
            <input class="form-control" type="date" name="date" required value="${escapeHtml(unitForm.date)}" data-pf-unit-input></label>
          <label class="field-group"><span class="field-label">Client name</span>
            <input class="form-control" name="client" required maxlength="150" value="${escapeHtml(unitForm.client)}" spellcheck="false" data-pf-unit-input></label>
          <div class="pf-unit-actions">${submit(unitForm.mode === 'rename' ? 'Save' : 'Create')}
            <button class="button button-secondary button-small" type="button" data-project-files-action="cancel-unit">Cancel</button></div>
          <span class="field-help">Saved as “date – client name”${unitForm.mode === 'rename' ? '' : ' with the standard subfolders inside'}. Use an earlier date for an old project.</span>
        </form>`;
      }
      function itemMarkup(item) {
        const kind = fileKind(item);
        const on = selected.has(item.id);
        return `<div class="pf-item${item.folder ? ' is-folder' : ''}${item.locked ? ' is-locked' : ''}${on ? ' is-selected' : ''}" role="option" aria-selected="${on}"
          data-pf-item="${escapeHtml(item.id)}" title="${escapeHtml(item.name)}${item.locked ? ' (standard folder)' : ''}">
          ${iconMarkup(item)}${item.locked ? `<span class="pf-lock" aria-label="Standard folder">${svg(glyphs.lock)}</span>` : ''}
          ${renaming === item.id ? nameForm('rename', item.name, item.id) : `<span class="pf-name">${escapeHtml(item.name)}</span>`}
          <span class="pf-type">${escapeHtml(kind.label)}</span>
          <span class="pf-size">${item.folder ? '' : formatSize(item.size)}</span>
          <span class="pf-modified">${formatDate(item.modified)}</span>
        </div>`;
      }
      function virtualRange(host, count) {
        if (count <= 150 || creating || unitForm || renaming || !host.clientWidth) return null;
        const mobile = window.matchMedia('(max-width: 720px)').matches;
        const columns = view === 'grid' ? Math.max(1, Math.floor((host.clientWidth - 24 + 8) / (mobile ? 108 : 132))) : 1;
        const pitch = view === 'grid' ? 168 : mobile ? 86 : 48;
        const first = Math.max(0, Math.floor(host.scrollTop / pitch) - 2);
        const last = Math.min(Math.ceil(count / columns), Math.ceil((host.scrollTop + host.clientHeight) / pitch) + 2);
        return { columns, pitch, first, last, key: `${view}:${columns}:${first}:${last}:${count}` };
      }
      function renderItems() {
        const host = content.querySelector?.('[data-pf-items]');
        if (!host) return;
        stopPreviews();
        for (const id of selected) if (!find(id)) selected.delete(id);
        const list = visible();
        const range = virtualRange(host, list.length);
        virtualKey = range?.key || '';
        host.classList.toggle('is-virtual', Boolean(range));
        const shown = range ? list.slice(range.first * range.columns, range.last * range.columns) : list;
        const spacer = (height) => height > 0 ? `<div class="pf-virtual-space" role="presentation" style="height:${height}px"></div>` : '';
        const top = range ? Math.max(0, range.first * range.pitch - (view === 'grid' ? 8 : 0)) : 0;
        const bottomRows = range ? Math.ceil(list.length / range.columns) - range.last : 0;
        const bottom = range ? Math.max(0, bottomRows * range.pitch - (view === 'grid' ? 8 : 0)) : 0;
        const scrollTop = host.scrollTop;
        const header = (key, label) => {
          const isSorted = sort.key === key;
          const nextDir = isSorted ? -sort.dir : (key === 'size' || key === 'modified' ? -1 : 1);
          const hint = key === 'size' ? (nextDir < 0 ? 'high to low' : 'low to high')
            : key === 'modified' ? `by date (${nextDir < 0 ? 'newest first' : 'oldest first'})`
            : (nextDir > 0 ? 'A to Z' : 'Z to A');
          return `<button type="button" class="pf-sort column-sort-btn" data-project-files-action="sort" data-id="${key}" title="${label} — click to sort ${hint}"
          aria-sort="${isSorted ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}">${label}<i class="column-sort-icon" aria-hidden="true">${isSorted ? (sort.dir > 0 ? '▲' : '▼') : '↕'}</i></button>`;
        };
        host.innerHTML = `${view === 'list' ? `<div class="pf-head" role="presentation">${header('name', 'Name')}${header('type', 'Type')}${header('size', 'Size')}${header('modified', 'Modified')}</div>` : ''}
          ${unitForm ? unitFormMarkup() : ''}
          ${creating ? `<div class="pf-item is-folder is-selected" role="option" aria-selected="true">
            ${iconMarkup({ folder: true })}${nameForm('folder', 'New folder')}</div>` : ''}
          ${spacer(top)}${shown.map(itemMarkup).join('')}${spacer(bottom)}
          ${!list.length && !creating && !unitForm ? `<div class="pf-empty">${svg(glyphs.upload)}
            <strong>${filter ? 'No items match your search' : 'This folder is empty'}</strong>
            <span>${listing.canCreateUnit ? `Use ${unitLabel()} to add a folder named by date and client.`
              : listing.canUpload === false ? 'Nothing has been added here yet.' : 'Drag files or whole folders here, or use Upload files.'}</span></div>` : ''}`;
        if (range) host.scrollTop = scrollTop;
        const unitInput = host.querySelector('[data-pf-unit-input][name="client"]');
        if (unitInput) unitInput.focus();
        const input = host.querySelector('[data-pf-name-input]');
        if (input) {
          input.focus();
          const dot = input.value.lastIndexOf('.');
          input.setSelectionRange(0, renaming && dot > 0 && !find(renaming)?.folder ? dot : input.value.length);
        }
        renderSelection();
        loadVisiblePreviews(host);
      }
      function loadVisiblePreviews(host) {
        const images = Array.from(host.querySelectorAll('[data-pf-preview]'));
        if (!images.length) return;
        const owner = identity();
        const controller = new AbortController();
        previewController = controller;
        const queue = [], pending = new Map();
        let active = 0;
        const start = () => {
          while (active < 3 && queue.length && !controller.signal.aborted) {
            const image = queue.shift();
            const item = find(image.dataset.pfPreview);
            if (!item) continue;
            const key = JSON.stringify([owner, item.id, item.modified, item.mimeType, item.checksum, item.thumbnailVersion]);
            const show = (url) => {
              if (!controller.signal.aborted && image.isConnected && owner === identity()) { image.src = url; image.hidden = false; }
            };
            if (previewCache.has(key)) { show(previewCache.get(key)); continue; }
            active++;
            let job = pending.get(key);
            if (!job) {
              job = request('thumbnail', { id: item.id }, { signal: controller.signal }).then((blob) => {
                if (controller.signal.aborted || owner !== identity()) return null;
                const url = URL.createObjectURL(blob);
                previewCache.set(key, url);
                while (previewCache.size > 100) {
                  const oldest = previewCache.keys().next().value;
                  URL.revokeObjectURL(previewCache.get(oldest));
                  previewCache.delete(oldest);
                }
                return url;
              });
              pending.set(key, job);
            }
            job.then((url) => { if (url) show(url); }).catch((error) => {
              if (!controller.signal.aborted && image.isConnected) image.parentElement.title = `Preview unavailable: ${error.message}`;
            }).finally(() => { pending.delete(key); active--; start(); });
          }
        };
        if (typeof IntersectionObserver === 'function') {
          previewObserver = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
              if (entry.isIntersecting) { previewObserver?.unobserve(entry.target); queue.push(entry.target); }
            });
            start();
          }, { root: host, rootMargin: '100px' });
          images.forEach((image) => previewObserver.observe(image));
        } else {
          queue.push(...images.slice(0, 12));
          start();
        }
      }
      function renderSelection() {
        const host = content.querySelector?.('[data-pf-selection]');
        if (!host) return;
        const chosen = items.filter((item) => selected.has(item.id));
        const files = chosen.filter((item) => !item.folder).length;
        host.innerHTML = chosen.length ? `<span class="pf-count"><strong>${chosen.length}</strong> selected</span>
          ${chosen.length === 1 && chosen[0].folder ? button('Open', 'open-selected') : ''}
          ${files ? button(files > 1 ? `Download ${files} files` : 'Download', 'download-selected') : ''}
          ${chosen.length === 1 && chosen[0].canAudit ? button('Review file', 'audit-selected') : ''}
          ${chosen.length === 1 && chosen[0].canRename ? button(chosen[0].unit ? 'Change date or client' : 'Rename', 'rename-selected') : ''}
          ${chosen.length === 1 && chosen[0].unit && listing.canCreateUnit ? button('Duplicate structure', 'duplicate-selected') : ''}
          ${chosen.length === 1 && chosen[0].canComplete ? button('Mark completed', 'complete-selected') : ''}
          ${chosen.length === 1 && chosen[0].canReopen ? button('Move back to current', 'reopen-selected') : ''}
          ${listing.admin ? button('Move to trash', 'trash-selected') : ''}
          ${button('Clear selection', 'clear')}`
          : `<span class="pf-hint">${listing.reason ? `${escapeHtml(listing.reason)} · ` : ''}Double-click to open · Ctrl or Shift + click to select several${
            listing.canUpload !== false ? ' · Drag files or folders here to upload'
              : items.some(dropInto) ? ' · Drag files or folders onto a folder to upload' : ''}${listing.admin
            ? '' : ' · You can rename items you added'}</span>`;
      }
      function paintSelection() {
        content.querySelectorAll?.('[data-pf-item]').forEach((tile) => {
          const on = selected.has(tile.dataset.pfItem);
          tile.classList.toggle('is-selected', on);
          tile.setAttribute('aria-selected', String(on));
        });
        renderSelection();
      }
      const auditKey = (item) => `quoteStudioAuditDraft:${encodeURIComponent(client.url)}:${encodeURIComponent(workspace())}:${
        encodeURIComponent(userId())}:${encodeURIComponent(role())}:${encodeURIComponent(listing?.rootId || '')}:${item.id}`;
      const validAudit = (record) => record && ['Not reviewed', 'Reviewed', 'Needs attention'].includes(record.status)
        && typeof record.notes === 'string' && record.notes.length <= 3000 && Number.isSafeInteger(record.revision) && record.revision >= 0;
      function renderAudit() {
        const host = content.querySelector?.('[data-pf-audit]');
        if (!host) return;
        if (!audit) { host.innerHTML = ''; return; }
        const state = audit;
        host.innerHTML = `<form class="pf-audit-form" data-file-form="audit">
          <div class="pf-audit-heading"><strong>Review: ${escapeHtml(state.item.name)}</strong>
            <span class="pf-audit-badge is-${state.sync === 'Synced' ? 'synced' : state.sync === 'Syncing' ? 'syncing' : 'review'}">${state.sync}</span>
            ${button('Close', 'audit-close')}</div>
          ${state.message ? `<p role="status">${escapeHtml(state.message)}</p>` : ''}
          ${!state.record && !state.busy ? button('Retry', 'audit-retry') : ''}
          ${state.record ? `<label class="field-group"><span class="field-label">Status</span>
            <select class="form-control" name="status" ${state.busy ? 'disabled' : ''}>
              ${['Not reviewed', 'Reviewed', 'Needs attention'].map((value) => `<option ${state.record.status === value ? 'selected' : ''}>${value}</option>`).join('')}
            </select></label>
            <label class="field-group"><span class="field-label">Notes</span>
              <textarea class="form-control" name="notes" maxlength="3000" rows="3" ${state.busy ? 'disabled' : ''}>${escapeHtml(state.record.notes)}</textarea></label>
            ${!state.conflict ? `<button class="button button-primary button-small" type="submit" ${state.busy ? 'disabled' : ''}>Save review</button>` : ''}
          ` : ''}
          ${state.conflict ? `<div class="pf-audit-conflict"><strong>Latest saved review: ${escapeHtml(state.conflict.status)}</strong>
            <p>${escapeHtml(state.conflict.notes || '(No notes)')}</p>
            ${button('Use saved review', 'audit-use-saved')}${button('Overwrite with my draft', 'audit-overwrite')}</div>` : ''}
        </form>`;
      }
      function currentAudit(state) {
        return audit === state && content.isConnected && state.owner === identity() && window.quoteStudioProjectFilesAvailable();
      }
      function saveAuditDraft(state) {
        sessionStorage.setItem(state.key, JSON.stringify(state.record));
      }
      function removeAuditDraft(state) {
        sessionStorage.removeItem(state.key);
      }
      async function reconcileAudit(state, save) {
        state.busy = true;
        state.sync = 'Syncing';
        state.message = save ? 'Saving review…' : 'Checking saved review…';
        renderAudit();
        try {
          let remote = await request('audit-get', { id: state.item.id, rootId: state.rootId });
          if (!validAudit(remote)) throw new Error('The saved review was invalid. Try again.');
          if (!currentAudit(state)) return;
          if (state.record) {
            if (remote.revision > state.record.revision && remote.status === state.record.status && remote.notes === state.record.notes) {
              removeAuditDraft(state);
            } else if (remote.revision !== state.record.revision) {
              state.conflict = remote;
              state.sync = 'Needs review';
              state.message = 'This review changed elsewhere. Compare both versions before choosing.';
              return;
            } else if (save) {
              remote = await request('audit-save', { id: state.item.id, rootId: state.rootId, ...state.record });
              if (!validAudit(remote) || remote.revision !== state.record.revision + 1
                || remote.status !== state.record.status || remote.notes !== state.record.notes) {
                throw new Error('The server did not confirm the review. Check it before retrying.');
              }
              if (!currentAudit(state)) return;
              removeAuditDraft(state);
            } else {
              state.sync = 'Needs review';
              state.message = 'An unsaved draft was recovered. Save it when ready.';
              return;
            }
          }
          state.record = remote;
          state.conflict = null;
          state.sync = 'Synced';
          state.message = '';
        } catch (error) {
          if (!currentAudit(state)) return;
          if ([401, 403, 404].includes(error.status)) {
            try { removeAuditDraft(state); } catch { /* The server has already denied access. */ }
            audit = null;
            status.textContent = error.message;
            return;
          }
          state.sync = 'Needs review';
          state.message = error.status === 409
            ? 'The review changed while saving. Check the latest version before retrying.'
            : `${error instanceof Error ? error.message : 'Review could not be loaded.'}${state.record ? ' Your draft remains in this browser tab.' : ''}`;
        } finally {
          if (currentAudit(state)) { state.busy = false; renderAudit(); }
          else if (!audit && content.isConnected) renderAudit();
        }
      }
      function openAudit(item) {
        if (!item?.canAudit) return;
        const state = { item, rootId: listing?.rootId, key: auditKey(item), owner: identity(),
          record: null, conflict: null, sync: 'Syncing', message: '', busy: true };
        try {
          const value = sessionStorage.getItem(state.key);
          if (value) {
            const draft = JSON.parse(value);
            if (!validAudit(draft)) throw new Error('The saved draft is invalid.');
            state.record = draft;
          }
        } catch (error) {
          state.sync = 'Needs review';
          state.message = `Cannot read the local review draft: ${error.message}`;
          state.busy = false;
          audit = state;
          renderAudit();
          return;
        }
        audit = state;
        void reconcileAudit(state, Boolean(state.record));
      }
      function renderQueue() {
        const host = content.querySelector?.('[data-pf-queue]');
        if (!host) return;
        const { queue } = uploads;
        if (!queue.length) {
          host.innerHTML = '';
          return;
        }
        const count = (...states) => queue.filter((entry) => states.includes(entry.status)).length;
        const active = count('waiting', 'uploading'), done = count('done'), problems = count('failed', 'skipped');
        const total = queue.reduce((sum, entry) => sum + (entry.status === 'skipped' || entry.status === 'failed' ? 0 : entry.size), 0);
        const sent = queue.reduce((sum, entry) => sum + (entry.status === 'done' ? entry.size
          : entry.status === 'uploading' ? entry.size * entry.progress / 100 : 0), 0);
        const label = { waiting: 'Waiting', uploading: 'Uploading', done: 'Uploaded', failed: 'Failed', skipped: 'Skipped' };
        const shown = queue.slice(-200);
        host.innerHTML = `<div class="pf-queue-head">
            <strong>${active ? `Uploading ${queue.length} ${queue.length === 1 ? 'file' : 'files'}… ${total ? Math.floor(sent / total * 100) : 0}%` : 'Uploads finished'}</strong>
            <span>${done} uploaded${problems ? ` · ${problems} not uploaded` : ''}${active ? ' · Keep this tab open' : ''}</span>
            ${active ? '' : button('Clear list', 'clear-queue')}
          </div>
          <progress max="100" value="${total ? Math.round(sent / total * 100) : active ? 0 : 100}" aria-label="Overall upload progress"></progress>
          <ul class="pf-queue-list">${queue.length > shown.length ? `<li class="pf-queue-more">${queue.length - shown.length} earlier files</li>` : ''}
            ${shown.map((entry) => `<li class="is-${entry.status}">
              <span class="pf-queue-name" title="${escapeHtml(entry.path)}">${escapeHtml(entry.path)}</span>
              <span class="pf-queue-size">${formatSize(entry.size)}</span>
              <span class="pf-queue-state">${entry.status === 'uploading' && entry.progress ? `${entry.progress}%` : label[entry.status]}</span>
              ${entry.error ? `<span class="pf-queue-error">${escapeHtml(entry.error)}</span>` : ''}
            </li>`).join('')}</ul>`;
      }

      function load(nextParent = parent, append = false, useCache = false) {
        const key = JSON.stringify([identity(), nextParent, append, useCache, append ? listing?.nextPageToken : null]);
        if (loading?.key === key && folderRequest && !folderRequest.signal.aborted) return loading.promise;
        const promise = loadFolder(nextParent, append, useCache);
        loading = { key, promise };
        promise.then(() => { if (loading?.promise === promise) loading = null; },
          () => { if (loading?.promise === promise) loading = null; });
        return promise;
      }
      async function loadFolder(nextParent, append, useCache) {
        const owner = checkCacheIdentity();
        stopPreviews();
        const key = nextParent || '';
        const cached = !append && useCache ? folderCache.get(key) : null;
        if (folderRequest) folderRequest.abort();
        const controller = new AbortController();
        folderRequest = controller;
        const apply = (next, nextItems) => {
          if (nextParent !== parent) {
            selected.clear();
            anchor = null;
            filter = '';
            audit = null;
          }
          parent = nextParent;
          items = nextItems;
          listing = next;
          if (audit && (audit.rootId !== next.rootId || !items.some((item) => item.id === audit.item.id && item.canAudit))) audit = null;
          renaming = null;
          creating = false;
          unitForm = null;
          render();
        };
        if (cached) apply(cached.listing, [...cached.items]);
        status.textContent = cached ? 'Showing cached files; checking Drive…' : 'Loading folder…';
        try {
          let next;
          const canDelta = cached?.listing.cursor && cached.listing.rootId && !cached.listing.nextPageToken;
          if (canDelta) {
            try {
              const delta = await request('delta', {
                parent: nextParent, rootId: cached.listing.rootId, cursor: cached.listing.cursor
              }, { signal: controller.signal });
              const indexed = new Map(cached.items.map((item) => [item.id, item]));
              delta.removed.forEach((id) => indexed.delete(id));
              delta.items.forEach((item) => indexed.set(item.id, item));
              next = { ...cached.listing, ...delta, items: [...indexed.values()] };
            } catch (error) {
              if (error.status !== 410) throw error;
            }
          }
          if (!next) next = await request('list', {
            parent: nextParent, ...(append ? { pageToken: listing.nextPageToken } : { includeCursor: true })
          }, { signal: controller.signal });
          if (controller.signal.aborted || owner !== identity() || !window.quoteStudioProjectFilesAvailable() || !content.isConnected) return;
          const combined = append ? [...new Map([...items, ...(next.items || [])].map((item) => [item.id, item])).values()] : (next.items || []);
          if (append && listing.cursor) next.cursor = listing.cursor;
          apply(next, combined);
          folderCache.set(key, { listing: next, items: [...combined] });
          status.textContent = '';
        } catch (error) {
          if (controller.signal.aborted || owner !== identity() || !content.isConnected) return;
          if ([401, 403, 404, 409].includes(error.status)) {
            folderCache.clear();
            content.innerHTML = button('Retry', 'refresh');
            listing = null;
            items = [];
            audit = null;
          }
          status.textContent = `${error instanceof Error ? error.message : 'Project Files request failed.'}${cached && listing ? ' Cached files may be out of date.' : ''}`;
          throw error;
        } finally {
          if (folderRequest === controller) folderRequest = null;
        }
      }
      const navigate = (id) => { void load(id || null, false, true).catch(() => {}); };
      function openItem(item) {
        if (!item) return;
        if (item.folder) navigate(item.id);
        else download([item]);
      }
      function download(list) {
        const files = list.filter((item) => !item.folder);
        if (!files.length) return;
        run(files.length === 1 ? `Downloading ${files[0].name}…` : `Downloading ${files.length} files…`, async () => {
          const concurrency = files.every((item) => Number.isSafeInteger(item.size) && item.size <= 10 * 1024 * 1024) ? 3 : 1;
          const pending = new Map();
          const begin = (index) => {
            if (index >= files.length) return;
            pending.set(index, request('download', { id: files[index].id })
              .then((blob) => ({ blob }), (error) => ({ error })));
          };
          for (let index = 0; index < Math.min(concurrency, files.length); index++) begin(index);
          for (const [index, item] of files.entries()) {
            if (files.length > 1) status.textContent = `Downloading ${item.name} (${index + 1} of ${files.length})…`;
            const result = await pending.get(index);
            pending.delete(index);
            if (result.error) throw result.error;
            const { blob } = result;
            if (!content.isConnected || !window.quoteStudioProjectFilesAvailable()) return '';
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = item.name;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            begin(index + concurrency);
            if (index < files.length - 1) await new Promise((resolve) => setTimeout(resolve, 400));
          }
          return files.length === 1 ? 'Download ready.' : `${files.length} downloads ready.`;
        });
      }
      function trash(list) {
        if (!list.length || !listing.admin) return;
        const what = list.length === 1
          ? `“${list[0].name}”${list[0].folder ? ' and everything inside it' : ''}`
          : `these ${list.length} items${list.some((item) => item.folder) ? ', including everything inside the selected folders,' : ''}`;
        if (!window.confirm(`Move ${what} to the Google Drive trash?`)) return;
        run('Moving to trash…', async () => {
          let moved = 0;
          try {
            for (const item of list) {
              await request('trash', { id: item.id });
              moved++;
            }
          } finally {
            selected.clear();
            await load();
          }
          return moved === 1 ? 'Item moved to the Google Drive trash.' : `${moved} items moved to the Google Drive trash.`;
        });
      }
      function move(item, complete) {
        if (!item || !(complete ? item.canComplete : item.canReopen)) return;
        if (complete && !window.confirm(`Mark “${item.name}” completed? It moves to the completed projects folder.`)) return;
        run(complete ? 'Moving to completed projects…' : 'Moving to current projects…', async () => {
          await request(complete ? 'complete' : 'reopen', { id: item.id });
          selected.clear();
          await load();
          return complete ? `“${item.name}” moved to completed projects.` : `“${item.name}” moved back to current projects.`;
        });
      }
      function openUnitForm(mode, item) {
        renaming = null;
        creating = false;
        filter = '';
        const parts = item ? unitParts(item.name) : { date: today(), client: '' };
        unitForm = { mode, id: item?.id, date: mode === 'duplicate' ? '' : parts.date, client: parts.client };
        renderItems();
      }
      function startRename(item) {
        if (!item?.canRename) return;
        if (item.unit) return openUnitForm('rename', item);
        creating = false;
        unitForm = null;
        renaming = item.id;
        renderItems();
      }
      function select(id, event) {
        const list = visible().map((item) => item.id);
        if (event.shiftKey && anchor && list.includes(anchor)) {
          const [from, to] = [list.indexOf(anchor), list.indexOf(id)].sort((a, b) => a - b);
          if (!event.ctrlKey && !event.metaKey) selected.clear();
          list.slice(from, to + 1).forEach((entry) => selected.add(entry));
        } else if (event.ctrlKey || event.metaKey) {
          if (selected.has(id)) selected.delete(id);
          else selected.add(id);
          anchor = id;
        } else {
          selected.clear();
          selected.add(id);
          anchor = id;
        }
        paintSelection();
      }

      uploads.view = {
        renderQueue: () => { if (content.isConnected) renderQueue(); },
        finished: (message, target) => {
          if (!content.isConnected) return;
          status.textContent = message;
          renderQueue();
          if (listing?.connected && (target === parent || !target || listing.path.some((part) => part.id === target) || items.some((item) => item.id === target))) {
            const previousParent = parent;
            load().then(() => { if (content.isConnected && parent === previousParent) status.textContent = message; }).catch(() => {});
          }
        }
      };
      // A drop needs upload rights in the target folder: the open folder, or one of the Designer's own projects listed in it.
      const canDrop = (event) => Boolean(listing?.connected && !content.disabled && Array.from(event.dataTransfer?.types || []).includes('Files')
        && (folderTile(event) || listing.canUpload !== false));
      const folderTile = (event) => {
        const tile = event.target.closest?.('[data-pf-item]');
        return tile && dropInto(find(tile.dataset.pfItem)) ? tile : null;
      };
      function showDrop(tile) {
        content.querySelector?.('[data-pf-explorer]')?.classList.add('is-dragging');
        const id = tile?.dataset.pfItem || null;
        if (id === dropFolder) return;
        dropFolder = id;
        content.querySelectorAll?.('[data-pf-item]').forEach((entry) => entry.classList.toggle('is-drop-target', entry === tile));
        const label = content.querySelector?.('[data-pf-drop-label]');
        if (label) label.textContent = `into ${id ? find(id).name : hereName()}`;
      }
      function endDrag() {
        dragDepth = 0;
        dropFolder = undefined;
        content.querySelector?.('[data-pf-explorer]')?.classList.remove('is-dragging');
        content.querySelectorAll?.('.is-drop-target').forEach((entry) => entry.classList.remove('is-drop-target'));
      }
      content.addEventListener('dragenter', (event) => {
        if (!canDrop(event)) return;
        event.preventDefault();
        dragDepth++;
        showDrop(folderTile(event));
      });
      content.addEventListener('dragover', (event) => {
        if (!canDrop(event)) {
          if (dropFolder !== undefined) endDrag();
          return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        showDrop(folderTile(event));
      });
      content.addEventListener('dragleave', (event) => {
        if (dragDepth > 0 && --dragDepth <= 0) endDrag();
      });
      content.addEventListener('drop', (event) => {
        if (!canDrop(event)) return;
        event.preventDefault();
        const target = folderTile(event)?.dataset.pfItem || parent;
        endDrag();
        const transfer = event.dataTransfer;
        // Entries must be read synchronously; the browser empties the drop data once this handler returns.
        const entries = Array.from(transfer.items || []).filter((entry) => entry.kind === 'file')
          .map((entry) => entry.webkitGetAsEntry?.()).filter(Boolean);
        enqueue(target, entries.length ? collectEntries(entries) : Promise.resolve(collectFiles(transfer.files)));
        status.textContent = 'Preparing upload…';
      });
      content.addEventListener('change', (event) => {
        const input = event.target.closest?.('[data-pf-input]');
        if (!input) return;
        const batch = collectFiles(input.files);
        input.value = '';
        enqueue(parent, Promise.resolve(batch));
      });
      content.addEventListener('input', (event) => {
        if (audit && event.target.closest?.('[data-file-form="audit"]') && ['status', 'notes'].includes(event.target.name)) {
          audit.record[event.target.name] = event.target.value;
          audit.sync = 'Needs review';
          const badge = content.querySelector?.('.pf-audit-badge');
          if (badge) { badge.textContent = 'Needs review'; badge.className = 'pf-audit-badge is-review'; }
          return;
        }
        if (!event.target.matches?.('[data-pf-search]')) return;
        filter = event.target.value;
        const host = content.querySelector?.('[data-pf-items]');
        if (host) host.scrollTop = 0;
        renderItems();
      });
      content.addEventListener('click', (event) => {
        const control = event.target.closest('[data-project-files-action]');
        if (control) {
          const { id, projectFilesAction: action } = control.dataset;
          const chosen = items.filter((item) => selected.has(item.id));
          if (action === 'open') navigate(id);
          else if (action === 'up') navigate(listing.path.at(-2)?.id);
          else if (action === 'refresh' || action === 'more') void load(parent, action === 'more').catch(() => {});
          else if (action === 'open-setup' && isAdmin()) {
            settingsPage = section;
            showView('settings');
          }
          else if (action === 'new-folder') {
            renaming = null;
            unitForm = null;
            creating = true;
            filter = '';
            renderItems();
          } else if (action === 'new-unit' && listing.canCreateUnit) openUnitForm('new');
          else if (action === 'duplicate-selected' && chosen[0]?.unit && listing.canCreateUnit) openUnitForm('duplicate', chosen[0]);
          else if (action === 'cancel-unit') {
            unitForm = null;
            renderItems();
          } else if (action === 'pick-files' || action === 'pick-folder') {
            content.querySelector(`[data-pf-input="${action === 'pick-files' ? 'files' : 'folder'}"]`)?.click();
          } else if (action === 'view-grid' || action === 'view-list') {
            view = action === 'view-grid' ? 'grid' : 'list';
            try { localStorage.setItem(viewKey, view); } catch { /* The view still changes for this visit. */ }
            render();
          } else if (action === 'sort') {
            const initialDir = id === 'size' || id === 'modified' ? -1 : 1;
            sort.dir = sort.key === id ? -sort.dir : initialDir;
            sort.key = id;
            renderItems();
          } else if (action === 'open-selected') openItem(chosen[0]);
          else if (action === 'download-selected') download(chosen);
          else if (action === 'audit-selected') openAudit(chosen[0]);
          else if (action === 'audit-retry') openAudit(audit?.item);
          else if (action === 'audit-close') { audit = null; renderAudit(); }
          else if (action === 'audit-use-saved' && audit?.conflict) {
            try {
              removeAuditDraft(audit);
              audit.record = audit.conflict;
              audit.conflict = null;
              audit.sync = 'Synced';
              audit.message = '';
            } catch (error) {
              audit.message = `Cannot remove the local draft: ${error.message}`;
            }
            renderAudit();
          } else if (action === 'audit-overwrite' && audit?.conflict
            && window.confirm('Overwrite the latest saved review with your draft?')) {
            audit.record.revision = audit.conflict.revision;
            audit.conflict = null;
            try { saveAuditDraft(audit); void reconcileAudit(audit, true); }
            catch (error) { audit.sync = 'Needs review'; audit.message = `Cannot save the local draft: ${error.message}`; renderAudit(); }
          }
          else if (action === 'rename-selected') startRename(chosen[0]);
          else if (action === 'complete-selected' || action === 'reopen-selected') move(chosen[0], action === 'complete-selected');
          else if (action === 'trash-selected') trash(chosen);
          else if (action === 'clear') {
            selected.clear();
            paintSelection();
          } else if (action === 'clear-queue' && !uploads.active) {
            uploads.queue.length = 0;
            renderQueue();
          }
          return;
        }
        if (event.target.closest('form')) return;
        const tile = event.target.closest('[data-pf-item]');
        if (tile?.dataset.pfItem) {
          const item = find(tile.dataset.pfItem);
          // A tap on a touch screen opens folders, because touch has no double-click.
          if (event.pointerType === 'touch' && item?.folder && !selected.size) navigate(item.id);
          else select(tile.dataset.pfItem, event);
        } else if (event.target.closest('[data-pf-items]') && selected.size) {
          selected.clear();
          paintSelection();
        }
      });
      content.addEventListener('dblclick', (event) => {
        if (event.target.closest('form')) return;
        const tile = event.target.closest('[data-pf-item]');
        if (tile?.dataset.pfItem) openItem(find(tile.dataset.pfItem));
      });
      content.addEventListener('keydown', (event) => {
        if (event.target.matches?.('[data-pf-unit-input]')) {
          if (event.key === 'Escape') {
            event.preventDefault();
            unitForm = null;
            renderItems();
            content.querySelector('[data-pf-items]')?.focus();
          }
          return;
        }
        if (event.target.matches?.('[data-pf-name-input]')) {
          if (event.key === 'Escape') {
            event.preventDefault();
            renaming = null;
            creating = false;
            renderItems();
            content.querySelector('[data-pf-items]')?.focus();
          }
          return;
        }
        if (!event.target.closest?.('[data-pf-items]')) return;
        const list = visible();
        const chosen = list.filter((item) => selected.has(item.id));
        const ctrl = event.ctrlKey || event.metaKey;
        if (event.key === 'Enter' && chosen.length === 1) openItem(chosen[0]);
        else if (event.key === 'Enter' && chosen.length > 1) download(chosen);
        else if (event.key === 'F2' && chosen.length === 1) startRename(chosen[0]);
        else if (event.key === 'Delete' && chosen.length && listing.admin) trash(chosen);
        else if (event.key === 'Backspace' && parent) navigate(listing.path.at(-2)?.id);
        else if (ctrl && event.key.toLowerCase() === 'a') {
          list.forEach((item) => selected.add(item.id));
          paintSelection();
        } else if (event.key === 'Escape' && selected.size) {
          selected.clear();
          paintSelection();
        } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key) && list.length) {
          const current = list.findIndex((item) => item.id === anchor);
          const host = content.querySelector('[data-pf-items]');
          const tiles = host.querySelectorAll('[data-pf-item]');
          const columns = view === 'grid' && tiles.length > 1
            ? Math.max(1, Array.from(tiles).filter((tile) => tile.offsetTop === tiles[0].offsetTop).length) : 1;
          const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
          const index = event.key === 'Home' ? 0 : event.key === 'End' ? list.length - 1
            : current < 0 ? 0 : Math.min(list.length - 1, Math.max(0, current + step));
          const id = list[index].id;
          const range = virtualRange(host, list.length);
          if (range && (index < range.first * range.columns || index >= range.last * range.columns)) {
            host.scrollTop = Math.floor(index / range.columns) * range.pitch;
            renderItems();
          }
          if (event.shiftKey) select(id, { shiftKey: true });
          else select(id, {});
          anchor = event.shiftKey ? anchor : id;
          host.querySelector(`[data-pf-item="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
        } else return;
        event.preventDefault();
      });
      content.addEventListener('focusout', (event) => {
        if (!event.target.matches?.('[data-pf-name-input]')) return;
        const { form } = event.target;
        // Clicking away saves the name, like Explorer.
        setTimeout(() => { if (form.isConnected && (renaming || creating)) form.requestSubmit(); }, 0);
      });
      content.addEventListener('submit', (event) => {
        event.preventDefault();
        const form = event.target;
        const action = form.dataset.fileForm;
        if (action === 'audit') {
          if (!audit?.record || audit.busy || audit.conflict) return;
          audit.record.status = String(form.querySelector('[name="status"]').value);
          audit.record.notes = String(form.querySelector('[name="notes"]').value);
          try { saveAuditDraft(audit); void reconcileAudit(audit, true); }
          catch (error) { audit.sync = 'Needs review'; audit.message = `Cannot save the local draft: ${error.message}`; renderAudit(); }
          return;
        }
        if (action === 'unit') {
          if (!unitForm) return;
          const editing = unitForm;
          const date = String(form.querySelector('[name="date"]')?.value || '');
          const client = String(form.querySelector('[name="client"]')?.value || '').trim();
          run(editing.mode === 'rename' ? 'Saving…' : 'Creating folder and standard subfolders…', async () => {
            const result = editing.mode === 'rename'
              ? await request('rename', { id: editing.id, date, client })
              : await request('unit', { parent, date, client });
            await load();
            const focus = editing.mode === 'rename' ? editing.id : result.id;
            if (focus && find(focus)) {
              selected.clear();
              selected.add(focus);
              anchor = focus;
              paintSelection();
            }
            return editing.mode === 'rename' ? `Renamed to “${result.name}”.` : `“${result.name}” created with its standard subfolders.`;
          });
          return;
        }
        const id = form.dataset.id || undefined;
        const name = String(form.querySelector('[name="name"]')?.value || '').trim();
        const unchanged = action === 'rename' && find(id)?.name === name;
        renaming = null;
        creating = false;
        if (!name || unchanged) {
          renderItems();
          return;
        }
        run(action === 'folder' ? 'Creating folder…' : 'Renaming…', async () => {
          const result = await request(action, { parent, id, name });
          await load();
          const focus = action === 'folder' ? result.id : id;
          if (focus && find(focus)) {
            selected.clear();
            selected.add(focus);
            anchor = focus;
            paintSelection();
          }
          return action === 'folder' ? `Folder “${name}” created.` : 'Renamed.';
        });
      });
      content.innerHTML = button('Retry', 'refresh');
      navigate(null);
    });
    return `<div class="page-heading"><div><p class="eyebrow">Design & audit workspace</p><h1>Project Files</h1>
      <p>Organize project plans, 3D assets, videos, audit documents, and other files in Google Drive folders.</p></div></div>
      ${window.quoteStudioSiteWorkAvailable?.() ? `<section class="section-card"><div class="section-card-body" data-site-work-photos-host>${window.renderQuoteStudioSiteWork(true)}</div></section>` : ''}
      ${panel('data-project-files-browser', 'Folders and files', 'Designers and Auditors work in their own folder: add a dated client folder with New project or New period (or Duplicate structure), then add files inside its standard subfolders. Standard folders (marked with a lock) are set up by Admins; only Admins can move items to trash.')}`;
  };
};

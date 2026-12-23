'use strict';

window.installQuoteStudioProjectFiles = ({ client, isAdmin }) => {
  const section = 'project-files-drive';
  SETTINGS_PAGES.splice(-2, 0, [section, 'Google Drive (Project Files)']);
  window.quoteStudioCanConfigureProjectFiles = isAdmin;

  function folderIdFrom(value) {
    const text = String(value || '').trim();
    const id = /\/folders\/([A-Za-z0-9_-]+)/.exec(text)?.[1]
      || /[?&]id=([A-Za-z0-9_-]+)/.exec(text)?.[1]
      || text;
    return /^[A-Za-z0-9_-]{1,200}$/.test(id) ? id : '';
  }

  async function request(action, data = {}) {
    const token = await client.accessToken();
    let response;
    try {
      response = await client.fetch(`${client.url}/functions/v1/project-files`, {
        method: 'POST',
        headers: { apikey: client.key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json',
          ...(action === 'connect-personal' ? { 'X-Requested-With': 'XmlHttpRequest' } : {}) },
        body: JSON.stringify({ action, ...data }),
        cache: 'no-store',
        ...(action !== 'download' ? { signal: AbortSignal.timeout(60000) } : {})
      });
    } catch (error) {
      // An undeployed function or a wrong APP_ORIGIN fails the CORS preflight, which browsers report only as a network error.
      if (error instanceof TypeError) {
        throw new Error('Cannot reach the Project Files server. Deploy the project-files Edge Function and set APP_ORIGIN to this site’s address (see README > Project Files).');
      }
      throw error;
    }
    if (!response.ok) {
      const detail = response.headers.get('Content-Type')?.includes('application/json') ? await response.json() : {};
      if (response.status === 404 && !detail.error) throw new Error('Project Files is not deployed. Ask your Admin to deploy the Edge Function.');
      throw new Error(detail.error || `Project Files request failed (${response.status}).`);
    }
    return action === 'download' ? response.blob() : response.json();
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
  renderSettings = () => {
    if (settingsPage === section && !isAdmin()) settingsPage = 'studio';
    const base = originalSettings();
    if (settingsPage !== section) return base;
    mount('[data-project-files-config]', (content, run, status) => {
      let folderId = '', personal = false, oauthClientId = '';
      function render({ oauthMissing = false } = {}) {
        content.innerHTML = `<div class="settings-stack">${personal
          ? '<p>Project Files is connected to a folder in My Drive. Reconnect using the original Google account.</p>'
          : `<form class="settings-stack">
          <label class="field-group"><span class="field-label">Shared Drive folder link or ID</span>
            <input class="form-control" name="id" value="${escapeHtml(folderId)}" required maxlength="2000" spellcheck="false">
            <span class="field-help">Paste the folder’s Google Drive link, or the ID after /folders/. The workspace service account must have Content manager access to the Shared Drive.</span>
          </label>
          ${submit(folderId ? 'Verify and save folder' : 'Connect folder')}
        </form>`}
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
        return 'My Google Drive connected.';
      });
    });
    return base + panel('data-project-files-config', 'Project Files storage', 'Connect Google Drive for the real workspace.');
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
    refresh: '<path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5"/>'
  };
  const tool = (label, action, glyph, extra = '') => `<button class="pf-tool" type="button" data-project-files-action="${action}"
    title="${label}" ${extra}>${svg(glyph)}<span>${label}</span></button>`;
  function iconMarkup(item) {
    const { kind, ext } = fileKind(item);
    if (kind === 'folder') {
      return `<span class="pf-icon pf-icon-folder">${svg('<path class="pf-folder-back" d="M4 10a4 4 0 0 1 4-4h11l5 5h16a4 4 0 0 1 4 4v21a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/><path class="pf-folder-front" d="M4 18a3 3 0 0 1 3-3h34a3 3 0 0 1 3 3v18a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/>', '0 0 48 44')}</span>`;
    }
    return `<span class="pf-icon pf-icon-file pf-kind-${kind}">${svg('<path class="pf-sheet" d="M9 3h19l10 10v30a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path class="pf-fold" d="M28 3v8a2 2 0 0 0 2 2h8"/>', '0 0 44 48')}${ext
      ? `<span class="pf-ext">${escapeHtml(ext.slice(0, 4).toUpperCase())}</span>` : ''}</span>`;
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
      let anchor = null, renaming = null, creating = false, filter = '', dragDepth = 0, dropFolder = null;
      const sort = { key: 'name', dir: 1 };
      let view = 'grid';
      try { view = localStorage.getItem(viewKey) === 'list' ? 'list' : 'grid'; } catch { view = 'grid'; }
      const find = (id) => items.find((item) => item.id === id);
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
              ${tool('New folder', 'new-folder', glyphs.newFolder)}
              ${tool('Upload files', 'pick-files', glyphs.upload)}
              ${tool('Upload folder', 'pick-folder', glyphs.uploadFolder)}
              <span class="pf-tools-spacer"></span>
              <div class="pf-segmented" role="group" aria-label="View">
                ${tool('Large icons', 'view-grid', glyphs.grid, `aria-pressed="${view === 'grid'}"`)}
                ${tool('Details', 'view-list', glyphs.list, `aria-pressed="${view === 'list'}"`)}
              </div>
            </div>
          </div>
          <div class="pf-selection" data-pf-selection></div>
          <div class="pf-pane" data-pf-pane>
            <div class="pf-items pf-view-${view}" role="listbox" aria-multiselectable="true" aria-label="Items in ${escapeHtml(hereName())}"
              tabindex="0" data-pf-items></div>
            <div class="pf-drop-overlay" aria-hidden="true"><div>${svg(glyphs.upload)}<strong>Drop to upload</strong>
              <span data-pf-drop-label>into ${escapeHtml(hereName())}</span></div></div>
          </div>
          ${listing.nextPageToken ? `<div class="pf-more">${button('Load more', 'more')}</div>` : ''}
          <div class="pf-queue" data-pf-queue></div>
          <input type="file" multiple hidden data-pf-input="files">
          <input type="file" multiple hidden webkitdirectory data-pf-input="folder">
        </div>`;
        renderItems();
        renderQueue();
      }

      function nameForm(action, value, id = '') {
        return `<form class="pf-name-form" data-file-form="${action}" data-id="${escapeHtml(id)}">
          <input class="form-control" name="name" required maxlength="200" value="${escapeHtml(value)}" aria-label="${action === 'folder' ? 'New folder name' : 'New name'}"
            spellcheck="false" data-pf-name-input></form>`;
      }
      function itemMarkup(item) {
        const kind = fileKind(item);
        const on = selected.has(item.id);
        return `<div class="pf-item${item.folder ? ' is-folder' : ''}${on ? ' is-selected' : ''}" role="option" aria-selected="${on}"
          data-pf-item="${escapeHtml(item.id)}" title="${escapeHtml(item.name)}">
          ${iconMarkup(item)}
          ${renaming === item.id ? nameForm('rename', item.name, item.id) : `<span class="pf-name">${escapeHtml(item.name)}</span>`}
          <span class="pf-type">${escapeHtml(kind.label)}</span>
          <span class="pf-size">${item.folder ? '' : formatSize(item.size)}</span>
          <span class="pf-modified">${formatDate(item.modified)}</span>
        </div>`;
      }
      function renderItems() {
        const host = content.querySelector?.('[data-pf-items]');
        if (!host) return;
        for (const id of selected) if (!find(id)) selected.delete(id);
        const list = visible();
        const header = (key, label) => `<button type="button" class="pf-sort" data-project-files-action="sort" data-id="${key}"
          aria-sort="${sort.key === key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}">${label}${sort.key === key ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}</button>`;
        host.innerHTML = `${view === 'list' ? `<div class="pf-head" role="presentation">${header('name', 'Name')}${header('type', 'Type')}${header('size', 'Size')}${header('modified', 'Modified')}</div>` : ''}
          ${creating ? `<div class="pf-item is-folder is-selected" role="option" aria-selected="true">
            ${iconMarkup({ folder: true })}${nameForm('folder', 'New folder')}</div>` : ''}
          ${list.map(itemMarkup).join('')}
          ${!list.length && !creating ? `<div class="pf-empty">${svg(glyphs.upload)}
            <strong>${filter ? 'No items match your search' : 'This folder is empty'}</strong>
            <span>Drag files or whole folders here, or use Upload files.</span></div>` : ''}`;
        const input = host.querySelector('[data-pf-name-input]');
        if (input) {
          input.focus();
          const dot = input.value.lastIndexOf('.');
          input.setSelectionRange(0, renaming && dot > 0 && !find(renaming)?.folder ? dot : input.value.length);
        }
        renderSelection();
      }
      function renderSelection() {
        const host = content.querySelector?.('[data-pf-selection]');
        if (!host) return;
        const chosen = items.filter((item) => selected.has(item.id));
        const files = chosen.filter((item) => !item.folder).length;
        host.innerHTML = chosen.length ? `<span class="pf-count"><strong>${chosen.length}</strong> selected</span>
          ${chosen.length === 1 && chosen[0].folder ? button('Open', 'open-selected') : ''}
          ${files ? button(files > 1 ? `Download ${files} files` : 'Download', 'download-selected') : ''}
          ${chosen.length === 1 && chosen[0].canRename ? button('Rename', 'rename-selected') : ''}
          ${listing.admin ? button('Move to trash', 'trash-selected') : ''}
          ${button('Clear selection', 'clear')}`
          : `<span class="pf-hint">Double-click to open · Ctrl or Shift + click to select several · Drag files or folders here to upload${listing.admin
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

      async function load(nextParent = parent, append = false) {
        const next = await request('list', { parent: nextParent, ...(append ? { pageToken: listing.nextPageToken } : {}) });
        if (nextParent !== parent) {
          selected.clear();
          anchor = null;
          filter = '';
        }
        parent = nextParent;
        items = append ? [...items, ...next.items] : (next.items || []);
        listing = next;
        renaming = null;
        creating = false;
        render();
      }
      const navigate = (id) => run('Loading folder…', () => load(id || null));
      function openItem(item) {
        if (!item) return;
        if (item.folder) navigate(item.id);
        else download([item]);
      }
      function download(list) {
        const files = list.filter((item) => !item.folder);
        if (!files.length) return;
        run(files.length === 1 ? `Downloading ${files[0].name}…` : `Downloading ${files.length} files…`, async () => {
          for (const [index, item] of files.entries()) {
            if (files.length > 1) status.textContent = `Downloading ${item.name} (${index + 1} of ${files.length})…`;
            const blob = await request('download', { id: item.id });
            if (!content.isConnected || !window.quoteStudioProjectFilesAvailable()) return '';
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = item.name;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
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
            await load().catch(() => {});
          }
          return moved === 1 ? 'Item moved to the Google Drive trash.' : `${moved} items moved to the Google Drive trash.`;
        });
      }
      function startRename(item) {
        if (!item?.canRename) return;
        creating = false;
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
            load().catch(() => {});
          }
        }
      };
      const canDrop = (event) => Boolean(listing?.connected && !content.disabled && Array.from(event.dataTransfer?.types || []).includes('Files'));
      const folderTile = (event) => {
        const tile = event.target.closest?.('[data-pf-item]');
        return tile && find(tile.dataset.pfItem)?.folder ? tile : null;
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
        if (!canDrop(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        showDrop(folderTile(event));
      });
      content.addEventListener('dragleave', (event) => {
        if (canDrop(event) && --dragDepth <= 0) endDrag();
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
        if (!event.target.matches?.('[data-pf-search]')) return;
        filter = event.target.value;
        renderItems();
      });
      content.addEventListener('click', (event) => {
        const control = event.target.closest('[data-project-files-action]');
        if (control) {
          const { id, projectFilesAction: action } = control.dataset;
          const chosen = items.filter((item) => selected.has(item.id));
          if (action === 'open') navigate(id);
          else if (action === 'up') navigate(listing.path.at(-2)?.id);
          else if (action === 'refresh' || action === 'more') run('Loading folder…', () => load(parent, action === 'more'));
          else if (action === 'new-folder') {
            renaming = null;
            creating = true;
            filter = '';
            renderItems();
          } else if (action === 'pick-files' || action === 'pick-folder') {
            content.querySelector(`[data-pf-input="${action === 'pick-files' ? 'files' : 'folder'}"]`)?.click();
          } else if (action === 'view-grid' || action === 'view-list') {
            view = action === 'view-grid' ? 'grid' : 'list';
            try { localStorage.setItem(viewKey, view); } catch { /* The view still changes for this visit. */ }
            render();
          } else if (action === 'sort') {
            sort.dir = sort.key === id ? -sort.dir : 1;
            sort.key = id;
            renderItems();
          } else if (action === 'open-selected') openItem(chosen[0]);
          else if (action === 'download-selected') download(chosen);
          else if (action === 'rename-selected') startRename(chosen[0]);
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
      run('Loading project files…', () => load());
    });
    return `<div class="page-heading"><div><p class="eyebrow">Design workspace</p><h1>Project Files</h1>
      <p>Organize project plans, 3D assets, videos, and other files in Google Drive folders.</p></div></div>
      ${panel('data-project-files-browser', 'Folders and files', 'Drag files or whole folders in to upload them. Designers can add items and rename their own; only Admins can move items to trash.')}`;
  };
};

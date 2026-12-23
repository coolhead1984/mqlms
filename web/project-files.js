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

  window.renderQuoteStudioProjectFiles = () => {
    mount('[data-project-files-browser]', (content, run) => {
      let parent = null, listing = null, items = [];
      function render() {
        if (!listing.connected) {
          content.innerHTML = `<p>Project Files is not connected. ${isAdmin()
            ? 'Connect Google Drive under Settings > Google Drive (Project Files).'
            : 'Ask an Admin to connect Google Drive.'}</p>${button('Refresh', 'refresh')}`;
          return;
        }
        content.innerHTML = `<div class="settings-stack">
          <div class="project-files-actions" aria-label="Folder path">
            ${button('All project files', 'open', '', !parent ? 'aria-current="page"' : '')}
            ${listing.path.map((part) => button(part.name, 'open', part.id, part.id === parent ? 'aria-current="page"' : '')).join('')}
            ${button('Refresh', 'refresh')}
          </div>
          <div class="form-grid">
            <form data-file-form="folder" class="settings-stack">
              ${nameInput('New folder name')}<div>${submit('Create folder')}</div>
            </form>
            <form data-file-form="upload" class="settings-stack">
              <label class="field-group"><span class="field-label">Choose a file</span>
                <input class="form-control" type="file" name="file" required></label>
              <div>${submit('Upload file')}</div>
            </form>
          </div>
          ${items.length ? `<ul class="project-files-list">
            ${items.map((item) => `<li>
              <div class="project-files-actions">
                <strong>${item.folder ? 'Folder: ' : ''}${escapeHtml(item.name)}</strong>
                ${button(item.folder ? 'Open' : 'Download', item.folder ? 'open' : 'download', item.id)}
                ${listing.admin ? button('Move to trash', 'trash', item.id) : ''}
              </div>
              ${item.canRename ? `<details><summary>Rename</summary>
                <form data-file-form="rename" data-id="${escapeHtml(item.id)}" class="project-files-actions">
                  ${nameInput('New name', item.name)}${submit('Save name')}
                </form></details>` : ''}
            </li>`).join('')}
          </ul>` : '<p>No project files on this page.</p>'}
          ${listing.nextPageToken ? `<div>${button('Load more', 'more')}</div>` : ''}
        </div>`;
      }
      async function load(nextParent = parent, append = false) {
        const next = await request('list', { parent: nextParent, ...(append ? { pageToken: listing.nextPageToken } : {}) });
        parent = nextParent;
        items = append ? [...items, ...next.items] : (next.items || []);
        listing = next;
        render();
      }
      content.innerHTML = button('Retry', 'refresh');
      content.addEventListener('click', (event) => {
        const control = event.target.closest('[data-project-files-action]');
        if (!control) return;
        const { id, projectFilesAction: action } = control.dataset;
        const item = items.find((entry) => entry.id === id);
        if (action === 'open' || action === 'refresh' || action === 'more') {
          run('Loading folder…', () => load(action === 'open' ? id || null : parent, action === 'more'));
        } else if (action === 'trash' && item && window.confirm(`Move “${item.name}”${item.folder ? ' and everything inside it' : ''} to the Google Drive trash?`)) {
          run('Moving item to trash…', async () => {
            await request('trash', { id });
            await load();
            return 'Item moved to the Google Drive trash.';
          });
        } else if (action === 'download' && item) {
          run(`Downloading ${item.name}…`, async () => {
            const blob = await request('download', { id });
            if (!content.isConnected || !window.quoteStudioProjectFilesAvailable()) return;
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = item.name;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            return 'Download ready.';
          });
        }
      });
      content.addEventListener('submit', (event) => {
        event.preventDefault();
        const form = event.target;
        const data = new FormData(form);
        const action = form.dataset.fileForm;
        const file = data.get('file');
        run(action === 'upload' ? `Uploading ${file.name}… Keep this tab open.` : 'Saving to Google Drive…', async () => {
          if (action === 'upload') {
            const { uploadUrl, mimeType } = await request('upload', { parent, name: file.name, size: file.size, mimeType: file.type });
            if (!content.isConnected || !window.quoteStudioProjectFilesAvailable()) return 'Upload canceled before transfer.';
            const response = await client.fetch(uploadUrl, {
              method: 'PUT', headers: { 'Content-Type': mimeType }, body: file, credentials: 'omit', redirect: 'error'
            });
            if (!response.ok) throw new Error(`Google Drive did not confirm the upload (${response.status}).`);
            const uploaded = await response.json();
            if (typeof uploaded?.id !== 'string' || !uploaded.id) throw new Error('Google Drive did not return the uploaded file ID.');
          } else {
            await request(action, { parent, id: form.dataset.id, name: data.get('name') });
          }
          await load();
          return action === 'upload' ? 'File uploaded to Google Drive.' : 'Saved to Google Drive.';
        });
      });
      run('Loading project files…', () => load());
    });
    return `<div class="page-heading"><div><p class="eyebrow">Design workspace</p><h1>Project Files</h1>
      <p>Organize project plans, 3D assets, videos, and other files in Google Drive folders.</p></div></div>
      ${panel('data-project-files-browser', 'Folders and files', 'Designers can add files and folders and rename their own items. Only Admins can move items to trash.')}`;
  };
};

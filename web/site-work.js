'use strict';

window.installQuoteStudioSiteWork = ({client, userId, workspace, sessionVersion, isAdmin, role = () => isAdmin() ? 'admin' : 'site_engineer'}) => {
  const identity = () => `${workspace()}:${userId()}`;
  let owner = '', ownerSession = -1, generation = 0, projects = [], people = [], loaded = false, loading = false, error = '';
  const downloadedFileCache = new Map();

  const portalLink = (project) => {
    const url = new URL('portal.html', window.location.href);
    url.hash = project.token;
    return url.href;
  };
  const secureOrigin = () => {
    const url = new URL(window.location.href);
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname));
  };
  const refresh = async () => {
    const requestOwner = identity(), requestSession = sessionVersion(), requestGeneration = ++generation;
    loading = true;
    error = '';
    try {
      const [nextProjects, nextPeople] = await Promise.all([
        client.listSiteWorkProjects(), isAdmin() ? client.listSiteWorkPeople() : Promise.resolve([])
      ]);
      if (requestOwner !== identity() || requestSession !== sessionVersion() || requestGeneration !== generation
        || !window.quoteStudioSiteWorkAvailable()) return;
      if (!Array.isArray(nextProjects) || !Array.isArray(nextPeople)
        || nextProjects.some((project) => !project || typeof project.id !== 'string' || !project.id
          || typeof project.name !== 'string'
          || (isAdmin() && (!Number.isSafeInteger(Number(project.revision)) || Number(project.revision) < 0
            || !Array.isArray(project.assignees) || project.assignees.some((id) => typeof id !== 'string')
            || (project.token !== null && (typeof project.token !== 'string' || !/^[0-9a-f]{64}$/.test(project.token)))
            || (project.clientName !== null && typeof project.clientName !== 'string')
            || typeof project.update !== 'string' || typeof project.reminderMessage !== 'string'
            || typeof project.reminderAmount !== 'number' || !Number.isFinite(project.reminderAmount) || project.reminderAmount < 0)))
        || nextPeople.some((person) => !person || typeof person.user_id !== 'string'
          || typeof person.username !== 'string' || !['designer','site_engineer'].includes(person.role))
        || new Set(nextProjects.map((project) => project.id)).size !== nextProjects.length) {
        throw new Error('The site work service returned invalid project assignments.');
      }
      projects = nextProjects.map((project) => isAdmin()
        ? {...project, revision:Number(project.revision), reminderAmount:Number(project.reminderAmount)} : project);
      people = nextPeople;
      loaded = true;
    } catch (failure) {
      if (requestOwner === identity() && requestSession === sessionVersion() && requestGeneration === generation
        && window.quoteStudioSiteWorkAvailable()) {
        projects = [];
        people = [];
        loaded = false;
        error = failure instanceof Error ? failure.message : 'Project assignments could not be loaded.';
      }
    } finally {
      if (requestOwner === identity() && requestGeneration === generation) {
        loading = false;
        if (currentView === 'site-work') showView('site-work', {syncDrive:false});
        else if (currentView === 'project-files') {
          const host = pageContent.querySelector('[data-site-work-photos-host]');
          if (host) host.innerHTML = window.renderQuoteStudioSiteWork(true);
        }
      }
    }
  };
  window.renderQuoteStudioSiteWork = (photosOnly = false) => {
    if (!window.quoteStudioSiteWorkAvailable()) return '<p class="report-notice" role="alert">Site work is unavailable for this account.</p>';
    if (isAdmin() && !secureOrigin()) return '<p class="report-notice" role="alert">Use HTTPS to manage private customer links and project assignments.</p>';
    if (owner !== identity() || ownerSession !== sessionVersion()) {
      owner = identity();
      ownerSession = sessionVersion();
      generation++;
      projects = [];
      people = [];
      loaded = false;
      loading = false;
      error = '';
      downloadedFileCache.clear();
    }
    if (!loaded && !loading && !error) void refresh();
    const notice = loading ? '<p role="status">Loading assigned projects...</p>' : error
      ? `<p class="report-notice" role="alert">${escapeHtml(error)}</p>` : '';
    const phrases = window.quoteStudioSiteWorkPhrases?.() || {};
    const phrasePicker = (kind, field) => phrases[kind]?.length ? `<select class="form-control site-work-phrase" data-site-work-phrase="${field}" aria-label="Insert a saved line">
      <option value="">Insert a saved line…</option>${phrases[kind].map((line) => `<option value="${escapeHtml(line)}">${escapeHtml(line)}</option>`).join('')}</select>` : '';
    const projectCard = (project) => {
      const progress = `<section class="section-card" data-site-work-updates data-project-id="${escapeHtml(project.id)}">
        <div class="section-card-heading"><strong>Progress updates</strong></div>
        <div class="section-card-body settings-stack">
          <p>Updates are visible to anyone with this project's customer link.</p>
          <form data-site-work-update="true" data-project-id="${escapeHtml(project.id)}" class="settings-stack">
            <div class="field-group"><span class="field-label">Post a progress update</span>${phrasePicker('progress', 'message')}
              <textarea class="form-control" name="message" maxlength="2000" rows="3" required aria-label="Post a progress update"></textarea></div>
            <button class="button button-secondary" type="submit">Post update</button>
          </form>
          <div data-site-work-history role="status" aria-live="polite">Open to load updates.</div>
        </div></section>`;
      const files = `<section class="section-card" data-site-work-files data-project-id="${escapeHtml(project.id)}" ${photosOnly ? 'data-site-work-photos-only="true"' : ''}>
        <div class="section-card-heading"><strong>${photosOnly ? 'Site photos' : 'Photos and documents'}</strong></div>
        <div class="section-card-body"><button class="button button-secondary button-small" type="button" data-site-work-folder="${escapeHtml(project.id)}">Create or retry Drive folder</button>
        ${isAdmin() ? '<p data-site-work-folder-link></p>' : ''}
        <div data-site-work-files-content role="status" aria-live="polite">Open to load files.</div></div></section>`;
      if (photosOnly) return `<details class="section-card" data-site-work-project data-project-id="${escapeHtml(project.id)}"><summary class="section-card-heading"><strong>${escapeHtml(project.name)}</strong>${project.clientName ? ` · ${escapeHtml(project.clientName)}` : ''}</summary>
        <div class="section-card-body">${!isAdmin() || project.revision ? files : '<p>Save project settings in Site work to enable photos.</p>'}</div></details>`;
      if (!isAdmin()) return `<details class="section-card" data-site-work-project data-project-id="${escapeHtml(project.id)}"><summary class="section-card-heading"><strong>${escapeHtml(project.name)}</strong>${project.clientName ? ` · ${escapeHtml(project.clientName)}` : ''}</summary>
        <div class="section-card-body settings-stack">${progress + files}</div></details>`;
      const missing = project.assignees.filter((id) => !people.some((person) => person.user_id === id));
      return `<details class="section-card" data-site-work-project data-project-id="${escapeHtml(project.id)}"><summary class="section-card-heading"><strong>${escapeHtml(project.name)}</strong>${project.clientName ? ` · ${escapeHtml(project.clientName)}` : ''}</summary>
        <div class="section-card-body settings-stack">
        <form data-site-work-assignment-form data-project-id="${escapeHtml(project.id)}" class="settings-stack">
          <p>Assign active Designers and Site Engineers to this project.</p>
          ${missing.length ? `<p class="report-notice" role="alert">${missing.length} previously assigned account(s) are inactive or no longer eligible. Saving removes those assignments.</p>` : ''}
          ${people.length ? people.map((person) => `<label><input type="checkbox" name="assignee" value="${escapeHtml(person.user_id)}" ${project.assignees.includes(person.user_id) ? 'checked' : ''}>
            ${escapeHtml(person.username)} · ${person.role === 'designer' ? 'Designer' : 'Site Engineer'}</label>`).join('')
            : '<p>No eligible active Designers or Site Engineers. Create their accounts in Settings &gt; Users.</p>'}
          <h3>Customer link</h3>
          <p>Anyone with this private link can see the project update and payment reminder. Disabling it revokes all copies, including links on previously shared documents.</p>
          <label><input type="checkbox" name="enabled" ${project.token ? 'checked' : ''}> Enable customer link</label>
          ${project.token ? `<label class="field-group"><span class="field-label">Private customer link</span><input class="form-control" readonly value="${escapeHtml(portalLink(project))}"></label>
            <div><button class="button button-secondary button-small" type="button" data-site-work-copy="link" data-project-id="${escapeHtml(project.id)}">Copy link</button>
            <button class="button button-secondary button-small" type="button" data-site-work-copy="greeting" data-project-id="${escapeHtml(project.id)}">Copy greeting and link</button></div>` : ''}
          <div class="field-group"><span class="field-label">Customer-visible project update</span>${phrasePicker('update', 'update')}<textarea class="form-control" name="update" maxlength="2000" rows="3" aria-label="Customer-visible project update">${escapeHtml(project.update)}</textarea></div>
          <label class="field-group"><span class="field-label">Payment reminder amount (0 means no amount)</span><input class="form-control" name="reminderAmount" type="number" min="0" max="999999999999.99" step="0.01" value="${project.reminderAmount}" required></label>
          <div class="field-group"><span class="field-label">Payment reminder message</span>${phrasePicker('reminder', 'reminderMessage')}<textarea class="form-control" name="reminderMessage" maxlength="1000" rows="2" aria-label="Payment reminder message">${escapeHtml(project.reminderMessage)}</textarea></div>
          <button class="button button-secondary" type="submit" ${loading ? 'disabled' : ''}>Save project settings</button>
        </form>
        ${project.revision ? progress + files : '<p>Save project settings to enable progress updates and files.</p>'}</div></details>`;
    };
    return `${photosOnly ? '<h2>Site work photos</h2><p>Photos are stored in the project portal folder and shared with the customer when uploaded.</p>' : `<div class="page-heading"><div><p class="eyebrow">Project progress</p><h1>Site work</h1>
      <p>${isAdmin() ? 'Manage project assignments for site engineers and designers.' : 'Projects assigned to your account.'}</p>
      <p>Site photos are visible to the customer; documents are private until explicitly shared.</p></div></div>`}
      ${notice}<button class="button button-secondary button-small" type="button" data-site-work-refresh ${loading ? 'disabled' : ''}>Reload projects</button>
      <div class="settings-stack">${loaded && !projects.length ? `<p>${isAdmin() ? 'No projects available. Create a project first.' : 'No projects are assigned to your account.'}</p>` : ''}
      ${projects.map(projectCard).join('')}</div>`;
  };
  const loadUpdates = async (panel) => {
    const history = panel.querySelector('[data-site-work-history]');
    const requestOwner = identity(), requestSession = sessionVersion();
    const requestId = Number(panel.dataset.updateRequest || 0) + 1;
    panel.dataset.updateRequest = String(requestId);
    history.textContent = 'Loading progress updates...';
    try {
      const updates = await client.listSiteWorkUpdates(panel.dataset.projectId);
      if (requestOwner !== identity() || requestSession !== sessionVersion() || String(requestId) !== panel.dataset.updateRequest
        || !window.quoteStudioSiteWorkAvailable()) return;
      if (!Array.isArray(updates) || updates.some((entry) => typeof entry?.id !== 'string' || typeof entry.message !== 'string'
        || typeof entry.createdAt !== 'string' || !Number.isFinite(Date.parse(entry.createdAt)))) {
        throw new Error('The project update history is invalid.');
      }
      history.innerHTML = updates.length ? updates.map((entry) => `<article class="section-card">
        <div class="section-card-body"><strong>${escapeHtml(new Date(entry.createdAt).toLocaleDateString())}</strong>
        <p style="white-space:pre-wrap">${escapeHtml(entry.message)}</p>
        ${isAdmin() ? `<button type="button" class="button button-secondary button-small" data-site-work-delete="${escapeHtml(entry.id)}">Remove update</button>` : ''}
        </div></article>`).join('')
        : '<p>No progress updates have been posted yet.</p>';
    } catch (failure) {
      if (requestOwner === identity() && requestSession === sessionVersion() && String(requestId) === panel.dataset.updateRequest
        && window.quoteStudioSiteWorkAvailable()) {
        history.textContent = failure instanceof Error ? failure.message : 'Project updates could not be loaded.';
      }
    }
  };
  const loadFiles = async (panel) => {
    const content = panel.querySelector('[data-site-work-files-content]');
    const requestOwner = identity(), requestSession = sessionVersion();
    const requestId = Number(panel.dataset.fileRequest || 0) + 1;
    panel.dataset.fileRequest = String(requestId);
    content.textContent = 'Loading project files...';
    try {
      const [files, categories] = await Promise.all([
        client.listSiteWorkFiles(panel.dataset.projectId), client.listSiteWorkFileCategories(panel.dataset.projectId)
      ]);
      if (requestOwner !== identity() || requestSession !== sessionVersion() || String(requestId) !== panel.dataset.fileRequest
        || !window.quoteStudioSiteWorkAvailable()) return;
      const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
      if (!Array.isArray(files) || !Array.isArray(categories)
        || files.some((file) => !file || !uuid.test(file.id) || typeof file.name !== 'string'
          || !['photo','document'].includes(file.kind) || typeof file.mimeType !== 'string'
          || !Number.isSafeInteger(file.size) || file.size < 1 || typeof file.ready !== 'boolean'
          || typeof file.shared !== 'boolean' || typeof file.canRetry !== 'boolean' || typeof file.createdAt !== 'string'
          || !Number.isFinite(Date.parse(file.createdAt))
          || (file.categoryId !== null && !uuid.test(file.categoryId))
          || (file.category !== null && typeof file.category !== 'string'))
        || categories.some((category) => !category || !uuid.test(category.id) || typeof category.name !== 'string')) {
        throw new Error('The project file list is invalid.');
      }
      panel.siteWorkFiles = files;
      const canPhoto = ['admin','site_engineer'].includes(role());
      const canDocument = panel.dataset.siteWorkPhotosOnly !== 'true' && ['admin','designer'].includes(role());
      const visibleFiles = panel.dataset.siteWorkPhotosOnly === 'true' ? files.filter((file) => file.kind === 'photo') : files;
      const form = (kind) => `<form data-site-work-upload="${kind}" data-project-id="${escapeHtml(panel.dataset.projectId)}" class="settings-stack">
        <h3>${kind === 'photo' ? 'Upload site photo' : 'Upload customer document'}</h3>
        ${kind === 'photo' ? `<label class="field-group"><span class="field-label">Photo category</span><select name="category" class="form-control" required>
          <option value="">Select category</option>${categories.map((category) => `<option value="${escapeHtml(category.id)}">${escapeHtml(category.name)}</option>`).join('')}</select></label>
          ${categories.length ? '' : '<p>Add an active site photo category in Settings first.</p>'}` : ''}
        ${kind === 'photo' ? `<div class="site-work-photo-upload">
          <div class="site-work-photo-pick"><label class="field-group"><span class="field-label">Choose JPEG, PNG or WebP photos (maximum 20 MB each)</span>
            <input class="form-control" type="file" name="file" accept="image/jpeg,image/png,image/webp" multiple></label>
            <p data-site-work-photo-selection role="status">No photos selected.</p></div>
          <div class="site-work-photo-drop" data-site-work-drop><strong>Drag and drop photos here</strong><span>or use Choose Files</span></div>
        </div>` : `<label class="field-group"><span class="field-label">Document or 3D file (maximum 20 MB each)</span>
          <input class="form-control" type="file" name="file" required></label>`}
        <p>${kind === 'photo' ? 'The customer can see this photo once uploaded.' : 'The document stays private until you choose Share with customer.'}</p>
        <button class="button button-secondary" type="submit" ${kind === 'photo' && !categories.length ? 'disabled' : ''}>Upload ${kind}</button>
      </form>`;
      content.innerHTML = `<div class="settings-stack">${canPhoto ? form('photo') : ''}${canDocument ? form('document') : ''}
        <h3>${panel.dataset.siteWorkPhotosOnly === 'true' ? 'Site photos' : 'Project files'}</h3>${visibleFiles.length ? visibleFiles.map((file) => `<article class="section-card"><div class="section-card-body settings-stack">
          <strong>${escapeHtml(file.name)}</strong><span>${file.kind === 'photo' ? `Photo · ${escapeHtml(file.category || 'Category unavailable')}` : 'Document'}
            · ${escapeHtml(new Date(file.createdAt).toLocaleDateString())} · ${file.ready ? (file.shared ? 'Shared with customer' : 'Private') : 'Upload incomplete'}</span>
          ${file.ready ? `<div><button type="button" class="button button-secondary button-small" data-site-work-file-action="download" data-file-id="${escapeHtml(file.id)}">Download</button>
            ${isAdmin() || (role() === 'designer' && file.kind === 'document')
              ? `<button type="button" class="button button-secondary button-small" data-site-work-file-action="share" data-file-id="${escapeHtml(file.id)}">${file.shared ? 'Hide from customer' : 'Share with customer'}</button>` : ''}</div>`
            : file.canRetry ? `<label class="field-group"><span class="field-label">Select the original file to retry</span><input type="file" class="form-control" data-site-work-retry-file></label>
              <button type="button" class="button button-secondary button-small" data-site-work-file-action="retry" data-file-id="${escapeHtml(file.id)}">Retry upload</button>`
              : '<p>Only the original uploader can retry this file.</p>'}
          </div></article>`).join('') : '<p>No project files yet.</p>'}</div>`;
    } catch (failure) {
      if (requestOwner === identity() && requestSession === sessionVersion() && String(requestId) === panel.dataset.fileRequest
        && window.quoteStudioSiteWorkAvailable()) {
        content.textContent = failure instanceof Error ? failure.message : 'Project files could not be loaded.';
      }
    }
  };
  document.addEventListener('toggle', (event) => {
    const panel = event.target;
    if (panel.matches?.('[data-site-work-project]') && panel.open && window.quoteStudioSiteWorkAvailable()) {
      const updates = panel.querySelector('[data-site-work-updates]');
      const files = panel.querySelector('[data-site-work-files]');
      if (updates) void loadUpdates(updates);
      if (files) void loadFiles(files);
    }
    if (panel.matches?.('[data-site-work-updates]') && panel.open && window.quoteStudioSiteWorkAvailable()) void loadUpdates(panel);
    if (panel.matches?.('[data-site-work-files]') && panel.open && window.quoteStudioSiteWorkAvailable()) void loadFiles(panel);
  }, true);
  document.addEventListener('change', (event) => {
    const picker = event.target.closest?.('[data-site-work-phrase]');
    if (picker) {
      const box = picker.closest('form')?.querySelector(`textarea[name="${picker.dataset.siteWorkPhrase}"]`);
      if (box && picker.value) {
        const current = box.value.trim();
        // Each picked line goes on its own line so several can be combined, e.g. "POP done" then "Electrician work is blocked".
        const next = current ? `${current}\n${picker.value}` : picker.value;
        if (next.length > box.maxLength && box.maxLength > 0) showToast('That line does not fit; shorten the message first.', true);
        else {
          box.value = next;
          box.dispatchEvent(new Event('input', {bubbles:true}));
          box.focus();
        }
      }
      picker.value = '';
      return;
    }
    const form = event.target.closest?.('[data-site-work-upload]');
    if (!form) return;
    if (form.dataset.siteWorkUpload === 'photo' && event.target.name === 'file') {
      form.siteWorkPhotoFiles = null;
      form.siteWorkPhotoBatch = null;
      const status = form.querySelector('[data-site-work-photo-selection]');
      if (status) status.textContent = `${event.target.files.length} photo(s) selected.`;
    } else if (form.dataset.siteWorkUpload !== 'photo') delete form.dataset.uploadId;
  });
  document.addEventListener('dragover', (event) => {
    const zone = event.target.closest?.('[data-site-work-drop]');
    if (!zone || !window.quoteStudioSiteWorkAvailable() || !['admin','site_engineer'].includes(role())
      || !Array.from(event.dataTransfer?.types || []).includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  });
  document.addEventListener('drop', (event) => {
    const zone = event.target.closest?.('[data-site-work-drop]');
    if (!zone || !Array.from(event.dataTransfer?.types || []).includes('Files')) return;
    event.preventDefault();
    const form = zone.closest('[data-site-work-upload="photo"]');
    if (!form || !window.quoteStudioSiteWorkAvailable() || !['admin','site_engineer'].includes(role())) {
      return showToast('You cannot upload site photos for this project.', true);
    }
    if (form.dataset.uploading === 'true') return showToast('Wait for the current upload to finish.', true);
    if (Array.from(event.dataTransfer.items || []).some((item) => item.webkitGetAsEntry?.()?.isDirectory)) {
      return showToast('Drop photo files, not folders.', true);
    }
    const files = Array.from(event.dataTransfer.files || []);
    if (!files.length) return showToast('No photo files were dropped.', true);
    form.siteWorkPhotoFiles = files;
    form.siteWorkPhotoBatch = null;
    const input = form.querySelector('input[name="file"]');
    if (input) input.value = '';
    const status = form.querySelector('[data-site-work-photo-selection]');
    if (status) status.textContent = `${files.length} photo(s) selected. Choose a category and select Upload photo.`;
  });
  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-site-work-refresh]') && window.quoteStudioSiteWorkAvailable()) void refresh();
    const folderButton = event.target.closest('[data-site-work-folder]');
    if (folderButton) {
      if (!window.quoteStudioSiteWorkAvailable() || !secureOrigin()) return;
      const requestOwner = identity(), requestSession = sessionVersion();
      const link = folderButton.closest('[data-site-work-files]')?.querySelector('[data-site-work-folder-link]');
      if (link) link.textContent = '';
      folderButton.disabled = true;
      void (async () => {
        try {
          const result = await client.provisionSiteWorkFolder(folderButton.dataset.siteWorkFolder);
          if (requestOwner === identity() && requestSession === sessionVersion() && window.quoteStudioSiteWorkAvailable()) {
            if (result?.saved !== true || (result.folderId !== undefined
              && (typeof result.folderId !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(result.folderId)))) {
              throw new Error('The project folder service returned an invalid response.');
            }
            if (isAdmin() && link) {
              link.innerHTML = result.folderId
                ? `<a href="https://drive.google.com/drive/folders/${escapeHtml(result.folderId)}" target="_blank" rel="noopener noreferrer">Open project folder in Google Drive</a>`
                : 'To open this folder directly, deploy the latest portal-files function.';
            }
            showToast('Project Drive folder is ready.');
          }
        } catch (failure) {
          if (requestOwner === identity() && requestSession === sessionVersion() && window.quoteStudioSiteWorkAvailable()) {
            showToast(failure instanceof Error ? failure.message : 'Project Drive folder could not be created.', true);
          }
        } finally { folderButton.disabled = false; }
      })();
      return;
    }
    const fileButton = event.target.closest('[data-site-work-file-action]');
    if (fileButton) {
      if (!window.quoteStudioSiteWorkAvailable() || !secureOrigin()) return;
      const panel = fileButton.closest('[data-site-work-files]');
      const file = panel?.siteWorkFiles?.find((entry) => entry.id === fileButton.dataset.fileId);
      if (!file) return showToast('This project file is unavailable. Reload the file list.', true);
      const action = fileButton.dataset.siteWorkFileAction;
      if (action === 'share' && file.shared && !window.confirm('Hide this file from the customer?')) return;
      const selected = action === 'retry' ? fileButton.closest('article').querySelector('[data-site-work-retry-file]').files[0] : null;
      if (action === 'retry' && (!selected || selected.name.trim() !== file.name || selected.size !== file.size)) {
        return showToast('Select the original file with the same name and size to retry.', true);
      }
      const requestOwner = identity(), requestSession = sessionVersion();
      fileButton.disabled = true;
      void (async () => {
        try {
          if (action === 'share') {
            await client.shareSiteWorkFile(file.id, !file.shared);
            if (requestOwner !== identity() || requestSession !== sessionVersion() || !window.quoteStudioSiteWorkAvailable()) return;
            showToast(file.shared ? 'File hidden from customer.' : 'File shared with customer.');
            await loadFiles(panel);
          } else if (action === 'retry') {
            await client.uploadSiteWorkFile(panel.dataset.projectId, file.id, file.kind, file.categoryId, selected);
            if (requestOwner !== identity() || requestSession !== sessionVersion() || !window.quoteStudioSiteWorkAvailable()) return;
            showToast('Project file uploaded.');
            await loadFiles(panel);
          } else if (action === 'download') {
            const cacheKey = `${panel.dataset.projectId}:${file.id}`;
            let blob = downloadedFileCache.get(cacheKey);
            if (!blob) {
              blob = await client.downloadSiteWorkFile(panel.dataset.projectId, file.id);
              downloadedFileCache.set(cacheKey, blob);
              if (downloadedFileCache.size > 20) downloadedFileCache.delete(downloadedFileCache.keys().next().value);
            }
            if (requestOwner !== identity() || requestSession !== sessionVersion() || !window.quoteStudioSiteWorkAvailable()) return;
            const url = URL.createObjectURL(blob), link = document.createElement('a');
            link.href = url;
            link.download = file.name;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
          }
        } catch (failure) {
          if (requestOwner === identity() && requestSession === sessionVersion() && window.quoteStudioSiteWorkAvailable()) {
            showToast(`${failure instanceof Error ? failure.message : 'Project file action failed.'}${action === 'retry' ? ' Retry with the same file.' : ''}`, true);
          }
        } finally { fileButton.disabled = false; }
      })();
      return;
    }
    const remove = event.target.closest('[data-site-work-delete]');
    if (remove) {
      if (!isAdmin() || workspace() !== 'real' || !secureOrigin() || !window.quoteStudioSiteWorkAvailable()) return;
      if (!window.confirm('Remove this progress update from the customer portal?')) return;
      const requestOwner = identity(), requestSession = sessionVersion();
      const panel = remove.closest('[data-site-work-updates]');
      remove.disabled = true;
      void (async () => {
        try {
          await client.deleteSiteWorkUpdate(remove.dataset.siteWorkDelete);
          if (requestOwner !== identity() || requestSession !== sessionVersion() || !isAdmin()) return;
          showToast('Progress update removed.');
          await loadUpdates(panel);
        } catch (failure) {
          if (requestOwner === identity() && requestSession === sessionVersion() && isAdmin()) {
            showToast(`${failure instanceof Error ? failure.message : 'Progress update could not be removed.'} Reload the history before retrying.`, true);
          }
        } finally { remove.disabled = false; }
      })();
      return;
    }
    const copy = event.target.closest('[data-site-work-copy]');
    if (!copy || !isAdmin() || workspace() !== 'real') return;
    const project = projects.find((entry) => entry.id === copy.dataset.projectId);
    if (!project?.token) return showToast('This customer link is unavailable. Reload the project list.', true);
    const link = portalLink(project);
    const text = copy.dataset.siteWorkCopy === 'greeting'
      ? `Hello${project.clientName ? ` ${project.clientName}` : ''}, to follow your project updates, please use this private link: ${link}`
      : link;
    void (async () => {
      try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable. Select the link above to copy it.');
        await navigator.clipboard.writeText(text);
        showToast(copy.dataset.siteWorkCopy === 'greeting' ? 'Greeting and link copied.' : 'Customer link copied.');
      } catch (failure) { showToast(failure instanceof Error ? failure.message : 'The link could not be copied.', true); }
    })();
  });
  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (form.dataset.siteWorkUpload === 'photo') {
      event.preventDefault();
      if (!window.quoteStudioSiteWorkAvailable() || !secureOrigin() || !['admin','site_engineer'].includes(role())) {
        return showToast('Use HTTPS and an authorized account to upload site photos.', true);
      }
      if (form.dataset.uploading === 'true') return;
      const project = projects.find((entry) => entry.id === form.dataset.projectId);
      const values = new FormData(form), categoryId = String(values.get('category') || '');
      const files = form.siteWorkPhotoFiles || Array.from(form.querySelector('input[name="file"]')?.files || [values.get('file')].filter(Boolean));
      if (!project || !categoryId || !files.length || files.some((file) => !file || typeof file.name !== 'string'
        || !file.name || !Number.isSafeInteger(file.size) || file.size < 1 || file.size > 20000000)) {
        return showToast('Choose a project, category and photos up to 20 MB each.', true);
      }
      if (form.siteWorkPhotoBatch && form.siteWorkPhotoBatch.categoryId !== categoryId) {
        return showToast('Retry with the original category or select the photos again to start a new upload.', true);
      }
      const batch = form.siteWorkPhotoBatch ||= {categoryId, entries:files.map((file) => ({file,id:crypto.randomUUID(),done:false}))};
      const button = form.querySelector('button[type="submit"]'), status = form.querySelector('[data-site-work-photo-selection]');
      const controls = Array.from(form.querySelectorAll?.('input, select') || []);
      const requestOwner = identity(), requestSession = sessionVersion(), panel = form.closest('[data-site-work-files]');
      form.dataset.uploading = 'true';
      button.disabled = true;
      controls.forEach((control) => { control.disabled = true; });
      void (async () => {
        try {
          for (const entry of batch.entries) {
            if (entry.done) continue;
            if (requestOwner !== identity() || requestSession !== sessionVersion() || !window.quoteStudioSiteWorkAvailable()) return;
            if (status) status.textContent = `Uploading ${entry.file.name} (${batch.entries.filter((item) => item.done).length + 1} of ${batch.entries.length})...`;
            await client.uploadSiteWorkFile(project.id, entry.id, 'photo', categoryId, entry.file);
            entry.done = true;
          }
          if (requestOwner !== identity() || requestSession !== sessionVersion() || !window.quoteStudioSiteWorkAvailable()) return;
          showToast(`${batch.entries.length} site photo(s) uploaded and shared.`);
          await loadFiles(panel);
        } catch (failure) {
          if (requestOwner === identity() && requestSession === sessionVersion() && window.quoteStudioSiteWorkAvailable()) {
            const done = batch.entries.filter((item) => item.done).length;
            if (status) status.textContent = `${done} of ${batch.entries.length} uploaded. Retry to continue with the same files.`;
            showToast(`${failure instanceof Error ? failure.message : 'Site photo upload failed.'} Retry to continue with the same files and category.`, true);
          }
        } finally {
          delete form.dataset.uploading;
          button.disabled = false;
          controls.forEach((control) => { control.disabled = false; });
        }
      })();
      return;
    }
    if (form.dataset.siteWorkUpload === 'document') {
      event.preventDefault();
      if (!window.quoteStudioSiteWorkAvailable() || !secureOrigin()) return showToast('Use HTTPS and an authorized account to upload files.', true);
      const project = projects.find((entry) => entry.id === form.dataset.projectId);
      const values = new FormData(form), file = values.get('file'), kind = form.dataset.siteWorkUpload;
      const categoryId = kind === 'photo' ? String(values.get('category') || '') : null;
      if (!project || !file || typeof file.name !== 'string' || !file.name || !Number.isSafeInteger(file.size)
        || file.size < 1 || file.size > 20000000 || (kind === 'photo' && !categoryId)) {
        return showToast('Choose a project, category and file up to 20 MB.', true);
      }
      const button = form.querySelector('button[type="submit"]');
      const requestOwner = identity(), requestSession = sessionVersion(), panel = form.closest('[data-site-work-files]');
      form.dataset.uploadId ||= crypto.randomUUID();
      button.disabled = true;
      void (async () => {
        try {
          await client.uploadSiteWorkFile(project.id, form.dataset.uploadId, kind, categoryId, file);
          if (requestOwner !== identity() || requestSession !== sessionVersion() || !window.quoteStudioSiteWorkAvailable()) return;
          showToast(kind === 'photo' ? 'Site photo uploaded and shared.' : 'Document uploaded privately. Choose Share with customer when ready.');
          await loadFiles(panel);
        } catch (failure) {
          if (requestOwner === identity() && requestSession === sessionVersion() && window.quoteStudioSiteWorkAvailable()) {
            showToast(`${failure instanceof Error ? failure.message : 'Project file upload failed.'} Retry with the same file.`, true);
          }
        } finally { button.disabled = false; }
      })();
      return;
    }
    if (form.dataset.siteWorkUpdate === 'true') {
      event.preventDefault();
      if (!window.quoteStudioSiteWorkAvailable() || !secureOrigin()) return showToast('Use HTTPS and an authorized account to post updates.', true);
      const project = projects.find((entry) => entry.id === form.dataset.projectId);
      if (!project) return showToast('The project is unavailable. Reload the project list.', true);
      const message = String(new FormData(form).get('message') || '').trim();
      if (!message || message.length > 2000) return showToast('Enter a project update of 1-2000 characters.', true);
      const button = form.querySelector('button[type="submit"]');
      const requestOwner = identity(), requestSession = sessionVersion();
      button.disabled = true;
      void (async () => {
        try {
          await client.postSiteWorkUpdate(project.id, message);
          if (requestOwner !== identity() || requestSession !== sessionVersion() || !window.quoteStudioSiteWorkAvailable()) return;
          form.reset();
          showToast('Progress update posted.');
          await loadUpdates(form.closest('[data-site-work-updates]'));
        } catch (failure) {
          if (requestOwner === identity() && requestSession === sessionVersion() && window.quoteStudioSiteWorkAvailable()) {
            showToast(`${failure instanceof Error ? failure.message : 'Progress update could not be posted.'} Reload the history before retrying in case the update was saved.`, true);
          }
        } finally { button.disabled = false; }
      })();
      return;
    }
    if (!form.matches('[data-site-work-assignment-form]')) return;
    event.preventDefault();
    if (!isAdmin() || workspace() !== 'real' || !secureOrigin()) return showToast('Use HTTPS and a real-workspace Admin account to manage project settings.', true);
    const project = projects.find((entry) => entry.id === form.dataset.projectId);
    if (!project) return showToast('The project is unavailable. Reload the project list.', true);
    const values = new FormData(form);
    const assignees = values.getAll('assignee');
    const settings = {enabled:values.get('enabled') === 'on', update:String(values.get('update') || '').trim(),
      reminderAmount:Number(values.get('reminderAmount')), reminderMessage:String(values.get('reminderMessage') || '').trim()};
    if (project.token && !settings.enabled && !window.confirm('Revoke this customer link? Every existing copy will stop working.')) return;
    const button = form.querySelector('button[type="submit"]');
    const requestOwner = identity(), requestSession = sessionVersion();
    button.disabled = true;
    void (async () => {
      try {
        await client.saveSiteWorkSettings(project, assignees, settings);
        if (requestOwner !== identity() || requestSession !== sessionVersion() || !isAdmin()) return;
        showToast('Project portal settings saved.');
        await refresh();
      } catch (failure) {
        if (requestOwner === identity() && requestSession === sessionVersion() && isAdmin()) {
          showToast(failure instanceof Error ? failure.message : 'Project assignments could not be saved.', true);
        }
      } finally { button.disabled = false; }
    })();
  }, true);
};

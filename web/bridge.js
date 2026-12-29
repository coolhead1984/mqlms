'use strict';

window.quoteStudioWebEnabled = true;

window.installQuoteStudioWeb = function installQuoteStudioWeb() {
  const client = new window.QuoteStudioWebClient({
    ...window.QUOTE_STUDIO_WEB_CONFIG,
    storage: window.sessionStorage,
    fetch: window.fetch.bind(window)
  });
  const recoveryKey = `la-casa-web-recovery-v1${WEB_STORAGE_SUFFIX}`;
  const draftOwnerKey = `la-casa-web-draft-owner-v1${WEB_STORAGE_SUFFIX}`;
  let localDrafts = Object.keys(storedQuoteEdits).length || Object.keys(invoiceEditRecovery).length
    ? { quotationDrafts: storedQuoteEdits, invoiceDrafts: invoiceEditRecovery }
    : null;
  let observedRevision = null;
  let webRole = '';
  let webPermissions = [];
  let webReadOnly = false;
  let webWorkspace = '';
  let verifiedUserId = '';
  let accessEpoch = 0;
  let recoveryAuthorized = false;
  let legacySalesRecovery = false;
  let storageCleanupError = '';
  let initialConnect = false;
  let startupInitialized = false;
  let saveGeneration = 0;
  let savedGeneration = 0;
  let savedWorkspace = null;
  const workspaceReads = new WeakMap();
  salesFollowUpAvailable = () => client.lastRead?.salesFollowUpDates === true;
  const hydrateWorkspace = (data) => hydrateState(webRole !== 'admin' && !client.modules.quotes
    && data && !Object.hasOwn(data,'quotes') ? {...data,quotes:[]} : data);
  const writeSnapshot = (value) => {
    const normalized = hydrateState(value);
    const {currentView,currentQuoteId,currentInvoiceId,...businessData} = normalized;
    return JSON.parse(JSON.stringify(webRole === 'admin' ? businessData : QuoteStudioAccess.writeData(normalized,client.modules)));
  };
  const originalSchedule = scheduleDriveSave;
  const originalPersist = persistDriveHistory;
  const originalSaveMatches = workspaceSaveMatches;
  workspaceSaveMatches = (verified,expected) => webRole === 'admin' ? originalSaveMatches(verified,expected)
    : !!verified && originalSaveMatches(QuoteStudioAccess.writeData(verified,client.modules),QuoteStudioAccess.writeData(expected,client.modules));
  scheduleDriveSave = () => {
    if (webReadOnly) return;
    if (driveHistoryReady && savedWorkspace && sameJsonData(savedWorkspace,writeSnapshot(state)) && !quoteEditIsDirty() && !editingInvoiceId
      && !Object.keys(storedQuoteEdits).length && !Object.keys(invoiceEditRecovery).length) return;
    if (driveHistoryReady) {
      saveGeneration += 1;
      try {
        appStorage.setItem(recoveryKey, JSON.stringify({
          userId: verifiedUserId, workspace: webWorkspace, role: webRole, modules: client.modules,
          ...(webRole === 'sales' ? { salesLeadScope:true } : {}),
          state, quotationDrafts: storedQuoteEdits, invoiceDrafts: invoiceEditRecovery
        }));
        recoveryAuthorized = true;
      } catch (error) {
        driveHistoryReady = false;
        const detail = error instanceof Error ? error.message : 'Browser storage is unavailable.';
        showToast(`Changes could not be protected on this browser. Keep this window open. ${detail}`, true);
        return;
      }
    }
    return originalSchedule();
  };
  persistDriveHistory = async () => {
    const savingGeneration = saveGeneration;
    await originalPersist();
    if (driveHistoryReady) {
      savedGeneration = Math.max(savedGeneration, savingGeneration);
      if (savedGeneration === saveGeneration) appStorage.removeItem(recoveryKey);
    }
  };
  window.addEventListener('beforeunload', (event) => {
    if (saveGeneration <= savedGeneration && !quoteEditIsDirty() && !editingInvoiceId
      && !Object.keys(storedQuoteEdits).length && !Object.keys(invoiceEditRecovery).length) return;
    event.preventDefault();
    event.returnValue = '';
  });

  for (const id of ['roles', 'drive']) {
    const index = SETTINGS_PAGES.findIndex(([page]) => page === id);
    if (index >= 0) SETTINGS_PAGES.splice(index, 1);
  }
  if (!SETTINGS_PAGES.some(([page]) => page === settingsPage)) settingsPage = 'studio';

  roleForSettings = () => webRole;
  hasPermissionForSettings = (_settings,permission) => webPermissions.includes('*') || webPermissions.includes(permission);
  renderCloudAccess = () => `
    <div class="cloud-gate"><div class="cloud-gate-card">
      <p class="eyebrow">La Casa · Quote Studio</p>
      <h1>Sign in to your workspace</h1>
      <p class="cloud-intro">Sign in with your assigned real or demo workspace account.</p>
      ${driveConnectionError ? `<div class="drive-connection-error" role="alert">${escapeHtml(driveConnectionError)}</div>` : ''}
      ${appStorage.getItem(recoveryKey) && recoveryAuthorized ? `<div class="drive-connection-error" role="alert">
        ${legacySalesRecovery ? '<p>This older recovery may contain other users’ leads. Keep this tab open and contact an Admin before discarding it.</p>' : `
        <p>Unsaved local changes need review. Download a recovery copy before discarding them and reconnecting.</p>
        <button class="button button-secondary" type="button" data-web-retry>Retry cloud save</button>
        <button class="button button-secondary" type="button" data-web-recovery>Download recovery</button>`}
        <button class="button button-secondary" type="button" data-web-discard>Discard local recovery</button>
      </div>` : ''}
      <form id="webSignInForm">
        <label class="field-group"><span class="field-label">Username</span>
          <input class="form-control" type="text" name="username" autocomplete="username" required maxlength="254" autocapitalize="none" spellcheck="false"></label>
        <label class="field-group"><span class="field-label">Password</span>
          <input class="form-control" type="password" name="password" autocomplete="current-password" required></label>
        <button class="button button-primary cloud-connect-button" type="submit" ${navigator.onLine ? '' : 'disabled'}>Sign in</button>
      </form>
      <p><a href="privacy.html">Privacy policy</a></p>
    </div></div>`;

  const originalBreadcrumb = breadcrumbMarkup;
  breadcrumbMarkup = (label) => originalBreadcrumb(label === 'Connect to Google Drive' ? 'Sign in' : label);
  const originalShowView = showView;
  const signOutButton = document.getElementById('webSignOutAction');
  const mobileSignOutButton = document.getElementById('mobileSignOutAction');
  window.quoteStudioProjectFilesAvailable = () => driveHistoryReady && QuoteStudioAccess.projectFilesAllowed(webRole, webWorkspace);
  window.quoteStudioSiteWorkAvailable = () => driveHistoryReady && webWorkspace === 'real'
    && ['admin', 'designer', 'site_engineer'].includes(webRole);
  window.quoteStudioUtilityToolsAvailable = () => driveHistoryReady && webWorkspace === 'real' && webRole === 'admin';
  window.quoteStudioWhatsAppAvailable = () => driveHistoryReady && webWorkspace === 'real' && hasPermission('view.whatsapp');
  // WhatsApp group payment posts for the bookkeeping inbox (status is shared by all editors on the server).
  window.quoteStudioPaymentInbox = {
    available: () => driveHistoryReady && webWorkspace === 'real' && hasPermission('view.accounting'),
    key: () => `${webWorkspace}:${verifiedUserId}:${accessEpoch}`,
    list: () => client.whatsApp({action:'payments-list'}),
    set: (id, status, extra = {}) => client.whatsApp({action:'payments-set', id, status, ...extra})
  };
  // Resolves true once every change made so far is saved to the cloud workspace, false on timeout or disconnect.
  window.quoteStudioWaitForCloudSave = async (timeout = 60000) => {
    const target = saveGeneration;
    const epoch = accessEpoch;
    const deadline = Date.now() + timeout;
    while (savedGeneration < target) {
      if (!driveHistoryReady || epoch !== accessEpoch || Date.now() > deadline) return false;
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    return driveHistoryReady && epoch === accessEpoch;
  };
  window.quoteStudioInvoiceProjectEnabled = () => window.quoteStudioSiteWorkAvailable()
    && ['admin', 'designer'].includes(webRole);
  // Designer and Site Engineer logins that invoice employees can be linked to for automatic Site work assignment.
  let teamLogins = { key: '', list: [], loaded: false };
  window.quoteStudioTeamLogins = (refresh = false) => {
    if (!driveHistoryReady || webWorkspace !== 'real' || webRole !== 'admin') return null;
    const key = `${verifiedUserId}:${accessEpoch}`;
    if (teamLogins.key !== key || (refresh && teamLogins.loaded)) {
      teamLogins = teamLogins.key === key ? { ...teamLogins, loaded: false } : { key, list: [], loaded: false };
      const done = (list) => {
        if (teamLogins.key !== key) return;
        teamLogins = { key, list, loaded: true };
        document.dispatchEvent(new CustomEvent('quote-studio-team-logins'));
      };
      client.listSiteWorkPeople().then((people) => done((Array.isArray(people) ? people : [])
        .filter((person) => typeof person?.user_id === 'string' && typeof person.username === 'string'
          && ['designer', 'site_engineer'].includes(person.role))
        .map((person) => ({ userId: person.user_id.toLowerCase(), username: person.username, role: person.role }))))
        .catch(() => done([]));
    }
    return teamLogins;
  };
  window.quoteStudioInvoicePortalLink = async (invoice) => {
    if (webWorkspace !== 'real') return null;
    if (!window.quoteStudioInvoiceProjectEnabled()) {
      if (invoice.portalProjectId && !window.confirm('Your account cannot access this project link. Export without a link or QR code?')) {
        throw new Error('Invoice export canceled. Ask an assigned Designer or Admin to include the customer link.');
      }
      return null;
    }
    if (saveGeneration > savedGeneration || driveSyncInProgress) throw new Error('Wait for the cloud save to finish before exporting the invoice.');
    const requestEpoch = accessEpoch;
    const result = await client.invoicePortalLink(invoice.id);
    if (requestEpoch !== accessEpoch || !window.quoteStudioInvoiceProjectEnabled()) throw new Error('Your session changed. Open the invoice again.');
    if (result?.status === 'unlinked') return null;
    if (result?.status === 'disabled') {
      if (window.confirm('The customer link is disabled. Export this invoice without a project link or QR code?')) return null;
      throw new Error('Invoice export canceled. An Admin can enable the customer link in Site work.');
    }
    if (result?.status !== 'active' || typeof result.token !== 'string' || !/^[0-9a-f]{64}$/.test(result.token)) {
      throw new Error('The customer link returned by the workspace is invalid.');
    }
    const url = new URL('portal.html', window.location.href);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname))) {
      throw new Error('Use HTTPS to include the customer link on an invoice.');
    }
    url.hash = result.token;
    return url.href;
  };
  if (!signOutButton) throw new Error('The web sign-out control is missing.');
  showView = (view, options) => {
    const canOpen = (page) => page === 'project-files' ? window.quoteStudioProjectFilesAvailable()
      : page === 'site-work' ? window.quoteStudioSiteWorkAvailable()
        : page === 'whatsapp' ? window.quoteStudioWhatsAppAvailable()
        : page === 'utility-tools' ? window.quoteStudioUtilityToolsAvailable() : hasPermission(permissionForView(page));
    const home = ['dashboard','quotes','invoices','leads','customers','projects','inventory','bookkeeping','reports','catalog','settings','project-files','site-work','whatsapp']
      .find(canOpen);
    if (driveHistoryReady && !home) {
      updateNavigation();
      pageContent.innerHTML = '<div class="cloud-gate"><div class="cloud-gate-card"><h1>No module access</h1><p>Ask an Admin to configure your role.</p></div></div>';
      signOutButton.hidden = false;
      if (mobileSignOutButton) mobileSignOutButton.hidden = false;
      return;
    }
    const result = originalShowView(driveHistoryReady ? (canOpen(view) ? view : home) : 'dashboard', options);
    signOutButton.hidden = !driveHistoryReady;
    if (mobileSignOutButton) mobileSignOutButton.hidden = !driveHistoryReady;
    return result;
  };
  const originalMerge = mergeDriveData;
  mergeDriveData = (local, remote) => initialConnect ? remote : originalMerge(local, remote);

  getDriveAccessToken = async () => {
    driveAccessToken = await client.accessToken();
    driveAccessTokenExpiresAt = client.session.expires_at * 1000 - 60000;
    return driveAccessToken;
  };
  driveApiRequest = async (path) => {
    if (path !== '/oauth2/v3/userinfo') throw new Error('This web operation is not supported.');
    const user = await client.verifyAccess();
    if (user.role !== webRole || user.id !== verifiedUserId || user.workspace !== webWorkspace
      || JSON.stringify(user.permissions) !== JSON.stringify(webPermissions)) throw new Error('Your workspace account or role changed. Sign in again.');
    return { email: user.email, name: user.username };
  };
  findOrCreateDriveFolder = async () => ({ id: 'web-workspace', webViewLink: '' });
  findDriveFile = async (_token, _folder, name) => {
    if (name !== 'quote-studio-backup.json') throw new Error('File uploads are not available in this preview.');
    const result = await client.readWorkspace();
    if (observedRevision !== null && result.revision !== observedRevision) {
      throw new Error('The workspace changed elsewhere. Preserve any unsaved changes and reload before continuing.');
    }
    observedRevision = result.revision;
    if (result.data === null) return null;
    const file = { id: String(result.revision) };
    workspaceReads.set(file, { ...result, epoch: accessEpoch });
    return file;
  };
  loadDriveBackup = async (_token, file) => {
    if (!file) return null;
    const cached = workspaceReads.get(file);
    workspaceReads.delete(file);
    // The write RPC still checks the revision atomically if another session changes this snapshot.
    const result = cached && cached.epoch === accessEpoch && file.id === String(cached.revision)
      ? cached : await client.readWorkspace();
    if (result.data === null) throw new Error('The saved workspace is no longer available.');
    if (result.revision !== observedRevision) {
      throw new Error('The workspace changed elsewhere. Preserve any unsaved changes and reload before continuing.');
    }
    file.id = String(result.revision);
    return hydrateWorkspace(result.data);
  };
  uploadDriveFile = async (_token, _folder, name, content, mimeType, fileId = '') => {
    if (name !== 'quote-studio-backup.json' || mimeType !== 'application/json' || typeof content !== 'string') {
      throw new Error('File uploads are not available in this preview.');
    }
    const revision = fileId === '' ? 0 : Number(fileId);
    const data = JSON.parse(content);
    const snapshot = writeSnapshot(data);
    if (!replacingHistory && revision > 0 && savedWorkspace && sameJsonData(savedWorkspace,snapshot)) {
      if (await client.readWorkspaceRevision() !== revision) {
        throw new Error('The workspace changed elsewhere. Preserve any unsaved changes and reload before continuing.');
      }
      return { id: String(revision) };
    }
    const previousInvoiceIds = new Set((savedWorkspace?.invoices || []).map((invoice) => invoice.id));
    const newProjectIds = (savedWorkspace ? data.invoices || [] : []).filter((invoice) => invoice.portalProjectId && !previousInvoiceIds.has(invoice.id))
      .map((invoice) => invoice.portalProjectId);
    if (webWorkspace === 'demo' && replacingHistory) await client.resetDemo(revision, data);
    else await client.saveWorkspace(revision, data);
    observedRevision = revision + 1;
    savedWorkspace = snapshot;
    if (webWorkspace === 'real' && ['admin', 'designer'].includes(webRole)) {
      const currentEpoch = accessEpoch;
      for (const projectId of newProjectIds) {
        void client.provisionSiteWorkFolder(projectId).catch((error) => {
          if (currentEpoch !== accessEpoch) return;
          const detail = error instanceof Error ? error.message : 'The Drive folder could not be created.';
          showToast(`Project saved, but its Drive folder needs attention. Retry in Site work. ${detail}`, true);
        });
      }
    }
    return { id: String(revision + 1) };
  };

  const footer = document.querySelector('.sidebar-footer');
  if (footer) {
    footer.innerHTML = '<span class="privacy-indicator"><span></span>CLOUD WORKSPACE</span>'
      + '<p>Web preview</p>';
  }

  async function connect(retryRecovery = false) {
    if (storageCleanupError) throw new Error(storageCleanupError);
    recoveryAuthorized = false;
    legacySalesRecovery = false;
    const user = await client.verifyAccess();
    const recovery = appStorage.getItem(recoveryKey);
    if (recovery) {
      let saved;
      try {
        saved = JSON.parse(recovery);
      } catch {
        throw new Error('Local recovery is invalid. Keep this tab open and contact your administrator.');
      }
      if (!saved || saved.userId !== user.id || (saved.workspace || 'real') !== user.workspace) {
        state = makeDefaultState();
        storedQuoteEdits = {};
        invoiceEditRecovery = {};
        throw new Error('Local recovery belongs to another account or workspace. Sign in to the original workspace to review it.');
      }
      recoveryAuthorized = true;
      if (user.role === 'sales' && saved.salesLeadScope !== true) {
        legacySalesRecovery = true;
        throw new Error('Older Sales recovery requires Admin review before reconnecting.');
      }
      try {
        state = hydrateState(saved.state);
        if (!saved.quotationDrafts || typeof saved.quotationDrafts !== 'object'
          || Array.isArray(saved.quotationDrafts) || !saved.invoiceDrafts
          || typeof saved.invoiceDrafts !== 'object' || Array.isArray(saved.invoiceDrafts)) {
          throw new Error('Invalid recovery drafts.');
        }
        storedQuoteEdits = saved.quotationDrafts;
        invoiceEditRecovery = saved.invoiceDrafts;
      } catch {
        throw new Error('Local recovery could not be opened. Download it before discarding it.');
      }
      if (retryRecovery && user.role !== 'admin'
        && (saved.role !== user.role || !sameJsonData(saved.modules,user.modules))) {
        throw new Error('Your role permissions changed or this recovery needs Admin review. Download recovery to preserve all changes.');
      }
      if (!retryRecovery) throw new Error('Unsaved local changes need review before reconnecting.');
    }
    const hasDrafts = localDrafts || Object.keys(storedQuoteEdits).length || Object.keys(invoiceEditRecovery).length;
    const draftOwner = appStorage.getItem(draftOwnerKey);
    const ownerMatches = draftOwner === `${user.workspace}:${user.id}` || (user.workspace === 'real' && draftOwner === user.id);
    if (hasDrafts && (!ownerMatches || user.role !== 'admin')) {
      localDrafts = localDrafts || { quotationDrafts: storedQuoteEdits, invoiceDrafts: invoiceEditRecovery };
      storedQuoteEdits = {};
      invoiceEditRecovery = {};
      throw new Error('Local drafts belong to another account or workspace or require administrator access. Sign in to their original workspace to review them.');
    }
    if (localDrafts) {
      storedQuoteEdits = localDrafts.quotationDrafts;
      invoiceEditRecovery = localDrafts.invoiceDrafts;
      localDrafts = null;
    }
    appStorage.setItem(draftOwnerKey, `${user.workspace}:${user.id}`);
    webRole = user.role;
    webPermissions = user.permissions;
    webReadOnly = webRole === 'viewer' || (webRole !== 'admin' && !Object.entries(user.modules)
      .some(([module,level]) => level === 'edit' && (QuoteStudioAccess.fields[module] || module === 'settings')));
    if (retryRecovery && webReadOnly) throw new Error('Your role cannot save recovered changes. Download recovery and ask an Admin for help.');
    webWorkspace = user.workspace;
    window.quoteStudioCloudDemo = webWorkspace === 'demo';
    if (footer) footer.innerHTML = webWorkspace === 'demo'
      ? '<span class="privacy-indicator"><span></span>DEMO WORKSPACE</span><p>Fictional data, separate from your real workspace.</p>'
      : '<span class="privacy-indicator"><span></span>CLOUD WORKSPACE</span><p>Web preview</p>';
    verifiedUserId = user.id;
    accessEpoch += 1;
    recoveryAuthorized = false;
    if (webWorkspace === 'demo' && webRole === 'admin') {
      const workspace = await client.readWorkspace();
      if (!workspace.data) {
        try {
          await client.resetDemo(0, makeDemoData());
        } catch (error) {
          if (error?.code !== '40001' || !(await client.readWorkspace()).data) throw error;
        }
      }
    }
    if (!retryRecovery && (webReadOnly || !hasDrafts)) {
      let workspace = await client.readWorkspace();
      if (!workspace.data && webRole === 'admin' && !webReadOnly) {
        try {
          await client.saveWorkspace(0,makeDefaultState());
        } catch (error) {
          if (error?.code !== '40001') throw error;
        }
        workspace = await client.readWorkspace();
      }
      if (!workspace.data) throw new Error('An administrator must initialize the workspace first.');
      observedRevision = workspace.revision;
      state = hydrateWorkspace(workspace.data);
      driveAccountEmail = user.email;
      driveAccountName = user.username;
      savedWorkspace = writeSnapshot(state);
      driveHistoryReady = true;
      if (!saveState({ syncDrive: false })) {
        driveHistoryReady = false;
        throw new Error('The browser could not store session settings.');
      }
      driveConnectionError = '';
      currentView = 'dashboard';
      salesLeadPage = -1;
      if (typeof window.matchMedia === 'function' && !window.matchMedia('(max-width: 820px)').matches) setSidebarCollapsed(false, false);
      showView(currentView, { syncDrive: false });
      setDriveStatus(webReadOnly ? 'Connected · read only' : 'Connected to cloud workspace');
      return;
    }
    // Recovery was checked above; reconnect must not replay stale workspace history.
    observedRevision = null;
    savedWorkspace = null;
    initialConnect = !retryRecovery;
    try {
      await syncDrive();
      if (retryRecovery && driveHistoryReady && appStorage.getItem(recoveryKey) === recovery) {
        appStorage.removeItem(recoveryKey);
        savedGeneration = saveGeneration;
        recoveryAuthorized = false;
      }
    } finally {
      initialConnect = false;
    }
  }

  document.addEventListener('submit', (event) => {
    if (event.target.id !== 'webSignInForm') return;
    event.preventDefault();
    const form = event.target;
    const values = new FormData(form);
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    void (async () => {
      try {
        await client.signIn(String(values.get('username') || values.get('email') || '').trim(), String(values.get('password') || ''));
        await connect();
      } catch (error) {
        driveHistoryReady = false;
        driveConnectionError = error instanceof Error ? error.message : 'Sign-in failed.';
        showView(currentView, { syncDrive: false });
      } finally {
        button.disabled = false;
      }
    })();
  }, true);

  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-web-retry]')) {
      event.preventDefault();
      if (!recoveryAuthorized) return showToast('Sign in as the account that created this recovery.',true);
      if (driveSyncInProgress || replacingHistory) return showToast('Wait for the current save before retrying.',true);
      if (!window.confirm('Retry saving recovered changes to the cloud workspace? Conflicting history and workspace resets will remain blocked. Keep a recovery download as a backup.')) return;
      void connect(true).catch((error) => {
        driveHistoryReady = false;
        driveConnectionError = error instanceof Error ? error.message : 'Recovered changes could not be saved.';
        showView(currentView,{syncDrive:false});
      });
      return;
    }
    if (event.target.closest('[data-web-recovery]')) {
      if (!recoveryAuthorized) return showToast('Sign in as the account that created this recovery.', true);
      if (legacySalesRecovery) return showToast('Older Sales recovery requires Admin review.', true);
      const contents = appStorage.getItem(recoveryKey);
      if (!contents) return showToast('No local recovery is available.', true);
      const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'quote-studio-local-recovery.json';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    if (event.target.closest('[data-web-discard]')) {
      if (!recoveryAuthorized) return showToast('Sign in as the account that created this recovery.', true);
      if (!window.confirm('Discard local recovery and unsaved edits on this browser? Cloud records are not deleted.')) return;
      try {
        for (const key of [STORAGE_KEY, QUOTE_DRAFTS_KEY, INVOICE_DRAFTS_KEY, recoveryKey, draftOwnerKey]) appStorage.removeItem(key);
        state = makeDefaultState();
        storedQuoteEdits = {};
        invoiceEditRecovery = {};
        saveGeneration = 0;
        savedGeneration = 0;
        observedRevision = null;
        recoveryAuthorized = false;
        localDrafts = null;
        driveConnectionError = '';
        showView('dashboard', { syncDrive: false });
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Local recovery could not be cleared.', true);
      }
      return;
    }
    if (!event.target.closest('[data-web-sign-out]')) return;
    event.preventDefault();
    if (driveSyncInProgress || replacingHistory || quoteEditIsDirty() || editingInvoiceId
      || Object.keys(storedQuoteEdits).length || Object.keys(invoiceEditRecovery).length) {
      showToast('Finish or discard recovered edits and wait for saves before signing out.', true);
      return;
    }
    void (async () => {
      try {
        window.clearTimeout(driveSaveTimer);
        await driveSaveQueue;
        if (!webReadOnly) {
          if (!driveHistoryReady) throw new Error('A save failed. Reconnect and resolve it before signing out.');
          await persistDriveHistory();
          if (!driveHistoryReady || saveGeneration > savedGeneration) {
            throw new Error('Changes have not been saved. Reconnect before signing out.');
          }
        }
        try {
          await client.signOut();
        } finally {
          try {
            for (const key of [STORAGE_KEY, QUOTE_DRAFTS_KEY, INVOICE_DRAFTS_KEY, recoveryKey, draftOwnerKey]) appStorage.removeItem(key);
          } catch {
            storageCleanupError = 'This browser could not clear the previous session. Close this tab before signing in again.';
          }
          driveHistoryReady = false;
          driveAccountEmail = '';
          driveAccountName = '';
          driveAccessToken = '';
          driveAccessTokenExpiresAt = 0;
          observedRevision = null;
          webRole = '';
          savedWorkspace = null;
          webPermissions = [];
          webReadOnly = false;
          webWorkspace = '';
          window.quoteStudioCloudDemo = false;
          if (footer) footer.innerHTML = '<span class="privacy-indicator"><span></span>CLOUD WORKSPACE</span><p>Web preview</p>';
          verifiedUserId = '';
          accessEpoch += 1;
          recoveryAuthorized = false;
          localDrafts = null;
          state = makeDefaultState();
          storedQuoteEdits = {};
          invoiceEditRecovery = {};
          quoteEdit = null;
          editingInvoiceId = '';
          currentView = 'dashboard';
          driveConnectionError = storageCleanupError;
          showView(currentView, { syncDrive: false });
          setDriveStatus('Signed out');
          showToast('Signed out.');
        }
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Sign-out failed.', true);
      }
    })();
  }, true);

  window.startQuoteStudioWeb = async () => {
    if (driveHistoryReady) return;
    if (!startupInitialized) {
      state = makeDefaultState();
      storedQuoteEdits = {};
      invoiceEditRecovery = {};
      startupInitialized = true;
    }
    setDriveStatus('Sign in to cloud workspace');
    if (!client.session) return;
    try {
      await connect();
    } catch (error) {
      driveConnectionError = error instanceof Error ? error.message : 'Could not reconnect.';
      showView(currentView, { syncDrive: false });
    }
  };
  window.installQuoteStudioUsers({client,userId:() => verifiedUserId,workspace:() => webWorkspace,isAdmin:() => driveHistoryReady && webRole === 'admin'});
  window.installQuoteStudioBackups({client,userId:() => verifiedUserId,workspace:() => webWorkspace,
    sessionVersion:() => accessEpoch,isAdmin:() => driveHistoryReady && webRole === 'admin',
    hasPendingChanges:() => saveGeneration > savedGeneration || quoteEditIsDirty() || Boolean(editingInvoiceId)
      || Object.keys(storedQuoteEdits).length > 0 || Object.keys(invoiceEditRecovery).length > 0 || !!appStorage.getItem(recoveryKey),
    onRestored:(data,revision) => {
      accessEpoch += 1;
      observedRevision = revision;
      state = hydrateWorkspace(data);
      savedWorkspace = writeSnapshot(state);
      currentView = 'settings';
      settingsPage = 'sample';
      if (!saveState({syncDrive:false})) throw new Error('Business data was restored, but local settings could not be saved. Reload the app.');
      setDriveStatus('Saved in cloud workspace');
    }});
  window.installQuoteStudioSitePhotos({client,userId:() => verifiedUserId,workspace:() => webWorkspace,isAdmin:() => driveHistoryReady && webRole === 'admin'});
  window.installQuoteStudioSiteWork({client,userId:() => verifiedUserId,workspace:() => webWorkspace,
    sessionVersion:() => accessEpoch,role:() => webRole,isAdmin:() => driveHistoryReady && webRole === 'admin'});
  window.installQuoteStudioUtilityTools({client,userId:() => verifiedUserId,workspace:() => webWorkspace,
    sessionVersion:() => accessEpoch});
  window.installQuoteStudioWhatsApp({client,userId:() => verifiedUserId,workspace:() => webWorkspace,
    sessionVersion:() => accessEpoch,isAdmin:() => driveHistoryReady && webWorkspace === 'real' && webRole === 'admin'});
  window.installQuoteStudioProjectFiles({client, userId:() => verifiedUserId, workspace:() => webWorkspace,
    role:() => webRole, sessionVersion:() => accessEpoch,
    isAdmin: () => window.quoteStudioProjectFilesAvailable() && webRole === 'admin'});
};

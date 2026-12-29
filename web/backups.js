'use strict';

window.installQuoteStudioBackups = ({client,userId,workspace,sessionVersion,isAdmin,hasPendingChanges,onRestored}) => {
  const maxBytes = 100 * 1024 * 1024;
  const collections = ['quotes','invoices','customers','leads','projects','accountingEntries','ledgerAccounts','ledgerJournals',
    'ledgerVendors','hrEvents','activityLog','deletedQuoteIds','approvedQuoteDeletions','deletedInvoiceIds','deletedCustomerIds',
    'deletedLeadIds','deletedProjectIds','deletedAccountingEntryIds','deletedActivityIds','deletedCatalogItemIds'];
  let busy = false, pending = null;
  const identity = () => `${userId()}:${workspace()}:${sessionVersion()}`;
  const refresh = () => { if (currentView === 'settings') showView('settings',{syncDrive:false}); };
  const ready = () => {
    if (!isAdmin() || !navigator.onLine || replacingHistory || driveSyncInProgress || busy) {
      throw new Error('Connect as an Admin and wait for saving before backing up or restoring.');
    }
    if (hasPendingChanges()) throw new Error('Save or resolve all pending changes and editor recovery before backing up or restoring.');
  };
  const checkOwner = (owner) => {
    if (owner !== identity() || !isAdmin()) throw new Error('Your account or workspace changed. Reload before continuing.');
  };
  const businessData = (value) => {
    if (!value || collections.some((key) => !Array.isArray(value[key]))
      || !value.settings || !Array.isArray(value.settings.packages) || !Array.isArray(value.settings.items)
      || !Object.hasOwn(value,'bookkeeping') || !Object.hasOwn(value,'inventory')) {
      throw new Error('The backup does not contain a complete business workspace.');
    }
    const defaults = makeDefaultState();
    if (Object.keys(value).some((key) => !Object.hasOwn(defaults,key))
      || Object.keys(value.settings).some((key) => !Object.hasOwn(defaults.settings,key) && !QuoteStudioAccess.settingFields.includes(key))) {
      throw new Error('The workspace contains unsupported fields. Update the app before backing up or restoring.');
    }
    const normalized = hydrateState(value);
    const {currentView,currentQuoteId,currentInvoiceId,workspaceResetId,bookkeepingResetId,...data} = normalized;
    data.settings = Object.fromEntries(QuoteStudioAccess.settingFields.filter((key) => Object.hasOwn(normalized.settings,key))
      .map((key) => [key,normalized.settings[key]]));
    return data;
  };
  const digest = async (value) => {
    if (!window.crypto?.subtle) throw new Error('Secure backup verification requires HTTPS or localhost and a supported browser.');
    return [...new Uint8Array(await window.crypto.subtle.digest('SHA-256',
      new TextEncoder().encode(JSON.stringify(value))))].map((byte) => byte.toString(16).padStart(2,'0')).join('');
  };
  const envelope = async (record, capturedAt) => {
    const payload = {format:'mqlms-business-backup',version:1,createdAt:capturedAt,
      project:client.url,workspace:workspace(),revision:record.revision,data:businessData(record.data)};
    return {...payload,checksum:await digest(payload)};
  };
  const download = (backup, prefix = 'NEXORA-backup') => {
    const contents = JSON.stringify(backup,null,2);
    const blob = new Blob([contents],{type:'application/json'});
    if (blob.size > maxBytes) throw new Error('The backup exceeds the 100 MB download limit. Use a database backup.');
    const url = URL.createObjectURL(blob);
    try {
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${prefix}-${backup.createdAt.replace(/[:.]/g,'-')}.json`;
      anchor.click();
    } finally { window.setTimeout(() => URL.revokeObjectURL(url),1000); }
  };
  const readCurrent = async (owner) => {
    const user = await client.verifyAccess();
    checkOwner(owner);
    if (user.id !== userId() || user.role !== 'admin' || user.workspace !== workspace()) {
      throw new Error('Verified Admin access to this workspace is required.');
    }
    const record = await client.readWorkspace();
    checkOwner(owner);
    if (hasPendingChanges()) throw new Error('Changes are still pending. Finish saving before continuing.');
    if (!Number.isSafeInteger(record.revision) || record.revision < 1 || !record.data) {
      throw new Error('The saved workspace is unavailable.');
    }
    businessData(record.data);
    return record;
  };
  const execute = async (operation) => {
    const owner = identity();
    let submitted = false, locked = false;
    try {
      ready();
      locked = true;
      busy = true;
      replacingHistory = true;
      driveSyncInProgress = true;
      window.clearTimeout(driveSaveTimer);
      refresh();
      await driveSaveQueue;
      checkOwner(owner);
      return await operation(owner,() => {submitted=true;});
    } catch (failure) {
      if (submitted) driveHistoryReady = false;
      const message = owner === identity() && failure instanceof Error ? failure.message : 'The account or workspace changed.';
      showToast(`${submitted ? 'Restore was not confirmed; the workspace may have changed. Reconnect and inspect before retrying. ' : ''}${message}`,true);
      return false;
    } finally {
      if (locked) {
        busy = false;
        replacingHistory = false;
        driveSyncInProgress = false;
        refresh();
      }
    }
  };
  const backupNow = () => execute(async (owner) => {
    const record = await readCurrent(owner);
    const backup = await envelope(record,new Date().toISOString());
    checkOwner(owner);
    download(backup);
    showToast('Backup download started. Check that the dated JSON file was saved and keep an independent protected copy.');
    return true;
  });
  const prepareRestore = (file) => execute(async (owner) => {
    pending = null;
    if (!file || !/\.json$/i.test(file.name) || file.size <= 0 || file.size > maxBytes) {
      throw new Error('Choose a business backup JSON file no larger than 100 MB.');
    }
    const contents = await file.text();
    if (new Blob([contents]).size > maxBytes) throw new Error('The backup exceeds the 100 MB limit.');
    const parsed = JSON.parse(contents);
    const {checksum,...payload} = parsed || {};
    if (payload.format !== 'mqlms-business-backup' || payload.version !== 1
      || payload.project !== client.url || payload.workspace !== workspace()
      || !Number.isSafeInteger(payload.revision) || payload.revision < 1
      || typeof payload.createdAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(payload.createdAt)
      || !Number.isFinite(Date.parse(payload.createdAt))) {
      throw new Error('Choose a compatible backup from this Supabase project and the same real/demo workspace.');
    }
    if (typeof checksum !== 'string' || checksum !== await digest(payload)) {
      throw new Error('The backup checksum does not match. The file is damaged or was edited; restore an original copy.');
    }
    const data = businessData(payload.data);
    checkOwner(owner);
    const record = await readCurrent(owner);
    const before = await envelope(record,new Date().toISOString());
    checkOwner(owner);
    pending = {owner,backup:payload,data,record,before,downloaded:false};
    showToast('Backup validated. Download and save the pre-restore backup before confirming replacement.');
    return true;
  });
  const downloadBeforeRestore = () => execute(async (owner) => {
    if (!pending || pending.owner !== owner) throw new Error('Select and validate a backup first.');
    const current = await readCurrent(owner);
    if (current.revision !== pending.record.revision || !sameJsonData(current.data,pending.record.data)) {
      pending = null;
      throw new Error('The workspace changed. Select the backup again to create a current pre-restore copy.');
    }
    download(pending.before,'NEXORA-before-restore');
    pending.downloaded = true;
    showToast('Pre-restore download started. Confirm the file is actually saved before restoring.');
    return true;
  });
  const restoreBackup = (form) => execute(async (owner, markSubmitted) => {
    const values = new FormData(form);
    if (!pending || pending.owner !== owner || !pending.downloaded
      || values.get('savedBackup') !== 'on' || values.get('confirmation') !== 'RESTORE') {
      throw new Error('Save the pre-restore backup, tick its confirmation and type RESTORE.');
    }
    const selected = pending;
    if (!window.confirm(`Replace business data with the backup from ${selected.backup.createdAt}? All newer business changes will be removed. Login accounts and WhatsApp history are unchanged. Portal access for projects removed by the restore will be revoked. Close all other sessions first.`)) return false;
    const current = await readCurrent(owner);
    if (current.revision !== selected.record.revision || !sameJsonData(current.data,selected.record.data)) {
      pending = null;
      throw new Error('The workspace changed after the pre-restore backup. Select the backup again.');
    }
    checkOwner(owner);
    markSubmitted();
    const revision = await client.restoreWorkspace(current.revision,selected.data,userId(),workspace());
    checkOwner(owner);
    const verified = await client.readWorkspace();
    checkOwner(owner);
    if (verified.revision !== revision || typeof verified.data?.workspaceResetId !== 'string'
      || !verified.data.workspaceResetId.startsWith('restore-')
      || verified.data.workspaceResetId === current.data.workspaceResetId
      || verified.data.bookkeepingResetId !== verified.data.workspaceResetId
      || !sameJsonData(businessData(verified.data),selected.data)) {
      throw new Error('The restored workspace could not be verified.');
    }
    onRestored(verified.data,revision);
    pending = null;
    showToast('Business backup restored and verified. Reopen other sessions to load the restored data.');
    return true;
  });
  const originalRender = renderSettings;
  renderSettings = () => {
    const base = originalRender();
    if (!isAdmin() || settingsPage !== 'sample') return base;
    if (pending && pending.owner !== identity()) pending = null;
    const disabled = busy || !navigator.onLine ? 'disabled' : '';
    const counts = pending ? [
      ...[['customers','customers'],['quotes','quotations'],['invoices','invoices'],['leads','leads'],
        ['projects','projects'],['ledgerVendors','vendors']].map(([key,label]) => `${pending.data[key].length} ${label}`),
      `${pending.data.bookkeeping?.entries.length || 0} bookkeeping entries`,
      `${pending.data.inventory.items.length} stock items`
    ].join(' · ') : '';
    return base + `<section class="section-card"><div class="section-card-heading"><div><h2>Business backup &amp; restore</h2><p>Admin only · dated business-data snapshots</p></div></div>
      <div class="section-card-body settings-stack"><p>Includes settings, library, customers, quotations and approvals, invoices and payments, projects, vendors, bookkeeping, stock register and legacy business history. Does not include login accounts/passwords, cloud roles, WhatsApp history, portal records, uploaded files or service credentials.</p>
      <div class="accounting-form-actions"><button class="button button-secondary" type="button" data-business-backup ${disabled}>Backup now</button>
      <label class="field-group"><span class="field-label">Restore backup (JSON)</span><input class="form-control" type="file" accept=".json,application/json" data-business-backup-file ${disabled}></label></div>
      <p>Keep dated files on another protected device or storage account. Checksums detect damaged files; backups are not encrypted. Backups belong to this Supabase project and real/demo workspace.</p>
      ${pending ? `<p><strong>Selected backup: ${escapeHtml(new Date(pending.backup.createdAt).toLocaleString())}</strong><br>${escapeHtml(counts)}</p>
      <button class="button button-secondary" type="button" data-business-backup-before ${disabled}>Download pre-restore backup</button>
      <form data-business-restore><p>Close other sessions. Restore replaces all business data and removes newer changes; it is not a merge. Removed projects lose their portal access. Keep the pre-restore file to undo the replacement.</p>
      <label><input type="checkbox" name="savedBackup" required ${!pending.downloaded || disabled ? 'disabled' : ''}> I checked that the pre-restore backup file was saved.</label>
      <label class="field-group"><span class="field-label">Type RESTORE to confirm replacement</span><input class="form-control" name="confirmation" pattern="RESTORE" required ${disabled}></label>
      <button class="button button-danger" type="submit" ${!pending.downloaded || disabled ? 'disabled' : ''}>Replace business data</button></form>` : ''}
      <p>Login accounts and WhatsApp: use a separate full Supabase database backup, including Auth and application tables. Manual database backups work on Free; automatic backups require a paid plan. Back up Drive/Storage files and deployment secrets separately. This JSON cannot recover them.</p>
      </div></section>`;
  };
  document.addEventListener('click',(event) => {
    if (event.target.closest('[data-business-backup]')) void backupNow();
    else if (event.target.closest('[data-business-backup-before]')) void downloadBeforeRestore();
  });
  document.addEventListener('change',(event) => {
    const input = event.target;
    if (input instanceof HTMLInputElement && input.dataset.businessBackupFile !== undefined) {
      const file = input.files?.[0];
      input.value = '';
      if (file) void prepareRestore(file);
    }
  });
  document.addEventListener('submit',(event) => {
    if (event.target instanceof HTMLFormElement && event.target.dataset.businessRestore !== undefined) {
      event.preventDefault();
      if (event.target.reportValidity()) void restoreBackup(event.target);
    }
  });
  return {backupNow,prepareRestore,downloadBeforeRestore,restoreBackup};
};

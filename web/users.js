'use strict';

window.installQuoteStudioUsers = ({client,userId,workspace,isAdmin}) => {
  for (const entry of [['users','Users'],['roles','Roles & permissions']]) {
    if (!SETTINGS_PAGES.some(([id]) => id === entry[0])) SETTINGS_PAGES.splice(-2,0,entry);
  }
  let users = [], roles = [], loaded = false, loading = false, error = '';
  let owner = '', generation = 0;
  // Lets the app ignore Super admin flags of deleted, deactivated or demoted accounts, as the server does.
  window.quoteStudioActiveAdmins = () => loaded ? users.filter((user) => user.role === 'admin' && user.active !== false && user.username)
    .map((user) => String(user.username).toLowerCase()) : null;
  const identity = () => `${workspace()}:${userId()}`;
  const refresh = async () => {
    const requestOwner = identity(), requestGeneration = ++generation;
    loading = true;
    error = '';
    try {
      const [nextUsers,nextRoles] = await Promise.all([client.listUsers(),client.listRoles()]);
      if (requestOwner !== identity() || requestGeneration !== generation || !isAdmin()) return;
      if (!Array.isArray(nextUsers) || !Array.isArray(nextRoles)) throw new Error('The user configuration returned invalid data.');
      users = nextUsers;
      roles = nextRoles;
      loaded = true;
    } catch (failure) {
      if (requestOwner === identity() && requestGeneration === generation) error = failure instanceof Error ? failure.message : 'User configuration could not be loaded.';
    }
    finally {
      if (requestOwner === identity() && requestGeneration === generation) {
        loading = false;
        if (currentView === 'settings' && ['users','roles'].includes(settingsPage)) showView('settings',{syncDrive:false});
      }
    }
  };
  const roleOptions = (selected) => (roles.some((role) => role.id === selected) ? '' : '<option value="" selected disabled>Choose a configured role</option>')
    + roles.map((role) => `<option value="${escapeHtml(role.id)}" ${selected === role.id ? 'selected' : ''}>${escapeHtml(role.name)}</option>`).join('');
  const userForm = (user = {}) => {
    const own = user.user_id === userId();
    return `<form data-cloud-user-form class="form-grid form-grid-three">
      <input type="hidden" name="userId" value="${escapeHtml(user.user_id || '')}">
      <label class="field-group"><span class="field-label">Username</span><input class="form-control" name="username" autocomplete="off" required maxlength="40" value="${escapeHtml(user.username || '')}"></label>
      <label class="field-group"><span class="field-label">${user.user_id ? 'New password (leave blank to keep)' : 'Password'}</span><span class="password-field"><input class="form-control" name="password" type="password" autocomplete="new-password" minlength="12" maxlength="72" ${user.user_id ? '' : 'required'}><button class="button button-secondary button-small" type="button" data-toggle-password aria-pressed="false">Show</button></span></label>
      <label class="field-group"><span class="field-label">Role</span>${own ? '<input type="hidden" name="role" value="admin"><input class="form-control" readonly value="Admin">'
        : `<select class="form-control" name="role" required>${roleOptions(user.role || 'designer')}</select>`}</label>
      <label class="field-group"><span class="field-label">Account access</span>${own ? '<input type="hidden" name="active" value="on">Your Admin account stays active.'
        : `<span><input type="checkbox" name="active" ${user.active !== false ? 'checked' : ''}> Active</span>`}</label>
      ${user.user_id && (own || user.role === 'admin') && window.quoteStudioSuperAdmins ? `<label class="field-group"><span class="field-label">Milestone approvals</span><span><input type="checkbox" name="superAdmin" ${window.quoteStudioSuperAdmins.list().includes(String(user.username || '').toLowerCase()) ? 'checked' : ''} ${window.quoteStudioSuperAdmins.canEdit?.() === false ? 'disabled' : ''}> Super admin (approves project milestone changes)</span>${window.quoteStudioSuperAdmins.canEdit?.() === false ? '<span class="field-help">Only a Super admin can change this.</span>' : ''}</label>` : ''}
      <button class="button button-secondary" type="submit" ${!loaded || loading ? 'disabled' : ''}>${user.user_id ? 'Save user' : 'Create user'}</button>
      ${user.user_id && !own ? `<button class="button button-danger" type="button" data-cloud-user-delete="${escapeHtml(user.user_id)}" ${!loaded || loading ? 'disabled' : ''}>Delete user</button>` : ''}
    </form>`;
  };
  const roleForm = (role = {}) => `<form data-cloud-role-form class="settings-stack">
    <div class="form-grid form-grid-three">
      <label class="field-group"><span class="field-label">Role ID</span><input class="form-control" name="id" required maxlength="40" pattern="[a-z][a-z0-9_-]{0,39}" title="Start with a lowercase letter; use lowercase letters, numbers, underscores or hyphens." ${role.id ? 'readonly' : ''} value="${escapeHtml(role.id || '')}"></label>
      <label class="field-group"><span class="field-label">Role name</span><input class="form-control" name="name" required maxlength="80" value="${escapeHtml(role.name || '')}"></label>
    </div><div class="form-grid form-grid-three">${QuoteStudioAccess.modules.map(([id,name,,edit]) => `<label class="field-group">
      <span class="field-label">${name}</span><select class="form-control" name="module-${id}">
        ${[['none','No access'],...(role.id === 'site_engineer' && workspace() === 'real' ? [] : [['view','View'],...(edit.length ? [['edit','View & edit']] : [])])].map(([level,label]) =>
          `<option value="${level}" ${(role.modules?.[id] || 'none') === level ? 'selected' : ''}>${label}</option>`).join('')}
      </select></label>`).join('')}</div>
      <p class="field-help">${role.id === 'site_engineer' && workspace() === 'real' ? 'Site Engineers can access only projects assigned under Site work.' : 'Bookkeeping requires Invoices View for balances; project-linked expenses and customer advances, which follow project work progress, need Projects View. Dashboard and Reports show data from the other modules this role can view. User/role management and workspace resets remain Admin-only. Admin-only customer deletion preserves linked history.'}</p>
      <button class="button button-secondary" type="submit" ${!loaded || loading ? 'disabled' : ''}>${role.id ? 'Save role' : 'Add role'}</button></form>`;
  const originalSettings = renderSettings;
  renderSettings = () => {
    const base = originalSettings();
    if (!['users','roles'].includes(settingsPage)) return base;
    if (!isAdmin()) return base + '<p class="report-notice" role="alert">Only Admin can configure users and roles.</p>';
    if (owner !== identity()) {
      owner = identity();
      generation++;
      users = [];
      roles = [];
      loaded = false;
      loading = false;
      error = '';
    }
    if (!loaded && !loading && !error) void refresh();
    const notice = loading ? '<p role="status">Loading user configuration...</p>' : error
      ? `<p class="report-notice" role="alert">${escapeHtml(error)}</p><button class="button" type="button" data-cloud-users-refresh>Retry</button>` : '';
    return base + `<section class="section-card"><div class="section-card-heading"><div><h2>${settingsPage === 'users' ? 'Users' : 'Roles & permissions'}</h2>
      <p>${settingsPage === 'users' ? 'Create username/password accounts, assign roles, reset passwords, deactivate access or permanently delete accounts. User accounts are separate from business history. Your own Admin account cannot be deleted.'
        : 'Configure module access. Design starts with quotations and invoices; Sales starts with leads only. Changes take effect on the server immediately; users should sign in again to refresh their menus.'}</p>
      </div></div><div class="section-card-body settings-stack">${notice}
      ${settingsPage === 'users' ? userForm() + users.map((user) => `<details><summary>${escapeHtml(user.username || 'Existing account - set username')} - ${escapeHtml(roles.find((role) => role.id === user.role)?.name || user.role)}${user.user_id === userId() ? ' (you)' : ''}${user.active ? '' : ' (inactive)'}</summary>${userForm(user)}</details>`).join('')
        : '<p><strong>Admin:</strong> Always full access. Legacy Viewer stays read-only; create a custom read-only role to configure different access.</p>' + roleForm() + roles.filter((role) => !['admin','viewer'].includes(role.id)).map((role) =>
          `<details><summary>${escapeHtml(role.name)}</summary>${roleForm(role)}</details>`).join('')}
    </div></section>`;
  };
  const setPasswordVisible = (form, visible) => {
    const input = form?.querySelector('[name="password"]');
    const toggle = form?.querySelector('[data-toggle-password]');
    if (!input || !toggle) return;
    input.type = visible ? 'text' : 'password';
    toggle.textContent = visible ? 'Hide' : 'Show';
    toggle.setAttribute('aria-pressed', String(visible));
  };
  document.addEventListener('click',(event) => {
    const deletion = event.target.closest('[data-cloud-user-delete]');
    if (deletion) {
      if (!isAdmin()) return showToast('Only Admin can delete users.',true);
      const targetId = deletion.dataset.cloudUserDelete;
      const user = users.find((entry) => entry.user_id === targetId);
      if (!loaded || loading || deletion.disabled) return;
      if (!user || targetId === userId()) return showToast('Choose another user from this workspace to delete.',true);
      if (!window.confirm(`Permanently delete ${user.username || 'this user'}? Their login and project assignments will be removed. Business history will be retained. This cannot be undone.`)) return;
      const requestOwner = identity();
      const form = deletion.closest('[data-cloud-user-form]');
      const saveButton = form.querySelector('button[type="submit"]');
      deletion.disabled = true;
      saveButton.disabled = true;
      void (async () => {
        try {
          const result = await client.configureUser({action:'delete',userId:targetId});
          if (result?.deleted !== true || result.userId !== targetId) throw new Error('User deletion was not confirmed. Refresh the user list before retrying.');
          if (requestOwner !== identity() || !isAdmin()) return;
          if (user.username && window.quoteStudioSuperAdmins?.canEdit?.() !== false) window.quoteStudioSuperAdmins?.set(user.username, false);
          showToast('User permanently deleted. Business history was retained.');
          await refresh();
        } catch (failure) {
          if (requestOwner === identity() && isAdmin()) {
            showToast(failure instanceof Error ? failure.message : 'User deletion failed.',true);
            await refresh();
          }
        } finally {
          deletion.disabled = false;
          saveButton.disabled = false;
        }
      })();
      return;
    }
    if (event.target.closest('[data-cloud-users-refresh]') && isAdmin()) void refresh();
    const toggle = event.target.closest('[data-toggle-password]');
    if (toggle && isAdmin()) {
      const form = toggle.closest('[data-cloud-user-form]');
      setPasswordVisible(form, form?.querySelector('[name="password"]')?.type === 'password');
    }
  });
  document.addEventListener('submit',(event) => {
    const form = event.target;
    if (!form.matches('[data-cloud-user-form],[data-cloud-role-form]')) return;
    event.preventDefault();
    if (!isAdmin()) return showToast('Only Admin can configure users and roles.',true);
    const values = new FormData(form);
    const button = form.querySelector('button[type="submit"]');
    if (button.disabled) return;
    const deletion = form.querySelector('[data-cloud-user-delete]');
    button.disabled = true;
    if (deletion) deletion.disabled = true;
    void (async () => {
      try {
        if (form.matches('[data-cloud-user-form]')) {
          const targetId = values.get('userId');
          const username = QuoteStudioAccess.normalizeUsername(values.get('username'));
          await client.configureUser({action:targetId ? 'update' : 'create',...(targetId ? {userId:targetId} : {}),
            username,role:values.get('role'),
            active:values.get('active') === 'on',...(values.get('password') ? {password:values.get('password')} : {})});
          form.querySelector('[name="password"]').value = '';
          setPasswordVisible(form, false);
          let superAdminNote = '';
          const superAdminInput = form.querySelector('[name="superAdmin"]');
          if (superAdminInput && !superAdminInput.disabled && window.quoteStudioSuperAdmins) {
            const previousName = String(users.find((entry) => entry.user_id === targetId)?.username || '').toLowerCase();
            const flagged = values.get('superAdmin') === 'on' && values.get('role') === 'admin';
            if (previousName && previousName !== username) window.quoteStudioSuperAdmins.set(previousName, false);
            if (window.quoteStudioSuperAdmins.set(username, flagged) === false) superAdminNote = ' The Super admin flag could not be saved.';
          }
          showToast(`User configuration saved. Sign in with the configured username.${superAdminNote}`);
        } else {
          const modules = Object.fromEntries(QuoteStudioAccess.modules.map(([id]) => [id,values.get(`module-${id}`)])
            .filter(([,level]) => level !== 'none'));
          await client.saveRole(values.get('id'),values.get('name').trim(),modules);
          showToast('Role configuration saved. Users should sign in again to refresh their menus.');
        }
        await refresh();
      } catch (failure) { showToast(failure instanceof Error ? failure.message : 'User configuration could not be saved.',true); }
      finally {
        button.disabled = false;
        if (deletion) deletion.disabled = false;
      }
    })();
  },true);
};

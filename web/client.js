'use strict';

const webAccess = typeof module !== 'undefined' && module.exports ? require('./access.js') : globalThis.QuoteStudioAccess;
const manageUsersPath = '/functions/v1/manage-users';

function validatePublishableKey(key) {
  if (typeof key !== 'string' || !key) throw new Error('The Supabase publishable key is required.');
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return;
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const payload = typeof Buffer === 'undefined'
        ? atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))
        : Buffer.from(parts[1], 'base64url').toString('utf8');
      if (JSON.parse(payload).role === 'anon') return;
    } catch {
      // Invalid public keys are rejected below.
    }
  }
  throw new Error('Use a Supabase publishable or legacy anon key, never a secret or service-role key.');
}

class QuoteStudioWebClient {
  constructor({ url, key, storage, fetch: fetchRequest }) {
    const endpoint = new URL(url);
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password
      || endpoint.pathname !== '/' || endpoint.search || endpoint.hash) {
      throw new Error('The Supabase URL must be an HTTPS origin.');
    }
    validatePublishableKey(key);
    this.url = endpoint.origin;
    this.key = key;
    this.storage = storage;
    this.fetch = fetchRequest;
    this.sessionKey = `quote-studio-session:${this.url}`;
    this.session = null;
    this.refreshing = null;
    const saved = this.storage.getItem(this.sessionKey);
    if (saved) {
      try {
        this.setSession(JSON.parse(saved));
      } catch {
        this.storage.removeItem(this.sessionKey);
        throw new Error('The saved session is invalid. Sign in again.');
      }
    }
  }

  setSession(session) {
    if (!session || typeof session.access_token !== 'string' || !session.access_token
      || typeof session.refresh_token !== 'string' || !session.refresh_token
      || !Number.isFinite(session.expires_at) || !session.user
      || typeof session.user.email !== 'string' || !session.user.email) {
      throw new Error('The authentication service returned an invalid session.');
    }
    this.storage.setItem(this.sessionKey, JSON.stringify(session));
    this.session = session;
  }

  async request(path, { method = 'GET', body, token } = {}) {
    let response;
    try {
      response = await this.fetch(`${this.url}${path}`, {
        method,
        headers: {
          apikey: this.key,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {})
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        cache: 'no-store',
        signal: AbortSignal.timeout(20000)
      });
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        throw new Error('The workspace service timed out. Check your connection and try again.');
      }
      if (path === manageUsersPath && error instanceof TypeError) {
        throw new Error('Could not reach user management. Check your connection, the manage-users deployment, and its APP_ORIGIN setting.', { cause: error });
      }
      throw error;
    }
    if (!response.ok) {
      let detail;
      try {
        detail = await response.json();
      } catch {
        detail = null;
      }
      if (path.startsWith('/rest/v1/rpc/quote_studio_') && detail?.code === 'PGRST202') {
        throw new Error('The workspace database needs the latest web/workspace.sql migration before sign-in.');
      }
      if (detail?.code === '40001') {
        const error = new Error(path === '/rest/v1/rpc/quote_studio_site_photo_category_save'
          ? 'The category changed elsewhere. Reload and review it before saving.'
          : path === '/rest/v1/rpc/quote_studio_portal_save'
            ? 'The project portal settings changed elsewhere. Reload and review them before saving.'
          : 'The workspace changed elsewhere. Reconnect and review your changes before saving.');
        error.code = '40001';
        throw error;
      }
      if (detail?.code === '42501' || response.status === 403) throw new Error('This account is not authorized to access the workspace.');
      if (path === '/rest/v1/rpc/quote_studio_site_photo_category_save'
        && ['22023', '23505'].includes(detail?.code) && typeof detail.message === 'string') throw new Error(detail.message);
      if (path === '/rest/v1/rpc/quote_studio_portal_save'
        && detail?.code === '22023' && typeof detail.message === 'string') throw new Error(detail.message);
      if (path === '/rest/v1/rpc/quote_studio_invoice_portal_link'
        && detail?.code === '22023' && typeof detail.message === 'string') throw new Error(detail.message);
      if (path === '/rest/v1/rpc/quote_studio_restore_workspace'
        && detail?.code === '22023' && typeof detail.message === 'string') throw new Error(detail.message);
      if (['/rest/v1/rpc/quote_studio_portal_update_post','/rest/v1/rpc/quote_studio_portal_update_delete'].includes(path)
        && detail?.code === '22023' && typeof detail.message === 'string') throw new Error(detail.message);
      if (path === manageUsersPath) {
        if (response.status === 404) throw new Error('User management is not deployed. Deploy the manage-users Edge Function in the Supabase project used by this site.');
        if (typeof detail?.error === 'string') throw new Error(detail.error);
      }
      if (path.startsWith('/auth/v1/token') && [400,401].includes(response.status)) throw new Error('Invalid username or password.');
      throw new Error(`The workspace service rejected the request (${response.status}).`);
    }
    if (response.status === 204) return null;
    return response.json();
  }

  async signIn(identifier, password) {
    const login = String(identifier || '').trim().toLowerCase();
    const email = login.includes('@') ? login : `${webAccess.normalizeUsername(login)}@${webAccess.usernameDomain}`;
    if (typeof password !== 'string' || !password) throw new Error('Enter your password.');
    const session = await this.request('/auth/v1/token?grant_type=password', {
      method: 'POST', body: { email, password }
    });
    this.setSession(session);
    this.role = null;
    this.modules = null;
    this.lastRead = null;
    return session.user;
  }

  async accessToken() {
    if (!this.session) throw new Error('Sign in before opening the workspace.');
    if (Date.now() / 1000 < this.session.expires_at - 60) return this.session.access_token;
    if (!this.refreshing) {
      this.refreshing = this.request('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST', body: { refresh_token: this.session.refresh_token }
      }).then((session) => {
        this.setSession(session);
        return session.access_token;
      }).finally(() => { this.refreshing = null; });
    }
    return this.refreshing;
  }

  async verifyAccess() {
    const token = await this.accessToken();
    const role = await this.request('/rest/v1/rpc/quote_studio_current_role', { method: 'POST', body: {}, token });
    if (typeof role !== 'string' || !/^[a-z][a-z0-9_-]{0,39}$/.test(role)) throw new Error('This account is not authorized to access the workspace.');
    const workspace = await this.request('/rest/v1/rpc/quote_studio_context', { method: 'POST', body: {}, token });
    if (!['real', 'demo'].includes(workspace)) throw new Error('This account is not assigned to a workspace.');
    const modules = webAccess.normalizeModules(await this.request('/rest/v1/rpc/quote_studio_role_modules', { method: 'POST', body: {}, token }));
    const user = await this.request('/auth/v1/user', { token });
    if (!user || typeof user.id !== 'string' || !user.id || typeof user.email !== 'string' || !user.email) {
      throw new Error('The authentication service returned an invalid user.');
    }
    this.role = role;
    this.modules = modules;
    const suffix = `@${webAccess.usernameDomain}`;
    const username = user.email.endsWith(suffix) ? user.email.slice(0,-suffix.length) : user.email;
    return { ...user, username, role, workspace, modules, permissions: webAccess.permissions(role, modules) };
  }

  async readWorkspace() {
    const token = await this.accessToken();
    const rows = await this.request('/rest/v1/rpc/quote_studio_read_workspace', { method: 'POST', body: {}, token });
    if (!Array.isArray(rows) || rows.length > 1) throw new Error('The workspace service returned invalid data.');
    if (!rows.length) { this.lastRead = null; return { revision: 0, data: null }; }
    const revision = Number(rows[0].revision);
    if (!Number.isSafeInteger(revision) || revision < 1
      || !rows[0].data || typeof rows[0].data !== 'object' || Array.isArray(rows[0].data)) {
      throw new Error('The saved workspace is invalid.');
    }
    if (this.role === 'sales' && rows[0].data.salesLeadScope !== true) {
      throw new Error('An Admin must apply the latest workspace migration before Sales can access leads.');
    }
    this.lastRead = rows[0].data;
    return { revision, data: rows[0].data };
  }

  async saveWorkspace(revision, data) {
    return this.writeWorkspace('quote_studio_save_workspace', revision, data);
  }

  async readWorkspaceRevision() {
    const rows = await this.request('/rest/v1/rpc/quote_studio_read_workspace?select=revision', {
      method: 'POST', body: {}, token: await this.accessToken()
    });
    if (!Array.isArray(rows) || rows.length > 1) throw new Error('The workspace service returned an invalid revision.');
    if (!rows.length) return 0;
    const revision = Number(rows[0].revision);
    if (!Number.isSafeInteger(revision) || revision < 1) throw new Error('The saved workspace revision is invalid.');
    return revision;
  }

  async resetDemo(revision, data) {
    return this.writeWorkspace('quote_studio_reset_demo', revision, data);
  }

  async restoreWorkspace(revision, data, actor, workspace) {
    if (!Number.isSafeInteger(revision) || revision < 1 || !data || typeof data !== 'object' || Array.isArray(data)
      || typeof actor !== 'string' || !actor || !['real','demo'].includes(workspace) || this.role !== 'admin') {
      throw new Error('A verified Admin and a valid workspace backup are required.');
    }
    const saved = await this.request('/rest/v1/rpc/quote_studio_restore_workspace', {
      method:'POST',token:await this.accessToken(),
      body:{expected_revision:revision,workspace_data:data,expected_actor:actor,expected_workspace:workspace}
    });
    if (!Number.isSafeInteger(Number(saved)) || Number(saved) !== revision+1) {
      throw new Error('The restored workspace revision could not be verified.');
    }
    return Number(saved);
  }

  async writeWorkspace(rpc, revision, data) {
    if (!Number.isSafeInteger(revision) || revision < 0 || !data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('The workspace or revision is invalid.');
    }
    const token = await this.accessToken();
    if (this.role && this.role !== 'admin') {
      if (rpc !== 'quote_studio_save_workspace' || ['workspaceResetId','bookkeepingResetId'].some((key) =>
        (data[key] || '') !== (this.lastRead?.[key] || ''))) throw new Error('Only Admin can reset workspace data.');
      data = webAccess.writeData(data, this.modules);
      if (!Object.keys(data).length) throw new Error('Your role has no permission to change workspace data.');
      if (this.role === 'sales' && this.lastRead?.salesFollowUpDates !== true && Array.isArray(data.leads)) {
        const previous = new Map((this.lastRead?.leads || []).map((lead) => [lead.id, lead]));
        if (data.leads.some((lead) => Object.hasOwn(lead, 'followUpDate')
          && (lead.followUpDate || '') !== (previous.get(lead.id)?.followUpDate || ''))) {
          throw new Error('An Admin must apply the latest workspace update before Sales can save follow-up dates.');
        }
      }
    }
    const saved = await this.request(`/rest/v1/rpc/${rpc}`, {
      method: 'POST', token, body: { expected_revision: revision, workspace_data: data }
    });
    const next = Number(saved);
    if (!Number.isSafeInteger(next) || next !== revision + 1) throw new Error('The saved workspace revision could not be verified.');
    return next;
  }

  async signOut() {
    try {
      if (this.session) {
        const token = await this.accessToken();
        await this.request('/auth/v1/logout', { method: 'POST', token });
      }
    } finally {
      this.session = null;
      this.storage.removeItem(this.sessionKey);
    }
  }

  async listRoles() {
    return this.request('/rest/v1/rpc/quote_studio_list_roles', { method:'POST', body:{}, token:await this.accessToken() });
  }

  async listSitePhotoCategories() {
    return this.request('/rest/v1/rpc/quote_studio_site_photo_categories_list', { method:'POST', body:{}, token:await this.accessToken() });
  }

  async listSiteWorkProjects() {
    return this.request('/rest/v1/rpc/quote_studio_portal_projects_list', {method:'POST', body:{}, token:await this.accessToken()});
  }

  async listSiteWorkPeople() {
    return this.request('/rest/v1/rpc/quote_studio_portal_people', {method:'POST', body:{}, token:await this.accessToken()});
  }

  async invoicePortalLink(invoiceId) {
    return this.request('/rest/v1/rpc/quote_studio_invoice_portal_link', {
      method:'POST', body:{p_invoice_id:invoiceId}, token:await this.accessToken()
    });
  }

  async whatsAppGroups(body) {
    const token = await this.accessToken();
    let response;
    try {
      response = await this.fetch(`${this.url}/functions/v1/whatsapp-groups`, {
        method:'POST', headers:{apikey:this.key, Authorization:`Bearer ${token}`, 'Content-Type':'application/json'},
        body:JSON.stringify(body), cache:'no-store', signal:AbortSignal.timeout(45000)
      });
    } catch (error) {
      throw new Error(['create','invite'].includes(body.action)
        ? 'WhatsApp did not confirm the request. Check the group or message status before retrying.'
        : 'The WhatsApp service could not be reached. Check the connection and deployment.', {cause:error});
    }
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      throw new Error(typeof detail.error === 'string' ? detail.error : `The WhatsApp request failed (${response.status}).`);
    }
    return response.json();
  }

  async whatsApp(body, file = null) {
    const token = await this.accessToken();
    let payload = JSON.stringify(body);
    if (file) {
      payload = new FormData();
      payload.set('payload', JSON.stringify(body));
      payload.set('file', file, body.fileName || 'Document.pdf');
    }
    let response;
    try {
      response = await this.fetch(`${this.url}/functions/v1/whatsapp`, {
        method:'POST', headers:{apikey:this.key, Authorization:`Bearer ${token}`, ...(file ? {} : {'Content-Type':'application/json'})},
        body:payload, cache:'no-store', signal:AbortSignal.timeout(120000)
      });
    } catch (error) {
      throw new Error(['send','reply'].includes(body.action)
        ? 'WhatsApp did not confirm the message. Check the WhatsApp inbox before retrying.'
        : 'The WhatsApp service could not be reached. Check the connection and deployment.', {cause:error});
    }
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      throw new Error(typeof detail.error === 'string' ? detail.error : `The WhatsApp request failed (${response.status}).`);
    }
    return response.json();
  }

  async listSiteWorkUpdates(projectId) {
    return this.request('/rest/v1/rpc/quote_studio_portal_updates_list', {
      method:'POST', body:{p_project_id:projectId}, token:await this.accessToken()
    });
  }

  async postSiteWorkUpdate(projectId, message) {
    return this.request('/rest/v1/rpc/quote_studio_portal_update_post', {
      method:'POST', body:{p_project_id:projectId, p_message:message}, token:await this.accessToken()
    });
  }

  async deleteSiteWorkUpdate(id) {
    return this.request('/rest/v1/rpc/quote_studio_portal_update_delete', {
      method:'POST', body:{p_id:id}, token:await this.accessToken()
    });
  }

  async listSiteWorkFiles(projectId) {
    return this.request('/rest/v1/rpc/quote_studio_portal_files_list', {
      method:'POST', body:{p_project_id:projectId}, token:await this.accessToken()
    });
  }

  async listSiteWorkFileCategories(projectId) {
    return this.request('/rest/v1/rpc/quote_studio_portal_file_categories', {
      method:'POST', body:{p_project_id:projectId}, token:await this.accessToken()
    });
  }

  async shareSiteWorkFile(id, shared) {
    return this.request('/rest/v1/rpc/quote_studio_portal_file_share', {
      method:'POST', body:{p_id:id, p_shared:shared}, token:await this.accessToken()
    });
  }

  async siteWorkFileRequest(body, binary = false) {
    const token = await this.accessToken();
    let response;
    try {
      response = await this.fetch(`${this.url}/functions/v1/portal-files`, {
        method:'POST', headers:{apikey:this.key, Authorization:`Bearer ${token}`,
          ...(body instanceof FormData ? {} : {'Content-Type':'application/json'})},
        body:body instanceof FormData ? body : JSON.stringify(body), cache:'no-store', signal:AbortSignal.timeout(180000)
      });
    } catch (error) {
      throw new Error('The project file service could not be reached. Check the connection and deployment.', {cause:error});
    }
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      throw new Error(typeof detail.error === 'string' ? detail.error : `The project file request failed (${response.status}).`);
    }
    return binary ? response.blob() : response.json();
  }

  async uploadSiteWorkFile(projectId, id, kind, categoryId, file) {
    const form = new FormData();
    form.set('action','upload');
    form.set('projectId',projectId);
    form.set('id',id);
    form.set('kind',kind);
    if (categoryId) form.set('categoryId',categoryId);
    form.set('file',file);
    return this.siteWorkFileRequest(form);
  }

  async downloadSiteWorkFile(projectId, id) {
    return this.siteWorkFileRequest({action:'download',projectId,id}, true);
  }

  async provisionSiteWorkFolder(projectId) {
    return this.siteWorkFileRequest({action:'provision',projectId});
  }

  async saveSiteWorkSettings(project, assignees, settings) {
    return this.request('/rest/v1/rpc/quote_studio_portal_save', {method:'POST', token:await this.accessToken(), body:{
      p_project_id:project.id, p_revision:project.revision, p_assignees:assignees,
      p_enabled:settings.enabled, p_update:settings.update, p_reminder_amount:settings.reminderAmount,
      p_reminder_message:settings.reminderMessage
    }});
  }

  async saveSitePhotoCategory(id, name, active, revision) {
    return this.request('/rest/v1/rpc/quote_studio_site_photo_category_save', {
      method:'POST', token:await this.accessToken(), body:{p_id:id,p_name:name,p_active:active,p_revision:revision}
    });
  }

  async saveRole(id, name, modules) {
    return this.request('/rest/v1/rpc/quote_studio_configure_role', {
      method:'POST', token:await this.accessToken(), body:{role_id:id,role_name:name,role_modules:webAccess.normalizeModules(modules)}
    });
  }

  async listUsers() {
    return this.request('/rest/v1/rpc/quote_studio_list_users', { method:'POST', body:{}, token:await this.accessToken() });
  }

  async configureUser(data) {
    return this.request(manageUsersPath, { method:'POST', token:await this.accessToken(), body:data });
  }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { QuoteStudioWebClient, validatePublishableKey };
else globalThis.QuoteStudioWebClient = QuoteStudioWebClient;

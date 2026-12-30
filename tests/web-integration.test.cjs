'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');

function storage() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) || null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key)
  };
}

function harness(sessionStorage = storage(), authorized = true, url = 'https://project.example', workspace = 'real', sharedRemote = null) {
  const handlers = {};
  const elements = new Map();
  const makeElement = () => ({
    classList: { toggle() {}, add() {}, remove() {} },
    lastChild: {}, innerHTML: '', hidden: false,
    querySelector: () => null, querySelectorAll: () => [], setAttribute() {}
  });
  const remote = sharedRemote || { revision: 0, data: null, calls: [], user: { id: 'admin-id', email: 'admin@example.test' } };
  const document = {
    body: makeElement(),
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, makeElement());
      return elements.get(id);
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener(type, handler, capture) {
      if (!handlers[type]) handlers[type] = [];
      handlers[type].push({ handler, capture });
    }
  };
  const context = vm.createContext({
    document, navigator: { onLine: true }, localStorage: storage(), sessionStorage,
    QUOTE_STUDIO_WEB_CONFIG: { url, key: 'sb_publishable_test' },
    addEventListener() {}, setTimeout: () => 1, clearTimeout() {}, queueMicrotask, console, URL, AbortSignal,
    FormData: class {
      constructor(form) { this.values = form.values; }
      get(key) { return this.values[key]; }
    },
    fetch: async (url, options) => {
      remote.calls.push(url);
      let status = 200;
      let body;
      if (url.endsWith('/auth/v1/token?grant_type=password')) {
        body = { access_token: 'access', refresh_token: 'refresh', expires_at: Date.now() / 1000 + 3600, user: remote.user };
      } else if (url.endsWith('/auth/v1/user')) {
        body = remote.user;
      } else if (url.endsWith('/auth/v1/logout')) {
        status = 204;
        body = null;
      } else if (url.endsWith('/rest/v1/rpc/quote_studio_current_role')) {
        body = authorized === true ? 'admin' : authorized === false ? null : authorized;
      } else if (url.endsWith('/rest/v1/rpc/quote_studio_role_modules')) {
        body = remote.modules || (authorized === 'sales' ? {leads:'edit'} : authorized === 'designer' ? {quotes:'edit',invoices:'edit'}
          : {dashboard:'view',quotes:'view',invoices:'view',customers:'view',leads:'view',projects:'view',catalog:'view',reports:'view'});
      } else if (url.endsWith('/rest/v1/rpc/quote_studio_context')) {
        body = workspace;
      } else if (url.endsWith('/rest/v1/rpc/quote_studio_portal_projects_list')) {
        body = remote.siteProjects || [];
      } else if (url.endsWith('/rest/v1/rpc/quote_studio_portal_people')) {
        body = remote.sitePeople || [];
      } else if (url.endsWith('/rest/v1/rpc/quote_studio_invoice_portal_link')) {
        body = remote.invoicePortal || {status:'unlinked'};
      } else if (url.endsWith('/functions/v1/portal-files')) {
        remote.folderRequests ||= [];
        remote.folderRequests.push(JSON.parse(options.body));
        body = {saved:true};
      } else if (url.endsWith('/rest/v1/rpc/quote_studio_read_workspace?select=revision')) {
        body = remote.data === null ? [] : [{ revision: remote.revision }];
      } else if (url.endsWith('/rest/v1/rpc/quote_studio_read_workspace')) {
        body = remote.data === null ? [] : [{ revision: remote.revision,
          data: structuredClone(remote.projectRead ? remote.projectRead(remote.data) : remote.data) }];
      } else if (url.endsWith('/rest/v1/rpc/quote_studio_restore_workspace')) {
        const request=JSON.parse(options.body);
        if (![true,'admin'].includes(authorized) || request.expected_actor!==remote.user.id || request.expected_workspace!==workspace) {
          status=403;body={code:'42501'};
        } else if(request.expected_revision!==remote.revision) {
          status=409;body={code:'40001'};
        } else {
          remote.data={...structuredClone(request.workspace_data),workspaceResetId:'restore-new',bookkeepingResetId:'restore-new',
            settings:{...structuredClone(request.workspace_data.settings),
              roleAssignments:remote.data.settings.roleAssignments,googleDriveClientId:remote.data.settings.googleDriveClientId}};
          body=++remote.revision;
        }
      } else if (url.endsWith('/rest/v1/rpc/quote_studio_save_workspace') || url.endsWith('/rest/v1/rpc/quote_studio_reset_demo')) {
        const request = JSON.parse(options.body);
        remote.lastWrite = structuredClone(request.workspace_data);
        if (url.endsWith('/quote_studio_reset_demo') && remote.seedOnReset && remote.revision === 0) {
          remote.data = structuredClone(remote.seedOnReset);
          remote.revision = 1;
        }
        if (![true,'admin','designer','sales'].includes(authorized) || (url.endsWith('/quote_studio_reset_demo') && workspace !== 'demo')) {
          status = 403;
          body = { code: '42501' };
        } else if (request.expected_revision !== remote.revision) {
          status = 409;
          body = { code: '40001' };
        } else {
          remote.data = [true,'admin'].includes(authorized) ? structuredClone(request.workspace_data) : {...remote.data,...structuredClone(request.workspace_data)};
          if (remote.transformData) remote.data = await remote.transformData(remote.data);
          body = ++remote.revision;
        }
      } else {
        throw new Error(`Unexpected request: ${url}`);
      }
      return { ok: status < 400, status, json: async () => body };
    }
  });
  context.window = context;
  context.location ||= { href: 'https://studio.example/index.html' };
  for (const file of ['web/access.js','web/client.js','web/users.js','web/backups.js','web/site-photos.js','web/site-work.js','web/utility-tools.js','web/whatsapp.js','web/project-files.js','web/bridge.js','web/demo.js','app.js']) {
    if (file==='app.js') vm.runInContext(`const backupInstaller=window.installQuoteStudioBackups;
      window.installQuoteStudioBackups=(options)=>{const api=backupInstaller(options);window.testBackups=api;return api;};`,context);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context, { filename: file });
  }
  return { context, handlers, remote, sessionStorage };
}

async function waitFor(condition) {
  for (let i = 0; i < 100; i += 1) {
    if (condition()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error('The web operation did not complete.');
}

test('cloud business restore refreshes revision/reset state so subsequent saves cannot replay the old workspace', async () => {
  const {context,handlers,remote}=harness();
  const blobs=[];
  context.crypto=webcrypto;context.TextEncoder=TextEncoder;context.Blob=Blob;
  context.URL=class extends URL {static createObjectURL(blob){blobs.push(blob);return 'blob:backup';}static revokeObjectURL(){}};
  context.document.createElement=()=>({click(){}});
  context.confirm=()=>true;
  handlers.submit.find((entry)=>entry.capture).handler({
    target:{id:'webSignInForm',values:{email:'admin@example.test',password:'password'},querySelector:()=>({disabled:false})},
    preventDefault(){}
  });
  await waitFor(()=>vm.runInContext('driveHistoryReady',context));
  assert.equal(await vm.runInContext('testBackups.backupNow()',context),true,vm.runInContext('toast.textContent',context));
  const contents=await blobs[0].text();
  context.file={name:'backup.json',size:Buffer.byteLength(contents),text:async()=>contents};
  vm.runInContext("state.customers.push({id:'newer',name:'Newer customer',phone:'2025550101',email:'',address:'',googleLocation:'',createdAt:'2026-01-01T00:00:00.000Z',updatedAt:'2026-01-01T00:00:00.000Z'});saveState()",context);
  await vm.runInContext('persistDriveHistory()',context);
  assert.equal(remote.data.customers.length,1);
  assert.equal(await vm.runInContext('testBackups.prepareRestore(file)',context),true,vm.runInContext('toast.textContent',context));
  assert.equal(await vm.runInContext('testBackups.downloadBeforeRestore()',context),true);
  assert.equal(await vm.runInContext("testBackups.restoreBackup({values:{savedBackup:'on',confirmation:'RESTORE'}})",context),true,vm.runInContext('toast.textContent',context));
  assert.equal(remote.data.customers.length,0);
  assert.equal(vm.runInContext('state.customers.length',context),0);
  assert.equal(remote.data.workspaceResetId,'restore-new');
  const revision=remote.revision;
  vm.runInContext("state.customers.push({id:'after-restore',name:'After restore',phone:'2025550102',email:'',address:'',googleLocation:'',createdAt:'2026-01-02T00:00:00.000Z',updatedAt:'2026-01-02T00:00:00.000Z'});saveState()",context);
  await vm.runInContext('persistDriveHistory()',context);
  assert.equal(remote.revision,revision+1);
  assert.deepEqual(remote.data.customers.map((customer)=>customer.id),['after-restore']);
});

test('Site Engineers enter Site work without receiving the shared project workspace', async () => {
  const {context, handlers, remote} = harness(storage(), 'site_engineer');
  remote.data = JSON.parse(vm.runInContext('JSON.stringify(makeDefaultState())', context));
  remote.data.projects = [{id:'private', name:'Another project'}];
  remote.projectRead = ({version, settings}) => ({version, settings:{companyName:settings.companyName, currency:settings.currency}});
  remote.modules = {};
  remote.siteProjects = [{id:'assigned',name:'Assigned project'}];
  remote.revision = 1;
  handlers.submit.find((entry) => entry.capture).handler({
    target:{id:'webSignInForm',values:{email:'engineer@example.test',password:'password'},querySelector:()=>({disabled:false})},
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext("currentView === 'site-work' && pageContent.innerHTML.includes('Assigned project')", context));
  assert.equal(vm.runInContext('state.projects.length', context), 0);
  assert.doesNotMatch(vm.runInContext('pageContent.innerHTML', context), /Another project/);
  assert.equal(vm.runInContext("quoteStudioProjectFilesAvailable()", context), false);
  assert.equal(vm.runInContext("quoteStudioSiteWorkAvailable()", context), true);
});

test('only real Admin and Designer see Project Files; only real Admin sees its Drive settings', async () => {
  for (const [role, workspace, canOpen, canConfigure] of [
    ['admin', 'real', true, true], ['designer', 'real', true, false],
    ['sales', 'real', false, false], ['viewer', 'real', false, false], ['admin', 'demo', false, false]
  ]) {
    const { context, handlers, remote } = harness(storage(), role, 'https://project.example', workspace);
    remote.data = JSON.parse(vm.runInContext('JSON.stringify(makeDefaultState())', context));
    remote.revision = 1;
    if (role === 'sales') remote.projectRead = ({ version, leads, settings }) => ({ version, leads, settings, salesLeadScope: true });
    handlers.submit.find((entry) => entry.capture).handler({
      target: { id: 'webSignInForm', values: { email: 'user@example.test', password: 'password' }, querySelector: () => ({ disabled: false }) },
      preventDefault() {}
    });
    await waitFor(() => vm.runInContext('driveHistoryReady || driveConnectionError', context));
    assert.equal(vm.runInContext('driveHistoryReady', context), true, vm.runInContext('driveConnectionError', context));
    vm.runInContext(`showView('project-files', { syncDrive: false })`, context);
    assert.equal(vm.runInContext(`currentView === 'project-files'`, context), canOpen);
    assert.equal(vm.runInContext(`pageContent.innerHTML.includes('data-project-files-browser')`, context), canOpen);
    assert.equal(vm.runInContext(`renderSettings().includes('Google Drive (Project Files)')`, context), canConfigure);
    assert.equal(vm.runInContext(`settingsPage = 'project-files-drive'; renderSettings().includes('data-project-files-config')`, context), canConfigure);
    assert.equal(vm.runInContext(`renderSettings().includes('data-settings-page="site-photo-categories"')`, context), canConfigure);
  }
});

test('web sign-in opens an empty workspace and saves changes without Google requests', async () => {
  const { context, handlers, remote } = harness();
  const submit = handlers.submit.find((entry) => entry.capture).handler;
  const button = { disabled: false };
  submit({
    target: { id: 'webSignInForm', values: { email: 'admin@example.test', password: 'password' }, querySelector: () => button },
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady', context));
  assert.equal(remote.revision, 1);
  assert.equal(remote.data.quotes.length, 0);
  assert.equal(remote.data.settings.items.length, 0);
  assert.equal(remote.data.nextSequence, 1);
  assert.ok(remote.data.settings.packages.every((entry) => entry.finishOptions.length === 0));
  await vm.runInContext(`
    state.settings.companyName = 'New studio';
    state.settings.updatedAt = new Date().toISOString();
    persistDriveHistory();
  `, context);
  assert.equal(remote.revision, 2);
  assert.equal(remote.data.settings.companyName, 'New studio');
  assert.ok(remote.calls.every((url) => url.startsWith('https://project.example/')));
});

test('web sign-in expands the sidebar on desktop but keeps it closed on mobile', async () => {
  for (const [mobile, collapsed] of [[false, false], [true, true]]) {
    const { context, handlers, remote } = harness();
    remote.data = JSON.parse(vm.runInContext('JSON.stringify(makeDefaultState())', context));
    remote.revision = 1;
    context.matchMedia = () => ({ matches: mobile });
    handlers.submit.find((entry) => entry.capture).handler({
      target: { id: 'webSignInForm', values: { email: 'admin@example.test', password: 'password' }, querySelector: () => ({ disabled: false }) },
      preventDefault() {}
    });
    await waitFor(() => vm.runInContext('driveHistoryReady', context));
    assert.equal(vm.runInContext('sidebarCollapsed', context), collapsed);
  }
});

test('demo login seeds and reloads a persistent sample workspace without affecting real workspace', async () => {
  const demo = harness(storage(), true, 'https://project.example', 'demo');
  const real = harness();
  const signIn = ({ handlers }) => handlers.submit.find((entry) => entry.capture).handler({
    target: { id: 'webSignInForm', values: { email: 'admin@example.test', password: 'password' }, querySelector: () => ({ disabled: false }) },
    preventDefault() {}
  });
  signIn(demo);
  signIn(real);
  await waitFor(() => vm.runInContext('driveHistoryReady', demo.context) && vm.runInContext('driveHistoryReady', real.context));
  assert.equal(demo.remote.data.settings.items.length, 16);
  assert.equal(real.remote.data.settings.items.length, 0);
  assert.ok(demo.remote.calls.some((url) => url.endsWith('/quote_studio_reset_demo')));
  assert.ok(!real.remote.calls.some((url) => url.endsWith('/quote_studio_reset_demo')));
  assert.equal(demo.context.quoteStudioCloudDemo, true);
  assert.equal(real.context.quoteStudioCloudDemo, false);
  await vm.runInContext('persistDriveHistory()', demo.context);
  const initialIds = demo.remote.data.quotes.map((quote) => quote.id).sort();
  vm.runInContext('driveHistoryReady = false', demo.context);
  await vm.runInContext('window.startQuoteStudioWeb()', demo.context);
  assert.equal(vm.runInContext('driveHistoryReady', demo.context), true, vm.runInContext('driveConnectionError', demo.context));
  assert.deepEqual(demo.remote.data.quotes.map((quote) => quote.id).sort(), initialIds);
  assert.equal(vm.runInContext('state.settings.items.length', demo.context), 16);
  vm.runInContext("state.settings.companyName = 'Edited demo studio'; state.settings.updatedAt = new Date(Date.now() + 1000).toISOString()", demo.context);
  await vm.runInContext('persistDriveHistory()', demo.context);
  assert.equal(demo.remote.data.settings.companyName, 'Edited demo studio');
  demo.context.oldDemoState = structuredClone(demo.remote.data);
  vm.runInContext("state.settings.quotationTemplate.style = 'modern'; state.settings.quotationTemplate.updatedAt = '2026-01-01'", demo.context);
  demo.remote.data.settings.quotationTemplate.style = 'minimal';
  demo.remote.data.settings.quotationTemplate.updatedAt = '2026-01-01';
  demo.context.conflictingDemo = structuredClone(demo.remote.data);
  assert.throws(() => vm.runInContext('mergeDriveData(state, hydrateState(conflictingDemo))', demo.context), /conflicting changes/);
  demo.context.confirm = () => true;
  await vm.runInContext('replaceWithSampleData()', demo.context);
  assert.equal(demo.remote.data.settings.items.length, 16);
  assert.notEqual(demo.remote.data.settings.companyName, 'Edited demo studio');
  assert.ok(demo.remote.data.workspaceResetId);
  demo.context.newDemoState = structuredClone(demo.remote.data);
  assert.throws(() => vm.runInContext('mergeDriveData(hydrateState(oldDemoState), hydrateState(newDemoState))', demo.context), /workspace was reset/);
  assert.equal(real.remote.data.settings.items.length, 0);
});

test('cloud conflict errors preserve both custom templates and never rewrite user names', async () => {
  const {context,handlers,remote} = harness();
  handlers.submit.find((entry) => entry.capture).handler({
    target:{id:'webSignInForm',values:{email:'admin@example.test',password:'password'},querySelector:()=>({disabled:false})},
    preventDefault(){}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady',context));
  vm.runInContext("state.settings.quotationTemplate.style = 'modern'; state.settings.quotationTemplate.updatedAt = '2026-01-01'",context);
  remote.data.settings.quotationTemplate.style = 'minimal';
  remote.data.settings.quotationTemplate.updatedAt = '2026-01-01';
  const revision = remote.revision;
  await vm.runInContext('syncDrive()',context);
  assert.equal(remote.revision,revision);
  assert.equal(remote.data.settings.quotationTemplate.style,'minimal');
  assert.equal(vm.runInContext('state.settings.quotationTemplate.style',context),'modern');
  const screen = vm.runInContext('renderCloudAccess()',context);
  assert.match(screen,/cloud workspace could not load or save history/);
  assert.match(screen,/No local history was cleared/);
  assert.doesNotMatch(screen,/Google Drive|\bDrive\b/);
  const message = 'Customer Google Drive Designs at Driveway Studio saved.';
  context.testMessage = message;
  vm.runInContext('showToast(testMessage)',context);
  assert.equal(vm.runInContext('toast.textContent',context),message);
});

test('a concurrent demo initialization opens the existing sample workspace instead of replacing it', async () => {
  const demo = harness(storage(), true, 'https://project.example', 'demo');
  demo.remote.seedOnReset = JSON.parse(vm.runInContext(`JSON.stringify((() => {
    const data = makeDemoData();
    data.settings.companyName = 'Other demo administrator';
    data.settings.updatedAt = '9999-12-31T23:59:59.999Z';
    return data;
  })())`, demo.context));
  demo.handlers.submit.find((entry) => entry.capture).handler({
    target: { id: 'webSignInForm', values: { email: 'admin@example.test', password: 'password' }, querySelector: () => ({ disabled: false }) },
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady || driveConnectionError', demo.context));
  assert.equal(vm.runInContext('driveHistoryReady', demo.context), true);
  assert.equal(demo.remote.data.settings.companyName, 'Other demo administrator');
  assert.equal(demo.remote.calls.filter((url) => url.endsWith('/quote_studio_reset_demo')).length, 1);
});

test('cloud Admin sees Delete customer directly in the list but a customer editor does not',async () => {
  for (const role of ['admin','customer-editor']) {
    const {context,handlers,remote} = harness(storage(),role);
    remote.modules = {customers:'edit'};
    remote.data = JSON.parse(vm.runInContext('JSON.stringify(makeDefaultState())',context));
    remote.data.customers = [{id:'list-customer',name:'Fictional customer',phone:'1234567890',address:'Sample area'}];
    remote.revision = 1;
    handlers.submit.find((entry)=>entry.capture).handler({
      target:{id:'webSignInForm',values:{username:'test.user',password:'password'},querySelector:()=>({disabled:false})},preventDefault(){}
    });
    await waitFor(()=>vm.runInContext('driveHistoryReady',context));
    vm.runInContext("currentCustomerId = ''",context);
    const markup = vm.runInContext('renderCustomers()',context);
    assert.match(markup,/data-action="open-customer" data-customer-id="list-customer"/);
    const deletion = /data-action="delete-customer" data-customer-id="list-customer"/;
    if (role === 'admin') assert.match(markup,deletion);
    else {
      assert.doesNotMatch(markup,deletion);
      await vm.runInContext("removeCustomer('list-customer')",context);
      assert.equal(vm.runInContext('state.customers.length',context),1);
    }
  }
});

test('stock register saves opening stock and movements and rejects stale or excessive issues', async () => {
  const {context,handlers,remote} = harness();
  handlers.submit.find((entry) => entry.capture).handler({
    target:{id:'webSignInForm',values:{email:'admin@example.test',password:'password'},querySelector:()=>({disabled:false})},
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady', context));
  vm.runInContext("showView('inventory', {syncDrive:false}); window.inventoryNotices=[]; showToast=(text,error)=>inventoryNotices.push({text,error})", context);
  context.testForm = {dataset:{inventoryForm:'item'},reportValidity:()=>true,
    values:{name:'18 mm plywood',category:'Plywood',unit:'sheets',price:'2400',quantity:'2.5',date:'2026-01-01'}};
  await vm.runInContext('saveInventoryForm(testForm)', context);
  assert.equal(remote.data.inventory.items.length, 1);
  assert.equal(remote.data.inventory.movements[0].quantity, 2500);
  assert.equal(remote.data.inventory.prices[0].amount, 240000);
  const itemId = remote.data.inventory.items[0].id;
  context.testForm = {dataset:{inventoryForm:'price'},reportValidity:()=>true,values:{itemId,price:'2450.50',date:'2026-01-02'}};
  await vm.runInContext('saveInventoryForm(testForm)', context);
  assert.deepEqual(remote.data.inventory.prices.map((entry) => entry.amount), [240000, 245050]);
  const libraryHtml = vm.runInContext("addingStockItem = true; renderInventory('library')", context);
  assert.match(libraryHtml, /Price history[\s\S]*2,450\.50/);
  assert.match(libraryHtml, /<form class="catalog-item-row stock-item-row stock-item-new" data-inventory-form="item"[\s\S]*<form class="catalog-item-row stock-item-row" data-inventory-form="price"/);
  assert.match(libraryHtml, /aria-label="18 mm plywood price per unit"[^>]*readonly[\s\S]*data-action="edit-stock-item"/);
  assert.doesNotMatch(libraryHtml, /data-inventory-form="movement"|Movement history/);
  assert.match(vm.runInContext(`addingStockItem = false; editingStockItemId = '${itemId}'; renderInventory('library')`, context),
    /stock-item-row is-editing[\s\S]*aria-label="18 mm plywood price per unit"[^>]*required[\s\S]*type="submit">Save[\s\S]*Price effective from<\/span>\s*<input class="form-control" type="date" name="date" value="\d{4}-\d{2}-\d{2}" max="\d{4}-\d{2}-\d{2}" required[\s\S]*Current price applies from 2026-01-02/);
  assert.doesNotMatch(vm.runInContext(`editingStockItemId = ''; renderInventory('library')`, context), /Price effective from/);
  vm.runInContext(`editingStockItemId = '${itemId}'`, context);
  context.testForm = {dataset:{inventoryForm:'price'},reportValidity:()=>true,values:{itemId,price:'2450.50',date:'2026-01-02'}};
  await vm.runInContext('saveInventoryForm(testForm)', context);
  assert.equal(remote.data.inventory.prices.length, 2);
  assert.equal(vm.runInContext('editingStockItemId', context), '');
  assert.doesNotMatch(vm.runInContext('renderInventory()', context), /data-inventory-form="(item|price)"|Price history|data-action="export-inventory-csv"/);
  context.testForm = {dataset:{inventoryForm:'movement'},reportValidity:()=>true,
    values:{itemId,type:'issue',quantity:'1.25',date:'2026-01-02',project:'',notes:'Issued'}};
  await vm.runInContext('saveInventoryForm(testForm)', context);
  assert.match(vm.runInContext('inventoryNotices.at(-1).text', context), /Choose the project/);
  vm.runInContext(`state.projects = [{id:'p1',name:'Site A',status:'in_progress'},{id:'p2',name:'Old site',status:'completed'}]`, context);
  const registerHtml = vm.runInContext('renderInventory()', context);
  assert.match(registerHtml, /<select class="form-control" name="project" required>[\s\S]*<option value="Site A">Site A<\/option>\s*<\/select>/);
  assert.doesNotMatch(registerHtml, /<option value="Old site">/);
  context.testForm.values.project = 'Old site';
  await vm.runInContext('saveInventoryForm(testForm)', context);
  assert.match(vm.runInContext('inventoryNotices.at(-1).text', context), /ongoing project/);
  assert.equal(remote.data.inventory.movements.length, 1);
  vm.runInContext("stockMovementProjects = () => ['Site A']", context);
  context.testForm.values.project = 'Site A';
  await vm.runInContext('saveInventoryForm(testForm)', context);
  assert.equal(remote.data.inventory.movements.length, 2);
  assert.equal(vm.runInContext('inventoryBalances(state.inventory).get(state.inventory.items[0].id)', context), 1250);
  assert.match(vm.runInContext('renderInventory()', context), /Site A/);
  context.testForm.values.quantity = '2';
  await vm.runInContext('saveInventoryForm(testForm)', context);
  assert.equal(remote.data.inventory.movements.length, 2);
  assert.match(vm.runInContext('inventoryNotices.at(-1).text', context), /cannot become negative/);
  remote.data.inventory.movements.push({id:'remote-return',itemId,type:'return',quantity:500,date:'2026-01-02',
    createdAt:'2026-01-02T23:00:00.000Z',project:'Site B',notes:'',actor:'Other'});
  remote.revision += 1;
  context.testForm.values.quantity = '1';
  await vm.runInContext('saveInventoryForm(testForm)', context);
  assert.equal(remote.data.inventory.movements.length, 3);
  assert.match(vm.runInContext('inventoryNotices.at(-1).text', context), /changed elsewhere/);

  const reopened = harness(storage(), true, 'https://project.example', 'real', remote);
  reopened.handlers.submit.find((entry) => entry.capture).handler({
    target:{id:'webSignInForm',values:{email:'admin@example.test',password:'password'},querySelector:()=>({disabled:false})},
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady', reopened.context));
  assert.equal(vm.runInContext('inventoryBalances(state.inventory).get(state.inventory.items[0].id)', reopened.context), 1750);
});

test('stock register-only roles can open the register and only editors can change it', async () => {
  for (const access of ['view','edit']) {
    const {context,handlers,remote} = harness(storage(), 'designer');
    remote.data = JSON.parse(vm.runInContext('JSON.stringify(makeDefaultState())', context));
    remote.modules = {inventory:access};
    remote.revision = 1;
    remote.projectRead = ({version,workspaceResetId,inventory,settings}) => ({
      version,workspaceResetId,inventory,settings:{companyName:settings.companyName,currency:settings.currency}
    });
    handlers.submit.find((entry) => entry.capture).handler({
      target:{id:'webSignInForm',values:{email:'stock@example.test',password:'password'},querySelector:()=>({disabled:false})},
      preventDefault() {}
    });
    await waitFor(() => vm.runInContext('driveHistoryReady', context));
    assert.equal(vm.runInContext('currentView', context), 'inventory');
    assert.equal(vm.runInContext("renderInventory('library').includes('data-action=\"add-stock-item\"')", context), access === 'edit');
    assert.equal(vm.runInContext("permissionForView('stock-library')", context), 'view.inventory');
    context.testForm = {dataset:{inventoryForm:'item'},reportValidity:()=>true,
      values:{name:'Hinges',category:'Hardware',unit:'pieces',quantity:'4',date:'2026-01-01'}};
    await vm.runInContext('saveInventoryForm(testForm)', context);
    assert.equal(remote.data.inventory.items.length, access === 'edit' ? 1 : 0);
    if (access === 'edit') assert.deepEqual(Object.keys(remote.lastWrite), ['inventory']);
  }
});

test('bookkeeping setup and entries persist through the web workspace and reload', async () => {
  const { context, handlers, remote } = harness();
  const submit = handlers.submit.find((entry) => entry.capture).handler;
  submit({
    target: { id: 'webSignInForm', values: { email: 'admin@example.test', password: 'password' }, querySelector: () => ({ disabled: false }) },
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady', context));
  vm.runInContext(`
    submitBookkeeping({dataset:{bookkeepingForm:'setup'},reportValidity:()=>true,values:{
      openingDate:'2025-01-01',bank1Name:'Bank A',bank1Balance:'100.25',
      bank2Name:'Bank B',bank2Balance:'0',cashName:'Cash',cashBalance:'0'}});
    state.settings.expenseSubheads=[{id:'general',name:'General expenses',active:true,general:true,updatedAt:'2025-01-02T00:00:00.000Z'}];
    state.settings.expenseCategories=state.settings.expenseCategories.map((entry)=>entry.id==='salary'?{...entry,expenseSubheadId:'general',updatedAt:'2025-01-02T00:00:00.000Z'}:entry);
    submitBookkeeping({dataset:{bookkeepingForm:'entry'},reportValidity:()=>true,values:{entryKind:'expense',ledgerAccountId:'salary',
      date:'2025-01-10',accountId:'bank1',amount:'20.50',party:'Employee',description:'Salary'}});
  `, context);
  await vm.runInContext('persistDriveHistory()', context);
  assert.equal(remote.data.bookkeeping.accounts[0].openingCents, 10025);
  assert.equal(remote.data.bookkeeping.entries[0].amountCents, 2050);
  const result = vm.runInContext(`(() => {
    const restored = hydrateState(${JSON.stringify(remote.data)});
    const data = bookkeepingData(restored, {preset:'all',start:'',end:''}, '2025-01-31');
    return data.balances.get('bank1');
  })()`, context);
  assert.equal(result, 7975);
});

test('cloud ledger deletion persists migrated entries and reconnects stale sessions safely', async (t) => {
  const {PGlite} = require('@electric-sql/pglite');
  const db = new PGlite();
  t.after(() => db.close());
  await db.query('select 1');
  const {context,handlers,remote} = harness();
  remote.transformData = async (data) => (await db.query('select $1::jsonb as data',[JSON.stringify(data)])).rows[0].data;
  context.confirm = () => true;
  handlers.submit.find((entry) => entry.capture).handler({
    target:{id:'webSignInForm',values:{email:'admin@example.test',password:'password'},querySelector:()=>({disabled:false})},
    preventDefault(){}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady',context));
  vm.runInContext(`
    submitBookkeeping({dataset:{bookkeepingForm:'setup'},reportValidity:()=>true,values:{
      openingDate:'2025-01-01',bank1Name:'Bank A',bank1Balance:'100',
      bank2Name:'Bank B',bank2Balance:'0',cashName:'Cash',cashBalance:'0'}});
    state.settings.expenseCategories.push({id:'rent',name:'Rent',type:'expense',active:true,updatedAt:''});
    submitBookkeeping({dataset:{bookkeepingForm:'entry'},reportValidity:()=>true,values:{
      entryKind:'expense',ledgerAccountId:'rent',date:'2025-01-10',accountId:'bank1',amount:'20'}});
  `,context);
  await vm.runInContext('persistDriveHistory()',context);
  const stale = structuredClone(remote.data);
  const deleted = await vm.runInContext(`deleteExpenseCategory({reportValidity:()=>true,
    values:{id:'rent',replacementId:'general-expense'}})`,context);
  assert.equal(deleted,true,vm.runInContext('toast.textContent',context));
  assert.deepEqual(remote.data.settings.deletedLedgerAccountIds,['rent']);
  assert.equal(remote.data.bookkeeping.entries[0].ledgerAccountId,'general-expense');
  assert.equal(remote.data.bookkeeping.entries[0].amountCents,2000);
  assert.match(remote.data.bookkeepingResetId,/^book-reset-/);
  context.stale=stale;
  assert.throws(()=>vm.runInContext('mergeDriveData(hydrateState(stale),state)',context),/Bookkeeping was reset/);
  const reopened = harness(storage(),true,'https://project.example','real',remote);
  reopened.handlers.submit.find((entry) => entry.capture).handler({
    target:{id:'webSignInForm',values:{email:'admin@example.test',password:'password'},querySelector:()=>({disabled:false})},
    preventDefault(){}
  });
  await waitFor(()=>vm.runInContext('driveHistoryReady',reopened.context));
  assert.equal(vm.runInContext("state.settings.expenseCategories.some((entry)=>entry.id==='rent')",reopened.context),false);
  assert.equal(vm.runInContext('state.bookkeeping.entries[0].ledgerAccountName',reopened.context),'General expense');
});

test('opening balances persist through the cloud bridge for both accounting views', async () => {
  const {context,handlers,remote} = harness();
  context.confirm = () => true;
  handlers.submit.find((entry) => entry.capture).handler({
    target:{id:'webSignInForm',values:{email:'admin@example.test',password:'password'},querySelector:()=>({disabled:false})},
    preventDefault(){}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady',context));
  vm.runInContext(`submitBookkeeping({dataset:{bookkeepingForm:'setup'},reportValidity:()=>true,values:{
    openingDate:'2025-01-01',bank1Name:'Bank',bank1Balance:'100',bank2Name:'Bank 2',bank2Balance:'0',cashName:'Cash',cashBalance:'0'}})`,context);
  await vm.runInContext('persistDriveHistory()',context);
  assert.equal(await vm.runInContext(`saveBookkeepingOpeningItem({dataset:{openingItemForm:'opening-stock'},
    reportValidity:()=>true,values:{amount:'12.50'}})`,context),true);
  assert.equal(await vm.runInContext(`saveBookkeepingOpeningItem({dataset:{openingItemForm:'opening-liability'},
    reportValidity:()=>true,values:{amount:'5',ledgerAccountId:'loans'}})`,context),true);
  assert.equal(remote.data.bookkeeping.entries.find((entry)=>entry.type==='opening-stock').amountCents,1250);
  assert.equal(remote.data.bookkeeping.entries.find((entry)=>entry.type==='opening-liability').amountCents,500);
  await vm.runInContext('activateLedger()',context);
  assert.equal(await vm.runInContext(`saveLedgerOpening({reportValidity:()=>true,values:{
    date:'2025-01-01',currency:'INR',bank:'10',cash:'5',stock:'20',stockAccount:'other-asset',
    asset:'0',assetAccount:'',liability:'0',liabilityAccount:''}})`,context),true);
  assert.equal(remote.data.ledgerJournals.length,1);
  assert.equal(remote.data.ledgerJournals[0].lines.find((entry)=>entry.accountId==='cash').amountCents,1500);
  assert.match(vm.runInContext('toast.textContent',context),/saved and verified/);
});

test('Admin bank configuration is verified in cloud and preserves existing transactions', async () => {
  const {context,handlers,remote} = harness();
  context.confirm = () => true;
  handlers.submit.find((entry) => entry.capture).handler({
    target:{id:'webSignInForm',values:{email:'admin@example.test',password:'password'},querySelector:()=>({disabled:false})},
    preventDefault(){}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady',context));
  vm.runInContext(`
    submitBookkeeping({dataset:{bookkeepingForm:'setup'},reportValidity:()=>true,values:{
      openingDate:'2025-01-01',bank1Name:'Bank A',bank1Balance:'100',
      bank2Name:'Bank B',bank2Balance:'0',cashName:'Cash',cashBalance:'0'}});
    submitBookkeeping({dataset:{bookkeepingForm:'owner-in'},reportValidity:()=>true,values:{
      date:'2025-01-10',accountId:'bank1',amount:'20',party:'Owner'}});
  `,context);
  await vm.runInContext('persistDriveHistory()',context);
  const entries = structuredClone(remote.data.bookkeeping.entries);
  await vm.runInContext(`saveBankConfiguration({reportValidity:()=>true,values:{
    accountId:'',name:'Later Bank',openingBalance:'50.25',openingDate:'2025-02-01'}})`,context);
  assert.equal(remote.data.bookkeeping.accounts.length,4);
  assert.equal(remote.data.bookkeeping.accounts[3].openingDate,'2025-02-01');
  assert.equal(remote.data.bookkeeping.accounts[3].openingCents,5025);
  assert.deepEqual(remote.data.bookkeeping.entries,entries);
  assert.equal(remote.data.activityLog[0].entityType,'bookkeeping-account');
  await vm.runInContext(`saveBankConfiguration({reportValidity:()=>true,values:{
    accountId:'bank1',name:'Renamed Bank',openingBalance:'120'}})`,context);
  assert.equal(remote.data.bookkeeping.accounts[0].name,'Renamed Bank');
  assert.equal(remote.data.bookkeeping.accounts[0].openingCents,12000);
  assert.deepEqual(remote.data.bookkeeping.entries,entries);
  assert.equal(vm.runInContext("bookkeepingData(state,{preset:'all',start:'',end:''},'2025-01-31').balances.get('bank1')",context),14000);
  assert.equal(vm.runInContext("bookkeepingData(state,{preset:'all',start:'',end:''},'2025-01-31').balances.get(state.bookkeeping.accounts[3].id)",context),0);
  assert.match(remote.data.activityLog[0].label,/Bank A.*Renamed Bank/);
  const revision = remote.revision;
  await vm.runInContext(`saveBankConfiguration({reportValidity:()=>true,values:{
    accountId:'',name:'Renamed Bank',openingBalance:'0',openingDate:'2025-02-01'}})`,context);
  assert.equal(remote.revision,revision);
  assert.match(vm.runInContext('toast.textContent',context),/already exists/);
  remote.data.bookkeeping.accounts[0].name = 'Changed elsewhere';
  remote.revision += 1;
  await vm.runInContext(`saveBankConfiguration({reportValidity:()=>true,values:{
    accountId:'bank1',name:'Stale rename',openingBalance:'130'}})`,context);
  assert.equal(remote.revision,revision + 1);
  assert.equal(remote.data.bookkeeping.accounts[0].name,'Changed elsewhere');
  assert.match(vm.runInContext('toast.textContent',context),/changed elsewhere/i);
  assert.equal(vm.runInContext('driveHistoryReady',context),false);
});

test('bank balance adjustments persist through the cloud bridge with verified income and expense entries', async () => {
  const {context,handlers,remote} = harness();
  context.confirm = () => true;
  handlers.submit.find((entry) => entry.capture).handler({
    target:{id:'webSignInForm',values:{email:'admin@example.test',password:'password'},querySelector:()=>({disabled:false})},
    preventDefault(){}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady',context));
  vm.runInContext(`submitBookkeeping({dataset:{bookkeepingForm:'setup'},reportValidity:()=>true,values:{
    openingDate:'2025-01-01',bank1Name:'Bank A',bank1Balance:'100',
    bank2Name:'Bank B',bank2Balance:'0',cashName:'Cash',cashBalance:'0'}})`,context);
  await vm.runInContext('persistDriveHistory()',context);
  const openings = structuredClone(remote.data.bookkeeping.accounts);
  const revision = remote.revision;
  for (const [actual,type,cents] of [['100.05','income',5],['99.95','expense',10]]) {
    context.actual = actual;
    assert.equal(await vm.runInContext(`submitBookkeeping({
      dataset:{bookkeepingForm:'balance-adjustment'},reportValidity:()=>true,querySelector:()=>({disabled:false}),
      values:{accountId:'bank1',date:'2025-01-10',actualBalance:actual,reason:'Bank statement reconciliation'}})`,context),true);
    const posted = remote.data.bookkeeping.entries.find((entry) => entry.type === type);
    assert.equal(posted.amountCents,cents);
    assert.equal(posted.ledgerAccountName,`Bank/cash adjustment ${type}`);
    assert.match(posted.sourceId,/^balance-adjustment-/);
    assert.equal(vm.runInContext("bookkeepingData(state,{preset:'all',start:'',end:''},'2025-01-10').balances.get('bank1')",context),
      Math.round(Number(actual)*100));
    assert.match(vm.runInContext('toast.textContent',context),/saved and verified/);
  }
  assert.equal(remote.revision,revision+2);
  assert.deepEqual(remote.data.bookkeeping.accounts,openings);
  assert.equal(remote.data.bookkeeping.entries.length,2);
});

test('bookkeeping reset preserves invoices and rejects stale bookkeeping after verification', async () => {
  const { context, handlers, remote } = harness();
  context.confirm = () => true;
  const submit = handlers.submit.find((entry) => entry.capture).handler;
  submit({
    target: { id: 'webSignInForm', values: { email: 'admin@example.test', password: 'password' }, querySelector: () => ({ disabled: false }) },
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady', context));
  vm.runInContext(`
    state = makeSampleHistory(state);
    state.invoices = [state.invoices[0]];
    state.bookkeeping = normalizeBookkeeping({version:1,openingDate:'2025-01-01',currency:'INR',accounts:[
      {id:'bank1',name:'Bank 1',openingCents:10000},{id:'bank2',name:'Bank 2',openingCents:0},{id:'cash',name:'Cash',openingCents:0}],entries:[]});
  `, context);
  await vm.runInContext('persistDriveHistory()', context);
  const old = structuredClone(remote.data);
  await vm.runInContext('resetBookkeeping()', context);
  assert.equal(remote.data.bookkeeping, null);
  assert.ok(remote.data.bookkeepingResetId);
  assert.deepEqual(remote.data.invoices, old.invoices);
  context.staleWorkspace = old;
  assert.throws(() => vm.runInContext('mergeDriveData(hydrateState(staleWorkspace), state)', context), /Bookkeeping was reset/);
});

test('clean reconnect loads the latest bookkeeping reset instead of merging a stale session', async () => {
  const {context,handlers,remote} = harness();
  handlers.submit.find((entry) => entry.capture).handler({
    target:{id:'webSignInForm',values:{email:'admin@example.test',password:'password'},querySelector:()=>({disabled:false})},
    preventDefault(){}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady',context));
  vm.runInContext(`state.bookkeeping = normalizeBookkeeping({
    version:1,openingDate:'2025-01-01',currency:'INR',
    accounts:[{id:'bank1',name:'Bank 1',openingCents:10000},{id:'bank2',name:'Bank 2',openingCents:0},{id:'cash',name:'Cash',openingCents:0}],
    entries:[]});`,context);
  await vm.runInContext('persistDriveHistory()',context);
  const oldState = structuredClone(remote.data);
  remote.data.bookkeeping = null;
  remote.data.bookkeepingResetId = 'another-session-reset';
  await vm.runInContext('syncDrive()',context);
  assert.match(vm.runInContext('driveConnectionError',context),/Bookkeeping was reset/);
  remote.revision++;
  const button = {disabled:false};
  handlers.submit.find((entry) => entry.capture).handler({
    target:{id:'webSignInForm',values:{email:'admin@example.test',password:'password'},querySelector:()=>button},
    preventDefault(){}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady',context));
  assert.equal(vm.runInContext('state.bookkeeping',context),null);
  assert.equal(vm.runInContext('state.bookkeepingResetId',context),'another-session-reset');
  assert.equal(vm.runInContext('driveConnectionError',context),'');
  assert.equal(remote.data.bookkeeping,null);
  assert.deepEqual(remote.data.invoices,oldState.invoices);
  assert.deepEqual(remote.data.settings,oldState.settings);
});

test('reconnect after a bookkeeping reset preserves pending recovery and cannot restore old expenses', async () => {
  const {context,handlers,remote,sessionStorage} = harness();
  handlers.submit.find((entry) => entry.capture).handler({
    target:{id:'webSignInForm',values:{email:'admin@example.test',password:'password'},querySelector:()=>({disabled:false})},
    preventDefault(){}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady',context));
  vm.runInContext(`state.bookkeeping = normalizeBookkeeping({
    version:1,openingDate:'2025-01-01',currency:'INR',
    accounts:[{id:'bank1',name:'Bank 1',openingCents:10000},{id:'bank2',name:'Bank 2',openingCents:0},{id:'cash',name:'Cash',openingCents:0}],
    entries:[bookkeepingEntry('salary',{date:'2025-01-10',accountId:'bank1',party:'Sample Employee',amountCents:2000})]});
    scheduleDriveSave();`,context);
  remote.data.bookkeeping = null;
  remote.data.bookkeepingResetId = 'another-session-reset';
  remote.revision++;
  const revision = remote.revision;
  const recoveryKey = vm.runInContext("'la-casa-web-recovery-v1' + WEB_STORAGE_SUFFIX",context);
  const recovery = sessionStorage.getItem(recoveryKey);
  vm.runInContext('driveHistoryReady = false',context);
  await vm.runInContext('window.startQuoteStudioWeb()',context);
  assert.equal(vm.runInContext('driveHistoryReady',context),false);
  assert.match(vm.runInContext('driveConnectionError',context),/Unsaved local changes need review/);
  assert.equal(sessionStorage.getItem(recoveryKey),recovery);
  assert.equal(vm.runInContext('state.bookkeeping.entries[0].amountCents',context),2000);
  assert.match(vm.runInContext('renderCloudAccess()',context),/data-web-recovery/);
  assert.equal(remote.revision,revision);
  assert.equal(remote.data.bookkeeping,null);
  context.confirm = () => true;
  handlers.click.find((entry) => entry.capture).handler({
    target:{closest:(selector)=>selector === '[data-web-discard]'},preventDefault(){}
  });
  assert.equal(sessionStorage.getItem(recoveryKey),null);
  await vm.runInContext('window.startQuoteStudioWeb()',context);
  assert.equal(vm.runInContext('driveHistoryReady',context),true);
  assert.equal(vm.runInContext('state.bookkeeping',context),null);
  assert.equal(vm.runInContext('state.bookkeepingResetId',context),'another-session-reset');
  assert.notEqual(sessionStorage.getItem(recoveryKey),recovery);
  assert.equal(JSON.parse(recovery).state.bookkeeping.entries[0].amountCents,2000);
  assert.equal(remote.data.bookkeeping,null);
});

test('cancelled or stale bookkeeping resets do not overwrite the workspace', async () => {
  const { context, handlers, remote } = harness();
  const submit = handlers.submit.find((entry) => entry.capture).handler;
  submit({
    target: { id: 'webSignInForm', values: { email: 'admin@example.test', password: 'password' }, querySelector: () => ({ disabled: false }) },
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady', context));
  vm.runInContext(`state.bookkeeping = normalizeBookkeeping({version:1,openingDate:'2025-01-01',currency:'INR',accounts:[
    {id:'bank1',name:'Bank 1',openingCents:10000},{id:'bank2',name:'Bank 2',openingCents:0},{id:'cash',name:'Cash',openingCents:0}],entries:[]})`, context);
  await vm.runInContext('persistDriveHistory()', context);
  const before = structuredClone(remote.data);
  context.confirm = () => false;
  await vm.runInContext('resetBookkeeping()', context);
  assert.deepEqual(remote.data, before);
  context.confirm = () => true;
  remote.revision += 1;
  await vm.runInContext('resetBookkeeping()', context);
  assert.deepEqual(remote.data, before);
  assert.equal(vm.runInContext('driveHistoryReady', context), false);
});

test('a concurrent web update cannot be overwritten by an older snapshot', async () => {
  const { context, handlers, remote } = harness();
  const submit = handlers.submit.find((entry) => entry.capture).handler;
  submit({
    target: { id: 'webSignInForm', values: { email: 'admin@example.test', password: 'password' }, querySelector: () => ({ disabled: false }) },
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady', context));
  await vm.runInContext(`
    var file;
    (async () => {
      file = await findDriveFile('token', 'web-workspace', 'quote-studio-backup.json');
      await loadDriveBackup('token', file);
    })();
  `, context);
  remote.revision += 1;
  remote.data.settings.companyName = 'Other edit';
  await assert.rejects(vm.runInContext(`
    uploadDriveFile('token', 'web-workspace', 'quote-studio-backup.json',
      JSON.stringify(state), 'application/json', file.id)
  `, context), /changed elsewhere/);
  assert.equal(remote.data.settings.companyName, 'Other edit');
});

test('cloud saves read the workspace once and skip redundant unchanged uploads', async () => {
  const {context, handlers, remote, sessionStorage} = harness();
  handlers.submit.find((entry) => entry.capture).handler({
    target:{id:'webSignInForm',values:{email:'admin@example.test',password:'password'},querySelector:()=>({disabled:false})},
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady',context));
  remote.calls.length = 0;
  vm.runInContext("state.settings.companyName='Saved studio'; state.settings.updatedAt='2026-12-27T12:00:00.000Z'; scheduleDriveSave()",context);
  const recoveryKey = vm.runInContext("'la-casa-web-recovery-v1'+WEB_STORAGE_SUFFIX",context);
  assert.ok(sessionStorage.getItem(recoveryKey));
  await vm.runInContext('persistDriveHistory()',context);
  assert.equal(remote.calls.filter((url) => url.endsWith('/quote_studio_read_workspace')).length,1);
  assert.equal(remote.calls.filter((url) => url.endsWith('/quote_studio_save_workspace')).length,1);
  assert.equal(remote.data.settings.companyName,'Saved studio');
  assert.equal(sessionStorage.getItem(recoveryKey),null);
  const revision = remote.revision;
  remote.calls.length = 0;
  await vm.runInContext('persistDriveHistory()',context);
  assert.equal(remote.calls.filter((url) => url.endsWith('/quote_studio_read_workspace')).length,1);
  assert.equal(remote.calls.filter((url) => url.endsWith('/quote_studio_read_workspace?select=revision')).length,1);
  assert.equal(remote.calls.filter((url) => url.endsWith('/quote_studio_save_workspace')).length,0);
  assert.equal(remote.revision,revision);
});

test('reusing a workspace read does not bypass revision checks or reuse the snapshot twice', async () => {
  const {context, handlers, remote} = harness();
  handlers.submit.find((entry) => entry.capture).handler({
    target:{id:'webSignInForm',values:{email:'admin@example.test',password:'password'},querySelector:()=>({disabled:false})},
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady',context));
  await vm.runInContext("var cachedFile; findDriveFile('token','web-workspace','quote-studio-backup.json').then(file=>{cachedFile=file;})",context);
  remote.data.settings.companyName = 'Concurrent change';
  remote.revision++;
  const cached = await vm.runInContext("loadDriveBackup('token',cachedFile)",context);
  assert.notEqual(cached.settings.companyName,'Concurrent change');
  await assert.rejects(vm.runInContext("uploadDriveFile('token','web-workspace','quote-studio-backup.json',JSON.stringify(state),'application/json',cachedFile.id)",context),/changed elsewhere/);
  assert.equal(remote.data.settings.companyName,'Concurrent change');
  await assert.rejects(vm.runInContext("loadDriveBackup('token',cachedFile)",context),/changed elsewhere/);
});

test('a later remote revision blocks stale saves and local recovery blocks automatic replay', async () => {
  const first = harness();
  const submit = first.handlers.submit.find((entry) => entry.capture).handler;
  const event = {
    target: { id: 'webSignInForm', values: { email: 'admin@example.test', password: 'password' }, querySelector: () => ({ disabled: false }) },
    preventDefault() {}
  };
  submit(event);
  await waitFor(() => vm.runInContext('driveHistoryReady', first.context));
  await vm.runInContext('persistDriveHistory()', first.context);
  first.remote.revision += 1;
  first.remote.data.settings.companyName = 'Other edit';
  vm.runInContext(`
    state.settings.companyName = 'Unsaved local edit';
    scheduleDriveSave();
  `, first.context);
  await assert.rejects(vm.runInContext('persistDriveHistory()', first.context), /changed elsewhere/);
  assert.equal(first.remote.data.settings.companyName, 'Other edit');
  vm.runInContext('driveHistoryReady = false; showView("dashboard", { syncDrive: false })', first.context);

  const otherAccount = harness(first.sessionStorage);
  otherAccount.remote.user = { id: 'other-id', email: 'other@example.test' };
  await waitFor(() => vm.runInContext('driveConnectionError', otherAccount.context).includes('another account'));
  assert.notEqual(vm.runInContext('state.settings.companyName', otherAccount.context), 'Unsaved local edit');
  assert.doesNotMatch(vm.runInContext('pageContent.innerHTML', otherAccount.context), /data-web-recovery/);

  const reopened = harness(first.sessionStorage);
  reopened.handlers.submit.find((entry) => entry.capture).handler(event);
  await waitFor(() => vm.runInContext('driveConnectionError', reopened.context).includes('Unsaved local changes'));
  assert.equal(reopened.remote.revision, 0);
  assert.equal(vm.runInContext('state.settings.companyName', reopened.context), 'Unsaved local edit');
});

test('a quotation created in the existing editor is saved to web storage', async () => {
  const { context, handlers, remote } = harness();
  handlers.submit.find((entry) => entry.capture).handler({
    target: { id: 'webSignInForm', values: { email: 'admin@example.test', password: 'password' }, querySelector: () => ({ disabled: false }) },
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady', context));
  await vm.runInContext('persistDriveHistory()', context);
  vm.runInContext('createQuote()', context);
  await vm.runInContext('persistDriveHistory()', context);
  assert.equal(remote.data.quotes.length, 1);
  assert.equal(remote.data.quotes[0].createdByEmail, 'admin@example.test');
});

test('a cloud invoice saves its project before requesting its Drive folder', async () => {
  const {context, handlers, remote} = harness();
  handlers.submit.find((entry) => entry.capture).handler({
    target:{id:'webSignInForm',values:{email:'admin@example.test',password:'password'},querySelector:()=>({disabled:false})},
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady', context));
  await vm.runInContext('persistDriveHistory()', context);
  vm.runInContext(`
    const sample = hydrateState(makeSampleHistory(makeDefaultState()));
    state.quotes = [sample.quotes[0]];
    state.invoices = [];
    state.projects = [];
    validateForPrint = () => true;
    window.confirm = () => true;
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? {value:state.quotes[0].packageId}
      : selector === '[data-invoice-location]' ? {value:'https://maps.app.goo.gl/cloud'}
      : selector === '[data-project-cost-estimate]' ? {value:'125000.50'} : null;
    createInvoiceFromQuote(state.quotes[0].id);
  `, context);
  await vm.runInContext('persistDriveHistory()', context);
  await waitFor(() => remote.folderRequests?.length === 1);
  assert.equal(remote.folderRequests[0].action, 'provision');
  assert.equal(remote.folderRequests[0].projectId, remote.data.invoices[0].portalProjectId);
  assert.equal(remote.data.projects[0].id, remote.folderRequests[0].projectId);
  assert.equal(remote.data.projects[0].internalCostEstimate, 125000.5);
  await vm.runInContext('persistDriveHistory()', context);
  assert.equal(remote.folderRequests.length, 1);
});

test('invoice exports fetch current portal links only after cloud saves', async () => {
  const {context,handlers,remote} = harness();
  context.location = {href:'https://studio.example/index.html'};
  handlers.submit.find((entry) => entry.capture).handler({
    target:{id:'webSignInForm',values:{email:'admin@example.test',password:'password'},querySelector:()=>({disabled:false})},
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady', context));
  remote.invoicePortal = {status:'active',token:'a'.repeat(64)};
  const url = await vm.runInContext("quoteStudioInvoicePortalLink({id:'i',portalProjectId:'project-1'})", context);
  assert.equal(url, `https://studio.example/portal.html#${'a'.repeat(64)}`);
  remote.invoicePortal = {status:'disabled'};
  context.confirm = () => false;
  await assert.rejects(vm.runInContext("quoteStudioInvoicePortalLink({id:'i',portalProjectId:'project-1'})", context), /canceled/);
  context.confirm = () => true;
  assert.equal(await vm.runInContext("quoteStudioInvoicePortalLink({id:'i',portalProjectId:'project-1'})", context), null);
  vm.runInContext("state.settings.companyName = 'Pending'; scheduleDriveSave()", context);
  await assert.rejects(vm.runInContext("quoteStudioInvoicePortalLink({id:'i',portalProjectId:'project-1'})", context), /Wait for the cloud save/);
});

test('a signed-in non-admin cannot initialize or read the workspace', async () => {
  const { context, handlers, remote } = harness(storage(), false);
  handlers.submit.find((entry) => entry.capture).handler({
    target: { id: 'webSignInForm', values: { email: 'user@example.test', password: 'password' }, querySelector: () => ({ disabled: false }) },
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveConnectionError', context).includes('not authorized'));
  assert.equal(remote.revision, 0);
  assert.equal(vm.runInContext('driveHistoryReady', context), false);
  assert.equal(remote.calls.some((url) => url.endsWith('/quote_studio_read_workspace')), false);
});

test('local recovery from one Supabase project is not replayed into another', async () => {
  const first = harness();
  first.handlers.submit.find((entry) => entry.capture).handler({
    target: { id: 'webSignInForm', values: { email: 'admin@example.test', password: 'password' }, querySelector: () => ({ disabled: false }) },
    preventDefault() {}
  });

  await waitFor(() => vm.runInContext('driveHistoryReady', first.context));
  vm.runInContext(`
    state.settings.companyName = 'First project';
    scheduleDriveSave();
  `, first.context);
  const second = harness(first.sessionStorage, true, 'https://other.example');
  assert.notEqual(vm.runInContext('state.settings.companyName', second.context), 'First project');
  assert.doesNotMatch(vm.runInContext('renderCloudAccess()', second.context), /Unsaved local changes need review/);
});

test('local drafts survive a reload only for their verified administrator', async () => {
  const first = harness();
  first.handlers.submit.find((entry) => entry.capture).handler({
    target: { id: 'webSignInForm', values: { email: 'admin@example.test', password: 'password' }, querySelector: () => ({ disabled: false }) },
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady', first.context));
  await vm.runInContext('persistDriveHistory()', first.context);
  vm.runInContext(`appStorage.setItem(QUOTE_DRAFTS_KEY, JSON.stringify({ draft: { note: 'Private draft' } }))`, first.context);

  const wrongAccount = harness(first.sessionStorage);
  wrongAccount.remote.user = { id: 'other-id', email: 'other@example.test' };
  await waitFor(() => vm.runInContext('driveConnectionError || driveHistoryReady', wrongAccount.context));
  assert.match(vm.runInContext('driveConnectionError', wrongAccount.context), /Local drafts belong/);
  assert.equal(vm.runInContext('Object.keys(storedQuoteEdits).length', wrongAccount.context), 0);

  const reopened = harness(first.sessionStorage);
  reopened.remote.data = structuredClone(first.remote.data);
  reopened.remote.revision = first.remote.revision;
  await waitFor(() => vm.runInContext('driveHistoryReady', reopened.context));
  assert.equal(vm.runInContext('storedQuoteEdits.draft.note', reopened.context), 'Private draft');
});

test('local recovery and drafts do not cross workspaces when an account is reassigned', async () => {
  const first = harness();
  first.handlers.submit.find((entry) => entry.capture).handler({
    target: { id: 'webSignInForm', values: { email: 'admin@example.test', password: 'password' }, querySelector: () => ({ disabled: false }) },
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady', first.context));
  await vm.runInContext('persistDriveHistory()', first.context);
  vm.runInContext("appStorage.setItem(QUOTE_DRAFTS_KEY, JSON.stringify({ draft: { note: 'Private draft' } }))", first.context);
  const movedDraft = harness(first.sessionStorage, true, 'https://project.example', 'demo');
  await waitFor(() => vm.runInContext('driveConnectionError || driveHistoryReady', movedDraft.context));
  assert.match(vm.runInContext('driveConnectionError', movedDraft.context), /another account or workspace/);
  assert.equal(movedDraft.remote.data, null);
  vm.runInContext("appStorage.removeItem(QUOTE_DRAFTS_KEY); state.settings.companyName='Private unsaved change'; scheduleDriveSave()", first.context);
  const movedRecovery = harness(first.sessionStorage, true, 'https://project.example', 'demo');
  await waitFor(() => vm.runInContext('driveConnectionError || driveHistoryReady', movedRecovery.context));
  assert.match(vm.runInContext('driveConnectionError', movedRecovery.context), /another account or workspace/);
  assert.equal(movedRecovery.remote.data, null);
});

test('a viewer opens an existing workspace without writing or gaining edit permissions', async () => {
  const { context, handlers, remote } = harness(storage(), 'viewer');
  remote.data = JSON.parse(vm.runInContext('JSON.stringify(makeDefaultState())', context));
  remote.revision = 1;
  handlers.submit.find((entry) => entry.capture).handler({
    target: { id: 'webSignInForm', values: { email: 'viewer@example.test', password: 'password' }, querySelector: () => ({ disabled: false }) },
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady', context));
  assert.equal(vm.runInContext('currentRole()', context), 'viewer');
  assert.equal(vm.runInContext("hasPermission('quotes.edit')", context), false);
  assert.equal(vm.runInContext("hasPermission('view.quotes')", context), true);
  vm.runInContext('scheduleDriveSave()', context);
  assert.equal(remote.revision, 1);
  assert.equal(remote.calls.some((url) => url.endsWith('/quote_studio_save_workspace')), false);
});

test('signing out clears web session data before another user can sign in', async () => {
  const { context, handlers, remote, sessionStorage } = harness(storage(), 'viewer');
  remote.data = JSON.parse(vm.runInContext('JSON.stringify(makeDefaultState())', context));
  remote.data.settings.companyName = 'Private company';
  remote.revision = 1;
  handlers.submit.find((entry) => entry.capture).handler({
    target: { id: 'webSignInForm', values: { email: 'viewer@example.test', password: 'password' }, querySelector: () => ({ disabled: false }) },
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady', context));
  const stateKey = vm.runInContext('STORAGE_KEY', context);
  assert.equal(vm.runInContext("document.getElementById('mobileSignOutAction').hidden", context), false);
  assert.equal(vm.runInContext("document.getElementById('webSignOutAction').hidden", context), false);
  assert.match(sessionStorage.getItem(stateKey), /Private company/);
  handlers.click.find((entry) => entry.capture).handler({
    target: { closest: (selector) => selector === '[data-web-sign-out]' },
    preventDefault() {}
  });
  await waitFor(() => !vm.runInContext('driveHistoryReady', context));
  assert.equal(vm.runInContext("document.getElementById('mobileSignOutAction').hidden", context), true);
  assert.equal(sessionStorage.getItem(stateKey), null);
  assert.notEqual(vm.runInContext('state.settings.companyName', context), 'Private company');
});

test('staff saves verify with server-generated activity and Admin loads and preserves that history', async () => {
  const staff = harness(storage(),'designer');
  const {context,handlers,remote} = staff;
  remote.data = JSON.parse(vm.runInContext('JSON.stringify(makeDefaultState())',context));
  remote.data.activityLog = [{id:'admin-event',action:'created',entityType:'quotation',entityId:'old',
    label:'Old quotation',actor:'Admin',actorEmail:'admin@example.test',at:'2025-01-01T00:00:00.000Z'}];
  remote.revision = 1;
  remote.user = {id:'design-id',email:'design@example.test'};
  remote.projectRead = ({version,quotes,invoices,nextSequence,nextInvoiceSequence,settings}) =>
    ({version,quotes,invoices,nextSequence,nextInvoiceSequence,settings});
  remote.transformData = (data) => ({...data,activityLog:[{
    id:'server-event',action:'created',entityType:'quotation',entityId:data.quotes[0].id,
    label:`Quotation ${data.quotes[0].number}`,actor:'design.one',actorEmail:remote.user.email,at:new Date().toISOString()
  },...data.activityLog]});
  handlers.submit.find(entry=>entry.capture).handler({
    target:{id:'webSignInForm',values:{username:'design.one',password:'password'},querySelector:()=>({disabled:false})},
    preventDefault(){}
  });
  await waitFor(()=>vm.runInContext('driveHistoryReady',context));
  vm.runInContext('createQuote(); state.activityLog[0].actor = "Forged admin"',context);
  await vm.runInContext('persistDriveHistory()',context);
  assert.equal(remote.revision,2,vm.runInContext('driveConnectionError',context));
  assert.equal(remote.lastWrite.activityLog,undefined);
  assert.equal(remote.data.activityLog[0].actor,'design.one');
  assert.equal(remote.data.activityLog[1].id,'admin-event');
  assert.equal(vm.runInContext('driveConnectionError',context),'');
  delete remote.projectRead;
  delete remote.transformData;
  remote.user = {id:'admin-id',email:'admin@example.test'};
  const owner = harness(storage(),true,'https://project.example','real',remote);
  owner.handlers.submit.find(entry=>entry.capture).handler({
    target:{id:'webSignInForm',values:{username:'test.admin',password:'password'},querySelector:()=>({disabled:false})},
    preventDefault(){}
  });
  await waitFor(()=>vm.runInContext('driveHistoryReady',owner.context));
  assert.match(vm.runInContext('settingsPage = "activity"; renderSettings()',owner.context),/design\.one.*created Quotation/);
  vm.runInContext('state.settings.companyName = "After staff save"; state.settings.updatedAt = new Date().toISOString()',owner.context);
  await vm.runInContext('persistDriveHistory()',owner.context);
  assert.equal(remote.revision,3,vm.runInContext('driveConnectionError',owner.context));
  assert.deepEqual(remote.data.activityLog.map(entry=>entry.id),['server-event','admin-event']);
});

test('Design and Sales land only in their modules and restricted saves send no other workspace data',async () => {
    for (const [role,home,allowed,denied] of [
      ['designer','quotes',['quotes.edit','invoices.edit'],['leads.edit','settings.edit','view.dashboard','view.accounting']],
      ['sales','leads',['leads.edit'],['quotes.edit','invoices.edit','settings.edit','view.dashboard','view.accounting']]
    ]) {
      const {context,handlers,remote} = harness(storage(),role);
      remote.data = JSON.parse(vm.runInContext('JSON.stringify(makeDefaultState())',context));
      remote.revision = 1;
      if (role === 'sales') remote.data.quotes = JSON.parse(vm.runInContext('JSON.stringify(makeDemoData().quotes)',context));
      const originalQuotes = structuredClone(remote.data.quotes);
      if (role === 'sales') remote.projectRead = (data) => ({
        salesLeadScope:true,salesFollowUpDates:true,
        version:data.version, workspaceResetId:data.workspaceResetId, bookkeepingResetId:data.bookkeepingResetId,
        leads:data.leads, deletedLeadIds:data.deletedLeadIds,
        settings:{companyName:data.settings.companyName,currency:data.settings.currency,
          salesExecutives:data.settings.salesExecutives,leadPipelineStages:data.settings.leadPipelineStages}
      });
      handlers.submit.find((entry) => entry.capture).handler({
        target:{id:'webSignInForm',values:{username:'test.user',password:'password'},querySelector:()=>({disabled:false})},preventDefault(){}
      });

      await waitFor(() => vm.runInContext('driveHistoryReady || driveConnectionError',context));
      assert.equal(vm.runInContext('driveHistoryReady',context),true,vm.runInContext('driveConnectionError',context));
      assert.equal(vm.runInContext('currentView',context),home);
      if (role === 'sales') {
        assert.equal(vm.runInContext('state.quotes.length',context),0);
        const page = vm.runInContext('renderLeads()',context);
        for (const field of ['name','phone','googleLocation','buildingPhoto','notes','followUpDate']) assert.match(page,new RegExp(`name="${field}"`));
        assert.match(page,/name="buildingPhoto"[^>]*required/);
        assert.doesNotMatch(page,/name="notes"[^>]*required/);
        assert.match(page,/name="status" required/);
        assert.doesNotMatch(page,/value="converted"/);
        assert.doesNotMatch(page,/personTitle|leadSearch|leadStageFilter|leadDate|name="email"/);
        const history = vm.runInContext('salesLeadPage=0; renderLeads()',context);
        assert.match(history, /My leads/);
        assert.doesNotMatch(history, /leadForm|leadSearch/);
        vm.runInContext("salesLeadPage=-1; handleAction({id:'',dataset:{action:'sales-lead-page',index:'0'}})",context);
        assert.equal(vm.runInContext('salesLeadPage',context),0);
        vm.runInContext("handleAction({id:'',dataset:{action:'sales-lead-page',index:'-1'}})",context);
        assert.equal(vm.runInContext('salesLeadPage',context),-1);
        vm.runInContext("state.leads=[{...makeDemoData().leads[0],id:'own-lead',status:'new'},{...makeDemoData().leads[0],id:'own-lead-2',name:'Second lead',status:'new'}]; salesLeadPage=0; salesLeadOpenId=''",context);
        const list = vm.runInContext('renderLeads()',context);
        assert.match(list,/data-action="sales-lead-open" data-lead-id="own-lead"/);
        assert.match(list,/data-action="sales-lead-open" data-lead-id="own-lead-2"/);
        assert.doesNotMatch(list,/data-sales-lead-status/);
        vm.runInContext("handleAction({id:'',dataset:{action:'sales-lead-open',leadId:'own-lead'}})",context);
        assert.equal(vm.runInContext('salesLeadOpenId',context),'own-lead');
        assert.match(vm.runInContext('renderLeads()',context),/data-sales-lead-status data-lead-id="own-lead"/);
        assert.match(vm.runInContext('renderLeads()',context),/data-sales-followup-form data-lead-id="own-lead"/);
        vm.runInContext("handleAction({id:'',dataset:{action:'sales-lead-page',index:'0'}})",context);
        assert.equal(vm.runInContext('salesLeadOpenId',context),'');
        vm.runInContext("state.leads=state.leads.slice(0,1)",context);
        vm.runInContext("updateSalesLeadStatus('own-lead','contacted')",context);
        assert.equal(vm.runInContext('state.leads[0].status',context),'contacted');
        vm.runInContext("updateSalesLeadStatus('own-lead','converted')",context);
        assert.equal(vm.runInContext('state.leads[0].status',context),'contacted');
        vm.runInContext("state.leads=[]; salesLeadPage=-1",context);
      }
      for (const permission of allowed) assert.equal(vm.runInContext(`hasPermission(${JSON.stringify(permission)})`,context),true);
      for (const permission of denied) assert.equal(vm.runInContext(`hasPermission(${JSON.stringify(permission)})`,context),false);
      assert.equal(remote.calls.some((url)=>url.endsWith('/quote_studio_save_workspace')),false);
      vm.runInContext(role === 'sales' ? 'state.leads = makeDemoData().leads.slice(0,1)' : 'state.nextSequence += 1',context);
      await vm.runInContext('persistDriveHistory()',context);
      const saved = remote.lastWrite;
      assert.equal(saved.bookkeeping,undefined);
      assert.equal(saved.settings,undefined);
      assert.equal(saved.ledgerJournals,undefined);
      assert.equal(saved.projects,undefined);
      assert.equal(role === 'sales' ? saved.quotes : saved.leads,undefined);
      if (role === 'sales') assert.deepEqual(remote.data.quotes,originalQuotes);
    }
});

test('Sales can use existing lead features but cannot save follow-up dates before the server upgrade', async () => {
  const {context,handlers,remote} = harness(storage(),'sales');
  remote.data = JSON.parse(vm.runInContext('JSON.stringify(makeDefaultState())',context));
  remote.revision = 1;
  remote.data.leads = [{id:'existing',name:'Existing',status:'new',followUpDate:'2026-01-02',
    createdAt:'2025-01-01T00:00:00.000Z',updatedAt:'2025-01-01T00:00:00.000Z'}];
  remote.projectRead = (data) => ({salesLeadScope:true,version:data.version,leads:data.leads,settings:data.settings});
  handlers.submit.find((entry) => entry.capture).handler({
    target:{id:'webSignInForm',values:{username:'test.user',password:'password'},querySelector:()=>({disabled:false})},preventDefault(){}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady || driveConnectionError',context));
  assert.equal(vm.runInContext('driveHistoryReady',context),true);
  const addPage = vm.runInContext('renderLeads()',context);
  assert.match(addPage,/Follow-up dates require the latest workspace update/);
  assert.doesNotMatch(addPage,/name="followUpDate"/);
  const history = vm.runInContext("salesLeadPage=0; salesLeadOpenId='existing'; renderLeads()",context);
  assert.match(history,/data-sales-lead-status/);
  assert.doesNotMatch(history,/data-sales-followup-form/);
  vm.runInContext("updateSalesLeadStatus('existing','contacted')",context);
  await vm.runInContext('persistDriveHistory()',context);
  assert.equal(remote.data.leads[0].status,'contacted',vm.runInContext('driveConnectionError || toast.textContent',context));
});

test('custom read-only and unassigned roles can connect and sign out without writing',async () => {
      for (const modules of [{quotes:'view'},{settings:'view'},{}]) {
        const {context,handlers,remote} = harness(storage(),'reviewer');
        remote.modules = modules;
        remote.data = JSON.parse(vm.runInContext('JSON.stringify(makeDefaultState())',context));
        remote.revision = 1;
        if (!modules.quotes) remote.projectRead = (data) => ({
          version:data.version,
          settings:modules.settings ? Object.fromEntries(Object.entries(data.settings)
            .filter(([key])=>!['roleAssignments','googleDriveClientId'].includes(key)))
            : {companyName:data.settings.companyName,currency:data.settings.currency}
        });
        handlers.submit.find((entry)=>entry.capture).handler({
          target:{id:'webSignInForm',values:{username:'review.user',password:'password'},querySelector:()=>({disabled:false})},preventDefault(){}
        });
        await waitFor(()=>vm.runInContext('driveHistoryReady',context));
        if (modules.quotes) assert.equal(vm.runInContext('currentView',context),'quotes');
        else if (modules.settings) {
          assert.equal(vm.runInContext('currentView',context),'settings');
          assert.doesNotMatch(vm.runInContext('renderSettings()',context),/data-settings-page="(?:users|roles)"/);
        }
        else assert.match(vm.runInContext('pageContent.innerHTML',context),/No module access/);
        assert.equal(remote.calls.some((url)=>url.endsWith('/quote_studio_save_workspace')),false);
        handlers.click.find((entry)=>entry.capture).handler({
          target:{closest:(selector)=>selector==='[data-web-sign-out]'},preventDefault(){}
        });
        await waitFor(()=>!vm.runInContext('driveHistoryReady',context));
      }
});

test('scoped login normalization does not accept corrupt workspace or incomplete quotation access data',async () => {
  for (const [role,modules,data] of [
    [true,{}, {version:1,settings:{}}],
    ['reviewer',{quotes:'view'}, {version:1,settings:{}}],
    ['sales',{leads:'edit'}, {salesLeadScope:true,version:1,settings:{},quotes:{}}],
    ['sales',{leads:'edit'}, {salesLeadScope:true,settings:{}}],
    ['sales',{leads:'edit'}, {salesLeadScope:true,version:1}]
  ]) {
    const {context,handlers,remote} = harness(storage(),role);
    remote.modules = modules;
    remote.data = JSON.parse(vm.runInContext('JSON.stringify(makeDefaultState())',context));
    remote.revision = 1;
    remote.projectRead = ()=>data;
    handlers.submit.find((entry)=>entry.capture).handler({
      target:{id:'webSignInForm',values:{username:'test.user',password:'password'},querySelector:()=>({disabled:false})},preventDefault(){}
    });
    await waitFor(()=>vm.runInContext('driveHistoryReady || driveConnectionError',context));
    assert.equal(vm.runInContext('driveHistoryReady',context),false);
    assert.match(vm.runInContext('driveConnectionError',context),/not a compatible NEXORA data file/);
    assert.equal(remote.calls.some((url)=>url.endsWith('/quote_studio_save_workspace')),false);
  }
});

test('Design payment deletion verifies its writable scope without replacing unrelated history',async () => {
      const {context,handlers,remote} = harness(storage(),'designer');
      context.confirm = ()=>true;
      remote.data = JSON.parse(vm.runInContext('JSON.stringify(makeDemoData())',context));
      remote.revision = 1;
      const bookkeeping = structuredClone(remote.data.bookkeeping);
      handlers.submit.find((entry)=>entry.capture).handler({
        target:{id:'webSignInForm',values:{username:'design.user',password:'password'},querySelector:()=>({disabled:false})},preventDefault(){}
      });
      await waitFor(()=>vm.runInContext('driveHistoryReady',context));
      const invoice = remote.data.invoices.find((entry)=>entry.payments.length);
      const payment = invoice.payments[0];
      await vm.runInContext(`deleteInvoicePayment(${JSON.stringify(invoice.id)},${JSON.stringify(payment.id)})`,context);
      assert.equal(vm.runInContext('driveHistoryReady',context),true,vm.runInContext('toast.textContent',context));
      assert.equal(remote.data.invoices.find((entry)=>entry.id===invoice.id).payments.some((entry)=>entry.id===payment.id),false);
      assert.deepEqual(remote.data.bookkeeping,bookkeeping);
});

test('two devices can log in without saving stale bookkeeping or disturbing another device recovery',async () => {
  const desktop = harness();
  desktop.remote.data = JSON.parse(vm.runInContext(`JSON.stringify(hydrateState({
    ...makeDefaultState(),bookkeepingResetId:'previous-reset',bookkeeping:{
      version:1,openingDate:'2025-01-01',currency:'INR',entries:[],accounts:[
        {id:'bank1',name:'Bank 1',openingCents:10000},{id:'bank2',name:'Bank 2',openingCents:0},{id:'cash',name:'Cash',openingCents:0}
      ]}}))`,desktop.context));
  desktop.remote.revision = 7;
  const signIn = ({handlers})=>handlers.submit.find((entry)=>entry.capture).handler({
    target:{id:'webSignInForm',values:{username:'test.admin',password:'password'},querySelector:()=>({disabled:false})},preventDefault(){}
  });
  signIn(desktop);
  await waitFor(()=>vm.runInContext('driveHistoryReady',desktop.context));
  vm.runInContext("state.settings.companyName='Desktop draft'; state.settings.updatedAt='2026-12-20T00:00:00.000Z'; scheduleDriveSave()",desktop.context);
  const recoveryKey = vm.runInContext("'la-casa-web-recovery-v1'+WEB_STORAGE_SUFFIX",desktop.context);
  const recovery = desktop.sessionStorage.getItem(recoveryKey);
  assert.ok(recovery);
  const mobile = harness(storage(),true,'https://project.example','real',desktop.remote);
  mobile.context.staleState = structuredClone(desktop.remote.data);
  vm.runInContext("state=hydrateState({...staleState,bookkeepingResetId:'stale-device-reset'})",mobile.context);
  signIn(mobile);
  await waitFor(()=>vm.runInContext('driveHistoryReady || driveConnectionError',mobile.context));
  assert.equal(vm.runInContext('driveHistoryReady',mobile.context),true,vm.runInContext('driveConnectionError',mobile.context));
  assert.equal(vm.runInContext('state.bookkeepingResetId',mobile.context),'previous-reset');
  vm.runInContext("showView('leads'); showView('dashboard'); scheduleDriveSave()",mobile.context);
  assert.equal(desktop.remote.revision,7);
  assert.equal(desktop.remote.calls.some((url)=>url.endsWith('/quote_studio_save_workspace')),false);
  assert.equal(desktop.sessionStorage.getItem(recoveryKey),recovery);
  assert.equal(mobile.sessionStorage.getItem(recoveryKey),null);
  await vm.runInContext('persistDriveHistory()',desktop.context);
  assert.equal(desktop.remote.revision,8);
  assert.equal(desktop.remote.data.settings.companyName,'Desktop draft');
  vm.runInContext("state.settings.companyName='Mobile draft'; state.settings.updatedAt='2026-12-21T00:00:00.000Z'; scheduleDriveSave()",mobile.context);
  await assert.rejects(vm.runInContext('persistDriveHistory()',mobile.context),/workspace changed elsewhere/i);
  assert.equal(desktop.remote.data.settings.companyName,'Desktop draft');
  assert.match(mobile.sessionStorage.getItem(recoveryKey),/Mobile draft/);
});

test('simultaneous first logins initialize an empty workspace once and both connect',async () => {
  const first = harness();
  const second = harness(storage(),true,'https://project.example','real',first.remote);
  for (const device of [first,second]) device.handlers.submit.find((entry)=>entry.capture).handler({
    target:{id:'webSignInForm',values:{username:'test.admin',password:'password'},querySelector:()=>({disabled:false})},preventDefault(){}
  });
  await waitFor(()=>[first,second].every(({context})=>vm.runInContext('driveHistoryReady || driveConnectionError',context)));
  for (const {context} of [first,second]) assert.equal(vm.runInContext('driveHistoryReady',context),true,vm.runInContext('driveConnectionError',context));
  assert.equal(first.remote.revision,1);
  assert.equal(first.remote.calls.filter((url)=>url.endsWith('/quote_studio_save_workspace')).length,2);
});

test('clearing real workspace history preserves settings after a PostgreSQL JSONB round trip', async (t) => {
  const {PGlite} = require('@electric-sql/pglite');
  const db = new PGlite();
  t.after(() => db.close());
  const {context, handlers, remote} = harness();
  const sample = JSON.parse(vm.runInContext('JSON.stringify(makeSampleHistory(makeDefaultState()))', context));
  sample.settings.companyName = 'Kept company';
  sample.invoices[0].editDraft = {id:'draft', ancestors:[], baseVersionId:'', deleted:false,
    snapshot:structuredClone(sample.invoices[0].snapshot)};
  remote.data = (await db.query('select $1::jsonb as data', [JSON.stringify(sample)])).rows[0].data;
  remote.transformData = async (data) => (await db.query('select $1::jsonb as data', [JSON.stringify(data)])).rows[0].data;
  remote.revision = 1;
  context.confirm = () => true;
  handlers.submit.find((entry) => entry.capture).handler({
    target: {id:'webSignInForm', values:{username:'test.admin',password:'password'}, querySelector:()=>({disabled:false})},
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady', context));
  vm.runInContext(`state.invoices[0].editDraft.snapshot = Object.fromEntries(
    Object.entries(state.invoices[0].editDraft.snapshot).reverse())`, context);
  await vm.runInContext('clearWorkspaceHistory()', context);
  assert.equal(remote.data.customers.length, 0, vm.runInContext('toast.textContent', context));
  assert.equal(remote.data.quotes.length, 0);
  assert.equal(remote.data.invoices.length, 0);
  assert.equal(remote.data.leads.length, 0);
  assert.equal(remote.data.projects.length, 0);
  assert.equal(remote.data.settings.companyName, 'Kept company');
  assert.deepEqual(remote.data.settings.items, sample.settings.items);
  assert.match(vm.runInContext('toast.textContent', context), /cleared and verified/);
});

test('a failed workspace reset keeps its error visible and does not clear cloud history', async () => {
  const {context, handlers, remote} = harness();
  remote.data = JSON.parse(vm.runInContext('JSON.stringify(makeSampleHistory(makeDefaultState()))', context));
  remote.revision = 1;
  context.confirm = () => true;
  handlers.submit.find((entry) => entry.capture).handler({
    target: {id:'webSignInForm', values:{username:'test.admin',password:'password'}, querySelector:()=>({disabled:false})},
    preventDefault() {}
  });
  await waitFor(() => vm.runInContext('driveHistoryReady', context));
  remote.revision++;
  await vm.runInContext('clearWorkspaceHistory()', context);
  assert.ok(remote.data.customers.length);
  assert.match(vm.runInContext('driveConnectionError', context), /No reset was uploaded.*workspace changed elsewhere/i);
  assert.match(vm.runInContext('pageContent.innerHTML', context), /No reset was uploaded/);
});

test('DEMO-10 approval and subsequent saves survive PostgreSQL JSONB round trips',async (t) => {
  const {PGlite} = require('@electric-sql/pglite');
  const db = new PGlite();
  t.after(()=>db.close());
  const {context,handlers,remote} = harness();
  remote.data = JSON.parse(vm.runInContext('JSON.stringify(makeSampleHistory(makeDefaultState()))',context));
  remote.revision = 1;
  remote.transformData = async (data)=>(await db.query('select $1::jsonb as data',[JSON.stringify(data)])).rows[0].data;
  context.confirm = ()=>true;
  handlers.submit.find((entry)=>entry.capture).handler({
    target:{id:'webSignInForm',values:{username:'test.admin',password:'password'},querySelector:()=>({disabled:false})},preventDefault(){}
  });
  await waitFor(()=>vm.runInContext('driveHistoryReady',context));
  vm.runInContext(`validateForPrint=()=>true; sanitizeTermsHtml=(html)=>html;
    var approvedId=state.quotes.find((quote)=>quote.number==='DEMO-10').id;
    var quotation=state.quotes.find((quote)=>quote.id===approvedId);
    quotation.items.push({...quotation.items[0],id:'second-line',name:'Second item'});
    state.currentQuoteId=approvedId; currentView='builder'; beginQuoteEdit(approvedId); approveQuote(approvedId)`,context);
  await vm.runInContext('persistDriveHistory()',context);
  const approved = remote.data.quotes.find((quote)=>quote.number==='DEMO-10').approvals[0];
  assert.ok(approved);
  vm.runInContext("state.settings.companyName='Updated studio'; state.settings.updatedAt='9999-12-31T23:59:59.999Z'; scheduleDriveSave()",context);
  await vm.runInContext('persistDriveHistory()',context);
  assert.deepEqual(remote.data.quotes.find((quote)=>quote.number==='DEMO-10').approvals[0],approved);
  assert.equal(remote.data.settings.companyName,'Updated studio');
  assert.equal(vm.runInContext('driveHistoryReady',context),true);
  assert.equal(vm.runInContext('Object.keys(storedQuoteEdits).length',context),0);
  context.serverState = structuredClone(remote.data);
  vm.runInContext('state=hydrateState(serverState); scheduleDriveSave()',context);
  assert.equal(vm.runInContext("appStorage.getItem('la-casa-web-recovery-v1'+WEB_STORAGE_SUFFIX)",context),null);
  remote.data.quotes.find((quote)=>quote.number==='DEMO-10').approvals[0].snapshot.items.reverse();
  await assert.rejects(vm.runInContext('persistDriveHistory()',context),/Quotation DEMO-10 has conflicting approval history/);
  remote.data.quotes.find((quote)=>quote.number==='DEMO-10').approvals[0].snapshot.items.reverse();
  remote.data.quotes.find((quote)=>quote.number==='DEMO-10').approvals[0].snapshot.clientName='Conflicting customer';
  await assert.rejects(vm.runInContext('persistDriveHistory()',context),/Quotation DEMO-10 has conflicting approval history/);
});

test('Admin deletes an unlinked approved cloud quotation after PostgreSQL JSONB round trips',async (t) => {
  const {PGlite} = require('@electric-sql/pglite');
  const db = new PGlite();
  t.after(()=>db.close());
  const {context,handlers,remote} = harness();
  remote.data = JSON.parse(vm.runInContext('JSON.stringify(makeSampleHistory(makeDefaultState()))',context));
  remote.revision = 1;
  remote.transformData = async(data)=>(await db.query('select $1::jsonb as data',[JSON.stringify(data)])).rows[0].data;
  handlers.submit.find((entry)=>entry.capture).handler({
    target:{id:'webSignInForm',values:{username:'test.admin',password:'password'},querySelector:()=>({disabled:false})},preventDefault(){}
  });
  await waitFor(()=>vm.runInContext('driveHistoryReady',context));
  context.confirm = ()=>true;
  vm.runInContext(`
    var q = state.quotes.find((quote) => !state.invoices.some((invoice) => invoice.quoteId === quote.id));
    validateForPrint = () => true; sanitizeTermsHtml = (html) => html;
    approveQuote(q.id);
  `,context);
  await vm.runInContext('persistDriveHistory()',context);
  assert.equal(vm.runInContext("bulkDeletionBlockReason('quotes',state.quotes.find((quote) => quote.id === q.id))",context),'');
  assert.match(vm.runInContext('renderQuotes()',context),new RegExp(`data-action="delete-quote" data-quote-id="${vm.runInContext('q.id',context)}"`));
  await vm.runInContext('removeQuote(q.id)',context);
  const id = vm.runInContext('q.id',context);
  assert.equal(remote.data.quotes.some((quote)=>quote.id === id),false);
  assert.equal(remote.data.deletedQuoteIds.includes(id),true);
  assert.ok(remote.data.approvedQuoteDeletions.some((entry)=>entry.id === id && entry.approvals.length));
  assert.equal(vm.runInContext('driveHistoryReady',context),true);
});

test('retrying recovery saves equivalent approval history but cannot replay a bookkeeping reset',async (t) => {
  const {PGlite} = require('@electric-sql/pglite');
  const db = new PGlite();
  t.after(()=>db.close());
  const device = harness();
  const {context,handlers,remote,sessionStorage} = device;
  remote.data = JSON.parse(vm.runInContext('JSON.stringify(makeSampleHistory(makeDefaultState()))',context));
  remote.revision = 1;
  remote.transformData = async (data)=>(await db.query('select $1::jsonb as data',[JSON.stringify(data)])).rows[0].data;
  context.confirm = ()=>true;
  handlers.submit.find((entry)=>entry.capture).handler({
    target:{id:'webSignInForm',values:{username:'test.admin',password:'password'},querySelector:()=>({disabled:false})},preventDefault(){}
  });
  await waitFor(()=>vm.runInContext('driveHistoryReady',context));
  vm.runInContext(`validateForPrint=()=>true; sanitizeTermsHtml=(html)=>html;
    var approvedId=state.quotes.find((quote)=>quote.number==='DEMO-10').id;
    state.currentQuoteId=approvedId; currentView='builder'; beginQuoteEdit(approvedId); approveQuote(approvedId)`,context);
  await vm.runInContext('persistDriveHistory()',context);
  const approval = structuredClone(remote.data.quotes.find((quote)=>quote.number==='DEMO-10').approvals[0]);
  vm.runInContext(`state.settings.companyName='Recovered studio'; state.settings.updatedAt='9999-12-31T23:59:59.999Z';
    scheduleDriveSave(); var compareJson=sameJsonData;
    sameJsonData=(first,second)=>JSON.stringify(first)===JSON.stringify(second)`,context);
  await assert.rejects(vm.runInContext('persistDriveHistory()',context),/DEMO-10 has conflicting approval history/);
  vm.runInContext('sameJsonData=compareJson; driveHistoryReady=false',context);
  await vm.runInContext('window.startQuoteStudioWeb()',context);
  const recoveryKey = vm.runInContext("'la-casa-web-recovery-v1'+WEB_STORAGE_SUFFIX",context);
  assert.ok(sessionStorage.getItem(recoveryKey));
  assert.match(vm.runInContext('renderCloudAccess()',context),/data-web-retry/);
  const retry = ()=>handlers.click.find((entry)=>entry.capture).handler({
    target:{closest:(selector)=>selector==='[data-web-retry]'},preventDefault(){}
  });
  retry();
  await waitFor(()=>vm.runInContext('driveHistoryReady',context));
  assert.equal(remote.data.settings.companyName,'Recovered studio');
  assert.deepEqual(remote.data.quotes.find((quote)=>quote.number==='DEMO-10').approvals[0],approval);
  assert.equal(sessionStorage.getItem(recoveryKey),null);
  vm.runInContext("state.settings.companyName='Still unsaved'; scheduleDriveSave(); driveHistoryReady=false",context);
  const recovery = sessionStorage.getItem(recoveryKey);
  remote.data.bookkeeping=null;
  remote.data.bookkeepingResetId='another-session-reset';
  remote.revision++;
  await vm.runInContext('window.startQuoteStudioWeb()',context);
  retry();
  await waitFor(()=>vm.runInContext("driveConnectionError.includes('Bookkeeping was reset')",context));
  assert.equal(vm.runInContext('driveHistoryReady',context),false);
  assert.equal(sessionStorage.getItem(recoveryKey),recovery);
  assert.equal(remote.data.bookkeeping,null);
  assert.equal(remote.data.settings.companyName,'Recovered studio');
});

test('recovery retry preserves changes when the user permissions no longer cover them',async () => {
  const {context,handlers,remote,sessionStorage} = harness(storage(),'designer');
  remote.data = JSON.parse(vm.runInContext('JSON.stringify(makeDefaultState())',context));
  remote.revision = 1;
  context.confirm = ()=>true;
  handlers.submit.find((entry)=>entry.capture).handler({
    target:{id:'webSignInForm',values:{username:'test.design',password:'password'},querySelector:()=>({disabled:false})},preventDefault(){}
  });
  await waitFor(()=>vm.runInContext('driveHistoryReady',context));
  vm.runInContext('state.nextSequence=2; scheduleDriveSave(); driveHistoryReady=false',context);
  const key = vm.runInContext("'la-casa-web-recovery-v1'+WEB_STORAGE_SUFFIX",context);
  const recovery = sessionStorage.getItem(key);
  remote.modules = {quotes:'view',invoices:'edit'};
  await vm.runInContext('window.startQuoteStudioWeb()',context);
  handlers.click.find((entry)=>entry.capture).handler({
    target:{closest:(selector)=>selector==='[data-web-retry]'},preventDefault(){}
  });
  await waitFor(()=>vm.runInContext("driveConnectionError.includes('Admin review')",context));
  assert.equal(sessionStorage.getItem(key),recovery);
  assert.equal(remote.calls.some((url)=>url.endsWith('/quote_studio_save_workspace')),false);
  assert.equal(remote.data.nextSequence,1);
});

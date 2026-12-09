'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function appContext({ desktop = false } = {}) {
  const element = { classList: { toggle() {}, add() {}, remove() {} }, lastChild: {}, innerHTML: '', querySelectorAll: () => [] };
  const listeners = {};
  const context = vm.createContext({
    document: { getElementById: () => element, querySelectorAll: () => [], addEventListener(type, handler) { (listeners[type] ||= []).push(handler); } },
    window: { addEventListener() {}, setTimeout() {}, clearTimeout() {}, confirm: () => true,
      ...(desktop ? { quoteStudio: { googleDriveAuth: { getAccessToken() {} } } } : {}) },
    navigator: { onLine: true },
    localStorage: { getItem: () => null, setItem() {} },
    URL, console, listeners
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8'), context);
  vm.runInContext(`
    saveState = () => true;
    showView = () => {};
    showToast = (message) => { lastMessage = message; };
    setDriveStatus = () => {};
    let lastMessage = '';
  `, context);
  return context;
}

test('Settings navigation shows one section and preserves master-data editing in its own pages', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeDefaultState());
    driveAccountEmail = 'admin@example.test';
    driveHistoryReady = true;
    state.ledgerEnabled = true;
    currentView = 'settings';
    let shown = '';
    showView = (view) => { shown = view; };
  `, context);
  for (const [page, content] of [
    ['accounts', /id="ledgerAccountForm"/],
    ['vendors', /data-ledger-vendor-form/],
    ['employees', /data-action="hr-employee-new"/],
    ['library', /data-action="add-catalog-item"/]
  ]) {
    vm.runInContext(`handleAction({dataset:{action:'settings-section',settingsPage:${JSON.stringify(page)}}})`, context);
    assert.equal(vm.runInContext('shown', context), 'settings');
    const html = vm.runInContext('renderSettings()', context);
    assert.match(html, content);
    assert.match(html, new RegExp(`data-settings-page="${page}" aria-current="page"`));
    assert.match(html, /data-settings-panel hidden/);
  }
  vm.runInContext("currentView = 'catalog'", context);
  assert.match(vm.runInContext('renderCatalog()', context), /<fieldset class="catalog-fields" disabled>/);
  assert.doesNotMatch(vm.runInContext('renderCatalog()', context), /data-action="add-catalog-item"/);
  vm.runInContext("driveHistoryReady = false; handleAction({dataset:{action:'settings-section',settingsPage:'drive'}})", context);
  assert.equal(vm.runInContext('settingsPage', context), 'drive');
});

test('sample history has linked fictional records, versions and coherent balances while preserving settings', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const base = makeDefaultState();
    base.nextSequence = 99;
    base.nextInvoiceSequence = 31;
    base.settings.companyName = 'Kept company';
    base.settings.items.push({ id: 'custom-item', name: 'Kept item', rates: { silver: 37 } });
    base.quotes.push({ id: 'old' });
    const sample = makeSampleHistory(base);
    state = sample;
    return JSON.stringify({
      counts: [sample.customers.length, sample.quotes.length, sample.invoices.length, sample.leads.length, sample.projects.length],
      uniquePhones: new Set(sample.customers.map((customer) => customer.phone)).size,
      validPhones: sample.customers.every((customer) => /^[0-9]{10}$/.test(customer.phone)),
      linked: sample.invoices.every((invoice) => customerForDocument(invoice.snapshot) && sample.quotes.some((quote) => quote.id === invoice.quoteId)),
      projectsLinked: sample.projects.filter((project) => project.sourceLeadId).every((project) => sample.leads.some((lead) => lead.id === project.sourceLeadId)),
      versions: sample.invoices.filter((invoice) => invoice.versions.length > 1).length,
      payments: sample.invoices.some((invoice) => invoicePaymentTotals(invoice).due > 0) && sample.invoices.some((invoice) => invoicePaymentTotals(invoice).due === 0),
      accountingEntries: sample.accountingEntries.length,
      company: sample.settings.companyName, library: sample.settings.items.some((item) => item.id === 'custom-item' && item.rates.silver === 37), sequence: sample.nextSequence,
      invoiceSequence: sample.nextInvoiceSequence, old: sample.quotes.some((quote) => quote.id === 'old')
    });
  })()`, context));
  assert.deepEqual(result.counts, [10, 13, 10, 10, 10]);
  assert.equal(result.uniquePhones, 10);
  assert.equal(result.validPhones, true);
  assert.ok(result.linked && result.projectsLinked && result.payments);
  assert.equal(result.accountingEntries, 0);
  assert.equal(result.versions, 3);
  assert.equal(result.company, 'Kept company');
  assert.equal(result.library, true);
  assert.equal(result.sequence, 99);
  assert.equal(result.invoiceSequence, 31);
  assert.equal(result.old, false);
});

test('reports separate currencies, use current versions, and hide restricted data', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeSampleHistory(makeDefaultState());
    const invoice = state.invoices.find((entry) => entry.quoteNumber === 'DEMO-01');
    invoice.snapshot.companyDetails.currency = 'USD';
    invoice.versions[0].snapshot.items[0].rates.silver = 9999999;
    const groups = reportInvoiceGroups(state.invoices);
    hasPermission = (permission) => !['view.invoices', 'view.customers'].includes(permission);
    return JSON.stringify({ usd: groups.get('USD'), inrCount: groups.get('INR').count, html: renderReports() });
  })()`, context));
  assert.equal(result.usd.count, 1);
  assert.equal(result.usd.invoiceTotal, 1300000);
  assert.equal(result.inrCount, 9);
  assert.doesNotMatch(result.html, /Invoice sales, payments and balances|Customer-wise sales|Invoiced:|Sample Customer 01/);
  assert.match(result.html, /Quotation pipeline and conversion/);
  assert.match(result.html, /Project costs and balances/);
});

test('period presets use inclusive financial-year boundaries and leap days', () => {
  const context = appContext();
  const periods = JSON.parse(vm.runInContext(`JSON.stringify({
    february: reportPresetDates('this-month', new Date(2024, 1, 15, 12)),
    quarter: reportPresetDates('this-quarter', new Date(2024, 1, 15, 12)),
    lastQuarter: reportPresetDates('last-quarter', new Date(2024, 3, 1, 12)),
    half: reportPresetDates('this-half', new Date(2024, 1, 15, 12)),
    lastHalf: reportPresetDates('last-half', new Date(2024, 3, 1, 12)),
    year: reportPresetDates('this-year', new Date(2024, 1, 15, 12)),
    lastYear: reportPresetDates('last-year', new Date(2024, 3, 1, 12))
  })`, context));
  assert.deepEqual(periods, {
    february: {start:'2024-02-01',end:'2024-02-29'},
    quarter: {start:'2024-01-01',end:'2024-03-31'},
    lastQuarter: {start:'2024-01-01',end:'2024-03-31'},
    half: {start:'2023-10-01',end:'2024-03-31'},
    lastHalf: {start:'2023-10-01',end:'2024-03-31'},
    year: {start:'2023-04-01',end:'2024-03-31'},
    lastYear: {start:'2023-04-01',end:'2024-03-31'}
  });
  assert.throws(() => vm.runInContext("reportPresetDates('unknown')", context), /valid report period/);
});

test('business reports filter cohorts by their own dates but retain current payments and conversion', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeSampleHistory(makeDefaultState());
    hasPermission = () => true;
    state.invoices.forEach((invoice) => { invoice.snapshot.issueDate = '2024-01-01'; });
    state.quotes.forEach((quote) => { quote.issueDate = '2024-01-01'; });
    state.projects.forEach((project) => { project.startDate = '2024-01-01'; });
    const invoice = state.invoices[0];
    invoice.snapshot.issueDate = '2026-03-31';
    invoice.payments.push({id:'later', amount:123, date:'2027-01-01', mode:'Cash'});
    const quote = state.quotes.find((item) => item.id === invoice.quoteId);
    quote.issueDate = '2026-03-01';
    state.projects[0].startDate = '2026-03-15';
    state.projects[1].startDate = '';
    businessReportPeriod = {preset:'custom', start:'2026-03-01', end:'2026-03-31'};
    return JSON.stringify({html:renderReports(), received:money(invoicePaymentTotals(invoice).received, invoice.snapshot.companyDetails.currency),
      inRange:dateInReportPeriod('2026-03-01', businessReportPeriod),
      outOfRange:dateInReportPeriod('2026-04-01', businessReportPeriod)});
  })()`, context));
  assert.equal(result.inRange, true);
  assert.equal(result.outOfRange, false);
  assert.match(result.html, /Total quotations: <strong>1<\/strong>/);
  assert.match(result.html, /Invoiced: <strong>1<\/strong> · Conversion: <strong>100%<\/strong>/);
  assert.match(result.html, /1 projects/);
  assert.ok(result.html.includes(result.received));
  assert.match(result.html, /including|not activity or balances as of the period end/);
});

test('custom report periods reject invalid dates and preserve explicit all-dates selection', () => {
  const context = appContext();
  vm.runInContext(`
    const form = (preset, start, end) => ({querySelector: (selector) => ({
      value: selector.includes('preset') ? preset : selector.includes('start') ? start : end
    })});
  `, context);
  assert.throws(() => vm.runInContext("readReportPeriod(form('custom','2026-02-30','2026-03-01'))", context), /valid date range/);
  assert.throws(() => vm.runInContext("readReportPeriod(form('custom','2026-03-02','2026-03-01'))", context), /valid date range/);
  assert.throws(() => vm.runInContext("readReportPeriod(form('all','',''), false)", context), /valid report period/);
  assert.equal(vm.runInContext("dateInReportPeriod('', readReportPeriod(form('all','','')))", context), true);
});

test('period controls populate presets, switch to custom dates, and apply to the correct report', () => {
  const context = appContext();
  vm.runInContext(`
    HTMLSelectElement = class {};
    HTMLInputElement = class {};
    HTMLFormElement = class {};
    permissionForInput = () => 'view.dashboard';
    hasPermission = () => true;
    let displayedView = '';
    showView = (view) => { displayedView = view; };
    const form = new HTMLFormElement();
    form.id = 'businessReportPeriodForm';
    form.hasAttribute = (name) => name === 'data-period-form';
    const preset = new HTMLSelectElement();
    preset.name = 'preset'; preset.value = 'last-year';
    const start = new HTMLInputElement(), end = new HTMLInputElement();
    start.name = 'start'; end.name = 'end'; start.value = end.value = '';
    for (const field of [preset, start, end]) field.closest = () => form;
    form.querySelector = (selector) => selector.includes('preset') ? preset : selector.includes('start') ? start : end;
    listeners.change[0]({target:preset});
  `, context);
  const expected = JSON.parse(vm.runInContext("JSON.stringify(reportPresetDates('last-year'))", context));
  assert.equal(vm.runInContext('start.value', context), expected.start);
  assert.equal(vm.runInContext('end.value', context), expected.end);
  vm.runInContext("start.value = '2020-01-01'; end.value = '2020-12-31'; listeners.change[0]({target:start}); listeners.submit[0]({target:form,preventDefault(){}})", context);
  assert.equal(vm.runInContext('preset.value', context), 'custom');
  assert.equal(vm.runInContext('businessReportPeriod.start', context), '2020-01-01');
  assert.equal(vm.runInContext('displayedView', context), 'reports');
  vm.runInContext("preset.value = 'all'; listeners.change[0]({target:preset}); listeners.submit[0]({target:form,preventDefault(){}})", context);
  assert.equal(vm.runInContext("businessReportPeriod.preset === 'all' && !start.required && !end.required", context), true);
});

test('welcome keeps setup available and opens it when connection needs a client ID', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    const setup = { open: false };
    const clientInput = { focus() { this.focused = true; } };
    document.getElementById = (id) => id === 'cloudSetup' ? setup : id === 'cloudClientId' ? clientInput : null;
    hasPermission = () => true;
    let syncCalled = false;
    syncDrive = () => { syncCalled = true; };
    const welcome = renderCloudAccess();
    handleAction({ dataset: { action: 'sync-drive' } });
  `, context);
  assert.match(vm.runInContext('welcome', context), /<details class="cloud-setup" id="cloudSetup"\s*>/);
  assert.match(vm.runInContext('welcome', context), /Continue with Google Drive/);
  assert.equal(vm.runInContext('setup.open && clientInput.focused && !syncCalled', context), true);
  assert.match(vm.runInContext('lastMessage', context), /client ID/);
  vm.runInContext(`state.settings.googleDriveClientId = 'example.apps.googleusercontent.com'; handleAction({ dataset: { action: 'sync-drive' } });`, context);
  assert.equal(vm.runInContext('syncCalled', context), true);
});

test('welcome exposes connection help when a desktop client secret is needed and disables connection offline', () => {
  const context = appContext({ desktop: true });
  vm.runInContext(`
    state = makeDefaultState();
    driveClientSecretRequired = true;
    navigator.onLine = false;
    const welcome = renderCloudAccess();
  `, context);
  assert.match(vm.runInContext('welcome', context), /id="cloudSetup" open/);
  assert.match(vm.runInContext('welcome', context), /id="cloudClientSecret"/);
  assert.match(vm.runInContext('welcome', context), /data-action="sync-drive" disabled/);
});

test('dashboard workflow explains invoice-linked and independent projects and respects navigation permissions', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    hasPermission = (permission) => permission !== 'view.invoices';
    const dashboard = renderDashboard();
  `, context);
  const dashboard = vm.runInContext('dashboard', context);
  const workflow = dashboard.match(/<section class="workflow-panel"[\s\S]*?<\/section>/)[0];
  assert.match(workflow, /Quotation[\s\S]*Invoice &amp; payments[\s\S]*Project/);
  assert.match(workflow, /choose Create project to link its current total and payments/);
  assert.match(workflow, /data-nav="quotes"/);
  assert.doesNotMatch(workflow, /data-nav="invoices"/);
  assert.match(workflow, /data-nav="projects"/);
});

test('invoice project creation prefills customer details and keeps payments on the invoice', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    hasPermission = () => true;
    const invoice = state.invoices.find((entry) => entry.quoteNumber === 'DEMO-01');
    driveHistoryReady = true;
    handleAction({ dataset: { action: 'create-project-from-invoice', invoiceId: invoice.id } });
    const formHtml = renderProjects();
  `, context);
  const html = vm.runInContext('formHtml', context);
  assert.match(html, /Linked to invoice DEMO-INV-01/);
  assert.match(html, /value="Sample Project 01"/);
  assert.match(html, /value="Sample Customer 01"/);
  assert.match(html, /value="Sample address 01"/);
  assert.match(html, /Payments are recorded on the linked invoice/);
  assert.doesNotMatch(html, /data-action="add-project-payment"/);

  context.HTMLFormElement = class {
    reportValidity() { return true; }
    querySelectorAll() { return []; }
  };
  context.FormData = class {
    constructor() { this.values = { name: 'New linked project', clientName: 'Customer', phone: '1234567890', status: 'planning', budget: '999999', estimatedCost: '500' }; }
    get(name) { return this.values[name] || ''; }
    has(name) { return Object.hasOwn(this.values, name); }
  };
  vm.runInContext(`
    const form = new HTMLFormElement();
    document.getElementById = (id) => id === 'projectForm' ? form : null;
    validateDateFields = () => true;
    saveProjectFromForm();
    const project = state.projects.find((item) => item.sourceInvoiceId === invoice.id);
  `, context);
  assert.equal(vm.runInContext('project.sourceInvoiceId === invoice.id', context), true);
  assert.equal(vm.runInContext('project.payments.length', context), 0);
  assert.equal(vm.runInContext('project.budget', context), 0);
  assert.equal(vm.runInContext('projectFinancials(project).received', context), vm.runInContext('invoicePaymentTotals(invoice).received', context));
  assert.equal(vm.runInContext('hydrateState(JSON.parse(JSON.stringify(state))).projects.find((item) => item.id === project.id).sourceInvoiceId', context),
    vm.runInContext('invoice.id', context));

  vm.runInContext(`handleAction({ dataset: { action: 'view-invoice-project', projectId: project.id } });`, context);
  assert.equal(vm.runInContext('projectSearch', context), 'DEMO-INV-01');
  assert.equal(vm.runInContext('filterProjects().length', context), 1);
  assert.equal(vm.runInContext('filterProjects()[0].id === project.id', context), true);
  vm.runInContext(`handleAction({ dataset: { action: 'create-project-from-invoice', invoiceId: invoice.id } });`, context);
  assert.match(vm.runInContext('lastMessage', context), /already has a linked project/);
});

test('linked project financials follow current invoice changes and reports separate currencies', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    hasPermission = () => true;
    const invoice = state.invoices.find((entry) => entry.quoteNumber === 'DEMO-01');
    invoice.snapshot.companyDetails.currency = 'USD';
    const project = state.projects[0];
    project.sourceInvoiceId = invoice.id;
    const original = projectFinancials(project);
    invoice.payments.push({ id: 'later', amount: 25, date: '2026-01-01', mode: 'Cash' });
    invoice.snapshot.items[0].rates[invoice.snapshot.presentationPackageId] += 500;
    const updated = projectFinancials(project);
    const statement = renderProjectInvoice(project);
    const groups = projectFinancialGroups(state.projects);
  `, context);
  assert.equal(vm.runInContext('updated.received - original.received', context), 25);
  assert.equal(vm.runInContext('updated.budget - original.budget', context), 500);
  assert.match(vm.runInContext('statement', context), /LINKED INVOICE[\s\S]*DEMO-INV-01/);
  assert.match(vm.runInContext('statement', context), /Cash/);
  assert.equal(vm.runInContext("groups.groups.has('USD') && groups.groups.has('INR')", context), true);
  assert.match(vm.runInContext('renderReports()', context), /<td>USD<\/td>/);
});

test('unavailable linked invoice financials are not replaced with the project ledger', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    const project = state.projects[0];
    project.sourceInvoiceId = state.invoices[0].id;
    hasPermission = (permission) => permission !== 'view.invoices';
    const hidden = projectFinancials(project);
    const restrictedList = renderProjectList([project]);
    hasPermission = () => true;
    project.sourceInvoiceId = 'missing-invoice';
    const missing = projectFinancials(project);
    const groups = projectFinancialGroups([project]);
    const unlinked = projectFinancials(state.projects[1]);
  `, context);
  assert.equal(vm.runInContext('hidden', context), null);
  assert.equal(vm.runInContext('missing', context), null);
  assert.equal(vm.runInContext('groups.unavailable', context), 1);
  assert.match(vm.runInContext('restrictedList', context), /financials unavailable/);
  assert.doesNotMatch(vm.runInContext('restrictedList', context), /Payment PDF/);
  assert.equal(vm.runInContext('unlinked.received', context), vm.runInContext('projectPaymentTotals(state.projects[1]).received', context));
});

test('duplicate invoice links from concurrent merges are visible and excluded from financial totals', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    hasPermission = () => true;
    const invoice = state.invoices[0];
    const first = state.projects[0];
    const second = state.projects[1];
    first.sourceInvoiceId = invoice.id;
    second.sourceInvoiceId = invoice.id;
    const finance = projectFinancialGroups([first, second]);
    const html = renderProjectList([first, second]);
  `, context);
  assert.equal(vm.runInContext('finance.unavailable', context), 2);
  assert.equal(vm.runInContext('finance.groups.size', context), 0);
  assert.match(vm.runInContext('html', context), /Multiple projects link to this invoice/);
  assert.doesNotMatch(vm.runInContext('html', context), /Payment PDF/);
  vm.runInContext('state.projects = state.projects.filter((entry) => entry.id !== second.id)', context);
  assert.equal(vm.runInContext('projectFinancials(first).invoice.id === invoice.id', context), true);
});

test('existing reset markers do not prevent normal merging', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const local = makeDefaultState();
    local.historyGeneration = 'old-marker';
    local.customers.push({ id: 'local-customer', phone: '123' });
    local.deletedQuoteIds.push('deleted-quote');
    const remote = makeSampleHistory(makeDefaultState());
    remote.historyGeneration = '';
    remote.quotes.push({ id: 'deleted-quote', updatedAt: '2020' });
    const merged = mergeDriveData(local, remote);
    const reverse = mergeDriveData(remote, local);
    return JSON.stringify({ count: merged.customers.length, local: merged.customers.some((customer) => customer.id === 'local-customer'), deleted: merged.quotes.some((quote) => quote.id === 'deleted-quote'), reverse: reverse.customers.length, sampleData: merged.sampleData });
  })()`, context));
  assert.equal(result.count, 11);
  assert.equal(result.local, true);
  assert.equal(result.deleted, false);
  assert.equal(result.reverse, 11);
  assert.equal(result.sampleData, true);
});

test('replacement uploads and verifies sample data and keeps the original state on upload failure', async () => {
  const context = appContext();
  vm.runInContext(`
    let remoteData = hydrateState(makeDefaultState());
    remoteData.customers.push({ id: 'old-customer', phone: '123', name: '', email: '', address: '', googleLocation: '', createdAt: '', updatedAt: '' });
    state = hydrateState(JSON.parse(JSON.stringify(remoteData)));
    driveHistoryReady = true;
    hasPermission = () => true;
    getDriveAccessToken = async () => 'token';
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'backup' });
    loadDriveBackup = async () => hydrateState(JSON.parse(JSON.stringify(remoteData)));
    let failUpload = true;
    uploadDriveFile = async (token, folder, name, contents) => {
      if (failUpload) throw new Error('upload failed');
      remoteData = JSON.parse(contents);
    };
  `, context);
  await vm.runInContext('replaceWithSampleData()', context);
  assert.equal(vm.runInContext('state.customers[0].id', context), 'old-customer');
  assert.match(vm.runInContext('lastMessage', context), /not confirmed/);
  vm.runInContext('failUpload = false; driveHistoryReady = true;', context);
  await vm.runInContext('replaceWithSampleData()', context);
  assert.equal(vm.runInContext('state.customers.length', context), 10);
  assert.equal(vm.runInContext('remoteData.customers.length', context), 10);
  assert.match(vm.runInContext('lastMessage', context), /replaced and verified/);
});

test('cancelling the final confirmation leaves business history untouched', async () => {
  const context = appContext();
  vm.runInContext(`
    state.customers.push({ id: 'old-customer', phone: '123' });
    driveHistoryReady = true;
    hasPermission = () => true;
    let confirmations = 0;
    window.confirm = () => ++confirmations === 1;
    getDriveAccessToken = async () => { throw new Error('must not start Drive replacement'); };
  `, context);
  await vm.runInContext('replaceWithSampleData()', context);
  assert.equal(vm.runInContext('confirmations', context), 2);
  assert.equal(vm.runInContext('state.customers[0].id', context), 'old-customer');
  assert.equal(vm.runInContext('driveHistoryReady', context), true);
});

test('connected session merges and saves records despite an old reset marker', async () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeDefaultState());
    state.historyGeneration = 'old-marker';
    state.customers.push({ id: 'local-customer', phone: '123' });
    driveHistoryReady = true;
    driveAccessToken = 'token';
    driveAccessTokenExpiresAt = Date.now() + 100000;
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'backup' });
    loadDriveBackup = async () => makeSampleHistory(makeDefaultState());
    let uploaded;
    uploadDriveFile = async (token, folder, name, contents) => { uploaded = JSON.parse(contents); };
  `, context);
  await vm.runInContext('persistDriveHistory()', context);
  assert.equal(vm.runInContext('uploaded.customers.length', context), 11);
  assert.equal(vm.runInContext("uploaded.customers.some((customer) => customer.id === 'local-customer')", context), true);
});

test('replacement waits for queued saves and reports an unverified upload as uncertain', async () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeDefaultState());
    state.customers.push({ id: 'old', phone: '123' });
    let remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
    driveHistoryReady = true;
    hasPermission = () => true;
    getDriveAccessToken = async () => 'token';
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'backup' });
    let loads = 0;
    loadDriveBackup = async () => {
      if (++loads === 2) throw new Error('verification failed');
      return hydrateState(JSON.parse(JSON.stringify(remoteData)));
    };
    uploadDriveFile = async (token, folder, name, contents) => { remoteData = JSON.parse(contents); };
    let releaseQueue;
    driveSaveQueue = new Promise((resolve) => { releaseQueue = resolve; });
  `, context);
  const replacement = vm.runInContext('replaceWithSampleData()', context);
  await Promise.resolve();
  assert.equal(vm.runInContext('remoteData.customers[0].id', context), 'old');
  vm.runInContext('releaseQueue()', context);
  await replacement;
  assert.equal(vm.runInContext('remoteData.customers.length', context), 10);
  assert.equal(vm.runInContext('state.customers[0].id', context), 'old');
  assert.equal(vm.runInContext('driveHistoryReady', context), false);
  assert.match(vm.runInContext('lastMessage', context), /Drive may have changed/);
});

function bulkDeleteContext() {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    let remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
    driveAccountEmail = 'admin@example.com';
    driveHistoryReady = true;
    getDriveAccessToken = async () => 'token';
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'backup' });
    loadDriveBackup = async () => hydrateState(JSON.parse(JSON.stringify(remoteData)));
    let uploads = 0;
    let confirmations = [];
    window.confirm = (message) => { confirmations.push(message); return true; };
    uploadDriveFile = async (token, folder, name, contents) => {
      uploads += 1;
      remoteData = JSON.parse(contents);
    };
  `, context);
  return context;
}

test('bulk invoice deletion warns about histories and verifies a durable tombstone', async () => {
  const context = bulkDeleteContext();
  vm.runInContext(`
    var selectedInvoice = state.invoices.find((invoice) => invoice.payments.length && invoice.versions.length > 1);
    var selectedId = selectedInvoice.id;
    var selectedQuoteId = selectedInvoice.quoteId;
    var paymentCount = selectedInvoice.payments.length;
    var versionCount = selectedInvoice.versions.length;
  `, context);
  await vm.runInContext("bulkDeleteDocuments('invoices', [selectedId])", context);
  assert.equal(vm.runInContext('uploads', context), 1);
  assert.equal(vm.runInContext('state.invoices.some((invoice) => invoice.id === selectedId)', context), false);
  assert.equal(vm.runInContext('remoteData.deletedInvoiceIds.includes(selectedId)', context), true);
  assert.equal(vm.runInContext('state.quotes.some((quote) => quote.id === selectedQuoteId)', context), true);
  assert.match(vm.runInContext('confirmations[0]', context), new RegExp(`${vm.runInContext('paymentCount', context)} payment\\(s\\), ${vm.runInContext('versionCount', context)} saved version`));
  assert.match(vm.runInContext('lastMessage', context), /deleted and verified/);
  assert.equal(vm.runInContext("state.activityLog.some((entry) => entry.action === 'deleted' && entry.entityId === selectedId)", context), true);
});

test('invoice tombstones survive hydration and both merge orders without blocking a new invoice ID', () => {
  const context = bulkDeleteContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const old = state.invoices[0];
    const local = hydrateState(JSON.parse(JSON.stringify(state)));
    const remote = hydrateState(JSON.parse(JSON.stringify(state)));
    local.deletedInvoiceIds.push(old.id);
    const reloaded = hydrateState(local);
    const replacement = JSON.parse(JSON.stringify(old));
    replacement.id = 'replacement-invoice';
    replacement.updatedAt = '9999-01-01T00:00:00.000Z';
    remote.invoices.push(replacement);
    const first = mergeDriveData(reloaded, remote);
    const second = mergeDriveData(remote, reloaded);
    return JSON.stringify({
      removedOnReload: !reloaded.invoices.some((entry) => entry.id === old.id),
      removedInBoth: !first.invoices.some((entry) => entry.id === old.id) && !second.invoices.some((entry) => entry.id === old.id),
      newInBoth: first.invoices.some((entry) => entry.id === replacement.id) && second.invoices.some((entry) => entry.id === replacement.id)
    });
  })()`, context));
  assert.deepEqual(result, { removedOnReload: true, removedInBoth: true, newInBoth: true });
});

test('bulk deletion preserves approved quotations, project-linked invoices and local recovery edits', async () => {
  const context = bulkDeleteContext();
  vm.runInContext(`
    var q = state.quotes[0];
    var i = state.invoices[0];
    q.approvals = [{ id: 'approved' }];
    state.projects[0].sourceInvoiceId = i.id;
  `, context);
  await vm.runInContext("bulkDeleteDocuments('quotes', [q.id])", context);
  assert.match(vm.runInContext('lastMessage', context), /Approved quotation/);
  await vm.runInContext("bulkDeleteDocuments('invoices', [i.id])", context);
  assert.match(vm.runInContext('lastMessage', context), /linked project/);
  vm.runInContext("state.projects[0].sourceInvoiceId = ''; invoiceEditRecovery[i.id] = { account: driveAccountEmail };", context);
  await vm.runInContext("bulkDeleteDocuments('invoices', [i.id])", context);
  assert.match(vm.runInContext('lastMessage', context), /local invoice edits/);
  vm.runInContext("q.approvals = []; storedQuoteEdits[q.id] = { account: driveAccountEmail };", context);
  await vm.runInContext("bulkDeleteDocuments('quotes', [q.id])", context);
  assert.match(vm.runInContext('lastMessage', context), /local quotation edits/);
  assert.equal(vm.runInContext('uploads + confirmations.length', context), 0);
});

test('bulk deletion requires edit permission before asking for confirmation', async () => {
  const context = bulkDeleteContext();
  vm.runInContext(`
    state.settings.roleAssignments = [{ email: driveAccountEmail, role: 'viewer' }];
    var selectedId = state.invoices[0].id;
  `, context);
  await vm.runInContext("bulkDeleteDocuments('invoices', [selectedId])", context);
  assert.equal(vm.runInContext('uploads + confirmations.length', context), 0);
  assert.match(vm.runInContext('lastMessage', context), /cannot delete/);
});

test('bulk quotation deletion leaves linked invoices and cancellation changes nothing', async () => {
  const context = bulkDeleteContext();
  vm.runInContext(`
    var invoice = state.invoices[0];
    var quoteId = invoice.quoteId;
    var invoiceId = invoice.id;
    window.confirm = (message) => { confirmations.push(message); return confirmations.length === 1; };
  `, context);
  await vm.runInContext("bulkDeleteDocuments('quotes', [quoteId])", context);
  assert.equal(vm.runInContext('uploads', context), 0);
  assert.equal(vm.runInContext('state.quotes.some((quote) => quote.id === quoteId)', context), true);
  assert.match(vm.runInContext('confirmations[0]', context), /1 linked invoice\(s\).*will remain/);
  vm.runInContext('window.confirm = () => true;', context);
  await vm.runInContext("bulkDeleteDocuments('quotes', [quoteId])", context);
  assert.equal(vm.runInContext('state.quotes.some((quote) => quote.id === quoteId)', context), false);
  assert.equal(vm.runInContext('state.invoices.some((entry) => entry.id === invoiceId)', context), true);
  assert.equal(vm.runInContext('remoteData.deletedQuoteIds.includes(quoteId)', context), true);
});

test('bulk deletion rejects changed remote records, new project links and changed permissions', async () => {
  for (const change of [
    "remoteData.invoices.find((entry) => entry.id === selectedId).payments.push({ id: 'new-payment', amount: 25, date: '2026-01-01', mode: 'Cash' })",
    "remoteData.projects[0].sourceInvoiceId = selectedId",
    "remoteData.settings.roleAssignments = [{ email: 'admin@example.com', role: 'viewer' }]; remoteData.settings.updatedAt = '9999-01-01'"
  ]) {
    const context = bulkDeleteContext();
    vm.runInContext(`var selectedId = state.invoices[0].id; ${change};`, context);
    await vm.runInContext("bulkDeleteDocuments('invoices', [selectedId])", context);
    assert.equal(vm.runInContext('uploads', context), 0, change);
    assert.equal(vm.runInContext('state.invoices.some((entry) => entry.id === selectedId)', context), true, change);
    assert.match(vm.runInContext('lastMessage', context), /No deletion was uploaded/);
  }
});

test('unverified deletion keeps local data and tombstone prevents resurrection after reconnect', async () => {
  const context = bulkDeleteContext();
  vm.runInContext(`
    var old = hydrateState(JSON.parse(JSON.stringify(state)));
    var selectedId = state.invoices[0].id;
    var originalLoad = loadDriveBackup;
    var loads = 0;
    loadDriveBackup = async (...args) => {
      if (++loads === 2) throw new Error('verification failed');
      return originalLoad(...args);
    };
  `, context);
  await vm.runInContext("bulkDeleteDocuments('invoices', [selectedId])", context);
  assert.equal(vm.runInContext('state.invoices.some((entry) => entry.id === selectedId)', context), true);
  assert.equal(vm.runInContext('driveHistoryReady', context), false);
  assert.match(vm.runInContext('lastMessage', context), /Drive may have changed/);
  assert.equal(vm.runInContext("mergeDriveData(old, hydrateState(remoteData)).invoices.some((entry) => entry.id === selectedId)", context), false);
});

test('bulk deletion waits for queued Drive saves before uploading', async () => {
  const context = bulkDeleteContext();
  vm.runInContext(`
    var selectedId = state.invoices[0].id;
    var releaseQueue;
    driveSaveQueue = new Promise((resolve) => { releaseQueue = resolve; });
  `, context);
  const deletion = vm.runInContext("bulkDeleteDocuments('invoices', [selectedId])", context);
  await Promise.resolve();
  assert.equal(vm.runInContext('uploads', context), 0);
  vm.runInContext('releaseQueue()', context);
  await deletion;
  assert.equal(vm.runInContext('uploads', context), 1);
});

test('remote deletion cannot discard local recovered edits or create a missing project invoice', () => {
  const context = bulkDeleteContext();
  vm.runInContext(`
    var id = state.invoices[0].id;
    var remote = hydrateState(JSON.parse(JSON.stringify(state)));
    remote.deletedInvoiceIds.push(id);
    invoiceEditRecovery[id] = { account: driveAccountEmail, snapshot: {} };
    var merged = mergeDriveData(state, remote);
  `, context);
  assert.throws(() => vm.runInContext('verifyPendingInvoiceChanges(state, merged, remote)', context), /local edits was deleted/);
  vm.runInContext('state.invoices = [];', context);
  assert.throws(() => vm.runInContext('verifyPendingInvoiceChanges(state, merged, remote)', context), /local edits was deleted/);
  vm.runInContext("state.projects[0].sourceInvoiceId = id; state.projects[0].updatedAt = '9999-01-01';", context);
  assert.throws(() => vm.runInContext('mergeDriveData(state, remote)', context), /project links to a deleted invoice/);
});

test('deleted quotations cannot erase approval history or recovered edits from another copy', () => {
  const context = bulkDeleteContext();
  vm.runInContext(`
    var q = state.quotes[0];
    var remote = hydrateState(JSON.parse(JSON.stringify(state)));
    remote.deletedQuoteIds.push(q.id);
    q.approvals = [{ id: 'approval' }];
  `, context);
  assert.throws(() => vm.runInContext('mergeDriveData(state, remote)', context), /approved and deleted/);
  vm.runInContext(`
    q.approvals = [];
    storedQuoteEdits[q.id] = { account: driveAccountEmail };
    var merged = mergeDriveData(state, remote);
  `, context);
  assert.throws(() => vm.runInContext('verifyPendingQuoteDeletions(merged)', context), /local edits was deleted/);
});

function syncContext() {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeDefaultState());
    state.historyGeneration = 'prior-reset';
    state.customers.push({ id: 'local-customer', phone: '123', updatedAt: '2021' });
    state.deletedQuoteIds.push('deleted-quote');
    let remoteData = makeSampleHistory(makeDefaultState());
    remoteData.historyGeneration = '';
    remoteData.quotes.push({ id: 'deleted-quote', updatedAt: '2020' });
    let uploads = 0;
    getDriveAccessToken = async () => 'token';
    driveApiRequest = async () => ({ email: 'admin@example.com' });
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'backup' });
    loadDriveBackup = async () => hydrateState(JSON.parse(JSON.stringify(remoteData)));
    uploadDriveFile = async (token, folder, name, contents) => {
      uploads += 1;
      remoteData = JSON.parse(contents);
    };
  `, context);
  return context;
}

test('sync merges local changes when the remote reset marker is missing', async () => {
  const context = syncContext();
  await vm.runInContext('syncDrive()', context);
  assert.equal(vm.runInContext('uploads', context), 1);
  assert.equal(vm.runInContext('state.customers.length', context), 11);
  assert.equal(vm.runInContext('remoteData.customers.length', context), 11);
  assert.equal(vm.runInContext("remoteData.quotes.some((quote) => quote.id === 'deleted-quote')", context), false);
  assert.equal(vm.runInContext('driveHistoryReady', context), true);
  assert.doesNotMatch(vm.runInContext('renderCloudAccess()', context), /Drive history needs review/);
});

test('failed sync retains local records and deletions', async () => {
  const context = syncContext();
  vm.runInContext(`uploadDriveFile = async () => { throw new Error('upload failed'); };`, context);
  await vm.runInContext('syncDrive()', context);
  assert.equal(vm.runInContext('driveHistoryReady', context), false);
  assert.equal(vm.runInContext("state.customers.some((customer) => customer.id === 'local-customer')", context), true);
  assert.equal(vm.runInContext("state.deletedQuoteIds.includes('deleted-quote')", context), true);
  assert.match(vm.runInContext('lastMessage', context), /upload failed/);
});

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
    ['library', /data-action="add-catalog-item"/],
    ['vendors', /data-ledger-vendor-form/]
  ]) {
    vm.runInContext(`handleAction({dataset:{action:'settings-section',settingsPage:${JSON.stringify(page)}}})`, context);
    assert.equal(vm.runInContext('shown', context), 'settings');
    const html = vm.runInContext('renderSettings()', context);
    assert.match(html, content);
    assert.match(html, new RegExp(`data-settings-page="${page}" aria-current="page"`));
    assert.match(html, /data-settings-panel hidden/);
  }
  for (const page of ['accounts']) {
    vm.runInContext(`handleAction({dataset:{action:'settings-section',settingsPage:${JSON.stringify(page)}}})`, context);
    assert.match(vm.runInContext('lastMessage', context), /Settings section is not available/);
  }
  assert.doesNotMatch(vm.runInContext('renderSettings()', context), /data-settings-page="accounts"/);
  vm.runInContext("currentView = 'catalog'", context);
  const adminCatalog = vm.runInContext('renderCatalog()', context);
  assert.match(adminCatalog, /data-action="add-catalog-item"/);
  assert.match(adminCatalog, /data-action="choose-catalog-csv"/);
  assert.match(adminCatalog, /data-action="download-catalog-sample"/);
  assert.doesNotMatch(adminCatalog, /<fieldset class="catalog-fields" disabled>/);
  vm.runInContext("driveHistoryReady = false; handleAction({dataset:{action:'settings-section',settingsPage:'drive'}})", context);
  assert.equal(vm.runInContext('settingsPage', context), 'drive');
  vm.runInContext("state.settings.roleAssignments = [{email:'admin@example.test',role:'viewer'}]", context);
  const viewerCatalog = vm.runInContext('renderCatalog()', context);
  assert.match(viewerCatalog, /<fieldset class="catalog-fields" disabled>/);
  assert.doesNotMatch(viewerCatalog, /data-action="add-catalog-item"/);
  assert.doesNotMatch(viewerCatalog, /data-action="choose-catalog-csv"/);
  assert.match(viewerCatalog, /data-action="export-catalog-csv"/);
});

test('Settings bookkeeping initializes opening balances once and offers account management to Admin', () => {
  const context = appContext();
  context.FormData = class {
    get(key) {
      return { openingDate: '2026-01-01', bank1Name: 'Primary bank', bank1Balance: '1234.56',
        bank2Name: 'Second bank', bank2Balance: '0', cashName: 'Petty cash', cashBalance: '50.25' }[key] || '';
    }
  };
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState(makeDefaultState());
    driveHistoryReady = true;
    currentView = 'settings';
    settingsPage = 'bookkeeping';
    let shown = '';
    showView = (view) => {shown = view;};
    const before = renderSettings();
    submitBookkeeping({dataset:{bookkeepingForm:'setup'},reportValidity:() => true});
    const saved = hydrateState(JSON.parse(JSON.stringify(state)));
    const after = renderSettings();
    const original = JSON.stringify(state.bookkeeping);
    submitBookkeeping({dataset:{bookkeepingForm:'setup'},reportValidity:() => true});
    return JSON.stringify({before,after,book:saved.bookkeeping,shown,
      unchanged:JSON.stringify(state.bookkeeping) === original,message:lastMessage});
  })()`, context));
  assert.match(result.before, /data-settings-page="bookkeeping" aria-current="page"/);
  assert.match(result.before, /data-bookkeeping-form="setup"/);
  assert.equal(result.shown, 'settings');
  assert.equal(result.book.openingDate, '2026-01-01');
  assert.deepEqual(result.book.accounts.map((account) => account.openingCents), [123456, 0, 5025]);
  assert.match(result.after, /data-bank-config-form/);
  assert.match(result.after, /Add bank account/);
  assert.match(result.after, /Primary bank/);
  assert.doesNotMatch(result.after, /data-bookkeeping-form="setup"/);
  assert.equal(result.unchanged, true);
  assert.match(result.message, /already set up/);
});

test('Settings opening balances respect bookkeeping permissions, connection and failed saves', () => {
  const context = appContext();
  context.FormData = class {
    get(key) { return { openingDate:'2026-01-01',bank1Name:'Bank 1',bank2Name:'Bank 2',cashName:'Cash',
      bank1Balance:'10',bank2Balance:'0',cashBalance:'0' }[key] || ''; }
  };
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState(makeDefaultState());
    settingsPage = 'bookkeeping';
    currentView = 'settings';
    driveHistoryReady = false;
    const offline = renderBookkeepingOpeningBalances();
    driveHistoryReady = true;
    saveState = () => false;
    submitBookkeeping({dataset:{bookkeepingForm:'setup'},reportValidity:() => true});
    const rollback = state.bookkeeping === null;
    hasPermission = (permission) => ['view.accounting','view.settings','settings.edit'].includes(permission);
    const viewer = renderBookkeepingOpeningBalances();
    hasPermission = (permission) => ['view.settings','settings.edit'].includes(permission);
    const hidden = renderSettings();
    handleAction({dataset:{action:'settings-section',settingsPage:'bookkeeping'}});
    return JSON.stringify({offline,rollback,viewer,hidden,message:lastMessage});
  })()`, context));
  assert.match(result.offline, /bookkeeping-setup-fields" disabled/);
  assert.equal(result.rollback, true);
  assert.doesNotMatch(result.viewer, /data-bookkeeping-form="setup"/);
  assert.doesNotMatch(result.hidden, /data-settings-page="bookkeeping"/);
  assert.match(result.message, /cannot view bookkeeping/);
});

test('bank configuration is hidden and rejected for a bookkeeping editor who is not Admin', async () => {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    driveAccountEmail = 'editor@example.test';
    state.settings.roleAssignments = [{email:driveAccountEmail,role:'sales'}];
    hasPermission = (permission) => permission === 'view.accounting' || permission === 'accounting.edit';
    driveHistoryReady = true;
  `, context);
  assert.doesNotMatch(vm.runInContext('renderBookkeepingOpeningBalances()',context),/data-bank-config-form/);
  await vm.runInContext("saveBankConfiguration({reportValidity:()=>true})",context);
  assert.match(vm.runInContext('lastMessage',context),/Only an Admin/);
});

test('export all library items preserves CSV text and all configured package rates', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState(makeDefaultState());
    driveHistoryReady = true;
    driveAccountEmail = 'viewer@example.test';
    state.settings.roleAssignments = [{email:driveAccountEmail,role:'viewer'}];
    state.settings.packages = [{id:'silver',name:'Silver'}, {id:'custom',name:'Custom'}];
    state.settings.items = [
      {id:'one',name:'Oak, "wardrobe"',description:'First line\\nSecond line',rates:{silver:1234.56,custom:9876.54}},
      {id:'two',name:'Shelf',description:'',rates:{silver:0,custom:50}}
    ];
    const before = JSON.stringify(state.settings.items);
    globalThis.Blob = class { constructor(parts) { this.text = parts.join(''); } };
    globalThis.URL = { createObjectURL: (blob) => { window.csv = blob.text; return 'blob:export'; }, revokeObjectURL() {} };
    document.createElement = () => ({click() {window.downloadName = this.download;}});
    handleAction({dataset:{action:'export-catalog-csv'}});
    const csv = window.csv;
    const imported = catalogItemsFromCsv(csv, state.settings.packages, []);
    const unchanged = JSON.stringify(state.settings.items) === before;
    state.settings.items = [];
    handleAction({dataset:{action:'export-catalog-csv'}});
    return JSON.stringify({csv,imported,unchanged,filename:window.downloadName,empty:catalogCsvRows(window.csv)});
  })()`, context));
  assert.equal(result.filename, 'line-item-library.csv');
  assert.equal(result.unchanged, true);
  assert.equal(result.imported.length, 2);
  assert.equal(result.imported[0].name, 'Oak, "wardrobe"');
  assert.equal(result.imported[0].description, 'First line\nSecond line');
  assert.deepEqual(result.imported.map((item) => item.rates), [
    { silver: 1234.56, custom: 9876.54 }, { silver: 0, custom: 50 }
  ]);
  assert.deepEqual(result.empty, [['name', 'description', 'rate_silver', 'rate_custom']]);
});

test('line item CSV sample uses configured packages and import rejects invalid or duplicate rows', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState(makeDefaultState());
    globalThis.Blob = class { constructor(parts) { this.text = parts.join(''); } };
    globalThis.URL = { createObjectURL: (blob) => { window.sampleCsv = blob.text; return 'blob:sample'; }, revokeObjectURL() {} };
    document.createElement = () => ({ click() {} });
    downloadCatalogSampleCsv();
    const packages = state.settings.packages;
    const headers = ['name', 'description', ...packages.map((entry) => 'rate_' + entry.id)];
    const row = ['Oak, bedroom', 'Built-in "wardrobe"', ...packages.map(() => '1200')];
    const toCsvRow = (cells) => cells.map((cell) => '"' + cell.replace(/"/g, '""') + '"').join(',');
    const imported = catalogItemsFromCsv([headers, row].map(toCsvRow).join('\\r\\n'), packages, []);
    let duplicateError = '';
    let missingRateError = '';
    try { catalogItemsFromCsv([headers, row, row].map(toCsvRow).join('\\n'), packages, []); }
    catch (error) { duplicateError = error.message; }
    try { catalogItemsFromCsv([headers, ['Missing price', '', ...packages.map(() => '')]].map(toCsvRow).join('\\n'), packages, []); }
    catch (error) { missingRateError = error.message; }
    return JSON.stringify({ sample: window.sampleCsv, headers, imported, duplicateError, missingRateError });
  })()`, context));
  assert.ok(result.headers.every((header) => result.sample.includes(header)));
  assert.equal(result.imported[0].name, 'Oak, bedroom');
  assert.equal(result.imported[0].description, 'Built-in "wardrobe"');
  assert.ok(result.imported[0].rates && Object.keys(result.imported[0].rates).length === result.headers.length - 2);
  assert.match(result.duplicateError, /duplicates an existing or imported item/);
  assert.match(result.missingRateError, /valid non-negative price/);
});

test('line item library supports adding and toggling a row into edit mode', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState(makeDefaultState());
    currentView = 'catalog';
    pageContent.querySelector = () => null;
    globalThis.CSS = { escape: (value) => value };
    showView = () => {};
    handleAction({dataset:{action:'add-catalog-item'}});
    const item = state.settings.items.find((entry) => entry.name === 'New line item');
    const editMarkup = renderCatalog();
    handleAction({dataset:{action:'done-catalog-item',catalogId:item.id}});
    const doneMarkup = renderCatalog();
    return JSON.stringify({item, editMarkup, doneMarkup});
  })()`, context));
  assert.ok(result.item);
  assert.match(result.editMarkup, new RegExp(`data-library-id="${result.item.id}"[^>]*value="New line item"[^>]*maxlength="120"[^>]*aria-label="Line item name"`));
  assert.doesNotMatch(result.editMarkup, new RegExp(`data-library-id="${result.item.id}"[^>]*readonly`));
  assert.match(result.doneMarkup, new RegExp(`data-library-id="${result.item.id}"[^>]*readonly`));
});

test('line item library renders names in case-insensitive natural alphabetical order', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState(makeDefaultState());
    state.settings.items = [
      { id: 'ten', name: 'Oak 10', description: '', rates: {} },
      { id: 'bedside', name: 'Bedside', description: '', rates: {} },
      { id: 'lowercase', name: 'wardrobe', description: '', rates: {} },
      { id: 'two', name: 'Oak 2', description: '', rates: {} }
    ];
    const markup = renderCatalog();
    return JSON.stringify({
      rowIds: [...markup.matchAll(/data-catalog-row="([^"]+)"/g)].map((match) => match[1]),
      storedIds: state.settings.items.map((item) => item.id)
    });
  })()`, context));

  assert.deepEqual(result.rowIds, ['bedside', 'two', 'ten', 'lowercase']);
  assert.deepEqual(result.storedIds, ['ten', 'bedside', 'lowercase', 'two']);
});

test('added lead stages survive reload and appear in the pipeline, filters and dashboard', () => {
  const context = appContext();
  context.FormData = class {
    constructor(form) { this.name = form.name; }
    get(key) { return key === 'stageName' ? this.name : ''; }
  };
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    addLeadStageFromForm({ name: 'Site <visit>' });
    const stage = state.settings.leadPipelineStages[0];
    state.leads[0].status = stage.id;
    state = hydrateState(JSON.parse(JSON.stringify(state)));
    leadStatusFilter = stage.id;
    editingLeadId = state.leads[0].id;
  `, context);

  assert.equal(vm.runInContext('filterLeads().length', context), 1);
  assert.equal(vm.runInContext('state.leads[0].status === stage.id', context), true);
  const leads = vm.runInContext('renderLeads()', context);
  assert.match(leads, /Site &lt;visit&gt;/);
  assert.doesNotMatch(leads, /Site <visit>/);
  assert.doesNotMatch(leads, /undefined \d+%/);
  assert.match(vm.runInContext('renderDashboard()', context), /Site &lt;visit&gt;/);
  assert.match(vm.runInContext('renderSettings()', context), /Lead pipeline stages/);
  assert.equal(vm.runInContext('leadStages().slice(-2).map((entry) => entry[0]).join(",")', context), 'converted,lost');
  vm.runInContext(`
    globalThis.Blob = class Blob { constructor(parts) { window.exportedWorkbook = parts.join(''); } };
    globalThis.URL = { createObjectURL: () => 'blob:test', revokeObjectURL() {} };
    document.createElement = () => ({ click() {}, remove() {} });
    document.body = { append() {} };
    exportLeadsToExcel();
  `, context);
  assert.match(vm.runInContext('window.exportedWorkbook', context), /Site &lt;visit&gt;/);
});

test('a lead can be saved in an added stage and then converted normally', () => {
  const context = appContext();
  context.HTMLFormElement = class {
    constructor() { this.elements = { namedItem: () => null }; }
    reportValidity() { return true; }
  };
  context.FormData = class {
    get(key) {
      return { name: 'Test Lead', phone: '1234567890', leadDate: '21/12/2026', status: 'lead-stage-visit-1' }[key] || '';
    }
  };
  vm.runInContext(`
    state = makeDefaultState();
    state.settings.leadPipelineStages = [{ id: 'lead-stage-visit-1', name: 'Site visit' }];
    editingLeadId = 'new';
    const form = new HTMLFormElement();
    document.getElementById = () => form;
    validateDateFields = () => true;
    saveLeadFromForm();
    const savedStatus = state.leads[0].status;
    convertLead(state.leads[0].id);
  `, context);
  assert.equal(vm.runInContext('savedStatus', context), 'lead-stage-visit-1');
  assert.equal(vm.runInContext('state.leads[0].status', context), 'converted');
  assert.ok(vm.runInContext('state.leads[0].convertedAt', context));
});

test('lead pipeline displays each stage once with accurate counts, shares and filter selection', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    state.settings.leadPipelineStages = [{id:'lead-stage-visit-1',name:'Site <visit>'}];
    state.leads = [{status:'new'},{status:'new'},{status:'new'},{status:'contacted'},{status:'lead-stage-visit-1'}]
      .map((lead)=>({...lead,updatedAt:'2026-12-21T12:00:00'}));
    leadStatusFilter = 'lead-stage-visit-1';
  `, context);
  const chart = vm.runInContext('renderLeadPipeline()', context);
  assert.match(chart, /<h2>5 leads<\/h2>/);
  assert.match(chart, /New: 3 of 5 leads \(60%\)/);
  assert.match(chart, /Contacted: 1 of 5 leads \(20%\)/);
  assert.match(chart, /Qualified: 0 of 5 leads \(0%\)/);
  assert.match(chart, /style="width:60%"/);
  assert.match(chart, /data-lead-filter="lead-stage-visit-1" aria-pressed="true"/);
  assert.match(chart, />Site &lt;visit&gt;<\/span>/);
  assert.equal([...chart.matchAll(/class="lead-pipeline-label">New<\/span>/g)].length, 1);
  assert.doesNotMatch(vm.runInContext('renderLeads()', context), /lead-stage-grid|lead-stage-card|status-pie/);
});

test('empty lead pipeline has zero counts and no invented or invalid percentages', () => {
  const context = appContext();
  const chart = vm.runInContext('state=makeDefaultState(); renderLeadPipeline()', context);
  assert.match(chart, /<h2>0 leads<\/h2>/);
  assert.match(chart, /Add your first lead/);
  assert.match(chart, /New: 0 of 0 leads \(0%\)/);
  assert.doesNotMatch(chart, /NaN|Infinity|undefined/);
});

function leadInsightsContext() {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    state.leads = [
      {id:'a1',salesperson:'alex',leadDate:'2026-12-01',status:'converted'},
      {id:'a2',salesperson:'alex',leadDate:'2026-12-21',status:'new'},
      {id:'b1',salesperson:'bea',leadDate:'2026-12-21',status:'converted'},
      {id:'old',salesperson:'',status:'new',createdAt:'2026-12-21T12:00:00'}
    ].map((lead)=>({name:lead.id,phone:'1234567890',email:'',project:'',googleLocation:'',notes:'',updatedAt:'2026-12-21T12:00:00',...lead}));
  `, context);
  return context;
}

test('lead filters combine inclusive dates, generated by, stage and search without narrowing chart conversion cohorts', () => {
  const context = leadInsightsContext();
  vm.runInContext("leadDateFrom='2026-12-21'; leadDateTo='2026-12-21'", context);
  assert.equal(vm.runInContext("filterLeads().map((lead)=>lead.id).join(',')", context), 'a2,b1,old');
  vm.runInContext("leadGeneratedByFilter='user:alex'; leadStatusFilter='converted'", context);
  assert.equal(vm.runInContext('filterLeads().length', context), 0);
  assert.equal(vm.runInContext("filterLeads({ignoreStage:true})[0].id", context), 'a2');
  assert.match(vm.runInContext('renderLeadPipeline()', context), /<h2>1 lead<\/h2>/);
  assert.match(vm.runInContext('renderSalesPerformance()', context), /<strong>0%<\/strong>/);
  vm.runInContext("leadStatusFilter=''; leadSearch='missing'", context);
  assert.equal(vm.runInContext('filterLeads().length', context), 0);
  assert.match(vm.runInContext('renderSalesPerformance()', context), /No leads available/);
  vm.runInContext("leadSearch=''; leadGeneratedByFilter='unassigned'", context);
  assert.equal(vm.runInContext("filterLeads()[0].id", context), 'old');
  const page = vm.runInContext('renderLeads()', context);
  assert.doesNotMatch(page, /name="source"|<th>Source<\/th>|create-project-from-lead/);
  assert.match(page, /<th>Date<\/th>/);
  assert.match(page, /Not recorded/);
  context.Blob = class { constructor(parts) { context.workbook = parts.join(''); } };
  context.URL = {createObjectURL:()=> 'blob:test',revokeObjectURL() {}};
  context.document.createElement = ()=>({click() {},remove() {}});
  context.document.body = {append() {}};
  vm.runInContext('exportLeadsToExcel()', context);
  assert.match(context.workbook, /<th>Date<\/th>/);
  assert.match(context.workbook, /21\/12\/2026/);
  assert.doesNotMatch(context.workbook, /Lead source|alex/);
});

test('sales performance counts generated and converted leads by creator and reports honest conversion rates', () => {
  const context = leadInsightsContext();
  const chart = vm.runInContext('renderSalesPerformance()', context);
  const rows = [...chart.matchAll(/<div class="sales-performance-row" role="listitem">([\s\S]*?)<\/div>/g)].map((match)=>match[1]);
  assert.equal(rows.length, 3);
  assert.match(rows[0], />alex<\/strong>/);
  assert.match(rows[0], /<strong>2<\/strong><small>Generated/);
  assert.match(rows[0], /<strong>1<\/strong><small>Converted/);
  assert.match(rows[0], /<strong>50%<\/strong><small>Conversion/);
  assert.match(chart, /<strong>100%<\/strong><small>Conversion/);
  assert.match(chart, /Not recorded/);
  assert.doesNotMatch(chart, /NaN|Infinity|undefined/);
});

test('advanced lead filters reject invalid ranges and unknown creators without replacing applied filters', () => {
  const context = leadInsightsContext();
  context.formValues = {generatedBy:'user:alex',dateFrom:'21/12/2026',dateTo:'21/12/2026'};
  context.FormData = class { get(key) { return context.formValues[key] || ''; } };
  context.filterForm = {reportValidity:()=>true};
  vm.runInContext("validateDateFields=()=>true; refreshLeadList=()=>{}; applyLeadFilters(filterForm)", context);
  assert.equal(vm.runInContext('leadDateFrom', context), '2026-12-21');
  assert.equal(vm.runInContext('leadGeneratedByFilter', context), 'user:alex');
  for (const values of [
    {generatedBy:'user:bea',dateFrom:'22/12/2026',dateTo:'21/12/2026'},
    {generatedBy:'user:bea',dateFrom:'31/02/2026',dateTo:''},
    {generatedBy:'user:missing',dateFrom:'',dateTo:''}
  ]) {
    context.formValues = values;
    vm.runInContext('applyLeadFilters(filterForm)', context);
    assert.equal(vm.runInContext('leadDateFrom', context), '2026-12-21');
    assert.equal(vm.runInContext('leadGeneratedByFilter', context), 'user:alex');
    assert.match(vm.runInContext('lastMessage', context), /valid date range|valid Generated by/);
  }
});

test('lead dates survive hydration and older leads use their creation dates without resetting them to today', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState({...makeDefaultState(),leads:[
      {id:'dated',status:'new',leadDate:'2026-12-01',createdAt:'2026-12-21T12:00:00'},
      {id:'legacy',status:'new',createdAt:'2026-11-10T12:00:00'}
    ]});
  `, context);
  assert.equal(vm.runInContext('state.leads[0].leadDate', context), '2026-12-01');
  assert.equal(vm.runInContext('state.leads[1].leadDate', context), '2026-11-10');
  assert.throws(()=>vm.runInContext("hydrateState({...state,leads:[{id:'bad',leadDate:'2026-02-31'}]})",context), /invalid date/);
});

test('lead creation uses the signed-in name and editing preserves the original generator', () => {
  const context = appContext();
  context.HTMLFormElement = class {
    constructor() { this.elements = { namedItem: () => null }; }
    reportValidity() { return true; }
    querySelector() { return null; }
  };
  context.formValues = { name: 'Test Lead', phone: '1234567890', leadDate: '21/12/2026', status: 'new', salesperson: 'forged.sales' };
  context.FormData = class {
    get(key) { return context.formValues[key] || ''; }
  };
  vm.runInContext(`
    state = makeDefaultState();
    driveAccountEmail = 'first@example.test';
    driveAccountName = 'first.sales';
    editingLeadId = 'new';
    const form = new HTMLFormElement();
    document.getElementById = () => form;
    validateDateFields = () => true;
    saveLeadFromForm();
    state = hydrateState(JSON.parse(JSON.stringify(state)));
  `, context);
  assert.equal(vm.runInContext('state.leads[0].salesperson', context), 'first.sales');
  assert.equal(vm.runInContext('state.leads[0].leadDate', context), '2026-12-21');
  assert.match(vm.runInContext('renderLeadList()', context), /first\.sales/);
  context.formValues.notes = 'Edited by another user';
  vm.runInContext(`
    driveAccountName = 'second.sales';
    driveAccountEmail = 'second@example.test';
    state.settings.salesExecutives = ['forged.sales'];
    state.leads[0].source = 'Legacy source';
    editingLeadId = state.leads[0].id;
    saveLeadFromForm();
  `, context);
  assert.equal(vm.runInContext('state.leads[0].salesperson', context), 'first.sales');
  assert.equal(vm.runInContext('state.leads[0].notes', context), 'Edited by another user');
  assert.equal(vm.runInContext('state.leads[0].source', context), 'Legacy source');
  context.formValues.leadDate = '20/12/2026';
  for (const previous of ['Legacy generator', '']) {
    context.previousGenerator = previous;
    vm.runInContext(`
      state.leads[0].salesperson = previousGenerator;
      editingLeadId = state.leads[0].id;
      saveLeadFromForm();
    `, context);
    assert.equal(vm.runInContext('state.leads[0].salesperson', context), previous);
  }
  assert.equal(vm.runInContext('state.leads[0].leadDate', context), '2026-12-20');
  context.formValues.leadDate = '31/02/2026';
  vm.runInContext('editingLeadId=state.leads[0].id; saveLeadFromForm()', context);
  assert.equal(vm.runInContext('state.leads[0].leadDate', context), '2026-12-20');
  assert.match(vm.runInContext('lastMessage', context), /valid date for the lead/);
});

test('Sales can add, update and clear a valid follow-up date without changing other lead fields', () => {
  const context = appContext();
  context.HTMLFormElement = class {
    constructor() {
      this.elements = {namedItem:()=>null};
      this.dataset = {};
      this.date = {value:'',setCustomValidity(message) { this.error = message; },reportValidity() { return !this.error; }};
    }
    querySelector() { return null; }
    querySelectorAll() { return [this.date]; }
    reportValidity() { return true; }
  };
  context.formValues = {name:'Field Lead',phone:'1234567890',status:'new',
    googleLocation:'https://www.google.com/maps/search/?api=1&query=12.971599,77.594566',followUpDate:'31/02/2026'};
  context.FormData = class { get(key) { return context.formValues[key] || ''; } };
  vm.runInContext(`
    state = makeDefaultState();
    window.quoteStudioWebEnabled = true;
    roleForSettings = () => 'sales';
    hasPermission = () => true;
    driveAccountName = 'sales.user';
    const form = new HTMLFormElement();
    document.getElementById = () => form;
    form.date.value = '31/02/2026';
    saveLeadFromForm('data:image/jpeg;base64,AAAA');
  `,context);
  assert.equal(vm.runInContext('state.leads.length',context),0);
  context.formValues.followUpDate = '28/02/2026';
  vm.runInContext("form.date.value = '28/02/2026'; saveLeadFromForm('data:image/jpeg;base64,AAAA')",context);
  assert.equal(vm.runInContext('state.leads[0].followUpDate',context),'2026-02-28');
  const name = vm.runInContext('state.leads[0].name',context);
  context.formValues.followUpDate = '29/02/2028';
  vm.runInContext("form.dataset.leadId = state.leads[0].id; form.date.value = '29/02/2028'; updateSalesLeadFollowUp(form)",context);
  assert.equal(vm.runInContext('state.leads[0].followUpDate',context),'2028-02-29');
  context.formValues.followUpDate = '31/02/2026';
  vm.runInContext("form.date.value = '31/02/2026'; updateSalesLeadFollowUp(form)",context);
  assert.equal(vm.runInContext('state.leads[0].followUpDate',context),'2028-02-29');
  context.formValues.followUpDate = '';
  vm.runInContext("form.date.value = ''; updateSalesLeadFollowUp(form)",context);
  assert.equal(vm.runInContext('state.leads[0].followUpDate',context),'');
  assert.equal(vm.runInContext('state.leads[0].name',context),name);
  context.formValues.followUpDate = '01/03/2026';
  vm.runInContext("form.date.value = '01/03/2026'; state.leads[0].status = 'converted'; updateSalesLeadFollowUp(form)",context);
  assert.equal(vm.runInContext('state.leads[0].followUpDate',context),'');
  assert.match(vm.runInContext('lastMessage',context),/cannot be changed/);
  vm.runInContext("state.leads[0].status = 'new'; saveState = () => false; updateSalesLeadFollowUp(form)",context);
  assert.equal(vm.runInContext('state.leads[0].followUpDate',context),'');
});

test('adding lead stages rejects duplicate names and rolls back an unsuccessful local save', () => {
  const context = appContext();
  context.FormData = class {
    constructor(form) { this.name = form.name; }
    get() { return this.name; }
  };
  vm.runInContext(`
    addLeadStageFromForm({ name: ' converted ' });
    addLeadStageFromForm({ name: 'Site Visit' });
    addLeadStageFromForm({ name: ' site visit ' });
  `, context);
  assert.equal(vm.runInContext('state.settings.leadPipelineStages.length', context), 1);
  assert.match(vm.runInContext('lastMessage', context), /already exists/);
  vm.runInContext(`
    const previousUpdatedAt = state.settings.updatedAt;
    saveState = () => false;
    addLeadStageFromForm({ name: 'Follow up' });
  `, context);
  assert.equal(vm.runInContext('state.settings.leadPipelineStages.length', context), 1);
  assert.equal(vm.runInContext('state.settings.updatedAt === previousUpdatedAt', context), true);
});

test('deleting custom and standard stages moves only their leads to New', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    state.settings.leadPipelineStages = [{ id: 'lead-stage-visit-1', name: 'Site visit' }];
    state.leads[0].status = 'lead-stage-visit-1';
    state.leads[1].status = 'contacted';
    state.leads[2].status = 'converted';
    const updatedAt = state.leads[0].updatedAt;
    leadStatusFilter = 'lead-stage-visit-1';
    removeLeadStage('lead-stage-visit-1');
    removeLeadStage('contacted');
    const reloaded = hydrateState(JSON.parse(JSON.stringify(state)));
  `, context);

  assert.equal(vm.runInContext('state.leads[0].status', context), 'new');
  assert.equal(vm.runInContext('state.leads[1].status', context), 'new');
  assert.equal(vm.runInContext('state.leads[2].status', context), 'converted');
  assert.equal(vm.runInContext('state.leads[0].updatedAt === updatedAt', context), true);
  assert.equal(vm.runInContext('leadStatusFilter', context), '');
  assert.equal(vm.runInContext('leadStages(reloaded.settings).some(([id]) => id === "contacted" || id === "lead-stage-visit-1")', context), false);
  assert.equal(vm.runInContext('reloaded.leads[0].status', context), 'new');
  const html = vm.runInContext('renderSettings()', context);
  for (const id of ['new', 'converted', 'lost']) assert.doesNotMatch(html, new RegExp(`data-lead-stage-id="${id}"`));
  assert.match(html, /data-lead-stage-id="qualified"/);
});

test('stage deletion protects required stages, respects cancellation and rolls back failed local saves', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    state.leads[0].status = 'qualified';
    const before = JSON.stringify(state);
    removeLeadStage('new');
    removeLeadStage('converted');
    removeLeadStage('lost');
    window.confirm = () => false;
    removeLeadStage('qualified');
  `, context);
  assert.equal(vm.runInContext('JSON.stringify(state) === before', context), true);
  vm.runInContext(`
    window.confirm = () => true;
    saveState = () => false;
    removeLeadStage('qualified');
  `, context);
  assert.equal(vm.runInContext('JSON.stringify(state) === before', context), true);
});

test('stage deletion requires settings permission even when invoked directly from the UI', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    hasPermission = () => false;
    handleAction({ dataset: { action: 'remove-lead-stage', leadStageId: 'contacted' } });
  `, context);
  assert.equal(vm.runInContext('state.settings.deletedLeadPipelineStageIds.length', context), 0);
  assert.match(vm.runInContext('lastMessage', context), /does not have permission/);
});

test('deleted stages remain deleted when stale Drive data merges and preserve newer lead details', async () => {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    state.settings.leadPipelineStages = [{ id: 'lead-stage-visit-1', name: 'Site visit' }];
    state.leads[0].status = 'lead-stage-visit-1';
    const remote = hydrateState(JSON.parse(JSON.stringify(state)));
    remote.leads[0].notes = 'Newer remote details';
    remote.leads[0].updatedAt = '9999-01-01';
    removeLeadStage('lead-stage-visit-1');
    const forward = hydrateState(mergeDriveData(state, remote));
    const reverse = hydrateState(mergeDriveData(remote, state));
    driveHistoryReady = true;
    driveAccessToken = 'token';
    driveAccessTokenExpiresAt = Date.now() + 100000;
    let uploaded;
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'backup' });
    loadDriveBackup = async () => remote;
    uploadDriveFile = async (token, folder, name, contents) => { uploaded = JSON.parse(contents); };
    clearSyncedInvoiceRecovery = () => {};
  `, context);

  for (const copy of ['forward', 'reverse']) {
    assert.equal(vm.runInContext(`${copy}.leads.find((lead) => lead.id === remote.leads[0].id).status`, context), 'new');
    assert.equal(vm.runInContext(`${copy}.leads.find((lead) => lead.id === remote.leads[0].id).notes`, context), 'Newer remote details');
    assert.equal(vm.runInContext(`leadStages(${copy}.settings).some(([id]) => id === 'lead-stage-visit-1')`, context), false);
  }
  await vm.runInContext('persistDriveHistory()', context);
  assert.equal(vm.runInContext('uploaded.leads.find((lead) => lead.id === remote.leads[0].id).status', context), 'new');
  assert.equal(vm.runInContext('uploaded.leads.find((lead) => lead.id === remote.leads[0].id).notes', context), 'Newer remote details');
  assert.equal(vm.runInContext('hydrateState(uploaded).settings.deletedLeadPipelineStageIds.includes("lead-stage-visit-1")', context), true);
});

test('a remote stage deletion updates the active session after a Drive save', async () => {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    state.leads[0].status = 'qualified';
    const remote = hydrateState(JSON.parse(JSON.stringify(state)));
    remote.settings.deletedLeadPipelineStageIds = ['qualified'];
    leadStatusFilter = 'qualified';
    driveHistoryReady = true;
    driveAccessToken = 'token';
    driveAccessTokenExpiresAt = Date.now() + 100000;
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'backup' });
    loadDriveBackup = async () => hydrateState(remote);
    uploadDriveFile = async () => {};
    clearSyncedInvoiceRecovery = () => {};
  `, context);
  await vm.runInContext('persistDriveHistory()', context);
  assert.equal(vm.runInContext('state.leads[0].status', context), 'new');
  assert.equal(vm.runInContext('leadStatusFilter', context), '');
  assert.equal(vm.runInContext('leadStages().some(([id]) => id === "qualified")', context), false);
});

test('a deleted stage name can be added again without restoring its old leads', () => {
  const context = appContext();
  context.FormData = class { constructor(form) { this.name = form.name; } get() { return this.name; } };
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    state.leads[0].status = 'contacted';
    const stale = hydrateState(JSON.parse(JSON.stringify(state)));
    removeLeadStage('contacted');
    addLeadStageFromForm({ name: 'Contacted' });
    const merged = hydrateState(mergeDriveData(state, stale));
  `, context);
  assert.equal(vm.runInContext('leadStages(merged.settings).filter(([, label]) => label === "Contacted").length', context), 1);
  assert.equal(vm.runInContext('merged.leads.find((lead) => lead.id === stale.leads[0].id).status', context), 'new');
});

test('Drive saves merge independently added pipeline stages without resetting lead statuses', async () => {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    state.settings.leadPipelineStages = [{ id: 'lead-stage-local-1', name: 'Local stage' }];
    state.leads[0].status = 'lead-stage-local-1';
    const remote = hydrateState(JSON.parse(JSON.stringify(state)));
    remote.settings.leadPipelineStages = [{ id: 'lead-stage-remote-2', name: 'Remote stage' }];
    remote.leads[0].status = 'lead-stage-remote-2';
    remote.leads[0].updatedAt = '9999-01-01';
    driveHistoryReady = true;
    driveAccessToken = 'token';
    driveAccessTokenExpiresAt = Date.now() + 100000;
    let uploaded;
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'backup' });
    loadDriveBackup = async () => remote;
    uploadDriveFile = async (token, folder, name, contents) => { uploaded = JSON.parse(contents); };
    clearSyncedInvoiceRecovery = () => {};
  `, context);
  await vm.runInContext('persistDriveHistory()', context);
  assert.equal(vm.runInContext('uploaded.settings.leadPipelineStages.length', context), 2);
  assert.equal(vm.runInContext('state.settings.leadPipelineStages.length', context), 2);
  assert.equal(vm.runInContext('hydrateState(uploaded).leads[0].status', context), 'lead-stage-remote-2');
  assert.throws(() => vm.runInContext(`
    const invalid = JSON.parse(JSON.stringify(uploaded));
    invalid.settings.leadPipelineStages = [];
    hydrateState(invalid);
  `, context), /missing pipeline stage/);
});

test('conflicting concurrent lead stage names are surfaced rather than silently discarded', () => {
  const context = appContext();
  assert.throws(() => vm.runInContext(`
    mergeLeadPipelineStages(
      [{ id: 'lead-stage-one-1', name: 'Site visit' }],
      [{ id: 'lead-stage-two-2', name: 'site visit' }]
    );
  `, context), /duplicate IDs or names/);
});

test('sample history has linked fictional records, versions and coherent balances while preserving settings', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const base = makeDefaultState();
    base.nextSequence = 99;
    base.nextInvoiceSequence = 31;
    base.settings.companyName = 'Kept company';
    base.settings.invoiceTeam = {revision:'team',ancestors:[],employees:[{id:'sample-person',name:'Sample Engineer',phone:'1234567890'}],roles:[{id:'sample-role',name:'Site Engineer'}]};
    base.settings.items.push({ id: 'custom-item', name: 'Kept item', rates: { silver: 37 } });
    base.hrEvents = normalizeHrEvents([{id:'legacy-employee',kind:'employee',key:'employee-1',previousId:'',
      at:'',actor:'',actorEmail:'',data:{name:'Legacy Employee',phone:'1234567890',code:'E01',
        designation:'',grossPaise:1000,active:true,autoDeduct:false}}]);
    base.quotes.push({ id: 'old' });
    const sample = makeSampleHistory(base);
    state = sample;
    return JSON.stringify({
      counts: [sample.customers.length, sample.quotes.length, sample.invoices.length, sample.leads.length, sample.projects.length],
      uniquePhones: new Set(sample.customers.map((customer) => customer.phone)).size,
      validPhones: sample.customers.every((customer) => /^[0-9]{10}$/.test(customer.phone)),
      generatedBy: sample.leads.every((lead) => Boolean(lead.salesperson)),
      leadDates: sample.leads.every((lead) => validAccountingDate(lead.leadDate)),
      linked: sample.invoices.every((invoice) => customerForDocument(invoice.snapshot) && sample.quotes.some((quote) => quote.id === invoice.quoteId)),
      projectsLinked: sample.projects.filter((project) => project.sourceLeadId).every((project) => sample.leads.some((lead) => lead.id === project.sourceLeadId)),
      versions: sample.invoices.filter((invoice) => invoice.versions.length > 1).length,
      escalation: sample.invoices.every((invoice) => invoice.snapshot.escalation[0].employeeId === 'sample-person'
        && invoice.versions.every((version) => version.snapshot.escalation[0].roleId === 'sample-role')),
      payments: sample.invoices.some((invoice) => invoicePaymentTotals(invoice).due > 0) && sample.invoices.some((invoice) => invoicePaymentTotals(invoice).due === 0),
      accountingEntries: sample.accountingEntries.length,
      legacyHrRecords: sample.hrEvents.length,
      company: sample.settings.companyName, library: sample.settings.items.some((item) => item.id === 'custom-item' && item.rates.silver === 37), sequence: sample.nextSequence,
      invoiceSequence: sample.nextInvoiceSequence, old: sample.quotes.some((quote) => quote.id === 'old')
    });
  })()`, context));
  assert.deepEqual(result.counts, [10, 13, 10, 10, 10]);
  assert.equal(result.generatedBy, true);
  assert.equal(result.leadDates, true);
  assert.equal(result.uniquePhones, 10);
  assert.equal(result.validPhones, true);
  assert.ok(result.linked && result.projectsLinked && result.payments);
  assert.equal(result.accountingEntries, 0);
  assert.equal(result.legacyHrRecords, 1);
  assert.equal(result.versions, 3);
  assert.equal(result.escalation, true);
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
    const html = renderReports();
    businessReportTab = 'projects';
    return JSON.stringify({ usd: groups.get('USD'), inrCount: groups.get('INR').count, html, projects: renderReports() });
  })()`, context));
  assert.equal(result.usd.count, 1);
  assert.equal(result.usd.invoiceTotal, 1300000);
  assert.equal(result.inrCount, 9);
  assert.doesNotMatch(result.html, /Invoice sales, payments and balances|Customer-wise sales|Invoiced:|Sample Customer 01/);
  assert.match(result.html, /Quotation pipeline and conversion/);
  assert.doesNotMatch(result.html, /Project work and balances/);
  assert.match(result.projects, /Project work and balances/);
  assert.match(result.projects, /<th>Value of work done<\/th><th>Advance held<\/th><th>Payment pending<\/th>/);
});

test('report tabs switch sections and reject inaccessible sections', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    driveHistoryReady = true;
    hasPermission = (permission) => permission !== 'view.customers';
    handleAction({ dataset: { action: 'business-report-tab', reportTab: 'projects' } });
  `, context);
  let html = vm.runInContext('renderReports()', context);
  assert.match(html, /data-report-tab="projects" aria-pressed="true"/);
  assert.match(html, /Project work and balances/);
  assert.doesNotMatch(html, /data-report-tab="customers"|Customer-wise sales and balances/);
  vm.runInContext("handleAction({ dataset: { action: 'business-report-tab', reportTab: 'customers' } })", context);
  html = vm.runInContext('renderReports()', context);
  assert.match(html, /data-report-tab="invoices" aria-pressed="true"/);
  assert.doesNotMatch(html, /Customer-wise sales and balances/);
});

test('Leads precedes Customers in the main navigation', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const navigation = html.match(/<nav class="navigation"[\s\S]*?<\/nav>/)[0];
  assert.match(navigation, /data-nav="leads"[\s\S]*?<\/button>\s*<button[^>]*data-nav="customers"/);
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
    businessReportTab = 'invoices';
    const invoicesHtml = renderReports();
    businessReportTab = 'quotations';
    const quotesHtml = renderReports();
    businessReportTab = 'projects';
    return JSON.stringify({invoicesHtml, quotesHtml, projectsHtml:renderReports(), received:money(invoicePaymentTotals(invoice).received, invoice.snapshot.companyDetails.currency),
      inRange:dateInReportPeriod('2026-03-01', businessReportPeriod),
      outOfRange:dateInReportPeriod('2026-04-01', businessReportPeriod)});
  })()`, context));
  assert.equal(result.inRange, true);
  assert.equal(result.outOfRange, false);
  assert.match(result.quotesHtml, /Total quotations: <strong>1<\/strong>/);
  assert.match(result.quotesHtml, /Invoiced: <strong>1<\/strong> · Conversion: <strong>100%<\/strong>/);
  assert.match(result.projectsHtml, /1 projects/);
  assert.ok(result.invoicesHtml.includes(result.received));
  assert.match(result.invoicesHtml, /including|not activity or balances as of the period end/);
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
  const overview = dashboard.match(/<section class="workflow-overview"[\s\S]*?<\/section>/)[0];
  const workflow = dashboard.match(/<section class="workflow-panel"[\s\S]*?<\/section>/)[0];
  assert.ok(dashboard.indexOf('class="workflow-overview"') < dashboard.indexOf('aria-label="Workspace summary"'));
  assert.doesNotMatch(overview, /From idea to interior|lead or independently/);
  assert.match(overview, /Quotation[\s\S]*Invoice &amp; payments[\s\S]*Project delivery/);
  assert.ok(dashboard.indexOf('aria-label="Workspace summary"') < dashboard.indexOf('class="workflow-panel"'));
  assert.match(dashboard, /<details class="dashboard-extra">\s*<summary>Recent quotations and workflow<\/summary>[\s\S]*<section class="workflow-panel"/);
  assert.match(workflow, /Quotation[\s\S]*Invoice &amp; payments[\s\S]*Project/);
  assert.match(workflow, /Open an invoice and choose Create project to track its work/);
  assert.match(workflow, /data-nav="quotes"/);
  assert.doesNotMatch(workflow, /data-nav="invoices"/);
  assert.match(workflow, /data-nav="projects"/);
});

test('dashboard charts show invoice payment states and respect module permissions', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    state.projects = [];
    state.invoices = state.invoices.slice(0, 5);
    state.invoices.forEach((invoice) => { invoice.payments = []; });
    const zero = state.invoices[0].snapshot;
    zero.items[0].rate = 0;
    zero.items[0].rates[zero.presentationPackageId] = 0;
    const partialTotal = invoicePaymentTotals(state.invoices[2]).invoiceTotal;
    const paidTotal = invoicePaymentTotals(state.invoices[3]).invoiceTotal;
    const overpaidTotal = invoicePaymentTotals(state.invoices[4]).invoiceTotal;
    state.invoices[2].payments = [{ amount: partialTotal / 2 }];
    state.invoices[3].payments = [{ amount: paidTotal }];
    state.invoices[4].payments = [{ amount: overpaidTotal + 1 }];
  `, context);
  const dashboard = vm.runInContext('renderDashboard()', context);
  const invoices = dashboard.match(/<article class="dashboard-chart-card">[\s\S]*?<h2>Invoice payment status<\/h2>[\s\S]*?<\/article>/)[0];
  assert.match(invoices, /No payment<\/span><strong>2<\/strong>/);
  assert.match(invoices, /Part paid<\/span><strong>1<\/strong>/);
  assert.match(invoices, /Paid<\/span><strong>2<\/strong>/);
  assert.match(dashboard, /<h2>Spending by ledger<\/h2>/);
  assert.doesNotMatch(dashboard, /Saved quote value|Package values are alternatives/);
  assert.match(dashboard, /Customers<\/div><div class="stat-value">10/);
  vm.runInContext("hasPermission = (permission) => !['view.invoices', 'view.customers'].includes(permission)", context);
  const restricted = vm.runInContext('renderDashboard()', context);
  assert.doesNotMatch(restricted, /Invoice payment status|class="stat-label">Invoices|class="stat-label">Customers/);
});

test('empty dashboard visualizations remain readable and contain no invalid values', () => {
  const context = appContext();
  vm.runInContext('state = makeDefaultState(); state.settings.items = []', context);
  const dashboard = vm.runInContext('renderDashboard()', context);
  assert.match(dashboard, /Quotation overview/);
  assert.match(dashboard, /No payment<\/span><strong>0<\/strong>/);
  assert.match(dashboard, /0\/0/);
  assert.doesNotMatch(dashboard, /NaN|Infinity|undefined/);
});

test('dashboard surfaces bookkeeping calculation errors instead of showing invented totals', () => {
  const context = appContext();
  vm.runInContext(`state = makeDefaultState(); state.bookkeeping = normalizeBookkeeping({
    version: 1, openingDate: '9999-01-01', currency: 'INR',
    accounts: [{id:'bank1',name:'Bank 1',openingCents:0}, {id:'bank2',name:'Bank 2',openingCents:0},
      {id:'cash',name:'Cash',openingCents:0}], entries: []
  })`, context);
  const dashboard = vm.runInContext('renderDashboard()', context);
  assert.match(dashboard, /role="alert">Choose an end date on or after the bookkeeping opening date/);
});

test('invoice project creation prefills customer details and keeps payments on the invoice', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    hasPermission = () => true;
    const invoice = state.invoices.find((entry) => entry.quoteNumber === 'DEMO-08');
    driveHistoryReady = true;
    handleAction({ dataset: { action: 'create-project-from-invoice', invoiceId: invoice.id } });
    const formHtml = renderProjects();
  `, context);
  const html = vm.runInContext('formHtml', context);
  assert.match(html, /Linked to invoice DEMO-INV-08/);
  assert.match(html, /Project name \(from invoice\)[\s\S]*?value="Sample Project 08" readonly/);
  assert.match(html, /Client name \(from invoice\)[\s\S]*?value="Sample Customer 08" readonly/);
  assert.match(html, /value="Sample address 08"/);
  assert.match(html, /Taken automatically from the linked invoice/);
  assert.match(html, /name="progressMilestone"[\s\S]*data-work-percent="40"[\s\S]*data-action="add-project-progress"/);
  assert.doesNotMatch(html.match(/<form id="projectForm"[\s\S]*<\/form>/)[0], /data-action="add-project-payment"/);
  assert.match(html, /Estimated project cost \(INR\) \*[\s\S]*name="estimatedCost"[^>]*required/);

  context.HTMLFormElement = class {
    constructor() {
      const fields = { progressMilestone: 'P2', progressPercent: '45', progressDate: vm.runInContext('dateInputValue(localDateString())', context), progressNote: 'Materials on site' };
      this.elements = { namedItem: (name) => name in fields ? { value: fields[name] } : null };
    }
    reportValidity() { return true; }
    querySelectorAll() { return []; }
  };
  context.FormData = class {
    constructor() { this.values = { name: 'New linked project', clientName: 'Customer', phone: '1234567890', budget: '999999', estimatedCost: context.estimateInput }; }
    get(name) { return this.values[name] || ''; }
    has(name) { return Object.hasOwn(this.values, name); }
  };
  context.estimateInput = '';
  vm.runInContext(`
    const form = new HTMLFormElement();
    document.getElementById = (id) => id === 'projectForm' ? form : null;
    validateDateFields = () => true;
    saveProjectFromForm();
  `, context);
  assert.match(vm.runInContext('lastMessage', context), /estimated project cost/);
  assert.equal(vm.runInContext('state.projects.some((item) => item.sourceInvoiceId === invoice.id)', context), false);
  context.estimateInput = '-1';
  vm.runInContext('saveProjectFromForm()', context);
  assert.equal(vm.runInContext('state.projects.some((item) => item.sourceInvoiceId === invoice.id)', context), false);
  context.estimateInput = '12345.67';
  vm.runInContext(`
    saveProjectFromForm();
    const project = state.projects.find((item) => item.sourceInvoiceId === invoice.id && !item.payments.length);
  `, context);
  assert.equal(vm.runInContext('project.name === invoice.snapshot.projectName && project.clientName === invoice.snapshot.clientName', context), true);
  assert.equal(vm.runInContext('project.budget', context), 0);
  assert.equal(vm.runInContext('project.internalCostEstimate', context), 12345.67);
  assert.equal(vm.runInContext('projectFinancials(project).received', context), vm.runInContext('invoicePaymentTotals(invoice).received', context));
  assert.equal(vm.runInContext('projectFinancials(project).budget', context), vm.runInContext('invoicePaymentTotals(invoice).invoiceTotal', context));
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(project.progress.history.map((entry) => [entry.milestoneLabel, entry.workPercent, entry.note]))', context)),
    [['P2 - Material procurement', 45, 'Materials on site']]);
  assert.equal(vm.runInContext('project.status', context), 'active');
  assert.equal(vm.runInContext('hydrateState(JSON.parse(JSON.stringify(state))).projects.find((item) => item.id === project.id).sourceInvoiceId', context),
    vm.runInContext('invoice.id', context));
  assert.equal(vm.runInContext('hydrateState(JSON.parse(JSON.stringify(state))).projects.find((item) => item.id === project.id).internalCostEstimate', context), 12345.67);

  vm.runInContext(`handleAction({ dataset: { action: 'view-invoice-project', projectId: project.id } });`, context);
  assert.equal(vm.runInContext('projectSearch', context), 'DEMO-INV-08');
  assert.equal(vm.runInContext('filterProjects().length', context), 1);
  assert.equal(vm.runInContext('filterProjects()[0].id === project.id', context), true);
  vm.runInContext(`handleAction({ dataset: { action: 'create-project-from-invoice', invoiceId: invoice.id } });`, context);
  assert.match(vm.runInContext('lastMessage', context), /already has a linked project/);
  vm.runInContext("handleAction({ dataset: { action: 'new-project' } })", context);
  assert.match(vm.runInContext('renderProjects()', context), /name="estimatedCost"[^>]*required/);
  context.estimateInput = '0';
  vm.runInContext('saveProjectFromForm()', context);
  assert.equal(vm.runInContext("state.projects.find((item) => item.name === 'New linked project').internalCostEstimate", context), 0);
  assert.equal(vm.runInContext("state.projects.find((item) => item.name === 'New linked project').budget", context), 999999);
});

test('creating an invoice does not create a project; the invoice offers Create project beside the source quotation', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    state.invoices = [];
    state.projects = [];
    hasPermission = () => true;
    const source = state.quotes[0];
    validateForPrint = () => true;
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? { value: source.packageId } : null;
    const conversion = renderInvoiceConversion(source);
    createInvoiceFromQuote(source.id);
    const invoice = state.invoices[0];
    const detail = renderInvoiceDetail(invoice);
    state.projects = [{ id: 'linked', sourceInvoiceId: invoice.id }];
    const linkedDetail = renderInvoiceDetail(invoice);
  `, context);
  assert.equal(vm.runInContext('state.invoices.length', context), 1);
  assert.doesNotMatch(vm.runInContext('conversion', context), /Estimated project cost/);
  assert.match(vm.runInContext('lastMessage', context), /Use Create project on the invoice/);
  const detail = vm.runInContext('detail', context);
  assert.match(detail, /Open source quotation<\/button>\s*<button[^>]*data-action="create-project-from-invoice"[^>]*>Create project<\/button>/);
  assert.match(detail, /No project is linked to this invoice yet/);
  const linked = vm.runInContext('linkedDetail', context);
  assert.match(linked, /data-action="view-invoice-project"/);
  assert.doesNotMatch(linked, /data-action="create-project-from-invoice"|No project is linked/);
});

test('project milestones accept 2 to 12 ordered milestones and reject invalid lists', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeDefaultState();
    const attempt = (change) => {
      const list = defaultProjectMilestones();
      try { return normalizeProjectMilestones(change(list) || list).length; } catch (error) { return error.message; }
    };
    settingsPage = 'project-milestones';
    return JSON.stringify({
      defaults: normalizeProjectMilestones().map((entry) => [entry.id, entry.workPercent]),
      two: attempt((list) => list.slice(0, 2)),
      errors: [attempt((list) => list.slice(0, 1)), attempt((list) => Array.from({ length: 13 }, (_, index) => ({ id: 'M' + index, name: 'Step', workPercent: index }))),
        attempt((list) => { list[2].workPercent = 5; }), attempt((list) => { list[1].id = 'P0'; }),
        attempt((list) => { list[1].name = ' '; }), attempt((list) => { list[4].workPercent = 101; })],
      settings: renderSettings()
    });
  })()`, context));
  assert.deepEqual(result.defaults, [['P0', 0], ['P1', 10], ['P2', 40], ['P3', 80], ['P4', 100]]);
  assert.equal(result.two, 2);
  assert.match(result.errors[0], /between 2 and 12/);
  assert.match(result.errors[1], /between 2 and 12/);
  assert.match(result.errors[2], /cannot be lower than the previous milestone/);
  assert.match(result.errors[3], /must be unique/);
  assert.match(result.errors[4], /needs a name/);
  assert.match(result.errors[5], /from 0 to 100/);
  assert.match(result.settings, /data-settings-page="project-milestones" aria-current="page">Projects</);
  assert.match(result.settings, /id="projectMilestoneSettingsForm"/);
  assert.equal((result.settings.match(/data-milestone-setting="/g) || []).length, 5);
  assert.match(result.settings, /data-action="add-project-milestone"/);
});

test('saving project milestones adds and renames them, blocks removing one in use, respects permissions and rolls back', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    hasPermission = () => true;
    state.projects = hydrateState({ ...makeDefaultState(), projects: [{ id: 'p', updatedAt: '2026-01-01T00:00:00.000Z', progress: { deletedIds: [],
      history: [{ id: 'h', date: '2026-01-01', at: '', milestoneId: 'P2', milestoneLabel: 'P2 - Material procurement', workPercent: 40, note: '' }] } }] }).projects;
    let rows = defaultProjectMilestones();
    const form = {
      reportValidity: () => true,
      querySelectorAll: () => rows.map((entry) => ({
        dataset: { milestoneSetting: entry.id }, querySelector: (selector) => ({ value: String(entry[selector.match(/name="([^"]+)"/)[1]]) })
      }))
    };
    rows[1].name = 'Design freeze';
    rows.splice(4, 0, { id: '', name: 'Site handover', workPercent: 90 });
    saveProjectMilestoneSettings(form);
    afterSave = state.settings;
    labels = projectMilestoneLabels().map((entry) => entry.label);
    rows = rows.filter((entry) => entry.id !== 'P2');
    saveProjectMilestoneSettings(form);
    blocked = lastMessage;
  `, context);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(labels)', context)), ['P0 - Bidding', 'P1 - Design freeze',
    'P2 - Material procurement', 'P3 - Final hardware installation', 'P4 - Site handover', 'P5 - Work completion']);
  assert.equal(vm.runInContext("Boolean(state.settings.projectMilestones[4].id) && state.settings.projectMilestones[5].id === 'P4'", context), true);
  assert.match(vm.runInContext('blocked', context), /Move projects off P2 - Material procurement before removing it/);
  assert.equal(vm.runInContext('state.settings === afterSave', context), true);
  vm.runInContext("rows = defaultProjectMilestones(); rows[0].name = 'Unsaved'; saveState = () => false; saveProjectMilestoneSettings(form)", context);
  assert.equal(vm.runInContext('state.settings === afterSave', context), true);
  vm.runInContext('hasPermission = () => false; saveProjectMilestoneSettings(form)', context);
  assert.match(vm.runInContext('lastMessage', context), /Only an Admin/);
});

test('failed local saving rolls back the new invoice', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    state.invoices = [];
    state.projects = [];
    const source = state.quotes[0];
    const originalQuote = JSON.stringify(source);
    const sequence = state.nextInvoiceSequence;
    const activity = JSON.stringify(state.activityLog);
    validateForPrint = () => true;
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? { value: source.packageId } : null;
    saveState = () => false;
    createInvoiceFromQuote(source.id);
  `, context);
  assert.equal(vm.runInContext('state.invoices.length', context), 0);
  assert.equal(vm.runInContext('state.nextInvoiceSequence === sequence', context), true);
  assert.equal(vm.runInContext('JSON.stringify(source) === originalQuote', context), true);
  assert.equal(vm.runInContext('JSON.stringify(state.activityLog) === activity', context), true);
});

test('a removed linked project stays removed after merging a stale copy', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    const first = state.projects[0];
    const stale = hydrateState(JSON.parse(JSON.stringify(state)));
    removeProject(first.id);
    const merged = mergeDriveData(hydrateState(JSON.parse(JSON.stringify(state))), stale);
  `, context);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(state.deletedProjectIds)', context)), [vm.runInContext('first.id', context)]);
  assert.equal(vm.runInContext('merged.projects.length', context), 9);
  assert.equal(vm.runInContext('merged.projects.some((project) => project.sourceInvoiceId === first.sourceInvoiceId)', context), false);
});

test('connecting does not create projects for existing invoices', async () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    const remote = makeSampleHistory(makeDefaultState());
    remote.invoices = remote.invoices.slice(0, 2);
    remote.projects = [];
    remote.settings.roleAssignments = [{ email: 'user@example.test', role: 'sales' }];
    let uploaded;
    getDriveAccessToken = async () => 'token';
    driveApiRequest = async () => ({ email: 'user@example.test' });
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'backup' });
    loadDriveBackup = async () => remote;
    uploadDriveFile = async (token, folder, name, contents) => { uploaded = JSON.parse(contents); };
    clearSyncedInvoiceRecovery = () => {};
  `, context);
  await vm.runInContext('syncDrive()', context);
  assert.equal(vm.runInContext('uploaded.invoices.length', context), 2);
  assert.equal(vm.runInContext('uploaded.projects.length + state.projects.length', context), 0);
  assert.doesNotMatch(vm.runInContext('lastMessage', context), /project/i);
});

test('a failed connection upload does not commit merged history to local state', async () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    const remote = makeSampleHistory(makeDefaultState());
    getDriveAccessToken = async () => 'token';
    driveApiRequest = async () => ({ email: 'admin@example.test' });
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'backup' });
    loadDriveBackup = async () => remote;
    uploadDriveFile = async () => { throw new Error('upload failed'); };
  `, context);
  await vm.runInContext('syncDrive()', context);
  assert.equal(vm.runInContext('state.projects.length + state.invoices.length', context), 0);
  assert.match(vm.runInContext('lastMessage', context), /upload failed/);
});

test('the invoice PDF and the project statement list payments received, the amount due and progress to date', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeSampleHistory(makeDefaultState());
    hasPermission = () => true;
    const invoice = state.invoices.find((entry) => entry.quoteNumber === 'DEMO-02');
    const project = state.projects.find((entry) => entry.sourceInvoiceId === invoice.id);
    const currency = invoice.snapshot.companyDetails.currency;
    return JSON.stringify({
      detail: renderInvoiceDetail(invoice),
      plain: renderQuotationPaper(invoice.snapshot, true),
      historical: renderQuotationPaper(invoice.versions[0].snapshot, true, false),
      statement: renderProjectInvoice(project),
      mode: invoice.payments[0].mode,
      money: [14000, 7000, 1400, 5600].map((value) => money(value, currency))
    });
  })()`, context));
  const [total, half, workValue, advance] = result.money;
  const paper = result.detail.match(/<article class="quotation-paper[\s\S]*?<\/article>/)[0];
  assert.match(paper, /Payments received to \d/);
  assert.ok(paper.includes(`<td>${result.mode}</td><td>${half}</td>`));
  assert.ok(paper.includes(`Invoice total</span><strong>${total}</strong>`));
  assert.ok(paper.includes(`Total received</span><strong>${half}</strong>`));
  assert.ok(paper.includes(`Balance due</span><strong>${half}</strong>`));
  assert.ok(paper.indexOf('Payments received to') < paper.indexOf('Payment terms and conditions'));
  for (const html of [result.plain, result.historical]) assert.doesNotMatch(html, /Payments received to|Balance due/);

  assert.ok(result.statement.includes(`Total received</span><strong>${half}</strong>`));
  assert.ok(result.statement.includes(`Payment due</span><strong>${half}</strong>`));
  assert.ok(result.statement.includes('Work completed</span><strong>10%</strong>'));
  assert.ok(result.statement.includes(`Value of work done</span><strong>${workValue}</strong>`));
  assert.ok(result.statement.includes(`Advance held for remaining work</span><strong>${advance}</strong>`));
  assert.match(result.statement, /Payments received to date[\s\S]*Milestone and work progress[\s\S]*P1 - 3D design<\/td><td class="project-invoice-amount">10%/);
  assert.ok(result.statement.includes(`<td>${result.mode}</td><td class="project-invoice-amount">${half}</td>`));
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
    const unlinked = projectFinancials(state.projects[9]);
  `, context);
  assert.equal(vm.runInContext('hidden', context), null);
  assert.equal(vm.runInContext('missing', context), null);
  assert.equal(vm.runInContext('groups.unavailable', context), 1);
  assert.match(vm.runInContext('restrictedList', context), /linked invoice is unavailable or your role cannot view invoices/);
  assert.doesNotMatch(vm.runInContext('restrictedList', context), /Payment PDF/);
  assert.equal(vm.runInContext('unlinked.received', context), vm.runInContext('projectPaymentTotals(state.projects[9]).received', context));
  assert.ok(vm.runInContext('unlinked.received', context) > 0);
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

test('column sorting uniformly sorts text A-Z/Z-A, numbers high-to-low/low-to-high and dates chronologically across tables and grids', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const textNode = (val) => ({ nodeType: 3, nodeValue: val, textContent: val });
    const makeEl = (tag, { cls = '', text = '', attrs = {}, children = [], colSpan = 1, value, type } = {}) => {
      const classes = new Set(cls.split(/\\s+/).filter(Boolean));
      const dataset = {};
      const el = {
        nodeType: 1,
        tagName: tag.toUpperCase(),
        colSpan,
        dataset,
        value,
        type,
        checked: false,
        parentElement: null,
        attributes: { ...attrs },
        classList: {
          contains: (c) => classes.has(c),
          toggle: (c, force) => { if (force) classes.add(c); else classes.delete(c); }
        },
        setAttribute(k, v) { this.attributes[k] = String(v); },
        getAttribute(k) { return this.attributes[k] ?? null; },
        matches(sel) {
          return sel.split(',').map((s) => s.trim()).some((s) => {
            if (s.startsWith('.')) return classes.has(s.slice(1));
            return false;
          });
        },
        closest(sel) {
          if (sel === '.quotation-paper, .project-invoice-paper, .pdf-render') return this._inPaper ? {} : null;
          if (sel === 'table[data-sort-table-key]') return this._ownerTable || null;
          if (sel === '.catalog-headings[data-sort-grid-key]') return this._ownerGrid || null;
          return this.parentElement || null;
        },
        childNodes: [],
        get children() { return this.childNodes.filter((n) => n.nodeType === 1); },
        get textContent() {
          return this.childNodes.map((n) => n.textContent || n.nodeValue || '').join('');
        },
        set textContent(val) {
          this.childNodes = val ? [textNode(String(val))] : [];
        },
        appendChild(child) {
          const idx = this.childNodes.indexOf(child);
          if (idx >= 0) this.childNodes.splice(idx, 1);
          child.parentElement = this;
          this.childNodes.push(child);
          return child;
        },
        querySelector(sel) {
          if (sel === '.column-sort-btn') return this._sortBtn || null;
          if (sel === '.column-sort-icon') return this._sortIcon || null;
          if (sel === 'input:not([type="hidden"]):not([data-bulk-select]), select, textarea') return this._control || null;
          if (sel === '#catalogRows, #stockRows') return this._rowsHost || null;
          return null;
        },
        querySelectorAll(sel) {
          if (sel === ':scope > .catalog-item-row') return this.children.filter((c) => c.classList.contains('catalog-item-row'));
          if (sel === ':scope > .catalog-item-row:not(.stock-item-new)') {
            return this.children.filter((c) => c.classList.contains('catalog-item-row') && !c.classList.contains('stock-item-new'));
          }
          if (sel === ':scope > .field-group') return this.children.filter((c) => c.classList.contains('field-group'));
          return [];
        },
        set innerHTML(html) {
          const m = /data-column-sort="(\\d+)">([^<]*)<i class="column-sort-icon"[^>]*>([^<]*)<\\/i>/.exec(html);
          if (m) {
            const icon = makeEl('i', { cls: 'column-sort-icon', text: m[3] });
            const btn = makeEl('button', { cls: 'column-sort-btn', children: [textNode(m[2]), icon] });
            btn.dataset.columnSort = m[1];
            btn._sortIcon = icon;
            btn._ownerTable = this._ownerTable;
            btn._ownerGrid = this._ownerGrid;
            this._sortBtn = btn;
            this.childNodes = [btn];
          }
        }
      };
      if (text) el.childNodes.push(textNode(text));
      for (const c of children) el.appendChild(c);
      return el;
    };

    const thName = makeEl('th', { text: 'Project' });
    const thAmount = makeEl('th', { cls: 'record-money', text: 'Amount' });
    const thDate = makeEl('th', { text: 'Target date' });
    const thAction = makeEl('th', { text: 'Actions' });

    const makeRow = (id, name, amount, dateText, badge = '') => {
      const dateChildren = [textNode(dateText)];
      if (badge) dateChildren.push(makeEl('span', { cls: 'project-risk-badge', text: ' ' + badge }));
      const amountChildren = [textNode(amount), makeEl('span', { cls: 'phone-row-only', text: '₹999,999 due' })];
      const tr = makeEl('tr', {
        children: [
          makeEl('td', { text: name }),
          makeEl('td', { cls: 'record-money', children: amountChildren }),
          makeEl('td', { children: dateChildren }),
          makeEl('td', { text: 'Open' })
        ]
      });
      tr.id = id;
      Object.defineProperty(tr, 'cells', { get() { return this.children; } });
      return tr;
    };

    const r1 = makeRow('r1', 'Zeta Villa', '₹50,000.00', '15/02/2026');
    const r1Form = makeEl('tr', { cls: 'record-form-row', children: [makeEl('td', { text: 'Inline edit', colSpan: 4 })] });
    r1Form.id = 'r1-form';
    Object.defineProperty(r1Form, 'cells', { get() { return this.children; } });
    const r2 = makeRow('r2', 'Alpha Studio', '₹2,00,000.00', '05/01/2027', 'Overdue');
    const r3 = makeRow('r3', 'Beta Loft', '₹1,20,000.00', '01/03/2026');
    const r4 = makeRow('r4', '—', '—', 'Not set');

    const tbody = makeEl('tbody', { children: [r1, r1Form, r2, r3, r4] });
    Object.defineProperty(tbody, 'rows', { get() { return this.children; } });
    const headRow = makeEl('tr', { children: [thName, thAmount, thDate, thAction] });
    Object.defineProperty(headRow, 'cells', { get() { return this.children; } });
    const table = makeEl('table');
    table.tHead = { rows: [headRow] };
    table.tBodies = [tbody];
    for (const th of [thName, thAmount, thDate, thAction]) th._ownerTable = table;

    const paperTable = makeEl('table');
    paperTable._inPaper = true;
    paperTable.tHead = { rows: [makeEl('tr', { children: [makeEl('th', { text: 'Item' })] })] };
    paperTable.tBodies = [makeEl('tbody')];

    const gridWrap = makeEl('div');
    const gName = makeEl('span', { text: 'Material' });
    const gPrice = makeEl('span', { text: 'Price / unit' });
    const gridHead = makeEl('div', { cls: 'catalog-headings', children: [gName, gPrice] });
    gName._ownerGrid = gridHead;
    gPrice._ownerGrid = gridHead;
    const makeGridItem = (id, mat, price) => {
      const f1 = makeEl('label', { cls: 'field-group' });
      f1._control = { type: 'text', value: mat };
      const f2 = makeEl('label', { cls: 'field-group' });
      f2._control = { type: 'number', value: price };
      const row = makeEl('form', { cls: 'catalog-item-row', children: [f1, f2] });
      row.id = id;
      return row;
    };
    const newItemRow = makeEl('form', { cls: 'catalog-item-row stock-item-new' });
    newItemRow.id = 'new-stock';
    const rowsHost = makeEl('div', { children: [newItemRow, makeGridItem('g1', 'Plywood', '1200'), makeGridItem('g2', 'Acrylic', '3500')] });
    gridWrap._rowsHost = rowsHost;
    gridWrap.appendChild(gridHead);

    const root = {
      querySelectorAll(sel) {
        if (sel === 'table') return [table, paperTable];
        if (sel === '.catalog-headings') return [gridHead];
        return [];
      }
    };

    currentView = 'projects';
    enhanceSortableColumns(root);
    let extraMutations = 0;
    const origSetAttr = thName.setAttribute.bind(thName);
    thName.setAttribute = (...args) => { extraMutations += 1; return origSetAttr(...args); };
    enhanceSortableColumns(root);
    const repeatEnhanceMutations = extraMutations;

    const rowIds = () => tbody.rows.map((r) => r.id);
    // Text column: 1st click A-Z, 2nd click Z-A, missing '—' stays at bottom, inline form stays paired with r1
    handleColumnSortClick(thName._sortBtn);
    const textAsc = rowIds();
    const textAscAria = thName.getAttribute('aria-sort');
    handleColumnSortClick(thName._sortBtn);
    const textDesc = rowIds();
    const textDescAria = thName.getAttribute('aria-sort');

    // Number column: 1st click High-to-Low, 2nd click Low-to-High (ignoring .phone-row-only)
    handleColumnSortClick(thAmount._sortBtn);
    const numDesc = rowIds();
    const numDescAria = thAmount.getAttribute('aria-sort');
    handleColumnSortClick(thAmount._sortBtn);
    const numAsc = rowIds();
    const numAscAria = thAmount.getAttribute('aria-sort');

    // Date column: 1st click Newest-to-Oldest, 2nd click Oldest-to-Newest (ignoring Overdue badge, 'Not set' at bottom)
    handleColumnSortClick(thDate._sortBtn);
    const dateDesc = rowIds();
    const dateDescAria = thDate.getAttribute('aria-sort');
    handleColumnSortClick(thDate._sortBtn);
    const dateAsc = rowIds();
    const dateAscAria = thDate.getAttribute('aria-sort');

    // Grid column sorting: Price High-to-Low keeps new-stock pinned at top
    handleColumnSortClick(gPrice._sortBtn);
    const gridPriceDesc = rowsHost.children.map((r) => r.id);

    return JSON.stringify({
      extraMutations: repeatEnhanceMutations,
      actionSkipped: Boolean(thAction._sortBtn),
      paperSkipped: Boolean(paperTable.dataset.sortTableKey),
      textAsc, textAscAria, textDesc, textDescAria,
      numDesc, numDescAria, numAsc, numAscAria,
      dateDesc, dateDescAria, dateAsc, dateAscAria,
      gridPriceDesc
    });
  })()`, context));

  assert.equal(result.extraMutations, 0);
  assert.equal(result.actionSkipped, false);
  assert.equal(result.paperSkipped, false);
  assert.equal(result.textAscAria, 'ascending');
  assert.deepEqual(result.textAsc, ['r2', 'r3', 'r1', 'r1-form', 'r4']);
  assert.equal(result.textDescAria, 'descending');
  assert.deepEqual(result.textDesc, ['r1', 'r1-form', 'r3', 'r2', 'r4']);
  assert.equal(result.numDescAria, 'descending');
  assert.deepEqual(result.numDesc, ['r2', 'r3', 'r1', 'r1-form', 'r4']);
  assert.equal(result.numAscAria, 'ascending');
  assert.deepEqual(result.numAsc, ['r1', 'r1-form', 'r3', 'r2', 'r4']);
  assert.equal(result.dateDescAria, 'descending');
  assert.deepEqual(result.dateDesc, ['r2', 'r3', 'r1', 'r1-form', 'r4']);
  assert.equal(result.dateAscAria, 'ascending');
  assert.deepEqual(result.dateAsc, ['r1', 'r1-form', 'r3', 'r2', 'r4']);
  assert.deepEqual(result.gridPriceDesc, ['new-stock', 'g2', 'g1']);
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

function resetWorkspaceContext() {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(hydrateState(makeDefaultState())));
    state.sampleData = false;
    state.settings.companyName = 'Kept company';
    state.settings.quotationTemplate.style = 'modern';
    state.settings.quotationTemplate.updatedAt = '2026-01-01';
    state.settings.items.push({id:'custom',name:'Kept item',description:'',unit:'sft',
      rates:{silver:1,gold:2,platinum:3},updatedAt:''});
    state.ledgerEnabled = true;
    state.hrEvents = normalizeHrEvents([{id:'employee-revision',kind:'employee',key:'employee',previousId:'',
      at:'',actor:'',actorEmail:'',data:{name:'Example',phone:'1234567890',code:'E01',designation:'',grossPaise:1000,active:true,autoDeduct:false}}]);
    driveAccountEmail = 'admin@example.test';
    driveHistoryReady = true;
    let remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
    let oldData = hydrateState(JSON.parse(JSON.stringify(state)));
    let uploaded = 0;
    let verify = true;
    const savedLocal = {};
    localStorage.setItem = (key, value) => { savedLocal[key] = value; };
    storedQuoteEdits = {old:{account:'admin@example.test'}, other:{account:'other@example.test'}};
    invoiceEditRecovery = {old:{account:'admin@example.test'}, other:{account:'other@example.test'}};
    getDriveAccessToken = async () => 'token';
    findOrCreateDriveFolder = async () => ({id:'folder'});
    findDriveFile = async () => ({id:'backup'});
    loadDriveBackup = async () => hydrateState(JSON.parse(JSON.stringify(remoteData)));
    uploadDriveFile = async (token, folder, name, contents) => {
      uploaded++;
      if (verify) remoteData = JSON.parse(contents);
    };
  `, context);
  return context;
}

test('empty workspace reset verifies Drive and preserves configuration and library', async () => {
  const context = resetWorkspaceContext();
  await vm.runInContext('clearWorkspaceHistory()', context);
  const result = JSON.parse(vm.runInContext(`JSON.stringify({
    state, remoteData, uploaded, storedQuoteEdits, invoiceEditRecovery, lastMessage,
    savedQuotes:JSON.parse(savedLocal[QUOTE_DRAFTS_KEY]),
    savedInvoices:JSON.parse(savedLocal[INVOICE_DRAFTS_KEY])
  })`, context));
  assert.equal(result.uploaded, 1);
  assert.deepEqual(result.state, result.remoteData);
  for (const key of ['quotes','invoices','customers','leads','projects','accountingEntries',
    'ledgerAccounts','ledgerJournals','ledgerVendors','hrEvents','activityLog']) {
    assert.deepEqual(result.state[key], [], key);
  }
  assert.deepEqual(result.state.inventory, {items:[],movements:[],prices:[]});
  assert.equal(result.state.ledgerEnabled, false);
  assert.equal(result.state.sampleData, false);
  assert.match(result.state.workspaceResetId, /^reset-/);
  assert.equal(result.state.settings.companyName, 'Kept company');
  assert.equal(result.state.settings.quotationTemplate.style, 'modern');
  assert.ok(result.state.settings.items.some((item) => item.id === 'custom'));
  assert.equal(result.state.nextSequence, vm.runInContext('oldData.nextSequence', context));
  assert.equal(result.state.nextInvoiceSequence, vm.runInContext('oldData.nextInvoiceSequence', context));
  assert.deepEqual(Object.keys(result.storedQuoteEdits), ['other']);
  assert.deepEqual(Object.keys(result.invoiceEditRecovery), ['other']);
  assert.deepEqual(result.savedQuotes, result.storedQuoteEdits);
  assert.deepEqual(result.savedInvoices, result.invoiceEditRecovery);
  assert.match(result.lastMessage, /cleared and verified/);
  assert.throws(() => vm.runInContext('mergeDriveData(oldData, state)', context), /workspace was reset/);
  assert.throws(() => vm.runInContext('mergeDriveData(state, oldData)', context), /workspace was reset/);
  assert.equal(vm.runInContext('mergeDriveData(hydrateState(makeDefaultState()), state).workspaceResetId === state.workspaceResetId', context), true);
  assert.equal(vm.runInContext('mergeDriveData(state, hydrateState(JSON.parse(JSON.stringify(state)))).customers.length', context), 0);
});

test('reset cancellation, changed permissions, and failed verification do not report success', async () => {
  const cancelled = resetWorkspaceContext();
  vm.runInContext('window.confirm = () => false', cancelled);
  await vm.runInContext('clearWorkspaceHistory()', cancelled);
  assert.equal(vm.runInContext('uploaded', cancelled), 0);
  assert.ok(vm.runInContext('state.customers.length', cancelled) > 0);

  const denied = resetWorkspaceContext();
  vm.runInContext("remoteData.settings.roleAssignments = [{email:'admin@example.test',role:'accountant'}]", denied);
  await vm.runInContext('clearWorkspaceHistory()', denied);
  assert.equal(vm.runInContext('uploaded', denied), 0);
  assert.match(vm.runInContext('lastMessage', denied), /Admin permission changed/);

  const failed = resetWorkspaceContext();
  vm.runInContext('verify = false', failed);
  await vm.runInContext('clearWorkspaceHistory()', failed);
  assert.equal(vm.runInContext('uploaded', failed), 1);
  assert.ok(vm.runInContext('state.customers.length', failed) > 0);
  assert.equal(vm.runInContext('driveHistoryReady', failed), false);
  assert.match(vm.runInContext('lastMessage', failed), /not confirmed.*Drive may have changed/);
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

test('invoice payment deletion is verified and updates invoice and linked project balances', async () => {
  const context = bulkDeleteContext();
  vm.runInContext(`
    var invoice = state.invoices.find((entry) => entry.payments.length);
    var invoiceId = invoice.id;
    state.projects[0].sourceInvoiceId = invoiceId;
    remoteData.projects[0].sourceInvoiceId = invoiceId;
    var payment = invoice.payments[0];
    var paymentId = payment.id;
    var before = invoicePaymentTotals(invoice);
    state.ledgerEnabled = true;
    remoteData.ledgerEnabled = true;
    var beforeJournals = ledgerInvoiceJournals([invoice], invoice.snapshot.companyDetails.currency).length;
    state.currentInvoiceId = invoiceId;
  `, context);
  assert.match(vm.runInContext('renderInvoicePayments(invoice)', context), /data-action="delete-invoice-payment"/);
  await vm.runInContext('deleteInvoicePayment(invoiceId, paymentId)', context);
  assert.equal(vm.runInContext('uploads', context), 1);
  assert.equal(vm.runInContext('state.invoices.find((entry) => entry.id === invoiceId).payments.some((entry) => entry.id === paymentId)', context), false);
  assert.equal(vm.runInContext('remoteData.invoices.find((entry) => entry.id === invoiceId).deletedPayments[0].id', context), vm.runInContext('paymentId', context));
  assert.equal(vm.runInContext('invoicePaymentTotals(state.invoices.find((entry) => entry.id === invoiceId)).received', context), vm.runInContext('before.received - payment.amount', context));
  assert.equal(vm.runInContext('projectFinancials(state.projects.find((entry) => entry.sourceInvoiceId === invoiceId)).received', context), vm.runInContext('before.received - payment.amount', context));
  assert.equal(vm.runInContext('ledgerInvoiceJournals([state.invoices.find((entry) => entry.id === invoiceId)], invoice.snapshot.companyDetails.currency).length', context), vm.runInContext('beforeJournals - 1', context));
  assert.match(vm.runInContext('confirmations[0]', context), /restates financial reports/);
  assert.match(vm.runInContext('lastMessage', context), /deleted.*verified/);
  assert.equal(vm.runInContext("state.activityLog.some((entry) => entry.action === 'deleted' && entry.label.includes(paymentId))", context), true);
});

test('deleted payments survive hydration and stale merges, but conflicting edits are rejected', () => {
  const context = bulkDeleteContext();
  vm.runInContext(`
    var old = hydrateState(JSON.parse(JSON.stringify(state)));
    var deleted = hydrateState(JSON.parse(JSON.stringify(state)));
    var invoiceId = deleted.invoices.find((entry) => entry.payments.length).id;
    var invoice = deleted.invoices.find((entry) => entry.id === invoiceId);
    var payment = invoice.payments.shift();
    invoice.deletedPayments.push(payment);
    invoice.updatedAt = '2026-01-01';
    old.invoices.find((entry) => entry.id === invoiceId).updatedAt = '9999-01-01';
    var restored = hydrateState(deleted);
  `, context);
  for (const expression of ['mergeDriveData(old, restored)', 'mergeDriveData(restored, old)']) {
    assert.equal(vm.runInContext(`${expression}.invoices.find((entry) => entry.id === invoiceId).payments.some((entry) => entry.id === payment.id)`, context), false);
    assert.equal(vm.runInContext(`${expression}.invoices.find((entry) => entry.id === invoiceId).deletedPayments[0].id`, context), vm.runInContext('payment.id', context));
  }
  vm.runInContext("old.invoices.find((entry) => entry.id === invoiceId).payments.find((entry) => entry.id === payment.id).date = '2030-01-01'", context);
  assert.throws(() => vm.runInContext('mergeDriveData(old, restored)', context), /deleted payment.*changed elsewhere/);
});

test('payment deletion rejects cancellation, missing permissions, stale data and uncertain uploads', async () => {
  for (const scenario of ['cancel', 'permission', 'stale', 'unverified']) {
    const context = bulkDeleteContext();
    vm.runInContext(`
      var invoice = state.invoices.find((entry) => entry.payments.length);
      var invoiceId = invoice.id;
      var paymentId = invoice.payments[0].id;
    `, context);
    if (scenario === 'cancel') vm.runInContext('window.confirm = () => false', context);
    if (scenario === 'permission') vm.runInContext("state.settings.roleAssignments = [{ email: driveAccountEmail, role: 'viewer' }]", context);
    if (scenario === 'stale') vm.runInContext("remoteData.invoices.find((entry) => entry.id === invoiceId).payments[0].date = '2030-01-01'", context);
    if (scenario === 'unverified') vm.runInContext(`
      var originalLoad = loadDriveBackup, loads = 0;
      loadDriveBackup = async (...args) => { if (++loads === 2) throw new Error('verification failed'); return originalLoad(...args); };
    `, context);
    await vm.runInContext('deleteInvoicePayment(invoiceId, paymentId)', context);
    assert.equal(vm.runInContext('state.invoices.find((entry) => entry.id === invoiceId).payments.some((entry) => entry.id === paymentId)', context), true, scenario);
    assert.equal(vm.runInContext('uploads', context), scenario === 'unverified' ? 1 : 0, scenario);
    if (scenario === 'unverified') assert.match(vm.runInContext('lastMessage', context), /Drive may have changed/);
    if (scenario === 'stale') assert.match(vm.runInContext('lastMessage', context), /No deletion was uploaded/);
  }
});

test('bulk invoice deletion warns about histories and verifies a durable tombstone', async () => {
  const context = bulkDeleteContext();
  vm.runInContext(`
    var selectedInvoice = state.invoices.find((invoice) => invoice.payments.length && invoice.versions.length > 1);
    var selectedId = selectedInvoice.id;
    var selectedQuoteId = selectedInvoice.quoteId;
    var paymentCount = selectedInvoice.payments.length;
    var versionCount = selectedInvoice.versions.length;
    state.projects = state.projects.filter((project) => project.sourceInvoiceId !== selectedId);
    remoteData.projects = remoteData.projects.filter((project) => project.sourceInvoiceId !== selectedId);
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
    state.settings.roleAssignments = [{ email: driveAccountEmail, role: 'designer' }];
  `, context);
  await vm.runInContext("bulkDeleteDocuments('quotes', [q.id])", context);
  assert.match(vm.runInContext('lastMessage', context), /Approved quotation/);
  vm.runInContext('state.settings.roleAssignments = []',context);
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

test('Admin can remove an unlinked approved quotation with verified deletion history that survives stale sync',async () => {
  const context = bulkDeleteContext();
  vm.runInContext(`
    var q = state.quotes.find((quote) => !state.invoices.some((invoice) => invoice.quoteId === quote.id));
    validateForPrint = () => true; sanitizeTermsHtml = (html) => html;
    approveQuote(q.id);
    q = state.quotes.find((quote) => quote.id === q.id);
    storedQuoteEdits = {};
    confirmations = [];
    var prior = hydrateState(JSON.parse(JSON.stringify(state)));
    remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
  `,context);
  await vm.runInContext('removeQuote(q.id)',context);
  assert.equal(vm.runInContext('uploads',context),1,vm.runInContext('lastMessage',context));
  assert.equal(vm.runInContext('state.quotes.some((quote) => quote.id === q.id)',context),false);
  assert.match(vm.runInContext('confirmations[0]',context),/approval snapshots.*deletion history/);
  for (const merge of ['mergeDriveData(prior,state)','mergeDriveData(state,prior)']) {
    assert.equal(vm.runInContext(`${merge}.quotes.some((quote) => quote.id === q.id)`,context),false);
  }
  assert.equal(vm.runInContext('state.approvedQuoteDeletions[0].approvals[0].id === q.approvals[0].id',context),true);
  vm.runInContext("prior.quotes.find((quote) => quote.id === q.id).approvals[0].snapshot.clientName='Changed approval'",context);
  assert.throws(()=>vm.runInContext('mergeDriveData(prior,state)',context),/approved and deleted/);
});

test('approved quotation deletion blocks other roles, linked invoices/projects, recovery and concurrent changes',async () => {
  for (const scenario of ['role','invoice','project','recovery','changed','unverified','cancel']) {
    const context = bulkDeleteContext();
    vm.runInContext(`
      var q = state.quotes.find((quote) => !state.invoices.some((invoice) => invoice.quoteId === quote.id));
      validateForPrint = () => true; sanitizeTermsHtml = (html) => html;
      approveQuote(q.id);
      storedQuoteEdits = {};
      confirmations = [];
      remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
    `,context);
    if (scenario === 'invoice' || scenario === 'project') vm.runInContext(`
      state.invoices[0].quoteId = q.id;
      ${scenario === 'project' ? 'state.projects[0].sourceInvoiceId = state.invoices[0].id;' : ''}
    `,context);
    if (scenario === 'recovery') vm.runInContext('storedQuoteEdits[q.id] = {account:driveAccountEmail}',context);
    if (scenario === 'role') vm.runInContext("state.settings.roleAssignments = [{email:driveAccountEmail,role:'designer'}]",context);
    if (scenario === 'changed') vm.runInContext("remoteData.quotes.find((quote) => quote.id === q.id).approvals[0].snapshot.clientName='New approval content'",context);
    if (scenario === 'cancel') vm.runInContext('window.confirm = () => false',context);
    if (scenario === 'unverified') vm.runInContext(`
      var originalLoad = loadDriveBackup, loads = 0;
      loadDriveBackup = async (...args) => { if (++loads === 2) throw new Error('verification failed'); return originalLoad(...args); };
    `,context);
    await vm.runInContext('removeQuote(q.id)',context);
    assert.equal(vm.runInContext('state.quotes.some((quote) => quote.id === q.id)',context),true,scenario);
    assert.equal(vm.runInContext('uploads',context),scenario === 'unverified' ? 1 : 0,scenario);
    if (scenario === 'unverified') assert.match(vm.runInContext('lastMessage',context),/not confirmed/);
  }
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

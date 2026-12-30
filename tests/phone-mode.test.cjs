'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function appContext() {
  const element = { classList: { toggle() {}, add() {}, remove() {} }, lastChild: {}, innerHTML: '', querySelectorAll: () => [] };
  const context = vm.createContext({
    document: { getElementById: () => element, querySelectorAll: () => [], addEventListener() {} },
    window: { addEventListener() {}, setTimeout() {}, clearTimeout() {}, confirm: () => true },
    navigator: { onLine: true },
    localStorage: { getItem: () => null, setItem() {} },
    URL, console
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8'), context);
  return context;
}

const sampleSetup = `
  state = hydrateState(makeSampleHistory(hydrateState(makeDefaultState())));
  driveHistoryReady = true; replacingHistory = false; editingInvoiceId = ''; editingProjectId = '';
  class TestForm { reportValidity() { return true; } }
  globalThis.HTMLFormElement = TestForm;
  let values = {};
  globalThis.FormData = class { get(key) { return values[key] ?? null; } };
  validateDateFields = () => true;
  let message = ''; showToast = (text) => { message = text; };
  showView = () => {};
`;

test('phone quick actions follow the role and the phone Home lists due follow-ups', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${sampleSetup}
    const today = localDateString();
    state.leads[0].status = 'new'; state.leads[0].followUpDate = '2000-01-01'; state.leads[0].name = 'Overdue Lead';
    let allowed = new Set(['leads.edit', 'view.leads', 'projects.edit', 'view.invoices']);
    hasPermission = (permission) => allowed.has(permission);
    const site = phoneQuickActions().map((entry) => entry.id);
    const home = renderPhoneHome();
    allowed = new Set();
    const none = phoneQuickActions().length;
    const empty = renderPhoneHome();
    hasPermission = () => true;
    driveHistoryReady = false;
    const offline = phoneQuickActions().length;
    return JSON.stringify({site, home, none, empty, offline});
  })()`, context));
  assert.deepEqual(result.site, ['lead', 'update', 'progress', 'share', 'project']);
  assert.doesNotMatch(result.home, /data-action="new-project"/);
  assert.match(result.home, /class="phone-home"/);
  assert.match(result.home, /data-action="phone-quick" data-quick="progress"/);
  assert.match(result.home, /data-action="phone-quick" data-quick="lead" data-lead-id="[^"]+"[^]*Overdue Lead[^]*is-overdue/);
  assert.doesNotMatch(result.home, /data-quick="payment"|data-quick="expense"/);
  assert.equal(result.none, 0);
  assert.equal(result.empty, '');
  assert.equal(result.offline, 0);
});

test('quick payment records against the chosen invoice and opens it', async () => {
  const context = appContext();
  const result = JSON.parse(await vm.runInContext(`(() => {
    ${sampleSetup}
    hasPermission = () => true;
    state.bookkeeping = null;
    const due = phoneDueInvoices();
    const invoice = due[0].invoice;
    state.currentInvoiceId = '';
    let saves = 0; saveState = () => { saves += 1; return true; };
    const form = new TestForm();
    form.dataset = {phoneQuick:'payment'};
    values = {invoiceId: invoice.id, amount:'1', date: dateInputValue(localDateString()), mode:'Cash'};
    const count = invoice.payments.length;
    const html = renderPhoneQuickForm('payment');
    return submitPhoneQuickForm(form).then((saved) => JSON.stringify({saved, saves, added: invoice.payments.length - count,
      opened: state.currentInvoiceId === invoice.id, mode: invoice.payments.at(-1).mode, html}));
  })()`, context));
  assert.equal(result.saved, true);
  assert.equal(result.saves, 1);
  assert.equal(result.added, 1);
  assert.equal(result.opened, true);
  assert.equal(result.mode, 'Cash');
  assert.match(result.html, /data-phone-quick="payment"[^]*name="invoiceId"[^]*inputmode="decimal"[^]*type="radio" name="mode" value="UPI" checked/);
});

test('quick site progress appends a dated update, updates the status and rolls back a failed save', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${sampleSetup}
    hasPermission = () => true;
    const project = state.projects.find((entry) => entry.status !== 'completed');
    project.status = 'planning';
    project.progress = {history: [], deletedIds: []};
    const labels = projectMilestoneLabels();
    const form = new TestForm();
    form.dataset = {phoneQuick:'progress'};
    form.elements = {namedItem: (name) => ({value: values[name] ?? ''})};
    values = {projectId: project.id, progressMilestone: labels[1].id, progressPercent: '40', progressNote: 'Ceiling done', progressDate: dateInputValue(localDateString())};
    saveState = () => false;
    const failed = saveQuickProjectProgress(form);
    const afterFailure = project.progress.history.length;
    let saves = 0; saveState = () => { saves += 1; return true; };
    const saved = saveQuickProjectProgress(form);
    const latest = project.progress.history.at(-1);
    values = {...values, progressDate: '01/01/2999'};
    const future = saveQuickProjectProgress(form);
    return JSON.stringify({failed, afterFailure, saved, saves, count: project.progress.history.length,
      latest: [latest.milestoneId === labels[1].id, latest.workPercent, latest.note], status: project.status, future, message});
  })()`, context));
  assert.equal(result.failed, false);
  assert.equal(result.afterFailure, 0);
  assert.equal(result.saved, true);
  assert.equal(result.saves, 1);
  assert.equal(result.count, 1);
  assert.deepEqual(result.latest, [true, 40, 'Ceiling done']);
  assert.equal(result.status, 'active');
  assert.notEqual(result.future, true);
  assert.match(result.message, /cannot be in the future/);
});

test('quick expense saves a bookkeeping expense and remembers the paid-from account', async () => {
  const context = appContext();
  const result = JSON.parse(await vm.runInContext(`(() => {
    ${sampleSetup}
    hasPermission = () => true;
    const ledger = normalizeExpenseCategories(state.settings.expenseCategories).find((entry) => entry.active && entry.type === 'expense');
    state.settings.expenseSubheads = [{id:'project-expense',name:'Project expense',active:true,updatedAt:''}];
    state.settings.expenseCategories = state.settings.expenseCategories.map((entry) =>
      entry.id === ledger.id ? {...entry,expenseSubheadId:'project-expense'} : entry);
    state.bookkeeping = normalizeBookkeeping({version:1, openingDate:'2025-01-01', currency:state.settings.currency,
      accounts:[{id:'bank1',name:'Bank 1',openingCents:10000},{id:'bank2',name:'Bank 2',openingCents:0},{id:'cash',name:'Cash',openingCents:5000}], entries:[]});
    saveState = () => true;
    let remembered = '';
    localStorage.setItem = (key, value) => { remembered = value; };
    const form = new TestForm();
    form.dataset = {phoneQuick:'expense', bookkeepingForm:'entry'};
    values = {entryKind:'expense', ledgerAccountId: ledger.id, accountId:'cash', amount:'12.50', date: localDateString(), projectId: state.projects[0].id};
    const html = renderPhoneQuickForm('expense');
    return submitPhoneQuickForm(form).then((saved) => {
      const entry = state.bookkeeping.entries.at(-1);
      return JSON.stringify({saved, type: entry.type, amount: entry.amountCents, account: entry.accountId, ledger: entry.ledgerAccountId === ledger.id, project: entry.projectId === state.projects[0].id, remembered, html});
    });
  })()`, context));
  assert.equal(result.saved, true);
  assert.deepEqual([result.type, result.amount, result.account, result.ledger, result.project], ['expense', 1250, 'cash', true, true]);
  assert.equal(result.remembered, 'cash');
  assert.match(result.html, /data-bookkeeping-form="entry"[^]*name="entryKind" value="expense"[^]*data-entry-project[^]*name="projectId" disabled[^]*More details/);
});

test('quick lead update changes status, follow-up and notes, opens from Today rows and keeps Sales to status and follow-up', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${sampleSetup}
    hasPermission = () => true;
    const lead = state.leads.find((entry) => entry.status !== 'converted');
    Object.assign(lead, {status:'new', followUpDate:'2000-01-01', notes:'First call', name:'Overdue Lead'});
    const home = renderPhoneHome();
    const html = renderPhoneQuickForm('lead', lead.id);
    const form = new TestForm();
    form.dataset = {phoneQuick:'lead'};
    const stage = salesLeadStages().find(([id]) => id !== 'new' && id !== 'lost')[0];
    values = {leadId: lead.id, status: stage, followUpDate: '15/08/2030', note: 'Sent revised quote'};
    saveState = () => false;
    const failed = saveQuickLeadUpdate(form);
    const afterFailure = [lead.status, lead.followUpDate, lead.notes];
    let saves = 0; saveState = () => { saves += 1; return true; };
    const saved = saveQuickLeadUpdate(form);
    const after = [lead.status, lead.followUpDate, lead.notes];
    const adminSaves = saves;
    values = {leadId: lead.id, status: 'converted', followUpDate: '', note: ''};
    const converted = saveQuickLeadUpdate(form);
    const convertedStatus = lead.status === stage;
    window.quoteStudioWebEnabled = true; currentRole = () => 'sales';
    const salesHtml = renderPhoneQuickForm('lead', lead.id);
    values = {leadId: lead.id, status: 'lost', followUpDate: '15/08/2030', note: 'Ignored'};
    const salesSaved = saveQuickLeadUpdate(form);
    return JSON.stringify({home, html, failed, afterFailure, saved, saves: adminSaves, after, converted, convertedStatus, salesHtml, salesSaved, salesAfter: [lead.status, lead.notes]});
  })()`, context));
  assert.match(result.home, /data-action="phone-quick" data-quick="lead" data-lead-id="[^"]+"[^]*Overdue Lead/);
  assert.match(result.html, /data-phone-lead-form[^]*name="leadId"[^]*selected[^]*name="status" value="new" checked[^]*name="followUpDate"[^]*value="01\/01\/2000"[^]*name="note"/);
  assert.doesNotMatch(result.html, /value="converted"/);
  assert.equal(result.failed, false);
  assert.deepEqual(result.afterFailure, ['new', '2000-01-01', 'First call']);
  assert.equal(result.saved, true);
  assert.equal(result.saves, 1);
  assert.equal(result.after[1], '2030-08-15');
  assert.match(result.after[2], /^First call\n\d{2}\/\d{2}\/\d{4}: Sent revised quote$/);
  assert.notEqual(result.converted, true);
  assert.equal(result.convertedStatus, true);
  assert.doesNotMatch(result.salesHtml, /name="note"/);
  assert.equal(result.salesSaved, true);
  assert.equal(result.salesAfter[0], 'lost');
  assert.doesNotMatch(result.salesAfter[1], /Ignored/);
});

test('quick vendor bill records a bill for the chosen vendor and project', async () => {
  const context = appContext();
  const result = JSON.parse(await vm.runInContext(`(() => {
    ${sampleSetup}
    hasPermission = () => true;
    state.ledgerVendors = [{id:'vendor-a', name:'Vendor A'}];
    state.bookkeeping = normalizeBookkeeping({version:1, openingDate:'2025-01-01', currency:state.settings.currency,
      accounts:[{id:'bank1',name:'Bank 1',openingCents:0},{id:'bank2',name:'Bank 2',openingCents:0},{id:'cash',name:'Cash',openingCents:0}], entries:[]});
    saveState = () => true;
    const project = state.projects[0];
    const form = new TestForm();
    form.dataset = {phoneQuick:'bill', bookkeepingForm:'bill'};
    values = {vendorId:'vendor-a', projectId: project.id, amount:'2500', date: localDateString(), description:'Plywood'};
    const html = renderPhoneQuickForm('bill');
    const actions = phoneQuickActions().map((entry) => entry.id);
    return submitPhoneQuickForm(form).then((saved) => {
      const entry = state.bookkeeping.entries.at(-1);
      return JSON.stringify({saved, actions, html, entry: [entry.type, entry.amountCents, entry.vendorId, entry.projectId === project.id, entry.party]});
    });
  })()`, context));
  assert.equal(result.saved, true);
  assert.ok(result.actions.includes('bill'));
  assert.deepEqual(result.entry, ['bill', 250000, 'vendor-a', true, 'Vendor A']);
  assert.match(result.html, /data-phone-quick="bill" data-bookkeeping-form="bill"[^]*name="vendorId"[^]*name="amount"[^]*name="projectId"[^]*data-old-dues-toggle/);
});

test('phone Home shows only Bank & cash, Receivables and Active leads, gated by permission', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${sampleSetup}
    hasPermission = () => true;
    state.bookkeeping = normalizeBookkeeping({version:1, openingDate:'2025-01-01', currency:state.settings.currency,
      accounts:[{id:'bank1',name:'Bank 1',openingCents:10000},{id:'bank2',name:'Bank 2',openingCents:0},{id:'cash',name:'Cash',openingCents:5000}], entries:[]});
    const all = phoneFigures();
    const home = renderPhoneHome();
    hasPermission = (permission) => permission === 'view.inventory';
    const stockOnly = phoneFigures().map((figure) => figure.label);
    return JSON.stringify({labels: all.map((figure) => figure.label), tones: all.map((figure) => figure.tone || ''), home, stockOnly});
  })()`, context));
  assert.deepEqual(result.labels, ['Bank & cash', 'Receivables', 'Active leads']);
  assert.match(result.home, /<dl class="phone-figures">[^]*data-nav="bookkeeping"/);
  assert.deepEqual(result.stockOnly, []);
});

test('compact phone rows carry the quotation amount and the invoice total with its balance', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${sampleSetup}
    hasPermission = () => true;
    const quote = state.quotes.find((entry) => !entry.approvals?.length);
    quote.presentationPackageId = '';
    const multi = quoteListPhoneAmount(quote);
    quote.presentationPackageId = state.settings.packages[0].id;
    const single = quoteListPhoneAmount(quote);
    const singleTotal = money(packageQuoteTotals(quote, quote.presentationPackageId).grandTotal);
    return JSON.stringify({multi, single, singleTotal, quotes: renderQuotes(), invoices: renderInvoices()});
  })()`, context));
  assert.equal(result.single, result.singleTotal);
  assert.ok(result.multi);
  assert.match(result.quotes, /<td data-phone-slot="aside"><span class="status-pill[^"]*">[^<]+<\/span><span class="phone-row-only phone-row-amount">/);
  assert.match(result.invoices, /<td class="text-right" data-phone-slot="aside">[^<]+<span class="phone-row-only phone-row-amount">(?:[^<]+ due|Paid in full)<\/span>/);
});

test('the + menu offers page add actions and hides only the matching duplicate heading buttons', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${sampleSetup}
    hasPermission = (permission) => permission !== 'inventory.edit';
    const actions = phoneQuickActions();
    const menu = renderPhoneQuickMenu();
    const home = renderPhoneHome();
    const button = (action) => ({dataset: action.startsWith('fab:') ? {phoneFab: action.slice(4)} : {action}, hidden: false, classList: {toggle(name, on) { this.owner.hidden = on; }}});
    const buttons = ['new-quote', 'new-customer', 'add-stock-item', 'export-inventory-csv', 'fab:progress', 'fab:stock'].map((action) => {
      const entry = button(action); entry.classList.owner = entry; return entry;
    });
    markPhoneFabDuplicates({querySelectorAll: () => buttons});
    const hidden = buttons.map((entry) => entry.hidden);
    driveHistoryReady = false;
    markPhoneFabDuplicates({querySelectorAll: () => buttons});
    return JSON.stringify({ids: actions.map((entry) => entry.id), menu, home, hidden, offline: buttons.map((entry) => entry.hidden)});
  })()`, context));
  assert.equal(result.ids[0], 'quote');
  assert.ok(['customer', 'project'].every((id) => result.ids.includes(id)));
  assert.ok(!result.ids.includes('material'));
  assert.match(result.menu, /data-quick="quote"[^]*data-action="new-customer"[^]*data-action="new-project"/);
  assert.match(result.home, /data-quick="quote"/);
  assert.doesNotMatch(result.home, /data-action="new-customer"|data-action="new-project"/);
  assert.deepEqual(result.hidden, [true, true, false, false, true, false]);
  assert.deepEqual(result.offline, [false, false, false, false, false, false]);
});test('phone Home leads with the primary admin actions and quick income saves an income entry', async () => {
  const context = appContext();
  const result = JSON.parse(await vm.runInContext(`(() => {
    ${sampleSetup}
    hasPermission = () => true;
    state.bookkeeping = normalizeBookkeeping({version:1, openingDate:'2025-01-01', currency:state.settings.currency,
      accounts:[{id:'bank1',name:'Bank 1',openingCents:0},{id:'bank2',name:'Bank 2',openingCents:0},{id:'cash',name:'Cash',openingCents:0}], entries:[]});
    state.ledgerVendors = [{id:'vendor-a', name:'Vendor A'}];
    const home = phoneHomeActions().map((entry) => entry.id);
    const ledger = phoneIncomeLedgers()[0];
    saveState = () => true;
    const form = new TestForm();
    form.dataset = {phoneQuick:'income', bookkeepingForm:'entry'};
    values = {entryKind:'income', ledgerAccountId: ledger.id, accountId:'bank1', amount:'99', date: localDateString(), projectId: state.projects[0].id};
    const html = renderPhoneQuickForm('income');
    return submitPhoneQuickForm(form).then((saved) => {
      const entry = state.bookkeeping.entries.at(-1);
      return JSON.stringify({home, html, saved, entry: [entry.type, entry.amountCents, entry.accountId, entry.ledgerAccountId === ledger.id, entry.projectId]});
    });
  })()`, context));
  assert.deepEqual(result.home, ['quote', 'invoice', 'payment', 'income', 'expense', 'lead']);
  assert.match(result.html, /name="entryKind" value="income"[^]*Income head[^]*name="projectId" disabled[^]*Received in/);
  assert.equal(result.saved, true);
  assert.deepEqual(result.entry, ['income', 9900, 'bank1', true, null]);
});

test('quick quotation builds library lines for a new customer and quick invoice offers only uninvoiced quotations', async () => {
  const context = appContext();
  const result = JSON.parse(await vm.runInContext(`(() => {
    ${sampleSetup}
    hasPermission = () => true;
    pageContent.querySelector = () => null;
    saveState = () => true;
    const item = state.settings.items[0];
    const packageId = state.settings.packages[0].id;
    globalThis.FormData = class { get(key) { return values[key] ?? null; } getAll(key) { return values[key] ?? []; } };
    const form = new TestForm();
    form.dataset = {phoneQuick:'quote'};
    values = {customerId:'', clientName:'', itemId:[item.id], itemSft:['12']};
    const missing = savePhoneQuote(form);
    values = {customerId:'', clientName:'New Client', clientPhone:'98765 43210', projectName:'Villa', itemId:[item.id, ''], itemSft:['12', '']};
    const count = state.quotes.length;
    const saved = savePhoneQuote(form);
    const quote = state.quotes[0];
    const invoiceSheet = renderPhoneQuickForm('invoice');
    const invoicedId = state.invoices[0]?.quoteId || '';
    let converted = '';
    startInvoiceConversion = (id) => { converted = id; };
    form.dataset = {phoneQuick:'invoice'};
    values = {quoteId: quote.id};
    return submitPhoneQuickForm(form).then((started) => JSON.stringify({missing, saved, added: state.quotes.length - count,
      quote: [quote.clientName, quote.clientPhone, quote.projectName, quote.items.length, quote.items[0].catalogId === item.id, quote.items[0].sft, quote.items[0].rates[packageId] === (item.rates[packageId] || 0)],
      offersNew: invoiceSheet.includes(quote.id), offersInvoiced: Boolean(invoicedId) && invoiceSheet.includes('value="' + invoicedId + '"'), started, converted: converted === quote.id}));
  })()`, context));
  assert.notEqual(result.missing, true);
  assert.equal(result.saved, true);
  assert.equal(result.added, 1);
  assert.deepEqual(result.quote, ['New Client', '9876543210', 'Villa', 1, true, 12, true]);
  assert.equal(result.offersNew, true);
  assert.equal(result.offersInvoiced, false);
  assert.equal(result.started, true);
  assert.equal(result.converted, true);
});

test('the phone app limits each role to its mobile sections and quick entries', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${sampleSetup}
    hasPermission = () => true;
    window.matchMedia = () => ({ matches: true });
    let role = 'admin';
    currentRole = () => role;
    window.quoteStudioSiteWorkAvailable = () => true;
    currentView = 'dashboard';
    const admin = phoneAppProfile();
    const adminSheets = phoneQuickActions().map((entry) => entry.sheet);
    const dashboard = renderPhoneDashboard(admin);
    renderPhoneTabbar(admin);
    const tabbar = document.getElementById('phoneTabbar').innerHTML;
    const invoice = phoneDueInvoices()[0].invoice;
    const paymentSheet = renderPhoneQuickForm('payment', invoice.id);
    role = 'sales';
    const sales = phoneAppProfile();
    role = 'site_engineer';
    const site = phoneAppProfile();
    window.quoteStudioSiteWorkAvailable = () => false;
    const demoSite = phoneAppProfile();
    role = 'admin';
    const demoAdmin = phoneAppProfile();
    role = 'designer';
    const designer = phoneAppProfile();
    const unavailable = renderPhoneUnavailable();
    window.matchMedia = () => ({ matches: false });
    const tablet = phoneAppProfile();
    return JSON.stringify({ admin, adminSheets, dashboard, tabbar, invoiceId: invoice.id, paymentSheet, sales, site, demoSite, demoAdmin, designer, unavailable, tablet });
  })()`, context));
  assert.deepEqual(result.admin.views, ['dashboard', 'leads', 'site-work', 'reports']);
  assert.deepEqual([...new Set(result.adminSheets)].sort(), ['expense', 'lead', 'payment']);
  assert.match(result.dashboard, /phone-dash-action is-payment[^]*Customer payment/);
  assert.match(result.dashboard, /phone-dash-action is-expense[^]*Add expense/);
  assert.match(result.dashboard, new RegExp(`data-quick="payment" data-invoice-id="${result.invoiceId}"`));
  assert.match(result.tabbar, /data-nav="dashboard"[^]*phone-tab-add[^]*data-nav="reports"/);
  assert.match(result.tabbar, /class="phone-tab is-active" type="button" data-nav="dashboard" aria-current="page"/);
  assert.doesNotMatch(result.tabbar, /data-nav="(quotes|invoices|projects|bookkeeping|settings)"/);
  assert.match(result.paymentSheet, new RegExp(`value="${result.invoiceId}" selected`));
  assert.deepEqual(result.sales.views, ['leads']);
  assert.deepEqual(result.sales.sheets, ['lead']);
  assert.deepEqual(result.site.views, ['site-work']);
  assert.equal(result.site.home, 'site-work');
  assert.deepEqual(result.demoSite.views, ['site-work']);
  assert.equal(result.demoSite.home, 'site-work');
  assert.deepEqual(result.demoAdmin.views, ['dashboard', 'leads', 'site-work', 'reports']);
  assert.deepEqual(result.designer.views, []);
  assert.match(result.unavailable, /Use a laptop or tablet[^]*As a Designer/);
  assert.equal(result.tablet, null);
});

test('phones keep the mobile shell when signed out or offline, and Site work stays a tab', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const realShowView = showView;
    ${sampleSetup}
    showView = realShowView;
    hasPermission = () => true;
    window.matchMedia = () => ({ matches: true });
    const classes = new Set();
    document.body = { classList: { toggle(name, on) { if (on) classes.add(name); else classes.delete(name); } } };
    let role = 'site_engineer';
    currentRole = () => role;
    window.quoteStudioSiteWorkAvailable = () => false;
    window.quoteStudioDemoEnabled = true;
    showView('quotes');
    const engineer = { view: currentView, html: pageContent.innerHTML, classes: [...classes].sort() };
    role = 'admin';
    message = '';
    showView('site-work');
    const siteHtml = pageContent.innerHTML;
    renderPhoneTabbar(phoneAppProfile());
    const admin = { view: currentView, html: siteHtml, toast: message, tabbar: document.getElementById('phoneTabbar').innerHTML };
    driveHistoryReady = false;
    showView('dashboard');
    const offline = { classes: [...classes].sort(), fabHidden: document.getElementById('phoneQuickFab').hidden };
    window.matchMedia = () => ({ matches: false });
    updateNavigation();
    const desktop = [...classes];
    return JSON.stringify({ engineer, admin, offline, desktop });
  })()`, context));
  assert.equal(result.engineer.view, 'site-work');
  assert.match(result.engineer.html, /<h1>Site work<\/h1>[^]*demo has no site projects/);
  assert.doesNotMatch(result.engineer.html, /Use a laptop or tablet/);
  assert.deepEqual(result.engineer.classes, ['phone-app', 'phone-app-ready']);
  assert.equal(result.admin.view, 'site-work');
  assert.equal(result.admin.toast, '');
  assert.match(result.admin.tabbar, /data-nav="site-work"/);
  assert.deepEqual(result.offline.classes, ['phone-app']);
  assert.equal(result.offline.fabHidden, true);
  assert.deepEqual(result.desktop, []);
});
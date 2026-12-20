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

function entry(id, overrides = {}) {
  return {
    id,
    type: 'income',
    date: '2026-03-08',
    category: 'Sales',
    party: 'Customer',
    description: 'Design work',
    paymentMethod: 'UPI',
    reference: '',
    amountCents: 10005,
    createdAt: '2026-03-08T10:00:00.000Z',
    updatedAt: '2026-03-08T10:00:00.000Z',
    ...overrides
  };
}

const bookkeepingFixture = `
  state = makeSampleHistory(makeDefaultState());
  state.invoices = [state.invoices[0]];
  const invoice = state.invoices[0];
  invoice.id = 'invoice';
  invoice.number = 'INV-PRIVATE';
  invoice.clientName = 'Private Customer';
  invoice.snapshot.issueDate = '2025-01-05';
  invoice.payments = [
    {id:'old', date:'2024-12-01', amount:10},
    {id:'paid', date:'2025-01-10', amount:20},
    {id:'unallocated', date:'2025-01-11', amount:5},
    {id:'later', date:'2025-02-01', amount:7}
  ];
  const makeEntry = (type, id, fields = {}) => ({...bookkeepingEntry(type, fields), id, date: fields.date || '2025-01-10', ...fields});
  const book = {version:1, openingDate:'2025-01-01', currency:invoice.snapshot.companyDetails.currency,
    accounts:[{id:'bank1',name:'Bank 1',openingCents:10000},{id:'bank2',name:'Bank 2',openingCents:0},{id:'cash',name:'Cash',openingCents:0}],
    entries:[
      makeEntry('allocation','allocation',{invoiceId:'invoice',paymentId:'paid',accountId:'bank1'}),
      makeEntry('bill','bill',{party:'Vendor',amountCents:5000}),
      makeEntry('vendor-payment','payment',{billId:'bill',party:'Vendor',accountId:'bank1',amountCents:2000}),
      makeEntry('salary','salary',{party:'Employee',accountId:'bank1',amountCents:1000}),
      makeEntry('transfer','transfer',{accountId:'bank1',toAccountId:'cash',amountCents:500}),
      makeEntry('owner-in','owner-in',{party:'Owner',accountId:'bank1',amountCents:300})
    ]};
  state.bookkeeping = normalizeBookkeeping(book);
  const period = {preset:'custom', start:'2025-01-01', end:'2025-01-31'};
`;

test('isolated demo contains linked examples and a coherent bookkeeping example', () => {
  const context = appContext();
  const storage = new Map();
  context.window.sessionStorage = {
    getItem: (key) => storage.get(key) || null,
    setItem: (key, value) => storage.set(key, value)
  };
  context.document.body = { prepend() {} };
  context.document.createElement = () => ({});
  context.document.querySelector = () => null;
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'demo.js'), 'utf8'), context);
  const result = JSON.parse(vm.runInContext(`(() => {
    window.installQuoteStudioWeb();
    const data = bookkeepingData({...state, invoices:[state.invoices[0]]}, {preset:'all',start:'',end:''}, localDateString());
    const fullData = bookkeepingData(state, {preset:'all',start:'',end:''}, localDateString());
    const quote = state.quotes.find((entry) => entry.number === 'DEMO-PIPE-01');
    return JSON.stringify({balances:[...data.balances], collections:data.collectionsCents,
      spending:data.spendingCents, receivables:data.receivables, payable:data.billRows[0].dueCents,
      counts:[state.customers.length,state.quotes.length,state.invoices.length,state.leads.length,state.projects.length,state.settings.items.length],
      linked:state.invoices.every((entry) => state.quotes.some((quote) => quote.id === entry.quoteId)),
      linkedProjects:state.projects.filter((entry) => entry.sourceInvoiceId).length,
      matchedProjects:state.projects.filter((entry) => entry.sourceInvoiceId).every((project) =>
        state.invoices.some((invoice) => invoice.id === project.sourceInvoiceId
          && invoice.projectName === project.name && invoice.clientName === project.clientName)),
      multiPackage:state.quotes.some((quote) => !quote.presentationPackageId && quote.items.some((item) => item.rates?.gold > 0 && item.rates?.platinum > 0)),
      finishes:state.settings.packages.every((entry) => entry.description && entry.finishOptions.length >= 2),
      selectedFinishes:state.quotes.every((entry) => state.settings.packages.every((pkg) =>
        pkg.finishOptions.some((option) => option.id === entry.packageFinishes[pkg.id] && option.name && option.description))),
      titledClients:state.quotes.every((entry) => entry.clientName.startsWith('Mr. ') && entry.clientPhone && entry.clientEmail && entry.clientAddress),
      leadStatuses:['new','contacted','qualified','proposal','converted','lost'].every((status) => state.leads.some((lead) => lead.status === status)),
      customLeadStage:state.settings.leadPipelineStages.some((stage) => stage.name === 'Sample site visit'
        && state.leads.some((lead) => lead.status === stage.id && lead.followUpDate)),
      projectTasks:state.projects.every((project) => project.targetDate && project.tasks.length >= 2 && project.tasks.every((task) => task.dueDate)),
      projectAddresses:state.projects.every((project) => project.address),
      pieceExample:state.quotes.find((entry) => entry.number === 'DEMO-PIPE-02').items.some((item) => item.pricingBasis === 'piece' && item.rate > 0),
      watermarks:Object.values(state.settings.watermarks).every((watermark) => watermark.mode === 'text' && watermark.text === 'SAMPLE'),
      catalogLinks:quote.items.filter((item) => item.type === 'item').every((item) => state.settings.items.some((entry) => entry.id === item.catalogId)),
      bookkeepingChart:renderDashboardBookkeeping().includes(money(fullData.collectionsCents / 100, 'INR'))
        && renderDashboardBookkeeping().includes(money(fullData.spendingCents / 100, 'INR')),
      approvalStatuses:['DEMO-03','DEMO-PIPE-03'].map((number) => quotePageStatus(state.quotes.find((entry) => entry.number === number))),
      quoteAuthors:state.quotes.every((entry) => entry.createdBy && entry.createdByEmail),
      quoteArea:quote.items.find((item) => item.catalogId === 'demo-kitchen-base').sft,
      quoteTotals:packageQuoteTotals(quote, 'silver'),
      catalogHtml:renderCatalog(),
      materialsHtml:renderPackageFinishSelectors(quote),
      previewHtml:renderQuotationPaper(quote),
      unallocated:fullData.unallocated.length});
  })()`, context));
  const { quoteArea, quoteTotals, catalogHtml, materialsHtml, previewHtml, ...summary } = result;
  assert.deepEqual(summary, {balances:[['bank1',11300000],['bank2',3000000],['cash',500000]],
    collections:3000000, spending:1600000, receivables:2000000, payable:500000,
    counts:[10,13,10,13,10,16], linked:true, linkedProjects:5, matchedProjects:true, multiPackage:true,
    finishes:true, selectedFinishes:true, titledClients:true, leadStatuses:true, customLeadStage:true, projectTasks:true,
    projectAddresses:true, pieceExample:true, watermarks:true, catalogLinks:true, bookkeepingChart:true,
    approvalStatuses:['Final / Approved','Superseded'], quoteAuthors:true, unallocated:0});
  const subtotal = 2 * quoteArea * 1500 + 15 * 1300 + 40 * 1200;
  assert.equal(quoteTotals.subtotal, subtotal);
  assert.equal(quoteTotals.grandTotal, subtotal * 0.95 * 1.18);
  assert.match(catalogHtml, /Sample wardrobe/);
  assert.match(catalogHtml, /Sample kitchen base unit/);
  assert.match(materialsHtml, /Sample plywood and matte laminate/);
  assert.match(materialsHtml, /Sample premium plywood and laminate/);
  assert.match(materialsHtml, /Sample hardwood ply and veneer/);
  assert.match(previewHtml, /Sample plywood carcass, matte laminate shutters and standard soft-close hardware/);
  assert.match(previewHtml, /SAMPLE-001/);
});

test('demo reset and sample reload affect only demo storage and persist an empty restart', () => {
  const context = appContext();
  const storage = new Map([['unrelated-workspace', 'keep']]);
  const listeners = {};
  context.window.sessionStorage = {
    getItem: (key) => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key)
  };
  context.document.body = { prepend() {} };
  context.document.createElement = () => ({});
  context.document.querySelector = () => null;
  context.document.addEventListener = (name, handler) => { listeners[name] = handler; };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'demo.js'), 'utf8'), context);
  vm.runInContext(`
    window.installQuoteStudioWeb();
    showView = () => {};
    saveState = () => true;
    showToast = (message) => { lastMessage = message; };
    let lastMessage = '';
    storedQuoteEdits = { old: { account: 'demo@example.invalid' } };
    invoiceEditRecovery = { old: { account: 'demo@example.invalid' } };
  `, context);
  storage.set(vm.runInContext('QUOTE_DRAFTS_KEY', context), 'old draft');
  storage.set(vm.runInContext('INVOICE_DRAFTS_KEY', context), 'old draft');
  const click = (action) => listeners.click({ target: { closest: () => ({ dataset: { demoAction: action } }) } });
  context.window.confirm = () => false;
  click('reset');
  assert.equal(vm.runInContext('state.invoices.length', context), 10);
  context.window.confirm = () => true;
  click('reset');
  assert.equal(vm.runInContext('state.quotes.length + state.invoices.length + state.customers.length + state.leads.length + state.projects.length + state.settings.items.length', context), 0);
  assert.equal(vm.runInContext('state.bookkeeping', context), null);
  assert.equal(vm.runInContext('state.nextSequence', context), 1);
  assert.equal(vm.runInContext('Object.keys(storedQuoteEdits).length + Object.keys(invoiceEditRecovery).length', context), 0);
  assert.equal(storage.get('unrelated-workspace'), 'keep');
  assert.equal(JSON.parse(storage.get('la-casa-isolated-bookkeeping-demo-v1')).quotes.length, 0);
  vm.runInContext('window.installQuoteStudioWeb()', context);
  assert.equal(vm.runInContext('state.invoices.length', context), 0);
  click('samples');
  assert.equal(vm.runInContext('state.invoices.length', context), 10);
  assert.equal(vm.runInContext('state.settings.items.length', context), 16);
  assert.equal(JSON.parse(storage.get('la-casa-isolated-bookkeeping-demo-v1')).invoices.length, 10);
  context.window.sessionStorage.setItem = () => { throw new Error('storage failed'); };
  click('reset');
  assert.equal(vm.runInContext('state.invoices.length', context), 10);
  assert.match(vm.runInContext('lastMessage', context), /not confirmed.*storage/i);
  assert.equal(storage.get('unrelated-workspace'), 'keep');
});

test('bookkeeping calculates period activity, allocations, partial bills and historical balances', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    const data = bookkeepingData(state, period, period.end);
    businessReportPeriod = period;
    const reports = {};
    for (const tab of ['collection','deposits','spending','profit-loss','owners','balance-sheet']) {
      businessReportTab = tab;
      reports[tab] = renderReports();
    }
    return JSON.stringify({balances:[...data.balances], collected:data.collectionsCents,
      spending:data.spendingCents, due:data.billRows[0].dueCents, unallocated:data.unallocated.length, reports});
  })()`, context));
  assert.deepEqual(result.balances, [['bank1', 8800], ['bank2', 0], ['cash', 500]]);
  assert.equal(result.collected, 2500);
  assert.equal(result.spending, 3000);
  assert.equal(result.due, 3000);
  assert.equal(result.unallocated, 1);
  assert.match(result.reports.collection, /INV-PRIVATE/);
  assert.match(result.reports.collection, /Unallocated/);
  assert.match(result.reports.deposits, /Account balances as of 2025-01-31/);
  assert.match(result.reports.spending, /Vendor/);
  assert.match(result.reports['profit-loss'], /cash basis/i);
  assert.match(result.reports.owners, /Contributions/);
  assert.match(result.reports['balance-sheet'], /not a formal balance sheet/i);
});

test('bookkeeping rejects conflicting allocations and invalid bill histories when merging', () => {
  const context = appContext();
  const result = vm.runInContext(`(() => {
    ${bookkeepingFixture}
    const first = {...book, entries:[...book.entries, makeEntry('allocation','a',{invoiceId:'invoice',paymentId:'unallocated',accountId:'cash'})]};
    const second = {...book, entries:[...book.entries, makeEntry('allocation','b',{invoiceId:'invoice',paymentId:'unallocated',accountId:'bank1'})]};
    let conflict, overpaid, reversed;
    try { mergeBookkeeping(first, second); } catch (error) { conflict = error.message; }
    try { normalizeBookkeeping({...book,entries:[...book.entries,makeEntry('vendor-payment','extra',{billId:'bill',accountId:'cash',amountCents:4000})]}); } catch (error) { overpaid = error.message; }
    try { normalizeBookkeeping({...book,entries:[...book.entries,makeEntry('void','void-bill',{targetId:'bill'})]}); } catch (error) { reversed = error.message; }
    return [conflict, overpaid, reversed];
  })()`, context);
  assert.match(result[0], /Conflicting account assignments/);
  assert.match(result[1], /invalid/i);
  assert.match(result[2], /invalid/i);
});

test('reassigning an invoice receipt reverses its prior allocation and failed saves roll back', () => {
  const context = appContext();
  context.FormData = class {
    constructor(form) { this.values = form.values; }
    get(key) { return this.values[key]; }
  };
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    driveHistoryReady = true;
    saveState = () => true;
    showView = () => {};
    showToast = () => {};
    submitBookkeeping({dataset:{bookkeepingForm:'allocation'},reportValidity:()=>true,
      values:{invoiceId:'invoice',paymentId:'paid',accountId:'cash'}});
    const data = bookkeepingData(state, period, period.end);
    const afterReassignment = [...data.balances];
    const before = JSON.stringify(state.bookkeeping);
    saveState = () => { driveHistoryReady = false; return true; };
    submitBookkeeping({dataset:{bookkeepingForm:'salary'},reportValidity:()=>true,
      values:{date:'2025-01-20',accountId:'bank1',amount:'1',party:'Employee'}});
    return JSON.stringify({afterReassignment, rolledBack:before === JSON.stringify(state.bookkeeping)});
  })()`, context));
  assert.deepEqual(result.afterReassignment, [['bank1', 6800], ['bank2', 0], ['cash', 2500]]);
  assert.equal(result.rolledBack, true);
});

test('bookkeeping hides invoice details from accountants and financial reports from viewers', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    driveAccountEmail = 'books@example.test';
    state.settings.roleAssignments = [{email:driveAccountEmail,role:'accountant'}];
    bookkeepingTab = 'collections';
    const collection = renderBookkeeping();
    businessReportPeriod = period;
    businessReportTab = 'collection';
    const report = renderReports();
    state.settings.roleAssignments[0].role = 'viewer';
    const viewer = renderReports();
    return JSON.stringify({collection,report,viewer});
  })()`, context));
  assert.match(result.collection, /Invoice payment/);
  assert.doesNotMatch(result.collection + result.report, /INV-PRIVATE|Private Customer/);
  assert.doesNotMatch(result.viewer, /data-report-tab="collection"|data-report-tab="balance-sheet"/);
});

test('older backups hydrate without cashbook records and Accountant access stays scoped', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const backup = makeDefaultState();
    delete backup.accountingEntries;
    delete backup.deletedAccountingEntryIds;
    const hydrated = hydrateState(backup);
    driveAccountEmail = 'books@example.test';
    hydrated.settings.roleAssignments = [{ email: 'books@example.test', role: 'accountant' }];
    state = hydrated;
    return JSON.stringify({
      count: hydrated.accountingEntries.length,
      canView: hasPermissionForSettings(hydrated.settings, 'view.accounting'),
      canEdit: hasPermissionForSettings(hydrated.settings, 'accounting.edit'),
      cannotViewInvoices: hasPermissionForSettings(hydrated.settings, 'view.invoices'),
      dashboard: renderDashboard()
    });
  })()`, context));

  assert.equal(result.count, 0);
  assert.equal(result.canView, true);
  assert.equal(result.canEdit, true);
  assert.equal(result.cannotViewInvoices, false);
  assert.match(result.dashboard, /Bank &amp; cash balances/);
  assert.match(result.dashboard, /Set up bookkeeping opening balances/);
  assert.match(result.dashboard, /Collections &amp; spending/);
  assert.doesNotMatch(result.dashboard, /data-nav="accounting"/);
  assert.doesNotMatch(result.dashboard, /Quotations|Active leads|projects/i);
});

test('removed accounting interface preserves legacy history and redirects its saved view', () => {
  const context = appContext();
  vm.runInContext(`
    const backup = makeDefaultState();
    backup.currentView = 'accounting';
    backup.accountingEntries = [${JSON.stringify(entry('retained'))}];
    backup.ledgerEnabled = true;
    state = hydrateState(backup);
    driveHistoryReady = true;
    const merged = mergeDriveData(state, hydrateState(backup));
    renderDashboard = () => '<h1>Dashboard</h1>';
    applyRoleUi = () => {};
    saveState = () => true;
    showView('accounting', { syncDrive: false });
  `, context);
  assert.equal(vm.runInContext('currentView', context), 'dashboard');
  assert.equal(vm.runInContext('state.accountingEntries[0].id', context), 'retained');
  assert.equal(vm.runInContext('merged.accountingEntries[0].id', context), 'retained');
  assert.equal(vm.runInContext('merged.ledgerEnabled', context), true);
  assert.match(vm.runInContext('pageContent.innerHTML', context), /Dashboard/);
  const shell = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.doesNotMatch(shell, /data-nav="accounting"/);
});

test('cashbook totals and ledger filtering use cents and the selected month', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState(makeDefaultState());
    state.accountingEntries = normalizeAccountingEntries([
      ${JSON.stringify(entry('income-march'))},
      ${JSON.stringify(entry('expense-march', { type: 'expense', category: 'Materials', amountCents: 2500, description: 'Timber' }))},
      ${JSON.stringify(entry('income-april', { date: '2026-04-01', description: 'Outside period' }))}
    ]);
    cashbookPeriod = {preset:'custom', start:'2026-03-01', end:'2026-03-31'};
    accountingTab = 'cashbook';
    const selected = state.accountingEntries.filter((item) => dateInReportPeriod(item.date, cashbookPeriod));
    return JSON.stringify({
      totals: accountingTotals(selected),
      html: renderAccounting()
    });
  })()`, context));

  assert.deepEqual(result.totals, { incomeCents: 10005, expenseCents: 2500, netCents: 7505 });
  assert.match(result.html, /Design work/);
  assert.match(result.html, /Timber/);
  assert.doesNotMatch(result.html, /Outside period/);
});

test('cashbook derives invoice receipts alongside manual entries without mixing currencies or dates', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState(makeDefaultState());
    state.accountingEntries = normalizeAccountingEntries([
      ${JSON.stringify(entry('manual'))},
      ${JSON.stringify(entry('expense', {type:'expense', category:'Materials', amountCents:2500}))}
    ]);
    state.invoices = [
      {id:'i', number:'INV-123', clientName:'Client <A>', updatedAt:'2026-03-10',
        snapshot:{companyDetails:{currency:'INR'}},
        payments:[{id:'p1', date:'2026-03-09', amount:12.34, mode:'UPI'},
          {id:'p2', date:'2026-04-01', amount:5, mode:'Cash'},
          {id:'p3', date:'', amount:2, mode:'Bank'}]},
      {id:'foreign', number:'USD-1', updatedAt:'', snapshot:{companyDetails:{currency:'USD'}},
        payments:[{date:'2026-03-09', amount:900, mode:'Cash'}]}
    ];
    cashbookPeriod = {preset:'custom', start:'2026-03-01', end:'2026-03-31'};
    const receipts = cashbookInvoicePayments(state.invoices, 'INR');
    const totals = accountingTotals([...state.accountingEntries, ...receipts.filter((item) => dateInReportPeriod(item.date, cashbookPeriod))]);
    const html = renderCashbook();
    cashbookPeriod = {preset:'all', start:'', end:''};
    const allHtml = renderCashbook();
    state.invoices[0].payments.shift();
    const afterDelete = accountingTotals(cashbookInvoicePayments(state.invoices, 'INR'));
    state.invoices[0].payments[0].date = '2026-03-15';
    const afterDateCorrection = accountingTotals(cashbookInvoicePayments(state.invoices, 'INR')
      .filter((item) => dateInReportPeriod(item.date, {preset:'custom', start:'2026-03-01', end:'2026-03-31'})));
    return JSON.stringify({totals, html, allHtml, afterDelete, afterDateCorrection, manualCount:state.accountingEntries.length});
  })()`, context));
  assert.deepEqual(result.totals, { incomeCents: 11239, expenseCents: 2500, netCents: 8739 });
  assert.match(result.html, /Payment for INV-123/);
  assert.match(result.html, /Client &lt;A&gt;/);
  assert.match(result.html, /Managed on invoice/);
  assert.match(result.html, /1 invoice payment without a valid date excluded/);
  assert.doesNotMatch(result.html, /USD-1|2026-04-01/);
  assert.match(result.allHtml, /without a valid date included under All dates/);
  assert.match(result.allHtml, /Not recorded/);
  assert.deepEqual(result.afterDelete, { incomeCents: 700, expenseCents: 0, netCents: 700 });
  assert.deepEqual(result.afterDateCorrection, { incomeCents: 500, expenseCents: 0, netCents: 500 });
  assert.equal(result.manualCount, 2);
});

test('invalid invoice receipt amounts do not produce misleading cashbook totals', () => {
  const context = appContext();
  const html = vm.runInContext(`(() => {
    state = hydrateState(makeDefaultState());
    state.invoices = [{number:'INV-BAD', snapshot:{companyDetails:{currency:'INR'}},
      payments:[{date:'2026-03-01',amount:1e15,mode:'Cash'}]}];
    return renderCashbook();
  })()`, context);
  assert.match(html, /Cashbook unavailable:.*invalid payment amount/);
  assert.doesNotMatch(html, /Net movement/);
});

test('cashbook receipts persist through Drive merge and deleted receipts do not return', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const original = hydrateState(makeSampleHistory(hydrateState(makeDefaultState())));
    original.accountingEntries = normalizeAccountingEntries([${JSON.stringify(entry('manual'))}]);
    const invoice = original.invoices.find((item) => item.payments.length);
    original.settings.currency = invoice.snapshot.companyDetails.currency;
    const before = cashbookInvoicePayments(original.invoices, original.settings.currency).length;
    const restored = hydrateState(JSON.parse(JSON.stringify(original)));
    const changed = restored.invoices.find((item) => item.id === invoice.id);
    const payment = changed.payments.shift();
    changed.deletedPayments.push(payment);
    const merged = hydrateState(mergeDriveData(original, restored));
    const after = cashbookInvoicePayments(merged.invoices, original.settings.currency).length;
    return JSON.stringify({before, after, manualCount:merged.accountingEntries.length});
  })()`, context));
  assert.equal(result.after, result.before - 1);
  assert.ok(result.manualCount > 0);
});

test('adding a payment updates cashbook and ledger after reload, and failed saves roll back', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState(makeSampleHistory(hydrateState(makeDefaultState())));
    const invoice = state.invoices.find((item) => item.payments.length);
    state.currentInvoiceId = invoice.id;
    state.settings.currency = invoice.snapshot.companyDetails.currency;
    const before = cashbookInvoicePayments(state.invoices, state.settings.currency).reduce((sum, item) => sum + item.amountCents, 0);
    const beforeLedger = ledgerStatements(state, state.settings.currency, '2000-01-01', '2099-12-31').cashFlow.operating.receipts;
    class TestForm { reportValidity() { return true; } }
    globalThis.HTMLFormElement = TestForm;
    globalThis.FormData = class { get(key) { return {amount:'12.34',date:'15/03/2026',mode:'UPI'}[key]; } };
    document.getElementById = () => new TestForm();
    validateDateFields = () => true;
    showView = () => {};
    showToast = () => {};
    let saved;
    saveState = () => { saved = JSON.stringify(state); return true; };
    addInvoicePayment();
    const reloaded = hydrateState(JSON.parse(saved));
    const cashbookAfter = cashbookInvoicePayments(reloaded.invoices, reloaded.settings.currency).reduce((sum, item) => sum + item.amountCents, 0);
    const ledgerAfter = ledgerStatements(reloaded, reloaded.settings.currency, '2000-01-01', '2099-12-31').cashFlow.operating.receipts;
    const count = invoice.payments.length;
    const activityCount = state.activityLog.length;
    const updatedAt = invoice.updatedAt;
    saveState = () => false;
    addInvoicePayment();
    return JSON.stringify({cashbookChange:cashbookAfter-before, ledgerChange:ledgerAfter-beforeLedger,
      count, afterFailure:invoice.payments.length, activityCount, activityAfterFailure:state.activityLog.length,
      unchangedTimestamp:invoice.updatedAt === updatedAt, paymentHtml:renderInvoicePayments(invoice)});
  })()`, context));
  assert.equal(result.cashbookChange, 1234);
  assert.equal(result.ledgerChange, 1234);
  assert.equal(result.afterFailure, result.count);
  assert.equal(result.activityAfterFailure, result.activityCount);
  assert.equal(result.unchangedTimestamp, true);
  assert.match(result.paymentHtml, /data-invoice-payment-date-form/);
});

test('cashbook and ledger expose receipt and activation information according to role', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState(makeDefaultState());
    driveHistoryReady = true;
    const inactiveAdmin = renderLedger();
    driveHistoryReady = false;
    const offline = renderLedger();
    driveHistoryReady = true;
    driveAccountEmail = 'books@example.test';
    state.settings.roleAssignments = [{email:driveAccountEmail, role:'accountant'}];
    const inactiveAccountant = renderLedger();
    state.ledgerEnabled = true;
    state.invoices = [{id:'i', number:'SECRET-123', clientName:'Private Client', updatedAt:'',
      snapshot:{issueDate:'2026-03-01', companyDetails:{currency:'INR'}, presentationPackageId:'silver',
        discountPercent:0, taxRate:0, items:[{type:'item',quantity:1,sft:1,pricingBasis:'piece',rates:{silver:100}}]},
      payments:[{date:'2026-03-02', amount:10, mode:'UPI'}]}];
    const cashbook = renderCashbook();
    const ledger = renderLedger();
    return JSON.stringify({inactiveAdmin, offline, inactiveAccountant, cashbook, ledger});
  })()`, context));
  assert.match(result.inactiveAdmin, /data-action="ledger-activate"/);
  assert.match(result.offline, /Connect to Google Drive to activate/);
  assert.doesNotMatch(result.offline, /data-action="ledger-activate"/);
  assert.match(result.inactiveAccountant, /Ask an Admin/);
  assert.doesNotMatch(result.inactiveAccountant, /data-action="ledger-activate"/);
  assert.match(result.ledger, /Financial ledger: active/);
  assert.match(result.ledger, /Automatic invoice postings/);
  assert.match(result.ledger, /Invoice payment/);
  assert.doesNotMatch(result.ledger, /SECRET-123|Private Client|data-action="ledger-activate"/);
  assert.doesNotMatch(result.cashbook, /SECRET-123|Private Client/);
});

test('Drive merges keep the newest cashbook revision and propagate deletions', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const local = hydrateState(makeDefaultState());
    const remote = hydrateState(makeDefaultState());
    local.accountingEntries = normalizeAccountingEntries([
      ${JSON.stringify(entry('shared', { amountCents: 1800, updatedAt: '2026-03-09T10:00:00.000Z' }))},
      ${JSON.stringify(entry('deleted'))}
    ]);
    remote.accountingEntries = normalizeAccountingEntries([
      ${JSON.stringify(entry('shared', { amountCents: 1200, updatedAt: '2026-03-08T10:00:00.000Z' }))},
      ${JSON.stringify(entry('deleted'))}
    ]);
    local.deletedAccountingEntryIds = ['deleted'];
    const merged = mergeDriveData(local, remote);
    return JSON.stringify({
      entries: merged.accountingEntries.map((item) => [item.id, item.amountCents]),
      deleted: merged.deletedAccountingEntryIds
    });
  })()`, context));

  assert.deepEqual(result.entries, [['shared', 1800]]);
  assert.deepEqual(result.deleted, ['deleted']);
});

test('cashbook hydration rejects invalid dates and unsafe amounts', () => {
  const context = appContext();
  const invalidDate = entry('invalid-date', { date: '2026-02-31' });
  const invalidAmount = entry('invalid-amount', { amountCents: 0 });

  assert.throws(() => vm.runInContext(`normalizeAccountingEntries([${JSON.stringify(invalidDate)}])`, context), /invalid entry/);
  assert.throws(() => vm.runInContext(`normalizeAccountingEntries([${JSON.stringify(invalidAmount)}])`, context), /invalid entry/);
});

test('accrual statements balance and direct cash flow reconciles to cash', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const data = hydrateState(makeDefaultState());
    const journal = (id, date, cashFlow, lines) => ({ id, date, currency: 'INR', description: id, cashFlow, lines, at: '2026-01-01T00:00:00.000Z', actor: 'Test', actorEmail: '' });
    data.ledgerJournals = normalizeLedgerJournals([
      journal('opening', '2026-01-01', 'financing', [{accountId:'cash',amountCents:100000},{accountId:'equity',amountCents:-100000}]),
      journal('expense', '2026-02-02', 'operating', [{accountId:'materials',amountCents:12500},{accountId:'cash',amountCents:-12500}]),
      journal('asset', '2026-02-03', 'investing', [{accountId:'other-asset',amountCents:20000},{accountId:'cash',amountCents:-20000}])
    ], []);
    data.invoices = [{
      id:'invoice-1', number: 'INV-1', snapshot: { issueDate: '2026-02-01', companyDetails: {currency:'INR'}, presentationPackageId:'silver',
        discountPercent:0, taxRate:18, items:[{type:'item', quantity:1, sft:1, pricingBasis:'piece', rates:{silver:10000}}] },
      payments: [{amount:5900,date:'2026-02-04'}]
    }];
    const report = ledgerStatements(data, 'INR', '2026-02-01', '2026-02-28');
    return JSON.stringify({ assets:report.assets, liabilities:report.liabilities, equity:report.equity,
      income:report.income, expenses:report.expenses, profit:report.profit,
      openingCash:report.openingCash, cashFlow:report.cashFlow, closingCash:report.closingCash,
      cashBalance:report.balances.get('cash'), receivable:report.balances.get('receivable') });
  })()`, context));

  assert.deepEqual(result, {
    assets: 1267500, liabilities: 180000, equity: 1087500,
    income: 1000000, expenses: 12500, profit: 987500,
    openingCash: 100000, cashFlow: {
      operating: { receipts: 590000, payments: 12500 },
      investing: { receipts: 0, payments: 20000 },
      financing: { receipts: 0, payments: 0 }
    },
    closingCash: 657500, cashBalance: 657500, receivable: 590000
  });
});

test('statements isolate currencies, restate invoice revisions and reject undated payments', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const data = hydrateState(makeDefaultState());
    const invoice = { id:'invoice-2', number:'INV-2', snapshot:{issueDate:'2026-02-01', companyDetails:{currency:'USD'}, presentationPackageId:'silver',
      discountPercent:0, taxRate:0, items:[{type:'item', quantity:1, sft:1, pricingBasis:'piece', rates:{silver:100}}]}, payments:[] };
    data.invoices = [invoice];
    const before = ledgerStatements(data, 'USD', '2026-02-01', '2026-02-28').income;
    invoice.snapshot.items[0].rates.silver = 150;
    const after = ledgerStatements(data, 'USD', '2026-02-01', '2026-02-28').income;
    const inr = ledgerStatements(data, 'INR', '2026-02-01', '2026-02-28').income;
    invoice.payments.push({ amount:10, date:'' });
    let error = '';
    try { ledgerStatements(data, 'USD', '2026-02-01', '2026-02-28'); } catch (problem) { error = problem.message; }
    return JSON.stringify({before, after, inr, error});
  })()`, context));
  assert.equal(result.before, 10000);
  assert.equal(result.after, 15000);
  assert.equal(result.inr, 0);
  assert.match(result.error, /INV-2.*payment.*date/i);
});

test('overpayments and payments received before invoicing are shown as customer advances', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const data = hydrateState(makeDefaultState());
    const invoice = {id:'i',number:'INV-3',snapshot:{issueDate:'2026-03-01',companyDetails:{currency:'INR'},
      presentationPackageId:'silver',discountPercent:0,taxRate:0,
      items:[{type:'item',quantity:1,sft:1,pricingBasis:'piece',rates:{silver:100}}]},
      payments:[{date:'2026-02-01',amount:150}]};
    data.invoices = [invoice];
    const early = ledgerStatements(data,'INR','2026-02-01','2026-02-28');
    const later = ledgerStatements(data,'INR','2026-03-01','2026-03-31');
    return JSON.stringify({earlyReceivable:early.balances.get('receivable'),earlyLiability:early.liabilities,
      laterReceivable:later.balances.get('receivable'),laterLiability:later.liabilities,
      balanced:later.assets === later.liabilities + later.equity});
  })()`, context));
  assert.deepEqual(result, { earlyReceivable: 0, earlyLiability: 15000, laterReceivable: 0, laterLiability: 5000, balanced: true });
});

test('customer advances are classified once despite subsequent invoice and manual postings', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const data = hydrateState(makeDefaultState());
    const invoice = (id, amount, paid) => ({id,number:id,snapshot:{issueDate:'2026-03-01',companyDetails:{currency:'INR'},
      presentationPackageId:'silver',discountPercent:0,taxRate:0,
      items:[{type:'item',quantity:1,sft:1,pricingBasis:'piece',rates:{silver:amount}}]},
      payments:[{date:'2026-03-02',amount:paid}]});
    data.invoices = [invoice('overpaid', 100, 150), invoice('unpaid', 100, 20)];
    data.ledgerJournals = normalizeLedgerJournals([{id:'j',date:'2026-03-03',currency:'INR',description:'Expense',cashFlow:'operating',
      at:'',actor:'',actorEmail:'',lines:[{accountId:'materials',amountCents:1000},{accountId:'cash',amountCents:-1000}]}], []);
    const report = ledgerStatements(data,'INR','2026-03-01','2026-03-31');
    return JSON.stringify({receivable:report.balances.get('receivable'), advances:-report.balances.get('customer-advances'),
      cash:report.balances.get('cash'), receipts:report.cashFlow.operating.receipts,
      balanced:report.assets === report.liabilities + report.equity});
  })()`, context));
  assert.deepEqual(result, {receivable:8000, advances:5000, cash:16000, receipts:17000, balanced:true});
});

test('opening cash journal is not misclassified as period cash flow', () => {
  const context = appContext();
  vm.runInContext(`
    const data = hydrateState(makeDefaultState());
    data.ledgerJournals = normalizeLedgerJournals([{
      id:'opening', date:'2026-01-01', currency:'INR', description:'Opening', cashFlow:'opening',
      at:'', actor:'', actorEmail:'', lines:[{accountId:'cash',amountCents:100},{accountId:'equity',amountCents:-100}]
    }], []);
  `, context);
  assert.throws(() => vm.runInContext("ledgerStatements(data,'INR','2026-01-01','2026-01-31')", context), /opening balance falls inside/i);
  assert.equal(vm.runInContext("ledgerStatements(data,'INR','2026-01-02','2026-01-31').openingCash", context), 100);
});

test('journal validation rejects unbalanced lines and unclassified cash movements', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const j = { id:'j',date:'2026-01-01',currency:'INR',description:'test',cashFlow:'',at:'',actor:'',actorEmail:'',
      lines:[{accountId:'cash',amountCents:100},{accountId:'equity',amountCents:-90}] };
    const errors = [];
    try { normalizeLedgerJournals([j], []); } catch (error) { errors.push(error.message); }
    j.lines[1].amountCents = -100;
    try { normalizeLedgerJournals([j], []); } catch (error) { errors.push(error.message); }
    j.cashFlow = 'financing';
    return JSON.stringify({errors, valid:normalizeLedgerJournals([j], []).length});
  })()`, context));
  assert.equal(result.errors.length, 2);
  assert.equal(result.valid, 1);
});

test('active ledger protects invoices and conflicting remote deletions', () => {
  const context = appContext();
  vm.runInContext(`
    const first = hydrateState(makeDefaultState());
    const second = hydrateState(makeDefaultState());
    first.ledgerEnabled = true;
    first.invoices = [{ id:'invoice-1', quoteId:'quote-1', versions:[], updatedAt:'' }];
    second.deletedInvoiceIds = ['invoice-1'];
  `, context);
  assert.match(vm.runInContext("bulkDeletionBlockReason('invoices', first.invoices[0], first)", context), /protected/);
  assert.throws(() => vm.runInContext('mergeDriveData(first, second)', context), /deleted while the financial ledger was active/);
});

test('journal history merges without losing entries and rejects conflicting copies', () => {
  const context = appContext();
  vm.runInContext(`
    const first = hydrateState(makeDefaultState());
    const second = hydrateState(makeDefaultState());
    const journal = {id:'j',date:'2026-01-01',currency:'INR',description:'opening',cashFlow:'financing',at:'',actor:'',actorEmail:'',
      lines:[{accountId:'cash',amountCents:100},{accountId:'equity',amountCents:-100}]};
    first.ledgerEnabled = true;
    first.ledgerJournals = normalizeLedgerJournals([journal], []);
  `, context);
  assert.equal(vm.runInContext('mergeDriveData(first, second).ledgerJournals.length', context), 1);
  vm.runInContext("second.ledgerJournals = [{...first.ledgerJournals[0], description:'different'}]", context);
  assert.throws(() => vm.runInContext('mergeDriveData(first, second)', context), /conflicting/);
});

test('ledger activation and journal writes are verified before local state changes', async () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeDefaultState());
    driveAccountEmail = 'admin@example.test';
    driveHistoryReady = true;
    let remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
    let uploads = 0;
    let verifyUpload = true;
    let lastMessage = '';
    saveState = () => true;
    showView = () => {};
    showToast = (message) => { lastMessage = message; };
    setDriveStatus = () => {};
    getDriveAccessToken = async () => 'synthetic';
    findOrCreateDriveFolder = async () => ({ id:'folder' });
    findDriveFile = async () => ({ id:'backup' });
    loadDriveBackup = async () => hydrateState(JSON.parse(JSON.stringify(remoteData)));
    uploadDriveFile = async (token, folder, name, contents) => {
      uploads++;
      if (verifyUpload) remoteData = JSON.parse(contents);
    };
  `, context);

  assert.equal(await vm.runInContext("commitLedgerChange((data) => { data.ledgerEnabled = true; }, 'Activated')", context), true);
  assert.equal(vm.runInContext('state.ledgerEnabled && remoteData.ledgerEnabled && uploads === 1', context), true);
  vm.runInContext('verifyUpload = false', context);
  assert.equal(await vm.runInContext(`commitLedgerChange((data) => {
    data.ledgerAccounts.push({id:'custom', name:'Testing', type:'expense'});
  }, 'Saved')`, context), false);
  assert.equal(vm.runInContext('state.ledgerAccounts.length', context), 0);
  assert.match(vm.runInContext('lastMessage', context), /not confirmed.*Drive may have changed/i);
});

test('sample replacement resets the ledger rather than retaining real financial records', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const data = hydrateState(makeDefaultState());
    data.ledgerEnabled = true;
    data.ledgerAccounts = normalizeLedgerAccounts([{id:'custom', name:'Custom expense', type:'expense'}]);
    data.ledgerJournals = normalizeLedgerJournals([{
      id:'j',date:'2026-01-01',currency:'INR',description:'Opening',cashFlow:'opening',at:'',actor:'',actorEmail:'',
      lines:[{accountId:'cash',amountCents:100},{accountId:'equity',amountCents:-100}]
    }], data.ledgerAccounts);
    data.ledgerVendors = normalizeLedgerVendors([{id:'v',name:'Vendor',phone:'',email:'',address:'',updatedAt:'2026-01-01T00:00:00.000Z'}]);
    const sample = makeSampleHistory(data);
    return JSON.stringify([sample.ledgerEnabled, sample.ledgerAccounts.length, sample.ledgerJournals.length,
      sample.ledgerVendors.length, sample.ledgerVendors.some((vendor) => vendor.id === 'v')]);
  })()`, context));
  assert.deepEqual(result, [false, 0, 0, 2, false]);
});

test('both sample paths populate configured categories, project vendor dues and allocated balances', () => {
  const context = appContext();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'demo.js'), 'utf8'), context);
  const results = JSON.parse(vm.runInContext(`(() => {
    const base = makeDefaultState();
    base.settings.expenseCategories.push(...[
      ['contractor','Contractor','vendor-expense'],['rent','Office rent','office-expense'],['payroll','Payroll','salary']
    ].map(([id,name,type]) => ({id,name,type,active:true,updatedAt:new Date().toISOString()})));
    return JSON.stringify([makeSampleHistory(base),makeDemoData()].map((sample) => {
      const data = bookkeepingData(sample,{preset:'all',start:'',end:''},localDateString());
      const expenses = sample.bookkeeping.entries.filter((entry) => ['vendor-expense','office-expense','salary'].includes(entry.type));
      return {
        categories:expenses.every((entry) => sample.settings.expenseCategories.some((category) =>
          category.id === entry.expenseCategoryId && category.name === entry.expenseCategoryName && category.type === entry.type)),
        custom:expenses.every((entry) => !defaultExpenseCategories().some((category) => category.id === entry.expenseCategoryId)),
        vendorProjects:sample.bookkeeping.entries.filter((entry) => ['bill','vendor-payment','vendor-expense'].includes(entry.type))
          .every((entry) => sample.projects.some((project) => project.id === entry.projectId && project.delivery.phase === 'P2')
            && sample.ledgerVendors.some((vendor) => vendor.id === entry.vendorId)),
        officeUnmapped:expenses.filter((entry) => entry.type === 'office-expense').every((entry) => !entry.projectId),
        spending:data.spendingCents,pending:data.billRows[0].dueCents,unallocated:data.unallocated.length
      };
    }));
  })()`, context));
  for (const result of results) assert.deepEqual(result, {
    categories:true,custom:true,vendorProjects:true,officeUnmapped:true,spending:1600000,pending:500000,unallocated:0
  });
});

test('party picker includes customers and vendors for Accountant and escapes their details', () => {
  const context = appContext();
  const html = vm.runInContext(`(() => {
    state = hydrateState(makeDefaultState());
    state.ledgerEnabled = true;
    state.customers = [{id:'c',name:'Customer <A>',phone:'123',email:'c@example.test',address:'Address'}];
    state.ledgerVendors = normalizeLedgerVendors([{id:'v',name:'Vendor & Co',phone:'456',email:'',address:'',updatedAt:'2026-01-01T00:00:00.000Z'}]);
    driveAccountEmail = 'books@example.test';
    state.settings.roleAssignments = [{email:'books@example.test',role:'accountant'}];
    return renderLedger();
  })()`, context);
  assert.match(html, /value="customer:c">Customer &lt;A&gt; - 123/);
  assert.match(html, /value="vendor:v">Vendor &amp; Co - 456/);
  assert.match(html, /No customer or vendor/);
  assert.equal((html.match(/name="party"/g) || []).length, 2);
  assert.equal((vm.runInContext("ledgerLineMarkup([...LEDGER_DEFAULT_ACCOUNTS, ...state.ledgerAccounts])", context).match(/name="party"/g) || []).length, 1);
  assert.doesNotMatch(html, /data-ledger-vendor-form|id="ledgerAccountForm"/);
});

test('only admins can change ledger setup while accountants can still post journals', async () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeDefaultState());
    state.ledgerEnabled = true;
    driveAccountEmail = 'books@example.test';
    state.settings.roleAssignments = [{ email: driveAccountEmail, role: 'accountant' }];
    driveHistoryReady = true;
    let message = '';
    showToast = (text) => { message = text; };
  `, context);
  await vm.runInContext("activateLedger()", context);
  await vm.runInContext("addLedgerAccount({})", context);
  assert.match(vm.runInContext('message', context), /Only an Admin/);
  await vm.runInContext("saveLedgerVendor({})", context);
  assert.match(vm.runInContext('message', context), /Only an Admin/);
  assert.equal(vm.runInContext("hasPermission(ACTION_PERMISSIONS['ledger-add-line'])", context), true);
  assert.equal(vm.runInContext("hasPermission(ACTION_PERMISSIONS['ledger-activate'])", context), false);
});

test('ledger setup checks the latest Admin permission before uploading', async () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeDefaultState());
    state.ledgerEnabled = true;
    driveAccountEmail = 'admin@example.test';
    driveHistoryReady = true;
    const remote = hydrateState(JSON.parse(JSON.stringify(state)));
    remote.settings.roleAssignments = [{ email: driveAccountEmail, role: 'accountant' }];
    remote.settings.updatedAt = '9999-01-01';
    let uploads = 0;
    let message = '';
    showToast = (text) => { message = text; };
    setDriveStatus = () => {};
    getDriveAccessToken = async () => 'synthetic';
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'backup' });
    loadDriveBackup = async () => remote;
    uploadDriveFile = async () => { uploads++; };
  `, context);
  assert.equal(await vm.runInContext("commitLedgerChange(() => {}, 'Saved', 'settings.edit')", context), false);
  assert.equal(vm.runInContext('uploads', context), 0);
  assert.match(vm.runInContext('message', context), /permission.*changed/i);
});

test('vendor and journal history hydrate and merge without rewriting party snapshots', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const first = hydrateState(makeDefaultState());
    const second = hydrateState(makeDefaultState());
    const v1 = {id:'v',name:'Old vendor',phone:'123',email:'old@example.test',address:'Old address',updatedAt:'2026-01-01T00:00:00.000Z'};
    const v2 = {...v1,name:'New vendor',updatedAt:'2026-01-02T00:00:00.000Z'};
    first.ledgerVendors = normalizeLedgerVendors([v1]);
    second.ledgerVendors = normalizeLedgerVendors([v2, {id:'v2',name:'Other',phone:'',email:'',address:'',updatedAt:v2.updatedAt}]);
    first.ledgerEnabled = true;
    first.ledgerJournals = normalizeLedgerJournals([{id:'j',date:'2026-01-01',currency:'INR',description:'Expense',cashFlow:'operating',
      party:ledgerSelectedParty(first, 'vendor:v'),at:'',actor:'',actorEmail:'',
      lines:[{accountId:'materials',amountCents:100},{accountId:'cash',amountCents:-100}]}], []);
    const merged = hydrateState(mergeDriveData(first, second));
    const old = makeDefaultState(); delete old.ledgerVendors; delete old.ledgerJournals;
    return JSON.stringify({vendors:merged.ledgerVendors, party:merged.ledgerJournals[0].party,
      legacy:hydrateState(old).ledgerVendors, html:(state = merged, renderLedger())});
  })()`, context));
  assert.equal(result.vendors.length, 2);
  assert.equal(result.vendors[0].name, 'New vendor');
  assert.deepEqual(result.party, {type:'vendor',id:'v',name:'Old vendor',phone:'123',email:'old@example.test',address:'Old address'});
  assert.match(result.html, /Vendor: Old vendor<br>123<br>old@example\.test<br>Old address/);
  assert.deepEqual(result.legacy, []);
  assert.throws(() => vm.runInContext("ledgerSelectedParty(state, 'vendor:missing')", context), /no longer exists/);
  assert.throws(() => vm.runInContext("ledgerSelectedParty(state, 'other:v')", context), /valid customer or vendor/);
  assert.throws(() => vm.runInContext("normalizeLedgerJournals([{...state.ledgerJournals[0], party:{type:'vendor'}}], [])", context), /invalid customer or vendor/);
  assert.throws(() => vm.runInContext("normalizeLedgerJournals([{...state.ledgerJournals[0], lines:[{...state.ledgerJournals[0].lines[0], party:{type:'customer'}}, state.ledgerJournals[0].lines[1]]}], [])", context), /invalid customer or vendor/);
  assert.throws(() => vm.runInContext("normalizeLedgerVendors([{...state.ledgerVendors[0], name:'Conflicting'}, state.ledgerVendors[0]])", context), /conflicting/);
});

test('line-level parties survive Drive merge without changing financial reports', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const first = hydrateState(makeDefaultState()), second = hydrateState(makeDefaultState());
    const party = {type:'customer',id:'c',name:'Original',phone:'123',email:'',address:''};
    const journal = {id:'j',date:'2026-02-01',currency:'INR',description:'Sale',cashFlow:'operating',at:'',actor:'',actorEmail:'',
      lines:[{accountId:'cash',amountCents:100,party},{accountId:'sales',amountCents:-100}]};
    first.ledgerJournals = normalizeLedgerJournals([journal], []);
    const merged = hydrateState(mergeDriveData(first, second));
    const report = ledgerStatements(merged, 'INR', '2026-02-01', '2026-02-28');
    return JSON.stringify({lines:merged.ledgerJournals[0].lines, income:report.income, cash:report.closingCash});
  })()`, context));
  assert.deepEqual(result.lines[0].party, {type:'customer',id:'c',name:'Original',phone:'123',email:'',address:''});
  assert.equal('party' in result.lines[1], false);
  assert.equal(result.income, 100);
  assert.equal(result.cash, 100);
});

test('vendor saves without ledger activation and selected-party journals use verified Drive writes and reject stale contacts', async () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeDefaultState());
    state.ledgerEnabled = false;
    state.customers = [{id:'c',name:'Customer',phone:'123',email:'',address:'Home',googleLocation:'',createdAt:'',updatedAt:''}];
    driveAccountEmail = 'admin@example.test';
    driveHistoryReady = true;
    let remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
    let lastMessage = '';
    FormData = class { constructor(form) { this.values = form.values; } get(key) { return this.values[key] ?? null; } };
    saveState = () => true; showView = () => {}; showToast = (message) => { lastMessage = message; };
    setDriveStatus = () => {}; getDriveAccessToken = async () => 'synthetic';
    findOrCreateDriveFolder = async () => ({id:'folder'}); findDriveFile = async () => ({id:'backup'});
    loadDriveBackup = async () => hydrateState(JSON.parse(JSON.stringify(remoteData)));
    uploadDriveFile = async (token, folder, name, contents) => { remoteData = JSON.parse(contents); };
    const row = (account, debit, credit, party) => ({querySelector: (selector) => ({
      value: selector.includes('accountId') ? account : selector.includes('debit') ? debit : selector.includes('credit') ? credit : party
    })});
    const journalForm = (firstParty, secondParty = '') => ({values:{date:'2026-02-01',currency:'INR',description:'Expense',cashFlow:'operating'},
      querySelectorAll: () => [row('materials','1.00','',firstParty),row('cash','','1.00',secondParty)]});
  `, context);
  await vm.runInContext("saveLedgerVendor({values:{name:'Vendor',phone:'456',email:'v@example.test',address:'Office'}})", context);
  assert.equal(vm.runInContext('remoteData.ledgerVendors.length', context), 1);
  assert.equal(vm.runInContext('remoteData.ledgerEnabled', context), false);
  vm.runInContext('state.ledgerEnabled = remoteData.ledgerEnabled = true;', context);
  await vm.runInContext("addLedgerJournal(journalForm('vendor:' + state.ledgerVendors[0].id, 'customer:c'))", context);
  assert.equal(vm.runInContext('remoteData.ledgerJournals[0].lines[0].party.name', context), 'Vendor');
  assert.equal(vm.runInContext('remoteData.ledgerJournals[0].lines[1].party.name', context), 'Customer');
  assert.equal(vm.runInContext("'party' in remoteData.ledgerJournals[0]", context), false);
  assert.match(vm.runInContext("renderLedger()", context), /Materials expense: Dr.*Vendor: Vendor<br>456<br>v@example\.test<br>Office/);
  assert.match(vm.runInContext("renderLedger()", context), /Cash and bank: Cr.*Customer: Customer<br>123<br>Home/);
  await vm.runInContext("saveLedgerVendor({values:{id:state.ledgerVendors[0].id,name:'Renamed',phone:'456',email:'v@example.test',address:'Office'}})", context);
  assert.equal(vm.runInContext('remoteData.ledgerJournals[0].lines[0].party.name', context), 'Vendor');
  await vm.runInContext("addLedgerJournal(journalForm('customer:c'))", context);
  assert.equal(vm.runInContext("remoteData.ledgerJournals.some((j) => j.lines[0].party && j.lines[0].party.type === 'customer' && !j.lines[1].party)", context), true);
  await vm.runInContext("addLedgerJournal(journalForm(''))", context);
  assert.equal(vm.runInContext('remoteData.ledgerJournals.length', context), 3);
  await vm.runInContext("addLedgerJournal(journalForm('', 'customer:missing'))", context);
  assert.match(vm.runInContext('lastMessage', context), /no longer exists/);
  vm.runInContext("remoteData.customers[0].name = 'Changed'; remoteData.customers[0].updatedAt = '2099-01-01T00:00:00.000Z'", context);
  await vm.runInContext("addLedgerJournal(journalForm('', 'customer:c'))", context);
  assert.match(vm.runInContext('lastMessage', context), /selected customer or vendor changed/);
  assert.equal(vm.runInContext('remoteData.ledgerJournals.length', context), 3);
});

test('vendor reports separate project dues, cumulative payments, period payments and paying accounts', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    const links={vendorId:'vendor',projectId:'project-a',projectName:'Project A'};
    state.ledgerVendors=[{id:'vendor',name:'Vendor',phone:'',email:'',address:'',updatedAt:'2025-01-01T00:00:00.000Z'}];
    state.bookkeeping.entries=state.bookkeeping.entries.map((entry)=>
      ['bill','vendor-payment'].includes(entry.type)?{...entry,...links}:entry);
    state.bookkeeping.entries.push(
      makeEntry('vendor-payment','second',{...links,billId:'bill',party:'Vendor',accountId:'bank2',date:'2025-01-20',amountCents:500}),
      makeEntry('vendor-payment','future',{...links,billId:'bill',party:'Vendor',accountId:'cash',date:'2025-02-02',amountCents:1000}),
      makeEntry('vendor-expense','direct',{...links,projectId:'project-b',projectName:'Project B',party:'Vendor',accountId:'cash',date:'2025-01-21',amountCents:300}),
      makeEntry('office-expense','office',{party:'Office expense',accountId:'cash',date:'2025-01-21',amountCents:400}),
      makeEntry('vendor-expense','reversed',{...links,party:'Vendor',accountId:'cash',date:'2025-01-21',amountCents:990}),
      makeEntry('void','reverse',{targetId:'reversed'}));
    const selected={preset:'custom',start:'2025-01-15',end:'2025-01-31'};
    const data=bookkeepingData(state,selected,selected.end);
    const report=bookkeepingVendorReportData(data,selected,selected.end);
    businessReportTab='vendors';
    businessReportPeriod=selected;
    const html=renderReports();
    const merged=mergeBookkeeping(state.bookkeeping,JSON.parse(JSON.stringify(state.bookkeeping)));
    return JSON.stringify({report,html,project:merged.entries.find((entry)=>entry.id==='second').projectName});
  })()`, context));
  assert.deepEqual(result.report.totals, { billed: 5300, paid: 2800, pending: 2500, periodPaid: 800 });
  assert.deepEqual(result.report.groups.map((group) => [group.project, group.paid, group.pending]), [
    ['Project A', 2500, 2500], ['Project B', 300, 0]
  ]);
  assert.deepEqual(result.report.accounts.map((group) => [group.accountId, group.paid]), [
    ['bank1', 2000], ['bank2', 500], ['cash', 300]
  ]);
  assert.equal(result.project, 'Project A');
  assert.match(result.html, /Total payment made/);
  assert.match(result.html, /Total pending/);
  assert.match(result.html, /Payments by account and project/);
  assert.doesNotMatch(result.html, /Employee|NaN|Infinity/);
});

test('vendor expenses and bills require projects while office and salary expenses retain their categories', () => {
  const context = appContext();
  context.FormData = class {
    constructor(form) { this.values = form.values; }
    get(key) { return this.values[key]; }
  };
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    driveHistoryReady=true;
    saveState=()=>true;
    showView=()=>{};
    let message='';
    showToast=(text)=>{message=text;};
    state.ledgerVendors=[{id:'vendor',name:'Vendor',phone:'',email:'',address:'',updatedAt:'2025-01-01T00:00:00.000Z'}];
    const project=state.projects[0];
    const form=(type,fields)=>({dataset:{bookkeepingForm:type},reportValidity:()=>true,
      values:{date:'2025-01-20',accountId:'cash',amount:'1.25',...fields}});
    const before=JSON.stringify(state.bookkeeping);
    submitBookkeeping(form('expense',{expenseType:'vendor-expense',vendorId:'vendor'}));
    const rejected=before===JSON.stringify(state.bookkeeping);
    const error=message;
    submitBookkeeping(form('expense',{expenseType:'office-expense',description:'Office maintenance'}));
    submitBookkeeping(form('expense',{expenseType:'salary',party:'Employee'}));
    submitBookkeeping(form('expense',{expenseType:'vendor-expense',vendorId:'vendor',projectId:project.id}));
    saveVendorBill(form('bill',{vendorId:'vendor',projectId:project.id,amount:'10'}));
    const bill=state.bookkeeping.entries.at(-1);
    project.name='Renamed project';
    submitBookkeeping(form('vendor-payment',{billId:bill.id,amount:'2'}));
    const payment=state.bookkeeping.entries.at(-1);
    const saved=state.bookkeeping.entries.slice(-5);
    const snapshot=JSON.stringify(state.bookkeeping);
    saveState=()=>false;
    submitBookkeeping(form('expense',{expenseType:'office-expense'}));
    bookkeepingTab='expenses';
    return JSON.stringify({rejected,error,types:saved.map((entry)=>entry.type),
      linked:saved.filter((entry)=>entry.vendorId).every((entry)=>entry.projectId===project.id),
      originalName:payment.projectName===bill.projectName,rollback:snapshot===JSON.stringify(state.bookkeeping),
      html:renderBookkeeping()});
  })()`, context));
  assert.equal(result.rejected, true);
  assert.match(result.error, /Choose a project/);
  assert.deepEqual(result.types, ['office-expense', 'salary', 'vendor-expense', 'bill', 'vendor-payment']);
  assert.equal(result.linked, true);
  assert.equal(result.originalName, true);
  assert.equal(result.rollback, true);
  assert.match(result.html, />Add expense<\/button>/);
  assert.doesNotMatch(result.html, />Save entry<\/button>/);
});

test('dashboard reports recorded bank balances and accepted order values without adding linked invoices twice', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    hasPermission=()=>true;
    const balances=renderDashboardBalances();
    state.invoices[0].snapshot.companyDetails.currency='USD';
    state.invoices[0].snapshot.items[0].rate=50;
    state.invoices[0].snapshot.items[0].rates[state.invoices[0].snapshot.presentationPackageId]=50;
    state.invoices[0].payments=[];
    const project=(id,phase,budget)=>({id,name:id,status:projectOverallStage(phase),budget,estimatedCost:10,payments:[],
      delivery:{...newProjectDelivery(state.settings,10),phase}});
    state.projects=[project('bidding','P0',100),project('accepted','P1',200),project('complete','completed',300),
      {...project('linked','P2',999),sourceInvoiceId:'invoice'}];
    const visible=renderDashboardOrderBook();
    hasPermission=(permission)=>permission!=='view.invoices';
    const restricted=renderDashboardOrderBook();
    return JSON.stringify({visible,restricted,balances});
  })()`, context));
  assert.match(result.visible, /₹500\.00/);
  assert.match(result.visible, /\$50\.00/);
  assert.doesNotMatch(result.visible, /₹600\.00|999\.00/);
  assert.match(result.restricted, /1 projects excluded/);
  assert.doesNotMatch(result.restricted, /\$50\.00/);
  assert.match(result.balances, /Bank 1/);
  assert.match(result.balances, /Cash/);
  assert.match(result.balances, /unallocated invoice payments/);
});

test('expense category settings support adding, renaming and disabling with validation and rollback', () => {
  const context = appContext();
  context.FormData = class {
    constructor(form) { this.values = form.values; }
    get(key) { return this.values[key]; }
  };
  const result = JSON.parse(vm.runInContext(`(() => {
    state=makeDefaultState();
    saveState=()=>true; showView=()=>{};
    let message=''; showToast=(value)=>{message=value;};
    const form=(values)=>({values,reportValidity:()=>true});
    saveExpenseCategory(form({name:'Office rent',type:'office-expense',active:'on'}));
    const category=state.settings.expenseCategories.find((entry)=>entry.name==='Office rent');
    saveExpenseCategory(form({id:category.id,name:'Rent and utilities',type:'office-expense'}));
    const disabled=state.settings.expenseCategories.find((entry)=>entry.id===category.id);
    const before=JSON.stringify(state.settings);
    saveExpenseCategory(form({name:'salary expense',type:'office-expense',active:'on'}));
    const duplicate=message;
    saveExpenseCategory(form({id:category.id,name:'Changed type',type:'salary',active:'on'}));
    const immutable=message;
    saveState=()=>false;
    saveExpenseCategory(form({id:category.id,name:'Unsaved',type:'office-expense',active:'on'}));
    const rollback=before===JSON.stringify(state.settings);
    hasPermission=()=>false;
    saveExpenseCategory(form({name:'Denied',type:'salary',active:'on'}));
    const denied=message;
    const backup=JSON.parse(JSON.stringify(state));
    delete backup.settings.expenseCategories;
    return JSON.stringify({disabled,duplicate,immutable,rollback,denied,
      defaults:hydrateState(backup).settings.expenseCategories.length,html:renderExpenseCategorySettings()});
  })()`, context));
  assert.equal(result.disabled.name, 'Rent and utilities');
  assert.equal(result.disabled.active, false);
  assert.match(result.duplicate, /unique/);
  assert.match(result.immutable, /type cannot be changed/);
  assert.equal(result.rollback, true);
  assert.match(result.denied, /Only an Admin/);
  assert.equal(result.defaults, 3);
  assert.match(result.html, /Rent and utilities \(disabled\)/);
});

test('configured expense categories drive financial behavior and preserve historical report labels', () => {
  const context = appContext();
  context.FormData = class {
    constructor(form) { this.values = form.values; }
    get(key) { return this.values[key]; }
  };
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    driveHistoryReady=true; saveState=()=>true; showView=()=>{};
    let message=''; showToast=(value)=>{message=value;};
    state.settings.expenseCategories=normalizeExpenseCategories([
      ...defaultExpenseCategories().map((entry)=>({...entry,active:false})),
      {id:'rent',name:'Office rent',type:'office-expense',active:true,updatedAt:'2025-01-01T00:00:00.000Z'},
      {id:'contractor',name:'Contractor',type:'vendor-expense',active:true,updatedAt:'2025-01-01T00:00:00.000Z'}
    ]);
    const html=bookkeepingExpenseForm(state.bookkeeping);
    const form=(category)=>({dataset:{bookkeepingForm:'expense'},reportValidity:()=>true,
      values:{expenseType:category,date:'2025-01-20',amount:'12.50',accountId:'cash'}});
    submitBookkeeping(form('rent'));
    const saved=state.bookkeeping.entries.at(-1);
    const snapshot=JSON.stringify(state.bookkeeping);
    submitBookkeeping(form('contractor'));
    const vendorRejected=snapshot===JSON.stringify(state.bookkeeping);
    state.settings.expenseCategories.find((entry)=>entry.id==='rent').name='Renamed rent';
    businessReportTab='spending'; businessReportPeriod=period;
    const report=renderReports();
    state.settings.expenseCategories.find((entry)=>entry.id==='rent').active=false;
    submitBookkeeping(form('rent'));
    const disabledRejected=snapshot===JSON.stringify(state.bookkeeping);
    const merged=mergeBookkeeping(state.bookkeeping,JSON.parse(JSON.stringify(state.bookkeeping)));
    return JSON.stringify({html,saved,vendorRejected,disabledRejected,message,report,
      persisted:merged.entries.find((entry)=>entry.id===saved.id).expenseCategoryName});
  })()`, context));
  assert.match(result.html, /value="rent">Office rent/);
  assert.doesNotMatch(result.html, /<option value="vendor-expense"/);
  assert.match(result.html, /data-expense-fields="vendor-expense" hidden/);
  assert.equal(result.saved.type, 'office-expense');
  assert.equal(result.saved.expenseCategoryId, 'rent');
  assert.equal(result.saved.expenseCategoryName, 'Office rent');
  assert.equal(result.vendorRejected, true);
  assert.equal(result.disabledRejected, true);
  assert.match(result.message, /available expense category/);
  assert.match(result.report, /Office rent<\/td><td>₹12\.50/);
  assert.doesNotMatch(result.report, /Renamed rent<\/td>/);
  assert.equal(result.persisted, 'Office rent');
});

test('expense category sync preserves independent additions and disabled categories against stale copies', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const first=makeDefaultState(),second=makeDefaultState();
    first.settings.expenseCategories[0]={...first.settings.expenseCategories[0],active:false,updatedAt:'2025-01-02T00:00:00.000Z'};
    first.settings.expenseCategories.push({id:'rent',name:'Rent',type:'office-expense',active:true,updatedAt:'2025-01-02T00:00:00.000Z'});
    second.settings.expenseCategories.push({id:'utilities',name:'Utilities',type:'office-expense',active:true,updatedAt:'2025-01-03T00:00:00.000Z'});
    second.settings.updatedAt='2025-01-04T00:00:00.000Z';
    const merged=mergeDriveData(first,second);
    const stale=makeDefaultState(); delete stale.settings.expenseCategories;
    const again=mergeDriveData(merged,stale);
    let conflict='';
    const changed=JSON.parse(JSON.stringify(first.settings.expenseCategories));
    changed[0].active=true;
    try{mergeExpenseCategories(first.settings.expenseCategories,changed);}catch(error){conflict=error.message;}
    return JSON.stringify({categories:again.settings.expenseCategories,conflict});
  })()`, context));
  assert.equal(result.categories.length, 5);
  assert.equal(result.categories.find((entry) => entry.id === 'vendor-expense').active, false);
  assert.match(result.conflict, /conflicting changes/);
});

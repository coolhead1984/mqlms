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
  assert.match(result.dashboard, /Open Accounting/);
  assert.doesNotMatch(result.dashboard, /Quotations|Active leads|projects/i);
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
    return JSON.stringify([sample.ledgerEnabled, sample.ledgerAccounts.length, sample.ledgerJournals.length, sample.ledgerVendors.length]);
  })()`, context));
  assert.deepEqual(result, [false, 0, 0, 0]);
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

test('vendor saves and selected-party journals use verified Drive writes and reject stale contacts', async () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeDefaultState());
    state.ledgerEnabled = true;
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

'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function appContext() {
  const element = { classList: { toggle() {}, add() {}, remove() {} }, lastChild: {}, innerHTML: '', querySelectorAll: () => [] };
  const listeners = {};
  const context = vm.createContext({
    document: { getElementById: () => element, querySelectorAll: () => [], addEventListener(type, handler) { (listeners[type] ||= []).push(handler); } },
    window: { addEventListener() {}, setTimeout() {}, clearTimeout() {}, confirm: () => true },
    navigator: { onLine: true },
    localStorage: { getItem: () => null, setItem() {} },
    URL, console, listeners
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

const balanceAdjustmentFixture = `
  ${bookkeepingFixture}
  invoice.payments = invoice.payments.filter((payment) => payment.id !== 'unallocated');
  state.bookkeeping.entries.push(makeEntry('allocation','later-allocation',{invoiceId:'invoice',paymentId:'later',accountId:'bank1'}));
  state = hydrateState(state);
  driveAccountEmail = 'admin@example.test'; driveHistoryReady = true;
  let remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
  let uploads = 0, lastMessage = '', confirmation = '';
  const originalBook = JSON.parse(JSON.stringify(state.bookkeeping));
  const originalInvoices = JSON.parse(JSON.stringify(state.invoices));
  const button = {disabled:false};
  const form = {dataset:{bookkeepingForm:'balance-adjustment'},
    values:{accountId:'bank1',date:'2025-01-10',actualBalance:'90.05',reason:'Reconciliation difference'},
    reportValidity:() => true,querySelector:() => button};
  window.confirm = (message) => {confirmation=message;return true;};
  saveState = () => true; showView = () => {}; showToast = (message) => {lastMessage=message;}; setDriveStatus = () => {};
  getDriveAccessToken = async () => 'synthetic';
  findOrCreateDriveFolder = async () => ({id:'folder'}); findDriveFile = async () => ({id:'backup'});
  loadDriveBackup = async () => hydrateState(JSON.parse(JSON.stringify(remoteData)));
  uploadDriveFile = async (token,folder,name,contents) => {uploads++;remoteData=JSON.parse(contents);};
`;

function adjustmentContext() {
  const context = appContext();
  context.FormData = class {
    constructor(form) { this.values = form.values; }
    get(key) { return this.values[key] ?? null; }
  };
  vm.runInContext(balanceAdjustmentFixture, context);
  return context;
}

test('balance adjustments post precise dated excess, shortage, zero and overdraft balances without rewriting history', async () => {
  for (const [actual, difference] of [['90.05',205],['80.01',-799],['0',-8800],['-2.15',-9015]]) {
    const context = adjustmentContext();
    context.actual = actual;
    vm.runInContext('form.values.actualBalance = actual',context);
    assert.equal(await vm.runInContext('submitBookkeeping(form)',context),true,vm.runInContext('lastMessage',context));
    const result = JSON.parse(vm.runInContext(`JSON.stringify((() => {
      const posted = state.bookkeeping.entries.find((entry) => entry.sourceId?.startsWith('balance-adjustment-'));
      const onDate = bookkeepingData(state,period,'2025-01-10');
      const before = bookkeepingData(state,period,'2025-01-09');
      const later = bookkeepingData(state,{preset:'all',start:'',end:''},'2025-02-01');
      businessReportTab = 'balance-sheet'; businessReportPeriod = {preset:'all',start:'',end:''};
      return {posted,uploads,confirmation,lastMessage,buttonDisabled:button.disabled,
        balance:onDate.balances.get('bank1'),before:before.balances.get('bank1'),later:later.balances.get('bank1'),
        others:[onDate.balances.get('bank2'),onDate.balances.get('cash')],
        income:onDate.otherIncomeCents,expense:onDate.directExpenseCents,report:renderReports(),
        preserved:sameJsonData(state.invoices,originalInvoices)
          && sameJsonData(state.bookkeeping.accounts,originalBook.accounts)
          && originalBook.entries.every((entry) => state.bookkeeping.entries.some((item) => sameJsonData(item,entry)))};
    })())`,context));
    assert.equal(result.posted.type,difference > 0 ? 'income' : 'expense');
    assert.equal(result.posted.amountCents,Math.abs(difference));
    assert.equal(result.posted.ledgerAccountName,`Bank/cash adjustment ${result.posted.type}`);
    assert.match(result.posted.description,/Book 88\.00 -> actual .*Reconciliation difference/);
    assert.equal(result.balance,8800+difference);
    assert.equal(result.before,10000);
    assert.equal(result.later,9500+difference);
    assert.deepEqual(result.others,[0,500]);
    assert.equal(result.income,Math.max(difference,0));
    assert.equal(result.expense,1000+Math.max(-difference,0));
    assert.equal(result.preserved,true);
    assert.equal(result.uploads,1);
    assert.equal(result.buttonDisabled,false);
    assert.match(result.confirmation,/end of 2025-01-10.*|opening balances and existing transactions stay unchanged/s);
    assert.match(result.lastMessage,/saved and verified/);
    assert.match(result.report,/Balanced ✔/);
    vm.runInContext("voidBookkeepingEntry(state.bookkeeping.entries.find((entry) => entry.sourceId?.startsWith('balance-adjustment-')).id)",context);
    assert.equal(vm.runInContext("bookkeepingData(state,period,'2025-01-10').balances.get('bank1')",context),8800);
    assert.match(vm.runInContext('renderReports()',context),/Balanced ✔/);
  }
});

test('balance adjustments reject stale postings and receipts, and do not report unverified saves as success', async () => {
  for (const scenario of ['stale-entry','stale-receipt','stale-ledger','unverified','unrelated']) {
    const context = adjustmentContext();
    context.scenario = scenario;
    vm.runInContext(`
      if (scenario === 'stale-entry' || scenario === 'unrelated') remoteData.bookkeeping.entries.push(
        makeEntry('income','concurrent',{accountId:scenario === 'unrelated' ? 'bank2' : 'bank1',amountCents:100,
          ledgerAccountId:'other-income',ledgerAccountName:'Other income'}));
      if (scenario === 'stale-receipt') {
        remoteData.invoices[0].payments.push({id:'concurrent-payment',date:'2025-01-10',amount:1});
        remoteData.bookkeeping.entries.push(makeEntry('allocation','concurrent-allocation',{
          accountId:'bank1',invoiceId:'invoice',paymentId:'concurrent-payment'}));
      }
      if (scenario === 'stale-ledger') {
        const ledger=remoteData.settings.expenseCategories.find((entry)=>entry.id==='bank-cash-adjustment-income');
        ledger.name='Reconciliation excess';ledger.updatedAt='2099-01-01T00:00:00.000Z';
      }
      if (scenario === 'unverified') uploadDriveFile = async () => {uploads++;};
    `,context);
    const saved = await vm.runInContext('saveBookkeepingBalanceAdjustment(form)',context);
    assert.equal(saved,scenario === 'unrelated',vm.runInContext('lastMessage',context));
    if (scenario === 'unrelated') {
      assert.equal(vm.runInContext("bookkeepingData(state,period,'2025-01-10').balances.get('bank2')",context),100);
      assert.equal(vm.runInContext("bookkeepingData(state,period,'2025-01-10').balances.get('bank1')",context),9005);
    } else {
      assert.equal(vm.runInContext('sameJsonData(state.bookkeeping,originalBook)',context),true);
      assert.equal(vm.runInContext('uploads',context),scenario === 'unverified' ? 1 : 0);
      assert.match(vm.runInContext('lastMessage',context),scenario === 'unverified' ? /not confirmed/ : /changed elsewhere/);
    }
    assert.equal(vm.runInContext('button.disabled',context),false);
  }
});

test('balance adjustments validate account, dates, amounts, reasons, receipts, permissions and confirmation', async () => {
  for (const [change,message] of [
    ["form.values.accountId='owner-account'",/business bank or cash/],
    ["form.values.accountId='missing'",/business bank or cash/],
    ["form.values.date='2024-12-31'",/opening date and today/],
    ["form.values.date='2999-01-01'",/opening date and today/],
    ["state.bookkeeping.accounts[1].openingDate='2025-01-11';form.values.accountId='bank2'",/opening date and today/],
    ["form.values.actualBalance='1.001'",/two decimal places/],
    ["form.values.actualBalance='1000000000.01'",/1,000,000,000/],
    ["form.values.actualBalance='-1';form.values.accountId='cash'",/cash balance cannot be negative/],
    ["form.values.reason='   '",/adjustment reason/],
    ["form.values.reason='x'.repeat(361)",/adjustment reason/],
    ["state.settings.expenseCategories.find((entry)=>entry.id==='bank-cash-adjustment-income').active=false",/Admin must enable/],
    ["state.invoices[0].payments.push({id:'unassigned',date:'2025-01-10',amount:1})",/received-in accounts and valid dates/],
    ["state.invoices[0].payments[1].date=''",/received-in accounts and valid dates/],
    ["hasPermission=()=>false",/connected Admin/],
    ["state.settings.roleAssignments=[{email:'owner@example.test',role:'admin'},{email:'admin@example.test',role:'accountant'}]",/connected Admin/],
    ["driveHistoryReady=false",/connected Admin/],
    ["form.values.actualBalance='88'",/Balances match/],
    ["window.confirm=()=>false",null]
  ]) {
    const context = adjustmentContext();
    vm.runInContext(change,context);
    await vm.runInContext('saveBookkeepingBalanceAdjustment(form)',context);
    assert.equal(vm.runInContext('uploads',context),0,change);
    if (message) assert.match(vm.runInContext('lastMessage',context),message,change);
  }
});

test('daily close needs matching counted balances, is Admin-only and locks closed balances until reopened', async () => {
  const context = adjustmentContext();
  const result = JSON.parse(await vm.runInContext(`(async () => {
    const closeForm = {dataset:{bookkeepingForm:'day-close'}, reportValidity:() => true, querySelector:() => null,
      values:{date:'2025-01-10','count-bank1':'88','count-bank2':'0','count-cash':'4',note:'Evening count'}};
    const out = {};
    await submitBookkeeping(closeForm);
    out.mismatch = lastMessage; out.uploadsAfterMismatch = uploads;
    closeForm.values['count-cash'] = '5';
    state.settings.roleAssignments = [{email:'owner@example.test',role:'admin'},{email:'admin@example.test',role:'accountant'}];
    await submitBookkeeping(closeForm);
    out.accountant = lastMessage;
    state.settings.roleAssignments = [];
    out.closed = await submitBookkeeping(closeForm);
    const close = bookkeepingDayCloses(state.bookkeeping)[0];
    out.close = close && {date:close.date, counts:close.counts, note:close.description};
    bookkeepingTab = 'accounts';
    const page = renderBookkeeping();
    out.page = /Books closed through <strong>2025-01-10/.test(page) && page.includes('data-action="bookkeeping-reopen-day"');
    const transfer = (date) => ({...state.bookkeeping, entries:[...state.bookkeeping.entries, bookkeepingEntry('transfer',{date,accountId:'bank1',toAccountId:'cash',amountCents:100})]});
    out.backdated = saveBookkeeping(transfer('2025-01-09'), 'Saved'); out.backdatedMessage = lastMessage;
    voidBookkeepingEntry('transfer'); out.voidMessage = lastMessage;
    out.bill = saveBookkeeping({...state.bookkeeping, entries:[...state.bookkeeping.entries, bookkeepingEntry('bill',{date:'2025-01-05',party:'Late bill',amountCents:700})]}, 'Saved');
    out.later = saveBookkeeping(transfer('2025-01-11'), 'Saved');
    out.reopened = await reopenBookkeepingDay(close.id);
    out.afterReopen = saveBookkeeping(transfer('2025-01-09'), 'Saved');
    out.badClose = [{amountCents:5,counts:[{accountId:'bank1',cents:1}]},{counts:[{accountId:'nope',cents:1}]},{counts:[]}].map((fields) => {
      try { normalizeBookkeeping({...state.bookkeeping, entries:[...state.bookkeeping.entries, {...bookkeepingEntry('day-close',{date:'2025-01-12'}), ...fields}]}); return false; } catch { return true; }
    });
    return JSON.stringify(out);
  })()`, context));
  assert.match(result.mismatch, /do not match.*Cash: books .*5\.00, counted .*4\.00/);
  assert.equal(result.uploadsAfterMismatch, 0);
  assert.match(result.accountant, /Only an Admin/);
  assert.equal(result.closed, true);
  assert.deepEqual(result.close, {date:'2025-01-10', note:'Evening count',
    counts:[{accountId:'bank1',cents:8800},{accountId:'bank2',cents:0},{accountId:'cash',cents:500}]});
  assert.equal(result.page, true);
  assert.equal(result.backdated, false);
  assert.match(result.backdatedMessage, /closed through 2025-01-10.*Bank 1, Cash balance/);
  assert.match(result.voidMessage, /closed through 2025-01-10/);
  assert.equal(result.bill, true);
  assert.equal(result.later, true);
  assert.equal(result.reopened, true);
  assert.equal(result.afterReopen, true);
  assert.deepEqual(result.badClose, [true, true, true]);
});

test('balance adjustment form previews dated balances and is hidden from read-only users', () => {
  const context = adjustmentContext();
  vm.runInContext(`
    const preview = {textContent:''}, error = {textContent:'',hidden:true}, dateInput = {min:''};
    form.querySelector = (selector) => selector.includes('preview') ? preview : error;
    form.elements = {namedItem:() => dateInput};
    updateBookkeepingBalanceAdjustment(form);
  `,context);
  assert.match(vm.runInContext('preview.textContent',context),/Excess \/ adjustment income/);
  vm.runInContext("form.values.actualBalance='0';updateBookkeepingBalanceAdjustment(form)",context);
  assert.match(vm.runInContext('preview.textContent',context),/Shortage \/ adjustment expense/);
  vm.runInContext("form.values.date='2025-01-09';form.values.actualBalance='100';updateBookkeepingBalanceAdjustment(form)",context);
  assert.match(vm.runInContext('preview.textContent',context),/Balances match/);
  vm.runInContext("form.values.actualBalance='bad';updateBookkeepingBalanceAdjustment(form)",context);
  assert.equal(vm.runInContext('error.hidden',context),false);
  assert.match(vm.runInContext('error.textContent',context),/valid amount/);
  vm.runInContext("bookkeepingTab='accounts'",context);
  assert.match(vm.runInContext('renderBookkeeping()',context),/data-bookkeeping-form="balance-adjustment"/);
  vm.runInContext("state.settings.roleAssignments=[{email:'owner@example.test',role:'admin'},{email:'admin@example.test',role:'accountant'}]",context);
  assert.doesNotMatch(vm.runInContext('renderBookkeeping()',context),/data-bookkeeping-form="balance-adjustment"/);
  vm.runInContext("hasPermission=(permission)=>permission==='view.accounting'",context);
  assert.doesNotMatch(vm.runInContext('renderBookkeeping()',context),/data-bookkeeping-form="balance-adjustment"/);
});

test('balance adjustments reuse existing named ledger accounts and retain renamed ledger snapshots', async () => {
  for (const existing of [true,false]) {
    const context = adjustmentContext();
    context.existing = existing;
    vm.runInContext(`
      const ledger=state.settings.expenseCategories.find((entry)=>entry.id==='bank-cash-adjustment-income');
      if (existing) ledger.id='existing-adjustment-income';
      else ledger.name='Reconciliation excess';
      state=hydrateState(state);
      remoteData=hydrateState(JSON.parse(JSON.stringify(state)));
    `,context);
    assert.equal(await vm.runInContext('saveBookkeepingBalanceAdjustment(form)',context),true,vm.runInContext('lastMessage',context));
    assert.equal(vm.runInContext("state.bookkeeping.entries.find((entry)=>entry.sourceId?.startsWith('balance-adjustment-')).ledgerAccountId",context),
      existing ? 'existing-adjustment-income' : 'bank-cash-adjustment-income');
    assert.equal(vm.runInContext("state.bookkeeping.entries.find((entry)=>entry.sourceId?.startsWith('balance-adjustment-')).ledgerAccountName",context),
      existing ? 'Bank/cash adjustment income' : 'Reconciliation excess');
    assert.equal(vm.runInContext("state.settings.expenseCategories.filter((entry)=>entry.name==='Bank/cash adjustment income').length",context),
      existing ? 1 : 0);
  }
});

test('both sample generators include dated adjustment income and expense with balanced reports', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`JSON.stringify((() => {
    const base = makeDefaultState();
    base.settings.expenseCategories.filter((entry)=>entry.id.startsWith('bank-cash-adjustment-')).forEach((entry)=>{entry.active=false;});
    const sample = makeSampleHistory(base);
    const books = makeSampleBooks(sample);
    return [sample,{...sample,bookkeeping:books.bookkeeping}].map((data) => {
      state=data; businessReportTab='balance-sheet'; businessReportPeriod={preset:'all',start:'',end:''};
      const adjustments=data.bookkeeping.entries.filter((entry) => entry.sourceId?.startsWith('balance-adjustment-'));
      return {types:adjustments.map((entry) => entry.type).sort(),
        reasons:adjustments.every((entry) => entry.description.includes('-> actual') && entry.description.includes('Fictional')),
        disabled:data.settings.expenseCategories.filter((entry)=>entry.id.startsWith('bank-cash-adjustment-')).every((entry)=>!entry.active),
        balanced:renderReports().includes('Balanced ✔')};
    });
  })())`,context));
  for (const sample of result) {
    assert.deepEqual(sample.types,['expense','income']);
    assert.equal(sample.reasons,true);
    assert.equal(sample.disabled,true);
    assert.equal(sample.balanced,true);
  }
});

test('stock register keeps precise stock balances and rejects conflicting or negative history', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const sample = makeSampleHistory(makeDefaultState());
    const balances = inventoryBalances(sample.inventory);
    const base = {items:[{id:'one',name:'Plywood 18 mm',category:'Plywood',unit:'sheets'}],movements:[
      {id:'open',itemId:'one',type:'opening',quantity:5000,date:'2026-01-01',createdAt:'2026-01-01T10:00:00Z',project:'',notes:'',actor:'User'}
    ]};
    const movement = (id, quantity) => ({id,itemId:'one',type:'issue',quantity,date:'2026-01-02',
      createdAt:'2026-01-02T10:00:00Z',project:'Site',notes:'',actor:'User'});
    const local = {...base,movements:[...base.movements,movement('one-out',2000)]};
    const remote = {...base,movements:[...base.movements,movement('two-out',2000)]};
    const merged = mergeInventory(local,remote);
    let conflict = '', negative = '', invalid = '';
    try { mergeInventory(local,{...base,movements:[...base.movements,movement('one-out',1000)]}); } catch (e) { conflict=e.message; }
    try { mergeInventory({...base,movements:[...base.movements,movement('one-out',4000)]},
      {...base,movements:[...base.movements,movement('two-out',4000)]}); } catch (e) { negative=e.message; }
    try { inventoryQuantity('1.0001'); } catch (e) { invalid=e.message; }
    return JSON.stringify({sample:[balances.get('sample-stock-hinges'),balances.get('sample-stock-plywood')],
      quantity:inventoryQuantity('2.125'),merged:inventoryBalances(merged).get('one'),conflict,negative,invalid});
  })()`, context));
  assert.deepEqual(result.sample, [9000, 2500]);
  assert.equal(result.quantity, 2125);
  assert.equal(result.merged, 1000);
  assert.match(result.conflict, /conflicting history/);
  assert.match(result.negative, /cannot become negative/);
  assert.match(result.invalid, /3 decimal places/);
});

test('resetting stock movements preserves the library and prevents stale histories returning', async () => {
  const context = appContext();
  const result = await vm.runInContext(`(async () => {
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    driveHistoryReady = true; driveAccountEmail = 'admin@example.test';
    const before = normalizeInventory(state.inventory);
    let message = '';
    commitSharedChange = async (apply, success, permission, label, select) => {
      if (permission !== '*' || label !== 'stock register') throw new Error('Incorrect reset authorization');
      apply(state); message = success; return true;
    };
    await resetStockMovements();
    const reset = normalizeInventory(state.inventory);
    let stale = '';
    try { mergeInventory(before,reset); } catch (error) { stale = error.message; }
    const imported = inventoryFromCsv('name,category,unit,price\\r\\nNew material,Other,pieces,15',reset,'2026-01-01','User').inventory;
    return JSON.stringify({before,reset,stale,message,importReset:imported.resetId});
  })()`,context);
  const data = JSON.parse(result);
  assert.deepEqual(data.reset.items,data.before.items);
  assert.deepEqual(data.reset.prices,data.before.prices);
  assert.deepEqual(data.reset.movements,[]);
  assert.match(data.reset.resetId,/^stock-reset-/);
  assert.equal(data.importReset,data.reset.resetId);
  assert.match(data.stale,/reset in another workspace session/);
  assert.match(data.message,/reset and verified/);
});

test('stock reset verifies the saved workspace and leaves unrelated records unchanged', async () => {
  const context = adjustmentContext();
  const result = JSON.parse(await vm.runInContext(`(async () => {
    const before = JSON.parse(JSON.stringify(remoteData));
    await resetStockMovements();
    return JSON.stringify({before,after:remoteData,local:state.inventory,uploads,lastMessage});
  })()`,context));
  assert.equal(result.uploads,1);
  assert.deepEqual(result.after.inventory.items,result.before.inventory.items);
  assert.deepEqual(result.after.inventory.prices,result.before.inventory.prices);
  assert.deepEqual(result.after.inventory.movements,[]);
  assert.deepEqual(result.after.invoices,result.before.invoices);
  const sortedBook = (book) => ({...book,entries:[...book.entries].sort((a,b)=>a.id.localeCompare(b.id))});
  assert.deepEqual(sortedBook(result.after.bookkeeping),sortedBook(result.before.bookkeeping));
  assert.deepEqual(result.local,result.after.inventory);
  assert.equal(result.after.activityLog[0].entityType,'inventory');
  assert.equal(result.after.activityLog[0].action,'reset');
  assert.match(result.lastMessage,/reset and verified/);
});

test('expense guide reflects active ledgers and saves configurable, escaped examples', async () => {
  const context = appContext();
  context.FormData = class { constructor(form) { this.values = form.values; } get(key) { return this.values[key] ?? null; } };
  const result = JSON.parse(await vm.runInContext(`(async () => {
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    driveHistoryReady = true; driveAccountEmail = 'admin@example.test';
    const account = normalizeExpenseCategories(state.settings.expenseCategories).find((entry) => entry.active && entry.type === 'expense');
    let message = '';
    commitSharedChange = async (apply, success, permission, label, select) => {
      if (permission !== 'settings.edit' || label !== 'expense guide' || !select(state)) throw new Error('Invalid save scope');
      apply(state); message = success; return true;
    };
    const form = {reportValidity:()=>true, values:{title:'Choose safely',accent:'blue',vendorNote:'Vendor <bill>',
      ['example:' + account.id]:'Example <material>'}};
    await saveExpenseGuideSettings(form);
    bookkeepingTab = 'vendors';
    const vendor = renderBookkeeping();
    bookkeepingTab = 'entries';
    const entry = renderBookkeeping();
    const guide = state.settings.expenseGuide;
    const replacement = {...guide,revision:'other',ancestors:[],title:'Concurrent'};
    let conflict = '';
    try { mergeVersionedInvoiceSetting(guide,replacement,'Expense guide settings'); } catch (error) { conflict=error.message; }
    return JSON.stringify({guide,account,vendor,entry,message,conflict});
  })()`,context));
  assert.equal(result.guide.accent,'blue');
  assert.equal(result.guide.examples[result.account.id],'Example <material>');
  assert.match(result.entry,/expense-guide-blue/);
  assert.match(result.entry,/class="expense-guide-lines"[\s\S]*<strong>Vendor bill:<\/strong>[\s\S]*<strong>Expense already paid:<\/strong>[\s\S]*class="expense-guide-map"[\s\S]*Project required[\s\S]*Project not required/);
  assert.doesNotMatch(result.entry,/expense-guide-flow|expense-guide-choice|expense-org-scroll|expense-org-tree/);
  assert.ok(result.entry.includes(result.account.name));
  assert.match(result.entry,/Example &lt;material&gt;/);
  assert.match(result.vendor,/Vendor &lt;bill&gt;/);
  assert.match(result.message,/saved and verified/);
  assert.match(result.conflict,/changed concurrently/);
});

test('stock register values stock at the latest price and imports new materials and price updates from CSV', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const sample = makeSampleHistory(makeDefaultState());
    const value = inventoryStockValue(sample.inventory);
    const csv = 'name,category,unit,price,quantity\\r\\nSample cabinet hinges,Hardware,pieces,95.00,\\r\\n'
      + 'Sample oak laminate,Laminate,sheets,1200,\\r\\n"New edge band, 2 mm",other,metres,"1,250.50",10.5\\r\\n';
    const imported = inventoryFromCsv(csv, sample.inventory, localDateString(), 'User');
    const after = inventoryStockValue(imported.inventory);
    const band = after.rows.find((row) => row.item.name === 'New edge band, 2 mm');
    const errors = [];
    for (const text of ['name,unit\\r\\nA,pieces', 'name,category,unit\\r\\nA,Tools,pieces',
      'name,category,unit,price\\r\\nSample oak laminate,Laminate,sheets,1200', 'name,category,unit,price\\r\\nA,Other,pieces,1.234']) {
      try { inventoryFromCsv(text, sample.inventory, '2026-02-01', 'User'); } catch (e) { errors.push(e.message); }
    }
    let conflict = '';
    const priced = {...sample.inventory, prices:[...sample.inventory.prices, {...sample.inventory.prices[0], id:'p2'}]};
    try { mergeInventory(priced, {...sample.inventory, prices:[...sample.inventory.prices, {...sample.inventory.prices[0], id:'p2', amount:1}]}); }
    catch (e) { conflict = e.message; }
    return JSON.stringify({rows:value.rows.map((row) => [row.item.id,row.price,row.value]),total:value.total,
      added:imported.added,updated:imported.updated,band:[band.item.category,band.price,band.quantity,band.value],
      total2:after.total,legacy:normalizeInventory({items:[],movements:[]}).prices,errors,conflict,
      dashboard:(state = sample, renderDashboardStock())});
  })()`, context));
  assert.deepEqual(result.rows.sort(), [['sample-stock-hinges',9200,82800],['sample-stock-laminate',120000,480000],['sample-stock-plywood',245000,612500]]);
  assert.equal(result.total, 1175300);
  assert.equal(result.added, 1);
  assert.equal(result.updated, 1);
  assert.deepEqual(result.band, ['Other', 125050, 10500, 1313025]);
  assert.equal(result.total2, 9500 * 9 + 480000 + 612500 + 1313025);
  assert.deepEqual(result.legacy, []);
  assert.equal(result.errors.length, 4);
  assert.match(result.errors[0], /name, category and unit/);
  assert.match(result.errors[1], /needs a category/);
  assert.match(result.errors[2], /no new materials or price changes/);
  assert.match(result.errors[3], /two decimal places/);
  assert.match(result.conflict, /conflicting history/);
  assert.match(result.dashboard, /Stock in store/);
  assert.match(result.dashboard, /Total stock net worth/);
});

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
      spending:data.spendingCents, receivables:data.receivables, advances:data.customerAdvances, payable:data.billRows[0].dueCents,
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
      expenseSubheads:state.settings.expenseSubheads.every((head) => state.bookkeeping.entries.some((entry) =>
        state.settings.expenseCategories.some((account) => account.id === entry.ledgerAccountId && account.expenseSubheadId === head.id))),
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
  assert.deepEqual(summary, {balances:[['bank1',6300000],['bank2',4552500],['cash',498750],['sample-bank',400000]],
    collections:3000000, spending:1601250, receivables:2000000, advances:3000000, payable:500000,
    counts:[10,13,10,13,10,16], linked:true, linkedProjects:7, matchedProjects:true, multiPackage:true,
    finishes:true, selectedFinishes:true, titledClients:true, leadStatuses:true, customLeadStage:true, projectTasks:true,
    projectAddresses:true, pieceExample:true, watermarks:true, catalogLinks:true, bookkeepingChart:true, expenseSubheads:true,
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

test('demo bookkeeping sample fill creates every ledger account and entry type with balanced reports and graphs', async () => {
  const context = appContext();
  const storage = new Map();
  context.window.sessionStorage = {
    getItem: (key) => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key)
  };
  context.document.body = { prepend() {} };
  context.document.createElement = () => ({});
  context.document.querySelector = () => null;
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'demo.js'), 'utf8'), context);
  vm.runInContext('window.installQuoteStudioWeb(); var toasts = []; showView = () => {}; showToast = (message, error) => toasts.push([message, Boolean(error)]);', context);
  assert.match(vm.runInContext('renderBookkeepingSampleCard()', context), /data-action="fill-bookkeeping-sample"/);
  await vm.runInContext('resetBookkeeping(true)', context);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(toasts)', context)).map(([, error]) => error), [false]);
  const result = JSON.parse(vm.runInContext(`(() => {
    const ledgers = state.settings.expenseCategories;
    const reports = {};
    for (const tab of ['profit-loss', 'balance-sheet']) {
      businessReportTab = tab;
      businessReportPeriod = {preset:'all', start:'', end:''};
      reports[tab] = renderReports();
    }
    const data = bookkeepingData(state, {preset:'all', start:'', end:''}, localDateString());
    return JSON.stringify({ reports,
      ledgers: SAMPLE_BOOK_LEDGERS.every(([, name, type]) => ledgers.some((entry) => entry.type === type && entry.name.startsWith(name))),
      types: [...new Set(state.bookkeeping.entries.map((entry) => entry.type))].sort(),
      accounts: state.bookkeeping.accounts.length,
      oldDues: state.bookkeeping.entries.some((entry) => entry.type === 'bill' && entry.projectId === OLD_DUES_PROJECT.id),
      negative: [...data.balances.values()].some((value) => value < 0),
      unallocated: data.unallocated.length,
      months: bookkeepingMonthlyProfit(state, {preset:'all', start:'', end:''}, localDateString()).length,
      realBlocked: (() => { window.quoteStudioDemoEnabled = false; const card = renderBookkeepingSampleCard(); window.quoteStudioDemoEnabled = true; return card; })() });
  })()`, context));
  assert.equal(result.ledgers, true);
  assert.deepEqual(result.types, ['allocation', 'asset-buy', 'asset-sell', 'bill', 'day-close', 'expense', 'income', 'liability-in', 'liability-out',
    'opening-asset', 'opening-liability', 'opening-stock', 'owner-in', 'owner-out', 'transfer', 'vendor-payment', 'void']);
  assert.equal(result.accounts, 4);
  assert.equal(result.oldDues, true);
  assert.equal(result.negative, false);
  assert.equal(result.unallocated, 0);
  assert.ok(result.months >= 5 && result.months <= 6);
  assert.equal(result.realBlocked, '');
  assert.match(result.reports['balance-sheet'], /Balanced ✔/);
  assert.match(result.reports['balance-sheet'], /Assets = Liabilities \+ Equity/);
  assert.match(result.reports['balance-sheet'], /Director loan/);
  assert.match(result.reports['balance-sheet'], /Office furniture \(book value after depreciation\)/);
  assert.match(result.reports['profit-loss'], /Depreciation on assets/);
  assert.match(result.reports['profit-loss'], /Gain on sale of assets|Loss on sale/);
  assert.match(result.reports['profit-loss'], /Monthly profit trend/);
  assert.match(result.reports['profit-loss'], /Where the money went/);
  assert.match(result.reports['profit-loss'], /Design consultation fees|Site labour/);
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
    for (const tab of ['collection','deposits','income','spending','liabilities','profit-loss','owners','balance-sheet']) {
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
  assert.match(result.reports.income, /Customer income is counted as work is completed/);
  assert.match(result.reports.liabilities, /What the business owes as of 2025-01-31/);
  assert.match(result.reports['profit-loss'], /Income is counted when work is completed, not when money arrives/);
  assert.match(result.reports['profit-loss'], /Vendor bills \(project costs, by bill date\)<\/td><td>₹50\.00/);
  assert.match(result.reports['profit-loss'], /Salary expense<\/td><td>₹10\.00/);
  assert.match(result.reports['profit-loss'], /Net loss<\/strong><\/td><td><strong>-₹60\.00/);
  assert.match(result.reports.owners, /Contributions/);
  assert.match(result.reports['balance-sheet'], /Not balanced: difference of -₹5\.00[\s\S]*unallocated/);
  assert.match(result.reports['balance-sheet'], /Vendor bills due<\/td><td>₹30\.00/);
  assert.match(result.reports['balance-sheet'], /Opening capital \(as of 2025-01-01\)<\/td><td>₹90\.00/);
});

test('vendor bills list each bill as a row with amounts and an on-demand payment form', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    bookkeepingTab = 'vendors';
    const closed = renderBookkeeping();
    bookkeepingPayBillId = 'bill';
    const open = renderBookkeeping();
    bookkeepingPayBillId = '';
    bookkeepingTab = 'entries';
    const entries = renderBookkeeping();
    return JSON.stringify({closed, open, entries});
  })()`, context));
  assert.match(result.entries, /<table class="project-invoice-table mobile-record-table record-table">[\s\S]*<th class="record-money">Money in<\/th><th class="record-money">Money out<\/th>/);
  assert.match(result.entries, /<tfoot><tr class="record-total-row">[\s\S]*data-mobile-label="Money out"[^>]*><strong>/);
  assert.match(result.entries, /<h2>Income, expenses and liabilities · In <strong class="record-in">/);
  assert.doesNotMatch(result.entries, /data-book-tab="collections"/);
  assert.match(result.closed, /data-mobile-label="Bill amount"[^>]*><strong>₹50\.00<\/strong>[\s\S]*data-mobile-label="Paid"[^>]*>₹20\.00[\s\S]*data-mobile-label="Due"[^>]*><strong>₹30\.00/);
  assert.match(result.closed, /status-partial">Part paid/);
  assert.match(result.closed, /data-action="bookkeeping-pay-bill" data-entry-id="bill"[^>]*>Record payment</);
  assert.match(result.closed, />Reverse bill</);
  assert.match(result.closed, /<h2>Vendor bills · Total pending <strong class="record-due">₹30\.00<\/strong>/);
  assert.match(result.closed, /<tfoot><tr class="record-total-row">[\s\S]*Total \(1 bill\)[\s\S]*data-mobile-label="Total pending"[^>]*><strong>₹30\.00/);
  assert.doesNotMatch(result.closed, /data-bookkeeping-form="vendor-payment"/);
  assert.match(result.open, /data-bookkeeping-form="vendor-payment"[\s\S]*name="billId" value="bill"[\s\S]*name="amount"[^>]*value="30\.00"[\s\S]*name="vendorId"/);
});

test('paid vendor bill corrections preserve original history, payment accounts and reports', async () => {
  const context = adjustmentContext();
  const result = JSON.parse(await vm.runInContext(`(async () => {
    const vendor = state.ledgerVendors[0], project = state.projects[0];
    const original = state.bookkeeping.entries.find((entry) => entry.id === 'bill');
    const payment = state.bookkeeping.entries.find((entry) => entry.id === 'payment');
    Object.assign(original,{vendorId:vendor.id,projectId:project.id,projectName:project.name,party:vendor.name});
    Object.assign(payment,{vendorId:vendor.id,projectId:project.id,projectName:project.name,party:vendor.name,sourceId:'whatsapp-message-1'});
    state.bookkeeping = normalizeBookkeeping(state.bookkeeping);
    remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
    const originalBook = JSON.parse(JSON.stringify(state.bookkeeping));
    const balances = [...bookkeepingData(state,period,'2025-01-31').balances];
    const form = {reportValidity:()=>true, values:{billId:'bill',date:'2025-01-05',amount:'80.00',
      vendorId:vendor.id,projectId:project.id,description:'Corrected invoice',reason:'Supplier amended bill'}};
    await correctVendorBill(form);
    const after = bookkeepingData(state,period,'2025-01-31');
    bookkeepingTab = 'vendors';
    return JSON.stringify({originalBook,book:state.bookkeeping,after:{balances:[...after.balances],bills:after.billRows,
      billExpenseCents:after.billExpenseCents},balances,html:renderBookkeeping(),lastMessage,uploads});
  })()`,context));
  assert.equal(result.uploads,1);
  assert.deepEqual(result.after.balances,result.balances);
  assert.equal(result.after.bills.length,1);
  assert.equal(result.after.bills[0].amountCents,8000);
  assert.equal(result.after.bills[0].paidCents,2000);
  assert.equal(result.after.bills[0].dueCents,6000);
  assert.equal(result.after.billExpenseCents,8000);
  for (const original of result.originalBook.entries) assert.deepEqual(result.book.entries.find(entry=>entry.id===original.id),original);
  assert.equal(result.book.entries.filter(entry=>entry.type==='void' && ['bill','payment'].includes(entry.targetId)).length,2);
  assert.ok(result.book.entries.some(entry=>entry.type==='vendor-payment' && entry.billId===result.after.bills[0].id && entry.sourceId==='whatsapp-message-1'));
  assert.match(result.html,/Correction history \(1\)/);
  assert.match(result.html,/Supplier amended bill/);
  assert.match(result.lastMessage,/corrected and verified/);
});

test('vendor bill corrections reject amounts below payments and dates after payment', async () => {
  const context = adjustmentContext();
  const result = JSON.parse(await vm.runInContext(`(async () => {
    const vendor = state.ledgerVendors[0], project = state.projects[0];
    const bill = state.bookkeeping.entries.find((entry) => entry.id === 'bill');
    const payment = state.bookkeeping.entries.find((entry) => entry.id === 'payment');
    Object.assign(bill,{vendorId:vendor.id,projectId:project.id,projectName:project.name,party:vendor.name});
    Object.assign(payment,{vendorId:vendor.id,projectId:project.id,projectName:project.name,party:vendor.name});
    const form = {reportValidity:()=>true,values:{billId:'bill',date:'2025-01-05',amount:'19.99',
      vendorId:vendor.id,projectId:project.id,description:'',reason:'Fix'}};
    const before = JSON.stringify(state.bookkeeping);
    await correctVendorBill(form); const amountError = lastMessage;
    form.values.amount = '80.00'; form.values.date = '2025-01-11';
    await correctVendorBill(form);
    return JSON.stringify({amountError,dateError:lastMessage,unchanged:before===JSON.stringify(state.bookkeeping),uploads});
  })()`,context));
  assert.match(result.amountError,/less than payments/);
  assert.match(result.dateError,/after an existing payment/);
  assert.equal(result.unchanged,true);
  assert.equal(result.uploads,0);
});

test('bill corrections move linked payment reporting to the corrected vendor and project', async () => {
  const context = adjustmentContext();
  const result = JSON.parse(await vm.runInContext(`(async () => {
    const first = state.ledgerVendors[0], firstProject = state.projects[0], secondProject = state.projects[1];
    const second = {...first,id:'new-vendor',name:'Correct vendor'};
    state.ledgerVendors.push(second);
    const bill = state.bookkeeping.entries.find((entry) => entry.id === 'bill');
    const payment = state.bookkeeping.entries.find((entry) => entry.id === 'payment');
    Object.assign(bill,{vendorId:first.id,projectId:firstProject.id,projectName:firstProject.name,party:first.name});
    Object.assign(payment,{vendorId:first.id,projectId:firstProject.id,projectName:firstProject.name,party:first.name});
    state.bookkeeping = normalizeBookkeeping(state.bookkeeping);
    remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
    await correctVendorBill({reportValidity:()=>true,values:{billId:'bill',date:'2025-01-05',amount:'50',
      vendorId:second.id,projectId:secondProject.id,description:'',reason:'Wrong vendor and project'}});
    const data = bookkeepingData(state,period,'2025-01-31');
    return JSON.stringify({rows:data.billRows,groups:bookkeepingVendorReportData(data,period,'2025-01-31').groups,
      vendor:second.name,project:secondProject.name,lastMessage,uploads});
  })()`,context));
  assert.equal(result.uploads,1);
  assert.equal(result.rows[0].party,result.vendor);
  assert.equal(result.rows[0].projectName,result.project);
  assert.equal(result.groups.length,1);
  assert.equal(result.groups[0].vendor,result.vendor);
  assert.equal(result.groups[0].project,result.project);
  assert.equal(result.groups[0].paid,2000);
  assert.equal(result.groups[0].pending,3000);
});

test('editing an expense entry keeps history and recalculates balances and spending', async () => {
  const context = adjustmentContext();
  const result = JSON.parse(await vm.runInContext(`(async () => {
    const ledger = normalizeExpenseCategories(state.settings.expenseCategories).find((entry) => entry.type === 'expense' && entry.active && ledgerProjectRule('expense', entry) === 'none');
    const other = normalizeExpenseCategories(state.settings.expenseCategories).find((entry) => entry.type === 'expense' && entry.active && entry.id !== ledger.id && ledgerProjectRule('expense', entry) === 'none');
    const original = bookkeepingEntry('expense', { date:'2025-01-06', amountCents:1500, accountId:'bank1', party:'Shop', description:'Stationery',
      ledgerAccountId:ledger.id, ledgerAccountName:ledger.name });
    state.bookkeeping.entries.push(original);
    state.bookkeeping = normalizeBookkeeping(state.bookkeeping);
    remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
    const before = bookkeepingData(state,period,'2025-01-31');
    bookkeepingTab = 'entries'; bookkeepingEditEntryId = original.id;
    const formHtml = renderBookkeeping();
    await correctBookkeepingEntry({reportValidity:()=>true, values:{entryId:original.id, entryKind:'income', ledgerAccountId:other.id,
      date:'2025-01-07', amount:'40.00', accountId:'bank1', party:'Shop', description:'Printer ink', reason:'Wrong amount'}});
    const after = bookkeepingData(state,period,'2025-01-31');
    const html = renderBookkeeping();
    return JSON.stringify({formHtml, html, lastMessage, uploads, otherName:other.name,
      balanceChange:before.balances.get('bank1') - after.balances.get('bank1'),
      spending:spendingByLedger(after.spending, false), corrected:state.bookkeeping.entries.find((entry) => entry.sourceId === 'entry-correction:' + original.id),
      voided:state.bookkeeping.entries.some((entry) => entry.type === 'void' && entry.targetId === original.id && /Wrong amount/.test(entry.description))});
  })()`,context));
  assert.match(result.formHtml, /data-bookkeeping-form="entry-correction"[\s\S]*name="amount"[^>]*value="15\.00"[\s\S]*name="reason"/);
  assert.equal(result.uploads, 1, result.lastMessage);
  assert.equal(result.voided, true);
  assert.equal(result.corrected.type, 'expense');
  assert.equal(result.corrected.amountCents, 4000);
  assert.equal(result.corrected.ledgerAccountName, result.otherName);
  assert.equal(result.balanceChange, 2500);
  assert.ok(result.spending.some(([name, cents]) => name === result.otherName && cents === 4000));
  assert.match(result.html, /Edit history \(1\)[\s\S]*Wrong amount/);
  assert.match(result.html, /data-action="bookkeeping-edit-entry"/);
});

test('spending pie groups small ledgers into Other and shows shares', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`JSON.stringify((() => {
    const entries = Array.from({ length: 12 }, (_, index) => ({ type:'expense', ledgerAccountName:'Ledger ' + index, amountCents:(12 - index) * 100 }));
    const groups = spendingByLedger(entries);
    return { groups, all:spendingByLedger(entries, false).length, html:renderSpendingPie(groups, 'INR'), empty:renderSpendingPie([], 'INR') };
  })())`, context));
  assert.equal(result.groups.length, 10);
  assert.deepEqual(result.groups.at(-1), ['Other', 600]);
  assert.equal(result.all, 12);
  assert.match(result.html, /<svg[\s\S]*<path[\s\S]*spending-pie-legend[\s\S]*Ledger 0[\s\S]*%/);
  assert.match(result.empty, /No spending recorded for this period/);
});

test('vendors without bookkeeping records can be deleted and stay deleted after merging stale copies', async () => {
  const context = adjustmentContext();
  const result = JSON.parse(await vm.runInContext(`(async () => {
    const used = state.ledgerVendors[0], project = state.projects[0];
    Object.assign(state.bookkeeping.entries.find((entry) => entry.id === 'bill'), {vendorId:used.id,projectId:project.id,projectName:project.name,party:used.name});
    Object.assign(state.bookkeeping.entries.find((entry) => entry.id === 'payment'), {vendorId:used.id,projectId:project.id,projectName:project.name,party:used.name});
    const spare = { id:'vendor-spare', name:'Spare vendor', phone:'', email:'', address:'', updatedAt:'2025-01-01T00:00:00.000Z' };
    state.ledgerVendors = normalizeLedgerVendors([...state.ledgerVendors, spare]);
    state.bookkeeping = normalizeBookkeeping(state.bookkeeping);
    remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
    const stale = hydrateState(JSON.parse(JSON.stringify(state)));
    await deleteLedgerVendor(used.id);
    const blocked = lastMessage;
    await deleteLedgerVendor(spare.id);
    const merged = hydrateState(mergeDriveData(stale, JSON.parse(JSON.stringify(state))));
    settingsEditRecord = 'vendor:' + used.id;
    return JSON.stringify({ blocked, uploads, deleted:state.settings.deletedVendorIds, ids:state.ledgerVendors.map((entry) => entry.id),
      mergedIds:merged.ledgerVendors.map((entry) => entry.id), usedId:used.id, html:renderVendorSettings() });
  })()`, context));
  assert.match(result.blocked, /linked to 2 bookkeeping records/);
  assert.equal(result.uploads, 1);
  assert.deepEqual(result.deleted, ['vendor-spare']);
  assert.ok(!result.ids.includes('vendor-spare') && result.ids.includes(result.usedId));
  assert.ok(!result.mergedIds.includes('vendor-spare'));
  assert.match(result.html, /data-action="delete-vendor"/);
});

test('bookkeeping lists invoice receipts once with project and category without posting additional income', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    state.projects = [{...state.projects[0],sourceInvoiceId:'invoice',name:'Test project'}];
    bookkeepingTab = 'entries';
    const before = JSON.stringify(state.bookkeeping);
    const html = renderBookkeeping();
    globalThis.Blob = class Blob { constructor(parts) { window.exportedWorkbook = parts.join(''); } };
    globalThis.URL = { createObjectURL: () => 'blob:test', revokeObjectURL() {} };
    document.createElement = () => ({ click() {}, remove() {} });
    document.body = { append() {} };
    let toast = '';
    showToast = (message) => { toast = message; };
    exportBookkeepingEntriesToExcel();
    return JSON.stringify({html, before, after:JSON.stringify(state.bookkeeping), workbook:window.exportedWorkbook, toast});
  })()`, context));
  assert.equal(result.before,result.after);
  assert.match(result.html,/data-action="bookkeeping-export-entries">Export to Excel \(\.xls\)/);
  assert.match(result.workbook,/<th>Date<\/th><th>Name<\/th><th>Project<\/th><th>Type<\/th><th>Ledger account<\/th><th>Header<\/th><th>Details<\/th><th>Account<\/th><th>Money in \(INR\)<\/th><th>Money out \(INR\)<\/th>/);
  assert.match(result.workbook,/<td>Test project<\/td><td>Customer payment<\/td><td><\/td><td><\/td><td>Invoice INV-PRIVATE<\/td><td>Not allocated<\/td>/);
  assert.match(result.workbook,/<tfoot><tr><th>Total \(\d+ entr(y|ies)\)<\/th>/);
  assert.match(result.toast,/exported to Excel/);
  assert.match(result.html,/<details class="expense-guide[^"]*"><summary>[^<]*Open visual guide<\/summary>[\s\S]*<h2>Record money in or out<\/h2>/);
  assert.match(result.html,/<details class="section-card bookkeeping-entry-choice"><summary[^>]*><span><strong>Customer payment<\/strong>/);
  assert.match(result.html,/<details class="section-card bookkeeping-entry-choice"[^>]*open>\s*<summary[^>]*><span><strong>Expenses, other income &amp; liabilities<\/strong>/);
  assert.doesNotMatch(result.html,/<strong>Expense, other income or liability<\/strong>/);
  assert.match(result.html,/<th class="record-project-heading">Project<\/th><th>Income \/ expense<\/th>/);
  assert.match(result.html,/data-mobile-label="Project">Test project<\/td><td data-mobile-label="Income \/ expense">Customer payment<\/td>\s*<td data-mobile-label="Details">Invoice INV-PRIVATE/);
  assert.match(result.html,/Not allocated/);
  assert.match(result.html,/payments received ahead of work may be customer advances/i);
  assert.doesNotMatch(result.html,/data-entry-id="paid"/);
  assert.match(result.html,/2024-12-01<div class="field-help">Before bookkeeping opening<\/div>/);
});

function customerPaymentContext() {
  const context = adjustmentContext();
  vm.runInContext(`
    state.projects = [{...state.projects[0],sourceInvoiceId:'invoice',name:'Linked project'}];
    state = hydrateState(state);
    remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
  `, context);
  return context;
}

test('bookkeeping customer payments update invoices, project totals, history and reports once', async () => {
  const context = customerPaymentContext();
  const result = JSON.parse(await vm.runInContext(`(async () => {
    const project = state.projects[0];
    const oldIncome = makeEntry('income','old-income',{date:'2025-01-10',accountId:'bank1',amountCents:2000,
      projectId:project.id,projectName:project.name,ledgerAccountId:'other-income',ledgerAccountName:'Other income'});
    state.bookkeeping = normalizeBookkeeping({...state.bookkeeping,entries:[...state.bookkeeping.entries,oldIncome]});
    state.invoices[0].snapshot.customerId = state.customers[0].id;
    remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
    window.confirm = () => { throw new Error('Customer payments should not require review.'); };
    const before = bookkeepingData(state,period,'2025-01-31');
    const saved = await saveBookkeepingCustomerPayment({dataset:{bookkeepingForm:'customer-payment'},reportValidity:()=>true,
      values:{projectId:project.id,mode:'Bank Transfer',accountId:'bank1',date:'2025-01-12',amount:'32',description:'Bank receipt'}});
    const data = bookkeepingData(state,period,'2025-01-31');
    bookkeepingTab = 'entries';
    const receipt = state.invoices[0].payments.find((item) => item.note === 'Bank receipt');
    return JSON.stringify({saved,receipt,uploads,lastMessage,bank:data.balances.get('bank1')-before.balances.get('bank1'),
      collections:data.collectionsCents-before.collectionsCents,other:data.otherIncomeCents-before.otherIncomeCents,
      project:projectFinancials(state.projects[0]).payments.some((item) => item.id === receipt?.id),
      allocation:invoicePaymentAccountId(state.bookkeeping,'invoice',receipt?.id),
      history:renderBookkeeping(),report:renderBookkeepingReport('collection',period),
      statement:renderCustomerStatement(state.customers[0]),
      oldIncome:sameJsonData(oldIncome,state.bookkeeping.entries.find((item) => item.id === oldIncome.id)),
      earned:data.customerIncomeCents-before.customerIncomeCents,
      persisted:remoteData.invoices[0].payments.some((item) => item.id === receipt?.id)});
  })()`, context));
  assert.equal(result.saved,true,result.lastMessage);
  assert.equal(result.receipt.amount,32);
  assert.equal(result.bank,3200);
  assert.equal(result.collections,3200);
  assert.equal(result.other,0);
  assert.equal(result.project,true);
  assert.equal(result.oldIncome,true);
  assert.equal(result.earned,0);
  assert.equal(result.allocation,'bank1');
  assert.equal(result.persisted,true);
  assert.equal(result.uploads,1);
  assert.match(result.history,/Customer payment/);
  assert.doesNotMatch(result.history,/Link as customer payment|Review and link/);
  assert.match(result.report,/INV-PRIVATE/);
  assert.match(result.statement,/Payment<\/td><td>INV-PRIVATE<\/td><td>[^<]*32\.00 · Bank Transfer/);
});

test('new customer payments reject stale invoices and missing permissions', async () => {
  for (const scenario of ['stale','stale-shadow','permissions']) {
    const context = customerPaymentContext();
    context.scenario = scenario;
    const result = JSON.parse(await vm.runInContext(`(async () => {
      if (scenario === 'stale-shadow') state.invoices[0].updatedAt = '2099-01-01T00:00:00.000Z';
      if (scenario !== 'permissions') remoteData.invoices[0].payments.push({id:'another',date:'2025-01-10',amount:3,mode:'Cash',note:''});
      else hasPermission = (permission) => permission !== 'invoices.edit';
      const saved = await saveBookkeepingCustomerPayment({dataset:{bookkeepingForm:'customer-payment'},reportValidity:()=>true,
        values:{projectId:state.projects[0].id,mode:'Bank Transfer',accountId:'bank1',date:'2025-01-12',amount:'32'}});
      return JSON.stringify({saved,uploads,lastMessage});
    })()`, context));
    assert.notEqual(result.saved,true,scenario);
    assert.equal(result.uploads,0,scenario);
    assert.match(result.lastMessage,/changed elsewhere|invoice editor/i,scenario);
  }
});

test('receipt history includes undated and future payments without changing current collection totals', () => {
  const context = customerPaymentContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state.invoices[0].payments.push({id:'missing-date',date:'',amount:3,mode:'Cash',note:''},
      {id:'future',date:'2099-01-01',amount:4,mode:'Cash',note:''});
    const data = bookkeepingData(state,period,'2025-01-31');
    bookkeepingTab = 'entries';
    return JSON.stringify({html:renderBookkeeping(),ids:data.receipts.map((item) => item.paymentId),
      all:data.receiptHistory.map((item) => item.paymentId),collections:data.collectionsCents});
  })()`,context));
  assert.ok(result.all.includes('missing-date'));
  assert.ok(result.all.includes('future'));
  assert.ok(!result.ids.includes('missing-date') && !result.ids.includes('future'));
  assert.equal(result.collections,2000);
  assert.match(result.html,/Date">Not recorded/);
  assert.match(result.html,/2099-01-01/);
});

test('customer receipt saves respect closed balances and do not claim unverified uploads succeeded', async () => {
  for (const scenario of ['closed','unverified']) {
    const context = customerPaymentContext();
    context.scenario = scenario;
    const result = JSON.parse(await vm.runInContext(`(async () => {
      if (scenario === 'closed') {
        const close = makeEntry('day-close','close',{date:'2025-01-15',counts:[{accountId:'bank1',cents:0}]});
        state.bookkeeping = normalizeBookkeeping({...state.bookkeeping,entries:[...state.bookkeeping.entries,close]});
      }
      remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
      if (scenario === 'unverified') uploadDriveFile = async () => { uploads++; };
      const saved = await saveBookkeepingCustomerPayment({dataset:{bookkeepingForm:'customer-payment'},reportValidity:()=>true,
        values:{projectId:state.projects[0].id,mode:'Bank Transfer',accountId:'bank1',date:'2025-01-12',amount:'32'}});
      return JSON.stringify({saved,uploads,lastMessage,payments:state.invoices[0].payments.length});
    })()`,context));
    assert.equal(result.saved,false);
    assert.equal(result.uploads,scenario === 'closed' ? 0 : 1);
    assert.match(result.lastMessage,scenario === 'closed' ? /Books are closed/ : /save was not confirmed/);
    assert.equal(result.payments,3);
  }
});

test('asset purchases are depreciated straight-line, sold or written off, and keep the balance sheet balanced', () => {
  const context = appContext();
  context.FormData = class { constructor(form) { this.values = form.values; } get(key) { return this.values[key]; } };
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    state.settings.expenseCategories = normalizeExpenseCategories([...defaultExpenseCategories(),
      {id:'computers',name:'Computers',type:'asset',lifeYears:1,active:true,updatedAt:''}]);
    const ledger = {ledgerAccountId:'computers',ledgerAccountName:'Computers'};
    const asset = makeEntry('asset-buy','pc',{date:'2025-01-01',accountId:'bank1',description:'Laptop',amountCents:3650,lifeMonths:12,...ledger});
    const old = makeEntry('asset-buy','old',{date:'2024-01-01',accountId:'',description:'Old desk',amountCents:7300,lifeMonths:24,...ledger});
    const sale = makeEntry('asset-sell','sale',{date:'2025-07-02',accountId:'cash',assetId:'old',amountCents:5000,...ledger});
    state.bookkeeping = normalizeBookkeeping({...book,entries:[...book.entries,asset,old,sale,
      makeEntry('allocation','alloc-2',{invoiceId:'invoice',paymentId:'unallocated',accountId:'bank1'}),
      makeEntry('allocation','alloc-3',{invoiceId:'invoice',paymentId:'later',accountId:'bank1'})]});
    const all = {preset:'all',start:'',end:''};
    const data = bookkeepingData(state,all,'2025-07-02');
    const sheet = renderBookkeepingReport('balance-sheet',all);
    const rows = Object.fromEntries(data.assetRows.map((row) => [row.id,{book:row.bookValueCents,dep:row.accumulatedCents,result:row.saleResultCents}]));
    const invalid = (entries) => { try { normalizeBookkeeping({...book,entries:[...book.entries,...entries]}); return false; } catch { return true; } };
    driveHistoryReady = true; saveState = () => true; showView = () => {};
    let message = ''; showToast = (text) => { message = text; };
    voidBookkeepingEntry('old');
    const voidBlocked = message;
    saveBookkeepingAsset({dataset:{bookkeepingAsset:'sell'},reportValidity:()=>true,values:{assetId:'pc',date:'2025-07-02',amount:'0',accountId:''}});
    const writeOff = state.bookkeeping.entries.at(-1);
    bookkeepingTab = 'assets';
    return JSON.stringify({rows,depreciation:data.depreciationCents,gain:data.assetGainCents,loss:data.assetLossCents,
      openingAssets:data.openingAssetsCents,bank1:data.balances.get('bank1'),cash:data.balances.get('cash'),
      preOpeningWithAccount:invalid([{...old,accountId:'bank1'}]),secondSale:invalid([asset,old,sale,{...sale,id:'sale2'}]),
      saleBeforePurchase:invalid([asset,{...sale,assetId:'pc',date:'2024-12-31'}]),voidBlocked,writeOff,
      afterWriteOff:bookkeepingData(state,all,'2025-07-02').assetLossCents,
      sheet,writtenOffSheet:renderBookkeepingReport('balance-sheet',all),pl:renderBookkeepingReport('profit-loss',all),tab:renderBookkeeping()});
  })()`, context));
  // 182 of 365 days used; the old desk is 548 of 731 days into a 2-year life when sold.
  assert.deepEqual(result.rows, { pc: { book: 1830, dep: 1820, result: 0 }, old: { book: 0, dep: 5473, result: 3173 } });
  assert.equal(result.depreciation, 1820 + 5473 - 3645);
  assert.equal(result.openingAssets, 7300 - 3645);
  assert.deepEqual([result.gain, result.loss], [3173, 0]);
  assert.equal(result.bank1, 8800 + 1200 - 3650);
  assert.equal(result.cash, 500 + 5000);
  assert.deepEqual([result.preOpeningWithAccount, result.secondSale, result.saleBeforePurchase], [true, true, true]);
  assert.match(result.voidBlocked, /Reverse this asset’s sale or write-off before reversing the purchase/);
  assert.equal(result.writeOff.type, 'asset-sell');
  assert.equal(result.writeOff.accountId, '');
  assert.equal(result.afterWriteOff, 1830);
  assert.match(result.sheet, /Balanced ✔/);
  assert.match(result.sheet, /Computers \(book value after depreciation\)/);
  assert.match(result.writtenOffSheet, /Balanced ✔/);
  assert.doesNotMatch(result.writtenOffSheet, /Computers \(book value/);
  assert.match(result.pl, /Depreciation on assets/);
  assert.match(result.pl, /Loss on sale \/ write-off of assets/);
  assert.match(result.tab, /Asset register/);
  assert.match(result.tab, /Written off 2025-07-02/);
});

test('Owner account payments create equity movements without changing business cash and remain reversible', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state=makeSampleHistory(makeDefaultState());
    const invoice=state.invoices[0];
    invoice.id='owner-invoice'; invoice.snapshot.issueDate='2025-01-05';
    invoice.payments=[{id:'owner-receipt',amount:20,date:'2025-01-10',mode:BOOK_OWNER_MODE}];
    state.invoices=[invoice];
    state.projects=[{id:'independent',name:'Independent site',clientName:'Customer',payments:[
      {id:'project-owner',amount:7,date:'2025-01-10',mode:BOOK_OWNER_MODE}]}];
    const make=(type,id,fields)=>({...bookkeepingEntry(type,{date:'2025-01-10',...fields}),id});
    const owner=BOOK_OWNER_ACCOUNT_ID;
    state.bookkeeping=normalizeBookkeeping({version:1,openingDate:'2025-01-01',currency:'INR',
      accounts:[{id:'bank1',name:'Bank',openingCents:10000},{id:'bank2',name:'Bank 2',openingCents:0},{id:'cash',name:'Cash',openingCents:0}],
      entries:[
        make('bill','bill',{amountCents:5000,party:'Vendor'}),
        make('vendor-payment','paid',{billId:'bill',accountId:owner,amountCents:2000}),
        make('expense','expense',{accountId:owner,amountCents:1000,ledgerAccountId:'office-expense',ledgerAccountName:'Office expense'}),
        make('income','income',{accountId:owner,amountCents:500,ledgerAccountId:'other-income',ledgerAccountName:'Other income'}),
        make('asset-buy','asset',{accountId:owner,amountCents:3000,ledgerAccountId:'asset',ledgerAccountName:'Furniture',lifeMonths:0}),
        make('allocation','allocation',{accountId:owner,invoiceId:invoice.id,paymentId:'owner-receipt'})
      ]});
    const period={preset:'custom',start:'2025-01-01',end:'2025-01-31'};
    const read=()=>bookkeepingData(state,period,period.end);
    const data=read();
    const sheet=renderBookkeepingReport('balance-sheet',period),owners=renderBookkeepingReport('owners',period);
    const merged=mergeBookkeeping(state.bookkeeping,JSON.parse(JSON.stringify(state.bookkeeping)));
    state.bookkeeping=bookWithInvoicePaymentAccount(invoice,{...invoice.payments[0],mode:'Cash'},'bank1');
    invoice.payments[0].mode='Cash';
    const corrected=read();
    state.bookkeeping=normalizeBookkeeping({...state.bookkeeping,entries:[...state.bookkeeping.entries,
      make('void','void',{targetId:'expense'})]});
    const reversed=read();
    state.projects[0].payments=[];
    const deleted=read();
    return JSON.stringify({cash:[...data.balances],contributions:data.ownerContributionCents,withdrawals:data.ownerWithdrawalCents,
      billsDue:data.billRows[0].dueCents,advances:data.customerAdvances,collections:data.collectionsCents,
      unallocated:data.unallocated.length,sheet,owners,merge:merged.entries.length,
      corrected:{cash:corrected.balances.get('bank1'),withdrawals:corrected.ownerWithdrawalCents},
      reversed:reversed.ownerContributionCents,deleted:{withdrawals:deleted.ownerWithdrawalCents,advances:deleted.customerAdvances}});
  })()`, context));
  assert.deepEqual(result.cash, [['bank1', 10000], ['bank2', 0], ['cash', 0]]);
  assert.equal(result.contributions, 6000);
  assert.equal(result.withdrawals, 3200);
  assert.equal(result.billsDue, 3000);
  assert.equal(result.advances, 2700);
  assert.equal(result.collections, 2700);
  assert.equal(result.unallocated, 0);
  assert.equal(result.merge, 6);
  assert.match(result.sheet, /Balanced ✔/);
  assert.match(result.sheet, /Owner contributions<\/td><td>₹60\.00/);
  assert.match(result.sheet, /Owner withdrawals<\/td><td>-₹32\.00/);
  assert.match(result.owners, /Contributions: ₹60\.00/);
  assert.match(result.owners, /Withdrawals: ₹32\.00/);
  assert.deepEqual(result.corrected, {cash:12000,withdrawals:1200});
  assert.equal(result.reversed, 5000);
  assert.deepEqual(result.deleted, {withdrawals:500,advances:2000});
});

test('Owner account is selectable for receipts and purchases but not a transfer or manual owner entry', () => {
  const context = appContext();
  context.FormData = class { constructor(form) { this.values = form.values; } get(key) { return this.values[key]; } };
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    state.settings.expenseCategories.push({id:'desk',name:'Furniture',type:'asset',lifeYears:0,active:true,updatedAt:''});
    driveHistoryReady=true; saveState=()=>true; showView=()=>{}; let message=''; showToast=(text)=>{message=text;};
    saveBookkeepingAsset({dataset:{bookkeepingAsset:'buy'},reportValidity:()=>true,
      values:{date:'2025-01-20',amount:'50',accountId:BOOK_OWNER_ACCOUNT_ID,ledgerAccountId:'desk',description:'Desk'}});
    const asset=state.bookkeeping.entries.at(-1);
    const receipt={id:'new-owner',amount:12,date:'2025-01-20',mode:BOOK_OWNER_MODE};
    const allocated=bookWithInvoicePaymentAccount(invoice,receipt,'');
    let transfer='',manual='',invalid='';
    const read=(key)=>({date:'2025-01-20',amount:'10',accountId:BOOK_OWNER_ACCOUNT_ID,toAccountId:'cash',party:'Owner'})[key]||'';
    try { bookkeepingEntryFromValues(book,'transfer',read); } catch(error) {transfer=error.message;}
    try { bookkeepingEntryFromValues(book,'owner-in',read); } catch(error) {manual=error.message;}
    try { normalizeBookkeeping({...book,entries:[...book.entries,makeEntry('owner-in','invalid-owner',
      {accountId:BOOK_OWNER_ACCOUNT_ID,amountCents:100})]}); } catch(error) {invalid=error.message;}
    return JSON.stringify({asset,allocated:allocated.entries.at(-1),transfer,manual,invalid,
      html:renderInvoicePayments(invoice),assets:renderBookkeepingAssets(state.bookkeeping,bookkeepingData(state,period,period.end)),
      transferForm:bookkeepingEntryForm(book,'transfer','Transfer',{destination:true})});
  })()`, context));
  assert.equal(result.asset.accountId, 'owner-account');
  assert.equal(result.allocated.accountId, 'owner-account');
  assert.match(result.transfer, /business bank or cash/);
  assert.match(result.manual, /business bank or cash/);
  assert.match(result.invalid, /Bookkeeping data is invalid/);
  assert.match(result.html, /<option>Owner account<\/option>/);
  assert.match(result.assets, /value="owner-account">Owner account<\/option>/);
  assert.doesNotMatch(result.transferForm, /value="owner-account"/);
});

test('WhatsApp Owner account receipts and expenses retain their source and correct accounting treatment', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    saveState=()=>true; driveHistoryReady=true;
    const data=bookkeepingData(state,period,period.end);
    const expense=parsePaymentPost('EXP 15 Office expense printer ink Owner account',{date:'2025-01-20',book:state.bookkeeping,data});
    const receipt=parsePaymentPost('RECD 25 INV-PRIVATE Owner account',{date:'2025-01-20',book:state.bookkeeping,data});
    const values={invoiceId:invoice.id,date:'2025-01-20',amount:'25',mode:BOOK_OWNER_MODE,accountId:'',description:'Owner receipt'};
    const plan=paymentPostPlan('recd',(key)=>values[key]||'',{sourceId:'whatsapp-owner'});
    const committed=plan.commit();
    const after=bookkeepingData(state,period,period.end);
    return JSON.stringify({expense,receipt,summary:plan.summary,committed,entry:state.bookkeeping.entries.at(-1),
      bank:after.balances.get('bank1'),withdrawals:after.ownerWithdrawalCents});
  })()`, context));
  assert.equal(result.expense.accountId, 'owner-account');
  assert.equal(result.receipt.accountId, 'owner-account');
  assert.equal(result.receipt.mode, 'Owner account');
  assert.equal(result.committed, true);
  assert.equal(result.entry.sourceId, 'whatsapp-owner');
  assert.equal(result.entry.accountId, 'owner-account');
  assert.match(result.summary, /Owner account/);
  assert.equal(result.bank, 8800);
  assert.equal(result.withdrawals, 2500);
});

test('balance sheet automatically groups current and non-current positions without guessing loan maturities', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    state.settings.expenseCategories.push({id:'computer',name:'Computers',type:'asset',lifeYears:0,active:true,updatedAt:''});
    state.bookkeeping=normalizeBookkeeping({...book,entries:[...book.entries,
      makeEntry('asset-buy','computer',{date:'2025-01-10',accountId:'bank1',amountCents:2000,
        ledgerAccountId:'computer',ledgerAccountName:'Computers',lifeMonths:0}),
      makeEntry('liability-in','loan',{date:'2025-01-10',accountId:'bank1',amountCents:4000,
        ledgerAccountId:'loans',ledgerAccountName:'Loans and borrowings'})]});
    const snapshot=JSON.stringify(state);
    const data=bookkeepingData(state,{preset:'all',start:'',end:''},period.end);
    const cash=[...data.balances.values()].reduce((total,value)=>total+value,0);
    const payable=data.billRows.reduce((total,bill)=>total+bill.dueCents,0);
    const html=renderBookkeepingReport('balance-sheet',period);
    return JSON.stringify({html,unchanged:snapshot===JSON.stringify(state),
      currentAssets:money((cash+data.workDue)/100,book.currency),
      nonCurrentAssets:money(data.assetBookCents/100,book.currency),
      currentLiabilities:money((payable+data.customerAdvances)/100,book.currency),
      otherLiabilities:money(data.liabilitiesCents/100,book.currency),
      assets:money((cash+data.workDue+data.assetBookCents)/100,book.currency),
      liabilities:money((payable+data.customerAdvances+data.liabilitiesCents)/100,book.currency)});
  })()`, context));
  const tbody = result.html.match(/<tbody>([\s\S]*?)<\/tbody>/)[1];
  assert.match(tbody, /Current assets<\/th>[\s\S]*Bank 1[\s\S]*Due from customers[\s\S]*Non-current assets<\/th>[\s\S]*Computers/);
  assert.match(tbody, /Current liabilities<\/th>[\s\S]*Vendor bills due[\s\S]*Customer advances[\s\S]*Non-current liabilities<\/th>/);
  assert.match(tbody, /Other liabilities \(maturity unclassified\)<\/th>[\s\S]*Loans and borrowings[\s\S]*Owner equity<\/th>/);
  assert.match(tbody, /Maturity dates are not recorded[^<]*<\/td><td>—<\/td>/);
  for (const [label, value] of [
    ['Total current assets', result.currentAssets], ['Total non-current assets', result.nonCurrentAssets],
    ['Total current liabilities', result.currentLiabilities], ['Total unclassified liabilities', result.otherLiabilities],
    ['Total assets', result.assets], ['Total liabilities', result.liabilities]
  ]) assert.ok(tbody.includes(`${label}</strong></td><td><strong>${value}</strong>`), label);
  assert.equal(result.unchanged, true);
});

test('assets owned before opening need no paid account and use the original purchase date', () => {
  const context = appContext();
  context.FormData = class { constructor(form) { this.values = form.values; } get(key) { return this.values[key]; } };
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    state.settings.expenseCategories.push({id:'desk',name:'Furniture',type:'asset',lifeYears:5,active:true,updatedAt:''});
    driveHistoryReady=true; saveState=()=>true; showView=()=>{};
    let message=''; showToast=(text)=>{message=text;};
    const form=(date,accountId)=>({dataset:{bookkeepingAsset:'buy'},reportValidity:()=>true,
      values:{date,accountId,ledgerAccountId:'desk',description:'Old desk',amount:'1000'}});
    saveBookkeepingAsset(form('2024-06-01',''));
    const saved=state.bookkeeping.entries.at(-1);
    const before=state.bookkeeping.entries.length;
    saveBookkeepingAsset(form('2025-01-01',''));
    const invalid=message;
    const unchanged=before===state.bookkeeping.entries.length;
    saveBookkeepingAsset(form('2025-01-20','bank1'));
    const paid=state.bookkeeping.entries.at(-1);
    const dateInput={max:''},accountInput={value:''};
    const dateForm={dataset:{openingDate:'2025-01-01'},
      querySelector:(selector)=>selector==='[name="date"]'?dateInput:accountInput};
    updateBookkeepingAssetPurchaseDate(dateForm); const ownedMax=dateInput.max;
    accountInput.value='bank1'; updateBookkeepingAssetPurchaseDate(dateForm);
    return JSON.stringify({saved,invalid,unchanged,paid,ownedMax,paidMax:dateInput.max,today:localDateString()});
  })()`, context));
  assert.equal(result.saved.type, 'asset-buy');
  assert.equal(result.saved.accountId, '');
  assert.equal(result.saved.date, '2024-06-01');
  assert.match(result.invalid, /original purchase date before 2025-01-01/);
  assert.equal(result.unchanged, true);
  assert.equal(result.paid.accountId, 'bank1');
  assert.equal(result.ownedMax, '2024-12-31');
  assert.equal(result.paidMax, result.today);
});

test('added banks start on their own dates and reject transactions before opening', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    const bank = {id:'new-bank',name:'New bank',openingCents:5000,openingDate:'2025-01-15'};
    const transfer = makeEntry('transfer','new-transfer',{date:'2025-01-20',accountId:'bank1',toAccountId:'new-bank',amountCents:500});
    state.bookkeeping = normalizeBookkeeping({...book,accounts:[...book.accounts,bank],entries:[...book.entries,transfer]});
    const before = bookkeepingData(state,period,'2025-01-14').balances.get('new-bank');
    const after = bookkeepingData(state,period,'2025-01-20').balances.get('new-bank');
    let invalidTransfer = false;
    try { normalizeBookkeeping({...state.bookkeeping,entries:[...book.entries,{...transfer,date:'2025-01-14'}]}); } catch (error) { invalidTransfer = /invalid/i.test(error.message); }
    state.bookkeeping.entries = state.bookkeeping.entries.map((entry) => entry.id === 'allocation' ? {...entry,accountId:'new-bank'} : entry);
    const invalidReceipt = bookkeepingData(state,period,'2025-01-20').receipts.find((entry) => entry.paymentId === 'paid');
    bookkeepingTab = 'accounts';
    const html = renderBookkeeping();
    return JSON.stringify({before,after,invalidTransfer,invalidReceipt,html});
  })()`, context));
  assert.equal(result.before, 0);
  assert.equal(result.after, 5500);
  assert.equal(result.invalidTransfer, true);
  assert.equal(result.invalidReceipt.accountId, '');
  assert.equal(result.invalidReceipt.invalidAccountId, 'new-bank');
  assert.match(result.html, /INV-PRIVATE \(2025-01-10, paid before its account opened\)/);
});

test('bookkeeping rejects new entries and allocations dated before an account opens', () => {
  const context = appContext();
  context.FormData = class { constructor(form) { this.values = form.values; } get(key) { return this.values[key]; } };
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    state.bookkeeping = normalizeBookkeeping({...book,accounts:[...book.accounts,{id:'new-bank',name:'New bank',openingCents:0,openingDate:'2025-01-15'}]});
    driveHistoryReady = true;
    let message = '';
    showToast = (text) => { message = text; };
    const form = (type,values) => ({dataset:{bookkeepingForm:type},reportValidity:()=>true,values});
    submitBookkeeping(form('allocation',{accountId:'new-bank',invoiceId:'invoice',paymentId:'paid'}));
    const allocationError = message;
    submitBookkeeping(form('transfer',{date:'2025-01-14',accountId:'bank1',toAccountId:'new-bank',amount:'1'}));
    const destinationError = message;
    submitBookkeeping(form('owner-in',{date:'2025-01-14',accountId:'new-bank',amount:'1',party:'Owner'}));
    return JSON.stringify({allocationError,destinationError,sourceError:message,count:state.bookkeeping.entries.length});
  })()`, context));
  assert.match(result.allocationError, /before the selected account opening date/);
  assert.match(result.destinationError, /before the destination account opening date/);
  assert.match(result.sourceError, /before the selected account opening date/);
  assert.equal(result.count, 6);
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
    submitBookkeeping({dataset:{bookkeepingForm:'entry'},reportValidity:()=>true,
      values:{entryKind:'expense',ledgerAccountId:'salary',date:'2025-01-20',accountId:'bank1',amount:'1',party:'Employee'}});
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
    bookkeepingTab = 'accounts';
    const collection = renderBookkeeping();
    bookkeepingTab = 'entries';
    const entries = renderBookkeeping();
    businessReportPeriod = period;
    businessReportTab = 'collection';
    const report = renderReports();
    state.settings.roleAssignments[0].role = 'viewer';
    const viewer = renderReports();
    return JSON.stringify({collection,entries,report,viewer});
  })()`, context));
  assert.match(result.collection, /2 invoice payment\(s\) have no received-in account\. Account balances/);
  assert.doesNotMatch(result.collection + result.entries + result.report, /INV-PRIVATE|Private Customer/);
  assert.match(result.entries, /Invoice access required/);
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
  assert.match(result.paymentHtml, /Receipt note/);
  assert.match(result.paymentHtml, /data-action="edit-invoice-payment"/);
});

test('invoice payments record their received-in account in bookkeeping when added or edited', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    state.bookkeeping = normalizeBookkeeping(book);
    state.currentInvoiceId = 'invoice';
    driveHistoryReady = true; driveSyncInProgress = false; replacingHistory = false; editingInvoiceId = ''; editingInvoicePaymentId = '';
    let values = {};
    class TestForm { reportValidity() { return true; } }
    globalThis.HTMLFormElement = TestForm;
    globalThis.FormData = class { get(key) { return values[key] ?? null; } };
    document.getElementById = () => new TestForm();
    validateDateFields = () => true;
    showView = () => {};
    let message = ''; showToast = (text) => { message = text; };
    let saves = 0; saveState = () => { saves += 1; return true; };
    const formHtml = renderInvoicePayments(invoice);
    values = {amount:'3',date:'12/01/2025',mode:'UPI'};
    addInvoicePayment();
    const missingAccount = message;
    const countAfterMissing = invoice.payments.length;
    values = {amount:'3',date:'12/01/2025',mode:'Cash',accountId:'cash'};
    addInvoicePayment();
    const added = invoice.payments.at(-1);
    const cashAfterAdd = bookkeepingData(state, period, '2025-01-31').balances.get('cash');
    editingInvoicePaymentId = added.id;
    values = {amount:'3',date:'2025-01-12',mode:'Cash',accountId:'bank2'};
    updateInvoicePayment({dataset:{invoiceId:'invoice',paymentId:added.id},reportValidity:() => true});
    const data = bookkeepingData(state, period, '2025-01-31');
    return JSON.stringify({formHtml, missingAccount, countAfterMissing, cashAfterAdd, saves,
      cash:data.balances.get('cash'), bank2:data.balances.get('bank2'),
      receipt:data.receipts.find((item) => item.paymentId === added.id), tableHtml:renderInvoicePayments(invoice)});
  })()`, context));
  assert.match(result.formHtml, /<span class="field-label">Received in account<\/span><select class="form-control" name="accountId"/);
  assert.match(result.missingAccount, /Choose the account the payment was received in/);
  assert.equal(result.countAfterMissing, 4);
  assert.equal(result.cashAfterAdd, 500 + 300);
  assert.equal(result.saves, 2);
  assert.equal(result.cash, 500);
  assert.equal(result.bank2, 300);
  assert.equal(result.receipt.accountId, 'bank2');
  assert.match(result.tableHtml, /<th>Account<\/th>[\s\S]*<td>Bank 2<\/td>/);
  assert.match(result.tableHtml, /<span class="record-due">Not set<\/span>/);
  assert.match(result.tableHtml, /Before bookkeeping/);
});

test('editing an invoice receipt saves amount, date, mode and note for the statement', () => {
  const context = appContext();
  context.FormData = class {
    get(key) { return { amount: '25.50', date: '2026-03-16', mode: 'Card', note: 'Corrected at customer request' }[key] ?? null; }
  };
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    const invoice = state.invoices[0];
    invoice.payments = [{id:'payment-edit', amount:20, date:'2026-03-15', mode:'UPI', note:'Old note'}];
    invoice.snapshot.companyDetails.currency = 'INR';
    driveHistoryReady = true;
    driveSyncInProgress = false;
    replacingHistory = false;
    editingInvoiceId = '';
    editingInvoicePaymentId = 'payment-edit';
    showView = () => {};
    showToast = () => {};
    saveState = () => true;
    const editHtml = renderInvoicePayments(invoice);
    updateInvoicePayment({
      dataset:{invoiceId:invoice.id,paymentId:'payment-edit'},
      reportValidity:() => true
    });
    const reloaded = hydrateState(JSON.parse(JSON.stringify(state)));
    const savedInvoice = reloaded.invoices.find((entry) => entry.id === invoice.id);
    return JSON.stringify({
      amountInput:editHtml.includes('name="amount"'),
      dateInput:editHtml.includes('name="date"'),
      modeInput:editHtml.includes('name="mode"'),
      noteInput:editHtml.includes('name="note"'),
      payment:savedInvoice.payments[0],
      paymentHtml:renderInvoicePayments(savedInvoice),
      statementHtml:renderInvoicePaymentStatement(savedInvoice)
    });
  })()`, context));
  assert.equal(result.amountInput, true);
  assert.equal(result.dateInput, true);
  assert.equal(result.modeInput, true);
  assert.equal(result.noteInput, true);
  assert.equal(result.payment.amount, 25.5);
  assert.equal(result.payment.date, '2026-03-16');
  assert.equal(result.payment.mode, 'Card');
  assert.equal(result.payment.note, 'Corrected at customer request');
  assert.match(result.paymentHtml, /Corrected at customer request/);
  assert.match(result.statementHtml, /Corrected at customer request/);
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
  assert.equal(vm.runInContext("ledgerStatements(data,'INR','2026-01-01','2026-01-31').openingCash", context), 100);
  assert.throws(() => vm.runInContext("ledgerStatements(data,'INR','2025-12-31','2026-01-31')", context), /opening balance falls inside/i);
  assert.equal(vm.runInContext("ledgerStatements(data,'INR','2026-01-02','2026-01-31').openingCash", context), 100);
});

test('opening stock, assets and liabilities balance without affecting opening profit or cash', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    state.invoices=[]; state.projects=[];
    const opening = (type,id,fields={}) => makeEntry(type,id,{date:book.openingDate,...fields});
    const stock=opening('opening-stock','stock',{amountCents:4000});
    const asset=opening('opening-asset','asset',{ledgerAccountId:'computer',ledgerAccountName:'Computer',amountCents:12000,lifeMonths:12});
    const loan=opening('opening-liability','loan',{ledgerAccountId:'loans',ledgerAccountName:'Loans',amountCents:7000,sourceId:'opening-liability:loans'});
    const repayment=makeEntry('liability-out','repayment',{accountId:'bank1',ledgerAccountId:'loans',ledgerAccountName:'Loans',amountCents:2000});
    state.bookkeeping=normalizeBookkeeping({...book,entries:[stock,asset,loan,repayment]});
    const data=bookkeepingData(state,{preset:'all',start:'',end:''},'2025-01-31');
    const html=renderBookkeepingReport('balance-sheet',period);
    const sale=makeEntry('asset-sell','sale',{date:'2025-01-31',accountId:'bank1',assetId:'asset',amountCents:9000,ledgerAccountId:'computer',ledgerAccountName:'Computer'});
    const sold=bookkeepingData({...state,bookkeeping:normalizeBookkeeping({...state.bookkeeping,entries:[...state.bookkeeping.entries,sale]})},
      {preset:'all',start:'',end:''},'2025-01-31');
    let conflict='';
    try { normalizeBookkeeping({...state.bookkeeping,entries:[...state.bookkeeping.entries,{...loan,id:'second'}]}); } catch (e) { conflict=e.message; }
    return JSON.stringify({cash:data.balances.get('bank1'),stock:data.openingStockCents,
      openingAsset:data.openingAssetsCents,openingLiability:data.openingLiabilitiesCents,liability:data.liabilitiesCents,
      depreciation:data.depreciationCents,asset:data.assetBookCents,html,sold:sold.assetBookCents,conflict});
  })()`, context));
  assert.equal(result.cash, 8000);
  assert.equal(result.stock, 4000);
  assert.equal(result.openingAsset, 12000);
  assert.equal(result.openingLiability, 7000);
  assert.equal(result.liability, 5000);
  assert.equal(result.asset, 12000 - result.depreciation);
  assert.match(result.html, /Opening stock \(manual value\)/);
  assert.match(result.html, /Balanced/);
  assert.equal(result.sold, 0);
  assert.match(result.conflict, /conflicting/);
});

test('financial opening balances post once without duplicating existing account history', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const data=hydrateState(makeDefaultState());
    const values={date:'2025-01-01',currency:'INR',bank:'100',cash:'20',stock:'30',
      stockAccount:'other-asset',asset:'10',assetAccount:'other-asset',liability:'40',liabilityAccount:'tax-payable'};
    const read=(key)=>values[key] || '';
    const journal=ledgerOpeningJournal(data,read);
    data.ledgerJournals=normalizeLedgerJournals([journal],data.ledgerAccounts);
    const report=ledgerStatements(data,'INR','2025-01-01','2025-01-31');
    let duplicate='';
    try { ledgerOpeningJournal(data,read); } catch (e) { duplicate=e.message; }
    data.ledgerJournals=[];
    data.invoices=[{id:'invoice',number:'INV',snapshot:{issueDate:'2024-12-01',
      companyDetails:{currency:'INR'},presentationPackageId:'silver',discountPercent:0,taxRate:0,
      items:[{type:'item',quantity:1,sft:1,pricingBasis:'piece',rates:{silver:100}}]},
      payments:[{date:'2024-12-02',amount:10}]}];
    let invoiceConflict='';
    try { ledgerOpeningJournal(data,read); } catch (e) { invoiceConflict=e.message; }
    return JSON.stringify({cash:report.openingCash,asset:report.assets,liability:report.liabilities,
      equity:report.equity,profit:report.profit,closing:report.closingCash,duplicate,invoiceConflict});
  })()`, context));
  assert.deepEqual({cash:result.cash,asset:result.asset,liability:result.liability,equity:result.equity,profit:result.profit,closing:result.closing},
    {cash:12000,asset:16000,liability:4000,equity:12000,profit:0,closing:12000});
  assert.match(result.duplicate, /already has postings/);
  assert.match(result.invoiceConflict, /already has postings/);
});

test('opening balance forms save and correct bookkeeping balances without creating cash entries', async () => {
  const context = appContext();
  context.FormData = class { constructor(form) { this.values = form.values; } get(key) { return this.values[key]; } };
  const result = JSON.parse(await vm.runInContext(`(async () => {
    ${bookkeepingFixture}
    state.invoices=[];state.projects=[];
    state.bookkeeping=normalizeBookkeeping({...book,entries:[]});
    state.settings.expenseCategories.push({id:'asset-ledger',name:'Equipment',type:'asset',active:true,updatedAt:'',lifeYears:3});
    currentRole=()=> 'admin';roleForSettings=()=> 'admin';hasPermission=()=>true;driveHistoryReady=true;
    showToast=()=>{};commitSharedChange=async (apply)=>{apply(state);return true;};
    const form=(type,values)=>({dataset:{openingItemForm:type},values,reportValidity:()=>true});
    await saveBookkeepingOpeningItem(form('opening-stock',{amount:'40'}));
    await saveBookkeepingOpeningItem(form('opening-asset',{amount:'120',ledgerAccountId:'asset-ledger',description:'Existing machine',lifeMonths:'12'}));
    await saveBookkeepingOpeningItem(form('opening-liability',{amount:'70',ledgerAccountId:'loans'}));
    await saveBookkeepingOpeningItem(form('opening-liability',{amount:'50',ledgerAccountId:'loans'}));
    const data=bookkeepingData(state,{preset:'all',start:'',end:''},'2025-01-31');
    return JSON.stringify({stock:data.openingStockCents,asset:data.openingAssetsCents,liability:data.openingLiabilitiesCents,
      cash:data.balances.get('bank1'),voids:state.bookkeeping.entries.filter((entry)=>entry.type==='void').length,
      form:renderBookkeepingOpeningItems(state.bookkeeping,true,true)});
  })()`, context));
  assert.equal(result.stock, 4000);
  assert.equal(result.asset, 12000);
  assert.equal(result.liability, 5000);
  assert.equal(result.cash, 10000);
  assert.equal(result.voids, 1);
  assert.match(result.form, /Existing machine/);
  assert.match(result.form, /Stock Register movements and prices do not update/);
});

test('financial statement opening forms are reachable only for Admins from bookkeeping', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state=makeSampleHistory(makeDefaultState());state.ledgerEnabled=true;driveHistoryReady=true;
    currentRole=()=> 'admin';hasPermission=()=>true;bookkeepingTab='financial-statements';
    const admin=renderBookkeeping();
    currentRole=()=> 'designer';hasPermission=(permission)=>permission!=='*';bookkeepingTab='financial-statements';
    const staff=renderBookkeeping();
    return JSON.stringify({admin,staff,staffTab:bookkeepingTab});
  })()`, context));
  assert.match(result.admin, /data-book-tab="financial-statements"/);
  assert.match(result.admin, /id="ledgerOpeningForm"/);
  assert.match(result.admin, /id="ledgerAccountForm"/);
  assert.doesNotMatch(result.staff, /id="ledgerOpeningForm"|data-book-tab="financial-statements"/);
  assert.equal(result.staffTab, 'accounts');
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

test('both sample paths use the configured ledger accounts for expenses, income and liabilities with allocated balances', () => {
  const context = appContext();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'demo.js'), 'utf8'), context);
  const results = JSON.parse(vm.runInContext(`(() => {
    const base = makeDefaultState();
    base.settings.expenseCategories.push(...[
      ['contractor','Contractor','expense'],['rent','Office rent','expense'],['payroll','Payroll','expense'],
      ['fees','Consultation fees','income'],['bank-loan','Bank loan','liability'],['computers','Computers','asset']
    ].map(([id,name,type]) => ({id,name,type,active:true,updatedAt:new Date().toISOString(),...(type === 'asset' ? {lifeYears:3} : {})})));
    return JSON.stringify([makeSampleHistory(base),makeDemoData()].map((sample) => {
      const data = bookkeepingData(sample,{preset:'all',start:'',end:''},localDateString());
      const ledger = sample.bookkeeping.entries.filter((entry) => entry.ledgerAccountId);
      return {
        accounts:ledger.every((entry) => sample.settings.expenseCategories.some((account) =>
          account.id === entry.ledgerAccountId && account.name === entry.ledgerAccountName
          && account.type === (entry.type.startsWith('opening-') ? entry.type.slice(8) : entry.type.split('-')[0]))),
        custom:ledger.filter((entry) => !entry.sourceId?.startsWith('balance-adjustment-'))
          .every((entry) => !defaultExpenseCategories().some((account) => account.id === entry.ledgerAccountId)),
        kinds:[...new Set(ledger.map((entry) => entry.type))].sort(),
        vendorProjects:sample.bookkeeping.entries.filter((entry) => entry.vendorId)
          .every((entry) => sample.projects.some((project) => project.id === entry.projectId && projectProgressState(project).index === 2)
            && sample.ledgerVendors.some((vendor) => vendor.id === entry.vendorId)),
        spending:data.spendingCents,otherIncome:data.otherIncomeCents,liabilities:data.liabilitiesCents,
        pending:data.billRows[0].dueCents,unallocated:data.unallocated.length,
        workSplit:data.customerAdvances > 0 && data.workDue > 0 && data.customerIncomeCents > 0
      };
    }));
  })()`, context));
  for (const result of results) assert.deepEqual(result, {
    accounts:true,custom:true,kinds:['asset-buy','expense','income','liability-in','liability-out','opening-asset','opening-liability'],vendorProjects:true,
    spending:1601250,otherIncome:152500,liabilities:1800000,pending:500000,unallocated:0,workSplit:true
  });
});

test('customer receipts stay a liability until project work is recorded, then become income', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeSampleHistory(makeDefaultState());
    hasPermission = () => true;
    const invoice = state.invoices.find((entry) => entry.quoteNumber === 'DEMO-01');
    state.invoices = [invoice];
    invoice.snapshot.issueDate = '2025-01-05';
    invoice.snapshot.items[0].rate = 100000;
    invoice.snapshot.items[0].rates[invoice.snapshot.presentationPackageId] = 100000;
    invoice.payments = [{id:'advance',date:'2025-01-10',amount:20000,mode:'UPI'}];
    const project = state.projects.find((entry) => entry.sourceInvoiceId === invoice.id);
    const update = (id,date,workPercent) => ({id,date,at:'',milestoneId:'P1',milestoneLabel:'P1 - 3D design',workPercent,note:''});
    project.progress = {history:[update('tenth','2025-02-10',10),update('half','2025-03-10',50)],deletedIds:[]};
    state.projects = [project];
    state.bookkeeping = normalizeBookkeeping({version:1,openingDate:'2025-01-01',currency:invoice.snapshot.companyDetails.currency,
      accounts:[{id:'bank1',name:'Bank 1',openingCents:0},{id:'bank2',name:'Bank 2',openingCents:0},{id:'cash',name:'Cash',openingCents:0}],
      entries:[{...bookkeepingEntry('allocation',{invoiceId:invoice.id,paymentId:'advance',accountId:'bank1'}),id:'allocation',date:'2025-01-10'}]});
    const position = (start,end) => {
      const data = bookkeepingData(state,{preset:'custom',start,end},end);
      return [data.customerAdvances,data.workDue,data.receivables,data.customerIncomeCents,data.balances.get('bank1'),data.unlinkedInvoices];
    };
    const positions = [position('2025-01-01','2025-01-31'),position('2025-01-01','2025-02-28'),
      position('2025-01-01','2025-03-31'),position('2025-03-01','2025-03-31')];
    const reports = {};
    for (const [tab,end] of [['liabilities','2025-02-28'],['income','2025-03-31'],['profit-loss','2025-03-31'],['balance-sheet','2025-03-31']]) {
      businessReportTab = tab;
      businessReportPeriod = {preset:'custom',start:'2025-01-01',end};
      reports[tab] = renderReports();
    }
    bookkeepingTab = 'accounts';
    const accounts = renderBookkeeping();
    state.projects = [];
    const unlinked = position('2025-01-01','2025-03-31');
    businessReportTab = 'liabilities';
    return JSON.stringify({positions,unlinked,reports,accounts,unlinkedReport:renderReports(),
      money:[0,10000,20000,30000,50000,80000].map((value) => money(value, state.bookkeeping.currency))});
  })()`, context));
  assert.deepEqual(result.positions, [
    [2000000, 0, 8000000, 0, 2000000, 0],
    [1000000, 0, 8000000, 1000000, 2000000, 0],
    [0, 3000000, 8000000, 5000000, 2000000, 0],
    [0, 3000000, 8000000, 4000000, 2000000, 0]
  ]);
  assert.deepEqual(result.unlinked, [2000000, 0, 8000000, 0, 2000000, 1]);
  const [zero, ten, twenty, thirty, fifty, eighty] = result.money;
  assert.ok(result.reports.liabilities.includes(`Customer advances</div><div class="stat-value">${ten}<`));
  assert.ok(result.reports.liabilities.includes(`<td>${twenty}</td><td>${ten}</td><td>${ten}</td>`));
  assert.ok(result.reports.income.includes(`<td>50%</td><td>${fifty}</td><td>${fifty}</td>`));
  assert.ok(result.reports['profit-loss'].includes(`Customer income (work completed)</td><td>${fifty}</td>`));
  assert.ok(result.reports['profit-loss'].includes(`Money received from customers in this period: ${twenty}`));
  assert.ok(result.reports['balance-sheet'].includes(`Due from customers for work done</td><td>${thirty}</td>`));
  assert.ok(result.reports['balance-sheet'].includes(`Total equity</strong></td><td><strong>${fifty}</strong>`));
  assert.match(result.reports['balance-sheet'], /Balanced ✔/);
  assert.ok(result.reports['balance-sheet'].includes(`payment pending): ${eighty}`));
  assert.ok(result.accounts.includes(`Customer advances held (liability)</div><div class="stat-value">${zero}<`));
  assert.match(result.unlinkedReport, /1 invoice\(s\) have no single linked project/);
  assert.ok(result.unlinkedReport.includes(`Customer advances</div><div class="stat-value">${twenty}<`));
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

test('vendor CSV validates the full file, rejects duplicate names and enforces the row limit', () => {
  const context = appContext();
  context.csv = '\uFEFFemail,vendor_name,address,phone\r\nvendor@example.test,"Hardware, ""One""","First floor\nUnit 2",0987654321\r\n';
  const imported = JSON.parse(vm.runInContext('JSON.stringify(vendorsFromCsv(csv,[]))',context));
  assert.deepEqual(Object.fromEntries(['name','phone','email','address'].map((field)=>[field,imported[0][field]])), {
    name:'Hardware, "One"',phone:'0987654321',email:'vendor@example.test',address:'First floor\nUnit 2'
  });
  for (const [csv,error] of [
    ['name,phone,email\nVendor,,',/columns/],
    ['name,name,email,address\nVendor,,,',/columns/],
    ['name,phone,email,address\nVendor,,,extra,field',/four columns/],
    ['name,phone,email,address\nVendor,,not-email,',/invalid email/],
    ['name,phone,email,address\n"Unclosed,,,',/unclosed/],
    ['name,phone,email,address\nVendor,,,\n vendor ,,,',/duplicates/],
    ['name,phone,email,address\n,1234567890,,',/name of/],
    ['name,phone,email,address',/no vendors/]
  ]) {
    context.csv = csv;
    assert.throws(()=>vm.runInContext('vendorsFromCsv(csv,[])',context),error);
  }
  context.csv = 'name,phone,email,address\n EXISTING   Vendor ,,,';
  assert.throws(()=>vm.runInContext("vendorsFromCsv(csv,[{name:'Existing Vendor'}])",context),/duplicates/);
  context.csv = 'name,phone,email,address\n' + Array.from({length:2000},(_,index)=>`Vendor ${index},,,`).join('\n');
  assert.equal(vm.runInContext('vendorsFromCsv(csv,[]).length',context),2000);
  context.csv += '\nOne too many,,,';
  assert.throws(()=>vm.runInContext('vendorsFromCsv(csv,[])',context),/2,000/);
});

test('vendor export and template use importable CSV while permissions hide import from readers', async () => {
  const context = appContext();
  const downloads = [], blobs = [];
  context.Blob = Blob;
  context.URL = {createObjectURL:(blob)=>{blobs.push(blob);return 'blob:vendor-test';},revokeObjectURL(){}};
  context.document.createElement = () => ({click(){downloads.push(this.download);}});
  vm.runInContext(`
    state = makeDefaultState();
    state.ledgerVendors = normalizeLedgerVendors([{id:'v',name:'Hardware, "One"',phone:'0987654321',email:'',address:'First floor\\nUnit 2',updatedAt:'2026-01-01T00:00:00.000Z'}]);
    downloadVendorsCsv(); downloadVendorsCsv(true);
  `,context);
  assert.deepEqual(downloads,['vendor-list.csv','vendor-import-template.csv']);
  context.csv = await blobs[0].text();
  const imported = JSON.parse(vm.runInContext('JSON.stringify(vendorsFromCsv(csv,[])[0])',context));
  assert.equal(imported.name,'Hardware, "One"');
  assert.equal(imported.phone,'0987654321');
  assert.equal(imported.address,'First floor\nUnit 2');
  context.csv = await blobs[1].text();
  assert.equal(vm.runInContext('vendorsFromCsv(csv,[]).length',context),1);
  vm.runInContext("hasPermission = (permission) => permission === 'view.settings'",context);
  const markup = vm.runInContext('renderVendorSettings()',context);
  assert.match(markup,/data-action="export-vendors-csv"/);
  assert.doesNotMatch(markup,/data-action="choose-vendors-csv"|data-vendor-import|data-action="download-vendors-template"/);
});

test('vendor CSV import saves atomically with verification and preserves existing contacts and financial history', async () => {
  for (const scenario of ['success','duplicate','unverified','stale']) {
    const context = appContext();
    context.scenario = scenario;
    vm.runInContext(`
      ${bookkeepingFixture}
      state = hydrateState(state);
      driveAccountEmail = 'admin@example.test'; driveHistoryReady = true;
      let remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
      const history = (vendors=state.ledgerVendors) => JSON.stringify([vendors,
        {...state.bookkeeping,entries:[...state.bookkeeping.entries].sort((a,b)=>a.id.localeCompare(b.id))},
        state.ledgerJournals,state.invoices]);
      const before = history();
      let uploads = 0, lastMessage = '';
      saveState = () => true; showView = () => {}; showToast = (message) => {lastMessage=message;}; setDriveStatus = () => {};
      getDriveAccessToken = async () => 'synthetic';
      findOrCreateDriveFolder = async () => ({id:'folder'}); findDriveFile = async () => ({id:'backup'});
      loadDriveBackup = async () => hydrateState(JSON.parse(JSON.stringify(remoteData)));
      uploadDriveFile = async (token,folder,name,contents) => {uploads++;if (scenario !== 'unverified') remoteData=JSON.parse(contents);};
      const csv = 'name,phone,email,address\\n' + (scenario === 'duplicate' ? state.ledgerVendors[0].name : 'Imported hardware') + ',0987654321,vendor@example.test,Sample area';
      if (scenario === 'stale') {remoteData.ledgerVendors[0].name='Concurrent vendor';remoteData.ledgerVendors[0].updatedAt='2099-01-01T00:00:00.000Z';}
      const file = {name:'vendors.csv',size:csv.length,text:async()=>csv};
    `,context);
    await vm.runInContext('importVendorsCsv(file)',context);
    if (scenario === 'success') {
      assert.equal(vm.runInContext("state.ledgerVendors.some((vendor)=>vendor.name === 'Imported hardware')",context),true,vm.runInContext('lastMessage',context));
      assert.deepEqual(JSON.parse(vm.runInContext("history(state.ledgerVendors.filter((vendor)=>vendor.name !== 'Imported hardware'))",context)),
        JSON.parse(vm.runInContext('before',context)));
      assert.match(vm.runInContext('lastMessage',context),/imported and verified/);
    } else {
      assert.deepEqual(JSON.parse(vm.runInContext('history()',context)),
        JSON.parse(vm.runInContext('before',context)),scenario);
      assert.match(vm.runInContext('lastMessage',context),scenario === 'duplicate' ? /duplicates/ : scenario === 'unverified' ? /not confirmed/ : /changed elsewhere/);
    }
    assert.equal(vm.runInContext('uploads',context),['success','unverified'].includes(scenario) ? 1 : 0,scenario);
  }
});

test('vendor import rejects missing permission, oversized files and workspace changes during loading', async () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState(); let lastMessage = '', reads = 0;
    showToast = (message) => {lastMessage=message;};
    const file = {name:'vendors.csv',size:100,text:async()=>{reads++;return 'name,phone,email,address\\nVendor,,,';}};
    hasPermission = () => false;
  `,context);
  await vm.runInContext('importVendorsCsv(file)',context);
  assert.equal(vm.runInContext('reads',context),0);
  assert.match(vm.runInContext('lastMessage',context),/Only an Admin/);
  vm.runInContext('hasPermission = () => true; file.size=2*1024*1024+1',context);
  await vm.runInContext('importVendorsCsv(file)',context);
  assert.equal(vm.runInContext('reads',context),0);
  assert.match(vm.runInContext('lastMessage',context),/2 MB/);
  vm.runInContext("file.size=100; file.text=async()=>{state=makeDefaultState();return 'name,phone,email,address\\nVendor,,,';}",context);
  await vm.runInContext('importVendorsCsv(file)',context);
  assert.match(vm.runInContext('lastMessage',context),/changed while.*loading/);
  assert.equal(vm.runInContext('state.ledgerVendors.length',context),0);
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

test('one entry form records expenses, income and liabilities against ledger accounts of the matching type', () => {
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
    const projectName=project.name;
    const form=(type,fields)=>({dataset:{bookkeepingForm:type},reportValidity:()=>true,
      values:{date:'2025-01-20',accountId:'cash',amount:'1.25',...fields}});
    const before=JSON.stringify(state.bookkeeping);
    submitBookkeeping(form('entry',{entryKind:'income',ledgerAccountId:'salary'}));
    const rejected=before===JSON.stringify(state.bookkeeping);
    const error=message;
    state.settings.expenseSubheads=[{id:'general',name:'General expenses',active:true,general:true,updatedAt:''},
      {id:'project',name:'Project expenses',active:true,updatedAt:''}];
    state.settings.expenseCategories=state.settings.expenseCategories.map((entry)=>entry.id==='office-expense'?{...entry,expenseSubheadId:'general'}
      :entry.id==='vendor-expense'?{...entry,expenseSubheadId:'project'}:entry);
    const projectErrors=[];
    for (const fields of [{entryKind:'expense',ledgerAccountId:'vendor-expense'}]) {
      submitBookkeeping(form('entry',fields));
      projectErrors.push(before===JSON.stringify(state.bookkeeping)?message:'saved');
    }
    submitBookkeeping(form('entry',{entryKind:'expense',ledgerAccountId:'office-expense',description:'Office maintenance',projectId:project.id}));
    submitBookkeeping(form('entry',{entryKind:'expense',ledgerAccountId:'vendor-expense',vendorId:'vendor',projectId:project.id}));
    submitBookkeeping(form('entry',{entryKind:'income',ledgerAccountId:'other-income',party:'Client',amount:'40',projectId:project.id}));
    submitBookkeeping(form('entry',{entryKind:'liability-in',ledgerAccountId:'loans',party:'Lender',amount:'100'}));
    submitBookkeeping(form('entry',{entryKind:'liability-out',ledgerAccountId:'loans',party:'Lender',amount:'30'}));
    saveVendorBill(form('bill',{vendorId:'vendor',projectId:project.id,amount:'10'}));
    const bill=state.bookkeeping.entries.at(-1);
    project.name='Renamed project';
    submitBookkeeping(form('vendor-payment',{billId:bill.id,amount:'2'}));
    const payment=state.bookkeeping.entries.at(-1);
    const saved=state.bookkeeping.entries.slice(-7);
    const snapshot=JSON.stringify(state.bookkeeping);
    saveState=()=>false;
    submitBookkeeping(form('entry',{entryKind:'expense',ledgerAccountId:'office-expense'}));
    const data=bookkeepingData(state,{preset:'all',start:'',end:''},'2025-01-31');
    bookkeepingTab='entries';
    return JSON.stringify({rejected,error,projectErrors,officeProject:saved[0].projectId===undefined,incomeProject:saved[2].projectId===undefined,
      types:saved.map((entry)=>entry.type),vendorParty:saved[1].party,
      linked:saved.filter((entry)=>entry.vendorId).every((entry)=>entry.projectId===project.id&&entry.projectName===projectName),
      originalName:payment.projectName===bill.projectName,rollback:snapshot===JSON.stringify(state.bookkeeping),
      cash:data.balances.get('cash'),liabilities:data.liabilities,otherIncome:data.otherIncomeCents,projectName,
      html:renderBookkeeping()});
  })()`, context));
  assert.equal(result.rejected, true);
  assert.match(result.error, /ledger account of this type/);
  assert.match(result.projectErrors[0], /Choose the project for this expense/);
  assert.equal(result.officeProject, true);
  assert.equal(result.incomeProject, true);
  assert.deepEqual(result.types, ['expense', 'expense', 'income', 'liability-in', 'liability-out', 'bill', 'vendor-payment']);
  assert.equal(result.vendorParty, 'Vendor');
  assert.equal(result.linked, true);
  assert.equal(result.originalName, true);
  assert.equal(result.rollback, true);
  assert.equal(result.cash, 11050);
  assert.deepEqual(result.liabilities, [{ id: 'loans', name: 'Loans and borrowings', balanceCents: 7000 }]);
  assert.equal(result.otherIncome, 4000);
  assert.match(result.html, /data-bookkeeping-form="bulk-expense"[\s\S]*data-bulk-expense-submit/);
  assert.match(result.html, /Expense: Vendor payment/);
  assert.match(result.html, /Income: Other income/);
  assert.match(result.html, /Liability received: Loans and borrowings/);
  assert.match(result.html, /Liability paid back: Loans and borrowings/);
  assert.ok(result.html.includes(`data-mobile-label="Project">${result.projectName}</td>`));
  assert.match(result.html, /Expense: Salary expense/);
});

test('old project dues can be billed and paid without a project, customer or invoice', () => {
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
    showToast=()=>{};
    state.ledgerVendors=[{id:'vendor',name:'Shankar Timbers',phone:'',email:'',address:'',updatedAt:'2025-01-01T00:00:00.000Z'}];
    const projects=state.projects.length;
    const form=(type,fields)=>({dataset:{bookkeepingForm:type},reportValidity:()=>true,
      values:{date:'2025-01-20',accountId:'cash',...fields}});
    saveVendorBill(form('bill',{vendorId:'vendor',oldDues:'on',amount:'50'}));
    const bill=state.bookkeeping.entries.at(-1);
    submitBookkeeping(form('vendor-payment',{billId:bill.id,amount:'20'}));
    const payment=state.bookkeeping.entries.at(-1);
    const data=bookkeepingData(state,{preset:'all',start:'',end:''},'2025-01-31');
    const report=bookkeepingVendorReportData(data,{preset:'all',start:'',end:''},'2025-01-31');
    invoice.payments=invoice.payments.filter((entry)=>['old','paid'].includes(entry.id));
    hasPermission=()=>true;
    businessReportPeriod=period;
    const reports={};
    for (const tab of ['profit-loss','balance-sheet']) { businessReportTab=tab; reports[tab]=renderReports(); }
    const periodData=bookkeepingData(state,period,period.end);
    return JSON.stringify({bill:[bill.type,bill.projectId,bill.projectName],payment:[payment.type,payment.projectId],
      projectsUnchanged:projects===state.projects.length,reports,billExpense:periodData.billExpenseCents,
      group:report.groups.find((group)=>group.vendor==='Shankar Timbers')});
  })()`, context));
  assert.deepEqual(result.bill, ['bill', 'old-project-dues', 'Old projects – pending dues']);
  assert.deepEqual(result.payment, ['vendor-payment', 'old-project-dues']);
  assert.equal(result.projectsUnchanged, true);
  assert.deepEqual(result.group, { vendor: 'Shankar Timbers', project: 'Old projects – pending dues', billed: 5000, paid: 2000, pending: 3000, periodPaid: 2000 });
  assert.equal(result.billExpense, 5000);
  assert.match(result.reports['profit-loss'], /Vendor bills \(project costs, by bill date\)<\/td><td>₹50\.00/);
  assert.match(result.reports['balance-sheet'], /Balanced ✔/);
  assert.match(result.reports['balance-sheet'], /Vendor bills due<\/td><td>₹60\.00/);
  assert.match(result.reports['balance-sheet'], /Old project dues recorded after opening[^<]*<\/td><td>-₹50\.00/);
});

test('WhatsApp payment inbox keeps load errors visible until an explicit retry', async () => {
  for (const synchronous of [false, true]) {
    const context = appContext();
    vm.runInContext(`
      state = makeSampleHistory(makeDefaultState());
      hasPermission = () => true;
      driveHistoryReady = true;
      currentView = 'bookkeeping';
      bookkeepingTab = 'inbox';
      let calls = 0, renders = 0, fail = true, inboxKey = 'first', html = '';
      window.quoteStudioPaymentInbox = {
        available: () => true, key: () => inboxKey,
        list: () => {
          calls += 1;
          if (fail && calls <= 5) {
            if (${synchronous}) throw new Error('');
            return Promise.reject(new Error('Inbox unavailable'));
          }
          return Promise.resolve({ messages: [], userId: 'user' });
        }
      };
      showView = () => { renders += 1; html = renderBookkeeping(); };
      html = renderBookkeeping();
    `, context);
    await new Promise(setImmediate);
    assert.equal(vm.runInContext('calls', context), 1);
    assert.equal(vm.runInContext('renders', context), 1);
    const error = synchronous ? 'The WhatsApp payment inbox could not be loaded.' : 'Inbox unavailable';
    assert.match(vm.runInContext('html', context), new RegExp(error.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(vm.runInContext('html', context), /data-action="payment-inbox-refresh"/);
    vm.runInContext('html = renderBookkeeping();', context);
    await new Promise(setImmediate);
    assert.equal(vm.runInContext('calls', context), 1);

    vm.runInContext('fail = false', context);
    await vm.runInContext("handleAction({dataset:{action:'payment-inbox-refresh'}})", context);
    assert.equal(vm.runInContext('calls', context), 2);
    assert.equal(vm.runInContext('paymentInboxRemote.loaded', context), true);
    assert.equal(vm.runInContext('paymentInboxRemote.error', context), '');
    assert.doesNotMatch(vm.runInContext('html', context), /Inbox unavailable|could not be loaded/);

    vm.runInContext("inboxKey = 'second'; html = renderBookkeeping();", context);
    await new Promise(setImmediate);
    assert.equal(vm.runInContext('calls', context), 3);
    assert.equal(vm.runInContext('paymentInboxRemote.key', context), 'second');
    vm.runInContext('fail = true', context);
    await vm.runInContext("handleAction({dataset:{action:'payment-inbox-refresh'}})", context);
    await new Promise(setImmediate);
    assert.equal(vm.runInContext('calls', context), 4);
    assert.equal(vm.runInContext('paymentInboxRemote.loaded', context), true);
    assert.match(vm.runInContext('html', context), new RegExp(error.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
});

test('WhatsApp payment posts are read into drafts, booked once with their message id and flagged as possible duplicates', async () => {
  const context = appContext();
  context.FormData = class {
    constructor(form) { this.values = form.values; }
    get(key) { return this.values[key]; }
  };
  vm.runInContext(`
    ${bookkeepingFixture}
    driveHistoryReady = true; saveState = () => true; showView = () => {};
    var toasts = []; showToast = (text, error) => toasts.push([text, Boolean(error)]);
    state.ledgerVendors = [{id:'vendor',name:'Shankar Timbers',phone:'',email:'',address:'',updatedAt:'2025-01-01T00:00:00.000Z'}];
    state.settings.expenseSubheads = [{id:'general',name:'General expenses',active:true,general:true,updatedAt:''}];
    state.settings.expenseCategories = state.settings.expenseCategories.map((entry) => entry.id === 'office-expense' ? {...entry, expenseSubheadId:'general'} : entry);
    const project = state.projects[0];
    state.bookkeeping = normalizeBookkeeping({...book, entries:[...book.entries,
      makeEntry('bill','bill2',{party:'Shankar Timbers',vendorId:'vendor',projectId:project.id,projectName:project.name,amountCents:3000000,date:'2025-01-05'})]});
    var book2 = state.bookkeeping;
    var data2 = bookkeepingData(state,{preset:'all',start:'',end:''},'2025-01-31');
    var read = (body) => parsePaymentPost(body, {date:'2025-01-20', book:book2, data:data2});
    var form = (id, values) => ({dataset:{messageId:id}, reportValidity:() => true, querySelectorAll:() => [], values});
    paymentInboxLocal.push({id:'m1',sourceId:'text:one',body:'x',from:'Ravi',at:'2025-01-20T10:00:00.000Z',status:'new',remote:false},
      {id:'m2',sourceId:'text:two',body:'x',from:'Owner',at:'2025-01-20T11:00:00.000Z',status:'new',remote:false});
  `, context);
  const drafts = JSON.parse(vm.runInContext(`JSON.stringify([
    read('PAID 25k Shankar Timbers HDFC Bank 1 UTR: 412345678 on 15/01'),
    read('EXP 2.5L Office expense printer ink Cash'),
    read('RECD 5 INV-PRIVATE UPI REF 98765 Bank 2'),
    read('MOVE 1,000 Bank 1 TO Cash'),
    read('paid carpenter advance today'),
    read('hello there')
  ].map((d) => ({kind:d.kind, amount:d.amountCents, date:d.date, ref:d.reference, account:d.accountId, to:d.toAccountId, bill:d.billId,
    vendor:d.vendorId, ledger:d.ledgerAccountId, invoice:d.invoiceId, mode:d.mode, note:d.description, problems:d.problems.length})))`, context));
  assert.deepEqual(drafts[0], {kind:'paid', amount:2500000, date:'2025-01-15', ref:'412345678', account:'bank1', to:'', bill:'bill2',
    vendor:'vendor', ledger:'', invoice:'', mode:'', note:'HDFC', problems:0});
  assert.deepEqual([drafts[1].amount, drafts[1].account, drafts[1].ledger, drafts[1].note, drafts[1].problems], [25000000, 'cash', 'office-expense', 'printer ink', 0]);
  assert.deepEqual([drafts[2].kind, drafts[2].invoice, drafts[2].mode, drafts[2].ref, drafts[2].account, drafts[2].problems], ['recd', 'invoice', 'UPI', '98765', 'bank2', 0]);
  assert.deepEqual([drafts[3].amount, drafts[3].account, drafts[3].to, drafts[3].problems], [100000, 'bank1', 'cash', 0]);
  assert.equal(drafts[4].kind, 'paid');
  assert.ok(drafts[4].problems > 0);
  assert.equal(drafts[5].kind, '');

  await vm.runInContext(`approvePaymentPost(form('m1', {kind:'paid', date:'2025-01-15', amount:'25000', accountId:'bank1', billId:'bill2', reference:'412345678', description:''}))`, context);
  await vm.runInContext(`approvePaymentPost(form('m1', {kind:'paid', date:'2025-01-15', amount:'25000', accountId:'bank1', billId:'bill2', reference:'412345678', description:''}))`, context);
  await vm.runInContext(`approvePaymentPost(form('m2', {kind:'recd', date:'2025-01-20', amount:'5', accountId:'bank2', invoiceId:'invoice', mode:'UPI', reference:'', description:''}))`, context);
  const result = JSON.parse(vm.runInContext(`(() => {
    const paid = state.bookkeeping.entries.find((entry) => entry.sourceId === 'text:one');
    const count = state.bookkeeping.entries.filter((entry) => entry.sourceId === 'text:one').length;
    const receipt = invoice.payments.at(-1);
    // Correcting the receipt account keeps the message booked.
    state.bookkeeping = bookWithInvoicePaymentAccount(invoice, receipt, 'cash');
    const corrected = bookkeepingSourceEntry(normalizeBookkeeping(state.bookkeeping), 'text:two');
    const warnings = paymentPostWarnings(parsePaymentPost('PAID 25000 Shankar Timbers Bank 1 UTR 412345678', {date:'2025-01-16', book:normalizeBookkeeping(state.bookkeeping),
      data:bookkeepingData(state,{preset:'all',start:'',end:''},'2025-01-31')}), normalizeBookkeeping(state.bookkeeping));
    bookkeepingTab = 'inbox';
    return JSON.stringify({paid:[paid.type, paid.billId, paid.amountCents, paid.description, paid.vendorId], count, toasts,
      receipt:[receipt.amount, receipt.mode, receipt.note], corrected:[corrected.type, corrected.accountId], warnings, html:renderBookkeeping()});
  })()`, context));
  assert.deepEqual(result.paid, ['vendor-payment', 'bill2', 2500000, 'Ref 412345678', 'vendor']);
  assert.equal(result.count, 1);
  assert.deepEqual(result.toasts.map(([, error]) => error), [false, true, false]);
  assert.match(result.toasts[1][0], /already booked/);
  assert.deepEqual(result.receipt, [5, 'UPI', 'via WhatsApp']);
  assert.deepEqual(result.corrected, ['allocation', 'cash']);
  assert.equal(result.warnings.length, 2);
  assert.match(result.warnings[0], /Reference 412345678 is already in the books/);
  assert.match(result.html, /data-book-tab="inbox"/);
  assert.match(result.html, /Booked/);

  const pasted = JSON.parse(vm.runInContext(`JSON.stringify([
    parsePastedPaymentPosts('[20/01/25, 10:15:03\\u202fAM] Ravi: PAID 100 Shankar\\nTimbers Cash\\n20/01/2025, 11:00 am - Owner: thanks\\n21/01/25, 9:00 pm - Owner: EXP 50 Cash'),
    parsePastedPaymentPosts('PAID 1 A\\nMOVE 2 Bank 1 TO Cash')
  ])`, context));
  assert.deepEqual(pasted[0].map(({from, date, body}) => [from, date, body]), [['Ravi', '2025-01-20', 'PAID 100 Shankar Timbers Cash'], ['Owner', '2025-01-21', 'EXP 50 Cash']]);
  assert.deepEqual(pasted[1].map(({body}) => body), ['PAID 1 A', 'MOVE 2 Bank 1 TO Cash']);

  const plain = JSON.parse(vm.runInContext(`(() => {
    state.projects.push({...state.projects[0], id:'shankar', name:'Shankar Residence', sourceInvoiceId:'invoice'});
    const book3 = normalizeBookkeeping({...book2, accounts:[...book2.accounts, {id:'hdfc', name:'HDFC Current', openingCents:0}]});
    const readPlain = (body) => parsePaymentPost(body, {date:'2025-01-20', book:book3, data:data2});
    return JSON.stringify([
      readPlain('5000 received for shekar project to hdfc bank'),
      readPlain('Paid 25,000 to Shankar Timbers from HDFC yesterday'),
      readPlain('paid 3500 for printer ink cash'),
      readPlain('withdrew 10000 from hdfc'),
      readPlain('Bank 1 got ₹1,200 from Private Customer'),
      readPlain('received by neft transfer 5000 Private Customer hdfc utr 12345678')
    ].map((d) => ({kind:d.kind, amount:d.amountCents, date:d.date, account:d.accountId, to:d.toAccountId, bill:d.billId, invoice:d.invoiceId,
      project:d.projectId, mode:d.mode, ref:d.reference, notes:d.notes, problems:d.problems})).concat([['ok sir will do', '5000 received', '[image]'].map(paymentPostIsChatter)]));
  })()`, context));
  assert.deepEqual(plain[0], {kind:'recd', amount:500000, date:'2025-01-20', account:'hdfc', to:'', bill:'', invoice:'invoice', project:'shankar',
    mode:'Bank Transfer', ref:'', notes:['Read “shekar” as Shankar Residence. Check before approving.'], problems:[]});
  assert.deepEqual([plain[1].kind, plain[1].amount, plain[1].date, plain[1].account, plain[1].bill, plain[1].problems], ['paid', 2500000, '2025-01-19', 'hdfc', 'bill2', []]);
  assert.deepEqual([plain[2].kind, plain[2].account, plain[2].notes.length], ['exp', 'cash', 1]);
  assert.deepEqual([plain[3].kind, plain[3].account, plain[3].to, plain[3].problems], ['move', 'hdfc', 'cash', []]);
  assert.deepEqual([plain[4].kind, plain[4].amount, plain[4].account, plain[4].invoice, plain[4].problems], ['recd', 120000, 'bank1', 'invoice', []]);
  assert.deepEqual([plain[5].kind, plain[5].amount, plain[5].ref, plain[5].mode, plain[5].account, plain[5].invoice], ['recd', 500000, '12345678', 'Bank Transfer', 'hdfc', 'invoice']);
  assert.deepEqual(plain[6], [true, false, true]);
});

test('dashboard shows a negative bank balance warning inside the info icon', () => {
  const context = appContext();
  const html = vm.runInContext(`(() => {
    state.bookkeeping = state.bookkeeping || {};
    bookkeepingData = () => ({book:{currency:'INR',accounts:[{id:'a',name:'Bank A'}]},balances:new Map([['a',-100]]),unallocated:[],missingPaymentDates:0});
    return renderDashboardBalances();
  })()`, context);
  assert.match(html, /<details class="dashboard-help"[^]*<p class="dashboard-help-warning">A recorded account balance is negative\./);
  assert.doesNotMatch(html, /report-notice[^>]*>A recorded account balance is negative/);
});

test('dashboard reports total, remaining work and unpaid accepted orders without double counting', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    hasPermission=()=>true;
    const balances=renderDashboardBalances();
    state.invoices[0].snapshot.companyDetails.currency='USD';
    state.invoices[0].snapshot.items[0].rate=50;
    state.invoices[0].snapshot.items[0].rates[state.invoices[0].snapshot.presentationPackageId]=50;
    state.invoices[0].payments=[{amount:20}];
    const project=(id,milestoneId,workPercent,budget)=>({id,name:id,status:'active',budget,payments:[],
      progress:{deletedIds:[],history:milestoneId?[{id:'update-'+id,date:'2025-01-02',at:'',milestoneId,milestoneLabel:milestoneId,workPercent,note:''}]:[]}});
    state.projects=[project('bidding','',0,100),{...project('accepted','P1',10,200),payments:[{amount:50}]},
      {...project('complete','P4',100,300),payments:[{amount:80}]},
      {...project('overpaid','P2',40,100),payments:[{amount:150}]},
      {...project('linked','P2',40,999),sourceInvoiceId:'invoice'}];
    const visible=renderDashboardOrderBook();
    hasPermission=(permission)=>permission!=='view.invoices';
    const restricted=renderDashboardOrderBook();
    hasPermission=()=>true;
    state.projects.push({...project('duplicate','P2',40,999),sourceInvoiceId:'invoice'});
    const duplicated=renderDashboardOrderBook();
    state.projects=state.projects.filter((entry)=>!entry.sourceInvoiceId);
    state.projects[1].payments=[{amount:200}];
    state.projects[2].payments=[{amount:300}];
    const settled=renderDashboardOrderBook();
    return JSON.stringify({visible,restricted,duplicated,settled,balances});
  })()`, context));
  assert.match(result.visible, /3 accepted orders \/ INR[\s\S]*<dt>Current Projects Order Book<\/dt><dd>₹600\.00<\/dd>[\s\S]*<dt>Amount Required To Complete Remaining Work<\/dt><dd>₹240\.00<\/dd>[\s\S]*<dt>Current Project Payment Receivables<\/dt><dd>₹370\.00<\/dd>/);
  assert.match(result.visible, /1 accepted order \/ USD[\s\S]*<dt>Current Projects Order Book<\/dt><dd>\$50\.00<\/dd>[\s\S]*<dt>Amount Required To Complete Remaining Work<\/dt><dd>\$30\.00<\/dd>[\s\S]*<dt>Current Project Payment Receivables<\/dt><dd>\$30\.00<\/dd>/);
  assert.match(result.visible, /company-health-negative[\s\S]*order-book-net is-positive"><dt><span class="order-book-surplus">Surplus<\/span> \/ <span class="order-book-deficit">Deficit<\/span><\/dt><dd>₹130\.00<\/dd>[\s\S]*order-book-net is-negative"><dt><span class="order-book-surplus">Surplus<\/span> \/ <span class="order-book-deficit">Deficit<\/span><\/dt><dd>\$0\.00<\/dd>/);
  assert.doesNotMatch(result.visible, /999\.00/);
  assert.match(result.restricted, /1 projects excluded/);
  assert.doesNotMatch(result.restricted, /\$30\.00|\$50\.00/);
  assert.match(result.duplicated, /2 projects excluded/);
  assert.doesNotMatch(result.duplicated, /\$30\.00|\$50\.00/);
  assert.match(result.settled, /<dt>Current Projects Order Book<\/dt><dd>₹600\.00<\/dd>[\s\S]*<dt>Amount Required To Complete Remaining Work<\/dt><dd>₹240\.00<\/dd>[\s\S]*<dt>Current Project Payment Receivables<\/dt><dd>₹0\.00<\/dd>/);
  assert.match(result.balances, /Bank 1/);
  assert.match(result.balances, /Cash/);
  assert.match(result.balances, /unallocated invoice payments/);
});

test('dashboard remaining work rounds completed project work to currency precision', () => {
  const context = appContext();
  const html = vm.runInContext(`(() => {
    state = makeDefaultState();
    hasPermission = () => true;
    state.projects = [{id:'fraction', budget:100.01, payments:[], progress:{history:[
      {id:'progress', milestoneId:'P1', milestoneLabel:'P1', workPercent:33.33}
    ]}}];
    return renderDashboardOrderBook();
  })()`, context);
  assert.match(html, /<dt>Amount Required To Complete Remaining Work<\/dt><dd>₹66\.68<\/dd>/);
  assert.match(html, /<dt>Current Project Payment Receivables<\/dt><dd>₹100\.01<\/dd>/);
  assert.match(html, /company-health-positive[\s\S]*<dt><span class="order-book-surplus">Surplus<\/span> \/ <span class="order-book-deficit">Deficit<\/span><\/dt><dd>₹33\.33<\/dd>/);
});

test('dashboard financial explanations are in closed help disclosures while exclusions remain visible', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    hasPermission=()=>true;
    state.projects=[];
    return JSON.stringify({orders:renderDashboardOrderBook(),balances:renderDashboardBalances()});
  })()`, context));
  assert.match(result.orders, /<details class="dashboard-help" data-dashboard-help><summary aria-label="About the health of company">/);
  assert.match(result.orders, /<div class="dashboard-help-content">[\s\S]*No available accepted order balances\.[\s\S]*Invoice-linked contracts are counted once[\s\S]*<\/details>/);
  assert.match(result.orders, /aria-label="No available accepted order balances">—/);
  assert.match(result.balances, /<div class="dashboard-help-content">[\s\S]*Recorded balances, not live bank balances/);
  assert.match(result.balances, /<\/details>[\s\S]*role="status">Balances may be incomplete/);
});

test('ledger account settings support adding, renaming and disabling Income, Expense and Liability accounts with rollback', () => {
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
    saveExpenseCategory(form({name:'Office rent',type:'expense',active:'on'}));
    saveExpenseCategory(form({name:'Consultation fees',type:'income',active:'on'}));
    saveExpenseCategory(form({name:'Bank loan',type:'liability',active:'on'}));
    const category=state.settings.expenseCategories.find((entry)=>entry.name==='Office rent');
    saveExpenseCategory(form({id:category.id,name:'Rent and utilities',type:'expense'}));
    const disabled=state.settings.expenseCategories.find((entry)=>entry.id===category.id);
    const before=JSON.stringify(state.settings);
    saveExpenseCategory(form({name:'salary expense',type:'expense',active:'on'}));
    const duplicate=message;
    saveExpenseCategory(form({id:category.id,name:'Changed type',type:'income',active:'on'}));
    const immutable=message;
    saveExpenseCategory(form({name:'Owner equity',type:'equity',active:'on'}));
    const otherType=message;
    saveState=()=>false;
    saveExpenseCategory(form({id:category.id,name:'Unsaved',type:'expense',active:'on'}));
    const rollback=before===JSON.stringify(state.settings);
    hasPermission=()=>false;
    saveExpenseCategory(form({name:'Denied',type:'expense',active:'on'}));
    const denied=message;
    const backup=JSON.parse(JSON.stringify(state));
    delete backup.settings.expenseCategories;
    const earlier=JSON.parse(JSON.stringify(state));
    earlier.settings.expenseCategories=[['vendor-expense','Vendor payment','vendor-expense',true],['rent','Rent','office-expense',false],['payroll','Payroll','salary',true]]
      .map(([id,name,type,active])=>({id,name,type,active,updatedAt:''}));
    return JSON.stringify({disabled,duplicate,immutable,otherType,rollback,denied,
      types:state.settings.expenseCategories.map((entry)=>entry.type).sort(),
      defaults:hydrateState(backup).settings.expenseCategories.map((entry)=>[entry.id,entry.type]),
      earlier:hydrateState(earlier).settings.expenseCategories.map((entry)=>[entry.id,entry.type,entry.active]),
      html:renderExpenseCategorySettings()});
  })()`, context));
  assert.equal(result.disabled.name, 'Rent and utilities');
  assert.equal(result.disabled.active, false);
  assert.match(result.duplicate, /unique/);
  assert.match(result.immutable, /type cannot be changed/);
  assert.match(result.otherType, /Income, Expense, Liability or Asset/);
  assert.equal(result.rollback, true);
  assert.match(result.denied, /Only an Admin/);
  assert.deepEqual(result.types, ['expense', 'expense', 'expense', 'expense', 'expense', 'expense', 'income', 'income', 'income', 'liability', 'liability']);
  assert.deepEqual(result.defaults, [['general-expense', 'expense'], ['vendor-expense', 'expense'], ['office-expense', 'expense'], ['salary', 'expense'],
    ['other-income', 'income'], ['loans', 'liability'], ['bank-cash-adjustment-income', 'income'], ['bank-cash-adjustment-expense', 'expense']]);
  assert.deepEqual(result.earlier, [['vendor-expense', 'expense', true], ['rent', 'expense', false], ['payroll', 'expense', true],
    ['other-income', 'income', true], ['loans', 'liability', true], ['bank-cash-adjustment-income', 'income', true],
    ['general-expense', 'expense', true], ['office-expense', 'expense', true], ['salary', 'expense', true], ['bank-cash-adjustment-expense', 'expense', true]]);
  assert.match(result.html, /Rent and utilities<\/strong><\/td>[\s\S]*?status-unpaid">Disabled</);
  assert.match(result.html, /Consultation fees<\/strong><\/td><td data-mobile-label="Type">Income[\s\S]*Bank loan<\/strong><\/td><td data-mobile-label="Type">Liability/);
  assert.doesNotMatch(result.html, /Vendor payment - project required|<option value="equity"/);
  assert.match(result.html, /<option value="asset">Asset<\/option>[\s\S]*name="lifeYears"/);
});

test('ledger accounts drive the entry form and reports keep the account name saved with each entry', () => {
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
      {id:'rent',name:'Office rent',type:'expense',active:true,updatedAt:'2025-01-01T00:00:00.000Z'},
      {id:'fees',name:'Consultation fees',type:'income',active:true,updatedAt:'2025-01-01T00:00:00.000Z'}
    ]);
    const html=bookkeepingLedgerEntryForm(state.bookkeeping);
    const form=(entryKind,ledgerAccountId)=>({dataset:{bookkeepingForm:'entry'},reportValidity:()=>true,
      values:{entryKind,ledgerAccountId,date:'2025-01-20',amount:'12.50',accountId:'cash',projectId:state.projects[0].id}});
    submitBookkeeping(form('expense','rent'));
    const saved=state.bookkeeping.entries.at(-1);
    submitBookkeeping(form('income','fees'));
    const snapshot=JSON.stringify(state.bookkeeping);
    submitBookkeeping(form('liability-in','loans'));
    const disabledRejected=snapshot===JSON.stringify(state.bookkeeping);
    state.settings.expenseCategories.find((entry)=>entry.id==='rent').name='Renamed rent';
    businessReportPeriod=period;
    const reports={};
    for (const tab of ['spending','income','profit-loss']) { businessReportTab=tab; reports[tab]=renderReports(); }
    const merged=mergeBookkeeping(state.bookkeeping,JSON.parse(JSON.stringify(state.bookkeeping)));
    return JSON.stringify({html,saved,disabledRejected,message,reports,
      persisted:merged.entries.find((entry)=>entry.id===saved.id).ledgerAccountName});
  })()`, context));
  assert.match(result.html, /value="rent">Office rent/);
  assert.match(result.html, /data-entry-fields="income" hidden[\s\S]*value="fees">Consultation fees/);
  assert.doesNotMatch(result.html, /<option value="(?:vendor-expense|liability-in|liability-out)"|data-entry-fields="liability"/);
  assert.equal(result.saved.type, 'expense');
  assert.equal(result.saved.ledgerAccountId, 'rent');
  assert.equal(result.saved.ledgerAccountName, 'Office rent');
  assert.equal(result.disabledRejected, true);
  assert.match(result.message, /available ledger account/);
  assert.match(result.reports.spending, /Office rent<\/td><td>₹12\.50/);
  assert.doesNotMatch(result.reports.spending, /Renamed rent<\/td>/);
  assert.match(result.reports.income, /Consultation fees/);
  assert.match(result.reports.income, /Other income in period: ₹12\.50/);
  assert.match(result.reports['profit-loss'], /Other income<\/td><td>₹12\.50/);
  assert.match(result.reports['profit-loss'], /Total expenses<\/strong><\/td><td><strong>₹72\.50/);
  assert.equal(result.persisted, 'Office rent');
});

test('ledger account sync preserves independent additions and disabled accounts against stale and earlier-format copies', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const first=makeDefaultState(),second=makeDefaultState();
    first.settings.expenseCategories=first.settings.expenseCategories.map((entry)=>entry.id==='vendor-expense'
      ? {...entry,active:false,updatedAt:'2025-01-02T00:00:00.000Z'} : entry);
    first.settings.expenseCategories.push({id:'rent',name:'Rent',type:'expense',active:true,updatedAt:'2025-01-02T00:00:00.000Z'});
    second.settings.expenseCategories.push({id:'fees',name:'Fees',type:'income',active:true,updatedAt:'2025-01-03T00:00:00.000Z'});
    second.settings.updatedAt='2025-01-04T00:00:00.000Z';
    const merged=mergeDriveData(first,second);
    const stale=makeDefaultState(); delete stale.settings.expenseCategories;
    const earlier=makeDefaultState();
    earlier.settings.expenseCategories=[['vendor-expense','Vendor payment'],['office-expense','Office expense'],['salary','Salary expense']]
      .map(([id,name])=>({id,name,type:id,active:true,updatedAt:''}));
    const again=mergeDriveData(mergeDriveData(merged,stale),earlier);
    let conflict='';
    const changed=JSON.parse(JSON.stringify(first.settings.expenseCategories));
    changed.find((entry)=>entry.id==='vendor-expense').active=true;
    try{mergeExpenseCategories(first.settings.expenseCategories,changed);}catch(error){conflict=error.message;}
    return JSON.stringify({categories:again.settings.expenseCategories,conflict});
  })()`, context));
  assert.deepEqual(result.categories.map((entry) => [entry.id, entry.type]).sort(), [['bank-cash-adjustment-expense', 'expense'],
    ['bank-cash-adjustment-income', 'income'], ['fees', 'income'], ['general-expense', 'expense'], ['loans', 'liability'],
    ['office-expense', 'expense'], ['other-income', 'income'], ['rent', 'expense'], ['salary', 'expense'], ['vendor-expense', 'expense']]);
  assert.equal(result.categories.find((entry) => entry.id === 'vendor-expense').active, false);
  assert.match(result.conflict, /conflicting changes/);
});

function ledgerDeletionContext(type) {
  const context = appContext();
  context.FormData = class {
    constructor(form) { this.values = form.values; }
    get(key) { return this.values[key] ?? null; }
  };
  context.testType = type;
  vm.runInContext(`(() => {
    ${bookkeepingFixture}
    state.settings.expenseCategories.push({id:'custom',name:'Custom ledger',type:testType,active:true,updatedAt:'',
      ...(testType==='asset'?{lifeYears:3}:{})});
    if (testType==='asset') state.settings.expenseCategories.push({id:'replacement-asset',name:'Other assets',type:'asset',active:true,updatedAt:'',lifeYears:0});
    const linked = {ledgerAccountId:'custom',ledgerAccountName:'Custom ledger',accountId:'bank1',amountCents:1000};
    if (testType==='expense') {
      state.bookkeeping.entries.push(makeEntry('expense','custom-entry',{...linked,projectId:'project',projectName:'Project'}));
      state.bookkeeping.entries.push(makeEntry('office-expense','legacy-entry',{accountId:'bank1',amountCents:100,
        expenseCategoryId:'custom',expenseCategoryName:'Custom ledger'}));
    }
    if (testType==='income') state.bookkeeping.entries.push(makeEntry('income','custom-entry',linked));
    if (testType==='liability') state.bookkeeping.entries.push(makeEntry('liability-in','custom-entry',linked));
    if (testType==='asset') {
      state.bookkeeping.entries.push(makeEntry('asset-buy','custom-entry',{...linked,lifeMonths:36}));
      state.bookkeeping.entries.push(makeEntry('asset-sell','asset-sale',{...linked,assetId:'custom-entry',date:'2025-01-20',amountCents:500}));
    }
    state=hydrateState(state); driveHistoryReady=true; driveAccountEmail='admin@example.test';
    const original=hydrateState(JSON.parse(JSON.stringify(state)));
    let remoteData=hydrateState(JSON.parse(JSON.stringify(state))),uploads=0,lastMessage='',confirmation='';
    const form={values:{id:'custom',replacementId:({expense:'general-expense',income:'other-income',liability:'loans',asset:'replacement-asset'})[testType]},
      reportValidity:()=>true};
    window.confirm=(message)=>{confirmation=message;return true;};
    saveState=()=>true;showView=()=>{};showToast=(message)=>{lastMessage=message;};setDriveStatus=()=>{};
    getDriveAccessToken=async()=> 'synthetic';
    findOrCreateDriveFolder=async()=>({id:'folder'});findDriveFile=async()=>({id:'backup'});
    loadDriveBackup=async()=>hydrateState(JSON.parse(JSON.stringify(remoteData)));
    uploadDriveFile=async(_token,_folder,_name,contents)=>{uploads++;remoteData=JSON.parse(contents);};
    globalThis.deleteTest={form,original,get remote(){return remoteData;},set remote(value){remoteData=value;},
      get uploads(){return uploads;},get message(){return lastMessage;},get confirmation(){return confirmation;}};
  })()`,context);
  return context;
}

test('deleting user ledgers moves expense, income, liability and asset history without changing financial values', async () => {
  for (const type of ['expense','income','liability','asset']) {
    const context = ledgerDeletionContext(type);
    assert.equal(await vm.runInContext('deleteExpenseCategory(deleteTest.form)',context),true,vm.runInContext('deleteTest.message',context));
    const result = JSON.parse(vm.runInContext(`JSON.stringify((() => {
      const old=deleteTest.original, replacement=deleteTest.form.values.replacementId;
      const source=old.bookkeeping.entries.filter((entry)=>entry.ledgerAccountId==='custom'||entry.expenseCategoryId==='custom');
      const moved=state.bookkeeping.entries.filter((entry)=>source.some((item)=>item.id===entry.id));
      const strip=(entry)=>{const copy={...entry};delete copy.ledgerAccountId;delete copy.ledgerAccountName;
        delete copy.expenseCategoryId;delete copy.expenseCategoryName;return copy;};
      const before=bookkeepingData(old,{preset:'all',start:'',end:''},'2025-01-31');
      const after=bookkeepingData(state,{preset:'all',start:'',end:''},'2025-01-31');
      let stale='';try{mergeDriveData(old,state);}catch(error){stale=error.message;}
      return {source,moved,replacement,unchanged:sameJsonData(source.map(strip).sort((a,b)=>a.id.localeCompare(b.id)),
        moved.map(strip).sort((a,b)=>a.id.localeCompare(b.id))),
        balances:[...before.balances],afterBalances:[...after.balances],
        totals:[before.directExpenseCents,before.otherIncomeCents,before.depreciationCents,before.assetGainCents,before.assetLossCents],
        afterTotals:[after.directExpenseCents,after.otherIncomeCents,after.depreciationCents,after.assetGainCents,after.assetLossCents],
        deleted:state.settings.deletedLedgerAccountIds,accounts:state.settings.expenseCategories.map((entry)=>entry.id),
        reset:state.bookkeepingResetId,stale,uploads:deleteTest.uploads,message:deleteTest.message,confirmation:deleteTest.confirmation};
    })())`,context));
    assert.equal(result.unchanged,true,type);
    assert.ok(result.moved.every((entry)=>(entry.ledgerAccountId || entry.expenseCategoryId)===result.replacement),type);
    assert.deepEqual(result.afterBalances,result.balances,type);
    assert.deepEqual(result.afterTotals,result.totals,type);
    assert.deepEqual(result.deleted,['custom']);
    assert.ok(!result.accounts.includes('custom'));
    assert.match(result.reset,/^book-reset-/);
    assert.match(result.stale,/Bookkeeping was reset/);
    assert.match(result.confirmation,/Past report classifications may change/);
    assert.equal(result.uploads,1);
    assert.match(result.message,/deleted and history moved/);
  }
});

test('ledger deletion protects system accounts, rejects wrong replacements and stale data, and keeps deletion history on merge', async () => {
  const context = ledgerDeletionContext('expense');
  const html = vm.runInContext(`ledgerDeletionForm(state.settings.expenseCategories.find((entry)=>entry.id==='custom'),state.settings.expenseCategories)`,context);
  assert.match(html,/value="general-expense" selected/);
  assert.match(html,/2 historical entries will move/);
  assert.match(vm.runInContext(`ledgerDeletionForm(state.settings.expenseCategories.find((entry)=>entry.id==='general-expense'),state.settings.expenseCategories)`,context),/cannot be deleted/);
  for (const id of ['general-expense','vendor-expense','office-expense','salary','other-income','loans','bank-cash-adjustment-income','bank-cash-adjustment-expense']) {
    context.accountId=id;
    await vm.runInContext("deleteTest.form.values.id=accountId;deleteExpenseCategory(deleteTest.form)",context);
    assert.match(vm.runInContext('deleteTest.message',context),/cannot be deleted/);
  }
  await vm.runInContext("deleteTest.form.values.id='custom';deleteTest.form.values.replacementId='other-income';deleteExpenseCategory(deleteTest.form)",context);
  assert.match(vm.runInContext('deleteTest.message',context),/same type/);
  vm.runInContext("deleteTest.form.values.replacementId='general-expense';deleteTest.remote.settings.expenseCategories.find((item)=>item.id==='custom').name='Changed elsewhere'",context);
  assert.equal(await vm.runInContext('deleteExpenseCategory(deleteTest.form)',context),false);
  assert.equal(vm.runInContext('deleteTest.uploads',context),0);
  assert.match(vm.runInContext('deleteTest.message',context),/changed elsewhere|conflicting changes/);
  const fresh = ledgerDeletionContext('expense');
  assert.equal(await vm.runInContext('deleteExpenseCategory(deleteTest.form)',fresh),true);
  assert.equal(vm.runInContext(`(() => {
    const stale=makeDefaultState();
    stale.settings.expenseCategories.push({id:'custom',name:'Custom ledger',type:'expense',active:true,updatedAt:''});
    return mergeDriveData(stale,state).settings.expenseCategories.some((item)=>item.id==='custom');
  })()`,fresh),false);
});

test('ledger deletion allows unused custom accounts but refuses non-Admins and unconfirmed saves', async () => {
  const context = ledgerDeletionContext('income');
  vm.runInContext(`state.bookkeeping.entries=state.bookkeeping.entries.filter((entry)=>entry.ledgerAccountId!=='custom');
    deleteTest.remote=hydrateState(JSON.parse(JSON.stringify(state)));
    deleteTest.form.values.replacementId='';window.confirm=()=>false`,context);
  await vm.runInContext('deleteExpenseCategory(deleteTest.form)',context);
  assert.equal(vm.runInContext('deleteTest.uploads',context),0);
  vm.runInContext("window.confirm=()=>true;roleForSettings=()=> 'designer'",context);
  await vm.runInContext('deleteExpenseCategory(deleteTest.form)',context);
  assert.match(vm.runInContext('deleteTest.message',context),/Only an Admin/);
  vm.runInContext("roleForSettings=()=> 'admin'",context);
  assert.equal(await vm.runInContext('deleteExpenseCategory(deleteTest.form)',context),true);
  assert.equal(vm.runInContext("state.settings.expenseCategories.some((entry)=>entry.id==='custom')",context),false);
});

test('expense header settings validate assignments, disabled records and failed saves', () => {
  const context = appContext();
  context.FormData = class {
    constructor(form) { this.values = form.values; }
    get(key) { return this.values[key]; }
  };
  const result = JSON.parse(vm.runInContext(`(() => {
    state=makeDefaultState(); saveState=()=>true; showView=()=>{};
    let message=''; showToast=(value)=>{message=value;};
    const form=(values)=>({values,reportValidity:()=>true});
    saveExpenseSubhead(form({name:'Administration',active:'on'}));
    const head=state.settings.expenseSubheads[0];
    saveExpenseSubhead(form({name:'administration',active:'on'})); const duplicate=message;
    saveExpenseCategory(form({name:'Rent',type:'expense',expenseSubheadId:head.id,active:'on'}));
    const account=state.settings.expenseCategories.find((item)=>item.name==='Rent');
    saveExpenseCategory(form({name:'Invalid',type:'income',expenseSubheadId:head.id,active:'on'})); const invalid=message;
    saveExpenseSubhead(form({id:head.id,name:'Admin costs'}));
    saveExpenseCategory(form({id:account.id,name:'Rent',type:'expense',expenseSubheadId:head.id,active:'on'}));
    const retained=state.settings.expenseCategories.find((item)=>item.id===account.id).expenseSubheadId;
    saveExpenseCategory(form({name:'Another',type:'expense',expenseSubheadId:head.id,active:'on'})); const disabled=message;
    const before=JSON.stringify(state.settings); saveState=()=>false;
    saveExpenseSubhead(form({id:head.id,name:'Not saved',active:'on'})); const rollback=before===JSON.stringify(state.settings);
    hasPermission=()=>false; saveExpenseSubhead(form({name:'Denied',active:'on'}));
    const old=makeDefaultState(); delete old.settings.expenseSubheads;
    return JSON.stringify({duplicate,invalid,disabled,retained,headId:head.id,rollback,denied:message,
      html:renderExpenseCategorySettings(),old:hydrateState(old).settings.expenseSubheads});
  })()`, context));
  assert.match(result.duplicate, /unique/);
  assert.match(result.invalid, /available expense header/);
  assert.match(result.disabled, /available expense header/);
  assert.equal(result.retained, result.headId);
  assert.equal(result.rollback, true);
  assert.match(result.denied, /Only an Admin/);
  assert.match(result.html, /Admin costs/);
  assert.deepEqual(result.old, []);
});

test('project expense checkbox controls project selection for new and existing headers', () => {
  const context = appContext();
  context.FormData = class {
    constructor(form) { this.values = form.values; }
    get(key) { return this.values[key] ?? null; }
  };
  const result = JSON.parse(vm.runInContext(`(() => {
    state=makeDefaultState(); saveState=()=>true; showView=()=>{}; showToast=()=>{};
    state.settings.expenseSubheads=[
      {id:'legacy-project',name:'Existing project work',active:true,updatedAt:''},
      {id:'legacy-general',name:'Existing office',active:true,general:true,updatedAt:''}
    ];
    const form=(values)=>({values,reportValidity:()=>true});
    const legacy = state.settings.expenseSubheads.map((head) => expenseSubheadForm(head));
    const newForm = expenseSubheadForm();
    saveExpenseSubhead(form({name:'New project',active:'on',projectExpense:'on'}));
    saveExpenseSubhead(form({name:'New office',active:'on'}));
    const heads=normalizeExpenseSubheads(state.settings.expenseSubheads);
    state.settings.expenseCategories=[
      {id:'project',name:'Project work',type:'expense',active:true,updatedAt:'',expenseSubheadId:'legacy-project'},
      {id:'office',name:'Office',type:'expense',active:true,updatedAt:'',expenseSubheadId:'legacy-general'},
      {id:'unassigned',name:'Unassigned',type:'expense',active:true,updatedAt:''},
      {id:'income',name:'Other income',type:'income',active:true,updatedAt:''}
    ];
    const probe=(kind,id,inbox=false)=>{
      const select={value:'stale-project',disabled:false,required:false,options:[{textContent:''}]};
      const field={hidden:false,querySelector:()=>select};
      syncEntryProject({values:{...(inbox ? {kind:'exp'} : {entryKind:kind}),ledgerAccountId:id},querySelector:()=>field});
      return {disabled:select.disabled,required:select.required,value:select.value};
    };
    return JSON.stringify({legacy,newForm,heads,project:probe('expense','project'),office:probe('expense','office'),
      unassigned:probe('expense','unassigned'),income:probe('income','income'),inboxProject:probe('expense','project',true),
      inboxOffice:probe('expense','office',true),guide:renderExpenseGuide()});
  })()`,context));
  assert.match(result.legacy[0],/name="projectExpense" checked/);
  assert.match(result.legacy[1],/name="projectExpense" >/);
  assert.match(result.newForm,/name="projectExpense" >/);
  assert.equal(result.heads.find((head) => head.name === 'New project').general,undefined);
  assert.equal(result.heads.find((head) => head.name === 'New office').general,true);
  assert.deepEqual(result.project,{disabled:false,required:true,value:'stale-project'});
  assert.deepEqual(result.inboxProject,result.project);
  for (const kind of ['office','unassigned','income','inboxOffice']) {
    assert.deepEqual(result[kind],{disabled:true,required:false,value:''});
  }
  assert.match(result.guide,/Unassigned header · No project/);
});

test('WhatsApp expense review warns when a mentioned project cannot be linked', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    state.projects = [{...state.projects[0],name:'Orchid Residence'}];
    state.settings.expenseSubheads = [{id:'office',name:'Office',active:true,general:true,updatedAt:''}];
    state.settings.expenseCategories = state.settings.expenseCategories.map((entry) =>
      entry.id === 'office-expense' ? {...entry,expenseSubheadId:'office'} : entry);
    const data = bookkeepingData(state,period,'2025-01-31');
    const draft = parsePaymentPost('EXP 20 Office expense Orchid Residence Cash', {date:'2025-01-20',book:state.bookkeeping,data});
    const ledger = state.settings.expenseCategories.find((entry) => entry.id === draft.ledgerAccountId);
    return JSON.stringify({problems:draft.problems,project:draft.projectId,field:entryProjectField('expense',ledger,'field-group',draft.projectId)});
  })()`,context));
  assert.ok(result.project);
  assert.match(result.problems.join(' '),/mentioned project will not be linked/);
  assert.match(result.field,/name="projectId" disabled/);
});

test('an existing Expense account can be assigned to a header from the ledger list', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state=makeDefaultState(); hasPermission=()=>true; saveState=()=>true; showView=()=>{};
    let message=''; showToast=(value)=>{message=value;};
    state.settings.expenseSubheads=[{id:'admin',name:'Administration',active:true,updatedAt:''},{id:'old',name:'Old head',active:false,updatedAt:''}];
    const office=normalizeExpenseCategories(state.settings.expenseCategories).find((entry)=>entry.type==='expense' && !entry.expenseSubheadId);
    const income=normalizeExpenseCategories(state.settings.expenseCategories).find((entry)=>entry.type==='income');
    const html=renderExpenseCategorySettings();
    assignLedgerSubhead(office.id,'admin');
    const saved=normalizeExpenseCategories(state.settings.expenseCategories).find((entry)=>entry.id===office.id);
    assignLedgerSubhead(office.id,'old'); const disabled=message;
    assignLedgerSubhead(income.id,'admin'); const notExpense=message;
    const before=JSON.stringify(state.settings); saveState=()=>false;
    assignLedgerSubhead(office.id,''); const rollback=before===JSON.stringify(state.settings);
    saveState=()=>true; assignLedgerSubhead(office.id,'');
    const cleared=normalizeExpenseCategories(state.settings.expenseCategories).find((entry)=>entry.id===office.id);
    return JSON.stringify({html,officeId:office.id,saved,disabled,notExpense,rollback,cleared});
  })()`, context));
  assert.ok(result.html.includes(`data-ledger-subhead="${result.officeId}"`));
  assert.doesNotMatch(result.html, /<option value="old"/);
  assert.equal(result.saved.expenseSubheadId, 'admin');
  assert.equal(result.saved.name.length > 0, true);
  assert.match(result.disabled, /available expense header/);
  assert.match(result.notExpense, /Expense account is unavailable/);
  assert.equal(result.rollback, true);
  assert.equal(result.cleared.expenseSubheadId, undefined);
});

test('a new ledger account enables useful life only for Asset and header only for Expense', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state=makeDefaultState();
    const asset={id:'computers',name:'Computers',type:'asset',lifeYears:3,active:true};
    return JSON.stringify({fresh:expenseCategoryForm(), existing:expenseCategoryForm(asset)});
  })()`, context));
  assert.match(result.fresh, /<select[^>]*name="type" data-ledger-type-select>/);
  assert.match(result.fresh, /name="lifeYears"[^>]*data-ledger-type-only="asset" disabled>/);
  assert.match(result.fresh, /name="expenseSubheadId" data-ledger-type-only="expense">/);
  assert.match(result.existing, /name="lifeYears"[^>]*value="3"/);
  assert.doesNotMatch(result.existing, /name="lifeYears"[^>]*disabled/);
});

test('profit and loss uses current expense headers without changing historical names or totals', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    ${bookkeepingFixture}
    state.settings.expenseSubheads=[{id:'admin',name:'Administration',active:true,updatedAt:''},
      {id:'project',name:'Project expenses',active:true,updatedAt:''}];
    state.settings.expenseCategories.push({id:'rent',name:'Current rent',type:'expense',active:true,updatedAt:'',expenseSubheadId:'admin'});
    state.bookkeeping.entries.push(makeEntry('expense','rent-entry',{accountId:'cash',amountCents:1250,
      ledgerAccountId:'rent',ledgerAccountName:'Old rent'}));
    const before=renderBookkeepingReport('profit-loss',period);
    state.settings.expenseCategories.find((entry)=>entry.id==='rent').expenseSubheadId='project';
    const after=renderBookkeepingReport('profit-loss',period);
    state.settings.expenseCategories.find((entry)=>entry.id==='rent').expenseSubheadId='missing';
    const missing=renderBookkeepingReport('profit-loss',period);
    return JSON.stringify({before,after,missing});
  })()`, context));
  assert.match(result.before, /Administration<\/strong><\/td><td><strong>₹12\.50/);
  assert.match(result.before, /Old rent<\/td><td>₹12\.50/);
  assert.match(result.before, /Unassigned expenses<\/strong><\/td><td><strong>₹10\.00/);
  assert.match(result.after, /Project expenses<\/strong><\/td><td><strong>₹12\.50/);
  assert.doesNotMatch(result.after, /Administration<\/strong>/);
  assert.match(result.after, /Vendor bills \(project costs, by bill date\)<\/td><td>₹50\.00/);
  for (const html of [result.before, result.after]) assert.match(html, /Total expenses<\/strong><\/td><td><strong>₹72\.50/);
  assert.match(result.missing, /missing header/);
});

test('expense header sync preserves independent edits and rejects conflicting changes', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const first=makeDefaultState(), second=makeDefaultState();
    first.settings.expenseSubheads=[{id:'one',name:'Project',active:true,updatedAt:'2025-01-01T00:00:00.000Z'}];
    second.settings.expenseSubheads=[{id:'two',name:'Admin',active:true,updatedAt:'2025-01-02T00:00:00.000Z'}];
    first.settings.expenseCategories[0]={...first.settings.expenseCategories[0],expenseSubheadId:'one',updatedAt:'2025-01-01T00:00:00.000Z'};
    const merged=mergeDriveData(first,second);
    let conflict='';
    try { mergeExpenseSubheads(first.settings.expenseSubheads,[{...first.settings.expenseSubheads[0],name:'Changed'}]); }
    catch (error) { conflict=error.message; }
    return JSON.stringify({heads:merged.settings.expenseSubheads,account:merged.settings.expenseCategories[0],conflict});
  })()`, context));
  assert.deepEqual(result.heads.map((head) => head.id).sort(), ['one', 'two']);
  assert.equal(result.account.expenseSubheadId, 'one');
  assert.match(result.conflict, /conflicting changes/);
});

test('every report tab renders an end-row tfoot total across all report tables and separates currencies', () => {
  const context = appContext();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'demo.js'), 'utf8'), context);
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeDemoData();
    const books = makeSampleBooks(state);
    state.bookkeeping = books.bookkeeping;
    state.ledgerVendors = books.ledgerVendors;
    state.settings.expenseCategories = books.expenseCategories;
    state.bookkeeping.entries.push(bookkeepingEntry('liability-in', {
      date: localDateString(), accountId: 'bank1', party: 'Owner Personal',
      description: 'Independent project advance', amountCents: 75000, ledgerAccountId: 'loans', ledgerAccountName: 'Loans and borrowings'
    }));
    state.projects.push({
      id: 'owner-project', name: 'Owner Retained Project', clientName: 'Client', phone: '9876543210',
      status: 'active', budget: 100000, internalCostEstimate: 60000,
      payments: [{ id: 'owner-pay', amount: 1500, date: localDateString(), mode: BOOK_OWNER_MODE }],
      progress: { history: [], deletedIds: [] }, tasks: [], startDate: localDateString(), updatedAt: new Date().toISOString()
    });
    hasPermission = () => true;
    businessReportPeriod = { preset: 'all', start: '', end: '' };
    const tabs = ['invoices', 'customers', 'quotations', 'projects', 'project-costs', 'collection', 'deposits', 'income',
      'spending', 'vendors', 'liabilities', 'profit-loss', 'owners', 'balance-sheet'];
    const summaries = {};
    for (const tab of tabs) {
      businessReportTab = tab;
      const html = renderReports();
      const tables = [...html.matchAll(/<table class="project-invoice-table">([\\s\\S]*?)<\\/table>/g)].map((match) => match[1]);
      summaries[tab] = {
        tableCount: tables.length,
        allHaveFoot: tables.length > 0 && tables.every((table) => /<tfoot>[\\s\\S]*?(Total|Net profit|Net loss)[\\s\\S]*?<\\/tfoot>/.test(table)),
        foots: tables.map((table) => (table.match(/<tfoot>([\\s\\S]*?)<\\/tfoot>/) || ['', ''])[1])
      };
    }
    state.invoices[1].snapshot.companyDetails.currency = 'USD';
    businessReportTab = 'customers';
    const multiCurrencyCustomers = renderReports();
    state.ledgerEnabled = true;
    const ledgerHtml = renderLedgerReports(ledgerStatements(state, 'INR', '2020-01-01', localDateString()), 'INR');
    const ledgerTables = [...ledgerHtml.matchAll(/<table class="project-invoice-table">([\\s\\S]*?)<\\/table>/g)].map((match) => match[1]);
    return JSON.stringify({ summaries, multiCurrencyCustomers, ledgerCount: ledgerTables.length,
      ledgerFoots: ledgerTables.every((table) => /<tfoot>[\\s\\S]+<\\/tfoot>/.test(table)) });
  })()`, context));

  for (const [tab, info] of Object.entries(result.summaries)) {
    assert.ok(info.tableCount >= 1, `${tab} should have at least one report table`);
    assert.equal(info.allHaveFoot, true, `${tab} tables must all end with a tfoot total row`);
  }
  assert.equal(result.summaries['project-costs'].tableCount, 3);
  assert.equal(result.summaries.spending.tableCount, 2);
  assert.equal(result.summaries.income.tableCount, 2);
  assert.equal(result.summaries.vendors.tableCount, 2);
  assert.equal(result.summaries.owners.tableCount, 2);
  assert.equal(result.summaries.liabilities.tableCount, 4);
  assert.match(result.multiCurrencyCustomers, /<tfoot>[\s\S]*<td><strong>Total<\/strong><\/td><td><strong>INR<\/strong><\/td>[\s\S]*<td><strong>Total<\/strong><\/td><td><strong>USD<\/strong><\/td>[\s\S]*<\/tfoot>/);
  assert.equal(result.ledgerCount, 3);
  assert.equal(result.ledgerFoots, true);
});

test('Project costs report aggregates vendor bills and direct project expenses, compares against estimated cost and filters by project', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeDefaultState();
    hasPermission = () => true;
    state.settings.expenseSubheads = [
      { id: 'head-site', name: 'Site execution', active: true, general: false, updatedAt: '2026-01-01T00:00:00.000Z' },
      { id: 'head-office', name: 'Office overhead', active: true, general: true, updatedAt: '2026-01-01T00:00:00.000Z' }
    ];
    state.settings.expenseCategories = normalizeExpenseCategories([
      ...defaultExpenseCategories(),
      { id: 'site-labour', name: 'Site labour', type: 'expense', expenseSubheadId: 'head-site', active: true, updatedAt: '2026-01-01T00:00:00.000Z' },
      { id: 'office-rent', name: 'Office rent', type: 'expense', expenseSubheadId: 'head-office', active: true, updatedAt: '2026-01-01T00:00:00.000Z' }
    ]);
    state.ledgerVendors = [{ id: 'v1', name: 'Shankar Timbers', phone: '', email: '', address: '', updatedAt: '2026-01-01T00:00:00.000Z' }];
    state.projects = [
      { id: 'p-villa', name: 'Villa Renovation', clientName: 'Mr. Rao', phone: '9876543210', status: 'active', budget: 500000, internalCostEstimate: 2000, payments: [], progress: { history: [], deletedIds: [] }, tasks: [], startDate: '2026-01-05', updatedAt: '2026-01-05T00:00:00.000Z' },
      { id: 'p-flat', name: 'Studio Flat', clientName: 'Ms. Das', phone: '9876543211', status: 'active', budget: 250000, internalCostEstimate: 500, payments: [], progress: { history: [], deletedIds: [] }, tasks: [], startDate: '2026-01-06', updatedAt: '2026-01-06T00:00:00.000Z' }
    ];
    const b1 = bookkeepingEntry('bill', { date: '2026-01-10', vendorId: 'v1', projectId: 'p-villa', projectName: 'Villa Renovation', party: 'Shankar Timbers', description: 'Plywood supply', amountCents: 100000 });
    state.bookkeeping = normalizeBookkeeping({
      version: 1,
      openingDate: '2026-01-01',
      currency: 'INR',
      accounts: [
        { id: 'bank1', name: 'HDFC', openingCents: 1000000 },
        { id: 'bank2', name: 'ICICI', openingCents: 0 },
        { id: 'cash', name: 'Cash', openingCents: 0 }
      ],
      entries: [
        b1,
        bookkeepingEntry('vendor-payment', { date: '2026-01-12', billId: b1.id, vendorId: 'v1', projectId: 'p-villa', projectName: 'Villa Renovation', accountId: 'bank1', party: 'Shankar Timbers', description: 'Part payment', amountCents: 40000 }),
        bookkeepingEntry('expense', { date: '2026-01-15', accountId: 'bank1', ledgerAccountId: 'site-labour', ledgerAccountName: 'Site labour', projectId: 'p-villa', projectName: 'Villa Renovation', party: 'Raju Crew', description: 'Carpentry labour', amountCents: 30000 }),
        bookkeepingEntry('expense', { date: '2026-02-05', accountId: 'bank1', ledgerAccountId: 'site-labour', ledgerAccountName: 'Site labour', projectId: 'p-flat', projectName: 'Studio Flat', party: 'Paint Crew', description: 'Primer coat', amountCents: 70000 }),
        bookkeepingEntry('expense', { date: '2026-01-20', accountId: 'bank1', ledgerAccountId: 'office-rent', ledgerAccountName: 'Office rent', party: 'Landlord', description: 'Monthly rent', amountCents: 90000 })
      ]
    });
    const period = { preset: 'custom', start: '2026-01-01', end: '2026-01-31' };
    const janData = bookkeepingData(state, period, '2026-02-28');
    const allReport = bookkeepingProjectCostReportData(janData, period, '2026-02-28', '');
    const villaOnly = bookkeepingProjectCostReportData(janData, period, '2026-02-28', 'p-villa');
    businessReportTab = 'project-costs';
    businessReportPeriod = { preset: 'all', start: '', end: '' };
    businessReportProjectFilter = 'p-flat';
    const flatHtml = renderReports();
    return JSON.stringify({ allTotals: allReport.totals, villaTotals: villaOnly.totals, categories: allReport.categories, flatHtml });
  })()`, context));
  // Villa: bill 1000 + direct 300 = 1300 incurred (paid 400 + 300 = 700, pending 600), estimate 2000 -> +700 remaining
  // Flat: direct 700 incurred in Feb (0 in Jan period), estimate 500 -> -200 overrun
  // Office rent (900) has no projectId and must be excluded!
  assert.equal(result.allTotals.billsCents, 100000);
  assert.equal(result.allTotals.directCents, 100000);
  assert.equal(result.allTotals.incurredCents, 200000);
  assert.equal(result.allTotals.periodIncurredCents, 130000);
  assert.equal(result.allTotals.paidCents, 140000);
  assert.equal(result.allTotals.pendingCents, 60000);
  assert.equal(result.allTotals.estimatedCents, 250000);
  assert.equal(result.allTotals.varianceCents, 50000);
  assert.equal(result.villaTotals.incurredCents, 130000);
  assert.equal(result.villaTotals.varianceCents, 70000);
  assert.deepEqual(result.categories.map((c) => [c.label, c.totalCents]), [
    ['Site execution · Site labour', 100000],
    ['Vendor bills', 100000]
  ]);
  assert.match(result.flatHtml, /data-report-project-filter/);
  assert.match(result.flatHtml, /Cost overrun/);
  assert.doesNotMatch(result.flatHtml, /Office rent/);
});

test('Stock Register orders Record stock movement above Stock in store, and Settings configures stock categories', () => {
  const context = appContext();
  context.FormData = class {
    constructor(form) { this.values = form.values; }
    get(key) { return this.values[key] || ''; }
  };
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeSampleHistory(makeDefaultState());
    hasPermission = () => true;
    saveState = () => true;
    showView = () => {};
    let toast = '';
    showToast = (msg) => { toast = msg; };
    const registerHtml = renderInventory();
    const recordIdx = registerHtml.indexOf('<h2>Record stock movement</h2>');
    const storeIdx = registerHtml.indexOf('<h2>Stock in store</h2>');
    const historyIdx = registerHtml.indexOf('<h2>Movement history</h2>');

    // Add custom stock category 'Electrical'
    saveStockCategoryForm({ reportValidity: () => true, values: { name: ' Electrical ', originalName: '' } });
    const afterAdd = [...state.settings.inventoryCategories];
    // CSV import now accepts 'Electrical'
    const imported = inventoryFromCsv('name,category,unit,price,quantity\\r\\nLED Strip,Electrical,metres,150,20', state.inventory, localDateString(), 'Admin');
    state.inventory = imported.inventory;
    // Used category cannot be deleted or renamed
    window.confirm = () => true;
    deleteStockCategory('Electrical');
    const inUseToast = toast;
    const stillHasElectrical = state.settings.inventoryCategories.includes('Electrical');
    // Add unused 'Glass', rename to 'Mirrors & Glass', then delete it
    saveStockCategoryForm({ reportValidity: () => true, values: { name: 'Glass', originalName: '' } });
    saveStockCategoryForm({ reportValidity: () => true, values: { name: 'Mirrors & Glass', originalName: 'Glass' } });
    const afterRename = [...state.settings.inventoryCategories];
    deleteStockCategory('Mirrors & Glass');
    const afterDelete = [...state.settings.inventoryCategories];

    // Also verify unified bookkeeping form handles other income + liability alongside expenses
    const book = state.bookkeeping;
    const mixedEval = evaluateBulkExpenses(book, [
      { id: 'm1', entryKind: 'expense', date: localDateString(), ledgerAccountId: 'office-expense', accountId: 'bank1', amount: '500', projectId: '', vendorId: '', party: 'Stationers', description: 'Paper' },
      { id: 'm2', entryKind: 'income', date: localDateString(), ledgerAccountId: state.settings.expenseCategories.find((c) => c.type === 'income').id, accountId: 'bank1', amount: '1200', projectId: '', vendorId: '', party: 'Consult client', description: 'Visit fee' }
    ], state);

    return JSON.stringify({
      ordered: recordIdx > 0 && recordIdx < storeIdx && storeIdx < historyIdx,
      afterAdd,
      inUseToast,
      stillHasElectrical,
      afterRename,
      afterDelete,
      mixedSpend: mixedEval.totalSpendCents,
      mixedInflow: mixedEval.totalInflowCents,
      mixedCount: mixedEval.entries.length
    });
  })()`, context));

  assert.equal(result.ordered, true);
  assert.ok(result.afterAdd.includes('Electrical'));
  assert.match(result.inUseToast, /cannot be deleted/);
  assert.equal(result.stillHasElectrical, true);
  assert.ok(result.afterRename.includes('Mirrors & Glass') && !result.afterRename.includes('Glass'));
  assert.ok(!result.afterDelete.includes('Mirrors & Glass'));
  assert.equal(result.mixedSpend, 50000);
  assert.equal(result.mixedInflow, 120000);
  assert.equal(result.mixedCount, 2);
});

test('customer search filters by customer details and permitted linked documents and resets when leaving Customers', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeDefaultState();
    driveHistoryReady = true;
    hasPermission = () => true;
    HTMLElement = class {};
    HTMLInputElement = class extends HTMLElement {};
    state.customers = [
      { id: 'c1', name: 'Mr. Arjun Mehta', phone: '9876543210', email: 'arjun@example.test', address: 'Jubilee Hills', googleLocation: 'https://maps.google.com/?q=jubilee' },
      { id: 'c2', name: 'Ms. Priya Nair', phone: '9123456780', email: 'priya@example.test', address: 'Banjara Hills', googleLocation: '' }
    ];
    state.quotes = [{ id: 'q1', number: 'QT-7788', customerId: 'c1', projectName: 'Skyline Villa', items: [], approvals: [], updatedAt: '2026-01-01' }];
    state.invoices = [{ id: 'inv1', number: 'INV-9900', projectName: 'Penthouse Kitchen', snapshot: { customerId: 'c2', companyDetails: { currency: 'INR' }, items: [] }, versions: [], payments: [] }];
    currentView = 'customers';
    const initial = renderCustomers();
    customerSearch = '98765 43210';
    const byFormattedPhone = filterCustomers().map((entry) => entry.id);
    customerSearch = 'banjara';
    const byArea = filterCustomers().map((entry) => entry.id);
    customerSearch = 'QT-7788';
    const byQuote = filterCustomers().map((entry) => entry.id);
    customerSearch = 'INV-9900';
    const byInvoice = filterCustomers().map((entry) => entry.id);
    hasPermission = (permission) => permission !== 'view.invoices';
    const restrictedInvoice = filterCustomers().map((entry) => entry.id);
    hasPermission = () => true;
    customerSearch = 'nonexistent';
    const emptySearch = renderCustomers();
    let replacedHtml = '';
    const countNode = { textContent: '' };
    document.getElementById = (id) => id === 'customerListTable'
      ? { replaceWith(node) { replacedHtml = node.html; } }
      : id === 'customerResultCount' ? countNode : null;
    document.createElement = () => ({
      html: '',
      set innerHTML(value) { this.html = value; },
      querySelector() { return { html: this.html }; }
    });
    const searchInput = Object.assign(new HTMLElement(), { id: 'customerSearch', value: 'Priya', dataset: {}, closest: () => null });
    listeners.input.forEach((handler) => handler({ target: searchInput }));
    const liveCount = countNode.textContent;
    showView('quotes', { syncDrive: false });
    const clearedOnLeave = customerSearch;
    return JSON.stringify({ initial, byFormattedPhone, byArea, byQuote, byInvoice, restrictedInvoice, emptySearch, replacedHtml, liveCount, clearedOnLeave });
  })()`, context));

  assert.match(result.initial, /id="customerSearch"/);
  assert.match(result.initial, /2 customers/);
  assert.deepEqual(result.byFormattedPhone, ['c1']);
  assert.deepEqual(result.byArea, ['c2']);
  assert.deepEqual(result.byQuote, ['c1']);
  assert.deepEqual(result.byInvoice, ['c2']);
  assert.deepEqual(result.restrictedInvoice, []);
  assert.match(result.emptySearch, /No customers match that search\./);
  assert.equal(result.liveCount, '1 customer');
  assert.match(result.replacedHtml, /Ms\. Priya Nair/);
  assert.doesNotMatch(result.replacedHtml, /Arjun Mehta/);
  assert.equal(result.clearedOnLeave, '');
});

test('bulk expenses dynamically preview bank balance effects, save atomically, and reverse in one click', async () => {
  const context = appContext();
  context.FormData = class { constructor(form) { this.values = form.values || {}; } get(key) { return this.values[key] ?? ''; } };
  const result = JSON.parse(await vm.runInContext(`(async () => {
    state = hydrateState(makeDefaultState());
    driveHistoryReady = true;
    hasPermission = () => true;
    saveState = () => true;
    showView = () => {};
    let lastMessage = '';
    showToast = (message) => { lastMessage = message; };
    HTMLElement = class {};
    HTMLInputElement = class extends HTMLElement {};
    HTMLSelectElement = class extends HTMLElement {};

    const today = localDateString();
    state.projects = [{ id: 'proj-1', name: 'Skyline Villa', status: 'active', budget: 100000, payments: [], progress: { history: [], deletedIds: [] }, tasks: [], updatedAt: '2026-01-01' }];
    state.ledgerVendors = normalizeLedgerVendors([{ id: 'ven-1', name: 'Shankar Timbers', phone: '', email: '', address: '', updatedAt: '2026-01-01T00:00:00.000Z' }]);
    state.settings.expenseSubheads = [
      { id: 'head-project', name: 'Project costs', general: false, active: true, updatedAt: '' },
      { id: 'head-office', name: 'Office costs', general: true, active: true, updatedAt: '' }
    ];
    state.settings.expenseCategories = normalizeExpenseCategories([
      ...state.settings.expenseCategories.map((entry) => entry.id === 'vendor-expense'
        ? { ...entry, expenseSubheadId: 'head-project' }
        : entry.id === 'office-expense' ? { ...entry, expenseSubheadId: 'head-office' } : entry)
    ]);
    state.bookkeeping = normalizeBookkeeping({
      version: 1, openingDate: '2025-01-01', currency: 'INR',
      accounts: [
        { id: 'bank1', name: 'HDFC Bank', openingCents: 1000000 },
        { id: 'bank2', name: 'ICICI Bank', openingCents: 500000 },
        { id: 'cash', name: 'Petty Cash', openingCents: 100000 }
      ],
      entries: []
    });

    bookkeepingTab = 'entries';
    const initialHtml = renderBookkeeping();
    handleAction({ dataset: { action: 'bulk-expense-add-five' } });
    const afterAddFive = bulkExpenseRows.length;
    handleAction({ dataset: { action: 'bulk-expense-remove-row', rowId: bulkExpenseRows[0].id } });
    const afterRemove = bulkExpenseRows.length;
    handleAction({ dataset: { action: 'bulk-expense-clear' } });
    const afterClear = bulkExpenseRows.length;

    // Live DOM input & change preview check (including overdraft, Owner account, and dynamic project requirement)
    const sidebar = { innerHTML: '' };
    const submitBtn = { textContent: '' };
    const projectSelect = { value: '', disabled: true, required: false, options: [{ textContent: '' }] };
    const makeRowNode = (row, includeProjectSelect = false) => ({
      dataset: { bulkExpenseRow: row.id },
      querySelector(selector) {
        if (includeProjectSelect && selector === 'select[name="projectId"]') return projectSelect;
        const match = selector.match(/\\[name="([^"]+)"\\]/);
        return match ? { value: row[match[1]] ?? '' } : null;
      }
    });
    const rowData = [
      { id: 'r1', date: today, ledgerAccountId: 'vendor-expense', accountId: 'bank1', amount: '12000', projectId: '', vendorId: 'ven-1', party: '', description: 'Plywood sheets' },
      { id: 'r2', date: today, ledgerAccountId: 'office-expense', accountId: 'cash', amount: '350.50', projectId: '', vendorId: '', party: 'Stationers', description: 'Printer paper' },
      { id: 'r3', date: today, ledgerAccountId: 'office-expense', accountId: BOOK_OWNER_MODE === 'Owner account' ? BOOK_OWNER_ACCOUNT_ID : 'owner', amount: '200', projectId: '', vendorId: '', party: 'Courier', description: 'Paid personally' },
      { id: 'r4', date: today, ledgerAccountId: 'office-expense', accountId: 'bank2', amount: '', projectId: '', vendorId: '', party: '', description: '' }
    ];
    const formMock = {
      dataset: { bookkeepingForm: 'bulk-expense' },
      querySelectorAll: () => [makeRowNode(rowData[0], true), makeRowNode(rowData[1]), makeRowNode(rowData[2]), makeRowNode(rowData[3])],
      querySelector: (sel) => sel === '[data-bulk-expense-submit]' ? submitBtn : null,
      closest: () => ({ querySelector: (sel) => sel === '[data-bulk-expense-sidebar]' ? sidebar : null })
    };
    const ledgerChangeTarget = Object.assign(new HTMLSelectElement(), {
      name: 'ledgerAccountId', value: 'vendor-expense', dataset: { bulkExpenseInput: '' },
      closest: (sel) => sel === '[data-bulk-expense-row]' ? makeRowNode(rowData[0], true) : formMock
    });
    listeners.change.forEach((handler) => handler({ target: ledgerChangeTarget }));
    const missingProjectSidebar = sidebar.innerHTML;
    const missingProjectSave = saveBulkExpenses(formMock);
    const missingProjectToast = lastMessage;
    const preservedDraftCount = bulkExpenseRows.filter((row) => row.amount).length;

    // Fix project on row 1 and adjust Bank 1 amount to valid non-overdraft to check exact math too, after verifying overdraft badge
    rowData[0].projectId = 'proj-1';
    const amountInputTarget = Object.assign(new HTMLInputElement(), {
      name: 'amount', value: '12000', dataset: { bulkExpenseInput: '' },
      closest: () => formMock
    });
    listeners.input.forEach((handler) => handler({ target: amountInputTarget }));
    const liveSidebarOverdraft = sidebar.innerHTML;
    const liveSubmitLabel = submitBtn.textContent;

    rowData[0].amount = '2500';
    const savedOk = saveBulkExpenses(formMock);
    const afterSaveBalances = [...bookkeepingData(state, { preset: 'all', start: '', end: '' }, today).balances];
    const savedBatches = bookkeepingBulkBatches(state.bookkeeping);
    const batchId = savedBatches[0].id;
    const hydrated = hydrateState(JSON.parse(JSON.stringify(state)));
    const batchSurvivesHydrate = bookkeepingBulkBatches(hydrated.bookkeeping).some((b) => b.id === batchId && b.activeEntries.length === 3);

    // Edit one entry in the batch and verify batchId stays linked
    const firstBatchEntry = state.bookkeeping.entries.find((e) => e.batchId === batchId && e.accountId === 'cash');
    let remoteCopy = hydrateState(JSON.parse(JSON.stringify(state)));
    getDriveAccessToken = async () => 'token';
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'file' });
    loadDriveBackup = async () => hydrateState(JSON.parse(JSON.stringify(remoteCopy)));
    uploadDriveFile = async (_t, _f, _n, content) => { remoteCopy = hydrateState(JSON.parse(content)); return { id: 'file' }; };
    await correctBookkeepingEntry({
      reportValidity: () => true,
      values: { entryId: firstBatchEntry.id, entryKind: 'expense', ledgerAccountId: 'office-expense', date: today, amount: '400.00', accountId: 'cash', party: 'Stationers', description: 'Printer paper + toner', reason: 'Added toner' }
    });
    const afterEditBalances = [...bookkeepingData(state, { preset: 'all', start: '', end: '' }, today).balances];
    const htmlWithBatch = renderBookkeeping();

    // Cancel confirmation leaves batch intact
    window.confirm = () => false;
    const cancelledReverse = voidBookkeepingBatch(batchId);
    const stillActive = bookkeepingBulkBatches(state.bookkeeping)[0].activeEntries.length;

    // Closed day blocks batch reversal until reopened
    window.confirm = () => true;
    const curBalances = bookkeepingData(state, { preset: 'all', start: '', end: '' }, today).balances;
    const closeEntry = bookkeepingEntry('day-close', {
      date: today, party: 'Admin', description: 'Closed',
      counts: state.bookkeeping.accounts.map((acc) => ({ accountId: acc.id, cents: curBalances.get(acc.id) }))
    });
    state.bookkeeping = normalizeBookkeeping({ ...state.bookkeeping, entries: [...state.bookkeeping.entries, closeEntry] });
    const blockedByClose = voidBookkeepingBatch(batchId);
    const closeErrorToast = lastMessage;
    state.bookkeeping = normalizeBookkeeping({ ...state.bookkeeping, entries: [...state.bookkeeping.entries, bookkeepingEntry('void', { targetId: closeEntry.id })] });

    // Reverse entire batch in one click
    const reversedOk = handleAction({ dataset: { action: 'bookkeeping-void-batch', batchId } });
    const restoredBalances = [...bookkeepingData(state, { preset: 'all', start: '', end: '' }, today).balances];
    const remainingBatches = bookkeepingBulkBatches(state.bookkeeping).length;
    const spendingAfterReverse = bookkeepingData(state, { preset: 'all', start: '', end: '' }, today).spendingCents;

    return JSON.stringify({
      initialHtml, afterAddFive, afterRemove, afterClear,
      projectEnabled: !projectSelect.disabled && projectSelect.required,
      missingProjectSidebar, missingProjectSave, missingProjectToast, preservedDraftCount,
      liveSidebarOverdraft, liveSubmitLabel,
      savedOk, afterSaveBalances, batchCount: savedBatches[0].activeEntries.length, batchSurvivesHydrate,
      afterEditBalances, htmlWithBatch,
      cancelledReverse, stillActive,
      blockedByClose, closeErrorToast,
      reversedOk, restoredBalances, remainingBatches, spendingAfterReverse
    });
  })()`, context));

  assert.match(result.initialHtml, /data-bookkeeping-form="bulk-expense"/);
  assert.match(result.initialHtml, /data-bulk-expense-sidebar/);
  assert.equal(result.afterAddFive, 8);
  assert.equal(result.afterRemove, 7);
  assert.equal(result.afterClear, 3);
  assert.equal(result.projectEnabled, true);
  assert.match(result.missingProjectSidebar, /Row 1: Choose the project for this expense/);
  assert.equal(result.missingProjectSave, false);
  assert.match(result.missingProjectToast, /Row 1: Choose the project for this expense/);
  assert.equal(result.preservedDraftCount, 3);
  assert.match(result.liveSidebarOverdraft, /Negative \/ overdraft/);
  assert.match(result.liveSidebarOverdraft, /-₹2,000\.00/);
  assert.match(result.liveSidebarOverdraft, /Owner account:[\s\S]*₹200\.00/);
  assert.match(result.liveSubmitLabel, /Save 3 expenses \(₹12,550\.50\)/);
  assert.equal(result.savedOk, true);
  assert.equal(result.batchCount, 3);
  assert.equal(result.batchSurvivesHydrate, true);
  assert.deepEqual(result.afterSaveBalances, [['bank1', 750000], ['bank2', 500000], ['cash', 64950]]);
  assert.deepEqual(result.afterEditBalances, [['bank1', 750000], ['bank2', 500000], ['cash', 60000]]);
  assert.match(result.htmlWithBatch, /data-action="bookkeeping-void-batch"/);
  assert.match(result.htmlWithBatch, /Reverse batch \(3\)/);
  assert.equal(result.cancelledReverse, false);
  assert.equal(result.stillActive, 3);
  assert.equal(result.blockedByClose, false);
  assert.match(result.closeErrorToast, /Books are closed through/);
  assert.equal(result.reversedOk, true);
  assert.deepEqual(result.restoredBalances, [['bank1', 1000000], ['bank2', 500000], ['cash', 100000]]);
  assert.equal(result.remainingBatches, 0);
  assert.equal(result.spendingAfterReverse, 0);
});

test('bookkeeping voucher entry places row buttons at bottom, provides searchable ledger/vendor comboboxes, ranks frequent chips, duplicates rows and supports inline quick-add', async () => {
  const context = appContext();
  context.FormData = class {
    constructor(form) { this.values = form.values || {}; }
    get(key) { return this.values[key] || ''; }
  };
  const result = JSON.parse(await vm.runInContext(`(async () => {
    state = makeSampleHistory(makeDefaultState());
    driveHistoryReady = true;
    hasPermission = () => true;
    saveState = () => true;
    showView = () => {};
    showToast = () => {};
    let remoteCopy = hydrateState(JSON.parse(JSON.stringify(state)));
    getDriveAccessToken = async () => 'token';
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'file' });
    loadDriveBackup = async () => hydrateState(JSON.parse(JSON.stringify(remoteCopy)));
    uploadDriveFile = async (_t, _f, _n, content) => { remoteCopy = hydrateState(JSON.parse(content)); return { id: 'file' }; };

    // Add 3 extra entries on 'office-expense' and vendor[1] so they rank #1 in frequent chips
    const favVendor = state.ledgerVendors[1];
    for (let i = 0; i < 3; i += 1) {
      state.bookkeeping.entries.push(bookkeepingEntry('expense', {
        date: localDateString(),
        accountId: 'bank1',
        ledgerAccountId: 'office-expense',
        ledgerAccountName: 'Office expense',
        vendorId: favVendor.id,
        party: favVendor.name,
        description: 'Repeat purchase',
        amountCents: 10000
      }));
    }

    bookkeepingTab = 'entries';
    bulkExpenseRows = [];
    const html = renderBookkeeping();
    const rowsIndex = html.indexOf('data-bulk-expense-rows');
    const toolbarIndex = html.indexOf('class="bulk-expense-toolbar"');
    const submitIndex = html.indexOf('data-bulk-expense-submit');
    const rowSlice = html.slice(rowsIndex, toolbarIndex);
    const bulkDateIdx = rowSlice.indexOf('name="date"');
    const bulkAmountIdx = rowSlice.indexOf('name="amount"');
    const bulkLedgerIdx = rowSlice.indexOf('name="ledgerAccountId"');
    const bulkAccountIdx = rowSlice.indexOf('name="accountId"');
    const amountBeforeLedger = bulkDateIdx > 0 && bulkAmountIdx > bulkDateIdx && bulkLedgerIdx > bulkAmountIdx && bulkAccountIdx > bulkLedgerIdx;
    const ledgerNextFocusToAccount = rowSlice.includes('data-next-focus="select[name=&quot;accountId&quot;]"');

    // Frequent ledger & vendor chips apply in 1 click to active row
    activeBulkRowId = bulkExpenseRows[0].id;
    bulkExpenseRows[0].amount = '750';
    handleAction({ dataset: { action: 'bulk-quick-ledger', ledgerId: 'office-expense', ledgerType: 'expense' } });
    handleAction({ dataset: { action: 'bulk-quick-vendor', vendorId: favVendor.id } });
    const afterQuickChips = { ...bulkExpenseRows[0] };

    // Duplicate row copies values right after row 0
    handleAction({ dataset: { action: 'bulk-expense-copy-row', rowId: bulkExpenseRows[0].id } });
    const copiedRow = { ...bulkExpenseRows[1] };

    // Inline quick-add ledger & quick-add vendor preserve typed rows and select new records on active row
    activeBulkRowId = bulkExpenseRows[2].id;
    quickAddBookkeepingLedger({ reportValidity: () => true, values: { name: 'Courier & Freight', type: 'expense', expenseSubheadId: '' } });
    const newLedger = state.settings.expenseCategories.find((c) => c.name === 'Courier & Freight');
    const rowLedgerAfterAdd = bulkExpenseRows[2].ledgerAccountId;

    await quickAddBookkeepingVendor({ reportValidity: () => true, values: { name: 'Rapid Logistics', phone: '9876500001', address: 'Peenya' } });
    const newVendor = state.ledgerVendors.find((v) => v.name === 'Rapid Logistics');
    const rowVendorAfterAdd = bulkExpenseRows[2].vendorId;
    const rowPartyAfterAdd = bulkExpenseRows[2].party;

    // Searchable combobox filter narrows options by typed words
    const makeBtn = (value, label, meta) => ({
      hidden: false,
      dataset: { bookComboValue: value, bookComboLabel: label, bookComboSearch: (label + ' ' + meta).toLowerCase() },
      classList: {
        _set: new Set(),
        add(c) { this._set.add(c); },
        remove(c) { this._set.delete(c); },
        toggle(c, f) { if (f) this._set.add(c); else this._set.delete(c); },
        contains(c) { return this._set.has(c); }
      }
    });
    const b0 = makeBtn('', 'None', '');
    const b1 = makeBtn('l1', 'Office expense', 'Admin overhead');
    const b2 = makeBtn('l2', 'Site labour', 'Site execution · Project required');
    const resultsObj = {
      hidden: true,
      querySelectorAll: () => [b0, b1, b2],
      querySelector: (s) => s === '[data-book-combo-value=""]' ? b0 : emptyEl
    };
    const emptyEl = { hidden: true };
    const selectEl = {
      name: 'ledgerAccountId',
      value: 'l1',
      options: [
        { value: '', textContent: 'None', selected: false },
        { value: 'l1', textContent: 'Office expense', selected: true },
        { value: 'l2', textContent: 'Site labour', selected: false }
      ],
      dispatchEvent() {}
    };
    HTMLElement = class {};
    HTMLInputElement = class extends HTMLElement {};
    const inputEl = Object.assign(new HTMLInputElement(), {
      value: 'Office expense',
      disabled: false,
      dataset: { bookComboInput: '' },
      setAttribute() {},
      closest: (s) => s === '[data-book-combo]' ? comboMock : null
    });
    const comboMock = {
      dataset: {},
      querySelector(sel) {
        if (sel === '[data-book-combo-results]') return resultsObj;
        if (sel === 'select') return selectEl;
        if (sel === '[data-book-combo-input]') return inputEl;
        return null;
      }
    };

    // 1) Keyboard focusin (Tab in) must NOT open dropdown list
    comboPointerActivation = false;
    listeners.focusin.forEach((fn) => fn({ target: inputEl }));
    const closedOnKeyboardTabIn = resultsObj.hidden === true;

    // 2) Typing filters and pressing Tab auto-selects highlighted match and closes dropdown without preventing Tab
    listeners.input.forEach((fn) => fn({ target: inputEl })); // with 'Office expense'
    inputEl.value = 'site req';
    listeners.input.forEach((fn) => fn({ target: inputEl }));
    const filteredVisible = [b0, b1, b2].filter((b) => !b.hidden).map((b) => b.dataset.bookComboValue);
    let tabPrevented = false;
    listeners.keydown.forEach((fn) => fn({ target: inputEl, key: 'Tab', preventDefault() { tabPrevented = true; } }));
    const closedAfterTabOut = resultsObj.hidden === true;

    // Verify rendered HTML puts tabindex="-1" on all dropdown option buttons and row utility buttons
    const optionTags = [...html.matchAll(/<button[^>]*class="book-combo-option[^"]*"[^>]*>/g)].map((m) => m[0]);
    const noTabbableOptionBtns = optionTags.length > 0 && optionTags.every((tag) => tag.includes('tabindex="-1"'));

    // Verify + Frequent ledger / + Frequent vendor sit in chip list and + New ledger / + New vendor sit in .bulk-quick-corner on extreme right
    const ledgerPinIdx = html.indexOf('data-action="toggle-pin-frequent-ledger"');
    const ledgerCornerIdx = html.indexOf('class="bulk-quick-corner"><button type="button" tabindex="-1" class="bulk-quick-chip bulk-quick-add-btn" data-action="toggle-quick-add-ledger"');
    const vendorPinIdx = html.indexOf('data-action="toggle-pin-frequent-vendor"');
    const vendorCornerIdx = html.indexOf('class="bulk-quick-corner"><button type="button" tabindex="-1" class="bulk-quick-chip bulk-quick-add-btn" data-action="toggle-quick-add-vendor"');

    // Pin & unpin frequent items
    writeFrequentBookPins('ledgers', ['office-expense']);
    pinFrequentBookItem('ledgers', 'salary', ['office-expense']);
    const afterPinLedgers = bookkeepingFrequentLedgers(state.bookkeeping, normalizeExpenseCategories(state.settings.expenseCategories).filter((e) => e.active && e.type !== 'asset')).topLedgers.map((e) => e.id);
    unpinFrequentBookItem('ledgers', 'office-expense', afterPinLedgers);
    const afterUnpinLedgers = bookkeepingFrequentLedgers(state.bookkeeping, normalizeExpenseCategories(state.settings.expenseCategories).filter((e) => e.active && e.type !== 'asset')).topLedgers.map((e) => e.id);

    return JSON.stringify({
      buttonsAtBottom: rowsIndex > 0 && toolbarIndex > rowsIndex && submitIndex > toolbarIndex,
      amountBeforeLedger,
      ledgerNextFocusToAccount,
      cornerAndFrequentLayout: ledgerPinIdx > 0 && ledgerCornerIdx > ledgerPinIdx && vendorPinIdx > 0 && vendorCornerIdx > vendorPinIdx,
      afterPinLedgers,
      afterUnpinLedgers,
      hasSearchCombo: html.includes('data-book-combo-input'),
      hasFrequentChips: html.includes('data-action="bulk-quick-ledger"') && html.includes('data-action="bulk-quick-vendor"'),
      afterQuickChips,
      copiedRow,
      totalRowsAfterCopy: bulkExpenseRows.length,
      addedLedgerSelected: Boolean(newLedger && rowLedgerAfterAdd === newLedger.id),
      addedVendorSelected: Boolean(newVendor && rowVendorAfterAdd === newVendor.id && rowPartyAfterAdd === 'Rapid Logistics'),
      preservedFirstRowAmount: bulkExpenseRows[0].amount,
      closedOnKeyboardTabIn,
      tabPrevented,
      closedAfterTabOut,
      noTabbableOptionBtns,
      filteredVisible,
      comboSelectedValue: selectEl.value,
      comboDisplayText: inputEl.value
    });
  })()`, context));

  assert.equal(result.buttonsAtBottom, true);
  assert.equal(result.amountBeforeLedger, true);
  assert.equal(result.ledgerNextFocusToAccount, true);
  assert.equal(result.cornerAndFrequentLayout, true);
  assert.deepEqual(result.afterPinLedgers, ['office-expense', 'salary']);
  assert.deepEqual(result.afterUnpinLedgers, ['salary']);
  assert.equal(result.hasSearchCombo, true);
  assert.equal(result.hasFrequentChips, true);
  assert.equal(result.afterQuickChips.ledgerAccountId, 'office-expense');
  assert.equal(result.afterQuickChips.party.length > 0, true);
  assert.equal(result.copiedRow.amount, '750');
  assert.equal(result.copiedRow.ledgerAccountId, 'office-expense');
  assert.equal(result.totalRowsAfterCopy, 4);
  assert.equal(result.addedLedgerSelected, true);
  assert.equal(result.addedVendorSelected, true);
  assert.equal(result.preservedFirstRowAmount, '750');
  assert.equal(result.closedOnKeyboardTabIn, true);
  assert.equal(result.tabPrevented, false);
  assert.equal(result.closedAfterTabOut, true);
  assert.equal(result.noTabbableOptionBtns, true);
  assert.deepEqual(result.filteredVisible, ['l2']);
  assert.equal(result.comboSelectedValue, 'l2');
  assert.equal(result.comboDisplayText, 'Site labour');
});

test('Ledger account search ranks prefix, initials, and fuzzy matches ahead of frequent ledgers', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeSampleHistory(makeDefaultState());
    driveHistoryReady = true;
    hasPermission = () => true;
    state.settings.expenseCategories = normalizeExpenseCategories([
      ...state.settings.expenseCategories,
      { id: 'electricity', name: 'Electricity', type: 'expense', active: true, expenseSubheadId: 'head-office', updatedAt: '2026-04-01T00:00:00.000Z' },
      { id: 'printing', name: 'Printing & stationery', type: 'expense', active: true, expenseSubheadId: 'head-office', updatedAt: '2026-04-01T00:00:00.000Z' }
    ]);
    for (let idx = 0; idx < 10; idx += 1) {
      state.bookkeeping.entries.push(bookkeepingEntry('expense', {
        date: localDateString(),
        accountId: 'bank1',
        ledgerAccountId: 'office-expense',
        ledgerAccountName: 'Office expense',
        amountCents: 5000
      }));
    }
    const html = bookkeepingBulkExpenseForm(state.bookkeeping);
    const hasFrequentBadgeInDropdown = html.includes('★ Frequent');

    const makeClassList = (initial = []) => {
      const set = new Set(initial);
      return {
        add: (c) => set.add(c),
        remove: (c) => set.delete(c),
        toggle: (c, force) => {
          const on = force === undefined ? !set.has(c) : Boolean(force);
          if (on) set.add(c); else set.delete(c);
          return on;
        },
        contains: (c) => set.has(c)
      };
    };

    const rawOptions = [
      { id: 'electricity', label: 'Electricity', meta: 'Office' },
      { id: 'office-expense', label: 'Office expense', meta: 'Office' },
      { id: 'printing', label: 'Printing & stationery', meta: 'Office' },
      { id: 'salary', label: 'Salary', meta: 'Office' },
      { id: 'site-labour', label: 'Site labour', meta: 'Site' }
    ];
    const emptyEl = { hidden: true };
    const children = rawOptions.map((item, idx) => {
      const mainEl = { innerHTML: item.label, textContent: item.label };
      return {
        hidden: false,
        dataset: {
          bookComboOrder: String(idx),
          bookComboValue: item.id,
          bookComboLabel: item.label,
          bookComboMeta: item.meta.toLowerCase(),
          bookComboSearch: (item.label + ' ' + item.meta).toLowerCase()
        },
        classList: makeClassList(),
        querySelector: (sel) => sel === '.book-combo-option-main' ? mainEl : null
      };
    });
    children.push(emptyEl);

    const resultsEl = {
      hidden: true,
      scrollTop: 50,
      insertBefore(node, ref) {
        const cur = children.indexOf(node);
        if (cur >= 0) children.splice(cur, 1);
        const refIdx = children.indexOf(ref);
        if (refIdx >= 0) children.splice(refIdx, 0, node);
        else children.push(node);
      },
      querySelectorAll(sel) {
        if (sel === '[data-book-combo-value]') return children.filter((c) => c !== emptyEl);
        return [];
      },
      querySelector(sel) {
        if (sel === '[data-book-combo-empty]') return emptyEl;
        return null;
      }
    };
    const combo = {
      dataset: {},
      querySelector(sel) {
        if (sel === '[data-book-combo-results]') return resultsEl;
        if (sel === '[data-book-combo-input]') return { value: '', setAttribute() {} };
        if (sel === 'select') return { value: 'office-expense', options: [] };
        return null;
      }
    };

    const topMatchFor = (q, showAll = false) => {
      filterBookCombo(combo, q, showAll);
      const visible = resultsEl.querySelectorAll('[data-book-combo-value]').filter((b) => !b.hidden);
      const highlighted = visible.find((b) => b.classList.contains('is-highlighted'));
      return {
        order: visible.map((b) => b.dataset.bookComboValue),
        highlighted: highlighted ? highlighted.dataset.bookComboValue : null
      };
    };

    return JSON.stringify({
      hasFrequentBadgeInDropdown,
      queryE: topMatchFor('e'),
      queryS: topMatchFor('s'),
      queryInitialsSL: topMatchFor('sl'),
      queryPR: topMatchFor('pr'),
      queryFuzzyElct: topMatchFor('elct'),
      restoredAll: topMatchFor('', true)
    });
  })()`, context));

  assert.equal(result.hasFrequentBadgeInDropdown, false);
  assert.equal(result.queryE.highlighted, 'electricity');
  assert.equal(result.queryE.order[0], 'electricity');
  assert.equal(result.queryS.highlighted, 'salary');
  assert.deepEqual(result.queryS.order.slice(0, 2), ['salary', 'site-labour']);
  assert.equal(result.queryInitialsSL.highlighted, 'site-labour');
  assert.equal(result.queryPR.highlighted, 'printing');
  assert.equal(result.queryFuzzyElct.highlighted, 'electricity');
  assert.deepEqual(result.restoredAll.order, ['electricity', 'office-expense', 'printing', 'salary', 'site-labour']);
});

test('Customer payment matches Expenses voucher workspace layout without Frequent bar and saves multi-row receipts with live balance preview', async () => {
  const context = customerPaymentContext();
  const result = JSON.parse(await vm.runInContext(`(async () => {
    HTMLElement = class {};
    HTMLInputElement = class extends HTMLElement {};
    HTMLSelectElement = class extends HTMLElement {};

    const inv2 = {
      ...JSON.parse(JSON.stringify(state.invoices[0])),
      id: 'invoice-2',
      quoteId: 'quote-2',
      number: 'INV-SECOND',
      payments: [],
      updatedAt: '2025-01-10T00:00:00.000Z'
    };
    state.invoices.push(inv2);
    state.projects.push({
      ...JSON.parse(JSON.stringify(state.projects[0])),
      id: 'proj-2',
      name: 'Second Villa',
      sourceInvoiceId: 'invoice-2'
    });
    state = hydrateState(state);
    remoteData = hydrateState(JSON.parse(JSON.stringify(state)));

    customerPaymentRows = [];
    const cpHtml = bookkeepingCustomerPaymentForm(state.bookkeeping);
    const defaultRowCount = customerPaymentRows.length;
    const hasWorkspace = cpHtml.includes('class="bulk-expense-workspace"')
      && cpHtml.includes('data-customer-payment-rows')
      && cpHtml.includes('data-customer-payment-sidebar')
      && cpHtml.includes('class="bulk-expense-footer"')
      && cpHtml.includes('data-book-combo-input');
    const hasFrequent = /bulk-quick-bar|Frequent/i.test(cpHtml);
    const rowsIndex = cpHtml.indexOf('data-customer-payment-rows');
    const toolbarIndex = cpHtml.indexOf('customer-payment-toolbar bulk-expense-toolbar');
    const submitIndex = cpHtml.indexOf('data-customer-payment-submit');
    const cpRowSlice = cpHtml.slice(rowsIndex, toolbarIndex);
    const cpDateIdx = cpRowSlice.indexOf('name="date"');
    const cpAmountIdx = cpRowSlice.indexOf('name="amount"');
    const cpProjectIdx = cpRowSlice.indexOf('name="projectId"');
    const cpAccountIdx = cpRowSlice.indexOf('name="accountId"');
    const cpAmountBeforeProject = cpDateIdx > 0 && cpAmountIdx > cpDateIdx && cpProjectIdx > cpAmountIdx && cpAccountIdx > cpProjectIdx;
    const cpProjectNextFocus = cpRowSlice.includes('data-next-focus="select[name=&quot;accountId&quot;], select[name=&quot;mode&quot;]"');

    // Row actions (+5, duplicate, remove, clear)
    handleAction({ dataset: { action: 'customer-payment-add-five' } });
    const afterAddFive = customerPaymentRows.length;
    customerPaymentRows[0].amount = '500';
    handleAction({ dataset: { action: 'customer-payment-copy-row', rowId: customerPaymentRows[0].id } });
    const copiedAmount = customerPaymentRows[1].amount;
    handleAction({ dataset: { action: 'customer-payment-remove-row', rowId: customerPaymentRows[1].id } });
    const afterRemove = customerPaymentRows.length;
    handleAction({ dataset: { action: 'customer-payment-clear' } });
    const afterClear = customerPaymentRows.length;

    // Live balance preview & Owner account mode sync
    const sidebar = { innerHTML: '' };
    const submitBtn = { textContent: '' };
    const rowData = [
      { id: 'cp1', date: '2025-01-12', projectId: state.projects[0].id, amount: '450', accountId: 'bank1', mode: 'Bank Transfer', description: 'UTR 111' },
      { id: 'cp2', date: '2025-01-13', projectId: 'proj-2', amount: '250.50', accountId: 'cash', mode: 'Cash', description: 'Cash receipt' },
      { id: 'cp3', date: '2025-01-14', projectId: 'proj-2', amount: '100', accountId: 'bank1', mode: 'UPI', description: 'Owner test' },
      { id: 'cp4', date: '2025-01-14', projectId: '', amount: '', accountId: 'bank2', mode: 'UPI', description: '' }
    ];
    const row3Controls = {
      mode: Object.assign(new HTMLSelectElement(), { name: 'mode', value: BOOK_OWNER_MODE }),
      accountId: Object.assign(new HTMLSelectElement(), { name: 'accountId', value: 'bank1', disabled: false })
    };
    const makeRowNode = (row, idx) => ({
      dataset: { customerPaymentRow: row.id },
      querySelector(sel) {
        if (idx === 2 && sel === '[name="mode"]') return row3Controls.mode;
        if (idx === 2 && sel === '[name="accountId"]') return row3Controls.accountId;
        const m = sel.match(/\\[name="([^"]+)"\\]/);
        return m ? { value: row[m[1]] ?? '' } : null;
      }
    });
    const rowNodes = rowData.map((r, i) => makeRowNode(r, i));
    const formMock = {
      dataset: { bookkeepingForm: 'customer-payment' },
      querySelectorAll: (sel) => sel === '[data-customer-payment-row]' ? rowNodes : [],
      querySelector: (sel) => sel === '[data-customer-payment-submit]' ? submitBtn : null,
      closest: () => ({ querySelector: (sel) => sel === '[data-customer-payment-sidebar]' ? sidebar : null })
    };
    row3Controls.mode.closest = (sel) => sel === '[data-customer-payment-row]' ? rowNodes[2] : formMock;
    updateOwnerPaymentSelection(formMock, row3Controls.mode);
    const ownerSynced = row3Controls.accountId.value === BOOK_OWNER_ACCOUNT_ID && row3Controls.accountId.disabled === true;
    const livePreviewHtml = sidebar.innerHTML;
    const liveSubmitText = submitBtn.textContent;

    const beforeData = bookkeepingData(state, period, '2025-01-31');
    const saved = await saveBookkeepingCustomerPayment(formMock);
    const afterData = bookkeepingData(state, period, '2025-01-31');

    return JSON.stringify({
      defaultRowCount,
      hasWorkspace,
      hasFrequent,
      buttonsAtBottom: rowsIndex > 0 && toolbarIndex > rowsIndex && submitIndex > toolbarIndex,
      cpAmountBeforeProject,
      cpProjectNextFocus,
      afterAddFive,
      copiedAmount,
      afterRemove,
      afterClear,
      ownerSynced,
      livePreviewHtml,
      liveSubmitText,
      saved,
      lastMessage,
      bank1Delta: afterData.balances.get('bank1') - beforeData.balances.get('bank1'),
      cashDelta: afterData.balances.get('cash') - beforeData.balances.get('cash'),
      collectionsDelta: afterData.collectionsCents - beforeData.collectionsCents,
      ownerWithdrawalDelta: afterData.ownerWithdrawalCents - beforeData.ownerWithdrawalCents,
      resetDraftBlank: customerPaymentRows.length === 1 && !customerPaymentRows[0].amount
    });
  })()`, context));

  assert.equal(result.defaultRowCount, 1);
  assert.equal(result.hasWorkspace, true);
  assert.equal(result.hasFrequent, false);
  assert.equal(result.buttonsAtBottom, true);
  assert.equal(result.cpAmountBeforeProject, true);
  assert.equal(result.cpProjectNextFocus, true);
  assert.equal(result.afterAddFive, 6);
  assert.equal(result.copiedAmount, '500');
  assert.equal(result.afterRemove, 6);
  assert.equal(result.afterClear, 1);
  assert.equal(result.ownerSynced, true);
  assert.match(result.livePreviewHtml, /3 payments<\/strong> · Total <strong>\+₹800\.50/);
  assert.match(result.livePreviewHtml, /\+₹450\.00/);
  assert.match(result.livePreviewHtml, /\+₹250\.50/);
  assert.match(result.livePreviewHtml, /Owner account:[\s\S]*₹100\.00 retained personally/);
  assert.equal(result.liveSubmitText, 'Record 3 customer payments (₹800.50)');
  assert.equal(result.saved, true, result.lastMessage);
  assert.equal(result.bank1Delta, 45000);
  assert.equal(result.cashDelta, 25050);
  assert.equal(result.collectionsDelta, 80050);
  assert.equal(result.ownerWithdrawalDelta, 10000);
  assert.equal(result.resetDraftBlank, true);
});

test('Add vendor bill saves, displays, corrects and validates optional bill number', async () => {
  const context = adjustmentContext();
  const result = JSON.parse(await vm.runInContext(`(async () => {
    const vendor = state.ledgerVendors[0];
    const project = state.projects[0];
    bookkeepingTab = 'vendors';
    const initialHtml = renderBookkeeping();
    const hasBillNumberInput = /data-bookkeeping-form="bill"[\\s\\S]*name="billNumber"/.test(initialHtml);

    saveVendorBill({
      reportValidity: () => true,
      values: {
        date: '2025-01-12',
        billNumber: '  INV-2025/<42>  ',
        vendorId: vendor.id,
        projectId: project.id,
        amount: '350.00',
        description: 'Plywood sheets'
      }
    });
    const created = state.bookkeeping.entries.find((e) => e.type === 'bill' && e.amountCents === 35000);
    remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
    const tableHtml = renderBookkeeping();
    const reportHtml = renderBookkeepingReport('project-costs', period);

    await correctVendorBill({
      reportValidity: () => true,
      values: {
        billId: created.id,
        date: '2025-01-12',
        billNumber: 'INV-2025/42-REV',
        vendorId: vendor.id,
        projectId: project.id,
        amount: '350.00',
        description: 'Plywood sheets',
        reason: 'Fixed bill number'
      }
    });
    const afterCorrectionHtml = renderBookkeeping();

    saveVendorBill({
      reportValidity: () => true,
      values: {
        date: '2025-01-12',
        billNumber: 'X'.repeat(81),
        vendorId: vendor.id,
        projectId: project.id,
        amount: '100',
        description: 'Too long'
      }
    });
    const tooLongToast = lastMessage;

    let nonBillRejected = false;
    try {
      normalizeBookkeeping({
        ...state.bookkeeping,
        entries: [...state.bookkeeping.entries, { ...state.bookkeeping.entries.find((e) => e.type === 'transfer'), id: 'bad-bill-no', billNumber: 'B1' }]
      });
    } catch {
      nonBillRejected = true;
    }

    return JSON.stringify({
      hasBillNumberInput,
      savedBillNumber: created?.billNumber,
      tableHtml,
      reportHtml,
      afterCorrectionHtml,
      tooLongToast,
      nonBillRejected
    });
  })()`, context));

  assert.equal(result.hasBillNumberInput, true);
  assert.equal(result.savedBillNumber, 'INV-2025/<42>');
  assert.match(result.tableHtml, /<th[^>]*>Bill no\.<\/th>/);
  assert.match(result.tableHtml, /data-mobile-label="Bill no\.">INV-2025\/&lt;42&gt;<\/td>/);
  assert.match(result.reportHtml, /Bill INV-2025\/&lt;42&gt; · Plywood sheets/);
  assert.match(result.afterCorrectionHtml, /data-mobile-label="Bill no\.">INV-2025\/42-REV<\/td>/);
  assert.match(result.afterCorrectionHtml, /Bill INV-2025\/&lt;42&gt;[\s\S]*Fixed bill number/);
  assert.match(result.tooLongToast, /valid bill date, bill number/i);
  assert.equal(result.nonBillRejected, true);
});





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
  assert.deepEqual(result.site, ['lead', 'progress', 'share']);
  assert.match(result.home, /class="phone-home"/);
  assert.match(result.home, /data-action="phone-quick" data-quick="progress"/);
  assert.match(result.home, /data-action="edit-lead" data-lead-id="[^"]+"[^]*Overdue Lead[^]*is-overdue/);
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
    state.bookkeeping = normalizeBookkeeping({version:1, openingDate:'2025-01-01', currency:state.settings.currency,
      accounts:[{id:'bank1',name:'Bank 1',openingCents:10000},{id:'bank2',name:'Bank 2',openingCents:0},{id:'cash',name:'Cash',openingCents:5000}], entries:[]});
    saveState = () => true;
    let remembered = '';
    localStorage.setItem = (key, value) => { remembered = value; };
    const form = new TestForm();
    form.dataset = {phoneQuick:'expense', bookkeepingForm:'entry'};
    values = {entryKind:'expense', ledgerAccountId: ledger.id, accountId:'cash', amount:'12.50', date: localDateString()};
    const html = renderPhoneQuickForm('expense');
    return submitPhoneQuickForm(form).then((saved) => {
      const entry = state.bookkeeping.entries.at(-1);
      return JSON.stringify({saved, type: entry.type, amount: entry.amountCents, account: entry.accountId, ledger: entry.ledgerAccountId === ledger.id, remembered, html});
    });
  })()`, context));
  assert.equal(result.saved, true);
  assert.deepEqual([result.type, result.amount, result.account, result.ledger], ['expense', 1250, 'cash', true]);
  assert.equal(result.remembered, 'cash');
  assert.match(result.html, /data-bookkeeping-form="entry"[^]*name="entryKind" value="expense"[^]*More details/);
});

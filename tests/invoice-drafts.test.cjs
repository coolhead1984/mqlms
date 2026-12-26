'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function appContext() {
  const storage = new Map();
  class Form {
    reportValidity() { return true; }
    querySelectorAll() { return []; }
  }
  const form = new Form();
  const page = {
    classList: { toggle() {}, add() {}, remove() {} },
    lastChild: {}, innerHTML: '',
    querySelector: () => null,
    querySelectorAll: () => []
  };
  const context = vm.createContext({
    document: {
      getElementById: (id) => id === 'invoiceEditorForm' ? form : page,
      querySelectorAll: () => [],
      addEventListener() {},
      body: { append() {} },
      createElement() {
        return {
          listeners: {},
          addEventListener(name, callback) { this.listeners[name] = callback; },
          showModal() { context.lastDialog = this; },
          close() { this.listeners.close?.(); },
          remove() {}
        };
      }
    },
    window: { addEventListener() {}, setTimeout() {}, clearTimeout() {} },
    navigator: { onLine: true },
    localStorage: {
      getItem: (key) => storage.get(key) || null,
      setItem: (key, value) => storage.set(key, value)
    },
    HTMLFormElement: Form,
    CSS: { escape: (value) => value }, URL, console
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8'), context);
  vm.runInContext(`
    showView = () => {};
    showToast = (message) => { lastMessage = message; };
    setDriveStatus = () => {};
    let lastMessage = '';
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    driveAccountEmail = 'admin@example.com';
    const invoice = state.invoices[0];
    state.currentInvoiceId = invoice.id;
    currentView = 'invoice';
    beginInvoiceEdit(invoice);
    let formDraft = JSON.parse(JSON.stringify(invoiceDraftSnapshot));
    formDraft.issueDateInput = '01/01/2026';
    formDraft.issueDate = '2026-01-01';
    readInvoiceDraftSnapshot = () => JSON.parse(JSON.stringify(formDraft));
    invoiceEditBaseline = JSON.parse(JSON.stringify(formDraft));
  `, context);
  return context;
}

test('save as draft leaves issued invoice, payments and versions unchanged and survives hydration', () => {
  const context = appContext();
  vm.runInContext(`
    const original = JSON.stringify({ snapshot: invoice.snapshot, payments: invoice.payments, versions: invoice.versions });
    formDraft.clientName = 'Unfinished edit';
    formDraft.issueDate = '';
    formDraft.issueDateInput = '31/02/2026';
    formDraft.items[0].name = '';
    leaveInvoiceEditor(() => {});
    lastDialog.listeners.click({ target: { closest: () => ({ dataset: { choice: 'draft' } }) } });
  `, context);
  assert.equal(vm.runInContext('JSON.stringify({ snapshot: invoice.snapshot, payments: invoice.payments, versions: invoice.versions }) === original', context), true);
  assert.equal(vm.runInContext('invoice.editDraft.snapshot.issueDateInput', context), '31/02/2026');
  assert.equal(vm.runInContext('invoice.editDraft.snapshot.items[0].name', context), '');
  assert.equal(vm.runInContext('hydrateState(JSON.parse(JSON.stringify(state))).invoices.find((item) => item.id === invoice.id).editDraft.snapshot.clientName', context), 'Unfinished edit');
});

test('invalid contact edits can be drafted but cannot replace the issued invoice', () => {
  const context = appContext();
  vm.runInContext(`
    const original = JSON.stringify(invoice.snapshot);
    formDraft.clientName = 'Mr. ';
    formDraft.clientPhone = '12abc';
    saveInvoiceEdits();
  `, context);
  assert.equal(vm.runInContext('JSON.stringify(invoice.snapshot) === original', context), true);
  assert.match(vm.runInContext('lastMessage', context), /name/);
  assert.equal(vm.runInContext('finishInvoiceDraft()', context), true);
  assert.equal(vm.runInContext('invoice.editDraft.snapshot.clientPhone', context), '12abc');
  assert.equal(vm.runInContext('invoice.snapshot.clientPhone', context), vm.runInContext('JSON.parse(original).clientPhone', context));
});

test('discard edits leaves an existing saved draft and issued invoice intact', () => {
  const context = appContext();
  vm.runInContext(`
    formDraft.clientName = 'Draft';
    finishInvoiceDraft();
    const saved = invoice.editDraft.id;
    invoiceEditDraftId = saved;
    invoiceEditBaseline = JSON.parse(JSON.stringify(formDraft));
    formDraft.clientName = 'Discarded edit';
    leaveInvoiceEditor(() => {});
    lastDialog.listeners.click({ target: { closest: () => ({ dataset: { choice: 'discard' } }) } });
  `, context);
  assert.equal(vm.runInContext('invoice.editDraft.snapshot.clientName', context), 'Draft');
  assert.notEqual(vm.runInContext('invoice.snapshot.clientName', context), 'Discarded edit');
});

test('draft merging keeps the current invoice and detects divergent drafts', () => {
  const context = appContext();
  vm.runInContext(`
    formDraft.clientName = 'Draft edit';
    finishInvoiceDraft();
    const local = hydrateState(JSON.parse(JSON.stringify(state)));
    const remote = hydrateState(JSON.parse(JSON.stringify(state)));
    const remoteInvoice = remote.invoices.find((item) => item.id === invoice.id);
    remoteInvoice.snapshot.clientName = 'Issued change';
    remoteInvoice.updatedAt = '9999-12-31T23:59:59.999Z';
    remoteInvoice.payments.push({ id: 'later-payment', amount: 5, date: '2026-01-01', mode: 'Cash' });
    remoteInvoice.editDraft = null;
    const combined = mergeDriveData(local, remote).invoices.find((item) => item.id === invoice.id);
    const firstDraft = invoice.editDraft;
    const removed = { id: 'removed', ancestors: [...firstDraft.ancestors, firstDraft.id], baseVersionId: firstDraft.baseVersionId, deleted: true, snapshot: null };
    const other = { ...firstDraft, id: 'other', ancestors: [] };
  `, context);
  assert.equal(vm.runInContext('combined.snapshot.clientName', context), 'Issued change');
  assert.equal(vm.runInContext("combined.payments.some((payment) => payment.id === 'later-payment')", context), true);
  assert.equal(vm.runInContext('combined.editDraft.snapshot.clientName', context), 'Draft edit');
  assert.equal(vm.runInContext('mergeInvoiceDraft(firstDraft, removed, invoice.number).deleted', context), true);
  assert.throws(() => vm.runInContext('mergeInvoiceDraft(firstDraft, other, invoice.number)', context), /conflicting drafts/);
  assert.throws(() => vm.runInContext("mergeInvoiceDraft(firstDraft, {...firstDraft, snapshot:{...firstDraft.snapshot, clientName:'Different'}}, invoice.number)", context), /conflicting draft data/);
});

test('a stale draft cannot replace a newer issued invoice', () => {
  const context = appContext();
  vm.runInContext(`
    formDraft.clientName = 'Draft';
    invoice.currentVersionId = 'new-version';
    saveInvoiceEdits();
  `, context);
  assert.notEqual(vm.runInContext('invoice.snapshot.clientName', context), 'Draft');
  assert.match(vm.runInContext('lastMessage', context), /changed since editing began/);
});

test('a remote issued version blocks uploading an invoice edit even if the local timestamp wins', () => {
  const context = appContext();
  vm.runInContext(`
    const remote = hydrateState(JSON.parse(JSON.stringify(state)));
    const remoteInvoice = remote.invoices.find((item) => item.id === invoice.id);
    remoteInvoice.currentVersionId = 'remote-version';
    remoteInvoice.updatedAt = '2020-01-01T00:00:00.000Z';
    invoice.currentVersionId = 'local-version';
    invoice.updatedAt = '9999-12-31T23:59:59.999Z';
    invoiceEditRecovery[invoice.id] = {
      account: driveAccountEmail, baseVersionId: invoiceEditBaseVersionId,
      pendingInvoiceVersionId: 'local-version'
    };
    const merged = mergeDriveData(state, remote);
  `, context);
  assert.equal(vm.runInContext('merged.invoices.find((entry) => entry.id === invoice.id).currentVersionId', context), 'local-version');
  assert.throws(() => vm.runInContext('verifyPendingInvoiceChanges(state, merged, remote)', context), /issued invoice changed elsewhere/);
});

test('failed state persistence keeps the editor open without changing the issued invoice', () => {
  const context = appContext();
  vm.runInContext(`
    const originalInvoice = JSON.stringify(invoice);
    formDraft.clientName = 'Unstored edit';
    saveState = () => false;
    saveInvoiceEdits();
  `, context);
  assert.equal(vm.runInContext('JSON.stringify(invoice) === originalInvoice', context), true);
  assert.equal(vm.runInContext('editingInvoiceId === invoice.id', context), true);
  assert.equal(vm.runInContext('invoiceEditRecovery[invoice.id].pendingInvoiceVersionId', context), undefined);
});

test('discarding later edits retains a pending invoice upload recovery copy', () => {
  const context = appContext();
  vm.runInContext(`
    const savedSnapshot = JSON.parse(JSON.stringify(formDraft));
    invoiceEditRecovery[invoice.id] = {
      account: driveAccountEmail, pendingInvoiceVersionId: 'pending',
      pendingSnapshot: savedSnapshot, snapshot: savedSnapshot
    };
    formDraft.clientName = 'Discarded edit';
    leaveInvoiceEditor(() => {});
    lastDialog.listeners.click({ target: { closest: () => ({ dataset: { choice: 'discard' } }) } });
  `, context);
  assert.equal(vm.runInContext('invoiceEditRecovery[invoice.id].pendingInvoiceVersionId', context), 'pending');
  assert.equal(vm.runInContext('invoiceEditRecovery[invoice.id].snapshot.clientName', context),
    vm.runInContext('savedSnapshot.clientName', context));
});

test('draft backup failure prevents changing the issued invoice and Drive draft', () => {
  const context = appContext();
  vm.runInContext(`
    formDraft.clientName = 'Unstored edit';
    localStorage.setItem = () => { throw new Error('disk full'); };
  `, context);
  assert.equal(vm.runInContext('finishInvoiceDraft()', context), false);
  assert.equal(vm.runInContext('invoice.editDraft', context), null);
  assert.match(vm.runInContext('lastMessage', context), /disk full/);
});

test('invoice catalog selection fills the invoiced package without changing the issued invoice', () => {
  const context = appContext();
  vm.runInContext(`
    const lineId = formDraft.items[0].id;
    const item = state.settings.items.find((entry) => entry.name === 'Wall unit');
    chooseCatalogItem(lineId, item.id);
  `, context);
  assert.equal(vm.runInContext('invoiceDraftItems[0].name', context), 'Wall unit');
  assert.equal(vm.runInContext('invoiceDraftItems[0].rates.silver', context), 1400);
  assert.notEqual(vm.runInContext('invoice.snapshot.items[0].name', context), 'Wall unit');
});

test('drag reordering moves a line to either side without losing other lines', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const lines = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
    reorderLines(lines, 'a', 'd', true);
    reorderLines(lines, 'd', 'b', false);
    const unchanged = reorderLines(lines, 'b', 'b', true);
    return JSON.stringify({ ids: lines.map((line) => line.id), unchanged });
  })()`, context));
  assert.deepEqual(result.ids, ['d', 'b', 'c', 'a']);
  assert.equal(result.unchanged, false);
});

test('dropping invoice lines preserves current form values and does not change the issued invoice', () => {
  const context = appContext();
  vm.runInContext(`
    const originalInvoice = JSON.stringify(invoice);
    formDraft.clientName = 'In progress';
    formDraft.items = [
      { id: 'a', type: 'item', name: 'A' },
      { id: 'b', type: 'header', title: 'Room' },
      { id: 'c', type: 'item', name: 'C' }
    ];
    dropLine({ view: 'invoice', id: 'a' }, 'c', true);
  `, context);
  assert.equal(vm.runInContext('invoiceDraftSnapshot.clientName', context), 'In progress');
  assert.equal(vm.runInContext("invoiceDraftItems.map((item) => item.id).join(',')", context), 'b,c,a');
  assert.equal(vm.runInContext('JSON.stringify(invoice) === originalInvoice', context), true);
});

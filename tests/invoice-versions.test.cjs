'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function appContext() {
  class Form {
    reportValidity() { return true; }
    querySelectorAll() { return []; }
  }
  const form = new Form();
  const element = { classList: { toggle() {}, add() {}, remove() {} }, lastChild: {}, innerHTML: '', querySelectorAll: () => [] };
  const context = vm.createContext({
    document: {
      getElementById: (id) => id === 'invoiceEditorForm' ? form : element,
      querySelectorAll: () => [],
      addEventListener() {}
    },
    window: { addEventListener() {}, setTimeout() {}, clearTimeout() {} },
    navigator: { onLine: true },
    localStorage: { getItem: () => null, setItem() {} },
    HTMLFormElement: Form,
    URL,
    console
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8'), context);
  vm.runInContext(`
    saveState = () => true;
    showView = () => {};
    showToast = () => {};
    const data = makeDefaultState();
    data.customers = [{ id: 'customer-1', name: 'Client', phone: '1234567890' }];
    data.invoices = [{
      id: 'invoice-1', quoteId: 'quote-1', number: 'INV-0001',
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      snapshot: {
        customerId: 'customer-1', clientName: 'Client', clientPhone: '1234567890',
        presentationPackageId: 'silver', packageId: 'silver',
        items: [{ id: 'item-1', type: 'item', name: 'Work', quantity: 1, pricingBasis: 'piece', sft: 1,
          rate: 100, rates: { silver: 100, gold: 100, platinum: 100 } }]
      },
      payments: [{ id: 'payment-1', amount: 25, date: '2026-01-02', mode: 'Cash' }]
    }];
    state = hydrateState(data);
    editingInvoiceId = 'invoice-1';
    let draft = JSON.parse(JSON.stringify(state.invoices[0].snapshot));
    const realReadInvoiceDraftSnapshot = readInvoiceDraftSnapshot;
    readInvoiceDraftSnapshot = () => draft;
  `, context);
  return context;
}

test('invoice edits retain immutable versions without duplicating unchanged saves', () => {
  const context = appContext();
  const result = vm.runInContext(`(() => {
    saveInvoiceEdits();
    const unchanged = state.invoices[0].versions.length;
    editingInvoiceId = 'invoice-1';
    draft.items[0].rate = 150;
    draft.items[0].rates.silver = 150;
    saveInvoiceEdits();
    const invoice = state.invoices[0];
    return JSON.stringify({
      unchanged,
      rates: invoice.versions.map((version) => version.snapshot.items[0].rate),
      current: invoice.snapshot.items[0].rate,
      received: invoicePaymentTotals(invoice).received,
      due: invoicePaymentTotals(invoice).due,
      statement: renderCustomerStatement(state.customers[0])
    });
  })()`, context);
  const parsed = JSON.parse(result);
  assert.equal(parsed.unchanged, 1);
  assert.deepEqual(parsed.rates, [100, 150]);
  assert.equal(parsed.current, 150);
  assert.equal(parsed.received, 25);
  assert.equal(parsed.due, 125);
  assert.match(parsed.statement, /Historical total/);
  assert.match(parsed.statement, /Current version 2/);
});

test('invoice signature selection is read from the form and preserved per version', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state.settings.authorizedSignatureImage = 'data:image/png;base64,b25l';
    state.settings.authorizedSignatureImage2 = 'data:image/png;base64,dHdv';
    globalThis.FormData = class {
      has() { return false; }
      get(key) { return key === 'signatureImage' ? '2' : ''; }
    };
    const fromForm = realReadInvoiceDraftSnapshot().signatureImage;
    draft.signatureImage = fromForm;
    saveInvoiceEdits();
    const restored = hydrateState(JSON.parse(JSON.stringify(state))).invoices[0];
    const first = renderQuotationPaper(restored.versions[0].snapshot, true, false);
    const second = renderQuotationPaper(restored.snapshot, true, true, restored);
    editingInvoiceId = 'invoice-1';
    draft = JSON.parse(JSON.stringify(restored.snapshot));
    draft.signatureImage = '1';
    saveInvoiceEdits();
    return JSON.stringify({fromForm, first, second, versions: state.invoices[0].versions.map((version) => version.snapshot.signatureImage || '1'),
      current: state.invoices[0].snapshot.signatureImage || '1'});
  })()`, context));
  assert.equal(result.fromForm, '2');
  assert.match(result.first, /data:image\/png;base64,b25l/);
  assert.match(result.second, /data:image\/png;base64,dHdv/);
  assert.deepEqual(result.versions, ['1', '2', '1']);
  assert.equal(result.current, '1');
});

test('invoice escalation contacts can be reassigned without rewriting historical versions', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const first = {roleId:'r1',role:'Site Engineer',employeeId:'e1',name:'Alex',phone:'1234567890'};
    state.invoices[0].snapshot.escalation = [first];
    state.invoices[0].versions[0].snapshot.escalation = [first];
    state.settings.invoiceTeam = {revision:'team',ancestors:[],roles:[{id:'r1',name:'Site Engineer'}],
      employees:[{id:'e2',name:'Blair',phone:'0987654321'}]};
    document.getElementById('invoiceEditorForm').querySelectorAll = (selector) => selector === '[data-escalation-role]'
      ? [{dataset:{escalationRole:'r1'},value:'e2'}] : [];
    globalThis.FormData = class { has() { return false; } get() { return ''; } };
    const assignment = realReadInvoiceDraftSnapshot().escalation;
    draft.escalation = assignment;
    saveInvoiceEdits();
    const restored = hydrateState(JSON.parse(JSON.stringify(state))).invoices[0];
    return JSON.stringify(restored.versions.map((version) => version.snapshot.escalation[0]));
  })()`, context));
  assert.equal(result[0].name, 'Alex');
  assert.equal(result[1].name, 'Blair');
  assert.equal(result[1].phone, '0987654321');
});

test('invoice payment process allocates exact rounded totals and remains versioned after edits', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const process = {title:'Project Crew Process',milestones:[
      {id:'p1',code:'P1',description:'Start',basisPoints:2500},
      {id:'p2',code:'P2',description:'Finish',basisPoints:7500}]};
    state.invoices[0].snapshot.invoiceProcess = process;
    state.invoices[0].versions[0].snapshot.invoiceProcess = process;
    draft.invoiceProcess = process;
    draft.taxRate = 18;
    saveInvoiceEdits();
    const restored = hydrateState(JSON.parse(JSON.stringify(state))).invoices[0];
    const amounts = restored.versions.map((version) => invoiceProcessAmounts(version.snapshot).map((row) => row.cents));
    const fractional = JSON.parse(JSON.stringify(restored.versions[0].snapshot));
    fractional.items[0].rate = 1.005;
    fractional.items[0].rates.silver = 1.005;
    fractional.invoiceProcess.milestones = [
      {id:'a',code:'P1',description:'A',basisPoints:3333},
      {id:'b',code:'P2',description:'B',basisPoints:3333},
      {id:'c',code:'P3',description:'C',basisPoints:3334}];
    return JSON.stringify({amounts, fractional:invoiceProcessAmounts(fractional).map((row) => row.cents)});
  })()`, context));
  assert.deepEqual(result.amounts, [[2500, 7500], [2950, 8850]]);
  assert.deepEqual(result.fractional, [34, 33, 34]);
});

test('legacy invoices retain their current snapshot and survive hydration', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const invoice = state.invoices[0];
    draft.items[0].name = 'Additional work';
    saveInvoiceEdits();
    const restored = hydrateState(JSON.parse(JSON.stringify(state))).invoices[0];
    return JSON.stringify({ firstDate: invoice.versions[0].recordedAt,
      names: restored.versions.map((version) => version.snapshot.items[0].name),
      current: restored.currentVersionId === invoice.currentVersionId });
  })()`, context));
  assert.equal(result.firstDate, '');
  assert.deepEqual(result.names, ['Work', 'Additional work']);
  assert.equal(result.current, true);
});

test('customer statement filters each row by date and keeps current invoice balances', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state.invoices[0].issueDate = '2026-01-01';
    state.invoices[0].payments.push({id:'later',amount:10,date:'2026-03-01',mode:'Cash'});
    customerStatementPeriod = {preset:'custom',start:'2026-01-01',end:'2026-01-31'};
    const filtered = renderCustomerStatement(state.customers[0]);
    customerStatementPeriod = {preset:'all',start:'',end:''};
    return JSON.stringify({filtered, all:renderCustomerStatement(state.customers[0])});
  })()`, context));
  assert.match(result.filtered, /Current version 1/);
  assert.match(result.filtered, /Due ₹65\.00/);
  assert.match(result.filtered, /25\.00/);
  assert.doesNotMatch(result.filtered, /10\.00/);
  assert.match(result.all, /10\.00/);
});

test('historical versions stay with their original customer after reassignment', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state.customers.push({ id: 'customer-2', name: 'Other', phone: '2345678901' });
    draft.customerId = 'customer-2';
    draft.clientName = 'Other';
    draft.clientPhone = '2345678901';
    saveInvoiceEdits();
    return JSON.stringify({
      original: renderCustomerStatement(state.customers[0]),
      current: renderCustomerStatement(state.customers[1])
    });
  })()`, context));
  assert.match(result.original, /Invoice version/);
  assert.doesNotMatch(result.original, /Current version/);
  assert.match(result.current, /Current version 2/);
  assert.match(result.current, /Payment/);
});

test('Drive merge retains distinct versions and rejects conflicting version data', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const local = hydrateState(JSON.parse(JSON.stringify(state)));
    const remote = hydrateState(JSON.parse(JSON.stringify(state)));
    const branch = JSON.parse(JSON.stringify(remote.invoices[0].versions[0]));
    branch.id = 'other-version';
    branch.snapshot.items[0].name = 'Other work';
    remote.invoices[0].versions.push(branch);
    const merged = mergeDriveData(local, remote);
    remote.invoices[0].versions[0].snapshot.items[0].name = 'Conflict';
    let rejected = false;
    try { mergeDriveData(local, remote); } catch (error) { rejected = /conflicting version history/.test(error.message); }
    return JSON.stringify({ count: merged.invoices[0].versions.length, rejected });
  })()`, context));
  assert.equal(result.count, 2);
  assert.equal(result.rejected, true);
});

'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function appContext() {
  const handlers = {};
  const storage = new Map();
  const page = {
    classList: { toggle() {}, add() {}, remove() {} },
    lastChild: {},
    innerHTML: '',
    querySelector: () => null,
    querySelectorAll: () => []
  };
  class Element {}
  class Input extends Element {}
  const document = {
    getElementById: () => page,
    querySelectorAll: () => [],
    addEventListener: (name, callback) => { handlers[name] = callback; },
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
  };
  const context = vm.createContext({
    document, HTMLElement: Element, HTMLInputElement: Input,
    window: { addEventListener() {}, setTimeout() {}, clearTimeout() {}, confirm: () => true },
    navigator: { onLine: true },
    localStorage: {
      getItem: (key) => storage.get(key) || null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key)
    },
    CSS: { escape: (value) => value }, URL, console, handlers
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8'), context);
  vm.runInContext(`
    showView = () => {};
    showToast = (message) => { lastMessage = message; };
    setDriveStatus = () => {};
    hasPermission = () => true;
    let lastMessage = '';
  `, context);
  return context;
}

function editContext() {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    const savedQuote = {
      id: 'q1', number: '001', status: 'saved', issueDate: '2026-01-30',
      validityDays: 30, clientName: 'Original', items: [],
      updatedAt: '2026-01-01T00:00:00.000Z', updatedBy: '', updatedByEmail: ''
    };
    state.quotes = [savedQuote];
    state.currentQuoteId = 'q1';
    currentView = 'builder';
    driveAccountEmail = 'admin@example.com';
    beginQuoteEdit('q1');
  `, context);
  return context;
}

test('bulk select all excludes protected rows and keeps the selected count accurate', () => {
  const context = appContext();
  vm.runInContext(`
    currentView = 'invoices';
    const selectable = [{ checked: false }, { checked: false }];
    const protectedRow = { checked: false, disabled: true };
    const selectAll = new HTMLInputElement();
    selectAll.dataset = { bulkSelectAll: 'invoices' };
    selectAll.checked = true;
    const counter = { textContent: '' };
    const button = { disabled: true };
    pageContent.querySelectorAll = () => selectable;
    pageContent.querySelector = (selector) => selector.includes('select-all') ? selectAll
      : selector.includes('bulk-count') ? counter : button;
    handlers.change({ target: selectAll });
  `, context);
  assert.equal(vm.runInContext('selectable.every((input) => input.checked)', context), true);
  assert.equal(vm.runInContext('protectedRow.checked', context), false);
  assert.equal(vm.runInContext('counter.textContent', context), '2 selected');
  assert.equal(vm.runInContext('button.disabled', context), false);
  vm.runInContext('selectable[0].checked = false; refreshBulkSelection("invoices");', context);
  assert.equal(vm.runInContext('counter.textContent', context), '1 selected');
  assert.equal(vm.runInContext('selectAll.indeterminate', context), true);
});

test('dates use DD/MM/YYYY, reject impossible dates, and calculate validity across months', () => {
  const context = appContext();
  assert.equal(vm.runInContext("parseDisplayDate('29/02/2024')", context), '2024-02-29');
  assert.equal(vm.runInContext("parseDisplayDate('29/02/2025')", context), null);
  assert.equal(vm.runInContext("parseDisplayDate('2026-03-01')", context), null);
  assert.equal(vm.runInContext("formatDate(quoteValidityDate({ issueDate: '2026-01-30', validityDays: 30 }))", context), '01/03/2026');
});

test('person details require a real name and exactly ten digits, with optional titles', () => {
  const context = appContext();
  for (const [name, phone, valid] of [
    ['', '1234567890', false], ['Mr.   ', '1234567890', false],
    ['Alice', '123456789', false], ['Alice', '12345678901', false],
    ['Alice', '123456789a', false], ['Alice', ' 1234567890', false],
    ['Alice', '1234567890', true], ['Ms. Alice', '1234567890', true]
  ]) {
    context.testName = name;
    context.testPhone = phone;
    assert.equal(vm.runInContext('validatePersonDetails(testName, testPhone)', context), valid);
  }
  assert.equal(vm.runInContext("joinPersonName('Mrs.', 'Alice')", context), 'Mrs. Alice');
  assert.equal(vm.runInContext("splitPersonName('Mrs. Alice').name", context), 'Alice');
  assert.equal(vm.runInContext("splitPersonName('Alice').title", context), '');
  assert.match(vm.runInContext("customerFields({ name: 'Dr. Alice', phone: '1234567890' })", context), /value="Dr\." selected/);
  assert.equal(vm.runInContext("selectedPersonTitle({ value: 'Mr.', dataset: { originalTitle: 'mr' } })", context), 'mr');
  assert.equal(vm.runInContext("selectedPersonTitle({ value: 'Dr.', dataset: { originalTitle: 'mr' } })", context), 'Dr.');
});

test('phone inputs reject typed or pasted non-digits without changing legacy values', () => {
  const context = appContext();
  vm.runInContext(`
    const phone = new HTMLInputElement();
    phone.dataset = { phoneInput: '' };
    phone.value = '+1 202 555 0101';
    let prevented = false;
    handlers.beforeinput({ target: phone, inputType: 'insertText', data: 'a', preventDefault() { prevented = true; } });
  `, context);
  assert.equal(vm.runInContext('prevented', context), true);
  assert.equal(vm.runInContext('phone.value', context), '+1 202 555 0101');
  vm.runInContext(`
    prevented = false;
    handlers.paste({ target: phone, clipboardData: { getData: () => '123-456' }, preventDefault() { prevented = true; } });
  `, context);
  assert.equal(vm.runInContext('prevented', context), true);
  vm.runInContext(`
    prevented = false;
    handlers.beforeinput({ target: phone, inputType: 'insertText', data: '5', preventDefault() { prevented = true; } });
  `, context);
  assert.equal(vm.runInContext('prevented', context), false);
});

test('inline customers validate details and retain their selected title', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    saveState = () => true;
    const fields = Object.fromEntries(Object.entries({
      name: ' ', title: 'Ms.', phone: '1234567890', email: '', address: '', googleLocation: ''
    }).map(([name, value]) => [name, { value, focus() {}, reportValidity() { return true; } }]));
    const container = { querySelector(selector) { return fields[selector.match(/"([^"]+)"/)[1]]; } };
  `, context);
  assert.equal(vm.runInContext('saveCustomer(container, true)', context), null);
  vm.runInContext("fields.name.value = 'Alice'; fields.phone.value = '123456789x';", context);
  assert.equal(vm.runInContext('saveCustomer(container, true)', context), null);
  vm.runInContext("fields.phone.value = '1234567890';", context);
  assert.equal(vm.runInContext('saveCustomer(container, true).name', context), 'Ms. Alice');
  assert.equal(vm.runInContext('customerDocumentFields(state.customers[0]).clientName', context), 'Ms. Alice');
});

test('quotation validation rejects invalid legacy contact details but permits incomplete drafts', () => {
  const context = editContext();
  vm.runInContext(`
    quoteEdit.quote.clientName = '  ';
    quoteEdit.quote.clientPhone = '123';
  `, context);
  assert.equal(vm.runInContext('validateForPrint(quoteEdit.quote)', context), false);
  assert.equal(vm.runInContext("finishQuoteEdit('draft')", context), true);
  assert.equal(vm.runInContext('state.quotes[0].clientPhone', context), '123');
});

test('related copies have one approved snapshot and revised drafts do not alter it', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    driveAccountEmail = 'admin@example.com';
    validateForPrint = () => true;
    const source = state.quotes[0];
    const copy = createQuote(source);
    currentView = 'builder';
    beginQuoteEdit(copy.id);
    approveQuote(copy.id);
    const approved = state.quotes.find((entry) => entry.id === copy.id);
    const originalCompany = approvedQuoteSnapshot(approved).companyDetails.companyName;
    state.settings.companyName = 'Changed studio';
    const revised = createQuote(approved);
  `, context);
  assert.equal(vm.runInContext('quoteGroupId(source) === quoteGroupId(approved) && quoteGroupId(revised) === quoteGroupId(source)', context), true);
  assert.equal(vm.runInContext('quotePageStatus(source)', context), 'Superseded');
  assert.equal(vm.runInContext('quotePageStatus(approved)', context), 'Final / Approved');
  assert.equal(vm.runInContext('quotePageStatus(revised)', context), 'Draft');
  assert.equal(vm.runInContext('approvedQuoteSnapshot(approved).companyDetails.companyName', context), vm.runInContext('originalCompany', context));
  assert.match(vm.runInContext('renderQuotationPaper(approvedQuoteSnapshot(approved))', context), /LA CASA INTERIORS/);
  assert.equal(vm.runInContext('beginQuoteEdit(approved.id)', context), false);
  assert.match(vm.runInContext('renderApprovedQuote(approved)', context), /read-only/);
  assert.match(vm.runInContext('renderQuotes()', context), /related quotations/);
  vm.runInContext(`
    state.currentQuoteId = revised.id;
    beginQuoteEdit(revised.id);
    approveQuote(revised.id);
  `, context);
  assert.equal(vm.runInContext('quotePageStatus(state.quotes.find((entry) => entry.id === revised.id))', context), 'Final / Approved');
  assert.equal(vm.runInContext('quotePageStatus(approved)', context), 'Superseded');
  assert.equal(vm.runInContext('hydrateState(JSON.parse(JSON.stringify(state))).quotes.find((entry) => entry.id === approved.id).approvals.length', context), 1);
});

test('a later edit from an older installation conflicts with the approved snapshot', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    driveAccountEmail = 'admin@example.com';
    validateForPrint = () => true;
    const source = state.quotes[0];
    currentView = 'builder';
    state.currentQuoteId = source.id;
    beginQuoteEdit(source.id);
    approveQuote(source.id);
    const approvedState = hydrateState(JSON.parse(JSON.stringify(state)));
    const stale = hydrateState(JSON.parse(JSON.stringify(state)));
    const modified = stale.quotes.find((entry) => entry.id === source.id);
    modified.approvals = [];
    modified.clientName = 'Unapproved change';
    modified.updatedAt = '9999-12-31T23:59:59.999Z';
  `, context);
  assert.throws(() => vm.runInContext('mergeDriveData(approvedState, stale)', context), /changed after approval/);
});

test('marking a related copy final warns when customer or project details differ', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    const source = state.quotes[0];
    const copy = createQuote(source);
    currentView = 'builder';
    beginQuoteEdit(copy.id);
    quoteEdit.quote.projectName = 'Different job';
    let warning = '';
    window.confirm = (message) => { warning = message; return false; };
    approveQuote(copy.id);
  `, context);
  assert.match(vm.runInContext('warning', context), /different customer or project details/);
  assert.equal(vm.runInContext('quoteGroupApproval(source).events.length', context), 0);
});

test('concurrent approvals remain visible as a conflict and can be resolved', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    driveAccountEmail = 'admin@example.com';
    validateForPrint = () => true;
    const first = state.quotes[0];
    const second = createQuote(first);
    const base = hydrateState(JSON.parse(JSON.stringify(state)));
    currentView = 'builder';
    state.currentQuoteId = first.id;
    beginQuoteEdit(first.id);
    approveQuote(first.id);
    const local = hydrateState(JSON.parse(JSON.stringify(state)));
    state = hydrateState(JSON.parse(JSON.stringify(base)));
    quoteEdit = null;
    storedQuoteEdits = {};
    state.currentQuoteId = second.id;
    beginQuoteEdit(second.id);
    approveQuote(second.id);
    const remote = hydrateState(JSON.parse(JSON.stringify(state)));
    state = mergeDriveData(local, remote);
  `, context);
  assert.equal(vm.runInContext('quoteGroupApproval(state.quotes.find((entry) => entry.id === first.id)).conflict', context), true);
  assert.equal(vm.runInContext('quotePageStatus(state.quotes.find((entry) => entry.id === second.id))', context), 'Approval conflict');
  vm.runInContext(`
    quoteEdit = null;
    storedQuoteEdits = {};
    state.currentQuoteId = first.id;
    approveQuote(first.id);
  `, context);
  assert.equal(vm.runInContext('quotePageStatus(state.quotes.find((entry) => entry.id === first.id))', context), 'Final / Approved');
  assert.equal(vm.runInContext('quotePageStatus(state.quotes.find((entry) => entry.id === second.id))', context), 'Superseded');
});

test('conflicting approvals of the same quotation require choosing a snapshot', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    driveAccountEmail = 'admin@example.com';
    validateForPrint = () => true;
    const source = state.quotes[0];
    currentView = 'builder';
    state.currentQuoteId = source.id;
    beginQuoteEdit(source.id);
    approveQuote(source.id);
    const approved = state.quotes.find((entry) => entry.id === source.id);
    const other = JSON.parse(JSON.stringify(approved.approvals[0]));
    other.id = 'other-approval';
    other.ancestors = [];
    other.snapshot.companyDetails.companyName = 'Other studio';
    approved.approvals.push(other);
  `, context);
  assert.equal(vm.runInContext('approvedQuoteSnapshot(approved)', context), null);
  assert.equal(vm.runInContext('quotePendingSynced(approved, storedQuoteEdits[approved.id].quote)', context), true);
  assert.match(vm.runInContext('renderApprovedQuote(approved)', context), /Select an approval snapshot/);
  vm.runInContext(`
    selectedQuoteApprovalId = 'other-approval';
    selectedQuoteApprovalQuoteId = approved.id;
    approveQuote(approved.id);
  `, context);
  assert.equal(vm.runInContext('quotePageStatus(state.quotes.find((entry) => entry.id === approved.id))', context), 'Final / Approved');
  assert.equal(vm.runInContext('approvedQuoteSnapshot(state.quotes.find((entry) => entry.id === approved.id)).companyDetails.companyName', context), 'Other studio');
});

test('non-final invoice creation requires confirmation and leaves the quotation unchanged when cancelled', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    const source = state.quotes[0];
    currentView = 'invoice-conversion';
    validateForPrint = () => true;
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? { value: source.packageId } : null;
    let confirmedMessage = '';
    window.confirm = (message) => { confirmedMessage = message; return false; };
    createInvoiceFromQuote(source.id);
  `, context);
  assert.equal(vm.runInContext('state.invoices.length', context), 0);
  assert.match(vm.runInContext('confirmedMessage', context), /not the selected final quotation/);
  vm.runInContext('window.confirm = () => true; createInvoiceFromQuote(source.id);', context);
  assert.equal(vm.runInContext('state.invoices.length', context), 1);
});

test('an approved single-package quotation cannot invoice a different package without revision', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    const source = state.quotes[0];
    driveAccountEmail = 'admin@example.com';
    currentView = 'builder';
    state.currentQuoteId = source.id;
    validateForPrint = () => true;
    beginQuoteEdit(source.id);
    approveQuote(source.id);
    currentView = 'invoice-conversion';
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? { value: 'gold' } : null;
    createInvoiceFromQuote(source.id);
  `, context);
  assert.equal(vm.runInContext('state.invoices.length', context), 0);
  assert.match(vm.runInContext('lastMessage', context), /valid package/);
  vm.runInContext(`
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? { value: 'silver' } : null;
    createInvoiceFromQuote(source.id);
  `, context);
  assert.equal(vm.runInContext('state.invoices.length', context), 1);
  assert.equal(vm.runInContext('state.invoices[0].snapshot.presentationPackageId', context), 'silver');
});

test('room and floor headings persist through quotation and invoice hydration', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const sample = makeSampleHistory(makeDefaultState());
    sample.quotes[0].items.unshift({ id: 'floor', type: 'header', title: 'Ground floor' },
      { id: 'room', type: 'header', headingLevel: 'room', title: 'Kitchen' });
    const hydrated = hydrateState(sample);
    const quote = hydrated.quotes.find((entry) => entry.id === sample.quotes[0].id);
    const snapshot = normalizeInvoiceSnapshot(quote, 'INV-1', hydrated.settings.packages, '', hydrated.settings);
    return JSON.stringify({ levels: quote.items.slice(0, 2).map((line) => line.headingLevel),
      snapshot: snapshot.items.slice(0, 2).map((line) => line.headingLevel), rows: renderPaperRows(quote) });
  })()`, context));
  assert.deepEqual(result.levels, ['floor', 'room']);
  assert.deepEqual(result.snapshot, ['floor', 'room']);
  assert.match(result.rows, /quote-floor-row/);
  assert.match(result.rows, /quote-room-row/);
});

test('adding a heading focuses the newly added heading', () => {
  const context = editContext();
  vm.runInContext(`
    quoteEdit.quote.items.push({ id: 'existing', type: 'header', title: 'Old', headingLevel: 'floor' });
    let focusSelector = '';
    let focused = false;
    pageContent.querySelector = (selector) => {
      focusSelector = selector;
      return { focus() { focused = true; }, select() {} };
    };
    addLineItem(quoteEdit.quote, 'room');
  `, context);
  const newId = vm.runInContext('quoteEdit.quote.items[1].id', context);
  assert.match(vm.runInContext('focusSelector', context), new RegExp(newId));
  assert.equal(vm.runInContext('focused', context), true);
  assert.equal(vm.runInContext('quoteEdit.quote.items[1].headingLevel', context), 'room');
});

test('search filters library names without selecting the first match', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const options = ['Wardrobe', 'Wall unit', 'Kitchen'].map((textContent) => ({ textContent, hidden: false }));
    const empty = { hidden: true };
    const results = { hidden: true, querySelectorAll: () => options, querySelector: () => empty };
    const input = { value: 'w', parentElement: { querySelector: () => results }, setAttribute() {} };
    updateCatalogResults(input);
    return JSON.stringify({ visible: options.filter((item) => !item.hidden).map((item) => item.textContent), empty: empty.hidden });
  })()`, context));
  assert.deepEqual(result.visible, ['Wardrobe', 'Wall unit']);
  assert.equal(result.empty, true);
});

test('choosing a search result fills the correct item and rates', () => {
  const context = editContext();
  vm.runInContext(`
    quoteEdit.quote.items.push({ id: 'item', type: 'item', name: '', rates: {} });
    const selected = state.settings.items.find((item) => item.name === 'Wall unit');
    chooseCatalogItem('item', selected.id);
  `, context);
  assert.equal(vm.runInContext('quoteEdit.quote.items[0].name', context), 'Wall unit');
  assert.equal(vm.runInContext('quoteEdit.quote.items[0].rates.silver', context), 1400);
  assert.equal(vm.runInContext('state.quotes[0].items.length', context), 0);
});

test('quotation edits stay separate until saved as a draft and discard restores original', () => {
  const context = editContext();
  vm.runInContext("findQuote().clientName = 'Changed'; saveState();", context);
  assert.equal(vm.runInContext('state.quotes[0].clientName', context), 'Original');
  assert.equal(vm.runInContext('quoteEditIsDirty()', context), true);
  vm.runInContext("leaveQuoteEditor(() => { left = true; });", context);
  vm.runInContext("lastDialog.listeners.click({ target: { closest: () => ({ dataset: { choice: 'discard' } }) } });", context);
  assert.equal(vm.runInContext('state.quotes[0].clientName', context), 'Original');
  assert.equal(vm.runInContext('quoteEdit', context), null);

  vm.runInContext("beginQuoteEdit('q1'); findQuote().clientName = 'Draft'; saveState();", context);
  vm.runInContext("leaveQuoteEditor(() => { left = true; });", context);
  vm.runInContext("lastDialog.listeners.click({ target: { closest: () => ({ dataset: { choice: 'draft' } }) } });", context);
  assert.equal(vm.runInContext('state.quotes[0].clientName', context), 'Draft');
  assert.equal(vm.runInContext('state.quotes[0].status', context), 'draft');
  assert.equal(vm.runInContext('storedQuoteEdits.q1.pendingUpload', context), true);
});

test('editing quotation line names and rates does not change library settings', () => {
  const context = editContext();
  vm.runInContext(`
    const item = state.settings.items[0];
    findQuote().items = [{ id: 'line', type: 'item', catalogId: item.id, name: item.name, rates: { ...item.rates } }];
    const originalItem = JSON.stringify(item);
    refreshQuoteEditor = () => {};
    const nameInput = new HTMLInputElement();
    Object.assign(nameInput, { dataset: { itemId: 'line', itemField: 'name' }, value: 'Quote only', type: 'text', closest: () => null });
    handlers.input({ target: nameInput });
    const rateInput = new HTMLInputElement();
    Object.assign(rateInput, { dataset: { itemId: 'line', itemPackageRate: state.settings.packages[0].id }, value: '999', type: 'number', closest: () => null });
    handlers.input({ target: rateInput });
    finishQuoteEdit('draft');
  `, context);
  assert.equal(vm.runInContext('JSON.stringify(state.settings.items[0]) === originalItem', context), true);
  assert.equal(vm.runInContext("state.quotes[0].items[0].name", context), 'Quote only');
});

test('saved drafts survive reopening and conflicting changes do not overwrite the quotation', () => {
  const context = editContext();
  vm.runInContext("findQuote().clientName = 'Unsaved'; saveState(); quoteEdit = null; beginQuoteEdit('q1');", context);
  assert.equal(vm.runInContext('findQuote().clientName', context), 'Unsaved');
  vm.runInContext("state.quotes[0].clientName = 'Changed elsewhere';", context);
  assert.equal(vm.runInContext("finishQuoteEdit('draft')", context), false);
  assert.equal(vm.runInContext('state.quotes[0].clientName', context), 'Changed elsewhere');
  assert.match(vm.runInContext('lastMessage', context), /changed since editing began/);
});

test('saving a draft refuses to proceed when its local backup fails', () => {
  const context = editContext();
  vm.runInContext(`
    findQuote().clientName = 'Uncommitted';
    localStorage.setItem = () => { throw new Error('disk full'); };
  `, context);
  assert.equal(vm.runInContext("finishQuoteEdit('draft')", context), false);
  assert.equal(vm.runInContext('state.quotes[0].clientName', context), 'Original');
  assert.equal(vm.runInContext('findQuote().clientName', context), 'Uncommitted');
  assert.match(vm.runInContext('lastMessage', context), /disk full/);
});

test('discarding later edits retains a previously saved draft until Drive upload', () => {
  const context = editContext();
  vm.runInContext(`
    findQuote().clientName = 'Saved draft';
    finishQuoteEdit('draft');
    findQuote().clientName = 'Later edit';
    saveState();
    leaveQuoteEditor(() => {});
    lastDialog.listeners.click({ target: { closest: () => ({ dataset: { choice: 'discard' } }) } });
  `, context);
  assert.equal(vm.runInContext('state.quotes[0].clientName', context), 'Saved draft');
  assert.equal(vm.runInContext('storedQuoteEdits.q1.quote.clientName', context), 'Saved draft');
  assert.equal(vm.runInContext('storedQuoteEdits.q1.pendingUpload', context), true);
});

test('a successfully uploaded draft clears only its matching local recovery copy', async () => {
  const context = editContext();
  vm.runInContext(`
    state.quotes[0] = hydrateState(state).quotes[0];
    quoteEdit = null;
    beginQuoteEdit('q1');
    findQuote().clientName = 'Saved draft';
    finishQuoteEdit('draft');
    driveHistoryReady = true;
    driveAccessToken = 'token';
    driveAccessTokenExpiresAt = Date.now() + 100000;
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'file' });
    loadDriveBackup = async () => null;
    uploadDriveFile = async () => {};
  `, context);
  await vm.runInContext('persistDriveHistory()', context);
  assert.equal(vm.runInContext('storedQuoteEdits.q1', context), undefined);
});

test('Tab adds an item only at the final rate of the last item', () => {
  const context = editContext();
  vm.runInContext(`
    quoteEdit.quote.items.push({ id: 'item', type: 'item', name: '', rates: {} });
    let added = 0;
    addLineItem = () => { added += 1; };
    const eventFor = (packageId, shiftKey = false) => {
      const target = new HTMLElement();
      target.dataset = { itemPackageRate: packageId, itemId: 'item' };
      target.closest = () => null;
      return { target, key: 'Tab', shiftKey, preventDefault() { this.prevented = true; } };
    };
    const first = eventFor(state.settings.packages[0].id);
    const last = eventFor(state.settings.packages[state.settings.packages.length - 1].id);
    const backwards = eventFor(state.settings.packages[state.settings.packages.length - 1].id, true);
    handlers.keydown(first); handlers.keydown(backwards); handlers.keydown(last);
  `, context);
  assert.equal(vm.runInContext('added', context), 1);
  assert.equal(vm.runInContext('Boolean(first.prevented)', context), false);
  assert.equal(vm.runInContext('Boolean(backwards.prevented)', context), false);
  assert.equal(vm.runInContext('Boolean(last.prevented)', context), true);
});

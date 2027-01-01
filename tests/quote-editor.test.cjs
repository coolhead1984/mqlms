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
  const topbarActions = { newQuoteAction: {}, newLeadAction: {} };
  class Element {}
  class Input extends Element {}
  const document = {
    getElementById: (id) => topbarActions[id] || page,
    querySelectorAll: () => [],
    addEventListener: (name, callback) => {
      if (name === 'click' && !handlers.actionClick) handlers.actionClick = callback;
      handlers[name] = callback;
    },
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
    window: { addEventListener() {}, setTimeout() {}, clearTimeout() {}, confirm: () => true, matchMedia: () => ({ matches: false }) },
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
    sanitizeTermsHtml = (html) => html;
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

test('quotation editor distinguishes and numbers item and heading cards in their current order', () => {
  const context = editContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const quote = quoteEdit.quote;
    quote.items = [
      {id:'floor', type:'header', headingLevel:'floor', title:'Ground floor'},
      {id:'item', type:'item', name:'Wardrobe', description:'', quantity:1, sft:1, pricingBasis:'sft', rates:{}},
      {id:'room', type:'header', headingLevel:'room', title:'Bedroom'}
    ];
    const before = quote.items.map((line, index) => renderLineEditor(line, quote, index));
    reorderLines(quote.items, 'item', 'floor', false);
    const after = quote.items.map((line, index) => renderLineEditor(line, quote, index));
    return JSON.stringify({before, after});
  })()`, context));
  assert.match(result.before[0], /quote-line-heading[\s\S]*Line 1 · Floor heading/);
  assert.match(result.before[1], /quote-line-item[\s\S]*Line 2 · Item/);
  assert.match(result.before[2], /quote-line-heading[\s\S]*Line 3 · Room heading/);
  assert.match(result.after[0], /quote-line-item[\s\S]*Line 1 · Item/);
  assert.match(result.after[1], /quote-line-heading[\s\S]*Line 2 · Floor heading/);
});

test('headline quotation count ignores drafts and counts each customer once', () => {
  const context = appContext();
  const count = vm.runInContext(`savedQuotationCustomerCount([
    {id:'a1', status:'saved', customerId:'c1', clientName:'Asha'},
    {id:'a2', status:'saved', customerId:'c1', clientName:'Asha'},
    {id:'b1', status:'saved', clientName:'Ravi', clientPhone:'+91 98450 12345'},
    {id:'b2', status:'saved', clientName:'Ravi K', clientPhone:'9845012345'},
    {id:'c1', status:'saved', clientName:' Meena  Rao '},
    {id:'c2', status:'saved', clientName:'meena rao'},
    {id:'d1', status:'draft', customerId:'c9', clientName:'Draft only'}
  ])`, context);
  assert.equal(count, 3);
});

test('quotation editor includes current formatted terms separately from historical terms', () => {
  const context = editContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state.settings.termsHtml = '<ol><li><strong>Current condition</strong></li></ol>';
    quoteEdit.quote.terms = 'Older condition';
    const formatted = renderBuilder(quoteEdit.quote);
    state.settings.termsHtml = '';
    return JSON.stringify({formatted, empty: renderBuilder(quoteEdit.quote)});
  })()`, context));
  assert.match(result.formatted, /class="mobile-terms-preview" open><summary>Current terms and conditions<\/summary><div class="mobile-terms-content"><ol><li><strong>Current condition<\/strong>/);
  assert.match(result.formatted, /Previously saved quotation terms<\/summary><p class="saved-terms">Older condition/);
  assert.match(result.empty, /class="mobile-terms-content"><p>No terms are configured\.<\/p>/);
});

test('overflowing document preview tables become keyboard-scrollable', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    let selector = '';
    const table = {
      tagName: 'TABLE', scrollWidth: 450, clientWidth: 250,
      attrs: {'aria-label': 'Invoice items'},
      setAttribute(key, value) { this.attrs[key] = value; },
      getAttribute(key) { return this.attrs[key] ?? null; },
      hasAttribute(key) { return Object.hasOwn(this.attrs, key); },
      removeAttribute(key) { delete this.attrs[key]; }
    };
    pageContent.querySelectorAll = (query) => {
      selector = query;
      return query.includes('.quotation-paper:not(.pdf-render) .quote-items-table') ? [table] : [];
    };
    updateHorizontalScrollRegions();
    const overflow = { ...table.attrs };
    table.clientWidth = 500;
    updateHorizontalScrollRegions();
    return JSON.stringify({selector, overflow, fits: table.attrs});
  })()`, context));
  assert.match(result.selector, /quote-payments-table/);
  assert.equal(result.overflow.tabindex, '0');
  assert.equal(result.overflow['aria-label'], 'Invoice items');
  assert.equal(result.fits.tabindex, undefined);
});

test('quotation preview fits A4 uniformly and uses PDF typography without enlarging the page', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    currentView = 'builder';
    const classes = [];
    const paper = {classList:{add:(name) => classes.push(name)}};
    const sheet = {style:{},querySelector:() => paper};
    const label = {};
    const preview = {clientWidth:400,querySelector:(selector) => selector === '.quote-preview-page' ? sheet : label};
    pageContent.querySelector = () => preview;
    fitQuotePreview();
    const narrow = {scale:Number(sheet.style.zoom),label:label.textContent};
    preview.clientWidth = 1000;
    fitQuotePreview();
    return JSON.stringify({narrow,wide:Number(sheet.style.zoom),classes});
  })()`, context));
  assert.ok(Math.abs(result.narrow.scale * (210 * 96 / 25.4) - 400) < 0.01);
  assert.equal(result.narrow.label, 'A4 · 50%');
  assert.equal(result.wide, 1);
  assert.ok(result.classes.includes('pdf-render'));
});

test('quotation and invoice item editors group identity and pricing fields without losing rates', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeDefaultState();
    state.settings.packages.push({ id: 'extra', name: 'Extra' });
    const line = { id: 'item', type: 'item', name: 'Wardrobe', description: 'Bedroom',
      quantity: 2, sft: 4, pricingBasis: 'piece', rates: { extra: 500 } };
    invoiceDraftItems = [line];
    return JSON.stringify({
      quote: renderLineEditor(line, { items: [line] }, 0),
      invoice: renderInvoiceEditLine(line, { snapshot: { presentationPackageId: 'extra' } }, 0)
    });
  })()`, context));
  for (const markup of [result.quote, result.invoice]) {
    assert.match(markup, /line-identity-controls[\s\S]*Description or room[\s\S]*Pricing basis[\s\S]*line-pricing-controls[\s\S]*Quantity[\s\S]*Sft per quantity[\s\S]*line-package-rates/);
    assert.match(markup, /data-(?:item-field|invoice-line-field)="sft"[^>]*disabled/);
  }
  assert.match(result.quote, /data-item-package-rate="extra"[^>]*value="500"/);
  assert.match(result.invoice, /data-invoice-line-field="rate"[^>]*value="500"/);
});

test('quotation item name focus follows the visible field on desktop and mobile', () => {
  const context = appContext();
  vm.runInContext(`
    let focused = '';
    let nameVisible = true;
    const nameInput = { getClientRects: () => nameVisible ? [{}] : [], focus: () => { focused = 'name'; } };
    const searchInput = { focus: () => { focused = 'search'; } };
    pageContent.querySelector = (selector) => selector.includes('data-quote-catalog-name') ? searchInput : nameInput;
    focusQuoteLineName('item');
  `, context);
  assert.equal(vm.runInContext('focused', context), 'name');
  vm.runInContext("nameVisible = false; focusQuoteLineName('item')", context);
  assert.equal(vm.runInContext('focused', context), 'search');
});

test('selecting a quotation customer locks contact details without locking the project', () => {
  const context = editContext();
  vm.runInContext(`
    state.customers = [{ id: 'c1', name: 'Ms. Alice', phone: '1234567890', email: 'alice@example.test', address: 'Example address' }];
    const title = { value: '', dataset: {}, disabled: false };
    const fields = Object.fromEntries(['clientName', 'clientPhone', 'clientEmail', 'clientAddress', 'projectName'].map((name) =>
      [name, { value: '', readOnly: false, closest: () => ({ querySelector: () => title }) }]));
    const hint = { hidden: true };
    pageContent.querySelector = (selector) => selector === '[data-person-title]' ? title
      : selector === '[data-client-lock-hint]' ? hint
      : fields[selector.match(/data-quote-field="([^"]+)"/)?.[1]] || null;
    saveState = () => true;
    selectCustomer('c1');
  `, context);
  assert.equal(vm.runInContext('quoteEdit.quote.clientName', context), 'Ms. Alice');
  assert.equal(vm.runInContext("['clientName', 'clientPhone', 'clientEmail', 'clientAddress'].every((name) => fields[name].readOnly)", context), true);
  assert.equal(vm.runInContext('title.disabled && !fields.projectName.readOnly && !hint.hidden', context), true);
  vm.runInContext("selectCustomer('')", context);
  assert.equal(vm.runInContext("fields.clientName.readOnly || title.disabled || !hint.hidden", context), false);
  assert.equal(vm.runInContext('quoteEdit.quote.clientName', context), 'Ms. Alice');
});

test('deleting a customer removes linked business records and stale copies stay deleted after merge', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    state.customers = [{ id: 'c1', name: 'Alice', phone: '1234567890' }];
    state.quotes = [{ id: 'q1', number: 'Q-1', customerId: 'c1', approvals: [] }];
    state.invoices = [{ id: 'i1', quoteId: 'q1', snapshot: { customerId: 'c1' } }];
    state.leads = [{ id: 'l1', phone: '1234567890' }];
    state.projects = [{ id: 'p1', phone: '1234567890', sourceLeadId: 'l1', sourceInvoiceId: 'i1' }];
    state.activityLog = [{ id: 'a1', entityId: 'c1' }, { id: 'a2', entityId: 'q1' }];
    currentView = 'customers';
    driveHistoryReady = false;
    const stale = JSON.parse(JSON.stringify(state));
    removeCustomer('c1');
    const merged = mergeDriveData(state, stale);
    result = {
      counts: [state.customers.length, state.quotes.length, state.invoices.length, state.leads.length, state.projects.length],
      tombstones: [state.deletedCustomerIds, state.deletedQuoteIds, state.deletedInvoiceIds, state.deletedLeadIds, state.deletedProjectIds],
      activity: [state.activityLog.length, state.deletedActivityIds],
      mergedCounts: [merged.customers.length, merged.quotes.length, merged.invoices.length, merged.leads.length, merged.projects.length],
      message: lastMessage
    };
  `, context);
  const result = JSON.parse(vm.runInContext('JSON.stringify(result)', context));
  assert.deepEqual(result.counts, [0, 0, 0, 0, 0]);
  assert.deepEqual(result.tombstones, [['c1'], ['q1'], ['i1'], ['l1'], ['p1']]);
  assert.deepEqual(result.activity, [0, ['a1', 'a2']]);
  assert.deepEqual(result.mergedCounts, [0, 0, 0, 0, 0]);
  assert.match(result.message, /linked records were deleted/);
});

test('customer deletion preserves approved quotations and invoices protected by the ledger', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    state.customers = [{ id: 'c1', name: 'Alice', phone: '1234567890' }];
    state.quotes = [{ id: 'q1', number: 'Q-1', customerId: 'c1', approvals: [{}] }];
    state.invoices = [{ id: 'i1', quoteId: 'q1', snapshot: { customerId: 'c1' } }];
    currentView = 'customers';
    removeCustomer('c1');
    approvedResult = [state.customers.length, state.quotes.length, state.deletedCustomerIds.length, lastMessage];
    state.quotes[0].approvals = [];
    state.ledgerEnabled = true;
    removeCustomer('c1');
    ledgerResult = [state.customers.length, state.invoices.length, state.deletedInvoiceIds.length, lastMessage];
  `, context);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(approvedResult)', context)), [
    1, 1, 0, 'This customer has approved quotations. Resolve or preserve the approved quotation history before deleting the customer.'
  ]);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(ledgerResult)', context)), [
    1, 1, 0, 'Invoices linked to this customer are protected while the financial ledger is active.'
  ]);
});

test('canceling customer deletion leaves the customer and linked data unchanged', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    state.customers = [{ id: 'c1', name: 'Alice', phone: '1234567890' }];
    state.quotes = [{ id: 'q1', number: 'Q-1', customerId: 'c1', approvals: [] }];
    currentView = 'customers';
    window.confirm = () => false;
    removeCustomer('c1');
  `, context);
  assert.equal(vm.runInContext('state.customers.length', context), 1);
  assert.equal(vm.runInContext('state.quotes.length', context), 1);
  assert.equal(vm.runInContext('state.deletedCustomerIds.length', context), 0);
});

test('customer statement shows deletion only to customer editors', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    state.customers = [{ id: 'c1', name: 'Alice', phone: '1234567890' }];
    currentCustomerId = 'c1';
    customerHtml = renderCustomers();
  `, context);
  assert.match(vm.runInContext('customerHtml', context), /data-action="delete-customer"/);
  vm.runInContext(`
    hasPermission = (permission) => permission !== 'customers.edit';
    customerHtml = renderCustomers();
  `, context);
  assert.doesNotMatch(vm.runInContext('customerHtml', context), /data-action="delete-customer"/);
});

test('completed quotation sections stay collapsed across editor renders and can reopen', () => {
  const context = editContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    quoteEdit.quote = state.quotes[0];
    quoteEditorSections = { quoteId: quoteEdit.quote.id, client: true, materials: true };
    const body = { hidden: false, querySelector: () => null };
    const edit = { hidden: true, focus() {} };
    const section = {
      querySelector(selector) {
        if (selector === '.section-card-body') return body;
        if (selector === '[data-action="edit-quote-section"]') return edit;
        if (selector.startsWith('[data-package-finish=')) {
          const id = selector.match(/"([^"]+)"/)[1];
          return { value: quoteEdit.quote.packageFinishes[id] };
        }
        return null;
      },
      querySelectorAll: () => []
    };
    pageContent.querySelector = (selector) => selector === '[data-quote-section="materials"]' ? section : null;
    completeQuoteSection('materials', quoteEdit.quote);
  `, context);
  assert.equal(vm.runInContext('body.hidden && !edit.hidden && !quoteEditorSections.materials', context), true);
  assert.match(vm.runInContext('renderBuilder(quoteEdit.quote)', context), /id="quote-materials-section" hidden/);
  vm.runInContext("setQuoteSectionOpen('materials', true)", context);
  assert.equal(vm.runInContext('!body.hidden && edit.hidden && quoteEditorSections.materials', context), true);
  vm.runInContext("quoteEdit.quote.packageFinishes[state.settings.packages[0].id] = ''; completeQuoteSection('materials', quoteEdit.quote);", context);
  assert.equal(vm.runInContext('body.hidden', context), false);
  assert.match(vm.runInContext('lastMessage', context), /Choose a configured Materials/);
});

test('mobile quotation disclosures retain the actions and reopen an invalid date on save', () => {
  const context = editContext();
  const html = vm.runInContext('renderBuilder(quoteEdit.quote)', context);
  assert.match(html, /data-action="save-quote"[\s\S]*class="mobile-form-details quote-builder-more-actions" open/);
  assert.match(html, /class="mobile-form-details quote-client-extra" open[\s\S]*data-quote-field="clientEmail"[\s\S]*data-quote-field="issueDate"[\s\S]*data-quote-field="taxRate"/);
  assert.equal((html.match(/data-share-package/g) || []).length, 1);
  vm.runInContext(`
    window.matchMedia = () => ({ matches: true });
    quoteEditorSections.quoteId = quoteEdit.quote.id;
    pageContent.querySelector = (selector) => selector === '.quote-client-extra' ? { open: true }
      : selector === '.quote-builder-more-actions' ? { open: false } : null;
  `, context);
  const mobileHtml = vm.runInContext('renderBuilder(quoteEdit.quote)', context);
  assert.match(mobileHtml, /class="mobile-form-details quote-client-extra" open data-mobile-layout="true"/);
  assert.match(mobileHtml, /class="mobile-form-details quote-builder-more-actions"\s+data-mobile-layout="true"/);
  vm.runInContext(`
    const details = { open: false };
    const dateInput = { closest: () => details, focus() { this.focused = true; } };
    pageContent.querySelector = () => dateInput;
    quoteEdit.invalidDate = 'not a date';
    finishQuoteEdit('saved');
  `, context);
  assert.equal(vm.runInContext('details.open && dateInput.focused', context), true);
  assert.match(vm.runInContext('lastMessage', context), /valid quotation date/);
});

test('dashboard help opens on mouse hover without interfering with explicit clicks or touch', () => {
  const context = appContext();
  vm.runInContext(`
    const help = { open: false, dataset: {}, matches: () => true, contains: () => false };
    const summary = { parentElement: help, closest: () => summary };
    handlers.pointerenter({ target: help, pointerType: 'touch' });
  `, context);
  assert.equal(vm.runInContext('help.open', context), false);
  vm.runInContext("handlers.pointerenter({ target: help, pointerType: 'mouse' });", context);
  assert.equal(vm.runInContext('help.open', context), true);
  vm.runInContext("handlers.pointerleave({ target: help });", context);
  assert.equal(vm.runInContext('help.open', context), false);
  vm.runInContext(`
    handlers.pointerenter({ target: help, pointerType: 'mouse' });
    handlers.pointerdown({ target: summary, pointerType: 'mouse' });
  `, context);
  assert.equal(vm.runInContext('help.open', context), false);
  assert.equal(vm.runInContext('help.dataset.openedOnHover', context), undefined);
});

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

function datePickerContext(value) {
  const context = appContext();
  class Node {
    constructor() {
      this.children = [];
      this.listeners = {};
      this.events = [];
      this.attributes = {};
      this.className = '';
      this.name = '';
      this.value = '';
      this.classList = {contains:(name)=>this.className.split(' ').includes(name)};
    }
    append(child) {
      if (child.parentElement) child.parentElement.children = child.parentElement.children.filter((node)=>node !== child);
      this.children.push(child);
      child.parentElement = this;
    }
    before(node) {
      this.parentElement.children.splice(this.parentElement.children.indexOf(this), 0, node);
      node.parentElement = this.parentElement;
    }
    querySelector() { return this.children.find((node)=>node.className === 'date-input-calendar'); }
    setAttribute(name, value) { this.attributes[name] = value; }
    getAttribute(name) { return this.attributes[name] || null; }
    addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); }
    dispatchEvent(event) {
      this.events.push(event);
      for (const callback of this.listeners[event.type] || []) callback(event);
    }
  }
  const input = new Node();
  input.type = 'text';
  input.name = 'dateTo';
  input.value = value;
  input.labels = [{querySelector:()=>({textContent:'Date to (DD/MM/YYYY)'})}];
  new Node().append(input);
  context.document.createElement = ()=>new Node();
  context.Event = class { constructor(type, options) { this.type = type; Object.assign(this, options); } };
  context.dateRoot = {querySelectorAll:()=>[input]};
  vm.runInContext('enhanceDateInputs(dateRoot)', context);
  return {context, input, calendar:input.parentElement.querySelector()};
}

test('calendar selection updates the original DD/MM/YYYY field and its normal events without duplicate controls', () => {
  const {context, input, calendar} = datePickerContext('29/02/2024');
  assert.equal(calendar.value, '2024-02-29');
  assert.match(calendar.getAttribute('aria-label'), /Choose Date to/);
  assert.equal(input.getAttribute('aria-label'), 'Date to (DD/MM/YYYY)');
  vm.runInContext('enhanceDateInputs(dateRoot)', context);
  assert.equal(input.parentElement.children.length, 2);
  assert.equal(calendar.name, '');
  assert.equal(input.name, 'dateTo');
  calendar.value = '2026-12-21';
  calendar.dispatchEvent({type:'change'});
  assert.equal(input.value, '21/12/2026');
  assert.deepEqual(input.events.map((event)=>event.type), ['input','change']);
  assert.ok(input.events.every((event)=>event.bubbles));
  input.value = '31/02/2026';
  input.dispatchEvent({type:'input'});
  assert.equal(calendar.value, '');
  assert.equal(input.value, '31/02/2026');
  input.value = '29/02/2028';
  input.dispatchEvent({type:'change'});
  assert.equal(calendar.value, '2028-02-29');
  calendar.value = '';
  calendar.dispatchEvent({type:'change'});
  assert.equal(input.value, '');
});

test('calendar controls follow cleared values and cannot bypass disabled or read-only dates', () => {
  const {context, input, calendar} = datePickerContext('21/12/2026');
  for (const flag of ['disabled','readOnly']) {
    input[flag] = true;
    vm.runInContext('enhanceDateInputs(dateRoot)', context);
    assert.equal(calendar.disabled, true);
    calendar.value = '2026-12-22';
    calendar.dispatchEvent({type:'change'});
    assert.equal(input.value, '21/12/2026');
    input[flag] = false;
  }
  input.value = '';
  vm.runInContext('enhanceDateInputs(dateRoot)', context);
  assert.equal(calendar.value, '');
  assert.equal(calendar.disabled, false);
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

test('new customer forms default to Mr while existing titles and untitled customers stay unchanged', () => {
  const context = appContext();
  for (const form of ['customerFields()', 'customerFields({},true)']) {
    assert.match(vm.runInContext(form,context), /value="Mr\." selected/);
  }
  assert.doesNotMatch(vm.runInContext("customerFields({id:'existing',name:'Alice'})",context), /value="Mr\." selected/);
  assert.match(vm.runInContext("customerFields({id:'existing',name:'Mrs. Alice'})",context), /value="Mrs\." selected/);
  assert.doesNotMatch(vm.runInContext("customerFields({name:'Dr. Alice'},true)",context), /value="Mr\." selected/);
});

test('inline customer prefill keeps the Mr default for an untitled source and preserves an explicit title', () => {
  for (const [sourceName,expected] of [['Alice','Mr. Alice'],['Ms. Alice','Ms. Alice']]) {
    const context = appContext();
    context.sourceName = sourceName;
    vm.runInContext(`
      state = makeDefaultState();
      saveState = () => true;
      currentView = 'builder';
      findQuote = () => ({clientName:sourceName,clientPhone:'1234567890',clientAddress:'Sample area'});
      const fields = Object.fromEntries(Object.entries({
        name:'',title:'Mr.',phone:'',email:'',address:'',googleLocation:''
      }).map(([name,value]) => [name,{value,dataset:{},focus(){},reportValidity(){return true;}}]));
      fields.name.closest = () => ({querySelector:() => fields.title});
      const container = {dataset:{},querySelector:(selector) => fields[selector.match(/"([^"]+)"/)[1]]};
      prefillInlineCustomer(container);
      const saved = saveCustomer(container,true);
      fields.title.value = 'Dr.';
      prefillInlineCustomer(container);
    `,context);
    assert.equal(vm.runInContext('saved.name',context),expected);
    assert.equal(vm.runInContext('fields.title.value',context),'Dr.');
  }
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

test('studio phone list saves valid numbers and keeps the previous value for incomplete edits', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    saveState = () => true;
    const markup = renderSettings();
    const phonePattern = markup.match(/pattern="([^"]*)"[^>]*data-setting-field="companyPhone"/)[1];
    const pattern = new RegExp('^(?:' + phonePattern + ')$');
    const studioPhone = new HTMLInputElement();
    studioPhone.dataset = { settingField: 'companyPhone' };
    studioPhone.closest = () => null;
    globalThis.HTMLSelectElement = class {};
    studioPhone.value = '';
    Object.defineProperty(studioPhone, 'validity', {
      get() { return { valid: !this.value || pattern.test(this.value) }; }
    });
    studioPhone.reportValidity = () => studioPhone.validity.valid;
  `, context);
  for (const value of ['1234567890', '1234567890, 9876543210', '']) {
    context.phoneValue = value;
    vm.runInContext('studioPhone.value = phoneValue; handlers.input({ target: studioPhone });', context);
    assert.equal(vm.runInContext('state.settings.companyPhone', context), value);
  }
  vm.runInContext(`
    studioPhone.value = '1234567890, 9876543210';
    handlers.input({ target: studioPhone });
    studioPhone.value = '1234567890, 987';
    handlers.input({ target: studioPhone });
    handlers.change({ target: studioPhone });
  `, context);
  assert.equal(vm.runInContext('state.settings.companyPhone', context), '1234567890, 9876543210');
  assert.match(vm.runInContext('lastMessage', context), /last valid value remains saved/);
  assert.equal(vm.runInContext("hydrateState(state).settings.companyPhone", context), '1234567890, 9876543210');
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
  assert.equal(vm.runInContext('saveCustomer(container, true)', context), null);
  assert.match(vm.runInContext('lastMessage', context), /area/i);
  vm.runInContext("fields.address.value = '  Downtown  ';", context);
  assert.equal(vm.runInContext('saveCustomer(container, true).name', context), 'Ms. Alice');
  assert.equal(vm.runInContext('customerDocumentFields(state.customers[0]).clientName', context), 'Ms. Alice');
  assert.equal(vm.runInContext('customerDocumentFields(state.customers[0]).clientAddress', context), 'Downtown');
});

test('new customers require an area while existing customers without one can still be edited', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    saveState = () => true;
    editingCustomerId = 'new';
    const fields = Object.fromEntries(Object.entries({
      name: 'Alice', personTitle: '', phone: '1234567890', email: '', address: '   ', googleLocation: ''
    }).map(([name, value]) => [name, { value, focus() {}, reportValidity() { return true; } }]));
    const container = { querySelector(selector) { return fields[selector.match(/"([^"]+)"/)[1]]; } };
  `, context);
  assert.match(vm.runInContext('customerFields()', context), /Area \*.*name="address"[^>]*required/);
  assert.match(vm.runInContext('customerFields({}, true)', context), /Area \*/);
  assert.doesNotMatch(vm.runInContext("customerFields({id:'legacy',address:''})", context), /name="address"[^>]*required/);
  assert.equal(vm.runInContext('saveCustomer(container)', context), null);
  vm.runInContext("fields.address.value = ' North ';", context);
  assert.equal(vm.runInContext('saveCustomer(container).address', context), 'North');
  vm.runInContext("editingCustomerId = state.customers[0].id; fields.address.value = ' ';", context);
  assert.equal(vm.runInContext('saveCustomer(container)', context), null);
  vm.runInContext(`
    state.customers.push({id:'legacy',name:'Legacy',phone:'0987654321',address:''});
    editingCustomerId = 'legacy';
    fields.name.value = 'Legacy'; fields.phone.value = '0987654321';
  `, context);
  assert.equal(vm.runInContext('saveCustomer(container).address', context), '');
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

test('saving a quotation discards untouched empty items without a validation error', () => {
  const context = editContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    driveHistoryReady = true;
    saveState = () => true;
    const quote = quoteEdit.quote;
    quote.clientName = 'Test Customer';
    quote.clientPhone = '1234567890';
    quote.items = [
      {id:'heading',type:'header',title:'Bedroom'},
      {id:'valid',type:'item',name:'Wardrobe',description:'',quantity:1,sft:1,
        rates:Object.fromEntries(state.settings.packages.map((entry) => [entry.id,100]))},
      {id:'blank',type:'item',name:'  ',description:'',catalogId:'',quantity:1,sft:1,rate:0,
        rates:Object.fromEntries(state.settings.packages.map((entry) => [entry.id,0]))}
    ];
    let errors = [];
    showToast = (message, error) => { if (error) errors.push(message); };
    handleAction({dataset:{action:'save-quote'}});
    return JSON.stringify({ids:state.quotes[0].items.map((item) => item.id),
      status:state.quotes[0].status,errors});
  })()`, context));
  assert.deepEqual(result.ids, ['heading', 'valid']);
  assert.equal(result.status, 'saved');
  assert.deepEqual(result.errors, []);
});

test('empty item cleanup retains partially entered items and requires a billable item', () => {
  for (const fields of [{ description: 'Customer requested shelving' }, { rate: 200 }, { quantity: 2 }, { catalogId: 'selected' }]) {
    const context = editContext();
    const result = JSON.parse(vm.runInContext(`(() => {
      const quote = quoteEdit.quote;
      quote.clientName = 'Test Customer';
      quote.clientPhone = '1234567890';
      quote.items = [{id:'partial',type:'item',name:'',description:'',quantity:1,sft:1,rate:0,
        ...${JSON.stringify(fields)}}];
      const valid = validateForPrint(quote);
      return JSON.stringify({valid,ids:quote.items.map((item) => item.id),message:lastMessage});
    })()`, context));
    assert.equal(result.valid, false);
    assert.deepEqual(result.ids, ['partial']);
    assert.match(result.message, /Enter a name/);
  }
  const context = editContext();
  vm.runInContext(`quoteEdit.quote.clientName='Test Customer'; quoteEdit.quote.clientPhone='1234567890';
    quoteEdit.quote.items=[{id:'blank',type:'item',name:'',quantity:1,sft:1,rate:0}];`, context);
  assert.equal(vm.runInContext('validateForPrint(quoteEdit.quote)', context), false);
  assert.match(vm.runInContext('lastMessage', context), /Add at least one line item/);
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
    state.settings.terms = 'Approved terms';
    approveQuote(copy.id);
    const approved = state.quotes.find((entry) => entry.id === copy.id);
    const originalCompany = approvedQuoteSnapshot(approved).companyDetails.companyName;
    state.settings.companyName = 'Changed studio';
    state.settings.terms = 'Updated terms';
    const revised = createQuote(approved);
  `, context);
  assert.equal(vm.runInContext('quoteGroupId(source) === quoteGroupId(approved) && quoteGroupId(revised) === quoteGroupId(source)', context), true);
  assert.equal(vm.runInContext('quotePageStatus(source)', context), 'Superseded');
  assert.equal(vm.runInContext('quotePageStatus(approved)', context), 'Final / Approved');
  assert.equal(vm.runInContext('quotePageStatus(revised)', context), 'Draft');
  assert.equal(vm.runInContext('approvedQuoteSnapshot(approved).companyDetails.companyName', context), vm.runInContext('originalCompany', context));
  assert.match(vm.runInContext('renderApprovedQuote(approved)', context), /Approved terms/);
  assert.match(vm.runInContext('renderQuotationPaper(approvedQuoteSnapshot(approved))', context), /Updated terms/);
  assert.match(vm.runInContext('renderQuotationPaper(approvedQuoteSnapshot(approved))', context), /LA CASA INTERIORS/);
  assert.equal(vm.runInContext('beginQuoteEdit(approved.id)', context), false);
  assert.match(vm.runInContext('renderApprovedQuote(approved)', context), /read-only/);
  assert.match(vm.runInContext('renderQuotes()', context), /related quotations/);
  assert.match(vm.runInContext("bulkDeletionBlockReason('quotes',approved)",context),/Resolve local quotation edits/);
  vm.runInContext(`
    state.currentQuoteId = revised.id;
    beginQuoteEdit(revised.id);
    approveQuote(revised.id);
  `, context);
  assert.equal(vm.runInContext('quotePageStatus(state.quotes.find((entry) => entry.id === revised.id))', context), 'Final / Approved');
  assert.equal(vm.runInContext('quotePageStatus(approved)', context), 'Superseded');
  assert.equal(vm.runInContext('hydrateState(JSON.parse(JSON.stringify(state))).quotes.find((entry) => entry.id === approved.id).approvals.length', context), 1);
});

test('quotation selection keeps protected reasons beside client details', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.quotes = [state.quotes[0]];
    storedQuoteEdits[state.quotes[0].id] = {};
  `, context);
  const markup = vm.runInContext('renderQuotes()', context);
  assert.match(markup, /data-bulk-select="quotes"[^>]*disabled[^>]*><\/td>\s*<td data-phone-slot="primary">[\s\S]*?<span class="field-help" data-required-permission="quotes.edit">Resolve local quotation edits before deleting\.<\/span>/);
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

test('converting a quotation to an invoice generates and keeps its client agreement', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    state.settings.companyGstin = '29ABCDE1234F1Z5';
    state.settings.agreementClauses = 'Clause at conversion';
    state.settings.agreementTemplate = { ...state.settings.agreementTemplate, title: 'CUSTOM AGREEMENT', footer: 'Footer at conversion' };
    const source = state.quotes[0];
    currentView = 'invoice-conversion';
    validateForPrint = () => true;
    window.confirm = () => true;
    let toast = '';
    showToast = (message) => { toast = message; };
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? { value: source.packageId } : null;
    createInvoiceFromQuote(source.id);
    const invoice = state.invoices[0];
    const generated = JSON.parse(JSON.stringify(invoice.agreement));
    state.settings.companyGstin = '';
    state.settings.agreementClauses = 'Changed later';
    state.settings.agreementTemplate = normalizeAgreementTemplate({ title: 'LATER TITLE', footer: 'Later footer' });
    const html = renderAgreementDocument(agreementSource('invoice:' + invoice.id));
    const restored = hydrateState(JSON.parse(JSON.stringify(state))).invoices[0].agreement;
    let invalid = '';
    try { hydrateState({ ...JSON.parse(JSON.stringify(state)), invoices: [{ ...JSON.parse(JSON.stringify(invoice)), agreement: { number: 'x' } }] }); }
    catch (error) { invalid = error.message; }
    return JSON.stringify({ generated, number: invoice.number, issueDate: invoice.issueDate, toast, html, restored, invalid });
  })()`, context));
  assert.equal(result.generated.number, `AGR-${result.number}`);
  assert.equal(result.generated.date, result.issueDate);
  assert.equal(result.generated.companyGstin, '29ABCDE1234F1Z5');
  assert.deepEqual(result.generated.clauses, ['Clause at conversion']);
  assert.match(result.toast, new RegExp(`Client agreement AGR-${result.number} was generated`));
  assert.match(result.html, /GSTIN 29ABCDE1234F1Z5/);
  assert.match(result.html, /<li>Clause at conversion<\/li>/);
  assert.doesNotMatch(result.html, /Changed later/);
  assert.match(result.html, /<strong>CUSTOM AGREEMENT<\/strong>/);
  assert.match(result.html, /Footer at conversion/);
  assert.doesNotMatch(result.html, /LATER TITLE|Later footer/);
  assert.deepEqual(result.restored, result.generated);
  assert.match(result.invalid, /invalid client agreement/);
});

test('the agreement template edits only its wording and shows invoice and customer fields as locked', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState({ ...makeSampleHistory(makeDefaultState()), settings: { ...makeDefaultState().settings,
      agreementTemplate: { title: '   ', footer: ' Custom footer ', clientName: 'Injected', paymentNote: 42 } } });
    const hydrated = JSON.parse(JSON.stringify(state.settings.agreementTemplate));
    saveState = () => true;
    settingsPage = 'agreement';
    const markup = renderSettings();
    const input = new HTMLInputElement();
    Object.assign(input, { dataset: { agreementTemplateField: 'title' }, value: ' Works contract ', closest: () => null });
    handlers.input({ target: input });
    const titled = state.settings.agreementTemplate.title;
    input.value = '';
    handlers.input({ target: input });
    const quote = state.quotes[0];
    state.settings.agreementTemplate.closing = 'Agreed by both <parties>.';
    const quoteAgreement = renderAgreementDocument(agreementSource('quote:' + quote.id));
    return JSON.stringify({ hydrated, markup, titled, reset: state.settings.agreementTemplate.title, quoteAgreement });
  })()`, context));
  assert.deepEqual(Object.keys(result.hydrated).sort(), ['closing', 'footer', 'paymentNote', 'scheduleHeading', 'termsHeading', 'title']);
  assert.equal(result.hydrated.title, 'INTERIOR DESIGN AGREEMENT');
  assert.equal(result.hydrated.footer, 'Custom footer');
  assert.match(result.hydrated.paymentNote, /^The Client agrees to pay/);
  assert.match(result.markup, /data-agreement-template-field="title"/);
  assert.match(result.markup, /<strong>Parties and project — filled automatically<\/strong>/);
  assert.match(result.markup, /<span>Site Google Maps location<\/span>/);
  assert.doesNotMatch(result.markup, /data-agreement-template-field="(clientName|clientAddress|siteLocation)"/);
  assert.equal(result.titled, 'Works contract');
  assert.equal(result.reset, 'INTERIOR DESIGN AGREEMENT');
  assert.match(result.quoteAgreement, /Agreed by both &lt;parties&gt;\. The detailed scope/);
  assert.match(result.quoteAgreement, /Custom footer/);
});

test('client agreement template provides rich formatting tools and freezes formatted clauses on invoice conversion', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    saveState = () => true;
    sanitizeTermsHtml = (html) => html;
    settingsPage = 'agreement';
    const settingsHtml = renderSettings();
    const editor = { innerText: 'Scope of work\\nPayment terms', innerHTML: '<ol><li><strong>Scope of work</strong></li><li><u>Payment terms</u></li></ol>' };
    saveAgreementClausesEditor(editor);
    const savedHtml = state.settings.agreementClausesHtml;
    const restored = hydrateState(JSON.parse(JSON.stringify(state)));
    const source = state.quotes[0];
    validateForPrint = () => true;
    window.confirm = () => true;
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? { value: source.packageId } : null;
    createInvoiceFromQuote(source.id);
    const invoice = state.invoices[0];
    state.settings.agreementClauses = 'Updated clause';
    state.settings.agreementClausesHtml = '<ul><li><em>Updated clause</em></li></ul>';
    const invoiceAgreement = renderAgreementDocument(agreementSource('invoice:' + invoice.id));
    const quoteAgreement = renderAgreementDocument(agreementSource('quote:' + source.id));
    const overLimit = saveAgreementClausesEditor({ innerText: 'x'.repeat(12001), innerHTML: '<p>too long</p>' });
    handleAction({ dataset: { action: 'reset-agreement-clauses' } });
    return JSON.stringify({
      settingsHtml,
      savedHtml,
      restoredHtml: restored.settings.agreementClausesHtml,
      frozenRecordHtml: invoice.agreement.clausesHtml,
      invoiceAgreement,
      quoteAgreement,
      overLimit,
      afterResetHtml: state.settings.agreementClausesHtml
    });
  })()`, context));
  assert.match(result.settingsHtml, /aria-label="Agreement terms formatting"/);
  assert.match(result.settingsHtml, /data-terms-command="bold" data-rich-editor="agreementClausesEditor"/);
  assert.match(result.settingsHtml, /data-terms-command="italic" data-rich-editor="agreementClausesEditor"/);
  assert.match(result.settingsHtml, /data-terms-command="underline" data-rich-editor="agreementClausesEditor"/);
  assert.match(result.settingsHtml, /data-terms-command="insertUnorderedList" data-rich-editor="agreementClausesEditor"/);
  assert.match(result.settingsHtml, /data-terms-command="insertOrderedList" data-rich-editor="agreementClausesEditor"/);
  assert.match(result.settingsHtml, /data-terms-color data-rich-editor="agreementClausesEditor"/);
  assert.match(result.settingsHtml, /id="agreementClausesEditor"[^>]*contenteditable="true"/);
  assert.equal(result.savedHtml, '<ol><li><strong>Scope of work</strong></li><li><u>Payment terms</u></li></ol>');
  assert.equal(result.restoredHtml, result.savedHtml);
  assert.equal(result.frozenRecordHtml, result.savedHtml);
  assert.match(result.invoiceAgreement, /class="agreement-clauses agreement-clauses-rich"><ol><li><strong>Scope of work<\/strong><\/li><li><u>Payment terms<\/u><\/li><\/ol><\/div>/);
  assert.doesNotMatch(result.invoiceAgreement, /Updated clause/);
  assert.match(result.quoteAgreement, /class="agreement-clauses agreement-clauses-rich"><ul><li><em>Updated clause<\/em><\/li><\/ul><\/div>/);
  assert.equal(result.overLimit, false);
  assert.equal(result.afterResetHtml, null);
  assert.throws(() => vm.runInContext('hydrateState({ ...makeDefaultState(), settings: { ...makeDefaultState().settings, agreementClausesHtml: 99 } })', context), /formatted agreement clauses are invalid/);
});

test('invoices can be searched on every screen size', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    const target = state.invoices[1];
    invoiceSearch = target.clientName.toUpperCase();
    const filtered = renderInvoices();
    invoiceSearch = 'no such invoice';
    const empty = renderInvoices();
    return JSON.stringify({ filtered, empty, number: target.number, other: state.invoices.find((entry) => entry.clientName !== target.clientName).number });
  })()`, context));
  assert.match(result.filtered, /id="invoiceSearch" type="search"/);
  assert.ok(result.filtered.includes(`data-phone-slot="secondary">${result.number}</td>`));
  assert.ok(!result.filtered.includes(`data-phone-slot="secondary">${result.other}</td>`));
  assert.match(result.empty, /No invoices match that search/);
});

test('invoice selection stays in actions and deletion restrictions are available through an info control', () => {
  const context = appContext();
  const html = vm.runInContext(`(() => {
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.ledgerEnabled = true;
    return renderInvoices();
  })()`, context);
  assert.match(html,/<thead><tr><th>Invoice<\/th><th>Client \/ Project<\/th>/);
  assert.match(html,/<th>Actions [\s\S]*data-bulk-select-all="invoices"/);
  assert.match(html,/<div class="table-actions">[\s\S]*data-bulk-select="invoices"[^>]*disabled[\s\S]*<summary aria-label="Why this invoice cannot be deleted">ⓘ<\/summary><span class="field-help">Invoices are protected while the financial ledger is active\.<\/span>/);
});

test('invoice conversion uses quotation customer and contact details without prompting for another customer', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    const source = state.quotes[0];
    source.customerId = 'customer-original';
    source.clientName = 'Quotation customer';
    source.clientPhone = '1234567890';
    source.clientEmail = 'quote@example.test';
    source.clientAddress = 'Quotation address';
    state.customers = [{ id: 'customer-original', name: 'Updated customer record', phone: '0987654321', email: 'new@example.test', address: 'New address', googleLocation: 'https://maps.app.goo.gl/site1' }];
    validateForPrint = () => true;
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? { value: source.packageId } : null;
    startInvoiceConversion(source.id);
    const html = renderInvoiceConversion(source);
    createInvoiceFromQuote(source.id);
  `, context);
  assert.doesNotMatch(vm.runInContext('html', context), /data-customer-select/);
  assert.match(vm.runInContext('html', context), /uses the customer and contact details from this quotation/);
  assert.deepEqual(JSON.parse(vm.runInContext(`JSON.stringify((({ customerId, clientName, clientPhone, clientEmail, clientAddress }) =>
    ({ customerId, clientName, clientPhone, clientEmail, clientAddress }))(state.invoices[0].snapshot))`, context)), {
    customerId: 'customer-original', clientName: 'Quotation customer', clientPhone: '1234567890',
    clientEmail: 'quote@example.test', clientAddress: 'Quotation address'
  });
  assert.equal(vm.runInContext('state.invoices[0].snapshot.siteLocation', context), 'https://maps.app.goo.gl/site1');
});

test('cloud invoice conversion preserves its project link and rolls back a failed local save', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    state.projects = [];
    const source = state.quotes[0];
    source.clientName = '  Quotation customer  ';
    source.clientAddress = '  Quotation area  ';
    source.clientPhone = '1234567890';
    source.projectName = 'Different project name';
    validateForPrint = () => true;
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? { value: source.packageId }
      : selector === '[data-project-cost-estimate]' ? {value:'45000.50'} : null;
    window.quoteStudioInvoiceProjectEnabled = () => true;
    const originalSaveState = saveState;
    saveState = () => false;
    createInvoiceFromQuote(source.id);
  `, context);
  assert.equal(vm.runInContext('state.invoices.length', context), 0);
  assert.equal(vm.runInContext('state.projects.length', context), 0);
  vm.runInContext('saveState = originalSaveState; createInvoiceFromQuote(source.id);', context);
  assert.equal(vm.runInContext('state.invoices.length', context), 1);
  assert.equal(vm.runInContext('state.projects.length', context), 1);
  assert.equal(vm.runInContext('state.projects[0].name', context), 'Quotation customer_Quotation area_1234567890');
  assert.equal(vm.runInContext('state.projects[0].internalCostEstimate', context), 45000.5);
  assert.equal(vm.runInContext('hydrateState(JSON.parse(JSON.stringify(state))).invoices[0].projectCostEstimate', context), 45000.5);
  assert.equal(vm.runInContext('state.projects[0].id === state.invoices[0].portalProjectId', context), true);
  assert.equal(vm.runInContext('hydrateState(JSON.parse(JSON.stringify(state))).invoices[0].portalProjectId === state.projects[0].id', context), true);
});

test('automatic project creation requires a valid internal estimate and preserves it when conversion rerenders', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    state.projects = [];
    const source = state.quotes[0];
    validateForPrint = () => true;
    window.quoteStudioInvoiceProjectEnabled = () => true;
    const estimateInput = {value:'', focus() {}};
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? {value:source.packageId}
      : selector === '[data-project-cost-estimate]' ? estimateInput : null;
    createInvoiceFromQuote(source.id);
  `, context);
  assert.equal(vm.runInContext('state.invoices.length', context), 0);
  assert.match(vm.runInContext('lastMessage', context), /estimated project cost/);
  vm.runInContext("estimateInput.value = '12.345'; createInvoiceFromQuote(source.id);", context);
  assert.equal(vm.runInContext('state.invoices.length', context), 0);
  vm.runInContext("estimateInput.value = '0';", context);
  assert.match(vm.runInContext('renderInvoiceConversion(source)', context), /data-project-cost-estimate value="0"/);
  vm.runInContext('createInvoiceFromQuote(source.id)', context);
  assert.equal(vm.runInContext('state.projects[0].internalCostEstimate', context), 0);
  assert.equal(vm.runInContext('state.invoices[0].projectCostEstimate', context), 0);
});

test('automatic projects from legacy invoices without an area retain the previous naming fallback', () => {
  const context = appContext();
  assert.equal(vm.runInContext(`automaticInvoiceProjectName({ clientName: 'Client', clientPhone: '1234567890', clientAddress: '', projectName: 'Legacy project' }, 'INV-0001')`, context), 'Legacy project');
});

test('invoice conversion requires the site address and a Google Maps location and stores them for the agreement', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    state.projects = [];
    const source = state.quotes[0];
    validateForPrint = () => true;
    window.confirm = () => true;
    const fields = { address: { value: '  ', focus() {} }, location: { value: 'https://maps.app.goo.gl/site9', focus() {} } };
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? { value: source.packageId }
      : selector === '[data-invoice-address]' ? fields.address : selector === '[data-invoice-location]' ? fields.location
      : selector === '[data-project-cost-estimate]' ? { value: '1000' } : null;
    window.quoteStudioInvoiceProjectEnabled = () => true;
    createInvoiceFromQuote(source.id);
  `, context);
  assert.equal(vm.runInContext('state.invoices.length', context), 0);
  assert.match(vm.runInContext('lastMessage', context), /site address/);
  vm.runInContext("fields.address.value = ' 12 Lake Road '; fields.location.value = 'https://example.com/map'; createInvoiceFromQuote(source.id);", context);
  assert.equal(vm.runInContext('state.invoices.length', context), 0);
  assert.match(vm.runInContext('lastMessage', context), /valid Google Maps link/);
  vm.runInContext("driveHistoryReady = true; fields.location.value = ''; openInvoiceAssignmentDialog(source.id);", context);
  assert.match(vm.runInContext('lastMessage', context), /Add the site Google Maps location/);
  const html = vm.runInContext('renderInvoiceConversion(source)', context);
  assert.match(html, /Site address \*/);
  assert.match(html, /data-invoice-location value=""/);
  vm.runInContext("fields.location.value = 'https://maps.app.goo.gl/site9'; createInvoiceFromQuote(source.id);", context);
  assert.equal(vm.runInContext('state.invoices[0].snapshot.clientAddress', context), '12 Lake Road');
  assert.equal(vm.runInContext('state.invoices[0].snapshot.siteLocation', context), 'https://maps.app.goo.gl/site9');
  assert.equal(vm.runInContext('hydrateState(JSON.parse(JSON.stringify(state))).invoices[0].snapshot.siteLocation', context), 'https://maps.app.goo.gl/site9');
  assert.equal(vm.runInContext('state.projects[0].googleLocation', context), 'https://maps.app.goo.gl/site9');
  assert.match(vm.runInContext("renderAgreementDocument(agreementSource('invoice:' + state.invoices[0].id))", context), /Site location: <a class="agreement-site-link" href="https:\/\/maps\.app\.goo\.gl\/site9"/);
});

test('invoice team settings validate contacts and reject concurrent divergent updates', () => {
  const context = appContext();
  vm.runInContext(`
    const base = {revision:'base', ancestors:[], employees:[{id:'e1',name:'Alex',phone:'1234567890'}], roles:[{id:'r1',name:'Engineer'}]};
    const removed = {revision:'a', ancestors:['base'], employees:[], roles:[]};
    const updated = {revision:'b', ancestors:['base'], employees:[{id:'e1',name:'Alex',phone:'0987654321'}], roles:base.roles};
  `, context);
  assert.throws(() => vm.runInContext("normalizeInvoiceTeam({revision:'x',ancestors:[],roles:[],employees:[{id:'a',name:' ',phone:'123456789'}]})", context), /name and a 10-digit phone/);
  assert.equal(vm.runInContext('mergeInvoiceTeam(base, removed).employees.length', context), 0);
  assert.equal(vm.runInContext('mergeInvoiceTeam(removed, base).roles.length', context), 0);
  assert.throws(() => vm.runInContext('mergeInvoiceTeam(removed, updated)', context), /changed concurrently/);
  assert.equal(vm.runInContext('withoutSharedImages({invoiceTeam: base}).invoiceTeam.employees.length', context), 0);
});

test('invoice employees support one default per role and validated photos', () => {
  const context = appContext();
  vm.runInContext(`
    const team = {revision:'team', ancestors:[], roles:[{id:'r1',name:'Engineer'}],
      employees:[{id:'e1',name:'Alex',phone:'1234567890',roleId:'r1',photo:'data:image/png;base64,aGVsbG8='}]};
  `, context);
  assert.equal(vm.runInContext('normalizeInvoiceTeam(team).employees[0].roleId', context), 'r1');
  assert.equal(vm.runInContext('normalizeInvoiceTeam(team).employees[0].photo', context), 'data:image/png;base64,aGVsbG8=');
  assert.throws(() => vm.runInContext("normalizeInvoiceTeam({...team,employees:[...team.employees,{id:'e2',name:'Blair',phone:'1234567890',roleId:'r1'}]})", context), /at most one default/);
  assert.throws(() => vm.runInContext("normalizeInvoiceTeam({...team,employees:[{...team.employees[0],photo:'javascript:bad'}]})", context), /photo is invalid/);
});

test('invoice process configuration requires exact percentages and rejects concurrent changes', () => {
  const context = appContext();
  vm.runInContext(`
    const base = {revision:'base',ancestors:[],title:'Project Crew Process',milestones:[
      {id:'p1',code:'P1',description:'Start',basisPoints:2500},
      {id:'p2',code:'P2',description:'Finish',basisPoints:7500}]};
    const local = {...base, revision:'local',ancestors:['base'],title:'Local'};
    const remote = {...base, revision:'remote',ancestors:['base'],title:'Remote'};
  `, context);
  assert.equal(vm.runInContext("invoiceProcessBasisPoints('.1')", context), 10);
  assert.throws(() => vm.runInContext("invoiceProcessBasisPoints('33.333')", context), /two decimal/);
  assert.throws(() => vm.runInContext('normalizeInvoiceProcess({...base,milestones:[base.milestones[0]]})', context), /add up to 100%/);
  assert.throws(() => vm.runInContext("normalizeInvoiceProcess({...base,milestones:[base.milestones[0],{...base.milestones[1],code:'p1'}]})", context), /unique codes/);
  assert.throws(() => vm.runInContext('mergeInvoiceProcess(local, remote)', context), /changed concurrently/);
  assert.equal(vm.runInContext('mergeInvoiceProcess(base, local).title', context), 'Local');
  assert.equal(vm.runInContext('withoutSharedImages({invoiceProcess:base}).invoiceProcess.milestones.length', context), 0);
});

test('unconfigured workspaces show default milestones and snapshot tax-inclusive payment amounts', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    const settingsHtml = renderInvoiceProcessSettings();
    const source = state.quotes[0];
    source.taxRate = 10;
    validateForPrint = () => true;
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? {value:source.packageId}
      : selector === '[data-invoice-tax]' ? {checked:true} : null;
    createInvoiceFromQuote(source.id);
    const invoice = state.invoices[0];
    const schedule = invoice.snapshot.invoiceProcess;
    const amounts = invoiceProcessAmounts(invoice.snapshot).map((row) => row.cents);
    const sample = makeSampleHistory(makeDefaultState());
  `, context);
  assert.match(vm.runInContext('settingsHtml', context), /3D design sign-off by La Casa and the client/);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(schedule.milestones.map(row => [row.code,row.basisPoints]))', context)), [
    ['P1', 1000], ['P2', 5000], ['P3', 3000], ['P4', 1000]
  ]);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(amounts)', context)), [121000, 605000, 363000, 121000]);
  assert.equal(vm.runInContext('sample.invoices[0].snapshot.invoiceProcess.milestones[1].basisPoints', context), 5000);
});

test('configured or intentionally cleared processes override defaults without merge conflicts', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    driveHistoryReady = true;
    const original = JSON.stringify(state.settings.invoiceProcess);
    const form = {reportValidity:() => true, querySelector:() => ({value:'Project Crew Process'}), querySelectorAll:() => []};
    saveState = () => true;
    saveInvoiceProcessSettings(form);
    const cleared = state.settings.invoiceProcess;
    const merged = mergeInvoiceProcess(emptyInvoiceProcess(), cleared);
    const restored = hydrateState({...state, settings:{...state.settings, invoiceProcess:merged}});
    const sample = makeSampleHistory(restored);
  `, context);
  assert.equal(vm.runInContext("JSON.parse(original).revision", context), '');
  assert.notEqual(vm.runInContext('cleared.revision', context), '');
  assert.equal(vm.runInContext('invoiceProcessForUse(restored.settings.invoiceProcess).milestones.length', context), 0);
  assert.equal(vm.runInContext('sample.invoices[0].snapshot.invoiceProcess', context), undefined);
  vm.runInContext(`
    state.settings.invoiceProcess = {revision:'custom',ancestors:[],title:'Custom',milestones:[
      {id:'custom-p1',code:'P1',description:'Custom work',basisPoints:10000}]};
  `, context);
  assert.equal(vm.runInContext('invoiceProcessForUse(state.settings.invoiceProcess).milestones[0].description', context), 'Custom work');
  assert.equal(vm.runInContext('mergeInvoiceProcess(emptyInvoiceProcess(), state.settings.invoiceProcess).revision', context), 'custom');
});

test('invoice team settings save atomically and retain prior data when persistence fails', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    driveHistoryReady = true;
    const form = {
      reportValidity: () => true,
      querySelector: () => null,
      querySelectorAll: (selector) => selector === '[data-team-employee]'
        ? [{dataset:{teamEmployee:''}, querySelector:(name) => ({value:
            name === '[name="name"]' ? 'Sample' : name === '[name="phone"]' ? '1234567890' : ''})}]
        : [{dataset:{teamRole:''}, querySelector:() => ({value:'Site Engineer'})}]
    };
    const before = JSON.stringify(state.settings.invoiceTeam);
    saveState = () => false;
    saveInvoiceTeamSettings(form);
    const afterFailure = JSON.stringify(state.settings.invoiceTeam);
    saveState = () => true;
    saveInvoiceTeamSettings(form);
  `, context);
  assert.equal(vm.runInContext('afterFailure === before', context), true);
  assert.equal(vm.runInContext('state.settings.invoiceTeam.employees[0].phone', context), '1234567890');
  assert.equal(vm.runInContext('state.settings.invoiceTeam.roles[0].name', context), 'Site Engineer');
});

test('invoice settings save independently without clearing the other form or replacing row IDs', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    driveHistoryReady = true;
    let rerenders = 0;
    showView = () => { rerenders += 1; };
    const employee = {dataset:{teamEmployee:'e1'},querySelector:(name) => ({value:
      name === '[name="name"]' ? 'Sample' : name === '[name="phone"]' ? '1234567890' :
      name === '[name="roleId"]' ? 'r1' : ''})};
    const role = {dataset:{teamRole:'r1'},querySelector:() => ({value:'Engineer'})};
    const teamForm = {reportValidity:() => true, querySelector:() => null,
      querySelectorAll:(selector) => selector === '[data-team-employee]' ? [employee] : [role]};
    const processForm = {reportValidity:() => true, querySelector:() => ({value:'Custom process'}),
      querySelectorAll:() => [{dataset:{invoiceProcessRow:'p1'},querySelector:(name) => ({value:
        name === '[name="code"]' ? 'P1' : name === '[name="description"]' ? 'Work' : '100'})}]};
    const originalProcess = JSON.stringify(state.settings.invoiceProcess);
    saveState = () => false;
    saveInvoiceProcessSettings(processForm);
    const failedProcess = JSON.stringify(state.settings.invoiceProcess);
    saveState = () => true;
    saveInvoiceTeamSettings(teamForm);
    saveInvoiceProcessSettings(processForm);
    const teamRevision = state.settings.invoiceTeam.revision;
    const processRevision = state.settings.invoiceProcess.revision;
    saveInvoiceTeamSettings(teamForm);
    saveInvoiceProcessSettings(processForm);
  `, context);
  assert.equal(vm.runInContext('originalProcess === failedProcess', context), true);
  assert.equal(vm.runInContext('rerenders', context), 0);
  assert.equal(vm.runInContext('state.settings.invoiceTeam.employees[0].id', context), 'e1');
  assert.equal(vm.runInContext('state.settings.invoiceProcess.milestones[0].id', context), 'p1');
  assert.equal(vm.runInContext('teamRevision === state.settings.invoiceTeam.revision', context), true);
  assert.equal(vm.runInContext('processRevision === state.settings.invoiceProcess.revision', context), true);
});

test('employee photo reads ignore older results and removals, and block saving while loading', async () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    driveHistoryReady = true;
    const pending = [];
    readDocumentImage = () => new Promise((resolve, reject) => pending.push({resolve, reject}));
    const photo = {value:''};
    const preview = {innerHTML:''};
    const form = {querySelector:() => input.dataset.photoLoading ? input : null, reportValidity:() => true};
    const row = {querySelector:(selector) => selector === '[name="photo"]' ? photo :
      selector === '[data-team-photo-preview]' ? preview : input};
    const input = {dataset:{},isConnected:true,closest:(selector) => selector === '#invoiceTeamSettingsForm' ? form : row};
    const file = {type:'image/png',size:10};
    const first = uploadInvoiceTeamPhoto(input,file);
    const second = uploadInvoiceTeamPhoto(input,file);
    saveInvoiceTeamSettings(form);
    const saveWarning = lastMessage;
    pending[1].resolve('new-photo');
  `, context);
  await vm.runInContext('second', context);
  vm.runInContext("pending[0].resolve('old-photo')", context);
  await vm.runInContext('first', context);
  assert.match(vm.runInContext('saveWarning', context), /finish loading/);
  assert.equal(vm.runInContext('photo.value', context), 'new-photo');
  vm.runInContext(`
    const third = uploadInvoiceTeamPhoto(input,file);
    handleAction({dataset:{action:'remove-team-photo'},closest:() => row});
    pending[2].resolve('removed-photo');
  `, context);
  await vm.runInContext('third', context);
  assert.equal(vm.runInContext('photo.value', context), '');
  vm.runInContext("const fourth = uploadInvoiceTeamPhoto(input,file); pending[3].reject(new Error('Bad image'));", context);
  await vm.runInContext('fourth', context);
  assert.match(vm.runInContext('lastMessage', context), /Bad image/);
  assert.equal(vm.runInContext('input.dataset.photoLoading', context), undefined);
});

test('invoice conversion validates included roles and snapshots them in configured order', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    state.settings.invoiceTeam = {revision:'team1',ancestors:[],employees:[
      {id:'e1',name:'Alex',phone:'1234567890'}, {id:'e2',name:'Blair',phone:'0987654321'}],
      roles:[{id:'r1',name:'Site Engineer'}, {id:'r2',name:'Project Manager'}, {id:'r3',name:'Designer'}]};
    const source = state.quotes[0];
    validateForPrint = () => true;
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? { value: source.packageId } : null;
    createInvoiceFromQuote(source.id, [{roleId:'r1',employeeId:''}]);
  `, context);
  assert.equal(vm.runInContext('state.invoices.length', context), 0);
  assert.match(vm.runInContext('lastMessage', context), /valid employee/);
  vm.runInContext("createInvoiceFromQuote(source.id, [{roleId:'unknown',employeeId:'e1'}])", context);
  assert.equal(vm.runInContext('state.invoices.length', context), 0);
  vm.runInContext("createInvoiceFromQuote(source.id, [{roleId:'r1',employeeId:'e1'}, {roleId:'r1',employeeId:'e2'}])", context);
  assert.equal(vm.runInContext('state.invoices.length', context), 0);
  vm.runInContext(`
    createInvoiceFromQuote(source.id, [{roleId:'r2',employeeId:'e2'}, {roleId:'r1',employeeId:'e1'}]);
    state.settings.invoiceTeam.employees[0].name = 'Renamed';
    const restored = hydrateState(JSON.parse(JSON.stringify(state)));
  `, context);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(restored.invoices[0].snapshot.escalation)', context)), [
    { roleId: 'r1', role: 'Site Engineer', employeeId: 'e1', name: 'Alex', phone: '1234567890' },
    { roleId: 'r2', role: 'Project Manager', employeeId: 'e2', name: 'Blair', phone: '0987654321' }
  ]);
  assert.equal(vm.runInContext('state.settings.invoiceTeam.roles.length', context), 3);
  assert.match(vm.runInContext('renderQuotationPaper(restored.invoices[0].snapshot, true)', context), /Escalation matrix[\s\S]*Site Engineer[\s\S]*Alex[\s\S]*Project Manager[\s\S]*Blair/);
});

test('invoice employees can be linked to a Site work login', () => {
  const context = appContext();
  const login = '66666666-6666-4666-8666-666666666666';
  const result = JSON.parse(vm.runInContext(`(() => {
    const team = (userId) => normalizeInvoiceTeam({revision:'t',ancestors:[],roles:[],employees:[{id:'e1',name:'Alex',phone:'1234567890',userId}]});
    let invalid = '';
    try { team('not-a-login'); } catch (error) { invalid = error.message; }
    const offline = renderInvoiceTeamEmployee({id:'e1',name:'Alex',phone:'1234567890',userId:'${login}'}, []);
    window.quoteStudioTeamLogins = () => ({loaded:true,list:[{userId:'${login}',username:'ravi',role:'site_engineer'}]});
    const linked = renderInvoiceTeamEmployee({id:'e1',name:'Alex',phone:'1234567890',userId:'${login.toUpperCase()}'.toLowerCase()}, []);
    const removed = renderInvoiceTeamEmployee({id:'e1',name:'Alex',phone:'1234567890',userId:'77777777-7777-4777-8777-777777777777'}, []);
    return JSON.stringify({saved:team('${login.toUpperCase()}').employees[0].userId, none:'userId' in team('').employees[0], invalid, offline, linked, removed});
  })()`, context));
  assert.equal(result.saved, login);
  assert.equal(result.none, false);
  assert.match(result.invalid, /login/);
  assert.match(result.offline, new RegExp(`type="hidden" name="userId" value="${login}"`));
  assert.match(result.linked, new RegExp(`<option value="${login}" selected>ravi · Site Engineer`));
  assert.match(result.removed, /selected>Inactive or removed login/);
});

test('invoice conversion can omit all roles without changing shared settings', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    state.settings.invoiceTeam = {revision:'team',ancestors:[],roles:[{id:'r1',name:'Engineer'}],employees:[]};
    const source = state.quotes[0];
    validateForPrint = () => true;
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? { value: source.packageId } : null;
    createInvoiceFromQuote(source.id, []);
  `, context);
  assert.equal(vm.runInContext('state.invoices.length', context), 1);
  assert.equal(vm.runInContext('state.invoices[0].snapshot.escalation', context), undefined);
  assert.equal(vm.runInContext('state.settings.invoiceTeam.roles.length', context), 1);
});

test('invoice creation shows current team photos without copying them and snapshots the payment process', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    state.settings.invoiceTeam = {revision:'team',ancestors:[],roles:[{id:'r1',name:'Engineer'}],
      employees:[{id:'e1',name:'Alex',phone:'1234567890',roleId:'r1',photo:'data:image/png;base64,aGVsbG8='}]};
    state.settings.invoiceProcess = {revision:'process',ancestors:[],title:'Custom process',milestones:[
      {id:'p1',code:'P1',description:'Start',basisPoints:2500},
      {id:'p2',code:'P2',description:'Finish',basisPoints:7500}]};
    const source = state.quotes[0];
    validateForPrint = () => true;
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? { value: source.packageId } : null;
    createInvoiceFromQuote(source.id,[{roleId:'r1',employeeId:'e1'}]);
    state.settings.invoiceProcess.title = 'Changed';
    const legacy = JSON.parse(JSON.stringify(state));
    legacy.invoices[0].snapshot.escalation[0].photo = 'data:image/png;base64,b2xk';
    legacy.invoices[0].versions[0].snapshot.escalation[0].photo = 'data:image/png;base64,b2xk';
    var restored = hydrateState(legacy);
  `, context);
  assert.equal(vm.runInContext('JSON.stringify(state.invoices[0]).includes("data:image")', context), false);
  assert.equal(vm.runInContext('JSON.stringify(restored.invoices[0]).includes("data:image")', context), false);
  assert.equal(vm.runInContext('restored.invoices[0].snapshot.invoiceProcess.title', context), 'Custom process');
  const html = vm.runInContext('renderQuotationPaper(restored.invoices[0].snapshot,true)', context);
  assert.match(html, /invoice-escalation-photo" src="data:image\/png;base64,aGVsbG8="/);
  assert.match(html, /Custom process[\s\S]*P1[\s\S]*Start[\s\S]*25%[\s\S]*P2/);
  vm.runInContext("state.settings.invoiceTeam.employees[0].photo = ''", context);
  assert.doesNotMatch(vm.runInContext('renderQuotationPaper(restored.invoices[0].snapshot,true)', context), /invoice-escalation-photo/);
});

test('invoice escalation shows an ordered calling path with photos and safe contact details', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`JSON.stringify((() => {
    const contacts = [
      {role:'Engineer & lead',name:'Alex <Example>',phone:'1234567890',photo:'data:image/png;base64,aGVsbG8='},
      {role:'Project Manager',name:'Blair',phone:'0987654321'},
      {role:'Director',name:'Casey',phone:'5555555555'}
    ];
    return {multiple:renderInvoiceEscalation(contacts),single:renderInvoiceEscalation(contacts.slice(0,1)),
      empty:renderInvoiceEscalation([])};
  })())`, context));
  assert.match(result.multiple, /invoice-escalation-guide[\s\S]*Call the first person below[\s\S]*follow the arrows to the next level/);
  assert.match(result.multiple, /<ol class="invoice-escalation-steps">/);
  assert.match(result.multiple, /01<\/span>[\s\S]*invoice-escalation-photo[\s\S]*Level 1 · Call first[\s\S]*Engineer &amp; lead[\s\S]*Alex &lt;Example&gt;[\s\S]*1234567890/);
  assert.match(result.multiple, /Not resolved\? Escalate to level 2: <strong>Project Manager<\/strong>[\s\S]*02<\/span>[\s\S]*invoice-escalation-placeholder[\s\S]*Level 2 · Escalate here[\s\S]*Blair[\s\S]*0987654321/);
  assert.match(result.multiple, /Not resolved\? Escalate to level 3: <strong>Director<\/strong>[\s\S]*03<\/span>[\s\S]*Director[\s\S]*Casey[\s\S]*5555555555/);
  assert.doesNotMatch(result.single, /Not resolved\?|Escalate here/);
  assert.equal(result.empty, '');
});

test('invoice assignment defaults can be changed and stale configurations cannot create invoices', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    driveHistoryReady = true;
    currentView = 'invoice-conversion';
    state.currentQuoteId = 'q1';
    state.settings.invoiceTeam = {revision:'team',ancestors:[],roles:[{id:'r1',name:'Engineer'}],employees:[
      {id:'e1',name:'Alex',phone:'1234567890',roleId:'r1'},{id:'e2',name:'Blair',phone:'0987654321'}]};
    state.settings.invoiceProcess.revision = 'process';
    let created = 0;
    let lastAssignments;
    createInvoiceFromQuote = (id, assignments) => { created += 1; lastAssignments = assignments; };
    const form = {listeners:{}, addEventListener(name, callback) { this.listeners[name] = callback; }, reportValidity:() => true};
    const cancel = {addEventListener() {}};
    const select = {dataset:{assignmentRole:'r1'},value:'e2'};
    document.createElement = () => ({
      innerHTML:'', addEventListener() {}, showModal() {}, close() {},
      querySelector:(selector) => selector === 'form' ? form : cancel,
      querySelectorAll:(selector) => selector === '[data-assignment-role]' ? [select] : []
    });
    openInvoiceAssignmentDialog('q1');
    state.settings.invoiceProcess.revision = 'new-process';
    form.listeners.submit({preventDefault() {},currentTarget:form});
    const afterStale = created;
    openInvoiceAssignmentDialog('q1');
    form.listeners.submit({preventDefault() {},currentTarget:form});
  `, context);
  assert.equal(vm.runInContext('afterStale', context), 0);
  assert.equal(vm.runInContext('created', context), 1);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(lastAssignments)', context)), [{roleId:'r1',employeeId:'e2'}]);
});

test('assignment dialog removes roles only from the current invoice, including with no employees', () => {
  const context = appContext();
  vm.runInContext(`
    state = makeDefaultState();
    driveHistoryReady = true;
    currentView = 'invoice-conversion';
    state.currentQuoteId = 'q1';
    state.settings.invoiceTeam = {revision:'team',ancestors:[],roles:[{id:'r1',name:'Engineer'}],employees:[]};
    let assignments;
    createInvoiceFromQuote = (id, selected) => { assignments = selected; };
    const form = {listeners:{},addEventListener(name, callback) { this.listeners[name] = callback; },reportValidity:() => true};
    const row = {removed:false,remove() { this.removed = true; }};
    const removeButton = {listeners:{},addEventListener(name, callback) { this.listeners[name] = callback; },closest:() => row};
    const cancel = {addEventListener() {}};
    let dialog;
    document.createElement = () => dialog = {
      innerHTML:'',addEventListener() {},showModal() {},close() {},
      querySelector:(selector) => selector === 'form' ? form : cancel,
      querySelectorAll:(selector) => selector === '[data-remove-assignment]' ? [removeButton] :
        row.removed ? [] : [{dataset:{assignmentRole:'r1'},value:''}]
    };
    openInvoiceAssignmentDialog('q1');
    removeButton.listeners.click();
    form.listeners.submit({preventDefault() {},currentTarget:form});
  `, context);
  assert.match(vm.runInContext('dialog.innerHTML', context), /remove all roles to continue/);
  assert.equal(vm.runInContext('row.removed', context), true);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(assignments)', context)), []);
  assert.equal(vm.runInContext('state.settings.invoiceTeam.roles.length', context), 1);
});

test('invoice conversion retains an unlinked quotation customer without guessing a customer record', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    const source = state.quotes[0];
    source.customerId = '';
    source.clientName = 'Direct customer';
    source.clientPhone = '1234567890';
    state.customers = [{ id: 'other', name: 'Other customer', phone: '1234567890' }];
    validateForPrint = () => true;
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? { value: source.packageId }
      : selector === '[data-invoice-location]' ? { value: 'https://maps.app.goo.gl/direct' } : null;
    startInvoiceConversion(source.id);
    createInvoiceFromQuote(source.id);
  `, context);
  assert.equal(vm.runInContext('state.invoices[0].snapshot.customerId', context), '');
  assert.equal(vm.runInContext('state.invoices[0].snapshot.clientName', context), 'Direct customer');
});

test('invoice creation reports missing quotation contact details without changing the source', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    const source = state.quotes[0];
    source.clientName = '';
    driveHistoryReady = true;
    currentView = 'invoice-conversion';
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? { value: source.packageId } : null;
    createInvoiceFromQuote(source.id);
  `, context);
  assert.equal(vm.runInContext('state.invoices.length', context), 0);
  assert.match(vm.runInContext('lastMessage', context), /quotation has no client name.*Return to the quotation/);
});

test('creating an invoice from the editor saves current customer edits before conversion', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    const source = state.quotes[0];
    source.clientName = '';
    driveHistoryReady = true;
    currentView = 'builder';
    state.currentQuoteId = source.id;
    beginQuoteEdit(source.id);
    quoteEdit.quote.clientName = 'New customer';
    let destination = '';
    showView = (view) => { destination = view; };
    validateForPrint = () => true;
    const button = { dataset: { action: 'create-invoice-from-quote', quoteId: source.id } };
    handlers.actionClick({ target: { closest: (selector) => selector === '[data-action]' ? button : null } });
  `, context);
  assert.equal(vm.runInContext('state.quotes[0].clientName', context), 'New customer');
  assert.equal(vm.runInContext('destination', context), 'invoice-conversion');
  assert.equal(vm.runInContext('quoteEdit', context), null);
  assert.equal(vm.runInContext('quotePageStatus(state.quotes[0])', context), 'Final / Approved');
  assert.match(vm.runInContext('lastMessage', context), /automatically marked final \/ approved with your consent/);
});

test('failed quotation backup keeps the editor open instead of creating an invoice', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    const source = state.quotes[0];
    driveHistoryReady = true;
    currentView = 'builder';
    state.currentQuoteId = source.id;
    beginQuoteEdit(source.id);
    quoteEdit.quote.clientName = 'Unsaved customer';
    localStorage.setItem = () => { throw new Error('Storage unavailable'); };
    let destination = '';
    showView = (view) => { destination = view; };
    const button = { dataset: { action: 'create-invoice-from-quote', quoteId: source.id } };
    handlers.actionClick({ target: { closest: (selector) => selector === '[data-action]' ? button : null } });
  `, context);
  assert.equal(vm.runInContext('destination', context), '');
  assert.equal(vm.runInContext('quoteEdit.quote.clientName', context), 'Unsaved customer');
  assert.match(vm.runInContext('lastMessage', context), /could not be backed up/);
});

test('top-bar lead action follows lead permission and connection state', () => {
  const context = appContext();
  vm.runInContext(`
    driveHistoryReady = true;
    hasPermission = (permission) => permission === 'leads.edit';
    updateNavigation();
  `, context);
  assert.equal(vm.runInContext('newLeadAction.hidden', context), false);
  assert.equal(vm.runInContext('newQuoteAction.hidden', context), true);
  vm.runInContext('navigator.onLine = false; updateNavigation();', context);
  assert.equal(vm.runInContext('newLeadAction.hidden', context), true);
  vm.runInContext("navigator.onLine = true; hasPermission = () => false; updateNavigation();", context);
  assert.equal(vm.runInContext('newLeadAction.hidden', context), true);
});

test('top-bar lead action respects unsaved editor changes before opening the lead form', () => {
  for (const view of ['builder', 'invoice']) {
    const context = appContext();
    vm.runInContext(`
      currentView = '${view}';
      driveHistoryReady = true;
      editingInvoiceId = 'invoice-1';
      let destination = '';
      let scrolls = 0;
      let pendingLeave;
      showView = (view) => { destination = view; };
      pageContent.querySelector = (selector) => selector === '.lead-editor' ? { scrollIntoView() { scrolls++; } } : null;
      leaveQuoteEditor = leaveInvoiceEditor = (callback) => { pendingLeave = callback; };
      const button = { id: 'newLeadAction', dataset: { action: 'new-lead' } };
      handlers.actionClick({ target: { closest: (selector) => selector === '[data-action]' ? button : null } });
    `, context);
    assert.equal(vm.runInContext('destination', context), '');
    assert.equal(vm.runInContext('typeof pendingLeave', context), 'function');
    vm.runInContext('pendingLeave()', context);
    assert.equal(vm.runInContext('destination', context), 'leads');
    assert.equal(vm.runInContext('editingLeadId', context), 'new');
    assert.equal(vm.runInContext('scrolls', context), 1);
  }
});

test('invoice conversion uses the selected approved snapshot customer, not later quotation data', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    const source = state.quotes[0];
    source.customerId = 'approved-customer';
    source.clientName = 'Approved customer';
    driveAccountEmail = 'admin@example.com';
    currentView = 'builder';
    state.currentQuoteId = source.id;
    validateForPrint = () => true;
    beginQuoteEdit(source.id);
    approveQuote(source.id);
    source.customerId = 'later-customer';
    source.clientName = 'Later customer';
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? { value: 'silver' }
      : selector === '[data-invoice-location]' ? { value: 'https://maps.app.goo.gl/approved' } : null;
    startInvoiceConversion(source.id);
    const html = renderInvoiceConversion(source);
    createInvoiceFromQuote(source.id);
  `, context);
  assert.match(vm.runInContext('html', context), /Approved customer/);
  assert.equal(vm.runInContext('state.invoices[0].snapshot.customerId', context), 'approved-customer');
  assert.equal(vm.runInContext('state.invoices[0].snapshot.clientName', context), 'Approved customer');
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

test('a single-package quotation uses plain headings, the payment schedule and only its package for invoicing', () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.invoices = [];
    source = { ...state.quotes[0], presentationPackageId: '' };
    multiHtml = renderQuotationPaper(source);
    single = { ...source, presentationPackageId: 'silver', packageId: 'silver' };
    singleHtml = renderQuotationPaper(single);
  `, context);
  const multi = vm.runInContext('multiHtml', context);
  const single = vm.runInContext('singleHtml', context);
  assert.match(multi, /Silver Rate[\s\S]*Gold Rate/);
  assert.doesNotMatch(multi, /invoice-process-table/);
  assert.match(vm.runInContext('renderSinglePackageMenu(source)', context), /Convert to single package[\s\S]*data-share-package/);
  assert.equal(vm.runInContext('renderSinglePackageMenu(single)', context), '');
  assert.match(single, /single-package-paper[\s\S]*Material &amp; finish[\s\S]*Selected finish[\s\S]*<th>Rate<\/th><th>Amount<\/th>[\s\S]*quote-single-summary[\s\S]*Total amount/);
  assert.doesNotMatch(single, /Silver|Gold|quote-package-grid|Escalation matrix/);
  assert.match(single, /class="invoice-process-table"[\s\S]*Percentages apply to the quotation total/);
  vm.runInContext(`
    state.quotes[0] = single;
    driveAccountEmail = 'admin@example.com';
    validateForPrint = () => true;
    currentView = 'invoice-conversion';
    state.currentQuoteId = single.id;
    pageContent.querySelector = (selector) => selector === '[data-invoice-package]' ? { value: 'gold' } : null;
    createInvoiceFromQuote(single.id);
  `, context);
  assert.equal(vm.runInContext('state.invoices.length', context), 0);
  assert.match(vm.runInContext('lastMessage', context), /valid package/);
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

test('sidebar can be expanded offline and remembers its state locally', () => {
  const context = appContext();
  vm.runInContext(`
    const attributes = {};
    const button = { setAttribute(name, value) { attributes[name] = value; } };
    const sidebarClass = { collapsed: true, toggle(name, value) { if (name === 'sidebar-collapsed') this.collapsed = value; } };
    document.body.classList = sidebarClass;
    document.getElementById = () => button;
    navigator.onLine = false;
    handleAction({ dataset: { action: 'toggle-sidebar' } });
  `, context);
  assert.equal(vm.runInContext('sidebarClass.collapsed', context), false);
  assert.equal(vm.runInContext("localStorage.getItem(SIDEBAR_PREFERENCE_KEY)", context), 'expanded');
  assert.equal(vm.runInContext("attributes['aria-expanded']", context), 'true');
  assert.equal(vm.runInContext("attributes['aria-label']", context), 'Collapse sidebar');
  vm.runInContext("handleAction({ dataset: { action: 'toggle-sidebar' } })", context);
  assert.equal(vm.runInContext('sidebarClass.collapsed', context), true);
  assert.equal(vm.runInContext("localStorage.getItem(SIDEBAR_PREFERENCE_KEY)", context), 'collapsed');
  vm.runInContext("localStorage.setItem = () => { throw new Error('disk full'); }; handleAction({ dataset: { action: 'toggle-sidebar' } });", context);
  assert.match(vm.runInContext('lastMessage', context), /sidebar preference could not be saved/i);
});

test('header shows the signed-in name as text and clears it on sign-out', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const label = {};
    document.getElementById = () => label;
    driveAccountEmail = 'account@example.test';
    driveAccountName = '<Admin>';
    updateAccountName();
    const named = {...label};
    driveAccountName = '';
    updateAccountName();
    const fallback = label.textContent;
    driveAccountEmail = '';
    updateAccountName();
    return JSON.stringify({named,fallback,signedOut:{...label}});
  })()`, context));
  assert.deepEqual(result.named, { textContent: '<Admin>', title: '<Admin>', hidden: false });
  assert.equal(result.fallback, 'account@example.test');
  assert.equal(result.signedOut.textContent, '');
  assert.equal(result.signedOut.hidden, true);
});

test('mobile presentation labels record cards and preserves expanded optional fields until desktop', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const details = {dataset:{},open:true};
    const cell = (text, money = false) => ({dataset:{},colSpan:1,tagName:'TD',textContent:text,querySelector:() => null,matches:() => money});
    const cells = [cell('Asha'),cell('Q-1'),cell('Rs 10'),cell('Rs 20',true)];
    const classes = new Set();
    const row = {cells,querySelector:() => null,classList:{contains:(name) => classes.has(name),add:(name) => classes.add(name)}};
    const table = {tHead:{rows:[{cells:['Client','Quote','Paid','Amount'].map((textContent) => ({textContent}))}]},
      tBodies:[{rows:[row]}],classList:{add() {}}};
    pageContent.querySelectorAll = (selector) => selector.startsWith('table') ? [table] : selector.startsWith('.page-heading') || selector.startsWith('details[data-phone-fold]') ? [] : [details];
    window.matchMedia = () => ({matches:true});
    updateMobileLayout();
    const collapsed = !details.open;
    details.open = true;
    updateMobileLayout();
    const retained = details.open;
    window.matchMedia = () => ({matches:false});
    updateMobileLayout();
    return JSON.stringify({collapsed,retained,desktop:details.open,labels:cells.map((cell) => cell.dataset.mobileLabel),
      slots:cells.map((cell) => cell.dataset.phoneSlot || ''),phoneRow:classes.has('phone-row')});
  })()`, context));
  assert.equal(result.collapsed, true);
  assert.equal(result.retained, true);
  assert.equal(result.desktop, true);
  assert.deepEqual(result.labels, ['Client', 'Quote', 'Paid', 'Amount']);
  assert.deepEqual(result.slots, ['primary', 'secondary', '', 'aside']);
  assert.equal(result.phoneRow, true);
});

test('mobile lead disclosure retains editable fields without a generated-by selector', () => {
  const context = appContext();
  const html = vm.runInContext("state=hydrateState(makeDefaultState()); editingLeadId='new'; renderLeads()", context);
  assert.match(html, /class="mobile-form-details"/);
  for (const field of ['name','phone','leadDate','project','status','followUpDate','email','googleLocation','notes']) {
    assert.equal([...html.matchAll(new RegExp(`name="${field}"`, 'g'))].length, 1);
  }
  assert.match(html, /name="phone"[^>]*required/);
  assert.doesNotMatch(html, /name="salesperson"/);
  assert.doesNotMatch(html, /name="source"|create-project-from-lead/);
  const today = vm.runInContext('dateInputValue(localDateString())', context);
  assert.ok(html.includes(`name="leadDate" required placeholder="DD/MM/YYYY" value="${today}"`));
  const primaryFields = html.slice(html.indexOf('<form id="leadForm"'), html.indexOf('<details class="mobile-form-details"'));
  assert.match(primaryFields, /data-action="use-lead-location"/);
  assert.doesNotMatch(primaryFields, /name="(?:project|status|followUpDate|email|source|googleLocation|salesperson|notes)"/);
});

function leadLocationContext() {
  const context = appContext();
  vm.runInContext("driveHistoryReady=true; driveAccountEmail='sales@example.test'", context);
  const input = { value: '' };
  const link = { hidden: true, href: '' };
  const status = { textContent: '' };
  const button = { dataset: { action: 'use-lead-location' }, disabled: false, textContent: 'Use current location' };
  const form = {
    elements: { namedItem: () => input },
    querySelector: (selector) => selector.includes('location-map') ? link : selector.includes('location-status') ? status : button
  };
  button.closest = () => form;
  context.document.getElementById = () => form;
  context.locationButton = button;
  context.window.isSecureContext = true;
  const requests = [];
  context.navigator.geolocation = {
    getCurrentPosition: (success, failure, options) => requests.push({ success, failure, options })
  };
  return { context, input, link, status, button, form, requests };
}

test('current location attaches a valid Maps link and waits for Save lead to persist it', () => {
  const { context, input, link, button, form, requests } = leadLocationContext();
  context.HTMLFormElement = class {};
  Object.setPrototypeOf(form, context.HTMLFormElement.prototype);
  form.reportValidity = () => true;
  context.FormData = class {
    get(name) { return { name: 'Mobile Lead', phone: '1234567890', leadDate: '21/12/2026', status: 'new', googleLocation: input.value }[name] || ''; }
  };
  vm.runInContext("state=makeDefaultState(); editingLeadId='new'; validateDateFields=()=>true; saveState=()=>true; handleAction(locationButton); handleAction(locationButton); saveLeadFromForm()", context);
  assert.equal(requests.length, 1);
  assert.equal(button.disabled, true);
  assert.equal(input.value, '');
  assert.equal(vm.runInContext('state.leads.length', context), 0);
  assert.match(vm.runInContext('lastMessage', context), /Wait for the current location/);
  assert.equal(requests[0].options.enableHighAccuracy, true);
  assert.equal(requests[0].options.maximumAge, 0);
  requests[0].success({ coords: { latitude: 12.1234567, longitude: -77.9876543 } });
  assert.equal(input.value, 'https://www.google.com/maps/search/?api=1&query=12.123457,-77.987654');
  assert.equal(vm.runInContext('googleMapsUrl(locationButton.closest().elements.namedItem().value)', context), input.value);
  assert.equal(link.hidden, false);
  assert.equal(button.disabled, false);
  assert.equal(vm.runInContext('state.leads.length', context), 0);
  vm.runInContext('saveLeadFromForm()', context);
  assert.equal(vm.runInContext('state.leads[0].googleLocation', context), input.value);
});

test('location failures preserve an existing link and allow retry', () => {
  for (const [code, message] of [[1, /permission was denied/], [2, /location is unavailable/], [3, /timed out/]]) {
    const { context, input, button, requests, status } = leadLocationContext();
    input.value = 'https://maps.app.goo.gl/previous';
    vm.runInContext('handleAction(locationButton)', context);
    requests[0].failure({ code });
    assert.equal(input.value, 'https://maps.app.goo.gl/previous');
    assert.equal(button.disabled, false);
    assert.match(status.textContent, message);
    assert.match(vm.runInContext('lastMessage', context), message);
    vm.runInContext('handleAction(locationButton)', context);
    assert.equal(requests.length, 2);
  }
});

test('location callbacks do not change another form, a manually changed link or unauthorized lead data', () => {
  for (const change of ['form', 'link', 'permission', 'account']) {
    const { context, input, button, requests } = leadLocationContext();
    vm.runInContext('handleAction(locationButton)', context);
    if (change === 'form') context.document.getElementById = () => null;
    if (change === 'link') input.value = 'https://maps.app.goo.gl/manual';
    if (change === 'permission') vm.runInContext('hasPermission=()=>false', context);
    if (change === 'account') vm.runInContext("driveAccountEmail='other@example.test'", context);
    const previous = input.value;
    requests[0].success({ coords: { latitude: 0, longitude: 0 } });
    assert.equal(input.value, previous);
    assert.equal(button.disabled, false);
  }
});

test('location requires browser support, a secure connection and lead edit permission', () => {
  for (const failure of ['unsupported', 'insecure', 'permission', 'exception']) {
    const { context, button, requests } = leadLocationContext();
    if (failure === 'unsupported') delete context.navigator.geolocation;
    if (failure === 'insecure') context.window.isSecureContext = false;
    if (failure === 'permission') vm.runInContext('hasPermission=()=>false', context);
    if (failure === 'exception') context.navigator.geolocation.getCurrentPosition = () => { throw new Error('Location blocked'); };
    vm.runInContext('handleAction(locationButton)', context);
    assert.equal(requests.length, 0);
    assert.equal(button.disabled, false);
    assert.match(vm.runInContext('lastMessage', context), /does not support|HTTPS|does not have permission|Location blocked/);
  }
});

test('current location accepts zero coordinates and rejects invalid coordinates', () => {
  for (const [latitude, longitude, valid] of [[0, 0, true], [NaN, 10, false], [91, 10, false], [10, 181, false]]) {
    const { context, input, button, requests, status } = leadLocationContext();
    vm.runInContext('handleAction(locationButton)', context);
    requests[0].success({ coords: { latitude, longitude } });
    assert.equal(Boolean(input.value), valid);
    assert.equal(button.disabled, false);
    if (!valid) assert.match(status.textContent, /invalid location/);
  }
});

test('mobile navigation can reopen after selecting a section', () => {
  const context = appContext();
  vm.runInContext(`
    const classes = new Set();
    document.body.classList = { toggle(name, enabled) { enabled ? classes.add(name) : classes.delete(name); } };
    document.getElementById = () => ({ setAttribute() {} });
    window.matchMedia = () => ({ matches: true });
    currentView = 'dashboard';
    sidebarCollapsed = true;
    handleAction({ dataset: { action: 'toggle-sidebar' } });
    const nav = { dataset: { nav: 'dashboard' } };
    handlers.actionClick({ target: { closest: (selector) => selector === '[data-nav]' ? nav : null } });
    handleAction({ dataset: { action: 'toggle-sidebar' } });
  `, context);
  assert.equal(vm.runInContext("classes.has('mobile-sidebar-open')", context), true);
  assert.equal(vm.runInContext('sidebarCollapsed', context), false);
});

test('horizontally scrollable content remains keyboard focusable as its size changes', () => {
  const context = appContext();
  vm.runInContext(`
    const attributes = {};
    const region = {
      tagName: 'DIV', scrollWidth: 620, clientWidth: 300,
      setAttribute: (name, value) => { attributes[name] = value; },
      hasAttribute: (name) => Object.hasOwn(attributes, name),
      removeAttribute: (name) => { delete attributes[name]; }
    };
    pageContent.querySelectorAll = () => [region];
    updateHorizontalScrollRegions();
  `, context);
  assert.equal(vm.runInContext('attributes.tabindex', context), '0');
  assert.equal(vm.runInContext('attributes.role', context), 'region');
  vm.runInContext('region.clientWidth = 700; updateHorizontalScrollRegions()', context);
  assert.equal(vm.runInContext('attributes.tabindex', context), undefined);
});

test('catalog picker sorts names alphabetically without changing the library', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state.settings.items = [
      { id: 'wardrobe', name: 'Wardrobe' }, { id: 'kitchen', name: 'Kitchen Wall Unit' },
      { id: 'wall', name: 'wall Unit' }, { id: 'cafe', name: 'Café Shelf' }
    ];
    const markup = renderCatalogPicker('item');
    return JSON.stringify({ ids: [...markup.matchAll(/data-catalog-option="([^"]+)"/g)].map((match) => match[1]),
      library: state.settings.items.map((item) => item.id) });
  })()`, context));
  assert.deepEqual(result.ids, ['cafe', 'kitchen', 'wall', 'wardrobe']);
  assert.deepEqual(result.library, ['wardrobe', 'kitchen', 'wall', 'cafe']);
});

test('fixed quotation discounts are capped per package option and legacy quotes remain percentage based', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const raw = makeDefaultState();
    const [silver, gold] = raw.settings.packages;
    const item = { type:'item', quantity:1, sft:1, pricingBasis:'piece',
      rates:{[silver.id]:100,[gold.id]:300} };
    raw.quotes = [{id:'legacy', number:'Q-1', packageId:silver.id, discountPercent:10, taxRate:0, items:[item]}];
    state = hydrateState(raw);
    const legacy = state.quotes[0];
    const fixed = { items:[item], discountType:'amount', discountAmount:150, discountPercent:0, taxRate:10 };
    return JSON.stringify({
      legacyType: legacy.discountType,
      legacyTotal: packageQuoteTotals(legacy, silver.id).grandTotal,
      capped: packageQuoteTotals(fixed, silver.id),
      largerOption: packageQuoteTotals(fixed, gold.id)
    });
  })()`, context));
  assert.equal(result.legacyType, 'percent');
  assert.equal(result.legacyTotal, 90);
  assert.equal(result.capped.discount, 100);
  assert.equal(result.capped.grandTotal, 0);
  assert.equal(result.largerOption.discount, 150);
  assert.equal(result.largerOption.grandTotal, 165);
});

test('search matches name fragments in any order, ignoring accents and punctuation', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const options = ['Café wall unit', 'Kitchen Wall Unit', 'Unit Kitchen Shelf', 'Wardrobe', 'किचन शेल्फ'].map((textContent) => ({ textContent, hidden: false }));
    const empty = { hidden: true };
    const results = { hidden: true, querySelectorAll: () => options, querySelector: () => empty };
    const input = { value: '  UNIT--KIT  ', parentElement: { querySelector: () => results }, setAttribute() {} };
    updateCatalogResults(input);
    const visible = options.filter((item) => !item.hidden).map((item) => item.textContent);
    input.value = 'cafe unit'; updateCatalogResults(input);
    const accent = options.filter((item) => !item.hidden).map((item) => item.textContent);
    input.value = 'शेल्फ किचन'; updateCatalogResults(input);
    const unicode = options.filter((item) => !item.hidden).map((item) => item.textContent);
    input.value = 'nonexistent'; updateCatalogResults(input);
    return JSON.stringify({ visible, accent, unicode, noResults: !empty.hidden });
  })()`, context));
  assert.deepEqual(result.visible, ['Kitchen Wall Unit', 'Unit Kitchen Shelf']);
  assert.deepEqual(result.accent, ['Café wall unit']);
  assert.deepEqual(result.unicode, ['किचन शेल्फ']);
  assert.equal(result.noResults, true);
});

test('typing or clearing a quotation item search updates the name and live preview', () => {
  const context = editContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const line = {id:'item',type:'item',name:'',description:'',quantity:1,sft:1,pricingBasis:'sft',rates:{}};
    quoteEdit.quote.items.push(line);
    const name = {value:''};
    const results = {hidden:true,querySelectorAll:()=>[],querySelector:()=>({hidden:true})};
    const input = new HTMLInputElement();
    Object.assign(input,{dataset:{catalogSearch:'item',quoteCatalogName:''},value:'Custom <desk>',
      parentElement:{querySelector:()=>results},setAttribute(){},closest:()=>null});
    pageContent.querySelector = (selector) => selector.includes('data-item-field="name"') ? name : null;
    saveState = () => true;
    let preview = '';
    refreshQuoteEditor = (quote) => { preview = renderPaperRows(quote); };
    handlers.input({target:input});
    const filled = {name:line.name,other:name.value,preview};
    input.value = '';
    handlers.input({target:input});
    return JSON.stringify({filled,cleared:line.name,clearPreview:preview,original:state.quotes[0].items.length});
  })()`, context));
  assert.equal(result.filled.name, 'Custom <desk>');
  assert.equal(result.filled.other, 'Custom <desk>');
  assert.match(result.filled.preview, /Custom &lt;desk&gt;/);
  assert.equal(result.cleared, '');
  assert.doesNotMatch(result.clearPreview, /Custom/);
  assert.equal(result.original, 0);
});

test('quotation custom-name edits synchronize the search without changing invoice search', () => {
  const context = editContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const line = {id:'item',type:'item',name:'Old',rates:{}};
    quoteEdit.quote.items.push(line);
    const search = {value:'Old'};
    pageContent.querySelector = (selector) => selector.includes('data-quote-catalog-name') ? search : null;
    refreshQuoteEditor = () => {};
    saveState = () => true;
    const name = new HTMLInputElement();
    Object.assign(name,{dataset:{itemId:'item',itemField:'name'},value:'New',type:'text',closest:()=>null});
    handlers.input({target:name});
    const results = {hidden:true,querySelectorAll:()=>[],querySelector:()=>({hidden:true})};
    const invoiceSearch = new HTMLInputElement();
    Object.assign(invoiceSearch,{dataset:{catalogSearch:'item'},value:'Invoice search',
      parentElement:{querySelector:()=>results},setAttribute(){},closest:()=>null});
    currentView = 'invoice';
    handlers.input({target:invoiceSearch});
    return JSON.stringify({name:line.name,search:search.value});
  })()`, context));
  assert.deepEqual(result, {name:'New',search:'New'});
});

test('invoice catalog search supports arrow and Enter selection', () => {
  const context = appContext();
  vm.runInContext(`
    currentView = 'invoice';
    editingInvoiceId = 'invoice';
    let focused = false;
    let chosen = '';
    const option = { textContent: 'Kitchen Wall Unit', hidden: false,
      dataset: { lineId: 'line', catalogOption: 'item' }, focus() { focused = true; } };
    const results = { hidden: true, querySelectorAll: () => [option], querySelector: () => ({ hidden: true }) };
    const input = new HTMLElement();
    input.value = 'wall kitchen';
    input.parentElement = { querySelector: () => results };
    input.setAttribute = () => {};
    const picker = { querySelector: (selector) => selector === '[data-catalog-search]' ? input : results };
    input.closest = () => picker;
    chooseCatalogItem = (lineId, itemId) => { chosen = lineId + ':' + itemId; };
    handlers.keydown({ target: input, key: 'ArrowDown', preventDefault() {} });
    handlers.keydown({ target: input, key: 'Enter', preventDefault() {} });
  `, context);
  assert.equal(vm.runInContext('focused', context), true);
  assert.equal(vm.runInContext('chosen', context), 'line:item');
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

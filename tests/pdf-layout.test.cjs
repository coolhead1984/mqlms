'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

test('shipped PDF bundle contains the locked, patched DOMPurify version', () => {
  const root = path.join(__dirname, '..');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  const version = lock.packages['node_modules/dompurify'].version;
  assert.ok(version.localeCompare('3.5.0', undefined, {numeric: true}) >= 0);
  const bundle = fs.readFileSync(path.join(root, 'assets', 'html2pdf.bundle.min.js'), 'utf8');
  const license = fs.readFileSync(path.join(root, 'assets', 'html2pdf.bundle.min.js.LICENSE.txt'), 'utf8');
  assert.ok(bundle.includes(`.version="${version}"`));
  assert.ok(license.includes(`DOMPurify ${version}`));
});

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
  vm.runInContext(`
    const realSaveState = saveState;
    let message = '';
    showToast = (text) => { message = text; };
    showView = () => {};
    saveState = () => true;
    driveHistoryReady = true;
    driveAccountEmail = 'admin@example.test';
    globalThis.FileReader = class {
      readAsDataURL() { this.result = 'data:image/png;base64,aGVsbG8='; this.onload(); }
    };
    globalThis.Image = class {
      constructor() { this.naturalWidth = 100; this.naturalHeight = 50; }
      async decode() {}
    };
  `, context);
  return context;
}

function invoiceShareContext() {
  const context = appContext();
  context.Blob = Blob;
  context.File = class extends Blob {
    constructor(parts, name, options) {
      super(parts, options);
      this.name = name;
    }
  };
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    state.currentInvoiceId = state.invoices[0].id;
    state.invoices[0].clientName = 'Different name';
    state.invoices[0].snapshot.clientName = 'Invoice customer';
    state.invoices[0].snapshot.clientPhone = '9876543210';
    currentView = 'invoice';
    paper = { outerHTML: '<div>invoice</div>', isConnected: true };
    document.getElementById = (id) => id === 'salesInvoicePaper' ? paper : null;
    trigger = { disabled: false };
    shareButton = { dataset: { choice: 'share' }, disabled: false };
    messages = [];
    showToast = (message) => messages.push(message);
    preparePdfImages = async () => {};
    window.html2pdf = () => {};
    pdfOutput = new Blob(['%PDF-test'], { type: 'application/pdf' });
    createBrowserPdf = (element, filename, watermark) => {
      pdfArgs = { element, filename, watermark };
      return { outputPdf: async (type) => { outputType = type; return pdfOutput; } };
    };
    document.createElement = () => {
      dialog = {
        handlers: {},
        addEventListener(type, handler) { this.handlers[type] = handler; },
        showModal() { this.open = true; },
        close() { this.open = false; this.handlers.close(); },
        remove() { this.removed = true; }
      };
      return dialog;
    };
    document.body = { append() {} };
    navigator.canShare = ({ files }) => { checkedFile = files[0]; return true; };
    navigator.share = async (data) => { sharedData = data; };
  `, context);
  return context;
}

test('invoice portal export embeds a locally generated QR and clickable private link', async () => {
  const context = appContext();
  context.qrFactory = require('qrcode-generator');
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    state.currentInvoiceId = state.invoices[0].id;
    currentView = 'invoice';
    const section = { hidden:true, innerHTML:'', replaceChildren() { this.innerHTML = ''; } };
    const paper = { querySelector: () => section };
    document.getElementById = () => paper;
    window.qrcode = qrFactory;
    window.quoteStudioInvoicePortalLink = async () => 'https://studio.example/portal.html#' + 'a'.repeat(64);
  `, context);
  await vm.runInContext('prepareInvoicePortal(state.invoices[0], paper)', context);
  const html = vm.runInContext('section.innerHTML', context);
  assert.match(html, /data:image\/gif;base64,/);
  assert.match(html, /href="https:\/\/studio\.example\/portal\.html#a{64}"/);
  assert.equal(vm.runInContext('section.hidden', context), false);
  vm.runInContext('window.quoteStudioInvoicePortalLink = async () => null', context);
  await vm.runInContext('prepareInvoicePortal(state.invoices[0], paper)', context);
  assert.equal(vm.runInContext('section.hidden', context), true);
  assert.equal(vm.runInContext('section.innerHTML', context), '');
});

test('generated customer QR decodes to the complete private URL', () => {
  const qrcode = require('qrcode-generator');
  const jsQR = require('jsqr');
  const url = `https://studio.example/portal.html#${'a'.repeat(64)}`;
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const scale = 5, margin = 4, size = (qr.getModuleCount() + margin * 2) * scale;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const row = Math.floor(y / scale) - margin, col = Math.floor(x / scale) - margin;
    if (row >= 0 && col >= 0 && row < qr.getModuleCount() && col < qr.getModuleCount() && qr.isDark(row, col)) {
      const offset = (y * size + x) * 4;
      pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 0;
    }
  }
  assert.equal(jsQR(pixels, size, size)?.data, url);
});

test('invoice portal export stops if the invoice changes while its link is loading', async () => {
  const context = appContext();
  vm.runInContext(`
    state = makeSampleHistory(makeDefaultState());
    state.currentInvoiceId = state.invoices[0].id;
    currentView = 'invoice';
    const section = {hidden:false,replaceChildren() {}};
    const paper = {querySelector:() => section};
    document.getElementById = () => paper;
    window.quoteStudioInvoicePortalLink = () => new Promise((resolve) => { releasePortal = resolve; });
  `, context);
  const pending = vm.runInContext('prepareInvoicePortal(state.invoices[0], paper)', context);
  vm.runInContext("state.invoices[0].snapshot.clientName = 'Changed'; releasePortal('https://studio.example/portal.html#a')", context);
  await assert.rejects(pending, /invoice changed/i);
  assert.equal(vm.runInContext('section.hidden', context), true);
});

test('payment statement PDF uses a wide proportional logo container', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  assert.match(css, /\.project-invoice-header\s*\{[\s\S]*?grid-template-columns:\s*38mm minmax\(0, 1fr\) 58mm;/);
  assert.match(css, /\.project-invoice-header img\s*\{[\s\S]*?width:\s*38mm;[\s\S]*?height:\s*22mm;/);
  assert.match(css, /\.pdf-render \.project-invoice-header[\s\S]*?grid-template-columns:\s*38mm minmax\(0, 1fr\) 58mm;/);
  assert.match(css, /\.pdf-render \.project-invoice-header img\s*\{[\s\S]*?width:\s*38mm;[\s\S]*?height:\s*22mm;/);
});

test('terms illustration is validated, shared and rendered after current terms only', async () => {
  const context = appContext();
  vm.runInContext(`
    hasPermission = () => true;
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.settings.terms = 'Example terms';
  `, context);
  await vm.runInContext("uploadTermsImage({type:'image/png',size:10})", context);
  const result = JSON.parse(vm.runInContext(`JSON.stringify({
    image:state.settings.termsImage,
    current:renderQuotationPaper(state.invoices[0].snapshot,true),
    historical:renderQuotationPaper(state.invoices[0].snapshot,true,false),
    local:withoutSharedImages(state.settings).termsImage
  })`, context));
  assert.equal(result.image, 'data:image/png;base64,aGVsbG8=');
  assert.match(result.current, /Example terms[\s\S]*quote-terms-image/);
  assert.doesNotMatch(result.historical, /quote-terms-image/);
  assert.equal(result.local, '');
  await vm.runInContext("uploadTermsImage({type:'image/svg+xml',size:10})", context);
  assert.equal(vm.runInContext('state.settings.termsImage', context), result.image);
  assert.throws(() => vm.runInContext("hydrateState({...makeDefaultState(),settings:{...makeDefaultState().settings,termsImage:'javascript:bad'}})", context), /terms image/);
});

test('terms image updates reject stale uploads and prevent stale Drive saves', async () => {
  const context = appContext();
  vm.runInContext(`
    hasPermission = () => true;
    let finishRead;
    readDocumentImage = () => new Promise((resolve) => { finishRead = resolve; });
    const pending = uploadTermsImage({type:'image/png',size:5});
    saveTermsImage('data:image/png;base64,bmV3');
    finishRead('data:image/png;base64,b2xk');
  `, context);
  await vm.runInContext('pending', context);
  assert.equal(vm.runInContext('state.settings.termsImage', context), 'data:image/png;base64,bmV3');
  assert.match(vm.runInContext('message', context), /changed while loading/);
  vm.runInContext(`
    const remote = hydrateState(makeDefaultState());
    remote.settings.termsImage = 'data:image/png;base64,cmVtb3Rl';
    remote.settings.termsImageUpdatedAt = '9999-01-01';
    driveAccessToken = 'token';
    driveAccessTokenExpiresAt = Date.now() + 60000;
    findOrCreateDriveFolder = async () => ({id:'folder'});
    findDriveFile = async () => ({id:'backup'});
    loadDriveBackup = async () => remote;
    let uploaded = false;
    uploadDriveFile = async () => { uploaded = true; };
  `, context);
  await assert.rejects(vm.runInContext('persistDriveHistory()', context), /terms image changed on another computer/);
  assert.equal(vm.runInContext('uploaded', context), false);
});

test('print actions use PDF export rather than the browser print dialog', async () => {
  const context = appContext();
  vm.runInContext(`
    let quotePrint, invoicePrint;
    saveQuoteForOutput = () => true;
    approvedQuoteSnapshot = () => null;
    renderLivePreview = () => {};
    exportQuotePdf = async (quote, forPrint) => { quotePrint = forPrint; };
    exportSalesInvoicePdf = async (invoice, forPrint) => { invoicePrint = forPrint; };
    window.print = () => { throw new Error('Direct printing is not allowed'); };
  `, context);
  await vm.runInContext("printQuote({clientName:'Client'})", context);
  await vm.runInContext("printSalesInvoice({clientName:'Client'})", context);
  assert.equal(vm.runInContext('quotePrint && invoicePrint', context), true);
});

test('invoice sharing prepares the watermarked PDF and requires a separate share action', async () => {
  const context = invoiceShareContext();
  const html = vm.runInContext('renderInvoiceDetail(state.invoices[0])', context);
  assert.ok(html.indexOf('data-action="share-invoice-pdf"') >= 0);
  assert.ok(html.indexOf('data-action="share-invoice-pdf"') < html.indexOf('data-action="export-invoice-pdf"'));
  await vm.runInContext('prepareInvoiceShare(state.invoices[0], trigger)', context);
  assert.equal(vm.runInContext('outputType', context), 'blob');
  assert.equal(vm.runInContext('pdfArgs.watermark === state.settings.watermarks.invoice', context), true);
  assert.equal(vm.runInContext('pdfArgs.filename === invoicePdfFileName(state.invoices[0]) && checkedFile.name === pdfArgs.filename', context), true);
  assert.match(vm.runInContext('dialog.innerHTML', context), /Customer: Invoice customer/);
  assert.match(vm.runInContext('dialog.innerHTML', context), /\+91 9876543210/);
  assert.match(vm.runInContext('dialog.innerHTML', context), /recipient is not selected automatically/);
  assert.equal(vm.runInContext('typeof sharedData', context), 'undefined');
  assert.equal(vm.runInContext('trigger.disabled', context), false);
  await vm.runInContext("dialog.handlers.click({ target: { closest: () => shareButton } })", context);
  assert.equal(vm.runInContext('sharedData.files[0] === checkedFile', context), true);
  assert.equal(vm.runInContext('checkedFile.type', context), 'application/pdf');
  assert.equal(vm.runInContext('dialog.removed', context), true);
  assert.match(vm.runInContext('messages.at(-1)', context), /delivery/i);
});

test('invoice sharing reports unsupported browsers and invalid PDF output', async () => {
  for (const setup of [
    'navigator.share = undefined',
    'navigator.canShare = () => false',
    'pdfOutput = undefined',
    "pdfOutput = new Blob([''], { type: 'application/pdf' })"
  ]) {
    const context = invoiceShareContext();
    vm.runInContext(setup, context);
    await vm.runInContext('prepareInvoiceShare(state.invoices[0], trigger)', context);
    assert.match(vm.runInContext('messages.at(-1)', context), /export/i);
    assert.equal(vm.runInContext('typeof dialog', context), 'undefined');
    assert.equal(vm.runInContext('trigger.disabled', context), false);
  }
});

test('invoice sharing handles cancellation and prevents sharing stale or unauthorized data', async () => {
  const canceled = invoiceShareContext();
  vm.runInContext("navigator.share = async () => { const error = new Error('Canceled'); error.name = 'AbortError'; throw error; }", canceled);
  await vm.runInContext('prepareInvoiceShare(state.invoices[0], trigger)', canceled);
  await vm.runInContext("dialog.handlers.click({ target: { closest: () => shareButton } })", canceled);
  assert.match(vm.runInContext('messages.at(-1)', canceled), /cancel/i);
  assert.equal(vm.runInContext('dialog.open', canceled), true);
  assert.equal(vm.runInContext('shareButton.disabled', canceled), false);

  const failed = invoiceShareContext();
  vm.runInContext("navigator.share = async () => { throw new Error('Share unavailable'); }", failed);
  await vm.runInContext('prepareInvoiceShare(state.invoices[0], trigger)', failed);
  await vm.runInContext("dialog.handlers.click({ target: { closest: () => shareButton } })", failed);
  assert.match(vm.runInContext('messages.at(-1)', failed), /Share unavailable/);
  assert.equal(vm.runInContext('dialog.open', failed), true);

  const duringPreparation = invoiceShareContext();
  vm.runInContext('preparePdfImages = () => new Promise((resolve) => { releaseImages = resolve; });', duringPreparation);
  const preparation = vm.runInContext('prepareInvoiceShare(state.invoices[0], trigger)', duringPreparation);
  await Promise.resolve();
  vm.runInContext("state.invoices[0].snapshot.clientPhone = '0000000000'; releaseImages();", duringPreparation);
  await preparation;
  assert.equal(vm.runInContext('typeof dialog', duringPreparation), 'undefined');
  assert.match(vm.runInContext('messages.at(-1)', duringPreparation), /changed/i);

  const denied = invoiceShareContext();
  vm.runInContext('hasPermission = () => false', denied);
  await vm.runInContext('prepareInvoiceShare(state.invoices[0], trigger)', denied);
  assert.match(vm.runInContext('messages.at(-1)', denied), /role/i);
  assert.equal(vm.runInContext('typeof pdfArgs', denied), 'undefined');

  for (const change of [
    "state.invoices[0].snapshot.clientPhone = '0000000000'",
    "state.currentInvoiceId = 'another-invoice'",
    "currentView = 'invoices'",
    "hasPermission = () => false"
  ]) {
    const context = invoiceShareContext();
    await vm.runInContext('prepareInvoiceShare(state.invoices[0], trigger)', context);
    vm.runInContext(change, context);
    await vm.runInContext("dialog.handlers.click({ target: { closest: () => shareButton } })", context);
    assert.equal(vm.runInContext('typeof sharedData', context), 'undefined');
    assert.equal(vm.runInContext('dialog.removed', context), true);
    assert.match(vm.runInContext('messages.at(-1)', context), /changed|permission/i);
  }
});

test('watermarks default off and render independently on the four document types', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const old = makeDefaultState();
    delete old.settings.watermarks;
    state = makeSampleHistory(hydrateState(old));
    const before = renderQuotationPaper(state.quotes[0]);
    state.settings.watermarks.quotation = { mode: 'text', text: 'DRAFT <only>', image: '', updatedAt: '2026-01-01' };
    state.settings.watermarks.invoice = { mode: 'image', text: '', image: 'data:image/png;base64,aGVsbG8=', updatedAt: '2026-01-02' };
    state.settings.watermarks.projectStatement = { mode: 'text', text: 'PROJECT', image: '', updatedAt: '2026-01-03' };
    return JSON.stringify({
      before,
      quote: renderQuotationPaper(state.quotes[0]),
      invoice: renderQuotationPaper(state.invoices[0].snapshot, true),
      invoiceStatement: renderInvoicePaymentStatement(state.invoices[0]),
      projectStatement: renderProjectInvoice(state.projects[0])
    });
  })()`, context));
  assert.doesNotMatch(result.before, /document-watermark/);
  assert.match(result.quote, /DRAFT &lt;only&gt;/);
  assert.doesNotMatch(result.quote, /DRAFT <only>/);
  assert.match(result.invoice, /alt="Document watermark"/);
  assert.doesNotMatch(result.invoice, /DRAFT &lt;only&gt;|>PROJECT<\/span>/);
  assert.doesNotMatch(result.invoiceStatement, /document-watermark/);
  assert.match(result.projectStatement, /PROJECT/);
});

test('payment statement headers show current or snapshotted studio phone lists', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeSampleHistory(makeDefaultState());
    state.settings.companyPhone = '1234567890, 9876543210';
    state.settings.companyEmail = '';
    state.invoices[0].snapshot.companyDetails.companyPhone = '1111111111, 2222222222';
    state.invoices[0].snapshot.companyDetails.companyEmail = '';
    return JSON.stringify({
      project: renderProjectInvoice(state.projects[0]),
      invoice: renderInvoicePaymentStatement(state.invoices[0]),
      quotation: renderQuotationPaper(state.quotes[0])
    });
  })()`, context));
  assert.match(result.project, /class="project-invoice-company"[\s\S]*?<span>1234567890, 9876543210<\/span>/);
  assert.match(result.invoice, /class="project-invoice-company"[\s\S]*?<span>1111111111, 2222222222<\/span>/);
  assert.match(result.quotation, /1234567890, 9876543210/);
});

test('watermark settings validate input, preserve other documents and roll back failed saves', async () => {
  const context = appContext();
  vm.runInContext(`
    let fields = {};
    globalThis.FormData = class { get(key) { return Object.hasOwn(fields, key) ? fields[key] : null; } };
    fields = { mode: 'text', text: 'CONFIDENTIAL' };
  `, context);
  await vm.runInContext("saveWatermark({}, 'quotation')", context);
  assert.equal(vm.runInContext('state.settings.watermarks.quotation.text', context), 'CONFIDENTIAL');
  assert.equal(vm.runInContext('state.settings.watermarks.invoice.mode', context), 'none');
  vm.runInContext("fields = { mode: 'image', text: '', image: { name: 'empty.png', type: 'image/png', size: 0 } };", context);
  await vm.runInContext("saveWatermark({}, 'quotation')", context);
  assert.match(vm.runInContext('message', context), /non-empty/);
  vm.runInContext("fields = { mode: 'image', text: '', image: { name: 'mark.png', type: 'image/png', size: 5 } };", context);
  await vm.runInContext("saveWatermark({}, 'invoice')", context);
  assert.equal(vm.runInContext('state.settings.watermarks.invoice.mode', context), 'image');
  vm.runInContext(`
    const previous = JSON.stringify(state.settings.watermarks.invoice);
    saveState = () => false;
    fields = { mode: 'none', text: '', clearImage: 'on' };
  `, context);
  await vm.runInContext("saveWatermark({}, 'invoice')", context);
  assert.equal(vm.runInContext('JSON.stringify(state.settings.watermarks.invoice) === previous', context), true);
  vm.runInContext("driveHistoryReady = false; fields = { mode: 'text', text: 'Denied' };", context);
  await vm.runInContext("saveWatermark({}, 'invoice')", context);
  assert.match(vm.runInContext('message', context), /Connect to Google Drive as an Admin/);
});

test('failed or delayed watermark image uploads do not overwrite newer settings', async () => {
  const context = appContext();
  vm.runInContext(`
    let fields = { mode: 'image', text: '', image: { name: 'mark.png', type: 'image/png', size: 5 } };
    globalThis.FormData = class { get(key) { return Object.hasOwn(fields, key) ? fields[key] : null; } };
    let finishImage;
    readDocumentImage = () => new Promise((resolve) => { finishImage = resolve; });
    const pending = saveWatermark({}, 'quotation');
    fields = { mode: 'text', text: 'LATEST' };
  `, context);
  await vm.runInContext("saveWatermark({}, 'quotation')", context);
  vm.runInContext("finishImage('data:image/png;base64,aGVsbG8=')", context);
  await vm.runInContext('pending', context);
  assert.equal(vm.runInContext('state.settings.watermarks.quotation.text', context), 'LATEST');
  assert.match(vm.runInContext('message', context), /changed while the image was loading/);

  vm.runInContext(`
    fields = { mode: 'image', text: '', image: { name: 'bad.png', type: 'image/png', size: 5 } };
    readDocumentImage = async () => { throw new Error('Image decode failed.'); };
  `, context);
  await vm.runInContext("saveWatermark({}, 'quotation')", context);
  assert.equal(vm.runInContext('state.settings.watermarks.quotation.text', context), 'LATEST');
  assert.match(vm.runInContext('message', context), /Image decode failed/);
});

test('watermark positions and angles are independently saved and legacy settings remain centered', async () => {
  const context = appContext();
  vm.runInContext(`
    const legacy = normalizeWatermark({mode:'text', text:'OLD', image:'', updatedAt:'2026-01-01'});
    let fields = {mode:'text', text:'QUOTE', position:'top-left', angle:'up-45'};
    globalThis.FormData = class { get(key) { return Object.hasOwn(fields, key) ? fields[key] : null; } };
  `, context);
  assert.equal(vm.runInContext('legacy.position', context), 'center');
  assert.equal(vm.runInContext('legacy.angle', context), 'horizontal');
  await vm.runInContext("saveWatermark({}, 'quotation')", context);
  vm.runInContext("fields = {mode:'text', text:'INVOICE', position:'bottom-right', angle:'down-30'}", context);
  await vm.runInContext("saveWatermark({}, 'invoice')", context);
  assert.equal(vm.runInContext('state.settings.watermarks.quotation.position', context), 'top-left');
  assert.equal(vm.runInContext('state.settings.watermarks.quotation.angle', context), 'up-45');
  assert.equal(vm.runInContext('state.settings.watermarks.invoice.position', context), 'bottom-right');
  assert.match(vm.runInContext("renderDocumentWatermark('quotation')", context), /--watermark-x:60mm;--watermark-y:60mm;--watermark-size:120mm;--watermark-angle:-45deg/);
  assert.match(vm.runInContext("renderDocumentWatermark('invoice')", context), /--watermark-x:calc\(100% - 60mm\);--watermark-y:calc\(100% - 60mm\);--watermark-size:120mm;--watermark-angle:30deg/);
  vm.runInContext("fields = {mode:'text', text:'BAD', position:'outside', angle:'up-45'}", context);
  await vm.runInContext("saveWatermark({}, 'quotation')", context);
  assert.equal(vm.runInContext('state.settings.watermarks.quotation.text', context), 'QUOTE');
  assert.match(vm.runInContext('message', context), /invalid/);
  assert.throws(() => vm.runInContext("normalizeWatermark({...legacy, angle:'sideways'})", context), /invalid/);
});

test('watermark revisions merge independently and reject stale or conflicting changes', async () => {
  const context = appContext();
  vm.runInContext(`
    const local = hydrateState(makeDefaultState());
    const remote = hydrateState(makeDefaultState());
    local.settings.watermarks.quotation = { mode: 'text', text: 'DRAFT', image: '', updatedAt: '2026-01-01' };
    remote.settings.watermarks.invoice = { mode: 'text', text: 'COPY', image: '', updatedAt: '2026-01-02' };
    const combined = hydrateState(mergeDriveData(local, remote));
  `, context);
  assert.equal(vm.runInContext('combined.settings.watermarks.quotation.text', context), 'DRAFT');
  assert.equal(vm.runInContext('combined.settings.watermarks.invoice.text', context), 'COPY');
  assert.equal(vm.runInContext('withoutSharedImages(combined.settings).watermarks.invoice.mode', context), 'none');
  assert.throws(() => vm.runInContext(`
    remote.settings.watermarks.quotation = { mode: 'text', text: 'OTHER', image: '', updatedAt: '2026-01-01' };
    mergeDriveData(local, remote);
  `, context), /watermark has conflicting changes/);
  assert.throws(() => vm.runInContext("normalizeWatermark({mode:'image',text:'',image:'javascript:bad',updatedAt:''})", context), /invalid/);
  vm.runInContext(`
    state = hydrateState(makeDefaultState());
    const newer = hydrateState(makeDefaultState());
    newer.settings.watermarks.quotation = { mode: 'text', text: 'REMOTE', image: '', updatedAt: '2026-02-01' };
    driveAccessToken = 'token';
    driveAccessTokenExpiresAt = Date.now() + 100000;
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'backup' });
    loadDriveBackup = async () => newer;
    uploadDriveFile = async () => { window.uploaded = true; };
  `, context);
  await assert.rejects(vm.runInContext('persistDriveHistory()', context), /watermark changed on another computer/);
  assert.equal(vm.runInContext('window.uploaded', context), undefined);
});

test('browser PDF overlays the watermark on every generated page', async () => {
  const context = appContext();
  vm.runInContext(`
    const original = { cloneNode: () => ({ classList: { add() {} } }) };
    const pages = [];
    const pdf = {
      internal: { pageSize: { getWidth: () => 210, getHeight: () => 297 } },
      getNumberOfPages: () => 3,
      setPage: (page) => pages.push({ page }),
      addImage: (image, type, x, y, width, height) => Object.assign(pages[pages.length - 1], { image, type, x, y, width, height })
    };
    createWatermarkOverlay = async () => 'transparent-watermark';
    window.html2pdf = () => ({
      set() { return this; }, from() { return this; }, toPdf() { return this; }, get() { return this; },
      then(callback) { this.callback = callback; return this; }, save() { return this.callback(pdf); }
    });
  `, context);
  await vm.runInContext("createBrowserPdf(original, 'test.pdf', { mode: 'text', text: 'DRAFT', image: '', updatedAt: '' }).save()", context);
  const pages = JSON.parse(vm.runInContext('JSON.stringify(pages)', context));
  assert.deepEqual(pages.map((page) => page.page), [1, 2, 3]);
  assert.ok(pages.every((page) => page.image === 'transparent-watermark' && page.x === 25 && page.y === 68.5 && page.width === 160 && page.height === 160));
  vm.runInContext('pages.length = 0', context);
  await vm.runInContext("createBrowserPdf(original, 'test.pdf', { mode: 'image', text: '', image: 'data:image/png;base64,aGVsbG8=', position: 'bottom-right', angle: 'up-45', updatedAt: '' }).save()", context);
  const cornerPages = JSON.parse(vm.runInContext('JSON.stringify(pages)', context));
  assert.ok(cornerPages.every((page) => page.x === 78 && page.y === 167 && page.width === 120 && page.height === 120));
});

test('desktop export saves the rendered image PDF with the selected watermark', async () => {
  const context = appContext();
  vm.runInContext(`
    const paper = {};
    const watermark = { mode: 'text', text: 'DRAFT' };
    const bytes = new ArrayBuffer(16);
    let captured;
    window.html2pdf = () => {};
    createBrowserPdf = (input, name, mark) => ({
      async outputPdf(format) {
        captured = { input, name, mark, format };
        return bytes;
      }
    });
    window.quoteStudio = {
      async exportPdf(details, data) {
        captured.details = details;
        captured.data = data;
        return { canceled: false };
      }
    };
  `, context);
  await vm.runInContext("exportDesktopPdf(paper, { documentType: 'Invoice' }, watermark)", context);
  assert.equal(vm.runInContext("captured.input === paper && captured.mark === watermark && captured.data === bytes", context), true);
  assert.equal(vm.runInContext('captured.format', context), 'arraybuffer');
  assert.equal(vm.runInContext('captured.details.documentType', context), 'Invoice');
  vm.runInContext('delete window.html2pdf', context);
  await assert.rejects(vm.runInContext("exportDesktopPdf(paper, {}, watermark)", context), /PDF export component did not load/);
});

test('browser watermark rotates text and images inside the positioned overlay', async () => {
  const context = appContext();
  vm.runInContext(`
    const calls = [];
    document.createElement = () => ({
      getContext: () => ({
        translate: (...args) => calls.push(['translate', ...args]),
        rotate: (angle) => calls.push(['rotate', angle]),
        scale: (...args) => calls.push(['scale', ...args]),
        measureText: () => ({width:100}),
        fillText: (...args) => calls.push(['text', ...args]),
        drawImage: (...args) => calls.push(['image', ...args.slice(1)])
      }),
      toDataURL: () => 'overlay'
    });
  `, context);
  await vm.runInContext("createWatermarkOverlay(normalizeWatermark({mode:'text',text:'DRAFT',image:'',position:'top-left',angle:'up-45',updatedAt:''}))", context);
  let calls = JSON.parse(vm.runInContext('JSON.stringify(calls)', context));
  assert.deepEqual(calls[0], ['translate', 600, 600]);
  assert.equal(calls[1][1], -Math.PI / 4);
  assert.deepEqual(calls.find((call) => call[0] === 'text'), ['text', 'DRAFT', 0, 0]);
  vm.runInContext('calls.length = 0', context);
  await vm.runInContext("createWatermarkOverlay(normalizeWatermark({mode:'image',text:'',image:'data:image/png;base64,aGVsbG8=',position:'center',angle:'down-30',updatedAt:''}))", context);
  calls = JSON.parse(vm.runInContext('JSON.stringify(calls)', context));
  assert.deepEqual(calls[0], ['translate', 800, 800]);
  assert.equal(calls[1][1], Math.PI / 6);
  assert.deepEqual(calls.find((call) => call[0] === 'image'), ['image', -650, -325, 1300, 650]);
});

test('document templates preserve legacy output and apply independent settings to quotations and invoices', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const old = makeDefaultState();
    delete old.settings.quotationTemplate;
    delete old.settings.invoiceTemplate;
    state = hydrateState(makeSampleHistory(hydrateState(old)));
    const quote = state.quotes[0];
    const invoice = state.invoices[0];
    const original = JSON.stringify([quote, invoice]);
    const classic = renderQuotationPaper(quote);
    state.settings.quotationTemplate = normalizeDocumentTemplate({style:'modern', hiddenFields:['projectName'],
      customFields:[{label:'GST <No>',value:'A&B'}], updatedAt:'2026-01-01'});
    state.settings.invoiceTemplate = normalizeDocumentTemplate({style:'minimal', hiddenFields:['clientPhone','clientAddress'],
      customFields:[{label:'Bank',value:'Example Bank'}], updatedAt:'2026-01-02'});
    const quotation = renderQuotationPaper(quote);
    const invoicePaper = renderQuotationPaper(invoice.snapshot, true);
    const historical = renderQuotationPaper(invoice.versions[0].snapshot, true, false);
    return JSON.stringify({classic, quotation, invoicePaper, historical, unchanged:original === JSON.stringify([quote, invoice])});
  })()`, context));
  assert.match(result.classic, /document-template-classic/);
  assert.match(result.classic, /PROJECT \/ HOME/);
  assert.match(result.quotation, /document-template-modern/);
  assert.match(result.quotation, /GST &lt;No&gt;.*A&amp;B/);
  assert.doesNotMatch(result.quotation, /PROJECT \/ HOME|Example Bank/);
  assert.match(result.invoicePaper, /document-template-minimal/);
  assert.match(result.invoicePaper, /Bank.*Example Bank/);
  assert.doesNotMatch(result.invoicePaper, /PHONE NUMBER|PROPERTY ADDRESS|GST &lt;No&gt;/);
  assert.match(result.historical, /document-template-minimal/);
  assert.match(result.invoicePaper, /quote-items-table[\s\S]*quote-total-grand[\s\S]*Payment terms/);
  assert.equal(result.unchanged, true);
});

test('document templates merge independently and reject conflicting or invalid settings', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const local = hydrateState(makeDefaultState());
    const remote = hydrateState(makeDefaultState());
    local.settings.quotationTemplate = normalizeDocumentTemplate({style:'modern',hiddenFields:[],customFields:[],updatedAt:'2026-01-01'});
    remote.settings.invoiceTemplate = normalizeDocumentTemplate({style:'minimal',hiddenFields:['projectName'],customFields:[],updatedAt:'2026-01-02'});
    remote.settings.updatedAt = '2026-02-01';
    const merged = hydrateState(mergeDriveData(local, remote));
    const safeLocal = withoutSharedImages(merged.settings);
    return JSON.stringify({quote:merged.settings.quotationTemplate, invoice:merged.settings.invoiceTemplate, safeLocal});
  })()`, context));
  assert.equal(result.quote.style, 'modern');
  assert.equal(result.invoice.style, 'minimal');
  assert.equal(result.safeLocal.quotationTemplate.style, 'classic');
  assert.equal(result.safeLocal.invoiceTemplate.style, 'classic');
  assert.throws(() => vm.runInContext(`(() => {
    const a = hydrateState(makeDefaultState()), b = hydrateState(makeDefaultState());
    a.settings.quotationTemplate = {style:'modern',hiddenFields:[],customFields:[],updatedAt:'same'};
    b.settings.quotationTemplate = {style:'minimal',hiddenFields:[],customFields:[],updatedAt:'same'};
    return mergeDriveData(a,b);
  })()`, context), /conflicting/);
  assert.throws(() => vm.runInContext("normalizeDocumentTemplate({style:'unknown',hiddenFields:[],customFields:[],updatedAt:''})", context), /invalid/);
  assert.throws(() => vm.runInContext("normalizeDocumentTemplate({style:'classic',hiddenFields:[],customFields:[{label:'',value:'x'}],updatedAt:''})", context), /invalid/);
  assert.throws(() => vm.runInContext("normalizeDocumentTemplate({style:'classic',hiddenFields:['tax'],customFields:[],updatedAt:''})", context), /invalid/);
  assert.throws(() => vm.runInContext("normalizeDocumentTemplate({style:'classic',hiddenFields:[],customFields:Array(9).fill({label:'x',value:'y'}),updatedAt:''})", context), /invalid/);
});

test('template merge preserves unversioned custom layouts over stripped placeholders in either direction', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const local = hydrateState(makeDefaultState()), remote = hydrateState(makeDefaultState());
    remote.settings.quotationTemplate.customFields = [{label:'Reference',value:'CUSTOM-01'}];
    const stripped = {...remote, settings:withoutSharedImages(remote.settings)};
    return JSON.stringify([
      mergeDriveData(stripped,remote).settings.quotationTemplate,
      mergeDriveData(remote,stripped).settings.quotationTemplate
    ]);
  })()`, context));
  for (const template of result) assert.deepEqual(template.customFields, [{label:'Reference',value:'CUSTOM-01'}]);
});

test('template merge accepts equivalent visibility ordering but rejects two unversioned custom copies', () => {
  const context = appContext();
  assert.doesNotThrow(() => vm.runInContext(`(() => {
    const local = hydrateState(makeDefaultState()), remote = hydrateState(makeDefaultState());
    local.settings.invoiceTemplate.hiddenFields = ['projectName','clientPhone'];
    remote.settings.invoiceTemplate.hiddenFields = ['clientPhone','projectName'];
    mergeDriveData(local,remote);
  })()`, context));
  assert.throws(() => vm.runInContext(`(() => {
    const local = hydrateState(makeDefaultState()), remote = hydrateState(makeDefaultState());
    local.settings.invoiceTemplate.style = 'modern';
    remote.settings.invoiceTemplate.style = 'minimal';
    mergeDriveData(local,remote);
  })()`, context), /conflicting changes/);
});

test('template settings save and roll back safely, and require a connected Admin', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState(makeDefaultState());
    const sections = {
      quotationTemplate: {querySelectorAll:() => [{querySelector:(selector) => ({value:selector.includes('label') ? 'GST' : 'ABC'})}]},
      invoiceTemplate: {querySelectorAll:() => []}
    };
    const form = {querySelector:(selector) => sections[selector.includes('quotationTemplate') ? 'quotationTemplate' : 'invoiceTemplate']};
    globalThis.FormData = class {
      get(key) { return key === 'quotationTemplate-style' ? 'modern' : 'minimal'; }
      getAll(key) { return key.startsWith('quotationTemplate') ? ['clientPhone','clientAddress'] : ['clientPhone','clientAddress','projectName']; }
    };
    saveDocumentTemplates(form);
    const saved = hydrateState(JSON.parse(JSON.stringify(state)));
    const html = renderDocumentTemplateSettings();
    saveState = () => false;
    sections.quotationTemplate.querySelectorAll = () => [];
    saveDocumentTemplates(form);
    const rolledBack = JSON.stringify(state.settings.quotationTemplate) === JSON.stringify(saved.settings.quotationTemplate);
    driveHistoryReady = false;
    const offline = renderDocumentTemplateSettings();
    saveDocumentTemplates(form);
    return JSON.stringify({saved:saved.settings, html, offline, rolledBack, message});
  })()`, context));
  assert.equal(result.saved.quotationTemplate.style, 'modern');
  assert.deepEqual(result.saved.quotationTemplate.hiddenFields, ['projectName']);
  assert.deepEqual(result.saved.quotationTemplate.customFields, [{label:'GST',value:'ABC'}]);
  assert.equal(result.saved.invoiceTemplate.style, 'minimal');
  assert.match(result.html, /Save templates/);
  assert.match(result.offline, /fieldset[^>]*disabled/);
  assert.equal(result.rolledBack, true);
  assert.match(result.message, /Connect to Google Drive as an Admin/);
});

test('stale template changes prevent uploading unrelated edits', async () => {
  const context = appContext();
  vm.runInContext(`
    state = hydrateState(makeDefaultState());
    driveAccessToken = 'token';
    driveAccessTokenExpiresAt = Date.now() + 60000;
    const remoteTemplateState = hydrateState(JSON.parse(JSON.stringify(state)));
    remoteTemplateState.settings.invoiceTemplate = normalizeDocumentTemplate({
      style:'modern', hiddenFields:[], customFields:[{label:'Example',value:'Value'}], updatedAt:'2026-01-02'
    });
    findOrCreateDriveFolder = async () => ({id:'folder'});
    findDriveFile = async () => ({id:'backup'});
    loadDriveBackup = async () => remoteTemplateState;
    let uploadedTemplateTest = false;
    uploadDriveFile = async () => { uploadedTemplateTest = true; };
  `, context);
  await assert.rejects(vm.runInContext('persistDriveHistory()', context), /document template changed on another computer/);
  assert.equal(vm.runInContext('uploadedTemplateTest', context), false);
});

test('shared signature survives hydration and settings merges', async () => {
  const context = appContext();
  await vm.runInContext("uploadAuthorizedSignature({ type: 'image/png', size: 5 })", context);
  assert.equal(vm.runInContext('state.settings.authorizedSignatureImage', context), 'data:image/png;base64,aGVsbG8=');
  assert.equal(vm.runInContext('hydrateState(JSON.parse(JSON.stringify(state))).settings.authorizedSignatureImage', context), 'data:image/png;base64,aGVsbG8=');
  vm.runInContext(`
    const remote = hydrateState(makeDefaultState());
    const local = hydrateState(JSON.parse(JSON.stringify(state)));
    local.settings.updatedAt = '9999-01-01';
    const merged = mergeDriveData(local, remote);
  `, context);
  assert.equal(vm.runInContext('merged.settings.authorizedSignatureImage', context), 'data:image/png;base64,aGVsbG8=');
  assert.throws(() => vm.runInContext("hydrateState({ ...makeDefaultState(), settings: { ...makeDefaultState().settings, authorizedSignatureImage: 'javascript:alert(1)' } })", context), /signature image is invalid/);
});

test('signature revisions merge independently from other settings and preserve removals', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const local = hydrateState(makeDefaultState());
    const remote = hydrateState(makeDefaultState());
    local.settings.authorizedSignatureImage = 'data:image/png;base64,b2xk';
    local.settings.authorizedSignatureUpdatedAt = '2026-01-02';
    remote.settings.authorizedSignatureImage = '';
    remote.settings.authorizedSignatureUpdatedAt = '2026-01-03';
    local.settings.updatedAt = '2026-01-04';
    remote.settings.updatedAt = '2026-01-01';
    return JSON.stringify([mergeDriveData(local, remote).settings, mergeDriveData(remote, local).settings]);
  })()`, context));
  for (const settings of result) {
    assert.equal(settings.authorizedSignatureImage, '');
    assert.equal(settings.authorizedSignatureUpdatedAt, '2026-01-03');
  }
});

test('signature is not cached in local app settings', () => {
  const context = appContext();
  vm.runInContext(`
    let stored = {};
    localStorage.setItem = (key, value) => { stored[key] = value; };
    state.settings.authorizedSignatureImage = 'data:image/png;base64,b2xk';
    state.settings.authorizedSignatureUpdatedAt = '2026-01-01';
    realSaveState({ syncDrive: false });
  `, context);
  assert.equal(vm.runInContext('JSON.parse(stored[STORAGE_KEY]).settings.authorizedSignatureImage', context), '');
  assert.equal(vm.runInContext('state.settings.authorizedSignatureImage', context), 'data:image/png;base64,b2xk');
});

test('second signature is independently saved, validated, merged and excluded from local settings', async () => {
  const context = appContext();
  await vm.runInContext("uploadAuthorizedSignature({ type: 'image/png', size: 5 }, '2')", context);
  const result = JSON.parse(vm.runInContext(`(() => {
    const restored = hydrateState(JSON.parse(JSON.stringify(state)));
    const remote = hydrateState(makeDefaultState());
    const merged = mergeDriveData(restored, remote);
    let stored = {};
    localStorage.setItem = (key, value) => { stored[key] = value; };
    realSaveState({ syncDrive: false });
    const local = JSON.parse(stored[STORAGE_KEY]);
    saveState = () => false;
    const saved = saveAuthorizedSignature('', '2');
    return JSON.stringify({restored: restored.settings, merged: merged.settings, local: local.settings,
      saved, current: state.settings.authorizedSignatureImage2});
  })()`, context));
  assert.equal(result.restored.authorizedSignatureImage, '');
  assert.equal(result.restored.authorizedSignatureImage2, 'data:image/png;base64,aGVsbG8=');
  assert.equal(result.merged.authorizedSignatureImage2, result.restored.authorizedSignatureImage2);
  assert.equal(result.local.authorizedSignatureImage2, '');
  assert.equal(result.local.authorizedSignatureUpdatedAt2, '');
  assert.equal(result.saved, false);
  assert.equal(result.current, result.restored.authorizedSignatureImage2);
  assert.throws(() => vm.runInContext("hydrateState({ ...makeDefaultState(), settings: { ...makeDefaultState().settings, authorizedSignatureImage2: 'javascript:alert(1)' } })", context), /signature image is invalid/);
});

test('a remote change to signature image 2 blocks a stale save', async () => {
  const context = appContext();
  vm.runInContext(`
    driveAccessToken = 'token';
    driveAccessTokenExpiresAt = Date.now() + 60000;
    const remoteSecondSignature = hydrateState(JSON.parse(JSON.stringify(state)));
    remoteSecondSignature.settings.authorizedSignatureImage2 = 'data:image/png;base64,bmV3';
    remoteSecondSignature.settings.authorizedSignatureUpdatedAt2 = '2026-01-02';
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'backup' });
    loadDriveBackup = async () => remoteSecondSignature;
    let uploadedSecondSignature = false;
    uploadDriveFile = async () => { uploadedSecondSignature = true; };
  `, context);
  await assert.rejects(vm.runInContext('persistDriveHistory()', context), /signature changed on another computer/);
  assert.equal(vm.runInContext('uploadedSecondSignature', context), false);
});

test('a slower second signature upload cannot overwrite a newer image', async () => {
  const context = appContext();
  vm.runInContext(`
    let finishSignatureRead;
    readDocumentImage = () => new Promise((resolve) => { finishSignatureRead = resolve; });
    const pendingSignature = uploadAuthorizedSignature({ type: 'image/png', size: 5 }, '2');
    saveAuthorizedSignature('data:image/png;base64,bmV3', '2');
    finishSignatureRead('data:image/png;base64,b2xk');
  `, context);
  await vm.runInContext('pendingSignature', context);
  assert.equal(vm.runInContext('state.settings.authorizedSignatureImage2', context), 'data:image/png;base64,bmV3');
  assert.match(vm.runInContext('message', context), /signature changed while the image was loading/);
});

test('switching Google accounts does not copy the old workspace signature', async () => {
  const context = appContext();
  vm.runInContext(`
    state.settings.authorizedSignatureImage = 'data:image/png;base64,b2xk';
    state.settings.authorizedSignatureUpdatedAt = '2026-01-01';
    state.settings.authorizedSignatureImage2 = 'data:image/png;base64,b2xk';
    state.settings.authorizedSignatureUpdatedAt2 = '2026-01-01';
    state.settings.instagramQrImage = 'data:image/png;base64,b2xk';
    state.settings.instagramQrUpdatedAt = '2026-01-01';
    const remote = hydrateState(makeDefaultState());
    let uploaded;
    getDriveAccessToken = async () => 'token';
    driveApiRequest = async () => ({ email: 'other@example.test' });
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'backup' });
    loadDriveBackup = async () => remote;
    uploadDriveFile = async (token, folder, name, contents) => { uploaded = JSON.parse(contents); };
    clearSyncedInvoiceRecovery = () => {};
  `, context);
  await vm.runInContext('syncDrive(true)', context);
  assert.equal(vm.runInContext('uploaded.settings.authorizedSignatureImage', context), '');
  assert.equal(vm.runInContext('state.settings.authorizedSignatureImage', context), '');
  assert.equal(vm.runInContext('uploaded.settings.authorizedSignatureImage2', context), '');
  assert.equal(vm.runInContext('state.settings.authorizedSignatureImage2', context), '');
  assert.equal(vm.runInContext('uploaded.settings.instagramQrImage', context), '');
  assert.equal(vm.runInContext('state.settings.instagramQrImage', context), '');
});

test('a remote signature change blocks a stale save instead of silently replacing it', async () => {
  const context = appContext();
  vm.runInContext(`
    state.settings.authorizedSignatureImage = 'data:image/png;base64,b2xk';
    state.settings.authorizedSignatureUpdatedAt = '2026-01-01';
    driveAccessToken = 'token';
    driveAccessTokenExpiresAt = Date.now() + 60000;
    const remote = hydrateState(JSON.parse(JSON.stringify(state)));
    remote.settings.authorizedSignatureImage = 'data:image/png;base64,bmV3';
    remote.settings.authorizedSignatureUpdatedAt = '2026-01-02';
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'backup' });
    loadDriveBackup = async () => remote;
    let uploaded = false;
    uploadDriveFile = async () => { uploaded = true; };
  `, context);
  await assert.rejects(vm.runInContext('persistDriveHistory()', context), /signature changed on another computer/);
  assert.equal(vm.runInContext('uploaded', context), false);
});

test('signature changes reject invalid files and require an authorized connected user', async () => {
  const context = appContext();
  await vm.runInContext("uploadAuthorizedSignature({ type: 'image/svg+xml', size: 5 })", context);
  assert.equal(vm.runInContext('state.settings.authorizedSignatureImage', context), '');
  assert.match(vm.runInContext('message', context), /PNG, JPEG or WebP/);
  await vm.runInContext("uploadAuthorizedSignature({ type: 'image/png', size: 524289 })", context);
  assert.equal(vm.runInContext('state.settings.authorizedSignatureImage', context), '');
  vm.runInContext("state.settings.roleAssignments = [{ email: 'admin@example.test', role: 'viewer' }]", context);
  await vm.runInContext("uploadAuthorizedSignature({ type: 'image/png', size: 5 })", context);
  assert.equal(vm.runInContext('state.settings.authorizedSignatureImage', context), '');
  assert.match(vm.runInContext('message', context), /Admin/);
  vm.runInContext("state.settings.roleAssignments = []; driveHistoryReady = false", context);
  await vm.runInContext("uploadAuthorizedSignature({ type: 'image/png', size: 5 })", context);
  assert.equal(vm.runInContext('state.settings.authorizedSignatureImage', context), '');
});

test('failed signature image reads and failed saves do not replace the previous signature', async () => {
  const context = appContext();
  vm.runInContext(`
    state.settings.authorizedSignatureImage = 'data:image/png;base64,b2xk';
    Image = class { async decode() { throw new Error('Invalid image'); } };
  `, context);
  await vm.runInContext("uploadAuthorizedSignature({ type: 'image/png', size: 5 })", context);
  assert.equal(vm.runInContext('state.settings.authorizedSignatureImage', context), 'data:image/png;base64,b2xk');
  assert.match(vm.runInContext('message', context), /Invalid image/);
  vm.runInContext('saveState = () => false', context);
  assert.equal(vm.runInContext("saveAuthorizedSignature('')", context), false);
  assert.equal(vm.runInContext('state.settings.authorizedSignatureImage', context), 'data:image/png;base64,b2xk');
});

test('quotation QR uploads are independent, persisted to Drive state and limited to quotations', async () => {
  const context = appContext();
  await vm.runInContext("uploadQuotationQrCode(QUOTATION_QR_CODES[0], { type: 'image/png', size: 5 })", context);
  vm.runInContext("saveQuotationQrCode(QUOTATION_QR_CODES[1], 'data:image/png;base64,bWFw')", context);
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState(makeSampleHistory(state));
    const restored = hydrateState(JSON.parse(JSON.stringify(state)));
    const quote = renderQuotationPaper(state.quotes[0]);
    const invoice = renderQuotationPaper(state.invoices[0].snapshot, true);
    return JSON.stringify({ settings: restored.settings, quote, invoice, statement: renderInvoicePaymentStatement(state.invoices[0]) });
  })()`, context));
  assert.equal(result.settings.instagramQrImage, 'data:image/png;base64,aGVsbG8=');
  assert.equal(result.settings.googleMapsQrImage, 'data:image/png;base64,bWFw');
  assert.match(result.quote, /alt="Instagram QR code"/);
  assert.match(result.quote, /alt="Google Maps QR code"/);
  assert.doesNotMatch(result.invoice, /QR code/);
  assert.doesNotMatch(result.statement, /QR code/);
  vm.runInContext("saveQuotationQrCode(QUOTATION_QR_CODES[0], '')", context);
  assert.equal(vm.runInContext('state.settings.instagramQrImage', context), '');
  assert.equal(vm.runInContext('state.settings.googleMapsQrImage', context), 'data:image/png;base64,bWFw');
  const updatedQuote = vm.runInContext('renderQuotationPaper(state.quotes[0])', context);
  assert.doesNotMatch(updatedQuote, /Instagram QR code/);
  assert.match(updatedQuote, /Google Maps QR code/);
});

test('QR image changes require permission, connectivity and valid files; errors preserve existing images', async () => {
  const context = appContext();
  vm.runInContext("state.settings.instagramQrImage = 'data:image/png;base64,b2xk'", context);
  await vm.runInContext("uploadQuotationQrCode(QUOTATION_QR_CODES[0], { type: 'image/svg+xml', size: 5 })", context);
  assert.match(vm.runInContext('message', context), /PNG, JPEG or WebP/);
  await vm.runInContext("uploadQuotationQrCode(QUOTATION_QR_CODES[0], { type: 'image/png', size: 524289 })", context);
  assert.equal(vm.runInContext('state.settings.instagramQrImage', context), 'data:image/png;base64,b2xk');
  vm.runInContext("Image = class { async decode() { throw new Error('Invalid image'); } }", context);
  await vm.runInContext("uploadQuotationQrCode(QUOTATION_QR_CODES[0], { type: 'image/png', size: 5 })", context);
  assert.match(vm.runInContext('message', context), /Invalid image/);
  vm.runInContext("saveState = () => false", context);
  assert.equal(vm.runInContext("saveQuotationQrCode(QUOTATION_QR_CODES[0], '')", context), false);
  assert.equal(vm.runInContext('state.settings.instagramQrImage', context), 'data:image/png;base64,b2xk');
  vm.runInContext("state.settings.roleAssignments = [{ email: 'admin@example.test', role: 'viewer' }]", context);
  assert.equal(vm.runInContext("saveQuotationQrCode(QUOTATION_QR_CODES[0], '')", context), false);
  assert.match(vm.runInContext('message', context), /Admin/);
  vm.runInContext("state.settings.roleAssignments = []; driveHistoryReady = false", context);
  await vm.runInContext("uploadQuotationQrCode(QUOTATION_QR_CODES[0], { type: 'image/png', size: 5 })", context);
  assert.equal(vm.runInContext('state.settings.instagramQrImage', context), 'data:image/png;base64,b2xk');
  assert.throws(() => vm.runInContext("hydrateState({ ...makeDefaultState(), settings: { ...makeDefaultState().settings, instagramQrImage: 'javascript:alert(1)' } })", context), /QR image is invalid/);
});

test('a slower QR upload cannot overwrite a newer change', async () => {
  const context = appContext();
  vm.runInContext(`
    let finishRead;
    readDocumentImage = () => new Promise((resolve) => { finishRead = resolve; });
    const pending = uploadQuotationQrCode(QUOTATION_QR_CODES[0], { type: 'image/png', size: 5 });
    saveQuotationQrCode(QUOTATION_QR_CODES[0], 'data:image/png;base64,bmV3');
    finishRead('data:image/png;base64,b2xk');
  `, context);
  await vm.runInContext('pending', context);
  assert.equal(vm.runInContext('state.settings.instagramQrImage', context), 'data:image/png;base64,bmV3');
  assert.match(vm.runInContext('message', context), /QR code changed/);
});

test('QR revisions merge independently, retain removals and do not leak across accounts or local storage', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const local = hydrateState(makeDefaultState());
    const remote = hydrateState(makeDefaultState());
    local.settings.instagramQrImage = 'data:image/png;base64,b2xk';
    local.settings.instagramQrUpdatedAt = '2026-01-01';
    local.settings.googleMapsQrImage = 'data:image/png;base64,bWFw';
    local.settings.googleMapsQrUpdatedAt = '2026-01-03';
    remote.settings.instagramQrUpdatedAt = '2026-01-02';
    remote.settings.updatedAt = '2026-01-04';
    const merged = mergeDriveData(local, remote).settings;
    state.settings = merged;
    let stored;
    localStorage.setItem = (key, value) => { stored = JSON.parse(value); };
    realSaveState({ syncDrive: false });
    return JSON.stringify({ merged, stored: stored.settings, otherAccount: withoutSharedImages(merged) });
  })()`, context));
  assert.equal(result.merged.instagramQrImage, '');
  assert.equal(result.merged.instagramQrUpdatedAt, '2026-01-02');
  assert.equal(result.merged.googleMapsQrImage, 'data:image/png;base64,bWFw');
  assert.equal(result.stored.googleMapsQrImage, '');
  assert.equal(result.otherAccount.googleMapsQrImage, '');
  assert.throws(() => vm.runInContext(`(() => {
    const local = makeDefaultState(), remote = makeDefaultState();
    local.settings.instagramQrUpdatedAt = remote.settings.instagramQrUpdatedAt = '2026-01-01';
    local.settings.instagramQrImage = 'data:image/png;base64,b2xk';
    remote.settings.instagramQrImage = 'data:image/png;base64,bmV3';
    return mergeDriveData(local, remote);
  })()`, context), /Instagram QR code has conflicting changes/);
});

test('stale remote QR changes prevent an upload instead of silently replacing the code', async () => {
  const context = appContext();
  vm.runInContext(`
    state.settings.instagramQrImage = 'data:image/png;base64,b2xk';
    state.settings.instagramQrUpdatedAt = '2026-01-01';
    driveAccessToken = 'token';
    driveAccessTokenExpiresAt = Date.now() + 60000;
    const remote = hydrateState(JSON.parse(JSON.stringify(state)));
    remote.settings.instagramQrImage = 'data:image/png;base64,bmV3';
    remote.settings.instagramQrUpdatedAt = '2026-01-02';
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'backup' });
    loadDriveBackup = async () => remote;
    let uploaded = false;
    uploadDriveFile = async () => { uploaded = true; };
  `, context);
  await assert.rejects(vm.runInContext('persistDriveHistory()', context), /Instagram QR code changed/);
  assert.equal(vm.runInContext('uploaded', context), false);
});

test('signature appears on supported exported documents', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeSampleHistory(makeDefaultState());
    state.settings.authorizedSignatureImage = 'data:image/png;base64,aGVsbG8=';
    const invoice = state.invoices[0];
    return JSON.stringify([
      renderQuotationPaper(state.quotes[0]),
      renderQuotationPaper(invoice.snapshot, true),
      renderInvoicePaymentStatement(invoice),
      renderProjectInvoice(state.projects[0])
    ]);
  })()`, context));
  for (const html of result) assert.match(html, /alt="Authorized signature and stamp"/);
});

test('invoice uses its selected signature while other documents retain the default', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    state.settings.authorizedSignatureImage = 'data:image/png;base64,b25l';
    state.settings.authorizedSignatureImage2 = 'data:image/png;base64,dHdv';
    const invoice = state.invoices[0];
    invoice.snapshot.signatureImage = '2';
    const current = renderQuotationPaper(invoice.snapshot, true, true, invoice);
    const statement = renderInvoicePaymentStatement(invoice);
    const quote = renderQuotationPaper(state.quotes[0]);
    const project = renderProjectInvoice(state.projects[0]);
    editingInvoiceId = invoice.id;
    invoiceDraftSnapshot = invoice.snapshot;
    invoiceDraftItems = invoice.snapshot.items;
    const editor = renderInvoiceEditor(invoice);
    return JSON.stringify({current, statement, quote, project, editor, settings: renderSettings()});
  })()`, context));
  for (const html of [result.current, result.statement]) assert.match(html, /data:image\/png;base64,dHdv/);
  for (const html of [result.quote, result.project]) assert.match(html, /data:image\/png;base64,b25l/);
  assert.match(result.editor, /<option value="2" selected\s*>Image 2/);
  assert.match(result.settings, /data-signature-input="1"/);
  assert.match(result.settings, /data-signature-input="2"/);
});

test('missing selected second signature blocks invoice and statement exports', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState(makeSampleHistory(makeDefaultState()));
    const invoice = state.invoices[0];
    invoice.snapshot.signatureImage = '2';
    let exports = 0;
    printSalesInvoice = () => { exports++; };
    exportSalesInvoicePdf = () => { exports++; };
    prepareInvoiceShare = () => { exports++; };
    exportPaymentStatementPdf = () => { exports++; };
    const warning = renderInvoiceDetail(invoice);
    for (const action of ['print-invoice', 'export-invoice-pdf', 'share-invoice-pdf', 'export-invoice-statement']) {
      handleAction({dataset:{action, invoiceId:invoice.id}});
      if (!message.includes('image 2 is missing')) throw new Error('Missing signature warning was not shown');
    }
    return JSON.stringify({warning, exports});
  })()`, context));
  assert.match(result.warning, /Signature image 2 is no longer uploaded/);
  assert.equal(result.exports, 0);
});

test('client agreements carry the GSTIN, highlighted payment schedule, clauses, signatures and their own watermark', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = hydrateState({ ...makeSampleHistory(makeDefaultState()), settings: { ...makeDefaultState().settings, companyGstin: ' 29abcde1234f1z5 ' } });
    const invalid = hydrateState({ ...makeDefaultState(), settings: { ...makeDefaultState().settings, companyGstin: '12345' } }).settings.companyGstin;
    state.settings.agreementClauses = 'Clause one <b>\\n\\nClause two';
    state.settings.watermarks.agreement = { ...defaultWatermark(), mode: 'text', text: 'AGREEMENT COPY', updatedAt: '' };
    const invoice = state.invoices[0];
    const sampleRecord = Boolean(invoice.agreement);
    delete invoice.agreement;
    const quote = state.quotes[0];
    const invoiceAgreement = renderAgreementDocument(agreementSource('invoice:' + invoice.id));
    const quoteAgreement = renderAgreementDocument(agreementSource('quote:' + quote.id));
    const legacyView = renderAgreements();
    let exported = null;
    exportPaymentStatementPdf = (...args) => { exported = args; };
    handleAction({ dataset: { action: 'export-agreement-pdf', agreementSource: 'invoice:' + invoice.id } });
    state.settings.agreementClauses = '';
    const defaults = renderAgreementDocument(agreementSource('invoice:' + invoice.id));
    saveState = () => true; showView = () => {}; showToast = () => {};
    handleAction({ dataset: { action: 'generate-invoice-agreement', invoiceId: invoice.id } });
    return JSON.stringify({ gstin: state.settings.companyGstin, invalid, invoiceAgreement, quoteAgreement, defaults, sampleRecord, legacyView,
      generated: invoice.agreement, selected: selectedAgreementSource, invoiceId: invoice.id,
      exported: exported && exported.slice(1), invoiceNumber: invoice.number, quoteNumber: quote.number,
      watermarkKeys: WATERMARK_DOCUMENTS.map(([key]) => key), view: renderAgreements() });
  })()`, context));
  assert.equal(result.sampleRecord, true);
  assert.match(result.legacyView, /data-action="generate-invoice-agreement"/);
  assert.equal(result.generated.number, `AGR-${result.invoiceNumber}`);
  assert.match(result.generated.clauses[0], /Scope of work:/);
  assert.equal(result.selected, `invoice:${result.invoiceId}`);
  assert.doesNotMatch(result.view, /data-action="generate-invoice-agreement"/);
  assert.match(result.view, /Generated .* when/);
  assert.equal(result.gstin, '29ABCDE1234F1Z5');
  assert.equal(result.invalid, '');
  assert.ok(result.watermarkKeys.includes('agreement'));
  assert.match(result.invoiceAgreement, /INTERIOR DESIGN AGREEMENT/);
  assert.match(result.invoiceAgreement, /GSTIN 29ABCDE1234F1Z5/);
  assert.match(result.invoiceAgreement, /AGREEMENT COPY/);
  assert.match(result.invoiceAgreement, /class="agreement-schedule">\s*<table class="invoice-process-table"/);
  assert.match(result.invoiceAgreement, /<ol class="agreement-clauses"><li>Clause one &lt;b&gt;<\/li><li>Clause two<\/li><\/ol>/);
  assert.match(result.invoiceAgreement, /Authorized signature/);
  assert.match(result.invoiceAgreement, /The Client<\/strong>/);
  assert.ok(result.invoiceAgreement.includes(`invoice <strong>${result.invoiceNumber}</strong>`));
  assert.ok(result.quoteAgreement.includes(`quotation <strong>${result.quoteNumber}</strong>`));
  assert.match(result.quoteAgreement, /class="agreement-schedule">\s*<table/);
  assert.match(result.defaults, /Scope of work:/);
  assert.deepEqual(result.exported, ['Agreement', `AGR-${result.invoiceNumber}`, result.exported[2]]);
  assert.match(result.view, /Invoices \(generated on conversion\)/);
  assert.match(result.view, /data-action="export-agreement-pdf"/);
});

test('current formatted settings appear on quotations and invoices without changing historical terms', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeSampleHistory(makeDefaultState());
    state.settings.terms = 'Current terms';
    state.settings.termsHtml = '<ul><li><b>Current terms</b></li></ul>';
    sanitizeTermsHtml = (html) => html;
    const quote = state.quotes[0];
    const invoice = state.invoices[0];
    quote.terms = 'Previous quotation terms';
    invoice.snapshot.terms = 'Previous invoice terms';
    const restored = hydrateState(JSON.parse(JSON.stringify(state)));
    return JSON.stringify({
      quote: renderQuotationPaper(quote),
      invoice: renderQuotationPaper(invoice.snapshot, true),
      historicInvoice: renderQuotationPaper(invoice.snapshot, true, false),
      statement: renderInvoicePaymentStatement(invoice),
      savedQuoteTerms: quote.terms,
      savedInvoiceTerms: invoice.snapshot.terms,
      restoredTermsHtml: restored.settings.termsHtml
    });
  })()`, context));
  assert.match(result.quote, /<ul><li><b>Current terms<\/b><\/li><\/ul>/);
  assert.match(result.invoice, /<ul><li><b>Current terms<\/b><\/li><\/ul>/);
  assert.match(result.historicInvoice, /Previous invoice terms/);
  assert.doesNotMatch(result.statement, /Current terms/);
  assert.equal(result.savedQuoteTerms, 'Previous quotation terms');
  assert.equal(result.savedInvoiceTerms, 'Previous invoice terms');
  assert.equal(result.restoredTermsHtml, '<ul><li><b>Current terms</b></li></ul>');
});

test('legacy plain terms are escaped and invalid formatted terms are rejected', () => {
  const context = appContext();
  assert.equal(vm.runInContext("legacyTermsHtml('First <term>\\nSecond & third')", context),
    '<ol><li>First &lt;term&gt;</li><li>Second &amp; third</li></ol>');
  assert.throws(() => vm.runInContext('hydrateState({ ...makeDefaultState(), settings: { ...makeDefaultState().settings, termsHtml: 42 } })', context), /formatted terms are invalid/);
});

test('formatted terms strip active markup and unsafe attributes before rendering', () => {
  const context = appContext();
  const result = vm.runInContext(`(() => {
    const text = (value) => ({ nodeType: 3, nodeValue: value });
    const element = (tagName, children, color = '') => ({
      nodeType: 1, tagName, childNodes: children, style: { color }, getAttribute: () => color
    });
    document.createElement = () => ({ content: { childNodes: [
      element('SCRIPT', [text('bad')]),
      element('B', [text('Safe <text>')]),
      element('SPAN', [text('red')], 'rgb(255, 0, 0)'),
      element('SPAN', [text('unsafe')], 'red; background: url(x)')
    ] } });
    return sanitizeTermsHtml('untrusted');
  })()`, context);
  assert.equal(result, '<b>Safe &lt;text&gt;</b><span style="color: rgb(255, 0, 0)">red</span><span>unsafe</span>');
});

test('terms that exceed the size limit do not replace saved terms', () => {
  const context = appContext();
  vm.runInContext(`
    state.settings.terms = 'Saved terms';
    sanitizeTermsHtml = (html) => html;
    const editor = { innerText: 'x'.repeat(8001), innerHTML: '<p>too long</p>' };
    saveTermsEditor(editor);
  `, context);
  assert.equal(vm.runInContext('state.settings.terms', context), 'Saved terms');
  assert.equal(vm.runInContext('editor.innerHTML', context), '<ol><li>Saved terms</li></ol>');
  assert.match(vm.runInContext('message', context), /8,000 characters/);
});

test('PDF export stops when a document image cannot be loaded', async () => {
  const context = appContext();
  vm.runInContext(`
    globalThis.HTMLElement = class HTMLElement {};
    const paper = new HTMLElement();
    paper.querySelectorAll = () => [{ alt: 'Authorized signature and stamp', async decode() { throw new Error('broken'); } }];
  `, context);
  await assert.rejects(vm.runInContext('preparePdfImages(paper)', context), /Could not load Authorized signature and stamp/);
});

test('browser export formats a clone without modifying the live document', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const original = { cloneNode() { return { classList: { add(name) { this.name = name; } } }; } };
    let options;
    let rendered;
    window.html2pdf = () => ({
      set(value) { options = value; return this; },
      from(value) { rendered = value; return this; }
    });
    createBrowserPdf(original, 'sample.pdf');
    return JSON.stringify({ margin: options.margin, format: options.jsPDF.format, name: rendered.classList.name, cloned: rendered !== original });
  })()`, context));
  assert.deepEqual(result.margin, [10, 12, 10, 12]);
  assert.equal(result.format, 'a4');
  assert.equal(result.name, 'pdf-render');
  assert.equal(result.cloned, true);

  const styles = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  const pdfRender = styles.match(/\.pdf-render\s*\{([^}]+)\}/);
  assert.ok(pdfRender);
  assert.match(pdfRender[1], /width:\s*186mm/);
  assert.match(pdfRender[1], /min-height:\s*276mm/);
});

test('multi-page quotation PDF pagination splits item tables cleanly, repeats headers, keeps floor/room headings with items, and ignores window scroll', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    // Simulate a scrolled viewport (container top at -800px) with width=744px -> pageHeightPx = 744 * (277 / 186) = 1108px
    const scrollOffset = -800;
    const makeNode = (tag, { cls = '', height = 40, children = [] } = {}) => {
      const classSet = new Set(cls.split(/\\s+/).filter(Boolean));
      const node = {
        tagName: tag.toUpperCase(),
        className: cls,
        style: { marginTop: '0px' },
        hidden: false,
        parentNode: null,
        ownerDocument: null,
        _height: height,
        classList: { contains: (c) => classSet.has(c) },
        getAttribute: () => null,
        setAttribute() {},
        cloneNode() { return makeNode(tag, { cls, height }); },
        children: [],
        appendChild(child) {
          if (child.parentNode) {
            const idx = child.parentNode.children.indexOf(child);
            if (idx >= 0) child.parentNode.children.splice(idx, 1);
          }
          child.parentNode = this;
          child.ownerDocument = this.ownerDocument;
          this.children.push(child);
          return child;
        },
        insertBefore(newChild, refChild) {
          if (newChild.parentNode) {
            const idx = newChild.parentNode.children.indexOf(newChild);
            if (idx >= 0) newChild.parentNode.children.splice(idx, 1);
          }
          newChild.parentNode = this;
          newChild.ownerDocument = this.ownerDocument;
          const refIdx = refChild ? this.children.indexOf(refChild) : -1;
          if (refIdx >= 0) this.children.splice(refIdx, 0, newChild);
          else this.children.push(newChild);
          return newChild;
        },
        get nextSibling() {
          if (!this.parentNode) return null;
          const idx = this.parentNode.children.indexOf(this);
          return this.parentNode.children[idx + 1] || null;
        },
        get nextElementSibling() { return this.nextSibling; },
        querySelector(sel) {
          if (sel === '.pdf-render') return this.children.find((c) => c.classList.contains('pdf-render')) || null;
          return null;
        },
        querySelectorAll() { return []; },
        get tHead() { return this.children.find((c) => c.tagName === 'THEAD') || null; },
        get tFoot() { return this.children.find((c) => c.tagName === 'TFOOT') || null; },
        get tBodies() { return this.children.filter((c) => c.tagName === 'TBODY'); },
        get rows() { return this.children; }
      };
      for (const c of children) node.appendChild(c);
      return node;
    };

    const doc = {
      createElement: (t) => {
        const n = makeNode(t, { height: 0 });
        n.ownerDocument = doc;
        return n;
      }
    };

    const header = makeNode('header', { cls: 'quote-paper-head', height: 200 });
    const thead = makeNode('thead', { height: 35 });
    const r1 = makeNode('tr', { height: 300 }); r1.id = 'item-1';
    const r2 = makeNode('tr', { height: 300 }); r2.id = 'item-2';
    const floorHeading = makeNode('tr', { cls: 'quote-floor-row', height: 40 }); floorHeading.id = 'floor-2';
    const roomHeading = makeNode('tr', { cls: 'quote-room-row', height: 35 }); roomHeading.id = 'room-2';
    // At this point: 200 + 35 + 300 + 300 + 40 + 35 = 910 (< 1106), BUT next item r3 (+300 = 1210 > 1106) overflows page 1!
    // So floorHeading + roomHeading + r3 must ALL move together into a continuation table on page 2!
    const r3 = makeNode('tr', { height: 300 }); r3.id = 'item-3';
    const r4 = makeNode('tr', { height: 600 }); r4.id = 'item-4';
    const tbody = makeNode('tbody', { height: 0, children: [r1, r2, floorHeading, roomHeading, r3, r4] });
    const table = makeNode('table', { cls: 'quote-items-table', height: 0, children: [thead, tbody] });
    const bottom = makeNode('div', { cls: 'document-bottom', height: 220 });

    const paper = makeNode('article', { cls: 'quotation-paper pdf-render', height: 0, children: [header, table, bottom] });
    const container = makeNode('div', { height: 0, children: [paper] });
    for (const n of [container, paper, header, table, thead, tbody, r1, r2, floorHeading, roomHeading, r3, r4, bottom]) n.ownerDocument = doc;

    // Dynamic layout calculator computing exact top/bottom from margins and children heights
    const computeLayout = () => {
      let cursor = scrollOffset;
      for (const child of paper.children) {
        cursor += parseFloat(child.style.marginTop) || 0;
        const start = cursor;
        if (child.tagName === 'TABLE') {
          if (child.tHead) {
            child.tHead._top = cursor;
            cursor += child.tHead._height;
            child.tHead._bottom = cursor;
          }
          const tb = child.tBodies[0];
          if (tb) {
            tb._top = cursor;
            for (const row of tb.rows) {
              cursor += parseFloat(row.style.marginTop) || 0;
              row._top = cursor;
              cursor += row._height;
              row._bottom = cursor;
            }
            tb._bottom = cursor;
          }
        } else {
          cursor += child._height;
        }
        child._top = start;
        child._bottom = cursor;
      }
      container._top = scrollOffset;
      container._bottom = cursor;
    };

    const attachRect = (node) => {
      node.getBoundingClientRect = () => {
        computeLayout();
        return { top: node._top, bottom: node._bottom, height: node._bottom - node._top, width: 744 };
      };
      for (const c of node.children) attachRect(c);
    };
    const origCreate = doc.createElement;
    doc.createElement = (t) => {
      const n = origCreate(t);
      n.getBoundingClientRect = () => {
        computeLayout();
        return { top: n._top ?? scrollOffset, bottom: n._bottom ?? scrollOffset, height: (n._bottom ?? 0) - (n._top ?? 0), width: 744 };
      };
      return n;
    };
    attachRect(container);

    window.getComputedStyle = (el) => ({ marginTop: el.style?.marginTop || '0px' });
    paginatePdfContainer(container, { inner: { width: 186, height: 277 } });
    computeLayout();

    const tables = paper.children.filter((c) => c.tagName === 'TABLE');
    return JSON.stringify({
      tableCount: tables.length,
      allHaveThead: tables.every((t) => Boolean(t.tHead)),
      firstTableRows: tables[0].tBodies[0].rows.map((r) => r.id),
      secondTableRows: tables[1]?.tBodies[0].rows.map((r) => r.id),
      secondTableRelTop: tables[1] ? tables[1]._top - scrollOffset : -1,
      bottomRelTop: bottom._top - scrollOffset,
      bottomRelBottom: bottom._bottom - scrollOffset
    });
  })()`, context));

  assert.equal(result.tableCount, 2);
  assert.equal(result.allHaveThead, true);
  assert.deepEqual(result.firstTableRows, ['item-1', 'item-2']);
  // Floor & room headings stayed attached to item-3 on Page 2 instead of being orphaned on Page 1!
  assert.deepEqual(result.secondTableRows, ['floor-2', 'room-2', 'item-3', 'item-4']);
  // Page 2 starts cleanly at >= 1108px (186:277 ratio on 744px width) despite -800px scrollOffset!
  assert.equal(result.secondTableRelTop, 1108);
  // .document-bottom (height 220) would have crossed 2216px, so it was pushed cleanly to Page 3 (2216px)!
  assert.equal(result.bottomRelTop, 2216);
});

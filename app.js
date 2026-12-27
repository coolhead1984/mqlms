'use strict';

const WEB_STORAGE_SUFFIX = window.quoteStudioWebEnabled ? `:${window.QUOTE_STUDIO_WEB_CONFIG.url}` : '';
const appStorage = window.quoteStudioWebEnabled ? window.sessionStorage : localStorage;
const STORAGE_KEY = window.quoteStudioWebEnabled ? `la-casa-web-studio-v1${WEB_STORAGE_SUFFIX}` : 'la-casa-quote-studio-v1';
const QUOTE_DRAFTS_KEY = window.quoteStudioWebEnabled ? `la-casa-web-quote-drafts-v1${WEB_STORAGE_SUFFIX}` : 'la-casa-quote-editor-drafts-v1';
const INVOICE_DRAFTS_KEY = window.quoteStudioWebEnabled ? `la-casa-web-invoice-drafts-v1${WEB_STORAGE_SUFFIX}` : 'la-casa-invoice-editor-drafts-v1';
const SIDEBAR_PREFERENCE_KEY = window.quoteStudioWebEnabled ? `la-casa-web-sidebar-v1${WEB_STORAGE_SUFFIX}` : 'la-casa-sidebar-v1';
const PACKAGE_PRESETS = [
  { id: 'silver', name: 'Silver', description: 'VS Neem Ply\nEbco Hardware', finishOptions: ['VS Neem Ply · Ebco Hardware'] },
  { id: 'gold', name: 'Gold', description: 'Greenply\nHettich Hardware', finishOptions: ['Greenply · Hettich Hardware'] },
  { id: 'platinum', name: 'Platinum', description: 'Century Ply\nHettich Hardware', finishOptions: ['Century Ply · Hettich Hardware'] }
];

const STARTER_ITEMS = [
  ['PVC Oaks', 'sft', 400],
  ['Foyer Area', 'sft', 900],
  ['TV Unit', 'sft', 900],
  ['POP with Wood', 'sft', 200],
  ['Entrance covering', 'sft', 1000],
  ['Bottom Unit', 'sft', 1400],
  ['Pooja Gopura', 'sft', 600],
  ['Storage Unit', 'sft', 1100],
  ['Wash Basin', 'sft', 1100],
  ['Kitchen Bottom Unit', 'sft', 1300],
  ['Kitchen Wall Unit', 'sft', 1300],
  ['Kitchen Loft', 'sft', 1050],
  ['Crockery Unit', 'sft', 1300],
  ['Breakfast Counter', 'sft', 1300],
  ['Kitchen accessories', 'sft', 69000],
  ['Wall unit', 'sft', 1400],
  ['Ceiling panels', 'pcs', 15000],
  ['Wardrobe', 'sft', 1050],
  ['Loft', 'sft', 900],
  ['Folding Table', 'sft', 1100],
  ['King Size Cot [With Hydraulic]', 'sft', 1200],
  ['Dressing Unit', 'sft', 1300]
];

const DEFAULT_TERMS = [
  'This quotation is valid through the expiry date shown in the quotation header.',
  'Work will begin after quotation acceptance and confirmation of the agreed advance payment.',
  'Pricing is based on the scope, quantities and material selections detailed in this quotation.',
  'Changes to the approved design or scope may change the final price and schedule; any changes will be agreed before work proceeds.',
  'Final measurements and site conditions will be confirmed before production begins.',
  'The delivery and installation schedule will be confirmed after design approval and site readiness.',
  'Payment milestones and any applicable taxes will be confirmed with the client before work begins.'
];

const CURRENCY_OPTIONS = [
  ['INR', 'Indian Rupee (INR ₹)'],
  ['USD', 'US Dollar (USD $)'],
  ['GBP', 'British Pound (GBP £)'],
  ['AED', 'UAE Dirham (AED)']
];

const ACCOUNTING_CATEGORIES = {
  income: ['Sales', 'Other income'],
  expense: ['Materials', 'Salaries', 'Rent', 'Utilities', 'Travel', 'Marketing', 'Other expense']
};
const ACCOUNTING_MAX_CENTS = 100000000000;
const LEDGER_DEFAULT_ACCOUNTS = [
  { id: 'cash', name: 'Cash and bank', type: 'cash' },
  { id: 'receivable', name: 'Accounts receivable', type: 'asset' },
  { id: 'other-asset', name: 'Other assets', type: 'asset' },
  { id: 'payable', name: 'Accounts payable', type: 'liability' },
  { id: 'tax-payable', name: 'Sales tax payable', type: 'liability' },
  { id: 'customer-advances', name: 'Customer advances', type: 'liability' },
  { id: 'equity', name: 'Opening balances and equity', type: 'equity' },
  { id: 'sales', name: 'Sales income', type: 'income' },
  { id: 'other-income', name: 'Other income', type: 'income' },
  { id: 'materials', name: 'Materials expense', type: 'expense' },
  { id: 'salaries', name: 'Salaries expense', type: 'expense' },
  { id: 'operating-expense', name: 'Operating expenses', type: 'expense' }
];
const LEDGER_TYPES = ['asset', 'liability', 'equity', 'income', 'expense'];
const LEDGER_CASH_FLOWS = ['operating', 'investing', 'financing'];
const LEDGER_JOURNAL_CASH_FLOWS = [...LEDGER_CASH_FLOWS, 'opening'];

const LEAD_STAGES = [
  ['new', 'New'],
  ['contacted', 'Contacted'],
  ['qualified', 'Qualified'],
  ['proposal', 'Proposal'],
  ['converted', 'Converted'],
  ['lost', 'Lost']
];
const PROJECT_STAGES = [
  ['planning', 'Planning'],
  ['active', 'In progress'],
  ['completed', 'Completed'],
  ['on_hold', 'On hold']
];
const BOOK_ACCOUNT_TYPES = [['expense', 'Expense'], ['income', 'Income'], ['liability', 'Liability'], ['asset', 'Asset']];
const LEGACY_EXPENSE_TYPES = ['vendor-expense', 'office-expense', 'salary'];
const BOOK_LEDGER_ENTRY_TYPES = ['expense', 'income', 'liability-in', 'liability-out'];
// Asset purchases and sales/write-offs move money but are not income or expenses; depreciation is derived.
const BOOK_ASSET_TYPES = ['asset-buy', 'asset-sell'];
const BOOK_OWNER_ACCOUNT_ID = 'owner-account';
const BOOK_OWNER_MODE = 'Owner account';
const BOOK_OWNER_PAYMENT_TYPES = ['vendor-payment', ...LEGACY_EXPENSE_TYPES, ...BOOK_LEDGER_ENTRY_TYPES, ...BOOK_ASSET_TYPES, 'allocation'];
const BOOK_ASSET_MAX_LIFE_YEARS = 50;
const BOOK_EXPENSE_TYPES = ['vendor-payment', ...LEGACY_EXPENSE_TYPES, 'expense'];
const BOOK_MONEY_OUT_TYPES = [...BOOK_EXPENSE_TYPES, 'owner-out', 'transfer', 'liability-out'];
const BOOK_MONEY_IN_TYPES = ['owner-in', 'income', 'liability-in'];
const PROJECT_STATUS_COLORS = ['#a99b80', '#8d78b0', '#d09543', '#b87969', '#6b95b8', '#739054', '#75828c'];
const SIGNATURE_IMAGE_LIMIT = 512 * 1024;
const EMPLOYEE_PHOTO_MAX_DIMENSION = 256;
const SIGNATURE_IMAGES = [
  { id: '1', imageField: 'authorizedSignatureImage', updatedField: 'authorizedSignatureUpdatedAt' },
  { id: '2', imageField: 'authorizedSignatureImage2', updatedField: 'authorizedSignatureUpdatedAt2' }
];
const QUOTATION_QR_CODES = [
  { id: 'instagram', label: 'Instagram', imageField: 'instagramQrImage', updatedField: 'instagramQrUpdatedAt' },
  { id: 'google-maps', label: 'Google Maps', imageField: 'googleMapsQrImage', updatedField: 'googleMapsQrUpdatedAt' }
];
const TERMS_TEXT_LIMIT = 8000;
const TERMS_HTML_LIMIT = 200000;
const DOCUMENT_TEMPLATE_STYLES = [['classic', 'Classic'], ['modern', 'Modern'], ['minimal', 'Minimal']];
const DOCUMENT_TEMPLATE_FIELDS = [
  ['clientPhone', 'Client phone number'],
  ['clientAddress', 'Property address'],
  ['projectName', 'Project / home']
];
const DOCUMENT_TEMPLATE_FIELD_LIMIT = 8;
const WATERMARK_DOCUMENTS = [
  ['quotation', 'Quotation'],
  ['invoice', 'Invoice'],
  ['invoiceStatement', 'Invoice payment statement'],
  ['projectStatement', 'Project payment statement']
];
const WATERMARK_POSITIONS = [
  ['top-left', 'Top left', 'left', 'top'], ['top', 'Top center', 'center', 'top'], ['top-right', 'Top right', 'right', 'top'],
  ['left', 'Middle left', 'left', 'center'], ['center', 'Center', 'center', 'center'], ['right', 'Middle right', 'right', 'center'],
  ['bottom-left', 'Bottom left', 'left', 'bottom'], ['bottom', 'Bottom center', 'center', 'bottom'], ['bottom-right', 'Bottom right', 'right', 'bottom']
];
const WATERMARK_ANGLES = [
  ['horizontal', 'Horizontal', 0], ['up-30', 'Rising 30°', -30], ['up-45', 'Rising 45°', -45],
  ['up-60', 'Rising 60°', -60], ['vertical', 'Vertical', -90], ['down-60', 'Falling 60°', 60],
  ['down-45', 'Falling 45°', 45], ['down-30', 'Falling 30°', 30]
];

function defaultWatermark() {
  return { mode: 'none', text: '', image: '', position: 'center', angle: 'horizontal', updatedAt: '' };
}

function normalizeWatermark(value) {
  if (value === undefined) return defaultWatermark();
  const position = value?.position === undefined ? 'center' : value.position;
  const angle = value?.angle === undefined ? 'horizontal' : value.angle;
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || !['none', 'text', 'image'].includes(value.mode)
    || typeof value.text !== 'string' || value.text.length > 80
    || typeof value.image !== 'string'
    || (value.image && (!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value.image)
      || value.image.length > Math.ceil(SIGNATURE_IMAGE_LIMIT / 3) * 4 + 30))
    || typeof value.updatedAt !== 'string'
    || !WATERMARK_POSITIONS.some(([id]) => id === position)
    || !WATERMARK_ANGLES.some(([id]) => id === angle)
    || (value.mode === 'text' && !value.text.trim())
    || (value.mode === 'image' && !value.image)) {
    throw new Error('The saved document watermark is invalid. Restore a valid workspace backup.');
  }
  return { mode: value.mode, text: value.text, image: value.image, position, angle, updatedAt: value.updatedAt };
}

function watermarkLayout(watermark) {
  const [, , horizontal, vertical] = WATERMARK_POSITIONS.find(([id]) => id === watermark.position);
  const angle = WATERMARK_ANGLES.find(([id]) => id === watermark.angle)[2];
  return { horizontal, vertical, angle, size: watermark.position === 'center' ? 160 : 120 };
}

function normalizeWatermarks(value) {
  if (value !== undefined && (!value || typeof value !== 'object' || Array.isArray(value))) {
    throw new Error('The saved document watermarks are invalid. Restore a valid workspace backup.');
  }
  return Object.fromEntries(WATERMARK_DOCUMENTS.map(([key]) => [key, normalizeWatermark(value?.[key])]));
}

function normalizeDeletedLeadPipelineStages(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((id) => typeof id !== 'string'
    || (!['contacted', 'qualified', 'proposal'].includes(id) && !/^lead-stage-[a-z0-9]+-[a-z0-9]+$/.test(id)))) {
    throw new Error('The saved deleted lead pipeline stages are invalid. Restore a valid workspace backup.');
  }
  return [...new Set(value)].sort();
}

function normalizeLeadPipelineStages(value, deleted = []) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('The saved lead pipeline stages are invalid. Restore a valid workspace backup.');
  const ids = new Set();
  const deletedIds = new Set(deleted);
  const names = new Set(LEAD_STAGES.filter(([id]) => !deletedIds.has(id)).map(([, label]) => label.toLocaleLowerCase()));
  return value.map((stage) => {
    if (!stage || typeof stage.id !== 'string' || !/^lead-stage-[a-z0-9]+-[a-z0-9]+$/.test(stage.id)
      || typeof stage.name !== 'string' || !stage.name.trim() || stage.name.trim().length > 80) {
      throw new Error('The saved lead pipeline stages are invalid. Restore a valid workspace backup.');
    }
    const name = stage.name.trim();
    const key = name.toLocaleLowerCase();
    if (ids.has(stage.id) || (!deletedIds.has(stage.id) && names.has(key))) {
      throw new Error('Lead pipeline stages have duplicate IDs or names. Preserve both copies and resolve the conflict before syncing.');
    }
    ids.add(stage.id);
    if (!deletedIds.has(stage.id)) names.add(key);
    return { id: stage.id, name };
  });
}

function mergeLeadPipelineStages(local, remote, deleted = []) {
  const stages = new Map();
  for (const stage of [...normalizeLeadPipelineStages(remote, deleted), ...normalizeLeadPipelineStages(local, deleted)]) {
    const previous = stages.get(stage.id);
    if (previous && previous.name !== stage.name) {
      throw new Error('A lead pipeline stage has conflicting names. Preserve both copies and resolve the conflict before syncing.');
    }
    stages.set(stage.id, stage);
  }
  return normalizeLeadPipelineStages([...stages.values()].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0), deleted);
}

function leadStages(settings = state.settings) {
  const deleted = new Set(settings.deletedLeadPipelineStageIds || []);
  return [...LEAD_STAGES.slice(0, -2), ...settings.leadPipelineStages.map(({ id, name }) => [id, name]), ...LEAD_STAGES.slice(-2)]
    .filter(([id]) => !deleted.has(id));
}

function defaultDocumentTemplate() {
  return { style: 'classic', hiddenFields: [], customFields: [], updatedAt: '' };
}

function normalizeDocumentTemplate(value) {
  if (value === undefined) return defaultDocumentTemplate();
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || !DOCUMENT_TEMPLATE_STYLES.some(([id]) => id === value.style)
    || !Array.isArray(value.hiddenFields)
    || value.hiddenFields.some((field) => !DOCUMENT_TEMPLATE_FIELDS.some(([id]) => id === field))
    || new Set(value.hiddenFields).size !== value.hiddenFields.length
    || !Array.isArray(value.customFields) || value.customFields.length > DOCUMENT_TEMPLATE_FIELD_LIMIT
    || value.customFields.some((field) => !field || typeof field.label !== 'string' || !field.label.trim() || field.label.length > 80
      || typeof field.value !== 'string' || !field.value.trim() || field.value.length > 300)
    || typeof value.updatedAt !== 'string') {
    throw new Error('Document template settings are invalid. Restore a valid workspace backup.');
  }
  return {
    style: value.style, hiddenFields: DOCUMENT_TEMPLATE_FIELDS.filter(([id]) => value.hiddenFields.includes(id)).map(([id]) => id),
    customFields: value.customFields.map((field) => ({ label: field.label, value: field.value })),
    updatedAt: value.updatedAt
  };
}

function mergeDocumentTemplate(local, remote) {
  const first = normalizeDocumentTemplate(local);
  const second = normalizeDocumentTemplate(remote);
  if (first.updatedAt !== second.updatedAt) return first.updatedAt > second.updatedAt ? first : second;
  if (JSON.stringify(first) === JSON.stringify(second)) return first;
  if (!first.updatedAt) {
    const placeholder = JSON.stringify(defaultDocumentTemplate());
    if (JSON.stringify(first) === placeholder) return second;
    if (JSON.stringify(second) === placeholder) return first;
  }
  throw new Error('Document templates have conflicting changes. Preserve both copies and resolve the conflict before syncing.');
}

const LEGACY_HR_DEDUCTION_FIELDS = [['pf', 'PF'], ['esi', 'ESI'], ['professionalTax', 'Professional tax'], ['tds', 'TDS'], ['other', 'Other deductions']];

const ROLE_DEFINITIONS = [
  { id: 'admin', name: 'Admin', description: 'Full access to all workspace data and settings.', permissions: ['*'] },
  { id: 'accountant', name: 'Accountant', description: 'Manage bookkeeping without access to invoice details.', permissions: ['view.dashboard', 'view.accounting', 'accounting.edit'] },
  { id: 'sales', name: 'Sales', description: 'Manage customers, leads, quotations, invoices, exports and projects.', permissions: ['view.dashboard', 'view.customers', 'customers.edit', 'view.quotes', 'view.quoteDetails', 'quotes.edit', 'view.invoices', 'view.invoiceDetails', 'invoices.edit', 'invoices.export', 'view.leads', 'leads.edit', 'leads.export', 'view.projects', 'projects.edit'] },
  { id: 'designer', name: 'Designer', description: 'Manage customers, quotations and project tasks; view the line item library.', permissions: ['view.dashboard', 'view.customers', 'customers.edit', 'view.quotes', 'view.quoteDetails', 'quotes.edit', 'view.projects', 'projects.edit', 'view.catalog'] },
  { id: 'viewer', name: 'Viewer', description: 'Read-only access to the dashboard, customers, quotations, invoices, leads, projects and library.', permissions: ['view.dashboard', 'view.customers', 'view.quotes', 'view.quoteDetails', 'view.invoices', 'view.invoiceDetails', 'view.leads', 'view.projects', 'view.catalog'] }
];

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
})[character]);

function legacyTermsHtml(terms) {
  const lines = String(terms || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return lines.length ? `<ol>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ol>` : '';
}

function sanitizeTermsHtml(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const allowed = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'UL', 'OL', 'LI', 'DIV', 'P', 'BR', 'SPAN', 'FONT']);
  const blocked = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'TEMPLATE']);
  function clean(node) {
    if (node.nodeType === 3) return escapeHtml(node.nodeValue);
    if (node.nodeType !== 1 || blocked.has(node.tagName)) return '';
    const content = [...node.childNodes].map(clean).join('');
    if (!allowed.has(node.tagName)) return content;
    if (node.tagName === 'BR') return '<br>';
    const tag = node.tagName === 'FONT' ? 'span' : node.tagName.toLowerCase();
    const color = node.tagName === 'FONT' ? node.getAttribute('color') : node.style.color;
    const safeColor = color && /^(?:#[0-9a-f]{3}(?:[0-9a-f]{3})?|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i.test(color);
    return `<${tag}${safeColor ? ` style="color: ${escapeHtml(color)}"` : ''}>${content}</${tag}>`;
  }
  return [...template.content.childNodes].map(clean).join('');
}

function currentTermsHtml() {
  return state.settings.termsHtml === null || state.settings.termsHtml === undefined
    ? legacyTermsHtml(state.settings.terms)
    : sanitizeTermsHtml(state.settings.termsHtml);
}

function packageFinishOptions(entry) {
  const legacyDescription = String(entry.description || '')
    .split(/\r?\n/)
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' · ');
  const values = Array.isArray(entry.finishOptions) ? entry.finishOptions : [legacyDescription];
  const seenNames = new Set();
  const seenIds = new Set();
  return values.flatMap((value) => {
    const rawName = typeof value === 'string'
      ? value
      : typeof value?.name === 'string' ? value.name : '';
    const name = rawName.trim().slice(0, 180);
    const description = typeof value === 'object' && value !== null
      ? typeof value.description === 'string' ? value.description.slice(0, 1200) : ''
      : '';
    if (!name || seenNames.has(name)) return [];
    const id = typeof value === 'object' && typeof value.id === 'string' && value.id
      ? value.id
      : makeId('finish');
    const uniqueId = seenIds.has(id) ? makeId('finish') : id;
    seenNames.add(name);
    seenIds.add(uniqueId);
    return [{ id: uniqueId, name, description }];
  }).slice(0, 50);
}

function googleMapsUrl(value) {
  try {
    const url = new URL(String(value || ''));
    const hostname = url.hostname.toLowerCase();
    const isGoogleDomain = /(^|\.)google\.(?:com|[a-z]{2,3})(?:\.[a-z]{2})?$/.test(hostname);
    const isMapsLink = hostname === 'maps.app.goo.gl'
      || (hostname === 'goo.gl' && url.pathname.startsWith('/maps'))
      || (isGoogleDomain && (hostname.startsWith('maps.') || url.pathname.startsWith('/maps')));
    return url.protocol === 'https:' && isMapsLink ? url.href : '';
  } catch {
    return '';
  }
}

const makeId = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 9)}-${Date.now().toString(36)}`;

function currentActor() {
  return {
    actor: String(driveAccountName || driveAccountEmail || 'Unknown Google account'),
    actorEmail: String(driveAccountEmail || '')
  };
}

function roleForSettings(settings) {
  const assignments = settings.roleAssignments || [];
  if (!assignments.length) return 'admin';
  return assignments.find((entry) => entry.email === driveAccountEmail.toLocaleLowerCase())?.role || 'viewer';
}

function currentRole() {
  return roleForSettings(state.settings);
}

function hasPermission(permission) {
  return hasPermissionForSettings(state.settings, permission);
}

function hasPermissionForSettings(settings, permission) {
  const role = ROLE_DEFINITIONS.find((entry) => entry.id === roleForSettings(settings));
  return Boolean(role && (role.permissions.includes('*') || role.permissions.includes(permission)));
}

function permissionForView(view) {
  return ({
    dashboard: 'view.dashboard',
    quotes: 'view.quotes',
    builder: 'view.quoteDetails',
    invoices: 'view.invoices',
    invoice: 'view.invoiceDetails',
    'invoice-conversion': 'invoices.edit',
    customers: 'view.customers',
    leads: 'view.leads',
    projects: 'view.projects',
    inventory: 'view.inventory',
    reports: window.quoteStudioWebEnabled && !window.quoteStudioDemoEnabled ? 'view.reports' : 'view.dashboard',
    bookkeeping: 'view.accounting',
    accounting: 'view.accounting',
    catalog: 'view.catalog',
    settings: window.quoteStudioWebEnabled && !window.quoteStudioDemoEnabled ? 'view.settings' : 'settings.edit'
  })[view] || 'view.dashboard';
}

const ACTION_PERMISSIONS = {
  'new-quote': 'quotes.edit',
  'edit-quote': 'view.quoteDetails',
  'duplicate-quote': 'quotes.edit',
  'approve-quote': 'quotes.edit',
  'delete-quote': 'quotes.edit',
  'bulk-delete-quotes': 'quotes.edit',
  'save-quote': 'quotes.edit',
  'complete-quote-section': 'quotes.edit',
  'edit-quote-section': 'quotes.edit',
  'print-quote': 'quotes.edit',
  'export-quote-pdf': 'quotes.edit',
  'create-package-quote': 'quotes.edit',
  'create-invoice-from-quote': 'invoices.edit',
  'confirm-create-invoice': 'invoices.edit',
  'open-invoice': 'view.invoiceDetails',
  'open-invoice-version': 'view.invoiceDetails',
  'edit-invoice': 'invoices.edit',
  'bulk-delete-invoices': 'invoices.edit',
  'cancel-invoice-edit': 'invoices.edit',
  'save-invoice-draft': 'invoices.edit',
  'add-invoice-item': 'invoices.edit',
  'add-invoice-heading': 'invoices.edit',
  'move-invoice-line': 'invoices.edit',
  'remove-invoice-line': 'invoices.edit',
  'print-invoice': 'invoices.export',
  'export-invoice-pdf': 'invoices.export',
  'share-invoice-pdf': 'invoices.export',
  'whatsapp-send': 'whatsapp.send',
  'export-invoice-statement': 'invoices.export',
  'new-customer': 'customers.edit',
  'edit-customer': 'customers.edit',
  'delete-customer': window.quoteStudioWebEnabled ? 'customers.delete' : 'customers.edit',
  'save-inline-customer': 'customers.edit',
  'open-customer': 'view.customers',
  'create-customer-quote': 'quotes.edit',
  'add-item': 'quotes.edit',
  'add-heading': 'quotes.edit',
  'add-room-heading': 'quotes.edit',
  'move-line': 'quotes.edit',
  'remove-line': 'quotes.edit',
  'save-library': 'catalog.edit',
  'update-library': 'catalog.edit',
  'edit-catalog-item': 'catalog.edit',
  'done-catalog-item': 'catalog.edit',
  'choose-catalog-csv': 'catalog.edit',
  'download-catalog-sample': 'catalog.edit',
  'export-catalog-csv': 'view.catalog',
  'export-vendors-csv': 'view.settings',
  'download-vendors-template': 'settings.edit',
  'choose-vendors-csv': 'settings.edit',
  'new-lead': 'leads.edit',
  'edit-lead': 'leads.edit',
  'use-lead-location': 'leads.edit',
  'convert-lead': 'leads.edit',
  'delete-lead': 'leads.edit',
  'export-leads-xls': 'leads.export',
  'export-all-leads-xls': 'leads.export',
  'clear-lead-filters': 'view.leads',
  'new-project': 'projects.edit',
  'create-project-from-lead': 'projects.edit',
  'create-project-from-invoice': 'projects.edit',
  'view-invoice-project': 'view.projects',
  'project-phase-filter': 'view.projects',
  'edit-project': 'projects.edit',
  'delete-project': 'projects.edit',
  'add-project-progress': 'projects.edit',
  'remove-project-progress': 'projects.edit',
  'add-project-milestone': 'settings.edit',
  'remove-project-milestone': 'settings.edit',
  'add-team-employee': 'settings.edit',
  'add-team-role': 'settings.edit',
  'remove-team-row': 'settings.edit',
  'move-team-role': 'settings.edit',
  'remove-team-photo': 'settings.edit',
  'add-invoice-process': 'settings.edit',
  'remove-invoice-process': 'settings.edit',
  'move-invoice-process': 'settings.edit',
  'add-project-task': 'projects.edit',
  'remove-project-task': 'projects.edit',
  'add-project-payment': 'projects.edit',
  'remove-project-payment': 'projects.edit',
  'export-project-invoice': 'projects.edit',
  'add-catalog-item': 'catalog.edit',
  'remove-catalog-item': 'catalog.edit',
  'add-package': 'settings.edit',
  'remove-package': 'settings.edit',
  'add-package-finish-option': 'settings.edit',
  'remove-package-finish-option': 'settings.edit',
  'remove-sales-executive': 'settings.edit',
  'remove-lead-stage': 'settings.edit',
  'remove-role-assignment': 'settings.edit',
  'sync-drive': 'view.dashboard',
  'replace-with-sample-data': window.quoteStudioWebEnabled ? 'workspace.reset' : 'settings.edit',
  'clear-workspace-history': window.quoteStudioWebEnabled ? 'workspace.reset' : 'settings.edit',
  'reset-bookkeeping': window.quoteStudioWebEnabled ? 'workspace.reset' : 'settings.edit',
  'fill-bookkeeping-sample': window.quoteStudioWebEnabled ? 'workspace.reset' : 'settings.edit',
  'change-drive-account': 'settings.edit',
  'upload-drive-pdf': 'settings.edit',
  'settings-section': 'settings.edit',
  'add-template-field': 'settings.edit',
  'remove-template-field': 'settings.edit',
  'accounting-edit': 'accounting.edit',
  'accounting-cancel': 'accounting.edit',
  'accounting-delete': 'accounting.edit',
  'business-report-tab': 'view.dashboard',
  'bookkeeping-tab': 'view.accounting',
  'bookkeeping-void': 'accounting.edit',
  'bookkeeping-pay-bill': 'accounting.edit',
  'bookkeeping-sell-asset': 'accounting.edit',
  'payment-inbox-review': 'accounting.edit',
  'payment-inbox-status': 'accounting.edit',
  'payment-inbox-filter': 'view.accounting',
  'payment-inbox-refresh': 'view.accounting',
  'settings-edit-record': 'settings.edit',
  'ledger-open': 'view.accounting',
  'cashbook-open': 'view.accounting',
  'ledger-activate': 'settings.edit',
  'ledger-add-line': 'accounting.edit',
  'ledger-remove-line': 'accounting.edit',
  'remove-authorized-signature': 'settings.edit',
  'remove-terms-image': 'settings.edit',
  'remove-quotation-qr': 'settings.edit',
  'delete-invoice-payment': 'invoices.edit',
  'edit-invoice-payment': 'invoices.edit',
  'cancel-invoice-payment-edit': 'invoices.edit'
};

function permissionForInput(target) {
  if (target.dataset.vendorImport !== undefined) return 'settings.edit';
  if (target.dataset.bulkSelect !== undefined || target.dataset.bulkSelectAll !== undefined) {
    return currentView === 'invoices' ? 'invoices.edit' : 'quotes.edit';
  }
  if (target.closest('#customerForm') || target.closest('[data-inline-customer]')) return 'customers.edit';
  if (target.dataset.customerSelect !== undefined) return currentView === 'invoice' || currentView === 'invoice-conversion' ? 'invoices.edit' : 'quotes.edit';
  if (target.closest('#leadForm') || target.closest('[data-sales-followup-form]')) return 'leads.edit';
  if (target.closest('#projectForm')) return 'projects.edit';
  if (target.closest('[data-inventory-form]')) return 'inventory.edit';
  if (target.closest('[data-bank-config-form]')) return '*';
  if (target.closest('[data-bookkeeping-form]') || target.closest('[data-bookkeeping-asset]') || target.closest('[data-payment-inbox-form]') || target.closest('[data-payment-inbox-paste]')) return 'accounting.edit';
  if (target.closest('#ledgerAccountForm') || target.closest('[data-ledger-vendor-form]')) return 'settings.edit';
  if (target.closest('#accountingForm') || target.closest('#ledgerJournalForm')) return 'accounting.edit';
  if (target.closest('#cashbookPeriodForm')) return 'view.accounting';
  if (target.closest('#businessReportPeriodForm')) return 'view.dashboard';
  if (target.closest('#customerStatementPeriodForm')) return 'view.customers';
  if (target.closest('#projectMilestoneSettingsForm')) return 'settings.edit';
  if (target.closest('#invoiceTeamSettingsForm')) return 'settings.edit';
  if (target.closest('#invoiceProcessSettingsForm')) return 'settings.edit';
  if (target.closest('[data-expense-category-form]')) return 'settings.edit';
  if (target.closest('[data-invoice-payment-date-form]') || target.closest('[data-invoice-payment-edit]')) return 'invoices.edit';
  if (target.closest('#ledgerReportForm')) return 'view.accounting';
  if (target.closest('#invoiceEditorForm') || target.closest('#invoicePaymentForm')) return 'invoices.edit';
  if (target.dataset.invoicePackage !== undefined || target.dataset.invoiceTax !== undefined) return 'invoices.edit';
  if (target.closest('#roleAssignmentForm') || target.closest('#salesExecutiveForm') || target.closest('#leadStageForm') || target.closest('[data-document-template-form]') || target.closest('[data-watermark-form]')
    || target.closest('#termsEditor')
    || target.dataset.termsColor !== undefined
    || target.dataset.settingField
    || target.dataset.packageField
    || target.dataset.packageFinishOptionName !== undefined
    || target.dataset.packageFinishOptionDescription !== undefined
    || target.dataset.salesExecutiveIndex !== undefined
    || target.dataset.salesExecutiveTitle !== undefined
    || target.dataset.roleAssignmentEmail
    || target.dataset.signatureInput !== undefined
    || target.dataset.quotationQrInput !== undefined || target.dataset.termsImageInput !== undefined) return 'settings.edit';
  if (target.dataset.libraryId || target.dataset.libraryRate) return 'catalog.edit';
  if (target.dataset.libraryImport !== undefined) return 'catalog.edit';
  if (target.dataset.quoteField || target.dataset.personTitle !== undefined || target.dataset.itemId || target.dataset.catalogSearch
    || target.dataset.itemPricingBasis || target.dataset.packageFinish) return 'quotes.edit';
  return '';
}

function addActivity(action, entityType, entityId, label) {
  const now = new Date().toISOString();
  state.activityLog = [
    {
      id: makeId('activity'),
      action,
      entityType,
      entityId: String(entityId || ''),
      label: String(label || ''),
      ...currentActor(),
      at: now
    },
    ...(Array.isArray(state.activityLog) ? state.activityLog : [])
  ].slice(0, 500);
}

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function currentMonthYear() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function normalizeProjectPayments(project) {
  const payments = (Array.isArray(project.payments) ? project.payments : [])
    .filter((payment) => payment && typeof payment === 'object')
    .map((payment, index) => {
      const amount = Math.round(Math.max(0, Number(payment.amount) || 0) * 100) / 100;
      return {
        id: String(payment.id || `${project.id}-payment-${index + 1}`),
        amount,
        date: /^\d{4}-\d{2}-\d{2}$/.test(String(payment.date || '')) ? payment.date : '',
        mode: String(payment.mode || '').trim()
      };
    })
    .filter((payment) => payment.amount > 0);
  if (payments.length) return payments;

  const previouslyRecorded = Math.round(Math.max(0, Number(project.amountPaid) || 0) * 100) / 100;
  return previouslyRecorded > 0
    ? [{
        id: `${project.id}-legacy-payment`,
        amount: previouslyRecorded,
        date: '',
        mode: 'Previously recorded (date/mode not recorded)'
      }]
    : [];
}

function projectPaymentTotals(project) {
  const budgetCents = Math.max(0, Math.round((Number(project.budget) || 0) * 100));
  const receivedCents = (Array.isArray(project.payments) ? project.payments : [])
    .reduce((total, payment) => total + Math.max(0, Math.round((Number(payment.amount) || 0) * 100)), 0);
  return {
    received: receivedCents / 100,
    due: Math.max(0, budgetCents - receivedCents) / 100,
    credit: Math.max(0, receivedCents - budgetCents) / 100
  };
}

function invoicePaymentTotals(invoice) {
  const invoiceTotal = Math.max(0, Math.round(packageQuoteTotals(
    invoice.snapshot,
    invoice.snapshot.presentationPackageId
  ).grandTotal * 100));
  const receivedCents = (Array.isArray(invoice.payments) ? invoice.payments : [])
    .reduce((total, payment) => total + Math.max(0, Math.round((Number(payment.amount) || 0) * 100)), 0);
  return {
    invoiceTotal: invoiceTotal / 100,
    received: receivedCents / 100,
    due: Math.max(0, invoiceTotal - receivedCents) / 100,
    credit: Math.max(0, receivedCents - invoiceTotal) / 100
  };
}

function defaultProjectMilestones() {
  return [['Bidding', 0], ['3D design', 10], ['Material procurement', 40], ['Final hardware installation', 80], ['Work completion', 100]]
    .map(([name, workPercent], index) => ({ id: `P${index}`, name, workPercent }));
}

function projectPercent(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? Math.round(value * 100) / 100 : null;
}

function normalizeProjectMilestones(value = defaultProjectMilestones()) {
  if (!Array.isArray(value)) throw new Error('Project milestones are invalid.');
  let entries = value;
  // Earlier versions stored exactly four milestones (P1-P4) with payment targets and work weights.
  if (value.length === 4 && value.every((entry) => entry && Number.isFinite(entry.workWeight))) {
    let reached = 0;
    entries = [{ id: 'P0', name: 'Bidding', workPercent: 0 }, ...value.map((entry) => {
      reached = Math.min(100, Math.round((reached + Math.max(0, entry.workWeight)) * 100) / 100);
      return { id: entry.id, name: entry.name, workPercent: reached };
    })];
  }
  if (entries.length < 2 || entries.length > 12) throw new Error('Define between 2 and 12 project milestones.');
  let previous = 0;
  const milestones = entries.map((entry) => {
    const workPercent = entry ? projectPercent(entry.workPercent) : null;
    if (!entry || typeof entry.id !== 'string' || !entry.id || entry.id.length > 200 || typeof entry.name !== 'string'
      || !entry.name.trim() || entry.name.length > 160 || workPercent === null) {
      throw new Error('Each milestone needs a name and a usual work percentage from 0 to 100.');
    }
    if (workPercent < previous) throw new Error('The usual work percentage cannot be lower than the previous milestone.');
    previous = workPercent;
    return { id: entry.id, name: entry.name.trim(), workPercent };
  });
  if (new Set(milestones.map((entry) => entry.id)).size !== milestones.length) throw new Error('Project milestone IDs must be unique.');
  return milestones;
}

// Milestones are shown as P0, P1, ... in their configured order; the stored id stays stable when the list changes.
function projectMilestoneLabels(milestones = normalizeProjectMilestones(state.settings.projectMilestones)) {
  return milestones.map((entry, index) => ({ ...entry, code: `P${index}`, label: `P${index} - ${entry.name}` }));
}

function normalizeProjectProgress(value) {
  if (value == null) return { history: [], deletedIds: [] };
  const invalid = () => { throw new Error('Project progress history is invalid.'); };
  if (typeof value !== 'object' || !Array.isArray(value.history) || !Array.isArray(value.deletedIds)
    || value.deletedIds.some((id) => typeof id !== 'string' || !id)) invalid();
  const deletedIds = [...new Set(value.deletedIds)];
  const history = value.history.map((entry) => {
    const workPercent = entry ? projectPercent(entry.workPercent) : null;
    if (!entry || typeof entry.id !== 'string' || !entry.id || !validAccountingDate(entry.date)
      || typeof entry.at !== 'string' || typeof entry.milestoneId !== 'string' || !entry.milestoneId
      || typeof entry.milestoneLabel !== 'string' || entry.milestoneLabel.length > 200
      || typeof entry.note !== 'string' || entry.note.length > 500 || workPercent === null) invalid();
    return { id: entry.id, date: entry.date, at: entry.at, milestoneId: entry.milestoneId,
      milestoneLabel: entry.milestoneLabel, workPercent, note: entry.note.trim() };
  }).filter((entry) => !deletedIds.includes(entry.id))
    .sort((first, second) => first.date.localeCompare(second.date) || first.at.localeCompare(second.at) || first.id.localeCompare(second.id));
  if (new Set(history.map((entry) => entry.id)).size !== history.length) invalid();
  return { history, deletedIds };
}

// Converts the earlier weighted-milestone tracker (project.delivery) into a single carried-over progress entry.
function legacyProjectProgress(project, milestones) {
  const saved = String(project.updatedAt || '');
  const date = validAccountingDate(saved.slice(0, 10)) ? saved.slice(0, 10) : localDateString();
  const labels = projectMilestoneLabels(milestones);
  const last = labels[labels.length - 1];
  const carried = (milestoneId, milestoneLabel, workPercent) => ({ history: [{ id: `${project.id}-progress-carried`, date, at: saved,
    milestoneId, milestoneLabel, workPercent, note: 'Carried over from the earlier project tracker' }], deletedIds: [] });
  const delivery = project.delivery;
  if (delivery && typeof delivery === 'object' && Array.isArray(delivery.milestones)) {
    if (delivery.phase === 'completed') return carried(last.id, last.label, 100);
    const work = delivery.milestones.reduce((total, entry) =>
      total + (Number(entry?.workWeight) || 0) * (Number(entry?.completion) || 0) / 100, 0);
    const workPercent = Math.round(Math.min(100, Math.max(0, work)) * 100) / 100;
    const phase = typeof delivery.phase === 'string' && delivery.phase ? delivery.phase : 'P0';
    if (phase === 'P0' && !workPercent) return { history: [], deletedIds: [] };
    const earlierName = delivery.milestones.find((entry) => entry?.id === phase)?.name;
    return carried(phase, labels.find((entry) => entry.id === phase)?.label
      || `${phase} - ${typeof earlierName === 'string' && earlierName ? earlierName.slice(0, 160) : 'Earlier milestone'}`, workPercent);
  }
  if (project.status === 'completed') return carried(last.id, last.label, 100);
  return { history: [], deletedIds: [] };
}

function mergeProjectProgress(first, second, winner) {
  if (!first || !second) return winner || first || second || null;
  const history = new Map();
  for (const entry of [...first.history, ...second.history, ...(winner || second).history]) history.set(entry.id, entry);
  return normalizeProjectProgress({ history: [...history.values()],
    deletedIds: [...first.deletedIds, ...second.deletedIds] });
}

function projectProgressState(project, labels = projectMilestoneLabels()) {
  const history = project.progress?.history || [];
  const latest = history[history.length - 1];
  const index = latest ? labels.findIndex((entry) => entry.id === latest.milestoneId) : 0;
  return {
    milestoneId: latest ? latest.milestoneId : labels[0].id,
    index,
    label: index >= 0 ? labels[index].label : latest.milestoneLabel || 'Removed milestone',
    workPercent: latest ? latest.workPercent : 0,
    date: latest ? latest.date : ''
  };
}

function projectWorkPercentAt(project, date) {
  const entries = (project.progress?.history || []).filter((entry) => entry.date <= date);
  return entries.length ? entries[entries.length - 1].workPercent : 0;
}

// Overall stage follows the recorded progress; "on hold" is kept separately by the caller.
function projectStatusFor(project, labels = projectMilestoneLabels()) {
  const progress = projectProgressState(project, labels);
  return progress.workPercent >= 100 ? 'completed' : progress.index === 0 ? 'planning' : 'active';
}

// Work value = contract x work %. Money received above that is a customer advance (a liability until the work is done).
function projectPosition(project, finance) {
  if (!finance) return null;
  const { workPercent } = projectProgressState(project);
  const contract = Math.round(finance.budget * 100);
  const received = Math.round(finance.received * 100);
  const workValue = Math.round(contract * workPercent / 100);
  if (![contract, received, workValue].every(Number.isSafeInteger)) throw new Error('Project totals exceed supported precision.');
  return { workPercent, workValue: workValue / 100, advance: Math.max(0, received - workValue) / 100,
    pending: Math.max(0, contract - received) / 100 };
}

function projectStageGroups(projects) {
  const labels = projectMilestoneLabels();
  const active = projects.filter((project) => project.status !== 'on_hold');
  const states = active.map((project) => projectProgressState(project, labels));
  const removed = states.filter((entry) => entry.index < 0).length;
  return [
    ...labels.map((entry, index) => [entry.label, states.filter((item) => item.index === index).length]),
    ...(removed ? [['Removed milestone', removed]] : []),
    ...(projects.length > active.length ? [['On hold', projects.length - active.length]] : [])
  ];
}

function projectFinancials(project) {
  if (!project.sourceInvoiceId) {
    return {
      budget: project.budget,
      ...projectPaymentTotals(project),
      payments: project.payments,
      currency: state.settings.currency,
      invoice: null
    };
  }
  if (!hasPermission('view.invoices')) return null;
  if (state.projects.filter((entry) => entry.sourceInvoiceId === project.sourceInvoiceId).length > 1) return null;
  const invoice = state.invoices.find((entry) => entry.id === project.sourceInvoiceId);
  if (!invoice) return null;
  const totals = invoicePaymentTotals(invoice);
  return {
    budget: totals.invoiceTotal,
    received: totals.received,
    due: totals.due,
    credit: totals.credit,
    payments: invoice.payments,
    currency: invoice.snapshot.companyDetails.currency,
    invoice
  };
}

function projectReceivedPercent(finance) {
  return finance && finance.budget > 0 ? Math.round(finance.received / finance.budget * 10000) / 100 : null;
}

function projectFinancialIssue(project) {
  if (state.projects.filter((entry) => entry.sourceInvoiceId === project.sourceInvoiceId).length > 1) {
    return 'Multiple projects link to this invoice. Remove the duplicate project to restore financials.';
  }
  return 'The linked invoice is unavailable or your role cannot view invoices.';
}

function projectFinancialGroups(projects) {
  const groups = new Map();
  let unavailable = 0;
  for (const project of projects) {
    const finance = projectFinancials(project);
    if (!finance) {
      unavailable += 1;
      continue;
    }
    const group = groups.get(finance.currency) || { count: 0, budget: 0, workValue: 0, advance: 0, received: 0, due: 0, credit: 0, receivedAgainstBudget: 0 };
    const position = projectPosition(project, finance);
    group.count += 1;
    group.budget += Math.round(finance.budget * 100);
    group.workValue += Math.round(position.workValue * 100);
    group.advance += Math.round(position.advance * 100);
    group.received += Math.round(finance.received * 100);
    group.due += Math.round(finance.due * 100);
    group.credit += Math.round(finance.credit * 100);
    group.receivedAgainstBudget += Math.min(Math.round(finance.received * 100), Math.round(finance.budget * 100));
    groups.set(finance.currency, group);
  }
  return { groups, unavailable };
}

function mergeInvoiceDraft(first, second, number) {
  if (!first) return second || null;
  if (!second) return first;
  if (first.id === second.id) {
    if (!sameJsonData(first, second)) throw new Error(`Invoice ${number} has conflicting draft data.`);
    return first;
  }
  if (first.ancestors.includes(second.id)) return first;
  if (second.ancestors.includes(first.id)) return second;
  throw new Error(`Invoice ${number} has conflicting drafts. Preserve both copies and resolve the conflict before syncing.`);
}

function validAccountingDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const date = new Date(`${value}T00:00:00`);
  return !Number.isNaN(date.getTime()) && localDateString(date) === value;
}

const REPORT_PERIOD_OPTIONS = [
  ['custom', 'Custom dates'], ['all', 'All dates'], ['today', 'Today'],
  ['this-month', 'This month'], ['last-month', 'Last month'],
  ['this-quarter', 'This quarter'], ['last-quarter', 'Last quarter'],
  ['this-half', 'This half-year'], ['last-half', 'Last half-year'],
  ['this-year', 'This financial year'], ['last-year', 'Last financial year']
];

function reportPresetDates(preset, today = new Date()) {
  if (preset === 'all') return { start: '', end: '' };
  if (preset === 'custom') return null;
  if (preset === 'today') return { start: localDateString(today), end: localDateString(today) };
  const month = today.getMonth();
  const financialYear = today.getFullYear() - (month < 3 ? 1 : 0);
  const financialMonth = (month + 9) % 12;
  let year = today.getFullYear();
  let firstMonth;
  let months;
  if (preset === 'this-month' || preset === 'last-month') {
    firstMonth = month - (preset === 'last-month' ? 1 : 0);
    months = 1;
  } else if (preset === 'this-quarter' || preset === 'last-quarter') {
    year = financialYear;
    firstMonth = 3 + Math.floor(financialMonth / 3) * 3 - (preset === 'last-quarter' ? 3 : 0);
    months = 3;
  } else if (preset === 'this-half' || preset === 'last-half') {
    year = financialYear;
    firstMonth = 3 + Math.floor(financialMonth / 6) * 6 - (preset === 'last-half' ? 6 : 0);
    months = 6;
  } else if (preset === 'this-year' || preset === 'last-year') {
    year = financialYear - (preset === 'last-year' ? 1 : 0);
    firstMonth = 3;
    months = 12;
  } else {
    throw new Error('Choose a valid report period.');
  }
  return {
    start: localDateString(new Date(year, firstMonth, 1, 12)),
    end: localDateString(new Date(year, firstMonth + months, 0, 12))
  };
}

function reportPeriodFields(period, allowAll = true) {
  const options = REPORT_PERIOD_OPTIONS.filter(([value]) => allowAll || value !== 'all')
    .map(([value, label]) => `<option value="${value}" ${period.preset === value ? 'selected' : ''}>${label}</option>`).join('');
  const required = period.preset === 'all' ? '' : 'required';
  return `<label class="field-group"><span class="field-label">Period</span><select class="form-control" name="preset" data-period-preset>${options}</select></label>
    <label class="field-group"><span class="field-label">From</span><input class="form-control" name="start" type="date" ${required} value="${escapeHtml(period.start)}"></label>
    <label class="field-group"><span class="field-label">Through</span><input class="form-control" name="end" type="date" ${required} value="${escapeHtml(period.end)}"></label>`;
}

function readReportPeriod(form, allowAll = true) {
  const preset = form.querySelector('[name="preset"]').value;
  const start = form.querySelector('[name="start"]').value;
  const end = form.querySelector('[name="end"]').value;
  if (!REPORT_PERIOD_OPTIONS.some(([value]) => value === preset) || (!allowAll && preset === 'all')) {
    throw new Error('Choose a valid report period.');
  }
  if (preset === 'all') return { preset, start: '', end: '' };
  if (!validAccountingDate(start) || !validAccountingDate(end) || start > end) throw new Error('Choose a valid date range.');
  const expected = reportPresetDates(preset);
  return { preset: expected && (start !== expected.start || end !== expected.end) ? 'custom' : preset, start, end };
}

function dateInReportPeriod(date, period) {
  return period.preset === 'all' || (validAccountingDate(date) && date >= period.start && date <= period.end);
}

function bookkeepingAmount(value, allowZero = false) {
  const text = String(value).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) throw new Error('Enter a valid amount with at most two decimal places.');
  const [whole, fraction = ''] = text.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents > ACCOUNTING_MAX_CENTS || (allowZero ? cents < 0 : cents <= 0)) {
    throw new Error(`Enter an amount ${allowZero ? 'from zero' : 'greater than zero'} up to 1,000,000,000.`);
  }
  return cents;
}

function defaultExpenseCategories() {
  return [['vendor-expense', 'Vendor payment', 'expense'], ['office-expense', 'Office expense', 'expense'], ['salary', 'Salary expense', 'expense'],
    ['other-income', 'Other income', 'income'], ['loans', 'Loans and borrowings', 'liability']]
    .map(([id, name, type]) => ({ id, name, type, active: true, updatedAt: '' }));
}

function normalizeExpenseSubheads(value = []) {
  if (!Array.isArray(value)) throw new Error('Expense sub-heads are invalid.');
  const heads = value.map((entry) => {
    if (!entry || typeof entry.id !== 'string' || !entry.id || entry.id.length > 200
      || typeof entry.name !== 'string' || !entry.name.trim() || entry.name.length > 80
      || typeof entry.active !== 'boolean' || typeof entry.updatedAt !== 'string'
      || (entry.updatedAt && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(entry.updatedAt) || !Number.isFinite(Date.parse(entry.updatedAt))))) {
      throw new Error('Enter a valid expense sub-head name and availability.');
    }
    return { id: entry.id, name: entry.name.trim(), active: entry.active, updatedAt: entry.updatedAt };
  });
  if (new Set(heads.map((entry) => entry.id)).size !== heads.length
    || new Set(heads.map((entry) => entry.name.toLocaleLowerCase())).size !== heads.length) {
    throw new Error('Expense sub-head IDs and names must be unique.');
  }
  return heads;
}

function mergeExpenseSubheads(local, remote) {
  const heads = new Map();
  for (const entry of [...normalizeExpenseSubheads(remote), ...normalizeExpenseSubheads(local)]) {
    const previous = heads.get(entry.id);
    if (previous && previous.updatedAt === entry.updatedAt && !sameJsonData(previous, entry)) {
      throw new Error('Expense sub-heads have conflicting changes. Preserve both copies and resolve the conflict before syncing.');
    }
    if (!previous || entry.updatedAt > previous.updatedAt) heads.set(entry.id, entry);
  }
  return normalizeExpenseSubheads([...heads.values()]);
}

// Ledger accounts are stored under settings.expenseCategories; each is an Income, Expense, Liability or Asset account.
function normalizeExpenseCategories(value) {
  if (value === undefined) return defaultExpenseCategories();
  if (!Array.isArray(value)) throw new Error('Ledger accounts are invalid.');
  let entries = value;
  // Earlier versions only had expense categories typed as vendor, office or salary; they all become Expense accounts.
  if (value.some((entry) => entry && LEGACY_EXPENSE_TYPES.includes(entry.type))) {
    const used = (key) => new Set(value.map((entry) => String(entry?.[key] || '').trim().toLocaleLowerCase()));
    const ids = used('id');
    const names = used('name');
    entries = [...value.map((entry) => entry && LEGACY_EXPENSE_TYPES.includes(entry.type) ? { ...entry, type: 'expense' } : entry),
      ...defaultExpenseCategories().filter((entry) => entry.type !== 'expense' && !ids.has(entry.id) && !names.has(entry.name.toLocaleLowerCase()))];
  }
  const categories = entries.map((entry) => {
    if (!entry || typeof entry.id !== 'string' || !entry.id || entry.id.length > 200
      || typeof entry.name !== 'string' || !entry.name.trim() || entry.name.length > 80
      || !BOOK_ACCOUNT_TYPES.some(([type]) => type === entry.type)
      || typeof entry.active !== 'boolean' || typeof entry.updatedAt !== 'string'
      || (entry.updatedAt && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(entry.updatedAt) || !Number.isFinite(Date.parse(entry.updatedAt))))
      || (entry.expenseSubheadId !== undefined && (entry.type !== 'expense' || typeof entry.expenseSubheadId !== 'string'
        || !entry.expenseSubheadId || entry.expenseSubheadId.length > 200))
      || (entry.lifeYears !== undefined && (entry.type !== 'asset' || !Number.isInteger(entry.lifeYears)
        || entry.lifeYears < 0 || entry.lifeYears > BOOK_ASSET_MAX_LIFE_YEARS))) {
      throw new Error('Enter a valid ledger account name, type (Income, Expense, Liability or Asset), useful life and availability.');
    }
    return { id: entry.id, name: entry.name.trim(), type: entry.type, active: entry.active, updatedAt: entry.updatedAt,
      ...(entry.expenseSubheadId ? { expenseSubheadId: entry.expenseSubheadId } : {}),
      ...(entry.type === 'asset' ? { lifeYears: entry.lifeYears ?? 0 } : {}) };
  });
  if (new Set(categories.map((entry) => entry.id)).size !== categories.length
    || new Set(categories.map((entry) => entry.name.toLocaleLowerCase())).size !== categories.length) {
    throw new Error('Ledger account IDs and names must be unique.');
  }
  return categories;
}

function mergeExpenseCategories(local, remote) {
  const categories = new Map();
  for (const entry of [...normalizeExpenseCategories(remote), ...normalizeExpenseCategories(local)]) {
    const previous = categories.get(entry.id);
    if (previous && (previous.type !== entry.type
      || (previous.updatedAt === entry.updatedAt && JSON.stringify(previous) !== JSON.stringify(entry)))) {
      throw new Error('Ledger accounts have conflicting changes. Preserve both copies and resolve the conflict before syncing.');
    }
    if (!previous || entry.updatedAt > previous.updatedAt) categories.set(entry.id, entry);
  }
  return normalizeExpenseCategories([...categories.values()]);
}

function normalizeBookkeeping(value) {
  if (value == null) return null;
  const invalid = () => { throw new Error('Bookkeeping data is invalid. Preserve the workspace backup before reconnecting.'); };
  if (typeof value !== 'object' || value.version !== 1 || !validAccountingDate(value.openingDate)
    || !CURRENCY_OPTIONS.some(([code]) => code === value.currency) || !Array.isArray(value.accounts)
    || value.accounts.length < 3 || !Array.isArray(value.entries)) invalid();
  const accounts = value.accounts.map((account) => {
    if (!account || typeof account.id !== 'string' || !account.id || typeof account.name !== 'string'
      || !account.name.trim() || account.name.length > 100 || !Number.isSafeInteger(account.openingCents)
      || account.openingCents < 0 || account.openingCents > ACCOUNTING_MAX_CENTS
      || (account.openingDate !== undefined && (!validAccountingDate(account.openingDate) || account.openingDate < value.openingDate))) invalid();
    return { id: account.id, name: account.name, openingCents: account.openingCents,
      ...(account.openingDate !== undefined ? { openingDate: account.openingDate } : {}) };
  });
  if (new Set(accounts.map((account) => account.id)).size !== accounts.length
    || new Set(accounts.map((account) => account.name.trim().toLocaleLowerCase())).size !== accounts.length) invalid();
  const ids = new Set(accounts.map((account) => account.id));
  if (ids.has(BOOK_OWNER_ACCOUNT_ID)) throw new Error('Owner account is reserved for personal payments, not a business bank account.');
  const accountDates = new Map(accounts.map((account) => [account.id, account.openingDate || value.openingDate]));
  accountDates.set(BOOK_OWNER_ACCOUNT_ID, value.openingDate);
  const types = ['bill', 'vendor-payment', ...LEGACY_EXPENSE_TYPES, 'transfer', 'owner-in', 'owner-out', 'allocation', 'void', ...BOOK_LEDGER_ENTRY_TYPES, ...BOOK_ASSET_TYPES];
  const cashTypes = [...BOOK_MONEY_OUT_TYPES, ...BOOK_MONEY_IN_TYPES];
  const entries = value.entries.map((entry) => {
    if (!entry || typeof entry.id !== 'string' || !entry.id || !types.includes(entry.type)
      || !validAccountingDate(entry.date) || typeof entry.createdAt !== 'string' || !entry.createdAt
      || typeof entry.accountId !== 'string' || typeof entry.toAccountId !== 'string'
      || typeof entry.billId !== 'string' || typeof entry.invoiceId !== 'string'
      || typeof entry.paymentId !== 'string' || typeof entry.targetId !== 'string'
      || typeof entry.party !== 'string' || entry.party.length > 160
      || typeof entry.description !== 'string' || entry.description.length > 500
      || !Number.isSafeInteger(entry.amountCents) || entry.amountCents < 0 || entry.amountCents > ACCOUNTING_MAX_CENTS) invalid();
    const ownerPayment = entry.accountId === BOOK_OWNER_ACCOUNT_ID;
    if (ownerPayment && !BOOK_OWNER_PAYMENT_TYPES.includes(entry.type)) invalid();
    if ([...cashTypes, 'allocation'].includes(entry.type) && !ids.has(entry.accountId) && !ownerPayment) invalid();
    if (entry.type === 'transfer' && (!ids.has(entry.toAccountId) || entry.toAccountId === entry.accountId)) invalid();
    if (['bill', ...cashTypes].includes(entry.type) && entry.amountCents <= 0) invalid();
    if (entry.type === 'vendor-payment' && !entry.billId) invalid();
    if (entry.type === 'allocation' && (!entry.invoiceId || !entry.paymentId)) invalid();
    if (entry.type === 'void' && !entry.targetId) invalid();
    const links = {};
    for (const key of ['vendorId', 'projectId', 'projectName', 'expenseCategoryId', 'expenseCategoryName', 'ledgerAccountId', 'ledgerAccountName', 'assetId', 'sourceId']) {
      if (entry[key] === undefined) continue;
      const limit = { expenseCategoryId: 200, expenseCategoryName: 80, ledgerAccountId: 200, ledgerAccountName: 80, assetId: 200, sourceId: 300 }[key] || 260;
      if (typeof entry[key] !== 'string' || entry[key].length > limit) invalid();
      links[key] = entry[key];
    }
    if (entry.lifeMonths !== undefined) {
      if (entry.type !== 'asset-buy' || !Number.isInteger(entry.lifeMonths) || entry.lifeMonths < 0 || entry.lifeMonths > BOOK_ASSET_MAX_LIFE_YEARS * 12) invalid();
      links.lifeMonths = entry.lifeMonths;
    }
    if (entry.type === 'asset-buy' && (links.lifeMonths === undefined || entry.amountCents <= 0
      || (entry.date < value.openingDate ? entry.accountId !== '' : !ids.has(entry.accountId) && !ownerPayment))) invalid();
    if (entry.type === 'asset-sell' && (!entry.assetId || (entry.amountCents > 0 ? !ids.has(entry.accountId) && !ownerPayment : entry.accountId !== ''))) invalid();
    if ((entry.assetId !== undefined) !== (entry.type === 'asset-sell')) invalid();
    if (entry.type === 'office-expense' && entry.projectId) invalid();
    if ((entry.expenseCategoryId !== undefined || entry.expenseCategoryName !== undefined) && (!entry.expenseCategoryId || !entry.expenseCategoryName
      || !LEGACY_EXPENSE_TYPES.includes(entry.type))) invalid();
    const ledgerType = [...BOOK_LEDGER_ENTRY_TYPES, ...BOOK_ASSET_TYPES].includes(entry.type);
    if (ledgerType !== (entry.ledgerAccountId !== undefined || entry.ledgerAccountName !== undefined)
      || (ledgerType && (!entry.ledgerAccountId || !entry.ledgerAccountName))) invalid();
    return { id: entry.id, type: entry.type, date: entry.date, createdAt: entry.createdAt,
      accountId: entry.accountId, toAccountId: entry.toAccountId, billId: entry.billId,
      invoiceId: entry.invoiceId, paymentId: entry.paymentId, targetId: entry.targetId,
      party: entry.party, description: entry.description, amountCents: entry.amountCents, ...links };
  });
  if (new Set(entries.map((entry) => entry.id)).size !== entries.length) invalid();
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const voided = new Set(entries.filter((entry) => entry.type === 'void').map((entry) => entry.targetId));
  const activeAllocations = new Set();
  const activeSales = new Set();
  for (const entry of entries) {
    if (entry.type === 'vendor-payment' && byId.get(entry.billId)?.type !== 'bill') invalid();
    if (entry.type === 'vendor-payment') {
      const bill = byId.get(entry.billId);
      if ((bill.vendorId && bill.vendorId !== entry.vendorId) || (bill.projectId && bill.projectId !== entry.projectId)) invalid();
    }
    if (entry.type === 'vendor-payment' && (entry.date < byId.get(entry.billId).date || (voided.has(entry.billId) && !voided.has(entry.id)))) invalid();
    if (entry.type === 'void' && (!byId.has(entry.targetId) || byId.get(entry.targetId).type === 'void')) invalid();
    if (!['bill', 'allocation', 'void', 'asset-buy'].includes(entry.type) && entry.date < value.openingDate) invalid();
    if (BOOK_ASSET_TYPES.includes(entry.type) && entry.accountId && entry.date < accountDates.get(entry.accountId)) invalid();
    if (entry.type === 'asset-sell') {
      const asset = byId.get(entry.assetId);
      if (asset?.type !== 'asset-buy' || entry.date < asset.date || asset.ledgerAccountId !== entry.ledgerAccountId
        || (voided.has(asset.id) && !voided.has(entry.id))) invalid();
      if (!voided.has(entry.id)) {
        if (activeSales.has(entry.assetId)) throw new Error('An asset has more than one sale or write-off. Preserve both copies and reverse one of them.');
        activeSales.add(entry.assetId);
      }
    }
    if (cashTypes.includes(entry.type) && (entry.date < accountDates.get(entry.accountId)
      || (entry.type === 'transfer' && entry.date < accountDates.get(entry.toAccountId)))) invalid();
    if (entry.type === 'allocation' && !voided.has(entry.id)) {
      const key = `${entry.invoiceId}\u0000${entry.paymentId}`;
      if (activeAllocations.has(key)) throw new Error('Conflicting account assignments for an invoice payment. Preserve both copies and resolve the conflict.');
      activeAllocations.add(key);
    }
  }
  for (const bill of entries.filter((entry) => entry.type === 'bill' && !voided.has(entry.id))) {
    const paid = entries.filter((entry) => entry.type === 'vendor-payment' && entry.billId === bill.id && !voided.has(entry.id))
      .reduce((sum, entry) => sum + entry.amountCents, 0);
    if (!Number.isSafeInteger(paid) || paid > bill.amountCents) invalid();
  }
  return { version: 1, openingDate: value.openingDate, currency: value.currency, accounts, entries };
}

function mergeBookkeeping(local, remote) {
  const first = normalizeBookkeeping(local);
  const second = normalizeBookkeeping(remote);
  if (!first) return second;
  if (!second) return first;
  if (JSON.stringify({ ...first, entries: [] }) !== JSON.stringify({ ...second, entries: [] })) {
    throw new Error('Bookkeeping opening balances differ between workspaces. Preserve both copies and resolve the conflict.');
  }
  return normalizeBookkeeping({ ...first, entries: mergeLedgerRecords(first.entries, second.entries, 'Bookkeeping') });
}

const INVENTORY_CATEGORIES = ['Hardware', 'Plywood', 'Laminate', 'Other'];

function inventoryQuantity(value, allowZero = false) {
  const text = String(value).trim();
  if (!/^\d{1,9}(?:\.\d{1,3})?$/.test(text)) throw new Error('Enter a quantity with up to 3 decimal places.');
  const [whole, fraction = ''] = text.split('.');
  const quantity = Number(whole) * 1000 + Number(fraction.padEnd(3, '0'));
  if (!Number.isSafeInteger(quantity) || (!allowZero && quantity === 0)) throw new Error('Enter a quantity greater than zero.');
  return quantity;
}

function normalizeInventory(value) {
  if (value === undefined) return { items: [], movements: [] };
  if (!value || !Array.isArray(value.items) || !Array.isArray(value.movements)) throw new Error('Factory inventory data is invalid.');
  const ids = new Set(), names = new Set();
  const items = value.items.map((item) => {
    if (!item || typeof item.id !== 'string' || !item.id || item.id.length > 260
      || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 120
      || !INVENTORY_CATEGORIES.includes(item.category)
      || typeof item.unit !== 'string' || !item.unit.trim() || item.unit.length > 30) {
      throw new Error('Factory inventory contains an invalid item.');
    }
    const key = `${item.name.trim().toLocaleLowerCase()}\u0000${item.unit.trim().toLocaleLowerCase()}`;
    if (ids.has(item.id) || names.has(key)) throw new Error('Factory inventory contains duplicate items.');
    ids.add(item.id);
    names.add(key);
    return { id: item.id, name: item.name.trim(), category: item.category, unit: item.unit.trim() };
  }).sort((a, b) => a.id.localeCompare(b.id));
  const movementIds = new Set();
  const movements = value.movements.map((entry) => {
    if (!entry || typeof entry.id !== 'string' || !entry.id || entry.id.length > 260 || movementIds.has(entry.id)
      || !ids.has(entry.itemId) || !['opening', 'return', 'issue'].includes(entry.type)
      || !Number.isSafeInteger(entry.quantity) || entry.quantity <= 0 || entry.quantity > 999999999999
      || !validAccountingDate(entry.date) || typeof entry.createdAt !== 'string' || !Number.isFinite(Date.parse(entry.createdAt))
      || typeof entry.project !== 'string' || entry.project.length > 120
      || typeof entry.notes !== 'string' || entry.notes.length > 300
      || typeof entry.actor !== 'string' || entry.actor.length > 200) {
      throw new Error('Factory inventory contains an invalid stock movement.');
    }
    movementIds.add(entry.id);
    return { id: entry.id, itemId: entry.itemId, type: entry.type, quantity: entry.quantity,
      date: entry.date, createdAt: entry.createdAt, project: entry.project, notes: entry.notes, actor: entry.actor };
  }).sort((a, b) => a.date.localeCompare(b.date)
    || Number(b.type === 'opening') - Number(a.type === 'opening')
    || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const balances = new Map(items.map((item) => [item.id, 0]));
  const moved = new Set();
  for (const entry of movements) {
    if (entry.type === 'opening' && moved.has(entry.itemId)) throw new Error('Opening stock must precede other movements.');
    moved.add(entry.itemId);
    const balance = balances.get(entry.itemId) + (entry.type === 'issue' ? -entry.quantity : entry.quantity);
    if (!Number.isSafeInteger(balance) || balance < 0) throw new Error('Stock cannot become negative. Review the movement dates and quantities.');
    balances.set(entry.itemId, balance);
  }
  return { items, movements };
}

function mergeInventory(local, remote) {
  const first = normalizeInventory(local), second = normalizeInventory(remote);
  const merge = (a, b) => {
    const records = new Map();
    for (const record of [...a, ...b]) {
      const previous = records.get(record.id);
      if (previous && !sameJsonData(previous, record)) throw new Error('Factory inventory contains conflicting history. Reconnect and review it.');
      records.set(record.id, record);
    }
    return [...records.values()];
  };
  return normalizeInventory({ items: merge(first.items, second.items), movements: merge(first.movements, second.movements) });
}

function inventoryBalances(inventory) {
  const balances = new Map(inventory.items.map((item) => [item.id, 0]));
  for (const entry of inventory.movements) {
    balances.set(entry.itemId, balances.get(entry.itemId) + (entry.type === 'issue' ? -entry.quantity : entry.quantity));
  }
  return balances;
}

function formatInventoryQuantity(quantity) {
  return (quantity / 1000).toLocaleString('en-IN', { maximumFractionDigits: 3 });
}

function previousAccountingDate(value) {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() - 1);
  return localDateString(date);
}

// Straight-line depreciation accumulated from the purchase date up to `date` (or the sale date, whichever is earlier).
function bookkeepingAssetDepreciation(asset, saleDate, date) {
  const end = saleDate && saleDate < date ? saleDate : date;
  if (!asset.lifeMonths || end <= asset.date) return 0;
  const start = new Date(`${asset.date}T00:00:00Z`);
  const finish = new Date(start);
  finish.setUTCMonth(finish.getUTCMonth() + asset.lifeMonths);
  const totalDays = Math.round((finish - start) / 86400000);
  const days = Math.round((Date.parse(`${end}T00:00:00Z`) - start) / 86400000);
  return days >= totalDays ? asset.amountCents : Math.round(asset.amountCents * days / totalDays);
}

function bookkeepingData(data, period, through) {
  const book = normalizeBookkeeping(data.bookkeeping);
  if (!book) return null;
  if (!validAccountingDate(through) || through < book.openingDate) {
    throw new Error('Choose an end date on or after the bookkeeping opening date.');
  }
  const voided = new Set(book.entries.filter((entry) => entry.type === 'void').map((entry) => entry.targetId));
  const entries = book.entries.filter((entry) => entry.type !== 'void' && !voided.has(entry.id));
  const allocations = new Map();
  for (const entry of entries.filter((entry) => entry.type === 'allocation')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))) {
    allocations.set(`${entry.invoiceId}\u0000${entry.paymentId}`, entry.accountId);
  }
  const accountDates = new Map(book.accounts.map((account) => [account.id, account.openingDate || book.openingDate]));
  const balances = new Map(book.accounts.map((account) => [account.id,
    through >= accountDates.get(account.id) ? account.openingCents : 0]));
  const change = (accountId, amount) => {
    if (accountId === BOOK_OWNER_ACCOUNT_ID) return;
    const total = balances.get(accountId) + amount;
    if (!Number.isSafeInteger(total)) throw new Error('Bookkeeping balances exceed the supported precision.');
    balances.set(accountId, total);
  };
  const linkedProjects = new Map();
  for (const project of data.projects || []) {
    if (project.sourceInvoiceId) linkedProjects.set(project.sourceInvoiceId, [...(linkedProjects.get(project.sourceInvoiceId) || []), project]);
  }
  // Income is counted from the opening date (or the report start) as project work is completed.
  const incomeStart = period.preset === 'all' || !validAccountingDate(period.start) || period.start < book.openingDate
    ? book.openingDate : period.start;
  const beforeIncomeStart = previousAccountingDate(incomeStart);
  const beforeOpening = previousAccountingDate(book.openingDate);
  let openingCustomerNetCents = 0;
  const receipts = [];
  const customerRows = [];
  let missingPaymentDates = 0;
  let missingInvoiceDates = 0;
  let unlinkedInvoices = 0;
  for (const invoice of data.invoices.filter((item) => item.snapshot.companyDetails.currency === book.currency)) {
    const issued = invoice.snapshot.issueDate;
    let receivedThrough = 0;
    let receivedBeforeOpening = 0;
    for (const payment of invoice.payments) {
      const cents = invoicePaymentCents(invoice, payment);
      if (!validAccountingDate(payment.date)) {
        missingPaymentDates += 1;
        continue;
      }
      if (payment.date > through) continue;
      receivedThrough += cents;
      if (payment.date < book.openingDate) receivedBeforeOpening += cents;
      let accountId = payment.mode === BOOK_OWNER_MODE ? BOOK_OWNER_ACCOUNT_ID
        : allocations.get(`${invoice.id}\u0000${payment.id}`) || '';
      if (payment.mode !== BOOK_OWNER_MODE && accountId === BOOK_OWNER_ACCOUNT_ID) accountId = '';
      const invalidAccountId = accountId && payment.date >= book.openingDate && payment.date < accountDates.get(accountId) ? accountId : '';
      if (invalidAccountId) accountId = '';
      receipts.push({ invoiceId: invoice.id, paymentId: payment.id, number: invoice.number,
        party: invoice.clientName, date: payment.date, amountCents: cents, accountId, invalidAccountId });
      if (payment.date >= book.openingDate && accountId) {
        change(accountId, cents);
      }
    }
    if (!validAccountingDate(issued)) {
      missingInvoiceDates += 1;
      continue;
    }
    const total = issued <= through ? Math.round(invoicePaymentTotals(invoice).invoiceTotal * 100) : 0;
    const projects = linkedProjects.get(invoice.id) || [];
    const project = projects.length === 1 ? projects[0] : null;
    if (!project && (total || receivedThrough)) unlinkedInvoices += 1;
    const workPercent = project ? projectWorkPercentAt(project, through) : 0;
    const earned = Math.round(total * workPercent / 100);
    const earnedBefore = project && issued <= beforeIncomeStart
      ? Math.round(total * projectWorkPercentAt(project, beforeIncomeStart) / 100) : 0;
    const earnedAtOpening = project && issued <= beforeOpening
      ? Math.round(total * projectWorkPercentAt(project, beforeOpening) / 100) : 0;
    openingCustomerNetCents += earnedAtOpening - receivedBeforeOpening;
    customerRows.push({ invoiceId: invoice.id, number: invoice.number, party: invoice.clientName,
      projectName: project ? project.name : '', linked: Boolean(project), totalCents: total, receivedCents: receivedThrough,
      workPercent, earnedCents: earned, periodEarnedCents: earned - earnedBefore,
      advanceCents: Math.max(0, receivedThrough - earned), workDueCents: Math.max(0, earned - receivedThrough),
      pendingCents: Math.max(0, total - receivedThrough) });
  }
  const ownerProjectReceipts = [];
  if (data.settings.currency === book.currency) {
    for (const project of data.projects || []) {
      if (project.sourceInvoiceId) continue;
      for (const payment of normalizeProjectPayments(project).filter((item) => item.mode === BOOK_OWNER_MODE)) {
        if (!validAccountingDate(payment.date)) {
          missingPaymentDates += 1;
          continue;
        }
        if (payment.date > through) continue;
        const amountCents = bookkeepingAmount(String(payment.amount));
        ownerProjectReceipts.push({ projectId: project.id, paymentId: payment.id, number: project.name,
          party: project.clientName, date: payment.date, amountCents, accountId: BOOK_OWNER_ACCOUNT_ID,
          description: 'Independent project customer advance retained by owner' });
        if (payment.date < book.openingDate) openingCustomerNetCents -= amountCents;
      }
    }
  }
  receipts.push(...ownerProjectReceipts);
  const bills = entries.filter((entry) => entry.type === 'bill' && entry.date <= through);
  const liabilities = new Map();
  for (const entry of entries) {
    if (entry.date > through || entry.date < book.openingDate) continue;
    if (BOOK_MONEY_OUT_TYPES.includes(entry.type)) change(entry.accountId, -entry.amountCents);
    if (BOOK_MONEY_IN_TYPES.includes(entry.type)) change(entry.accountId, entry.amountCents);
    if (entry.type === 'transfer') change(entry.toAccountId, entry.amountCents);
    if (BOOK_ASSET_TYPES.includes(entry.type) && entry.accountId) change(entry.accountId, entry.type === 'asset-buy' ? -entry.amountCents : entry.amountCents);
    if (['liability-in', 'liability-out'].includes(entry.type)) {
      const liability = liabilities.get(entry.ledgerAccountId) || { id: entry.ledgerAccountId, name: entry.ledgerAccountName, balanceCents: 0 };
      liability.name = entry.ledgerAccountName;
      liability.balanceCents += entry.type === 'liability-in' ? entry.amountCents : -entry.amountCents;
      liabilities.set(entry.ledgerAccountId, liability);
    }
  }
  const billRows = bills.map((bill) => {
    const paid = entries.filter((entry) => entry.type === 'vendor-payment' && entry.billId === bill.id && entry.date <= through)
      .reduce((sum, entry) => sum + entry.amountCents, 0);
    if (!Number.isSafeInteger(paid) || paid > bill.amountCents) throw new Error(`Payments for vendor bill ${bill.party} exceed its amount.`);
    return { ...bill, paidCents: paid, dueCents: bill.amountCents - paid };
  });
  const periodEntries = entries.filter((entry) => entry.date >= book.openingDate && entry.date <= through && dateInReportPeriod(entry.date, period));
  const periodReceipts = receipts.filter((entry) => entry.date >= book.openingDate && dateInReportPeriod(entry.date, period));
  const sum = (items, key = 'amountCents') => {
    const total = items.reduce((result, item) => result + item[key], 0);
    if (!Number.isSafeInteger(total)) throw new Error('Bookkeeping totals exceed the supported precision.');
    return total;
  };
  const spending = periodEntries.filter((entry) => BOOK_EXPENSE_TYPES.includes(entry.type));
  const otherIncome = periodEntries.filter((entry) => entry.type === 'income');
  const unallocated = receipts.filter((entry) => entry.date >= book.openingDate && !entry.accountId);
  // Accrual view: vendor bills are costs on their bill date; paying a bill only settles the liability.
  const priorPeriodBill = (bill) => bill.date < book.openingDate || bill.projectId === OLD_DUES_PROJECT.id;
  const billExpenses = bills.filter((bill) => !priorPeriodBill(bill) && dateInReportPeriod(bill.date, period));
  const directExpenses = spending.filter((entry) => entry.type !== 'vendor-payment');
  const openingBillsCents = sum(bills.filter((bill) => bill.date < book.openingDate));
  const oldDuesAfterOpeningCents = sum(bills.filter((bill) => bill.date >= book.openingDate && bill.projectId === OLD_DUES_PROJECT.id));
  const openingCashCents = book.accounts.reduce((total, account) => total + (through >= accountDates.get(account.id) ? account.openingCents : 0), 0);
  const sales = new Map(entries.filter((entry) => entry.type === 'asset-sell' && entry.date <= through).map((entry) => [entry.assetId, entry]));
  const assetRows = entries.filter((entry) => entry.type === 'asset-buy' && entry.date <= through).map((asset) => {
    const sale = sales.get(asset.id) || null;
    const depreciation = (date) => bookkeepingAssetDepreciation(asset, sale?.date, date);
    const accumulatedCents = depreciation(through);
    return { ...asset, sale, accumulatedCents,
      periodDepreciationCents: accumulatedCents - depreciation(beforeIncomeStart),
      openingValueCents: asset.date < book.openingDate ? asset.amountCents - depreciation(beforeOpening) : 0,
      bookValueCents: sale ? 0 : asset.amountCents - accumulatedCents,
      saleResultCents: sale ? sale.amountCents - (asset.amountCents - accumulatedCents) : 0,
      saleInPeriod: Boolean(sale && sale.date >= incomeStart && dateInReportPeriod(sale.date, period)) };
  });
  const periodSales = assetRows.filter((row) => row.saleInPeriod);
  const ownerContributions = periodEntries.filter((entry) => entry.type === 'owner-in'
    || (entry.accountId === BOOK_OWNER_ACCOUNT_ID && (BOOK_MONEY_OUT_TYPES.includes(entry.type) || entry.type === 'asset-buy')));
  const ownerWithdrawals = [...periodEntries.filter((entry) => entry.type === 'owner-out'
    || (entry.accountId === BOOK_OWNER_ACCOUNT_ID && (BOOK_MONEY_IN_TYPES.includes(entry.type) || entry.type === 'asset-sell'))),
    ...periodReceipts.filter((entry) => entry.accountId === BOOK_OWNER_ACCOUNT_ID).map((entry) => ({
      ...entry, type: 'owner-out', description: entry.description || `Customer payment retained by owner: ${entry.number}`
    }))];
  const ownerProjectAdvances = sum(ownerProjectReceipts);
  const customerAdvances = sum(customerRows, 'advanceCents') + ownerProjectAdvances;
  if (!Number.isSafeInteger(customerAdvances)) throw new Error('Customer advance totals exceed the supported precision.');
  return { book, entries, balances, receipts, periodReceipts, periodEntries, spending, otherIncome, billRows, customerRows,
    ownerContributions, ownerWithdrawals, ownerProjectReceipts, ownerProjectAdvances,
    ownerContributionCents: sum(ownerContributions), ownerWithdrawalCents: sum(ownerWithdrawals),
    liabilities: [...liabilities.values()], unlinkedInvoices, billExpenses, directExpenses,
    billExpenseCents: sum(billExpenses), directExpenseCents: sum(directExpenses),
    assetRows, depreciationCents: sum(assetRows, 'periodDepreciationCents'), assetBookCents: sum(assetRows, 'bookValueCents'),
    openingAssetsCents: sum(assetRows, 'openingValueCents'),
    assetGainCents: sum(periodSales.filter((row) => row.saleResultCents > 0), 'saleResultCents'),
    assetLossCents: -sum(periodSales.filter((row) => row.saleResultCents < 0), 'saleResultCents'),
    openingCashCents, openingBillsCents, oldDuesAfterOpeningCents, openingCustomerNetCents,
    collectionsCents: sum(periodReceipts), spendingCents: sum(spending), otherIncomeCents: sum(otherIncome),
    customerIncomeCents: sum(customerRows, 'periodEarnedCents'), liabilitiesCents: sum([...liabilities.values()], 'balanceCents'),
    receivables: sum(customerRows, 'pendingCents'), workDue: sum(customerRows, 'workDueCents'),
    customerAdvances, unallocated, missingPaymentDates, missingInvoiceDates };
}

function normalizeAccountingEntries(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('Accounting history is invalid. Preserve the backup before reconnecting.');
  const entries = new Map();
  for (const raw of value) {
    if (!raw || typeof raw.id !== 'string' || !raw.id
      || !['income', 'expense'].includes(raw.type)
      || !validAccountingDate(raw.date)
      || !Number.isSafeInteger(raw.amountCents) || raw.amountCents < 1 || raw.amountCents > ACCOUNTING_MAX_CENTS) {
      throw new Error('Accounting history contains an invalid entry. Preserve the backup before reconnecting.');
    }
    const categories = ACCOUNTING_CATEGORIES[raw.type];
    const now = new Date().toISOString();
    const entry = {
      id: raw.id,
      type: raw.type,
      date: raw.date,
      category: categories.includes(raw.category) ? raw.category : categories[categories.length - 1],
      party: String(raw.party || '').trim().slice(0, 160),
      description: String(raw.description || '').trim().slice(0, 500),
      paymentMethod: String(raw.paymentMethod || '').trim().slice(0, 40),
      reference: String(raw.reference || '').trim().slice(0, 100),
      amountCents: raw.amountCents,
      createdAt: String(raw.createdAt || raw.updatedAt || now),
      updatedAt: String(raw.updatedAt || raw.createdAt || now)
    };
    const previous = entries.get(entry.id);
    if (!previous || entry.updatedAt >= previous.updatedAt) entries.set(entry.id, entry);
  }
  return [...entries.values()].sort((first, second) =>
    second.date.localeCompare(first.date) || second.updatedAt.localeCompare(first.updatedAt));
}

function mergeAccountingEntries(local, remote, deletedIds = []) {
  const entries = new Map();
  for (const entry of [...(remote || []), ...(local || [])]) {
    if (!entry || deletedIds.includes(entry.id)) continue;
    const previous = entries.get(entry.id);
    if (!previous || String(entry.updatedAt || '') >= String(previous.updatedAt || '')) {
      entries.set(entry.id, entry);
    }
  }
  return [...entries.values()].sort((first, second) =>
    String(second.date || '').localeCompare(String(first.date || ''))
      || String(second.updatedAt || '').localeCompare(String(first.updatedAt || '')));
}

function accountingTotals(entries) {
  const totals = entries.reduce((totals, entry) => {
    if (entry.type === 'income') totals.incomeCents += entry.amountCents;
    else totals.expenseCents += entry.amountCents;
    totals.netCents = totals.incomeCents - totals.expenseCents;
    return totals;
  }, { incomeCents: 0, expenseCents: 0, netCents: 0 });
  if (!Object.values(totals).every(Number.isSafeInteger)) throw new Error('Cashbook totals exceed the supported precision.');
  return totals;
}

function invoicePaymentCents(invoice, payment) {
  const amount = Math.round(payment.amount * 100);
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > ACCOUNTING_MAX_CENTS) throw new Error(`Invoice ${invoice.number} has an invalid payment amount.`);
  return amount;
}

function cashbookInvoicePayments(invoices, currency) {
  return invoices.filter((invoice) => invoice.snapshot.companyDetails.currency === currency)
    .flatMap((invoice) => invoice.payments.map((payment) => ({
      automatic: true, type: 'income', date: payment.date, updatedAt: invoice.updatedAt || '',
      category: 'Invoice payment', description: hasPermission('view.invoiceDetails') ? `Payment for ${invoice.number}` : 'Invoice receipt',
      party: hasPermission('view.invoiceDetails') ? invoice.clientName || '' : '',
      paymentMethod: payment.mode, reference: '', amountCents: invoicePaymentCents(invoice, payment)
    })));
}

function mergeLedgerRecords(first, second, label) {
  const records = new Map();
  for (const record of [...first, ...second]) {
    const previous = records.get(record.id);
    if (previous && JSON.stringify(previous) !== JSON.stringify(record)) {
      throw new Error(`${label} contains conflicting records. Preserve both copies and resolve the conflict before syncing.`);
    }
    records.set(record.id, record);
  }
  return [...records.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function normalizeLedgerAccounts(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('Chart of accounts is invalid.');
  const accounts = value.map((account) => {
    if (!account || typeof account.id !== 'string' || !account.id
      || LEDGER_DEFAULT_ACCOUNTS.some((item) => item.id === account.id)
      || typeof account.name !== 'string' || !account.name.trim() || account.name.length > 100
      || !LEDGER_TYPES.includes(account.type)) {
      throw new Error('Chart of accounts contains an invalid account.');
    }
    return { id: account.id, name: account.name.trim(), type: account.type };
  });
  const result = mergeLedgerRecords([], accounts, 'Chart of accounts');
  const names = [...LEDGER_DEFAULT_ACCOUNTS, ...result].map((account) => account.name.toLocaleLowerCase());
  if (new Set(names).size !== names.length) throw new Error('Chart of accounts contains duplicate account names.');
  return result;
}

function normalizeLedgerVendors(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('Vendor directory is invalid.');
  const vendors = value.map((vendor) => {
    if (!vendor || typeof vendor.id !== 'string' || !vendor.id
      || typeof vendor.name !== 'string' || !vendor.name.trim() || vendor.name.length > 120
      || typeof vendor.phone !== 'string' || vendor.phone.length > 40
      || typeof vendor.email !== 'string' || vendor.email.length > 180
      || typeof vendor.address !== 'string' || vendor.address.length > 260
      || typeof vendor.updatedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(vendor.updatedAt)
      || !Number.isFinite(Date.parse(vendor.updatedAt))) {
      throw new Error('Vendor directory contains an invalid vendor.');
    }
    return { id: vendor.id, name: vendor.name.trim(), phone: vendor.phone.trim(), email: vendor.email.trim(), address: vendor.address.trim(), updatedAt: vendor.updatedAt };
  });
  return mergeLedgerVendors([], vendors);
}

function mergeLedgerVendors(first, second) {
  const vendors = new Map();
  for (const vendor of [...first, ...second]) {
    const previous = vendors.get(vendor.id);
    if (previous && vendor.updatedAt === previous.updatedAt && JSON.stringify(vendor) !== JSON.stringify(previous)) {
      throw new Error('Vendor directory contains conflicting records. Preserve both copies and resolve the conflict before syncing.');
    }
    if (!previous || vendor.updatedAt > previous.updatedAt) vendors.set(vendor.id, vendor);
  }
  return [...vendors.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function ledgerPartySnapshot(type, party) {
  return { type, id: party.id, name: party.name.trim() || party.phone.trim() || 'Customer', phone: party.phone, email: party.email, address: party.address };
}

function normalizeLedgerParty(party) {
  if (party === undefined || party === null) return null;
  if (!party || !['customer', 'vendor'].includes(party.type)
    || typeof party.id !== 'string' || !party.id || typeof party.name !== 'string' || !party.name.trim()
    || typeof party.phone !== 'string' || typeof party.email !== 'string' || typeof party.address !== 'string') {
    throw new Error('Journal history contains an invalid customer or vendor.');
  }
  return ledgerPartySnapshot(party.type, party);
}

function normalizeLedgerJournals(value, customAccounts) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('Journal history is invalid.');
  const accounts = new Map([...LEDGER_DEFAULT_ACCOUNTS, ...customAccounts].map((account) => [account.id, account]));
  const journals = value.map((journal) => {
    if (!journal || typeof journal.id !== 'string' || !journal.id
      || !validAccountingDate(journal.date)
      || !CURRENCY_OPTIONS.some(([code]) => code === journal.currency)
      || typeof journal.description !== 'string' || !journal.description.trim() || journal.description.length > 500
      || typeof journal.actor !== 'string' || typeof journal.actorEmail !== 'string' || typeof journal.at !== 'string'
      || !Array.isArray(journal.lines) || journal.lines.length < 2 || journal.lines.length > 100) {
      throw new Error('Journal history contains an invalid entry.');
    }
    let balance = 0;
    let cash = 0;
    let cashDebits = 0;
    let cashCredits = 0;
    for (const line of journal.lines) {
      if (!line || !accounts.has(line.accountId) || !Number.isSafeInteger(line.amountCents)
        || !line.amountCents || Math.abs(line.amountCents) > ACCOUNTING_MAX_CENTS) {
        throw new Error('Journal history contains an invalid line or missing account.');
      }
      normalizeLedgerParty(line.party);
      balance += line.amountCents;
      if (accounts.get(line.accountId).type === 'cash') {
        cash += line.amountCents;
        if (line.amountCents > 0) cashDebits += line.amountCents;
        else cashCredits -= line.amountCents;
      }
    }
    if (!Number.isSafeInteger(balance) || balance !== 0 || !Number.isSafeInteger(cash) || (cashDebits > 0 && cashCredits > 0)
      || (cash !== 0 && !LEDGER_JOURNAL_CASH_FLOWS.includes(journal.cashFlow))
      || (journal.cashFlow !== '' && !LEDGER_JOURNAL_CASH_FLOWS.includes(journal.cashFlow))) {
      throw new Error('Journals must balance; cash movements need a classification and cannot mix cash debits and credits in one entry.');
    }
    const party = normalizeLedgerParty(journal.party);
    return {
      id: journal.id, date: journal.date, currency: journal.currency,
      description: journal.description.trim(), cashFlow: journal.cashFlow,
      lines: journal.lines.map((line) => {
        const lineParty = normalizeLedgerParty(line.party);
        return { accountId: line.accountId, amountCents: line.amountCents, ...(lineParty ? { party: lineParty } : {}) };
      }),
      at: journal.at, actor: journal.actor, actorEmail: journal.actorEmail,
      ...(party ? { party: ledgerPartySnapshot(party.type, party) } : {})
    };
  });
  return mergeLedgerRecords([], journals, 'Journal history');
}

function ledgerInvoiceJournals(invoices, currency) {
  const journals = [];
  for (const invoice of invoices) {
    if (invoice.snapshot.companyDetails.currency !== currency) continue;
    if (!validAccountingDate(invoice.snapshot.issueDate)) throw new Error(`Invoice ${invoice.number} has an invalid issue date. Correct it before running reports.`);
    const totals = packageQuoteTotals(invoice.snapshot, invoice.snapshot.presentationPackageId);
    const total = Math.round(totals.grandTotal * 100);
    const taxable = Math.round(totals.taxableAmount * 100);
    const tax = total - taxable;
    if (![total, taxable, tax].every((amount) => Number.isSafeInteger(amount) && amount >= 0 && amount <= ACCOUNTING_MAX_CENTS)) {
      throw new Error(`Invoice ${invoice.number} has an invalid total for accounting.`);
    }
    if (total) journals.push({
      date: invoice.snapshot.issueDate, currency, description: `Invoice ${invoice.number}`, invoiceId: invoice.id,
      cashFlow: '', lines: [
        { accountId: 'receivable', amountCents: total },
        ...(taxable ? [{ accountId: 'sales', amountCents: -taxable }] : []),
        ...(tax ? [{ accountId: 'tax-payable', amountCents: -tax }] : [])
      ]
    });
    for (const payment of invoice.payments) {
      if (!validAccountingDate(payment.date)) throw new Error(`Invoice ${invoice.number} has a payment without a valid date. Open the invoice and correct the payment date before running reports.`);
      const amount = invoicePaymentCents(invoice, payment);
      journals.push({
        date: payment.date, currency, description: `Payment for ${invoice.number}`, invoiceId: invoice.id, cashFlow: 'operating',
        lines: [{ accountId: 'cash', amountCents: amount }, { accountId: 'receivable', amountCents: -amount }]
      });
    }
  }
  return journals;
}

function ledgerStatements(data, currency, start, end) {
  if (!validAccountingDate(start) || !validAccountingDate(end) || start > end
    || !CURRENCY_OPTIONS.some(([code]) => code === currency)) throw new Error('Choose a valid currency and date range.');
  const accounts = [...LEDGER_DEFAULT_ACCOUNTS, ...data.ledgerAccounts];
  const accountMap = new Map(accounts.map((account) => [account.id, account]));
  const balances = new Map(accounts.map((account) => [account.id, 0]));
  const period = new Map(accounts.map((account) => [account.id, 0]));
  const cashFlow = Object.fromEntries(LEDGER_CASH_FLOWS.map((type) => [type, { receipts: 0, payments: 0 }]));
  const invoiceReceivables = new Map();
  let openingCash = 0;
  const journals = [...data.ledgerJournals.filter((entry) => entry.currency === currency), ...ledgerInvoiceJournals(data.invoices, currency)];
  for (const journal of journals) {
    if (journal.date > end) continue;
    let cash = 0;
    for (const line of journal.lines) {
      const account = accountMap.get(line.accountId);
      if (!account) throw new Error('A journal refers to a missing account.');
      balances.set(line.accountId, balances.get(line.accountId) + line.amountCents);
      if (journal.invoiceId && line.accountId === 'receivable') {
        invoiceReceivables.set(journal.invoiceId, (invoiceReceivables.get(journal.invoiceId) || 0) + line.amountCents);
      }
      if (journal.date >= start) period.set(line.accountId, period.get(line.accountId) + line.amountCents);
      if (account.type === 'cash') cash += line.amountCents;
    }
    if (journal.date < start) openingCash += cash;
    else if (cash) {
      if (journal.cashFlow === 'opening') throw new Error('An opening balance falls inside the report period. Choose a start date after the opening balance date.');
      if (!LEDGER_CASH_FLOWS.includes(journal.cashFlow)) throw new Error('A cash movement is missing its cash-flow classification.');
      if (cash > 0) cashFlow[journal.cashFlow].receipts += cash;
      else cashFlow[journal.cashFlow].payments -= cash;
    }
  }
  for (const balance of invoiceReceivables.values()) {
    if (balance >= 0) continue;
    balances.set('receivable', balances.get('receivable') - balance);
    balances.set('customer-advances', balances.get('customer-advances') + balance);
  }
  const sum = (type, source) => accounts.filter((account) => account.type === type).reduce((total, account) => total + source.get(account.id), 0);
  const assets = sum('asset', balances) + sum('cash', balances);
  const liabilities = -sum('liability', balances);
  const earnings = -sum('income', balances) - sum('expense', balances);
  const equity = -sum('equity', balances) + earnings;
  const income = -sum('income', period);
  const expenses = sum('expense', period);
  const closingCash = openingCash + Object.values(cashFlow).reduce((sum, group) => sum + group.receipts - group.payments, 0);
  const allNumbers = [...balances.values(), ...period.values(), assets, liabilities, equity, income, expenses, openingCash, closingCash, ...Object.values(cashFlow).flatMap((group) => [group.receipts, group.payments])];
  if (!allNumbers.every(Number.isSafeInteger)) throw new Error('Accounting totals exceed the supported precision.');
  return { accounts, balances, period, assets, liabilities, equity, earnings, income, expenses, profit: income - expenses, cashFlow, openingCash, closingCash };
}

function legacyHrDaysInMonth(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || Number(month.slice(0, 4)) < 1900) {
    throw new Error('Legacy HR history contains an invalid month.');
  }
  const [year, part] = month.split('-').map(Number);
  return new Date(year, part, 0).getDate();
}

function normalizeHrEvents(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('HR history is invalid. Preserve the backup before reconnecting.');
  const events = new Map();
  for (const event of value) {
    if (!event || typeof event.id !== 'string' || !event.id
      || !['employee', 'attendance', 'payslip'].includes(event.kind)
      || typeof event.key !== 'string' || !event.key || typeof event.previousId !== 'string'
      || typeof event.at !== 'string' || typeof event.actor !== 'string' || typeof event.actorEmail !== 'string'
      || !event.data || typeof event.data !== 'object' || Array.isArray(event.data)) {
      throw new Error('HR history contains an invalid entry. Preserve the backup before reconnecting.');
    }
    const data = event.data;
    const amount = (number) => Number.isSafeInteger(number) && number >= 0 && number <= 100000000000;
    if (event.kind === 'employee' && (typeof data.name !== 'string' || !data.name.trim() || !/^[0-9]{10}$/.test(data.phone)
      || typeof data.code !== 'string' || !data.code.trim() || typeof data.designation !== 'string' || !amount(data.grossPaise)
      || typeof data.active !== 'boolean' || typeof data.autoDeduct !== 'boolean')) {
      throw new Error('Employee history is invalid. Preserve the backup before reconnecting.');
    }
    if (event.kind === 'attendance' && (typeof data.employeeId !== 'string' || typeof data.date !== 'string'
      || parseDisplayDate(dateInputValue(data.date)) !== data.date || event.key !== `${data.employeeId}|${data.date}`
      || !['present', 'absent', 'half', 'paid-leave', 'holiday'].includes(data.status)
      || typeof data.reason !== 'string')) {
      throw new Error('Attendance history is invalid. Preserve the backup before reconnecting.');
    }
    if (event.kind === 'payslip') {
      const slip = data.snapshot;
      if (!['draft', 'issued'].includes(data.status) || typeof data.reason !== 'string'
        || !slip || typeof slip !== 'object' || typeof slip.employeeId !== 'string'
        || typeof slip.employeeRevisionId !== 'string' || typeof slip.name !== 'string'
        || typeof slip.code !== 'string' || typeof slip.month !== 'string' || typeof slip.companyName !== 'string'
        || !/^\d{4}-(0[1-9]|1[0-2])$/.test(slip.month) || event.key !== `${slip.employeeId}|${slip.month}`
        || typeof slip.autoDeduct !== 'boolean' || !Array.isArray(slip.attendanceIds)
        || slip.attendanceIds.some((id) => typeof id !== 'string')
        || !slip.deductions || typeof slip.deductions !== 'object'
        || !LEGACY_HR_DEDUCTION_FIELDS.every(([key]) => amount(slip.deductions[key]))
        || slip.manualDeductionPaise !== LEGACY_HR_DEDUCTION_FIELDS.reduce((sum, [key]) => sum + slip.deductions[key], 0)
        || ![slip.grossPaise, slip.additionPaise, slip.manualDeductionPaise, slip.attendanceDeductionPaise, slip.netPaise].every(amount)
        || !Number.isInteger(slip.unpaidHalfDays) || slip.unpaidHalfDays < 0
        || !Number.isInteger(slip.reviewedDays) || !Number.isInteger(slip.totalDays)
        || slip.reviewedDays < 0 || slip.reviewedDays > slip.totalDays || slip.totalDays !== legacyHrDaysInMonth(slip.month)
        || slip.unpaidHalfDays > slip.reviewedDays * 2
        || slip.netPaise !== slip.grossPaise + slip.additionPaise - slip.manualDeductionPaise - slip.attendanceDeductionPaise) {
        throw new Error('Payslip history is invalid. Preserve the backup before reconnecting.');
      }
    }
    const previous = events.get(event.id);
    if (previous && JSON.stringify(previous) !== JSON.stringify(event)) throw new Error('HR history contains conflicting entries.');
    events.set(event.id, event);
  }
  const employeeKeys = new Set([...events.values()].filter((entry) => entry.kind === 'employee').map((entry) => entry.key));
  for (const event of events.values()) {
    const visited = new Set([event.id]);
    let parentId = event.previousId;
    while (parentId) {
      const parent = events.get(parentId);
      if (!parent || parent.kind !== event.kind || parent.key !== event.key || visited.has(parentId)) {
        throw new Error('HR history has a missing or invalid revision. Preserve the backup before reconnecting.');
      }
      visited.add(parentId);
      parentId = parent.previousId;
    }
    if (event.kind === 'attendance' && !employeeKeys.has(event.data.employeeId)) {
      throw new Error('Attendance refers to a missing employee. Preserve the backup before reconnecting.');
    }
    if (event.kind === 'payslip') {
      const slip = event.data.snapshot;
      const employee = events.get(slip.employeeRevisionId);
      const entries = slip.attendanceIds.map((id) => events.get(id));
      const unpaid = entries.reduce((sum, entry) => sum + (entry?.data.status === 'absent' ? 2 : entry?.data.status === 'half' ? 1 : 0), 0);
      if (!employee || employee.kind !== 'employee' || employee.key !== slip.employeeId
        || employee.data.name !== slip.name || employee.data.code !== slip.code
        || employee.data.grossPaise !== slip.grossPaise || employee.data.autoDeduct !== slip.autoDeduct
        || new Set(slip.attendanceIds).size !== slip.attendanceIds.length || entries.length !== slip.reviewedDays
        || entries.some((entry) => !entry || entry.kind !== 'attendance' || entry.data.employeeId !== slip.employeeId || !entry.data.date.startsWith(`${slip.month}-`))
        || new Set(entries.map((entry) => entry?.key)).size !== entries.length || unpaid !== slip.unpaidHalfDays
        || slip.attendanceDeductionPaise !== (slip.autoDeduct ? Math.round(slip.grossPaise * unpaid / (2 * slip.totalDays)) : 0)) {
        throw new Error('Payslip does not match its saved employee and attendance history. Preserve the backup before reconnecting.');
      }
    }
  }
  return [...events.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function mergeHrEvents(local, remote) {
  return normalizeHrEvents([...(local || []), ...(remote || [])]);
}

function mergeSharedImage(settings, local, remote, imageField, updatedField, label) {
  const localTime = String(local[updatedField] || '');
  const remoteTime = String(remote[updatedField] || '');
  if (localTime === remoteTime && (local[imageField] || '') !== (remote[imageField] || '')) {
    throw new Error(`The shared ${label} has conflicting changes. Preserve both copies and resolve the conflict before syncing.`);
  }
  const chosen = localTime > remoteTime ? local : remote;
  settings[imageField] = chosen[imageField] || '';
  settings[updatedField] = chosen[updatedField] || '';
}

function withoutSharedImages(settings) {
  const result = { ...settings,
    quotationTemplate: defaultDocumentTemplate(), invoiceTemplate: defaultDocumentTemplate(),
    watermarks: normalizeWatermarks() };
  for (const signature of SIGNATURE_IMAGES) {
    result[signature.imageField] = '';
    result[signature.updatedField] = '';
  }
  for (const code of QUOTATION_QR_CODES) {
    result[code.imageField] = '';
    result[code.updatedField] = '';
  }
  result.termsImage = '';
  result.termsImageUpdatedAt = '';
  result.invoiceTeam = emptyInvoiceTeam();
  result.invoiceProcess = emptyInvoiceProcess();
  return result;
}

function workspaceHasHistory(data) {
  return data.ledgerEnabled === true || data.bookkeeping != null || (data.inventory?.items?.length > 0) || [
    'quotes', 'invoices', 'customers', 'leads', 'projects', 'accountingEntries',
    'ledgerAccounts', 'ledgerJournals', 'ledgerVendors', 'hrEvents', 'activityLog',
    'deletedQuoteIds', 'approvedQuoteDeletions', 'deletedInvoiceIds', 'deletedCustomerIds', 'deletedLeadIds', 'deletedProjectIds',
    'deletedAccountingEntryIds', 'deletedActivityIds'
  ].some((key) => Array.isArray(data[key]) && data[key].length);
}

function sameJsonData(first, second) {
  if (first === second) return true;
  if (first === null || second === null || typeof first !== 'object' || typeof second !== 'object'
    || Array.isArray(first) !== Array.isArray(second)) return false;
  if (Array.isArray(first)) return first.length === second.length && first.every((value,index) => sameJsonData(value,second[index]));
  const keys = Object.keys(first);
  return keys.length === Object.keys(second).length
    && keys.every((key) => Object.hasOwn(second,key) && sameJsonData(first[key],second[key]));
}

function mergeDriveData(local, remote) {
  const localResetId = local.workspaceResetId || '';
  const remoteResetId = remote.workspaceResetId || '';
  if (localResetId !== remoteResetId
    && (!remoteResetId || workspaceHasHistory(local))) {
    throw new Error('This workspace was reset or changed on another installation. Local history was not merged. Back up the local data, then connect to the intended workspace from a clean app profile before making changes.');
  }
  const localBookReset = local.bookkeepingResetId || '';
  const remoteBookReset = remote.bookkeepingResetId || '';
  if (localBookReset !== remoteBookReset && (localBookReset || local.bookkeeping)) {
    throw new Error('Bookkeeping was reset in another workspace session. Preserve unsaved changes and reconnect before continuing.');
  }
  const ledgerAccounts = normalizeLedgerAccounts(mergeLedgerRecords(local.ledgerAccounts || [], remote.ledgerAccounts || [], 'Chart of accounts'));
  const ledgerVendors = normalizeLedgerVendors(mergeLedgerVendors(local.ledgerVendors || [], remote.ledgerVendors || []));
  const ledgerJournals = normalizeLedgerJournals(
    mergeLedgerRecords(local.ledgerJournals || [], remote.ledgerJournals || [], 'Journal history'),
    ledgerAccounts
  );
  const localIsNewer = String(local.settings.updatedAt || '') > String(remote.settings.updatedAt || '');
  const settings = localIsNewer
    ? { ...remote.settings, ...local.settings }
    : { ...local.settings, ...remote.settings };
  settings.deletedLeadPipelineStageIds = normalizeDeletedLeadPipelineStages([
    ...(local.settings.deletedLeadPipelineStageIds || []),
    ...(remote.settings.deletedLeadPipelineStageIds || [])
  ]);
  settings.leadPipelineStages = mergeLeadPipelineStages(
    local.settings.leadPipelineStages, remote.settings.leadPipelineStages, settings.deletedLeadPipelineStageIds
  );
  settings.expenseCategories = mergeExpenseCategories(local.settings.expenseCategories, remote.settings.expenseCategories);
  settings.expenseSubheads = mergeExpenseSubheads(local.settings.expenseSubheads, remote.settings.expenseSubheads);
  settings.invoiceTeam = mergeInvoiceTeam(local.settings.invoiceTeam, remote.settings.invoiceTeam);
  settings.invoiceProcess = mergeInvoiceProcess(local.settings.invoiceProcess, remote.settings.invoiceProcess);
  for (const signature of SIGNATURE_IMAGES) {
    mergeSharedImage(settings, local.settings, remote.settings, signature.imageField, signature.updatedField, `signature ${signature.id}`);
  }
  for (const code of QUOTATION_QR_CODES) {
    mergeSharedImage(settings, local.settings, remote.settings, code.imageField, code.updatedField, `${code.label} QR code`);
  }
  mergeSharedImage(settings, local.settings, remote.settings, 'termsImage', 'termsImageUpdatedAt', 'terms image');
  for (const field of ['quotationTemplate', 'invoiceTemplate']) {
    settings[field] = mergeDocumentTemplate(local.settings[field], remote.settings[field]);
  }
  const localWatermarks = normalizeWatermarks(local.settings.watermarks);
  const remoteWatermarks = normalizeWatermarks(remote.settings.watermarks);
  settings.watermarks = Object.fromEntries(WATERMARK_DOCUMENTS.map(([key, label]) => {
    const first = localWatermarks[key];
    const second = remoteWatermarks[key];
    if (first.updatedAt === second.updatedAt && JSON.stringify(first) !== JSON.stringify(second)) {
      throw new Error(`The ${label.toLowerCase()} watermark has conflicting changes. Preserve both copies and resolve the conflict before syncing.`);
    }
    return [key, first.updatedAt > second.updatedAt ? first : second];
  }));
  const itemsById = new Map();
  for (const item of [...remote.settings.items, ...local.settings.items]) {
    if ((local.deletedCatalogItemIds || []).includes(item.id)
      || (remote.deletedCatalogItemIds || []).includes(item.id)) continue;
    const previous = itemsById.get(item.id);
    if (!previous || String(item.updatedAt || '') > String(previous.updatedAt || '')) {
      itemsById.set(item.id, item);
    }
  }
  settings.items = [...itemsById.values()].map((item) => ({
    ...item,
    rates: Object.fromEntries(settings.packages.map((entry) => [
      entry.id,
      Math.max(0, Number(item.rates?.[entry.id]) || 0)
    ]))
  }));

  const deletedQuoteIds = [...new Set([
    ...(remote.deletedQuoteIds || []),
    ...(local.deletedQuoteIds || [])
  ])];
  const quotesById = new Map();
  const approvedQuoteDeletions = new Map();
  for (const deletion of [...(remote.approvedQuoteDeletions || []), ...(local.approvedQuoteDeletions || [])]) {
    const previous = approvedQuoteDeletions.get(deletion.id);
    if (previous && !sameJsonData(previous,deletion)) throw new Error('Approved quotation deletion history has conflicting changes.');
    approvedQuoteDeletions.set(deletion.id,deletion);
  }
  for (const quote of [...remote.quotes, ...local.quotes]) {
    if (deletedQuoteIds.includes(quote.id)) {
      if (quote.approvals?.length) {
        const deletion = approvedQuoteDeletions.get(quote.id);
        if (!deletion || !sameJsonData(deletion.approvals,quote.approvals)) {
          throw new Error(`Quotation ${quote.number} was approved and deleted in different copies. Preserve both copies and resolve the conflict before syncing.`);
        }
        if ([...remote.invoices,...local.invoices].some((invoice) => invoice.quoteId === quote.id)) {
          throw new Error(`Approved quotation ${quote.number} links to an invoice and cannot be deleted.`);
        }
      }
      continue;
    }
    const previous = quotesById.get(quote.id);
    if (!previous) {
      quotesById.set(quote.id, quote);
      continue;
    }
    const groups = [previous.quoteGroupId, quote.quoteGroupId].filter((id) => id && id !== quote.id);
    if (new Set(groups).size > 1) throw new Error(`Quotation ${quote.number} has conflicting quotation groups.`);
    const approvals = new Map((previous.approvals || []).map((approval) => [approval.id, approval]));
    for (const approval of quote.approvals || []) {
      const saved = approvals.get(approval.id);
      if (saved && !sameJsonData(saved,approval)) {
        throw new Error(`Quotation ${quote.number} has conflicting approval history.`);
      }
      approvals.set(approval.id, approval);
    }
    for (const approval of approvals.values()) {
      for (const candidate of [previous, quote]) {
        if (!(candidate.approvals || []).some((event) => event.id === approval.id)
          && String(candidate.updatedAt || '') > String(approval.baseUpdatedAt || '')
          && !sameApprovedQuoteContent(candidate, approval.snapshot)) {
          throw new Error(`Quotation ${quote.number} was changed after approval. Preserve both copies and review before syncing.`);
        }
      }
    }
    const winner = String(quote.updatedAt || '') > String(previous.updatedAt || '') ? quote : previous;
    quotesById.set(quote.id, { ...winner, quoteGroupId: groups[0] || quote.id, approvals: [...approvals.values()] });
  }
  const quotes = [...quotesById.values()].sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
  const deletedLeadIds = [...new Set([
    ...(remote.deletedLeadIds || []),
    ...(local.deletedLeadIds || [])
  ])];
  const leadsById = new Map();
  for (const lead of [...(remote.leads || []), ...(local.leads || [])]) {
    if (deletedLeadIds.includes(lead.id)) continue;
    const previous = leadsById.get(lead.id);
    if (!previous || String(lead.updatedAt || '') > String(previous.updatedAt || '')) {
      leadsById.set(lead.id, lead);
    }
  }
  const deletedStages = new Set(settings.deletedLeadPipelineStageIds);
  // Remap after merging so a stage deletion does not overwrite newer lead details.
  const leads = [...leadsById.values()]
    .map((lead) => deletedStages.has(lead.status) ? { ...lead, status: 'new' } : lead)
    .sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
  const deletedProjectIds = [...new Set([
    ...(remote.deletedProjectIds || []),
    ...(local.deletedProjectIds || [])
  ])];
  const projectsById = new Map();
  for (const project of [...(remote.projects || []), ...(local.projects || [])]) {
    if (deletedProjectIds.includes(project.id)) continue;
    const previous = projectsById.get(project.id);
    const winner = !previous || String(project.updatedAt || '') > String(previous.updatedAt || '') ? project : previous;
    projectsById.set(project.id, { ...winner,
      progress: mergeProjectProgress(previous?.progress, project.progress, winner.progress) });
  }
  const projects = [...projectsById.values()].sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
  const deletedCustomerIds = [...new Set([
    ...(remote.deletedCustomerIds || []),
    ...(local.deletedCustomerIds || [])
  ])];
  const deletedCustomers = new Set(deletedCustomerIds);
  const deletedInvoiceIds = [...new Set([
    ...(remote.deletedInvoiceIds || []),
    ...(local.deletedInvoiceIds || [])
  ])];
  if ((local.ledgerEnabled || remote.ledgerEnabled)
    && [...(local.invoices || []), ...(remote.invoices || [])].some((invoice) => deletedInvoiceIds.includes(invoice.id))) {
    throw new Error('An invoice was deleted while the financial ledger was active. Preserve both copies and resolve the conflict before syncing.');
  }
  if (projects.some((project) => deletedInvoiceIds.includes(project.sourceInvoiceId))) {
    throw new Error('A project links to a deleted invoice. Preserve both copies and resolve the conflict before syncing.');
  }
  const customersById = new Map();
  for (const customer of [...(remote.customers || []), ...(local.customers || [])]) {
    if (!customer || typeof customer.id !== 'string' || deletedCustomers.has(customer.id)) continue;
    const previous = customersById.get(customer.id);
    if (!previous || String(customer.updatedAt || '') > String(previous.updatedAt || '')) customersById.set(customer.id, customer);
  }
  const customers = [...customersById.values()];
  const invoicesByQuoteId = new Map();
  for (const invoice of [...(remote.invoices || []), ...(local.invoices || [])]) {
    if (!invoice || typeof invoice.id !== 'string') continue;
    if (deletedInvoiceIds.includes(invoice.id)) continue;
    const key = String(invoice.quoteId || invoice.id);
    const previous = invoicesByQuoteId.get(key);
    if (!previous) {
      invoicesByQuoteId.set(key, invoice);
      continue;
    }
    const winner = String(invoice.updatedAt || '') > String(previous.updatedAt || '') ? invoice : previous;
    if (previous.id !== invoice.id) {
      invoicesByQuoteId.set(key, winner);
      continue;
    }
    const versions = new Map(previous.versions.map((version) => [version.id, version]));
    for (const version of invoice.versions) {
      const saved = versions.get(version.id);
      if (saved && !sameJsonData(saved,version)) {
        throw new Error(`Invoice ${invoice.number} has conflicting version history. ${storageCopy('Reconnect after resolving the Drive data conflict.', 'Reconnect after resolving the cloud workspace data conflict.', 'Resolve the demo data conflict before reloading.')}`);
      }
      versions.set(version.id, version);
    }
    const deletedPayments = new Map();
    for (const payment of [...(previous.deletedPayments || []), ...(invoice.deletedPayments || [])]) {
      const saved = deletedPayments.get(payment.id);
      if (saved && !sameJsonData(saved,payment)) {
        throw new Error(`Invoice ${invoice.number} has conflicting deleted payment history. Preserve both copies and resolve the conflict.`);
      }
      deletedPayments.set(payment.id, payment);
    }
    for (const payment of [...previous.payments, ...invoice.payments]) {
      const deleted = deletedPayments.get(payment.id);
      if (deleted && !sameJsonData(deleted,payment)) {
        throw new Error(`A deleted payment on invoice ${invoice.number} was changed elsewhere. Preserve both copies and resolve the conflict.`);
      }
    }
    invoicesByQuoteId.set(key, {
      ...winner,
      versions: [...versions.values()],
      editDraft: mergeInvoiceDraft(previous.editDraft, invoice.editDraft, invoice.number),
      deletedPayments: [...deletedPayments.values()],
      payments: winner.payments.filter((payment) => !deletedPayments.has(payment.id))
    });
  }
  const invoices = [...invoicesByQuoteId.values()]
    .sort((first, second) => String(second.updatedAt || '').localeCompare(String(first.updatedAt || '')));
  const deletedAccountingEntryIds = [...new Set([
    ...(remote.deletedAccountingEntryIds || []),
    ...(local.deletedAccountingEntryIds || [])
  ])];
  const accountingEntries = mergeAccountingEntries(
    local.accountingEntries,
    remote.accountingEntries,
    deletedAccountingEntryIds
  );
  const deletedActivityIds = [...new Set([
    ...(remote.deletedActivityIds || []),
    ...(local.deletedActivityIds || [])
  ])];
  const activityById = new Map();
  for (const entry of [...(remote.activityLog || []), ...(local.activityLog || [])]) {
    if (!entry || typeof entry.id !== 'string' || deletedActivityIds.includes(entry.id)) continue;
    const previous = activityById.get(entry.id);
    if (!previous || String(entry.at || '') > String(previous.at || '')) {
      activityById.set(entry.id, entry);
    }
  }
  const activityLog = [...activityById.values()]
    .sort((first, second) => String(second.at || '').localeCompare(String(first.at || '')))
    .slice(0, 500);
  return {
    ...local,
    workspaceResetId: remoteResetId,
    bookkeepingResetId: remoteBookReset,
    sampleData: local.sampleData || remote.sampleData,
    currentQuoteId: quotes.some((quote) => quote.id === local.currentQuoteId) ? local.currentQuoteId : '',
    nextSequence: Math.max(local.nextSequence, remote.nextSequence),
    nextInvoiceSequence: Math.max(local.nextInvoiceSequence || 1, remote.nextInvoiceSequence || 1),
    currentInvoiceId: invoices.some((invoice) => invoice.id === local.currentInvoiceId) ? local.currentInvoiceId : '',
    deletedQuoteIds,
    approvedQuoteDeletions: [...approvedQuoteDeletions.values()],
    deletedInvoiceIds,
    deletedCustomerIds,
    deletedLeadIds,
    leads,
    deletedProjectIds,
    projects,
    customers,
    invoices,
    ledgerEnabled: local.ledgerEnabled === true || remote.ledgerEnabled === true,
    ledgerAccounts,
    ledgerJournals,
    ledgerVendors,
    accountingEntries,
    bookkeeping: mergeBookkeeping(local.bookkeeping, remote.bookkeeping),
    inventory: mergeInventory(local.inventory, remote.inventory),
    deletedAccountingEntryIds,
    hrEvents: mergeHrEvents(local.hrEvents, remote.hrEvents),
    deletedActivityIds,
    activityLog,
    deletedCatalogItemIds: [...new Set([
      ...(remote.deletedCatalogItemIds || []),
      ...(local.deletedCatalogItemIds || [])
    ])],
    quotes,
    settings
  };
}

function makeDefaultState() {
  const packages = PACKAGE_PRESETS.map((entry) => {
    const preset = window.quoteStudioWebEnabled ? { ...entry, description: '', finishOptions: [] } : entry;
    return { ...preset, finishOptions: packageFinishOptions(preset) };
  });
  return {
    version: 1,
    workspaceResetId: '',
    bookkeepingResetId: '',
    sampleData: false,
    currentView: 'dashboard',
    nextSequence: window.quoteStudioWebEnabled ? 1 : 23,
    nextInvoiceSequence: 1,
    currentQuoteId: '',
    currentInvoiceId: '',
    quotes: [],
    invoices: [],
    accountingEntries: [],
    bookkeeping: null,
    inventory: { items: [], movements: [] },
    deletedAccountingEntryIds: [],
    ledgerEnabled: false,
    ledgerAccounts: [],
    ledgerJournals: [],
    ledgerVendors: [],
    hrEvents: [],
    leads: [],
    projects: [],
    customers: [],
    deletedQuoteIds: [],
    approvedQuoteDeletions: [],
    deletedInvoiceIds: [],
    deletedCustomerIds: [],
    deletedLeadIds: [],
    deletedProjectIds: [],
    deletedActivityIds: [],
    deletedCatalogItemIds: [],
    activityLog: [],
    settings: {
      companyName: 'LA CASA INTERIORS',
      companyEmail: window.quoteStudioWebEnabled ? '' : 'info@lacasa-decores.com',
      companyPhone: '',
      companyAddress: window.quoteStudioWebEnabled ? '' : 'Bengaluru, Karnataka 560091',
      currency: 'INR',
      defaultValidity: 30,
      defaultTax: 0,
      googleDriveClientId: '',
      authorizedSignatureImage: '',
      authorizedSignatureUpdatedAt: '',
      authorizedSignatureImage2: '',
      authorizedSignatureUpdatedAt2: '',
      instagramQrImage: '',
      instagramQrUpdatedAt: '',
      googleMapsQrImage: '',
      googleMapsQrUpdatedAt: '',
      termsImage: '',
      termsImageUpdatedAt: '',
      invoiceTeam: emptyInvoiceTeam(),
      invoiceProcess: emptyInvoiceProcess(),
      quotationTemplate: defaultDocumentTemplate(),
      invoiceTemplate: defaultDocumentTemplate(),
      watermarks: normalizeWatermarks(),
      updatedAt: '',
      terms: DEFAULT_TERMS.join('\n'),
      termsHtml: null,
      salesExecutives: [],
      leadPipelineStages: [],
      projectMilestones: defaultProjectMilestones(),
      expenseCategories: defaultExpenseCategories(),
      expenseSubheads: [],
      deletedLeadPipelineStageIds: [],
      roleAssignments: [],
      packages,
      items: (window.quoteStudioWebEnabled ? [] : STARTER_ITEMS).map(([name, unit, silverRate], index) => ({
        id: `catalog-starter-${index + 1}`,
        name,
        description: '',
        unit,
        rates: { silver: silverRate, gold: 0, platinum: 0 },
        updatedAt: ''
      }))
    }
  };
}

function emptyInvoiceTeam() {
  return { revision: '', ancestors: [], employees: [], roles: [] };
}

function validDocumentImage(image) {
  return typeof image === 'string' && (!image || (/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)
    && image.length <= Math.ceil(SIGNATURE_IMAGE_LIMIT / 3) * 4 + 30));
}

function normalizeInvoiceTeam(value) {
  if (value === undefined || value === null) return emptyInvoiceTeam();
  if (!value || typeof value !== 'object' || typeof value.revision !== 'string'
    || !Array.isArray(value.ancestors) || value.ancestors.some((id) => typeof id !== 'string' || !id || id === value.revision)
    || new Set(value.ancestors).size !== value.ancestors.length
    || !Array.isArray(value.employees) || !Array.isArray(value.roles)
    || (!value.revision && (value.ancestors.length || value.employees.length || value.roles.length))) {
    throw new Error('The invoice employee and role settings are invalid.');
  }
  const employees = value.employees.map((entry) => {
    if (!entry || typeof entry.id !== 'string' || !entry.id || typeof entry.name !== 'string'
      || !entry.name.trim() || entry.name.length > 120 || typeof entry.phone !== 'string' || !/^\d{10}$/.test(entry.phone)) {
      throw new Error('Every invoice employee needs a name and a 10-digit phone number.');
    }
    if ((entry.roleId !== undefined && typeof entry.roleId !== 'string')
      || (entry.photo !== undefined && !validDocumentImage(entry.photo))) {
      throw new Error('An invoice employee role or photo is invalid.');
    }
    return { id: entry.id, name: entry.name.trim(), phone: entry.phone,
      ...(entry.roleId ? { roleId: entry.roleId } : {}), ...(entry.photo ? { photo: entry.photo } : {}) };
  });
  const roles = value.roles.map((entry) => {
    if (!entry || typeof entry.id !== 'string' || !entry.id || typeof entry.name !== 'string'
      || !entry.name.trim() || entry.name.length > 120) throw new Error('Every invoice escalation role needs a name.');
    return { id: entry.id, name: entry.name.trim() };
  });
  if (new Set(employees.map((entry) => entry.id)).size !== employees.length
    || new Set(roles.map((entry) => entry.id)).size !== roles.length) {
    throw new Error('Invoice employees and roles must have unique identifiers.');
  }
  const assignedRoles = employees.filter((entry) => entry.roleId).map((entry) => entry.roleId);
  if (assignedRoles.some((id) => !roles.some((role) => role.id === id))
    || new Set(assignedRoles).size !== assignedRoles.length) {
    throw new Error('Assign at most one default employee to each existing role.');
  }
  return { revision: value.revision, ancestors: [...value.ancestors], employees, roles };
}

function mergeVersionedInvoiceSetting(local, remote, label) {
  if (local.revision === remote.revision) {
    if (!sameJsonData(local, remote)) throw new Error(`${label} have conflicting changes. Preserve both copies and reconnect.`);
    return local;
  }
  if (!local.revision || remote.ancestors.includes(local.revision)) return remote;
  if (!remote.revision || local.ancestors.includes(remote.revision)) return local;
  throw new Error(`${label} changed concurrently. Preserve both copies and resolve the conflict before syncing.`);
}

function mergeInvoiceTeam(first, second) {
  return mergeVersionedInvoiceSetting(normalizeInvoiceTeam(first), normalizeInvoiceTeam(second), 'Invoice employee settings');
}

function emptyInvoiceProcess() {
  return { revision: '', ancestors: [], title: 'Project Crew Process', milestones: [] };
}

function defaultInvoiceProcessContent() {
  return { title: 'Project Crew Process', milestones: [
    { id: 'default-process-p1', code: 'P1', description: '3D design sign-off by La Casa and the client.', basisPoints: 1000 },
    { id: 'default-process-p2', code: 'P2', description: 'False ceiling work and material procurement.', basisPoints: 5000 },
    { id: 'default-process-p3', code: 'P3', description: 'Installation of carcasses and doors; handles to be fitted later.', basisPoints: 3000 },
    { id: 'default-process-p4', code: 'P4', description: 'Wallpaper, cushions and mirrors installation, followed by site cleaning.', basisPoints: 1000 }
  ] };
}

function normalizeInvoiceProcessContent(value) {
  if (!value || typeof value !== 'object' || typeof value.title !== 'string' || !value.title.trim()
    || value.title.length > 120 || !Array.isArray(value.milestones)) {
    throw new Error('The invoice process title or milestones are invalid.');
  }
  const milestones = value.milestones.map((entry) => {
    if (!entry || typeof entry.id !== 'string' || !entry.id || typeof entry.code !== 'string'
      || !/^P[0-9]+$/i.test(entry.code) || entry.code.length > 20
      || typeof entry.description !== 'string' || !entry.description.trim() || entry.description.length > 500
      || !Number.isInteger(entry.basisPoints) || entry.basisPoints < 0 || entry.basisPoints > 10000) {
      throw new Error('Each process needs a P milestone, description and percentage from 0 to 100 with at most two decimals.');
    }
    return { id: entry.id, code: entry.code.toUpperCase(), description: entry.description.trim(), basisPoints: entry.basisPoints };
  });
  if (new Set(milestones.map((entry) => entry.id)).size !== milestones.length
    || new Set(milestones.map((entry) => entry.code)).size !== milestones.length) {
    throw new Error('Invoice process milestones must have unique codes and identifiers.');
  }
  if (milestones.length && milestones.reduce((sum, entry) => sum + entry.basisPoints, 0) !== 10000) {
    throw new Error('Invoice process payment percentages must add up to 100%.');
  }
  return { title: value.title.trim(), milestones };
}

function normalizeInvoiceProcess(value) {
  if (value === undefined || value === null) return emptyInvoiceProcess();
  if (!value || typeof value !== 'object' || typeof value.revision !== 'string'
    || !Array.isArray(value.ancestors) || value.ancestors.some((id) => typeof id !== 'string' || !id || id === value.revision)
    || new Set(value.ancestors).size !== value.ancestors.length) {
    throw new Error('The invoice process settings are invalid.');
  }
  const content = normalizeInvoiceProcessContent(value);
  if (!value.revision && (value.ancestors.length || content.milestones.length || content.title !== 'Project Crew Process')) {
    throw new Error('The invoice process settings have no revision.');
  }
  return { revision: value.revision, ancestors: [...value.ancestors], ...content };
}

function invoiceProcessForUse(value) {
  const process = normalizeInvoiceProcess(value);
  return process.revision ? process : { ...process, ...defaultInvoiceProcessContent() };
}

function mergeInvoiceProcess(first, second) {
  return mergeVersionedInvoiceSetting(normalizeInvoiceProcess(first), normalizeInvoiceProcess(second), 'Invoice process settings');
}

function normalizeInvoiceEscalation(value, invoiceNumber) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`Invoice ${invoiceNumber} has an invalid escalation matrix.`);
  const entries = value.map((entry) => {
    if (!entry || typeof entry.roleId !== 'string' || !entry.roleId || typeof entry.role !== 'string' || !entry.role.trim()
      || typeof entry.employeeId !== 'string' || !entry.employeeId || typeof entry.name !== 'string' || !entry.name.trim()
      || typeof entry.phone !== 'string' || !/^\d{10}$/.test(entry.phone)) {
      throw new Error(`Invoice ${invoiceNumber} has an invalid escalation assignment.`);
    }
    // Photos are shown from the current employee settings; copying them into every invoice made cloud saves time out.
    return { roleId: entry.roleId, role: entry.role, employeeId: entry.employeeId, name: entry.name, phone: entry.phone };
  });
  if (new Set(entries.map((entry) => entry.roleId)).size !== entries.length) {
    throw new Error(`Invoice ${invoiceNumber} has duplicate escalation roles.`);
  }
  return entries;
}

function normalizeInvoiceSnapshot(snapshot, invoiceNumber, packages, defaultTerms, defaultSettings = {}) {
  const raw = snapshot && typeof snapshot === 'object' ? snapshot : {};
  if (raw.signatureImage !== undefined && raw.signatureImage !== '1' && raw.signatureImage !== '2') {
    throw new Error(`Invoice ${invoiceNumber} has an invalid signature selection.`);
  }
  const savedPackages = Array.isArray(raw.packageDefinitions)
    ? raw.packageDefinitions
        .filter((entry) => entry && typeof entry.id === 'string' && typeof entry.name === 'string')
        .map((entry) => ({
          id: entry.id,
          name: entry.name,
          description: String(entry.description || ''),
          finishOptions: packageFinishOptions(entry)
        }))
    : [];
  const snapshotPackages = savedPackages.length ? savedPackages : packages;
  const packageId = snapshotPackages.some((entry) => entry.id === raw.packageId)
    ? raw.packageId
    : snapshotPackages[0]?.id || '';
  const presentationPackageId = snapshotPackages.some((entry) => entry.id === raw.presentationPackageId)
    ? raw.presentationPackageId
    : packageId;
  const packageFinishes = Object.fromEntries(snapshotPackages.map((entry) => {
    const options = packageFinishOptions(entry);
    const selected = String(raw.packageFinishes?.[entry.id] || '');
    return [entry.id, options.some((option) => option.id === selected) ? selected : options[0]?.id || ''];
  }));
  const items = (Array.isArray(raw.items) ? raw.items : [])
    .filter((item) => item && (item.type === 'header' || item.type === 'item'))
    .map((item) => item.type === 'header'
      ? { id: String(item.id || makeId('heading')), type: 'header', headingLevel: item.headingLevel === 'room' ? 'room' : 'floor', title: String(item.title || '') }
      : {
          id: String(item.id || makeId('line')),
          type: 'item',
          catalogId: String(item.catalogId || ''),
          name: String(item.name || ''),
          description: String(item.description || ''),
          quantity: Math.max(0, Number(item.quantity) || 0),
          pricingBasis: item.pricingBasis === 'piece' ? 'piece' : 'sft',
          sft: Math.max(0, Number(item.sft ?? 1) || 0),
          rate: Math.max(0, Number(item.rate) || 0),
          rates: Object.fromEntries(snapshotPackages.map((entry) => [
            entry.id,
            Math.max(0, Number(item.rates?.[entry.id] ?? (entry.id === packageId ? item.rate : 0)) || 0)
          ]))
        });
  const rawCompany = raw.companyDetails && typeof raw.companyDetails === 'object' ? raw.companyDetails : {};
  const currency = CURRENCY_OPTIONS.some(([code]) => code === rawCompany.currency)
    ? rawCompany.currency
    : defaultSettings.currency || 'INR';
  const escalation = normalizeInvoiceEscalation(raw.escalation, invoiceNumber);
  const process = raw.invoiceProcess === undefined ? null : normalizeInvoiceProcessContent(raw.invoiceProcess);
  return {
    id: String(raw.id || ''),
    number: invoiceNumber,
    issueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(raw.issueDate || '')) ? raw.issueDate : localDateString(),
    validityDays: Math.max(1, Number(raw.validityDays) || 30),
    customerId: String(raw.customerId || ''),
    clientName: String(raw.clientName || ''),
    clientPhone: String(raw.clientPhone || ''),
    clientEmail: String(raw.clientEmail || ''),
    clientAddress: String(raw.clientAddress || ''),
    projectName: String(raw.projectName || ''),
    ...(raw.signatureImage === '2' ? { signatureImage: '2' } : {}),
    ...(escalation.length ? { escalation } : {}),
    ...(process?.milestones.length ? { invoiceProcess: process } : {}),
    packageId,
    presentationPackageId,
    packageFinishes,
    discountType: raw.discountType === 'amount' ? 'amount' : 'percent',
    discountPercent: Math.min(100, Math.max(0, Number(raw.discountPercent) || 0)),
    discountAmount: Math.min(ACCOUNTING_MAX_CENTS / 100, Math.max(0, Number(raw.discountAmount) || 0)),
    taxRate: Math.min(100, Math.max(0, Number(raw.taxRate) || 0)),
    terms: String(raw.terms ?? defaultTerms),
    packageDefinitions: snapshotPackages,
    companyDetails: {
      companyName: String(rawCompany.companyName ?? defaultSettings.companyName ?? ''),
      companyEmail: String(rawCompany.companyEmail ?? defaultSettings.companyEmail ?? ''),
      companyPhone: String(rawCompany.companyPhone ?? defaultSettings.companyPhone ?? ''),
      companyAddress: String(rawCompany.companyAddress ?? defaultSettings.companyAddress ?? ''),
      currency
    },
    status: 'saved',
    items
  };
}

function normalizeInvoiceEditDraft(value, number) {
  if (value === undefined || value === null) return null;
  if (!value || typeof value !== 'object' || typeof value.id !== 'string' || !value.id
    || !Array.isArray(value.ancestors) || value.ancestors.some((id) => typeof id !== 'string' || !id)
    || new Set(value.ancestors).size !== value.ancestors.length || value.ancestors.includes(value.id)
    || typeof value.baseVersionId !== 'string' || typeof value.deleted !== 'boolean'
    || (!value.deleted && (!value.snapshot || typeof value.snapshot !== 'object'
      || !Array.isArray(value.snapshot.items) || !Array.isArray(value.snapshot.packageDefinitions)))) {
    throw new Error(`Invoice ${number} has an invalid edit draft.`);
  }
  return {
    id: value.id,
    ancestors: [...value.ancestors],
    baseVersionId: value.baseVersionId,
    deleted: value.deleted,
    snapshot: value.deleted ? null : value.snapshot
  };
}

function normalizeQuoteApprovals(value, number, quoteId) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error(`Quotation ${number} has invalid approval history.`);
  const ids = new Set();
  return value.map((approval) => {
    if (!approval || typeof approval.id !== 'string' || !approval.id || ids.has(approval.id)
      || typeof approval.baseUpdatedAt !== 'string' || typeof approval.approvedAt !== 'string'
      || !Array.isArray(approval.ancestors) || approval.ancestors.some((id) => typeof id !== 'string' || !id || id === approval.id)
      || new Set(approval.ancestors).size !== approval.ancestors.length
      || !Array.isArray(approval.supersededQuoteIds) || approval.supersededQuoteIds.some((id) => typeof id !== 'string' || !id)
      || !approval.snapshot || typeof approval.snapshot !== 'object'
      || approval.snapshot.id !== quoteId || typeof approval.snapshot.terms !== 'string'
      || (approval.snapshot.outputTermsHtml !== undefined
        && (typeof approval.snapshot.outputTermsHtml !== 'string' || approval.snapshot.outputTermsHtml.length > TERMS_HTML_LIMIT))
      || !Array.isArray(approval.snapshot.items) || !Array.isArray(approval.snapshot.packageDefinitions)
      || !approval.snapshot.packageDefinitions.length
      || approval.snapshot.packageDefinitions.some((entry) => !entry || typeof entry.id !== 'string' || typeof entry.name !== 'string')
      || !approval.snapshot.companyDetails || typeof approval.snapshot.companyDetails !== 'object') {
      throw new Error(`Quotation ${number} has invalid approval history.`);
    }
    ids.add(approval.id);
    return JSON.parse(JSON.stringify(approval));
  });
}

function normalizeApprovedQuoteDeletions(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('Approved quotation deletion history is invalid.');
  const ids = new Set();
  return value.map((entry) => {
    if (!entry || typeof entry.id !== 'string' || !entry.id || ids.has(entry.id) || !entry.approvals?.length) {
      throw new Error('Approved quotation deletion history is invalid.');
    }
    ids.add(entry.id);
    return {id:entry.id,approvals:normalizeQuoteApprovals(entry.approvals,entry.id,entry.id)};
  });
}

let storageUnavailable = false;
let storageMessage = '';
let state = makeDefaultState();
let currentView = 'dashboard';
let toastTimer = 0;
let cashbookPeriod = { preset: 'this-month', ...reportPresetDates('this-month') };
let editingAccountingEntryId = '';
let accountingTab = 'ledger';
let businessReportTab = 'invoices';
let bookkeepingTab = 'accounts';
let bookkeepingPayBillId = '';
let ledgerReportStart = `${currentMonthYear()}-01`;
let ledgerReportEnd = localDateString();
let ledgerReportPreset = 'custom';
let ledgerReportCurrency = '';
let businessReportPeriod = { preset: 'all', start: '', end: '' };
let customerStatementPeriod = { preset: 'all', start: '', end: '' };
let settingsPage = 'studio';
let quoteSearch = '';
let sidebarCollapsed = true;
let utilityNavigationOpen = false;
let editingCatalogItemId = '';
let quoteEdit = null;
let quoteEditorSections = { quoteId: '', client: true, materials: true };
let storedQuoteEdits = {};
let selectedQuoteApprovalId = '';
let selectedQuoteApprovalQuoteId = '';
let leadSearch = '';
let leadStatusFilter = '';
let leadGeneratedByFilter = '';
let leadDateFrom = '';
let leadDateTo = '';
let editingLeadId = '';
let salesLeadPage = -1;
let projectSearch = '';
let projectStatusFilter = '';
let editingProjectId = '';
let projectDraftLeadId = '';
let projectDraftInvoiceId = '';
let projectDraftTasks = [];
let projectDraftPayments = [];
let projectDraftProgress = [];
let editingInvoiceId = '';
let editingInvoicePaymentId = '';
let invoiceDraftSnapshot = null;
let invoiceDraftItems = [];
let invoiceEditBaseline = null;
let invoiceEditBaseVersionId = '';
let invoiceEditDraftId = '';
let invoiceEditRecovery = {};
let draggedLine = null;
let currentInvoiceVersionId = '';
let invoiceVersionCustomerId = '';
let currentCustomerId = '';
let editingCustomerId = '';
let driveAccountEmail = '';
let driveAccountName = '';
let driveFolderUrl = '';
let driveHistoryReady = false;
let driveAccessToken = '';
let driveAccessTokenClientId = '';
let driveAccessTokenExpiresAt = 0;
let driveSaveTimer = 0;
let driveSaveQueue = Promise.resolve();
let driveSyncInProgress = false;
let driveSavePending = false;
let driveAutoConnectInProgress = false;
let driveClientSecretRequired = false;
let driveConnectionError = '';
let replacingHistory = false;

function hydrateState(value) {
  if (!value || value.version !== 1 || !value.settings || !Array.isArray(value.quotes)) {
    throw new Error('This backup is not a compatible Quote Studio data file.');
  }

  const defaults = makeDefaultState();
  if (value.workspaceResetId !== undefined
    && (typeof value.workspaceResetId !== 'string' || value.workspaceResetId.length > 100)) {
    throw new Error('The workspace reset marker is invalid. Restore a valid workspace backup.');
  }
  if (value.bookkeepingResetId !== undefined
    && (typeof value.bookkeepingResetId !== 'string' || value.bookkeepingResetId.length > 100)) {
    throw new Error('The bookkeeping reset marker is invalid. Restore a valid workspace backup.');
  }
  const validImage = validDocumentImage;
  for (const signature of SIGNATURE_IMAGES) {
    if (!validImage(value.settings[signature.imageField] ?? '')) {
      throw new Error('The saved authorized signature image is invalid. Restore a valid workspace backup.');
    }
    if (value.settings[signature.updatedField] !== undefined
      && typeof value.settings[signature.updatedField] !== 'string') {
      throw new Error('The saved authorized signature revision is invalid. Restore a valid workspace backup.');
    }
  }
  for (const code of QUOTATION_QR_CODES) {
    const image = value.settings[code.imageField] ?? '';
    if (!validImage(image)) {
      throw new Error(`The saved ${code.label} QR image is invalid. Restore a valid workspace backup.`);
    }
    if (value.settings[code.updatedField] !== undefined && typeof value.settings[code.updatedField] !== 'string') {
      throw new Error(`The saved ${code.label} QR revision is invalid. Restore a valid workspace backup.`);
    }
  }
  if (!validImage(value.settings.termsImage ?? '')
    || (value.settings.termsImageUpdatedAt !== undefined && typeof value.settings.termsImageUpdatedAt !== 'string')) {
    throw new Error('The saved terms image or its revision is invalid. Restore a valid workspace backup.');
  }
  if (value.settings.termsHtml != null
    && (typeof value.settings.termsHtml !== 'string' || value.settings.termsHtml.length > TERMS_HTML_LIMIT)) {
    throw new Error('The saved formatted terms are invalid. Restore a valid workspace backup.');
  }
  if (value.ledgerEnabled !== undefined && typeof value.ledgerEnabled !== 'boolean') throw new Error('Ledger activation status is invalid.');
  const ledgerAccounts = normalizeLedgerAccounts(value.ledgerAccounts);
  const ledgerJournals = normalizeLedgerJournals(value.ledgerJournals, ledgerAccounts);
  const ledgerVendors = normalizeLedgerVendors(value.ledgerVendors);
  const packages = Array.isArray(value.settings.packages) && value.settings.packages.length
    ? value.settings.packages
        .filter((entry) => entry && typeof entry.id === 'string' && typeof entry.name === 'string')
        .map((entry) => {
          const description = String(entry.description || '');
          return {
            id: entry.id,
            name: entry.name,
            description,
            finishOptions: packageFinishOptions({ ...entry, description })
          };
        })
    : defaults.settings.packages;
  const salesExecutives = [];
  const deletedLeadPipelineStageIds = normalizeDeletedLeadPipelineStages(value.settings.deletedLeadPipelineStageIds);
  const leadPipelineStages = normalizeLeadPipelineStages(value.settings.leadPipelineStages, deletedLeadPipelineStageIds);
  const seenExecutiveNames = new Set();
  for (const entry of Array.isArray(value.settings.salesExecutives) ? value.settings.salesExecutives : []) {
    if (typeof entry !== 'string') continue;
    const name = entry.trim();
    const normalizedName = name.toLocaleLowerCase();
    if (!name || seenExecutiveNames.has(normalizedName)) continue;
    seenExecutiveNames.add(normalizedName);
    salesExecutives.push(name);
  }
  const catalogIdMap = new Map();
  const itemsById = new Map();
  if (Array.isArray(value.settings.items)) {
    for (const entry of value.settings.items.filter((item) => item && typeof item.name === 'string')) {
      const starterIndex = STARTER_ITEMS.findIndex(([name, unit]) => name === entry.name && unit === entry.unit);
      const itemId = starterIndex >= 0
        ? `catalog-starter-${starterIndex + 1}`
        : typeof entry.id === 'string' ? entry.id : makeId('catalog');
      if (typeof entry.id === 'string') catalogIdMap.set(entry.id, itemId);
      const item = {
        id: itemId,
        name: entry.name,
        description: String(entry.description || ''),
        updatedAt: String(entry.updatedAt || ''),
        rates: Object.fromEntries(
          packages.map((entryPackage) => [
            entryPackage.id,
            Math.max(0, Number(entry.rates?.[entryPackage.id]) || 0)
          ])
        )
      };
      const previous = itemsById.get(itemId);
      if (!previous || item.updatedAt >= previous.updatedAt) itemsById.set(itemId, item);
    }
  }
  const items = Array.isArray(value.settings.items) ? [...itemsById.values()] : defaults.settings.items;
  const quotes = value.quotes
    .filter((quote) => quote && typeof quote.id === 'string')
    .map((quote) => ({
      id: quote.id,
      number: String(quote.number || ''),
      quoteGroupId: typeof quote.quoteGroupId === 'string' && quote.quoteGroupId ? quote.quoteGroupId : quote.id,
      approvals: normalizeQuoteApprovals(quote.approvals, quote.number, quote.id),
      issueDate: String(quote.issueDate || localDateString()),
      validityDays: Math.max(1, Number(quote.validityDays) || 30),
      customerId: String(quote.customerId || ''),
      clientName: String(quote.clientName || ''),
      clientPhone: String(quote.clientPhone || ''),
      clientEmail: String(quote.clientEmail || ''),
      clientAddress: String(quote.clientAddress || ''),
      projectName: String(quote.projectName || ''),
      packageId: packages.some((entry) => entry.id === quote.packageId) ? quote.packageId : packages[0].id,
      packageFinishes: Object.fromEntries(packages.map((entry) => {
        const options = packageFinishOptions(entry);
        const selected = typeof quote.packageFinishes?.[entry.id] === 'string'
          ? quote.packageFinishes[entry.id]
          : '';
        const selectedOption = options.find((option) => option.id === selected)
          || options.find((option) => option.name === selected);
        return [entry.id, selectedOption?.id || options[0]?.id || ''];
      })),
      discountType: quote.discountType === 'amount' ? 'amount' : 'percent',
      discountPercent: Math.min(100, Math.max(0, Number(quote.discountPercent) || 0)),
      discountAmount: Math.min(ACCOUNTING_MAX_CENTS / 100, Math.max(0, Number(quote.discountAmount) || 0)),
      taxRate: Math.min(100, Math.max(0, Number(quote.taxRate) || 0)),
      presentationPackageId: packages.some((entry) => entry.id === quote.presentationPackageId)
        ? quote.presentationPackageId
        : '',
      terms: String(quote.terms ?? defaults.settings.terms),
      status: quote.status === 'saved' ? 'saved' : 'draft',
      createdAt: String(quote.createdAt || quote.updatedAt || new Date().toISOString()),
      createdBy: String(quote.createdBy || ''),
      createdByEmail: String(quote.createdByEmail || ''),
      updatedBy: String(quote.updatedBy || ''),
      updatedByEmail: String(quote.updatedByEmail || ''),
      updatedAt: String(quote.updatedAt || new Date().toISOString()),
      items: Array.isArray(quote.items)
        ? quote.items
            .filter((item) => item && (item.type === 'header' || item.type === 'item'))
            .map((item) => item.type === 'header'
              ? { id: String(item.id || makeId('heading')), type: 'header', headingLevel: item.headingLevel === 'room' ? 'room' : 'floor', title: String(item.title || '') }
              : {
                  id: String(item.id || makeId('line')),
                  type: 'item',
                  catalogId: typeof item.catalogId === 'string'
                    ? catalogIdMap.get(item.catalogId) || item.catalogId
                    : '',
                  name: String(item.name || ''),
                  description: String(item.description || ''),
                  quantity: Math.max(0, Number(item.quantity) || 0) * Math.max(0, Number(item.unitCount ?? 1) || 0),
                  pricingBasis: item.pricingBasis === 'piece' ? 'piece' : 'sft',
                  sft: Math.max(0, Number(item.sft ?? 1) || 0),
                  rate: Math.max(0, Number(item.rate) || 0),
                  rates: Object.fromEntries(packages.map((entryPackage) => {
                    const hasSavedRate = item.rates && Object.hasOwn(item.rates, entryPackage.id);
                    const savedRate = hasSavedRate
                      ? item.rates[entryPackage.id]
                      : entryPackage.id === quote.packageId
                        ? item.rate
                        : items.find((catalogItem) =>
                          catalogItem.id === (catalogIdMap.get(item.catalogId) || item.catalogId)
                        )?.rates?.[entryPackage.id];
                    return [entryPackage.id, Math.max(0, Number(savedRate) || 0)];
                  }))
                })
        : []
    }));
  const customers = (Array.isArray(value.customers) ? value.customers : [])
    .filter((customer) => customer && typeof customer.id === 'string')
    .map((customer) => ({
      id: customer.id,
      name: String(customer.name || ''),
      phone: String(customer.phone || ''),
      email: String(customer.email || ''),
      address: String(customer.address || ''),
      googleLocation: String(customer.googleLocation || ''),
      createdAt: String(customer.createdAt || customer.updatedAt || ''),
      updatedAt: String(customer.updatedAt || '')
    }));
  const leadStatuses = new Set(leadStages({ leadPipelineStages, deletedLeadPipelineStageIds }).map(([id]) => id));
  const deletedLeadStatuses = new Set(deletedLeadPipelineStageIds);
  const leads = (Array.isArray(value.leads) ? value.leads : [])
    .filter((lead) => lead && typeof lead.id === 'string')
    .map((lead) => {
      if (typeof lead.status === 'string' && lead.status.startsWith('lead-stage-')
        && !leadStatuses.has(lead.status) && !deletedLeadStatuses.has(lead.status)) {
        throw new Error('A lead references a missing pipeline stage. Restore a valid workspace backup before syncing.');
      }
      if (lead.leadDate !== undefined && lead.leadDate !== '' && !validAccountingDate(lead.leadDate)) {
        throw new Error('A lead has an invalid date. Restore a valid workspace backup before syncing.');
      }
      return {
        id: lead.id,
        name: String(lead.name || ''),
        phone: String(lead.phone || ''),
        email: String(lead.email || ''),
        project: String(lead.project || ''),
        source: String(lead.source || ''),
        googleLocation: String(lead.googleLocation || ''),
        salesperson: String(lead.salesperson || ''),
        ...(lead.ownerUserId ? { ownerUserId: String(lead.ownerUserId) } : {}),
        ...(leadBuildingImage(lead.buildingImage) ? { buildingImage: lead.buildingImage } : {}),
        leadDate: leadRecordDate(lead),
        status: leadStatuses.has(lead.status) ? lead.status : 'new',
        followUpDate: /^\d{4}-\d{2}-\d{2}$/.test(String(lead.followUpDate || '')) ? lead.followUpDate : '',
        notes: String(lead.notes || ''),
        convertedAt: String(lead.convertedAt || ''),
        createdAt: String(lead.createdAt || lead.updatedAt || new Date().toISOString()),
        updatedAt: String(lead.updatedAt || new Date().toISOString())
      };
    });
  const projectMilestones = normalizeProjectMilestones(value.settings.projectMilestones);
  const projectLabels = projectMilestoneLabels(projectMilestones);
  const projects = (Array.isArray(value.projects) ? value.projects : [])
    .filter((project) => project && typeof project.id === 'string')
    .map((project) => {
      const payments = normalizeProjectPayments(project);
      const progress = project.progress == null
        ? legacyProjectProgress(project, projectMilestones) : normalizeProjectProgress(project.progress);
      if (project.internalCostEstimate != null && (typeof project.internalCostEstimate !== 'number'
        || projectCostEstimate(project.internalCostEstimate) === null)) {
        throw new Error(`Project ${project.name || project.id} has an invalid estimated cost.`);
      }
      return {
        id: project.id,
        sourceLeadId: String(project.sourceLeadId || ''),
        sourceInvoiceId: String(project.sourceInvoiceId || ''),
        name: String(project.name || ''),
        clientName: String(project.clientName || ''),
        phone: String(project.phone || ''),
        email: String(project.email || ''),
        address: String(project.address || ''),
        googleLocation: String(project.googleLocation || ''),
        salesperson: String(project.salesperson || ''),
        status: project.status === 'on_hold' ? 'on_hold' : projectStatusFor({ progress }, projectLabels),
        startDate: /^\d{4}-\d{2}-\d{2}$/.test(String(project.startDate || '')) ? project.startDate : '',
        targetDate: /^\d{4}-\d{2}-\d{2}$/.test(String(project.targetDate || '')) ? project.targetDate : '',
        budget: Math.max(0, Number(project.budget) || 0),
        internalCostEstimate: project.internalCostEstimate ?? null,
        progress,
        amountPaid: projectPaymentTotals({ payments }).received,
        payments,
        notes: String(project.notes || ''),
        tasks: (Array.isArray(project.tasks) ? project.tasks : [])
        .filter((task) => task && typeof task.title === 'string' && task.title.trim())
        .map((task) => ({
          id: String(task.id || makeId('task')),
          title: task.title.trim(),
          dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(task.dueDate || '')) ? task.dueDate : '',
          done: task.done === true,
          remarks: String(task.remarks || '')
        })),
        createdAt: String(project.createdAt || project.updatedAt || new Date().toISOString()),
        updatedAt: String(project.updatedAt || new Date().toISOString())
      };
    });
  const invoiceMap = new Map();
  const deletedInvoiceIds = Array.isArray(value.deletedInvoiceIds)
    ? value.deletedInvoiceIds.filter((id) => typeof id === 'string')
    : [];
  for (const entry of (Array.isArray(value.invoices) ? value.invoices : [])
    .filter((invoice) => invoice && typeof invoice.id === 'string'
      && !deletedInvoiceIds.includes(invoice.id)
      && typeof invoice.quoteId === 'string'
      && typeof invoice.number === 'string')) {
    const snapshot = normalizeInvoiceSnapshot(entry.snapshot, entry.number, packages, defaults.settings.terms, value.settings);
    if (entry.portalProjectId !== undefined && (typeof entry.portalProjectId !== 'string'
      || !/^project-[a-z0-9-]{1,190}$/.test(entry.portalProjectId))) {
      throw new Error(`Invoice ${entry.number} has an invalid project link.`);
    }
    if (entry.projectCostEstimate !== undefined && (typeof entry.projectCostEstimate !== 'number'
      || projectCostEstimate(entry.projectCostEstimate) === null)) {
      throw new Error(`Invoice ${entry.number} has an invalid project cost estimate.`);
    }
    if (entry.deletedPayments !== undefined && (!Array.isArray(entry.deletedPayments)
      || entry.deletedPayments.some((payment) => !payment || typeof payment.id !== 'string' || !payment.id
        || typeof payment.amount !== 'number' || !Number.isFinite(payment.amount) || payment.amount <= 0
        || typeof payment.date !== 'string' || typeof payment.mode !== 'string'
        || (payment.note !== undefined && typeof payment.note !== 'string'))
      || new Set(entry.deletedPayments.map((payment) => payment.id)).size !== entry.deletedPayments.length)) {
      throw new Error(`Invoice ${entry.number} has invalid deleted payment history.`);
    }
    const deletedPayments = (entry.deletedPayments || []).map(({ id, amount, date, mode, note }) => ({ id, amount, date, mode, note: String(note || '') }));
    if (entry.versions !== undefined && !Array.isArray(entry.versions)) {
      throw new Error(`Invoice ${entry.number} has invalid version history.`);
    }
    const rawVersions = entry.versions || [];
    if (rawVersions.some((version) => !version || typeof version.id !== 'string' || !version.id
      || !version.snapshot || typeof version.snapshot !== 'object')
      || new Set(rawVersions.map((version) => version.id)).size !== rawVersions.length) {
      throw new Error(`Invoice ${entry.number} has invalid version history.`);
    }
    const versions = rawVersions
      .map((version) => ({
        id: version.id,
        recordedAt: String(version.recordedAt || ''),
        actor: String(version.actor || ''),
        actorEmail: String(version.actorEmail || ''),
        snapshot: normalizeInvoiceSnapshot(version.snapshot, entry.number, packages, defaults.settings.terms, value.settings)
      }));
    if (!versions.length) {
      versions.push({ id: `${entry.id}-legacy-version`, recordedAt: '', actor: '', actorEmail: '', snapshot });
    }
    const currentVersionId = String(entry.currentVersionId || versions[versions.length - 1].id);
    if (!versions.some((version) => version.id === currentVersionId)) {
      throw new Error(`Invoice ${entry.number} has an invalid current version.`);
    }
    const payments = (Array.isArray(entry.payments) ? entry.payments : [])
      .filter((payment) => payment && typeof payment === 'object')
      .map((payment, index) => ({
        id: String(payment.id || `${entry.id}-payment-${index + 1}`),
        amount: Math.round(Math.max(0, Number(payment.amount) || 0) * 100) / 100,
        date: /^\d{4}-\d{2}-\d{2}$/.test(String(payment.date || '')) ? payment.date : '',
        mode: String(payment.mode || '').trim(),
        note: String(payment.note || '')
      }))
      .filter((payment) => payment.amount > 0);
    for (const payment of payments) {
      const deleted = deletedPayments.find((candidate) => candidate.id === payment.id);
      if (deleted && JSON.stringify(deleted) !== JSON.stringify(payment)) {
        throw new Error(`A deleted payment on invoice ${entry.number} has conflicting details. Preserve the backup and resolve the conflict.`);
      }
    }
    const invoice = {
      id: entry.id,
      number: entry.number,
      quoteId: entry.quoteId,
      quoteNumber: String(entry.quoteNumber || ''),
      ...(entry.portalProjectId ? { portalProjectId: entry.portalProjectId } : {}),
      ...(entry.projectCostEstimate !== undefined ? { projectCostEstimate: entry.projectCostEstimate } : {}),
      issueDate: snapshot.issueDate,
      clientName: snapshot.clientName,
      projectName: snapshot.projectName,
      snapshot,
      versions,
      currentVersionId,
      editDraft: normalizeInvoiceEditDraft(entry.editDraft, entry.number),
      deletedPayments,
      payments: payments.filter((payment) => !deletedPayments.some((deleted) => deleted.id === payment.id)),
      createdAt: String(entry.createdAt || entry.updatedAt || new Date().toISOString()),
      updatedAt: String(entry.updatedAt || new Date().toISOString())
    };
    const previous = invoiceMap.get(invoice.quoteId);
    if (!previous || invoice.updatedAt > previous.updatedAt) invoiceMap.set(invoice.quoteId, invoice);
  }
  const invoices = [...invoiceMap.values()].sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
  const sequence = Number(value.nextSequence);
  const invoiceSequence = Number(value.nextInvoiceSequence);
  const highestInvoiceSequence = invoices.reduce((highest, invoice) => {
    const match = /^INV-(\d+)$/.exec(invoice.number);
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 0);

  return {
    version: 1,
    sampleData: value.sampleData === true,
    workspaceResetId: value.workspaceResetId || '',
    bookkeepingResetId: value.bookkeepingResetId || '',
    currentView: ['dashboard', 'quotes', 'invoices', 'invoice', 'invoice-conversion', 'customers', 'leads', 'projects', 'inventory', 'reports', 'bookkeeping', 'builder', 'catalog', 'settings'].includes(value.currentView)
      ? value.currentView
      : 'dashboard',
    nextSequence: Number.isInteger(sequence) && sequence > 0 ? sequence : 23,
    nextInvoiceSequence: Math.max(Number.isInteger(invoiceSequence) && invoiceSequence > 0 ? invoiceSequence : 1, highestInvoiceSequence + 1),
    currentQuoteId: quotes.some((quote) => quote.id === value.currentQuoteId) ? value.currentQuoteId : '',
    currentInvoiceId: invoices.some((invoice) => invoice.id === value.currentInvoiceId) ? value.currentInvoiceId : '',
    quotes,
    invoices,
    ledgerEnabled: value.ledgerEnabled === true,
    ledgerAccounts,
    ledgerJournals,
    ledgerVendors,
    accountingEntries: normalizeAccountingEntries(value.accountingEntries),
    bookkeeping: normalizeBookkeeping(value.bookkeeping),
    inventory: normalizeInventory(value.inventory),
    hrEvents: normalizeHrEvents(value.hrEvents),
    leads,
    projects,
    customers,
    deletedQuoteIds: Array.isArray(value.deletedQuoteIds)
      ? value.deletedQuoteIds.filter((id) => typeof id === 'string')
      : [],
    approvedQuoteDeletions: normalizeApprovedQuoteDeletions(value.approvedQuoteDeletions),
    deletedInvoiceIds,
    deletedCustomerIds: Array.isArray(value.deletedCustomerIds)
      ? value.deletedCustomerIds.filter((id) => typeof id === 'string')
      : [],
    deletedLeadIds: Array.isArray(value.deletedLeadIds)
      ? value.deletedLeadIds.filter((id) => typeof id === 'string')
      : [],
    deletedProjectIds: Array.isArray(value.deletedProjectIds)
      ? value.deletedProjectIds.filter((id) => typeof id === 'string')
      : [],
    deletedAccountingEntryIds: Array.isArray(value.deletedAccountingEntryIds)
      ? value.deletedAccountingEntryIds.filter((id) => typeof id === 'string')
      : [],
    deletedActivityIds: Array.isArray(value.deletedActivityIds)
      ? value.deletedActivityIds.filter((id) => typeof id === 'string')
      : [],
    deletedCatalogItemIds: Array.isArray(value.deletedCatalogItemIds)
      ? value.deletedCatalogItemIds.filter((id) => typeof id === 'string')
      : [],
    activityLog: (Array.isArray(value.activityLog) ? value.activityLog : [])
      .filter((entry) => entry && typeof entry.id === 'string')
      .map((entry) => ({
        id: entry.id,
        action: String(entry.action || ''),
        entityType: String(entry.entityType || ''),
        entityId: String(entry.entityId || ''),
        label: String(entry.label || ''),
        actor: String(entry.actor || ''),
        actorEmail: String(entry.actorEmail || ''),
        at: String(entry.at || new Date().toISOString())
      }))
      .sort((first, second) => second.at.localeCompare(first.at))
      .slice(0, 500),
    settings: {
      companyName: String(value.settings.companyName || defaults.settings.companyName),
      companyEmail: String(value.settings.companyEmail || ''),
      companyPhone: String(value.settings.companyPhone || ''),
      companyAddress: String(value.settings.companyAddress || ''),
      currency: CURRENCY_OPTIONS.some(([code]) => code === value.settings.currency)
        ? value.settings.currency
        : 'INR',
      defaultValidity: Math.min(365, Math.max(1, Number(value.settings.defaultValidity) || 30)),
      defaultTax: Math.min(100, Math.max(0, Number(value.settings.defaultTax) || 0)),
      googleDriveClientId: String(value.settings.googleDriveClientId || ''),
      authorizedSignatureImage: value.settings.authorizedSignatureImage ?? '',
      authorizedSignatureUpdatedAt: String(value.settings.authorizedSignatureUpdatedAt || ''),
      authorizedSignatureImage2: value.settings.authorizedSignatureImage2 ?? '',
      authorizedSignatureUpdatedAt2: String(value.settings.authorizedSignatureUpdatedAt2 || ''),
      instagramQrImage: value.settings.instagramQrImage ?? '',
      instagramQrUpdatedAt: value.settings.instagramQrUpdatedAt ?? '',
      googleMapsQrImage: value.settings.googleMapsQrImage ?? '',
      googleMapsQrUpdatedAt: value.settings.googleMapsQrUpdatedAt ?? '',
      termsImage: value.settings.termsImage ?? '',
      termsImageUpdatedAt: value.settings.termsImageUpdatedAt ?? '',
      invoiceTeam: normalizeInvoiceTeam(value.settings.invoiceTeam),
      invoiceProcess: normalizeInvoiceProcess(value.settings.invoiceProcess),
      quotationTemplate: normalizeDocumentTemplate(value.settings.quotationTemplate),
      invoiceTemplate: normalizeDocumentTemplate(value.settings.invoiceTemplate),
      watermarks: normalizeWatermarks(value.settings.watermarks),
      updatedAt: String(value.settings.updatedAt || ''),
      terms: String(value.settings.terms ?? defaults.settings.terms),
      termsHtml: value.settings.termsHtml ?? null,
      salesExecutives,
      leadPipelineStages,
      projectMilestones,
      expenseCategories: normalizeExpenseCategories(value.settings.expenseCategories),
      expenseSubheads: normalizeExpenseSubheads(value.settings.expenseSubheads),
      deletedLeadPipelineStageIds,
      roleAssignments: (Array.isArray(value.settings.roleAssignments) ? value.settings.roleAssignments : [])
        .filter((entry) => entry && typeof entry.email === 'string' && typeof entry.role === 'string')
        .map((entry) => ({ email: entry.email.trim().toLocaleLowerCase(), role: entry.role }))
        .filter((entry, index, assignments) =>
          entry.email && ROLE_DEFINITIONS.some((role) => role.id === entry.role)
          && assignments.findIndex((candidate) => candidate.email === entry.email) === index),
      packages,
      items
    }
  };
}

function loadStoredState() {
  try {
    const stored = appStorage.getItem(STORAGE_KEY);
    if (stored === null) return makeDefaultState();
    return hydrateState(JSON.parse(stored));
  } catch (error) {
    storageUnavailable = true;
    storageMessage = error instanceof Error ? error.message : 'The browser could not read saved quotation data.';
    return makeDefaultState();
  }
}

state = loadStoredState();
currentView = state.currentView;

try {
  const savedEdits = appStorage.getItem(QUOTE_DRAFTS_KEY);
  if (savedEdits) storedQuoteEdits = JSON.parse(savedEdits);
} catch (error) {
  storageUnavailable = true;
  storageMessage = error instanceof Error ? error.message : 'Quotation drafts could not be read.';
}

try {
  const saved = appStorage.getItem(INVOICE_DRAFTS_KEY);
  if (saved) invoiceEditRecovery = JSON.parse(saved);
} catch (error) {
  storageUnavailable = true;
  storageMessage = error instanceof Error ? error.message : 'Invoice drafts could not be read.';
}

const pageContent = document.getElementById('pageContent');
const breadcrumb = document.getElementById('breadcrumb');
const quoteCount = document.getElementById('quoteCount');
const invoiceCount = document.getElementById('invoiceCount');
const leadCount = document.getElementById('leadCount');
const projectCount = document.getElementById('projectCount');
const toast = document.getElementById('toast');
const storageStatus = document.getElementById('storageStatus');
const newQuoteAction = document.getElementById('newQuoteAction');
const newLeadAction = document.getElementById('newLeadAction');
const hasDesktopGoogleDriveAuth = typeof window.quoteStudio?.googleDriveAuth?.getAccessToken === 'function';

function persistDesktopGoogleDriveClientId(clientId) {
  if (!hasDesktopGoogleDriveAuth
    || !/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId)
    || typeof window.quoteStudio?.googleDriveAuth?.saveClientId !== 'function') return;
  void window.quoteStudio.googleDriveAuth.saveClientId(clientId).catch(() => {});
}

function showToast(message, isError = false) {
  window.clearTimeout(toastTimer);
  const storageMessages = {
    'Watermark updated. Wait for Google Drive to finish saving.': storageCopy(message, 'Watermark updated. Wait for the cloud workspace to finish saving.', 'Watermark updated in this demo tab.'),
    'Templates updated. Wait for Google Drive to finish saving.': storageCopy(message, 'Templates updated. Wait for the cloud workspace to finish saving.', 'Templates updated in this demo tab.'),
    'Signature updated. Wait for Google Drive to finish saving.': storageCopy(message, 'Signature updated. Wait for the cloud workspace to finish saving.', 'Signature updated in this demo tab.'),
    'Signature removed. Wait for Google Drive to finish saving.': storageCopy(message, 'Signature removed. Wait for the cloud workspace to finish saving.', 'Signature removed in this demo tab.'),
    'Vendor saved and verified in Google Drive.': storageCopy(message, 'Vendor saved and verified in the cloud workspace.', 'Vendor saved and verified in this demo tab.'),
    'Journal posted and verified in Google Drive.': storageCopy(message, 'Journal posted and verified in the cloud workspace.', 'Journal posted and verified in this demo tab.')
  };
  toast.textContent = Object.prototype.hasOwnProperty.call(storageMessages, message) ? storageMessages[message] : message;
  toast.classList.toggle('is-error', isError);
  toast.classList.add('is-visible');
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 3800);
}

function storageCopy(desktop, web, demo) {
  return window.quoteStudioDemoEnabled ? demo : window.quoteStudioWebEnabled ? web : desktop;
}

function setUtilityNavigationOpen(open) {
  utilityNavigationOpen = open;
  const items = document.getElementById('utilityNavItems');
  if (items) items.hidden = !open;
  document.getElementById('utilityNavToggle')?.setAttribute?.('aria-expanded', String(open));
}

function setSidebarCollapsed(collapsed, persist = true) {
  sidebarCollapsed = collapsed;
  document.body?.classList?.toggle('sidebar-collapsed', collapsed);
  document.body?.classList?.toggle('mobile-sidebar-open', !collapsed && window.matchMedia('(max-width: 820px)').matches);
  document.getElementById('mobileMenuButton')?.setAttribute('aria-expanded', String(!collapsed));
  const button = document.getElementById('sidebarToggle');
  if (typeof button?.setAttribute === 'function') {
    const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
    button.setAttribute('aria-expanded', String(!collapsed));
    button.setAttribute('aria-label', label);
    button.title = label;
  }
  if (!persist) return;
  try {
    appStorage.setItem(SIDEBAR_PREFERENCE_KEY, collapsed ? 'collapsed' : 'expanded');
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Storage is unavailable.';
    showToast(`The sidebar preference could not be saved on this computer. ${detail}`, true);
  }
}

function updateAccountName() {
  const label = document.getElementById('accountName');
  if (!label) return;
  const name = driveAccountEmail ? String(driveAccountName || driveAccountEmail) : '';
  label.textContent = name;
  label.title = name;
  label.hidden = !name;
}

function setDriveStatus(message, isError = false) {
  updateAccountName();
  const storageStatuses = {
    'Saving to Google Drive…': storageCopy(message, 'Saving to the cloud workspace…', 'Saving in this demo tab…'),
    'Saving ledger to Google Drive…': storageCopy(message, 'Saving ledger to the cloud workspace…', 'Saving ledger in this demo tab…'),
    'Saved in Google Drive': storageCopy(message, 'Saved in the cloud workspace', 'Saved in this demo tab'),
    'Deleting payment in Google Drive…': storageCopy(message, 'Deleting payment in the cloud workspace…', 'Deleting payment in this demo tab…'),
    'Deleting in Google Drive…': storageCopy(message, 'Deleting in the cloud workspace…', 'Deleting in this demo tab…'),
    'Replacing history in Google Drive…': storageCopy(message, 'Replacing cloud workspace history…', 'Replacing demo history…'),
    'Clearing workspace history in Google Drive…': storageCopy(message, 'Clearing cloud workspace history…', 'Clearing demo history…'),
    'Connecting to Google Drive…': storageCopy(message, 'Connecting to the cloud workspace…', 'Opening demo data…'),
    'Reconnecting to Google Drive…': storageCopy(message, 'Reconnecting to the cloud workspace…', 'Reloading demo data…'),
    'Google Drive required': storageCopy(message, 'Cloud workspace sign-in required', 'Demo storage unavailable'),
    'Google Drive connection timed out': storageCopy(message, 'Cloud workspace connection timed out', 'Demo storage timed out'),
    'Reconnect and inspect Drive': storageCopy(message, 'Reconnect and inspect the cloud workspace', 'Inspect the demo data in this tab'),
    'Drive save failed': storageCopy(message, 'Cloud workspace save failed', 'Demo save failed')
  };
  storageStatus.lastChild.textContent = Object.prototype.hasOwnProperty.call(storageStatuses, message) ? storageStatuses[message] : message;
  storageStatus.classList.toggle('is-error', isError);
  storageStatus.classList.toggle('is-ok', !isError && /^(Connected|Saved)\b/.test(storageStatus.lastChild.textContent));
}

function saveState({ syncDrive = true } = {}) {
  try {
    if (quoteEdit && quoteEditIsDirty()) {
      const previous = storedQuoteEdits[quoteEdit.quote.id];
      const priorPending = previous?.pendingUpload ? previous : previous?.priorPending;
      storedQuoteEdits[quoteEdit.quote.id] = {
        ...JSON.parse(JSON.stringify(quoteEdit)),
        ...(priorPending ? { priorPending } : {})
      };
    }
    else if (quoteEdit && !storedQuoteEdits[quoteEdit.quote.id]?.pendingUpload) delete storedQuoteEdits[quoteEdit.quote.id];
    appStorage.setItem(QUOTE_DRAFTS_KEY, JSON.stringify(storedQuoteEdits));
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Storage is unavailable.';
    showToast(`Quotation edits could not be backed up on this computer. Keep this window open. ${detail}`, true);
    return false;
  }
  try {
    state.currentView = currentView;
    const localState = driveHistoryReady
      ? {
          ...state,
          currentQuoteId: '',
          currentInvoiceId: '',
          quotes: [],
          invoices: [],
          accountingEntries: [],
          bookkeeping: null,
          inventory: { items: [], movements: [] },
          ledgerAccounts: [],
          ledgerJournals: [],
          ledgerVendors: [],
          ledgerEnabled: false,
          hrEvents: [],
          leads: [],
          projects: [],
          customers: [],
          deletedQuoteIds: [],
          approvedQuoteDeletions: [],
          deletedInvoiceIds: [],
          deletedCustomerIds: [],
          deletedLeadIds: [],
          deletedProjectIds: [],
          deletedAccountingEntryIds: [],
          deletedActivityIds: [],
          activityLog: []
        }
      : { ...state };
    localState.settings = withoutSharedImages(state.settings);
    appStorage.setItem(STORAGE_KEY, JSON.stringify(localState));
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Storage is unavailable.';
    storageUnavailable = true;
    storageMessage = detail;
    if (!driveHistoryReady) {
      showToast(`App settings could not be saved on this computer. ${detail}`, true);
      return false;
    }
    try {
      appStorage.removeItem(STORAGE_KEY);
      showToast(`${storageCopy('History is saved in Google Drive, but app settings could not be saved locally.', 'History is saved in the cloud workspace, but app settings could not be saved locally.', 'Demo settings could not be saved in this tab.')} ${detail}`, true);
    } catch (clearError) {
      const clearDetail = clearError instanceof Error ? clearError.message : 'Local data could not be cleared.';
      setDriveStatus('Could not clear local history', true);
      showToast(`${storageCopy('Google Drive has the history, but local history could not be cleared.', 'The cloud workspace has the history, but local history could not be cleared.', 'Demo data could not be cleared in this tab.')} Quote Studio remains locked until local storage is available. ${clearDetail}`, true);
      return false;
    }
  }

  if (driveHistoryReady && syncDrive) scheduleDriveSave();
  return true;
}

function scheduleDriveSave() {
  if (!driveHistoryReady) return;
  if (driveSyncInProgress) {
    driveSavePending = true;
    return;
  }
  window.clearTimeout(driveSaveTimer);
  setDriveStatus('Saving to Google Drive…');
  driveSaveTimer = window.setTimeout(() => {
    driveSaveQueue = driveSaveQueue
      .then(() => persistDriveHistory())
      .catch((error) => {
        const detail = error instanceof Error ? error.message : 'An unexpected error prevented the workspace save.';
        driveHistoryReady = false;
        driveConnectionError = `${storageCopy('Could not save history to Google Drive. Changes are only in this session until Drive is available again.', 'Could not save history to the cloud workspace. Changes are only in this session until the workspace is available again.', 'Could not save demo history. Keep this tab open to preserve unsaved changes.')} ${detail}`;
        setDriveStatus('Drive save failed', true);
        showView(currentView);
        showToast(driveConnectionError, true);
      });
  }, 900);
}

async function persistDriveHistory() {
  if (!driveHistoryReady) return;
  const tokenExpired = !driveAccessToken || Date.now() >= driveAccessTokenExpiresAt;
  if (!navigator.onLine || (tokenExpired && !hasDesktopGoogleDriveAuth && !window.quoteStudioWebEnabled)) {
    driveHistoryReady = false;
    setDriveStatus('Reconnect to save changes', true);
    showView(currentView);
    showToast(storageCopy('Google Drive is unavailable or your session has expired. Reconnect to save these changes.', 'The cloud workspace is unavailable or your session has expired. Reconnect to save these changes.', 'Demo storage is unavailable. Keep this tab open to preserve unsaved changes.'), true);
    return;
  }

  const token = tokenExpired ? await getDriveAccessToken(false, false) : driveAccessToken;
  if (!token) throw new Error(storageCopy('Saved Google Drive authorization is unavailable. Connect again to authorize your account.', 'Your cloud workspace session is unavailable. Sign in again.', 'Demo storage is unavailable.'));
  if (!driveHistoryReady || !navigator.onLine) throw new Error(storageCopy('Google Drive disconnected while renewing access. Reconnect to save your changes.', 'The cloud workspace disconnected while renewing access. Reconnect to save your changes.', 'Demo storage became unavailable. Keep this tab open to preserve unsaved changes.'));
  const snapshot = hydrateState(JSON.parse(JSON.stringify(state)));
  const folder = await findOrCreateDriveFolder(token);
  const backupFile = await findDriveFile(token, folder.id, 'quote-studio-backup.json');
  const remoteState = await loadDriveBackup(token, backupFile);
  const merged = remoteState ? mergeDriveData(snapshot, remoteState) : snapshot;
  for (const signature of SIGNATURE_IMAGES) {
    if (merged.settings[signature.imageField] !== snapshot.settings[signature.imageField]) {
      throw new Error(`The shared signature changed on another computer (image ${signature.id}). Reconnect and review it before saving.`);
    }
  }
  for (const code of QUOTATION_QR_CODES) {
    if (merged.settings[code.imageField] !== snapshot.settings[code.imageField]) {
      throw new Error(`The shared ${code.label} QR code changed on another computer. Reconnect and review it before saving.`);
    }
  }
  if (merged.settings.termsImage !== snapshot.settings.termsImage) {
    throw new Error('The shared terms image changed on another computer. Reconnect and review it before saving.');
  }
  if (!sameJsonData(merged.settings.invoiceTeam, snapshot.settings.invoiceTeam)) {
    throw new Error('Invoice employee settings changed on another computer. Reconnect and review them before saving.');
  }
  if (!sameJsonData(merged.settings.invoiceProcess, snapshot.settings.invoiceProcess)) {
    throw new Error('Invoice process settings changed on another computer. Reconnect and review them before saving.');
  }
  for (const field of ['quotationTemplate', 'invoiceTemplate']) {
    if (JSON.stringify(merged.settings[field]) !== JSON.stringify(snapshot.settings[field])) {
      throw new Error('A document template changed on another computer. Reconnect and review it before saving.');
    }
  }
  for (const [key, label] of WATERMARK_DOCUMENTS) {
    if (JSON.stringify(merged.settings.watermarks[key]) !== JSON.stringify(snapshot.settings.watermarks[key])) {
      throw new Error(`The ${label.toLowerCase()} watermark changed on another computer. Reconnect and review it before saving.`);
    }
  }
  verifyPendingInvoiceChanges(snapshot, merged, remoteState);
  verifyPendingQuoteDeletions(merged);
  const approvalChanged = merged.quotes.some((quote) => {
    const before = snapshot.quotes.find((entry) => entry.id === quote.id);
    return quote.approvals?.length && !sameJsonData(quote.approvals,before?.approvals || []);
  });
  const contents = JSON.stringify({ ...merged, currentView: 'dashboard', currentQuoteId: '', currentInvoiceId: '' });
  await uploadDriveFile(
    token,
    folder.id,
    'quote-studio-backup.json',
    contents,
    'application/json',
    backupFile?.id || ''
  );
  const deletedLeadStages = normalizeDeletedLeadPipelineStages([
    ...state.settings.deletedLeadPipelineStageIds,
    ...merged.settings.deletedLeadPipelineStageIds
  ]);
  state.settings.leadPipelineStages = mergeLeadPipelineStages(
    state.settings.leadPipelineStages, merged.settings.leadPipelineStages, deletedLeadStages
  );
  state.settings.deletedLeadPipelineStageIds = deletedLeadStages;
  state.leads = state.leads.map((lead) => deletedLeadStages.includes(lead.status) ? { ...lead, status: 'new' } : lead);
  if (deletedLeadStages.includes(leadStatusFilter)) leadStatusFilter = '';
  clearSyncedInvoiceRecovery(merged);
  let clearedPending = false;
  for (const [id, edit] of Object.entries(storedQuoteEdits)) {
    const saved = merged.quotes.find((quote) => quote.id === id);
    if (edit.pendingUpload && saved && quotePendingSynced(saved, edit.quote)) {
      delete storedQuoteEdits[id];
      clearedPending = true;
    } else if (edit.priorPending && saved && sameQuote(saved, edit.priorPending.quote)) {
      delete edit.priorPending;
      clearedPending = true;
    }
  }
  if (clearedPending) appStorage.setItem(QUOTE_DRAFTS_KEY, JSON.stringify(storedQuoteEdits));
  if (approvalChanged) {
    state = mergeDriveData(state, merged);
    const conflict = state.quotes.some((quote) => quoteGroupApproval(quote).conflict);
    if (currentView === 'quotes') showView('quotes', { preserveSearch: true, syncDrive: false });
    showToast(conflict ? 'Conflicting quotation approvals were found. Review the group and select the final quotation again.' : 'Quotation approvals changed on another computer. Review the latest status.', conflict);
    setDriveStatus(conflict ? 'Review quotation approvals' : 'Saved in Google Drive', conflict);
  } else {
    setDriveStatus('Saved in Google Drive');
  }
}

function findQuote(quoteId = state.currentQuoteId) {
  if (currentView === 'builder' && quoteEdit?.quote.id === quoteId) return quoteEdit.quote;
  return state.quotes.find((quote) => quote.id === quoteId) || null;
}

function sameQuote(first, second) {
  const normalize = (quote) => hydrateState({ ...state, quotes: [quote] }).quotes[0];
  return sameJsonData(normalize(first),normalize(second));
}

function quotePendingSynced(saved, pending) {
  if (sameQuote(saved, pending)) return true;
  return Boolean(pending.approvals?.length)
    && quoteGroupId(saved) === quoteGroupId(pending)
    && sameApprovedQuoteContent(saved, pending)
    && pending.approvals.every((approval) => (saved.approvals || []).some((entry) =>
      entry.id === approval.id && sameJsonData(entry,approval)));
}

function quoteEditIsDirty() {
  if (!quoteEdit) return false;
  if (quoteEdit.invalidDate !== undefined) return true;
  const comparable = (quote) => {
    const { updatedAt, updatedBy, updatedByEmail, ...content } = quote;
    return JSON.stringify(content);
  };
  return comparable(quoteEdit.quote) !== comparable(quoteEdit.baseline);
}

function beginQuoteEdit(quoteId) {
  if (quoteEdit?.quote.id === quoteId) return true;
  const saved = state.quotes.find((quote) => quote.id === quoteId);
  if (!saved) return false;
  if (saved.approvals?.length) {
    showToast('This approved quotation is read-only. Create a draft copy to make changes.', true);
    return false;
  }
  const pending = storedQuoteEdits[quoteId];
  if (pending && pending.account !== driveAccountEmail) {
    showToast('This quotation has unsaved edits from a different Google account on this computer.', true);
    return false;
  }
  if (pending?.pendingUpload && sameQuote(saved, pending.quote)) {
    delete storedQuoteEdits[quoteId];
  }
  if (storedQuoteEdits[quoteId] && pending.account === driveAccountEmail && pending.quote?.id === quoteId && pending.baseline?.id === quoteId) {
    quoteEdit = pending;
    showToast('Unsaved quotation edits were restored from this computer.');
  } else {
    quoteEdit = {
      account: driveAccountEmail,
      baseline: JSON.parse(JSON.stringify(saved)),
      quote: JSON.parse(JSON.stringify(saved)),
      libraryChanges: {}
    };
  }
  return true;
}

function finishQuoteEdit(status) {
  if (!quoteEdit) return true;
  if (quoteEdit.invalidDate !== undefined) {
    showToast('Enter a valid quotation date in DD/MM/YYYY format before saving.', true);
    const dateInput = pageContent.querySelector('[data-quote-field="issueDate"]');
    const details = dateInput?.closest('.mobile-form-details');
    if (details) details.open = true;
    dateInput?.focus();
    return false;
  }
  const original = state.quotes.find((entry) => entry.id === quoteEdit.quote.id);
  if (!original || !sameQuote(original, quoteEdit.baseline)) {
    showToast('This quotation changed since editing began. Your edits remain on this computer; reconnect and review the current quotation before saving.', true);
    return false;
  }
  const quote = quoteEdit.quote;
  const baseline = JSON.parse(JSON.stringify(quoteEdit.baseline));
  quote.status = status;
  quote.updatedAt = new Date().toISOString();
  quote.updatedBy = currentActor().actor;
  quote.updatedByEmail = currentActor().actorEmail;
  const previousPending = storedQuoteEdits[quote.id];
  storedQuoteEdits[quote.id] = { ...JSON.parse(JSON.stringify(quoteEdit)), pendingUpload: true };
  try {
    appStorage.setItem(QUOTE_DRAFTS_KEY, JSON.stringify(storedQuoteEdits));
  } catch (error) {
    if (previousPending) storedQuoteEdits[quote.id] = previousPending;
    else delete storedQuoteEdits[quote.id];
    const detail = error instanceof Error ? error.message : 'Storage is unavailable.';
    showToast(`Quotation edits could not be backed up on this computer. Keep this window open. ${detail}`, true);
    return false;
  }
  for (const [lineId, changes] of Object.entries(quoteEdit.libraryChanges || {})) {
    const line = quote.items.find((item) => item.id === lineId && item.type === 'item');
    if (!line) continue;
    if (changes.name) syncLineToLibrary(quote, line, '', false);
    for (const packageId of changes.rates || []) syncLineToLibrary(quote, line, packageId, false);
  }
  state.quotes[state.quotes.indexOf(original)] = JSON.parse(JSON.stringify(quote));
  quoteEdit.baseline = JSON.parse(JSON.stringify(quote));
  quoteEdit.libraryChanges = {};
  storedQuoteEdits[quote.id] = { ...JSON.parse(JSON.stringify(quoteEdit)), baseline, pendingUpload: true };
  if (!saveState()) return false;
  return true;
}

function leaveQuoteEditor(onLeave) {
  if (!quoteEdit || !quoteEditIsDirty()) {
    quoteEdit = null;
    onLeave();
    return;
  }
  const dialog = document.createElement('dialog');
  dialog.className = 'quote-leave-dialog';
  dialog.innerHTML = `<h2>Leave this quotation?</h2><p>Save your changes as a draft, discard your changes, or continue editing.</p>
    <div class="print-actions"><button type="button" data-choice="stay">Continue editing</button>
    <button type="button" data-choice="discard">Discard changes</button>
    <button type="button" data-choice="draft">Save as draft</button></div>`;
  document.body.append(dialog);
  dialog.addEventListener('click', (event) => {
    const choice = event.target.closest('[data-choice]')?.dataset.choice;
    if (!choice) return;
    if (choice === 'draft' && !finishQuoteEdit('draft')) return;
    if (choice === 'discard') {
      const edit = quoteEdit;
      const pending = storedQuoteEdits[edit.quote.id];
      if (pending?.priorPending) storedQuoteEdits[edit.quote.id] = pending.priorPending;
      else if (!pending?.pendingUpload) delete storedQuoteEdits[edit.quote.id];
      quoteEdit = null;
      if (!saveState()) {
        if (pending) storedQuoteEdits[edit.quote.id] = pending;
        quoteEdit = edit;
        return;
      }
    } else if (choice === 'draft') {
      quoteEdit = null;
    }
    dialog.close();
    if (choice !== 'stay') onLeave();
  });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.showModal();
}

function findPackage(packageId) {
  return state.settings.packages.find((entry) => entry.id === packageId) || state.settings.packages[0];
}

function money(value, currency = state.settings.currency) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return formatZeroMoney(currency);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
    minimumFractionDigits: 2
  }).format(amount);
}

function formatZeroMoney(currency = state.settings.currency) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
    minimumFractionDigits: 2
  }).format(0);
}

function formatDate(dateString) {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateString || ''));
  if (!parts) return '—';
  return `${parts[3]}/${parts[2]}/${parts[1]}`;
}

function parseDisplayDate(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!match) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return Number(match[3]) >= 1000 && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

function dateInputValue(iso) {
  return iso ? formatDate(iso).replace('—', '') : '';
}

function validateDateFields(container) {
  for (const input of container.querySelectorAll('[data-date-input]')) {
    const valid = parseDisplayDate(input.value) !== null;
    input.setCustomValidity(valid ? '' : 'Enter a valid date in DD/MM/YYYY format.');
    if (!input.reportValidity()) return false;
  }
  return true;
}

function enhanceDateInputs(container = pageContent) {
  for (const input of container.querySelectorAll('input[data-date-input]')) {
    if (input.type !== 'text') continue;
    let control = input.parentElement;
    let calendar;
    if (control.classList.contains('date-input-control')) {
      calendar = control.querySelector('.date-input-calendar');
    } else {
      control = document.createElement('span');
      control.className = 'date-input-control';
      input.before(control);
      control.append(input);
      calendar = document.createElement('input');
      calendar.type = 'date';
      calendar.className = 'date-input-calendar';
      const label = input.labels?.[0]?.querySelector('.field-label')?.textContent
        || input.getAttribute('aria-label') || input.name || 'date';
      if (!input.getAttribute('aria-label')) input.setAttribute('aria-label', label.trim());
      calendar.setAttribute('aria-label', `Choose ${label.trim()} from calendar`);
      control.append(calendar);
      const sync = () => {
        calendar.value = parseDisplayDate(input.value) || '';
        calendar.disabled = input.disabled || input.readOnly;
      };
      input.addEventListener('input', sync);
      input.addEventListener('change', sync);
      calendar.addEventListener('change', () => {
        if (input.disabled || input.readOnly) return;
        input.value = dateInputValue(calendar.value);
        input.dispatchEvent(new Event('input', {bubbles:true}));
        input.dispatchEvent(new Event('change', {bubbles:true}));
      });
    }
    calendar.value = parseDisplayDate(input.value) || '';
    calendar.disabled = input.disabled || input.readOnly;
    calendar.min = input.min || '';
    calendar.max = input.max || '';
  }
}

function formatActivityDate(dateString) {
  const date = new Date(String(dateString || ''));
  return Number.isNaN(date.getTime()) ? 'Unknown time' : `${formatDate(localDateString(date))} ${date.toLocaleTimeString('en-GB')}`;
}

function quoteValidityDate(quote) {
  const date = new Date(`${quote.issueDate || localDateString()}T12:00:00`);
  if (!Number.isFinite(date.getTime())) return '';
  date.setDate(date.getDate() + Math.max(1, Number(quote.validityDays) || 30));
  return localDateString(date);
}

function packageQuoteTotals(quote, packageId) {
  const subtotal = quote.items.reduce((total, item) => {
    if (item.type !== 'item') return total;
    const rate = item.rates && Object.hasOwn(item.rates, packageId)
      ? item.rates[packageId]
      : item.rate;
    return total + quoteLineAmountUnits(item) * Math.max(0, Number(rate) || 0);
  }, 0);
  const discount = quote.discountType === 'amount'
    ? Math.min(subtotal, Math.max(0, Number(quote.discountAmount) || 0))
    : subtotal * Math.min(100, Math.max(0, Number(quote.discountPercent) || 0)) / 100;
  const taxableAmount = Math.max(0, subtotal - discount);
  const tax = taxableAmount * Math.min(100, Math.max(0, Number(quote.taxRate) || 0)) / 100;
  return { subtotal, discount, taxableAmount, tax, grandTotal: taxableAmount + tax };
}

function quotePageStatus(quote) {
  const approval = quoteGroupApproval(quote);
  if (approval.conflict) return 'Approval conflict';
  if (approval.current?.quoteId === quote.id) return 'Final / Approved';
  if (approval.current?.event.supersededQuoteIds.includes(quote.id) || quote.approvals?.length) return 'Superseded';
  return quote.status === 'saved' ? 'Saved' : 'Draft';
}

function quoteGroupId(quote) {
  return quote.quoteGroupId || quote.id;
}

function sameApprovedQuoteContent(first, second) {
  const fields = ['id', 'number', 'issueDate', 'validityDays', 'customerId', 'clientName', 'clientPhone',
    'clientEmail', 'clientAddress', 'projectName', 'packageId', 'packageFinishes', 'discountType', 'discountPercent', 'discountAmount',
    'taxRate', 'presentationPackageId', 'terms', 'items'];
  return sameJsonData(fields.map((field) => first[field]),fields.map((field) => second[field]));
}

function quoteGroupApproval(quote, quotes = state.quotes) {
  const events = quotes.filter((entry) => quoteGroupId(entry) === quoteGroupId(quote))
    .flatMap((entry) => (entry.approvals || []).map((event) => ({ quoteId: entry.id, event })));
  const heads = events.filter(({ event }) => !events.some((other) => other.event.ancestors.includes(event.id)));
  return { events, heads, current: heads.length === 1 ? heads[0] : null, conflict: events.length > 0 && heads.length !== 1 };
}

function approvedQuoteSnapshot(quote) {
  const approval = quoteGroupApproval(quote);
  const choices = approval.heads.filter((entry) => entry.quoteId === quote.id);
  if (choices.length > 1) {
    return selectedQuoteApprovalQuoteId === quote.id
      ? choices.find((entry) => entry.event.id === selectedQuoteApprovalId)?.event.snapshot || null
      : null;
  }
  const current = approval.current?.quoteId === quote.id ? approval.current.event : null;
  const event = current || (quote.approvals || []).at(-1);
  return event?.snapshot || null;
}

function breadcrumbMarkup(title) {
  const homeLabel = currentView === 'dashboard' ? '' : '<span>Workspace</span><span class="breadcrumb-separator">/</span>';
  breadcrumb.innerHTML = `${homeLabel}<span>${escapeHtml(title)}</span>`;
}

function updateNavigation() {
  updateAccountName();
  const activeNavigation = currentView === 'invoice-conversion' ? 'quotes' : currentView;
  document.querySelectorAll('[data-nav]').forEach((button) => {
    const historyAvailable = driveHistoryReady && navigator.onLine;
    button.hidden = button.dataset.nav === 'project-files' ? !window.quoteStudioProjectFilesAvailable?.()
      : button.dataset.nav === 'site-work' ? !window.quoteStudioSiteWorkAvailable?.()
        : button.dataset.nav === 'utility-tools' ? !window.quoteStudioUtilityToolsAvailable?.()
        : button.dataset.nav === 'whatsapp' ? !window.quoteStudioWhatsAppAvailable?.()
        : !hasPermission(permissionForView(button.dataset.nav));
    button.classList.toggle(
      'is-active',
      button.dataset.nav === activeNavigation && (historyAvailable || currentView === 'settings')
    );
    if (button.dataset.nav === 'quotes') quoteCount.textContent = String(historyAvailable ? state.quotes.length : 0);
    if (button.dataset.nav === 'leads') leadCount.textContent = String(historyAvailable ? state.leads.length : 0);
    if (button.dataset.nav === 'projects') projectCount.textContent = String(historyAvailable ? state.projects.length : 0);
    if (button.dataset.nav === 'invoices') invoiceCount.textContent = String(historyAvailable ? state.invoices.length : 0);
    if (button.dataset.nav === 'customers') document.getElementById('customerCount').textContent = String(historyAvailable ? state.customers.length : 0);
  });
  const salesNavigation = document.getElementById('salesNavigation');
  if (salesNavigation) {
    salesNavigation.hidden = ![...salesNavigation.querySelectorAll('[data-nav]')].some((button) => !button.hidden);
  }
  const utilityNavigation = document.getElementById('utilityNavigation');
  if (utilityNavigation) {
    const items = [...utilityNavigation.querySelectorAll('[data-nav]')];
    utilityNavigation.hidden = !items.some((button) => !button.hidden);
    if (items.some((button) => button.dataset.nav === activeNavigation)) utilityNavigationOpen = true;
    setUtilityNavigationOpen(utilityNavigationOpen);
  }
  newQuoteAction.hidden = !driveHistoryReady || !navigator.onLine || !hasPermission('quotes.edit');
  newLeadAction.hidden = !driveHistoryReady || !navigator.onLine || !hasPermission('leads.edit');
}

function showView(view, { preserveSearch = false, syncDrive = true } = {}) {
  if (replacingHistory) return;
  if ((!driveHistoryReady || !navigator.onLine) && view !== 'settings') {
    currentView = 'dashboard';
    state.currentView = currentView;
    updateNavigation();
    breadcrumbMarkup(storageCopy('Connect to Google Drive', 'Sign in', 'Demo unavailable'));
    pageContent.innerHTML = renderCloudAccess();
    return;
  }

  const validViews = ['dashboard', 'quotes', 'invoices', 'invoice', 'invoice-conversion', 'customers', 'leads', 'projects', 'project-files', 'site-work', 'utility-tools', 'whatsapp', 'inventory', 'reports', 'bookkeeping', 'builder', 'catalog', 'settings'];
  const requestedView = validViews.includes(view) ? view : 'dashboard';
  if (requestedView === 'project-files' ? !window.quoteStudioProjectFilesAvailable?.()
    : requestedView === 'site-work' ? !window.quoteStudioSiteWorkAvailable?.()
      : requestedView === 'whatsapp' ? !window.quoteStudioWhatsAppAvailable?.()
      : requestedView === 'utility-tools' ? !window.quoteStudioUtilityToolsAvailable?.() : !hasPermission(permissionForView(requestedView))) {
    showToast('Your assigned role does not have permission to open that section.', true);
    view = 'dashboard';
  }
  if (requestedView === 'invoice-conversion' && view === requestedView) {
    const existingInvoice = state.invoices.find((invoice) => invoice.quoteId === state.currentQuoteId);
    if (existingInvoice) {
      state.currentInvoiceId = existingInvoice.id;
      view = 'invoice';
    }
  }
  currentView = view === requestedView || (requestedView === 'invoice-conversion' && view === 'invoice')
    ? view
    : 'dashboard';
  if (currentView !== 'accounting') editingAccountingEntryId = '';
  if (currentView === 'builder') {
    const saved = state.quotes.find((entry) => entry.id === state.currentQuoteId);
    const pending = saved && storedQuoteEdits[saved.id];
    if (pending?.pendingUpload && pending.quote?.approvals?.length && !quotePendingSynced(saved, pending.quote)) {
      if (pending.account !== driveAccountEmail) {
        showToast('This quotation has a pending approval from another Google account on this computer.', true);
        currentView = 'quotes';
      } else {
        quoteEdit = pending;
        if (!finishQuoteEdit('saved')) {
          quoteEdit = null;
          currentView = 'quotes';
        } else {
          quoteEdit = null;
        }
      }
    } else if (saved?.approvals?.length) quoteEdit = null;
    else if (!beginQuoteEdit(state.currentQuoteId)) currentView = 'quotes';
  }
  if (currentView !== 'invoice') {
    editingInvoicePaymentId = '';
    editingInvoiceId = '';
    invoiceDraftSnapshot = null;
    invoiceDraftItems = [];
    invoiceEditBaseline = null;
    invoiceEditBaseVersionId = '';
    invoiceEditDraftId = '';
    currentInvoiceVersionId = '';
    invoiceVersionCustomerId = '';
  }
  if (!preserveSearch && currentView !== 'quotes') quoteSearch = '';
  if (currentView !== 'customers') {
    currentCustomerId = '';
    editingCustomerId = '';
  }
  if (!preserveSearch && currentView !== 'leads') {
    leadSearch = '';
    leadStatusFilter = '';
    leadGeneratedByFilter = '';
    leadDateFrom = '';
    leadDateTo = '';
    editingLeadId = '';
  }
  if (!preserveSearch && currentView !== 'projects') {
    projectSearch = '';
    projectStatusFilter = '';
    editingProjectId = '';
    projectDraftLeadId = '';
    projectDraftInvoiceId = '';
    projectDraftTasks = [];
    projectDraftProgress = [];
  }
  state.currentView = currentView;
  updateNavigation();

  const quote = findQuote();
  const viewTitle = {
    dashboard: 'Dashboard',
    quotes: 'Quotations',
    invoices: 'Invoices',
    invoice: state.invoices.find((entry) => entry.id === state.currentInvoiceId)
      ? `Invoice ${state.invoices.find((entry) => entry.id === state.currentInvoiceId).number}`
      : 'Invoice',
    'invoice-conversion': 'Create invoice',
    customers: 'Customers',
    leads: 'Lead management',
    projects: 'Project management',
    inventory: 'Factory inventory',
    'project-files': 'Project Files',
    'site-work': 'Site work',
    'utility-tools': 'WhatsApp groups',
    whatsapp: 'WhatsApp',
    reports: 'Reports',
    bookkeeping: 'Bookkeeping',
    builder: quote ? `Quotation ${quote.number}` : 'New quotation',
    catalog: 'Line item library',
    settings: 'Settings'
  }[currentView];
  breadcrumbMarkup(viewTitle);

  if (currentView === 'dashboard') pageContent.innerHTML = renderDashboard();
  else if (currentView === 'reports') pageContent.innerHTML = renderReports();
  else if (currentView === 'bookkeeping') pageContent.innerHTML = renderBookkeeping();
  else if (currentView === 'inventory') pageContent.innerHTML = renderInventory();
  else if (currentView === 'quotes') pageContent.innerHTML = renderQuotes();
  else if (currentView === 'invoices') pageContent.innerHTML = renderInvoices();
  else if (currentView === 'customers') pageContent.innerHTML = renderCustomers();
  else if (currentView === 'invoice') {
    const invoice = state.invoices.find((entry) => entry.id === state.currentInvoiceId);
    if (invoice) pageContent.innerHTML = renderInvoiceDetail(invoice);
    else {
      currentView = 'invoices';
      state.currentView = currentView;
      breadcrumbMarkup('Invoices');
      pageContent.innerHTML = renderInvoices();
    }
  } else if (currentView === 'invoice-conversion') {
    const sourceQuote = findQuote();
    if (sourceQuote) pageContent.innerHTML = renderInvoiceConversion(sourceQuote);
    else {
      currentView = 'quotes';
      state.currentView = currentView;
      breadcrumbMarkup('Quotations');
      pageContent.innerHTML = renderQuotes();
    }
  }
  else if (currentView === 'leads') pageContent.innerHTML = renderLeads();
  else if (currentView === 'projects') pageContent.innerHTML = renderProjects();
  else if (currentView === 'project-files') pageContent.innerHTML = window.renderQuoteStudioProjectFiles();
  else if (currentView === 'site-work') pageContent.innerHTML = window.renderQuoteStudioSiteWork();
  else if (currentView === 'utility-tools') pageContent.innerHTML = window.renderQuoteStudioUtilityTools();
  else if (currentView === 'whatsapp') pageContent.innerHTML = window.renderQuoteStudioWhatsApp();
  else if (currentView === 'builder' && quote) pageContent.innerHTML = quote.approvals?.length ? renderApprovedQuote(quote) : renderBuilder(quote);
  else if (currentView === 'builder') {
    currentView = 'dashboard';
    state.currentView = currentView;
    breadcrumbMarkup('Dashboard');
    pageContent.innerHTML = renderDashboard();
    updateNavigation();
  } else if (currentView === 'catalog') pageContent.innerHTML = renderCatalog();
  else pageContent.innerHTML = renderSettings();

  applyRoleUi();
  fitQuotePreview();
  updateHorizontalScrollRegions();
  const sectionNav = ['reports', 'bookkeeping', 'settings'].includes(currentView)
    ? pageContent.querySelector('.accounting-tabs, .settings-nav')
    : null;
  const selectedSection = sectionNav?.querySelector('[aria-pressed="true"], [aria-current="page"]');
  if (selectedSection && sectionNav.scrollWidth > sectionNav.clientWidth) {
    const navBounds = sectionNav.getBoundingClientRect();
    const selectedBounds = selectedSection.getBoundingClientRect();
    sectionNav.scrollLeft += selectedBounds.left - navBounds.left - (sectionNav.clientWidth - selectedBounds.width) / 2;
  }
  if (currentView === 'invoice' && editingInvoiceId && !invoiceEditBaseline) {
    invoiceEditBaseline = readInvoiceDraftSnapshot();
  }
  saveState({ syncDrive });
}

function updateHorizontalScrollRegions() {
  pageContent.querySelectorAll('.quote-table-wrap, .report-table-wrap, .table-shell, .catalog-package-card, .preview-column, .quotation-paper:not(.pdf-render) .quote-items-table, .quotation-paper:not(.pdf-render) .quote-payments-table').forEach((region) => {
    if (region.scrollWidth > region.clientWidth) {
      region.setAttribute('tabindex', '0');
      if (region.tagName === 'DIV' && !region.hasAttribute('role')) region.setAttribute('role', 'region');
      if (!region.hasAttribute('aria-label')) region.setAttribute('aria-label', 'Scrollable content');
    } else {
      region.removeAttribute('tabindex');
    }
  });
}

window.addEventListener('resize', updateHorizontalScrollRegions);
window.addEventListener('resize', fitQuotePreview);
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(fitQuotePreview).observe(pageContent);
}

function fitQuotePreview() {
  if (currentView !== 'builder') return;
  const preview = pageContent.querySelector('.quote-builder .preview-column');
  const page = preview?.querySelector('.quote-preview-page');
  if (!page || !preview.clientWidth) return;
  const paper = page.querySelector('.quotation-paper');
  paper.classList.add('pdf-render');
  const scale = Math.min(1, preview.clientWidth / (210 * 96 / 25.4));
  page.style.zoom = String(scale);
  const label = preview.querySelector('.preview-zoom');
  if (label) label.textContent = `A4 · ${Math.round(scale * 100)}%`;
}

function applyRoleUi() {
  pageContent.querySelectorAll('[data-action]').forEach((button) => {
    const permission = ACTION_PERMISSIONS[button.dataset.action];
    if (permission && !hasPermission(permission)) button.hidden = true;
  });
  pageContent.querySelectorAll('[data-required-permission]').forEach((element) => {
    element.hidden = !hasPermission(element.dataset.requiredPermission);
  });
  pageContent.querySelectorAll('input, select, textarea').forEach((input) => {
    const permission = permissionForInput(input);
    if (permission && !hasPermission(permission)) input.disabled = true;
  });
  enhanceDateInputs();
  updateMobileLayout();
}

function updateMobileLayout() {
  const mobile = window.matchMedia?.('(max-width: 820px)').matches || false;
  pageContent.querySelectorAll('.mobile-form-details, .mobile-overview').forEach((details) => {
    if (details.dataset.mobileLayout === String(mobile)) return;
    details.open = !mobile;
    details.dataset.mobileLayout = String(mobile);
  });
  pageContent.querySelectorAll('table.list-table, table.project-portfolio-table, table.mobile-cards').forEach((table) => {
    const headers = table.tHead?.rows[0]?.cells;
    if (!headers) return;
    table.classList.add('mobile-record-table');
    for (const section of [...table.tBodies, ...(table.tFoot ? [table.tFoot] : [])]) {
      for (const row of section.rows) {
        let column = 0;
        for (const cell of row.cells) {
          cell.dataset.mobileLabel = headers[column]?.textContent.trim() || '';
          column += cell.colSpan;
        }
      }
    }
  });
}

window.addEventListener('resize', updateMobileLayout);
document.addEventListener('invalid', (event) => {
  const details = event.target.closest('.mobile-form-details');
  if (details) details.open = true;
}, true);
const HOVER_HELP = '[data-dashboard-help], [data-info-tip]';
document.addEventListener('pointerenter', (event) => {
  const help = event.target;
  if (event.pointerType !== 'mouse' || !help.matches?.(HOVER_HELP) || help.open) return;
  help.dataset.openedOnHover = 'true';
  help.open = true;
}, true);
document.addEventListener('pointerdown', (event) => {
  document.querySelectorAll('[data-info-tip][open]').forEach((tip) => {
    if (!tip.contains(event.target)) tip.open = false;
  });
  const summary = event.target.closest('summary');
  const help = summary?.parentElement;
  if (event.pointerType !== 'mouse' || !help?.matches(HOVER_HELP) || help.dataset.openedOnHover !== 'true') return;
  delete help.dataset.openedOnHover;
  help.open = false;
}, true);
document.addEventListener('pointerleave', (event) => {
  const help = event.target;
  if (!help.matches?.(HOVER_HELP) || help.dataset.openedOnHover !== 'true') return;
  delete help.dataset.openedOnHover;
  if (!help.contains(document.activeElement)) help.open = false;
}, true);

// Feature and use-case descriptions are moved behind an (i) icon next to their heading or field label.
const INFO_TIP_SKIP = 'table, summary, button, .info-tip, .dashboard-help, .report-notice, .stat-card, .quotation-paper, .project-invoice-paper, .preview-column, [contenteditable], [role="status"], [role="alert"], [aria-live]';

function isDescription(element) {
  if (element.hidden || element.parentElement?.closest(INFO_TIP_SKIP) || (element.matches(INFO_TIP_SKIP) && !element.matches('[data-description]'))
    || element.querySelector('input, select, textarea, button, table, details, img, canvas')) return false;
  const text = element.textContent.replace(/\s+/g, ' ').trim();
  return text.length >= 30 && /[.)]$/.test(text) && !/^No\b|\byet\.$|will appear here\.$/i.test(text);
}

function infoTipAnchor(element) {
  if (element.parentElement?.matches('.dashboard-explainer')) return element.closest('.dashboard-chart-card')?.querySelector('.dashboard-chart-heading h2') || null;
  if (element.parentElement?.matches('.tip-card')) return element.parentElement.querySelector(':scope > strong');
  const heading = element.previousElementSibling;
  if (heading?.matches('h1, h2, h3') && element.matches('p:not([class])')) return heading;
  const field = element.parentElement?.closest('.field-group');
  const label = field?.querySelector(':scope > .field-label, :scope > legend');
  if (label) return label;
  const legend = element.parentElement?.closest('fieldset')?.querySelector(':scope > legend');
  if (legend) return legend;
  for (let sibling = element.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
    if (sibling.matches('h2, h3, h4')) return sibling;
  }
  const section = element.closest('.section-card, .panel');
  const sectionHeading = section?.querySelector(':scope > :is(.section-card-heading, .panel-header, .panel-heading) :is(h2, h3)');
  if (sectionHeading) return sectionHeading;
  if (element.parentElement === pageContent || element.parentElement?.parentElement === pageContent) {
    const pageHeading = pageContent.querySelector('.page-heading h1');
    if (pageHeading) return pageHeading;
  }
  return null;
}

function createInfoTip(label) {
  const tip = document.createElement('details');
  tip.className = 'info-tip';
  tip.dataset.infoTip = '';
  tip.innerHTML = '<summary><span aria-hidden="true">i</span></summary><div class="info-tip-content"></div>';
  const summary = tip.querySelector('summary');
  summary.setAttribute('aria-label', label ? `About ${label}` : 'More information');
  summary.addEventListener('click', (event) => {
    // A tip inside a <label> must not focus or toggle the label's control.
    if (!tip.closest('label')) return;
    event.preventDefault();
    delete tip.dataset.openedOnHover;
    tip.open = !tip.open;
  });
  tip.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && tip.open) {
      tip.open = false;
      summary.focus();
    }
  });
  return tip;
}

function collapseDescriptions(root = pageContent) {
  const candidates = root.querySelectorAll([
    ':is(h1, h2, h3) + p:not([class])',
    '.section-card-body > p:not([class]):first-child',
    ':is(p, span, div, small).field-help',
    '.panel-subtitle',
    '.workflow-note',
    '.dashboard-explainer > p',
    '.tip-card > p',
    '[data-description]'
  ].join(', '));
  for (const element of candidates) {
    if (!element.isConnected || !isDescription(element)) continue;
    const explainer = element.parentElement.matches('.dashboard-explainer') ? element.parentElement : null;
    const anchor = infoTipAnchor(element);
    if (explainer && !anchor) continue;
    const existingHelp = anchor?.parentElement?.parentElement?.querySelector(':scope > .dashboard-help > .dashboard-help-content');
    if (existingHelp) {
      existingHelp.prepend(element);
      explainer?.remove();
      continue;
    }
    let tip = anchor?.querySelector(':scope > .info-tip');
    if (!tip) {
      tip = createInfoTip(anchor?.textContent.replace(/\s+/g, ' ').trim().slice(0, 60));
      if (anchor?.matches('.field-label') && anchor.firstChild) anchor.firstChild.after(tip);
      else if (anchor) anchor.append(' ', tip);
      else element.before(tip);
    }
    tip.querySelector('.info-tip-content').append(element);
    explainer?.remove();
  }
}

function positionInfoTip(tip) {
  const content = tip.querySelector('.info-tip-content');
  const summary = tip.querySelector('summary');
  if (!content || !summary) return;
  const rect = summary.getBoundingClientRect();
  const width = Math.min(320, window.innerWidth - 16);
  content.style.width = `${width}px`;
  content.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`;
  const below = rect.bottom + 6;
  const height = content.offsetHeight;
  content.style.top = `${below + height > window.innerHeight - 8 && rect.top - height - 6 > 8 ? rect.top - height - 6 : below}px`;
}

document.addEventListener('toggle', (event) => {
  if (event.target.matches?.('[data-info-tip]') && event.target.open) positionInfoTip(event.target);
}, true);
const closeInfoTips = () => document.querySelectorAll('[data-info-tip][open]').forEach((tip) => { tip.open = false; });
window.addEventListener('resize', closeInfoTips);
document.addEventListener('scroll', (event) => {
  if (!event.target.closest?.('.info-tip-content')) closeInfoTips();
}, true);
if (typeof MutationObserver !== 'undefined') {
  collapseDescriptions();
  new MutationObserver(() => collapseDescriptions()).observe(pageContent, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
}

function renderCloudAccess() {
  if (window.quoteStudioDemoEnabled) {
    return `<div class="cloud-gate"><div class="cloud-gate-card">
      <h1>Demo unavailable</h1>
      <p>The demo cannot currently save changes in this tab. Check your internet connection and browser storage, then reload this tab. Unsaved changes may be lost.</p>
    </div></div>`;
  }
  const pendingCount = state.quotes.length + state.invoices.length + state.customers.length + state.leads.length + state.projects.length;
  const offline = !navigator.onLine;
  const reconnecting = driveAutoConnectInProgress;
  const clientId = state.settings.googleDriveClientId.trim();
  const setupOpen = driveClientSecretRequired || (clientId && !/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId));
  return `
    <div class="cloud-gate">
      <div class="cloud-gate-card">
        <div class="cloud-welcome-mark" aria-hidden="true">
          <span class="cloud-welcome-line"></span><span class="cloud-welcome-symbol">✦</span><span class="cloud-welcome-line"></span>
        </div>
        <p class="eyebrow">La Casa · Quote Studio</p>
        <h1>${offline ? 'Let’s get you back online' : reconnecting ? 'Welcome back' : 'Welcome to your workspace'}</h1>
        <p class="cloud-intro">${offline ? 'Connect to the internet to open your workspace.' : reconnecting ? 'Reconnecting to your Google Drive. Your workspace will be ready shortly.' : 'From the first idea to the finished space, keep your work together in one place.'}</p>
        <div class="cloud-feature-list" aria-label="Your workspace">
          <span>Customers</span><span>Quotations</span><span>Invoices</span><span>Projects</span>
        </div>
        <div class="cloud-connection">
          <span class="cloud-gate-icon" aria-hidden="true">☁</span>
          <div><strong>Your workspace, on Google Drive</strong><p>Connect your Google account to open and save your business history. Internet access is required.</p></div>
        </div>
        ${pendingCount ? `<p class="cloud-migration-note">${pendingCount} existing record${pendingCount === 1 ? '' : 's'} will be merged into Drive when you connect. Local history is removed only after the Drive save succeeds.</p>` : ''}
        ${driveConnectionError ? `<div class="drive-connection-error" role="alert"><strong>Google Drive connection failed</strong><p>${escapeHtml(driveConnectionError)}</p></div>` : ''}
        <button class="button button-primary cloud-connect-button" type="button" data-action="sync-drive" ${offline || reconnecting ? 'disabled' : ''}>${offline ? 'Internet connection required' : reconnecting ? 'Reconnecting…' : 'Continue with Google Drive'} <span aria-hidden="true">→</span></button>
        <p class="cloud-privacy-note">Sign in with Google. Never enter your Google account password in Quote Studio.</p>
        <details class="cloud-setup" id="cloudSetup" ${setupOpen ? 'open' : ''}>
          <summary>First-time setup or connection help</summary>
          <p>Each computer needs a Google OAuth client ID before its first connection. Ask your administrator for it if you do not have one.</p>
          <label class="field-group cloud-client-field">
            <span class="field-label">Google OAuth ${hasDesktopGoogleDriveAuth ? 'Desktop' : 'Web'} Client ID</span>
            <input class="form-control" id="cloudClientId" type="text" value="${escapeHtml(state.settings.googleDriveClientId)}" placeholder="000000000000-abc123.apps.googleusercontent.com" maxlength="220" autocomplete="off" spellcheck="false">
          </label>
          ${driveClientSecretRequired && hasDesktopGoogleDriveAuth ? `
            <label class="field-group cloud-client-field">
              <span class="field-label">Google OAuth client secret</span>
              <input class="form-control" id="cloudClientSecret" type="password" maxlength="1024" autocomplete="off">
              <span class="field-help">Enter the client secret for this Desktop Client ID from Google Cloud. It is encrypted on this computer and never sent to Drive.</span>
            </label>
          ` : ''}
          <p class="field-help">${hasDesktopGoogleDriveAuth
            ? 'Create a Desktop app OAuth client ID and enable the Google Drive API. The first connection opens your system browser; later launches reconnect using credentials encrypted by this computer.'
            : 'Create a Web application OAuth client ID, enable the Google Drive API, and add http://127.0.0.1:49583 as an authorized JavaScript origin.'}</p>
        </details>
      </div>
    </div>
  `;
}

function reportInvoiceGroups(invoices) {
  const groups = new Map();
  for (const invoice of invoices) {
    const currency = invoice.snapshot.companyDetails.currency;
    const totals = invoicePaymentTotals(invoice);
    const group = groups.get(currency) || { count: 0, invoiceTotal: 0, received: 0, due: 0, credit: 0 };
    group.count += 1;
    for (const key of ['invoiceTotal', 'received', 'due', 'credit']) group[key] += Math.round(totals[key] * 100);
    groups.set(currency, group);
  }
  return groups;
}

function saveAccountingEntry(form) {
  const values = new FormData(form);
  const type = String(values.get('type') || '');
  const date = String(values.get('date') || '');
  const category = String(values.get('category') || '');
  const amount = Number(values.get('amount'));
  const amountCents = Math.round(amount * 100);
  const description = String(values.get('description') || '').trim();
  if (!['income', 'expense'].includes(type)
    || !validAccountingDate(date)
    || !ACCOUNTING_CATEGORIES[type].includes(category)
    || !Number.isFinite(amount) || !Number.isSafeInteger(amountCents)
    || amountCents < 1 || amountCents > ACCOUNTING_MAX_CENTS
    || !description || description.length > 500) {
    showToast('Enter a valid type, date, category, amount, and description for this entry.', true);
    return false;
  }
  const entryId = String(values.get('entryId') || '');
  const previous = entryId
    ? state.accountingEntries.find((entry) => entry.id === entryId)
    : null;
  if (entryId && (!previous || editingAccountingEntryId !== entryId)) {
    showToast('This cashbook entry could not be found. Refresh the ledger and try again.', true);
    return false;
  }
  const now = new Date().toISOString();
  const entry = {
    id: previous?.id || makeId('accounting'),
    type,
    date,
    category,
    party: String(values.get('party') || '').trim().slice(0, 160),
    description,
    paymentMethod: String(values.get('paymentMethod') || '').trim().slice(0, 40),
    reference: String(values.get('reference') || '').trim().slice(0, 100),
    amountCents,
    createdAt: previous?.createdAt || now,
    updatedAt: now
  };
  state.accountingEntries = normalizeAccountingEntries([
    ...state.accountingEntries.filter((candidate) => candidate.id !== entry.id),
    entry
  ]);
  state.deletedAccountingEntryIds = state.deletedAccountingEntryIds.filter((id) => id !== entry.id);
  editingAccountingEntryId = '';
  addActivity(previous ? 'updated' : 'created', 'accounting', entry.id, `${type === 'income' ? 'Income' : 'Expense'}: ${description}`);
  showView('accounting');
  showToast(previous ? 'Cashbook entry updated.' : 'Cashbook entry added.');
  return true;
}

function deleteAccountingEntry(entryId) {
  const entry = state.accountingEntries.find((candidate) => candidate.id === entryId);
  if (!entry || !window.confirm(`Delete this ${entry.type} entry: ${entry.description}? This cannot be undone.`)) return;
  state.accountingEntries = state.accountingEntries.filter((candidate) => candidate.id !== entry.id);
  state.deletedAccountingEntryIds = [...new Set([...state.deletedAccountingEntryIds, entry.id])];
  if (editingAccountingEntryId === entry.id) editingAccountingEntryId = '';
  addActivity('deleted', 'accounting', entry.id, `${entry.type === 'income' ? 'Income' : 'Expense'}: ${entry.description}`);
  showView('accounting');
  showToast('Cashbook entry deleted.');
}

function renderInventory() {
  const inventory = normalizeInventory(state.inventory);
  const balances = inventoryBalances(inventory);
  const canEdit = hasPermission('inventory.edit');
  const today = localDateString();
  const items = [...inventory.items].sort((a, b) => a.name.localeCompare(b.name));
  const itemById = new Map(items.map((item) => [item.id, item]));
  const stockRows = items.map((item) => `<tr><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.category)}</td>
    <td>${escapeHtml(item.unit)}</td><td class="record-money">${formatInventoryQuantity(balances.get(item.id))}</td></tr>`).join('');
  const movementRows = [...inventory.movements].reverse().map((entry) => {
    const item = itemById.get(entry.itemId);
    const label = { opening: 'Opening', return: 'Stock in / return', issue: 'Stock out / issue' }[entry.type];
    return `<tr><td>${escapeHtml(entry.date)}</td><td>${escapeHtml(item.name)}</td><td>${label}</td>
      <td class="record-money">${entry.type === 'issue' ? '−' : '+'}${formatInventoryQuantity(entry.quantity)} ${escapeHtml(item.unit)}</td>
      <td>${escapeHtml(entry.project || '—')}</td><td>${escapeHtml(entry.notes || '—')}</td><td>${escapeHtml(entry.actor)}</td></tr>`;
  }).join('');
  return `<div class="page-heading"><div><p class="eyebrow">Factory stock</p><h1>Factory inventory</h1>
    <p>Track quantities returned from sites and issued from the factory. This register does not affect bookkeeping.</p></div></div>
    ${canEdit ? `<section class="section-card"><div class="section-card-heading"><div><h2>Add material</h2>
      <p>Use a distinct name for each size, finish or hardware type. Names and units cannot be changed later. Enter existing stock as the opening balance.</p></div></div>
      <div class="section-card-body"><form data-inventory-form="item"><div class="form-grid form-grid-three">
        <label class="field-group"><span class="field-label">Material name</span><input class="form-control" name="name" maxlength="120" required></label>
        <label class="field-group"><span class="field-label">Category</span><select class="form-control" name="category">${INVENTORY_CATEGORIES.map((category) => `<option>${category}</option>`).join('')}</select></label>
        <label class="field-group"><span class="field-label">Unit</span><input class="form-control" name="unit" maxlength="30" list="inventoryUnits" placeholder="e.g. sheets or pieces" required></label>
        <datalist id="inventoryUnits"><option value="pieces"><option value="sheets"><option value="sets"><option value="sq ft"><option value="metres"><option value="kg"></datalist>
        <label class="field-group"><span class="field-label">Opening quantity</span><input class="form-control" type="number" name="quantity" min="0" max="999999999.999" step="0.001" value="0" required></label>
        <label class="field-group"><span class="field-label">Opening date</span><input class="form-control" type="date" name="date" value="${today}" max="${today}" required></label>
      </div><div class="accounting-form-actions"><button class="button button-primary" type="submit">Add material</button></div></form></div></section>` : ''}
    <section class="section-card"><div class="section-card-heading"><div><h2>Stock on hand</h2></div></div>
      <div class="section-card-body"><div class="report-table-wrap"><table class="project-invoice-table mobile-record-table mobile-cards record-table">
        <thead><tr><th>Material</th><th>Category</th><th>Unit</th><th class="record-money">Available</th></tr></thead>
        <tbody>${stockRows || '<tr><td colspan="4">No materials added yet.</td></tr>'}</tbody></table></div></div></section>
    ${canEdit && items.length ? `<section class="section-card"><div class="section-card-heading"><div><h2>Record stock movement</h2>
      <p>Use stock in for site returns, and stock out when materials leave the factory. Record a reverse movement to correct a mistake.</p></div></div>
      <div class="section-card-body"><form data-inventory-form="movement"><div class="form-grid form-grid-three">
        <label class="field-group"><span class="field-label">Material</span><select class="form-control" name="itemId" required>${items.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)} (${escapeHtml(item.unit)})</option>`).join('')}</select></label>
        <label class="field-group"><span class="field-label">Movement</span><select class="form-control" name="type"><option value="return">Stock in / return</option><option value="issue">Stock out / issue</option></select></label>
        <label class="field-group"><span class="field-label">Quantity</span><input class="form-control" type="number" name="quantity" min="0.001" max="999999999.999" step="0.001" required></label>
        <label class="field-group"><span class="field-label">Date</span><input class="form-control" type="date" name="date" value="${today}" max="${today}" required></label>
        <label class="field-group"><span class="field-label">Site or project (optional)</span><input class="form-control" name="project" maxlength="120"></label>
        <label class="field-group"><span class="field-label">Notes (optional)</span><input class="form-control" name="notes" maxlength="300"></label>
      </div><div class="accounting-form-actions"><button class="button button-primary" type="submit">Save movement</button></div></form></div></section>` : ''}
    <section class="section-card"><div class="section-card-heading"><div><h2>Movement history</h2></div></div>
      <div class="section-card-body"><div class="report-table-wrap"><table class="project-invoice-table mobile-record-table mobile-cards record-table">
        <thead><tr><th>Date</th><th>Material</th><th>Movement</th><th class="record-money">Quantity</th><th>Site / project</th><th>Notes</th><th>Recorded by</th></tr></thead>
        <tbody>${movementRows || '<tr><td colspan="7">No stock movements yet.</td></tr>'}</tbody></table></div></div></section>`;
}

async function saveInventoryForm(form) {
  if (!hasPermission('inventory.edit')) return showToast('Your assigned role cannot edit factory inventory.', true);
  if (!form.reportValidity()) return;
  const values = new FormData(form);
  const read = (key) => String(values.get(key) || '').trim();
  let next;
  try {
    const inventory = normalizeInventory(state.inventory);
    const date = read('date');
    if (!validAccountingDate(date) || date > localDateString()) throw new Error('Choose a valid date no later than today.');
    const actor = currentActor().actor.slice(0, 200);
    const createdAt = new Date().toISOString();
    if (form.dataset.inventoryForm === 'item') {
      const item = { id: makeId('stock-item'), name: read('name'), category: read('category'), unit: read('unit') };
      const quantity = inventoryQuantity(read('quantity'), true);
      const movements = quantity ? [...inventory.movements, { id: makeId('stock-movement'), itemId: item.id, type: 'opening',
        quantity, date, createdAt, project: '', notes: '', actor }] : inventory.movements;
      next = normalizeInventory({ items: [...inventory.items, item], movements });
    } else if (form.dataset.inventoryForm === 'movement') {
      const type = read('type');
      if (!['return', 'issue'].includes(type)) throw new Error('Choose a stock movement.');
      const movement = { id: makeId('stock-movement'), itemId: read('itemId'), type, quantity: inventoryQuantity(read('quantity')),
        date, createdAt, project: read('project'), notes: read('notes'), actor };
      next = normalizeInventory({ ...inventory, movements: [...inventory.movements, movement] });
    } else {
      throw new Error('This inventory action is not supported.');
    }
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'Inventory could not be validated.', true);
  }
  return commitSharedChange((data) => { data.inventory = next; }, 'Factory inventory saved and verified.', 'inventory.edit',
    'factory inventory', (data) => normalizeInventory(data.inventory));
}

async function commitSharedChange(applyChange, successMessage, permission, label, selectRecords) {
  if (!hasPermission(permission) || replacingHistory || driveSyncInProgress || !driveHistoryReady || !navigator.onLine) {
    showToast(storageCopy(`Connect to Drive and wait for sync before changing ${label}.`, `Connect to the cloud workspace and wait for saving before changing ${label}.`, `${label} is unavailable while the demo cannot save changes.`), true);
    return false;
  }
  const expected = JSON.parse(JSON.stringify(selectRecords(state)));
  replacingHistory = true;
  driveSyncInProgress = true;
  window.clearTimeout(driveSaveTimer);
  setDriveStatus(storageCopy(`Saving ${label} to Google Drive…`, `Saving ${label} to the cloud workspace…`, `Saving ${label} in this demo tab…`));
  let uploaded = false;
  let failure = '';
  try {
    await driveSaveQueue;
    if (!driveHistoryReady) throw new Error('A pending save failed. Reconnect before saving.');
    const snapshot = hydrateState(JSON.parse(JSON.stringify(state)));
    const token = await getDriveAccessToken();
    if (!token) throw new Error(storageCopy('Google Drive authorization is required.', 'Sign in to the cloud workspace first.', 'Demo storage is unavailable.'));
    const folder = await findOrCreateDriveFolder(token);
    const backupFile = await findDriveFile(token, folder.id, 'quote-studio-backup.json');
    const remote = await loadDriveBackup(token, backupFile);
    if (!remote) throw new Error('The shared workspace backup could not be found.');
    const merged = mergeDriveData(snapshot, remote);
    verifyPendingInvoiceChanges(snapshot, merged, remote);
    verifyPendingQuoteDeletions(merged);
    if (!hasPermissionForSettings(merged.settings, permission)) throw new Error(`Your permission to change ${label} changed.`);
    if (!sameJsonData(selectRecords(merged), expected)) {
      throw new Error(`${label} changed elsewhere. Reconnect and review it before saving.`);
    }
    applyChange(merged);
    const replacement = hydrateState({ ...merged, currentView: 'dashboard', currentQuoteId: '', currentInvoiceId: '' });
    uploaded = true;
    await uploadDriveFile(token, folder.id, 'quote-studio-backup.json', JSON.stringify(replacement, null, 2), 'application/json', backupFile.id);
    const verified = await loadDriveBackup(token, backupFile);
    if (!workspaceSaveMatches(verified,replacement)) throw new Error(storageCopy('The Drive update could not be verified.', 'The workspace update could not be verified.', 'The demo update could not be verified.'));
    clearSyncedInvoiceRecovery(verified);
    state = verified;
    if (!saveState({ syncDrive: false })) throw new Error(storageCopy('Drive was updated, but local history could not be cleared.', 'The workspace was updated, but local history could not be cleared.', 'The demo was updated, but local settings could not be saved.'));
  } catch (error) {
    failure = error instanceof Error ? error.message : 'An unexpected error occurred.';
    driveHistoryReady = false;
  } finally {
    driveSavePending = false;
    driveSyncInProgress = false;
    replacingHistory = false;
  }
  if (failure) {
    setDriveStatus('Reconnect and inspect Drive', true);
    showToast(`${uploaded ? storageCopy(`${label} save was not confirmed; Drive may have changed.`, `${label} save was not confirmed; the workspace may have changed.`, `${label} save was not confirmed; demo data may have changed.`) : `No ${label} update was uploaded.`} ${storageCopy('Reconnect and review before retrying.', 'Reconnect and review before retrying.', 'Review the demo data before retrying.')} ${failure}`, true);
    return false;
  }
  setDriveStatus('Saved in Google Drive');
  showView(currentView, { syncDrive: false });
  showToast(successMessage);
  return true;
}

function commitLedgerChange(applyChange, successMessage, permission = 'accounting.edit') {
  return commitSharedChange(applyChange, successMessage, permission, 'ledger',
    (data) => [data.ledgerEnabled, data.ledgerAccounts, data.ledgerJournals, data.ledgerVendors]);
}

async function activateLedger() {
  if (!hasPermission('settings.edit')) return showToast('Only an Admin can configure the financial ledger.', true);
  if (state.ledgerEnabled) return;
  if (!window.confirm(`Activate the double-entry ledger for this workspace? All existing invoices and payments will appear in the statements. Invoice edits will restate past reports, and posted invoices cannot be deleted. Manual cashbook entries do not feed the statements. ${storageCopy('Back up Drive and update all installations before continuing.', 'Back up the cloud workspace before continuing.', 'This affects only the demo tab.')}`)) return;
  await commitLedgerChange((data) => { data.ledgerEnabled = true; }, 'Financial ledger activated.', 'settings.edit');
}

async function addLedgerAccount(form) {
  if (!hasPermission('settings.edit')) return showToast('Only an Admin can change accounts.', true);
  const values = new FormData(form);
  const name = String(values.get('name') || '').trim();
  const type = String(values.get('type') || '');
  if (!name || name.length > 100 || !LEDGER_TYPES.includes(type)) return showToast('Enter a valid account name and type.', true);
  if ([...LEDGER_DEFAULT_ACCOUNTS, ...state.ledgerAccounts].some((item) => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    return showToast('An account with that name already exists.', true);
  }
  const account = { id: makeId('account'), name, type };
  await commitLedgerChange((data) => {
    if (!data.ledgerEnabled) throw new Error('Activate the ledger first.');
    if ([...LEDGER_DEFAULT_ACCOUNTS, ...data.ledgerAccounts].some((item) => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      throw new Error('An account with that name already exists.');
    }
    data.ledgerAccounts = normalizeLedgerAccounts([...data.ledgerAccounts, account]);
  }, 'Account added to the chart.', 'settings.edit');
}

async function saveLedgerVendor(form) {
  if (!hasPermission('settings.edit')) return showToast('Only an Admin can change vendors.', true);
  const values = new FormData(form);
  const id = String(values.get('id') || '');
  const fields = Object.fromEntries(['name', 'phone', 'email', 'address'].map((key) => [key, String(values.get(key) || '').trim()]));
  if (!fields.name || fields.name.length > 120 || fields.phone.length > 40 || fields.email.length > 180 || fields.address.length > 260) {
    return showToast('Enter a valid vendor name and contact details.', true);
  }
  const existing = id ? state.ledgerVendors.find((vendor) => vendor.id === id) : null;
  if (id && !existing) return showToast('This vendor could not be found. Reconnect and try again.', true);
  const vendor = {
    id: id || makeId('vendor'), ...fields,
    updatedAt: new Date(Math.max(Date.now(), existing ? Date.parse(existing.updatedAt) + 1 : 0)).toISOString()
  };
  const editing = settingsEditRecord;
  settingsEditRecord = '';
  const saved = await commitLedgerChange((data) => {
    if (id && !data.ledgerVendors.some((entry) => entry.id === id)) throw new Error('This vendor could not be found.');
    data.ledgerVendors = normalizeLedgerVendors([...data.ledgerVendors.filter((entry) => entry.id !== vendor.id), vendor]);
  }, 'Vendor saved and verified in Google Drive.', 'settings.edit');
  if (!saved) settingsEditRecord = editing;
}

function vendorsFromCsv(text, existingVendors = state.ledgerVendors) {
  const rows = catalogCsvRows(text);
  const fields = ['name', 'phone', 'email', 'address'];
  const headers = rows[0].map((header) => {
    const name = header.trim().toLocaleLowerCase().replace(/[_\s]+/g, ' ');
    return name === 'vendor name' ? 'name' : name;
  });
  if (headers.length !== fields.length || fields.some((field) => headers.filter((header) => header === field).length !== 1)) {
    throw new Error('Vendor CSV needs name, phone, email and address columns. Download the import template.');
  }
  if (rows.length < 2) throw new Error('Vendor CSV has a header but no vendors.');
  if (rows.length > 2001) throw new Error('Import no more than 2,000 vendors at a time.');
  const nameKey = (name) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  const names = new Set(existingVendors.map((vendor) => nameKey(vendor.name)));
  const updatedAt = new Date().toISOString();
  return normalizeLedgerVendors(rows.slice(1).map((row, index) => {
    const rowNumber = index + 2;
    if (row.length !== headers.length) throw new Error(`Vendor CSV row ${rowNumber} must have four columns.`);
    const vendor = Object.fromEntries(fields.map((field) => [field, row[headers.indexOf(field)].trim()]));
    if (!vendor.name || vendor.name.length > 120 || vendor.phone.length > 40 || vendor.email.length > 180 || vendor.address.length > 260) {
      throw new Error(`Vendor CSV row ${rowNumber} needs a name of 1-120 characters, phone up to 40, email up to 180 and address up to 260.`);
    }
    if (vendor.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(vendor.email)) {
      throw new Error(`Vendor CSV row ${rowNumber} has an invalid email address.`);
    }
    const key = nameKey(vendor.name);
    if (names.has(key)) throw new Error(`Vendor CSV row ${rowNumber} duplicates an existing or imported vendor: ${vendor.name}.`);
    names.add(key);
    return {id:makeId('vendor'), ...vendor, updatedAt};
  }));
}

function downloadVendorsCsv(template = false) {
  if (!hasPermission(template ? 'settings.edit' : 'view.settings')) {
    return showToast('Your assigned role cannot download this vendor CSV.', true);
  }
  const rows = template ? [['Sample Hardware Supplies', '0987654321', 'vendor@example.test', 'Sample industrial area']]
    : [...state.ledgerVendors].sort((a,b) => a.name.localeCompare(b.name)).map((vendor) => [vendor.name, vendor.phone, vendor.email, vendor.address]);
  downloadCsv(['name', 'phone', 'email', 'address'], rows, template ? 'vendor-import-template.csv' : 'vendor-list.csv');
}

async function importVendorsCsv(file) {
  if (!hasPermission('settings.edit')) return showToast('Only an Admin can import vendors.', true);
  if (!file) return;
  if (!/\.csv$/i.test(file.name)) return showToast('Choose a .csv file to import.', true);
  if (file.size > 2 * 1024 * 1024) return showToast('CSV files must be smaller than 2 MB.', true);
  const workspace = state;
  const account = driveAccountEmail;
  const vendors = JSON.parse(JSON.stringify(state.ledgerVendors));
  try {
    const text = await file.text();
    if (state !== workspace || account !== driveAccountEmail || !hasPermission('settings.edit')
      || !sameJsonData(vendors,state.ledgerVendors)) {
      throw new Error('The workspace or vendor list changed while the CSV was loading. Review it and try again.');
    }
    const imported = vendorsFromCsv(text);
    await commitLedgerChange((data) => {
      data.ledgerVendors = normalizeLedgerVendors([...data.ledgerVendors, ...imported]);
    }, `${imported.length} vendor${imported.length === 1 ? '' : 's'} imported and verified.`, 'settings.edit');
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'The vendor CSV could not be imported.', true);
  }
}

function ledgerSelectedParty(data, selection) {
  if (!selection) return null;
  const separator = selection.indexOf(':');
  const type = selection.slice(0, separator);
  const id = selection.slice(separator + 1);
  if (separator < 1 || !id || !['customer', 'vendor'].includes(type)) throw new Error('Select a valid customer or vendor.');
  const party = (type === 'customer' ? data.customers : data.ledgerVendors).find((entry) => entry.id === id);
  if (!party) throw new Error('The selected customer or vendor no longer exists. Reconnect and select again.');
  return ledgerPartySnapshot(type, party);
}

function parsePaiseAmount(value) {
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(String(value).trim());
  if (!match) return null;
  const paise = Number(match[1]) * 100 + Number(`${match[2] || ''}00`.slice(0, 2));
  return Number.isSafeInteger(paise) && paise <= 100000000000 ? paise : null;
}

async function addLedgerJournal(form) {
  const values = new FormData(form);
  const date = String(values.get('date') || '');
  const currency = String(values.get('currency') || '');
  const description = String(values.get('description') || '').trim();
  const cashFlow = String(values.get('cashFlow') || '');
  const lines = [];
  const partySelections = [];
  for (const row of form.querySelectorAll('[data-ledger-line]')) {
    const accountId = row.querySelector('[name="accountId"]').value;
    const debitText = row.querySelector('[name="debit"]').value.trim();
    const creditText = row.querySelector('[name="credit"]').value.trim();
    const debit = debitText ? parsePaiseAmount(debitText) : 0;
    const credit = creditText ? parsePaiseAmount(creditText) : 0;
    if (debit === null || credit === null || (debit > 0) === (credit > 0)) {
      return showToast('Each journal line needs either a positive debit or a positive credit, with at most two decimal places.', true);
    }
    const selection = row.querySelector('[name="party"]').value;
    let party;
    try {
      party = ledgerSelectedParty(state, selection);
    } catch (error) {
      return showToast(error instanceof Error ? error.message : 'The selected party is invalid.', true);
    }
    partySelections.push(selection);
    lines.push({ accountId, amountCents: debit || -credit, ...(party ? { party } : {}) });
  }
  const journal = { id: makeId('journal'), date, currency, description, cashFlow, lines, at: new Date().toISOString(), ...currentActor() };
  try {
    normalizeLedgerJournals([journal], state.ledgerAccounts);
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'The journal is invalid.', true);
  }
  await commitLedgerChange((data) => {
    if (!data.ledgerEnabled) throw new Error('Activate the ledger first.');
    for (let index = 0; index < lines.length; index += 1) {
      if (JSON.stringify(ledgerSelectedParty(data, partySelections[index])) !== JSON.stringify(lines[index].party || null)) {
        throw new Error('A selected customer or vendor changed. Reconnect and review before posting.');
      }
    }
    data.ledgerJournals = normalizeLedgerJournals([...data.ledgerJournals, journal], data.ledgerAccounts);
  }, 'Journal posted and verified in Google Drive.');
}

function ledgerVendorForm(vendor = {}) {
  return `<form data-ledger-vendor-form class="form-grid form-grid-three">
    <input type="hidden" name="id" value="${escapeHtml(vendor.id || '')}">
    <label class="field-group"><span class="field-label">Vendor name</span><input class="form-control" name="name" maxlength="120" required value="${escapeHtml(vendor.name || '')}"></label>
    <label class="field-group"><span class="field-label">Phone</span><input class="form-control" name="phone" type="tel" maxlength="40" value="${escapeHtml(vendor.phone || '')}"></label>
    <label class="field-group"><span class="field-label">Email</span><input class="form-control" name="email" type="email" maxlength="180" value="${escapeHtml(vendor.email || '')}"></label>
    <label class="field-group form-span-2"><span class="field-label">Address</span><input class="form-control" name="address" maxlength="260" value="${escapeHtml(vendor.address || '')}"></label>
    <button class="button button-secondary" type="submit">${vendor.id ? 'Save vendor' : 'Add vendor'}</button>
  </form>`;
}

let settingsEditRecord = '';

function settingsRecordTable(kind, headers, records, cells, form, empty) {
  const canEdit = hasPermission('settings.edit');
  const columns = headers.length + (canEdit ? 1 : 0);
  const rows = records.map((record) => {
    const key = `${kind}:${record.id}`;
    const open = canEdit && settingsEditRecord === key;
    return `<tr${open ? ' class="record-open"' : ''}>${cells(record).map((cell, index) => `<td data-mobile-label="${escapeHtml(headers[index])}">${cell}</td>`).join('')}
      ${canEdit ? `<td><div class="table-actions"><button class="button ${open ? 'button-secondary' : 'button-primary'} button-small" type="button" data-action="settings-edit-record" data-record-key="${escapeHtml(key)}" aria-expanded="${open}">${open ? 'Close' : 'Edit'}</button></div></td>` : ''}</tr>
      ${open ? `<tr class="record-form-row"><td colspan="${columns}">${form(record)}</td></tr>` : ''}`;
  }).join('');
  return `<div class="report-table-wrap"><table class="project-invoice-table mobile-record-table record-table"><thead><tr>${headers.map((label) => `<th>${escapeHtml(label)}</th>`).join('')}${canEdit ? '<th></th>' : ''}</tr></thead>
    <tbody>${rows || `<tr><td colspan="${columns}">${empty}</td></tr>`}</tbody></table></div>`;
}

function renderVendorSettings() {
  const vendors = [...state.ledgerVendors].sort((a, b) => a.name.localeCompare(b.name));
  return `<section class="section-card"><div class="section-card-heading"><div><h2>Vendors · <strong class="record-total">${vendors.length}</strong></h2><p>Maintain vendors for project bills and payments. Financial ledger activation is not required. Changes do not rewrite recorded transactions.</p></div></div>
    <div class="section-card-body"><div class="print-actions">
      ${hasPermission('view.settings') ? '<button class="button button-secondary" type="button" data-action="export-vendors-csv">Export vendor list</button>' : ''}
      ${hasPermission('settings.edit') ? `<button class="button button-secondary" type="button" data-action="download-vendors-template">Download import template</button>
        <button class="button button-secondary" type="button" data-action="choose-vendors-csv">Import vendors CSV</button>
        <input id="vendorsCsvInput" type="file" accept=".csv,text/csv" data-vendor-import hidden>` : ''}
    </div><p class="field-help">Import adds new vendors only. Duplicate names are rejected; existing contacts and transactions are not changed. Use the template, remove its sample row, and import up to 2,000 vendors (2 MB).</p><h3>Add a vendor</h3>${ledgerVendorForm()}
    ${settingsRecordTable('vendor', ['Vendor', 'Phone', 'Email', 'Address'], vendors,
      (vendor) => [`<strong>${escapeHtml(vendor.name)}</strong>`, escapeHtml(vendor.phone || '—'), escapeHtml(vendor.email || '—'), escapeHtml(vendor.address || '—')],
      (vendor) => `<p class="record-form-title">Edit <strong>${escapeHtml(vendor.name)}</strong></p>${ledgerVendorForm(vendor)}`, 'No vendors yet.')}</div></section>`;
}

function expenseCategoryForm(entry = {}) {
  const heads = normalizeExpenseSubheads(state.settings.expenseSubheads);
  return `<form data-expense-category-form class="form-grid form-grid-three">
    <input type="hidden" name="id" value="${escapeHtml(entry.id || '')}">
    <label class="field-group"><span class="field-label">Ledger account name</span><input class="form-control" name="name" maxlength="80" required value="${escapeHtml(entry.name || '')}"></label>
    <label class="field-group"><span class="field-label">Account type</span>${entry.id
      ? `<input type="hidden" name="type" value="${escapeHtml(entry.type)}"><input class="form-control" readonly value="${escapeHtml(BOOK_ACCOUNT_TYPES.find(([type]) => type === entry.type)[1])}">`
      : `<select class="form-control" name="type">${BOOK_ACCOUNT_TYPES.map(([type, label]) => `<option value="${type}">${label}</option>`).join('')}</select>`}</label>
    ${!entry.id || entry.type === 'expense' ? `<label class="field-group"><span class="field-label">Expense sub-head${entry.id ? '' : ' (Expense accounts only)'}</span><select class="form-control" name="expenseSubheadId"><option value="">Unassigned</option>${entry.expenseSubheadId && !heads.some((head) => head.id === entry.expenseSubheadId) ? `<option value="${escapeHtml(entry.expenseSubheadId)}" selected>Missing sub-head — reconnect or choose another</option>` : ''}${heads.filter((head) => head.active || head.id === entry.expenseSubheadId).map((head) =>
    `<option value="${escapeHtml(head.id)}" ${head.id === entry.expenseSubheadId ? 'selected' : ''}>${escapeHtml(head.name)}${head.active ? '' : ' (disabled)'}</option>`).join('')}</select></label>` : ''}
    ${!entry.id || entry.type === 'asset' ? `<label class="field-group"><span class="field-label">Useful life in years${entry.id ? '' : ' (Asset accounts only)'}</span><input class="form-control" type="number" name="lifeYears" min="0" max="${BOOK_ASSET_MAX_LIFE_YEARS}" step="1" value="${entry.lifeYears ?? 0}"><span class="field-help">Cost is depreciated evenly over this many years. Use 0 for deposits or land, which do not lose value. Changes apply to new purchases.</span></label>` : ''}
    <label class="field-group"><span class="field-label">Availability</span><span><input type="checkbox" name="active" ${entry.active !== false ? 'checked' : ''}> Available for new entries</span></label>
    <button class="button button-secondary" type="submit">${entry.id ? 'Save ledger account' : 'Add ledger account'}</button>
  </form>`;
}

function expenseSubheadForm(entry = {}) {
  return `<form data-expense-subhead-form class="form-grid form-grid-three">
    <input type="hidden" name="id" value="${escapeHtml(entry.id || '')}">
    <label class="field-group"><span class="field-label">Expense sub-head name</span><input class="form-control" name="name" maxlength="80" required value="${escapeHtml(entry.name || '')}"></label>
    <label class="field-group"><span class="field-label">Availability</span><span><input type="checkbox" name="active" ${entry.active !== false ? 'checked' : ''}> Available for assignment</span></label>
    <button class="button button-secondary" type="submit">${entry.id ? 'Save sub-head' : 'Add sub-head'}</button>
  </form>`;
}

function renderExpenseCategorySettings() {
  const accounts = normalizeExpenseCategories(state.settings.expenseCategories);
  const heads = normalizeExpenseSubheads(state.settings.expenseSubheads);
  const headNames = new Map(heads.map((head) => [head.id, head.name]));
  return `<section class="section-card"><div class="section-card-heading"><div><h2>Ledger accounts</h2><p>Every ledger account is an Income, Expense, Liability or Asset account. Use your own names, such as Office rent (Expense), Consultation fees (Income), Bank loan (Liability) or Computers (Asset, 3 years). Asset accounts are for things the business owns and uses for years; their cost is depreciated over the useful life instead of being an expense. The type cannot change after the account is created.</p></div></div>
    <div class="section-card-body"><h3>Expense sub-heads</h3><p>Group Expense accounts in Profit &amp; loss. Changing an assignment or name also changes past reports; recorded entries and totals do not change. Disabled sub-heads retain their existing assignments.</p>
    ${expenseSubheadForm()}
    ${settingsRecordTable('expense-subhead', ['Sub-head', 'Status'], [...heads].sort((a, b) => a.name.localeCompare(b.name)),
      (head) => [`<strong>${escapeHtml(head.name)}</strong>`, `<span class="status-pill ${head.active ? 'status-paid' : 'status-unpaid'}">${head.active ? 'Active' : 'Disabled'}</span>`],
      (head) => `<p class="record-form-title">Edit <strong>${escapeHtml(head.name)}</strong></p>${expenseSubheadForm(head)}`, 'No expense sub-heads yet.')}
    <h3>Add a ledger account</h3>${expenseCategoryForm()}
    ${settingsRecordTable('ledger', ['Ledger account', 'Type', 'Useful life', 'Sub-head', 'Status'],
      [...accounts].sort((a, b) => BOOK_ACCOUNT_TYPES.findIndex(([type]) => type === a.type) - BOOK_ACCOUNT_TYPES.findIndex(([type]) => type === b.type) || a.name.localeCompare(b.name)),
      (entry) => [`<strong>${escapeHtml(entry.name)}</strong>`, escapeHtml(BOOK_ACCOUNT_TYPES.find(([type]) => type === entry.type)[1]),
        entry.type === 'asset' ? (entry.lifeYears ? `${entry.lifeYears} yr${entry.lifeYears === 1 ? '' : 's'}` : 'Not depreciated') : '—',
        entry.type === 'expense' ? escapeHtml(entry.expenseSubheadId ? headNames.get(entry.expenseSubheadId) || 'Missing sub-head' : 'Unassigned') : '—',
        `<span class="status-pill ${entry.active ? 'status-paid' : 'status-unpaid'}">${entry.active ? 'Active' : 'Disabled'}</span>`],
      (entry) => `<p class="record-form-title">Edit <strong>${escapeHtml(entry.name)}</strong></p>${expenseCategoryForm(entry)}`, 'No ledger accounts yet.')}
    <p class="field-help">Customer income, customer advances and vendor bills due are worked out automatically from invoices, project progress and vendor bills, so they do not need ledger accounts. Disabling an account keeps its history, and recorded entries keep the account name they were saved with.</p></div></section>`;
}

function saveExpenseSubhead(form) {
  if (!hasPermission('settings.edit')) return showToast('Only an Admin can configure expense sub-heads.', true);
  if (replacingHistory) return showToast('Wait for the workspace operation to finish before changing expense sub-heads.', true);
  if (!form.reportValidity()) return;
  const values = new FormData(form);
  let heads;
  try {
    const current = normalizeExpenseSubheads(state.settings.expenseSubheads);
    const id = String(values.get('id') || '');
    const existing = current.find((head) => head.id === id);
    if (id && !existing) throw new Error('This expense sub-head is unavailable. Reconnect and review Settings.');
    const entry = { id: id || makeId('expense-subhead'), name: String(values.get('name') || '').trim(),
      active: values.get('active') === 'on',
      updatedAt: new Date(Math.max(Date.now(), existing?.updatedAt ? Date.parse(existing.updatedAt) + 1 : 0)).toISOString() };
    heads = normalizeExpenseSubheads([...current.filter((head) => head.id !== entry.id), entry]);
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'Expense sub-heads could not be validated.', true);
  }
  const previous = state.settings;
  state.settings = { ...previous, expenseSubheads: heads, updatedAt: new Date().toISOString() };
  if (!saveState()) {
    state.settings = previous;
    return showToast('Expense sub-head changes could not be saved.', true);
  }
  settingsEditRecord = '';
  showView('settings', { syncDrive: false });
  showToast('Expense sub-head saved. Past reports use the current classification.');
}

function saveExpenseCategory(form) {
  if (!hasPermission('settings.edit')) return showToast('Only an Admin can configure ledger accounts.', true);
  if (replacingHistory) return showToast('Wait for the workspace operation to finish before changing ledger accounts.', true);
  if (!form.reportValidity()) return;
  const values = new FormData(form);
  let categories;
  try {
    const current = normalizeExpenseCategories(state.settings.expenseCategories);
    const id = String(values.get('id') || '');
    const existing = current.find((entry) => entry.id === id);
    if (id && !existing) throw new Error('This ledger account is unavailable. Reconnect and review Settings.');
    const type = String(values.get('type') || '');
    if (existing && existing.type !== type) throw new Error('An existing ledger account type cannot be changed. Add a new account instead.');
    const expenseSubheadId = String(values.get('expenseSubheadId') || '');
    if (expenseSubheadId) {
      const head = normalizeExpenseSubheads(state.settings.expenseSubheads).find((item) => item.id === expenseSubheadId);
      if (type !== 'expense' || !head || (!head.active && existing?.expenseSubheadId !== head.id)) {
        throw new Error('Choose an available expense sub-head for an Expense account.');
      }
    }
    const lifeYears = Number(values.get('lifeYears') || 0);
    if (type === 'asset' && (!Number.isInteger(lifeYears) || lifeYears < 0 || lifeYears > BOOK_ASSET_MAX_LIFE_YEARS)) {
      throw new Error(`Enter a useful life between 0 and ${BOOK_ASSET_MAX_LIFE_YEARS} whole years.`);
    }
    const entry = { id: id || makeId('ledger-account'), name: String(values.get('name') || '').trim(),
      type, active: values.get('active') === 'on', ...(expenseSubheadId ? { expenseSubheadId } : {}), ...(type === 'asset' ? { lifeYears } : {}),
      updatedAt: new Date(Math.max(Date.now(), existing?.updatedAt ? Date.parse(existing.updatedAt) + 1 : 0)).toISOString() };
    categories = normalizeExpenseCategories([...current.filter((item) => item.id !== entry.id), entry]);
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'Ledger accounts could not be validated.', true);
  }
  const previous = state.settings;
  state.settings = { ...previous, expenseCategories: categories, updatedAt: new Date().toISOString() };
  if (!saveState()) {
    state.settings = previous;
    return showToast('Ledger account changes could not be saved.', true);
  }
  settingsEditRecord = '';
  showView('settings', { syncDrive: false });
  showToast('Ledger accounts saved. Existing entries are unchanged; reports use current sub-heads.');
}

function ledgerLineMarkup(accounts) {
  const partyOptions = (type, parties) => parties.map((entry) => {
    const party = ledgerPartySnapshot(type, entry);
    return `<option value="${escapeHtml(`${type}:${party.id}`)}">${escapeHtml([party.name, party.phone || party.email].filter(Boolean).join(' - '))}</option>`;
  }).join('');
  return `<div class="ledger-line" data-ledger-line>
    <label class="field-group"><span class="field-label">Account</span><select class="form-control" name="accountId" required>${accounts.map((account) => `<option value="${escapeHtml(account.id)}">${escapeHtml(account.name)} (${escapeHtml(account.type)})</option>`).join('')}</select></label>
    <label class="field-group"><span class="field-label">Customer or vendor (optional)</span><select class="form-control" name="party"><option value="">No customer or vendor</option><optgroup label="Customers">${partyOptions('customer', state.customers)}</optgroup><optgroup label="Vendors">${partyOptions('vendor', state.ledgerVendors)}</optgroup></select></label>
    <label class="field-group"><span class="field-label">Debit</span><input class="form-control" name="debit" type="number" min="0" step="0.01" placeholder="0.00"></label>
    <label class="field-group"><span class="field-label">Credit</span><input class="form-control" name="credit" type="number" min="0" step="0.01" placeholder="0.00"></label>
    <button class="button button-quiet button-small" type="button" data-action="ledger-remove-line" aria-label="Remove journal line">Remove</button>
  </div>`;
}

function renderLedgerReports(report, currency) {
  const amount = (value) => money((value === 0 ? 0 : value) / 100, currency);
  const rows = (types, source, sign = 1) => report.accounts.filter((account) => types.includes(account.type))
    .map((account) => `<tr><td>${escapeHtml(account.name)}</td><td class="text-right">${amount(sign * source.get(account.id))}</td></tr>`).join('');
  const section = (title, body) => `<section class="section-card"><div class="section-card-heading"><div><h2>${title}</h2></div></div><div class="section-card-body"><div class="report-table-wrap"><table class="project-invoice-table"><tbody>${body}</tbody></table></div></div></section>`;
  const line = (label, value) => `<tr><td><strong>${label}</strong></td><td class="text-right"><strong>${amount(value)}</strong></td></tr>`;
  const profit = section(`Profit &amp; loss · ${escapeHtml(ledgerReportStart)} to ${escapeHtml(ledgerReportEnd)}`,
    `<tr><th colspan="2">Income</th></tr>${rows(['income'], report.period, -1)}${line('Total income', report.income)}
     <tr><th colspan="2">Expenses</th></tr>${rows(['expense'], report.period)}${line('Total expenses', report.expenses)}${line('Net profit / loss', report.profit)}`);
  const balance = section(`Balance sheet · as of ${escapeHtml(ledgerReportEnd)}`,
    `<tr><th colspan="2">Assets</th></tr>${rows(['cash', 'asset'], report.balances)}${line('Total assets', report.assets)}
     <tr><th colspan="2">Liabilities</th></tr>${rows(['liability'], report.balances, -1)}${line('Total liabilities', report.liabilities)}
     <tr><th colspan="2">Equity</th></tr>${rows(['equity'], report.balances, -1)}${line('Cumulative earnings', report.earnings)}${line('Total equity', report.equity)}${line('Liabilities and equity', report.liabilities + report.equity)}${line('Difference (should be zero)', report.assets - report.liabilities - report.equity)}`);
  const flowRows = LEDGER_CASH_FLOWS.map((type) => {
    const label = type[0].toUpperCase() + type.slice(1);
    const group = report.cashFlow[type];
    return `<tr><th colspan="2">${label} activities</th></tr>${line('Cash receipts', group.receipts)}${line('Cash payments', -group.payments)}${line(`Net ${type} cash flow`, group.receipts - group.payments)}`;
  }).join('');
  const flow = section(`Cash flow (direct) · ${escapeHtml(ledgerReportStart)} to ${escapeHtml(ledgerReportEnd)}`,
    `${line('Opening cash and bank', report.openingCash)}${flowRows}${line('Net cash movement', report.closingCash - report.openingCash)}${line('Closing cash and bank', report.closingCash)}`);
  return `<div class="settings-stack">${profit}${balance}${flow}</div>`;
}

function renderLedger() {
  if (!state.ledgerEnabled) return `<div class="page-heading"><div><p class="eyebrow">Accrual accounting</p><h1>Financial statements</h1><p>Chart of accounts, balanced journals and financial reports.</p></div></div>
    <section class="section-card"><div class="section-card-body">
      <p>Financial ledger: not active. Activate it to include all existing invoices and their payments automatically. Invoice revisions restate prior reports; posted invoices cannot be deleted. Manual cashbook entries do not feed the statements.</p>
      <p>Review undated payments before running statements. ${storageCopy('Update all installations and back up the shared Drive file first.', 'Back up the cloud workspace first.', 'Demo data is kept only in this browser tab.')}</p>
      ${hasPermission('settings.edit') && driveHistoryReady && navigator.onLine
        ? '<button class="button button-primary" type="button" data-action="ledger-activate">Activate financial ledger</button>'
        : `<p>${hasPermission('settings.edit') ? storageCopy('Connect to Google Drive to activate the financial ledger.', 'Connect to the cloud workspace to activate the financial ledger.', 'The financial ledger is unavailable while the demo cannot save changes.') : 'Ask an Admin to activate the financial ledger.'}</p>`}
    </div></section>`;
  const accounts = [...LEDGER_DEFAULT_ACCOUNTS, ...state.ledgerAccounts];
  const currency = ledgerReportCurrency || state.settings.currency;
  let reports;
  let automaticRows;
  try {
    reports = renderLedgerReports(ledgerStatements(state, currency, ledgerReportStart, ledgerReportEnd), currency);
    automaticRows = ledgerInvoiceJournals(state.invoices, currency).sort((a, b) => b.date.localeCompare(a.date))
      .map((entry) => `<tr><td>${escapeHtml(entry.date)}</td><td>${escapeHtml(hasPermission('view.invoiceDetails') ? entry.description : entry.cashFlow ? 'Invoice payment' : 'Invoice')}</td><td>${entry.lines.map((line) => `<div class="ledger-posted-line">${escapeHtml(accounts.find((account) => account.id === line.accountId).name)}: ${line.amountCents > 0 ? 'Dr' : 'Cr'} ${money(Math.abs(line.amountCents) / 100, currency)}</div>`).join('')}</td></tr>`).join('');
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'The statements could not be calculated.';
    reports = `<p class="report-notice" role="alert"><strong>Statements unavailable:</strong> ${escapeHtml(detail)}</p>`;
    automaticRows = `<tr><td colspan="3">Automatic postings unavailable: ${escapeHtml(detail)}</td></tr>`;
  }
  const currencies = (selected) => CURRENCY_OPTIONS.map(([code, label]) => `<option value="${escapeHtml(code)}" ${selected === code ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('');
  const partyDetails = (party) => `${escapeHtml(party.type === 'customer' ? 'Customer' : 'Vendor')}: ${[party.name, party.phone, party.email, party.address].filter(Boolean).map(escapeHtml).join('<br>')}`;
  const journalRows = state.ledgerJournals.filter((entry) => entry.currency === currency)
    .slice().sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at))
    .map((entry) => `<tr><td>${escapeHtml(entry.date)}</td><td>${escapeHtml(entry.description)}${entry.party ? `<br><span class="field-help">Journal-level party (previous format):<br>${partyDetails(entry.party)}</span>` : ''}</td><td>${entry.lines.map((line) => `<div class="ledger-posted-line">${escapeHtml(accounts.find((account) => account.id === line.accountId).name)}: ${line.amountCents > 0 ? 'Dr' : 'Cr'} ${money(Math.abs(line.amountCents) / 100, currency)}${line.party ? `<br><span class="field-help">${partyDetails(line.party)}</span>` : ''}</div>`).join('')}</td><td>${escapeHtml(entry.cashFlow || 'Non-cash')}</td></tr>`).join('');
  return `<div class="page-heading"><div><p class="eyebrow">Accrual accounting</p><h1>Financial statements</h1><p>Financial ledger: active. Balanced journals and automatic invoice postings, reported separately by currency.</p></div></div>
    <p class="report-notice">Invoice edits and payment changes restate past reports. Invoice tax posts to sales tax payable; receipts post to combined cash and bank. Manual cashbook entries and project estimates are not posted. This is not a GST return or tax filing.</p>
    <section class="section-card"><div class="section-card-heading"><div><h2>Report period</h2><p>Balance sheet is cumulative through the end date; profit and cash flow use the selected period.</p></div></div><div class="section-card-body">
      <form id="ledgerReportForm" data-period-form class="form-grid form-grid-three">
        <label class="field-group"><span class="field-label">Currency</span><select class="form-control" name="currency">${currencies(currency)}</select></label>
        ${reportPeriodFields({ preset: ledgerReportPreset, start: ledgerReportStart, end: ledgerReportEnd }, false)}
        <button class="button button-secondary" type="submit">Update statements</button>
      </form>
    </div></section>
    ${reports}
    ${hasPermission('accounting.edit') ? `<section class="section-card ledger-section"><div class="section-card-heading"><div><h2>Post journal</h2><p>Enter balanced debit and credit lines. Optionally select a customer or vendor for each line. For opening cash, choose Opening balance and select a report period starting after the opening date. Use separate journals for different cash-flow activities. Correct a posted journal with a reversing journal and then the correction.</p></div></div><div class="section-card-body">
      <form id="ledgerJournalForm">
        <div class="form-grid form-grid-three">
          <label class="field-group"><span class="field-label">Date</span><input class="form-control" name="date" type="date" value="${localDateString()}" required></label>
          <label class="field-group"><span class="field-label">Currency</span><select class="form-control" name="currency">${currencies(currency)}</select></label>
          <label class="field-group"><span class="field-label">Cash-flow activity</span><select class="form-control" name="cashFlow"><option value="">Not a cash movement</option><option value="operating">Operating</option><option value="investing">Investing</option><option value="financing">Financing</option><option value="opening">Opening balance</option></select></label>
          <label class="field-group form-span-2"><span class="field-label">Description</span><input class="form-control" name="description" maxlength="500" required></label>
        </div>
        <div id="ledgerLines">${ledgerLineMarkup(accounts)}${ledgerLineMarkup(accounts)}</div>
        <div class="accounting-form-actions"><button class="button button-secondary" type="button" data-action="ledger-add-line">Add line</button><button class="button button-primary" type="submit">Post journal</button></div>
      </form>
    </div></section>` : ''}
    <section class="section-card ledger-section"><div class="section-card-heading"><div><h2>Automatic invoice postings · ${escapeHtml(currency)}</h2><p>All dates; calculated from current invoices and payments, not separate stored journals.</p></div></div><div class="section-card-body"><div class="report-table-wrap"><table class="project-invoice-table"><thead><tr><th>Date</th><th>Description</th><th>Account lines</th></tr></thead><tbody>${automaticRows || '<tr><td colspan="3">No invoice postings in this currency.</td></tr>'}</tbody></table></div></div></section>
    <section class="section-card ledger-section"><div class="section-card-heading"><div><h2>Posted manual journals · ${escapeHtml(currency)}</h2><p>All dates; manual journals only.</p></div></div><div class="section-card-body"><div class="report-table-wrap"><table class="project-invoice-table"><thead><tr><th>Date</th><th>Description</th><th>Lines and parties at posting</th><th>Cash flow</th></tr></thead><tbody>${journalRows || '<tr><td colspan="4">No manual journals in this currency.</td></tr>'}</tbody></table></div></div></section>`;
}

function renderAccountingSettings(page) {
  if (!driveHistoryReady || !navigator.onLine) return `<p class="report-notice">${storageCopy('Connect to Google Drive to manage the financial ledger and vendors.', 'Connect to the cloud workspace to manage the financial ledger and vendors.', 'The financial ledger and vendors are unavailable while the demo cannot save changes.')}</p>`;
  if (!state.ledgerEnabled) return `<section class="section-card"><div class="section-card-heading"><div><h2>Activate financial ledger</h2></div></div><div class="section-card-body">
    <p>Activation includes all existing invoices and payments. Invoice revisions restate prior reports, and posted invoices cannot be deleted. Manual cashbook entries do not feed the statements. ${storageCopy('Update all installations and back up Drive first.', 'Back up the cloud workspace first.', 'Demo data is kept only in this browser tab.')}</p>
    <button class="button button-primary" type="button" data-action="ledger-activate">Activate financial ledger</button>
  </div></section>`;
  if (page === 'vendors') return `<section class="section-card"><div class="section-card-heading"><div><h2>Vendors</h2><p>Changes do not alter posted journals.</p></div></div><div class="section-card-body">
    ${state.ledgerVendors.length ? state.ledgerVendors.map((vendor) => `<details><summary>${escapeHtml([vendor.name, vendor.phone || vendor.email].filter(Boolean).join(' - '))}</summary>${ledgerVendorForm(vendor)}</details>`).join('') : '<p>No vendors yet.</p>'}
    <details><summary class="button button-secondary">+ Add vendor</summary>${ledgerVendorForm()}</details>
  </div></section>`;
  const accounts = [...LEDGER_DEFAULT_ACCOUNTS, ...state.ledgerAccounts];
  return `<section class="section-card"><div class="section-card-heading"><div><h2>Chart of accounts</h2><p>Financial ledger: active. Account types cannot be changed after creation. Cash and bank is a single combined account.</p></div></div><div class="section-card-body">
    <div class="report-table-wrap"><table class="project-invoice-table"><thead><tr><th>Account</th><th>Type</th></tr></thead><tbody>${accounts.map((account) => `<tr><td>${escapeHtml(account.name)}</td><td>${escapeHtml(account.type)}</td></tr>`).join('')}</tbody></table></div>
    <form id="ledgerAccountForm" class="ledger-account-form"><label class="field-group"><span class="field-label">Account name</span><input class="form-control" name="name" maxlength="100" required></label><label class="field-group"><span class="field-label">Type</span><select class="form-control" name="type">${LEDGER_TYPES.map((type) => `<option value="${type}">${type[0].toUpperCase() + type.slice(1)}</option>`).join('')}</select></label><button class="button button-secondary" type="submit">Add account</button></form>
  </div></section>`;
}

function renderAccounting() {
  return `<div class="accounting-tabs" aria-label="Accounting sections">
    <button class="button ${accountingTab === 'ledger' ? 'button-primary' : 'button-secondary'}" type="button" data-action="ledger-open">Financial statements</button>
    <button class="button ${accountingTab === 'cashbook' ? 'button-primary' : 'button-secondary'}" type="button" data-action="cashbook-open">Separate cashbook</button>
  </div>${accountingTab === 'ledger' ? renderLedger() : renderCashbook()}`;
}

function renderCashbook() {
  let invoicePayments;
  let entries;
  let totals;
  try {
    invoicePayments = cashbookInvoicePayments(state.invoices, state.settings.currency);
    entries = [...state.accountingEntries, ...invoicePayments]
      .filter((entry) => dateInReportPeriod(entry.date, cashbookPeriod))
      .sort((first, second) => second.date.localeCompare(first.date) || second.updatedAt.localeCompare(first.updatedAt));
    totals = accountingTotals(entries);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'The cashbook could not be calculated.';
    return `<div class="page-heading"><div><h1>Accounting</h1></div></div><p class="report-notice" role="alert"><strong>Cashbook unavailable:</strong> ${escapeHtml(detail)}</p>`;
  }
  const missingDates = invoicePayments.filter((entry) => !validAccountingDate(entry.date)).length;
  const editing = state.accountingEntries.find((entry) => entry.id === editingAccountingEntryId);
  const categoryOptions = Object.entries(ACCOUNTING_CATEGORIES)
    .flatMap(([, categories]) => categories)
    .map((category) => `<option value="${escapeHtml(category)}" ${editing?.category === category ? 'selected' : ''}>${escapeHtml(category)}</option>`)
    .join('');
  const rows = entries.map((entry) => `<tr>
      <td>${escapeHtml(validAccountingDate(entry.date) ? entry.date : 'Not recorded')}</td>
      <td><span class="accounting-entry-type ${entry.type}">${entry.type === 'income' ? 'Income' : 'Expense'}</span></td>
      <td><strong>${escapeHtml(entry.category)}</strong><span class="accounting-entry-detail">${escapeHtml(entry.description)}</span></td>
      <td>${escapeHtml(entry.party || '—')}</td>
      <td>${escapeHtml([entry.paymentMethod, entry.reference ? `Ref: ${entry.reference}` : ''].filter(Boolean).join(' · ') || '—')}</td>
      <td class="text-right ${entry.type === 'income' ? 'accounting-income' : 'accounting-expense'}">${entry.type === 'income' ? '+' : '−'}${money(entry.amountCents / 100)}</td>
      <td>${entry.automatic ? '<span class="field-help">Managed on invoice</span>' : hasPermission('accounting.edit') ? `<div class="table-actions"><button class="table-action" type="button" data-action="accounting-edit" data-entry-id="${escapeHtml(entry.id)}">Edit</button><button class="table-action" type="button" data-action="accounting-delete" data-entry-id="${escapeHtml(entry.id)}">Delete</button></div>` : ''}</td>
    </tr>`).join('');
  const formMarkup = hasPermission('accounting.edit') ? `<section class="section-card">
      <div class="section-card-heading"><div><h2>${editing ? 'Edit cashbook entry' : 'Add cashbook entry'}</h2><p>Record other money received or paid. Do not enter invoice payments again.</p></div></div>
      <div class="section-card-body">
        <form id="accountingForm">
          <input type="hidden" name="entryId" value="${escapeHtml(editing?.id || '')}">
          <div class="form-grid form-grid-three">
            <label class="field-group"><span class="field-label">Entry type</span><select class="form-control" name="type" required><option value="income" ${editing?.type === 'income' ? 'selected' : ''}>Income</option><option value="expense" ${editing?.type === 'expense' ? 'selected' : ''}>Expense</option></select></label>
            <label class="field-group"><span class="field-label">Date</span><input class="form-control" name="date" type="date" required value="${escapeHtml(editing?.date || localDateString())}"></label>
            <label class="field-group"><span class="field-label">Category</span><select class="form-control" name="category" required>${categoryOptions}</select></label>
            <label class="field-group"><span class="field-label">Amount (${escapeHtml(state.settings.currency)})</span><input class="form-control" name="amount" type="number" min="0.01" max="1000000000" step="0.01" required value="${editing ? (editing.amountCents / 100).toFixed(2) : ''}" placeholder="0.00"></label>
            <label class="field-group"><span class="field-label">Paid by / received from</span><input class="form-control" name="party" maxlength="160" value="${escapeHtml(editing?.party || '')}" placeholder="Customer, supplier, or employee"></label>
            <label class="field-group"><span class="field-label">Payment method</span><input class="form-control" name="paymentMethod" maxlength="40" value="${escapeHtml(editing?.paymentMethod || '')}" placeholder="Cash, bank transfer, UPI..."></label>
            <label class="field-group form-span-2"><span class="field-label">Description</span><input class="form-control" name="description" maxlength="500" required value="${escapeHtml(editing?.description || '')}" placeholder="What was received or paid for?"></label>
            <label class="field-group"><span class="field-label">Reference (optional)</span><input class="form-control" name="reference" maxlength="100" value="${escapeHtml(editing?.reference || '')}" placeholder="Receipt or transaction number"></label>
          </div>
          <div class="accounting-form-actions"><button class="button button-primary" type="submit">${editing ? 'Save changes' : 'Add entry'}</button>${editing ? '<button class="button button-secondary" type="button" data-action="accounting-cancel">Cancel</button>' : ''}</div>
        </form>
      </div>
    </section>` : '';
  return `<div class="page-heading"><div><p class="eyebrow">Cashbook</p><h1>Accounting</h1><p>Track day-to-day income and expenses in ${escapeHtml(state.settings.currency)}.</p></div></div>
    <p class="report-notice">Invoice payments in ${escapeHtml(state.settings.currency)} are included automatically alongside manual entries. Remove any manual copies of invoice payments to avoid double-counting. Edit or delete automatic receipts on the invoice. Other currencies are not converted. Manual cashbook entries do not feed financial statements; project estimates are separate. This is not a tax or double-entry accounting system.</p>
    <section class="section-card"><div class="section-card-body"><form id="cashbookPeriodForm" data-period-form class="form-grid form-grid-three">${reportPeriodFields(cashbookPeriod)}<button class="button button-secondary" type="submit">Update cashbook</button></form></div></section>
    ${missingDates ? `<p class="report-notice">${missingDates} invoice payment${missingDates === 1 ? '' : 's'} without a valid date ${cashbookPeriod.preset === 'all' ? 'included under All dates' : 'excluded from this period'}. Correct payment dates on the invoices before relying on dated reports.</p>` : ''}
    <div class="stat-grid">
      <article class="stat-card"><div class="stat-icon green" aria-hidden="true">↗</div><div class="stat-copy"><div class="stat-label">Income</div><div class="stat-value">${money(totals.incomeCents / 100)}</div><div class="stat-detail">${cashbookPeriod.preset === 'all' ? 'All dates' : `${escapeHtml(cashbookPeriod.start)} to ${escapeHtml(cashbookPeriod.end)}`}</div></div></article>
      <article class="stat-card"><div class="stat-icon" aria-hidden="true">↙</div><div class="stat-copy"><div class="stat-label">Expenses</div><div class="stat-value">${money(totals.expenseCents / 100)}</div><div class="stat-detail">${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}</div></div></article>
      <article class="stat-card"><div class="stat-icon ${totals.netCents >= 0 ? 'green' : ''}" aria-hidden="true">=</div><div class="stat-copy"><div class="stat-label">Net movement</div><div class="stat-value">${money(totals.netCents / 100)}</div><div class="stat-detail">Income minus expenses</div></div></article>
    </div>
    ${formMarkup}
    <section class="section-card accounting-ledger">
      <div class="section-card-heading"><div><h2>Transaction ledger</h2><p>${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}${cashbookPeriod.preset === 'all' ? ' · all dates' : ` · ${escapeHtml(cashbookPeriod.start)} to ${escapeHtml(cashbookPeriod.end)}`}</p></div></div>
      <div class="section-card-body"><div class="report-table-wrap"><table class="project-invoice-table">
        <thead><tr><th>Date</th><th>Type</th><th>Category / description</th><th>Party</th><th>Method / reference</th><th class="text-right">Amount</th><th></th></tr></thead>
        <tbody>${rows || `<tr><td colspan="7">No cashbook entries ${cashbookPeriod.preset === 'all' ? 'yet' : 'for this period'}.</td></tr>`}</tbody>
      </table></div></div>
    </section>`;
}

function bookkeepingPaymentAccount(book, id) {
  return id === BOOK_OWNER_ACCOUNT_ID ? { id, name: BOOK_OWNER_MODE, openingDate: book.openingDate }
    : book.accounts.find((account) => account.id === id);
}

function bookkeepingAccountOptions(book, selected = '', allowOwner = true) {
  const accounts = allowOwner ? [...book.accounts, bookkeepingPaymentAccount(book, BOOK_OWNER_ACCOUNT_ID)] : book.accounts;
  return `<option value="">Choose account</option>${accounts.map((account) =>
    `<option value="${escapeHtml(account.id)}" ${selected === account.id ? 'selected' : ''}>${escapeHtml(account.name)}</option>`
  ).join('')}`;
}

// The receiving account of an invoice payment is kept as a bookkeeping allocation entry.
function invoicePaymentBook(invoice) {
  const book = normalizeBookkeeping(state.bookkeeping);
  return book && invoice.snapshot.companyDetails.currency === book.currency ? book : null;
}

function invoicePaymentAccountId(book, invoiceId, paymentId) {
  const voided = new Set(book.entries.filter((entry) => entry.type === 'void').map((entry) => entry.targetId));
  const allocation = book.entries.filter((entry) => entry.type === 'allocation' && !voided.has(entry.id)
    && entry.invoiceId === invoiceId && entry.paymentId === paymentId).at(-1);
  return allocation?.accountId || '';
}

function invoicePaymentAccountField(invoice, selected = '') {
  const book = invoicePaymentBook(invoice);
  if (!book || !hasPermission('accounting.edit')) return '';
  return `<label class="field-group" ${selected === BOOK_OWNER_ACCOUNT_ID ? 'hidden' : ''}><span class="field-label">Received in account</span><select class="form-control" name="accountId" ${selected === BOOK_OWNER_ACCOUNT_ID ? 'disabled' : ''} data-opening-date="${escapeHtml(book.openingDate)}">${bookkeepingAccountOptions(book, selected)}</select></label>`;
}

function updateOwnerPaymentSelection(form, changed) {
  const mode = form.querySelector('[name="mode"]');
  const account = form.querySelector('[name="accountId"]');
  if (!mode || !account) return;
  if (changed === account && account.value === BOOK_OWNER_ACCOUNT_ID) mode.value = BOOK_OWNER_MODE;
  const owner = mode.value === BOOK_OWNER_MODE;
  if (owner) account.value = BOOK_OWNER_ACCOUNT_ID;
  else if (account.value === BOOK_OWNER_ACCOUNT_ID) account.value = '';
  account.disabled = owner;
  account.closest('.field-group').hidden = owner;
}

// Returns the bookkeeping to save with the payment, or null when the account is unchanged or not tracked.
function bookWithInvoicePaymentAccount(invoice, payment, accountId, sourceId = '') {
  const book = invoicePaymentBook(invoice);
  if (!book || !hasPermission('accounting.edit') || !validAccountingDate(payment.date) || payment.date < book.openingDate) return null;
  if (payment.mode === BOOK_OWNER_MODE) accountId = BOOK_OWNER_ACCOUNT_ID;
  else if (accountId === BOOK_OWNER_ACCOUNT_ID) throw new Error('Choose Owner account as the payment mode, or select a business account.');
  const account = bookkeepingPaymentAccount(book, accountId);
  if (!account) throw new Error('Choose the account the payment was received in.');
  if (payment.date < (account.openingDate || book.openingDate)) throw new Error(`The payment date cannot be before the ${account.name} opening date.`);
  if (invoicePaymentAccountId(book, invoice.id, payment.id) === accountId) return null;
  const voided = new Set(book.entries.filter((entry) => entry.type === 'void').map((entry) => entry.targetId));
  const previous = book.entries.filter((entry) => entry.type === 'allocation' && !voided.has(entry.id)
    && entry.invoiceId === invoice.id && entry.paymentId === payment.id);
  const replaced = previous.map((entry) => bookkeepingEntry('void', { targetId: entry.id }));
  // Keep the WhatsApp source link when the account is corrected, so the message still shows as booked.
  const source = sourceId || previous.map((entry) => entry.sourceId).find(Boolean) || '';
  return normalizeBookkeeping({ ...book, entries: [...book.entries, ...replaced,
    bookkeepingEntry('allocation', { accountId, invoiceId: invoice.id, paymentId: payment.id, sourceId: source })] });
}

async function saveBankConfiguration(form) {
  if (currentRole() !== 'admin' || !hasPermission('*')) return showToast('Only an Admin can manage bank accounts and opening balances.', true);
  if (!form.reportValidity()) return;
  const values = new FormData(form);
  const id = String(values.get('accountId') || '');
  const name = String(values.get('name') || '').trim();
  const book = normalizeBookkeeping(state.bookkeeping);
  const existing = book?.accounts.find((account) => account.id === id);
  if (!book || (id && !existing)) return showToast('The account is unavailable. Reconnect and try again.', true);
  let openingCents;
  try {
    openingCents = bookkeepingAmount(String(values.get('openingBalance') || ''), true);
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'Enter a valid opening balance.', true);
  }
  const openingDate = existing ? (existing.openingDate || book.openingDate) : String(values.get('openingDate') || '');
  if (!name || name.length > 100 || !validAccountingDate(openingDate) || openingDate < book.openingDate || openingDate > localDateString()) {
    return showToast('Enter an account name and a valid opening date between the bookkeeping start and today.', true);
  }
  if (book.accounts.some((account) => account.id !== id && account.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())) {
    return showToast('An account with that name already exists.', true);
  }
  if (existing && existing.name === name && existing.openingCents === openingCents) return showToast('No account changes to save.');
  if (existing && existing.openingCents !== openingCents && !window.confirm(`Change the opening balance for ${existing.name}? Past and current balance reports will be recalculated. This does not change transactions.`)) return;
  const expected = JSON.stringify({ ...book, entries: [] });
  const accountId = id || makeId('bank');
  await commitLedgerChange((data) => {
    if (roleForSettings(data.settings) !== 'admin') throw new Error('Your Admin role changed. Reconnect before saving.');
    const latest = normalizeBookkeeping(data.bookkeeping);
    if (!latest || JSON.stringify({ ...latest, entries: [] }) !== expected) {
      throw new Error('Bank settings changed elsewhere. Reconnect and review them before saving.');
    }
    const account = existing
      ? { ...existing, name, openingCents }
      : { id: accountId, name, openingCents, openingDate };
    data.bookkeeping = normalizeBookkeeping({ ...latest, accounts: existing
      ? latest.accounts.map((item) => item.id === id ? account : item)
      : [...latest.accounts, account] });
    const label = existing
      ? `Account ${existing.name} → ${name}; opening balance ${money(existing.openingCents / 100, book.currency)} → ${money(openingCents / 100, book.currency)}`
      : `Bank ${name}; opening balance ${money(openingCents / 100, book.currency)} on ${openingDate}`;
    data.activityLog = [{ id: makeId('activity'), action: existing ? 'updated' : 'created',
      entityType: 'bookkeeping-account', entityId: accountId, label, ...currentActor(), at: new Date().toISOString() },
    ...data.activityLog].slice(0, 500);
  }, 'Bank settings saved and verified.', '*');
}

function bookkeepingEntry(type, values = {}) {
  return {
    id: makeId('book'), type, date: values.date || localDateString(), createdAt: new Date().toISOString(),
    accountId: values.accountId || '', toAccountId: values.toAccountId || '', billId: values.billId || '',
    invoiceId: values.invoiceId || '', paymentId: values.paymentId || '', targetId: values.targetId || '',
    party: values.party || '', description: values.description || '', amountCents: values.amountCents || 0,
    ...(values.vendorId !== undefined ? { vendorId: values.vendorId } : {}),
    ...(values.projectId !== undefined ? { projectId: values.projectId, projectName: values.projectName || '' } : {}),
    ...(values.expenseCategoryId !== undefined ? { expenseCategoryId: values.expenseCategoryId, expenseCategoryName: values.expenseCategoryName } : {}),
    ...(values.ledgerAccountId !== undefined ? { ledgerAccountId: values.ledgerAccountId, ledgerAccountName: values.ledgerAccountName } : {}),
    ...(values.lifeMonths !== undefined ? { lifeMonths: values.lifeMonths } : {}),
    ...(values.assetId !== undefined ? { assetId: values.assetId } : {}),
    ...(values.sourceId ? { sourceId: values.sourceId } : {})
  };
}

let bookkeepingSellAssetId = '';

function updateBookkeepingAssetPurchaseDate(form) {
  const date = form.querySelector('[name="date"]');
  const account = form.querySelector('[name="accountId"]');
  if (!date || !account) return;
  const openingDate = form.dataset.openingDate;
  if (!validAccountingDate(openingDate)) return;
  const lastOwnedDate = new Date(`${openingDate}T12:00:00`);
  lastOwnedDate.setDate(lastOwnedDate.getDate() - 1);
  date.max = account.value ? localDateString() : localDateString(lastOwnedDate);
}

function saveBookkeepingAsset(form) {
  if (!hasPermission('accounting.edit') || !driveHistoryReady || !navigator.onLine) {
    return showToast('A connected bookkeeping editor is required.', true);
  }
  if (!form.reportValidity()) return;
  const values = new FormData(form);
  const read = (key) => String(values.get(key) || '').trim();
  try {
    const book = normalizeBookkeeping(state.bookkeeping);
    if (!book) throw new Error('Set up opening balances first.');
    const type = form.dataset.bookkeepingAsset;
    const date = read('date');
    const description = read('description');
    const party = read('party');
    if (!validAccountingDate(date) || date > localDateString()) throw new Error('Choose a valid date that is not in the future.');
    if (party.length > 160 || description.length > 500) throw new Error('The name or description is too long.');
    const accountId = read('accountId');
    const account = bookkeepingPaymentAccount(book, accountId);
    if (accountId && !account) throw new Error('Choose a valid bank or cash account.');
    if (account && date < (account.openingDate || book.openingDate)) throw new Error('The date cannot be before the selected account opening date.');
    const voided = new Set(book.entries.filter((item) => item.type === 'void').map((item) => item.targetId));
    let entry;
    if (type === 'buy') {
      const ledger = normalizeExpenseCategories(state.settings.expenseCategories)
        .find((item) => item.id === read('ledgerAccountId') && item.active && item.type === 'asset');
      if (!ledger) throw new Error('Choose an available Asset ledger account. An Admin adds them in Settings.');
      if (date >= book.openingDate && !account) throw new Error(`For an asset owned before opening (no payment), enter its original purchase date before ${book.openingDate}. For a later purchase, choose the bank or cash account it was paid from.`);
      if (date < book.openingDate && account) throw new Error('Assets owned before the opening date were paid for earlier; choose "Owned before opening date".');
      entry = bookkeepingEntry('asset-buy', { date, accountId, party, description: description || ledger.name, amountCents: bookkeepingAmount(read('amount')),
        ledgerAccountId: ledger.id, ledgerAccountName: ledger.name, lifeMonths: (ledger.lifeYears || 0) * 12 });
    } else {
      const asset = book.entries.find((item) => item.id === read('assetId') && item.type === 'asset-buy' && !voided.has(item.id));
      if (!asset) throw new Error('This asset is unavailable.');
      if (book.entries.some((item) => item.type === 'asset-sell' && item.assetId === asset.id && !voided.has(item.id))) {
        throw new Error('This asset is already sold or written off.');
      }
      if (date < asset.date || date < book.openingDate) throw new Error('The sale date must be on or after the purchase date and the opening date.');
      const amountCents = bookkeepingAmount(read('amount') || '0', true);
      if (amountCents > 0 && !account) throw new Error('Choose the bank or cash account that received the sale money.');
      entry = bookkeepingEntry('asset-sell', { date, accountId: amountCents > 0 ? accountId : '', party, amountCents, assetId: asset.id,
        description: description || (amountCents ? `Sold: ${asset.description}` : `Written off: ${asset.description}`),
        ledgerAccountId: asset.ledgerAccountId, ledgerAccountName: asset.ledgerAccountName });
    }
    const pending = bookkeepingSellAssetId;
    bookkeepingSellAssetId = '';
    const saved = saveBookkeeping({ ...book, entries: [...book.entries, entry] },
      type === 'buy' ? 'Asset purchase recorded.' : entry.amountCents ? 'Asset sale recorded.' : 'Asset written off.');
    if (!saved) bookkeepingSellAssetId = pending;
    return saved;
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'The asset entry could not be saved.', true);
  }
}

// Reserved bucket for vendor debts from projects that predate the app, so no dummy customer/invoice/project is needed.
// These bills are prior-period costs: balance-sheet liabilities that never enter profit & loss.
const OLD_DUES_PROJECT = { id: 'old-project-dues', name: 'Old projects – pending dues' };

function bookkeepingVendorProject(read, bill = null) {
  const vendorId = bill?.vendorId || read('vendorId');
  const oldDues = !bill && read('oldDues') === 'on';
  const projectId = bill?.projectId || (oldDues ? OLD_DUES_PROJECT.id : read('projectId'));
  const vendor = state.ledgerVendors.find((entry) => entry.id === vendorId);
  const project = oldDues ? OLD_DUES_PROJECT : state.projects.find((entry) => entry.id === projectId);
  if (!vendor) throw new Error('Choose a vendor from Settings before recording a vendor bill or payment.');
  if (!project && !bill?.projectId) throw new Error('Choose a project for this vendor bill or payment. Use Office expense for office costs.');
  return { vendorId, projectId, projectName: bill?.projectName || project?.name || 'Removed project', party: bill?.vendorId ? bill.party : vendor.name };
}

function bookkeepingVendorProjectFields(bill = {}, disabled = false) {
  const selector = (name, label, items, selected) => `<label class="field-group"><span class="field-label">${label}</span>
    ${selected ? `<input type="hidden" name="${name}" value="${escapeHtml(selected)}"><input class="form-control" readonly value="${escapeHtml(name === 'vendorId' ? bill.party : bill.projectName || 'Linked project')}">`
      : `<select class="form-control" name="${name}" required ${disabled ? 'disabled' : ''}><option value="">Choose ${label.toLowerCase()}</option>${items.map((entry) => `<option value="${escapeHtml(entry.id)}">${escapeHtml(entry.name)}</option>`).join('')}</select>`}</label>`;
  return selector('vendorId', 'Vendor', state.ledgerVendors, bill.vendorId)
    + selector('projectId', 'Project', state.projects, bill.projectId);
}

function saveBookkeeping(next, message) {
  const previous = state.bookkeeping;
  state.bookkeeping = normalizeBookkeeping(next);
  if (!saveState() || !driveHistoryReady) {
    state.bookkeeping = previous;
    return false;
  }
  showView(currentView === 'settings' && settingsPage === 'bookkeeping' ? 'settings' : 'bookkeeping', { syncDrive: false });
  showToast(`${message} ${storageCopy('Waiting for the cloud save.', 'Waiting for the cloud save.', 'Changes are saved in this demo tab.')}`);
  return true;
}

// Builds a validated money entry (transfer, vendor bill payment, ledger entry or owner money) from form-style values.
function bookkeepingEntryFromValues(book, type, read) {
  const accountId = read('accountId');
  const account = bookkeepingPaymentAccount(book, accountId);
  if (!account) throw new Error('Choose a valid account.');
  if (accountId === BOOK_OWNER_ACCOUNT_ID && ['transfer', 'owner-in', 'owner-out'].includes(type)) {
    throw new Error('Choose a business bank or cash account for transfers and manual owner contributions or withdrawals.');
  }
  let entry;
  const date = read('date');
  if (!validAccountingDate(date) || date < book.openingDate) throw new Error('Choose a valid date on or after the opening date.');
  if (date < (account.openingDate || book.openingDate)) throw new Error('The transaction date cannot be before the selected account opening date.');
  const amountCents = bookkeepingAmount(read('amount'));
  const party = read('party');
  const description = read('description');
  if (party.length > 160 || description.length > 500) throw new Error('The name or description is too long.');
  if (type === 'transfer') {
    const toAccountId = read('toAccountId');
    const destination = book.accounts.find((item) => item.id === toAccountId);
    if (!destination || accountId === toAccountId) throw new Error('Choose two different accounts.');
    if (date < (destination.openingDate || book.openingDate)) throw new Error('The transaction date cannot be before the destination account opening date.');
    entry = bookkeepingEntry(type, { date, amountCents, accountId, toAccountId, description });
  } else if (type === 'vendor-payment') {
    const billId = read('billId');
    const voided = new Set(book.entries.filter((item) => item.type === 'void').map((item) => item.targetId));
    const bill = book.entries.find((item) => item.id === billId && item.type === 'bill' && !voided.has(item.id));
    if (!bill || date < bill.date) throw new Error('Choose an existing bill and a payment date on or after its date.');
    const paid = book.entries.filter((item) => item.type === 'vendor-payment' && item.billId === billId && !voided.has(item.id))
      .reduce((sum, item) => sum + item.amountCents, 0);
    if (!Number.isSafeInteger(paid) || amountCents > bill.amountCents - paid) throw new Error('The payment exceeds the unpaid bill amount.');
    entry = bookkeepingEntry(type, { date, amountCents, accountId, billId, description, ...bookkeepingVendorProject(read, bill) });
  } else if (type === 'entry') {
    // One simple form records any expense, income or liability against a configured ledger account.
    const kind = read('entryKind');
    const ledger = normalizeExpenseCategories(state.settings.expenseCategories)
      .find((item) => item.id === read('ledgerAccountId') && item.active);
    if (!BOOK_LEDGER_ENTRY_TYPES.includes(kind) || !ledger || ledger.type !== kind.split('-')[0]) {
      throw new Error('Choose an available ledger account of this type. An Admin adds ledger accounts in Settings.');
    }
    const vendor = kind === 'expense' ? state.ledgerVendors.find((item) => item.id === read('vendorId')) : null;
    const project = kind === 'expense' ? state.projects.find((item) => item.id === read('projectId')) : null;
    if (kind === 'expense' && ((read('vendorId') && !vendor) || (read('projectId') && !project))) {
      throw new Error('The selected vendor or project is unavailable.');
    }
    entry = bookkeepingEntry(kind, { date, amountCents, accountId, party: party || vendor?.name || '', description,
      ledgerAccountId: ledger.id, ledgerAccountName: ledger.name,
      ...(vendor ? { vendorId: vendor.id } : {}), ...(project ? { projectId: project.id, projectName: project.name } : {}) });
  } else if (['owner-in', 'owner-out'].includes(type)) {
    if (!party) throw new Error('Enter the owner name.');
    entry = bookkeepingEntry(type, { date, amountCents, accountId, party, description });
  } else {
    throw new Error('This bookkeeping entry is not supported.');
  }
  return entry;
}

function submitBookkeeping(form) {
  if (!hasPermission('accounting.edit') || !driveHistoryReady || !navigator.onLine) {
    return showToast('A connected bookkeeping editor is required.', true);
  }
  if (!form.reportValidity()) return;
  const values = new FormData(form);
  const read = (key) => String(values.get(key) || '').trim();
  try {
    const type = form.dataset.bookkeepingForm;
    if (type === 'setup') {
      if (state.bookkeeping) throw new Error('Bookkeeping is already set up.');
      const openingDate = read('openingDate');
      if (!validAccountingDate(openingDate) || openingDate > localDateString()) throw new Error('Choose a valid opening date that is not in the future.');
      const accounts = ['bank1', 'bank2', 'cash'].map((id) => ({
        id, name: read(`${id}Name`), openingCents: bookkeepingAmount(read(`${id}Balance`), true)
      }));
      if (accounts.some((account) => !account.name || account.name.length > 100)
        || new Set(accounts.map((account) => account.name.toLocaleLowerCase())).size !== 3) {
        throw new Error('Enter three different account names.');
      }
      return saveBookkeeping({ version: 1, openingDate, currency: state.settings.currency, accounts, entries: [] }, 'Opening balances recorded.');
    }
    const book = normalizeBookkeeping(state.bookkeeping);
    if (!book) throw new Error('Set up opening balances first.');
    const accountId = read('accountId');
    const account = type === 'allocation' ? book.accounts.find((item) => item.id === accountId) : bookkeepingPaymentAccount(book, accountId);
    if (!account) throw new Error('Choose a valid account.');
    let entry;
    let replacedAllocations = [];
    if (type === 'allocation') {
      const invoiceId = read('invoiceId');
      const paymentId = read('paymentId');
      const invoice = state.invoices.find((item) => item.id === invoiceId);
      const payment = invoice?.payments.find((item) => item.id === paymentId);
      if (!payment || invoice.snapshot.companyDetails.currency !== book.currency) throw new Error('The invoice payment is unavailable in this bookkeeping currency.');
      if (!validAccountingDate(payment.date) || payment.date < book.openingDate) throw new Error('Only payments dated on or after the opening date can be allocated.');
      if (payment.date < (account.openingDate || book.openingDate)) throw new Error('The payment date cannot be before the selected account opening date.');
      const voided = new Set(book.entries.filter((item) => item.type === 'void').map((item) => item.targetId));
      replacedAllocations = book.entries.filter((item) => item.type === 'allocation' && item.invoiceId === invoiceId
        && item.paymentId === paymentId && !voided.has(item.id)).map((item) => bookkeepingEntry('void', { targetId: item.id }));
      entry = bookkeepingEntry('allocation', { accountId, invoiceId, paymentId });
    } else {
      entry = bookkeepingEntryFromValues(book, type, read);
    }
    const pendingPayBill = bookkeepingPayBillId;
    if (type === 'vendor-payment') bookkeepingPayBillId = '';
    const saved = saveBookkeeping({ ...book, entries: [...book.entries, ...replacedAllocations, entry] }, type === 'vendor-payment' ? 'Vendor payment recorded.' : 'Entry recorded.');
    if (!saved) bookkeepingPayBillId = pendingPayBill;
    return saved;
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'The bookkeeping entry could not be saved.', true);
  }
}

function saveVendorBill(form) {
  if (!hasPermission('accounting.edit') || !driveHistoryReady || !navigator.onLine) {
    return showToast('A connected bookkeeping editor is required.', true);
  }
  if (!form.reportValidity()) return;
  const values = new FormData(form);
  try {
    const book = normalizeBookkeeping(state.bookkeeping);
    if (!book) throw new Error('Set up opening balances first.');
    const date = String(values.get('date') || '');
    const description = String(values.get('description') || '').trim();
    const amountCents = bookkeepingAmount(values.get('amount'));
    if (!validAccountingDate(date) || description.length > 500) throw new Error('Enter a valid bill date and description.');
    const links = bookkeepingVendorProject((key) => String(values.get(key) || '').trim());
    const entry = bookkeepingEntry('bill', { date, description, amountCents, ...links });
    return saveBookkeeping({ ...book, entries: [...book.entries, entry] }, 'Vendor bill recorded.');
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'The vendor bill could not be saved.', true);
  }
}

function voidBookkeepingEntry(id) {
  if (!hasPermission('accounting.edit') || !driveHistoryReady || !navigator.onLine) return showToast('A connected bookkeeping editor is required.', true);
  try {
    const book = normalizeBookkeeping(state.bookkeeping);
    const entry = book?.entries.find((item) => item.id === id);
    if (!entry || entry.type === 'void' || book.entries.some((item) => item.type === 'void' && item.targetId === id)) {
      throw new Error('This bookkeeping entry is unavailable.');
    }
    const voided = new Set(book.entries.filter((item) => item.type === 'void').map((item) => item.targetId));
    if (entry.type === 'bill' && book.entries.some((item) => item.type === 'vendor-payment' && item.billId === id && !voided.has(item.id))) {
      throw new Error('Reverse this bill’s payments before reversing the bill.');
    }
    if (entry.type === 'asset-buy' && book.entries.some((item) => item.type === 'asset-sell' && item.assetId === id && !voided.has(item.id))) {
      throw new Error('Reverse this asset’s sale or write-off before reversing the purchase.');
    }
    if (!window.confirm('Reverse this bookkeeping entry? It will be excluded from balances and reports.')) return;
    return saveBookkeeping({ ...book, entries: [...book.entries, bookkeepingEntry('void', { targetId: id })] }, 'Entry reversed.');
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'The entry could not be reversed.', true);
  }
}

function bookkeepingFormFields(book, { partyLabel = '', destination = false, allowOwner = true } = {}) {
  return `<label class="field-group"><span class="field-label">Date</span><input class="form-control" type="date" name="date" value="${localDateString()}" required></label>
    <label class="field-group"><span class="field-label">Amount (${escapeHtml(book.currency)})</span><input class="form-control" name="amount" type="number" min="0.01" step="0.01" max="1000000000" required></label>
    <label class="field-group"><span class="field-label">${destination ? 'From account' : 'Account'}</span><select class="form-control" name="accountId" required>${bookkeepingAccountOptions(book, '', allowOwner && !destination)}</select></label>
    ${destination ? `<label class="field-group"><span class="field-label">To account</span><select class="form-control" name="toAccountId" required>${bookkeepingAccountOptions(book, '', false)}</select></label>` : ''}
    ${partyLabel ? `<label class="field-group"><span class="field-label">${partyLabel}</span><input class="form-control" name="party" maxlength="160" required></label>` : ''}
    <label class="field-group"><span class="field-label">Note (optional)</span><input class="form-control" name="description" maxlength="500"></label>`;
}

function bookkeepingEntryForm(book, type, title, options = {}) {
  if (!hasPermission('accounting.edit')) return '';
  return `<section class="section-card"><div class="section-card-heading"><div><h2>${title}</h2></div></div><div class="section-card-body">
    <form data-bookkeeping-form="${type}"><div class="form-grid form-grid-three">${bookkeepingFormFields(book, { ...options, allowOwner: !['owner-in', 'owner-out'].includes(type) })}</div>
      <div class="accounting-form-actions"><button class="button button-primary" type="submit">Save entry</button></div></form></div></section>`;
}

function bookkeepingLedgerEntryForm(book) {
  if (!hasPermission('accounting.edit')) return '';
  const accounts = normalizeExpenseCategories(state.settings.expenseCategories).filter((entry) => entry.active);
  const kinds = [['expense', 'Expense - money paid out'], ['income', 'Income - money received'],
    ['liability-in', 'Liability - money received (loan, deposit)'], ['liability-out', 'Liability - money paid back']]
    .filter(([kind]) => accounts.some((entry) => entry.type === kind.split('-')[0]));
  if (!kinds.length) return '<p class="report-notice">No ledger accounts are available. Ask an Admin to add one in Settings &gt; Ledger accounts.</p>';
  const selected = kinds[0][0].split('-')[0];
  const optional = (name, label, items) => `<label class="field-group"><span class="field-label">${label} (optional)</span>
    <select class="form-control" name="${name}" ${selected !== 'expense' ? 'disabled' : ''}><option value="">None</option>${items.map((entry) =>
      `<option value="${escapeHtml(entry.id)}">${escapeHtml(entry.name)}</option>`).join('')}</select></label>`;
  return `<section class="section-card"><div class="section-card-heading"><div><h2>Add entry</h2><p>Record any expense, income or liability. Choose the type, its ledger account and the bank or cash account the money moved through.</p></div></div><div class="section-card-body">
    <form data-bookkeeping-form="entry"><div class="form-grid form-grid-three">
      <label class="field-group"><span class="field-label">Entry type</span><select class="form-control" name="entryKind" data-entry-kind>
        ${kinds.map(([kind, label]) => `<option value="${kind}">${label}</option>`).join('')}</select></label>
      ${BOOK_ACCOUNT_TYPES.filter(([type]) => type !== 'asset' && accounts.some((entry) => entry.type === type)).map(([type, label]) =>
        `<label class="field-group" data-entry-fields="${type}" ${type !== selected ? 'hidden' : ''}><span class="field-label">${label} ledger account</span>
          <select class="form-control" name="ledgerAccountId" required ${type !== selected ? 'disabled' : ''}>${accounts.filter((entry) => entry.type === type).map((entry) =>
            `<option value="${escapeHtml(entry.id)}">${escapeHtml(entry.name)}</option>`).join('')}</select></label>`).join('')}
      ${bookkeepingFormFields(book)}
      <label class="field-group"><span class="field-label">Paid to / received from (optional)</span><input class="form-control" name="party" maxlength="160"></label>
      <div class="form-grid form-grid-three form-span-all" data-entry-fields="expense" ${selected !== 'expense' ? 'hidden' : ''}>
        ${optional('vendorId', 'Vendor', state.ledgerVendors)}${optional('projectId', 'Project', state.projects)}</div>
    </div><div class="accounting-form-actions"><button class="button button-primary" type="submit">Save entry</button></div></form>
    <p class="field-help">Customer payments are recorded on the invoice with the account they were received in; do not add them here. Pay existing vendor bills from Vendor bills. Reverse a wrong entry and add it again.</p></div></section>`;
}

function bookkeepingLedgerName(entry) {
  if (typeof entry === 'object' && (entry.ledgerAccountName || entry.expenseCategoryName)) return entry.ledgerAccountName || entry.expenseCategoryName;
  const type = typeof entry === 'object' ? entry.type : entry;
  return ({ 'vendor-payment': 'Vendor bill payment', 'vendor-expense': 'Vendor payment',
    'office-expense': 'Office expense', salary: 'Salary expense' })[type] || type;
}

function bookkeepingEntryKind(entry) {
  return ({ income: 'Income', 'liability-in': 'Liability received', 'liability-out': 'Liability paid back',
    'asset-buy': 'Asset purchase', 'asset-sell': entry.amountCents ? 'Asset sale' : 'Asset write-off' })[entry.type] || 'Expense';
}

function bookkeepingVendorReportData(data, period, through) {
  const groups = new Map();
  const accounts = new Map();
  const groupFor = (entry) => {
    const key = JSON.stringify([entry.vendorId || `legacy:${entry.party}`, entry.projectId || '']);
    if (!groups.has(key)) groups.set(key, {
      vendor: state.ledgerVendors.find((vendor) => vendor.id === entry.vendorId)?.name || entry.party,
      project: entry.projectName || (entry.type === 'expense' ? 'No project' : 'Unassigned (legacy entry)'), billed: 0, paid: 0, pending: 0, periodPaid: 0
    });
    return [key, groups.get(key)];
  };
  for (const bill of data.billRows) {
    const [, group] = groupFor(bill);
    group.billed += bill.amountCents;
    group.pending += bill.dueCents;
  }
  const payments = data.entries.filter((entry) => (['vendor-payment', 'vendor-expense'].includes(entry.type)
    || (entry.type === 'expense' && entry.vendorId)) && entry.date <= through);
  for (const entry of payments) {
    const bill = entry.type === 'vendor-payment' ? data.billRows.find((item) => item.id === entry.billId) : null;
    const [key, group] = groupFor({ ...bill, ...entry, vendorId: entry.vendorId || bill?.vendorId,
      projectId: entry.projectId || bill?.projectId, projectName: entry.projectName || bill?.projectName });
    group.paid += entry.amountCents;
    if (entry.type !== 'vendor-payment') group.billed += entry.amountCents;
    const inPeriod = dateInReportPeriod(entry.date, period);
    if (inPeriod) group.periodPaid += entry.amountCents;
    const accountKey = JSON.stringify([key, entry.accountId]);
    const account = accounts.get(accountKey) || { vendor: group.vendor, project: group.project,
      accountId: entry.accountId, paid: 0, periodPaid: 0 };
    account.paid += entry.amountCents;
    if (inPeriod) account.periodPaid += entry.amountCents;
    accounts.set(accountKey, account);
  }
  const totals = { billed: 0, paid: 0, pending: 0, periodPaid: 0 };
  for (const group of groups.values()) {
    for (const key of Object.keys(totals)) {
      if (!Number.isSafeInteger(group[key])) throw new Error('Vendor report totals exceed supported precision.');
      totals[key] += group[key];
      if (!Number.isSafeInteger(totals[key])) throw new Error('Vendor report totals exceed supported precision.');
    }
  }
  for (const account of accounts.values()) {
    if (![account.paid, account.periodPaid].every(Number.isSafeInteger)) throw new Error('Vendor account totals exceed supported precision.');
  }
  return { groups: [...groups.values()], accounts: [...accounts.values()], totals };
}

function renderBookkeepingOpeningBalances() {
  if (!hasPermission('view.accounting')) return '<p class="report-notice">Your assigned role cannot view bookkeeping opening balances.</p>';
  const book = normalizeBookkeeping(state.bookkeeping);
  if (book) {
    const admin = currentRole() === 'admin' && hasPermission('*');
    const enabled = driveHistoryReady && navigator.onLine;
    const accountForm = (account) => `<form data-bank-config-form><fieldset class="bookkeeping-setup-fields" ${enabled ? '' : 'disabled'}>
      <input type="hidden" name="accountId" value="${escapeHtml(account?.id || '')}">
      <div class="form-grid form-grid-three">
        <label class="field-group"><span class="field-label">Account name</span><input class="form-control" name="name" maxlength="100" required value="${escapeHtml(account?.name || '')}"></label>
        <label class="field-group"><span class="field-label">Opening balance (${escapeHtml(book.currency)})</span><input class="form-control" name="openingBalance" type="number" min="0" max="1000000000" step="0.01" value="${account ? (account.openingCents / 100).toFixed(2) : '0.00'}" required></label>
        ${account ? `<div class="field-group"><span class="field-label">Opening date</span><span>${escapeHtml(account.openingDate || book.openingDate)}</span></div>`
          : `<label class="field-group"><span class="field-label">Opening date</span><input class="form-control" type="date" name="openingDate" min="${escapeHtml(book.openingDate)}" max="${localDateString()}" value="${localDateString()}" required></label>`}
      </div><button class="button button-secondary" type="submit">${account ? 'Save account' : 'Add bank account'}</button></fieldset></form>`;
    return `<section class="section-card"><div class="section-card-heading"><div><h2>Bank and cash accounts</h2><p>Opening balances in ${escapeHtml(book.currency)}; current balances include recorded movements.</p></div></div>
      <div class="section-card-body">${!enabled && admin ? '<p class="report-notice">Connect to the workspace before changing accounts.</p>' : ''}
      ${admin ? `<div class="bank-config-list">${book.accounts.map((account) => `<details class="bank-config-item"><summary>${escapeHtml(account.name)} · ${money(account.openingCents / 100, book.currency)} opening</summary>${accountForm(account)}</details>`).join('')}
        <details class="bank-config-item"><summary>Add a bank account</summary>${accountForm(null)}</details></div>`
        : `<div class="stat-grid">${book.accounts.map((account) =>
          `<article class="stat-card"><div><div class="stat-label">${escapeHtml(account.name)}</div><div class="stat-value">${money(account.openingCents / 100, book.currency)}</div><div class="stat-detail">From ${escapeHtml(account.openingDate || book.openingDate)}</div></div></article>`).join('')}</div><p class="field-help">Only an Admin can manage accounts and opening balances.</p>`}
      <p class="field-help">Opening balances are recorded at the start of each account's opening date. Changing one recalculates past and current balance reports. Record later movements in Bookkeeping; do not include them twice. Currency cannot be changed after setup.</p></div></section>`;
  }
  if (!hasPermission('accounting.edit')) return '<p class="report-notice">A bookkeeping editor must set up opening balances.</p>';
  const enabled = driveHistoryReady && navigator.onLine;
  return `<section class="section-card"><div class="section-card-heading"><div><h2>Set opening balances</h2><p>Enter balances at the start of the chosen date. Earlier payments are not added again.</p></div></div>
      <div class="section-card-body">${enabled ? '' : '<p class="report-notice">Connect to the workspace before setting opening balances.</p>'}
      <form data-bookkeeping-form="setup"><fieldset class="bookkeeping-setup-fields" ${enabled ? '' : 'disabled'}><div class="form-grid form-grid-three">
        <label class="field-group"><span class="field-label">Opening date</span><input class="form-control" type="date" name="openingDate" value="${localDateString()}" required></label>
        ${[['bank1', 'Bank 1'], ['bank2', 'Bank 2'], ['cash', 'Cash locker']].map(([id, label]) => `
          <label class="field-group"><span class="field-label">${label} name</span><input class="form-control" name="${id}Name" value="${label}" maxlength="100" required></label>
          <label class="field-group"><span class="field-label">${label} opening balance (${escapeHtml(state.settings.currency)})</span><input class="form-control" name="${id}Balance" type="number" min="0" max="1000000000" step="0.01" value="0" required></label>`).join('')}
        </div><p class="field-help">Opening balances and currency cannot be changed after setup. Check them before saving.</p>
        <button class="button button-primary" type="submit">Start bookkeeping</button></fieldset></form></div></section>`;
}

function renderVendorBillsTable(book, data) {
  const canEdit = hasPermission('accounting.edit');
  const amount = (cents) => money(cents / 100, book.currency);
  const bills = [...data.billRows].sort((a, b) => Number(b.dueCents > 0) - Number(a.dueCents > 0) || b.date.localeCompare(a.date));
  const total = (key) => bills.reduce((sum, bill) => sum + bill[key], 0);
  if (bookkeepingPayBillId && !bills.some((bill) => bill.id === bookkeepingPayBillId && bill.dueCents > 0)) bookkeepingPayBillId = '';
  const columns = canEdit ? 8 : 7;
  const payForm = (bill) => `<tr class="record-form-row"><td colspan="${columns}"><form data-bookkeeping-form="vendor-payment" data-pay-bill-form>
      <input type="hidden" name="billId" value="${escapeHtml(bill.id)}">
      <p class="record-form-title">Pay <strong>${escapeHtml(bill.party)}</strong> · Due <strong>${amount(bill.dueCents)}</strong></p>
      <div class="form-grid form-grid-three">
        <label class="field-group"><span class="field-label">Payment date</span><input class="form-control" type="date" name="date" value="${localDateString()}" min="${escapeHtml(bill.date)}" required></label>
        <label class="field-group"><span class="field-label">Amount paid (${escapeHtml(book.currency)})</span><input class="form-control" name="amount" type="number" min="0.01" step="0.01" max="${(bill.dueCents / 100).toFixed(2)}" value="${(bill.dueCents / 100).toFixed(2)}" required></label>
        <label class="field-group"><span class="field-label">Paid from account</span><select class="form-control" name="accountId" required>${bookkeepingAccountOptions(book)}</select></label>
        <label class="field-group"><span class="field-label">Note (optional)</span><input class="form-control" name="description" maxlength="500"></label>
        ${bill.vendorId && bill.projectId ? '' : bookkeepingVendorProjectFields(bill)}
      </div>
      <div class="accounting-form-actions"><button class="button button-primary" type="submit">Save payment</button><button class="button button-secondary" type="button" data-action="bookkeeping-pay-bill" data-entry-id="${escapeHtml(bill.id)}">Cancel</button></div>
    </form></td></tr>`;
  const rows = bills.map((bill) => {
    const status = bill.dueCents === 0 ? ['Paid', 'status-paid'] : bill.paidCents ? ['Part paid', 'status-partial'] : ['Unpaid', 'status-unpaid'];
    const open = bookkeepingPayBillId === bill.id;
    return `<tr${open ? ' class="record-open"' : ''}><td data-mobile-label="Bill date">${escapeHtml(bill.date)}</td>
      <td data-mobile-label="Vendor"><strong>${escapeHtml(bill.party)}</strong>${bill.description ? `<div class="field-help">${escapeHtml(bill.description)}</div>` : ''}</td>
      <td data-mobile-label="Project">${escapeHtml(bill.projectName || 'Unassigned (legacy bill)')}</td>
      <td data-mobile-label="Bill amount" class="record-money"><strong>${amount(bill.amountCents)}</strong></td>
      <td data-mobile-label="Paid" class="record-money">${amount(bill.paidCents)}</td>
      <td data-mobile-label="Due" class="record-money${bill.dueCents ? ' record-due' : ''}"><strong>${amount(bill.dueCents)}</strong></td>
      <td data-mobile-label="Status"><span class="status-pill ${status[1]}">${status[0]}</span></td>
      ${canEdit ? `<td><div class="table-actions">${bill.dueCents ? `<button class="button ${open ? 'button-secondary' : 'button-primary'} button-small" type="button" data-action="bookkeeping-pay-bill" data-entry-id="${escapeHtml(bill.id)}" aria-expanded="${open}">${open ? 'Close' : 'Record payment'}</button>` : ''}<button class="table-action table-action-danger" type="button" data-action="bookkeeping-void" data-entry-id="${escapeHtml(bill.id)}">Reverse bill</button></div></td>` : ''}</tr>
      ${open && canEdit ? payForm(bill) : ''}`;
  }).join('');
  return `<div class="stat-grid">${[['Total billed', total('amountCents')], ['Paid to vendors', total('paidCents')], ['Total vendor bills pending', total('dueCents')]].map(([label, cents]) =>
    `<article class="stat-card"><div><div class="stat-label">${label}</div><div class="stat-value">${amount(cents)}</div></div></article>`).join('')}</div>
    <section class="section-card"><div class="section-card-heading"><div><h2>Vendor bills · Total pending <strong class="record-due">${amount(total('dueCents'))}</strong></h2><p>Each row is one bill. Use <strong>Record payment</strong> when you pay the vendor; <strong>Reverse bill</strong> only cancels a bill entered by mistake.</p></div></div><div class="section-card-body">
    <div class="report-table-wrap"><table class="project-invoice-table mobile-record-table record-table"><thead><tr><th>Bill date</th><th>Vendor</th><th>Project</th><th class="record-money">Bill amount</th><th class="record-money">Paid</th><th class="record-money">Due</th><th>Status</th>${canEdit ? '<th></th>' : ''}</tr></thead>
    <tbody>${rows || `<tr><td colspan="${columns}">No vendor bills yet. Add the first bill above.</td></tr>`}</tbody>
    ${bills.length ? `<tfoot><tr class="record-total-row"><td colspan="3"><strong>Total (${bills.length} bill${bills.length === 1 ? '' : 's'})</strong></td>
      <td data-mobile-label="Bill amount" class="record-money"><strong>${amount(total('amountCents'))}</strong></td>
      <td data-mobile-label="Paid" class="record-money"><strong>${amount(total('paidCents'))}</strong></td>
      <td data-mobile-label="Total pending" class="record-money record-due"><strong>${amount(total('dueCents'))}</strong></td>
      <td colspan="${columns - 6}"></td></tr></tfoot>` : ''}</table></div></div></section>`;
}

// ---- WhatsApp payment inbox ----
// Staff post payments in a WhatsApp group using a short format. Each post becomes a draft that a bookkeeping editor
// reviews and approves. The entry keeps the message id (sourceId) and, in the cloud workspace, the server keeps one
// shared status per message, so a payment cannot be booked twice.
const PAYMENT_POST_KEYWORDS = { paid: 'paid', pay: 'paid', exp: 'exp', expense: 'exp', recd: 'recd', rcvd: 'recd', received: 'recd', move: 'move', transfer: 'move' };
const PAYMENT_POST_LABELS = { paid: 'Vendor bill payment', exp: 'Expense', recd: 'Customer receipt', move: 'Bank / cash transfer' };
const PAYMENT_POST_MODES = [[/^(upi|gpay|googlepay|phonepe|paytm)$/, 'UPI'], [/^cash$/, 'Cash'], [/^card$/, 'Card'],
  [/^(cheque|chq|check)$/, 'Cheque'], [/^(neft|rtgs|imps|banktransfer)$/, 'Bank Transfer'], [/^online$/, 'Online']];
const PAYMENT_POST_FILLER = /^(from|to|in|into|via|by|for|of|on|the|and|a\/?c|ac|account|rs\.?|inr|towards|against|payment|paid|received|bill|invoice|-|:|@)$/i;
const PAYMENT_INVOICE_MODES = ['UPI', 'Cash', 'Online', 'Bank Transfer', 'Card', 'Cheque', BOOK_OWNER_MODE];

const paymentPostKey = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function paymentPostAmount(text) {
  const match = /^(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(k|l|lakhs?|lacs?|cr|crores?)?(?:\/-)?(?=\s|$)/i.exec(text);
  if (!match) return null;
  let cents;
  try {
    cents = bookkeepingAmount(match[1].replace(/,/g, ''));
  } catch {
    return null;
  }
  const unit = (match[2] || '').toLowerCase();
  cents *= unit === 'k' ? 1000 : /^(l|lakhs?|lacs?)$/.test(unit) ? 100000 : /^(cr|crores?)$/.test(unit) ? 10000000 : 1;
  return Number.isSafeInteger(cents) && cents <= ACCOUNTING_MAX_CENTS ? { cents, rest: text.slice(match[0].length) } : null;
}

// Picks the item whose name is spelled by a run of unused words (spaces and punctuation ignored). With `prefix`, a run
// of 4+ characters that starts a name also counts (for example "HDFC" for "HDFC Bank"). Ties return nothing.
function paymentPostMatch(words, items, nameOf = (item) => item.name, { prefix = true } = {}) {
  const stop = /^(pvt|private|ltd|limited|llp|co|company|and|the|m\/s|ms)$/i;
  let best = null;
  let tie = false;
  for (const item of items) {
    const name = String(nameOf(item) || '');
    const keys = [...new Set([paymentPostKey(name), name.split(/\s+/).filter((word) => !stop.test(word)).map(paymentPostKey).join('')])]
      .filter((key) => key.length >= 2);
    if (!keys.length) continue;
    for (let size = Math.min(6, words.length); size >= 1; size -= 1) {
      for (let start = 0; start + size <= words.length; start += 1) {
        const run = words.slice(start, start + size);
        if (run.some((word) => word.used) || run[0].filler || run.at(-1).filler) continue;
        const key = run.map((word) => word.key).join('');
        const score = keys.includes(key) ? 1000 + key.length : prefix && key.length >= 4 && keys.some((value) => value.startsWith(key)) ? key.length : 0;
        if (!score || (best && score < best.score)) continue;
        if (best && score === best.score) {
          if (best.item !== item) tie = true;
          continue;
        }
        best = { item, start, size, score };
        tie = false;
      }
    }
  }
  if (!best || tie) return null;
  words.slice(best.start, best.start + best.size).forEach((word) => { word.used = true; });
  return best.item;
}

// Reads a payment post such as "PAID 25,000 Shankar Timbers Bank 1 UTR 412345678" into a draft with any problems found.
function parsePaymentPost(body, { date = localDateString(), book, data, kind: forcedKind = '' } = {}) {
  const draft = { kind: '', amountCents: 0, date, reference: '', mode: '', accountId: '', toAccountId: '', billId: '', vendorId: '',
    projectId: '', ledgerAccountId: '', invoiceId: '', party: '', description: '', attachment: '', problems: [], notes: [] };
  let text = String(body || '').replace(/\s+/g, ' ').trim();
  const media = /^\[([a-z_]+)\]\s*/i.exec(text);
  if (media) {
    draft.attachment = media[1].toLowerCase();
    text = text.slice(media[0].length);
  }
  const keyword = /^([a-z]+)[\s:.-]*/i.exec(text);
  draft.kind = PAYMENT_POST_KEYWORDS[keyword?.[1].toLowerCase()] || '';
  if (draft.kind) text = text.slice(keyword[0].length);
  if (PAYMENT_POST_LABELS[forcedKind]) draft.kind = forcedKind;
  if (!draft.kind) {
    draft.problems.push('Start the message with PAID, EXP, RECD or MOVE.');
    return draft;
  }
  const amount = paymentPostAmount(text);
  if (amount) {
    draft.amountCents = amount.cents;
    text = amount.rest;
  } else {
    draft.problems.push('Write the amount right after the first word, for example PAID 25000.');
  }
  const reference = /\b(utr|ref|txn|trn|rrn|chq|cheque|upi\s*ref)(?=[\s:#.-]|\d)\.?\s*(?:no\.?|number|id)?\s*[:#-]?\s*([a-z0-9][a-z0-9/-]{3,39})/i.exec(text);
  if (reference) {
    draft.reference = reference[2];
    if (/^(chq|cheque)$/i.test(reference[1])) draft.mode = 'Cheque';
    if (/^upi/i.test(reference[1])) draft.mode = 'UPI';
    text = `${text.slice(0, reference.index)} ${text.slice(reference.index + reference[0].length)}`;
  }
  const dated = /\b(?:on\s+)?(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/i.exec(text);
  if (dated) {
    const messageYear = Number(date.slice(0, 4));
    let year = dated[3] ? Number(dated[3].length === 2 ? `20${dated[3]}` : dated[3]) : messageYear;
    const make = (value) => `${value}-${dated[2].padStart(2, '0')}-${dated[1].padStart(2, '0')}`;
    if (!dated[3] && make(year) > date) year -= 1;
    if (validAccountingDate(make(year))) {
      draft.date = make(year);
      text = `${text.slice(0, dated.index)} ${text.slice(dated.index + dated[0].length)}`;
    }
  }
  const words = text.split(/\s+/).filter(Boolean).map((value) => ({ text: value, key: paymentPostKey(value), used: false, filler: PAYMENT_POST_FILLER.test(value) }));
  const accounts = book && draft.kind !== 'move' ? [...book.accounts, bookkeepingPaymentAccount(book, BOOK_OWNER_ACCOUNT_ID)] : book?.accounts || [];
  const findAccount = (list) => paymentPostMatch(list, accounts) || paymentPostMatch(list, accounts, (account) => account.id, { prefix: false });
  if (draft.kind === 'move') {
    const split = words.findIndex((word) => word.key === 'to');
    const from = findAccount(split >= 0 ? words.slice(0, split) : words);
    const to = split >= 0 ? findAccount(words.slice(split + 1)) : findAccount(words);
    draft.accountId = from?.id || '';
    draft.toAccountId = to?.id || '';
    if (!from || !to || from.id === to.id) draft.problems.push('Write both accounts, for example MOVE 10000 Bank 1 TO Cash.');
  } else {
    draft.accountId = findAccount(words)?.id || '';
    if (draft.accountId === BOOK_OWNER_ACCOUNT_ID) draft.mode = BOOK_OWNER_MODE;
  }
  for (const word of words) {
    const mode = !word.used && PAYMENT_POST_MODES.find(([pattern]) => pattern.test(word.key));
    if (mode) {
      draft.mode = draft.mode || mode[1];
      word.used = true;
    }
  }
  if (!draft.accountId && draft.kind !== 'move' && draft.mode === 'Cash') {
    draft.accountId = accounts.find((account) => paymentPostKey(account.name) === 'cash' || account.id === 'cash')?.id || '';
  }
  if (draft.kind !== 'move' && !draft.accountId) draft.problems.push('Name the bank or cash account, for example Bank 1 or Cash.');
  const voided = new Set((book?.entries || []).filter((entry) => entry.type === 'void').map((entry) => entry.targetId));
  const projects = state.projects.filter((project) => project.name);
  if (draft.kind === 'paid') {
    const openBills = (data?.billRows || []).filter((bill) => bill.dueCents > 0 && !voided.has(bill.id));
    const vendor = paymentPostMatch(words, state.ledgerVendors.filter((item) => openBills.some((bill) => bill.vendorId === item.id)))
      || paymentPostMatch(words, state.ledgerVendors);
    const project = paymentPostMatch(words, [...projects, OLD_DUES_PROJECT]);
    if (!vendor) {
      draft.problems.push('Vendor not found. Use the vendor name saved in Settings.');
    } else {
      draft.vendorId = vendor.id;
      draft.party = vendor.name;
      const bills = openBills.filter((bill) => bill.vendorId === vendor.id && (!project || bill.projectId === project.id))
        .sort((a, b) => a.date.localeCompare(b.date));
      const bill = bills.find((item) => item.dueCents === draft.amountCents) || bills.find((item) => item.dueCents >= draft.amountCents) || bills[0];
      if (!bill) draft.problems.push(`${vendor.name} has no unpaid bill${project ? ` for ${project.name}` : ''}. Add the bill first, or book it as EXP.`);
      else {
        draft.billId = bill.id;
        if (draft.amountCents > bill.dueCents) draft.problems.push(`The amount is more than the ${money(bill.dueCents / 100, book.currency)} due on this bill.`);
      }
    }
  } else if (draft.kind === 'exp') {
    const ledgers = normalizeExpenseCategories(state.settings.expenseCategories).filter((item) => item.active && item.type === 'expense');
    const ledger = paymentPostMatch(words, ledgers);
    const project = paymentPostMatch(words, projects);
    const vendor = paymentPostMatch(words, state.ledgerVendors);
    const fallback = project || vendor ? ledgers.find((item) => item.id === 'vendor-expense') : null;
    draft.ledgerAccountId = (ledger || fallback)?.id || '';
    draft.projectId = project?.id || '';
    draft.vendorId = vendor?.id || '';
    draft.party = vendor?.name || '';
    if (!draft.ledgerAccountId) draft.problems.push('Choose the expense ledger account (for example Office expense).');
  } else if (draft.kind === 'recd') {
    const currency = book?.currency;
    const invoices = state.invoices.filter((invoice) => invoice.snapshot?.companyDetails?.currency === currency);
    let invoice = paymentPostMatch(words, invoices, (item) => item.number, { prefix: false });
    if (!invoice) {
      const digits = (value) => String(value || '').replace(/\D/g, '').replace(/^0+/, '');
      const word = words.find((item) => !item.used && /\d/.test(item.key) && /^(inv)?\d+$/.test(item.key));
      const matches = word ? invoices.filter((item) => digits(item.number) && digits(item.number) === digits(word.key)) : [];
      if (matches.length === 1) {
        invoice = matches[0];
        word.used = true;
      }
    }
    if (!invoice) {
      const open = invoices.filter((item) => invoicePaymentTotals(item).due > 0)
        .sort((a, b) => String(a.snapshot.issueDate || '').localeCompare(String(b.snapshot.issueDate || '')));
      const customer = paymentPostMatch(words, [...new Set(open.map((item) => item.clientName).filter(Boolean))].map((name) => ({ name })));
      invoice = customer ? open.find((item) => item.clientName === customer.name) : null;
    }
    if (!invoice) draft.problems.push('Invoice not found. Write the invoice number (for example INV-045) or the customer name.');
    else {
      draft.invoiceId = invoice.id;
      draft.party = invoice.clientName || '';
      const due = Math.round(invoicePaymentTotals(invoice).due * 100);
      if (draft.amountCents > due) draft.notes.push(`More than the ${money(due / 100, currency)} due on ${invoice.number}; the extra becomes customer credit.`);
    }
    const account = accounts.find((item) => item.id === draft.accountId);
    draft.mode = draft.mode || (account && paymentPostKey(account.name) === 'cash' ? 'Cash' : 'Bank Transfer');
  }
  draft.description = words.filter((word) => !word.used).map((word) => word.text).join(' ')
    .replace(/^(?:(?:from|to|in|for|by|via|-|:)\s+)+/i, '').trim().slice(0, 300);
  if (book && draft.date < book.openingDate) draft.problems.push(`The date is before the bookkeeping opening date (${book.openingDate}).`);
  if (draft.date > localDateString()) draft.problems.push('The date is in the future.');
  return draft;
}

// The active entry booked from a message, if any. A receipt stays booked while its invoice payment exists,
// even if its account was corrected later.
function bookkeepingSourceEntry(book, sourceId) {
  if (!book || !sourceId) return null;
  const voided = new Set(book.entries.filter((entry) => entry.type === 'void').map((entry) => entry.targetId));
  return book.entries.find((entry) => entry.sourceId === sourceId && !voided.has(entry.id) && (entry.type !== 'allocation'
    || state.invoices.some((invoice) => invoice.id === entry.invoiceId && invoice.payments.some((payment) => payment.id === entry.paymentId)))) || null;
}

// Possible duplicates: the same reference number already in the books, or the same amount for the same party
// within three days (including entries typed by hand).
function paymentPostWarnings(draft, book) {
  const warnings = [];
  if (!book || !draft.amountCents) return warnings;
  const voided = new Set(book.entries.filter((entry) => entry.type === 'void').map((entry) => entry.targetId));
  const active = book.entries.filter((entry) => entry.type !== 'void' && !voided.has(entry.id));
  const near = (date) => validAccountingDate(date) && Math.abs(Date.parse(`${date}T00:00:00Z`) - Date.parse(`${draft.date}T00:00:00Z`)) <= 3 * 86400000;
  const amount = money(draft.amountCents / 100, book.currency);
  if (draft.reference) {
    const ref = draft.reference.toLowerCase();
    const entry = active.find((item) => item.description.toLowerCase().includes(ref));
    const invoice = state.invoices.find((item) => item.payments.some((payment) => String(payment.note || '').toLowerCase().includes(ref)));
    if (entry) warnings.push(`Reference ${draft.reference} is already in the books (${entry.date}${entry.party ? `, ${entry.party}` : ''}).`);
    else if (invoice) warnings.push(`Reference ${draft.reference} is already on a payment of invoice ${invoice.number}.`);
  }
  let similar = null;
  if (draft.kind === 'paid') similar = active.find((item) => item.type === 'vendor-payment' && item.amountCents === draft.amountCents && near(item.date) && (item.vendorId === draft.vendorId || item.billId === draft.billId));
  if (draft.kind === 'exp') similar = active.find((item) => BOOK_EXPENSE_TYPES.includes(item.type) && item.type !== 'vendor-payment' && item.amountCents === draft.amountCents && near(item.date));
  if (draft.kind === 'move') similar = active.find((item) => item.type === 'transfer' && item.amountCents === draft.amountCents && near(item.date) && item.accountId === draft.accountId && item.toAccountId === draft.toAccountId);
  if (similar) warnings.push(`A ${amount} entry on ${similar.date}${similar.party ? ` for ${similar.party}` : ''} is already in the books.`);
  if (draft.kind === 'recd' && draft.invoiceId) {
    const invoice = state.invoices.find((item) => item.id === draft.invoiceId);
    const payment = invoice?.payments.find((item) => Math.round(Number(item.amount) * 100) === draft.amountCents && near(item.date));
    if (payment) warnings.push(`A ${amount} payment on ${payment.date} is already recorded on invoice ${invoice.number}.`);
  }
  return warnings;
}

let paymentInboxRemote = { key: '', loading: null, loaded: false, error: '', messages: [], userId: '' };
let paymentInboxLocal = [];
let paymentInboxSeeded = false;
let paymentInboxOpen = '';
let paymentInboxKinds = {};
let paymentInboxFilter = 'pending';
let paymentInboxBusy = false;

const paymentInboxSource = () => window.quoteStudioPaymentInbox?.available?.() ? window.quoteStudioPaymentInbox : null;

function paymentPostHash(value) {
  let hash = 0x811c9dc5;
  for (const character of String(value)) hash = Math.imul(hash ^ character.codePointAt(0), 0x01000193) >>> 0;
  return hash.toString(16).padStart(8, '0');
}

// Demo workspace: fictional group posts built from the demo books, so the whole flow can be tried without WhatsApp.
function seedPaymentInboxSamples() {
  if (paymentInboxSeeded) return;
  const book = normalizeBookkeeping(state.bookkeeping);
  if (!book) return;
  paymentInboxSeeded = true;
  let data;
  try {
    data = bookkeepingData(state, { preset: 'all', start: '', end: '' }, localDateString());
  } catch {
    return;
  }
  const [first, second, third] = book.accounts;
  const plain = (cents) => String(Math.round(cents / 100));
  const bill = data.billRows.find((item) => item.dueCents >= 200 && item.vendorId);
  const vendor = state.ledgerVendors.find((item) => item.id === bill?.vendorId);
  const ledger = normalizeExpenseCategories(state.settings.expenseCategories).find((item) => item.active && item.type === 'expense' && item.id === 'office-expense');
  const invoice = state.invoices.find((item) => item.snapshot?.companyDetails?.currency === book.currency && invoicePaymentTotals(item).due >= 1);
  const posts = [];
  if (bill && vendor) {
    const pay = plain(Math.min(bill.dueCents, Math.max(100, Math.round(bill.dueCents / 200) * 100)));
    posts.push(['Ravi (Site)', `PAID ${pay} ${vendor.name} ${first.name} UTR 41${paymentPostHash(bill.id).slice(0, 8).replace(/\D/g, '7')}`, 5]);
    posts.push(['Accounts desk', `[image] PAID ${pay} ${vendor.name} ${first.name}`, 4]);
  }
  if (ledger) posts.push(['Ravi (Site)', `EXP 1850 ${ledger.name} printer ink ${third.name}`, 3]);
  if (invoice) posts.push(['Owner', `RECD ${plain(Math.min(Math.round(invoicePaymentTotals(invoice).due * 100), 2500000))} ${invoice.number} UPI REF 98${paymentPostHash(invoice.id).slice(0, 6).replace(/\D/g, '3')} ${second.name}`, 2]);
  posts.push(['Owner', `MOVE 10000 ${first.name} TO ${third.name}`, 1]);
  posts.push(['Ravi (Site)', 'paid carpenter advance today', 0]);
  const now = Date.now();
  paymentInboxLocal.push(...posts.map(([from, body, hoursAgo], index) => ({ id: `demo-${index}`, sourceId: `demo:${paymentPostHash(`${index}:${body}`)}`,
    body, from, at: new Date(now - hoursAgo * 3600000).toISOString(), status: 'new', actor: '', remote: false, sample: true })));
}

function paymentInboxMessages() {
  const source = paymentInboxSource();
  if (!source && bookkeepingSampleAllowed()) seedPaymentInboxSamples();
  return [...(source && paymentInboxRemote.key === source.key() ? paymentInboxRemote.messages : []), ...paymentInboxLocal]
    .sort((a, b) => b.at.localeCompare(a.at));
}

function loadPaymentInbox(force = false) {
  const source = paymentInboxSource();
  if (!source) return Promise.resolve();
  const key = source.key();
  if (paymentInboxRemote.key !== key) paymentInboxRemote = { key, loading: null, loaded: false, error: '', messages: [], userId: '' };
  if (paymentInboxRemote.loading) return paymentInboxRemote.loading;
  if ((paymentInboxRemote.loaded || paymentInboxRemote.error) && !force) return Promise.resolve();
  const target = paymentInboxRemote;
  const request = (async () => {
    try {
      const result = await Promise.resolve().then(() => source.list());
      if (paymentInboxRemote !== target) return;
      target.messages = (Array.isArray(result?.messages) ? result.messages : [])
        .filter((item) => item && typeof item.id === 'string' && typeof item.wa_message_id === 'string' && typeof item.body === 'string'
          && Number.isFinite(Date.parse(item.created_at)) && ['new', 'booking', 'booked', 'ignored'].includes(item.status))
        .map((item) => ({ id: item.id, sourceId: `wa:${item.wa_message_id}`, body: item.body, from: item.contact_name || `+${item.contact}`,
          at: new Date(item.created_at).toISOString(), status: item.status, actor: item.actor || '', actorId: item.actor_id || '',
          updatedAt: item.updated_at || '', remote: true, replied: item.replied === true }));
      target.userId = String(result?.userId || '');
      target.loaded = true;
      target.error = '';
      await reconcilePaymentInbox(source, target);
    } catch (error) {
      if (paymentInboxRemote === target) target.error = error instanceof Error && error.message.trim() ? error.message : 'The WhatsApp payment inbox could not be loaded.';
    } finally {
      target.loading = null;
      if (currentView === 'bookkeeping' && bookkeepingTab === 'inbox' && paymentInboxRemote === target && !paymentInboxOpen) showView('bookkeeping', { syncDrive: false });
    }
  })();
  target.loading = request;
  return request;
}

// Messages whose entry is already in the (shared) books but not marked booked on the server — for example when the
// cloud save finished after the page was closed — are marked booked here.
async function reconcilePaymentInbox(source, target) {
  if (!hasPermission('accounting.edit')) return;
  const book = normalizeBookkeeping(state.bookkeeping);
  for (const message of target.messages) {
    if (message.status === 'booked') continue;
    const entry = bookkeepingSourceEntry(book, message.sourceId);
    if (!entry) continue;
    try {
      await source.set(message.id, 'booked', { entryRef: entry.id });
      message.status = 'booked';
    } catch {
      // Another editor holds the message; the next refresh shows its status.
    }
  }
}

function paymentPostSummary(kind, values, book) {
  const account = (id) => bookkeepingPaymentAccount(book, id)?.name || 'account';
  const amount = money(values.amountCents / 100, book.currency);
  const ref = values.reference ? ` · Ref ${values.reference}` : '';
  if (kind === 'paid') return `${amount} paid to ${values.party} from ${account(values.accountId)}${ref}`;
  if (kind === 'exp') return `${amount} ${values.ledgerName || 'expense'}${values.projectName ? ` (${values.projectName})` : ''} from ${account(values.accountId)}${ref}`;
  if (kind === 'recd') return `${amount} received for ${values.invoiceNumber}${values.party ? ` (${values.party})` : ''} in ${account(values.accountId)}${ref}`;
  return `${amount} moved ${account(values.accountId)} → ${account(values.toAccountId)}`;
}

// Validates the reviewed values and returns what to save; nothing is saved until commit() runs.
function paymentPostPlan(kind, read, message) {
  const book = normalizeBookkeeping(state.bookkeeping);
  if (!book) throw new Error('Set up opening balances first.');
  if (!PAYMENT_POST_LABELS[kind]) throw new Error('Choose what this payment is.');
  const reference = read('reference');
  const note = read('description');
  if (reference.length > 60 || note.length > 400) throw new Error('The reference or note is too long.');
  const description = [note, reference ? `Ref ${reference}` : ''].filter(Boolean).join(' · ');
  const amountCents = bookkeepingAmount(read('amount'));
  if (read('date') > localDateString()) throw new Error('The payment date cannot be in the future.');
  if (kind === 'recd') {
    if (!hasPermission('invoices.edit')) throw new Error('Your role cannot add invoice payments. Ask an Admin to book this receipt.');
    const invoice = state.invoices.find((item) => item.id === read('invoiceId'));
    if (!invoice || invoice.snapshot.companyDetails.currency !== book.currency) throw new Error('Choose an invoice in the bookkeeping currency.');
    const date = read('date');
    const mode = read('mode');
    if (!validAccountingDate(date) || !PAYMENT_INVOICE_MODES.includes(mode)) throw new Error('Choose a valid date and payment mode.');
    const payment = { id: makeId('payment'), amount: amountCents / 100, date, mode, note: description ? `${description} · via WhatsApp` : 'via WhatsApp' };
    const nextBook = bookWithInvoicePaymentAccount(invoice, payment, read('accountId'), message.sourceId);
    if (!nextBook) throw new Error(`Receipts dated before the bookkeeping opening date (${book.openingDate}) cannot be booked here.`);
    const summary = paymentPostSummary(kind, { amountCents, accountId: mode === BOOK_OWNER_MODE ? BOOK_OWNER_ACCOUNT_ID : read('accountId'), invoiceNumber: invoice.number, party: invoice.clientName, reference }, book);
    return { summary, entryRef: payment.id, commit: () => {
      const previousPayments = invoice.payments.slice();
      const previousUpdatedAt = invoice.updatedAt;
      const previousActivity = state.activityLog;
      const previousBook = state.bookkeeping;
      invoice.payments.push(payment);
      invoice.updatedAt = new Date().toISOString();
      state.bookkeeping = nextBook;
      addActivity('payment-recorded', 'invoice', invoice.id, `Payment recorded for invoice ${invoice.number} from WhatsApp`);
      if (!saveState() || !driveHistoryReady) {
        invoice.payments = previousPayments;
        invoice.updatedAt = previousUpdatedAt;
        state.activityLog = previousActivity;
        state.bookkeeping = previousBook;
        return false;
      }
      return true;
    } };
  }
  const type = kind === 'paid' ? 'vendor-payment' : kind === 'move' ? 'transfer' : 'entry';
  const entry = bookkeepingEntryFromValues(book, type, (key) => key === 'entryKind' ? 'expense' : key === 'description' ? description : read(key));
  entry.sourceId = message.sourceId;
  const summary = paymentPostSummary(kind, { ...entry, reference, ledgerName: entry.ledgerAccountName, projectName: entry.projectName }, book);
  return { summary, entryRef: entry.id, commit: () => {
    const previous = state.bookkeeping;
    state.bookkeeping = normalizeBookkeeping({ ...book, entries: [...book.entries, entry] });
    if (!saveState() || !driveHistoryReady) {
      state.bookkeeping = previous;
      return false;
    }
    return true;
  } };
}

async function approvePaymentPost(form) {
  if (paymentInboxBusy) return;
  if (!hasPermission('accounting.edit') || !driveHistoryReady || !navigator.onLine) return showToast('A connected bookkeeping editor is required.', true);
  if (!form.reportValidity()) return;
  const message = paymentInboxMessages().find((item) => item.id === form.dataset.messageId);
  if (!message) return showToast('This WhatsApp message is no longer available. Refresh the inbox.', true);
  const values = new FormData(form);
  const read = (key) => String(values.get(key) || '').trim();
  const kind = read('kind');
  let plan;
  try {
    if (bookkeepingSourceEntry(normalizeBookkeeping(state.bookkeeping), message.sourceId)) throw new Error('This WhatsApp message is already booked.');
    plan = paymentPostPlan(kind, read, message);
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'The payment could not be booked.', true);
  }
  const source = message.remote ? paymentInboxSource() : null;
  if (message.remote && !source) return showToast('Reconnect to the cloud workspace before booking WhatsApp payments.', true);
  paymentInboxBusy = true;
  form.querySelectorAll('button').forEach((button) => { button.disabled = true; });
  let refresh = true;
  try {
    if (source) {
      // Claim the message first: if someone else is booking or has booked it, stop here.
      await source.set(message.id, 'booking');
      message.status = 'booking';
      message.actorId = paymentInboxRemote.userId;
      if (bookkeepingSourceEntry(normalizeBookkeeping(state.bookkeeping), message.sourceId)) throw new Error('This WhatsApp message is already booked.');
      plan = paymentPostPlan(kind, read, message);
    }
    if (!plan.commit()) {
      if (source) await source.set(message.id, 'new').then(() => { message.status = 'new'; }, () => {});
      return;
    }
    paymentInboxOpen = '';
    delete paymentInboxKinds[message.id];
    if (!source) {
      message.status = 'booked';
      return showToast(`Booked: ${plan.summary}. ${storageCopy('Google Drive is syncing the change.', 'Waiting for the cloud save.', 'Changes are saved in this demo tab.')}`);
    }
    const saved = window.quoteStudioWaitForCloudSave ? await window.quoteStudioWaitForCloudSave(60000) : true;
    if (!saved) return showToast('Booked in this window. The WhatsApp status updates after the cloud save finishes; keep this tab open.', true);
    const result = await source.set(message.id, 'booked', { entryRef: plan.entryRef, confirmation: `Booked in accounts: ${plan.summary}` });
    message.status = 'booked';
    message.replied = result?.replied === true;
    showToast(`Booked: ${plan.summary}.${message.replied ? ' Confirmation sent to the WhatsApp group.' : ''}`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'The payment could not be booked.', true);
    refresh = false;
    void loadPaymentInbox(true);
  } finally {
    paymentInboxBusy = false;
    if (refresh && currentView === 'bookkeeping') showView('bookkeeping', { syncDrive: false });
  }
}

async function setPaymentInboxStatus(id, status) {
  if (paymentInboxBusy) return;
  if (!hasPermission('accounting.edit') || !driveHistoryReady || !navigator.onLine) return showToast('A connected bookkeeping editor is required.', true);
  const message = paymentInboxMessages().find((item) => item.id === id);
  if (!message || !['new', 'ignored'].includes(status)) return showToast('This WhatsApp message is no longer available.', true);
  if (status === 'ignored' && !window.confirm('Ignore this message? It will not be booked. You can reopen it later.')) return;
  const source = message.remote ? paymentInboxSource() : null;
  if (message.remote && !source) return showToast('Reconnect to the cloud workspace first.', true);
  paymentInboxBusy = true;
  try {
    if (source) await source.set(message.id, status);
    message.status = status;
    if (paymentInboxOpen === id) paymentInboxOpen = '';
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'The message status could not be changed.', true);
    void loadPaymentInbox(true);
  } finally {
    paymentInboxBusy = false;
    showView('bookkeeping', { syncDrive: false });
  }
}

// Reads text copied or exported from a WhatsApp chat. Lines that start with a WhatsApp timestamp begin a new message.
function parsePastedPaymentPosts(text) {
  const stamp = /^\[?(\d{1,2})[/.](\d{1,2})[/.](\d{2,4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]\.?\s?m\.?)?)\]?\s*-?\s*([^:]{1,80}):\s?(.*)$/i;
  const startsPost = (value) => Object.hasOwn(PAYMENT_POST_KEYWORDS, (/^(?:\[[a-z_]+\]\s*)?([a-z]+)/i.exec(value)?.[1] || '').toLowerCase());
  const posts = [];
  for (const line of String(text || '').replace(/\r/g, '').split('\n')) {
    const clean = line.replace(/[\u200e\u200f\u202f]/g, ' ').trim();
    if (!clean) continue;
    const match = stamp.exec(clean);
    if (match) {
      const year = match[3].length === 2 ? `20${match[3]}` : match[3];
      const date = `${year}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
      posts.push({ from: match[5].trim(), date: validAccountingDate(date) ? date : '', stamp: `${date} ${match[4]}`, body: match[6] });
    } else if (posts.length && (posts.at(-1).stamp || !startsPost(clean))) {
      // Lines without a timestamp continue the previous message (multi-line messages in a chat export).
      posts.at(-1).body += ` ${clean}`;
    } else {
      posts.push({ from: 'Pasted message', date: '', stamp: '', body: clean });
    }
  }
  return posts.map((post) => ({ ...post, body: post.body.replace(/\s+/g, ' ').trim() })).filter((post) => post.body && startsPost(post.body));
}

function addPastedPaymentPosts(form) {
  if (!hasPermission('accounting.edit')) return showToast('Your role cannot book payments.', true);
  const text = String(new FormData(form).get('text') || '');
  if (text.length > 20000) return showToast('Paste up to 20,000 characters at a time.', true);
  const posts = parsePastedPaymentPosts(text);
  if (!posts.length) return showToast('No payment messages found. Each one must start with PAID, EXP, RECD or MOVE.', true);
  const book = normalizeBookkeeping(state.bookkeeping);
  const known = new Set(paymentInboxMessages().map((item) => item.sourceId));
  let added = 0;
  let skipped = 0;
  for (const post of posts) {
    const sourceId = `text:${paymentPostHash(`${post.stamp}|${post.from}|${post.body.toLowerCase()}`)}`;
    if (known.has(sourceId) || bookkeepingSourceEntry(book, sourceId)) {
      skipped += 1;
      continue;
    }
    known.add(sourceId);
    const at = post.date ? new Date(`${post.date}T12:00:00`).toISOString() : new Date().toISOString();
    paymentInboxLocal.push({ id: `paste-${sourceId.slice(5)}`, sourceId, body: post.body.slice(0, 4096), from: post.from, at, status: 'new', actor: '', remote: false });
    added += 1;
  }
  paymentInboxFilter = 'pending';
  showView('bookkeeping', { syncDrive: false });
  showToast(`${added} message${added === 1 ? '' : 's'} added to the inbox.${skipped ? ` ${skipped} already in the inbox or booked ${skipped === 1 ? 'was' : 'were'} skipped.` : ''}`);
}

function paymentInboxRow(message, book, data) {
  const local = bookkeepingSourceEntry(book, message.sourceId);
  const reversed = !local && book.entries.some((entry) => entry.sourceId === message.sourceId);
  const mine = message.actorId && message.actorId === paymentInboxRemote.userId;
  const stale = message.status === 'booking' && Date.parse(message.updatedAt || '') < Date.now() - 10 * 60000;
  const status = local ? 'booked' : message.status === 'booked' && reversed ? 'reversed'
    : message.status === 'booking' && (mine || stale) ? 'new' : message.status;
  const date = localDateString(new Date(message.at));
  const draft = parsePaymentPost(message.body, { date: validAccountingDate(date) ? date : localDateString(), book, data, kind: paymentInboxKinds[message.id] || '' });
  const warnings = status === 'new' ? paymentPostWarnings(draft, book) : [];
  return { message, status, draft, warnings, entry: local };
}

function renderPaymentInbox(book, data) {
  const source = paymentInboxSource();
  if (source) void loadPaymentInbox();
  const canEdit = hasPermission('accounting.edit');
  const amount = (cents) => money(cents / 100, book.currency);
  const rows = paymentInboxMessages().map((message) => paymentInboxRow(message, book, data));
  // Posts that repeat another pending post (same type, amount and party, or same reference) are flagged too.
  for (const row of rows) {
    if (row.status !== 'new' || !row.draft.amountCents) continue;
    const twin = rows.find((other) => other !== row && ['new', 'booking', 'booked'].includes(other.status) && other.message.at <= row.message.at
      && other.draft.kind === row.draft.kind && other.draft.amountCents === row.draft.amountCents
      && ((row.draft.reference && other.draft.reference === row.draft.reference)
        || (other.draft.vendorId === row.draft.vendorId && other.draft.invoiceId === row.draft.invoiceId
          && other.draft.accountId === row.draft.accountId && other.draft.toAccountId === row.draft.toAccountId)));
    if (twin) row.warnings.unshift(`Looks like the same payment as ${twin.message.from}'s message of ${new Date(twin.message.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}${twin.status === 'booked' ? ' (already booked)' : ''}.`);
  }
  const pending = rows.filter((row) => ['new', 'booking', 'reversed'].includes(row.status));
  const groups = { pending, booked: rows.filter((row) => row.status === 'booked'), ignored: rows.filter((row) => row.status === 'ignored') };
  if (!groups[paymentInboxFilter]) paymentInboxFilter = 'pending';
  const shown = groups[paymentInboxFilter];
  if (paymentInboxOpen && !shown.some((row) => row.message.id === paymentInboxOpen && row.status === 'new')) paymentInboxOpen = '';
  const accountName = (id) => bookkeepingPaymentAccount(book, id)?.name || '';
  const when = (value) => new Date(value).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  const readsAs = ({ draft }) => {
    if (!draft.kind) return '<span class="record-due">Not a payment format</span>';
    const bill = data.billRows.find((item) => item.id === draft.billId);
    const invoice = state.invoices.find((item) => item.id === draft.invoiceId);
    const ledger = normalizeExpenseCategories(state.settings.expenseCategories).find((item) => item.id === draft.ledgerAccountId);
    const project = state.projects.find((item) => item.id === draft.projectId);
    const parts = draft.kind === 'paid' ? [draft.party, bill ? `bill of ${bill.date}${bill.projectName ? ` · ${bill.projectName}` : ''}` : '', accountName(draft.accountId)]
      : draft.kind === 'exp' ? [ledger?.name, project?.name, draft.party, accountName(draft.accountId)]
        : draft.kind === 'recd' ? [invoice ? `${invoice.number} · ${invoice.clientName || ''}` : '', draft.mode, accountName(draft.accountId)]
          : [`${accountName(draft.accountId) || '?'} → ${accountName(draft.toAccountId) || '?'}`];
    return `<strong>${escapeHtml(PAYMENT_POST_LABELS[draft.kind])}</strong><div class="field-help">${escapeHtml(parts.filter(Boolean).join(' · ') || '—')}${draft.reference ? ` · Ref ${escapeHtml(draft.reference)}` : ''}</div>`;
  };
  const statusPill = (row) => {
    if (row.status === 'booked') return `<span class="status-pill status-paid">Booked${row.message.actor ? ` · ${escapeHtml(row.message.actor)}` : ''}</span>${row.message.replied ? '<div class="field-help">✅ Confirmed in group</div>' : ''}`;
    if (row.status === 'ignored') return `<span class="status-pill">Ignored${row.message.actor ? ` · ${escapeHtml(row.message.actor)}` : ''}</span>`;
    if (row.status === 'reversed') return '<span class="status-pill status-unpaid">Entry reversed</span>';
    if (row.status === 'booking') return `<span class="status-pill status-partial">Being booked · ${escapeHtml(row.message.actor || 'another user')}</span>`;
    if (row.draft.problems.length) return '<span class="status-pill status-unpaid">Needs attention</span>';
    if (row.warnings.length) return '<span class="status-pill status-partial">Possible duplicate</span>';
    return '<span class="status-pill status-paid">Ready</span>';
  };
  const actions = (row) => {
    if (!canEdit) return '';
    const id = escapeHtml(row.message.id);
    const open = paymentInboxOpen === row.message.id;
    if (row.status === 'new') {
      return `<div class="table-actions"><button class="button ${open ? 'button-secondary' : 'button-primary'} button-small" type="button" data-action="payment-inbox-review" data-message-id="${id}" aria-expanded="${open}">${open ? 'Close' : 'Review'}</button>
        <button class="table-action table-action-danger" type="button" data-action="payment-inbox-status" data-status="ignored" data-message-id="${id}">Ignore</button></div>`;
    }
    if (['ignored', 'reversed'].includes(row.status)) return `<div class="table-actions"><button class="table-action" type="button" data-action="payment-inbox-status" data-status="new" data-message-id="${id}">Reopen</button></div>`;
    return '';
  };
  const columns = canEdit ? 7 : 6;
  const options = (items, selected, label, empty = 'Choose') => `<option value="">${empty} ${label}</option>${items.map(([value, text]) =>
    `<option value="${escapeHtml(value)}" ${value === selected ? 'selected' : ''}>${escapeHtml(text)}</option>`).join('')}`;
  const reviewForm = (row) => {
    const { draft, message } = row;
    const kind = draft.kind || 'paid';
    const field = (label, control) => `<label class="field-group"><span class="field-label">${label}</span>${control}</label>`;
    const accountSelect = (name, selected) => `<select class="form-control" name="${name}" required>${bookkeepingAccountOptions(book, selected, kind !== 'move')}</select>`;
    let specific = '';
    if (kind === 'paid') {
      const bills = data.billRows.filter((bill) => bill.dueCents > 0 && bill.vendorId && bill.projectId && (!draft.vendorId || bill.vendorId === draft.vendorId));
      specific = field('Vendor bill', `<select class="form-control" name="billId" required>${options(bills.map((bill) =>
        [bill.id, `${bill.party} · ${bill.projectName || 'No project'} · ${bill.date} · due ${amount(bill.dueCents)}`]), draft.billId, 'bill')}</select>`);
    } else if (kind === 'exp') {
      const ledgers = normalizeExpenseCategories(state.settings.expenseCategories).filter((item) => item.active && item.type === 'expense');
      specific = field('Expense ledger account', `<select class="form-control" name="ledgerAccountId" required>${options(ledgers.map((item) => [item.id, item.name]), draft.ledgerAccountId, 'account')}</select>`)
        + field('Project (optional)', `<select class="form-control" name="projectId">${options(state.projects.map((item) => [item.id, item.name]), draft.projectId, '', 'None')}</select>`)
        + field('Vendor (optional)', `<select class="form-control" name="vendorId">${options(state.ledgerVendors.map((item) => [item.id, item.name]), draft.vendorId, '', 'None')}</select>`)
        + field('Paid to (optional)', `<input class="form-control" name="party" maxlength="160" value="${escapeHtml(draft.party)}">`);
    } else if (kind === 'recd') {
      const invoices = state.invoices.filter((invoice) => invoice.snapshot?.companyDetails?.currency === book.currency
        && (invoice.id === draft.invoiceId || invoicePaymentTotals(invoice).due > 0));
      specific = field('Invoice', `<select class="form-control" name="invoiceId" required>${options(invoices.map((invoice) =>
        [invoice.id, `${invoice.number} · ${invoice.clientName || ''} · due ${money(invoicePaymentTotals(invoice).due, book.currency)}`]), draft.invoiceId, 'invoice')}</select>`)
        + field('Payment mode', `<select class="form-control" name="mode" required>${options(PAYMENT_INVOICE_MODES.map((mode) => [mode, mode]), draft.mode, 'mode', 'Select')}</select>`);
    } else {
      specific = field('To account', accountSelect('toAccountId', draft.toAccountId));
    }
    const notices = [...draft.problems.map((text) => ['record-due', text]), ...row.warnings.map((text) => ['record-due', text]), ...draft.notes.map((text) => ['', text])];
    return `<tr class="record-form-row"><td colspan="${columns}"><form data-payment-inbox-form data-message-id="${escapeHtml(message.id)}">
      <p class="record-form-title">${escapeHtml(message.from)}: “${escapeHtml(message.body)}”${draft.attachment ? ` <span class="field-help">(${escapeHtml(draft.attachment)} in WhatsApp — check it there)</span>` : ''}</p>
      ${notices.length ? `<ul class="payment-inbox-notes">${notices.map(([tone, text]) => `<li class="${tone}">${escapeHtml(text)}</li>`).join('')}</ul>` : ''}
      <div class="form-grid form-grid-three">
        ${field('This is a', `<select class="form-control" name="kind" data-payment-inbox-kind data-message-id="${escapeHtml(message.id)}">${Object.entries(PAYMENT_POST_LABELS).map(([value, label]) =>
          `<option value="${value}" ${value === kind ? 'selected' : ''}>${label}</option>`).join('')}</select>`)}
        ${field('Date', `<input class="form-control" type="date" name="date" value="${escapeHtml(draft.date)}" min="${escapeHtml(book.openingDate)}" max="${localDateString()}" required>`)}
        ${field(`Amount (${escapeHtml(book.currency)})`, `<input class="form-control" name="amount" type="number" min="0.01" step="0.01" max="1000000000" value="${draft.amountCents ? (draft.amountCents / 100).toFixed(2) : ''}" required>`)}
        ${field(kind === 'move' ? 'From account' : kind === 'recd' ? 'Received in account' : 'Paid from account', accountSelect('accountId', draft.accountId))}
        ${specific}
        ${field('Reference / UTR (optional)', `<input class="form-control" name="reference" maxlength="60" value="${escapeHtml(draft.reference)}">`)}
        ${field('Note (optional)', `<input class="form-control" name="description" maxlength="400" value="${escapeHtml(draft.description)}">`)}
      </div>
      ${row.warnings.length ? '<label class="package-share-tax"><input type="checkbox" name="notDuplicate" required><span>I checked: this is a new payment, not a duplicate.</span></label>' : ''}
      <div class="accounting-form-actions"><button class="button button-primary" type="submit">Approve &amp; book</button><button class="button button-secondary" type="button" data-action="payment-inbox-review" data-message-id="${escapeHtml(message.id)}">Cancel</button></div>
    </form></td></tr>`;
  };
  const body = shown.map((row) => {
    const open = paymentInboxOpen === row.message.id && row.status === 'new';
    return `<tr${open ? ' class="record-open"' : ''}><td data-mobile-label="Received">${escapeHtml(when(row.message.at))}</td>
      <td data-mobile-label="From"><strong>${escapeHtml(row.message.from)}</strong>${row.message.remote ? '' : `<div class="field-help">${row.message.sample ? 'Sample' : 'Pasted'}</div>`}</td>
      <td data-mobile-label="Message"><span class="payment-inbox-text">${escapeHtml(row.message.body)}</span></td>
      <td data-mobile-label="Reads as">${readsAs(row)}${row.draft.problems.length && row.status === 'new' ? `<div class="field-help record-due">${escapeHtml(row.draft.problems[0])}</div>` : ''}</td>
      <td data-mobile-label="Amount" class="record-money">${row.draft.amountCents ? `<strong>${amount(row.draft.amountCents)}</strong>` : '—'}</td>
      <td data-mobile-label="Status">${statusPill(row)}</td>
      ${canEdit ? `<td>${actions(row)}</td>` : ''}</tr>${open && canEdit ? reviewForm(row) : ''}`;
  }).join('');
  const pendingTotal = pending.filter((row) => row.status === 'new').reduce((sum, row) => sum + row.draft.amountCents, 0);
  const filterBar = `<nav class="accounting-tabs" aria-label="Inbox filter">${[['pending', 'To book'], ['booked', 'Booked'], ['ignored', 'Ignored']].map(([id, label]) =>
    `<button class="button ${paymentInboxFilter === id ? 'button-primary' : 'button-secondary'} button-small" type="button" data-action="payment-inbox-filter" data-filter="${id}" aria-pressed="${paymentInboxFilter === id}">${label} (${groups[id].length})</button>`).join('')}
    ${source ? `<button class="button button-secondary button-small" type="button" data-action="payment-inbox-refresh" ${paymentInboxRemote.loading ? 'disabled' : ''}>${paymentInboxRemote.loading ? 'Loading…' : 'Refresh'}</button>` : ''}</nav>`;
  const connection = source
    ? paymentInboxRemote.error ? `<p class="report-notice" role="alert">${escapeHtml(paymentInboxRemote.error)}</p>`
      : !paymentInboxRemote.loaded ? '<p class="field-help">Loading WhatsApp group messages…</p>' : ''
    : `<p class="report-notice">${bookkeepingSampleAllowed() ? 'Demo workspace: the messages below are fictional samples. In the real workspace, posts in your WhatsApp Business groups appear here automatically.' : 'WhatsApp group messages appear here automatically in the real cloud workspace once WhatsApp Business groups are set up. Until then, paste messages copied from WhatsApp below.'}</p>`;
  return `<section class="section-card"><div class="section-card-heading"><div><h2>WhatsApp payments · To book <strong class="record-due">${amount(pendingTotal)}</strong></h2>
      <p>Payments posted in WhatsApp groups appear here. Click <strong>Review</strong>, check the details and <strong>Approve &amp; book</strong>. Each message can be booked only once${source ? ', and the group gets a ✅ reply' : ''}.</p></div></div>
    <div class="section-card-body">${connection}${filterBar}
      <div class="report-table-wrap"><table class="project-invoice-table mobile-record-table record-table"><thead><tr><th>Received</th><th>From</th><th>Message</th><th>Reads as</th><th class="record-money">Amount</th><th>Status</th>${canEdit ? '<th></th>' : ''}</tr></thead>
      <tbody>${body || `<tr><td colspan="${columns}">${paymentInboxFilter === 'pending' ? 'Nothing to book. New WhatsApp payment posts will appear here.' : 'No messages.'}</td></tr>`}</tbody></table></div>
    </div></section>
    <section class="section-card"><div class="section-card-heading"><div><h2>How to post a payment in WhatsApp</h2><p>Start with the type and the amount. Add the account, and the UTR / reference when there is one.</p></div></div>
      <div class="section-card-body"><ul class="payment-inbox-formats">
        <li><code>PAID 25000 Shankar Timbers Bank 1 UTR 412345678</code> — pays that vendor's open bill</li>
        <li><code>EXP 3500 Office expense printer ink Cash</code> — expense; add a project name for site costs</li>
        <li><code>RECD 50000 INV-045 UPI Bank 1 REF 98765</code> — customer payment against an invoice</li>
        <li><code>MOVE 10000 Bank 1 TO Cash</code> — money moved between your accounts</li></ul>
        <p class="field-help">Amounts like 25,000, 25k or 2.5L work. Add a date like 27/12 if the payment was not today. A screenshot can be sent with the text as its caption. Post each payment once; the ✅ reply shows it is in the books.</p>
        ${canEdit ? `<form data-payment-inbox-paste class="payment-inbox-paste"><label class="field-group"><span class="field-label">Paste messages copied from WhatsApp</span>
          <textarea class="form-control" name="text" rows="3" maxlength="20000" placeholder="[27/12/26, 10:15 am] Ravi: PAID 25000 Shankar Timbers Bank 1 UTR 412345678" required></textarea></label>
          <div class="accounting-form-actions"><button class="button button-secondary" type="submit">Add to inbox</button></div></form>` : ''}</div></section>`;
}

function renderBookkeepingAssets(book, data) {
  const canEdit = hasPermission('accounting.edit');
  const amount = (cents) => money(cents / 100, book.currency);
  const ledgers = normalizeExpenseCategories(state.settings.expenseCategories).filter((entry) => entry.active && entry.type === 'asset');
  const assets = [...data.assetRows].sort((a, b) => Number(Boolean(a.sale)) - Number(Boolean(b.sale)) || b.date.localeCompare(a.date));
  if (bookkeepingSellAssetId && !assets.some((asset) => asset.id === bookkeepingSellAssetId && !asset.sale)) bookkeepingSellAssetId = '';
  const life = (months) => months ? `${months / 12} yr${months === 12 ? '' : 's'}` : 'Not depreciated';
  const total = (key) => assets.reduce((sum, asset) => sum + asset[key], 0);
  const accountSelect = (label, emptyLabel, emptyFirst) => {
    const empty = `<option value="">${escapeHtml(emptyLabel)}</option>`;
    const options = [...book.accounts, bookkeepingPaymentAccount(book, BOOK_OWNER_ACCOUNT_ID)].map((account) => `<option value="${escapeHtml(account.id)}">${escapeHtml(account.name)}</option>`).join('');
    return `<label class="field-group"><span class="field-label">${label}</span><select class="form-control" name="accountId">${emptyFirst ? empty + options : options + empty}</select></label>`;
  };
  const buyForm = !canEdit ? '' : ledgers.length ? `<section class="section-card"><div class="section-card-heading"><div><h2>Add asset purchase</h2><p>Use this for things the business keeps and uses for more than a year: computers, furniture, vehicles, machinery, deposits. The cost goes on the balance sheet, not the P&amp;L, and is spread over its useful life as depreciation.</p></div></div><div class="section-card-body">
    <form data-bookkeeping-asset="buy" data-opening-date="${escapeHtml(book.openingDate)}"><div class="form-grid form-grid-three">
      <label class="field-group"><span class="field-label">Purchase date</span><input class="form-control" type="date" name="date" value="${localDateString()}" max="${localDateString()}" required></label>
      <label class="field-group"><span class="field-label">Asset ledger account</span><select class="form-control" name="ledgerAccountId" required>${ledgers.map((entry) =>
        `<option value="${escapeHtml(entry.id)}">${escapeHtml(`${entry.name} · ${life((entry.lifeYears || 0) * 12)}`)}</option>`).join('')}</select></label>
      <label class="field-group"><span class="field-label">What was bought</span><input class="form-control" name="description" maxlength="500" required placeholder="e.g. Dell laptop for design team"></label>
      <label class="field-group"><span class="field-label">Cost (${escapeHtml(book.currency)})</span><input class="form-control" type="number" name="amount" min="0.01" max="1000000000" step="0.01" required></label>
      ${accountSelect('Paid from account', `Owned before ${book.openingDate} (no payment)`)}
      <label class="field-group"><span class="field-label">Bought from (optional)</span><input class="form-control" name="party" maxlength="160"></label>
    </div><p class="field-help">For "Owned before" (no payment), enter the original purchase date before ${escapeHtml(book.openingDate)}; no paid account is needed. These assets are added at cost and their value is part of opening capital. Useful life comes from the ledger account in Settings.</p>
    <div class="accounting-form-actions"><button class="button button-primary" type="submit">Save asset</button></div></form></div></section>`
    : '<p class="report-notice">No Asset ledger accounts yet. Ask an Admin to add one (for example "Computers & IT equipment", 3 years) in Settings &gt; Ledger accounts.</p>';
  const columns = canEdit ? 9 : 8;
  const sellForm = (asset) => `<tr class="record-form-row"><td colspan="${columns}"><form data-bookkeeping-asset="sell">
      <input type="hidden" name="assetId" value="${escapeHtml(asset.id)}">
      <p class="record-form-title">Sell or write off <strong>${escapeHtml(asset.description)}</strong> · Book value today <strong>${amount(asset.bookValueCents)}</strong></p>
      <div class="form-grid form-grid-three">
        <label class="field-group"><span class="field-label">Date</span><input class="form-control" type="date" name="date" value="${localDateString()}" min="${escapeHtml(asset.date < book.openingDate ? book.openingDate : asset.date)}" max="${localDateString()}" required></label>
        <label class="field-group"><span class="field-label">Sale amount received (${escapeHtml(book.currency)})</span><input class="form-control" type="number" name="amount" min="0" max="1000000000" step="0.01" value="0" required></label>
        ${accountSelect('Received into account', 'None (write-off / scrapped)', true)}
        <label class="field-group"><span class="field-label">Sold to (optional)</span><input class="form-control" name="party" maxlength="160"></label>
        <label class="field-group"><span class="field-label">Note (optional)</span><input class="form-control" name="description" maxlength="500"></label>
      </div><p class="field-help">Enter 0 to write off a lost, scrapped or damaged asset. The difference from book value is shown as a gain or loss in the P&amp;L.</p>
      <div class="accounting-form-actions"><button class="button button-primary" type="submit">Save</button><button class="button button-secondary" type="button" data-action="bookkeeping-sell-asset" data-entry-id="${escapeHtml(asset.id)}">Cancel</button></div>
    </form></td></tr>`;
  const rows = assets.map((asset) => {
    const open = bookkeepingSellAssetId === asset.id;
    const status = asset.sale ? [asset.sale.amountCents ? `Sold ${asset.sale.date}` : `Written off ${asset.sale.date}`, 'status-paid'] : ['In use', 'status-partial'];
    const result = asset.sale ? `<div class="field-help">${asset.saleResultCents >= 0 ? 'Gain' : 'Loss'} ${amount(Math.abs(asset.saleResultCents))}</div>` : '';
    return `<tr${open ? ' class="record-open"' : ''}><td data-mobile-label="Purchase date">${escapeHtml(asset.date)}</td>
      <td data-mobile-label="Asset"><strong>${escapeHtml(asset.description || asset.ledgerAccountName)}</strong>${asset.party ? `<div class="field-help">${escapeHtml(asset.party)}</div>` : ''}</td>
      <td data-mobile-label="Ledger">${escapeHtml(asset.ledgerAccountName)}<div class="field-help">${escapeHtml(life(asset.lifeMonths))}</div></td>
      <td data-mobile-label="Cost" class="record-money"><strong>${amount(asset.amountCents)}</strong></td>
      <td data-mobile-label="Depreciation to date" class="record-money">${amount(asset.accumulatedCents)}</td>
      <td data-mobile-label="Book value" class="record-money"><strong>${amount(asset.bookValueCents)}</strong></td>
      <td data-mobile-label="Paid from">${escapeHtml(bookkeepingPaymentAccount(book, asset.accountId)?.name || 'Owned before opening')}</td>
      <td data-mobile-label="Status"><span class="status-pill ${status[1]}">${escapeHtml(status[0])}</span>${result}</td>
      ${canEdit ? `<td><div class="table-actions">${asset.sale
        ? `<button class="table-action table-action-danger" type="button" data-action="bookkeeping-void" data-entry-id="${escapeHtml(asset.sale.id)}">Undo sale</button>`
        : `<button class="button ${open ? 'button-secondary' : 'button-primary'} button-small" type="button" data-action="bookkeeping-sell-asset" data-entry-id="${escapeHtml(asset.id)}" aria-expanded="${open}">${open ? 'Close' : 'Sell / write off'}</button><button class="table-action table-action-danger" type="button" data-action="bookkeeping-void" data-entry-id="${escapeHtml(asset.id)}">Reverse</button>`}</div></td>` : ''}</tr>
      ${open && canEdit ? sellForm(asset) : ''}`;
  }).join('');
  return `${buyForm}<div class="stat-grid">${[['Total cost of assets in use', assets.filter((asset) => !asset.sale).reduce((sum, asset) => sum + asset.amountCents, 0)],
    ['Depreciation since opening', total('periodDepreciationCents')], ['Book value today', total('bookValueCents')]].map(([label, cents]) =>
    `<article class="stat-card"><div><div class="stat-label">${label}</div><div class="stat-value">${amount(cents)}</div></div></article>`).join('')}</div>
    <section class="section-card"><div class="section-card-heading"><div><h2>Asset register · Book value <strong class="record-total">${amount(total('bookValueCents'))}</strong></h2><p>Depreciation is straight-line, day by day, over the useful life. Book value = cost − depreciation to date.</p></div></div><div class="section-card-body">
    <div class="report-table-wrap"><table class="project-invoice-table mobile-record-table record-table"><thead><tr><th>Purchase date</th><th>Asset</th><th>Ledger</th><th class="record-money">Cost</th><th class="record-money">Depreciation to date</th><th class="record-money">Book value</th><th>Paid from</th><th>Status</th>${canEdit ? '<th></th>' : ''}</tr></thead>
    <tbody>${rows || `<tr><td colspan="${columns}">No assets yet.</td></tr>`}</tbody>
    ${assets.length ? `<tfoot><tr class="record-total-row"><td colspan="3"><strong>Total (${assets.length} asset${assets.length === 1 ? '' : 's'})</strong></td>
      <td data-mobile-label="Cost" class="record-money"><strong>${amount(total('amountCents'))}</strong></td>
      <td data-mobile-label="Depreciation to date" class="record-money"><strong>${amount(total('accumulatedCents'))}</strong></td>
      <td data-mobile-label="Book value" class="record-money"><strong>${amount(total('bookValueCents'))}</strong></td>
      <td colspan="${columns - 6}"></td></tr></tfoot>` : ''}</table></div></div></section>`;
}

function renderBookkeeping() {
  const book = normalizeBookkeeping(state.bookkeeping);
  const heading = `<div class="page-heading"><div><p class="eyebrow">Money in and out</p><h1>Bookkeeping</h1><p>Record income, expenses, liabilities, bank movements and owner transactions.</p></div></div>`;
  if (!book) return `${heading}${renderBookkeepingOpeningBalances()}`;
  let data;
  try {
    data = bookkeepingData(state, { preset: 'all', start: '', end: '' }, localDateString());
  } catch (error) {
    return `${heading}<p class="report-notice" role="alert">${escapeHtml(error instanceof Error ? error.message : 'Bookkeeping could not be calculated.')}</p>`;
  }
  if (paymentInboxSource()) void loadPaymentInbox();
  const inboxCount = paymentInboxMessages().filter((message) => message.status === 'new' && !bookkeepingSourceEntry(book, message.sourceId)).length;
  const tabs = [['accounts', 'Accounts'], ['entries', 'Income, expenses &amp; liabilities'], ['vendors', 'Vendor bills'], ['assets', 'Assets'], ['owners', 'Owners'],
    ['inbox', `WhatsApp payments${inboxCount ? ` <span class="tab-count">${inboxCount}</span>` : ''}`]];
  const tabBar = `<nav class="accounting-tabs" aria-label="Bookkeeping sections">${tabs.map(([id, label]) =>
    `<button class="button ${bookkeepingTab === id ? 'button-primary' : 'button-secondary'}" type="button" data-action="bookkeeping-tab" data-book-tab="${id}" aria-pressed="${bookkeepingTab === id}">${label}</button>`
  ).join('')}</nav>`;
  const showInvoice = hasPermission('view.invoices');
  const unallocatedList = showInvoice ? `: ${data.unallocated.slice(0, 10).map((receipt) =>
    `${escapeHtml(receipt.number)} (${escapeHtml(receipt.date)}${receipt.invalidAccountId ? ', paid before its account opened' : ''})`).join(', ')}${data.unallocated.length > 10 ? ' …' : ''}` : '';
  const warning = data.unallocated.length ? `<p class="report-notice" role="status">${data.unallocated.length} invoice payment(s) have no received-in account${unallocatedList}. Account balances are incomplete until you open the invoice, click Edit on the payment and choose the account.</p>` : '';
  const accountNames = new Map(book.accounts.map((account) => [account.id, account.name]));
  accountNames.set(BOOK_OWNER_ACCOUNT_ID, BOOK_OWNER_MODE);
  const ledgerTypes = [...BOOK_EXPENSE_TYPES, 'income', 'liability-in', 'liability-out'];
  const canEdit = hasPermission('accounting.edit');
  const amount = (cents) => money(cents / 100, book.currency);
  const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
  const moneyCell = (label, cents, tone = '') => `<td data-mobile-label="${label}" class="record-money${cents && tone ? ` ${tone}` : ''}">${cents ? `<strong>${amount(cents)}</strong>` : '—'}</td>`;
  // Transfers show one Amount column; other lists split Money in / Money out so their totals mean something.
  const recordSection = (title, items, { transfer = false } = {}) => {
    const sorted = [...items].sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const sum = (filter) => sorted.filter(filter).reduce((total, item) => total + item.amountCents, 0);
    const totalIn = transfer ? 0 : sum((item) => BOOK_MONEY_IN_TYPES.includes(item.type));
    const totalOut = transfer ? 0 : sum((item) => !BOOK_MONEY_IN_TYPES.includes(item.type));
    const columns = (transfer ? 5 : 6) + (canEdit ? 1 : 0);
    const rows = sorted.map((item) => {
      const kind = ledgerTypes.includes(item.type) ? `${bookkeepingEntryKind(item)}: ${bookkeepingLedgerName(item)}` : item.type === 'owner-in' ? 'Owner contribution' : item.type === 'owner-out' ? 'Owner withdrawal' : '';
      const account = transfer ? `${accountNames.get(item.accountId) || '—'} → ${accountNames.get(item.toAccountId) || '—'}` : accountNames.get(item.accountId) || '—';
      const moneyIn = BOOK_MONEY_IN_TYPES.includes(item.type);
      return `<tr><td data-mobile-label="Date">${escapeHtml(item.date)}</td>
        <td data-mobile-label="Name"><strong>${escapeHtml(item.party || '—')}</strong>${kind ? `<div class="field-help">${escapeHtml(kind)}</div>` : ''}</td>
        <td data-mobile-label="Details">${escapeHtml(item.description || (ledgerTypes.includes(item.type) ? bookkeepingLedgerName(item) : transfer ? 'Transfer' : '—'))}${item.projectName || ['vendor-payment', 'vendor-expense'].includes(item.type) ? `<div class="field-help">Project: ${escapeHtml(item.projectName || 'Unassigned (legacy entry)')}</div>` : ''}</td>
        <td data-mobile-label="${transfer ? 'From → To' : 'Account'}">${escapeHtml(account)}</td>
        ${transfer ? moneyCell('Amount', item.amountCents) : `${moneyCell('Money in', moneyIn ? item.amountCents : 0, 'record-in')}${moneyCell('Money out', moneyIn ? 0 : item.amountCents, 'record-due')}`}
        ${canEdit ? `<td><div class="table-actions"><button class="table-action table-action-danger" type="button" data-action="bookkeeping-void" data-entry-id="${escapeHtml(item.id)}">Reverse</button></div></td>` : ''}</tr>`;
    }).join('');
    const headingTotals = transfer
      ? ` · Total moved <strong class="record-total">${amount(sum(() => true))}</strong>`
      : ` · In <strong class="record-in">${amount(totalIn)}</strong> · Out <strong class="record-due">${amount(totalOut)}</strong>`;
    return `<section class="section-card"><div class="section-card-heading"><div><h2>${title}${headingTotals}</h2></div></div><div class="section-card-body">
      <div class="report-table-wrap"><table class="project-invoice-table mobile-record-table record-table"><thead><tr><th>Date</th><th>Name</th><th>Details</th><th>${transfer ? 'From → To' : 'Account'}</th>${transfer ? '<th class="record-money">Amount</th>' : '<th class="record-money">Money in</th><th class="record-money">Money out</th>'}${canEdit ? '<th></th>' : ''}</tr></thead>
      <tbody>${rows || `<tr><td colspan="${columns}">No entries yet.</td></tr>`}</tbody>
      ${sorted.length ? `<tfoot><tr class="record-total-row"><td colspan="4"><strong>Total (${plural(sorted.length, 'entry', 'entries')})</strong></td>
        ${transfer ? moneyCell('Amount', sum(() => true)) : `${moneyCell('Money in', totalIn, 'record-in')}${moneyCell('Money out', totalOut, 'record-due')}`}
        ${canEdit ? '<td></td>' : ''}</tr></tfoot>` : ''}</table></div></div></section>`;
  };
  let content = '';
  if (bookkeepingTab === 'accounts') {
    content = `<div class="stat-grid">${book.accounts.map((account) => `<article class="stat-card"><div><div class="stat-label">${escapeHtml(account.name)}</div><div class="stat-value">${money(data.balances.get(account.id) / 100, book.currency)}</div></div></article>`).join('')}</div>
      <p class="field-help">Each account starts on its opening date. Balances exclude unallocated payments. Transfers are not income or spending.</p>
      <div class="stat-grid">${[['Customer advances held (liability)', data.customerAdvances], ['Vendor bills due (liability)', data.billRows.reduce((total, bill) => total + bill.dueCents, 0)], ['Other liabilities', data.liabilitiesCents]].map(([label, cents]) =>
        `<article class="stat-card"><div><div class="stat-label">${label}</div><div class="stat-value">${money(cents / 100, book.currency)}</div></div></article>`).join('')}</div>
      <p class="field-help">A customer advance is invoice money received before the work is done. It stays a liability and becomes income as the linked project's work % is recorded.${window.quoteStudioWebEnabled && !hasPermission('view.projects') ? ' Project progress is not available to your role, so advances may be overstated.' : ''}</p>
      ${renderBookkeepingOpeningBalances()}
      ${bookkeepingEntryForm(book, 'transfer', 'Move money between accounts', { destination: true })}
      ${recordSection('Transfers', data.entries.filter((entry) => entry.type === 'transfer'), { transfer: true })}`;
  } else if (bookkeepingTab === 'entries') {
    content = `${bookkeepingLedgerEntryForm(book)}
      ${recordSection('Income, expenses and liabilities', data.entries.filter((entry) => ledgerTypes.includes(entry.type)))}`;
  } else if (bookkeepingTab === 'vendors') {
    content = `${hasPermission('accounting.edit') ? `<section class="section-card"><div class="section-card-heading"><div><h2>Add vendor bill</h2><p>Enter a bill when a vendor invoices you. It is added to the list below as money you owe; pay it from that row.</p></div></div><div class="section-card-body"><form data-bookkeeping-form="bill"><div class="form-grid form-grid-three">
      <label class="field-group"><span class="field-label">Bill date</span><input class="form-control" type="date" name="date" value="${localDateString()}" required></label>
      ${bookkeepingVendorProjectFields()}
      <div class="field-group"><span class="field-label">Old dues</span><label class="package-share-tax"><input type="checkbox" name="oldDues" data-old-dues-toggle><span>Old project dues (no project needed)</span></label></div>
      <label class="field-group"><span class="field-label">Bill amount (${escapeHtml(book.currency)})</span><input class="form-control" type="number" name="amount" min="0.01" max="1000000000" step="0.01" required></label>
      <label class="field-group"><span class="field-label">Note (optional)</span><input class="form-control" name="description" maxlength="500"></label></div><p class="field-help">For bills dated before the opening date, enter only the amount still owed at opening.</p><div class="accounting-form-actions"><button class="button button-primary" type="submit">Save bill</button></div></form></div></section>` : ''}
      ${renderVendorBillsTable(book, data)}`;
  } else if (bookkeepingTab === 'assets') {
    content = renderBookkeepingAssets(book, data);
  } else if (bookkeepingTab === 'owners') {
    content = `<p class="field-help">Owner-account purchases and payments are automatic contributions; receipts retained personally are automatic withdrawals. Do not add them again here. Use the Owners report for the complete breakdown.</p>
      <div class="stat-grid">${[['Owner contributions', data.ownerContributionCents], ['Owner withdrawals', data.ownerWithdrawalCents]].map(([label, cents]) =>
        `<article class="stat-card"><div><div class="stat-label">${label}</div><div class="stat-value">${amount(cents)}</div></div></article>`).join('')}</div>
      ${bookkeepingEntryForm(book, 'owner-in', 'Owner contribution', { partyLabel: 'Owner' })}
      ${bookkeepingEntryForm(book, 'owner-out', 'Owner withdrawal', { partyLabel: 'Owner' })}
      ${recordSection('Owner transactions', data.entries.filter((entry) => ['owner-in', 'owner-out'].includes(entry.type)))}`;
  } else if (bookkeepingTab === 'inbox') {
    content = renderPaymentInbox(book, data);
  }
  return `${heading}${tabBar}${warning}${content}`;
}

function renderBookChartBars(rows, format, tone = '') {
  if (!rows.length) return '<p class="dashboard-chart-empty">Nothing to show for this period.</p>';
  const max = Math.max(0, ...rows.map(([, cents]) => Math.abs(cents)));
  return `<div class="book-chart-bars">${rows.map(([label, cents, rowTone = tone], index) => `<div class="book-chart-bar-row">
    <span class="book-chart-bar-label" title="${escapeHtml(label)}">${escapeHtml(label)}</span>
    <span class="book-chart-bar-track" aria-hidden="true"><span class="book-chart-bar-fill dashboard-palette-${index % 5}${cents < 0 ? ' is-negative' : rowTone ? ` is-${rowTone}` : ''}" style="width:${max ? Math.abs(cents) / max * 100 : 0}%"></span></span>
    <strong>${escapeHtml(format(cents))}</strong></div>`).join('')}</div>`;
}

function renderBookChartStack(label, parts, total, scale, format) {
  const visible = parts.filter(([, cents]) => cents > 0);
  return `<div class="book-chart-stack-row"><header><span>${escapeHtml(label)}</span><strong>${escapeHtml(format(total))}</strong></header>
    <div class="book-chart-stack" role="img" aria-label="${escapeHtml(`${label}: ${visible.map(([name, cents]) => `${name} ${format(cents)}`).join(', ')}`)}">${visible.map(([name, cents], index) =>
      `<span class="dashboard-palette-${index % 5}" style="width:${scale ? cents / scale * 100 : 0}%" title="${escapeHtml(`${name}: ${format(cents)}`)}"></span>`).join('')}</div>
    <div class="book-chart-stack-key">${parts.map(([name, cents], index) => `<span><i class="dashboard-palette-${index % 5}"></i>${escapeHtml(name)} ${escapeHtml(format(cents))}</span>`).join('')}</div></div>`;
}

// Income and expenses month by month (latest 12 months of the selected period), on the same basis as the P&L.
function bookkeepingMonthlyProfit(data, period, through) {
  const opening = normalizeBookkeeping(data.bookkeeping).openingDate;
  const start = period.preset === 'all' || !validAccountingDate(period.start) || period.start < opening ? opening : period.start;
  const months = [];
  for (let cursor = new Date(`${start.slice(0, 7)}-01T00:00:00`); localDateString(cursor) <= through; cursor.setMonth(cursor.getMonth() + 1)) {
    const first = localDateString(cursor);
    const last = localDateString(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0));
    months.push([first < start ? start : first, last > through ? through : last, cursor.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })]);
  }
  return months.slice(-12).map(([monthStart, monthEnd, label]) => {
    const month = bookkeepingData(data, { preset: 'custom', start: monthStart, end: monthEnd }, monthEnd);
    const income = month.customerIncomeCents + month.otherIncomeCents + month.assetGainCents;
    const expenses = month.billExpenseCents + month.directExpenseCents + month.depreciationCents + month.assetLossCents;
    return { label, income, expenses, net: income - expenses };
  });
}

function renderBookChartTrend(months, format) {
  if (!months.length) return '<p class="dashboard-chart-empty">No months in this period.</p>';
  const max = Math.max(0, ...months.flatMap((month) => [month.income, month.expenses]));
  const compact = (cents) => new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(cents / 100);
  return `<div class="book-chart-trend">${months.map((month) => `<div class="book-chart-month" title="${escapeHtml(`${month.label} · Income ${format(month.income)} · Expenses ${format(month.expenses)} · Net ${format(month.net)}`)}">
      <div class="book-chart-month-plot" aria-hidden="true"><span class="book-chart-income" style="height:${max ? month.income / max * 100 : 0}%"></span><span class="book-chart-expense" style="height:${max ? month.expenses / max * 100 : 0}%"></span></div>
      <span>${escapeHtml(month.label)}</span><span class="book-chart-month-net${month.net < 0 ? ' is-negative' : ''}">${escapeHtml(compact(month.net))}</span></div>`).join('')}</div>
    <div class="book-chart-legend"><span class="is-income">Income</span><span class="is-expense">Expenses</span><span>Bottom figure: net profit / loss</span></div>`;
}

function renderBookkeepingReport(tab, period) {
  if (!state.bookkeeping) return `<section class="section-card"><div class="section-card-body"><p>Set up bookkeeping before viewing this report.</p><button class="button button-primary" type="button" data-nav="bookkeeping">Open Bookkeeping</button></div></section>`;
  const through = period.preset === 'all' ? localDateString() : period.end;
  let data;
  try {
    data = bookkeepingData(state, period, through);
  } catch (error) {
    return `<p class="report-notice" role="alert">${escapeHtml(error instanceof Error ? error.message : 'The report could not be calculated.')}</p>`;
  }
  const { book } = data;
  const names = new Map(book.accounts.map((account) => [account.id, account.name]));
  names.set(BOOK_OWNER_ACCOUNT_ID, BOOK_OWNER_MODE);
  const sum = (items) => {
    const total = items.reduce((result, item) => result + item.amountCents, 0);
    if (!Number.isSafeInteger(total)) throw new Error('Bookkeeping totals exceed the supported precision.');
    return total;
  };
  const format = (cents) => money(cents / 100, book.currency);
  const itemRows = (items, ledger = false) => items.map((item) => `<tr><td>${escapeHtml(item.date)}</td><td>${escapeHtml(item.party || '—')}</td><td>${escapeHtml(item.description || bookkeepingLedgerName(item))}</td><td>${escapeHtml(names.get(item.accountId) || '—')}</td><td>${format(item.amountCents)}</td>${ledger ? `<td>${escapeHtml(bookkeepingLedgerName(item))}</td><td>${escapeHtml(item.projectName || ({ 'office-expense': 'Office', salary: 'Payroll', expense: '—', income: '—', 'liability-in': 'Received', 'liability-out': 'Paid back' })[item.type] || 'Unassigned (legacy entry)')}</td>` : ''}</tr>`).join('');
  const canInvoices = hasPermission('view.invoices');
  const canProjects = hasPermission('view.projects');
  // Cloud roles without Projects access do not receive project records, so work progress is unknown to them.
  const progressHidden = Boolean(window.quoteStudioWebEnabled) && !canProjects;
  const invoiceCells = (row) => `<td>${escapeHtml(canInvoices ? row.number : 'Invoice')}</td><td>${escapeHtml(canInvoices ? row.party || '—' : '—')}</td><td>${escapeHtml(row.linked ? (canProjects && row.projectName) || 'Linked project' : 'No project yet')}</td>`;
  const payable = data.billRows.reduce((total, bill) => total + bill.dueCents, 0);
  const usesWork = ['income', 'liabilities', 'profit-loss', 'balance-sheet'].includes(tab);
  const table = (rows, headers = '<th>Date</th><th>Name</th><th>Details</th><th>Account</th><th>Amount</th>') =>
    `<div class="report-table-wrap"><table class="project-invoice-table"><thead><tr>${headers}</tr></thead><tbody>${rows || `<tr><td colspan="${(headers.match(/<th>/g) || []).length}">No entries for this period.</td></tr>`}</tbody></table></div>`;
  const otherCurrencies = state.invoices.some((invoice) => invoice.snapshot.companyDetails.currency !== book.currency);
  const warnings = [
    ...(data.unallocated.length ? [`${data.unallocated.length} invoice payment(s) are unallocated; account balances are incomplete.`] : []),
    ...(data.missingPaymentDates ? [`${data.missingPaymentDates} invoice payment(s) have no valid date and are excluded.`] : []),
    ...(data.missingInvoiceDates ? [`${data.missingInvoiceDates} invoice(s) have no valid issue date and are excluded from customer dues.`] : []),
    ...(otherCurrencies ? [`Invoices in other currencies are excluded; amounts are not converted.`] : []),
    ...(usesWork && progressHidden ? ['Project work progress is not available to your role, so customer income, advances and dues cannot be split correctly here. Ask an Admin for Projects View access.'] : []),
    ...(usesWork && !progressHidden && data.unlinkedInvoices ? [`${data.unlinkedInvoices} invoice(s) have no single linked project. Their work counts as 0%, so money received on them is shown as customer advance. Create the project from the invoice and record its progress.`] : []),
    ...([...data.balances.values()].some((balance) => balance < 0) ? ['One or more accounts have a negative balance; check opening balances and entries.'] : [])
  ];
  let title = '';
  let content = '';
  try {
    if (tab === 'collection') {
      title = 'Collection';
      content = `<p>Invoice payments received on or after the opening date, plus independent project receipts retained in Owner account. Other independent project payments are not included. Owner-account receipts count as collected and as owner withdrawals, not business cash.</p>${table(data.periodReceipts.map((item) =>
        `<tr><td>${escapeHtml(item.date)}</td><td>${escapeHtml(hasPermission('view.invoices') ? item.party || '—' : '—')}</td><td>${escapeHtml(hasPermission('view.invoices') ? item.number : 'Invoice payment')}</td><td>${escapeHtml(names.get(item.accountId) || 'Unallocated')}</td><td>${format(item.amountCents)}</td></tr>`).join(''))}
        <p><strong>Total collected: ${format(data.collectionsCents)}</strong></p>`;
    } else if (tab === 'deposits') {
      title = 'Deposits and balances';
      content = `<p>Account balances as of ${escapeHtml(through)}. Transfers between accounts are not income.</p>${table(book.accounts.map((account) =>
        `<tr><td>${escapeHtml(account.name)}</td><td>${format(data.balances.get(account.id))}</td></tr>`).join(''), '<th>Account</th><th>Balance</th>')}`;
    } else if (tab === 'spending') {
      title = 'Spending';
      const categoryGroups = new Map();
      for (const entry of data.spending) {
        const label = bookkeepingLedgerName(entry);
        const total = (categoryGroups.get(label) || 0) + entry.amountCents;
        if (!Number.isSafeInteger(total)) throw new Error('Expense totals exceed supported precision.');
        categoryGroups.set(label, total);
      }
      const categories = [...categoryGroups].map(([label, total]) =>
        `<tr><td>${escapeHtml(label)}</td><td>${format(total)}</td></tr>`).join('');
      content = `<p>Expenses paid in the selected period, separated by ledger account, project and bank or cash account.</p>${table(categories, '<th>Expense ledger account</th><th>Total paid</th>')}
        ${table(itemRows(data.spending, true), '<th>Date</th><th>Name</th><th>Details</th><th>Account</th><th>Amount</th><th>Ledger account</th><th>Project</th>')}<p><strong>Total spending: ${format(data.spendingCents)}</strong></p>`;
    } else if (tab === 'income') {
      title = 'Income';
      const rows = data.customerRows.filter((row) => row.totalCents || row.periodEarnedCents).map((row) =>
        `<tr>${invoiceCells(row)}<td>${format(row.totalCents)}</td><td>${row.workPercent}%</td><td>${format(row.earnedCents)}</td><td>${format(row.periodEarnedCents)}</td></tr>`).join('');
      content = `<p>Customer income is counted as work is completed: invoice total × work % recorded on the linked project. Money received before the work is done is a customer advance, shown under Liabilities.</p>
        ${table(rows, '<th>Invoice</th><th>Customer</th><th>Project</th><th>Invoice total</th><th>Work done</th><th>Income to date</th><th>Income in period</th>')}
        <p><strong>Customer income in period: ${format(data.customerIncomeCents)}</strong></p>
        <h3>Other income</h3>${table(itemRows(data.otherIncome, true), '<th>Date</th><th>Name</th><th>Details</th><th>Account</th><th>Amount</th><th>Ledger account</th><th>Project</th>')}
        <p><strong>Other income in period: ${format(data.otherIncomeCents)}</strong></p>
        <p><strong>Total income in period: ${format(data.customerIncomeCents + data.otherIncomeCents)}</strong></p>`;
    } else if (tab === 'liabilities') {
      title = 'Liabilities';
      const advanceRows = data.customerRows.filter((row) => row.advanceCents).map((row) =>
        `<tr>${invoiceCells(row)}<td>${format(row.receivedCents)}</td><td>${format(row.earnedCents)}</td><td>${format(row.advanceCents)}</td></tr>`).join('');
      const movements = data.periodEntries.filter((entry) => ['liability-in', 'liability-out'].includes(entry.type));
      content = `<p>What the business owes as of ${escapeHtml(through)}. A customer advance is money received on an invoice before that much work is done; it reduces as the project's work % is recorded.</p>
        <div class="stat-grid">${[['Customer advances', data.customerAdvances], ['Vendor bills due', payable], ['Other liabilities', data.liabilitiesCents],
          ['Total liabilities', data.customerAdvances + payable + data.liabilitiesCents]].map(([label, cents]) =>
          `<article class="stat-card"><div><div class="stat-label">${label}</div><div class="stat-value">${format(cents)}</div></div></article>`).join('')}</div>
        <h3>Customer advances</h3>${table(advanceRows, '<th>Invoice</th><th>Customer</th><th>Project</th><th>Received</th><th>Value of work done</th><th>Advance held</th>')}
        ${data.ownerProjectReceipts.length ? `<h3>Independent project advances retained by owner</h3>${table(itemRows(data.ownerProjectReceipts))}
          <p class="field-help">These receipts remain customer advances until the project is linked to an invoice. They also count as owner withdrawals; business bank balances are unchanged.</p>` : ''}
        <h3>Liability ledger accounts</h3>${table(data.liabilities.map((entry) => `<tr><td>${escapeHtml(entry.name)}</td><td>${format(entry.balanceCents)}</td></tr>`).join(''), '<th>Ledger account</th><th>Balance owed</th>')}
        <h3>Liability entries in period</h3>${table(itemRows(movements, true), '<th>Date</th><th>Name</th><th>Details</th><th>Account</th><th>Amount</th><th>Ledger account</th><th>Movement</th>')}
        <p class="field-help">Vendor bills due are listed in the Vendors report.</p>`;
    } else if (tab === 'vendors') {
      title = 'Vendor payments by project';
      const report = bookkeepingVendorReportData(data, period, through);
      const rows = report.groups.map((group) => `<tr><td>${escapeHtml(group.vendor)}</td><td>${escapeHtml(group.project)}</td><td>${format(group.billed)}</td><td>${format(group.paid)}</td><td>${format(group.pending)}</td><td>${format(group.periodPaid)}</td></tr>`).join('');
      const accountRows = report.accounts.map((group) => `<tr><td>${escapeHtml(group.vendor)}</td><td>${escapeHtml(group.project)}</td><td>${escapeHtml(names.get(group.accountId) || 'Unassigned account')}</td><td>${format(group.paid)}</td><td>${format(group.periodPaid)}</td></tr>`).join('');
      content = `<p>Paid and pending are cumulative through ${escapeHtml(through)}. Payments in period use the selected dates. Direct vendor expenses are paid in full and do not create pending bills. Office and salary expenses are excluded.</p>
        <div class="stat-grid"><article class="stat-card"><div><div class="stat-label">Total payment made</div><div class="stat-value">${format(report.totals.paid)}</div></div></article>
        <article class="stat-card"><div><div class="stat-label">Total pending</div><div class="stat-value">${format(report.totals.pending)}</div></div></article>
        <article class="stat-card"><div><div class="stat-label">Payments in period</div><div class="stat-value">${format(report.totals.periodPaid)}</div></div></article></div>
        ${table(rows, '<th>Vendor</th><th>Project</th><th>Bills / direct expenses</th><th>Paid to date</th><th>Pending</th><th>Paid in period</th>')}
        <h3>Payments by account and project</h3>${table(accountRows, '<th>Vendor</th><th>Project</th><th>Account</th><th>Paid to date</th><th>Paid in period</th>')}
        <p class="field-help">Unmapped historical entries remain Unassigned. For a legacy bill, pending remains on its original unassigned bill; newly mapped payments appear against their selected project. Corrections and reversals restate earlier reports.</p>`;
    } else if (tab === 'profit-loss') {
      title = 'Profit & loss';
      const income = data.customerIncomeCents + data.otherIncomeCents + data.assetGainCents;
      const expenses = data.billExpenseCents + data.directExpenseCents + data.depreciationCents + data.assetLossCents;
      const groups = new Map();
      const accounts = new Map(normalizeExpenseCategories(state.settings.expenseCategories).map((account) => [account.id, account]));
      const heads = new Map(normalizeExpenseSubheads(state.settings.expenseSubheads).map((head) => [head.id, head]));
      for (const entry of data.directExpenses) {
        const account = accounts.get(entry.ledgerAccountId || entry.expenseCategoryId || entry.type);
        const id = account?.expenseSubheadId || '';
        const head = id && heads.get(id);
        if (id && !head) throw new Error('An expense account refers to a missing sub-head. Reconnect and review Settings.');
        if (!groups.has(id)) groups.set(id, { label: head ? head.name : 'Unassigned expenses', total: 0, accounts: new Map() });
        const group = groups.get(id);
        const label = bookkeepingLedgerName(entry);
        group.total += entry.amountCents;
        group.accounts.set(label, (group.accounts.get(label) || 0) + entry.amountCents);
        if (!Number.isSafeInteger(group.total) || !Number.isSafeInteger(group.accounts.get(label))) throw new Error('Expense totals exceed supported precision.');
      }
      const line = (label, cents, strong = false) => `<tr><td>${strong ? `<strong>${label}</strong>` : label}</td><td>${strong ? `<strong>${format(cents)}</strong>` : format(cents)}</td></tr>`;
      const rows = [
        '<tr><th colspan="2">Income</th></tr>',
        line('Customer income (work completed)', data.customerIncomeCents), line('Other income', data.otherIncomeCents),
        ...(data.assetGainCents ? [line('Gain on sale of assets', data.assetGainCents)] : []),
        line('Total income', income, true),
        '<tr><th colspan="2">Expenses</th></tr>',
        line('Vendor bills (project costs, by bill date)', data.billExpenseCents),
        ...[...groups.values()].flatMap((group) => [
          line(escapeHtml(group.label), group.total, true),
          ...[...group.accounts].map(([label, cents]) => line(`&nbsp;&nbsp;${escapeHtml(label)}`, cents))
        ]),
        ...(data.depreciationCents ? [line('Depreciation on assets', data.depreciationCents)] : []),
        ...(data.assetLossCents ? [line('Loss on sale / write-off of assets', data.assetLossCents)] : []),
        line('Total expenses', expenses, true),
        line(income - expenses >= 0 ? 'Net profit' : 'Net loss', income - expenses, true)
      ].join('');
      const monthly = bookkeepingMonthlyProfit(state, period, through);
      const expenseBars = [['Vendor bills', data.billExpenseCents], ...[...groups.values()].map((group) => [group.label, group.total]), ['Depreciation', data.depreciationCents], ['Asset losses', data.assetLossCents]]
        .filter(([, cents]) => cents).sort((a, b) => b[1] - a[1]);
      const charts = `<div class="book-chart-grid">
        <article class="dashboard-chart-card"><h3>Income vs expenses</h3><p>Selected period</p>${renderBookChartBars([['Income', income, 'income'], ['Expenses', expenses, 'expense'], [income - expenses >= 0 ? 'Net profit' : 'Net loss', income - expenses, 'income']], format)}</article>
        <article class="dashboard-chart-card"><h3>Monthly profit trend</h3><p>Latest ${monthly.length} month${monthly.length === 1 ? '' : 's'} of the period</p>${renderBookChartTrend(monthly, format)}</article>
        <article class="dashboard-chart-card"><h3>Where the money went</h3><p>Expenses by sub-head and other costs</p>${renderBookChartBars(expenseBars, format, 'expense')}</article>
      </div>`;
      content = `<p>Income is counted when work is completed, not when money arrives. Vendor bills are costs on their bill date; paying a bill only reduces vendor dues. Other expenses are counted when paid. Asset purchases are not expenses: their cost is spread over their useful life as depreciation. Amounts include tax. Owner transactions, transfers and liability entries are excluded. This is a management report, not a statutory or tax statement.</p>
        ${charts}
        <div class="report-table-wrap"><table class="project-invoice-table"><thead><tr><th>Item</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="field-help">Direct expenses use each ledger account's current sub-head, including in past periods. Vendor bills, depreciation and asset losses remain separate. Money received from customers in this period: ${format(data.collectionsCents)}. Any part received ahead of the work is held as a customer advance (liability), not income. Bills dated before the bookkeeping opening date and Old project dues are earlier years' costs, so they appear only on the balance sheet.</p>`;
    } else if (tab === 'owners') {
      title = 'Owners';
      content = `<p>Includes manual owner transactions and automatic equity movements from Owner account. Personal payments are contributions; money received and retained personally is a withdrawal. Do not record the automatic movements again.</p>
        <h3>Contributions: ${format(data.ownerContributionCents)}</h3>${table(itemRows(data.ownerContributions))}
        <h3>Withdrawals: ${format(data.ownerWithdrawalCents)}</h3>${table(itemRows(data.ownerWithdrawals))}`;
    } else if (tab === 'balance-sheet') {
      title = 'Balance sheet';
      // Equity always uses everything since the opening date, whatever report period is selected.
      const all = period.preset === 'all' ? data : bookkeepingData(state, { preset: 'all', start: '', end: '' }, through);
      const allPayable = all.billRows.reduce((total, bill) => total + bill.dueCents, 0);
      const cash = [...all.balances.values()].reduce((total, balance) => total + balance, 0);
      const assetGroups = new Map();
      for (const row of all.assetRows.filter((item) => !item.sale)) {
        assetGroups.set(row.ledgerAccountId, { name: row.ledgerAccountName, cents: (assetGroups.get(row.ledgerAccountId)?.cents || 0) + row.bookValueCents });
      }
      const assets = cash + all.workDue + all.assetBookCents;
      const liabilities = all.customerAdvances + allPayable + all.liabilitiesCents;
      const currentAssets = cash + all.workDue;
      const currentLiabilities = all.customerAdvances + allPayable;
      const ownerIn = all.ownerContributionCents;
      const ownerOut = all.ownerWithdrawalCents;
      const openingCapital = all.openingCashCents + all.openingCustomerNetCents - all.openingBillsCents + all.openingAssetsCents;
      const profit = all.customerIncomeCents + all.otherIncomeCents + all.assetGainCents
        - all.billExpenseCents - all.directExpenseCents - all.depreciationCents - all.assetLossCents;
      const equity = openingCapital + ownerIn - ownerOut - all.oldDuesAfterOpeningCents + profit;
      const difference = assets - liabilities - equity;
      if (![cash, assets, liabilities, equity, difference].every(Number.isSafeInteger)) throw new Error('Bookkeeping totals exceed the supported precision.');
      const line = (label, cents, strong = false) => `<tr><td>${strong ? `<strong>${label}</strong>` : label}</td><td>${strong ? `<strong>${format(cents)}</strong>` : format(cents)}</td></tr>`;
      const section = (heading, rows) => `<tr><th colspan="2">${heading}</th></tr>${rows.join('')}`;
      const rows = [
        section('Current assets', [...book.accounts.map((account) => line(escapeHtml(account.name), all.balances.get(account.id))),
          line('Due from customers for work done', all.workDue),
          line('Total current assets', currentAssets, true)]),
        section('Non-current assets', [
          ...[...assetGroups.values()].map((group) => line(`${escapeHtml(group.name)} (book value after depreciation)`, group.cents)),
          line('Total non-current assets', all.assetBookCents, true)]),
        line('Total assets', assets, true),
        section('Current liabilities', [line('Vendor bills due', allPayable), line('Customer advances', all.customerAdvances),
          line('Total current liabilities', currentLiabilities, true)]),
        section('Non-current liabilities', [
          '<tr><td>Maturity dates are not recorded; see unclassified liabilities below.</td><td>—</td></tr>']),
        section('Other liabilities (maturity unclassified)', [
          ...all.liabilities.map((entry) => line(escapeHtml(entry.name), entry.balanceCents)),
          line('Total unclassified liabilities', all.liabilitiesCents, true)]),
        line('Total liabilities', liabilities, true),
        section('Owner equity', [line(`Opening capital (as of ${escapeHtml(book.openingDate)})`, openingCapital),
          line('Owner contributions', ownerIn), line('Owner withdrawals', -ownerOut),
          ...(all.oldDuesAfterOpeningCents ? [line('Old project dues recorded after opening (earlier years\' costs)', -all.oldDuesAfterOpeningCents)] : []),
          line(`Profit / loss since ${escapeHtml(book.openingDate)}`, profit), line('Total equity', equity, true)]),
        line('Total liabilities and equity', liabilities + equity, true)
      ].join('');
      const assetParts = [['Current assets', currentAssets], ['Non-current assets', all.assetBookCents]];
      const fundingParts = [['Current liabilities', currentLiabilities], ['Unclassified liabilities', all.liabilitiesCents], ['Owner equity', equity]];
      const positive = (parts) => parts.reduce((total, [, cents]) => total + Math.max(0, cents), 0);
      const scale = Math.max(positive(assetParts), positive(fundingParts));
      const charts = `<div class="book-chart-grid">
        <article class="dashboard-chart-card"><h3>Assets = Liabilities + Equity</h3><p>As of ${escapeHtml(through)}</p>
          ${renderBookChartStack('What the business owns (assets)', assetParts, assets, scale, format)}
          ${renderBookChartStack('How it is funded (liabilities + equity)', fundingParts, liabilities + equity, scale, format)}</article>
        <article class="dashboard-chart-card"><h3>Financial position</h3><p>Totals compared</p>${renderBookChartBars([['Total assets', assets], ['Total liabilities', liabilities, 'expense'], ['Owner equity', equity, 'income']], format)}</article>
        <article class="dashboard-chart-card"><h3>What the business owes</h3><p>Liabilities by type</p>${renderBookChartBars(fundingParts.slice(0, -1).filter(([, cents]) => cents), format, 'expense')}</article>
      </div>`;
      content = `<p>Position as of ${escapeHtml(through)} using current invoice details and recorded project work. Opening capital is worked out from the opening account balances, customer positions and vendor bills dated before the opening date. Amounts include tax. This is a management report, not a statutory balance sheet.</p>
        <p class="field-help">Automatic report grouping: bank/cash balances and dues for completed work are current assets; Asset ledger accounts are non-current assets. Vendor dues and customer advances are current liabilities. Loans and other liabilities remain unclassified because repayment dates are not recorded; no non-current liability amount is assumed. This grouping assumes normal operating-cycle settlement and long-term use of assets; deposit maturity and restricted bank balances are not recorded. No transactions or Settings are changed.</p>
        <p class="${difference ? 'report-notice' : 'field-help'}" role="status">${difference ? `Not balanced: difference of ${format(difference)}. Usually caused by unallocated or undated invoice payments; open the invoice and choose the received-in account on each payment.` : 'Balanced ✔ Assets equal liabilities plus equity.'}</p>
        ${charts}
        <div class="report-table-wrap"><table class="project-invoice-table"><thead><tr><th>Item</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="field-help">Invoice balance still to be received (payment pending): ${format(all.receivables)}. This includes work not yet done, so it is not an asset yet.</p>`;
    }
  } catch (error) {
    return `<p class="report-notice" role="alert">${escapeHtml(error instanceof Error ? error.message : 'The report could not be calculated.')}</p>`;
  }
  return `${warnings.map((warning) => `<p class="report-notice" role="status">${escapeHtml(warning)}</p>`).join('')}
    <section class="section-card"><div class="section-card-heading"><div><h2>${title}</h2><p>${escapeHtml(book.currency)} · bookkeeping starts ${escapeHtml(book.openingDate)} · corrections restate earlier reports</p></div></div><div class="section-card-body">${content}</div></section>`;
}

function renderReports() {
  const canInvoices = hasPermission('view.invoices');
  const canCustomers = hasPermission('view.customers');
  const canQuotes = hasPermission('view.quotes');
  const canProjects = hasPermission('view.projects');
  const canBookkeeping = hasPermission('view.accounting');
  const reportTabs = [
    ...(canInvoices ? [['invoices', 'Invoices']] : []),
    ...(canInvoices && canCustomers ? [['customers', 'Customers']] : []),
    ...(canQuotes ? [['quotations', 'Quotations']] : []),
    ...(canProjects ? [['projects', 'Projects']] : []),
    ...(canBookkeeping ? [['collection', 'Collection'], ['deposits', 'Deposits'], ['income', 'Income'], ['spending', 'Spending'], ['vendors', 'Vendors'],
      ['liabilities', 'Liabilities'], ['profit-loss', 'Profit & loss'], ['owners', 'Owners'], ['balance-sheet', 'Balance sheet']] : [])
  ];
  if (!reportTabs.some(([id]) => id === businessReportTab)) businessReportTab = reportTabs[0]?.[0] || '';
  const financialReport = ['collection', 'deposits', 'income', 'spending', 'vendors', 'liabilities', 'profit-loss', 'owners', 'balance-sheet'].includes(businessReportTab);
  const invoices = canInvoices ? state.invoices.filter((invoice) => dateInReportPeriod(invoice.snapshot.issueDate, businessReportPeriod)) : [];
  const quotes = canQuotes ? state.quotes.filter((quote) => dateInReportPeriod(quote.issueDate, businessReportPeriod)) : [];
  const projects = canProjects ? state.projects.filter((project) => dateInReportPeriod(project.startDate, businessReportPeriod)) : [];
  const missingDates = businessReportPeriod.preset === 'all' ? [] : [
    ...(canInvoices ? [`${state.invoices.filter((invoice) => !validAccountingDate(invoice.snapshot.issueDate)).length} invoices`] : []),
    ...(canQuotes ? [`${state.quotes.filter((quote) => !validAccountingDate(quote.issueDate)).length} quotations`] : []),
    ...(canProjects ? [`${state.projects.filter((project) => !validAccountingDate(project.startDate)).length} projects`] : [])
  ];
  const invoiceGroups = canInvoices ? reportInvoiceGroups(invoices) : new Map();
  const customerGroups = new Map();
  if (canInvoices && canCustomers) {
    for (const invoice of invoices) {
      const customer = customerForDocument(invoice.snapshot);
      const currency = invoice.snapshot.companyDetails.currency;
      const key = `${customer ? customer.id : `unlinked:${invoice.id}`}|${currency}`;
      const group = customerGroups.get(key) || {
        name: customer ? [customer.name, customer.phone].filter(Boolean).join(' · ') : `Unlinked: ${invoice.clientName || invoice.number}`,
        currency, count: 0, invoiceTotal: 0, received: 0, due: 0, credit: 0
      };
      const totals = invoicePaymentTotals(invoice);
      group.count += 1;
      for (const field of ['invoiceTotal', 'received', 'due', 'credit']) group[field] += Math.round(totals[field] * 100);
      customerGroups.set(key, group);
    }
  }
  const currencyRows = [...invoiceGroups].map(([currency, group]) => `<tr><td>${escapeHtml(currency)}</td><td>${group.count}</td><td>${money(group.invoiceTotal / 100, currency)}</td><td>${money(group.received / 100, currency)}</td><td>${money(group.due / 100, currency)}</td><td>${money(group.credit / 100, currency)}</td></tr>`).join('');
  const customerRows = [...customerGroups.values()].map((group) => `<tr><td>${escapeHtml(group.name)}</td><td>${escapeHtml(group.currency)}</td><td>${group.count}</td><td>${money(group.invoiceTotal / 100, group.currency)}</td><td>${money(group.received / 100, group.currency)}</td><td>${money(group.due / 100, group.currency)}</td><td>${money(group.credit / 100, group.currency)}</td></tr>`).join('');
  const converted = canQuotes && canInvoices
    ? quotes.filter((quote) => state.invoices.some((invoice) => invoice.quoteId === quote.id)).length
    : 0;
  const projectFinances = canProjects ? projectFinancialGroups(projects) : null;
  const projectRows = projectFinances ? [...projectFinances.groups].map(([currency, group]) =>
    `<tr><td>${escapeHtml(currency)}</td><td>${group.count}</td><td>${money(group.budget / 100, currency)}</td><td>${money(group.received / 100, currency)}</td><td>${money(group.workValue / 100, currency)}</td><td>${money(group.advance / 100, currency)}</td><td>${money(group.due / 100, currency)}</td><td>${money(group.credit / 100, currency)}</td></tr>`).join('') : '';
  return `<div class="page-heading"><div><p class="eyebrow">Business overview</p><h1>Reports</h1><p>Figures are based on current saved records and balances.</p></div></div>
    ${state.sampleData ? '<p class="report-notice"><strong>Sample data:</strong> These records are fictional and must not be sent as real business documents.</p>' : ''}
    <nav class="accounting-tabs" aria-label="Report sections">${reportTabs.map(([id, label]) =>
      `<button class="button ${businessReportTab === id ? 'button-primary' : 'button-secondary'}" type="button" data-action="business-report-tab" data-report-tab="${id}" aria-pressed="${businessReportTab === id}">${label}</button>`
    ).join('')}</nav>
    <section class="section-card"><div class="section-card-heading"><div><h2>Report period</h2><p>${financialReport ? 'Collections and spending use payment dates. Balances and dues are cumulative through the selected end date; All dates uses today.' : 'Filters invoices and quotations by issue date and projects by start date. Payment totals, balances, statuses and conversion reflect current records, not activity or balances as of the period end.'}</p></div></div><div class="section-card-body">
      <form id="businessReportPeriodForm" data-period-form class="form-grid form-grid-three">${reportPeriodFields(businessReportPeriod)}<button class="button button-secondary" type="submit">Show report</button></form>
      ${!financialReport && missingDates.length ? `<p class="field-help">Excluded for missing or invalid dates: ${escapeHtml(missingDates.join(', '))}. Select All dates to include them.</p>` : ''}
    </div></section>
    ${financialReport ? renderBookkeepingReport(businessReportTab, businessReportPeriod) : ''}
    <div class="settings-stack">
      ${canInvoices && businessReportTab === 'invoices' ? `<section class="section-card"><div class="section-card-heading"><div><h2>Invoice sales, payments and balances</h2><p>Current invoice versions only; currencies are not combined. Balances and credits are summed per invoice.</p></div></div>
        <div class="section-card-body"><div class="report-table-wrap"><table class="project-invoice-table"><thead><tr><th>Currency</th><th>Invoices</th><th>Invoiced</th><th>Received</th><th>Due</th><th>Credit</th></tr></thead><tbody>${currencyRows || '<tr><td colspan="6">No invoices yet.</td></tr>'}</tbody></table></div></div></section>` : ''}
      ${canInvoices && canCustomers && businessReportTab === 'customers' ? `<section class="section-card"><div class="section-card-heading"><div><h2>Customer-wise sales and balances</h2><p>Invoices without a linked customer or a unique phone match are shown separately.</p></div></div>
        <div class="section-card-body"><div class="report-table-wrap"><table class="project-invoice-table"><thead><tr><th>Customer</th><th>Currency</th><th>Invoices</th><th>Invoiced</th><th>Received</th><th>Due</th><th>Credit</th></tr></thead><tbody>${customerRows || '<tr><td colspan="7">No invoices yet.</td></tr>'}</tbody></table></div></div></section>` : ''}
      ${canQuotes && businessReportTab === 'quotations' ? `<section class="section-card"><div class="section-card-heading"><div><h2>Quotation pipeline and conversion</h2><p>Conversion means a quotation has a linked invoice, including draft quotations.</p></div></div><div class="section-card-body">
        <p>Total quotations: <strong>${quotes.length}</strong> · Saved: <strong>${quotes.filter((quote) => quote.status === 'saved').length}</strong> · Draft: <strong>${quotes.filter((quote) => quote.status !== 'saved').length}</strong></p>
        ${canInvoices ? `<p>Invoiced: <strong>${converted}</strong> · Conversion: <strong>${quotes.length ? Math.round(converted / quotes.length * 100) : 0}%</strong></p>` : ''}
      </div></section>` : ''}
      ${canProjects && businessReportTab === 'projects' ? `<section class="section-card"><div class="section-card-heading"><div><h2>Project work and balances</h2><p>Linked projects use invoice totals and payments; independent projects use their own payment list and may overlap invoice payments. Value of work done is the project value × recorded work %; advance held is money received ahead of that work. Do not add project figures to invoice figures.</p></div></div>
        <div class="section-card-body"><div class="report-table-wrap"><table class="project-invoice-table"><thead><tr><th>Currency</th><th>Projects</th><th>Project value</th><th>Received</th><th>Value of work done</th><th>Advance held</th><th>Payment pending</th><th>Credit</th></tr></thead><tbody>${projectRows || '<tr><td colspan="8">No available project financials.</td></tr>'}</tbody></table></div>${projectFinances.unavailable ? `<p class="field-help">${projectFinances.unavailable} linked project${projectFinances.unavailable === 1 ? '' : 's'} excluded because the invoice is unavailable, restricted, or linked to multiple projects.</p>` : ''}</div></section>` : ''}
    </div>`;
}

// Sample progress: one update per milestone reached, spread from the start date to today.
function makeSampleProjectProgress(settings, index, startDaysAgo) {
  const labels = projectMilestoneLabels(normalizeProjectMilestones(settings.projectMilestones));
  const reached = Math.min([0, 1, 2, 3, 4, 2, 4, 3, 1, 3][index % 10], labels.length - 1);
  const history = labels.slice(1, reached + 1).map((entry, step) => {
    const date = new Date();
    date.setDate(date.getDate() - Math.round(Math.max(0, startDaysAgo) * (reached - step - 1) / reached));
    return { id: makeId('sample-progress'), date: localDateString(date), at: date.toISOString(), milestoneId: entry.id,
      milestoneLabel: entry.label, workPercent: entry.workPercent, note: 'Fictional progress update' };
  });
  return normalizeProjectProgress({ history, deletedIds: [] });
}

function addSampleBookkeeping(sample) {
  const date = localDateString();
  const opening = new Date();
  opening.setDate(opening.getDate() - 90);
  const laterOpening = new Date();
  laterOpening.setDate(laterOpening.getDate() - 30);
  const accounts = normalizeExpenseCategories(sample.settings.expenseCategories);
  const defaults = new Set(defaultExpenseCategories().map((entry) => entry.id));
  // Prefer the workspace's own ledger accounts so configured names appear in the samples.
  const ledgerFor = (type, position = 0, fallbackId = '') => {
    const available = accounts.filter((entry) => entry.type === type);
    return available.filter((entry) => entry.active && !defaults.has(entry.id))[position]
      || available.find((entry) => entry.active && entry.id === fallbackId)
      || available.find((entry) => entry.active) || available[0];
  };
  const create = (type, fields) => bookkeepingEntry(type, { date, ...fields });
  const ledgerEntry = (type, ledger, fields) => ledger
    ? [create(type, { ...fields, ledgerAccountId: ledger.id, ledgerAccountName: ledger.name })] : [];
  sample.ledgerVendors = normalizeLedgerVendors(['Sample Vendor', 'Sample Supplier'].map((name, index) => ({
    id: `demo-vendor-${index}`, name, phone: '', email: '', address: 'Fictional vendor address', updatedAt: new Date().toISOString()
  })));
  const labels = projectMilestoneLabels(normalizeProjectMilestones(sample.settings.projectMilestones));
  const project = sample.projects.find((entry) => projectProgressState(entry, labels).index === 2) || sample.projects[0];
  if (!project) throw new Error('The sample vendor bill requires a sample project.');
  const projectLink = { projectId: project.id, projectName: project.name };
  const bill = create('bill', { vendorId: sample.ledgerVendors[0].id, ...projectLink, party: 'Sample Vendor',
    description: 'Fictional cabinet materials', amountCents: 1500000 });
  const allocations = sample.invoices.filter((invoice) => invoice.snapshot.companyDetails.currency === sample.settings.currency)
    .flatMap((invoice) => invoice.payments.map((payment) => create('allocation', {
      accountId: 'bank1', invoiceId: invoice.id, paymentId: payment.id
    })));
  const liability = ledgerFor('liability');
  sample.bookkeeping = normalizeBookkeeping({
    version: 1, openingDate: localDateString(opening), currency: sample.settings.currency,
    accounts: [
      { id: 'bank1', name: 'Bank 1', openingCents: 10000000 },
      { id: 'bank2', name: 'Bank 2', openingCents: 2000000 },
      { id: 'cash', name: 'Cash', openingCents: 500000 },
      { id: 'sample-bank', name: 'Sample added bank', openingCents: 300000, openingDate: localDateString(laterOpening) }
    ],
    entries: [
      ...allocations, bill,
      create('vendor-payment', { vendorId: bill.vendorId, ...projectLink, accountId: 'bank1', billId: bill.id,
        party: bill.party, description: 'Part payment for sample materials', amountCents: 1000000 }),
      ...ledgerEntry('expense', ledgerFor('expense', 0, 'vendor-expense'), { vendorId: sample.ledgerVendors[1].id, ...projectLink, accountId: 'cash',
        party: 'Sample Supplier', description: 'Fictional supplies', amountCents: 50000 }),
      ...ledgerEntry('expense', ledgerFor('expense', 1, 'office-expense'), { accountId: 'cash', party: 'Sample Landlord',
        description: 'Fictional office maintenance', amountCents: 50000 }),
      ...ledgerEntry('expense', ledgerFor('expense', 2, 'salary'), { accountId: 'bank1', party: 'Sample Employee',
        description: 'Fictional monthly salary', amountCents: 500000 }),
      ...ledgerEntry('income', ledgerFor('income'), { accountId: 'bank2', party: 'Sample Client',
        description: 'Fictional design consultation fee', amountCents: 150000 }),
      ...ledgerEntry('liability-in', liability, { accountId: 'bank2', party: 'Sample Lender',
        description: 'Fictional loan received', amountCents: 2000000 }),
      ...ledgerEntry('liability-out', liability, { accountId: 'bank2', party: 'Sample Lender',
        description: 'Fictional loan repayment', amountCents: 500000 }),
      ...(ledgerFor('asset') ? ledgerEntry('asset-buy', ledgerFor('asset'), { accountId: 'bank1', party: 'Sample Computer Store',
        description: 'Fictional design workstation', amountCents: 5000000, lifeMonths: (ledgerFor('asset').lifeYears || 0) * 12 }) : []),
      create('transfer', { accountId: 'bank1', toAccountId: 'cash', description: 'Fictional cash transfer', amountCents: 200000 }),
      create('transfer', { accountId: 'bank2', toAccountId: 'sample-bank', description: 'Fictional bank transfer', amountCents: 100000 }),
      create('owner-in', { accountId: 'bank2', party: 'Sample Owner', description: 'Fictional owner contribution', amountCents: 1000000 }),
      create('owner-out', { accountId: 'cash', party: 'Sample Owner', description: 'Fictional owner withdrawal', amountCents: 100000 })
    ]
  });
}

const SAMPLE_BOOK_LEDGERS = [
  ['vendor-expense', 'Vendor payment', 'expense'], ['office-expense', 'Office expense', 'expense'], ['salary', 'Salary expense', 'expense'],
  ['sample-book-labour', 'Site labour', 'expense'], ['sample-book-rent', 'Office rent', 'expense'],
  ['sample-book-utilities', 'Electricity and internet', 'expense'], ['sample-book-travel', 'Travel and conveyance', 'expense'],
  ['sample-book-marketing', 'Marketing and advertising', 'expense'], ['sample-book-professional', 'Professional fees', 'expense'],
  ['sample-book-repairs', 'Repairs and maintenance', 'expense'],
  ['other-income', 'Other income', 'income'], ['sample-book-contract', 'Contract work income', 'income'], ['sample-book-consulting', 'Design consultation fees', 'income'],
  ['sample-book-interest', 'Interest income', 'income'], ['sample-book-scrap', 'Scrap sales', 'income'],
  ['loans', 'Loans and borrowings', 'liability'], ['sample-book-director-loan', 'Director loan', 'liability'],
  ['sample-book-computers', 'Computers and IT equipment', 'asset', 3], ['sample-book-furniture', 'Office furniture', 'asset', 10],
  ['sample-book-deposits', 'Security deposits', 'asset', 0]
];

// Builds fictional books (banks, ledger accounts, vendors and every entry type) for the demo workspace.
function makeSampleBooks(data, today = localDateString()) {
  const offsetDate = (base, days) => {
    const value = new Date(`${base}T00:00:00`);
    value.setDate(value.getDate() + days);
    return localDateString(value);
  };
  const opening = offsetDate(today, -150);
  const day = (offset) => {
    const value = offsetDate(opening, offset);
    return value > today ? today : value;
  };
  const stamp = new Date().toISOString();
  const categories = normalizeExpenseCategories(data.settings.expenseCategories).map((entry) => ({ ...entry }));
  const sampleHeads = new Set(normalizeExpenseSubheads(data.settings.expenseSubheads).filter((head) => head.active).map((head) => head.id));
  const ledgers = new Map();
  for (const [id, name, type, lifeYears] of SAMPLE_BOOK_LEDGERS) {
    let account = categories.find((entry) => entry.id === id && entry.type === type)
      || categories.find((entry) => entry.type === type && entry.name.toLocaleLowerCase() === name.toLocaleLowerCase());
    if (!account) {
      const taken = (value) => categories.some((entry) => entry.id === value.id || entry.name.toLocaleLowerCase() === value.name.toLocaleLowerCase());
      account = { id, name, type, active: true, updatedAt: stamp, ...(type === 'asset' ? { lifeYears } : {}) };
      const sampleHead = id === 'sample-book-labour' ? 'sample-project-expenses'
        : ['sample-book-rent', 'sample-book-utilities'].includes(id) ? 'sample-administration-expenses' : '';
      if (sampleHeads.has(sampleHead)) account.expenseSubheadId = sampleHead;
      if (taken(account)) account = { ...account, id: `sample-book-${id}-${type}`, name: `${name} (sample)` };
      if (!taken(account)) categories.push(account);
    }
    ledgers.set(id, account);
  }
  const vendorNames = ['Sample Timbers', 'Sample Hardware Mart', 'Sample Glass and Glaze'];
  const vendors = normalizeLedgerVendors(data.ledgerVendors || []).map((entry) => ({ ...entry }));
  vendorNames.forEach((name, index) => {
    if (!vendors.some((entry) => entry.id === `sample-book-vendor-${index}`)) {
      vendors.push({ id: `sample-book-vendor-${index}`, name: vendors.some((entry) => entry.name.toLocaleLowerCase() === name.toLocaleLowerCase()) ? `${name} (sample)` : name,
        phone: '', email: '', address: 'Fictional vendor address', updatedAt: stamp });
    }
  });
  const vendor = (index) => vendors.find((entry) => entry.id === `sample-book-vendor-${index}`);
  const projects = (data.projects || []).slice(0, 3);
  if (!projects.length) throw new Error('Add at least one project before filling bookkeeping sample data.');
  const projectLink = (index) => ({ projectId: projects[index % projects.length].id, projectName: projects[index % projects.length].name });
  const entries = [];
  const add = (type, offset, fields) => {
    const entry = bookkeepingEntry(type, { date: typeof offset === 'string' ? offset : day(offset), ...fields });
    entries.push(entry);
    return entry;
  };
  const ledger = (type, id, offset, fields) => add(type, offset, { ...fields, ledgerAccountId: ledgers.get(id).id, ledgerAccountName: ledgers.get(id).name });
  const bill = (vendorIndex, link, date, amountCents, description) =>
    add('bill', date, { vendorId: vendor(vendorIndex).id, ...link, party: vendor(vendorIndex).name, description, amountCents });
  const pay = (target, offset, accountId, amountCents, description) => add('vendor-payment', offset, { vendorId: target.vendorId,
    projectId: target.projectId, projectName: target.projectName, accountId, billId: target.id, party: target.party, description, amountCents });
  const currency = data.bookkeeping?.currency || data.settings.currency;
  for (const invoice of (data.invoices || []).filter((entry) => entry.snapshot.companyDetails.currency === currency)) {
    invoice.payments.forEach((payment, index) => add('allocation', today, {
      accountId: index % 2 ? 'bank2' : 'bank1', invoiceId: invoice.id, paymentId: payment.id }));
  }
  const oldDues = bill(0, { projectId: OLD_DUES_PROJECT.id, projectName: OLD_DUES_PROJECT.name }, offsetDate(opening, -200), 205000000, 'Old project timber dues');
  pay(oldDues, 10, 'bank1', 50000000, 'Old dues instalment 1');
  pay(oldDues, 70, 'bank1', 50000000, 'Old dues instalment 2');
  pay(oldDues, 130, 'bank2', 30000000, 'Old dues instalment 3');
  const openingBill = bill(1, projectLink(0), offsetDate(opening, -15), 30000000, 'Hardware owed at opening');
  pay(openingBill, 20, 'bank1', 30000000, 'Settled opening hardware bill');
  [42000000, 36000000, 51000000, 28000000, 45000000].forEach((amountCents, month) => {
    const target = bill(month % 3, projectLink(month), day(month * 30 + 5), amountCents, `Fictional materials – month ${month + 1}`);
    if (month < 4) pay(target, month * 30 + 18, month % 2 ? 'bank2' : 'bank1', amountCents * 7 / 10, 'Part payment');
  });
  for (let month = 0; month < 5; month += 1) {
    const at = (offset) => month * 30 + offset;
    add('transfer', at(2), { accountId: 'bank1', toAccountId: 'cash', description: 'Cash for site expenses', amountCents: 7500000 });
    ledger('expense', 'sample-book-rent', at(3), { accountId: 'bank1', party: 'Sample Landlord', description: 'Monthly office rent', amountCents: 3500000 });
    ledger('expense', 'sample-book-utilities', at(12), { accountId: 'cash', party: 'Sample Utilities', description: 'Electricity and internet bill', amountCents: 600000 });
    ledger('expense', 'sample-book-labour', at(15), { accountId: 'cash', party: 'Sample Labour Team', ...projectLink(month),
      description: 'Carpentry labour', amountCents: 4500000 });
    ledger('expense', 'sample-book-travel', at(22), { accountId: 'cash', party: 'Sample Cabs', description: 'Site visits', amountCents: 800000 });
    ledger('expense', 'salary', at(28), { accountId: 'bank1', party: 'Sample Employees', description: 'Monthly salaries', amountCents: 12000000 });
    ledger('income', 'sample-book-contract', at(25), { accountId: month % 2 ? 'bank2' : 'bank1', party: `Sample Contract Client ${month + 1}`,
      description: 'Turnkey work billed and received', amountCents: [70000000, 82000000, 76000000, 90000000, 68000000][month] });
    if (month) ledger('liability-out', 'loans', at(8), { accountId: 'bank1', party: 'Sample Bank', description: 'Loan EMI', amountCents: 5000000 });
  }
  ledger('liability-in', 'loans', 8, { accountId: 'bank1', party: 'Sample Bank', description: 'Business loan received', amountCents: 100000000 });
  ledger('liability-in', 'sample-book-director-loan', 55, { accountId: 'bank2', party: 'Sample Director', description: 'Director loan received', amountCents: 30000000 });
  ledger('liability-out', 'sample-book-director-loan', 115, { accountId: 'bank2', party: 'Sample Director', description: 'Director loan repaid', amountCents: 10000000 });
  ledger('expense', 'sample-book-marketing', 45, { accountId: BOOK_OWNER_ACCOUNT_ID, party: 'Sample Media', description: 'Social media campaign paid personally by owner', amountCents: 4000000 });
  ledger('expense', 'sample-book-professional', 95, { accountId: 'bank2', party: 'Sample Auditor', description: 'Accounting fees', amountCents: 2500000 });
  ledger('expense', 'sample-book-repairs', 110, { accountId: 'cash', party: 'Sample Repairs', description: 'Office AC service', amountCents: 1200000 });
  ledger('expense', 'office-expense', 50, { accountId: 'cash', party: 'Sample Stationers', description: 'Stationery and printing', amountCents: 900000 });
  ledger('expense', 'vendor-expense', 80, { vendorId: vendor(1).id, ...projectLink(1), accountId: 'cash', party: vendor(1).name,
    description: 'Hinges bought at the counter', amountCents: 1800000 });
  const duplicate = ledger('expense', 'sample-book-rent', 34, { accountId: 'bank1', party: 'Sample Landlord', description: 'Duplicate rent entry (reversed)', amountCents: 3500000 });
  add('void', 35, { targetId: duplicate.id, description: 'Reversed duplicate rent entry' });
  ledger('income', 'sample-book-consulting', 40, { accountId: 'bank2', party: 'Sample Client', description: 'Design consultation', amountCents: 2500000 });
  ledger('income', 'sample-book-consulting', 100, { accountId: 'bank2', party: 'Sample Client', description: 'Design consultation', amountCents: 2500000 });
  ledger('income', 'sample-book-interest', 89, { accountId: 'bank1', party: 'Sample Bank', description: 'Savings interest', amountCents: 320000 });
  ledger('income', 'sample-book-scrap', 120, { accountId: 'cash', party: 'Sample Scrap Dealer', description: 'Offcut sale', amountCents: 750000 });
  ledger('income', 'other-income', 60, { accountId: 'cash', party: 'Sample Customer', description: 'Site visit charges', amountCents: 500000 });
  add('transfer', 65, { accountId: 'bank1', toAccountId: 'savings', description: 'Move surplus to savings', amountCents: 10000000 });
  add('owner-in', 25, { accountId: 'bank1', party: 'Sample Owner', description: 'Owner capital introduced', amountCents: 50000000 });
  add('owner-out', 59, { accountId: 'cash', party: 'Sample Owner', description: 'Owner drawings', amountCents: 6000000 });
  add('owner-out', 119, { accountId: 'cash', party: 'Sample Owner', description: 'Owner drawings', amountCents: 6000000 });
  const asset = (id, offset, fields) => ledger('asset-buy', id, offset, { ...fields, lifeMonths: (ledgers.get(id).lifeYears || 0) * 12 });
  asset('sample-book-deposits', 4, { accountId: 'bank1', party: 'Sample Landlord', description: 'Office rent deposit', amountCents: 30000000 });
  asset('sample-book-furniture', 12, { accountId: 'bank2', party: 'Sample Furniture House', description: 'Studio workstations and chairs', amountCents: 60000000 });
  asset('sample-book-computers', 30, { accountId: 'bank1', party: 'Sample Computer Store', description: 'Design workstation computer', amountCents: 20000000 });
  const oldLaptop = asset('sample-book-computers', offsetDate(opening, -400), { party: 'Sample Computer Store', description: 'Older site laptop (owned before opening)', amountCents: 8000000 });
  ledger('asset-sell', 'sample-book-computers', 125, { accountId: 'cash', assetId: oldLaptop.id, party: 'Sample Buyer', description: 'Sold older site laptop', amountCents: 2500000 });
  const bookkeeping = normalizeBookkeeping({
    version: 1, openingDate: opening, currency,
    accounts: [
      { id: 'bank1', name: 'Sample Current Account', openingCents: 250000000 },
      { id: 'bank2', name: 'Sample Business Account', openingCents: 80000000 },
      { id: 'cash', name: 'Cash locker', openingCents: 15000000 },
      { id: 'savings', name: 'Sample Savings Account', openingCents: 20000000, openingDate: day(60) }
    ],
    entries
  });
  return { bookkeeping, ledgerVendors: normalizeLedgerVendors(vendors), expenseCategories: normalizeExpenseCategories(categories) };
}

function makeSampleHistory(base) {
  const now = new Date();
  const dateDaysAgo = (days) => {
    const date = new Date(now);
    date.setDate(date.getDate() - days);
    return localDateString(date);
  };
  const data = {
    ...base, sampleData: true,
    currentQuoteId: '', currentInvoiceId: '', quotes: [], invoices: [], customers: [], leads: [], projects: [],
    accountingEntries: [], bookkeeping: null, inventory: { items: [], movements: [] }, deletedAccountingEntryIds: [], ledgerEnabled: false, ledgerAccounts: [], ledgerJournals: [], ledgerVendors: [],
    deletedQuoteIds: [], approvedQuoteDeletions: [], deletedInvoiceIds: [], deletedCustomerIds: [], deletedLeadIds: [], deletedProjectIds: [], deletedActivityIds: [], activityLog: []
  };
  const packages = base.settings.packages;
  const packageId = packages[0].id;
  const finishes = Object.fromEntries(packages.map((entry) => [entry.id, packageFinishOptions(entry)[0]?.id || '']));
  const team = normalizeInvoiceTeam(base.settings.invoiceTeam);
  const escalation = team.employees.length ? team.roles.map((role, index) => {
    const employee = team.employees.find((entry) => entry.roleId === role.id) || team.employees[index % team.employees.length];
    return { roleId: role.id, role: role.name, employeeId: employee.id, name: employee.name, phone: employee.phone };
  }) : [];
  const process = invoiceProcessForUse(base.settings.invoiceProcess);
  for (let index = 1; index <= 10; index += 1) {
    const suffix = String(index).padStart(2, '0');
    const quoteDate = dateDaysAgo(60 - index * 3);
    const invoiceDate = dateDaysAgo(45 - index * 2);
    const quoteTime = `${quoteDate}T12:00:00.000Z`;
    const invoiceTime = `${invoiceDate}T12:00:00.000Z`;
    const revisionTime = `${dateDaysAgo(32 - index * 2)}T12:00:00.000Z`;
    const customer = {
      id: makeId('sample-customer'), name: `Sample Customer ${suffix}`, phone: `202555${String(100 + index).padStart(4, '0')}`,
      email: `customer${suffix}@example.com`, address: `Sample address ${suffix}`, googleLocation: 'https://www.google.com/maps/search/?api=1&query=Sample+location',
      createdAt: quoteTime, updatedAt: quoteTime
    };
    const quoteId = makeId('sample-quote');
    const rate = 10000 + index * 1000;
    const quote = {
      id: quoteId, number: `DEMO-${suffix}`, issueDate: quoteDate, validityDays: 30,
      ...customerDocumentFields(customer), projectName: `Sample Project ${suffix}`, packageId, presentationPackageId: packageId,
      packageFinishes: finishes, discountType: 'percent', discountPercent: 0, discountAmount: 0,
      taxRate: 0, terms: base.settings.terms, status: 'saved', createdAt: quoteTime, updatedAt: quoteTime,
      items: [{ id: makeId('sample-line'), type: 'item', catalogId: '', name: 'Sample interior work', description: 'Fictional example', quantity: 1, pricingBasis: 'piece', sft: 1,
        rate, rates: Object.fromEntries(packages.map((entry) => [entry.id, rate])) }]
    };
    const invoiceId = makeId('sample-invoice');
    const number = `DEMO-INV-${suffix}`;
    const snapshot = normalizeInvoiceSnapshot({
      ...quote, id: invoiceId, issueDate: invoiceDate, escalation,
      ...(process.milestones.length ? { invoiceProcess: normalizeInvoiceProcessContent(process) } : {}),
      packageDefinitions: packages, companyDetails: base.settings
    }, number, packages, base.settings.terms, base.settings);
    const original = JSON.parse(JSON.stringify(snapshot));
    if (index <= 3) {
      snapshot.items[0].rate += 2000;
      snapshot.items[0].rates[packageId] += 2000;
      snapshot.items[0].description = 'Fictional example including added work';
    }
    const firstVersion = { id: makeId('sample-version'), recordedAt: invoiceTime, actor: 'Sample data', actorEmail: '', snapshot: original };
    const versions = [firstVersion];
    if (index <= 3) versions.push({ id: makeId('sample-version'), recordedAt: revisionTime, actor: 'Sample data', actorEmail: '', snapshot: JSON.parse(JSON.stringify(snapshot)) });
    const total = invoicePaymentTotals({ snapshot, payments: [] }).invoiceTotal;
    const payments = index % 3 === 0 ? [] : [{
      id: makeId('sample-payment'), amount: Math.round(total * 50) / 100,
      date: dateDaysAgo(24 - index), mode: index % 2 ? 'UPI' : 'Bank Transfer'
    }];
    if (index % 3 === 1) payments.push({ id: makeId('sample-payment'), amount: total - payments[0].amount, date: dateDaysAgo(20 - index), mode: 'Bank Transfer' });
    const leadId = makeId('sample-lead');
    const convertedLead = index <= 7;
    data.customers.push(customer);
    data.quotes.push(quote);
    data.invoices.push({ id: invoiceId, quoteId, quoteNumber: quote.number, number, issueDate: snapshot.issueDate,
      clientName: customer.name, projectName: quote.projectName, snapshot, versions, currentVersionId: versions[versions.length - 1].id,
      payments, createdAt: invoiceTime, updatedAt: index <= 3 ? revisionTime : invoiceTime });
    data.leads.push({ id: leadId, name: customer.name, phone: customer.phone, email: customer.email, project: convertedLead ? quote.projectName : `Sample future work ${suffix}`,
      source: 'Sample', googleLocation: customer.googleLocation, salesperson: `sample.sales${index % 3 + 1}`, leadDate: leadRecordDate(customer), status: convertedLead ? 'converted' : ['new', 'contacted', 'qualified'][index - 8], followUpDate: convertedLead ? '' : dateDaysAgo(-index), notes: 'Fictional sample lead.',
      convertedAt: convertedLead ? invoiceTime : '', createdAt: quoteTime, updatedAt: convertedLead ? invoiceTime : quoteTime });
    const progress = makeSampleProjectProgress(base.settings, index - 1, 45 - index * 2);
    const workCompleted = projectWorkPercentAt({ progress }, localDateString()) >= 100;
    // The first seven projects are created from their invoices and follow the invoice payments; the rest keep their own payments.
    const linked = index <= 7;
    data.projects.push({ id: makeId('sample-project'), sourceLeadId: convertedLead ? leadId : '', sourceInvoiceId: linked ? invoiceId : '',
      name: quote.projectName, clientName: customer.name,
      phone: customer.phone, email: customer.email, googleLocation: customer.googleLocation, salesperson: '',
      status: 'planning', progress, startDate: quote.issueDate,
      targetDate: workCompleted ? localDateString() : dateDaysAgo(index === 3 ? 3 : -14 - index), budget: linked ? 0 : total,
      internalCostEstimate: Math.round(total * 0.7 * 100) / 100,
      amountPaid: linked ? 0 : payments.reduce((sum, payment) => sum + payment.amount, 0),
      payments: linked ? [] : payments.map((payment) => ({ ...payment, id: makeId('sample-project-payment') })), notes: 'Fictional sample project.',
      tasks: [{ id: makeId('sample-task'), title: 'Sample site review', dueDate: '', done: workCompleted || index % 2 === 0, remarks: '' }], createdAt: invoiceTime, updatedAt: invoiceTime });
    if (index <= 3) data.quotes.push({ ...quote, id: makeId('sample-quote'), number: `DEMO-PIPE-${suffix}`, status: index === 1 ? 'draft' : 'saved', items: quote.items.map((item) => ({ ...item, id: makeId('sample-line') })) });
  }
  const sampleItems = [
    { id: 'sample-stock-hinges', name: 'Sample cabinet hinges', category: 'Hardware', unit: 'pieces' },
    { id: 'sample-stock-plywood', name: 'Sample 18 mm plywood', category: 'Plywood', unit: 'sheets' },
    { id: 'sample-stock-laminate', name: 'Sample oak laminate', category: 'Laminate', unit: 'sheets' }
  ];
  data.inventory = normalizeInventory({ items: sampleItems, movements: [
    { id: 'sample-stock-opening', itemId: sampleItems[0].id, type: 'opening', quantity: 12000,
      date: dateDaysAgo(5), createdAt: `${dateDaysAgo(5)}T12:00:00.000Z`, project: '', notes: 'Existing factory stock', actor: 'Sample user' },
    { id: 'sample-stock-return', itemId: sampleItems[1].id, type: 'return', quantity: 2500,
      date: dateDaysAgo(3), createdAt: `${dateDaysAgo(3)}T12:00:00.000Z`, project: data.projects[0].name, notes: 'Returned from site', actor: 'Sample user' },
    { id: 'sample-stock-issue', itemId: sampleItems[0].id, type: 'issue', quantity: 3000,
      date: dateDaysAgo(1), createdAt: `${dateDaysAgo(1)}T12:00:00.000Z`, project: data.projects[1].name, notes: 'Issued to site', actor: 'Sample user' },
    { id: 'sample-stock-laminate-opening', itemId: sampleItems[2].id, type: 'opening', quantity: 4000,
      date: dateDaysAgo(5), createdAt: `${dateDaysAgo(5)}T12:00:00.000Z`, project: '', notes: '', actor: 'Sample user' }
  ] });
  addSampleBookkeeping(data);
  return hydrateState(data);
}

function renderDashboard() {
  if (currentRole() === 'accountant' && hasPermission('view.accounting')) {
    return `<div class="page-heading"><div><p class="eyebrow">Money overview</p><h1>Dashboard</h1><p>Cash, bank balances, collections and expenses through today.</p></div></div>
      <section class="dashboard-financial-grid" aria-label="Financial overview">${renderDashboardBalances()}</section>
      <section class="dashboard-chart-grid" aria-label="Bookkeeping overview">${renderDashboardBookkeeping()}</section>
      <button class="button button-primary" type="button" data-nav="bookkeeping">Open Bookkeeping</button>`;
  }
  const quotes = state.quotes;
  const itemCount = state.settings.items.length;
  const canQuotes = hasPermission('view.quotes');
  const canLeads = hasPermission('view.leads');
  const canProjects = hasPermission('view.projects');
  const canInvoices = hasPermission('view.invoices');
  const canCustomers = hasPermission('view.customers');
  const canCatalog = hasPermission('view.catalog');
  const savedQuotes = quotes.filter((quote) => quote.status === 'saved');
  const savedCount = savedQuotes.length;
  const activeLeads = state.leads.filter((lead) => !['converted', 'lost'].includes(lead.status)).length;
  const activeProjects = state.projects.filter((project) => project.status !== 'completed').length;
  const projectFinances = projectFinancialGroups(state.projects);
  const quoteStages = [
    ['Draft', quotes.filter((quote) => quote.status !== 'saved').length],
    ['Saved', savedCount]
  ];
  const quoteValuesByPackage = state.settings.packages.map((entry) => [
    entry.name,
    savedQuotes.reduce((sum, quote) =>
      quote.presentationPackageId && quote.presentationPackageId !== entry.id
        ? sum
        : sum + packageQuoteTotals(quote, entry.id).grandTotal, 0)
  ]);
  const dashboardLeadStages = leadStages().map(([value, label]) => [
    label,
    state.leads.filter((lead) => lead.status === value).length
  ]);
  const projectStages = projectStageGroups(state.projects);
  const invoiceStages = [['No payment', 0], ['Part paid', 0], ['Paid', 0]];
  if (canInvoices) state.invoices.forEach((invoice) => {
    const totals = invoicePaymentTotals(invoice);
    invoiceStages[totals.received <= 0 ? 0 : totals.due > 0 ? 1 : 2][1] += 1;
  });
  const libraryCoverage = state.settings.packages.map((entry) => [
    entry.name,
    state.settings.items.filter((item) => {
      const rate = item.rates && Object.hasOwn(item.rates, entry.id)
        ? item.rates[entry.id]
        : item.rate;
      return Number(rate) > 0;
    }).length
  ]);
  const recent = quotes.slice(0, 5);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return `
    <div class="dashboard-compact">
    <div class="page-heading">
      <div>
        <p class="eyebrow">${greeting}, La Casa</p>
        <h1>Dashboard</h1>
        <p>Your quotations, invoices, leads, projects and library at a glance.</p>
      </div>
      <button class="button button-primary" type="button" data-action="new-quote"><span class="plus-sign" aria-hidden="true">+</span> Create a quotation</button>
    </div>

    <section class="workflow-overview" aria-labelledby="workflow-overview-title">
      <div class="workflow-overview-heading">
        <h2 id="workflow-overview-title">From idea to interior</h2>
        <p class="workflow-overview-note">Projects can also start from a lead or independently.</p>
      </div>
      <ol class="workflow-overview-steps">
        <li><span class="workflow-overview-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6"/></svg></span><span>Quotation</span><span class="workflow-overview-arrow" aria-hidden="true">→</span></li>
        <li><span class="workflow-overview-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3"/></svg></span><span>Invoice &amp; payments</span><span class="workflow-overview-arrow" aria-hidden="true">→</span></li>
        <li><span class="workflow-overview-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="15" rx="2"/><path d="M8 5V3h8v2M7 10h10M7 14h6M7 17h3"/></svg></span><span>Project delivery</span></li>
      </ol>
    </section>

    <div class="stat-grid dashboard-summary" aria-label="Workspace summary">
      ${canQuotes ? `<div class="stat-card dashboard-stat-quoted"><span class="stat-icon" aria-hidden="true">▤</span><div class="stat-copy"><div class="stat-label">Quotations</div><div class="stat-value">${quotes.length}</div><div class="stat-detail">${savedCount} saved</div></div></div>` : ''}
      ${canLeads ? `<div class="stat-card"><span class="stat-icon green" aria-hidden="true">✓</span><div class="stat-copy"><div class="stat-label">Active leads</div><div class="stat-value">${activeLeads}</div><div class="stat-detail">${state.leads.length} total</div></div></div>` : ''}
      ${canProjects ? `<div class="stat-card"><span class="stat-icon" aria-hidden="true">✳</span><div class="stat-copy"><div class="stat-label">Active projects</div><div class="stat-value">${activeProjects}</div><div class="stat-detail">${state.projects.length} total</div></div></div>` : ''}
      ${canInvoices ? `<div class="stat-card dashboard-stat-invoiced"><span class="stat-icon green" aria-hidden="true">▧</span><div class="stat-copy"><div class="stat-label">Invoices</div><div class="stat-value">${state.invoices.length}</div><div class="stat-detail">${invoiceStages[2][1]} paid</div></div></div>` : ''}
      ${canCustomers ? `<div class="stat-card"><span class="stat-icon" aria-hidden="true">♙</span><div class="stat-copy"><div class="stat-label">Customers</div><div class="stat-value">${state.customers.length}</div><div class="stat-detail">in your workspace</div></div></div>` : ''}
      ${canCatalog ? `<div class="stat-card dashboard-stat-catalog"><span class="stat-icon green" aria-hidden="true">▦</span><div class="stat-copy"><div class="stat-label">Library items</div><div class="stat-value">${itemCount}</div><div class="stat-detail">${state.settings.packages.length} packages</div></div></div>` : ''}
    </div>

    <section class="dashboard-financial-grid" aria-label="Financial overview">
      ${hasPermission('view.accounting') ? renderDashboardBalances() : ''}
      ${canProjects ? renderDashboardOrderBook() : ''}
    </section>

    <section class="dashboard-chart-grid" aria-label="Module charts">
      ${canQuotes ? `<article class="dashboard-chart-card dashboard-chart-feature">
        <div class="dashboard-chart-heading"><div><span class="dashboard-chart-kicker">YOUR WORK</span><h2>Quotation overview</h2><p>Drafts and saved quotations</p></div><span class="dashboard-chart-symbol" aria-hidden="true">↗</span></div>
        ${renderDashboardRing(quoteStages, 'quotations')}
      </article>
      <article class="dashboard-chart-card">
        <div class="dashboard-chart-heading"><div><span class="dashboard-chart-kicker">PACKAGE MIX</span><h2>Saved quote value</h2><p>Value by finish package · ${escapeHtml(state.settings.currency)}</p></div><span class="dashboard-chart-symbol" aria-hidden="true">✦</span></div>
        ${renderDashboardColumns(quoteValuesByPackage, money)}
        <details class="dashboard-explainer"><summary>About these values</summary><p class="dashboard-chart-footnote">Package values are alternatives and should not be added together.</p></details>
      </article>` : ''}
      ${canLeads ? `<article class="dashboard-chart-card dashboard-chart-wide">
        <div class="dashboard-chart-heading"><div><span class="dashboard-chart-kicker">OPPORTUNITIES</span><h2>Lead pipeline</h2><p>A snapshot of every stage, including converted and lost.</p></div><strong>${state.leads.length}</strong></div>
        ${renderDashboardStages(dashboardLeadStages, state.leads.length)}
      </article>` : ''}
      ${canProjects ? `<article class="dashboard-chart-card">
        <div class="dashboard-chart-heading"><div><span class="dashboard-chart-kicker">DELIVERY</span><h2>Projects by milestone</h2><p>Where your projects stand today</p></div><strong>${state.projects.length}</strong></div>
        ${renderDashboardStages(projectStages, state.projects.length)}
      </article>` : ''}
      ${canInvoices ? `<article class="dashboard-chart-card">
        <div class="dashboard-chart-heading"><div><span class="dashboard-chart-kicker">COLLECTIONS</span><h2>Invoice payment status</h2><p>By recorded payments; no payment includes zero-total invoices.</p></div><strong>${state.invoices.length}</strong></div>
        ${renderDashboardRing(invoiceStages, 'invoices')}
      </article>` : ''}
      ${hasPermission('view.accounting') ? renderDashboardBookkeeping() : ''}
      ${canProjects ? [...projectFinances.groups].map(([currency, group]) => {
        const receivedPercent = group.budget ? Math.round(group.receivedAgainstBudget / group.budget * 100) : 0;
        return `<article class="dashboard-chart-card">
          <div class="dashboard-chart-heading"><div><span class="dashboard-chart-kicker">CASH FLOW</span><h2>Project payments · ${escapeHtml(currency)}</h2><p>Received against project amounts</p></div><strong>${receivedPercent}%</strong></div>
          ${renderDashboardPaymentGauge(receivedPercent)}
          <div class="dashboard-payment-legend"><div><span class="dashboard-legend-dot received"></span><span>Received</span><strong>${money(group.received / 100, currency)}</strong></div><div><span class="dashboard-legend-dot due"></span><span>Current due</span><strong>${money(group.due / 100, currency)}</strong></div></div>
          <p class="dashboard-chart-footnote">Project total: ${money(group.budget / 100, currency)} · Value of work done: ${money(group.workValue / 100, currency)} · Advance held: ${money(group.advance / 100, currency)}${group.credit ? ` · Credit: ${money(group.credit / 100, currency)}` : ''}</p>
        </article>`;
      }).join('') : ''}
      ${canProjects && projectFinances.unavailable ? `<article class="dashboard-chart-card"><h2>Project payments</h2><p>${projectFinances.unavailable} linked project${projectFinances.unavailable === 1 ? '' : 's'} excluded because the invoice is unavailable, restricted, or linked to multiple projects.</p></article>` : ''}
      ${canCatalog ? `<article class="dashboard-chart-card">
        <div class="dashboard-chart-heading"><div><span class="dashboard-chart-kicker">YOUR CATALOG</span><h2>Line item library</h2><p>Items with a rate by package</p></div><strong>${itemCount}</strong></div>
        ${renderDashboardCoverage(libraryCoverage, itemCount)}
      </article>` : ''}
    </section>

    <details class="dashboard-extra">
      <summary>Recent quotations and workflow</summary>
    ${canQuotes ? `<section class="panel">
      <div class="panel-heading">
        <div><h2>Recent quotations</h2><div class="panel-subtitle">${quotes.length ? `${savedCount} saved quotation${savedCount === 1 ? '' : 's'} · ${itemCount} library item${itemCount === 1 ? '' : 's'}` : 'Your first quotation is just around the corner.'}</div></div>
        ${quotes.length ? '<button class="button button-quiet" type="button" data-nav="quotes">All quotations <span aria-hidden="true">→</span></button>' : ''}
      </div>
      ${recent.length ? `<div class="quote-table-wrap"><table class="list-table"><thead><tr><th>Client / Project</th><th>Quote</th>${state.settings.packages.map((entry) => `<th class="text-right">${escapeHtml(entry.name)} total</th>`).join('')}<th>Status</th><th></th></tr></thead><tbody>${recent.map((quote) => renderQuoteTableRow(quote)).join('')}</tbody></table></div>`
        : `<div class="empty-state"><span class="empty-icon" aria-hidden="true">✧</span><h3>Make room for a great idea.</h3><p>Create your first interior design quotation. Your Silver, Gold and Platinum finishes are already waiting.</p><button class="button button-primary" type="button" data-action="new-quote">Create your first quotation</button></div>`}
    </section>` : ''}

    <section class="workflow-panel" aria-labelledby="workflow-title">
      <div class="workflow-heading">
        <div><p class="eyebrow">From idea to interior</p><h2 id="workflow-title">Your work, step by step</h2><p>A simple guide to moving from a proposal to delivery.</p></div>
        <span class="workflow-heading-mark" aria-hidden="true">✦</span>
      </div>
      <ol class="workflow-steps">
        <li class="workflow-step">
          <span class="workflow-number">01</span>
          <span class="workflow-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6"/></svg></span>
          <div><h3>Quotation</h3><p>Shape the scope, finishes and pricing for your customer.</p></div>
          ${hasPermission('view.quotes') ? `<button type="button" class="workflow-link" data-nav="quotes">View quotations <span aria-hidden="true">→</span></button>` : ''}
        </li>
        <li class="workflow-step">
          <span class="workflow-number">02</span>
          <span class="workflow-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3"/></svg></span>
          <div><h3>Invoice &amp; payments</h3><p>Create an invoice from a quotation and record payments.</p></div>
          ${hasPermission('view.invoices') ? `<button type="button" class="workflow-link" data-nav="invoices">View invoices <span aria-hidden="true">→</span></button>` : ''}
        </li>
        <li class="workflow-step">
          <span class="workflow-number">03</span>
          <span class="workflow-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="15" rx="2"/><path d="M8 5V3h8v2M7 10h10M7 14h6M7 17h3"/></svg></span>
          <div><h3>Project</h3><p>Create a project from an invoice, or start one independently.</p></div>
          ${hasPermission('view.projects') ? `<button type="button" class="workflow-link" data-nav="projects">View projects <span aria-hidden="true">→</span></button>` : ''}
        </li>
      </ol>
      <p class="workflow-note">Open an invoice and choose Create project to track its work; the project then shows that invoice's total and payments automatically. Projects can also be created independently or from a lead.</p>
    </section>
    </details>
    </div>
  `;
}

function renderDashboardRing(entries, label) {
  const total = entries.reduce((sum, [, count]) => sum + count, 0);
  let offset = 0;
  const segments = entries.map(([, count], index) => {
    const percent = total ? count / total * 100 : 0;
    const segment = `<circle class="dashboard-ring-segment dashboard-palette-${index % 5}" cx="50" cy="50" r="40" pathLength="100" stroke-dasharray="${percent} ${100 - percent}" stroke-dashoffset="${-offset}"></circle>`;
    offset += percent;
    return segment;
  }).join('');
  return `<div class="dashboard-ring-layout">
    <div class="dashboard-ring">
      <svg viewBox="0 0 100 100" aria-hidden="true"><circle class="dashboard-ring-track" cx="50" cy="50" r="40"></circle>${segments}</svg>
      <div class="dashboard-ring-center"><strong>${total}</strong><span>${escapeHtml(label)}</span></div>
    </div>
    <div class="dashboard-ring-legend">${entries.map(([name, count], index) => `<div><span class="dashboard-swatch dashboard-palette-${index % 5}" aria-hidden="true"></span><span>${escapeHtml(name)}</span><strong>${count}</strong></div>`).join('')}</div>
  </div>`;
}

function renderDashboardColumns(entries, formatValue) {
  const max = Math.max(0, ...entries.map(([, value]) => value));
  if (!entries.length) return '<p class="dashboard-chart-empty">No packages configured.</p>';
  return `<div class="dashboard-columns">${entries.map(([label, value], index) => `<div class="dashboard-column">
    <strong>${escapeHtml(formatValue(value))}</strong>
    <div class="dashboard-column-plot" aria-hidden="true"><span class="dashboard-column-bar dashboard-palette-${index % 5}" style="height:${max ? value / max * 100 : 0}%"></span></div>
    <span class="dashboard-column-name">${escapeHtml(label)}</span>
  </div>`).join('')}</div>`;
}

function renderDashboardStages(entries, total) {
  if (!entries.length) return '<p class="dashboard-chart-empty">No stages configured.</p>';
  return `<div class="dashboard-stage-ribbon" aria-hidden="true">${entries.map(([, count], index) =>
    `<span class="dashboard-palette-${index % 5}" style="width:${total ? count / total * 100 : 0}%"></span>`).join('')}</div>
    <div class="dashboard-stage-list">${entries.map(([label, count], index) => `<div class="dashboard-stage">
      <span class="dashboard-stage-number">${String(index + 1).padStart(2, '0')}</span>
      <span class="dashboard-swatch dashboard-palette-${index % 5}" aria-hidden="true"></span>
      <span class="dashboard-stage-name">${escapeHtml(label)}</span><strong>${count}</strong>
    </div>`).join('')}</div>`;
}

function renderDashboardPaymentGauge(percent) {
  return `<div class="dashboard-payment-gauge">
    <div class="dashboard-payment-gauge-copy"><strong>${percent}%</strong><span>received</span></div>
    <div class="dashboard-payment-track" role="img" aria-label="${percent}% of project amounts received">
      <span class="dashboard-payment-received" style="width:${percent}%"></span><span class="dashboard-payment-due" style="width:${100 - percent}%"></span>
    </div>
  </div>`;
}

function renderDashboardCoverage(entries, total) {
  if (!entries.length) return '<p class="dashboard-chart-empty">No packages configured.</p>';
  return `<div class="dashboard-coverage">${entries.map(([label, count], index) => {
    const percent = total ? count / total * 100 : 0;
    return `<div class="dashboard-coverage-item">
      <div class="dashboard-coverage-ring"><svg viewBox="0 0 100 100" aria-hidden="true">
        <circle class="dashboard-ring-track" cx="50" cy="50" r="40"></circle>
        <circle class="dashboard-ring-segment dashboard-palette-${index % 5}" cx="50" cy="50" r="40" pathLength="100" stroke-dasharray="${percent} ${100 - percent}"></circle>
      </svg><strong>${count}/${total}</strong></div>
      <span>${escapeHtml(label)}</span>
    </div>`;
  }).join('')}</div>`;
}

function renderDashboardBookkeeping() {
  const heading = '<div class="dashboard-chart-heading"><div><span class="dashboard-chart-kicker">BOOKKEEPING</span><h2>Collections &amp; spending</h2><p>From opening date through today</p></div></div>';
  if (!state.bookkeeping) return `<article class="dashboard-chart-card">${heading}<p class="dashboard-chart-empty">Set up bookkeeping to see this comparison.</p></article>`;
  try {
    const data = bookkeepingData(state, { preset: 'all', start: '', end: '' }, localDateString());
    const values = [['Collections', data.collectionsCents / 100], ['Spending', data.spendingCents / 100]];
    const warnings = [
      data.missingPaymentDates ? `${data.missingPaymentDates} invoice payment(s) without dates are excluded.` : '',
      data.unallocated.length ? `${data.unallocated.length} payment(s) are not assigned to an account.` : ''
    ].filter(Boolean);
    return `<article class="dashboard-chart-card">${heading}
      ${renderDashboardColumns(values, (value) => money(value, data.book.currency))}
      <details class="dashboard-explainer"><summary>About these figures</summary><p class="dashboard-chart-footnote">Invoice collections and vendor payments, office expenses and salaries, including tax. Other currencies and independent project payments are excluded.</p></details>
      ${warnings.length ? `<p class="dashboard-chart-footnote" role="status">${escapeHtml(warnings.join(' '))}</p>` : ''}
    </article>`;
  } catch (error) {
    return `<article class="dashboard-chart-card">${heading}<p class="dashboard-chart-empty" role="alert">${escapeHtml(error instanceof Error ? error.message : 'Bookkeeping could not be calculated.')}</p></article>`;
  }
}

function renderDashboardHelp(label, content) {
  return `<details class="dashboard-help" data-dashboard-help><summary aria-label="${escapeHtml(label)}"><span aria-hidden="true">i</span></summary><div class="dashboard-help-content">${content}</div></details>`;
}

function renderDashboardBalances() {
  const heading = (total = '') => `<div class="dashboard-chart-heading"><div><span class="dashboard-chart-kicker">AVAILABLE MONEY</span><h2>Bank &amp; cash balances</h2></div>${total ? `<div class="financial-heading-total"><strong>${total}</strong><span>Total bank and cash</span></div>` : ''}${renderDashboardHelp('About bank and cash balances', '<p>As of today, from bookkeeping opening balances and recorded movements.</p><p>Recorded balances, not live bank balances. Independent project receipts and other currencies are excluded.</p>')}</div>`;
  if (!state.bookkeeping) return `<article class="dashboard-chart-card">${heading()}<p>Set up bookkeeping opening balances to see bank and cash balances.</p><button class="button button-secondary" type="button" data-nav="bookkeeping">Open Bookkeeping</button></article>`;
  try {
    const data = bookkeepingData(state, { preset: 'all', start: '', end: '' }, localDateString());
    const total = [...data.balances.values()].reduce((sum, cents) => sum + cents, 0);
    if (!Number.isSafeInteger(total)) throw new Error('Cash and bank totals exceed supported precision.');
    const format = (cents) => money(cents / 100, data.book.currency);
    return `<article class="dashboard-chart-card dashboard-balances-card">${heading(format(total))}
      <dl class="financial-account-list">${data.book.accounts.map((account) => `<div><dt>${escapeHtml(account.name)}</dt><dd>${format(data.balances.get(account.id))}</dd></div>`).join('')}</dl>
      ${data.unallocated.length || data.missingPaymentDates ? `<p class="report-notice" role="status">Balances may be incomplete: ${data.unallocated.length} unallocated invoice payments; ${data.missingPaymentDates} payments without valid dates.</p>` : ''}
      ${[...data.balances.values()].some((balance) => balance < 0) ? '<p class="report-notice" role="status">A recorded account balance is negative. Review opening balances and movements.</p>' : ''}</article>`;
  } catch (error) {
    return `<article class="dashboard-chart-card">${heading()}<p class="report-notice" role="alert">${escapeHtml(error instanceof Error ? error.message : 'Account balances could not be calculated.')}</p></article>`;
  }
}

function renderDashboardOrderBook() {
  const heading = (empty = false) => `<div class="dashboard-chart-heading"><div><span class="dashboard-chart-kicker">ACCEPTED ORDERS</span><h2>Order book</h2></div>${renderDashboardHelp('About the order book', `<p>Accepted project contracts, including completed orders; projects still at the first milestone are excluded.</p>${empty ? '<p>No available accepted order balances.</p>' : ''}<p>Total order book is the contract value. Remaining work is the contract value less the value of work completed. Payment pending is each contract value less recorded payments, with overpayments not offsetting other orders. Invoice-linked contracts are counted once, not added to invoices again. Currencies are shown separately.</p>`)}</div>`;
  try {
    const labels = projectMilestoneLabels();
    const accepted = state.projects.filter((project) => projectProgressState(project, labels).index !== 0);
    const { groups, unavailable } = projectFinancialGroups(accepted);
    return `<article class="dashboard-chart-card">${heading(!groups.size)}${[...groups].map(([currency, group]) => {
      const remainingWork = group.budget - group.workValue;
      if (![group.budget, group.workValue, group.due, remainingWork].every(Number.isSafeInteger)) throw new Error('Order book amounts exceed supported precision.');
      return `<div><span class="field-help">${group.count} accepted order${group.count === 1 ? '' : 's'} / ${escapeHtml(currency)}</span>
        <dl class="order-book-values"><div><dt>Total order book</dt><dd>${money(group.budget / 100, currency)}</dd></div><div><dt>Remaining work</dt><dd>${money(remainingWork / 100, currency)}</dd></div><div><dt>Payment pending</dt><dd>${money(group.due / 100, currency)}</dd></div></dl></div>`;
    }).join('') || '<div class="financial-total" aria-label="No available accepted order balances">—</div>'}
      ${unavailable ? `<p class="report-notice" role="status">${unavailable} projects excluded: linked invoice values are unavailable, restricted or duplicated.</p>` : ''}</article>`;
  } catch (error) {
    return `<article class="dashboard-chart-card">${heading()}<p class="report-notice" role="alert">${escapeHtml(error instanceof Error ? error.message : 'Order book values could not be calculated.')}</p></article>`;
  }
}

function renderQuoteTableRow(quote) {
  const label = quote.clientName || 'New client';
  const project = quote.projectName ? `<span class="field-help">${escapeHtml(quote.projectName)}</span>` : '';
  const invoice = state.invoices.find((entry) => entry.quoteId === quote.id);

  return `
    <tr>
      <td>${escapeHtml(label)}${project}</td>
      <td>${escapeHtml(quote.number)}</td>
      ${state.settings.packages.map((entry) => `<td class="text-right">${quoteListPackageTotal(quote, entry)}</td>`).join('')}
      <td><span class="status-pill ${quote.status === 'draft' ? 'status-draft' : ''}">${quotePageStatus(quote)}</span></td>
      <td><div class="table-actions">
        <button class="table-action" type="button" data-action="edit-quote" data-quote-id="${escapeHtml(quote.id)}" aria-label="Edit quotation ${escapeHtml(quote.number)}">Open</button>
        ${invoice
          ? `<button class="table-action" type="button" data-action="open-invoice" data-invoice-id="${escapeHtml(invoice.id)}">Invoice ${escapeHtml(invoice.number)}</button>`
          : `<button class="table-action" type="button" data-action="create-invoice-from-quote" data-quote-id="${escapeHtml(quote.id)}">Create invoice</button>`}
      </div></td>
    </tr>
  `;
}

function bulkDeletionBlockReason(type, record, data = state) {
  if (type === 'quotes') {
    if (record.approvals?.length) {
      if (currentRole() !== 'admin' || !hasPermissionForSettings(data.settings,'*')) return 'Approved quotation history is protected. Only Admin can delete an unlinked approved quotation.';
      if (data.invoices.some((invoice) => invoice.quoteId === record.id)) return 'Approved quotations linked to an invoice or project cannot be deleted.';
    }
    if (storedQuoteEdits[record.id]) return 'Resolve local quotation edits before deleting.';
  } else {
    if (data.ledgerEnabled) return 'Invoices are protected while the financial ledger is active.';
    if (data.projects.some((project) => project.sourceInvoiceId === record.id)) return 'Remove the linked project first.';
    if (invoiceEditRecovery[record.id]) return 'Resolve local invoice edits before deleting.';
  }
  return '';
}

function renderBulkCheckbox(type, record) {
  const reason = bulkDeletionBlockReason(type, record);
  const permission = type === 'quotes' ? 'quotes.edit' : 'invoices.edit';
  const label = reason ? `${record.number}: ${reason}` : `Select ${type === 'quotes' ? 'quotation' : 'invoice'} ${record.number}`;
  return `<td data-required-permission="${permission}"><input type="checkbox" data-bulk-select="${type}" value="${escapeHtml(record.id)}" aria-label="${escapeHtml(label)}" ${reason ? `disabled title="${escapeHtml(reason)}"` : ''}>${reason && type !== 'quotes' ? `<span class="field-help">${escapeHtml(reason)}</span>` : ''}</td>`;
}

function renderBulkToolbar(type) {
  const permission = type === 'quotes' ? 'quotes.edit' : 'invoices.edit';
  return `<div class="bulk-toolbar" data-required-permission="${permission}">
    <span data-bulk-count="${type}" aria-live="polite">0 selected</span>
    <button class="button button-danger" type="button" data-action="bulk-delete-${type}" disabled>Delete selected</button>
    <span class="field-help">${type === 'quotes' ? 'Selection clears when the search changes. Only Admin can delete approved quotations without linked invoices or projects.' : state.ledgerEnabled ? 'Invoices are protected while the financial ledger is active.' : 'Invoices linked to projects are protected.'}</span>
  </div>`;
}

function refreshBulkSelection(type) {
  const boxes = [...pageContent.querySelectorAll(`[data-bulk-select="${type}"]:not(:disabled)`)];
  const selected = boxes.filter((box) => box.checked).length;
  const all = pageContent.querySelector(`[data-bulk-select-all="${type}"]`);
  const count = pageContent.querySelector(`[data-bulk-count="${type}"]`);
  const button = pageContent.querySelector(`[data-action="bulk-delete-${type}"]`);
  if (all) {
    all.checked = boxes.length > 0 && selected === boxes.length;
    all.indeterminate = selected > 0 && selected < boxes.length;
  }
  if (count) count.textContent = `${selected} selected`;
  if (button) button.disabled = selected === 0;
}

function quoteListPackageTotal(quote, entry) {
  const snapshot = approvedQuoteSnapshot(quote);
  if (quote.approvals?.length && !snapshot) return '—';
  const document = snapshot || quote;
  if ((document.presentationPackageId && document.presentationPackageId !== entry.id)
    || (snapshot && !snapshot.packageDefinitions.some((item) => item.id === entry.id))) return '—';
  return money(packageQuoteTotals(document, entry.id).grandTotal, snapshot?.companyDetails.currency);
}

function renderQuotes() {
  const matches = state.quotes
    .filter((quote) => {
      const searchText = `${quote.number} ${quote.clientName} ${quote.clientPhone} ${quote.projectName}`.toLowerCase();
      return searchText.includes(quoteSearch.toLowerCase());
    })
    .sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
  const groups = new Map();
  for (const quote of matches) {
    const id = quoteGroupId(quote);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(quote);
  }

  return `
    <div class="page-heading">
      <div><p class="eyebrow">Your client book</p><h1>Quotations</h1><p>Every thoughtful proposal, all in one place.</p></div>
      <button class="button button-primary" type="button" data-action="new-quote"><span class="plus-sign" aria-hidden="true">+</span> New quotation</button>
    </div>
    <div class="toolbar">
      <label class="search-field"><span class="field-label" hidden>Search quotations</span><input class="form-control" id="quoteSearch" type="search" placeholder="Search a client or quotation…" value="${escapeHtml(quoteSearch)}" aria-label="Search quotations" autocomplete="off"></label>
      <span class="field-help" id="quoteResultCount">${matches.length} ${matches.length === 1 ? 'quotation' : 'quotations'}</span>
    </div>
    ${renderBulkToolbar('quotes')}
    <section class="panel"><div class="quote-table-wrap" id="quoteListTable">
      ${matches.length ? `<table class="list-table"><thead><tr><th data-required-permission="quotes.edit"><input type="checkbox" data-bulk-select-all="quotes" aria-label="Select all eligible visible quotations"></th><th>Client / Project</th><th>Quote</th><th>Date</th><th>Raised by</th>${state.settings.packages.map((entry) => `<th class="text-right">${escapeHtml(entry.name)} total</th>`).join('')}<th>Status</th><th></th></tr></thead><tbody>${[...groups.values()].map((group) => {
        const first = group[0];
        const total = state.quotes.filter((entry) => quoteGroupId(entry) === quoteGroupId(first)).length;
        const approval = quoteGroupApproval(first);
        const finalQuote = approval.current && state.quotes.find((entry) => entry.id === approval.current.quoteId);
        const summary = approval.conflict ? 'Conflicting approvals — review required' : finalQuote ? `Final: ${finalQuote.number}` : 'No final quotation selected';
        return `<tr class="quote-group-row"><th colspan="${7 + state.settings.packages.length}">${escapeHtml(first.clientName || 'New client')} · ${escapeHtml(first.projectName || 'Project not specified')} · ${total} related quotation${total === 1 ? '' : 's'} · ${escapeHtml(summary)}</th></tr>${group.map((quote) => {
        const deletionReason = bulkDeletionBlockReason('quotes', quote);
        return `<tr>
          ${renderBulkCheckbox('quotes', quote)}
            <td>${escapeHtml(quote.clientName || 'New client')}${quote.projectName ? `<span class="field-help">${escapeHtml(quote.projectName)}</span>` : ''}${deletionReason ? `<span class="field-help" data-required-permission="quotes.edit">${escapeHtml(deletionReason)}</span>` : ''}</td>
          <td>${escapeHtml(quote.number)}</td>
          <td>${formatDate(quote.issueDate)}</td>
          <td>${escapeHtml(quote.createdBy || quote.updatedBy || 'Unknown')}${quote.createdByEmail ? `<span class="field-help">${escapeHtml(quote.createdByEmail)}</span>` : ''}</td>
          ${state.settings.packages.map((entry) => `<td class="text-right">${quoteListPackageTotal(quote, entry)}</td>`).join('')}
          <td><span class="status-pill ${quote.status === 'draft' ? 'status-draft' : ''}">${quotePageStatus(quote)}</span></td>
          <td><div class="table-actions">
            <button class="table-action" type="button" data-action="edit-quote" data-quote-id="${escapeHtml(quote.id)}">Open</button>
            ${state.invoices.some((invoice) => invoice.quoteId === quote.id)
              ? `<button class="table-action" type="button" data-action="open-invoice" data-invoice-id="${escapeHtml(state.invoices.find((invoice) => invoice.quoteId === quote.id).id)}">Invoice</button>`
              : `<button class="table-action" type="button" data-action="create-invoice-from-quote" data-quote-id="${escapeHtml(quote.id)}">Create invoice</button>`}
            <button class="table-action" type="button" data-action="duplicate-quote" data-quote-id="${escapeHtml(quote.id)}">Copy</button>
            ${deletionReason ? '' : `<button class="table-action table-action-danger" type="button" data-action="delete-quote" data-quote-id="${escapeHtml(quote.id)}" aria-label="Delete quotation ${escapeHtml(quote.number)}">Remove</button>`}
          </div></td>
        </tr>`;
      }).join('')}`;
      }).join('')}</tbody></table>`
        : `<div class="search-empty">${state.quotes.length ? 'No quotations match that search.' : 'No quotations yet. When you create one, it will feel right at home here.'}</div>`}
    </div></section>
  `;
}

function renderInvoices() {
  const invoices = [...state.invoices].sort((first, second) => second.issueDate.localeCompare(first.issueDate));
  return `
    <div class="page-heading">
      <div><p class="eyebrow">Sales documents</p><h1>Invoices</h1><p>Invoices are saved snapshots of their source quotations.</p></div>
    </div>
    ${renderBulkToolbar('invoices')}
    <section class="panel">
      ${invoices.length ? `<div class="quote-table-wrap"><table class="list-table"><thead><tr><th data-required-permission="invoices.edit"><input type="checkbox" data-bulk-select-all="invoices" aria-label="Select all eligible visible invoices"></th><th>Invoice</th><th>Client / Project</th><th>Source quote</th><th>Date</th><th>Package</th><th class="text-right">Total</th><th>Paid / Due</th><th></th></tr></thead><tbody>${invoices.map((invoice) => {
        const snapshot = invoice.snapshot;
        const packageEntry = state.settings.packages.find((entry) => entry.id === snapshot.presentationPackageId);
        const totals = invoicePaymentTotals(invoice);
        return `<tr>
          ${renderBulkCheckbox('invoices', invoice)}
          <td>${escapeHtml(invoice.number)}</td>
          <td>${escapeHtml(invoice.clientName || 'Client')}${invoice.projectName ? `<span class="field-help">${escapeHtml(invoice.projectName)}</span>` : ''}</td>
          <td>${escapeHtml(invoice.quoteNumber || '—')}</td>
          <td>${formatDate(invoice.issueDate)}</td>
          <td>${escapeHtml(packageEntry?.name || 'Package')}</td>
          <td class="text-right">${money(totals.invoiceTotal, snapshot.companyDetails.currency)}</td>
          <td>${money(totals.received, snapshot.companyDetails.currency)} paid<span class="field-help">${money(totals.due, snapshot.companyDetails.currency)} due</span></td>
          <td><div class="table-actions"><button class="table-action" type="button" data-action="open-invoice" data-invoice-id="${escapeHtml(invoice.id)}">Open</button></div></td>
        </tr>`;
      }).join('')}</tbody></table></div>` : '<div class="search-empty">No invoices yet. Open a quotation and choose Create invoice to get started.</div>'}
    </section>
  `;
}

function renderInvoiceConversion(quote) {
  const existingInvoice = state.invoices.find((invoice) => invoice.quoteId === quote.id);
  if (existingInvoice) {
    state.currentInvoiceId = existingInvoice.id;
    currentView = 'invoice';
    state.currentView = currentView;
    return renderInvoiceDetail(existingInvoice);
  }
  const approvalStatus = quotePageStatus(quote);
  quote = approvedQuoteSnapshot(quote) || quote;
  const allPackages = quote.packageDefinitions || state.settings.packages;
  const packages = quote.packageDefinitions && quote.presentationPackageId
    ? allPackages.filter((entry) => entry.id === quote.presentationPackageId)
    : allPackages;
  const defaultPackageId = quote.presentationPackageId || quote.packageId;
  const selectedPackage = packages.find((entry) => entry.id === defaultPackageId)
    || packages[0];
  const packageId = pageContent.querySelector('[data-invoice-package]')?.value || selectedPackage?.id || '';
  const withTax = pageContent.querySelector('[data-invoice-tax]')?.checked ?? quote.taxRate > 0;
  const packageEntry = packages.find((entry) => entry.id === packageId);
  const invoicePreview = {
    ...quote,
    packageId,
    presentationPackageId: packageId,
    taxRate: withTax ? Number(quote.taxRate) || Number(state.settings.defaultTax) || 0 : 0
  };
  const total = packageEntry ? packageQuoteTotals(invoicePreview, packageEntry.id).grandTotal : 0;
  const projectEstimate = pageContent.querySelector('[data-project-cost-estimate]')?.value || '';
  return `
    <div class="page-heading">
      <div><p class="eyebrow">Sales · Quotation ${escapeHtml(quote.number)}</p><h1>Create invoice</h1><p>Choose the package to bill. The invoice keeps a snapshot of the quotation details at conversion.</p></div>
    </div>
    <section class="section-card">
      <div class="section-card-heading"><div><h2>Source quotation: ${escapeHtml(quote.clientName || 'Client')} · ${escapeHtml(quote.clientPhone || 'Phone not provided')}</h2><p>${escapeHtml(quote.projectName || 'Interior design project')}</p></div></div>
      <div class="section-card-body">
        ${approvalStatus !== 'Final / Approved' ? `<p class="report-notice">This quotation is ${escapeHtml(approvalStatus)}; it is not the selected final quotation. Confirm carefully before creating an invoice.</p>` : ''}
        <p class="field-help">The invoice uses the customer and contact details from this quotation.</p>
        <div class="invoice-conversion-controls">
          <label class="field-group"><span class="field-label">Package to invoice</span><select class="form-control" data-invoice-package>${packages.map((entry) =>
            `<option value="${escapeHtml(entry.id)}" ${entry.id === packageId ? 'selected' : ''}>${escapeHtml(entry.name)}</option>`
          ).join('')}</select></label>
          <label class="package-share-tax"><input type="checkbox" data-invoice-tax ${withTax ? 'checked' : ''}><span>Include tax (${escapeHtml(invoicePreview.taxRate)}%)</span></label>
          <div class="invoice-preview-total"><span>Invoice total</span><strong>${money(total)}</strong></div>
        </div>
        ${window.quoteStudioInvoiceProjectEnabled?.() ? `<label class="field-group"><span class="field-label">Estimated project cost (${escapeHtml(state.settings.currency)}) *</span><input class="form-control" type="number" min="0" step="0.01" required data-project-cost-estimate value="${escapeHtml(projectEstimate)}" inputmode="decimal"><span class="field-help">Internal expense estimate; it does not change the invoice total.</span></label>` : ''}
        <p class="field-help">A client phone number, at least one valid line item, and a rate for the chosen package are required. ${withTax ? 'Tax is included.' : 'Tax is excluded.'}</p>
        <div class="editor-add-actions field-grid-gap">
          <button class="button button-primary" type="button" data-action="confirm-create-invoice" data-quote-id="${escapeHtml(quote.id)}">Create invoice</button>
          <button class="button" type="button" data-action="edit-quote" data-quote-id="${escapeHtml(quote.id)}">Back to quotation</button>
        </div>
      </div>
    </section>
  `;
}

function renderInvoiceDetail(invoice) {
  if (currentInvoiceVersionId) {
    const version = invoice.versions.find((entry) => entry.id === currentInvoiceVersionId);
    if (!version) return `<div class="search-empty">This invoice version could not be found.</div>`;
    const versionNumber = invoiceVersionNumber(invoice, version.id);
    return `<div class="page-heading">
      <div><p class="eyebrow">Sales · Invoice history</p><h1>${escapeHtml(invoice.number)} · Version ${versionNumber}</h1>
      <p>${version.recordedAt ? `Recorded ${escapeHtml(formatActivityDate(version.recordedAt))}` : 'Existing version; recording date unavailable'}${version.actor ? ` · ${escapeHtml(version.actor)}` : ''}</p>
      <p>Historical invoice snapshot. Payments and balance are shown on the current invoice. The design and shared template fields come from current Settings and may differ from the original invoice.</p></div>
      <div class="print-actions">
        ${invoiceVersionCustomerId ? `<button class="button" type="button" data-action="open-customer" data-customer-id="${escapeHtml(invoiceVersionCustomerId)}">Back to customer statement</button>` : ''}
        <button class="button" type="button" data-action="open-invoice" data-invoice-id="${escapeHtml(invoice.id)}">Open current invoice</button>
      </div>
    </div>${renderQuotationPaper(version.snapshot, true, false)}`;
  }
  const sourceQuote = state.quotes.find((quote) => quote.id === invoice.quoteId);
  const linkedProject = state.projects.find((project) => project.sourceInvoiceId === invoice.id);
  const isEditing = editingInvoiceId === invoice.id;
  return `
    <div class="page-heading">
      <div><p class="eyebrow">Sales · Invoice</p><h1>${escapeHtml(invoice.number)}</h1><p>Issued ${formatDate(invoice.issueDate)} · Source quotation ${escapeHtml(invoice.quoteNumber || '—')}</p></div>
      <div class="print-actions">
        ${sourceQuote ? `<button class="button" type="button" data-action="edit-quote" data-quote-id="${escapeHtml(sourceQuote.id)}">Open source quotation</button>` : ''}
        ${!isEditing && hasPermission('view.projects') ? (linkedProject
          ? `<button class="button" type="button" data-action="view-invoice-project" data-project-id="${escapeHtml(linkedProject.id)}">View project</button>`
          : hasPermission('projects.edit') && hasPermission('view.invoiceDetails') ? `<button class="button button-secondary" type="button" data-action="create-project-from-invoice" data-invoice-id="${escapeHtml(invoice.id)}">Create project</button>` : '') : ''}
        ${isEditing ? '' : `<button class="button" type="button" data-action="edit-invoice" data-invoice-id="${escapeHtml(invoice.id)}">${invoice.editDraft && !invoice.editDraft.deleted ? 'Resume invoice draft' : 'Edit invoice'}</button>
        <button class="button" type="button" data-action="print-invoice" data-invoice-id="${escapeHtml(invoice.id)}">Print</button>
        <button class="button button-secondary" type="button" data-action="share-invoice-pdf" data-invoice-id="${escapeHtml(invoice.id)}">Share on WhatsApp</button>
        ${whatsAppButton('invoice_pdf', `data-invoice-id="${escapeHtml(invoice.id)}"`)}
        <button class="button button-primary" type="button" data-action="export-invoice-pdf" data-invoice-id="${escapeHtml(invoice.id)}">Export PDF</button>`}
      </div>
    </div>
    ${!isEditing && invoice.editDraft && !invoice.editDraft.deleted ? '<p class="report-notice"><strong>Draft available:</strong> The issued invoice and its payments are unchanged until the draft is saved as invoice changes.</p>' : ''}
    ${!isEditing && invoice.snapshot.signatureImage === '2' && !state.settings.authorizedSignatureImage2 ? '<p class="report-notice">Signature image 2 is no longer uploaded. Upload it in Settings or edit this invoice to select image 1 before exporting.</p>' : ''}
    ${!isEditing && !linkedProject && hasPermission('view.projects') ? '<p class="field-help">No project is linked to this invoice yet. Choose Create project to track its work. Until work is recorded, money received on this invoice is held as a customer advance.</p>' : ''}
    ${isEditing ? renderInvoiceEditor(invoice) : renderQuotationPaper(invoice.snapshot, true, true, invoice)}
    ${renderInvoicePayments(invoice)}
  `;
}

function renderInvoiceEscalationEditor(snapshot) {
  const entries = snapshot.escalation || [];
  if (!entries.length) return '';
  return `<section class="invoice-edit-items"><div class="section-card-heading"><div><h3>Escalation contacts</h3>
    <p>Assignments are saved with this invoice. Changing Settings does not change saved contacts.</p></div></div>
    <div class="form-grid">${entries.map((entry) => `<label class="field-group"><span class="field-label">${escapeHtml(entry.role)}</span>
      <select class="form-control" data-escalation-role="${escapeHtml(entry.roleId)}" required>
        <option value="${escapeHtml(entry.employeeId)}" selected>${escapeHtml(entry.name)} · ${escapeHtml(entry.phone)} (saved)</option>
        ${state.settings.invoiceTeam.employees.filter((employee) => employee.id !== entry.employeeId).map((employee) =>
          `<option value="${escapeHtml(employee.id)}">${escapeHtml(employee.name)} · ${escapeHtml(employee.phone)}</option>`).join('')}
      </select></label>`).join('')}</div></section>`;
}

function renderInvoiceEditor(invoice) {
  const snapshot = invoiceDraftSnapshot || invoice.snapshot;
  const packageEntry = snapshot.packageDefinitions.find((entry) => entry.id === snapshot.presentationPackageId);
  const finishOptions = packageEntry ? packageFinishOptions(packageEntry) : [];
  const lineMarkup = invoiceDraftItems.length
    ? invoiceDraftItems.map((line, index) => renderInvoiceEditLine(line, invoice, index)).join('')
    : '<div class="empty-lines"><strong>Add an invoice line item.</strong><span>At least one billable item is required.</span></div>';
  return `
    <section class="section-card invoice-editor">
      <div class="section-card-heading"><div><h2>Edit invoice details</h2><p>Changes apply to this invoice only; the source quotation stays unchanged.</p></div></div>
      <form id="invoiceEditorForm" class="section-card-body" data-required-permission="invoices.edit">
        ${renderCustomerPicker(snapshot.customerId)}
        <div class="form-grid">
          ${personNameField('Client name', snapshot.clientName, 'name="clientName" maxlength="120"')}
          <label class="field-group"><span class="field-label">Phone number *</span><input class="form-control" name="clientPhone" type="tel" data-phone-input inputmode="numeric" pattern="[0-9]{10}" title="Enter exactly 10 digits" required value="${escapeHtml(snapshot.clientPhone)}"></label>
          <label class="field-group"><span class="field-label">Project or home</span><input class="form-control" name="projectName" maxlength="120" value="${escapeHtml(snapshot.projectName)}"></label>
          <label class="field-group"><span class="field-label">Email address</span><input class="form-control" name="clientEmail" type="email" maxlength="180" value="${escapeHtml(snapshot.clientEmail)}"></label>
          <label class="field-group form-span-2"><span class="field-label">Property address</span><input class="form-control" name="clientAddress" maxlength="260" value="${escapeHtml(snapshot.clientAddress)}"></label>
          <label class="field-group"><span class="field-label">Invoice date (DD/MM/YYYY)</span><input class="form-control" name="issueDate" type="text" inputmode="numeric" data-date-input required placeholder="DD/MM/YYYY" value="${escapeHtml(snapshot.issueDateInput ?? dateInputValue(snapshot.issueDate))}"></label>
          <label class="field-group"><span class="field-label">Discount type</span><select class="form-control" name="discountType" data-invoice-discount-type><option value="percent" ${snapshot.discountType !== 'amount' ? 'selected' : ''}>Percentage</option><option value="amount" ${snapshot.discountType === 'amount' ? 'selected' : ''}>Fixed amount</option></select></label>
          <label class="field-group" data-invoice-discount-value="percent" ${snapshot.discountType === 'amount' ? 'hidden' : ''}><span class="field-label">Discount (%)</span><input class="form-control" name="discountPercent" type="number" min="0" max="100" step="any" value="${escapeHtml(snapshot.discountPercent)}"></label>
          <label class="field-group" data-invoice-discount-value="amount" ${snapshot.discountType !== 'amount' ? 'hidden' : ''}><span class="field-label">Discount amount (${escapeHtml(snapshot.companyDetails.currency)})</span><input class="form-control" name="discountAmount" type="number" min="0" max="${ACCOUNTING_MAX_CENTS / 100}" step="0.01" value="${escapeHtml(snapshot.discountAmount)}"></label>
          <label class="field-group"><span class="field-label">Tax (%)</span><input class="form-control" name="taxRate" type="number" min="0" max="100" step="any" value="${escapeHtml(snapshot.taxRate)}"></label>
          <label class="field-group"><span class="field-label">Authorized signature and stamp</span><select class="form-control" name="signatureImage">
            ${SIGNATURE_IMAGES.map((signature) => `<option value="${signature.id}" ${(snapshot.signatureImage || '1') === signature.id ? 'selected' : ''} ${signature.id === '2' && !state.settings[signature.imageField] && snapshot.signatureImage !== '2' ? 'disabled' : ''}>Image ${signature.id}${state.settings[signature.imageField] ? '' : ' (not uploaded)'}</option>`).join('')}
          </select><span class="field-help">Upload images in Settings → Studio. Changes to an image affect future exports.</span></label>
          ${finishOptions.length ? `<label class="field-group form-span-2"><span class="field-label">Material finish</span><select class="form-control" name="packageFinish">${finishOptions.map((option) =>
            `<option value="${escapeHtml(option.id)}" ${snapshot.packageFinishes[packageEntry.id] === option.id ? 'selected' : ''}>${escapeHtml(option.name)}</option>`
          ).join('')}</select></label>` : ''}
        </div>
        ${renderInvoiceEscalationEditor(snapshot)}
        <section class="invoice-edit-items">
          <div class="section-card-heading"><div><h3>Invoice items</h3><p>Search the library or enter a custom item. Drag the handle to reorder, or use the arrows.</p></div></div>
          <div class="line-items-list">${lineMarkup}</div>
          <div class="editor-add-actions">
            <button class="button button-secondary" type="button" data-action="add-invoice-item">+ Add line item</button>
            <button class="button" type="button" data-action="add-invoice-heading">+ Add section heading</button>
          </div>
        </section>
        <input type="hidden" name="terms" value="${escapeHtml(snapshot.terms)}">
        <p class="field-help invoice-edit-terms">Printed invoices use the current terms from Settings, including for existing invoices. Previously saved invoice terms remain in the invoice history.</p>
        <div class="lead-form-actions">
          <span class="lead-action-spacer"></span>
          <button class="button" type="button" data-action="cancel-invoice-edit">Cancel</button>
          <button class="button button-secondary" type="button" data-action="save-invoice-draft">Save draft</button>
          <button class="button button-primary" type="submit">Save invoice changes</button>
        </div>
      </form>
    </section>
  `;
}

function renderInvoiceEditLine(line, invoice, index) {
  if (line.type === 'header') {
    return `<article class="line-card" data-invoice-line-row data-invoice-line-id="${escapeHtml(line.id)}" data-invoice-line-type="header">
      <div class="line-fields"><label class="field-group"><span class="field-label">Section heading</span><input class="form-control" data-invoice-line-field="title" value="${escapeHtml(line.title)}" maxlength="100"></label></div>
      <div class="item-actions">${renderDragHandle()}<button class="icon-button" type="button" data-action="move-invoice-line" data-line-id="${escapeHtml(line.id)}" data-direction="-1" aria-label="Move heading up" ${index === 0 ? 'disabled' : ''}>↑</button><button class="icon-button" type="button" data-action="move-invoice-line" data-line-id="${escapeHtml(line.id)}" data-direction="1" aria-label="Move heading down" ${index === invoiceDraftItems.length - 1 ? 'disabled' : ''}>↓</button><button class="icon-button icon-button-danger" type="button" data-action="remove-invoice-line" data-line-id="${escapeHtml(line.id)}" aria-label="Remove heading">×</button></div>
    </article>`;
  }
  const packageId = invoice.snapshot.presentationPackageId;
  const rate = line.rates?.[packageId] ?? line.rate ?? '';
  return `<article class="line-card" data-invoice-line-row data-invoice-line-id="${escapeHtml(line.id)}" data-invoice-line-type="item">
    <div class="line-fields line-item-fields">
      <div class="line-identity-controls">
        ${renderCatalogPicker(line.id)}
        <label class="field-group"><span class="field-label">Line item name</span><input class="form-control line-detail-control" data-invoice-line-field="name" required maxlength="120" value="${escapeHtml(line.name)}"></label>
        <label class="field-group"><span class="field-label">Description or room</span><input class="form-control line-detail-control" data-invoice-line-field="description" maxlength="160" value="${escapeHtml(line.description)}"></label>
        <label class="field-group"><span class="field-label">Pricing basis</span><select class="form-control line-detail-control" data-invoice-line-field="pricingBasis"><option value="sft" ${line.pricingBasis !== 'piece' ? 'selected' : ''}>Per SFT</option><option value="piece" ${line.pricingBasis === 'piece' ? 'selected' : ''}>Per Piece</option></select></label>
      </div>
      <div class="line-pricing-controls">
        <label class="field-group"><span class="field-label">Quantity</span><input class="form-control line-detail-control" type="number" data-invoice-line-field="quantity" min="0.01" step="any" required value="${escapeHtml(line.quantity)}"></label>
        <label class="field-group"><span class="field-label">Sft per quantity</span><input class="form-control line-detail-control" type="number" data-invoice-line-field="sft" min="0.01" step="any" ${line.pricingBasis === 'piece' ? 'disabled' : 'required'} value="${escapeHtml(line.sft)}"></label>
        <div class="line-package-rates"><label class="field-group"><span class="field-label">Rate per ${line.pricingBasis === 'piece' ? 'piece' : 'SFT'}</span><input class="form-control line-detail-control" type="number" data-invoice-line-field="rate" min="0.01" step="any" required value="${escapeHtml(rate)}"></label></div>
      </div>
    </div>
    <div class="item-actions">${renderDragHandle()}<button class="icon-button" type="button" data-action="move-invoice-line" data-line-id="${escapeHtml(line.id)}" data-direction="-1" aria-label="Move line item up" ${index === 0 ? 'disabled' : ''}>↑</button><button class="icon-button" type="button" data-action="move-invoice-line" data-line-id="${escapeHtml(line.id)}" data-direction="1" aria-label="Move line item down" ${index === invoiceDraftItems.length - 1 ? 'disabled' : ''}>↓</button><button class="icon-button icon-button-danger" type="button" data-action="remove-invoice-line" data-line-id="${escapeHtml(line.id)}" aria-label="Remove line item">×</button></div>
  </article>`;
}

function renderInvoicePayments(invoice) {
  const totals = invoicePaymentTotals(invoice);
  const canManage = editingInvoiceId !== invoice.id && hasPermission('invoices.edit');
  const showActions = canManage || (editingInvoiceId !== invoice.id && whatsAppReady());
  const book = invoicePaymentBook(invoice);
  const columns = 4 + (book ? 1 : 0) + (showActions ? 1 : 0);
  const accountCell = (payment) => {
    if (!book) return '';
    const accountId = payment.mode === BOOK_OWNER_MODE ? BOOK_OWNER_ACCOUNT_ID : invoicePaymentAccountId(book, invoice.id, payment.id);
    const name = bookkeepingPaymentAccount(book, accountId)?.name;
    const label = name || (!validAccountingDate(payment.date) || payment.date < book.openingDate ? 'Before bookkeeping' : '<span class="record-due">Not set</span>');
    return `<td>${name ? escapeHtml(name) : label}</td>`;
  };
  const rows = [...invoice.payments].sort((first, second) => second.date.localeCompare(first.date))
    .map((payment) => {
      const editingThisPayment = editingInvoicePaymentId === payment.id;
      const canManagePayment = canManage && (!editingInvoicePaymentId || editingThisPayment);
      return `<tr><td>${payment.date ? formatDate(payment.date) : 'Not recorded'}</td><td>${escapeHtml(payment.mode)}</td>${accountCell(payment)}
      <td class="project-invoice-amount">${money(payment.amount, invoice.snapshot.companyDetails.currency)}</td>
      <td class="invoice-payment-note">${payment.note ? escapeHtml(payment.note) : '—'}</td>
      ${showActions ? `<td>${canManage ? (canManagePayment ? `<button class="table-action" type="button" data-action="edit-invoice-payment" data-invoice-id="${escapeHtml(invoice.id)}" data-payment-id="${escapeHtml(payment.id)}" ${editingThisPayment ? 'disabled' : ''}>${editingThisPayment ? 'Editing' : 'Edit'}</button>
        ${editingThisPayment ? '' : `<button class="table-action table-action-danger" type="button" data-action="delete-invoice-payment" data-invoice-id="${escapeHtml(invoice.id)}" data-payment-id="${escapeHtml(payment.id)}" aria-label="Delete ${escapeHtml(money(payment.amount, invoice.snapshot.companyDetails.currency))} payment">Delete</button>`}` : '—') : ''}
        ${editingInvoiceId !== invoice.id ? whatsAppButton('payment_receipt', `data-invoice-id="${escapeHtml(invoice.id)}" data-payment-id="${escapeHtml(payment.id)}"`, 'WhatsApp receipt', 'table-action') : ''}</td>` : ''}
    </tr>${canManage && editingThisPayment ? `<tr><td colspan="${columns}"><form data-invoice-payment-edit data-invoice-id="${escapeHtml(invoice.id)}" data-payment-id="${escapeHtml(payment.id)}" class="invoice-payment-edit">
      <label class="field-group"><span class="field-label">Amount received (${escapeHtml(invoice.snapshot.companyDetails.currency)})</span><input class="form-control" name="amount" type="number" min="0.01" max="1000000000" step="0.01" required value="${escapeHtml(payment.amount)}"></label>
      <label class="field-group"><span class="field-label">Payment date</span><input class="form-control" name="date" type="date" required value="${escapeHtml(validAccountingDate(payment.date) ? payment.date : '')}"></label>
      <label class="field-group"><span class="field-label">Mode</span><select class="form-control" name="mode" required>
        ${[...PAYMENT_INVOICE_MODES, ...(payment.mode && !PAYMENT_INVOICE_MODES.includes(payment.mode) ? [payment.mode] : [])]
          .map((mode) => `<option value="${escapeHtml(mode)}" ${payment.mode === mode ? 'selected' : ''}>${escapeHtml(mode)}</option>`).join('')}
      </select></label>
      ${invoicePaymentAccountField(invoice, payment.mode === BOOK_OWNER_MODE ? BOOK_OWNER_ACCOUNT_ID : book ? invoicePaymentAccountId(book, invoice.id, payment.id) : '')}
      <label class="field-group form-span-2"><span class="field-label">Receipt note</span><textarea class="form-control" name="note" rows="2" maxlength="2000" placeholder="Optional note for the payment receipt">${escapeHtml(payment.note || '')}</textarea></label>
      <div class="lead-form-actions"><button class="button button-secondary button-small" type="submit">Save receipt</button><button class="button button-small" type="button" data-action="cancel-invoice-payment-edit">Cancel</button></div>
    </form></td></tr>` : ''}`;
    })
    .join('');
  return `<section class="section-card invoice-payment-panel">
    <div class="section-card-heading"><div><h2>Payments</h2><p>Record payments received against ${escapeHtml(invoice.number)}.</p></div>
      ${editingInvoiceId !== invoice.id ? `<div class="print-actions">${hasPermission('invoices.export') ? `<button class="button button-secondary" type="button" data-action="export-invoice-statement" data-invoice-id="${escapeHtml(invoice.id)}">Payment statement PDF</button>
        ${whatsAppButton('payment_statement', `data-invoice-id="${escapeHtml(invoice.id)}"`, 'WhatsApp statement')}` : ''}
        ${totals.due ? whatsAppButton('payment_reminder', `data-invoice-id="${escapeHtml(invoice.id)}"`, 'WhatsApp reminder') : ''}</div>` : ''}
    </div>
    <div class="section-card-body">
      <div class="project-payment-summary invoice-payment-summary">
        <div><span>Invoice total</span><strong>${money(totals.invoiceTotal, invoice.snapshot.companyDetails.currency)}</strong></div>
        <div><span>Total received</span><strong>${money(totals.received, invoice.snapshot.companyDetails.currency)}</strong></div>
        <div><span>Balance due</span><strong>${money(totals.due, invoice.snapshot.companyDetails.currency)}</strong></div>
      </div>
      ${totals.credit ? `<p class="field-help">Payments exceed the invoice total by ${money(totals.credit, invoice.snapshot.companyDetails.currency)}.</p>` : ''}
      <p class="field-help">Owner account means the customer paid into the owner's personal account. It counts as an owner withdrawal, not business bank or cash. Personal payments to vendors are recorded in Bookkeeping using Owner account.</p>
      ${editingInvoiceId === invoice.id ? '<p class="field-help">Save or leave the invoice edit before recording a payment.</p>' : `<form id="invoicePaymentForm" class="project-payment-entry invoice-payment-entry" data-required-permission="invoices.edit">
        <label class="field-group"><span class="field-label">Received amount (${escapeHtml(invoice.snapshot.companyDetails.currency)})</span><input class="form-control" name="amount" type="number" min="0.01" max="1000000000" step="0.01" required inputmode="decimal" placeholder="0.00"></label>
        <label class="field-group"><span class="field-label">Payment date (DD/MM/YYYY)</span><input class="form-control" name="date" type="text" inputmode="numeric" data-date-input required placeholder="DD/MM/YYYY" value="${dateInputValue(localDateString())}"></label>
        <label class="field-group"><span class="field-label">Mode</span><select class="form-control" name="mode" required><option value="">Select mode</option>${PAYMENT_INVOICE_MODES.map((mode) => `<option>${escapeHtml(mode)}</option>`).join('')}</select></label>
        ${invoicePaymentAccountField(invoice)}
        <label class="field-group form-span-2"><span class="field-label">Receipt note</span><textarea class="form-control" name="note" rows="2" maxlength="2000" placeholder="Optional note for the payment receipt"></textarea></label>
        <button class="button button-secondary" type="submit">Add payment</button>
      </form>`}
      <div class="quote-table-wrap invoice-payment-table-wrap">
        <table class="project-invoice-table invoice-payment-table">
          <thead><tr><th>Date</th><th>Mode</th>${book ? '<th>Account</th>' : ''}<th class="text-right">Amount received</th><th>Receipt note</th>${showActions ? '<th>Action</th>' : ''}</tr></thead>
          <tbody>${rows || `<tr><td colspan="${columns}" class="project-invoice-empty">No payments recorded.</td></tr>`}</tbody>
        </table>
      </div>
    </div>
  </section>`;
}

function customerPhoneKey(phone) {
  return String(phone || '').replace(/[\s().-]/g, '').toLowerCase();
}

function splitPersonName(value) {
  const name = String(value || '');
  const match = name.match(/^\s*(Mr|Mrs|Miss|Ms|Dr)\.?(?:\s+|$)(.*)$/i);
  if (!match) return { title: '', rawTitle: '', name };
  const title = ['Mr', 'Mrs', 'Miss', 'Ms', 'Dr'].find((entry) => entry.toLowerCase() === match[1].toLowerCase());
  const rawTitle = match[0].slice(0, match[0].length - match[2].length).trim();
  return { title, rawTitle, name: match[2] };
}

function joinPersonName(title, name) {
  return [title, name].filter(Boolean).join(' ');
}

function selectedPersonTitle(select, fallback = '') {
  if (!select) return fallback;
  const original = splitPersonName(select.dataset?.originalTitle || '');
  return original.title && select.value === `${original.title}.` ? original.rawTitle : select.value;
}

function personNameField(label, value, inputAttributes, titleAttributes = 'name="personTitle"', required = true, defaultTitle = '') {
  const person = splitPersonName(value);
  const selectedTitle = person.title || defaultTitle;
  return `<div class="field-group"><span class="field-label">${label} *</span><div class="person-name-control">
    <select class="form-control person-title" ${titleAttributes} data-original-title="${escapeHtml(person.rawTitle)}" aria-label="${label} title"><option value="">Title</option>${['Mr', 'Mrs', 'Miss', 'Ms', 'Dr'].map((title) =>
    `<option value="${title}." ${selectedTitle === title ? 'selected' : ''}>${title}.</option>`).join('')}</select>
    <input class="form-control" ${inputAttributes} aria-label="${label}" ${required ? 'required' : ''} value="${escapeHtml(person.name)}"></div></div>`;
}

function validatePersonDetails(name, phone, nameInput, phoneInput) {
  if (!splitPersonName(name).name.trim()) {
    showToast('Enter a name before saving.', true);
    nameInput?.focus();
    return false;
  }
  if (!/^[0-9]{10}$/.test(String(phone || ''))) {
    showToast('Enter a phone number containing exactly 10 digits, with no spaces or letters.', true);
    phoneInput?.focus();
    return false;
  }
  return true;
}

function setPersonNameFields(input, value, defaultTitle = '') {
  const person = splitPersonName(value);
  const selectedTitle = person.title || defaultTitle;
  input.value = person.name;
  const title = input.closest('.person-name-control')?.querySelector('select');
  if (title) {
    title.value = selectedTitle ? `${selectedTitle}.` : '';
    title.dataset.originalTitle = person.rawTitle;
  }
}

function customerForDocument(document, customers = state.customers) {
  if (document.customerId) return customers.find((customer) => customer.id === document.customerId) || null;
  const phone = customerPhoneKey(document.clientPhone);
  if (!phone) return null;
  const matches = customers.filter((customer) => customerPhoneKey(customer.phone) === phone);
  return matches.length === 1 ? matches[0] : null;
}

function customerFields(customer = {}, inline = false) {
  const attr = (name) => inline ? `data-customer-field="${name}"` : `name="${name}"`;
  const areaRequired = inline || !customer.id || Boolean(String(customer.address || '').trim());
  return `<div class="form-grid">
    ${personNameField('Name', customer.name, `${attr('name')} maxlength="120"`, inline ? attr('title') : 'name="personTitle"', !inline, customer.id ? '' : 'Mr')}
    <label class="field-group"><span class="field-label">Phone *</span><input class="form-control" ${attr('phone')} type="tel" data-phone-input inputmode="numeric" pattern="[0-9]{10}" title="Enter exactly 10 digits" ${inline ? '' : 'required'} value="${escapeHtml(customer.phone || '')}"></label>
    <label class="field-group"><span class="field-label">Email</span><input class="form-control" ${attr('email')} type="email" maxlength="180" value="${escapeHtml(customer.email || '')}"></label>
    <label class="field-group"><span class="field-label">Google Maps location</span><input class="form-control" ${attr('googleLocation')} type="url" maxlength="1000" value="${escapeHtml(customer.googleLocation || '')}" placeholder="https://maps.app.goo.gl/..."></label>
    <label class="field-group form-span-2"><span class="field-label">Area${areaRequired ? ' *' : ''}</span><input class="form-control" ${attr('address')} maxlength="260" ${areaRequired && !inline ? 'required' : ''} value="${escapeHtml(customer.address || '')}"></label>
  </div>`;
}

function renderCustomerPicker(customerId, customerName = '') {
  return `<div class="customer-picker field-grid-gap">
    <label class="field-group"><span class="field-label">Customer (client)</span><select class="form-control" name="customerId" data-customer-select>
      <option value="">No customer selected</option>
      ${customerId && !state.customers.some((customer) => customer.id === customerId) ? `<option value="${escapeHtml(customerId)}" selected>${escapeHtml(customerName || 'Previously selected customer')} (no longer available)</option>` : ''}
      ${state.customers.map((customer) => `<option value="${escapeHtml(customer.id)}" ${customer.id === customerId ? 'selected' : ''}>${escapeHtml(customer.name || 'Customer')} - ${escapeHtml(customer.phone)}</option>`).join('')}
    </select><span class="field-help">Selecting a customer fills their client details in the document.</span></label>
    <details data-inline-customer data-required-permission="customers.edit"><summary class="button button-secondary">+ Add customer</summary>
      <div class="customer-inline-fields">${customerFields({}, true)}
        <button class="button button-primary" type="button" data-action="save-inline-customer">Save and select customer</button>
      </div>
    </details>
  </div>`;
}

function renderCustomers() {
  const customer = state.customers.find((entry) => entry.id === currentCustomerId);
  const editing = state.customers.find((entry) => entry.id === editingCustomerId);
  const location = customer ? googleMapsUrl(customer.googleLocation) : '';
  const canDelete = hasPermission('customers.edit') && hasPermission(ACTION_PERMISSIONS['delete-customer']);
  return `<div class="page-heading"><div><p class="eyebrow">Contacts and sales history</p><h1>Customers</h1><p>Manage customer details and view their sales statement.</p></div>
    <button class="button button-primary" type="button" data-action="new-customer">+ Add customer</button></div>
    ${editingCustomerId ? `<section class="section-card"><div class="section-card-heading"><h2>${editing ? 'Edit customer' : 'New customer'}</h2></div>
      <form id="customerForm" class="section-card-body">${customerFields(editing)}
        <div class="lead-form-actions"><span class="lead-action-spacer"></span><button class="button" type="button" data-action="cancel-customer-edit">Cancel</button><button class="button button-primary" type="submit">Save customer</button></div>
      </form></section>` : ''}
    ${customer ? `<section class="section-card"><div class="section-card-heading"><div><h2>${escapeHtml(customer.name || 'Customer')}</h2><p>${escapeHtml(customer.phone)}</p></div><div class="print-actions">
      ${!editingCustomerId && hasPermission('quotes.edit') ? `<button class="button button-primary" type="button" data-action="create-customer-quote" data-customer-id="${escapeHtml(customer.id)}">Create quotation</button>` : ''}
      ${hasPermission('customers.edit') ? `<button class="button" type="button" data-action="edit-customer" data-customer-id="${escapeHtml(customer.id)}">Edit customer</button>
      ${canDelete ? `<button class="button button-danger" type="button" data-action="delete-customer" data-customer-id="${escapeHtml(customer.id)}">Delete customer</button>` : ''}` : ''}</div></div>
      <div class="section-card-body"><p>${escapeHtml(customer.email || 'Email not provided')} · ${escapeHtml(customer.address || 'Area not provided')}</p>
        ${location ? `<p><a href="${escapeHtml(location)}" target="_blank" rel="noopener noreferrer">Open Google Maps location</a></p>` : ''}
        <h3>Sales statement</h3><p class="field-help">Quotations are proposals, not charges. Historical invoice versions are snapshots, not additional charges; payments and balances belong to the current invoice. Older documents without a customer link are matched only when their phone number uniquely matches a customer.</p>
        ${renderCustomerStatement(customer)}
      </div></section>` : ''}
    <section class="section-card"><div class="section-card-heading"><h2>Customer list</h2></div>
      ${state.customers.length ? `<div class="quote-table-wrap"><table class="list-table"><thead><tr><th>Name</th><th>Phone</th><th>Email</th><th></th></tr></thead><tbody>${state.customers.map((entry) =>
        `<tr><td>${escapeHtml(entry.name || 'Customer')}</td><td>${escapeHtml(entry.phone)}</td><td class="mobile-cell-wide">${escapeHtml(entry.email || '—')}</td><td><div class="table-actions"><button class="table-action" type="button" data-action="open-customer" data-customer-id="${escapeHtml(entry.id)}">Open statement</button>
          ${canDelete ? `<button class="table-action table-action-danger" type="button" data-action="delete-customer" data-customer-id="${escapeHtml(entry.id)}" aria-label="Delete customer ${escapeHtml(entry.name || 'Customer')}">Delete customer</button>` : ''}</div></td></tr>`
      ).join('')}</tbody></table></div>` : '<div class="search-empty">No customers yet. Add a customer to get started.</div>'}</section>`;
}

function renderCustomerStatement(customer) {
  const entries = [];
  if (hasPermission('view.quotes')) {
    state.quotes.filter((quote) => customerForDocument(quote)?.id === customer.id).forEach((quote) => {
      const snapshot = approvedQuoteSnapshot(quote);
      const document = snapshot || quote;
      const documentPackages = snapshot?.packageDefinitions || state.settings.packages;
      const packages = document.presentationPackageId
        ? documentPackages.filter((entry) => entry.id === document.presentationPackageId)
        : documentPackages;
      entries.push({ date: quote.issueDate, type: 'Quotation', number: quote.number,
        detail: `${quotePageStatus(quote)} · ${quote.approvals?.length && !snapshot ? 'Select an approval snapshot to review totals' : packages.map((entry) => `${entry.name}: ${money(packageQuoteTotals(document, entry.id).grandTotal, snapshot?.companyDetails.currency)}`).join(', ')}`,
        action: 'edit-quote', id: quote.id });
    });
  }
  if (hasPermission('view.invoices')) {
    state.invoices.forEach((invoice) => {
      if (customerForDocument(invoice.snapshot)?.id === customer.id) {
        const currency = invoice.snapshot.companyDetails.currency;
        const totals = invoicePaymentTotals(invoice);
        const currentVersion = invoice.versions.find((version) => version.id === invoice.currentVersionId);
        entries.push({ date: invoice.issueDate, type: 'Invoice', number: invoice.number,
          detail: `Current version ${invoiceVersionNumber(invoice, invoice.currentVersionId)} · ${currentVersion?.recordedAt ? `Saved ${formatActivityDate(currentVersion.recordedAt)}` : 'Version date unavailable'} · Total ${money(totals.invoiceTotal, currency)} · Due ${money(totals.due, currency)}${totals.credit ? ` · Credit ${money(totals.credit, currency)}` : ''}`,
          action: 'open-invoice', id: invoice.id });
        invoice.payments.forEach((payment) => entries.push({ date: payment.date, type: 'Payment', number: invoice.number,
          detail: `${money(payment.amount, currency)} · ${payment.mode}`, action: 'open-invoice', id: invoice.id }));
      }
      invoice.versions.filter((version) =>
        version.id !== invoice.currentVersionId && customerForDocument(version.snapshot)?.id === customer.id
      ).forEach((version) => {
        const snapshot = version.snapshot;
        const total = packageQuoteTotals(snapshot, snapshot.presentationPackageId).grandTotal;
        entries.push({ date: version.recordedAt, type: 'Invoice version', number: invoice.number,
          detail: `Version ${invoiceVersionNumber(invoice, version.id)} · Historical total ${money(total, snapshot.companyDetails.currency)}`,
          action: 'open-invoice-version', id: invoice.id, versionId: version.id });
      });
    });
  }
  const entryDate = (entry) => {
    if (entry.type !== 'Invoice version') return entry.date;
    const date = new Date(entry.date);
    return entry.date && Number.isFinite(date.getTime()) ? localDateString(date) : '';
  };
  const missingDates = customerStatementPeriod.preset === 'all' ? 0 : entries.filter((entry) => !validAccountingDate(entryDate(entry))).length;
  const selected = entries.filter((entry) => dateInReportPeriod(entryDate(entry), customerStatementPeriod))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const periodForm = `<form id="customerStatementPeriodForm" data-period-form class="form-grid form-grid-three">${reportPeriodFields(customerStatementPeriod)}<button class="button button-secondary" type="submit">Update statement</button></form>
    <p class="field-help">Rows are filtered by their own dates; invoice balances are current. ${missingDates ? `${missingDates} undated or invalid-dated rows are excluded; select All dates to include them.` : ''}</p>`;
  if (!selected.length) return `${periodForm}<div class="search-empty">No accessible transactions for this customer in this period.</div>`;
  return `${periodForm}<div class="quote-table-wrap"><table class="list-table"><thead><tr><th>Date</th><th>Type</th><th>Document</th><th>Details</th><th></th></tr></thead><tbody>${selected.map((entry) =>
    `<tr><td>${entry.date ? escapeHtml(entry.type === 'Invoice version' ? formatActivityDate(entry.date) : formatDate(entry.date)) : 'Not recorded'}</td><td>${entry.type}</td><td>${escapeHtml(entry.number)}</td><td>${escapeHtml(entry.detail)}</td><td><button class="table-action" type="button" data-action="${entry.action}" ${entry.action === 'edit-quote' ? 'data-quote-id' : 'data-invoice-id'}="${escapeHtml(entry.id)}" ${entry.versionId ? `data-version-id="${escapeHtml(entry.versionId)}" data-customer-id="${escapeHtml(customer.id)}"` : ''}>Open</button></td></tr>`
  ).join('')}</tbody></table></div>`;
}

function invoiceVersionNumber(invoice, versionId) {
  const versions = [...invoice.versions].sort((a, b) =>
    a.recordedAt.localeCompare(b.recordedAt) || a.id.localeCompare(b.id));
  return versions.findIndex((version) => version.id === versionId) + 1;
}

function saveCustomer(container, inline = false) {
  const read = (name) => container.querySelector(inline ? `[data-customer-field="${name}"]` : `[name="${name}"]`);
  const fields = Object.fromEntries(['name', 'phone', 'email', 'address', 'googleLocation'].map((name) => [name, name === 'phone' ? read(name).value : read(name).value.trim()]));
  fields.name = joinPersonName(selectedPersonTitle(read(inline ? 'title' : 'personTitle')), fields.name);
  if (!validatePersonDetails(fields.name, fields.phone, read('name'), read('phone'))) return null;
  const existing = !inline && editingCustomerId !== 'new' ? state.customers.find((entry) => entry.id === editingCustomerId) : null;
  if (!inline && editingCustomerId !== 'new' && !existing) {
    showToast('This customer could not be found.', true);
    return null;
  }
  if ((!existing || String(existing.address || '').trim()) && !fields.address) {
    showToast('Enter an area for the customer.', true);
    read('address').focus();
    return null;
  }
  for (const name of ['email', 'googleLocation']) {
    if (!read(name).reportValidity()) return null;
  }
  if (fields.googleLocation && !googleMapsUrl(fields.googleLocation)) {
    showToast('Enter a valid Google Maps share link.', true);
    read('googleLocation').focus();
    return null;
  }
  if (state.customers.some((entry) => entry.id !== existing?.id && customerPhoneKey(entry.phone) === customerPhoneKey(fields.phone))) {
    showToast('A customer with this phone number already exists. Select or edit that customer instead.', true);
    read('phone').focus();
    return null;
  }
  const now = new Date().toISOString();
  const customer = existing || { id: makeId('customer'), createdAt: now };
  Object.assign(customer, fields, { updatedAt: now });
  if (!existing) state.customers.unshift(customer);
  addActivity(existing ? 'updated' : 'created', 'customer', customer.id, `Customer ${customer.name || customer.phone}`);
  saveState();
  return customer;
}

function removeCustomer(customerId) {
  if (window.quoteStudioWebEnabled && !hasPermission('customers.delete')) return showToast('Only Admin can delete customers and their linked history.',true);
  const customer = state.customers.find((entry) => entry.id === customerId);
  if (!customer) return showToast('This customer could not be found.', true);
  const phone = customerPhoneKey(customer.phone);
  const linkedQuotes = state.quotes.filter((quote) => customerForDocument(quote)?.id === customer.id);
  const quoteIds = new Set(linkedQuotes.map((quote) => quote.id));
  const linkedInvoices = state.invoices.filter((invoice) =>
    customerForDocument(invoice.snapshot)?.id === customer.id || quoteIds.has(invoice.quoteId));
  const invoiceIds = new Set(linkedInvoices.map((invoice) => invoice.id));
  const linkedLeads = state.leads.filter((lead) => customerPhoneKey(lead.phone) === phone);
  const leadIds = new Set(linkedLeads.map((lead) => lead.id));
  const linkedProjects = state.projects.filter((project) =>
    customerPhoneKey(project.phone) === phone
      || invoiceIds.has(project.sourceInvoiceId)
      || leadIds.has(project.sourceLeadId));
  const projectIds = new Set(linkedProjects.map((project) => project.id));

  if (linkedQuotes.length && !hasPermission('quotes.edit')
    || linkedInvoices.length && !hasPermission('invoices.edit')
    || linkedLeads.length && !hasPermission('leads.edit')
    || linkedProjects.length && !hasPermission('projects.edit')) {
    return showToast('Your assigned role cannot delete all records linked to this customer.', true);
  }
  if (linkedQuotes.some((quote) => quote.approvals?.length)) {
    return showToast('This customer has approved quotations. Resolve or preserve the approved quotation history before deleting the customer.', true);
  }
  if (linkedQuotes.some((quote) => storedQuoteEdits[quote.id] || quoteEdit?.quote.id === quote.id)) {
    return showToast('Save or resolve quotation edits before deleting this customer.', true);
  }
  if (linkedInvoices.length && state.ledgerEnabled) {
    return showToast('Invoices linked to this customer are protected while the financial ledger is active.', true);
  }
  if (linkedInvoices.some((invoice) => invoiceEditRecovery[invoice.id] || editingInvoiceId === invoice.id)) {
    return showToast('Save or resolve invoice edits before deleting this customer.', true);
  }
  if (linkedLeads.some((lead) => editingLeadId === lead.id)
    || linkedProjects.some((project) => editingProjectId === project.id)) {
    return showToast('Save or cancel linked lead or project edits before deleting this customer.', true);
  }
  const relatedCounts = `${linkedQuotes.length} quotation(s), ${linkedInvoices.length} invoice(s), ${linkedLeads.length} lead(s), and ${linkedProjects.length} project(s)`;
  if (!window.confirm(`Permanently delete ${customer.name || 'this customer'} and ${relatedCounts}? This cannot be undone. Financial ledger entries are retained.`)) return;

  const relatedIds = new Set([customer.id, ...quoteIds, ...invoiceIds, ...leadIds, ...projectIds]);
  const previousState = state;
  state = {
    ...state,
    customers: state.customers.filter((entry) => entry.id !== customer.id),
    quotes: state.quotes.filter((quote) => !quoteIds.has(quote.id)),
    invoices: state.invoices.filter((invoice) => !invoiceIds.has(invoice.id)),
    leads: state.leads.filter((lead) => !leadIds.has(lead.id)),
    projects: state.projects.filter((project) => !projectIds.has(project.id)),
    currentQuoteId: quoteIds.has(state.currentQuoteId) ? '' : state.currentQuoteId,
    currentInvoiceId: invoiceIds.has(state.currentInvoiceId) ? '' : state.currentInvoiceId,
    deletedCustomerIds: [...new Set([...(state.deletedCustomerIds || []), customer.id])],
    deletedQuoteIds: [...new Set([...(state.deletedQuoteIds || []), ...quoteIds])],
    deletedInvoiceIds: [...new Set([...(state.deletedInvoiceIds || []), ...invoiceIds])],
    deletedLeadIds: [...new Set([...(state.deletedLeadIds || []), ...leadIds])],
    deletedProjectIds: [...new Set([...(state.deletedProjectIds || []), ...projectIds])],
    deletedActivityIds: [...new Set([
      ...(state.deletedActivityIds || []),
      ...state.activityLog.filter((entry) => relatedIds.has(entry.entityId)).map((entry) => entry.id)
    ])],
    activityLog: state.activityLog.filter((entry) => !relatedIds.has(entry.entityId))
  };
  if (!saveState()) {
    state = previousState;
    return;
  }
  currentCustomerId = '';
  editingCustomerId = '';
  customerStatementPeriod = { preset: 'all', start: '', end: '' };
  showView('customers');
  showToast(`${customer.name || 'Customer'} and linked records were deleted.`);
}

function customerDocumentFields(customer) {
  return {
    customerId: customer.id,
    clientName: customer.name,
    clientPhone: customer.phone,
    clientEmail: customer.email,
    clientAddress: customer.address
  };
}

function prefillInlineCustomer(container) {
  if (container.dataset.customerPrefilled === 'true') return;
  let documentDetails = findQuote();
  if (currentView === 'invoice') {
    const form = document.getElementById('invoiceEditorForm');
    if (!form) return;
    documentDetails = Object.fromEntries(['clientName', 'clientPhone', 'clientEmail', 'clientAddress'].map((field) => [
      field, form.elements.namedItem(field).value
    ]));
    documentDetails.clientName = joinPersonName(selectedPersonTitle(form.elements.namedItem('personTitle')), documentDetails.clientName);
  }
  if (!documentDetails) return;
  for (const [customerField, documentField] of Object.entries({
    name: 'clientName', phone: 'clientPhone', email: 'clientEmail', address: 'clientAddress'
  })) {
    const input = container.querySelector(`[data-customer-field="${customerField}"]`);
    if (customerField === 'name') setPersonNameFields(input, documentDetails[documentField], 'Mr');
    else input.value = documentDetails[documentField] || '';
  }
  container.dataset.customerPrefilled = 'true';
}

function selectCustomer(customerId) {
  const customer = state.customers.find((entry) => entry.id === customerId);
  if (customerId && !customer) return showToast('This customer could not be found.', true);
  if (currentView === 'builder') {
    const quote = findQuote();
    if (!quote) return;
    quote.customerId = customer?.id || '';
    if (customer) {
      for (const [field, value] of Object.entries(customerDocumentFields(customer))) {
        quote[field] = value;
        const input = pageContent.querySelector(`[data-quote-field="${field}"]`);
        if (input && field === 'clientName') setPersonNameFields(input, value);
        else if (input) input.value = value;
      }
    }
    setQuoteCustomerFieldsReadOnly(Boolean(customerId));
    quote.updatedAt = new Date().toISOString();
    saveState();
    refreshQuoteEditor(quote);
  } else if (currentView === 'invoice' && customer) {
    const form = document.getElementById('invoiceEditorForm');
    const { customerId: _customerId, ...fields } = customerDocumentFields(customer);
    for (const [field, value] of Object.entries(fields)) {
      const input = form.elements.namedItem(field);
      if (field === 'clientName') setPersonNameFields(input, value);
      else input.value = value;
    }
  }
}

function setQuoteCustomerFieldsReadOnly(readOnly) {
  for (const field of ['clientName', 'clientPhone', 'clientEmail', 'clientAddress']) {
    const input = pageContent.querySelector(`[data-quote-field="${field}"]`);
    if (input) input.readOnly = readOnly;
  }
  const title = pageContent.querySelector('[data-person-title]');
  if (title) title.disabled = readOnly;
  const hint = pageContent.querySelector('[data-client-lock-hint]');
  if (hint) hint.hidden = !readOnly;
}

function setQuoteSectionOpen(sectionName, open) {
  const section = pageContent.querySelector(`[data-quote-section="${sectionName}"]`);
  const body = section?.querySelector('.section-card-body');
  const edit = section?.querySelector('[data-action="edit-quote-section"]');
  if (!body || !edit) {
    showToast('This quotation section is unavailable. Reopen the quotation and try again.', true);
    return;
  }
  quoteEditorSections[sectionName] = open;
  body.hidden = !open;
  edit.hidden = open;
  if (open) body.querySelector('input:not([readonly]), select:not([disabled]), button')?.focus();
  else {
    const next = sectionName === 'client'
      ? pageContent.querySelector('[data-quote-section="materials"] .section-card-body:not([hidden]) select:not([disabled])')
      : null;
    (next || pageContent.querySelector('[data-catalog-search], [data-action="add-item"]') || edit).focus();
  }
}

function completeQuoteSection(sectionName, quote) {
  const section = pageContent.querySelector(`[data-quote-section="${sectionName}"]`);
  if (!section || !quote) return showToast('This quotation section is unavailable.', true);
  if (sectionName === 'client') {
    if (!validatePersonDetails(quote.clientName, quote.clientPhone,
      section.querySelector('[data-quote-field="clientName"]'), section.querySelector('[data-quote-field="clientPhone"]'))) return;
    if (!validateDateFields(section)) return;
    for (const input of section.querySelectorAll('[data-quote-field]')) {
      if (!input.reportValidity()) return;
    }
    if (quote.clientEmail) {
      const email = document.createElement('input');
      email.type = 'email';
      email.value = quote.clientEmail;
      if (!email.checkValidity()) return showToast('The client email address is invalid. Correct it before continuing.', true);
    }
  } else if (sectionName === 'materials') {
    const missing = state.settings.packages.find((entry) => {
      const select = section.querySelector(`[data-package-finish="${CSS.escape(entry.id)}"]`);
      return !select || !packageFinishOptions(entry).some((option) => option.id === select.value);
    });
    if (missing) return showToast(`Choose a configured Materials & finish combination for ${missing.name}.`, true);
  } else {
    return showToast('This quotation section is unavailable.', true);
  }
  setQuoteSectionOpen(sectionName, false);
}

function isSalesCapture() {
  return Boolean(window.quoteStudioWebEnabled) && currentRole() === 'sales';
}

function salesFollowUpAvailable() {
  return true;
}

function leadBuildingImage(value) {
  return typeof value === 'string' && value.length <= 174800
    && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value) ? value : '';
}

function salesLeadStages() {
  return leadStages().filter(([id]) => id !== 'converted');
}

function salesLeadStatusSelect(selected = 'new', leadId = '') {
  return `<select class="form-control" ${leadId ? `data-sales-lead-status data-lead-id="${escapeHtml(leadId)}" aria-label="Status"` : 'name="status" required'}>
    ${salesLeadStages().map(([id, label]) => `<option value="${escapeHtml(id)}" ${id === selected ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('')}
  </select>`;
}

function renderSalesLeads() {
  const canEdit = hasPermission('leads.edit');
  const followUpAvailable = salesFollowUpAvailable();
  const history = salesLeadPage >= 0 || !canEdit;
  const leads = history ? [...state.leads].sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt))) : [];
  const index = Math.min(Math.max(0, salesLeadPage), Math.max(0, leads.length - 1));
  const lead = leads[index];
  const image = leadBuildingImage(lead?.buildingImage);
  const map = googleMapsUrl(lead?.googleLocation);
  return `<section class="section-card sales-capture">
    <header><h1>${history ? 'My leads' : 'Add a lead'}</h1>
      ${canEdit ? `<button class="button button-secondary button-small" type="button" data-action="sales-lead-page" data-index="${history ? -1 : 0}">${history ? 'Add a lead' : 'My leads'}</button>` : ''}</header>
    ${followUpAvailable ? '' : '<p class="report-notice" role="status">Follow-up dates require the latest workspace update. Ask an Admin to apply it.</p>'}
    ${history ? (lead ? `
      <div class="sales-lead-record">
        <h2>${escapeHtml(lead.name)}</h2><p>${escapeHtml(lead.phone)}</p>
        ${lead.status === 'converted' || !canEdit
          ? `<p>Status: ${escapeHtml(leadStages().find(([id]) => id === lead.status)?.[1] || lead.status)}</p>`
          : `<label class="field-group"><span class="field-label">Status</span>${salesLeadStatusSelect(lead.status, lead.id)}</label>`}
        ${lead.status === 'converted' || !canEdit || !followUpAvailable
          ? `<p>Follow-up date: ${escapeHtml(formatDate(lead.followUpDate))}</p>`
          : `<form data-sales-followup-form data-lead-id="${escapeHtml(lead.id)}">
              <label class="field-group"><span class="field-label">Follow-up date (DD/MM/YYYY)</span><input class="form-control" type="text" inputmode="numeric" data-date-input name="followUpDate" placeholder="DD/MM/YYYY" value="${escapeHtml(dateInputValue(lead.followUpDate))}"></label>
              <button class="button button-secondary button-small" type="submit">Save follow-up</button>
            </form>`}
        ${map ? `<a href="${escapeHtml(map)}" target="_blank" rel="noopener noreferrer">View location</a>` : ''}
        ${lead.notes ? `<p class="sales-lead-notes">${escapeHtml(lead.notes)}</p>` : ''}
        ${image ? `<img class="sales-lead-photo" src="${image}" alt="Building photo">` : ''}
      </div>
      <nav aria-label="My leads pages"><button class="button button-small" type="button" data-action="sales-lead-page" data-index="${index - 1}" ${index === 0 ? 'disabled' : ''}>Previous</button>
        <span>${index + 1} of ${leads.length}</span>
        <button class="button button-small" type="button" data-action="sales-lead-page" data-index="${index + 1}" ${index + 1 >= leads.length ? 'disabled' : ''}>Next</button></nav>
    ` : '<p>No leads submitted yet.</p>') : `
      <form id="leadForm">
        <label class="field-group"><span class="field-label">Name *</span><input class="form-control" name="name" maxlength="120" autocomplete="name" required></label>
        <label class="field-group"><span class="field-label">Phone number *</span><input class="form-control" type="tel" name="phone" data-phone-input inputmode="numeric" pattern="[0-9]{10}" title="Enter exactly 10 digits" required autocomplete="tel"></label>
        <div class="field-group"><span class="field-label">Current location *</span>
          <input type="hidden" name="googleLocation"><button class="button button-secondary button-small" type="button" data-action="use-lead-location">Use current location</button>
          <a data-lead-location-map hidden target="_blank" rel="noopener noreferrer">View location</a>
          <p class="field-help" data-lead-location-status role="status" aria-live="polite"></p>
        </div>
        <label class="field-group"><span class="field-label">Building photo *</span>
          <input class="form-control" type="file" name="buildingPhoto" accept="image/jpeg,image/png,image/webp" capture="environment" required>
        </label>
        <label class="field-group"><span class="field-label">Status *</span>${salesLeadStatusSelect()}</label>
        ${followUpAvailable ? '<label class="field-group"><span class="field-label">Follow-up date (DD/MM/YYYY) <small>(optional)</small></span><input class="form-control" type="text" inputmode="numeric" data-date-input name="followUpDate" placeholder="DD/MM/YYYY"></label>' : ''}
        <label class="field-group"><span class="field-label">Notes <small>(optional)</small></span>
          <textarea class="form-control" name="notes" rows="2" maxlength="3000"></textarea>
        </label>
        <button class="button button-primary" type="submit">Save lead</button>
        <p class="lead-duplicate-warning" id="leadDuplicateWarning" role="status" hidden></p>
      </form>`}
  </section>`;
}

function renderLeads() {
  if (isSalesCapture()) return renderSalesLeads();
  const stagesList = leadStages();
  const editingLead = state.leads.find((lead) => lead.id === editingLeadId);
  const matches = filterLeads();
  const overviewLeads = filterLeads({ignoreStage:true});
  const stageOptions = stagesList.map(([value, label]) =>
    `<option value="${escapeHtml(value)}" ${editingLead?.status === value ? 'selected' : ''}>${escapeHtml(label)}</option>`
  ).join('');
  const filterOptions = `<option value="">All stages</option>${stagesList.map(([value, label]) =>
    `<option value="${escapeHtml(value)}" ${leadStatusFilter === value ? 'selected' : ''}>${escapeHtml(label)}</option>`
  ).join('')}`;

  return `
    <div class="page-heading">
      <div><p class="eyebrow">From first hello to happy customer</p><h1>Lead management</h1><p>Keep prospect follow-ups and sales progress organized, separately from quotations.</p></div>
      <button class="button button-primary" type="button" data-action="new-lead"><span class="plus-sign" aria-hidden="true">+</span> Add a lead</button>
    </div>
    ${editingLeadId ? `
      <section class="section-card lead-editor">
        <div class="section-card-heading"><div><h2>${editingLead ? 'Edit lead' : 'New lead'}</h2><p>Lead records are stored independently and are not linked to quotations.</p></div></div>
        <form id="leadForm" class="section-card-body">
          <div class="form-grid lead-form-grid">
            ${personNameField('Name', editingLead?.name, 'name="name" maxlength="120" autocomplete="name"')}
            <label class="field-group"><span class="field-label">Phone number *</span><input class="form-control" type="tel" name="phone" data-phone-input inputmode="numeric" pattern="[0-9]{10}" title="Enter exactly 10 digits" required value="${escapeHtml(editingLead?.phone || '')}" autocomplete="tel"></label>
            <div class="field-group"><span class="field-label">Google location</span><div class="lead-location-actions">
              <button class="button button-secondary" type="button" data-action="use-lead-location">Use current location</button>
              <a data-lead-location-map href="${escapeHtml(googleMapsUrl(editingLead?.googleLocation))}" target="_blank" rel="noopener noreferrer" ${googleMapsUrl(editingLead?.googleLocation) ? '' : 'hidden'}>View on Google Maps</a>
            </div><p class="field-help" data-lead-location-status role="status" aria-live="polite">${googleMapsUrl(editingLead?.googleLocation) ? 'Location added. Tap to update it to your current location.' : 'Attach your current location with permission from your device.'}</p></div>
            <label class="field-group"><span class="field-label">Date (DD/MM/YYYY) *</span><input class="form-control" type="text" inputmode="numeric" data-date-input name="leadDate" required placeholder="DD/MM/YYYY" value="${escapeHtml(dateInputValue(editingLead ? leadRecordDate(editingLead) : localDateString()))}"></label>
          </div>
          <details class="mobile-form-details" open><summary>More lead details</summary><div class="form-grid lead-form-grid">
            <label class="field-group"><span class="field-label">Project / requirement</span><input class="form-control" name="project" maxlength="180" value="${escapeHtml(editingLead?.project || '')}" placeholder="e.g. 3-bedroom apartment"></label>
            <label class="field-group"><span class="field-label">Pipeline stage</span><select class="form-control" name="status">${stageOptions}</select></label>
            <label class="field-group"><span class="field-label">Follow-up date (DD/MM/YYYY)</span><input class="form-control" type="text" inputmode="numeric" data-date-input placeholder="DD/MM/YYYY" name="followUpDate" value="${escapeHtml(dateInputValue(editingLead?.followUpDate || ''))}"></label>
            <label class="field-group"><span class="field-label">Email</span><input class="form-control" type="email" name="email" maxlength="180" value="${escapeHtml(editingLead?.email || '')}" autocomplete="email"></label>
            <label class="field-group"><span class="field-label">Google Maps link (optional)</span><input class="form-control" type="url" name="googleLocation" maxlength="1000" value="${escapeHtml(editingLead?.googleLocation || '')}" placeholder="https://maps.app.goo.gl/..."><span class="field-help">Filled by Use current location. You can also enter a Google Maps link for a different site.</span></label>
            <label class="field-group form-span-2"><span class="field-label">Notes</span><textarea class="form-control" name="notes" rows="3" maxlength="3000" placeholder="Conversation notes, preferences, next steps">${escapeHtml(editingLead?.notes || '')}</textarea></label>
          </div></details>
          ${leadBuildingImage(editingLead?.buildingImage) ? `<img class="sales-lead-photo" src="${editingLead.buildingImage}" alt="Building photo">` : ''}
          <div class="lead-form-actions">
            ${editingLead && editingLead.status !== 'converted' && editingLead.status !== 'lost' ? `<button class="button button-secondary" type="button" data-action="convert-lead" data-lead-id="${escapeHtml(editingLead.id)}">Convert to customer</button>` : ''}
            <span class="lead-action-spacer"></span>
            <button class="button" type="button" data-action="cancel-lead-edit">Cancel</button>
            <button class="button button-primary" type="submit">Save lead</button>
          </div>
          <p class="lead-duplicate-warning" id="leadDuplicateWarning" role="status" aria-live="polite" hidden></p>
        </form>
      </section>
    ` : ''}
    <div class="toolbar lead-toolbar">
      <label class="search-field"><span class="field-label" hidden>Search leads</span><input class="form-control" id="leadSearch" type="search" placeholder="Search leads, contact or project…" value="${escapeHtml(leadSearch)}" aria-label="Search leads" autocomplete="off"></label>
      <label class="lead-filter"><span class="field-label" hidden>Filter leads by stage</span><select class="form-control" id="leadStageFilter" aria-label="Filter leads by stage">${filterOptions}</select></label>
      <span class="field-help" id="leadResultCount">${matches.length} ${matches.length === 1 ? 'lead' : 'leads'}</span>
      <details class="mobile-form-details mobile-export-details" open><summary>Export contacts</summary><div class="mobile-export-actions">
      <button class="button button-secondary button-small" type="button" data-action="export-leads-xls">Export filtered leads (.xls)</button>
      <button class="button button-secondary button-small" type="button" data-action="export-all-leads-xls">Export all contacts (.xls)</button>
      </div></details>
    </div>
    <details class="mobile-form-details lead-filter-details" open><summary>More filters</summary>
      <form id="leadFiltersForm" class="lead-advanced-filters">
        <label class="field-group"><span class="field-label">Generated by</span><select class="form-control" name="generatedBy" id="leadGeneratedByFilter">${leadGeneratedByOptions()}</select></label>
        <label class="field-group"><span class="field-label">Date from (DD/MM/YYYY)</span><input class="form-control" type="text" inputmode="numeric" data-date-input name="dateFrom" id="leadDateFrom" placeholder="DD/MM/YYYY" value="${dateInputValue(leadDateFrom)}"></label>
        <label class="field-group"><span class="field-label">Date to (DD/MM/YYYY)</span><input class="form-control" type="text" inputmode="numeric" data-date-input name="dateTo" id="leadDateTo" placeholder="DD/MM/YYYY" value="${dateInputValue(leadDateTo)}"></label>
        <div class="lead-filter-actions"><button class="button button-secondary" type="submit">Apply filters</button><button class="button" type="button" data-action="clear-lead-filters">Clear all</button></div>
      </form>
    </details>
    <div class="lead-insights">
      <details class="mobile-overview" open><summary id="leadOverviewSummary">Lead overview · ${overviewLeads.length} ${overviewLeads.length === 1 ? 'lead' : 'leads'}</summary>${renderLeadPipeline(overviewLeads)}</details>
      <details class="mobile-overview" open><summary>Sales user performance</summary>${renderSalesPerformance(overviewLeads)}</details>
    </div>
    <section class="panel">${renderLeadList(matches)}</section>
  `;
}

function leadRecordDate(lead) {
  if (lead.leadDate) return validAccountingDate(lead.leadDate) ? lead.leadDate : '';
  const created = new Date(lead.createdAt || lead.updatedAt || '');
  return Number.isFinite(created.getTime()) ? localDateString(created) : '';
}

function leadGeneratedByOptions() {
  const names = new Set(state.leads.map((lead) => lead.salesperson || ''));
  if (leadGeneratedByFilter === 'unassigned') names.add('');
  else if (leadGeneratedByFilter.startsWith('user:')) names.add(leadGeneratedByFilter.slice(5));
  return '<option value="">All users</option>' + [...names].sort((first, second) => first.localeCompare(second)).map((name) => {
    const key = name ? `user:${name}` : 'unassigned';
    return `<option value="${escapeHtml(key)}" ${key === leadGeneratedByFilter ? 'selected' : ''}>${escapeHtml(name || 'Not recorded')}</option>`;
  }).join('');
}

function filterLeads({ignoreStage = false} = {}) {
  return state.leads
    .filter((lead) => ignoreStage || !leadStatusFilter || lead.status === leadStatusFilter)
    .filter((lead) => !leadGeneratedByFilter || (lead.salesperson ? `user:${lead.salesperson}` : 'unassigned') === leadGeneratedByFilter)
    .filter((lead) => !leadDateFrom || leadRecordDate(lead) >= leadDateFrom)
    .filter((lead) => !leadDateTo || (leadRecordDate(lead) && leadRecordDate(lead) <= leadDateTo))
    .filter((lead) => `${lead.name} ${lead.phone} ${lead.email} ${lead.project} ${lead.googleLocation} ${lead.salesperson} ${lead.notes}`.toLowerCase().includes(leadSearch.toLowerCase()))
    .sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
}

function applyLeadFilters(form) {
  if (!hasPermission('view.leads')) return showToast('Your assigned role cannot filter leads.', true);
  if (!validateDateFields(form) || !form.reportValidity()) return;
  const values = new FormData(form);
  const from = parseDisplayDate(values.get('dateFrom'));
  const to = parseDisplayDate(values.get('dateTo'));
  const generatedBy = String(values.get('generatedBy') || '');
  if (from === null || to === null || (from && to && from > to)) {
    return showToast('Enter a valid date range with the start date on or before the end date.', true);
  }
  if (generatedBy && !state.leads.some((lead) => (lead.salesperson ? `user:${lead.salesperson}` : 'unassigned') === generatedBy)) {
    return showToast('Select a valid Generated by filter.', true);
  }
  leadGeneratedByFilter = generatedBy;
  leadDateFrom = from;
  leadDateTo = to;
  refreshLeadList({refreshInsights:true});
}

function exportLeadsToExcel(includeAll = false) {
  const leads = includeAll ? [...state.leads] : filterLeads();
  if (!leads.length) {
    showToast('There are no leads to export.', true);
    return;
  }

  const columns = [
    ['Lead name', (lead) => lead.name],
    ['Phone', (lead) => lead.phone],
    ['Email', (lead) => lead.email],
    ['Project / requirement', (lead) => lead.project],
    ['Google Maps location', (lead) => lead.googleLocation],
    ['Date', (lead) => formatDate(leadRecordDate(lead))],
    ['Generated by', (lead) => lead.salesperson],
    ['Pipeline stage', (lead) => leadStages().find(([value]) => value === lead.status)?.[1] || 'New'],
    ['Follow-up date', (lead) => lead.followUpDate ? formatDate(lead.followUpDate) : ''],
    ['Notes', (lead) => lead.notes],
    ['Created', (lead) => formatActivityDate(lead.createdAt)],
    ['Last updated', (lead) => formatActivityDate(lead.updatedAt)]
  ];
  const cell = (value) => {
    const text = String(value ?? '');
    return `<td>${escapeHtml(/^\s*[=+\-@]/.test(text) ? `'${text}` : text)}</td>`;
  };
  const table = `<table><thead><tr>${columns.map(([label]) => `<th>${escapeHtml(label)}</th>`).join('')}</tr></thead><tbody>${leads.map((lead) =>
    `<tr>${columns.map(([, getValue]) => cell(getValue(lead))).join('')}</tr>`
  ).join('')}</tbody></table>`;
  const workbook = `\ufeff<html><head><meta charset="UTF-8"></head><body>${table}</body></html>`;
  const file = new Blob([workbook], { type: 'application/vnd.ms-excel;charset=utf-8' });
  const downloadUrl = URL.createObjectURL(file);
  const downloadLink = document.createElement('a');
  downloadLink.href = downloadUrl;
  downloadLink.download = `Leads-${currentMonthYear()}.xls`;
  document.body.append(downloadLink);
  downloadLink.click();
  downloadLink.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
  showToast(`${leads.length} lead${leads.length === 1 ? '' : 's'} exported to Excel.`);
}

function renderLeadPipeline(leads = filterLeads({ignoreStage:true})) {
  const total = leads.length;
  const colors = ['#d88d31', '#729171', '#6684a2', '#b87969', '#8d78a3', '#bd6e65'];
  const rows = leadStages().map(([value, label], index) => {
    const count = leads.filter((lead) => lead.status === value).length;
    const percent = total ? count / total * 100 : 0;
    return `<button class="lead-pipeline-row ${leadStatusFilter === value ? 'is-selected' : ''}"
      type="button" data-lead-filter="${escapeHtml(value)}" aria-pressed="${leadStatusFilter === value}"
      aria-label="${escapeHtml(`${label}: ${count} of ${total} leads (${Math.round(percent)}%). Filter leads.`)}"
      style="--lead-stage-color:${colors[index % colors.length]}">
      <span class="lead-pipeline-label">${escapeHtml(label)}</span>
      <span class="lead-pipeline-track" aria-hidden="true"><span style="width:${percent}%"></span></span>
      <strong class="lead-pipeline-count">${count}</strong><span class="lead-pipeline-percent">${Math.round(percent)}%</span>
    </button>`;
  }).join('');
  return `<section class="lead-pipeline-chart" id="leadPipelineChart" aria-label="Lead pipeline">
    <div class="lead-pipeline-heading"><div><p class="eyebrow">Pipeline snapshot</p><h2>${total} ${total === 1 ? 'lead' : 'leads'}</h2>
      <p>${total ? 'Select a stage to filter the lead list.' : state.leads.length ? 'No leads match these filters.' : 'Add your first lead to start building your pipeline.'}</p></div>
      <span class="field-help">Counts &amp; share of selected leads</span></div>
    <div class="lead-pipeline-rows">${rows}</div>
  </section>`;
}

function renderSalesPerformance(leads = filterLeads({ignoreStage:true})) {
  const users = new Map();
  for (const lead of leads) {
    const name = lead.salesperson || '';
    const user = users.get(name) || {name, generated:0, converted:0};
    user.generated += 1;
    if (lead.status === 'converted') user.converted += 1;
    users.set(name, user);
  }
  const ranked = [...users.values()].sort((first, second) => second.generated - first.generated || first.name.localeCompare(second.name));
  const maximum = ranked.reduce((largest, user) => Math.max(largest, user.generated), 1);
  const rows = ranked.map((user) => {
    const rate = Math.round(user.converted / user.generated * 100);
    return `<div class="sales-performance-row" role="listitem">
      <strong class="sales-performance-name">${escapeHtml(user.name || 'Not recorded')}</strong>
      <span class="sales-performance-track" aria-hidden="true"><span class="sales-generated-bar" style="width:${user.generated / maximum * 100}%"></span><span class="sales-converted-bar" style="width:${user.converted / maximum * 100}%"></span></span>
      <span class="sales-performance-metric"><strong>${user.generated}</strong><small>Generated</small></span>
      <span class="sales-performance-metric"><strong>${user.converted}</strong><small>Converted</small></span>
      <span class="sales-performance-metric"><strong>${rate}%</strong><small>Conversion</small></span>
    </div>`;
  }).join('');
  return `<section class="lead-pipeline-chart sales-performance-chart" id="leadPerformanceChart" aria-label="Sales user performance">
    <div class="lead-pipeline-heading sales-performance-heading"><div><p class="eyebrow">Sales activity</p><h2>Sales user performance</h2><p>Generated leads and their current conversions. Date, user and search filters apply; stage filter affects the list only.</p></div></div>
    <div class="sales-performance-legend"><span>Generated</span><span>Converted</span></div>
    ${rows ? `<div class="sales-performance-rows" role="list">${rows}</div>` : '<p class="search-empty">No leads available for these filters.</p>'}
  </section>`;
}

function findDuplicateLead(name, phone, excludingId = '') {
  const normalizedName = splitPersonName(name).name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  const normalizedPhone = phone.replace(/\D/g, '');
  return state.leads.find((lead) => {
    if (lead.id === excludingId) return false;
    const sameName = normalizedName && splitPersonName(lead.name).name.trim().replace(/\s+/g, ' ').toLocaleLowerCase() === normalizedName;
    const savedPhone = String(lead.phone || '').replace(/\D/g, '');
    const samePhone = normalizedPhone && savedPhone && savedPhone === normalizedPhone;
    return sameName || samePhone;
  });
}

function updateLeadDuplicateWarning() {
  const form = document.getElementById('leadForm');
  const warning = document.getElementById('leadDuplicateWarning');
  if (!(form instanceof HTMLFormElement) || !warning) return;
  const values = new FormData(form);
  const duplicate = findDuplicateLead(
    String(values.get('name') || ''),
    String(values.get('phone') || ''),
    editingLeadId === 'new' ? '' : editingLeadId
  );
  warning.textContent = duplicate
    ? `Duplicate lead: ${duplicate.name}${duplicate.phone ? ` (${duplicate.phone})` : ''} already exists. Name or phone must be unique.`
    : '';
  warning.hidden = !duplicate;
}

function renderLeadList(matches = filterLeads()) {
  return `<div class="quote-table-wrap" id="leadListTable">
      ${matches.length ? `<table class="list-table lead-table"><thead><tr><th>Lead / Project</th><th>Contact</th><th>Date</th><th>Google Maps</th><th>Generated by</th><th>Stage</th><th>Follow-up</th><th></th></tr></thead><tbody>${matches.map((lead) => `
        <tr>
          <td>${escapeHtml(lead.name)}${lead.project ? `<span class="field-help">${escapeHtml(lead.project)}</span>` : ''}</td>
          <td>${[lead.phone, lead.email].filter(Boolean).map((value) => `<span class="lead-contact-line">${escapeHtml(value)}</span>`).join('') || '—'}</td>
          <td>${formatDate(leadRecordDate(lead))}</td>
          <td>${googleMapsUrl(lead.googleLocation) ? `<a href="${escapeHtml(googleMapsUrl(lead.googleLocation))}" target="_blank" rel="noopener noreferrer">Open map</a>` : '—'}</td>
          <td>${escapeHtml(lead.salesperson || '—')}</td>
          <td><span class="status-pill lead-status-${escapeHtml(lead.status)}">${escapeHtml(leadStages().find(([value]) => value === lead.status)?.[1] || 'New')}</span></td>
          <td>${formatDate(lead.followUpDate)}</td>
          <td><div class="table-actions">
            <button class="table-action" type="button" data-action="edit-lead" data-lead-id="${escapeHtml(lead.id)}">Edit</button>
            ${whatsAppButton('lead_followup', `data-lead-id="${escapeHtml(lead.id)}"`, 'WhatsApp', 'table-action')}
            ${lead.status !== 'converted' && lead.status !== 'lost' ? `<button class="table-action" type="button" data-action="convert-lead" data-lead-id="${escapeHtml(lead.id)}">Convert</button>` : ''}
            <button class="table-action table-action-danger" type="button" data-action="delete-lead" data-lead-id="${escapeHtml(lead.id)}" aria-label="Delete lead ${escapeHtml(lead.name)}">Remove</button>
          </div></td>
        </tr>
      `).join('')}</tbody></table>` : `<div class="search-empty">${state.leads.length ? 'No leads match your filters.' : 'No leads yet. Add a lead to start tracking follow-ups and sales progress.'}</div>`}
    </div>`;
}

function renderProjectTaskRow(task, index) {
  return `<div class="project-task-row ${task.done ? 'is-done' : ''}" data-project-task-row data-task-id="${escapeHtml(task.id)}">
    <label class="project-task-title"><input class="form-control" data-project-task-title aria-label="Task" value="${escapeHtml(task.title)}" maxlength="160" placeholder="Task"></label>
    <label class="field-group project-task-date"><span class="field-label">Due date (DD/MM/YYYY)</span><input class="form-control" type="text" inputmode="numeric" data-date-input placeholder="DD/MM/YYYY" data-project-task-date value="${escapeHtml(dateInputValue(task.dueDate))}"></label>
    <label class="project-task-check"><input type="checkbox" data-project-task-done ${task.done ? 'checked' : ''}><span>Done</span></label>
    <label class="field-group project-task-remarks"><span class="field-label">Remarks</span><input class="form-control" data-project-task-remarks value="${escapeHtml(task.remarks || '')}" maxlength="500" placeholder="Notes or blockers"></label>
    <button class="icon-button icon-button-danger" type="button" data-action="remove-project-task" aria-label="Remove task ${index + 1}" title="Remove task">×</button>
  </div>`;
}

function renderProjectPaymentRows(payments) {
  if (!payments.length) return '<p class="field-help">No payments recorded yet.</p>';
  const total = payments.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  return `<div class="report-table-wrap"><table class="project-invoice-table mobile-record-table record-table"><thead><tr><th>Date</th><th>Mode</th><th class="record-money">Amount</th><th></th></tr></thead><tbody>${payments.map((payment) => `
    <tr><td data-mobile-label="Date">${payment.date ? formatDate(payment.date) : 'Not recorded'}</td>
      <td data-mobile-label="Mode">${escapeHtml(payment.mode)}</td>
      <td data-mobile-label="Amount" class="record-money record-in"><strong>${money(payment.amount)}</strong></td>
      <td><div class="table-actions"><button class="table-action table-action-danger" type="button" data-action="remove-project-payment" data-payment-id="${escapeHtml(payment.id)}" aria-label="Remove payment ${money(payment.amount)}">Remove</button></div></td></tr>
  `).join('')}</tbody>
    <tfoot><tr class="record-total-row"><td colspan="2"><strong>Total (${payments.length} payment${payments.length === 1 ? '' : 's'})</strong></td><td data-mobile-label="Amount" class="record-money record-in"><strong>${money(total)}</strong></td><td></td></tr></tfoot></table></div>`;
}

function refreshProjectPaymentSummary() {
  const form = document.getElementById('projectForm');
  if (!(form instanceof HTMLFormElement)) return;
  const budget = Number(new FormData(form).get('budget')) || 0;
  const totals = projectPaymentTotals({ budget, payments: projectDraftPayments });
  const received = document.getElementById('projectPaymentReceived');
  const due = document.getElementById('projectPaymentDue');
  if (received) received.textContent = money(totals.received);
  if (due) due.textContent = money(totals.due);
  const summary = document.getElementById('projectProgressSummary');
  if (summary) summary.innerHTML = renderProjectProgressSummary({ progress: { history: projectDraftProgress } }, projectDraftFinance());
}

function renderPaymentHistory(payments, received, currency) {
  const history = [...payments].sort((first, second) =>
    String(first.date || '').localeCompare(String(second.date || '')));
  const rows = history.length
    ? history.map((payment) => `<tr><td>${payment.date ? formatDate(payment.date) : 'Not recorded'}</td><td>${escapeHtml(payment.mode || 'Not recorded')}</td><td class="project-invoice-amount">${money(payment.amount, currency)}</td><td class="invoice-payment-note">${payment.note ? escapeHtml(payment.note) : '—'}</td></tr>`).join('')
    : '<tr><td colspan="4" class="project-invoice-empty">No payments recorded.</td></tr>';
  return `<table class="project-invoice-table">
    <thead><tr><th>Date</th><th>Mode</th><th>Amount</th><th>Note</th></tr></thead>
    <tbody>${rows}</tbody>
    ${history.length ? `<tfoot><tr><td colspan="2">Total received</td><td class="project-invoice-amount">${money(received, currency)}</td><td></td></tr></tfoot>` : ''}
  </table>`;
}

function renderInvoicePaymentStatement(invoice) {
  const totals = invoicePaymentTotals(invoice);
  const snapshot = invoice.snapshot;
  const company = snapshot.companyDetails;
  const currency = company.currency;
  return `<article class="project-invoice-paper" aria-label="Invoice payment statement">
    ${renderDocumentWatermark('invoiceStatement')}
    <header class="project-invoice-header">
      <img src="assets/la-casa-logo.png" alt="La Casa Interiors">
      <div class="project-invoice-company"><strong>${escapeHtml(company.companyName)}</strong><span>${escapeHtml([company.companyPhone, company.companyEmail].filter(Boolean).join(' · '))}</span><span>${escapeHtml(company.companyAddress || '')}</span></div>
      <div class="project-invoice-title"><strong>INVOICE PAYMENT STATEMENT</strong><span>Generated ${formatDate(localDateString())}</span></div>
    </header>
    <section class="project-invoice-client">
      <div><span>INVOICE</span><strong>${escapeHtml(invoice.number)}</strong></div>
      <div><span>INVOICE DATE</span><strong>${formatDate(invoice.issueDate)}</strong></div>
      <div><span>CLIENT</span><strong>${escapeHtml(snapshot.clientName || 'Customer')}</strong></div>
      ${snapshot.clientPhone ? `<div><span>PHONE</span><strong>${escapeHtml(snapshot.clientPhone)}</strong></div>` : ''}
      ${snapshot.projectName ? `<div><span>PROJECT</span><strong>${escapeHtml(snapshot.projectName)}</strong></div>` : ''}
    </section>
    <section class="project-invoice-totals" aria-label="Invoice payment totals">
      <div><span>Invoice total</span><strong>${money(totals.invoiceTotal, currency)}</strong></div>
      <div><span>Total received</span><strong>${money(totals.received, currency)}</strong></div>
      <div class="project-invoice-due"><span>Balance due</span><strong>${money(totals.due, currency)}</strong></div>
      ${totals.credit ? `<div><span>Credit / excess received</span><strong>${money(totals.credit, currency)}</strong></div>` : ''}
    </section>
    <h2>Payment history</h2>
    ${renderPaymentHistory(invoice.payments, totals.received, currency)}
    <div class="document-bottom">
      ${renderAuthorizedSignature('', snapshot.signatureImage)}
      <footer class="project-invoice-footer">This statement records payments against the invoice and its outstanding balance. It is not a tax invoice.</footer>
    </div>
  </article>`;
}

function renderProjectInvoice(project) {
  const finance = projectFinancials(project);
  if (!finance) throw new Error('The linked invoice is unavailable or your role cannot view its payments.');
  const mapUrl = googleMapsUrl(project.googleLocation);
  const position = projectPosition(project, finance);
  const progress = projectProgressState(project);
  const format = (value) => money(value, finance.currency);
  const progressRows = (project.progress?.history || []).map((entry) =>
    `<tr><td>${formatDate(entry.date)}</td><td>${escapeHtml(entry.milestoneLabel)}</td><td class="project-invoice-amount">${entry.workPercent}%</td><td>${escapeHtml(entry.note || '—')}</td></tr>`).join('');

  return `<article class="project-invoice-paper" aria-label="Project payment statement">
    ${renderDocumentWatermark('projectStatement')}
    <header class="project-invoice-header">
      <img src="assets/la-casa-logo.png" alt="La Casa Interiors">
      <div class="project-invoice-company"><strong>${escapeHtml(state.settings.companyName)}</strong><span>${escapeHtml([state.settings.companyPhone, state.settings.companyEmail].filter(Boolean).join(' · '))}</span><span>${escapeHtml(state.settings.companyAddress || '')}</span></div>
      <div class="project-invoice-title"><strong>PROJECT PAYMENT STATEMENT</strong><span>Transactions to ${formatDate(localDateString())}</span></div>
    </header>
    <section class="project-invoice-client">
      <div><span>PROJECT</span><strong>${escapeHtml(project.name)}</strong></div>
      <div><span>CLIENT</span><strong>${escapeHtml(project.clientName)}</strong></div>
      ${project.phone ? `<div><span>PHONE</span><strong>${escapeHtml(project.phone)}</strong></div>` : ''}
      ${project.address ? `<div><span>ADDRESS</span><strong>${escapeHtml(project.address)}</strong></div>` : ''}
      ${mapUrl ? `<div><span>SITE</span><strong>${escapeHtml(project.googleLocation)}</strong></div>` : ''}
      ${finance.invoice ? `<div><span>LINKED INVOICE</span><strong>${escapeHtml(finance.invoice.number)}</strong></div>` : ''}
      <div><span>MILESTONE</span><strong>${escapeHtml(progress.label)}</strong></div>
    </section>
    <section class="project-invoice-totals" aria-label="Project payment totals">
      <div><span>${finance.invoice ? 'Invoice total' : 'Total project value'}</span><strong>${format(finance.budget)}</strong></div>
      <div><span>Total received</span><strong>${format(finance.received)}</strong></div>
      <div class="project-invoice-due"><span>Payment due</span><strong>${format(finance.due)}</strong></div>
      <div><span>Work completed</span><strong>${position.workPercent}%</strong></div>
      <div><span>Value of work done</span><strong>${format(position.workValue)}</strong></div>
      <div><span>Advance held for remaining work</span><strong>${format(position.advance)}</strong></div>
      ${finance.credit ? `<div><span>Credit / excess received</span><strong>${format(finance.credit)}</strong></div>` : ''}
    </section>
    <h2>Payments received to date</h2>
    ${renderPaymentHistory(finance.payments, finance.received, finance.currency)}
    <h2>Milestone and work progress</h2>
    <table class="project-invoice-table">
      <thead><tr><th>Date</th><th>Milestone</th><th>Work completed</th><th>Note</th></tr></thead>
      <tbody>${progressRows || '<tr><td colspan="4" class="project-invoice-empty">No progress recorded yet.</td></tr>'}</tbody>
    </table>
    <div class="document-bottom">
      ${renderAuthorizedSignature()}
      <footer class="project-invoice-footer">${finance.invoice ? 'Payments and balance are from the linked invoice.' : 'This statement records project payments and the outstanding balance.'} It is not a tax invoice.</footer>
    </div>
  </article>`;
}

function renderProjectMilestoneRow(entry = {}) {
  return `<div class="project-milestone-setting" data-milestone-setting="${escapeHtml(entry.id || '')}">
    <label class="field-group"><span class="field-label">Milestone name</span><input class="form-control" name="name" maxlength="160" required value="${escapeHtml(entry.name || '')}"></label>
    <label class="field-group"><span class="field-label">Usual work completed (%)</span><input class="form-control" name="workPercent" type="number" min="0" max="100" step="0.01" required value="${escapeHtml(entry.workPercent ?? '')}"></label>
    <button class="button button-secondary" type="button" data-action="remove-project-milestone">Remove</button>
  </div>`;
}

function renderProjectMilestoneSettings() {
  return `<section class="section-card"><div class="section-card-heading"><div><h2>Project milestones</h2><p>Milestones are numbered P0, P1, P2 and so on in the order shown. The usual work % is filled in when a project moves to that milestone; the project manager can change it for each project.</p></div></div>
    <form id="projectMilestoneSettingsForm" class="section-card-body">
      <div id="projectMilestoneList" class="project-milestone-list">${normalizeProjectMilestones(state.settings.projectMilestones).map((entry) => renderProjectMilestoneRow(entry)).join('')}</div>
      <p class="field-help">Keep between 2 and 12 milestones. The work % cannot go down from one milestone to the next. A milestone that a project is currently at cannot be removed.</p>
      <div class="accounting-form-actions"><button class="button button-secondary" type="button" data-action="add-project-milestone">+ Add milestone</button>
        <button class="button button-primary" type="submit">Save project milestones</button></div>
    </form></section>`;
}

function renderInvoiceTeamRoleOptions(roles, selected = '') {
  return `<option value="">No default role</option>${roles.map((role) =>
    `<option value="${escapeHtml(role.id)}" ${role.id === selected ? 'selected' : ''}>${escapeHtml(role.name || '(Enter role name)')}</option>`).join('')}`;
}

function renderInvoiceTeamEmployee(entry = { id: '', name: '', phone: '' }, roles = state.settings.invoiceTeam.roles) {
  return `<div class="invoice-team-row" data-team-employee="${escapeHtml(entry.id)}">
    <label class="field-group"><span class="field-label">Employee name</span><input class="form-control" name="name" maxlength="120" required value="${escapeHtml(entry.name)}"></label>
    <label class="field-group"><span class="field-label">Phone number</span><input class="form-control" name="phone" type="tel" inputmode="numeric" pattern="[0-9]{10}" maxlength="10" title="Enter exactly 10 digits" required value="${escapeHtml(entry.phone)}"></label>
    <label class="field-group"><span class="field-label">Default role</span><select class="form-control" name="roleId">${renderInvoiceTeamRoleOptions(roles, entry.roleId)}</select></label>
    <div class="field-group invoice-team-photo-field"><span class="field-label">Employee photo</span>
      <div data-team-photo-preview>${entry.photo ? `<img class="invoice-team-photo-preview" src="${escapeHtml(entry.photo)}" alt="Employee photo">` : '<span class="field-help">No photo uploaded.</span>'}</div>
      <input type="hidden" name="photo" value="${escapeHtml(entry.photo || '')}">
      <input class="form-control" type="file" data-team-photo-input accept="image/png,image/jpeg,image/webp" aria-label="Upload employee photo">
      <button class="button button-secondary button-small" type="button" data-action="remove-team-photo">Remove photo</button>
    </div>
    <button class="button button-secondary" type="button" data-action="remove-team-row">Remove</button>
  </div>`;
}

function renderInvoiceTeamRole(entry = { id: '', name: '' }) {
  return `<div class="invoice-team-row" data-team-role="${escapeHtml(entry.id)}">
    <label class="field-group"><span class="field-label">Role</span><input class="form-control" name="name" maxlength="120" required value="${escapeHtml(entry.name)}" placeholder="e.g. Site Engineer"></label>
    <div class="table-actions"><button class="button button-secondary" type="button" data-action="move-team-role" data-direction="-1" aria-label="Move role up">↑</button>
    <button class="button button-secondary" type="button" data-action="move-team-role" data-direction="1" aria-label="Move role down">↓</button>
    <button class="button button-secondary" type="button" data-action="remove-team-row">Remove</button></div>
  </div>`;
}

function renderInvoiceTeamSettings() {
  const team = state.settings.invoiceTeam;
  return `<section class="section-card"><div class="section-card-heading"><div><h2>Invoice employees and escalation</h2>
    <p>Configure employees and the ordered escalation roles used when creating invoices.</p></div></div>
    <form id="invoiceTeamSettingsForm" class="section-card-body">
      <h3>Employees</h3><p class="field-help">Name and a 10-digit phone number are required. Assign at most one default employee per role. Photos are optional PNG, JPEG or WebP files up to 512 KB.</p>
      <div id="invoiceTeamEmployees">${team.employees.map((entry) => renderInvoiceTeamEmployee(entry, team.roles)).join('')}</div>
      <button class="button button-secondary" type="button" data-action="add-team-employee">+ Add employee</button>
      <h3>Escalation roles, in order</h3><p class="field-help">For example: Site Engineer, 3D Designer, Project Manager. Select an employee for each included role when creating an invoice; you can remove roles for that invoice. Leave this list empty to create invoices without a matrix.</p>
      <div id="invoiceTeamRoles">${team.roles.map(renderInvoiceTeamRole).join('')}</div>
      <div class="accounting-form-actions"><button class="button button-secondary" type="button" data-action="add-team-role">+ Add role</button>
      <button class="button button-primary" type="submit">Save employees and roles</button></div>
      <p class="field-help">Changes do not alter assignments already saved in invoice versions.</p>
    </form></section>`;
}

function invoiceTeamFormRoles(form) {
  return [...form.querySelectorAll('[data-team-role]')].map((row) => ({
    id: row.dataset.teamRole, name: row.querySelector('[name="name"]').value.trim()
  }));
}

function refreshInvoiceTeamRoleOptions(form) {
  const roles = invoiceTeamFormRoles(form);
  for (const select of form.querySelectorAll('[data-team-employee] select[name="roleId"]')) {
    const selected = select.value;
    select.innerHTML = renderInvoiceTeamRoleOptions(roles, selected);
  }
}

async function uploadInvoiceTeamPhoto(input, file) {
  const form = input.closest('#invoiceTeamSettingsForm');
  const row = input.closest('[data-team-employee]');
  if (!form || !row || !hasPermission('settings.edit') || !driveHistoryReady || !navigator.onLine || replacingHistory || driveSyncInProgress) {
    return showToast('Connect as an Admin and wait for sync before adding an employee photo.', true);
  }
  if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || !file.size || file.size > SIGNATURE_IMAGE_LIMIT) {
    return showToast('Choose a PNG, JPEG or WebP image no larger than 512 KB.', true);
  }
  const workspace = state;
  const account = driveAccountEmail;
  const revision = state.settings.invoiceTeam.revision;
  const token = makeId('photo-read');
  input.dataset.photoRead = token;
  input.dataset.photoLoading = 'true';
  try {
    const photo = await readDocumentImage(file, EMPLOYEE_PHOTO_MAX_DIMENSION);
    if (!input.isConnected || state !== workspace || driveAccountEmail !== account || !driveHistoryReady || !navigator.onLine
      || replacingHistory || driveSyncInProgress || state.settings.invoiceTeam.revision !== revision || input.dataset.photoRead !== token) {
      throw new Error('The workspace or employee photo changed while the image was loading.');
    }
    row.querySelector('[name="photo"]').value = photo;
    row.querySelector('[data-team-photo-preview]').innerHTML = `<img class="invoice-team-photo-preview" src="${escapeHtml(photo)}" alt="Employee photo">`;
    showToast('Photo ready. Save employees and roles to keep it.');
  } catch (error) {
    showToast(`Could not load employee photo. ${error instanceof Error ? error.message : 'Try again.'}`, true);
  } finally {
    if (input.dataset.photoRead === token) delete input.dataset.photoLoading;
  }
}

function saveInvoiceTeamSettings(form) {
  if (!hasPermission('settings.edit') || !driveHistoryReady || !navigator.onLine || replacingHistory || driveSyncInProgress) {
    return showToast('Connect as an Admin and wait for sync before saving invoice employees and roles.', true);
  }
  if (!form.reportValidity()) return;
  if (form.querySelector('[data-team-photo-input][data-photo-loading]')) {
    return showToast('Wait for the employee photo to finish loading before saving.', true);
  }
  const previous = state.settings.invoiceTeam;
  let next;
  try {
    next = normalizeInvoiceTeam({
      revision: makeId('invoice-team'),
      ancestors: [...previous.ancestors, ...(previous.revision ? [previous.revision] : [])],
      employees: [...form.querySelectorAll('[data-team-employee]')].map((row) => ({
        id: row.dataset.teamEmployee || makeId('employee'),
        name: row.querySelector('[name="name"]').value.trim(),
        phone: row.querySelector('[name="phone"]').value.trim(),
        roleId: row.querySelector('[name="roleId"]').value,
        photo: row.querySelector('[name="photo"]').value
      })),
      roles: [...form.querySelectorAll('[data-team-role]')].map((row) => ({
        id: row.dataset.teamRole || makeId('role'),
        name: row.querySelector('[name="name"]').value.trim()
      }))
    });
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'Invoice employee settings are invalid.', true);
  }
  if (sameJsonData(next.employees, previous.employees) && sameJsonData(next.roles, previous.roles)) {
    return showToast('Invoice employees and roles are unchanged.');
  }
  const updatedAt = state.settings.updatedAt;
  state.settings.invoiceTeam = next;
  state.settings.updatedAt = new Date().toISOString();
  if (!saveState()) {
    state.settings.invoiceTeam = previous;
    state.settings.updatedAt = updatedAt;
    return;
  }
  showToast('Invoice employees and roles updated. Wait for the workspace save to finish.');
}

function renderInvoiceProcessRow(entry = { id: '', code: '', description: '', basisPoints: 0 }) {
  return `<div class="invoice-process-row" data-invoice-process-row="${escapeHtml(entry.id)}">
    <label class="field-group"><span class="field-label">Milestone</span><input class="form-control" name="code" maxlength="20" pattern="[Pp][0-9]+" required value="${escapeHtml(entry.code)}" placeholder="P1"></label>
    <label class="field-group"><span class="field-label">Process description</span><input class="form-control" name="description" maxlength="500" required value="${escapeHtml(entry.description)}"></label>
    <label class="field-group"><span class="field-label">Payment %</span><input class="form-control" name="percent" type="number" min="0" max="100" step="0.01" required value="${entry.basisPoints / 100}"></label>
    <div class="table-actions"><button class="button button-secondary" type="button" data-action="move-invoice-process" data-direction="-1" aria-label="Move process up">↑</button>
      <button class="button button-secondary" type="button" data-action="move-invoice-process" data-direction="1" aria-label="Move process down">↓</button>
      <button class="button button-secondary" type="button" data-action="remove-invoice-process">Remove</button></div>
  </div>`;
}

function renderInvoiceProcessSettings() {
  const process = invoiceProcessForUse(state.settings.invoiceProcess);
  return `<section class="section-card"><div class="section-card-heading"><div><h2>Process configuration</h2>
    <p>Configure the payment schedule shown after the invoice terms. These milestones are separate from project progress.</p></div></div>
    <form id="invoiceProcessSettingsForm" class="section-card-body">
      <label class="field-group"><span class="field-label">Invoice section name</span><input class="form-control" name="title" maxlength="120" required value="${escapeHtml(process.title)}"></label>
      <div id="invoiceProcessRows">${process.milestones.map(renderInvoiceProcessRow).join('')}</div>
      <p class="field-help">Use unique P milestone codes. Percentages must total 100% and are applied to the invoice total including tax. Leave the list empty to omit this section.</p>
      <div class="accounting-form-actions"><button class="button button-secondary" type="button" data-action="add-invoice-process">+ Add process</button>
        <button class="button button-primary" type="submit">Save process configuration</button></div>
      <p class="field-help">New invoices retain a snapshot of this configuration; existing invoices are unchanged.</p>
    </form></section>`;
}

function invoiceProcessBasisPoints(value) {
  const match = /^(?:([0-9]{1,3})(?:\.([0-9]{1,2}))?|\.([0-9]{1,2}))$/.exec(String(value).trim());
  if (!match) throw new Error('Use percentages with at most two decimal places.');
  const amount = Number(match[1] || 0) * 100 + Number((match[2] || match[3] || '').padEnd(2, '0'));
  if (amount > 10000) throw new Error('Each payment percentage must be between 0 and 100.');
  return amount;
}

function saveInvoiceProcessSettings(form) {
  if (!hasPermission('settings.edit') || !driveHistoryReady || !navigator.onLine || replacingHistory || driveSyncInProgress) {
    return showToast('Connect as an Admin and wait for sync before saving the invoice process.', true);
  }
  if (!form.reportValidity()) return;
  const previous = state.settings.invoiceProcess;
  let next;
  try {
    next = normalizeInvoiceProcess({
      revision: makeId('invoice-process'),
      ancestors: [...previous.ancestors, ...(previous.revision ? [previous.revision] : [])],
      title: form.querySelector('[name="title"]').value,
      milestones: [...form.querySelectorAll('[data-invoice-process-row]')].map((row) => ({
        id: row.dataset.invoiceProcessRow || makeId('invoice-process-step'),
        code: row.querySelector('[name="code"]').value.trim(),
        description: row.querySelector('[name="description"]').value,
        basisPoints: invoiceProcessBasisPoints(row.querySelector('[name="percent"]').value)
      }))
    });
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'Invoice process settings are invalid.', true);
  }
  if (previous.revision && next.title === previous.title && sameJsonData(next.milestones, previous.milestones)) {
    return showToast('Invoice process configuration is unchanged.');
  }
  const updatedAt = state.settings.updatedAt;
  state.settings.invoiceProcess = next;
  state.settings.updatedAt = new Date().toISOString();
  if (!saveState()) {
    state.settings.invoiceProcess = previous;
    state.settings.updatedAt = updatedAt;
    return;
  }
  showToast('Invoice process configuration updated. Wait for the workspace save to finish.');
}

function saveProjectMilestoneSettings(form) {
  if (!hasPermission('settings.edit')) return showToast('Only an Admin can configure project milestones.', true);
  if (!form.reportValidity()) return;
  let milestones;
  try {
    milestones = normalizeProjectMilestones(Array.from(form.querySelectorAll('[data-milestone-setting]')).map((row) => ({
      id: row.dataset.milestoneSetting || makeId('milestone'),
      name: row.querySelector('[name="name"]').value,
      workPercent: Number(row.querySelector('[name="workPercent"]').value)
    })));
    const current = projectMilestoneLabels();
    const inUse = current.filter((entry) => !milestones.some((item) => item.id === entry.id)
      && state.projects.some((project) => projectProgressState(project, current).milestoneId === entry.id));
    if (inUse.length) throw new Error(`Move projects off ${inUse.map((entry) => entry.label).join(', ')} before removing ${inUse.length === 1 ? 'it' : 'them'}.`);
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'Project milestone settings could not be validated.', true);
  }
  const previous = state.settings;
  const previousProjects = state.projects;
  const labels = projectMilestoneLabels(milestones);
  state.settings = { ...previous, projectMilestones: milestones, updatedAt: new Date().toISOString() };
  state.projects = previousProjects.map((project) => project.status === 'on_hold' ? project
    : { ...project, status: projectStatusFor(project, labels) });
  if (!saveState()) {
    state.settings = previous;
    state.projects = previousProjects;
    return;
  }
  showView('settings', { syncDrive: false });
  showToast('Project milestones saved.');
}

function projectDraftFinance() {
  const invoiceId = state.projects.find((project) => project.id === editingProjectId)?.sourceInvoiceId || projectDraftInvoiceId;
  if (invoiceId) return projectFinancials({ sourceInvoiceId: invoiceId });
  const form = document.getElementById('projectForm');
  const budget = form instanceof HTMLFormElement ? Math.max(0, Number(new FormData(form).get('budget')) || 0) : 0;
  return { budget, ...projectPaymentTotals({ budget, payments: projectDraftPayments }),
    payments: projectDraftPayments, currency: state.settings.currency, invoice: null };
}

function renderProjectProgressSummary(project, finance) {
  const current = projectProgressState(project);
  const position = projectPosition(project, finance);
  const receivedPercent = projectReceivedPercent(finance);
  const format = (value) => money(value, finance.currency);
  return `<div><span>Current milestone</span><strong>${escapeHtml(current.label)}</strong></div>
    <div><span>Work completed</span><strong>${current.workPercent}%</strong></div>
    <div><span>Payment received</span><strong>${receivedPercent === null ? '—' : `${receivedPercent}%`}</strong></div>
    ${position ? `<div><span>Value of work done</span><strong>${format(position.workValue)}</strong></div>
    <div><span>Advance held (liability)</span><strong>${format(position.advance)}</strong></div>
    <div><span>Payment pending</span><strong>${format(position.pending)}</strong></div>` : ''}`;
}

function renderProjectProgressRows(history) {
  if (!history.length) return '<p class="field-help">No progress recorded yet. The project is at the first milestone with 0% work.</p>';
  return `<div class="report-table-wrap"><table class="project-invoice-table mobile-record-table record-table"><thead><tr><th>Date</th><th>Milestone</th><th>Note</th><th class="record-money">Work done</th><th></th></tr></thead><tbody>${[...history].reverse().map((entry) => `
    <tr><td data-mobile-label="Date">${formatDate(entry.date)}</td>
      <td data-mobile-label="Milestone"><strong>${escapeHtml(entry.milestoneLabel)}</strong></td>
      <td data-mobile-label="Note">${entry.note ? escapeHtml(entry.note) : '—'}</td>
      <td data-mobile-label="Work done" class="record-money"><strong>${entry.workPercent}%</strong></td>
      <td><div class="table-actions"><button class="table-action table-action-danger" type="button" data-action="remove-project-progress" data-progress-id="${escapeHtml(entry.id)}" aria-label="Remove progress update dated ${formatDate(entry.date)}">Remove</button></div></td></tr>
  `).join('')}</tbody></table></div>`;
}

function renderProjectProgressEditor(finance) {
  const labels = projectMilestoneLabels();
  const draft = { progress: { history: projectDraftProgress } };
  const current = projectProgressState(draft, labels);
  return `<section class="project-payment-section">
    <div class="section-card-heading"><div><h3>Milestone and work progress</h3><p>Choose the milestone the project has reached and how much of the work is complete, then record the update. Every update is kept with its date.</p></div></div>
    <div class="project-payment-summary" id="projectProgressSummary">${renderProjectProgressSummary(draft, finance)}</div>
    <div class="project-payment-entry project-progress-entry">
      <label class="field-group"><span class="field-label">Milestone reached</span><select class="form-control" name="progressMilestone">
        ${current.index < 0 ? `<option value="${escapeHtml(current.milestoneId)}" selected>${escapeHtml(current.label)} (removed from Settings)</option>` : ''}
        ${labels.map((entry) => `<option value="${escapeHtml(entry.id)}" data-work-percent="${entry.workPercent}" ${entry.id === current.milestoneId ? 'selected' : ''}>${escapeHtml(entry.label)}</option>`).join('')}
      </select></label>
      <label class="field-group"><span class="field-label">Work completed (%)</span><input class="form-control" type="number" name="progressPercent" min="0" max="100" step="0.01" value="${current.workPercent}" inputmode="decimal"></label>
      <label class="field-group"><span class="field-label">Date (DD/MM/YYYY)</span><input class="form-control" type="text" inputmode="numeric" data-date-input placeholder="DD/MM/YYYY" name="progressDate" value="${dateInputValue(localDateString())}"></label>
      <label class="field-group"><span class="field-label">Note (optional)</span><input class="form-control" name="progressNote" maxlength="500" placeholder="What was completed"></label>
      <button class="button button-secondary" type="button" data-action="add-project-progress">Record update</button>
    </div>
    <div id="projectProgressList">${renderProjectProgressRows(projectDraftProgress)}</div>
    <p class="field-help">Payment received % = money received ÷ project value. It is unavailable when the value is zero or financial details are unavailable. Value of work done = project value × work completed. Advance held is money received ahead of that work; it is a liability until the work catches up. Payment pending is the project value not yet received.</p>
  </section>`;
}

// With onlyIfChanged, returns null when the milestone and work % still match the latest update (used when saving the project).
function readProjectProgressUpdate(form, onlyIfChanged = false) {
  const labels = projectMilestoneLabels();
  const current = projectProgressState({ progress: { history: projectDraftProgress } }, labels);
  const field = (name) => form.elements.namedItem(name);
  const milestoneId = String(field('progressMilestone')?.value || '');
  const milestone = labels.find((entry) => entry.id === milestoneId);
  const workPercent = projectPercent(String(field('progressPercent')?.value ?? '').trim() === '' ? NaN : Number(field('progressPercent').value));
  const date = parseDisplayDate(field('progressDate')?.value) || '';
  const note = String(field('progressNote')?.value || '').trim();
  const latest = projectDraftProgress[projectDraftProgress.length - 1];
  if (!milestone && milestoneId !== current.milestoneId) throw new Error('Choose the milestone this project has reached.');
  if (workPercent === null) throw new Error('Enter the work completed as a percentage from 0 to 100.');
  const changed = milestoneId !== current.milestoneId || workPercent !== current.workPercent;
  if (onlyIfChanged && !changed) return null;
  if (!validAccountingDate(date) || date > localDateString()) throw new Error('Enter the date of this progress update. It cannot be in the future.');
  if (latest && date < latest.date) throw new Error(`The latest update is dated ${formatDate(latest.date)}. Use that date or later, or remove the later update first.`);
  if (note.length > 500) throw new Error('The progress note is too long.');
  return {
    changed,
    entry: { id: makeId('progress'), date, at: new Date().toISOString(), milestoneId,
      milestoneLabel: milestone ? milestone.label : current.label, workPercent, note }
  };
}

function refreshProjectProgress() {
  const draft = { progress: { history: projectDraftProgress } };
  const current = projectProgressState(draft);
  const list = document.getElementById('projectProgressList');
  if (list) list.innerHTML = renderProjectProgressRows(projectDraftProgress);
  const summary = document.getElementById('projectProgressSummary');
  if (summary) summary.innerHTML = renderProjectProgressSummary(draft, projectDraftFinance());
  const form = document.getElementById('projectForm');
  if (!(form instanceof HTMLFormElement)) return;
  const milestone = form.elements.namedItem('progressMilestone');
  const percent = form.elements.namedItem('progressPercent');
  if (milestone && current.index >= 0) milestone.value = current.milestoneId;
  if (percent) percent.value = current.workPercent;
}

function addProjectProgress() {
  const form = document.getElementById('projectForm');
  if (!(form instanceof HTMLFormElement)) return;
  let update;
  try {
    update = readProjectProgressUpdate(form);
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'The progress update could not be recorded.', true);
  }
  projectDraftProgress = [...projectDraftProgress, update.entry];
  const note = form.elements.namedItem('progressNote');
  if (note) note.value = '';
  refreshProjectProgress();
}

function removeProjectProgress(button) {
  projectDraftProgress = projectDraftProgress.filter((entry) => entry.id !== button.dataset.progressId);
  refreshProjectProgress();
}

function projectOverviewData(projects) {
  const today = localDateString();
  const labels = projectMilestoneLabels();
  return projects.map((project) => {
    const finance = projectFinancials(project);
    const progress = projectProgressState(project, labels);
    const completed = progress.workPercent >= 100;
    return { project, finance, progress, position: projectPosition(project, finance), completed,
      overdue: !completed && validAccountingDate(project.targetDate) && project.targetDate < today };
  });
}

function renderProjectOverview(projects) {
  const entries = projectOverviewData(projects);
  const labels = projectMilestoneLabels();
  const active = entries.filter((entry) => entry.project.status !== 'on_hold');
  const overdue = entries.filter((entry) => entry.overdue).length;
  const averageWork = entries.length ? entries.reduce((total, entry) => total + entry.progress.workPercent, 0) / entries.length : null;
  const metrics = [
    ['Projects shown', entries.length, `${entries.filter((entry) => entry.completed).length} with work completed`, 'neutral'],
    ['Work in progress', active.filter((entry) => !entry.completed && entry.progress.index !== 0).length, 'Past the first milestone, not yet complete', 'blue'],
    ['Average work done', averageWork === null ? '--' : `${averageWork.toFixed(1)}%`, 'Across the projects shown', 'green'],
    ['Overdue targets', overdue, 'Target date passed, work not complete', overdue ? 'red' : 'green'],
    ['On hold', entries.length - active.length, 'Paused projects', 'amber']
  ];
  const lanes = [...labels.map((entry) => [entry.id, entry.code, entry.name, active.filter((item) => item.progress.milestoneId === entry.id).length]),
    ['on_hold', 'On hold', '', entries.length - active.length]];
  return `<div class="project-kpis">${metrics.map(([label, value, detail, tone]) => `<article class="project-kpi project-tone-${tone}"><span>${label}</span><strong>${value}</strong><small>${detail}</small></article>`).join('')}</div>
    <section class="project-phase-board" aria-label="Milestone pipeline"><div class="project-board-heading"><div><h2>Milestone pipeline</h2><p>Select a milestone to show only its projects.</p></div><span>${projects.length} shown / ${state.projects.length} total</span></div>
      <div class="project-phase-lanes">${lanes.map(([id, code, name, count], index) =>
        `<button class="project-phase-lane" type="button" data-action="project-phase-filter" data-phase="${escapeHtml(id)}" aria-pressed="${projectStatusFilter === id}" style="--phase-color:${PROJECT_STATUS_COLORS[index % PROJECT_STATUS_COLORS.length]}"><span>${escapeHtml(code)}</span><strong>${count}</strong><small>${escapeHtml(name)}</small></button>`).join('')}</div></section>`;
}

function renderProjectRow({ project, finance, progress, position, overdue }) {
  const format = (value) => money(value, finance.currency);
  const mapUrl = googleMapsUrl(project.googleLocation);
  const receivedPercent = projectReceivedPercent(finance);
  const amounts = finance
    ? [finance.budget, finance.received, position.workValue, position.advance, position.pending]
      .map((value) => `<td class="project-invoice-amount">${format(value)}</td>`).join('')
    : `<td colspan="5">${escapeHtml(projectFinancialIssue(project))}</td>`;
  return `<tr>
    <td><strong>${escapeHtml(project.name)}</strong><div class="field-help">${escapeHtml(project.clientName)}${project.phone ? ` / ${escapeHtml(project.phone)}` : ''}${finance?.invoice ? ` / Invoice ${escapeHtml(finance.invoice.number)}` : ''}</div>${project.internalCostEstimate != null ? `<div class="field-help">Estimated cost: ${money(project.internalCostEstimate, finance?.currency || state.settings.currency)}</div>` : ''}</td>
    <td><span class="project-phase-badge">${escapeHtml(progress.label)}</span>${project.status === 'on_hold' ? ' <span class="project-risk-badge">On hold</span>' : ''}</td>
    <td><div class="project-work-cell" role="img" aria-label="${progress.workPercent}% of work completed"><div class="project-milestone-track"><i style="width:${progress.workPercent}%"></i></div><strong>${progress.workPercent}%</strong></div></td>
    <td>${receivedPercent === null ? '<span aria-label="Payment percentage unavailable">—</span>' : `<div class="project-work-cell" role="img" aria-label="${receivedPercent}% of ${finance.invoice ? 'invoice' : 'project'} value received"><div class="project-milestone-track project-received-track"><i style="width:${Math.min(100, receivedPercent)}%"></i></div><strong>${receivedPercent}%</strong></div>`}</td>
    ${amounts}
    <td>${project.targetDate ? formatDate(project.targetDate) : 'Not set'}${overdue ? ' <span class="project-risk-badge">Overdue</span>' : ''}</td>
    <td><div class="table-actions">
      <button class="table-action" type="button" data-action="edit-project" data-project-id="${escapeHtml(project.id)}">Edit project</button>
      ${whatsAppButton('project_update', `data-project-id="${escapeHtml(project.id)}"`, 'WhatsApp update', 'table-action')}
      ${finance ? `<button class="table-action" type="button" data-action="export-project-invoice" data-project-id="${escapeHtml(project.id)}">Payment PDF</button>` : ''}
      ${!editingProjectId && finance?.invoice && hasPermission('view.invoiceDetails') ? `<button class="table-action" type="button" data-action="open-invoice" data-invoice-id="${escapeHtml(finance.invoice.id)}">Open invoice</button>` : ''}
      ${mapUrl ? `<a class="table-action" href="${escapeHtml(mapUrl)}" target="_blank" rel="noopener noreferrer">Open map</a>` : ''}
      <button class="table-action table-action-danger" type="button" data-action="delete-project" data-project-id="${escapeHtml(project.id)}" aria-label="Delete project ${escapeHtml(project.name)}">Remove</button>
    </div></td>
  </tr>`;
}

function renderProjects() {
  const editingProject = state.projects.find((project) => project.id === editingProjectId);
  const sourceLead = state.leads.find((lead) => lead.id === projectDraftLeadId);
  const invoiceId = editingProject?.sourceInvoiceId || projectDraftInvoiceId;
  const sourceInvoice = hasPermission('view.invoices') ? state.invoices.find((invoice) => invoice.id === invoiceId) : null;
  const linkedFinance = invoiceId ? projectFinancials({ sourceInvoiceId: invoiceId }) : null;
  const invoiceCustomer = sourceInvoice && hasPermission('view.customers') ? customerForDocument(sourceInvoice.snapshot) : null;
  const invoiceFields = sourceInvoice ? {
    name: sourceInvoice.snapshot.projectName,
    clientName: sourceInvoice.snapshot.clientName,
    phone: sourceInvoice.snapshot.clientPhone,
    email: sourceInvoice.snapshot.clientEmail,
    address: sourceInvoice.snapshot.clientAddress,
    googleLocation: invoiceCustomer?.googleLocation || ''
  } : {};
  const matches = filterProjects();
  const projectField = (projectKey, leadKey = projectKey) =>
    editingProject ? editingProject[projectKey] ?? '' : sourceInvoice ? invoiceFields[projectKey] || '' : sourceLead?.[leadKey] || '';
  const assignedSalesperson = projectField('salesperson');
  const salespersonOptions = [
    '<option value="">Unassigned</option>',
    ...(assignedSalesperson && !state.settings.salesExecutives.includes(assignedSalesperson)
      ? [`<option value="${escapeHtml(assignedSalesperson)}" selected>Previously assigned: ${escapeHtml(assignedSalesperson)}</option>`]
      : []),
    ...state.settings.salesExecutives.map((name) =>
      `<option value="${escapeHtml(name)}" ${assignedSalesperson === name ? 'selected' : ''}>${escapeHtml(name)}</option>`
    )
  ].join('');
  const filterOptions = `<option value="">All milestones</option>${[...projectMilestoneLabels().map((entry) => [entry.id, entry.label]), ['on_hold', 'On hold']].map(([value, label]) =>
    `<option value="${escapeHtml(value)}" ${projectStatusFilter === value ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('')}`;
  const tasks = projectDraftTasks;
  const paymentTotals = projectPaymentTotals({ budget: projectField('budget'), payments: projectDraftPayments });
  const draftFinance = invoiceId ? linkedFinance : { budget: Math.max(0, Number(projectField('budget')) || 0), ...paymentTotals,
    payments: projectDraftPayments, currency: state.settings.currency, invoice: null };

  return `
    <div class="project-command-page"><div class="page-heading">
      <div><p class="eyebrow">All projects at a glance</p><h1>Project management</h1><p>Milestone, work completed, money received, advance held and payment pending for every project.</p></div>
      <button class="button button-primary" type="button" data-action="new-project"><span class="plus-sign" aria-hidden="true">+</span> Add a project</button>
    </div>
    <div class="toolbar project-toolbar">
      <label class="search-field"><span class="field-label" hidden>Search projects</span><input class="form-control" id="projectSearch" type="search" placeholder="Search projects, client, invoice or site…" value="${escapeHtml(projectSearch)}" aria-label="Search projects" autocomplete="off"></label>
      <label class="lead-filter"><span class="field-label" hidden>Filter projects by milestone</span><select class="form-control" id="projectStageFilter" aria-label="Filter projects by milestone">${filterOptions}</select></label>
      <span class="field-help" id="projectResultCount">${matches.length} ${matches.length === 1 ? 'project' : 'projects'}</span>
    </div>
    <details class="${editingProjectId ? 'project-overview-details' : 'mobile-overview'}" ${editingProjectId ? '' : 'open'}><summary>Portfolio overview</summary>
    <div id="projectOverview">${renderProjectOverview(matches)}</div>
    </details>
    ${editingProjectId ? `
      <section class="section-card project-editor">
        <div class="section-card-heading"><div><h2>${editingProject ? 'Edit project' : 'New project'}</h2><p>${invoiceId ? (sourceInvoice ? `Linked to invoice ${escapeHtml(sourceInvoice.number)}. ${linkedFinance ? 'Invoice totals and customer payments update here automatically.' : 'Financial details are unavailable.'}` : 'Linked invoice unavailable or not permitted. Financial details cannot be displayed.') : sourceLead ? `Created from lead: ${escapeHtml(sourceLead.name)}` : 'Track the work from the first milestone to completion.'}</p></div></div>
        <form id="projectForm" class="section-card-body">
          <div class="form-grid project-form-grid">
            ${invoiceId ? `<label class="field-group"><span class="field-label">Project name (from invoice)</span><input class="form-control" value="${escapeHtml(projectField('name', 'project') || (sourceInvoice ? `Invoice ${sourceInvoice.number}` : ''))}" readonly></label>
            <label class="field-group"><span class="field-label">Client name (from invoice)</span><input class="form-control" value="${escapeHtml(projectField('clientName', 'name'))}" readonly></label>`
              : `<label class="field-group"><span class="field-label">Project name *</span><input class="form-control" name="name" required maxlength="160" value="${escapeHtml(projectField('name', 'project'))}" placeholder="e.g. Oakwood apartment interiors"></label>
            ${personNameField('Client name', projectField('clientName', 'name'), 'name="clientName" maxlength="120"')}`}
            <label class="field-group"><span class="field-label">Project hold</span><span><input type="checkbox" name="onHold" ${editingProject?.status === 'on_hold' ? 'checked' : ''}> Put project on hold</span><span class="field-help">A project on hold keeps its milestone and work %.</span></label>
            <label class="field-group"><span class="field-label">Phone *</span><input class="form-control" type="tel" name="phone" data-phone-input inputmode="numeric" pattern="[0-9]{10}" title="Enter exactly 10 digits" required value="${escapeHtml(projectField('phone'))}"></label>
            <label class="field-group"><span class="field-label">Email</span><input class="form-control" type="email" name="email" maxlength="180" value="${escapeHtml(projectField('email'))}"></label>
            <label class="field-group"><span class="field-label">Assigned sales executive</span><select class="form-control" name="salesperson">${salespersonOptions}</select></label>
            <label class="field-group form-span-2"><span class="field-label">Property address</span><input class="form-control" name="address" maxlength="260" value="${escapeHtml(projectField('address'))}"></label>
            <label class="field-group form-span-2"><span class="field-label">Google Maps site link</span><input class="form-control" type="url" name="googleLocation" maxlength="1000" value="${escapeHtml(projectField('googleLocation'))}" placeholder="https://maps.app.goo.gl/..."></label>
            <label class="field-group"><span class="field-label">Start date (DD/MM/YYYY)</span><input class="form-control" type="text" inputmode="numeric" data-date-input placeholder="DD/MM/YYYY" name="startDate" value="${escapeHtml(dateInputValue(projectField('startDate')))}"></label>
            <label class="field-group"><span class="field-label">Target completion (DD/MM/YYYY)</span><input class="form-control" type="text" inputmode="numeric" data-date-input placeholder="DD/MM/YYYY" name="targetDate" value="${escapeHtml(dateInputValue(projectField('targetDate')))}"></label>
            ${!invoiceId || linkedFinance ? `<label class="field-group"><span class="field-label">${invoiceId ? 'Linked invoice total' : 'Total project value (amount to bill)'} (${escapeHtml(linkedFinance?.currency || state.settings.currency)})</span><input class="form-control" type="number" name="budget" min="0" step="0.01" value="${escapeHtml(linkedFinance ? linkedFinance.budget : projectField('budget'))}" inputmode="decimal" ${invoiceId ? 'readonly' : ''}></label>
            ` : ''}
            <label class="field-group"><span class="field-label">Estimated project cost (${escapeHtml(linkedFinance?.currency || state.settings.currency)})${editingProject ? '' : ' *'}</span><input class="form-control" type="number" name="estimatedCost" min="0" step="0.01" value="${escapeHtml(editingProject?.internalCostEstimate ?? '')}" inputmode="decimal" ${editingProject ? '' : 'required'}><span class="field-help">Internal expense estimate; not used for billing.</span></label>
            <label class="field-group project-form-span-3"><span class="field-label">Project notes</span><textarea class="form-control" name="notes" rows="3" maxlength="3000" placeholder="Design decisions, site constraints, next steps">${escapeHtml(projectField('notes'))}</textarea></label>
          </div>
          ${invoiceId ? (linkedFinance ? `<div class="project-payment-section">
            <div class="section-card-heading"><div><h3>Customer payments</h3><p>Taken automatically from the linked invoice. Record new payments on the invoice.</p></div></div>
            <div class="project-payment-summary"><div><span>Total received</span><strong>${money(linkedFinance.received, linkedFinance.currency)}</strong></div><div><span>Payment pending</span><strong>${money(linkedFinance.due, linkedFinance.currency)}</strong></div>${linkedFinance.credit ? `<div><span>Credit</span><strong>${money(linkedFinance.credit, linkedFinance.currency)}</strong></div>` : ''}</div>
            ${renderPaymentHistory(linkedFinance.payments, linkedFinance.received, linkedFinance.currency)}
          </div>` : `<p class="report-notice">${escapeHtml(projectFinancialIssue({ sourceInvoiceId: invoiceId }))}</p>`) : `<div class="project-payment-section">
            <div class="section-card-heading"><div><h3>Project payments</h3><p>This project has no invoice, so record each received payment here with its date and mode.</p></div></div>
            <div class="project-payment-summary">
              <div><span>Total received</span><strong id="projectPaymentReceived">${money(paymentTotals.received)}</strong></div>
              <div><span>Payment pending</span><strong id="projectPaymentDue">${money(paymentTotals.due)}</strong></div>
            </div>
            <div class="project-payment-entry">
              <label class="field-group"><span class="field-label">Received amount (${escapeHtml(state.settings.currency)})</span><input class="form-control" type="text" name="paymentAmount" inputmode="decimal" autocomplete="off" placeholder="0.00"></label>
              <label class="field-group"><span class="field-label">Payment date (DD/MM/YYYY)</span><input class="form-control" type="text" inputmode="numeric" data-date-input placeholder="DD/MM/YYYY" name="paymentDate" value="${dateInputValue(localDateString())}"></label>
              <label class="field-group"><span class="field-label">Mode</span><select class="form-control" name="paymentMode">
                <option value="">Select mode</option>
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Online">Online</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Card">Card</option>
                <option value="Cheque">Cheque</option>
                <option value="Owner account">Owner account</option>
              </select></label>
              <button class="button button-secondary" type="button" data-action="add-project-payment">Add payment</button>
            </div>
            <div id="projectPaymentList">${renderProjectPaymentRows(projectDraftPayments)}</div>
          </div>`}
          ${renderProjectProgressEditor(draftFinance)}
          <div class="project-task-section">
            <div class="section-card-heading"><div><h3>Tasks</h3><p>Track work items with optional due dates.</p></div><button class="button button-secondary button-small" type="button" data-action="add-project-task">+ Add task</button></div>
            <div id="projectTaskList" class="project-task-list">${tasks.map((task, index) => renderProjectTaskRow(task, index)).join('') || '<p class="field-help">No tasks yet. Add a task to get started.</p>'}</div>
          </div>
          <div class="lead-form-actions">
            <span class="lead-action-spacer"></span>
            <button class="button" type="button" data-action="cancel-project-edit">Cancel</button>
            <button class="button button-primary" type="submit">Save project</button>
          </div>
        </form>
      </section>
    ` : ''}
    <div class="project-board-heading"><div><h2>All projects</h2><p>Work completed and money position for every project shown.</p></div></div>
    ${renderProjectList(matches)}
    <details class="project-task-diagnostics"><summary>Task-count graphs</summary>
      <section class="project-task-progress" id="projectTaskProgress">${renderProjectTaskProgress(matches)}</section>
    </details></div>
  `;
}

function renderProjectTaskProgress(projects) {
  return `<div class="section-card-heading"><div><h2>Tasks by project</h2><p>Saved tasks for the projects shown above.</p></div></div>
    ${projects.length ? `<div class="project-task-progress-grid">${projects.map((project) => {
      const total = project.tasks.length;
      const completed = project.tasks.filter((task) => task.done).length;
      const remaining = total - completed;
      const progress = total ? completed / total * 100 : 0;
      const percent = Math.floor(progress);
      const stage = projectProgressState(project).label;
      return `<article class="dashboard-chart-card project-task-progress-card">
        <div class="dashboard-chart-heading"><div><h3>${escapeHtml(project.name)}</h3><p>Milestone: ${escapeHtml(stage)}</p></div><strong>${total ? `${percent}%` : '—'}</strong></div>
        <div class="project-task-progress-bar${total ? '' : ' is-empty'}" role="img" aria-label="${escapeHtml(project.name)}: ${total} tasks, ${completed} completed, ${remaining} remaining${total ? `, ${percent}% complete` : ''}">
          <span style="width:${progress}%"></span>
        </div>
        <div class="project-task-progress-counts"><span>Tasks <strong>${total}</strong></span><span>Completed <strong>${completed}</strong></span><span>Remaining <strong>${remaining}</strong></span></div>
        ${total ? '' : '<p class="dashboard-chart-empty">No tasks yet.</p>'}
      </article>`;
    }).join('')}</div>` : '<p class="dashboard-chart-empty">No projects to show.</p>'}`;
}

function filterProjects() {
  const labels = projectMilestoneLabels();
  return state.projects
    .filter((project) => {
      if (!projectStatusFilter) return true;
      if (projectStatusFilter === 'on_hold') return project.status === 'on_hold';
      return project.status !== 'on_hold' && projectProgressState(project, labels).milestoneId === projectStatusFilter;
    })
    .filter((project) => {
      const invoice = project.sourceInvoiceId && hasPermission('view.invoices')
        ? state.invoices.find((entry) => entry.id === project.sourceInvoiceId)
        : null;
      return `${project.name} ${project.clientName} ${project.phone} ${project.email} ${project.address} ${project.googleLocation} ${project.salesperson} ${project.notes} ${invoice?.number || ''}`
        .toLowerCase().includes(projectSearch.toLowerCase());
    })
    .sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
}

// One table shows every project's milestone, work done and money position, with totals per currency.
function renderProjectList(matches = filterProjects()) {
  if (!matches.length) {
    return `<div class="project-portfolio" id="projectListTable"><div class="search-empty">${state.projects.length ? 'No projects match your search and milestone filter.' : 'No projects yet. Add a project, or create one from a lead or an invoice.'}</div></div>`;
  }
  const entries = projectOverviewData(matches);
  const totals = new Map();
  for (const { finance, position } of entries) {
    if (!finance) continue;
    const group = totals.get(finance.currency) || { count: 0, contract: 0, received: 0, workValue: 0, advance: 0, pending: 0 };
    group.count += 1;
    group.contract += Math.round(finance.budget * 100);
    group.received += Math.round(finance.received * 100);
    group.workValue += Math.round(position.workValue * 100);
    group.advance += Math.round(position.advance * 100);
    group.pending += Math.round(position.pending * 100);
    if (Object.values(group).some((value) => !Number.isSafeInteger(value))) throw new Error('Project totals exceed supported precision.');
    totals.set(finance.currency, group);
  }
  const unavailable = entries.filter((entry) => !entry.finance).length;
  return `<div class="project-portfolio" id="projectListTable">
    <div class="report-table-wrap"><table class="project-invoice-table project-portfolio-table">
      <thead><tr><th>Project</th><th>Milestone</th><th>Work done</th><th>Payment received %</th><th>Invoice value</th><th>Received</th><th>Value of work done</th><th>Advance held</th><th>Payment pending</th><th>Target</th><th>Actions</th></tr></thead>
      <tbody>${entries.map(renderProjectRow).join('')}</tbody>
      <tfoot>${[...totals].map(([currency, group]) => `<tr><td colspan="4">Total ${escapeHtml(currency)} / ${group.count} ${group.count === 1 ? 'project' : 'projects'}</td>${
        [group.contract, group.received, group.workValue, group.advance, group.pending].map((cents) => `<td class="project-invoice-amount">${money(cents / 100, currency)}</td>`).join('')}<td colspan="2"></td></tr>`).join('')}</tfoot>
    </table></div>
    ${unavailable ? `<p class="report-notice">${unavailable} ${unavailable === 1 ? 'project has' : 'projects have'} no money figures because the linked invoice is unavailable, restricted or linked to more than one project.</p>` : ''}
    <p class="field-help">Payment received % = money received ÷ invoice value (or project value when no invoice is linked). It can exceed 100% and is unavailable when the value is zero or financial details are unavailable. Value of work done = invoice value × work done. Advance held is money received ahead of that work (a liability). Payment pending is the invoice value not yet received.</p>
  </div>`;
}

function renderPackagePreviews(quote, packages = state.settings.packages) {
  return packages.map((entry) => {
    const options = packageFinishOptions(entry);
    const selectedId = options.some((option) => option.id === quote.packageFinishes?.[entry.id])
      ? quote.packageFinishes[entry.id]
      : options[0]?.id || '';
    const selected = options.find((option) => option.id === selectedId);
    return `<div class="quote-package">
      <span class="quote-package-name">${escapeHtml(entry.name)}</span>
      <p class="quote-package-combination">${selected ? escapeHtml(selected.name) : 'Material details will be confirmed with your designer.'}</p>
      ${selected?.description ? `<p class="quote-package-description">${escapeHtml(selected.description)}</p>` : ''}
    </div>`;
  }).join('');
}

function renderPackageFinishSelectors(quote) {
  return state.settings.packages.map((entry) => {
    const options = packageFinishOptions(entry);
    const selectedId = options.some((option) => option.id === quote.packageFinishes?.[entry.id])
      ? quote.packageFinishes[entry.id]
      : options[0]?.id || '';
    return `<label class="field-group">
      <span class="field-label">${escapeHtml(entry.name)} materials &amp; finish</span>
      <select class="form-control" data-package-finish="${escapeHtml(entry.id)}" aria-label="${escapeHtml(entry.name)} materials and finish">
        ${options.length
          ? options.map((option) => `<option value="${escapeHtml(option.id)}" ${option.id === selectedId ? 'selected' : ''}>${escapeHtml(option.name)}</option>`).join('')
          : '<option value="" selected disabled>Configure options in Settings</option>'}
      </select>
    </label>`;
  }).join('');
}

function renderDragHandle() {
  return '<span class="line-drag-handle" draggable="true" data-line-drag-handle title="Drag to reorder; use the arrows for keyboard access" aria-hidden="true">⋮⋮</span>';
}

function renderCatalogPicker(lineId, quoteName = null) {
  const items = [...state.settings.items].sort((first, second) =>
    first.name.localeCompare(second.name, undefined, { sensitivity: 'base', numeric: true }));
  const isQuote = quoteName !== null;
  return `<div class="field-group catalog-picker">
    <label class="field-label" for="catalog-search-${escapeHtml(lineId)}">${isQuote ? 'Line item name or library search' : 'Line Item'}</label>
    <input class="form-control line-detail-control" id="catalog-search-${escapeHtml(lineId)}" data-catalog-search="${escapeHtml(lineId)}" ${isQuote ? `data-quote-catalog-name value="${escapeHtml(quoteName)}" maxlength="120"` : ''} role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="catalog-results-${escapeHtml(lineId)}" placeholder="${isQuote ? 'Type an item name or select from the library' : 'Search item name or words'}" autocomplete="off">
    <div class="catalog-results" id="catalog-results-${escapeHtml(lineId)}" role="listbox" hidden>
      ${items.map((item) => `<button type="button" role="option" data-catalog-option="${escapeHtml(item.id)}" data-line-id="${escapeHtml(lineId)}">${escapeHtml(item.name)}</button>`).join('')}
      <span class="catalog-no-results" hidden>${isQuote ? 'No matching library items; your typed name will be used.' : 'No matching items'}</span>
    </div>
  </div>`;
}

function renderLineEditor(line, quote, index) {
  const lineIsHeader = line.type === 'header';
  if (lineIsHeader) {
    return `
      <article class="line-card quote-line-card quote-line-heading" data-line-id="${escapeHtml(line.id)}">
        <div class="line-fields">
          <div class="quote-line-label">Line ${index + 1} · ${line.headingLevel === 'room' ? 'Room heading' : 'Floor heading'}</div>
          <label class="field-label" for="line-heading-${escapeHtml(line.id)}">${line.headingLevel === 'room' ? 'Room' : 'Floor'} heading <span class="line-hint">No charge</span></label>
          <input class="form-control" id="line-heading-${escapeHtml(line.id)}" data-item-field="title" data-item-id="${escapeHtml(line.id)}" value="${escapeHtml(line.title)}" placeholder="${line.headingLevel === 'room' ? 'e.g. Living Room' : 'e.g. Ground Floor'}" maxlength="100">
        </div>
        <div class="item-actions">
          ${renderDragHandle()}
          <button class="icon-button" type="button" data-action="move-line" data-line-id="${escapeHtml(line.id)}" data-direction="-1" aria-label="Move heading up" title="Move up" ${index === 0 ? 'disabled' : ''}>↑</button>
          <button class="icon-button" type="button" data-action="move-line" data-line-id="${escapeHtml(line.id)}" data-direction="1" aria-label="Move heading down" title="Move down" ${index === quote.items.length - 1 ? 'disabled' : ''}>↓</button>
          <button class="icon-button icon-button-danger" type="button" data-action="remove-line" data-line-id="${escapeHtml(line.id)}" aria-label="Remove heading" title="Remove heading">×</button>
        </div>
      </article>
    `;
  }

  const packageRates = state.settings.packages.map((entry) => {
    const rate = Math.max(0, Number(line.rates?.[entry.id]) || 0);
    return `
      <label class="field-group">
        <span class="field-label">${escapeHtml(entry.name)} price / ${line.pricingBasis === 'piece' ? 'piece' : 'sft'} <span aria-label="required">*</span></span>
        <input class="form-control line-detail-control" type="number" data-item-package-rate="${escapeHtml(entry.id)}" data-item-id="${escapeHtml(line.id)}" min="${rateStepBase(rate)}" step="100" value="${escapeHtml(rate)}" inputmode="decimal" aria-label="${escapeHtml(entry.name)} price per ${line.pricingBasis === 'piece' ? 'piece' : 'sft'} for ${escapeHtml(line.name || 'line item')}" required>
      </label>
    `;
  }).join('');

  return `
    <article class="line-card quote-line-card quote-line-item" data-line-id="${escapeHtml(line.id)}">
      <div class="line-fields line-item-fields">
        <div class="quote-line-label">Line ${index + 1} · Item</div>
        <div class="line-identity-controls">
          ${renderCatalogPicker(line.id, line.name)}
          <label class="field-group line-item-custom-name">
            <span class="field-label">Custom line item name</span>
            <input class="form-control line-detail-control" data-item-field="name" data-item-id="${escapeHtml(line.id)}" value="${escapeHtml(line.name)}" placeholder="Select a library item or enter a custom name" maxlength="120" required>
          </label>
          <label class="field-group"><span class="field-label">Description or room</span>
            <input class="form-control line-detail-control" data-item-field="description" data-item-id="${escapeHtml(line.id)}" value="${escapeHtml(line.description)}" placeholder="e.g. Kitchen, living area or material notes" maxlength="160">
          </label>
          <label class="field-group line-pricing-basis">
            <span class="field-label">Pricing basis</span>
            <select class="form-control line-detail-control" data-item-pricing-basis="${escapeHtml(line.id)}" aria-label="Pricing basis for ${escapeHtml(line.name || 'line item')}">
              <option value="sft" ${line.pricingBasis !== 'piece' ? 'selected' : ''}>Per SFT</option>
              <option value="piece" ${line.pricingBasis === 'piece' ? 'selected' : ''}>Per Piece</option>
            </select>
          </label>
        </div>
        <div class="line-pricing-controls">
          <label class="field-group"><span class="field-label">Quantity</span><input class="form-control line-detail-control" type="number" data-item-field="quantity" data-item-id="${escapeHtml(line.id)}" min="0.01" step="any" value="${escapeHtml(line.quantity)}" inputmode="decimal" required></label>
          <label class="field-group"><span class="field-label">Sft per quantity</span><input class="form-control line-detail-control" type="number" data-item-field="sft" data-item-id="${escapeHtml(line.id)}" min="0.01" step="any" value="${escapeHtml(line.sft ?? 1)}" inputmode="decimal" ${line.pricingBasis === 'piece' ? 'disabled' : 'required'}></label>
          <div class="line-package-rates">${packageRates}</div>
        </div>
        <div class="line-footer">
          <span class="line-hint">${line.pricingBasis === 'piece' ? 'Total = quantity × price per piece. Sft is not used.' : 'Total = quantity × sft × price per sft.'} Enter each finish’s rate using the selected pricing basis.</span>
        </div>
      </div>
      <div class="item-actions">
        ${renderDragHandle()}
        <button class="icon-button" type="button" data-action="move-line" data-line-id="${escapeHtml(line.id)}" data-direction="-1" aria-label="Move line item up" title="Move up" ${index === 0 ? 'disabled' : ''}>↑</button>
        <button class="icon-button" type="button" data-action="move-line" data-line-id="${escapeHtml(line.id)}" data-direction="1" aria-label="Move line item down" title="Move down" ${index === quote.items.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="icon-button icon-button-danger" type="button" data-action="remove-line" data-line-id="${escapeHtml(line.id)}" aria-label="Remove line item" title="Remove line item">×</button>
      </div>
    </article>
  `;
}

function renderBuilder(quote) {
  const sameQuote = quoteEditorSections.quoteId === quote.id;
  const mobile = window.matchMedia?.('(max-width: 820px)').matches || false;
  const extraOpen = !mobile || Boolean(sameQuote && pageContent.querySelector('.quote-client-extra')?.open);
  const actionsOpen = !mobile || Boolean(sameQuote && pageContent.querySelector('.quote-builder-more-actions')?.open);
  if (quoteEditorSections.quoteId !== quote.id) {
    quoteEditorSections = { quoteId: quote.id, client: true, materials: true };
  }
  const clientReadOnly = Boolean(quote.customerId);
  const lineMarkup = quote.items.length
    ? quote.items.map((line, index) => renderLineEditor(line, quote, index)).join('')
    : '<div class="empty-lines"><strong>Your quote starts with a single detail.</strong><span>Choose a library item, add a floor heading or enter a custom line.</span></div>';
  const invoice = state.invoices.find((entry) => entry.quoteId === quote.id);

  return `
    <div class="page-heading builder-heading">
      <div><p class="eyebrow">A considered proposal · ${escapeHtml(quotePageStatus(quote))}</p><h1>Quotation ${escapeHtml(quote.number)}</h1><p>${escapeHtml(quote.clientName || 'Add your client details to get started.')}</p></div>
      <div class="quote-builder-actions">
        <button class="button button-primary" type="button" data-action="save-quote">Save changes</button>
        <details class="mobile-form-details quote-builder-more-actions" ${actionsOpen ? 'open' : ''} data-mobile-layout="${mobile}">
          <summary>More quotation actions</summary>
          <div class="print-actions">
        ${invoice
          ? `<button class="button" type="button" data-action="open-invoice" data-invoice-id="${escapeHtml(invoice.id)}">Open invoice</button>`
          : `<button class="button" type="button" data-action="create-invoice-from-quote" data-quote-id="${escapeHtml(quote.id)}">Create invoice</button>`}
        <button class="button button-secondary" type="button" data-action="approve-quote" data-quote-id="${escapeHtml(quote.id)}">Mark final / approved</button>
        <details class="package-quote-menu" data-required-permission="quotes.edit">
          <summary class="button">Create package quotation</summary>
          <div class="package-quote-popover">
            <p>Choose the package and tax treatment for a separate quotation.</p>
            <div class="package-share-controls">
              <label class="field-group"><span class="field-label">Package</span><select class="form-control" data-share-package>${state.settings.packages.map((entry) =>
                `<option value="${escapeHtml(entry.id)}" ${entry.id === quote.packageId ? 'selected' : ''}>${escapeHtml(entry.name)}</option>`
              ).join('')}</select></label>
              <label class="package-share-tax"><input type="checkbox" data-share-with-tax ${quote.taxRate > 0 ? 'checked' : ''}><span>Include tax (${escapeHtml(quote.taxRate || state.settings.defaultTax)}%)</span></label>
              <button class="button button-primary" type="button" data-action="create-package-quote">Create quotation</button>
            </div>
          </div>
        </details>
        <button class="button" type="button" data-action="print-quote">Print</button>
        ${whatsAppButton('quote_pdf', '')}
        <button class="button button-primary" type="button" data-action="export-quote-pdf">Export PDF</button>
          </div>
        </details>
      </div>
    </div>

    ${quotePageStatus(quote) === 'Superseded' ? '<p class="report-notice">A different related quotation is final. This quotation remains superseded until it is explicitly marked final.</p>' : ''}
    ${quotePageStatus(quote) === 'Approval conflict' ? '<p class="report-notice">Conflicting approvals need review. Mark the correct quotation final to resolve them.</p>' : ''}
    <div class="quote-builder">
      <div class="editor-column">
        <section class="section-card" data-quote-section="client">
          <div class="section-card-heading"><div><h2>01 · A little about your client</h2><p>These details will appear at the top of their proposal.</p></div><button class="button button-small" type="button" data-action="edit-quote-section" data-section="client" aria-controls="quote-client-section" ${quoteEditorSections.client ? 'hidden' : ''}>Edit</button></div>
          <div class="section-card-body" id="quote-client-section" ${quoteEditorSections.client ? '' : 'hidden'}>
            ${renderCustomerPicker(quote.customerId, quote.clientName)}
            <p class="field-help" data-client-lock-hint ${clientReadOnly ? '' : 'hidden'}>Selected customer details are read-only. Edit the customer record or select another customer.</p>
            <div class="form-grid">
              ${personNameField('Client name', quote.clientName, `data-quote-field="clientName" placeholder="Full name" maxlength="120" autocomplete="name" ${clientReadOnly ? 'readonly' : ''}`, `data-person-title ${clientReadOnly ? 'disabled' : ''}`)}
              <label class="field-group"><span class="field-label">Phone number <span aria-label="required">*</span></span><input class="form-control" type="tel" data-quote-field="clientPhone" data-phone-input inputmode="numeric" pattern="[0-9]{10}" title="Enter exactly 10 digits" value="${escapeHtml(quote.clientPhone)}" placeholder="10 digits" autocomplete="tel" required ${clientReadOnly ? 'readonly' : ''}></label>
              <label class="field-group"><span class="field-label">Project or home</span><input class="form-control" data-quote-field="projectName" value="${escapeHtml(quote.projectName)}" placeholder="e.g. The Raman Residence" maxlength="120"></label>
            </div>
            <details class="mobile-form-details quote-client-extra" ${extraOpen ? 'open' : ''} data-mobile-layout="${mobile}">
              <summary>More client, date and tax details</summary>
              <div class="form-grid field-grid-gap">
              <label class="field-group"><span class="field-label">Email address</span><input class="form-control" type="email" data-quote-field="clientEmail" value="${escapeHtml(quote.clientEmail)}" placeholder="client@example.com" maxlength="180" autocomplete="email" ${clientReadOnly ? 'readonly' : ''}></label>
              <label class="field-group"><span class="field-label">Property address</span><input class="form-control" data-quote-field="clientAddress" value="${escapeHtml(quote.clientAddress)}" placeholder="Address or neighbourhood" maxlength="260" ${clientReadOnly ? 'readonly' : ''}></label>
              </div>
              <div class="form-grid form-grid-three field-grid-gap">
              <label class="field-group"><span class="field-label">Quote date (DD/MM/YYYY)</span><input class="form-control" type="text" inputmode="numeric" data-date-input data-quote-field="issueDate" required placeholder="DD/MM/YYYY" value="${escapeHtml(quoteEdit?.invalidDate ?? dateInputValue(quote.issueDate))}"></label>
              <label class="field-group"><span class="field-label">Valid for (days)</span><input class="form-control" type="number" data-quote-field="validityDays" min="1" max="365" value="${escapeHtml(quote.validityDays)}"><span class="field-help" data-valid-until>Valid until ${formatDate(quoteValidityDate(quote))}</span></label>
              <label class="field-group"><span class="field-label">Payment tax (%)</span><input class="form-control" type="number" data-quote-field="taxRate" min="0" max="100" step="any" value="${escapeHtml(quote.taxRate)}" inputmode="decimal"></label>
              </div>
            </details>
            <div class="quote-section-actions"><button class="button button-secondary button-small" type="button" data-action="complete-quote-section" data-section="client">Done</button></div>
          </div>
        </section>

        <section class="section-card" data-quote-section="materials">
          <div class="section-card-heading"><div><h2>02 · Materials &amp; finish</h2><p>Choose one configured material combination for each package. These selections appear in the client quotation.</p></div><button class="button button-small" type="button" data-action="edit-quote-section" data-section="materials" aria-controls="quote-materials-section" ${quoteEditorSections.materials ? 'hidden' : ''}>Edit</button></div>
          <div class="section-card-body" id="quote-materials-section" ${quoteEditorSections.materials ? '' : 'hidden'}>
            <div class="package-finish-selectors">${renderPackageFinishSelectors(quote)}</div>
            <div class="quote-section-actions"><button class="button button-secondary button-small" type="button" data-action="complete-quote-section" data-section="materials">Done</button></div>
          </div>
        </section>

        <section class="section-card">
          <div class="section-card-heading"><div><h2>03 · Bring the rooms to life</h2><p>Choose a library item or add your own. Drag the handle to reorder, or use the arrows.</p></div></div>
          <div class="line-items-list">${lineMarkup}</div>
          <div class="editor-add-actions">
            <button class="button button-secondary" type="button" data-action="add-item">+ Add line item</button>
            <button class="button" type="button" data-action="add-heading">+ Add floor heading</button>
            <button class="button" type="button" data-action="add-room-heading">+ Add room heading</button>
          </div>
        </section>

        <section class="section-card">
          <div class="section-card-heading"><div><h2>04 · Review package totals</h2><p>Discounts and taxes are calculated for each finish.</p></div></div>
          <div class="section-card-body">
            <div class="builder-package-totals">${renderBuilderPackageTotals(quote)}</div>
            <div class="summary-line summary-discount">
              <label class="field-group"><span class="field-label">Discount type</span><select class="form-control" data-quote-field="discountType" data-discount-type>
                <option value="percent" ${quote.discountType !== 'amount' ? 'selected' : ''}>Percentage</option>
                <option value="amount" ${quote.discountType === 'amount' ? 'selected' : ''}>Fixed amount</option>
              </select></label>
              <label class="field-group" data-discount-value="percent" ${quote.discountType === 'amount' ? 'hidden' : ''}><span class="field-label">Discount (%)</span><input class="form-control" type="number" data-quote-field="discountPercent" min="0" max="100" step="any" value="${escapeHtml(quote.discountPercent)}" inputmode="decimal"></label>
              <label class="field-group" data-discount-value="amount" ${quote.discountType !== 'amount' ? 'hidden' : ''}><span class="field-label">Discount amount (${escapeHtml(state.settings.currency)})</span><input class="form-control" type="number" data-quote-field="discountAmount" min="0" max="${ACCOUNTING_MAX_CENTS / 100}" step="0.01" value="${escapeHtml(quote.discountAmount)}" inputmode="decimal"></label>
            </div>
            <p class="field-help field-grid-gap">A fixed discount applies to each package alternative and cannot reduce it below zero. Set tax to 0% if it does not apply.</p>
          </div>
        </section>

        <section class="section-card">
          <div class="section-card-heading"><div><h2>05 · Terms and conditions</h2><p>Quotations use the current terms from Settings.</p></div></div>
          <div class="section-card-body">
            <p class="field-help">An Admin can edit and format terms in Settings. Changes apply to future exports of all quotations and invoices, including existing records.</p>
            <details class="mobile-terms-preview" open><summary>Current terms and conditions</summary><div class="mobile-terms-content">${currentTermsHtml() || '<p>No terms are configured.</p>'}</div></details>
            <details><summary>Previously saved quotation terms</summary><p class="saved-terms">${escapeHtml(quote.terms)}</p></details>
          </div>
        </section>
      </div>

      <aside class="preview-column" aria-label="Live quotation preview">
        <div class="preview-heading"><span>YOUR CLIENT'S VIEW</span><span class="preview-zoom">A4 · live preview</span></div>
        <div class="quote-preview-page">${renderQuotationPaper(quote)}</div>
      </aside>
    </div>
  `;
}

function renderApprovedQuote(quote) {
  const snapshot = approvedQuoteSnapshot(quote);
  const choices = quoteGroupApproval(quote).heads.filter((entry) => entry.quoteId === quote.id);
  const snapshotPicker = choices.length > 1 ? `<label class="field-group field-grid-gap"><span class="field-label">Choose the approved snapshot to review</span><select class="form-control" data-approval-snapshot><option value="">Select an approval</option>${choices.map(({ event }) =>
    `<option value="${escapeHtml(event.id)}" ${selectedQuoteApprovalQuoteId === quote.id && selectedQuoteApprovalId === event.id ? 'selected' : ''}>${escapeHtml(formatActivityDate(event.approvedAt))} · ${escapeHtml(event.actor || 'Unknown')}</option>`).join('')}</select><span class="field-help">Conflicting approvals may contain different quotation details. Review the selected snapshot before resolving.</span></label>` : '';
  const invoice = state.invoices.find((entry) => entry.quoteId === quote.id);
  if (!snapshot) return `<div class="page-heading"><div><p class="eyebrow">Approval conflict</p><h1>Quotation ${escapeHtml(quote.number)}</h1></div></div>${snapshotPicker}<p class="report-notice">Select an approval snapshot before reviewing, invoicing or marking it final.</p>`;
  const approvalEvent = (quote.approvals || []).find((event) => event.snapshot === snapshot);
  return `<div class="page-heading"><div><p class="eyebrow">Quotation · ${escapeHtml(quotePageStatus(quote))}</p><h1>Quotation ${escapeHtml(quote.number)}</h1><p>${escapeHtml(snapshot.clientName)}</p></div>
    <div class="print-actions">
      ${invoice ? `<button class="button" type="button" data-action="open-invoice" data-invoice-id="${escapeHtml(invoice.id)}">Open invoice</button>`
    : `<button class="button" type="button" data-action="create-invoice-from-quote" data-quote-id="${escapeHtml(quote.id)}">Create invoice</button>`}
      ${quotePageStatus(quote) !== 'Final / Approved' ? `<button class="button" type="button" data-action="approve-quote" data-quote-id="${escapeHtml(quote.id)}">Mark final / approved</button>` : ''}
      <button class="button button-secondary" type="button" data-action="duplicate-quote" data-quote-id="${escapeHtml(quote.id)}">Create revised draft</button>
      <button class="button" type="button" data-action="print-quote">Print</button>
      ${whatsAppButton('quote_pdf', '')}
      <button class="button button-primary" type="button" data-action="export-quote-pdf">Export PDF</button>
    </div></div>
    ${snapshotPicker}<p class="report-notice">Approved ${escapeHtml(formatActivityDate(approvalEvent?.approvedAt))} by ${escapeHtml(approvalEvent?.actor || 'Unknown')}. Approved quotation details are read-only, but this preview and future PDFs use the current Settings terms and template, which may differ from what was approved. Previously exported PDFs do not update.</p>
    <details><summary>Terms saved with this approval</summary><div class="saved-terms">${snapshot.outputTermsHtml !== undefined ? sanitizeTermsHtml(snapshot.outputTermsHtml) : legacyTermsHtml(snapshot.terms)}</div></details>
    <div class="preview-column">${renderQuotationPaper(snapshot)}</div>`;
}

function renderBuilderPackageTotals(quote) {
  return state.settings.packages.map((entry) => {
    const totals = packageQuoteTotals(quote, entry.id);
    return `
      <div class="builder-package-total">
        <strong>${escapeHtml(entry.name)}</strong>
        <span>Subtotal <b>${money(totals.subtotal)}</b></span>
        <span>Discount <b>− ${money(totals.discount)}</b></span>
        <span>Tax <b>${money(totals.tax)}</b></span>
        <span class="builder-package-grand">Quote total <b>${money(totals.grandTotal)}</b></span>
      </div>
    `;
  }).join('');
}

function quoteLineAmountUnits(line) {
  const quantity = Math.max(0, Number(line.quantity) || 0);
  return line.pricingBasis === 'piece'
    ? quantity
    : quantity * Math.max(0, Number(line.sft ?? 1) || 0);
}

function rateStepBase(rate) {
  const decimalPlaces = (String(rate).split('.')[1] || '').length;
  const scale = 10 ** decimalPlaces;
  return (Math.round(rate * scale) % (100 * scale)) / scale;
}

function quoteLineRate(line, packageId) {
  return Math.max(0, Number(line.rates?.[packageId] ?? line.rate) || 0);
}

function renderPaperRows(quote, packages = state.settings.packages, formatMoney = money) {
  let rows = '';
  let previousWasHeader = false;
  const packageCount = packages.length;

  for (const line of quote.items) {
    if (line.type === 'header') {
      const title = line.title.trim();
      if (!title) continue;
      previousWasHeader = true;
      rows += `<tr class="${line.headingLevel === 'room' ? 'quote-room-row' : 'quote-floor-row'}"><td colspan="${packageCount * 2 + 3}">${escapeHtml(title)}</td></tr>`;
      continue;
    }

    if (!line.name.trim()) continue;
    const quantity = Math.max(0, Number(line.quantity) || 0);
    const sft = Math.max(0, Number(line.sft ?? 1) || 0);
    const isPerPiece = line.pricingBasis === 'piece';
    const detail = line.description ? `<span class="quote-item-detail">${escapeHtml(line.description)}</span>` : '';
    const packagePrices = packages.map((entry) => {
      const rate = quoteLineRate(line, entry.id);
      return `<td>${rate > 0 ? `${formatMoney(rate)} <span class="quote-rate-unit">/ ${isPerPiece ? 'piece' : 'sft'}</span>` : '—'}</td><td><strong class="quote-line-amount">${rate > 0 ? formatMoney(quoteLineAmountUnits(line) * rate) : '—'}</strong></td>`;
    }).join('');
    rows += `<tr><td>${escapeHtml(line.name)}${detail}</td><td>${escapeHtml(quantity)}</td><td>${isPerPiece ? '—' : escapeHtml(sft)}</td>${packagePrices}</tr>`;
    previousWasHeader = false;
  }

  if (!rows) return `<tr><td colspan="${packageCount * 2 + 3}" class="quote-table-empty">Room for your project, considered in every detail.</td></tr>`;
  if (previousWasHeader) rows += `<tr><td colspan="${packageCount * 2 + 3}" class="quote-table-empty">Work details to be confirmed.</td></tr>`;
  return rows;
}

function renderAuthorizedSignature(companyName = '', signatureId = '1') {
  const signature = SIGNATURE_IMAGES.find((entry) => entry.id === signatureId) || SIGNATURE_IMAGES[0];
  const image = state.settings[signature.imageField];
  return `<div class="document-authorized-signature">
    ${image ? `<img src="${escapeHtml(image)}" alt="Authorized signature and stamp">` : '<div class="document-signature-space"></div>'}
    <span>Authorized signature${companyName ? ` · ${escapeHtml(companyName)}` : ''}</span>
  </div>`;
}

function renderDocumentWatermark(key) {
  const watermark = normalizeWatermark(state.settings.watermarks[key]);
  if (watermark.mode === 'none') return '';
  const layout = watermarkLayout(watermark);
  const scale = layout.size === 160 ? 1 : 100 / 140;
  const textSize = Math.max(4, Math.min(22, 140 / (Math.max(1, watermark.text.length) * 0.62))) * scale;
  const x = layout.horizontal === 'center' ? '50%' : layout.horizontal === 'left' ? '60mm' : 'calc(100% - 60mm)';
  const y = layout.vertical === 'center' ? '50%' : layout.vertical === 'top' ? '60mm' : 'calc(100% - 60mm)';
  return `<div class="document-watermark" aria-hidden="true" style="--watermark-x:${x};--watermark-y:${y};--watermark-size:${layout.size}mm;--watermark-angle:${layout.angle}deg;--watermark-width:${140 * scale}mm;--watermark-height:${90 * scale}mm"><div class="document-watermark-content">${watermark.mode === 'image'
    ? `<img src="${escapeHtml(watermark.image)}" alt="Document watermark">`
    : `<span style="font-size:${textSize.toFixed(2)}mm">${escapeHtml(watermark.text)}</span>`}</div></div>`;
}

function renderQuotationQrCodes() {
  const codes = QUOTATION_QR_CODES.filter((code) => state.settings[code.imageField]);
  return codes.length ? `<div class="quotation-qr-codes">${codes.map((code) => `
    <figure class="quotation-qr-code"><img src="${escapeHtml(state.settings[code.imageField])}" alt="${escapeHtml(code.label)} QR code"><figcaption>${escapeHtml(code.label)}</figcaption></figure>
  `).join('')}</div>` : '';
}

// Payments received and the balance due, printed on the current invoice and its PDF.
function renderInvoicePaperPayments(invoice) {
  const totals = invoicePaymentTotals(invoice);
  const currency = invoice.snapshot.companyDetails.currency;
  const payments = [...invoice.payments].sort((first, second) => String(first.date || '').localeCompare(String(second.date || '')));
  return `<div class="quote-section-label">Payments received to ${formatDate(localDateString())}</div>
    <section class="quote-payments" aria-label="Payments received and balance due">
      <table class="quote-payments-table" aria-label="Payments received">
        <thead><tr><th>Date</th><th>Mode</th><th>Amount received</th><th>Note</th></tr></thead>
        <tbody>${payments.map((payment) => `<tr><td>${payment.date ? formatDate(payment.date) : 'Not recorded'}</td><td>${escapeHtml(payment.mode || 'Not recorded')}</td><td>${money(payment.amount, currency)}</td><td class="invoice-payment-note">${payment.note ? escapeHtml(payment.note) : '—'}</td></tr>`).join('')
          || '<tr><td colspan="4">No payments received yet.</td></tr>'}</tbody>
      </table>
      <div class="quote-totals">
        <div class="quote-total-line"><span>Invoice total</span><strong>${money(totals.invoiceTotal, currency)}</strong></div>
        <div class="quote-total-line"><span>Total received</span><strong>${money(totals.received, currency)}</strong></div>
        ${totals.credit ? `<div class="quote-total-line"><span>Excess received</span><strong>${money(totals.credit, currency)}</strong></div>` : ''}
        <div class="quote-total-line quote-total-grand"><span>Balance due</span><strong>${money(totals.due, currency)}</strong></div>
      </div>
    </section>`;
}

function invoiceProcessAmounts(snapshot) {
  const process = normalizeInvoiceProcessContent(snapshot.invoiceProcess);
  if (!process.milestones.length) throw new Error('The invoice payment schedule has no milestones.');
  const total = packageQuoteTotals(snapshot, snapshot.presentationPackageId).grandTotal;
  const formatted = new Intl.NumberFormat('en-US', { useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(total);
  if (!Number.isFinite(total) || total < 0 || !/^[0-9]+\.[0-9]{2}$/.test(formatted)) {
    throw new Error('The invoice total is too large to calculate the payment schedule.');
  }
  const totalCents = BigInt(formatted.replace('.', ''));
  if (totalCents > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('The invoice total is too large to calculate the payment schedule.');
  }
  const cents = Number(totalCents);
  const rows = process.milestones.map((entry, index) => {
    const product = totalCents * BigInt(entry.basisPoints);
    return { ...entry, index, cents: Number(product / 10000n), remainder: Number(product % 10000n) };
  });
  const remainder = cents - rows.reduce((sum, entry) => sum + entry.cents, 0);
  const ordered = [...rows].sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (let index = 0; index < remainder; index += 1) ordered[index].cents += 1;
  return rows;
}

function renderInvoiceProcess(snapshot) {
  if (!snapshot.invoiceProcess?.milestones.length) return '';
  const rows = invoiceProcessAmounts(snapshot);
  const currency = snapshot.companyDetails.currency;
  return `<div class="quote-section-label">${escapeHtml(snapshot.invoiceProcess.title)}</div>
    <table class="invoice-process-table" aria-label="${escapeHtml(snapshot.invoiceProcess.title)}">
      <thead><tr><th>Milestone</th><th>Process description</th><th>Payment %</th><th>Amount</th></tr></thead>
      <tbody>${rows.map((entry) => `<tr><td>${escapeHtml(entry.code)}</td><td>${escapeHtml(entry.description)}</td>
        <td>${entry.basisPoints / 100}%</td><td>${money(entry.cents / 100, currency)}</td></tr>`).join('')}</tbody>
    </table><p class="invoice-process-note">Percentages apply to the invoice total including tax. Rounded amounts are adjusted to match the total.</p>`;
}

function invoiceEmployeePhoto(employeeId) {
  const photo = (state?.settings?.invoiceTeam?.employees || []).find((entry) => entry.id === employeeId)?.photo;
  return validDocumentImage(photo) ? photo : '';
}

function renderInvoiceEscalation(contacts) {
  if (!contacts?.length) return '';
  return `<div class="quote-section-label">Escalation matrix</div>
    <section class="invoice-escalation" aria-label="Escalation path">
      <div class="invoice-escalation-intro">
        <svg class="invoice-escalation-guide" viewBox="0 0 64 64" aria-hidden="true">
          <circle cx="32" cy="32" r="30" fill="#fff3df"/>
          <path d="M17 53c1-10 7-15 15-15s14 5 15 15" fill="#fba827"/>
          <circle cx="32" cy="27" r="11" fill="#f3c7a2"/>
          <path d="M21 27c0-10 5-15 12-15 7 0 11 5 11 13-5 0-9-3-11-7-2 5-6 8-12 9" fill="#59442d"/>
          <circle cx="28" cy="28" r="1.2" fill="#59442d"/><circle cx="36" cy="28" r="1.2" fill="#59442d"/>
          <path d="M28 33c2 2 6 2 8 0M18 28c0-9 5-17 14-17s14 8 14 17M17 26h4v8h-4zM43 26h4v8h-4zM46 34c0 5-4 7-9 7" fill="none" stroke="#8e6229" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <div><strong>We're here to help</strong><span>${contacts.length > 1 ? 'Call the first person below. If your concern is not resolved, follow the arrows to the next level.' : 'For help with your project, call your contact below.'}</span></div>
      </div>
      <ol class="invoice-escalation-steps">${contacts.map((entry) => ({ ...entry, photo: entry.photo || invoiceEmployeePhoto(entry.employeeId) })).map((entry, index) => `
        <li class="invoice-escalation-step">
          <span class="invoice-escalation-number">${String(index + 1).padStart(2, '0')}</span>
          <div class="invoice-escalation-body">
            <div class="invoice-escalation-contact">
              ${entry.photo ? `<img class="invoice-escalation-photo" src="${escapeHtml(entry.photo)}" alt="">` : `<span class="invoice-escalation-placeholder" aria-hidden="true">${escapeHtml(entry.name.trim().charAt(0).toUpperCase())}</span>`}
              <div class="invoice-escalation-details">
                <span class="invoice-escalation-stage">${index === 0 ? 'Level 1 · Call first' : `Level ${index + 1} · Escalate here`}</span>
                <strong class="invoice-escalation-role">${escapeHtml(entry.role)}</strong>
                <span class="invoice-escalation-name">${escapeHtml(entry.name)}</span>
              </div>
              <div class="invoice-escalation-call"><span>Call</span><strong>${escapeHtml(entry.phone)}</strong></div>
            </div>
            ${index + 1 < contacts.length ? `<div class="invoice-escalation-next"><span aria-hidden="true">↓</span><span>Not resolved? Escalate to level ${index + 2}: <strong>${escapeHtml(contacts[index + 1].role)}</strong></span></div>` : ''}
          </div>
        </li>`).join('')}</ol>
    </section>`;
}

function renderQuotationPaper(quote, isInvoice = false, useCurrentTerms = true, invoice = null) {
  const terms = useCurrentTerms ? currentTermsHtml() : legacyTermsHtml(quote.terms);
  const template = isInvoice ? state.settings.invoiceTemplate : state.settings.quotationTemplate;
  const showField = (field) => !template.hiddenFields.includes(field);
  const documentPackages = quote.packageDefinitions || state.settings.packages;
  const documentSettings = quote.companyDetails || state.settings;
  const formatPaperMoney = (value) => money(value, documentSettings.currency);
  const selectedPackage = documentPackages.find((entry) => entry.id === quote.presentationPackageId);
  const packages = selectedPackage ? [selectedPackage] : documentPackages;
  const packageTotals = packages.map((entry) => ({
    entry,
    totals: packageQuoteTotals(quote, entry.id)
  }));
  const validityDate = quoteValidityDate(quote);
  const issueDateLabel = formatDate(quote.issueDate);

  return `
    <article class="quotation-paper document-template-${template.style} ${isInvoice ? 'sales-invoice-paper' : ''}" id="${isInvoice ? 'salesInvoicePaper' : 'quotationPaper'}" aria-label="Printable ${isInvoice ? 'invoice' : 'quotation'} ${escapeHtml(quote.number)}">
      ${renderDocumentWatermark(isInvoice ? 'invoice' : 'quotation')}
      <header class="quote-paper-head">
        <img class="quote-paper-logo" src="assets/la-casa-logo.png" alt="La Casa Interiors">
        <div class="quote-company"><strong>${escapeHtml(documentSettings.companyName)}</strong><span>${escapeHtml(documentSettings.companyEmail)}${documentSettings.companyPhone ? ` · ${escapeHtml(documentSettings.companyPhone)}` : ''}</span><span>${escapeHtml(documentSettings.companyAddress)}</span></div>
        <div class="quote-paper-code">${isInvoice ? 'INVOICE' : 'QUOTATION'}<br>${escapeHtml(quote.number)}<span>Issued ${issueDateLabel}</span>${isInvoice ? '' : `<span>Valid through ${formatDate(validityDate)}</span>`}</div>
      </header>

      <div class="quote-section-label">Prepared for</div>
      <section class="quote-client-grid" aria-label="Client details">
        <div class="quote-client-field"><span>CLIENT NAME</span><strong>${escapeHtml(quote.clientName || 'Your valued client')}</strong></div>
        ${showField('clientPhone') ? `<div class="quote-client-field"><span>PHONE NUMBER</span><strong>${escapeHtml(quote.clientPhone || '—')}</strong></div>` : ''}
        ${showField('clientAddress') ? `<div class="quote-client-field"><span>PROPERTY ADDRESS</span><strong>${escapeHtml(quote.clientAddress || 'Address to be confirmed')}</strong></div>` : ''}
        ${showField('projectName') ? `<div class="quote-client-field"><span>PROJECT / HOME</span><strong>${escapeHtml(quote.projectName || 'Interior design')}</strong></div>` : ''}
        ${template.customFields.map((field) => `<div class="quote-client-field"><span>${escapeHtml(field.label)}</span><strong>${escapeHtml(field.value)}</strong></div>`).join('')}
      </section>

      <div class="quote-section-label">Material finish options</div>
      <section class="quote-package-grid" aria-label="Selected finish options">${renderPackagePreviews(quote, packages)}</section>

      <table class="quote-items-table" style="--package-count: ${packages.length}" aria-label="Quotation items, quantities, square feet where applicable, rates and totals for each finish">
        <thead><tr><th>Item</th><th>Quantity</th><th>Sft</th>${packages.map((entry) => `<th>${escapeHtml(entry.name)} Rate</th><th>${escapeHtml(entry.name)} Total</th>`).join('')}</tr></thead>
        <tbody>${renderPaperRows(quote, packages, formatPaperMoney)}</tbody>
      </table>

      <section class="quote-totals-grid" aria-label="Totals by material finish">
        ${packageTotals.map(({ entry, totals: finishTotals }) => `
          <div class="quote-totals">
            <strong class="quote-totals-package">${escapeHtml(entry.name)}</strong>
            <div class="quote-total-line"><span>Subtotal</span><strong>${formatPaperMoney(finishTotals.subtotal)}</strong></div>
            ${finishTotals.discount > 0 ? `<div class="quote-total-line"><span>${quote.discountType === 'amount' ? 'Discount' : `Discount (${escapeHtml(quote.discountPercent)}%)`}</span><strong>− ${formatPaperMoney(finishTotals.discount)}</strong></div>` : ''}
            ${quote.taxRate > 0 ? `<div class="quote-total-line"><span>Tax (${escapeHtml(quote.taxRate)}%)</span><strong>${formatPaperMoney(finishTotals.tax)}</strong></div>` : ''}
            <div class="quote-total-line quote-total-grand"><span>${escapeHtml(entry.name)} total</span><strong>${formatPaperMoney(finishTotals.grandTotal)}</strong></div>
          </div>
        `).join('')}
      </section>

      ${invoice ? renderInvoicePaperPayments(invoice) : ''}
      <div class="quote-section-label">${isInvoice ? 'Payment terms and conditions' : 'Terms and conditions'}</div>
      ${terms ? `<div class="quote-terms">${terms}</div>` : '<p class="quote-terms-empty">Payment and project terms will be agreed together.</p>'}
      ${useCurrentTerms && state.settings.termsImage ? `<img class="quote-terms-image" src="${escapeHtml(state.settings.termsImage)}" alt="Terms and conditions illustration">` : ''}
      ${isInvoice ? renderInvoiceEscalation(quote.escalation) : ''}
      ${isInvoice ? renderInvoiceProcess(quote) : ''}
      ${invoice ? '<section class="invoice-portal-link" data-invoice-portal hidden></section>' : ''}

      <div class="document-bottom">
        <section class="quote-signatures" aria-label="${isInvoice ? 'Invoice acknowledgement' : 'Quotation acceptance'}">
          <div class="signature"><span>${isInvoice ? 'Client acknowledgement &amp; date' : 'Client acceptance &amp; date'}</span></div>
          ${renderAuthorizedSignature(documentSettings.companyName, isInvoice ? quote.signatureImage : '1')}
        </section>
        <footer class="quote-paper-footer">${isInvoice ? 'Thank you for your business.' : `We would be delighted to bring your home to life.${renderQuotationQrCodes()}`}</footer>
      </div>
    </article>
  `;
}

function renderCatalog() {
  const editable = hasPermission('catalog.edit');
  const packageHeaders = state.settings.packages.map((entry) => `<span>${escapeHtml(entry.name)} price / sft</span>`).join('');
  const items = [...state.settings.items].sort((first, second) =>
    first.name.localeCompare(second.name, undefined, { sensitivity: 'base', numeric: true }));
  const rows = state.settings.items.length
    ? items.map((item) => renderCatalogRow(item, editable)).join('')
    : '<div class="search-empty">Your line item library is empty. Add a detail of your own.</div>';

  return `
    <div class="page-heading">
      <div><p class="eyebrow">The details that make a home</p><h1>Line item library</h1><p>Choose a pricing basis, then set the rate for each finish.</p></div>
      ${editable ? '<button class="button button-primary" type="button" data-action="add-catalog-item">+ Add a line item</button>' : ''}
    </div>
    <div class="toolbar">
      <span class="field-help">${state.settings.items.length} ${state.settings.items.length === 1 ? 'saved item' : 'saved items'} · price for each finish can be changed on a quotation</span>
      <div class="catalog-toolbar-actions">
        <button class="button button-secondary button-small" type="button" data-action="export-catalog-csv">Export all CSV</button>
        ${editable ? `
        <button class="button button-secondary button-small" type="button" data-action="download-catalog-sample">Download sample CSV</button>
        <button class="button button-secondary button-small" type="button" data-action="choose-catalog-csv">Import CSV</button>
        <input id="catalogCsvInput" type="file" accept=".csv,text/csv" data-library-import hidden>
        ` : ''}
      </div>
    </div>
    <section class="panel">
      <div class="panel-heading"><div><h2>Your line items</h2><div class="panel-subtitle">All package rates are per square foot. Quotation edits stay with that client; save the updated price here when you want it in the library too.</div></div></div>
      <div class="panel-body">
        ${editable ? '<p class="field-help">Choose Edit to change an item. Changes save automatically as you edit.</p>' : '<p class="field-help">An Admin can manage library items in Settings → Line item library.</p>'}
        <fieldset class="catalog-fields" ${editable ? '' : 'disabled'}>
        <div class="catalog-headings" aria-hidden="true"><span>Line item</span><span>Short description</span>${packageHeaders}<span></span></div>
        <div id="catalogRows">${rows}</div>
        </fieldset>
      </div>
    </section>
  `;
}

function renderDocumentTemplateField(field = { label: '', value: '' }) {
  return `<div class="document-template-field" data-template-field>
    <label class="field-group"><span class="field-label">Field label</span><input class="form-control" name="label" maxlength="80" required value="${escapeHtml(field.label)}" placeholder="e.g. GST number"></label>
    <label class="field-group"><span class="field-label">Shared value</span><input class="form-control" name="value" maxlength="300" required value="${escapeHtml(field.value)}" placeholder="Value shown on every document"></label>
    <button class="button button-secondary button-small" type="button" data-action="remove-template-field">Remove</button>
  </div>`;
}

function renderDocumentTemplateSettings() {
  const enabled = driveHistoryReady && navigator.onLine && hasPermission('settings.edit');
  const section = (key, title) => {
    const template = state.settings[key];
    return `<section class="section-card" data-template-section="${key}">
      <div class="section-card-heading"><div><h2>${title} template</h2><p>Choose one default design and fields for all ${title.toLowerCase()}s.</p></div></div>
      <div class="section-card-body">
        <label class="field-group"><span class="field-label">Default design</span><select class="form-control" name="${key}-style">
          ${DOCUMENT_TEMPLATE_STYLES.map(([id, label]) => `<option value="${id}" ${template.style === id ? 'selected' : ''}>${label}</option>`).join('')}
        </select></label>
        <div class="document-template-examples" aria-label="Available designs">
          <div class="template-example template-example-classic"><strong>Classic</strong><span>Warm and traditional</span></div>
          <div class="template-example template-example-modern"><strong>Modern</strong><span>Deep green accents</span></div>
          <div class="template-example template-example-minimal"><strong>Minimal</strong><span>Clean neutral lines</span></div>
        </div>
        <p class="field-help">Show optional fields:</p>
        <div class="document-template-options">${DOCUMENT_TEMPLATE_FIELDS.map(([id, label]) => `<label><input type="checkbox" name="${key}-shown" value="${id}" ${template.hiddenFields.includes(id) ? '' : 'checked'}> ${escapeHtml(label)}</label>`).join('')}</div>
        <h3>Additional shared fields</h3>
        <p class="field-help">These values are the same on every ${title.toLowerCase()}. Add up to ${DOCUMENT_TEMPLATE_FIELD_LIMIT} fields.</p>
        <div data-template-fields>${template.customFields.map(renderDocumentTemplateField).join('')}</div>
        <button class="button button-secondary button-small" type="button" data-action="add-template-field">+ Add field</button>
      </div>
    </section>`;
  };
  return `<p class="report-notice" data-description>Templates apply to previews, printing and future PDF exports of all documents, including older and approved records. Existing PDFs do not change. Check that invoice details meet your legal requirements; document numbers, dates, items, totals, tax and terms cannot be hidden.</p>
    ${enabled ? '' : `<p class="report-notice">${storageCopy('Connect to Google Drive as an Admin to change document templates.', 'Sign in as an Admin and connect to change document templates.', 'Document templates are unavailable while the demo cannot save changes.')}</p>`}
    <form id="documentTemplateForm" data-document-template-form><fieldset class="document-template-form-fields" ${enabled ? '' : 'disabled'}>
      <div class="settings-stack">${section('quotationTemplate', 'Quotation')}${section('invoiceTemplate', 'Invoice')}</div>
      <div class="document-template-save"><button class="button button-primary" type="submit">Save templates</button><span class="field-help">${storageCopy('Save changes before leaving this page. Wait for Drive to finish syncing.', 'Save changes before leaving this page. Wait for the cloud save to finish.', 'Save changes before leaving this page. Changes stay in this demo tab.')}</span></div>
    </fieldset></form>`;
}

function renderWatermarkSettings() {
  const enabled = driveHistoryReady && navigator.onLine && hasPermission('settings.edit');
  return `<p class="report-notice" data-description>Watermarks apply to printing and future PDFs, including older documents. Existing PDFs do not change. ${storageCopy('Update every installation before changing these settings.', '', '')}</p>
    ${enabled ? '' : `<p class="report-notice">${storageCopy('Connect to Google Drive as an Admin to change watermarks.', 'Sign in as an Admin and connect to change watermarks.', 'Watermarks are unavailable while the demo cannot save changes.')}</p>`}
    <div class="settings-stack">${WATERMARK_DOCUMENTS.map(([key, label]) => {
      const watermark = state.settings.watermarks[key];
      return `<section class="section-card">
        <div class="section-card-heading"><div><h2>${escapeHtml(label)}</h2><p>Faint watermark on every page.</p></div></div>
        <form class="section-card-body" data-watermark-form="${key}"><fieldset ${enabled ? '' : 'disabled'}>
          <label class="field-group"><span class="field-label">Watermark</span><select class="form-control" name="mode">
            ${[['none', 'Off'], ['text', 'Text'], ['image', 'Image']].map(([value, name]) => `<option value="${value}" ${watermark.mode === value ? 'selected' : ''}>${name}</option>`).join('')}
          </select></label>
          <label class="field-group"><span class="field-label">Position</span><select class="form-control" name="position">
            ${WATERMARK_POSITIONS.map(([value, name]) => `<option value="${value}" ${watermark.position === value ? 'selected' : ''}>${name}</option>`).join('')}
          </select></label>
          <label class="field-group"><span class="field-label">Angle</span><select class="form-control" name="angle">
            ${WATERMARK_ANGLES.map(([value, name]) => `<option value="${value}" ${watermark.angle === value ? 'selected' : ''}>${name}</option>`).join('')}
          </select></label>
          <label class="field-group"><span class="field-label">Watermark text</span><input class="form-control" name="text" maxlength="80" value="${escapeHtml(watermark.text)}" placeholder="e.g. DRAFT"></label>
          <label class="field-group"><span class="field-label">Watermark image</span><input class="form-control" name="image" type="file" accept="image/png,image/jpeg,image/webp"><span class="field-help">PNG, JPEG or WebP up to 512 KB. Selecting a file replaces the saved image.</span></label>
          ${watermark.image ? `<img class="signature-settings-preview" src="${escapeHtml(watermark.image)}" alt="Saved ${escapeHtml(label.toLowerCase())} watermark"><label><input type="checkbox" name="clearImage"> Remove saved image</label>` : ''}
          <p class="field-help">${storageCopy('The saved image remains in the shared Drive workspace until removed, even when watermarking is off.', 'The saved image remains in the cloud workspace until removed, even when watermarking is off.', 'The saved image remains in this demo tab until removed, even when watermarking is off.')}</p>
          <button class="button button-primary" type="submit">Save ${escapeHtml(label.toLowerCase())} watermark</button>
        </fieldset></form>
      </section>`;
    }).join('')}</div>`;
}

async function saveWatermark(form, key) {
  if (!WATERMARK_DOCUMENTS.some(([id]) => id === key)) {
    showToast('This document watermark is not available.', true);
    return;
  }
  if (!hasPermission('settings.edit') || !driveHistoryReady || !navigator.onLine || replacingHistory || driveSyncInProgress) {
    showToast(storageCopy('Connect to Google Drive as an Admin and wait for sync before saving watermarks.', 'Connect as an Admin and wait for saving before changing watermarks.', 'Watermarks are unavailable while the demo cannot save changes.'), true);
    return;
  }
  const values = new FormData(form);
  const mode = String(values.get('mode') || '');
  const text = String(values.get('text') || '').trim();
  const position = String(values.get('position') ?? 'center');
  const angle = String(values.get('angle') ?? 'horizontal');
  const file = values.get('image');
  const clearImage = values.get('clearImage') !== null;
  const hasFile = file && typeof file === 'object' && Boolean(file.name);
  if (clearImage && hasFile) {
    showToast('Choose either a replacement image or remove the saved image.', true);
    return;
  }
  if (hasFile && (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || !file.size || file.size > SIGNATURE_IMAGE_LIMIT)) {
    showToast('Choose a non-empty PNG, JPEG or WebP image no larger than 512 KB.', true);
    return;
  }
  const workspace = state;
  const account = driveAccountEmail;
  const previous = state.settings.watermarks[key];
  try {
    const image = hasFile ? await readDocumentImage(file) : clearImage ? '' : previous.image;
    if (state !== workspace || driveAccountEmail !== account || !driveHistoryReady || !navigator.onLine
      || !hasPermission('settings.edit') || replacingHistory || driveSyncInProgress
      || state.settings.watermarks[key] !== previous) {
      throw new Error('The workspace or watermark changed while the image was loading. Reconnect and try again.');
    }
    if (!['none', 'text', 'image'].includes(mode) || text.length > 80
      || (mode === 'text' && !text) || (mode === 'image' && !image)) {
      throw new Error('Select a watermark type and provide the required text or image.');
    }
    const next = normalizeWatermark({ mode, text, image, position, angle, updatedAt: previous.updatedAt });
    if (JSON.stringify(next) === JSON.stringify(previous)) {
      showToast('Watermark is unchanged.');
      return;
    }
    const previousUpdatedAt = state.settings.updatedAt;
    next.updatedAt = new Date(Math.max(Date.now(), (Date.parse(previous.updatedAt) || 0) + 1)).toISOString();
    state.settings.watermarks[key] = next;
    state.settings.updatedAt = next.updatedAt;
    if (!saveState()) {
      state.settings.watermarks[key] = previous;
      state.settings.updatedAt = previousUpdatedAt;
      return;
    }
    showView('settings', { syncDrive: false });
    showToast('Watermark updated. Wait for Google Drive to finish saving.');
  } catch (error) {
    showToast(`Could not save watermark. ${error instanceof Error ? error.message : 'The image could not be loaded.'}`, true);
  }
}

function saveDocumentTemplates(form) {
  if (!hasPermission('settings.edit') || !driveHistoryReady || !navigator.onLine || replacingHistory || driveSyncInProgress) {
    return showToast(storageCopy('Connect to Google Drive as an Admin and wait for sync before saving templates.', 'Connect as an Admin and wait for saving before changing templates.', 'Templates are unavailable while the demo cannot save changes.'), true);
  }
  const values = new FormData(form);
  const keys = ['quotationTemplate', 'invoiceTemplate'];
  const templates = {};
  try {
    for (const key of keys) {
      const section = form.querySelector(`[data-template-section="${key}"]`);
      const shown = values.getAll(`${key}-shown`);
      const customFields = [...section.querySelectorAll('[data-template-field]')].map((row) => ({
        label: row.querySelector('[name="label"]').value.trim(),
        value: row.querySelector('[name="value"]').value.trim()
      }));
      templates[key] = normalizeDocumentTemplate({
        style: values.get(`${key}-style`),
        hiddenFields: DOCUMENT_TEMPLATE_FIELDS.filter(([id]) => !shown.includes(id)).map(([id]) => id),
        customFields, updatedAt: state.settings[key].updatedAt
      });
    }
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'Could not save document templates.', true);
  }
  const previous = Object.fromEntries(keys.map((key) => [key, state.settings[key]]));
  const previousUpdatedAt = state.settings.updatedAt;
  for (const key of keys) {
    if (JSON.stringify(templates[key]) === JSON.stringify(previous[key])) continue;
    templates[key].updatedAt = new Date(Math.max(Date.now(), (Date.parse(previous[key].updatedAt) || 0) + 1)).toISOString();
    state.settings[key] = templates[key];
  }
  if (keys.every((key) => state.settings[key] === previous[key])) return showToast('Document templates are unchanged.');
  state.settings.updatedAt = new Date().toISOString();
  if (!saveState()) {
    for (const key of keys) state.settings[key] = previous[key];
    state.settings.updatedAt = previousUpdatedAt;
    return;
  }
  showView('settings', { syncDrive: false });
  showToast('Templates updated. Wait for Google Drive to finish saving.');
}

function saveAuthorizedSignature(image, signatureId = '1') {
  if (!hasPermission('settings.edit') || !driveHistoryReady || !navigator.onLine) {
    showToast(storageCopy('Connect to Google Drive as an Admin before changing the signature image.', 'Connect as an Admin before changing the signature image.', 'The signature is unavailable while the demo cannot save changes.'), true);
    return false;
  }
  const signature = SIGNATURE_IMAGES.find((entry) => entry.id === signatureId);
  if (!signature) {
    showToast('The selected signature image is unavailable.', true);
    return false;
  }
  const previous = state.settings[signature.imageField];
  const previousUpdatedAt = state.settings.updatedAt;
  const previousSignatureUpdatedAt = state.settings[signature.updatedField];
  state.settings[signature.imageField] = image;
  state.settings.updatedAt = new Date().toISOString();
  state.settings[signature.updatedField] = new Date(Math.max(Date.now(), (Date.parse(previousSignatureUpdatedAt) || 0) + 1)).toISOString();
  if (!saveState()) {
    state.settings[signature.imageField] = previous;
    state.settings.updatedAt = previousUpdatedAt;
    state.settings[signature.updatedField] = previousSignatureUpdatedAt;
    return false;
  }
  showView('settings', { syncDrive: false });
  showToast(image ? 'Signature updated. Wait for Google Drive to finish saving.' : 'Signature removed. Wait for Google Drive to finish saving.');
  return true;
}

async function readDocumentImage(file, maxDimension = 0) {
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('The image could not be read.'));
    reader.onabort = () => reject(new Error('Reading the image was cancelled.'));
    reader.readAsDataURL(file);
  });
  const image = new Image();
  image.src = data;
  await image.decode();
  if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth > 4096 || image.naturalHeight > 4096) {
    throw new Error('Image dimensions must be between 1 and 4096 pixels.');
  }
  if (!maxDimension) return data;
  const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const resized = canvas.toDataURL('image/jpeg', 0.85);
  return resized.length < data.length ? resized : data;
}

async function uploadAuthorizedSignature(file, signatureId = '1') {
  if (!hasPermission('settings.edit') || !driveHistoryReady || !navigator.onLine) {
    showToast(storageCopy('Connect to Google Drive as an Admin before changing the signature image.', 'Connect as an Admin before changing the signature image.', 'The signature is unavailable while the demo cannot save changes.'), true);
    return;
  }
  if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size === 0 || file.size > SIGNATURE_IMAGE_LIMIT) {
    showToast('Choose a PNG, JPEG or WebP image no larger than 512 KB.', true);
    return;
  }
  const signature = SIGNATURE_IMAGES.find((entry) => entry.id === signatureId);
  if (!signature) {
    showToast('The selected signature image is unavailable.', true);
    return;
  }
  const workspace = state;
  const account = driveAccountEmail;
  const previousRevision = state.settings[signature.updatedField];
  try {
    const data = await readDocumentImage(file);
    if (state !== workspace || driveAccountEmail !== account || !driveHistoryReady || !navigator.onLine
      || state.settings[signature.updatedField] !== previousRevision) {
      throw new Error('The workspace or signature changed while the image was loading. Reconnect and try again.');
    }
    saveAuthorizedSignature(data, signatureId);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'The image could not be loaded.';
    showToast(`Could not update the signature image. ${detail}`, true);
  }
}

function saveQuotationQrCode(code, image) {
  if (!hasPermission('settings.edit') || !driveHistoryReady || !navigator.onLine) {
    showToast(storageCopy('Connect to Google Drive as an Admin before changing QR codes.', 'Connect as an Admin before changing QR codes.', 'QR codes are unavailable while the demo cannot save changes.'), true);
    return false;
  }
  const previous = state.settings[code.imageField];
  const previousRevision = state.settings[code.updatedField];
  const previousUpdatedAt = state.settings.updatedAt;
  state.settings[code.imageField] = image;
  state.settings.updatedAt = new Date(Math.max(Date.now(), (Date.parse(previousRevision) || 0) + 1)).toISOString();
  state.settings[code.updatedField] = state.settings.updatedAt;
  if (!saveState()) {
    state.settings[code.imageField] = previous;
    state.settings[code.updatedField] = previousRevision;
    state.settings.updatedAt = previousUpdatedAt;
    return false;
  }
  showView('settings', { syncDrive: false });
  showToast(`${code.label} QR code ${image ? 'updated' : 'removed'}. ${storageCopy('Wait for Google Drive to finish saving.', 'Wait for the cloud save to finish.', 'Changes stay in this demo tab.')}`);
  return true;
}

async function uploadQuotationQrCode(code, file) {
  if (!hasPermission('settings.edit') || !driveHistoryReady || !navigator.onLine) {
    showToast(storageCopy('Connect to Google Drive as an Admin before changing QR codes.', 'Connect as an Admin before changing QR codes.', 'QR codes are unavailable while the demo cannot save changes.'), true);
    return;
  }
  if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size === 0 || file.size > SIGNATURE_IMAGE_LIMIT) {
    showToast('Choose a PNG, JPEG or WebP image no larger than 512 KB.', true);
    return;
  }
  const workspace = state;
  const account = driveAccountEmail;
  const previousRevision = state.settings[code.updatedField];
  try {
    const data = await readDocumentImage(file);
    if (state !== workspace || driveAccountEmail !== account || !driveHistoryReady || !navigator.onLine
      || state.settings[code.updatedField] !== previousRevision) {
      throw new Error('The workspace or QR code changed while the image was loading. Reconnect and try again.');
    }
    saveQuotationQrCode(code, data);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'The image could not be loaded.';
    showToast(`Could not update the ${code.label} QR code. ${detail}`, true);
  }
}

function saveTermsImage(image) {
  if (!hasPermission('settings.edit') || !driveHistoryReady || !navigator.onLine || replacingHistory || driveSyncInProgress) {
    showToast('Connect as an Admin and wait for sync before changing the terms image.', true);
    return false;
  }
  const previous = state.settings.termsImage;
  const revision = state.settings.termsImageUpdatedAt;
  const updatedAt = state.settings.updatedAt;
  state.settings.termsImage = image;
  state.settings.termsImageUpdatedAt = new Date(Math.max(Date.now(), (Date.parse(revision) || 0) + 1)).toISOString();
  state.settings.updatedAt = state.settings.termsImageUpdatedAt;
  if (!saveState()) {
    state.settings.termsImage = previous;
    state.settings.termsImageUpdatedAt = revision;
    state.settings.updatedAt = updatedAt;
    return false;
  }
  showView('settings', { syncDrive: false });
  showToast(`Terms image ${image ? 'updated' : 'removed'}. Wait for the workspace save to finish.`);
  return true;
}

async function uploadTermsImage(file) {
  if (!hasPermission('settings.edit') || !driveHistoryReady || !navigator.onLine || replacingHistory || driveSyncInProgress) {
    return showToast('Connect as an Admin and wait for sync before changing the terms image.', true);
  }
  if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || !file.size || file.size > SIGNATURE_IMAGE_LIMIT) {
    return showToast('Choose a PNG, JPEG or WebP image no larger than 512 KB.', true);
  }
  const workspace = state;
  const account = driveAccountEmail;
  const revision = state.settings.termsImageUpdatedAt;
  try {
    const image = await readDocumentImage(file);
    if (state !== workspace || driveAccountEmail !== account || !driveHistoryReady || !navigator.onLine
      || replacingHistory || driveSyncInProgress || state.settings.termsImageUpdatedAt !== revision) {
      throw new Error('The workspace or image changed while loading. Reconnect and try again.');
    }
    saveTermsImage(image);
  } catch (error) {
    showToast(`Could not update the terms image. ${error instanceof Error ? error.message : 'The image could not be loaded.'}`, true);
  }
}

function renderCatalogRow(item, editable) {
  const editing = editable && editingCatalogItemId === item.id;
  const packagePrices = state.settings.packages.map((entry) => {
    const rate = Math.max(0, Number(item.rates?.[entry.id]) || 0);
    return `
      <label class="field-group"><span class="field-label" hidden>${escapeHtml(entry.name)} price</span>
        <input class="form-control" type="number" data-library-rate="${escapeHtml(item.id)}" data-package-id="${escapeHtml(entry.id)}" min="${rateStepBase(rate)}" step="100" value="${escapeHtml(rate)}" aria-label="${escapeHtml(item.name || 'Line item')} ${escapeHtml(entry.name)} price per square foot" inputmode="decimal" ${editing ? '' : 'readonly'}>
      </label>`;
  }).join('');

  return `
    <div class="catalog-item-row" data-catalog-row="${escapeHtml(item.id)}">
      <label class="field-group"><span class="field-label" hidden>Line item name</span><input class="form-control" data-library-field="name" data-library-id="${escapeHtml(item.id)}" value="${escapeHtml(item.name)}" placeholder="Line item name" maxlength="120" aria-label="Line item name" ${editing ? '' : 'readonly'}></label>
      <label class="field-group"><span class="field-label" hidden>Description</span><input class="form-control" data-library-field="description" data-library-id="${escapeHtml(item.id)}" value="${escapeHtml(item.description)}" placeholder="Room or detail" maxlength="160" aria-label="Line item description" ${editing ? '' : 'readonly'}></label>
      ${packagePrices}
      ${editable ? `<div class="catalog-row-actions">
        <button class="button button-secondary button-small" type="button" data-action="${editing ? 'done-catalog-item' : 'edit-catalog-item'}" data-catalog-id="${escapeHtml(item.id)}">${editing ? 'Done' : 'Edit'}</button>
        <button class="icon-button icon-button-danger catalog-remove" type="button" data-action="remove-catalog-item" data-catalog-id="${escapeHtml(item.id)}" aria-label="Remove ${escapeHtml(item.name || 'line item')}">×</button>
      </div>` : ''}
    </div>
  `;
}

function renderPackageFinishOptionSettings(entry) {
  const options = Array.isArray(entry.finishOptions) ? entry.finishOptions : packageFinishOptions(entry);
  return `<div class="package-finish-settings">
    <span class="field-label">Materials &amp; finish combinations</span>
    <span class="field-help">Add a name and a description for the materials and hardware in each combination.</span>
    <div class="package-finish-option-list">
      ${options.length ? options.map((option, index) => `
        <div class="package-finish-option-row">
          <input class="form-control" data-package-finish-option-name="${index}" data-package-id="${escapeHtml(entry.id)}" value="${escapeHtml(typeof option === 'string' ? option : option.name)}" maxlength="180" placeholder="Combination name (e.g. Greenply · Hettich)" aria-label="${escapeHtml(entry.name)} finish option name ${index + 1}">
          <button class="icon-button icon-button-danger" type="button" data-action="remove-package-finish-option" data-package-id="${escapeHtml(entry.id)}" data-option-index="${index}" aria-label="Remove ${escapeHtml(entry.name)} finish option ${index + 1}" title="Remove option">×</button>
          <textarea class="form-control package-finish-option-description" data-package-finish-option-description="${index}" data-package-id="${escapeHtml(entry.id)}" maxlength="1200" rows="2" placeholder="e.g. Hettich hinges, PVC oak finish, POP, Jindal channels..." aria-label="${escapeHtml(entry.name)} finish option description ${index + 1}">${escapeHtml(typeof option === 'object' && option !== null ? option.description : '')}</textarea>
        </div>
      `).join('') : '<p class="field-help">No combinations configured yet.</p>'}
    </div>
    <button class="button button-secondary button-small" type="button" data-action="add-package-finish-option" data-package-id="${escapeHtml(entry.id)}">+ Add combination</button>
  </div>`;
}

const SETTINGS_PAGES = [
  ['studio', 'Studio'], ['defaults', 'Quotation defaults'], ['packages', 'Material packages'],
  ['terms', 'Terms & conditions'], ['templates', 'Document templates'], ['library', 'Line item library'], ['sales', 'Sales executives'],
  ['lead-pipeline', 'Lead pipeline'], ['project-milestones', 'Projects'], ['invoice-team', 'Invoice'], ['bookkeeping', 'Bookkeeping'], ['vendors', 'Vendors'], ['expense-categories', 'Ledger accounts'], ['watermarks', 'PDF watermarks'],
  ['roles', 'Roles & permissions'], ['drive', 'Google Drive'], ['activity', 'Activity log'], ['sample', 'Workspace data']
];

function renderSettings() {
  const settings = state.settings;
  const driveUnavailable = !driveHistoryReady || !navigator.onLine;
  const currentEmail = driveAccountEmail.toLocaleLowerCase();
  const roleOptions = (selectedRole) => ROLE_DEFINITIONS.map((role) =>
    `<option value="${role.id}" ${selectedRole === role.id ? 'selected' : ''}>${escapeHtml(role.name)}</option>`
  ).join('');
  const currencyOptions = CURRENCY_OPTIONS.map(([code, label]) =>
    `<option value="${code}" ${settings.currency === code ? 'selected' : ''}>${label}</option>`
  ).join('');

  return `
    ${driveUnavailable ? `<p class="cloud-migration-note" role="status">${storageCopy('Settings are available while Google Drive is disconnected. Changes are saved in this browser and will sync when you connect. Quotations, leads and projects remain unavailable until then.', 'The cloud workspace is unavailable. Reconnect before making changes.', 'The demo cannot save changes in this tab.')}</p>` : ''}
    <div class="page-heading">
      <div><p class="eyebrow">Workspace configuration</p><h1>Settings</h1><p>Choose a section to manage its settings.</p></div>
    </div>
    <nav class="settings-nav" aria-label="Settings sections">
      ${SETTINGS_PAGES.filter(([id]) => (id !== 'bookkeeping' || hasPermission('view.accounting'))
        && (id !== 'project-files-drive' || window.quoteStudioCanConfigureProjectFiles?.())
        && (id !== 'site-photo-categories' || window.quoteStudioCanConfigureSitePhotos?.())
        && (id !== 'whatsapp-business' || window.quoteStudioCanConfigureWhatsApp?.())
        && (!window.quoteStudioWebEnabled || (id !== 'drive' && (!['roles','users'].includes(id) || (!window.quoteStudioDemoEnabled && currentRole() === 'admin'))))).map(([id, label]) => `<button class="button ${settingsPage === id ? 'button-primary' : 'button-secondary'}" type="button" data-action="settings-section" data-settings-page="${id}" ${settingsPage === id ? 'aria-current="page"' : ''}>${escapeHtml(label)}</button>`).join('')}
    </nav>
    ${settingsPage === 'library' ? renderCatalog() : ''}
    ${settingsPage === 'templates' ? renderDocumentTemplateSettings() : ''}
    ${settingsPage === 'watermarks' ? renderWatermarkSettings() : ''}
    ${settingsPage === 'project-milestones' ? renderProjectMilestoneSettings() : ''}
    ${settingsPage === 'invoice-team' ? renderInvoiceTeamSettings() : ''}
    ${settingsPage === 'invoice-team' ? renderInvoiceProcessSettings() : ''}
    ${settingsPage === 'bookkeeping' ? renderBookkeepingOpeningBalances() + renderBookkeepingSampleCard() : ''}
    ${settingsPage === 'vendors' ? renderVendorSettings() : ''}
    ${settingsPage === 'expense-categories' ? renderExpenseCategorySettings() : ''}
    <div class="settings-layout">
      <div class="settings-column">
        <section class="section-card" data-settings-panel ${settingsPage === 'studio' ? '' : 'hidden'}>
          <div class="section-card-heading"><div><h2>Your studio</h2><p>These details are printed on every quotation.</p></div></div>
          <div class="section-card-body">
            <div class="form-grid">
              <label class="field-group form-span-2"><span class="field-label">Business name</span><input class="form-control" data-setting-field="companyName" value="${escapeHtml(settings.companyName)}" maxlength="120"></label>
              <label class="field-group"><span class="field-label">Email</span><input class="form-control" type="email" data-setting-field="companyEmail" value="${escapeHtml(settings.companyEmail)}" maxlength="180"></label>
              <label class="field-group"><span class="field-label">Phone numbers</span><input class="form-control" type="text" pattern="[0-9]{10}(, *[0-9]{10})*" title="Enter 10 digits per number, separated by commas" data-setting-field="companyPhone" value="${escapeHtml(settings.companyPhone)}"><span class="field-help">Optional; enter 10 digits per number, separated by commas (e.g. 9876543210, 9876543211).</span></label>
              <label class="field-group form-span-2"><span class="field-label">Studio address</span><input class="form-control" data-setting-field="companyAddress" value="${escapeHtml(settings.companyAddress)}" maxlength="220"></label>
            </div>
            <div class="signature-settings">
              <h3>Authorized signature and stamp</h3>
              <p class="field-help">Image 1 is used by default on quotations, invoices and payment statements. Choose image 2 when editing an invoice. These are visible images, not certificate-based digital signatures. ${storageCopy('Anyone with access to the shared Drive backup can copy them.', 'Anyone with access to the workspace data can copy them.', 'Anyone with access to this demo tab can copy them.')}</p>
              ${SIGNATURE_IMAGES.map((signature) => `<div class="field-group">
                <strong>Image ${signature.id}${signature.id === '1' ? ' (default)' : ''}</strong>
                ${settings[signature.imageField] ? `<img class="signature-settings-preview" src="${escapeHtml(settings[signature.imageField])}" alt="Authorized signature and stamp image ${signature.id}">` : '<span class="field-help">No image uploaded.</span>'}
                <label class="field-group"><span class="field-label">Choose combined signature and stamp image ${signature.id}</span><input class="form-control" data-signature-input="${signature.id}" type="file" accept="image/png,image/jpeg,image/webp" ${driveUnavailable ? 'disabled' : ''}></label>
                ${settings[signature.imageField] ? `<button class="button button-secondary button-small" type="button" data-action="remove-authorized-signature" data-signature-id="${signature.id}" ${driveUnavailable ? 'disabled' : ''}>Remove image ${signature.id}</button>` : ''}
              </div>`).join('')}
              <p class="field-help">PNG, JPEG or WebP up to 512 KB each. ${storageCopy('Connect to Drive to change them.', 'Connect to the workspace to change them.', 'Changes stay in this demo tab.')}</p>
              <p class="field-help">Changes affect future exports, including older documents.</p>
            </div>
            <div class="signature-settings">
              <h3>Quotation footer QR codes</h3>
              <p class="field-help">Upload your Instagram and Google Maps QR code images. They appear only on quotations, including future exports of older quotations. Use clear, high-contrast codes with a white border, and scan the exported PDF to check them.</p>
              <div class="quotation-qr-settings">
                ${QUOTATION_QR_CODES.map((code) => `<div class="quotation-qr-setting">
                  <strong>${escapeHtml(code.label)}</strong>
                  ${settings[code.imageField] ? `<img class="quotation-qr-preview" src="${escapeHtml(settings[code.imageField])}" alt="Current ${escapeHtml(code.label)} QR code">` : '<span class="field-help">No image uploaded.</span>'}
                  <label class="field-group"><span class="field-label">Upload ${escapeHtml(code.label)} QR code</span><input class="form-control" type="file" data-quotation-qr-input="${code.id}" accept="image/png,image/jpeg,image/webp" ${driveUnavailable ? 'disabled' : ''}></label>
                  ${settings[code.imageField] ? `<button class="button button-secondary button-small" type="button" data-action="remove-quotation-qr" data-qr-id="${code.id}" ${driveUnavailable ? 'disabled' : ''}>Remove ${escapeHtml(code.label)} QR code</button>` : ''}
                </div>`).join('')}
              </div>
              <p class="field-help">PNG, JPEG or WebP up to 512 KB each. ${storageCopy('Connect as Admin to change them and wait for Google Drive to finish saving.', 'Connect as Admin to change them and wait for the cloud save to finish.', 'Changes stay in this demo tab.')}</p>
            </div>
          </div>
        </section>

        <section class="section-card" data-settings-panel ${settingsPage === 'packages' ? '' : 'hidden'}>
          <div class="section-card-heading"><div><h2>Material packages</h2><p>Configure the complete material combinations available in each package.</p></div><button class="button button-secondary button-small" type="button" data-action="add-package">+ Add a package</button></div>
          <div class="section-card-body">
            ${settings.packages.map((entry) => `
              <div class="package-setting-card" data-package-setting="${escapeHtml(entry.id)}">
                <label class="field-group"><span class="field-label">Package name</span><input class="form-control" data-package-field="name" data-package-id="${escapeHtml(entry.id)}" value="${escapeHtml(entry.name)}" maxlength="35" placeholder="e.g. Gold"></label>
                ${renderPackageFinishOptionSettings(entry)}
                <button class="icon-button icon-button-danger" type="button" data-action="remove-package" data-package-id="${escapeHtml(entry.id)}" aria-label="Remove ${escapeHtml(entry.name)} package" title="Remove package" ${settings.packages.length <= 1 ? 'disabled' : ''}>×</button>
              </div>
            `).join('')}
            <p class="field-help">Each quote can select one complete combination per package. New quote lines copy all package rates from the library and remain editable.</p>
          </div>
        </section>

        <section class="section-card" data-settings-panel ${settingsPage === 'terms' ? '' : 'hidden'}>
          <div class="section-card-heading"><div><h2>Terms &amp; conditions</h2><p>Format the terms used on all quotation and invoice PDFs.</p></div></div>
          <div class="section-card-body">
            <div class="field-group">
              <span class="field-label" id="termsEditorLabel">Terms and conditions</span>
              <div class="terms-toolbar" role="toolbar" aria-label="Terms formatting">
                <button type="button" data-terms-command="bold" title="Bold" aria-label="Bold" ${hasPermission('settings.edit') ? '' : 'disabled'}><strong>B</strong></button>
                <button type="button" data-terms-command="italic" title="Italic" aria-label="Italic" ${hasPermission('settings.edit') ? '' : 'disabled'}><em>I</em></button>
                <button type="button" data-terms-command="underline" title="Underline" aria-label="Underline" ${hasPermission('settings.edit') ? '' : 'disabled'}><u>U</u></button>
                <button type="button" data-terms-command="insertUnorderedList" title="Bullet list" aria-label="Bullet list" ${hasPermission('settings.edit') ? '' : 'disabled'}>• List</button>
                <button type="button" data-terms-command="insertOrderedList" title="Numbered list" aria-label="Numbered list" ${hasPermission('settings.edit') ? '' : 'disabled'}>1. List</button>
                <label class="terms-color">Text color <input type="color" data-terms-color value="#000000" aria-label="Text color" ${hasPermission('settings.edit') ? '' : 'disabled'}></label>
              </div>
              <div id="termsEditor" class="form-control terms-editor" contenteditable="${hasPermission('settings.edit') ? 'true' : 'false'}" role="textbox" aria-multiline="true" aria-labelledby="termsEditorLabel">${currentTermsHtml()}</div>
              <span class="field-help">Select text to format it. Up to 8,000 characters; pasted text is unformatted. Future quotation and invoice exports use these current terms, including for approved or older documents. Existing PDFs and saved historical terms do not change.</span>
            </div>
            <div class="field-group field-grid-gap">
              <span class="field-label">Image after terms</span>
              ${settings.termsImage ? `<img class="signature-settings-preview" src="${escapeHtml(settings.termsImage)}" alt="Current terms illustration">` : '<span class="field-help">No image uploaded.</span>'}
              <label class="field-group"><span class="field-label">Upload image</span><input class="form-control" type="file" data-terms-image-input accept="image/png,image/jpeg,image/webp" ${driveUnavailable ? 'disabled' : ''}></label>
              ${settings.termsImage ? `<button class="button button-secondary button-small" type="button" data-action="remove-terms-image" ${driveUnavailable ? 'disabled' : ''}>Remove image</button>` : ''}
              <span class="field-help">PNG, JPEG or WebP up to 512 KB. Future quotation and invoice exports use the current image; historical snapshot previews do not include it.</span>
            </div>
          </div>
        </section>
      </div>

      <div class="settings-column">
        <section class="section-card" data-settings-panel ${settingsPage === 'defaults' ? '' : 'hidden'}>
          <div class="section-card-heading"><div><h2>Quotation defaults</h2><p>A sensible start for each new client.</p></div></div>
          <div class="section-card-body">
            <div class="field-group"><label class="field-label" for="settingCurrency">Currency</label><select class="form-control" id="settingCurrency" data-setting-field="currency">${currencyOptions}</select></div>
            <div class="form-grid field-grid-gap">
              <label class="field-group"><span class="field-label">Valid for (days)</span><input class="form-control" type="number" data-setting-field="defaultValidity" min="1" max="365" value="${escapeHtml(settings.defaultValidity)}"></label>
              <label class="field-group"><span class="field-label">Default tax (%)</span><input class="form-control" type="number" data-setting-field="defaultTax" min="0" max="100" step="any" value="${escapeHtml(settings.defaultTax)}"></label>
            </div>
            <p class="field-help">You can change the validity and tax on each individual quotation before printing.</p>
          </div>
        </section>

        <section class="section-card" data-settings-panel ${settingsPage === 'sales' ? '' : 'hidden'}>
          <div class="section-card-heading"><div><h2>Sales executives</h2><p>Manage the people who can be assigned as the lead generator.</p></div></div>
          <div class="section-card-body">
            <form id="salesExecutiveForm" class="sales-executive-add">
              ${personNameField('Executive name', '', 'name="executiveName" maxlength="80" placeholder="e.g. Alex Kumar"')}
              <button class="button button-secondary" type="submit">Add executive</button>
            </form>
            <div class="sales-executive-list">
              ${settings.salesExecutives.length ? settings.salesExecutives.map((name, index) => `
                <div class="sales-executive-row">
                  ${personNameField('Sales executive', name, `data-sales-executive-index="${index}" maxlength="80"`, `data-sales-executive-title="${index}"`)}
                  <button class="icon-button icon-button-danger" type="button" data-action="remove-sales-executive" data-sales-executive-index="${index}" aria-label="Remove ${escapeHtml(name)}" title="Remove executive">×</button>
                </div>
              `).join('') : '<p class="field-help">No sales executives added yet.</p>'}
            </div>
          </div>
        </section>

        <section class="section-card" data-settings-panel ${settingsPage === 'lead-pipeline' ? '' : 'hidden'}>
          <div class="section-card-heading"><div><h2>Lead pipeline stages</h2><p>Add stages to track your sales process. Converted and Lost retain their existing behavior.</p></div></div>
          <div class="section-card-body">
            <form id="leadStageForm" class="sales-executive-add">
              <label class="field-group"><span class="field-label">Stage name</span><input class="form-control" name="stageName" maxlength="80" required placeholder="e.g. Site visit"></label>
              <button class="button button-secondary" type="submit">Add stage</button>
            </form>
            <p class="field-help">New stages appear before Converted and Lost. Deleting a stage moves its leads to New. New, Converted and Lost cannot be deleted.</p>
            <div class="sales-executive-list">${leadStages(settings).map(([id, label]) => `
              <div class="sales-executive-row"><span>${escapeHtml(label)}</span>
                ${['new', 'converted', 'lost'].includes(id) ? '' : `<button class="icon-button icon-button-danger" type="button" data-action="remove-lead-stage" data-lead-stage-id="${escapeHtml(id)}" aria-label="Delete stage ${escapeHtml(label)}" title="Delete stage">×</button>`}
              </div>`).join('')}</div>
          </div>
        </section>

        ${!window.quoteStudioWebEnabled ? `<section class="section-card" data-settings-panel ${settingsPage === 'roles' ? '' : 'hidden'}>
          <div class="section-card-heading"><div><h2>Roles &amp; permissions</h2><p>Assign a role to each person’s Google account email.</p></div></div>
          <div class="section-card-body">
            <div class="role-definition-list">${ROLE_DEFINITIONS.map((role) =>
              `<div class="role-definition"><strong>${escapeHtml(role.name)}</strong><span>${escapeHtml(role.description)}</span></div>`
            ).join('')}</div>
            <p class="field-help">Signed in: ${escapeHtml(driveAccountEmail || 'Connect Google Drive first')} · Your role: ${escapeHtml(ROLE_DEFINITIONS.find((role) => role.id === currentRole())?.name || 'Viewer')}</p>
            <form id="roleAssignmentForm" class="role-assignment-form">
              <label class="field-group"><span class="field-label">Google account email</span><input class="form-control" name="roleEmail" type="email" required maxlength="254" placeholder="person@example.com"></label>
              <label class="field-group"><span class="field-label">Role</span><select class="form-control" name="role">${roleOptions('sales')}</select></label>
              <button class="button button-secondary" type="submit" ${driveAccountEmail ? '' : 'disabled'}>Assign role</button>
            </form>
            <div class="role-assignment-list">
              ${settings.roleAssignments.length ? settings.roleAssignments.map((assignment) => `
                <div class="role-assignment-row">
                  <span>${escapeHtml(assignment.email)}${assignment.email === currentEmail ? ' (you)' : ''}</span>
                  <select class="form-control" data-role-assignment-email="${escapeHtml(assignment.email)}" aria-label="Role for ${escapeHtml(assignment.email)}" ${assignment.email === currentEmail ? 'disabled' : ''}>${roleOptions(assignment.role)}</select>
                  <button class="icon-button icon-button-danger" type="button" data-action="remove-role-assignment" data-role-email="${escapeHtml(assignment.email)}" aria-label="Remove role for ${escapeHtml(assignment.email)}" ${assignment.email === currentEmail ? 'disabled' : ''}>×</button>
                </div>
              `).join('') : '<p class="field-help">No explicit assignments yet. The connected Google account has Admin access until roles are configured.</p>'}
            </div>
            <p class="field-help role-security-note">These roles control the app interface only. Anyone with access to the shared Drive file can still access or change its data; use Google Drive sharing permissions to control who can open the workspace.</p>
          </div>
        </section>

        <section class="section-card" data-settings-panel ${settingsPage === 'drive' ? '' : 'hidden'}>
          <div class="section-card-heading"><div><h2>Google Drive</h2><p>Your quotation, invoice, accounting, lead and project history is stored in Drive and saved automatically.</p></div></div>
          <div class="section-card-body">
            <label class="field-group">
              <span class="field-label">Google OAuth ${hasDesktopGoogleDriveAuth ? 'Desktop' : 'Web'} Client ID</span>
              <input class="form-control" type="text" data-setting-field="googleDriveClientId" value="${escapeHtml(settings.googleDriveClientId)}" placeholder="000000000000-abc123.apps.googleusercontent.com" maxlength="220" autocomplete="off" spellcheck="false">
              <span class="field-help">${hasDesktopGoogleDriveAuth
                ? 'Create a Google Cloud OAuth client ID with application type Desktop app and enable the Google Drive API. Do not paste an account password or client secret here.'
                : 'Create a Google Cloud Web application OAuth client ID and add http://127.0.0.1:49583 as an authorized JavaScript origin. Enable the Google Drive API. Do not paste an account password or client secret here.'}</span>
            </label>
            <p class="field-help">${driveHistoryReady && driveAccountEmail
              ? `Connected as ${escapeHtml(driveAccountEmail)}. Changes are saved to Drive automatically.`
              : hasDesktopGoogleDriveAuth
                ? 'After your first authorization, Quote Studio reconnects to Google Drive automatically when it launches.'
                : 'Connect to Google Drive after launch. Google can reuse your previously authorized account.'}</p>
            ${driveConnectionError ? `<div class="drive-connection-error" role="alert"><strong>Google Drive connection failed</strong><p>${escapeHtml(driveConnectionError)}</p></div>` : ''}
            <div class="editor-add-actions editor-add-actions-tight field-grid-gap">
              <button class="button button-secondary" type="button" data-action="sync-drive">${driveAccountEmail ? 'Reconnect &amp; sync Drive' : 'Connect Google Drive'}</button>
              <button class="button" type="button" data-action="change-drive-account">Change Google account</button>
              <button class="button" type="button" data-action="upload-drive-pdf">Upload exported PDF</button>
              ${driveFolderUrl ? `<a class="button" href="${escapeHtml(driveFolderUrl)}" target="_blank" rel="noopener noreferrer">Open Drive folder</a>` : ''}
              <input type="file" id="pdfUploadInput" accept="application/pdf,.pdf" multiple hidden>
            </div>
            <p class="field-help">${hasDesktopGoogleDriveAuth
              ? 'Quotes, invoices, accounting entries, leads and the quotation settings they depend on are stored in the “La Casa Quote Studio” Drive folder. The refresh credential is encrypted by your operating system and stays on this computer. Share the Drive folder if other people should have access.'
              : 'Quotes, invoices, accounting entries, leads and the quotation settings they depend on are stored in the “La Casa Quote Studio” Drive folder. App preferences and the public OAuth client ID are also kept in this browser. Share that Drive folder if other people should have access.'}</p>
          </div>
        </section>` : ''}

        <section class="section-card" data-settings-panel ${settingsPage === 'activity' ? '' : 'hidden'}>
          <div class="section-card-heading"><div><h2>Activity log</h2><p>Recent quotation and cashbook changes.</p></div></div>
          <div class="section-card-body">
            ${(Array.isArray(state.activityLog) ? state.activityLog : []).length
              ? `<div>${state.activityLog.slice(0, 20).map((entry) =>
                  `<div class="field-help" style="margin-bottom:10px"><strong>${escapeHtml(entry.actor || entry.actorEmail || 'Unknown account')}</strong> ${escapeHtml(entry.action)} ${escapeHtml(entry.label || entry.entityType)}<br>${escapeHtml(formatActivityDate(entry.at))}${entry.actorEmail ? ` · ${escapeHtml(entry.actorEmail)}` : ''}</div>`
                ).join('')}</div>`
              : '<p class="field-help">Quotation and cashbook activity will appear here.</p>'}
          </div>
        </section>

        ${window.quoteStudioDemoEnabled ? `<section class="section-card" data-settings-panel ${settingsPage === 'sample' ? '' : 'hidden'}>
          <div class="section-card-heading"><div><h2>Isolated test workspace</h2><p>Changes apply only to this browser tab.</p></div></div>
          <div class="section-card-body">
            <p>Reset to an empty workspace, including settings, library items, numbering and drafts, or replace the demo with fresh fictional examples. Neither action affects your real workspace.</p>
            <div class="accounting-form-actions">
              <button class="button button-danger" type="button" data-demo-action="reset">Reset demo to empty</button>
              <button class="button button-secondary" type="button" data-demo-action="samples">Load fictional sample data</button>
            </div>
          </div>
        </section>` : ''}

        ${!window.quoteStudioDemoEnabled ? `<section class="section-card" data-settings-panel ${settingsPage === 'sample' ? '' : 'hidden'}>
          <div class="section-card-heading"><div><h2>Reset bookkeeping</h2><p>Admin only · cannot be undone in the app</p></div></div>
          <div class="section-card-body">
            <p>Remove bookkeeping opening balances, account assignments, expenses, bills, transfers and owner entries. Invoices and their payments, as well as legacy accounting records, remain unchanged. Invoice payments can appear again after bookkeeping is set up.</p>
            <p>Back up your workspace and close other sessions first. Older versions can restore removed bookkeeping records.</p>
            ${driveHistoryReady && navigator.onLine && hasPermission('settings.edit') && state.bookkeeping ? '<button class="button button-secondary" type="button" data-action="reset-bookkeeping">Reset bookkeeping</button>' : '<p class="field-help">Connect as an Admin and set up bookkeeping to use this option.</p>'}
          </div>
        </section>

        <section class="section-card" data-settings-panel ${settingsPage === 'sample' && !window.quoteStudioDemoEnabled ? '' : 'hidden'}>
          <div class="section-card-heading"><div><h2>Start with empty business history</h2><p>Admin only · destructive workspace-wide operation</p></div></div>
          <div class="section-card-body">
            <p>Remove all customers, quotations, invoices and payments, leads, projects, factory inventory, cashbook and ledger records, vendors, legacy HR records and activity. Settings, templates, the line item library and numbering sequences are kept. The financial ledger will be inactive.</p>
            <p>${storageCopy('Back up your workspace first. Close all other installations and update them before reconnecting. Older versions can restore deleted history; Drive writes are not transactional. Existing exported files and old Drive file versions are not deleted.', 'Back up your workspace first. Close other sessions before continuing. Existing exported files are not deleted.', '')}</p>
            ${driveHistoryReady && navigator.onLine && hasPermission('settings.edit') ? '<button class="button button-secondary" type="button" data-action="clear-workspace-history">Clear business history</button>' : `<p class="field-help">${storageCopy('Connect to Google Drive as an Admin to clear history.', 'Connect as an Admin to clear history.', '')}</p>`}
          </div>
        </section>

        ${!window.quoteStudioWebEnabled || window.quoteStudioCloudDemo ? `<section class="section-card" data-settings-panel ${settingsPage === 'sample' ? '' : 'hidden'}>
          <div class="section-card-heading"><div><h2>Replace history with sample data</h2><p>Admin only · destructive workspace-wide operation</p></div></div>
          <div class="section-card-body">
            <p>${window.quoteStudioCloudDemo ? 'This replaces the demo workspace, including settings and the line item library, with fictional examples. The real workspace is not affected.' : 'This replaces all customers, quotations, invoices, invoice versions and payments, cashbook entries, the financial ledger and its accounts, vendors and journals, leads, projects and activity with fictional examples for 10 customers. Settings and the line item library are kept.'} ${storageCopy('Existing exported PDFs and Drive file versions are not deleted.', 'Existing exported PDFs are not deleted.', '')}</p>
            <p>${storageCopy('First close Quote Studio on every other computer and update all installations before reconnecting them. Do not edit the workspace concurrently. Older versions can restore removed records; this operation cannot prevent concurrent Drive writes.', 'Back up your workspace and close other sessions before continuing.', '')}</p>
            ${driveHistoryReady && navigator.onLine && hasPermission('settings.edit') ? '<button class="button button-secondary" type="button" data-action="replace-with-sample-data">Replace history with sample data</button>' : `<p class="field-help">${storageCopy('Connect to Google Drive as an Admin to replace history.', 'Connect as an Admin to replace history.', '')}</p>`}
          </div>
        </section>` : ''}` : ''}

        <aside class="tip-card" data-settings-panel ${settingsPage === 'packages' ? '' : 'hidden'}><strong>Your catalogue has a head start</strong><p>The Silver rates in the supplied sample quotation are preloaded. Gold and Platinum prices are left at ₹0 so you can enter your agreed rates before sending a client quote.</p><p class="disclosure">The sample Silver rates are reference examples, not guarantees or recommended prices. Please verify quantities, rates, tax and terms for every project.</p></aside>
      </div>
    </div>
  `;
}

function createQuote(copyQuote = null, customer = null) {
  if (copyQuote?.approvals?.length && !approvedQuoteSnapshot(copyQuote)) {
    showToast('Open the quotation and select the approval snapshot to review before copying.', true);
    return null;
  }
  const sequence = state.nextSequence;
  const packageId = state.settings.packages[0].id;
  const now = new Date().toISOString();
  const actor = currentActor();
  const quote = {
    id: makeId('quote'),
    number: String(sequence).padStart(3, '0'),
    issueDate: localDateString(),
    validityDays: state.settings.defaultValidity,
    customerId: '',
    clientName: '',
    clientPhone: '',
    clientEmail: '',
    clientAddress: '',
    projectName: '',
    packageId,
    presentationPackageId: '',
    packageFinishes: Object.fromEntries(state.settings.packages.map((entry) => [
      entry.id,
      packageFinishOptions(entry)[0]?.id || ''
    ])),
    discountType: 'percent',
    discountPercent: 0,
    discountAmount: 0,
    taxRate: state.settings.defaultTax,
    terms: state.settings.terms,
    status: 'draft',
    createdAt: now,
    createdBy: actor.actor,
    createdByEmail: actor.actorEmail,
    updatedBy: actor.actor,
    updatedByEmail: actor.actorEmail,
    updatedAt: now,
    items: []
  };

  if (copyQuote) {
    quote.quoteGroupId = quoteGroupId(copyQuote);
    const locked = Boolean(copyQuote.approvals?.length);
    copyQuote = approvedQuoteSnapshot(copyQuote) || copyQuote;
    quote.customerId = copyQuote.customerId || '';
    quote.clientName = copyQuote.clientName;
    quote.clientPhone = copyQuote.clientPhone;
    quote.clientEmail = copyQuote.clientEmail;
    quote.clientAddress = copyQuote.clientAddress;
    quote.projectName = copyQuote.projectName;
    quote.packageId = locked && state.settings.packages.some((entry) => entry.id === copyQuote.packageId) ? copyQuote.packageId : packageId;
    quote.presentationPackageId = locked && state.settings.packages.some((entry) => entry.id === copyQuote.presentationPackageId) ? copyQuote.presentationPackageId : '';
    quote.packageFinishes = Object.fromEntries(state.settings.packages.map((entry) => {
      const options = packageFinishOptions(entry);
      const selected = copyQuote.packageFinishes?.[entry.id];
      return [entry.id, options.some((option) => option.id === selected) ? selected : options[0]?.id || ''];
    }));
    quote.discountType = copyQuote.discountType === 'amount' ? 'amount' : 'percent';
    quote.discountPercent = copyQuote.discountPercent;
    quote.discountAmount = copyQuote.discountAmount;
    quote.taxRate = copyQuote.taxRate;
    quote.terms = copyQuote.terms;
    quote.items = copyQuote.items.map((item) => {
      if (item.type === 'header') return { ...item, id: makeId('heading') };
      return { ...item, id: makeId('line') };
    });
  }
  quote.quoteGroupId ||= quote.id;
  quote.approvals = [];
  if (customer) Object.assign(quote, customerDocumentFields(customer));

  state.nextSequence += 1;
  state.quotes.unshift(quote);
  state.currentQuoteId = quote.id;
  addActivity('created', 'quotation', quote.id, `Quotation ${quote.number}${quote.clientName ? ` for ${quote.clientName}` : ''}`);
  saveState();
  showView('builder');
  const firstInput = pageContent.querySelector('[data-quote-field="clientName"]');
  if (firstInput) firstInput.focus();
  return quote;
}

function createPackageQuoteFromProposal(sourceQuote) {
  const packageId = pageContent.querySelector('[data-share-package]')?.value || '';
  const selectedPackage = state.settings.packages.find((entry) => entry.id === packageId);
  if (!selectedPackage) {
    showToast('Choose a valid material package before creating the quotation.', true);
    return;
  }
  if (!validateForPrint(sourceQuote)) return;
  const includeTax = pageContent.querySelector('[data-share-with-tax]')?.checked === true;
  const taxRate = includeTax ? Number(sourceQuote.taxRate) || Number(state.settings.defaultTax) || 0 : 0;
  if (includeTax && taxRate <= 0) {
    showToast('Set a tax rate greater than 0% on this quotation or in Settings before including tax.', true);
    return;
  }
  const quotation = createQuote(sourceQuote);
  quotation.packageId = selectedPackage.id;
  quotation.presentationPackageId = selectedPackage.id;
  quotation.taxRate = taxRate;
  quotation.updatedAt = new Date().toISOString();
  saveState();
  showView('builder');
  showToast(`${selectedPackage.name} quotation ${quotation.number} created${includeTax ? ' with tax' : ' without tax'}.`);
}

function approveQuote(quoteId) {
  let quote = findQuote(quoteId);
  if (!quote) return showToast('This quotation could not be found.', true);
  const approval = quoteGroupApproval(quote);
  if (approval.current?.quoteId === quote.id && !approval.conflict) {
    return showToast('This quotation is already marked final.');
  }
  const differentJob = state.quotes.some((entry) => entry.id !== quote.id && quoteGroupId(entry) === quoteGroupId(quote)
    && ((entry.customerId && quote.customerId && entry.customerId !== quote.customerId)
      || (entry.clientPhone && quote.clientPhone && customerPhoneKey(entry.clientPhone) !== customerPhoneKey(quote.clientPhone))
      || (entry.projectName && quote.projectName && entry.projectName.trim().toLocaleLowerCase() !== quote.projectName.trim().toLocaleLowerCase())));
  if (!window.confirm(`Mark quotation ${quote.number} as final / approved? Other related quotations will be superseded. ${differentJob ? 'Some related quotations have different customer or project details. If they are separate jobs, create a new quotation instead. ' : ''}Approved quotations cannot be edited; create a revised draft for changes. Future exports will use the current Settings terms, which may change after approval. Keep the approved PDF as a record.`)) return;
  const lockedSnapshot = approvedQuoteSnapshot(quote);
  if (quote.approvals?.length && !lockedSnapshot) {
    return showToast('Open the quotation and select the approval snapshot to review first.', true);
  }
  if (!validateForPrint(lockedSnapshot || quote)) return;
  if (!lockedSnapshot && !finishQuoteEdit('saved')) return;
  quote = state.quotes.find((entry) => entry.id === quoteId);
  if (!quote) return showToast('This quotation could not be found.', true);
  if (!quoteEdit) {
    quoteEdit = {
      account: driveAccountEmail,
      baseline: JSON.parse(JSON.stringify(quote)),
      quote: JSON.parse(JSON.stringify(quote)),
      libraryChanges: {}
    };
  }
  const current = quoteGroupApproval(quote);
  const snapshot = lockedSnapshot ? JSON.parse(JSON.stringify(lockedSnapshot)) : {
    ...JSON.parse(JSON.stringify(quote)),
    packageDefinitions: JSON.parse(JSON.stringify(state.settings.packages)),
    companyDetails: {
      companyName: state.settings.companyName,
      companyEmail: state.settings.companyEmail,
      companyPhone: state.settings.companyPhone,
      companyAddress: state.settings.companyAddress,
      currency: state.settings.currency
    }
  };
  snapshot.outputTermsHtml = currentTermsHtml();
  delete snapshot.approvals;
  const event = {
    id: makeId('quote-approval'),
    ancestors: current.events.map((entry) => entry.event.id),
    supersededQuoteIds: state.quotes.filter((entry) => entry.id !== quote.id && quoteGroupId(entry) === quoteGroupId(quote)).map((entry) => entry.id),
    approvedAt: new Date().toISOString(),
    ...currentActor(),
    baseUpdatedAt: quote.updatedAt,
    snapshot
  };
  quoteEdit.quote.approvals = [...(quoteEdit.quote.approvals || []), event];
  if (!finishQuoteEdit('saved')) return;
  quoteEdit = null;
  showView('builder');
  showToast(`Quotation ${quote.number} is marked final. ${storageCopy('Wait for Google Drive to finish saving.', 'Wait for the cloud save to finish.', 'Changes stay in this demo tab.')}`);
}

function updateQuote(quote, key, value) {
  if (key === 'discountPercent' || key === 'taxRate') {
    quote[key] = Math.min(100, Math.max(0, Number(value) || 0));
  } else if (key === 'discountAmount') {
    quote[key] = Math.min(ACCOUNTING_MAX_CENTS / 100, Math.max(0, Number(value) || 0));
  } else if (key === 'discountType') {
    quote[key] = value === 'amount' ? 'amount' : 'percent';
  } else if (key === 'validityDays') {
    quote[key] = Math.min(365, Math.max(1, Number(value) || 1));
  } else if (key === 'issueDate') {
    quote[key] = String(value || '');
  } else {
    quote[key] = String(value ?? '');
  }
  quote.updatedAt = new Date().toISOString();
  quote.updatedBy = currentActor().actor;
  quote.updatedByEmail = currentActor().actorEmail;
  saveState();
}

function renderLivePreview(quote) {
  const preview = pageContent.querySelector('.preview-column');
  if (!preview) return;
  preview.innerHTML = `<div class="preview-heading"><span>YOUR CLIENT'S VIEW</span><span class="preview-zoom">A4 · live preview</span></div><div class="quote-preview-page">${renderQuotationPaper(quote)}</div>`;
  fitQuotePreview();
}

function refreshQuoteEditor(quote) {
  if (currentView !== 'builder' || !quote) return;
  const heading = pageContent.querySelector('.builder-heading');
  if (heading) {
    const description = heading.querySelector('p:not(.eyebrow)');
    if (description) description.textContent = quote.clientName || 'Add your client details to get started.';
  }

  const packageTotals = pageContent.querySelector('.builder-package-totals');
  if (packageTotals) packageTotals.innerHTML = renderBuilderPackageTotals(quote);
  const validUntil = pageContent.querySelector('[data-valid-until]');
  if (validUntil) validUntil.textContent = `Valid until ${formatDate(quoteValidityDate(quote))}`;

  renderLivePreview(quote);
  updateNavigation();
}

function focusQuoteLineName(lineId) {
  const nameInput = pageContent.querySelector(`[data-item-field="name"][data-item-id="${CSS.escape(lineId)}"]`);
  const searchInput = pageContent.querySelector(`[data-quote-catalog-name][data-catalog-search="${CSS.escape(lineId)}"]`);
  (nameInput?.getClientRects().length ? nameInput : searchInput)?.focus();
}

function validateForPrint(quote) {
  if (quote === quoteEdit?.quote && !quote.approvals?.length) {
    const items = quote.items.filter((item) => item.type !== 'item'
      || String(item.name || '').trim() || String(item.description || '').trim() || item.catalogId
      || Number(item.rate) || Object.values(item.rates || {}).some((rate) => Number(rate))
      || ![0, 1].includes(Number(item.quantity ?? 1)) || ![0, 1].includes(Number(item.sft ?? 1)));
    if (items.length !== quote.items.length) {
      quote.items = items;
      showView('builder', { syncDrive: false });
    }
  }
  const clientName = pageContent.querySelector('[data-quote-field="clientName"]');
  const clientPhone = pageContent.querySelector('[data-quote-field="clientPhone"]');
  if (!clientName && !splitPersonName(quote.clientName).name.trim()) {
    showToast('The quotation has no client name. Return to the quotation and enter the name before continuing.', true);
    return false;
  }
  if (!clientPhone && !/^[0-9]{10}$/.test(String(quote.clientPhone || ''))) {
    showToast('The quotation needs a 10-digit client phone number. Return to the quotation and correct it before continuing.', true);
    return false;
  }
  if (!validatePersonDetails(quote.clientName, quote.clientPhone, clientName, clientPhone)) return false;
  if (!validateDateFields(pageContent)) return false;
  for (const input of pageContent.querySelectorAll('[data-quote-field]')) {
    if (!input.reportValidity()) return false;
  }
  if (quote.clientEmail) {
    const email = document.createElement('input');
    email.type = 'email';
    email.value = quote.clientEmail;
    if (!email.checkValidity()) {
      showToast('Enter a valid client email address in the quotation before continuing.', true);
      return false;
    }
  }
  const billableItems = quote.items.filter((item) => item.type === 'item');
  if (!billableItems.length) {
    showToast('Add at least one line item before saving or printing the quotation.', true);
    return false;
  }
  const unnamedItem = billableItems.find((item) => !item.name.trim());
  if (unnamedItem) {
    showToast('Enter a name for every line item before saving or printing.', true);
    focusQuoteLineName(unnamedItem.id);
    return false;
  }
  for (const item of billableItems) {
    if (item.quantity <= 0 || (item.pricingBasis !== 'piece' && item.sft <= 0)) {
      const missingField = item.quantity <= 0 ? 'quantity' : 'sft';
      showToast(`Enter a ${missingField === 'quantity' ? 'quantity' : 'square-foot amount'} greater than zero for “${item.name}” before saving or printing.`, true);
      pageContent.querySelector(`[data-item-field="${missingField}"][data-item-id="${CSS.escape(item.id)}"]`)?.focus();
      return false;
    }
    const documentPackages = quote.packageDefinitions || state.settings.packages;
    const packagesToValidate = quote.presentationPackageId
      ? documentPackages.filter((entry) => entry.id === quote.presentationPackageId)
      : documentPackages;
    const missingPackage = packagesToValidate.find((entry) => quoteLineRate(item, entry.id) <= 0);
    if (missingPackage) {
      showToast(`Enter a ${missingPackage.name} price per ${item.pricingBasis === 'piece' ? 'piece' : 'sft'} for “${item.name}” before saving or printing.`, true);
      pageContent.querySelector(`[data-item-package-rate="${CSS.escape(missingPackage.id)}"][data-item-id="${CSS.escape(item.id)}"]`)?.focus();
      return false;
    }
  }
  return true;
}

function saveQuoteForOutput(quote) {
  if (!validateForPrint(quote)) return;
  if (!finishQuoteEdit('saved')) return false;
  updateNavigation();
  return true;
}

async function printQuote(quote) {
  if (quote.approvals?.length && !approvedQuoteSnapshot(quote)) {
    return showToast('Select the approval snapshot to review before printing.', true);
  }
  quote = approvedQuoteSnapshot(quote) || quote;
  if (!saveQuoteForOutput(quote)) return;
  renderLivePreview(quote);
  return exportQuotePdf(quote, true);
}

async function preparePdfImages(paper) {
  if (!(paper instanceof HTMLElement)) throw new Error('The document preview is unavailable. Reopen it and try again.');
  for (const image of paper.querySelectorAll('img')) {
    try {
      await image.decode();
      if (!image.naturalWidth) throw new Error('Image is empty.');
    } catch {
      throw new Error(`Could not load ${image.alt || 'a document image'}. Check the image and try again.`);
    }
  }
}

async function createWatermarkOverlay(watermark) {
  const layout = watermarkLayout(watermark);
  const canvas = document.createElement('canvas');
  canvas.width = layout.size * 10;
  canvas.height = layout.size * 10;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('The watermark could not be rendered.');
  const scale = layout.size === 160 ? 1 : 100 / 140;
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate(layout.angle * Math.PI / 180);
  context.scale(scale, scale);
  context.globalAlpha = 0.12;
  if (watermark.mode === 'text') {
    let size = Math.max(40, Math.min(220, 1400 / (Math.max(1, watermark.text.length) * 0.62)));
    context.font = `bold ${size}px Arial, sans-serif`;
    const width = context.measureText(watermark.text).width;
    if (width > 1300) {
      size *= 1300 / width;
      context.font = `bold ${size}px Arial, sans-serif`;
    }
    context.fillStyle = '#333333';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(watermark.text, 0, 0);
  } else {
    const image = new Image();
    image.src = watermark.image;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('The watermark image is empty.');
    const scale = Math.min(1300 / image.naturalWidth, 800 / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    context.drawImage(image, -width / 2, -height / 2, width, height);
  }
  return canvas.toDataURL('image/png');
}

function createBrowserPdf(paper, fileName, watermark = defaultWatermark()) {
  watermark = normalizeWatermark(watermark);
  const exportPaper = paper.cloneNode(true);
  exportPaper.classList.add('pdf-render');
  const privateLink = !!paper.querySelector?.('[data-invoice-portal] a');
  let worker = window.html2pdf()
    .set({
      margin: [10, 12, 10, 12],
      filename: fileName,
      image: { type: 'jpeg', quality: 0.98 },
      enableLinks: !privateLink,
      html2canvas: { scale: 2, backgroundColor: '#ffffff', useCORS: false },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'] }
    })
    .from(exportPaper);
  if (privateLink) {
    let links = [];
    // html2pdf's hyperlink plugin shares its link list across concurrent exports.
    worker = worker.toContainer().then(function () {
      const {container, pageSize} = this.prop;
      const bounds = container.getBoundingClientRect();
      const factor = 72 / 96 / pageSize.k;
      links = Array.from(container.querySelectorAll('a')).flatMap((anchor) =>
        Array.from(anchor.getClientRects(), (rect) => {
          const top = (rect.top - bounds.top) * factor;
          return {url:anchor.href, page:Math.floor(top / pageSize.inner.height) + 1,
            x:12 + (rect.left - bounds.left) * factor, y:10 + top % pageSize.inner.height,
            width:rect.width * factor, height:rect.height * factor};
        }));
      if (!links.some((link) => link.url === paper.querySelector('[data-invoice-portal] a').href)) {
        throw new Error('The customer link could not be positioned in the PDF.');
      }
    }).toPdf().get('pdf').then((pdf) => {
      for (const link of links) {
        if (link.page > pdf.getNumberOfPages()) throw new Error('The customer link is outside the PDF.');
        pdf.setPage(link.page);
        pdf.link(link.x, link.y, link.width, link.height, {url:link.url});
      }
      pdf.setPage(pdf.getNumberOfPages());
    });
  }
  if (watermark.mode === 'none') return worker;
  return (privateLink ? worker : worker.toPdf()).get('pdf').then(async (pdf) => {
    const image = await createWatermarkOverlay(watermark);
    const width = pdf.internal.pageSize.getWidth();
    const height = pdf.internal.pageSize.getHeight();
    const layout = watermarkLayout(watermark);
    const x = layout.horizontal === 'center' ? (width - layout.size) / 2 : layout.horizontal === 'left' ? 12 : width - 12 - layout.size;
    const y = layout.vertical === 'center' ? (height - layout.size) / 2 : layout.vertical === 'top' ? 10 : height - 10 - layout.size;
    for (let page = 1; page <= pdf.getNumberOfPages(); page += 1) {
      pdf.setPage(page);
      pdf.addImage(image, 'PNG', x, y, layout.size, layout.size);
    }
  });
}

async function exportDesktopPdf(paper, details, watermark) {
  if (typeof window.html2pdf !== 'function') {
    throw new Error('The PDF export component did not load. Restart Quote Studio and try again.');
  }
  const pdf = await createBrowserPdf(paper, 'document.pdf', watermark).outputPdf('arraybuffer');
  return window.quoteStudio.exportPdf(details, pdf);
}

async function exportQuotePdf(quote, forPrint = false) {
  if (quote.approvals?.length && !approvedQuoteSnapshot(quote)) {
    return showToast('Select the approval snapshot to review before exporting.', true);
  }
  quote = approvedQuoteSnapshot(quote) || quote;
  if (!validateForPrint(quote)) return;
  try {
    let fileName;
    const paper = document.getElementById('quotationPaper');
    await preparePdfImages(paper);
    if (window.quoteStudio?.exportPdf) {
      const result = await exportDesktopPdf(paper, {
        number: quote.number,
        clientName: quote.clientName
      }, state.settings.watermarks.quotation);
      if (result.canceled) return;
      fileName = result.fileName;
      if (!saveQuoteForOutput(quote)) return;
      showToast(forPrint
        ? `PDF saved${result.opened ? ' and opened' : ` to ${fileName}`}. Print it from the PDF viewer.`
        : result.opened
        ? `PDF exported and opened for viewing: ${fileName}`
        : `PDF exported to ${fileName}, but could not open the preview. Open the saved file to view it.`);
      return;
    }

    if (typeof window.html2pdf !== 'function') {
      throw new Error('The PDF export component did not load. Refresh Quote Studio and try again.');
    }
    const safePart = (value) => value
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
      .replace(/[. ]+$/g, '')
      .trim()
      .slice(0, 80);
    fileName = `Quote - ${[safePart(quote.number), safePart(quote.clientName)].filter(Boolean).join(' - ') || 'Quote'}.pdf`;
    await createBrowserPdf(paper, fileName, state.settings.watermarks.quotation).save();
    if (!saveQuoteForOutput(quote)) return;
    showToast(forPrint ? `PDF downloaded: ${fileName}. Open it from downloads and print it.` : `PDF downloaded: ${fileName}. Check your browser downloads.`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'An unexpected error prevented PDF export.';
    showToast(`Could not export PDF. ${detail}`, true);
  }
}

function startInvoiceConversion(quoteId) {
  const quote = state.quotes.find((entry) => entry.id === quoteId);
  if (!quote) return;
  if (quote.approvals?.length && !approvedQuoteSnapshot(quote)) {
    return showToast('Open the quotation and select the approval snapshot to review before invoicing.', true);
  }
  const existingInvoice = state.invoices.find((invoice) => invoice.quoteId === quote.id);
  if (existingInvoice) {
    state.currentInvoiceId = existingInvoice.id;
    return showView('invoice');
  }
  state.currentQuoteId = quote.id;
  showView('invoice-conversion');
}

function projectCostEstimate(value) {
  const text = String(value ?? '').trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const amount = Number(text);
  return Number.isFinite(amount) && amount >= 0 && amount <= Number.MAX_SAFE_INTEGER / 100 ? amount : null;
}

function readInvoiceProjectCostEstimate() {
  const input = pageContent.querySelector('[data-project-cost-estimate]');
  const estimate = projectCostEstimate(input?.value);
  if (estimate === null) {
    showToast('Enter a valid estimated project cost before creating the invoice.', true);
    input?.focus();
  }
  return estimate;
}

function openInvoiceAssignmentDialog(quoteId) {
  if (!hasPermission('invoices.edit') || !driveHistoryReady || !navigator.onLine || replacingHistory || driveSyncInProgress) {
    return showToast('Reconnect and wait for the workspace to finish saving before creating an invoice.', true);
  }
  if (window.quoteStudioInvoiceProjectEnabled?.() && readInvoiceProjectCostEstimate() === null) return;
  const team = state.settings.invoiceTeam;
  if (!team.roles.length) return createInvoiceFromQuote(quoteId, []);
  const workspace = state;
  const account = driveAccountEmail;
  const revision = team.revision;
  const processRevision = state.settings.invoiceProcess.revision;
  const dialog = document.createElement('dialog');
  dialog.className = 'quote-leave-dialog';
  dialog.innerHTML = `<form><h2>Assign invoice responsibilities</h2><p>Select an employee for each role, or remove roles not needed on this invoice. To restore a removed role, cancel and reopen this dialog.</p>
    ${team.employees.length ? '' : '<p>Add employees in Settings > Invoice, or remove all roles to continue without an escalation matrix.</p>'}
    <div class="invoice-assignment-fields">${team.roles.map((role) => `<div class="invoice-assignment-row" data-assignment-row><label class="field-group"><span class="field-label">${escapeHtml(role.name)}</span>
      <select class="form-control" data-assignment-role="${escapeHtml(role.id)}" required><option value="">Select employee</option>
        ${team.employees.map((employee) => `<option value="${escapeHtml(employee.id)}" ${employee.roleId === role.id ? 'selected' : ''}>${escapeHtml(employee.name)} · ${escapeHtml(employee.phone)}</option>`).join('')}
      </select></label><button class="button button-secondary" type="button" data-remove-assignment aria-label="Remove ${escapeHtml(role.name)} from this invoice">Remove</button></div>`).join('')}</div>
    <div class="print-actions"><button class="button" type="button" data-choice="cancel">Cancel</button><button class="button button-primary" type="submit">Create invoice</button></div></form>`;
  document.body.append(dialog);
  dialog.querySelector('[data-choice="cancel"]').addEventListener('click', () => dialog.close());
  dialog.querySelectorAll('[data-remove-assignment]').forEach((button) => {
    button.addEventListener('click', () => button.closest('[data-assignment-row]').remove());
  });
  dialog.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (!hasPermission('invoices.edit') || !driveHistoryReady || !navigator.onLine || replacingHistory || driveSyncInProgress
      || state !== workspace || driveAccountEmail !== account || state.settings.invoiceTeam.revision !== revision
      || state.settings.invoiceProcess.revision !== processRevision
      || currentView !== 'invoice-conversion' || state.currentQuoteId !== quoteId) {
      showToast('The workspace or invoice configuration changed. Reopen invoice creation and try again.', true);
      dialog.close();
      return;
    }
    if (!event.currentTarget.reportValidity()) return;
    const assignments = [...dialog.querySelectorAll('[data-assignment-role]')].map((select) => ({
      roleId: select.dataset.assignmentRole, employeeId: select.value
    }));
    dialog.close();
    createInvoiceFromQuote(quoteId, assignments);
  });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.showModal();
}

function automaticInvoiceProjectName(snapshot, invoiceNumber) {
  const name = String(snapshot.clientName || '').trim();
  const area = String(snapshot.clientAddress || '').trim();
  const phone = String(snapshot.clientPhone || '').trim();
  return name && area && phone
    ? `${name}_${area}_${phone}`
    : String(snapshot.projectName || '').trim() || `Invoice ${invoiceNumber}`;
}

function createInvoiceFromQuote(quoteId, assignments = []) {
  const quote = state.quotes.find((entry) => entry.id === quoteId);
  if (!quote) {
    showToast('The source quotation could not be found.', true);
    return;
  }
  const existingInvoice = state.invoices.find((invoice) => invoice.quoteId === quote.id);
  if (existingInvoice) {
    state.currentInvoiceId = existingInvoice.id;
    showView('invoice');
    showToast(`Quotation ${quote.number} already has invoice ${existingInvoice.number}.`);
    return;
  }
  const autoProject = Boolean(window.quoteStudioInvoiceProjectEnabled?.());
  const estimatedCost = autoProject ? readInvoiceProjectCostEstimate() : null;
  if (autoProject && estimatedCost === null) return;

  const approvedSnapshot = approvedQuoteSnapshot(quote);
  if (quote.approvals?.length && !approvedSnapshot) {
    return showToast('Open the quotation and select the approval snapshot to review before invoicing.', true);
  }
  const source = approvedSnapshot || quote;
  const allPackages = source.packageDefinitions || state.settings.packages;
  const packages = approvedSnapshot && source.presentationPackageId
    ? allPackages.filter((entry) => entry.id === source.presentationPackageId)
    : allPackages;
  const packageId = pageContent.querySelector('[data-invoice-package]')?.value || '';
  const selectedPackage = packages.find((entry) => entry.id === packageId);
  if (!selectedPackage) {
    showToast('Choose a valid package before creating the invoice.', true);
    return;
  }
  const includeTax = pageContent.querySelector('[data-invoice-tax]')?.checked === true;
  const taxRate = includeTax ? Number(source.taxRate) || Number(state.settings.defaultTax) || 0 : 0;
  if (includeTax && taxRate <= 0) {
    showToast('Set a tax rate greater than 0% on this quotation or in Settings before including tax.', true);
    return;
  }

  const snapshot = JSON.parse(JSON.stringify(source));
  delete snapshot.escalation;
  delete snapshot.invoiceProcess;
  const team = state.settings.invoiceTeam;
  const assignedEmployees = new Map();
  for (const assignment of assignments) {
    if (!team.roles.some((role) => role.id === assignment.roleId) || assignedEmployees.has(assignment.roleId)
      || !team.employees.some((employee) => employee.id === assignment.employeeId)) {
      return showToast('Select a valid employee for each included escalation role before creating the invoice.', true);
    }
    assignedEmployees.set(assignment.roleId, assignment.employeeId);
  }
  const includedRoles = team.roles.filter((role) => assignedEmployees.has(role.id));
  if (includedRoles.length) snapshot.escalation = includedRoles.map((role) => {
    const employee = team.employees.find((entry) => entry.id === assignedEmployees.get(role.id));
    return { roleId: role.id, role: role.name, employeeId: employee.id, name: employee.name, phone: employee.phone };
  });
  const process = invoiceProcessForUse(state.settings.invoiceProcess);
  if (process.milestones.length) {
    snapshot.invoiceProcess = normalizeInvoiceProcessContent(process);
  }
  snapshot.packageId = selectedPackage.id;
  snapshot.presentationPackageId = selectedPackage.id;
  snapshot.taxRate = taxRate;
  snapshot.packageDefinitions = packages.map((entry) => ({
    ...entry,
    finishOptions: packageFinishOptions(entry)
  }));
  snapshot.companyDetails = {
    companyName: state.settings.companyName,
    companyEmail: state.settings.companyEmail,
    companyPhone: state.settings.companyPhone,
    companyAddress: state.settings.companyAddress,
    currency: state.settings.currency
  };
  if (!validateForPrint(snapshot)) return;
  try {
    if (snapshot.invoiceProcess) invoiceProcessAmounts(snapshot);
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'The invoice payment schedule could not be calculated.', true);
  }
  const status = quotePageStatus(quote);
  const relatedInvoices = state.invoices.filter((invoice) => state.quotes.some((entry) =>
    entry.id === invoice.quoteId && quoteGroupId(entry) === quoteGroupId(quote)));
  const changedApprovedDetails = status === 'Final / Approved' && taxRate !== Number(source.taxRate);
  if ((status !== 'Final / Approved' || relatedInvoices.length || changedApprovedDetails)
    && !window.confirm(`${status !== 'Final / Approved' ? `Quotation ${quote.number} is ${status}, not the selected final quotation. ` : ''}${relatedInvoices.length ? `Related quotation${relatedInvoices.length === 1 ? ' already has' : 's already have'} invoice${relatedInvoices.length === 1 ? '' : 's'} ${relatedInvoices.map((invoice) => invoice.number).join(', ')}. ` : ''}${changedApprovedDetails ? 'The tax differs from the approved quotation. ' : ''}Create this invoice anyway?`)) return;

  const now = new Date().toISOString();
  const invoiceId = makeId('invoice');
  const invoiceNumber = `INV-${String(state.nextInvoiceSequence).padStart(4, '0')}`;
  snapshot.id = invoiceId;
  snapshot.number = invoiceNumber;
  snapshot.issueDate = localDateString();
  snapshot.status = 'saved';
  const normalizedSnapshot = normalizeInvoiceSnapshot(
    snapshot,
    invoiceNumber,
    packages,
    state.settings.terms,
    state.settings
  );
  const initialVersionId = makeId('invoice-version');
  const portalProjectId = autoProject ? makeId('project') : '';
  const invoice = {
    id: invoiceId,
    number: invoiceNumber,
    quoteId: quote.id,
    quoteNumber: quote.number,
    ...(portalProjectId ? { portalProjectId, projectCostEstimate: estimatedCost } : {}),
    issueDate: normalizedSnapshot.issueDate,
    clientName: normalizedSnapshot.clientName,
    projectName: normalizedSnapshot.projectName,
    snapshot: normalizedSnapshot,
    currentVersionId: initialVersionId,
    versions: [{
      id: initialVersionId,
      recordedAt: now,
      ...currentActor(),
      snapshot: JSON.parse(JSON.stringify(normalizedSnapshot))
    }],
    payments: [],
    createdAt: now,
    updatedAt: now
  };
  const previousInvoiceId = state.currentInvoiceId;
  const previousActivity = state.activityLog;
  const previousQuote = { ...quote };
  const previousProjects = state.projects;
  state.nextInvoiceSequence += 1;
  state.invoices.unshift(invoice);
  if (portalProjectId && hasPermission('view.projects')) {
    state.projects = [...state.projects, {
      id: portalProjectId, sourceLeadId: '', sourceInvoiceId: invoiceId,
      name: automaticInvoiceProjectName(normalizedSnapshot, invoiceNumber),
      clientName: normalizedSnapshot.clientName.trim(), phone: normalizedSnapshot.clientPhone,
      email: normalizedSnapshot.clientEmail, address: normalizedSnapshot.clientAddress,
      googleLocation: '', salesperson: '', status: 'planning', startDate: '', targetDate: '',
      budget: 0, internalCostEstimate: estimatedCost, progress: { history: [], deletedIds: [] }, amountPaid: 0, payments: [], notes: '', tasks: [],
      createdAt: now, updatedAt: now
    }];
  }
  state.currentInvoiceId = invoice.id;
  if (!quote.approvals?.length) {
    quote.status = 'saved';
    quote.updatedAt = now;
    quote.updatedBy = currentActor().actor;
    quote.updatedByEmail = currentActor().actorEmail;
  }
  addActivity('created', 'invoice', invoice.id, `Invoice ${invoice.number} from quotation ${quote.number}`);
  if (!saveState()) {
    state.nextInvoiceSequence -= 1;
    state.invoices = state.invoices.filter((entry) => entry.id !== invoice.id);
    state.projects = previousProjects;
    state.currentInvoiceId = previousInvoiceId;
    state.activityLog = previousActivity;
    Object.assign(quote, previousQuote);
    return;
  }
  showView('invoice');
  showToast(portalProjectId
    ? `${invoice.number} was created from quotation ${quote.number}. The project and customer link will be created when the cloud save completes.`
    : `${invoice.number} was created from quotation ${quote.number}. Use Create project on the invoice when the work is ready to be tracked.`);
}

function readInvoiceDraftItems() {
  const form = document.getElementById('invoiceEditorForm');
  const invoice = state.invoices.find((entry) => entry.id === editingInvoiceId);
  if (!(form instanceof HTMLFormElement) || !invoice) return [];
  const packageId = invoice.snapshot.presentationPackageId;
  return Array.from(form.querySelectorAll('[data-invoice-line-row]')).map((row) => {
    const source = invoiceDraftItems.find((line) => line.id === row.dataset.invoiceLineId) || {};
    if (row.dataset.invoiceLineType === 'header') {
      return {
        id: row.dataset.invoiceLineId || makeId('heading'),
        type: 'header',
        headingLevel: source.headingLevel === 'room' ? 'room' : 'floor',
        title: String(row.querySelector('[data-invoice-line-field="title"]')?.value || '')
      };
    }
    const rate = String(row.querySelector('[data-invoice-line-field="rate"]')?.value ?? '');
    return {
      ...source,
      id: row.dataset.invoiceLineId || makeId('line'),
      type: 'item',
      name: String(row.querySelector('[data-invoice-line-field="name"]')?.value || ''),
      description: String(row.querySelector('[data-invoice-line-field="description"]')?.value || ''),
      pricingBasis: row.querySelector('[data-invoice-line-field="pricingBasis"]')?.value === 'piece' ? 'piece' : 'sft',
      quantity: String(row.querySelector('[data-invoice-line-field="quantity"]')?.value ?? ''),
      sft: String(row.querySelector('[data-invoice-line-field="sft"]')?.value ?? ''),
      rate,
      rates: { ...(source.rates || {}), [packageId]: rate }
    };
  });
}

function readInvoiceDraftSnapshot() {
  const form = document.getElementById('invoiceEditorForm');
  const invoice = state.invoices.find((entry) => entry.id === editingInvoiceId);
  if (!(form instanceof HTMLFormElement) || !invoice) return null;
  const values = new FormData(form);
  const snapshot = invoiceDraftSnapshot || invoice.snapshot;
  const packageFinishes = { ...snapshot.packageFinishes };
  if (values.has('packageFinish')) {
    packageFinishes[snapshot.presentationPackageId] = String(values.get('packageFinish') || '');
  }
  const escalation = (snapshot.escalation || []).map((entry) => {
    const selected = [...form.querySelectorAll('[data-escalation-role]')].find((input) => input.dataset.escalationRole === entry.roleId);
    if (!selected || selected.value === entry.employeeId) return entry;
    const employee = state.settings.invoiceTeam.employees.find((item) => item.id === selected.value);
    return employee ? { roleId: entry.roleId, role: entry.role, employeeId: employee.id, name: employee.name, phone: employee.phone }
      : { ...entry, employeeId: '', name: '', phone: '' };
  });
  return {
    ...snapshot,
    ...(escalation.length ? { escalation } : {}),
    customerId: String(values.get('customerId') || ''),
    clientName: joinPersonName(selectedPersonTitle(form.elements?.namedItem('personTitle'), String(values.get('personTitle') || '')), String(values.get('clientName') || '')),
    clientPhone: String(values.get('clientPhone') || ''),
    projectName: String(values.get('projectName') || ''),
    clientEmail: String(values.get('clientEmail') || ''),
    clientAddress: String(values.get('clientAddress') || ''),
    issueDate: parseDisplayDate(values.get('issueDate')) || '',
    issueDateInput: String(values.get('issueDate') || ''),
    discountType: String(values.get('discountType') || 'percent') === 'amount' ? 'amount' : 'percent',
    discountPercent: String(values.get('discountPercent') ?? ''),
    discountAmount: String(values.get('discountAmount') ?? ''),
    taxRate: String(values.get('taxRate') ?? ''),
    signatureImage: String(values.get('signatureImage') ?? snapshot.signatureImage ?? '1'),
    packageFinishes,
    terms: String(values.get('terms') || ''),
    items: readInvoiceDraftItems()
  };
}

function writeInvoiceRecovery() {
  try {
    appStorage.setItem(INVOICE_DRAFTS_KEY, JSON.stringify(invoiceEditRecovery));
    return true;
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Storage is unavailable.';
    showToast(`Invoice edits could not be backed up on this computer. Keep this window open. ${detail}`, true);
    return false;
  }
}

function backupInvoiceEdit() {
  const snapshot = readInvoiceDraftSnapshot();
  if (!snapshot) return false;
  const existing = invoiceEditRecovery[editingInvoiceId];
  invoiceEditRecovery[editingInvoiceId] = {
    ...existing,
    account: driveAccountEmail,
    baseVersionId: invoiceEditBaseVersionId,
    baseDraftId: invoiceEditDraftId,
    baseline: invoiceEditBaseline,
    snapshot
  };
  return writeInvoiceRecovery();
}

function newInvoiceDraftRevision(invoice, snapshot, deleted = false) {
  const previous = invoice.editDraft;
  return {
    id: makeId('invoice-draft'),
    ancestors: previous ? [...previous.ancestors, previous.id] : [],
    baseVersionId: invoiceEditBaseVersionId || invoice.currentVersionId,
    deleted,
    snapshot: deleted ? null : JSON.parse(JSON.stringify(snapshot))
  };
}

function clearSyncedInvoiceRecovery(merged) {
  let changed = false;
  for (const [id, recovery] of Object.entries(invoiceEditRecovery)) {
    const invoice = merged.invoices.find((entry) => entry.id === id);
    if (!invoice || recovery.account !== driveAccountEmail || (!recovery.pendingRevisionId && !recovery.pendingInvoiceVersionId)) continue;
    if (recovery.pendingRevisionId && invoice.editDraft?.id !== recovery.pendingRevisionId) continue;
    if (recovery.pendingInvoiceVersionId && invoice.currentVersionId !== recovery.pendingInvoiceVersionId) continue;
    if (JSON.stringify(recovery.snapshot) === JSON.stringify(recovery.pendingSnapshot)) {
      delete invoiceEditRecovery[id];
    } else {
      recovery.baseDraftId = invoice.editDraft?.id || '';
      recovery.baseVersionId = invoice.currentVersionId;
      recovery.baseline = recovery.pendingSnapshot;
      delete recovery.pendingRevisionId;
      delete recovery.pendingInvoiceVersionId;
      delete recovery.pendingSnapshot;
    }
    changed = true;
  }
  if (changed && !writeInvoiceRecovery()) throw new Error('The invoice was uploaded, but its local recovery copy could not be updated.');
}

function verifyPendingInvoiceChanges(local, merged, remote) {
  for (const [id, recovery] of Object.entries(invoiceEditRecovery)) {
    if (recovery.account !== driveAccountEmail) continue;
    const before = local.invoices.find((entry) => entry.id === id);
    const after = merged.invoices.find((entry) => entry.id === id);
    if (!after && (merged.deletedInvoiceIds || []).includes(id)) {
      throw new Error('An invoice with local edits was deleted elsewhere. Your edits remain on this computer; resolve the conflict before syncing.');
    }
    if (!before) continue;
    const remoteInvoice = remote?.invoices.find((entry) => entry.id === id);
    if (recovery.pendingInvoiceVersionId && before.currentVersionId === recovery.pendingInvoiceVersionId
      && remoteInvoice && remoteInvoice.currentVersionId !== recovery.baseVersionId
      && remoteInvoice.currentVersionId !== recovery.pendingInvoiceVersionId) {
      throw new Error('The issued invoice changed elsewhere. Your edits remain on this computer; reconnect and resolve the conflict.');
    }
    if (recovery.pendingRevisionId && before.editDraft?.id === recovery.pendingRevisionId
      && after?.editDraft?.id !== recovery.pendingRevisionId) {
      throw new Error('The invoice draft changed elsewhere. Your edits remain on this computer; reconnect and resolve the conflict.');
    }
    if (recovery.pendingInvoiceVersionId && before.currentVersionId === recovery.pendingInvoiceVersionId
      && after?.currentVersionId !== recovery.pendingInvoiceVersionId) {
      throw new Error('The issued invoice changed elsewhere. Your edits remain on this computer; reconnect and resolve the conflict.');
    }
  }
}

function verifyPendingQuoteDeletions(merged) {
  for (const [id, edit] of Object.entries(storedQuoteEdits)) {
    if (edit.account === driveAccountEmail && !merged.quotes.some((quote) => quote.id === id)
      && (merged.deletedQuoteIds || []).includes(id)) {
      throw new Error('A quotation with local edits was deleted elsewhere. Your edits remain on this computer; resolve the conflict before syncing.');
    }
  }
}

function beginInvoiceEdit(invoice) {
  const recovery = invoiceEditRecovery[invoice.id];
  if (recovery && recovery.account !== driveAccountEmail) {
    showToast('This invoice has unsaved edits from a different Google account on this computer.', true);
    return false;
  }
  const draft = invoice.editDraft && !invoice.editDraft.deleted ? invoice.editDraft : null;
  const currentDraftId = invoice.editDraft?.id || '';
  if (recovery && recovery.baseDraftId !== currentDraftId && recovery.pendingRevisionId !== currentDraftId) {
    showToast('This invoice draft changed elsewhere. Local edits remain on this computer; resolve the conflict before editing.', true);
    return false;
  }
  editingInvoiceId = invoice.id;
  invoiceEditDraftId = currentDraftId;
  invoiceEditBaseVersionId = recovery?.baseVersionId || draft?.baseVersionId || invoice.currentVersionId;
  invoiceDraftSnapshot = JSON.parse(JSON.stringify(recovery?.snapshot || draft?.snapshot || invoice.snapshot));
  invoiceDraftItems = invoiceDraftSnapshot.items;
  invoiceEditBaseline = recovery?.pendingRevisionId === currentDraftId
    && draft && JSON.stringify(recovery.snapshot) === JSON.stringify(draft.snapshot)
    ? null
    : recovery?.baseline || null;
  if (invoiceEditBaseVersionId !== invoice.currentVersionId) {
    showToast('The issued invoice changed since this draft was started. Review the current invoice before applying this draft.', true);
  } else if (recovery) {
    showToast('Invoice edits were restored from this computer.');
  }
  return true;
}

function finishInvoiceDraft() {
  const invoice = state.invoices.find((entry) => entry.id === editingInvoiceId);
  if (!invoice || (invoice.editDraft?.id || '') !== invoiceEditDraftId) {
    showToast('The invoice draft changed elsewhere. Your edits remain on this computer.', true);
    return false;
  }
  if (!backupInvoiceEdit()) return false;
  const previousRecovery = JSON.parse(JSON.stringify(invoiceEditRecovery[invoice.id]));
  const revision = newInvoiceDraftRevision(invoice, invoiceEditRecovery[invoice.id].snapshot);
  invoiceEditRecovery[invoice.id].pendingRevisionId = revision.id;
  invoiceEditRecovery[invoice.id].pendingSnapshot = JSON.parse(JSON.stringify(revision.snapshot));
  if (!writeInvoiceRecovery()) {
    invoiceEditRecovery[invoice.id] = previousRecovery;
    return false;
  }
  const previousDraft = invoice.editDraft;
  invoice.editDraft = revision;
  if (!saveState()) {
    invoice.editDraft = previousDraft;
    invoiceEditRecovery[invoice.id] = previousRecovery;
    writeInvoiceRecovery();
    return false;
  }
  showToast(storageCopy('Invoice draft is being saved to Google Drive. Wait for the Saved indicator.', 'Invoice draft is being saved to the cloud workspace. Wait for the Saved indicator.', 'Invoice draft is being saved in this demo tab. Check the save indicator.'));
  return true;
}

function leaveInvoiceEditor(onLeave) {
  const snapshot = readInvoiceDraftSnapshot();
  if (!snapshot || !invoiceEditBaseline || JSON.stringify(snapshot) === JSON.stringify(invoiceEditBaseline)) {
    const previous = invoiceEditRecovery[editingInvoiceId];
    if (previous && !previous.pendingRevisionId && !previous.pendingInvoiceVersionId) {
      delete invoiceEditRecovery[editingInvoiceId];
      if (!writeInvoiceRecovery()) {
        invoiceEditRecovery[editingInvoiceId] = previous;
        return;
      }
    }
    onLeave();
    return;
  }
  if (!backupInvoiceEdit()) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'quote-leave-dialog';
  dialog.innerHTML = `<h2>Leave this invoice edit?</h2><p>Save a separate draft, discard these edits, or continue editing. The issued invoice stays unchanged.</p>
    <div class="print-actions"><button type="button" data-choice="stay">Continue editing</button>
    <button type="button" data-choice="discard">Discard changes</button>
    <button type="button" data-choice="draft">Save as draft</button></div>`;
  document.body.append(dialog);
  dialog.addEventListener('click', (event) => {
    const choice = event.target.closest('[data-choice]')?.dataset.choice;
    if (!choice) return;
    if (choice === 'draft' && !finishInvoiceDraft()) return;
    if (choice === 'discard') {
      const previous = invoiceEditRecovery[editingInvoiceId];
      if (previous?.pendingRevisionId || previous?.pendingInvoiceVersionId) {
        previous.snapshot = previous.pendingSnapshot;
        previous.baseline = previous.pendingSnapshot;
      } else {
        delete invoiceEditRecovery[editingInvoiceId];
      }
      if (!writeInvoiceRecovery()) {
        if (previous) invoiceEditRecovery[editingInvoiceId] = previous;
        return;
      }
    }
    dialog.close();
    if (choice !== 'stay') onLeave();
  });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.showModal();
}

function saveInvoiceEdits() {
  const form = document.getElementById('invoiceEditorForm');
  const invoice = state.invoices.find((entry) => entry.id === editingInvoiceId);
  if (!(form instanceof HTMLFormElement) || !invoice || !validateDateFields(form) || !form.reportValidity()) return;

  const draft = readInvoiceDraftSnapshot();
  if (!draft) return;
  try {
    normalizeInvoiceEscalation(draft.escalation, invoice.number);
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'Select valid escalation contacts.', true);
  }
  if (!validatePersonDetails(draft.clientName, draft.clientPhone,
    form.elements?.namedItem('clientName'), form.elements?.namedItem('clientPhone'))) return;
  if (invoiceEditBaseline && (invoice.currentVersionId !== invoiceEditBaseVersionId
    || (invoice.editDraft?.id || '') !== invoiceEditDraftId)) {
    showToast('The issued invoice or its draft changed since editing began. Your edits remain on this computer.', true);
    return;
  }
  const items = draft.items;
  const billableItems = items.filter((item) => item.type === 'item');
  if (!billableItems.length) {
    showToast('Add at least one line item before saving the invoice.', true);
    return;
  }
  const invalidItem = billableItems.find((item) =>
    !item.name.trim()
    || item.quantity <= 0
    || (item.pricingBasis !== 'piece' && item.sft <= 0)
    || item.rates[invoice.snapshot.presentationPackageId] <= 0);
  if (invalidItem) {
    showToast('Enter a name, valid quantity and rate for each invoice item.', true);
    return;
  }

  const updatedSnapshot = normalizeInvoiceSnapshot({
    ...draft,
    clientName: draft.clientName.trim(),
    clientPhone: draft.clientPhone.trim(),
    projectName: draft.projectName.trim(),
    clientEmail: draft.clientEmail.trim(),
    clientAddress: draft.clientAddress.trim(),
    items
  }, invoice.number, draft.packageDefinitions, draft.terms, draft.companyDetails);
  try {
    if (updatedSnapshot.invoiceProcess) invoiceProcessAmounts(updatedSnapshot);
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'The invoice payment schedule could not be calculated.', true);
  }
  if (invoiceEditBaseline && !backupInvoiceEdit()) return;
  const now = new Date().toISOString();
  let newVersion = null;
  if (JSON.stringify(updatedSnapshot) !== JSON.stringify(invoice.snapshot)) {
    const previousVersion = invoice.versions.find((version) => version.id === invoice.currentVersionId);
    const previousTime = Date.parse(previousVersion?.recordedAt || '');
    const recordedAt = Number.isFinite(previousTime) && previousTime >= Date.parse(now)
      ? new Date(previousTime + 1).toISOString()
      : now;
    newVersion = {
      id: makeId('invoice-version'),
      recordedAt,
      ...currentActor(),
      snapshot: JSON.parse(JSON.stringify(updatedSnapshot))
    };
  }
  const draftRemoval = invoice.editDraft ? newInvoiceDraftRevision(invoice, null, true) : null;
  let previousRecovery = null;
  if (invoiceEditBaseline) {
    const recovery = invoiceEditRecovery[invoice.id];
    previousRecovery = JSON.parse(JSON.stringify(recovery));
    recovery.pendingInvoiceVersionId = newVersion?.id || invoice.currentVersionId;
    if (draftRemoval) recovery.pendingRevisionId = draftRemoval.id;
    else delete recovery.pendingRevisionId;
    recovery.pendingSnapshot = JSON.parse(JSON.stringify(draft));
    if (!writeInvoiceRecovery()) {
      invoiceEditRecovery[invoice.id] = previousRecovery;
      return;
    }
  }
  const previousInvoice = JSON.parse(JSON.stringify(invoice));
  const previousActivity = state.activityLog;
  if (newVersion) {
    invoice.versions.push(newVersion);
    invoice.currentVersionId = newVersion.id;
  }
  invoice.snapshot = updatedSnapshot;
  invoice.issueDate = updatedSnapshot.issueDate;
  invoice.clientName = updatedSnapshot.clientName;
  invoice.projectName = updatedSnapshot.projectName;
  invoice.updatedAt = now;
  if (draftRemoval) invoice.editDraft = draftRemoval;
  addActivity('updated', 'invoice', invoice.id, `Invoice ${invoice.number}`);
  if (!saveState()) {
    Object.assign(invoice, previousInvoice);
    state.activityLog = previousActivity;
    if (previousRecovery) {
      invoiceEditRecovery[invoice.id] = previousRecovery;
      writeInvoiceRecovery();
    }
    return;
  }
  editingInvoiceId = '';
  invoiceDraftSnapshot = null;
  invoiceDraftItems = [];
  invoiceEditBaseline = null;
  invoiceEditBaseVersionId = '';
  invoiceEditDraftId = '';
  showView('invoice');
  showToast(`${invoice.number} was updated. ${storageCopy('Google Drive is syncing the change.', 'The cloud workspace is syncing the change.', 'Changes stay in this demo tab.')}`);
}

function addInvoicePayment() {
  const form = document.getElementById('invoicePaymentForm');
  const invoice = state.invoices.find((entry) => entry.id === state.currentInvoiceId);
  if (!(form instanceof HTMLFormElement) || !invoice || !validateDateFields(form) || !form.reportValidity()) return;
  const values = new FormData(form);
  const amountValue = Number(values.get('amount'));
  const amount = Number.isFinite(amountValue) ? Math.round(amountValue * 100) / 100 : 0;
  const date = parseDisplayDate(values.get('date')) || '';
  const mode = String(values.get('mode') || '').trim();
  const note = String(values.get('note') || '');
  if (!Number.isSafeInteger(Math.round(amount * 100)) || amount <= 0 || amount > ACCOUNTING_MAX_CENTS / 100
    || !validAccountingDate(date) || !mode || note.length > 2000) {
    showToast('Enter a valid payment amount up to 1,000,000,000, date and payment mode.', true);
    return;
  }
  const previousPayments = invoice.payments.slice();
  const previousUpdatedAt = invoice.updatedAt;
  const previousActivity = state.activityLog;
  const previousBook = state.bookkeeping;
  const payment = { id: makeId('payment'), amount, date, mode, note };
  let nextBook;
  try {
    nextBook = bookWithInvoicePaymentAccount(invoice, payment, String(values.get('accountId') || ''));
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'Choose a valid account.', true);
  }
  invoice.payments.push(payment);
  invoice.updatedAt = new Date().toISOString();
  if (nextBook) state.bookkeeping = nextBook;
  addActivity('payment-recorded', 'invoice', invoice.id, `Payment recorded for invoice ${invoice.number}`);
  if (!saveState()) {
    invoice.payments = previousPayments;
    invoice.updatedAt = previousUpdatedAt;
    state.activityLog = previousActivity;
    state.bookkeeping = previousBook;
    return;
  }
  showView('invoice', { syncDrive: false });
  showToast(`${money(amount, invoice.snapshot.companyDetails.currency)} payment added to ${invoice.number}. ${storageCopy('Google Drive is syncing the change.', 'The cloud workspace is syncing the change.', 'Changes stay in this demo tab.')}`);
}

function updateInvoicePayment(form) {
  const invoiceId = form.dataset.invoiceId;
  const invoice = state.invoices.find((entry) => entry.id === invoiceId);
  const matches = invoice?.payments.filter((entry) => entry.id === form.dataset.paymentId) || [];
  if (!hasPermission('invoices.edit')) return showToast('Your assigned role cannot edit invoice payments.', true);
  if (replacingHistory || driveSyncInProgress || !driveHistoryReady || !navigator.onLine || editingInvoiceId || matches.length !== 1) {
    return showToast(storageCopy('Finish invoice editing, connect to Drive, and wait for sync before editing a receipt.', 'Finish invoice editing, connect to the workspace, and wait for saving before editing a receipt.', 'Finish invoice editing and ensure demo storage is available before editing a receipt.'), true);
  }
  const payment = matches[0];
  if (!form.reportValidity()) return;
  const values = new FormData(form);
  const rawAmount = Number(values.get('amount'));
  const amount = Number.isFinite(rawAmount) ? Math.round(rawAmount * 100) / 100 : 0;
  const date = String(values.get('date') || '');
  const mode = String(values.get('mode') || '').trim();
  const note = String(values.get('note') || '');
  if (!Number.isSafeInteger(Math.round(amount * 100)) || amount <= 0 || amount > ACCOUNTING_MAX_CENTS / 100
    || !validAccountingDate(date) || !mode || note.length > 2000) {
    return showToast('Enter a valid amount, date, payment mode, and a note no longer than 2,000 characters.', true);
  }
  const updatedPayment = { ...payment, amount, date, mode, note };
  let nextBook;
  try {
    nextBook = bookWithInvoicePaymentAccount(invoice, updatedPayment, String(values.get('accountId') || ''));
  } catch (error) {
    return showToast(error instanceof Error ? error.message : 'Choose a valid account.', true);
  }
  if (sameJsonData(payment, updatedPayment) && !nextBook) {
    editingInvoicePaymentId = '';
    showView('invoice', { syncDrive: false });
    return showToast('The payment receipt is unchanged.');
  }
  if ((payment.amount !== amount || payment.date !== date)
    && !window.confirm('Changing the amount or date changes the invoice balance and restates financial reports. Save this correction?')) return;
  const previousPayment = { ...payment };
  const oldUpdatedAt = invoice.updatedAt;
  const oldActivity = state.activityLog;
  const oldBook = state.bookkeeping;
  Object.assign(payment, updatedPayment);
  invoice.updatedAt = new Date().toISOString();
  if (nextBook) state.bookkeeping = nextBook;
  addActivity('updated', 'invoice', invoice.id, `Payment receipt updated for invoice ${invoice.number}`);
  if (!saveState()) {
    Object.assign(payment, previousPayment);
    invoice.updatedAt = oldUpdatedAt;
    state.activityLog = oldActivity;
    state.bookkeeping = oldBook;
    return;
  }
  editingInvoicePaymentId = '';
  showView('invoice', { syncDrive: false });
  showToast(`Payment receipt updated. ${storageCopy('Google Drive is syncing the change.', 'The cloud workspace is syncing the change.', 'Changes stay in this demo tab.')}`);
}

async function deleteInvoicePayment(invoiceId, paymentId) {
  if (!hasPermission('invoices.edit')) return showToast('Your assigned role cannot delete invoice payments.', true);
  if (replacingHistory || driveSyncInProgress || !driveHistoryReady || !navigator.onLine || editingInvoiceId || editingInvoicePaymentId) {
    return showToast(storageCopy('Connect to Drive, finish editing the invoice, and wait for any sync to finish before deleting a payment.', 'Connect to the workspace, finish editing the invoice, and wait for saving before deleting a payment.', 'Finish editing the invoice and ensure demo storage is available before deleting a payment.'), true);
  }
  const invoice = state.invoices.find((entry) => entry.id === invoiceId);
  const payments = invoice?.payments.filter((entry) => entry.id === paymentId) || [];
  if (payments.length !== 1) return showToast('The payment could not be uniquely identified. Reconnect and review the invoice.', true);
  const payment = payments[0];
  if (!window.confirm(`Delete the ${money(payment.amount, invoice.snapshot.companyDetails.currency)} ${payment.mode} payment from ${invoice.number}?\n\nThis changes the balance and restates financial reports. Previously exported PDFs will not change. This cannot be undone in the app. Update all installations before reconnecting.`)) return;

  replacingHistory = true;
  driveSyncInProgress = true;
  window.clearTimeout(driveSaveTimer);
  pageContent.innerHTML = `<div class="cloud-gate"><div class="cloud-gate-card"><h1>Deleting payment…</h1><p>${storageCopy('Keep this window open while Google Drive verifies the change.', 'Keep this window open while the cloud workspace verifies the change.', 'Keep this tab open while the demo verifies the change.')}</p></div></div>`;
  setDriveStatus('Deleting payment in Google Drive…');
  let uploaded = false;
  let success = false;
  let failure = '';
  try {
    await driveSaveQueue;
    if (!driveHistoryReady) throw new Error('A pending save failed. Reconnect before deleting.');
    const snapshot = hydrateState(JSON.parse(JSON.stringify(state)));
    const token = await getDriveAccessToken();
    if (!token) throw new Error(storageCopy('Google Drive authorization is required.', 'Sign in to the cloud workspace first.', 'Demo storage is unavailable.'));
    const folder = await findOrCreateDriveFolder(token);
    const backupFile = await findDriveFile(token, folder.id, 'quote-studio-backup.json');
    const remote = await loadDriveBackup(token, backupFile);
    if (!remote || !backupFile) throw new Error('The shared workspace backup could not be found.');
    const merged = mergeDriveData(snapshot, remote);
    verifyPendingInvoiceChanges(snapshot, merged, remote);
    verifyPendingQuoteDeletions(merged);
    if (!hasPermissionForSettings(merged.settings, 'invoices.edit')) throw new Error('Your permission to delete invoice payments changed.');
    const before = snapshot.invoices.find((entry) => entry.id === invoiceId);
    const onDrive = remote.invoices.find((entry) => entry.id === invoiceId);
    const latest = merged.invoices.find((entry) => entry.id === invoiceId);
    const latestPayments = latest?.payments.filter((entry) => entry.id === paymentId) || [];
    if (!before || !onDrive || !latest || JSON.stringify(before) !== JSON.stringify(onDrive)
      || JSON.stringify(before) !== JSON.stringify(latest) || latestPayments.length !== 1
      || JSON.stringify(latestPayments[0]) !== JSON.stringify(payment)) {
      throw new Error(storageCopy('The invoice or payment changed or is not yet saved on Drive. Reconnect and review it before deleting.', 'The invoice or payment changed or is not yet saved in the workspace. Reconnect and review it before deleting.', 'The invoice or payment changed or is not yet saved in this demo tab. Review it before deleting.'));
    }
    latest.payments = latest.payments.filter((entry) => entry.id !== paymentId);
    latest.deletedPayments = [...(latest.deletedPayments || []), payment];
    latest.updatedAt = new Date(Math.max(Date.now(), (Date.parse(latest.updatedAt) || 0) + 1)).toISOString();
    merged.activityLog = [{
      id: makeId('activity'), action: 'deleted', entityType: 'invoice', entityId: invoiceId,
      label: `Payment ${paymentId} deleted from invoice ${invoice.number}: ${payment.amount} ${invoice.snapshot.companyDetails.currency}, ${payment.mode}, ${payment.date || 'date not recorded'}`,
      ...currentActor(), at: latest.updatedAt
    }, ...merged.activityLog].slice(0, 500);
    const replacement = hydrateState({ ...merged, currentView: 'dashboard', currentQuoteId: '', currentInvoiceId: '' });
    uploaded = true;
    await uploadDriveFile(token, folder.id, 'quote-studio-backup.json', JSON.stringify(replacement, null, 2), 'application/json', backupFile.id);
    const verified = await loadDriveBackup(token, backupFile);
    if (!workspaceSaveMatches(verified,replacement)) throw new Error(storageCopy('The Drive update could not be verified.', 'The workspace update could not be verified.', 'The demo update could not be verified.'));
    clearSyncedInvoiceRecovery(verified);
    state = verified;
    state.currentInvoiceId = invoiceId;
    if (!saveState({ syncDrive: false })) throw new Error(storageCopy('Drive was updated, but local history could not be cleared.', 'The workspace was updated, but local history could not be cleared.', 'The demo was updated, but local settings could not be saved.'));
    success = true;
  } catch (error) {
    failure = error instanceof Error ? error.message : 'An unexpected error occurred.';
    driveHistoryReady = false;
  } finally {
    driveSavePending = false;
    replacingHistory = false;
    driveSyncInProgress = false;
  }
  showView('invoice', { syncDrive: false });
  if (success) {
    setDriveStatus('Saved in Google Drive');
    showToast(`Payment deleted from ${invoice.number} and verified ${storageCopy('in Google Drive.', 'in the cloud workspace.', 'in this demo tab.')}`);
  } else {
    setDriveStatus('Reconnect and inspect Drive', true);
    showToast(`${uploaded ? storageCopy('Deletion was not confirmed; Drive may have changed.', 'Deletion was not confirmed; the workspace may have changed.', 'Deletion was not confirmed; demo data may have changed.') : 'No deletion was uploaded.'} ${storageCopy('Reconnect and inspect the invoice before retrying.', 'Reconnect and inspect the invoice before retrying.', 'Inspect the invoice before retrying.')} ${failure}`, true);
  }
}

async function printSalesInvoice(invoice) {
  return exportSalesInvoicePdf(invoice, true);
}

function invoicePdfFileName(invoice) {
  const safePart = (value) => String(value || '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/[. ]+$/g, '')
    .trim()
    .slice(0, 80);
  return `Invoice - ${[safePart(invoice.number), safePart(invoice.clientName)].filter(Boolean).join(' - ') || 'Invoice'}.pdf`;
}

async function prepareInvoicePortal(invoice, paper) {
  if (typeof window.quoteStudioInvoicePortalLink !== 'function') {
    if (invoice.portalProjectId) throw new Error('Open this invoice in the cloud workspace to include its customer link.');
    return;
  }
  const section = paper?.querySelector('[data-invoice-portal]');
  if (!section) throw new Error('The invoice portal section is unavailable. Reopen the invoice.');
  const fingerprint = JSON.stringify([invoice, state.settings]);
  section.hidden = true;
  section.replaceChildren();
  const url = await window.quoteStudioInvoicePortalLink(invoice);
  if (currentView !== 'invoice' || state.currentInvoiceId !== invoice.id
    || document.getElementById('salesInvoicePaper') !== paper || editingInvoiceId === invoice.id || currentInvoiceVersionId
    || JSON.stringify([state.invoices.find((item) => item.id === invoice.id), state.settings]) !== fingerprint) {
    throw new Error('The invoice changed. Open it again before exporting.');
  }
  section.hidden = !url;
  if (!url) {
    section.replaceChildren();
    return;
  }
  if (typeof window.qrcode !== 'function') throw new Error('The customer QR component did not load. Refresh and try again.');
  const qr = window.qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  section.innerHTML = `<img src="${escapeHtml(qr.createDataURL(6, 24))}" alt="Customer project portal QR code">
    <div><strong>Follow your project</strong><p>Scan the QR code or <a href="${escapeHtml(url)}">open your private project portal</a> for updates and documents.</p></div>`;
}

async function exportSalesInvoicePdf(invoice, forPrint = false) {
  try {
    let fileName;
    const paper = document.getElementById('salesInvoicePaper');
    await prepareInvoicePortal(invoice, paper);
    await preparePdfImages(paper);
    if (window.quoteStudio?.exportPdf) {
      const result = await exportDesktopPdf(paper, {
        documentType: 'Invoice',
        number: invoice.number,
        clientName: invoice.clientName
      }, state.settings.watermarks.invoice);
      if (result.canceled) return;
      fileName = result.fileName;
      showToast(forPrint
        ? `Invoice PDF saved${result.opened ? ' and opened' : ` to ${fileName}`}. Print it from the PDF viewer.`
        : result.opened
        ? `Invoice PDF exported and opened: ${fileName}`
        : `Invoice PDF exported to ${fileName}, but could not open the preview.`);
      return;
    }

    if (typeof window.html2pdf !== 'function') {
      throw new Error('The PDF export component did not load. Refresh Quote Studio and try again.');
    }
    fileName = invoicePdfFileName(invoice);
    await createBrowserPdf(paper, fileName, state.settings.watermarks.invoice).save();
    showToast(forPrint ? `Invoice PDF downloaded: ${fileName}. Open it from downloads and print it.` : `Invoice PDF downloaded: ${fileName}. Check your browser downloads.`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'An unexpected error prevented PDF export.';
    showToast(`Could not export invoice PDF. ${detail}`, true);
  }
}

async function prepareInvoiceShare(invoice, button) {
  if (!hasPermission('invoices.export')) return showToast('Your assigned role cannot share invoice PDFs.', true);
  if (editingInvoiceId === invoice.id || currentInvoiceVersionId) return showToast('Open the current invoice and finish editing before sharing.', true);
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function' || typeof File !== 'function') {
    return showToast('This browser cannot share PDF files. Use Export PDF and attach it in WhatsApp.', true);
  }
  if (button.disabled) return;
  button.disabled = true;
  try {
    if (typeof window.html2pdf !== 'function') throw new Error('The PDF export component did not load. Refresh Quote Studio and try again.');
    const paper = document.getElementById('salesInvoicePaper');
    await prepareInvoicePortal(invoice, paper);
    const fingerprint = JSON.stringify([invoice, state.settings]);
    const paperMarkup = paper?.outerHTML;
    const isCurrent = () => currentView === 'invoice' && state.currentInvoiceId === invoice.id
      && !currentInvoiceVersionId && editingInvoiceId !== invoice.id
      && document.getElementById('salesInvoicePaper') === paper && paper?.isConnected
      && paper.outerHTML === paperMarkup
      && JSON.stringify([state.invoices.find((item) => item.id === invoice.id), state.settings]) === fingerprint;
    if (!isCurrent()) throw new Error('Open the current invoice before sharing.');
    await preparePdfImages(paper);
    const blob = await createBrowserPdf(paper, invoicePdfFileName(invoice), state.settings.watermarks.invoice).outputPdf('blob');
    if (!isCurrent()) throw new Error('The invoice changed while preparing the PDF. Open it again and retry.');
    if (!(blob instanceof Blob) || !blob.size || blob.type !== 'application/pdf') throw new Error('The invoice PDF could not be generated. Try exporting it instead.');
    const file = new File([blob], invoicePdfFileName(invoice), { type: 'application/pdf' });
    if (!navigator.canShare({ files: [file] })) {
      throw new Error('This browser cannot share the invoice PDF. Use Export PDF and attach it in WhatsApp.');
    }
    const savedPhone = String(invoice.snapshot.clientPhone || '').trim();
    const phone = /^[0-9]{10}$/.test(savedPhone) ? `+91 ${savedPhone}` : savedPhone || 'Not recorded';
    const dialog = document.createElement('dialog');
    dialog.className = 'quote-leave-dialog';
    dialog.innerHTML = `<h2>Share invoice PDF</h2><p>Customer: ${escapeHtml(invoice.snapshot.clientName || 'Not recorded')}<br>Phone: ${escapeHtml(phone)}</p>
      <p>Choose WhatsApp in the share sheet, then select and confirm the customer. The recipient is not selected automatically.</p>
      <div class="print-actions"><button class="button" type="button" data-choice="cancel">Cancel</button><button class="button button-primary" type="button" data-choice="share">Share PDF</button></div>`;
    document.body.append(dialog);
    dialog.addEventListener('click', async (event) => {
      const choice = event.target.closest('[data-choice]')?.dataset.choice;
      if (choice === 'cancel') return dialog.close();
      if (choice !== 'share') return;
      if (!hasPermission('invoices.export') || !isCurrent()) {
        dialog.close();
        return showToast('The invoice or your access changed. Reopen the invoice and prepare the PDF again.', true);
      }
      const shareButton = event.target.closest('[data-choice]');
      if (shareButton.disabled) return;
      shareButton.disabled = true;
      try {
        await navigator.share({ files: [file], title: 'Invoice' });
        dialog.close();
        showToast('Check WhatsApp to confirm the recipient and delivery.');
      } catch (error) {
        showToast(error?.name === 'AbortError' ? 'Sharing was cancelled or no compatible app was selected.'
          : `Could not share the PDF. ${error instanceof Error ? error.message : 'Try again or use Export PDF.'}`, true);
      } finally {
        shareButton.disabled = false;
      }
    });
    dialog.addEventListener('close', () => dialog.remove());
    dialog.showModal();
  } catch (error) {
    showToast(`Could not prepare invoice sharing. ${error instanceof Error ? error.message : 'Try again or use Export PDF.'}`, true);
  } finally {
    button.disabled = false;
  }
}

async function exportProjectInvoicePdf(project) {
  return exportPaymentStatementPdf(renderProjectInvoice(project), 'Project payment statement', project.name, project.clientName);
}

function whatsAppReady() {
  return !!window.quoteStudioWhatsAppAvailable?.() && hasPermission('whatsapp.send');
}

function whatsAppButton(kind, attributes, label = 'WhatsApp Business', className = 'button button-secondary') {
  return whatsAppReady()
    ? `<button class="${className}" type="button" data-action="whatsapp-send" data-wa-kind="${kind}" ${attributes}>${escapeHtml(label)}</button>`
    : '';
}

// Returns digits with country code, or '' when the country is unknown so the sender must enter it.
function whatsAppNumber(phone) {
  const text = String(phone || '').trim();
  const digits = text.replace(/\D/g, '');
  if (/^(\+|00)/.test(text)) return digits.replace(/^00/, '');
  if (/^0?[6-9][0-9]{9}$/.test(digits)) return `91${digits.slice(-10)}`;
  if (/^91[6-9][0-9]{9}$/.test(digits)) return digits;
  return '';
}

function pdfSafePart(value) {
  return String(value || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/g, '').trim().slice(0, 80);
}

async function whatsAppPdfBlob(paper, fileName, watermark) {
  if (typeof window.html2pdf !== 'function') throw new Error('The PDF export component did not load. Refresh Quote Studio and try again.');
  await preparePdfImages(paper);
  const blob = await createBrowserPdf(paper, fileName, watermark).outputPdf('blob');
  if (!(blob instanceof Blob) || !blob.size) throw new Error('The PDF could not be generated. Try exporting it instead.');
  return { blob: blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' }), fileName };
}

function whatsAppInvoiceCheck(invoice) {
  if (invoice.snapshot.signatureImage === '2' && !state.settings.authorizedSignatureImage2) {
    throw new Error('Signature image 2 is missing. Upload it in Settings or edit the invoice to select image 1 before sending.');
  }
}

async function whatsAppInvoicePdf(invoice) {
  whatsAppInvoiceCheck(invoice);
  if (currentView !== 'invoice' || state.currentInvoiceId !== invoice.id || editingInvoiceId === invoice.id || currentInvoiceVersionId) {
    throw new Error('Open the current invoice and finish editing before sending.');
  }
  const paper = document.getElementById('salesInvoicePaper');
  await prepareInvoicePortal(invoice, paper);
  return whatsAppPdfBlob(paper, invoicePdfFileName(invoice), state.settings.watermarks.invoice);
}

async function whatsAppStatementPdf(invoice) {
  whatsAppInvoiceCheck(invoice);
  if (document.getElementById('projectInvoiceExport')) throw new Error('A document export is already in progress.');
  const exportRoot = document.createElement('div');
  exportRoot.id = 'projectInvoiceExport';
  exportRoot.innerHTML = renderInvoicePaymentStatement(invoice);
  document.body.append(exportRoot);
  document.body.classList.add('invoice-export-mode');
  try {
    const fileName = `Invoice payment statement - ${[pdfSafePart(invoice.number), pdfSafePart(invoice.clientName)].filter(Boolean).join(' - ') || 'Statement'}.pdf`;
    return await whatsAppPdfBlob(exportRoot.querySelector('.project-invoice-paper'), fileName, state.settings.watermarks.invoiceStatement);
  } finally {
    document.body.classList.remove('invoice-export-mode');
    exportRoot.remove();
  }
}

async function whatsAppQuotePdf(quote) {
  const document_ = approvedQuoteSnapshot(quote) || quote;
  if (!validateForPrint(document_)) throw new Error('Correct the quotation details before sending.');
  const fileName = `Quote - ${[pdfSafePart(document_.number), pdfSafePart(document_.clientName)].filter(Boolean).join(' - ') || 'Quote'}.pdf`;
  const result = await whatsAppPdfBlob(document.getElementById('quotationPaper'), fileName, state.settings.watermarks.quotation);
  if (!saveQuoteForOutput(document_)) throw new Error('The quotation could not be saved before sending.');
  return result;
}

// Builds the approved-template fields for a record; the order must match WHATSAPP_KINDS in the whatsapp Edge Function.
function whatsAppDraft(kind, data) {
  const company = String(state.settings.companyName || '').trim() || 'La Casa Interiors';
  const oneLine = (value, fallback) => String(value || '').replace(/\s+/g, ' ').trim().slice(0, 1024) || fallback;
  if (['invoice_pdf', 'payment_statement', 'payment_reminder', 'payment_receipt'].includes(kind)) {
    if (!hasPermission('view.invoiceDetails') || (kind !== 'payment_reminder' && kind !== 'payment_receipt' && !hasPermission('invoices.export'))) {
      throw new Error('Your assigned role cannot send this invoice document.');
    }
    const invoice = state.invoices.find((entry) => entry.id === data.invoiceId);
    if (!invoice) throw new Error('This invoice could not be found.');
    const currency = invoice.snapshot.companyDetails.currency;
    const totals = invoicePaymentTotals(invoice);
    const customer = oneLine(invoice.snapshot.clientName || invoice.clientName, 'Customer');
    const project = oneLine(invoice.snapshot.projectName, 'your interiors project');
    const base = { kind, to: whatsAppNumber(invoice.snapshot.clientPhone), contactName: customer, recordType: 'invoice', recordId: invoice.id };
    if (kind === 'invoice_pdf') {
      whatsAppInvoiceCheck(invoice);
      return { ...base, params: [customer, invoice.number, project, money(totals.invoiceTotal, currency), company], pdf: () => whatsAppInvoicePdf(invoice) };
    }
    if (kind === 'payment_statement') {
      whatsAppInvoiceCheck(invoice);
      return { ...base, params: [customer, invoice.number, money(totals.received, currency), money(totals.due, currency), company], pdf: () => whatsAppStatementPdf(invoice) };
    }
    if (kind === 'payment_reminder') {
      if (!totals.due) throw new Error('This invoice has no balance due.');
      return { ...base, params: [customer, money(totals.due, currency), invoice.number, project, company] };
    }
    const payment = invoice.payments.find((entry) => entry.id === data.paymentId);
    if (!payment) throw new Error('This payment could not be found.');
    return { ...base, recordType: 'payment', recordId: payment.id,
      params: [customer, money(payment.amount, currency), formatDate(payment.date || localDateString()), invoice.number, money(totals.due, currency), company] };
  }
  if (kind === 'quote_pdf') {
    if (!hasPermission('quotes.edit')) throw new Error('Your assigned role cannot send quotation PDFs.');
    const quote = findQuote();
    if (currentView !== 'builder' || !quote) throw new Error('Open the quotation before sending it.');
    if (quote.approvals?.length && !approvedQuoteSnapshot(quote)) throw new Error('Select the approval snapshot to review before sending.');
    const document_ = approvedQuoteSnapshot(quote) || quote;
    if (!validateForPrint(document_)) return null;
    const customer = oneLine(document_.clientName, 'Customer');
    return { kind, to: whatsAppNumber(document_.clientPhone), contactName: customer, recordType: 'quote', recordId: quote.id,
      params: [customer, document_.number, oneLine(document_.projectName, 'your interiors project'), formatDate(quoteValidityDate(document_)), company],
      pdf: () => whatsAppQuotePdf(quote) };
  }
  if (kind === 'project_update') {
    const project = state.projects.find((entry) => entry.id === data.projectId);
    if (!project) throw new Error('This project could not be found.');
    const progress = projectProgressState(project);
    const latest = project.progress?.history?.at(-1);
    const customer = oneLine(project.clientName, 'Customer');
    return { kind, to: whatsAppNumber(project.phone), contactName: customer, recordType: 'project', recordId: project.id,
      params: [customer, oneLine(project.name, 'your project'), oneLine(progress.label.replace(/^P\d+ - /, ''), 'In progress'),
        `${progress.workPercent}%`, oneLine(latest?.note, 'Work is progressing as planned'), company] };
  }
  if (kind === 'lead_followup') {
    const lead = state.leads.find((entry) => entry.id === data.leadId);
    if (!lead) throw new Error('This lead could not be found.');
    const name = oneLine(lead.name, 'there');
    return { kind, to: whatsAppNumber(lead.phone), contactName: name, recordType: 'lead', recordId: lead.id,
      params: [name, company, oneLine(lead.project, 'your interiors requirement')] };
  }
  throw new Error('Choose a WhatsApp message type.');
}

function openWhatsAppCompose(button) {
  if (!whatsAppReady() || typeof window.quoteStudioWhatsAppCompose !== 'function') {
    return showToast('WhatsApp Business is available only to real-workspace roles with WhatsApp send access.', true);
  }
  try {
    const draft = whatsAppDraft(button.dataset.waKind, button.dataset);
    if (draft) window.quoteStudioWhatsAppCompose(draft);
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'The WhatsApp message could not be prepared.', true);
  }
}

async function exportPaymentStatementPdf(markup, documentType, number, clientName) {
  const exportLabel = documentType === 'Payslip' ? 'Payslip' : 'Payment statement';
  if (document.getElementById('projectInvoiceExport')) {
    showToast('A document export is already in progress.', true);
    return;
  }
  const exportRoot = document.createElement('div');
  exportRoot.id = 'projectInvoiceExport';
  exportRoot.innerHTML = markup;
  document.body.append(exportRoot);
  document.body.classList.add('invoice-export-mode');
  try {
    let fileName;
    const paper = exportRoot.querySelector('.project-invoice-paper');
    await preparePdfImages(paper);
    const watermarkKey = documentType === 'Invoice payment statement' ? 'invoiceStatement'
      : documentType === 'Project payment statement' ? 'projectStatement' : '';
    const watermark = watermarkKey ? state.settings.watermarks[watermarkKey] : defaultWatermark();
    if (window.quoteStudio?.exportPdf) {
      const result = await exportDesktopPdf(paper, {
        documentType,
        number,
        clientName
      }, watermark);
      if (result.canceled) return;
      fileName = result.fileName;
      showToast(result.opened
        ? `${exportLabel} exported and opened: ${fileName}`
        : `${exportLabel} exported to ${fileName}, but could not open the preview.`);
      return;
    }

    if (typeof window.html2pdf !== 'function') {
      throw new Error('The PDF export component did not load. Refresh Quote Studio and try again.');
    }
    const safePart = (value) => String(value || '')
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
      .replace(/[. ]+$/g, '')
      .trim()
      .slice(0, 80);
    fileName = `${documentType} - ${[safePart(number), safePart(clientName)].filter(Boolean).join(' - ') || 'Statement'}.pdf`;
    await createBrowserPdf(paper, fileName, watermark).save();
    showToast(`${exportLabel} downloaded: ${fileName}. Check your browser downloads.`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'An unexpected error prevented PDF export.';
    showToast(`Could not export ${exportLabel.toLowerCase()}. ${detail}`, true);
  } finally {
    document.body.classList.remove('invoice-export-mode');
    exportRoot.remove();
  }
}

function moveLine(quote, lineId, direction) {
  const oldIndex = quote.items.findIndex((item) => item.id === lineId);
  const newIndex = oldIndex + direction;
  if (oldIndex < 0 || newIndex < 0 || newIndex >= quote.items.length) return;
  const [item] = quote.items.splice(oldIndex, 1);
  quote.items.splice(newIndex, 0, item);
  quote.updatedAt = new Date().toISOString();
  saveState();
  showView('builder');
}

function reorderLines(lines, sourceId, targetId, after) {
  const sourceIndex = lines.findIndex((line) => line.id === sourceId);
  const targetIndex = lines.findIndex((line) => line.id === targetId);
  if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return false;
  const insertionIndex = targetIndex + (after ? 1 : 0) - (sourceIndex < targetIndex ? 1 : 0);
  if (insertionIndex === sourceIndex) return false;
  const [line] = lines.splice(sourceIndex, 1);
  lines.splice(insertionIndex, 0, line);
  return true;
}

function clearDragIndicators() {
  pageContent.querySelectorAll('.line-drop-before, .line-drop-after, .line-dragging')
    .forEach((row) => row.classList.remove('line-drop-before', 'line-drop-after', 'line-dragging'));
}

function dropLine(source, targetId, after) {
  if (source.view === 'builder') {
    const quote = findQuote();
    if (!quote || !reorderLines(quote.items, source.id, targetId, after)) return;
    quote.updatedAt = new Date().toISOString();
    saveState();
    showView('builder');
  } else {
    const snapshot = readInvoiceDraftSnapshot();
    if (!snapshot || !reorderLines(snapshot.items, source.id, targetId, after)) return;
    invoiceDraftSnapshot = snapshot;
    invoiceDraftItems = snapshot.items;
    showView('invoice');
    if (!backupInvoiceEdit()) return;
  }
  const action = source.view === 'builder' ? 'move-line' : 'move-invoice-line';
  pageContent.querySelector(`[data-action="${action}"][data-line-id="${CSS.escape(source.id)}"]:not(:disabled)`)?.focus();
  showToast('Item order updated.');
}

function addLineItem(quote, type) {
  if (type === 'header' || type === 'room') {
    const heading = { id: makeId('heading'), type: 'header', headingLevel: type === 'room' ? 'room' : 'floor', title: type === 'room' ? 'Room' : 'Ground Floor' };
    quote.items.push(heading);
    quote.updatedAt = new Date().toISOString();
    saveState();
    showView('builder');
    const newHeading = pageContent.querySelector(`[data-item-field="title"][data-item-id="${CSS.escape(heading.id)}"]`);
    newHeading?.focus();
    newHeading?.select();
    return;
  }

  quote.items.push({
    id: makeId('line'),
    type: 'item',
    catalogId: '',
    name: '',
    description: '',
    quantity: 1,
    sft: 1,
    pricingBasis: 'sft',
    rate: 0,
    rates: Object.fromEntries(state.settings.packages.map((entry) => [entry.id, 0]))
  });
  quote.updatedAt = new Date().toISOString();
  saveState();
  showView('builder');
  const searches = pageContent.querySelectorAll('[data-catalog-search]');
  searches[searches.length - 1]?.focus();
}

function syncLineToLibrary(quote, line, changedPackageId = '', syncDescription = true) {
  if (!hasPermission('catalog.edit')) return false;
  if (!line.name.trim()) {
    return false;
  }

  const existing = line.catalogId
    ? state.settings.items.find((entry) => entry.id === line.catalogId)
    : null;
  const libraryItem = existing || {
    id: makeId('catalog'),
    name: '',
    description: '',
    rates: Object.fromEntries(state.settings.packages.map((entry) => [entry.id, 0]))
  };
  libraryItem.name = line.name.trim();
  if (syncDescription) libraryItem.description = line.description;
  if (!existing) {
    libraryItem.rates = Object.fromEntries(state.settings.packages.map((entry) => [
      entry.id,
      line.pricingBasis === 'piece' ? 0 : Math.max(0, Number(line.rates?.[entry.id]) || 0)
    ]));
  } else if (changedPackageId && line.pricingBasis !== 'piece') {
    libraryItem.rates[changedPackageId] = Math.max(0, Number(line.rates?.[changedPackageId]) || 0);
  }
  libraryItem.updatedAt = new Date().toISOString();
  if (!existing) state.settings.items.push(libraryItem);
  line.catalogId = libraryItem.id;
  state.settings.updatedAt = libraryItem.updatedAt;
  return true;
}

function normalizeCatalogSearch(value) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
}

function updateCatalogResults(input) {
  const results = input.parentElement.querySelector('.catalog-results');
  const query = normalizeCatalogSearch(input.value);
  const words = query ? query.split(/\s+/) : [];
  let count = 0;
  results.querySelectorAll('[data-catalog-option]').forEach((option) => {
    const name = normalizeCatalogSearch(option.textContent);
    option.hidden = !words.every((word) => name.includes(word));
    if (!option.hidden) count += 1;
  });
  results.querySelector('.catalog-no-results').hidden = count > 0;
  results.hidden = false;
  input.setAttribute('aria-expanded', 'true');
}

function chooseCatalogItem(lineId, itemId) {
  if (currentView === 'invoice' && editingInvoiceId) {
    const invoice = state.invoices.find((entry) => entry.id === editingInvoiceId);
    const snapshot = readInvoiceDraftSnapshot();
    const line = snapshot?.items.find((entry) => entry.id === lineId);
    const item = state.settings.items.find((entry) => entry.id === itemId);
    if (!invoice || !line || line.type !== 'item' || !item) {
      showToast('This library item could not be found.', true);
      return;
    }
    const packageId = invoice.snapshot.presentationPackageId;
    const rate = Math.max(0, Number(item.rates?.[packageId]) || 0);
    Object.assign(line, { catalogId: item.id, name: item.name, description: item.description,
      quantity: 1, sft: 1, rate, rates: { ...line.rates, [packageId]: rate } });
    invoiceDraftSnapshot = snapshot;
    invoiceDraftItems = snapshot.items;
    showView('invoice');
    if (!backupInvoiceEdit()) return;
    pageContent.querySelector(`[data-invoice-line-id="${CSS.escape(lineId)}"] [data-invoice-line-field="name"]`)?.focus();
    if (!rate) showToast('This library item has no rate for the invoiced package. Enter the rate before saving the invoice.', true);
    return;
  }
  const quote = findQuote();
  const line = quote?.items.find((entry) => entry.id === lineId);
  const item = state.settings.items.find((entry) => entry.id === itemId);
  if (!line || line.type !== 'item' || !item) {
    showToast('This library item could not be found.', true);
    return;
  }
  line.catalogId = item.id;
  line.name = item.name;
  line.description = item.description;
  line.quantity = 1;
  line.sft = 1;
  line.rates = Object.fromEntries(state.settings.packages.map((entry) => [
    entry.id,
    Math.max(0, Number(item.rates?.[entry.id]) || 0)
  ]));
  line.rate = quoteLineRate(line, state.settings.packages[0]?.id);
  quote.updatedAt = new Date().toISOString();
  saveState();
  showView('builder');
  focusQuoteLineName(lineId);
}

function addCatalogItem() {
  const item = {
    id: makeId('catalog'),
    name: 'New line item',
    description: '',
    rates: Object.fromEntries(state.settings.packages.map((entry) => [entry.id, 0])),
    updatedAt: new Date().toISOString()
  };
  state.settings.items.push(item);
  state.settings.updatedAt = item.updatedAt;
  editingCatalogItemId = item.id;
  const view = currentView;
  if (!saveState()) {
    state.settings.items = state.settings.items.filter((entry) => entry.id !== item.id);
    editingCatalogItemId = '';
    return;
  }
  showView(view, { syncDrive: false });
  const itemInput = pageContent.querySelector(`[data-library-id="${CSS.escape(item.id)}"][data-library-field="name"]`);
  itemInput?.focus();
  itemInput?.select();
}

function catalogCsvRows(text) {
  if (typeof text !== 'string' || text.length > 2 * 1024 * 1024) throw new Error('CSV files must be smaller than 2 MB.');
  const source = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let closedQuote = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character === '"' && source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
        closedQuote = true;
      } else {
        field += character;
      }
      continue;
    }
    if (character === ',' || character === '\n' || character === '\r') {
      row.push(field.trim());
      field = '';
      closedQuote = false;
      if (character === ',') continue;
      if (character === '\r' && source[index + 1] === '\n') index += 1;
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      continue;
    }
    if (character === '"' && field === '' && !closedQuote) {
      quoted = true;
      continue;
    }
    if (closedQuote && !/\s/.test(character)) throw new Error('CSV contains unexpected text after a quoted value.');
    if (!closedQuote) field += character;
  }
  if (quoted) throw new Error('CSV has an unclosed quoted value.');
  row.push(field.trim());
  if (row.some((cell) => cell !== '')) rows.push(row);
  if (!rows.length) throw new Error('CSV is empty.');
  return rows;
}

function catalogItemsFromCsv(text, packages = state.settings.packages, existingItems = state.settings.items) {
  const rows = catalogCsvRows(text);
  const headers = rows[0].map((header) => normalizeCatalogSearch(header));
  const nameColumn = headers.findIndex((header) => ['name', 'item name', 'line item'].includes(header));
  const descriptionColumn = headers.findIndex((header) => ['description', 'short description'].includes(header));
  if (nameColumn < 0) throw new Error('CSV needs a name column. Download the sample CSV for the required format.');
  const packageColumns = packages.map((entry) => {
    const id = normalizeCatalogSearch(entry.id);
    const name = normalizeCatalogSearch(entry.name);
    const matches = headers.flatMap((header, index) =>
      header === id || header === `rate ${id}` || header === name || header === `${name} rate` || header === `${name} price`
        ? [index] : []);
    if (matches.length !== 1) throw new Error(`CSV needs exactly one price column for ${entry.name}. Download the current sample CSV.`);
    return [entry.id, matches[0], entry.name];
  });
  if (rows.length - 1 > 2000) throw new Error('Import no more than 2,000 line items at a time.');
  const names = new Set(existingItems.map((item) => normalizeCatalogSearch(item.name)));
  const imported = [];
  for (const [index, row] of rows.slice(1).entries()) {
    if (row.length !== headers.length && row.slice(headers.length).some(Boolean)) {
      throw new Error(`CSV row ${index + 2} has more columns than the header.`);
    }
    if (row.length < headers.length) throw new Error(`CSV row ${index + 2} is missing one or more columns.`);
    const name = String(row[nameColumn] || '').trim();
    const description = descriptionColumn < 0 ? '' : String(row[descriptionColumn] || '').trim();
    if (!name || name.length > 120) throw new Error(`CSV row ${index + 2} needs an item name of 1–120 characters.`);
    if (description.length > 160) throw new Error(`CSV row ${index + 2} description must be 160 characters or fewer.`);
    const key = normalizeCatalogSearch(name);
    if (names.has(key)) throw new Error(`CSV row ${index + 2} duplicates an existing or imported item: ${name}.`);
    names.add(key);
    const rates = {};
    for (const [packageId, column, packageName] of packageColumns) {
      const rawRate = String(row[column] || '').trim();
      const rate = Number(rawRate);
      if (!rawRate || !Number.isFinite(rate) || rate < 0 || rate > ACCOUNTING_MAX_CENTS / 100) {
        throw new Error(`CSV row ${index + 2} needs a valid non-negative price for ${packageName}.`);
      }
      rates[packageId] = Math.round(rate * 100) / 100;
    }
    imported.push({ id: makeId('catalog'), name, description, rates });
  }
  if (!imported.length) throw new Error('CSV has a header but no line items.');
  return imported;
}

function downloadCatalogSampleCsv() {
  const sample = ['Sample wardrobe', 'Bedroom storage', ...state.settings.packages.map((_, index) =>
    String(1200 + index * 400))];
  downloadCatalogCsv([sample], 'line-item-library-sample.csv');
}

function exportCatalogCsv() {
  const rows = state.settings.items.map((item) => [
    item.name, item.description,
    ...state.settings.packages.map((entry) => item.rates?.[entry.id] ?? 0)
  ]);
  downloadCatalogCsv(rows, 'line-item-library.csv');
}

function downloadCatalogCsv(rows, filename) {
  const headers = ['name', 'description', ...state.settings.packages.map((entry) => `rate_${entry.id}`)];
  downloadCsv(headers, rows, filename);
}

function downloadCsv(headers, rows, filename) {
  const csv = [headers, ...rows].map((row) => row.map((value) =>
    `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}\r\n`], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importCatalogCsv(file) {
  if (!file || !hasPermission('catalog.edit')) return;
  if (!/\.csv$/i.test(file.name)) return showToast('Choose a .csv file to import.', true);
  if (file.size > 2 * 1024 * 1024) return showToast('CSV files must be smaller than 2 MB.', true);
  const workspace = state;
  const account = driveAccountEmail;
  const settingsUpdatedAt = state.settings.updatedAt;
  try {
    const text = await file.text();
    if (state !== workspace || driveAccountEmail !== account || !hasPermission('catalog.edit')
      || state.settings.updatedAt !== settingsUpdatedAt) {
      throw new Error('The workspace changed while the CSV was loading. Review the current library and try again.');
    }
    const imported = catalogItemsFromCsv(text);
    const previousItems = state.settings.items;
    const previousUpdatedAt = state.settings.updatedAt;
    const now = new Date().toISOString();
    state.settings.items = [...previousItems, ...imported.map((item) => ({ ...item, updatedAt: now }))];
    state.settings.updatedAt = now;
    if (!saveState()) {
      state.settings.items = previousItems;
      state.settings.updatedAt = previousUpdatedAt;
      return;
    }
    showView(currentView, { syncDrive: false });
    showToast(`${imported.length} line item${imported.length === 1 ? '' : 's'} imported.`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'The CSV could not be imported.', true);
  }
}

function addPackage() {
  const index = state.settings.packages.length + 1;
  const packageId = makeId('package');
  state.settings.packages.push({
    id: packageId,
    name: `New package ${index}`,
    description: '',
    finishOptions: []
  });
  for (const item of state.settings.items) item.rates[packageId] = 0;
  state.settings.updatedAt = new Date().toISOString();
  for (const quote of state.quotes) {
    quote.packageFinishes ||= {};
    quote.packageFinishes[packageId] = '';
    for (const line of quote.items) {
      if (line.type !== 'item') continue;
      line.rates ||= {};
      line.rates[packageId] = 0;
    }
    quote.updatedAt = state.settings.updatedAt;
  }
  saveState();
  showView('settings');
  const input = pageContent.querySelector(`[data-package-id="${CSS.escape(packageId)}"][data-package-field="name"]`);
  input?.focus();
  input?.select();
}

function removePackage(packageId) {
  if (state.settings.packages.length <= 1) {
    showToast('Keep at least one material package.', true);
    return;
  }
  const packageEntry = findPackage(packageId);
  if (!packageEntry || !window.confirm(`Remove the “${packageEntry.name}” package? Existing quotations using this package will switch to the first remaining package.`)) return;

  state.settings.packages = state.settings.packages.filter((entry) => entry.id !== packageId);
  state.settings.updatedAt = new Date().toISOString();
  for (const item of state.settings.items) delete item.rates[packageId];
  for (const quote of state.quotes) {
    if (quote.packageFinishes) delete quote.packageFinishes[packageId];
    for (const line of quote.items) {
      if (line.type === 'item') delete line.rates?.[packageId];
    }
    if (quote.packageId === packageId) {
      quote.packageId = state.settings.packages[0].id;
      for (const line of quote.items) {
        if (line.type !== 'item') continue;
        line.rate = quoteLineRate(line, quote.packageId);
      }
      quote.updatedAt = state.settings.updatedAt;
    }
  }
  saveState();
  showView(currentView);
  showToast(`${packageEntry.name} was removed.`);
}

function addPackageFinishOption(packageId) {
  const entry = findPackage(packageId);
  if (!entry) return;
  entry.finishOptions ||= [];
  entry.finishOptions.push({ id: makeId('finish'), name: '', description: '' });
  state.settings.updatedAt = new Date().toISOString();
  saveState();
  showView('settings');
  const inputs = pageContent.querySelectorAll(`[data-package-id="${CSS.escape(packageId)}"][data-package-finish-option-name]`);
  const input = inputs[inputs.length - 1];
  if (input instanceof HTMLInputElement) input.focus();
}

function removePackageFinishOption(packageId, optionIndex) {
  const entry = findPackage(packageId);
  if (!entry || !Array.isArray(entry.finishOptions)) return;
  const removed = entry.finishOptions[optionIndex];
  if (!removed || typeof removed !== 'object') return;
  entry.finishOptions.splice(optionIndex, 1);
  const fallback = packageFinishOptions(entry)[0]?.id || '';
  for (const quote of state.quotes) {
    if (quote.packageFinishes?.[packageId] !== removed.id) continue;
    quote.packageFinishes[packageId] = fallback;
    quote.updatedAt = new Date().toISOString();
  }
  state.settings.updatedAt = new Date().toISOString();
  saveState();
  showView('settings');
}

function addSalesExecutiveFromForm() {
  const form = document.getElementById('salesExecutiveForm');
  if (!(form instanceof HTMLFormElement) || !form.reportValidity()) return;
  const values = new FormData(form);
  const rawName = String(values.get('executiveName') || '').trim();
  const name = joinPersonName(selectedPersonTitle(form.elements?.namedItem('personTitle'), String(values.get('personTitle') || '')), rawName);
  if (!rawName) {
    showToast('Enter a name for the sales executive.', true);
    return;
  }
  if (state.settings.salesExecutives.some((entry) => entry.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    showToast(`${name} is already in the sales executive list.`, true);
    return;
  }
  state.settings.salesExecutives.push(name);
  state.settings.updatedAt = new Date().toISOString();
  saveState();
  showView('settings');
  showToast(`${name} was added to sales executives.`);
}

function removeSalesExecutive(index) {
  const name = state.settings.salesExecutives[index];
  if (!name || !window.confirm(`Remove ${name} from the sales executive list? Existing leads will keep their saved attribution.`)) return;
  state.settings.salesExecutives.splice(index, 1);
  state.settings.updatedAt = new Date().toISOString();
  saveState();
  showView('settings');
  showToast(`${name} was removed from sales executives.`);
}

function addLeadStageFromForm(form) {
  const name = String(new FormData(form).get('stageName') || '').trim();
  if (!name || name.length > 80) {
    showToast('Enter a stage name of up to 80 characters.', true);
    return;
  }
  if (leadStages().some(([, label]) => label.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    showToast('A lead pipeline stage with this name already exists.', true);
    return;
  }
  const previousStages = state.settings.leadPipelineStages;
  const previousUpdatedAt = state.settings.updatedAt;
  state.settings.leadPipelineStages = [...previousStages, { id: makeId('lead-stage'), name }];
  state.settings.updatedAt = new Date().toISOString();
  if (!saveState()) {
    state.settings.leadPipelineStages = previousStages;
    state.settings.updatedAt = previousUpdatedAt;
    return;
  }
  showView('settings');
  showToast(`${name} was added to the lead pipeline.`);
}

function removeLeadStage(id) {
  const stage = leadStages().find(([value]) => value === id);
  if (!stage || ['new', 'converted', 'lost'].includes(id)) {
    showToast('This lead pipeline stage cannot be deleted.', true);
    return;
  }
  if (!window.confirm(`Delete the "${stage[1]}" stage? Leads in this stage will move to New, including ${storageCopy('leads loaded from Google Drive later.', 'leads loaded from the cloud workspace later.', 'leads in this demo tab.')}`)) return;
  const previousDeleted = state.settings.deletedLeadPipelineStageIds;
  const previousUpdatedAt = state.settings.updatedAt;
  const previousLeads = state.leads;
  state.settings.deletedLeadPipelineStageIds = normalizeDeletedLeadPipelineStages([...previousDeleted, id]);
  state.settings.updatedAt = new Date().toISOString();
  state.leads = state.leads.map((lead) => lead.status === id ? { ...lead, status: 'new' } : lead);
  if (!saveState()) {
    state.settings.deletedLeadPipelineStageIds = previousDeleted;
    state.settings.updatedAt = previousUpdatedAt;
    state.leads = previousLeads;
    return;
  }
  if (leadStatusFilter === id) leadStatusFilter = '';
  showView('settings');
  showToast(`${stage[1]} was deleted. Affected leads were moved to New.`);
}

function addRoleAssignmentFromForm() {
  const form = document.getElementById('roleAssignmentForm');
  if (!(form instanceof HTMLFormElement) || !form.reportValidity()) return;
  if (!driveHistoryReady || !driveAccountEmail) {
    showToast('Connect Google Drive before assigning roles.', true);
    return;
  }
  const values = new FormData(form);
  const email = String(values.get('roleEmail') || '').trim().toLocaleLowerCase();
  const role = String(values.get('role') || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || !ROLE_DEFINITIONS.some((entry) => entry.id === role)) {
    showToast('Enter a valid Google account email and choose a role.', true);
    return;
  }
  if (state.settings.roleAssignments.some((entry) => entry.email === email)) {
    showToast(`${email} already has a role assignment.`, true);
    return;
  }
  const currentEmail = driveAccountEmail.toLocaleLowerCase();
  if (email === currentEmail) {
    showToast('Your connected account already has Admin access until roles are configured.', true);
    return;
  }
  if (!state.settings.roleAssignments.some((entry) => entry.email === currentEmail)) {
    state.settings.roleAssignments.push({ email: currentEmail, role: 'admin' });
  }
  state.settings.roleAssignments.push({ email, role });
  state.settings.updatedAt = new Date().toISOString();
  saveState();
  showView('settings');
  showToast(`${email} was assigned the ${ROLE_DEFINITIONS.find((entry) => entry.id === role).name} role.`);
}

function updateRoleAssignment(email, role) {
  const assignment = state.settings.roleAssignments.find((entry) => entry.email === email);
  if (!assignment || !ROLE_DEFINITIONS.some((entry) => entry.id === role)) return;
  if (assignment.email === driveAccountEmail.toLocaleLowerCase() && role !== 'admin') {
    showToast('The connected account must remain an Admin to manage role assignments.', true);
    return showView('settings');
  }
  const adminCount = state.settings.roleAssignments.filter((entry) => entry.role === 'admin').length;
  if (assignment.role === 'admin' && role !== 'admin' && adminCount <= 1) {
    showToast('At least one account must remain an Admin.', true);
    return showView('settings');
  }
  assignment.role = role;
  state.settings.updatedAt = new Date().toISOString();
  saveState();
  showView('settings');
  showToast(`${email} now has the ${ROLE_DEFINITIONS.find((entry) => entry.id === role).name} role.`);
}

function removeRoleAssignment(email) {
  const assignment = state.settings.roleAssignments.find((entry) => entry.email === email);
  if (!assignment) return;
  if (email === driveAccountEmail.toLocaleLowerCase()) {
    showToast('The connected account’s Admin assignment cannot be removed.', true);
    return;
  }
  if (assignment.role === 'admin'
    && state.settings.roleAssignments.filter((entry) => entry.role === 'admin').length <= 1) {
    showToast('At least one account must remain an Admin.', true);
    return;
  }
  state.settings.roleAssignments = state.settings.roleAssignments.filter((entry) => entry.email !== email);
  state.settings.updatedAt = new Date().toISOString();
  saveState();
  showView('settings');
  showToast(`Role assignment for ${email} was removed.`);
}

async function getDriveAccessToken(forceAccountChooser = false, allowInteractive = true) {
  const clientId = state.settings.googleDriveClientId.trim();
  const clientType = hasDesktopGoogleDriveAuth ? 'Desktop' : 'Web';
  if (!clientId) throw new Error(`Add your Google OAuth ${clientType} Client ID in Settings before connecting Google Drive.`);
  if (!/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
    throw new Error(`The Google OAuth ${clientType} Client ID format is invalid. It should end in .apps.googleusercontent.com.`);
  }

  if (hasDesktopGoogleDriveAuth) {
    persistDesktopGoogleDriveClientId(clientId);
    if (!forceAccountChooser
      && driveAccessTokenClientId === clientId
      && driveAccessToken
      && Date.now() < driveAccessTokenExpiresAt) {
      return driveAccessToken;
    }

    const result = await window.quoteStudio.googleDriveAuth.getAccessToken(clientId, {
      forceAccountChooser,
      allowInteractive,
      ...(document.getElementById('cloudClientSecret') instanceof HTMLInputElement
        ? { clientSecret: document.getElementById('cloudClientSecret').value.trim() }
        : {})
    });
    if (!result) return '';
    if (!result.accessToken) {
      throw new Error('Google did not return an access token. Please connect again.');
    }
    driveAccessToken = result.accessToken;
    driveAccessTokenClientId = clientId;
    driveAccessTokenExpiresAt = Date.now() + Math.max(0, Number(result.expiresIn) || 3600) * 1000 - 60000;
    return driveAccessToken;
  }

  if (!window.google?.accounts?.oauth2) {
    throw new Error('Google sign-in is not available. Connect to the internet and restart Quote Studio, then try again.');
  }

  return new Promise((resolve, reject) => {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email',
      callback: (response) => {
        if (response.error) {
          reject(new Error(`Google Drive sign-in failed: ${response.error_description || response.error}`));
          return;
        }
        if (!response.access_token) {
          reject(new Error('Google did not return an access token. Please try signing in again.'));
          return;
        }
        driveAccessToken = response.access_token;
        driveAccessTokenExpiresAt = Date.now() + Math.max(0, Number(response.expires_in) || 3600) * 1000 - 60000;
        resolve(response.access_token);
      },
      error_callback: (error) => reject(new Error(`Google sign-in could not open: ${error.message || error.type}`))
    });
    tokenClient.requestAccessToken({ prompt: forceAccountChooser ? 'select_account' : '' });
  });
}

async function driveApiRequest(path, token, options = {}) {
  let response;
  try {
    response = await fetch(`https://www.googleapis.com${path}`, {
      method: options.method || 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.contentType ? { 'Content-Type': options.contentType } : {})
      },
      ...(options.body ? { body: options.body } : {}),
      signal: AbortSignal.timeout(20000)
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new Error('Google Drive timed out. Check the internet connection and try again.');
    }
    throw error;
  }
  if (!response.ok) {
    const detail = await response.text();
    let message = detail;
    try {
      message = JSON.parse(detail).error?.message || detail;
    } catch {
      message = detail;
    }
    throw new Error(`Google Drive request failed (${response.status}): ${message || response.statusText}`);
  }
  if (response.status === 204) return null;
  return response.json();
}

function createDriveMultipart(metadata, content, mimeType) {
  const boundary = `quote-studio-${makeId('boundary')}`;
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
    JSON.stringify(metadata),
    `\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    content,
    `\r\n--${boundary}--`
  ]);
  return { body, contentType: `multipart/related; boundary=${boundary}` };
}

async function findOrCreateDriveFolder(token) {
  const query = encodeURIComponent(
    "name = 'La Casa Quote Studio' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
  );
  const listing = await driveApiRequest(
    `/drive/v3/files?q=${query}&spaces=drive&pageSize=100&fields=files(id,name,webViewLink)`,
    token
  );
  const folder = listing.files?.[0];
  if (folder) return folder;

  const multipart = createDriveMultipart(
    { name: 'La Casa Quote Studio', mimeType: 'application/vnd.google-apps.folder' },
    '',
    'application/json'
  );
  return driveApiRequest(
    '/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    token,
    { method: 'POST', body: multipart.body, contentType: multipart.contentType }
  );
}

async function findDriveFile(token, folderId, fileName) {
  const query = encodeURIComponent(
    `name = '${fileName}' and '${folderId}' in parents and trashed = false`
  );
  const listing = await driveApiRequest(
    `/drive/v3/files?q=${query}&spaces=drive&pageSize=100&fields=files(id,name,modifiedTime,webViewLink)`,
    token
  );
  return listing.files?.sort((first, second) => second.modifiedTime.localeCompare(first.modifiedTime))[0] || null;
}

async function uploadDriveFile(token, folderId, fileName, content, mimeType, existingFileId = '') {
  const metadata = {
    name: fileName,
    mimeType,
    ...(existingFileId ? {} : { parents: [folderId] })
  };
  const multipart = createDriveMultipart(metadata, content, mimeType);
  const path = existingFileId
    ? `/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id,name,webViewLink`
    : '/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink';
  return driveApiRequest(path, token, {
    method: existingFileId ? 'PATCH' : 'POST',
    body: multipart.body,
    contentType: multipart.contentType
  });
}

function workspaceSaveMatches(verified, expected) {
  return !!verified && sameJsonData(verified,expected);
}

async function loadDriveBackup(token, backupFile) {
  if (!backupFile) return null;
  let response;
  try {
    response = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(backupFile.id)}?alt=media`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(20000)
      }
    );
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new Error('Google Drive history timed out while loading. Check the internet connection and try again.');
    }
    throw error;
  }
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Could not read quotation history from Google Drive (${response.status}): ${detail}`);
  }
  const contents = await response.text();
  const raw = JSON.parse(contents);
  return hydrateState(raw);
}

async function syncDrive(forceAccountChooser = false, autoConnect = false) {
  if (driveSyncInProgress || replacingHistory) return;
  if (!navigator.onLine) {
    driveConnectionError = 'Connect to the internet before opening or saving history.';
    setDriveStatus('Internet connection required', true);
    showView(currentView);
    showToast(driveConnectionError, true);
    return;
  }
  driveSyncInProgress = true;
  const watchdog = window.setTimeout(() => {
    if (!driveSyncInProgress) return;
    driveSyncInProgress = false;
    driveHistoryReady = false;
    driveConnectionError = storageCopy('Google Drive authorization did not return within 2 minutes. Check the browser sign-in window, then try again.', 'Cloud workspace sign-in did not complete within 2 minutes. Check your connection, then try again.', 'Demo storage did not respond within 2 minutes. Keep this tab open and try again.');
    setDriveStatus('Google Drive connection timed out', true);
    showView(currentView);
    showToast(driveConnectionError, true);
  }, 120000);
  window.clearTimeout(driveSaveTimer);
  setDriveStatus('Connecting to Google Drive…');
  try {
    await driveSaveQueue;
    const token = await getDriveAccessToken(forceAccountChooser, !autoConnect);
    if (!token) {
      driveHistoryReady = false;
      showView(currentView);
      setDriveStatus('Google Drive required');
      return;
    }
    const previousAccount = driveAccountEmail;
    const profile = await driveApiRequest('/oauth2/v3/userinfo', token);
    driveAccountEmail = profile.email || 'Google account';
    driveAccountName = profile.name || profile.email || 'Google account';
    const folder = await findOrCreateDriveFolder(token);
    driveFolderUrl = folder.webViewLink || `https://drive.google.com/drive/folders/${folder.id}`;
    const backupFile = await findDriveFile(token, folder.id, 'quote-studio-backup.json');
    const remoteState = await loadDriveBackup(token, backupFile);
    const changingAccount = forceAccountChooser || (previousAccount && previousAccount !== driveAccountEmail);
    const localState = changingAccount
      ? { ...state, settings: withoutSharedImages(state.settings) }
      : state;
    const merged = remoteState ? mergeDriveData(localState, remoteState) : hydrateState(JSON.parse(JSON.stringify(localState)));
    verifyPendingInvoiceChanges(state, merged, remoteState);
    verifyPendingQuoteDeletions(merged);
    const contents = JSON.stringify({ ...merged, currentView: 'dashboard', currentQuoteId: '' }, null, 2);
    await uploadDriveFile(
      token,
      folder.id,
      'quote-studio-backup.json',
      contents,
      'application/json',
      backupFile?.id || ''
    );
    clearSyncedInvoiceRecovery(merged);
    state = merged;
    driveHistoryReady = true;
    driveClientSecretRequired = false;
    if (!saveState({ syncDrive: false })) {
      driveHistoryReady = false;
      throw new Error(storageCopy('Drive history was saved, but this browser could not clear its local history.', 'Cloud workspace history was saved, but this browser could not clear its local history.', 'Demo history was saved, but this tab could not save its local settings.'));
    }
    driveConnectionError = '';
    showView(currentView);
    setDriveStatus('Saved in Google Drive');
    showToast(`Connected to ${storageCopy('Google Drive','the cloud workspace','the demo')} for ${window.quoteStudioWebEnabled ? driveAccountName : driveAccountEmail}. ${state.quotes.length} quotation${state.quotes.length === 1 ? '' : 's'} and ${state.leads.length} lead${state.leads.length === 1 ? '' : 's'} available.`);
  } catch (error) {
    const detail = error instanceof Error
      ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, '')
      : 'An unexpected error prevented Google Drive sync.';
    if (/client[_ ]secret.{0,40}(missing|required|invalid|could not be decrypted)|(?:missing|required|invalid|requires).{0,40}client[_ ]secret/i.test(detail)) {
      driveClientSecretRequired = true;
    }
    driveHistoryReady = false;
    driveConnectionError = `${storageCopy('Google Drive could not load or save history.', 'The cloud workspace could not load or save history.', 'Demo history could not be loaded or saved.')} No local history was cleared. ${detail}`;
    showView(currentView);
    setDriveStatus('Google Drive required', true);
    showToast(driveConnectionError, true);
  } finally {
    window.clearTimeout(watchdog);
    driveSyncInProgress = false;
    if (driveSavePending) {
      driveSavePending = false;
      scheduleDriveSave();
    }
  }
}

async function replaceWithSampleData() {
  if (window.quoteStudioWebEnabled && !window.quoteStudioCloudDemo) {
    showToast('Sample replacement is available only in the demo workspace.', true);
    return;
  }
  if (replacingHistory || driveSyncInProgress || !driveHistoryReady || !navigator.onLine || !hasPermission('settings.edit')) {
    showToast(storageCopy('Connect to Drive as an Admin and wait for any sync to finish before replacing history.', 'Sign in as an Admin and wait for any sync to finish before replacing history.', 'Wait for any sync to finish before replacing history.'), true);
    return;
  }
  if (!window.confirm(window.quoteStudioCloudDemo
    ? 'Replace the entire demo workspace, including its settings and library, with fictional samples? The real workspace is not affected. Close other demo sessions first.'
    : `Replace ALL shared customers, quotations, invoices, payments, cashbook entries, the financial ledger and its accounts, vendors and journals, leads, projects, factory inventory and activity with fictional sample data for 10 customers? Settings and the library will be kept. ${storageCopy('Close and update all other app installations first. Existing Drive file versions and exported PDFs are not deleted.', 'Close other sessions first. Existing exported PDFs are not deleted.', 'Only this demo tab is affected.')}`)) return;
  if (!window.confirm('Final confirmation: replace the shared business history now? This removes the current records from the active workspace.')) return;

  replacingHistory = true;
  driveSyncInProgress = true;
  window.clearTimeout(driveSaveTimer);
  pageContent.innerHTML = `<div class="cloud-gate"><div class="cloud-gate-card"><h1>Replacing workspace history…</h1><p>${storageCopy('Keep this window open until Google Drive confirms the replacement.', 'Keep this window open until the cloud workspace confirms the replacement.', 'Keep this tab open until the demo confirms the replacement.')}</p></div></div>`;
  setDriveStatus('Replacing history in Google Drive…');
  let success = false;
  let failure = '';
  try {
    await driveSaveQueue;
    if (!driveHistoryReady) throw new Error('A pending save failed. Reconnect and resolve it before replacing history.');
    const token = await getDriveAccessToken();
    if (!token) throw new Error(storageCopy('Google Drive authorization is required.', 'Sign in to the cloud workspace first.', 'Demo storage is unavailable.'));
    const folder = await findOrCreateDriveFolder(token);
    const backupFile = await findDriveFile(token, folder.id, 'quote-studio-backup.json');
    const remote = await loadDriveBackup(token, backupFile);
    if (!remote) throw new Error('The connected workspace backup could not be found. Reconnect before replacing history.');
    const merged = window.quoteStudioCloudDemo ? remote : mergeDriveData(state, remote);
    if (roleForSettings(merged.settings) !== 'admin') throw new Error('Your current workspace role is not Admin. Reconnect before replacing history.');
    const replacement = window.quoteStudioCloudDemo ? makeDemoData() : makeSampleHistory(merged);
    if (window.quoteStudioCloudDemo) replacement.workspaceResetId = makeId('reset');
    replacement.currentView = 'dashboard';
    const contents = JSON.stringify(replacement, null, 2);
    await uploadDriveFile(token, folder.id, 'quote-studio-backup.json', contents, 'application/json', backupFile.id);
    const verified = await loadDriveBackup(token, backupFile);
    if (!workspaceSaveMatches(verified,replacement)) {
      throw new Error(storageCopy('The uploaded history could not be verified. Reconnect and inspect Drive before retrying.', 'The uploaded history could not be verified. Reconnect and inspect the cloud workspace before retrying.', 'The replacement could not be verified. Inspect the demo before retrying.'));
    }
    if (window.quoteStudioCloudDemo) {
      const remainingQuoteEdits = Object.fromEntries(Object.entries(storedQuoteEdits).filter(([, edit]) => edit.account !== driveAccountEmail));
      const remainingInvoiceEdits = Object.fromEntries(Object.entries(invoiceEditRecovery).filter(([, edit]) => edit.account !== driveAccountEmail));
      appStorage.setItem(QUOTE_DRAFTS_KEY, JSON.stringify(remainingQuoteEdits));
      appStorage.setItem(INVOICE_DRAFTS_KEY, JSON.stringify(remainingInvoiceEdits));
      storedQuoteEdits = remainingQuoteEdits;
      invoiceEditRecovery = remainingInvoiceEdits;
      quoteEdit = null;
      editingInvoiceId = '';
      invoiceDraftSnapshot = null;
      invoiceDraftItems = [];
    }
    state = verified;
    currentView = 'dashboard';
    if (!saveState({ syncDrive: false })) throw new Error(storageCopy('Sample history was saved to Drive, but local history could not be cleared.', 'Sample history was saved to the cloud workspace, but local history could not be cleared.', 'Sample history was replaced, but demo settings could not be saved.'));
    success = true;
  } catch (error) {
    failure = error instanceof Error ? error.message : 'An unexpected error occurred.';
    driveHistoryReady = false;
    currentView = 'dashboard';
  } finally {
    driveSavePending = false;
    replacingHistory = false;
    driveSyncInProgress = false;
  }
  showView(currentView);
  if (success) {
    setDriveStatus('Saved in Google Drive');
    showToast(storageCopy('Drive history replaced and verified with 10 fictional customers.', 'Workspace replaced and verified with fictional sample data.', 'Demo replaced with fictional sample data.'));
  } else {
    setDriveStatus('Reconnect and inspect Drive', true);
    showToast(`${storageCopy('Replacement was not confirmed; Drive may have changed.', 'Replacement was not confirmed; the workspace may have changed.', 'Replacement was not confirmed; the demo may have changed.')} Reconnect and inspect it before retrying. ${failure}`, true);
  }
}

async function clearWorkspaceHistory() {
  if (replacingHistory || driveSyncInProgress || !driveHistoryReady || !navigator.onLine || !hasPermission('settings.edit')) {
    showToast(storageCopy('Connect to Drive as an Admin and wait for sync before clearing history.', 'Sign in as an Admin and wait for saving before clearing history.', 'Wait for demo storage to be available before clearing history.'), true);
    return;
  }
  if (!window.confirm(`Clear all customers, quotations, invoices and payments, leads, projects, factory inventory, accounting and ledger data, vendors, legacy HR records, and activity from this shared workspace? Settings, templates, the line item library and numbering sequences will be kept. The financial ledger will become inactive. ${storageCopy('Back up Drive and close all other installations first. Exported files and old Drive versions are not deleted.', 'Back up the cloud workspace and close other sessions first. Exported files are not deleted.', 'Only this demo tab is affected. Exported files are not deleted.')}`)) return;
  if (!window.confirm('Final confirmation: permanently clear the active workspace history? This cannot be undone in the app.')) return;

  replacingHistory = true;
  driveSyncInProgress = true;
  window.clearTimeout(driveSaveTimer);
  pageContent.innerHTML = `<div class="cloud-gate"><div class="cloud-gate-card"><h1>Clearing workspace history…</h1><p>${storageCopy('Keep this window open while Google Drive verifies the reset.', 'Keep this window open while the cloud workspace verifies the reset.', 'Keep this tab open while the demo verifies the reset.')}</p></div></div>`;
  setDriveStatus('Clearing workspace history in Google Drive…');
  let uploaded = false;
  let failure = '';
  try {
    await driveSaveQueue;
    if (!driveHistoryReady) throw new Error('A pending save failed. Reconnect before clearing history.');
    const snapshot = hydrateState(JSON.parse(JSON.stringify(state)));
    const token = await getDriveAccessToken();
    if (!token) throw new Error(storageCopy('Google Drive authorization is required.', 'Sign in to the cloud workspace first.', 'Demo storage is unavailable.'));
    const folder = await findOrCreateDriveFolder(token);
    const backupFile = await findDriveFile(token, folder.id, 'quote-studio-backup.json');
    const remote = await loadDriveBackup(token, backupFile);
    if (!remote) throw new Error('The shared workspace backup could not be found.');
    const merged = mergeDriveData(snapshot, remote);
    if (!hasPermissionForSettings(merged.settings, 'settings.edit')) throw new Error('Your Admin permission changed. Reconnect before clearing history.');
    const replacement = hydrateState({
      ...merged, workspaceResetId: makeId('reset'), sampleData: false,
      currentView: 'dashboard', currentQuoteId: '', currentInvoiceId: '',
      quotes: [], invoices: [], customers: [], leads: [], projects: [],
      inventory: { items: [], movements: [] },
      accountingEntries: [], bookkeeping: null, ledgerEnabled: false, ledgerAccounts: [], ledgerJournals: [], ledgerVendors: [],
      hrEvents: [], activityLog: [], deletedQuoteIds: [], deletedInvoiceIds: [],
      deletedCustomerIds: [], deletedLeadIds: [], deletedProjectIds: [], deletedAccountingEntryIds: [], deletedActivityIds: []
    });
    uploaded = true;
    await uploadDriveFile(token, folder.id, 'quote-studio-backup.json', JSON.stringify(replacement, null, 2), 'application/json', backupFile.id);
    const verified = await loadDriveBackup(token, backupFile);
    if (!workspaceSaveMatches(verified,replacement)) throw new Error(storageCopy('The Drive update could not be verified.', 'The cloud workspace update could not be verified.', 'The demo update could not be verified.'));
    const remainingQuoteEdits = Object.fromEntries(Object.entries(storedQuoteEdits).filter(([, edit]) => edit.account !== driveAccountEmail));
    const remainingInvoiceEdits = Object.fromEntries(Object.entries(invoiceEditRecovery).filter(([, edit]) => edit.account !== driveAccountEmail));
    appStorage.setItem(QUOTE_DRAFTS_KEY, JSON.stringify(remainingQuoteEdits));
    appStorage.setItem(INVOICE_DRAFTS_KEY, JSON.stringify(remainingInvoiceEdits));
    storedQuoteEdits = remainingQuoteEdits;
    invoiceEditRecovery = remainingInvoiceEdits;
    quoteEdit = null;
    editingInvoiceId = '';
    invoiceDraftSnapshot = null;
    invoiceDraftItems = [];
    state = verified;
    currentView = 'dashboard';
    if (!saveState({ syncDrive: false })) throw new Error(storageCopy('Drive was reset, but local settings could not be saved.', 'The cloud workspace was reset, but local settings could not be saved.', 'The demo was reset, but local settings could not be saved.'));
  } catch (error) {
    failure = error instanceof Error ? error.message : 'An unexpected error occurred.';
    driveHistoryReady = false;
  } finally {
    driveSavePending = false;
    replacingHistory = false;
    driveSyncInProgress = false;
  }
  if (failure) {
    const message = `${uploaded ? storageCopy('Reset was not confirmed; Drive may have changed.', 'Reset was not confirmed; the cloud workspace may have changed.', 'Reset was not confirmed; demo data may have changed.') : 'No reset was uploaded.'} Reconnect and inspect the workspace before retrying. ${failure}`;
    driveConnectionError = message;
    setDriveStatus('Reconnect and inspect Drive', true);
    showView(currentView, { syncDrive: false });
    showToast(message, true);
    return;
  }
  setDriveStatus('Saved in Google Drive');
  showView('dashboard', { syncDrive: false });
  showToast('Business history cleared and verified. Settings and the line item library were kept.');
}

function bookkeepingSampleAllowed() {
  return Boolean(window.quoteStudioDemoEnabled || window.quoteStudioCloudDemo);
}

function renderBookkeepingSampleCard() {
  if (!bookkeepingSampleAllowed() || !hasPermission('settings.edit')) return '';
  return `<section class="section-card"><div class="section-card-heading"><div><h2>Bookkeeping sample data</h2><p>Demo workspace only · replaces the demo books</p></div></div>
    <div class="section-card-body"><p>Resets the demo bank accounts and book entries, then creates sample bank and cash balances, every ledger account, sample vendors and entries of every type: vendor bills and payments, old project dues, expenses, other income, loans, transfers, owner money, a reversed entry and invoice payment assignments. The Profit &amp; loss and Balance sheet reports then show complete figures.</p>
    <p class="field-help">Invoices, projects and payments are kept. Your real workspace is never affected.</p>
    ${driveHistoryReady && navigator.onLine ? '<button class="button button-secondary" type="button" data-action="fill-bookkeeping-sample">Fill bookkeeping sample data</button>' : '<p class="field-help">Connect to the demo workspace to use this option.</p>'}</div></section>`;
}

async function resetBookkeeping(sample = false) {
  if (sample && !bookkeepingSampleAllowed()) return showToast('Bookkeeping sample data is available only in the demo workspace.', true);
  if (replacingHistory || driveSyncInProgress || !driveHistoryReady || !navigator.onLine || !hasPermission('settings.edit')) {
    return showToast(`Connect as an Admin and wait for sync before ${sample ? 'filling sample data' : 'resetting bookkeeping'}.`, true);
  }
  if (!sample && !state.bookkeeping) return showToast('Bookkeeping is not set up.', true);
  if (sample) {
    if (!window.confirm('Replace the demo bank accounts and book entries with bookkeeping sample data? Invoices, projects and payments are kept. Your real workspace is not affected.')) return;
  } else {
    if (!window.confirm('Reset bookkeeping for the entire workspace? Opening balances, assignments, bills and entries will be removed. Invoices, payments and legacy accounting records will remain. Back up the workspace and close other sessions first.')) return;
    if (!window.confirm('Final confirmation: reset bookkeeping? This cannot be undone in the app.')) return;
  }
  replacingHistory = true;
  driveSyncInProgress = true;
  window.clearTimeout(driveSaveTimer);
  pageContent.innerHTML = `<div class="cloud-gate"><div class="cloud-gate-card"><h1>${sample ? 'Filling bookkeeping sample data…' : 'Resetting bookkeeping…'}</h1><p>Keep this window open until the ${sample ? 'sample data is' : 'reset is'} verified.</p></div></div>`;
  let uploaded = false;
  let failure = '';
  try {
    await driveSaveQueue;
    if (!driveHistoryReady) throw new Error('A pending save failed. Reconnect before resetting bookkeeping.');
    const snapshot = hydrateState(JSON.parse(JSON.stringify(state)));
    const token = await getDriveAccessToken();
    if (!token) throw new Error('Cloud authorization is required.');
    const folder = await findOrCreateDriveFolder(token);
    const file = await findDriveFile(token, folder.id, 'quote-studio-backup.json');
    const remote = await loadDriveBackup(token, file);
    if (!remote) throw new Error('The shared workspace could not be found.');
    const merged = mergeDriveData(snapshot, remote);
    if (!hasPermissionForSettings(merged.settings, 'settings.edit')) throw new Error('Your Admin permission changed.');
    if (JSON.stringify(snapshot.bookkeeping) !== JSON.stringify(remote.bookkeeping)) {
      throw new Error('Bookkeeping changed in another session. Reconnect and review it before resetting.');
    }
    const books = sample ? makeSampleBooks(merged) : null;
    const replacement = hydrateState(books
      ? { ...merged, bookkeeping: books.bookkeeping, ledgerVendors: books.ledgerVendors,
        settings: { ...merged.settings, expenseCategories: books.expenseCategories }, bookkeepingResetId: makeId('book-reset') }
      : { ...merged, bookkeeping: null, bookkeepingResetId: makeId('book-reset') });
    uploaded = true;
    await uploadDriveFile(token, folder.id, 'quote-studio-backup.json', JSON.stringify(replacement, null, 2), 'application/json', file.id);
    const verified = await loadDriveBackup(token, file);
    if (!workspaceSaveMatches(verified,replacement)) throw new Error('The reset could not be verified.');
    state = verified;
    if (!saveState({ syncDrive: false })) throw new Error('Bookkeeping was reset, but local settings could not be saved.');
  } catch (error) {
    failure = error instanceof Error ? error.message : 'An unexpected error occurred.';
    driveHistoryReady = false;
  } finally {
    driveSavePending = false;
    replacingHistory = false;
    driveSyncInProgress = false;
  }
  if (failure) {
    setDriveStatus('Reconnect and inspect the workspace', true);
    showView(currentView, { syncDrive: false });
    return showToast(`${uploaded ? 'Reset was not confirmed; the workspace may have changed.' : 'No reset was uploaded.'} Reconnect and inspect before retrying. ${failure}`, true);
  }
  setDriveStatus(storageCopy('Saved in Google Drive', 'Saved to the cloud workspace', 'Saved in this demo tab'));
  showView('settings', { syncDrive: false });
  showToast(sample ? 'Bookkeeping sample data filled and verified. Open Reports > Profit & loss or Balance sheet to review it.'
    : 'Bookkeeping reset and verified. Invoices and payments were kept.');
}

async function bulkDeleteDocuments(type, ids) {
  const permission = type === 'quotes' ? 'quotes.edit' : 'invoices.edit';
  if (!['quotes', 'invoices'].includes(type) || !hasPermission(permission)) {
    return showToast('Your assigned role cannot delete these documents.', true);
  }
  if (replacingHistory || driveSyncInProgress || !driveHistoryReady || !navigator.onLine) {
    return showToast(storageCopy('Connect to Drive and wait for any sync to finish before deleting.', 'Connect to the workspace and wait for saving before deleting.', 'Demo storage must be available before deleting.'), true);
  }
  const selectedIds = [...new Set(ids)];
  const records = selectedIds.map((id) => state[type].find((entry) => entry.id === id));
  if (!records.length || records.some((entry) => !entry)) return showToast('Select existing documents to delete.', true);
  const blocked = records.map((entry) => ({ entry, reason: bulkDeletionBlockReason(type, entry) })).filter((item) => item.reason);
  if (blocked.length) return showToast(`${blocked[0].entry.number}: ${blocked[0].reason}`, true);

  const names = records.map((entry) => entry.number).join(', ');
  let consequences;
  if (type === 'quotes') {
    const linked = state.invoices.filter((invoice) => selectedIds.includes(invoice.quoteId)).length;
    consequences = hasPermission('view.invoices')
      ? `${linked} linked invoice(s) and their payments will remain; their source quotation will no longer be available.`
      : 'Any linked invoices and their payments will remain; their source quotation will no longer be available.';
    if (records.some((quote) => quote.approvals?.length)) consequences += ' Approved quotations will be removed; approval snapshots are retained only as deletion history to prevent stale sessions from restoring or overwriting them.';
  } else {
    const payments = records.reduce((sum, invoice) => sum + invoice.payments.length, 0);
    const versions = records.reduce((sum, invoice) => sum + invoice.versions.length, 0);
    const drafts = records.filter((invoice) => invoice.editDraft && !invoice.editDraft.deleted).length;
    consequences = `This also removes ${payments} payment(s), ${versions} saved version(s), and ${drafts} saved draft(s) from customer statements and the workspace.`;
  }
  const label = type === 'quotes' ? 'quotation' : 'invoice';
  if (!window.confirm(`Delete ${records.length} ${label}(s): ${names}?\n\n${consequences}\n\n${storageCopy('This cannot be undone in the app. Exported PDFs and older Drive file versions are not deleted. Close all other installations and update them before reconnecting.', 'This cannot be undone in the app. Exported PDFs are not deleted. Close other sessions before continuing.', 'This cannot be undone in the demo. Exported PDFs are not deleted.')}`)) return;
  if (!window.confirm(`Final confirmation: permanently remove these ${records.length} ${label}(s) from ${storageCopy('the shared Google Drive workspace', 'the cloud workspace', 'this demo tab')}?`)) return;

  replacingHistory = true;
  driveSyncInProgress = true;
  window.clearTimeout(driveSaveTimer);
  pageContent.innerHTML = `<div class="cloud-gate"><div class="cloud-gate-card"><h1>Deleting selected documents…</h1><p>${storageCopy('Keep this window open while Google Drive verifies the changes.', 'Keep this window open while the cloud workspace verifies the changes.', 'Keep this tab open while the demo verifies the changes.')}</p></div></div>`;
  setDriveStatus('Deleting in Google Drive…');
  let uploaded = false;
  let success = false;
  let failure = '';
  try {
    await driveSaveQueue;
    if (!driveHistoryReady) throw new Error('A pending save failed. Reconnect before deleting.');
    const snapshot = hydrateState(JSON.parse(JSON.stringify(state)));
    const token = await getDriveAccessToken();
    if (!token) throw new Error(storageCopy('Google Drive authorization is required.', 'Sign in to the cloud workspace first.', 'Demo storage is unavailable.'));
    const folder = await findOrCreateDriveFolder(token);
    const backupFile = await findDriveFile(token, folder.id, 'quote-studio-backup.json');
    const remote = await loadDriveBackup(token, backupFile);
    if (!remote) throw new Error('The connected workspace backup could not be found.');
    const merged = mergeDriveData(snapshot, remote);
    verifyPendingInvoiceChanges(snapshot, merged, remote);
    verifyPendingQuoteDeletions(merged);
    if (!hasPermissionForSettings(merged.settings, permission)) throw new Error('Your workspace permissions changed.');
    for (const id of selectedIds) {
      const before = snapshot[type].find((entry) => entry.id === id);
      const onDrive = remote[type].find((entry) => entry.id === id);
      const latest = merged[type].find((entry) => entry.id === id);
      if (!before || !onDrive || !latest || !sameJsonData(before,onDrive)
        || !sameJsonData(before,latest)) {
        throw new Error(storageCopy('A selected document changed or is not yet saved on Drive. Reconnect and review it before deleting.', 'A selected document changed or is not yet saved in the workspace. Reconnect and review it before deleting.', 'A selected document changed or is not yet saved in this demo tab. Review it before deleting.'));
      }
      const reason = bulkDeletionBlockReason(type, latest, merged);
      if (reason) throw new Error(`${latest.number}: ${reason}`);
    }
    if (type === 'quotes') {
      const beforeLinks = snapshot.invoices.filter((invoice) => selectedIds.includes(invoice.quoteId)).map((invoice) => invoice.id).sort();
      const latestLinks = merged.invoices.filter((invoice) => selectedIds.includes(invoice.quoteId)).map((invoice) => invoice.id).sort();
      if (JSON.stringify(beforeLinks) !== JSON.stringify(latestLinks)) throw new Error('Linked invoices changed. Reconnect and review before deleting.');
    }
    const deletionKey = type === 'quotes' ? 'deletedQuoteIds' : 'deletedInvoiceIds';
    if (type === 'quotes') {
      merged.approvedQuoteDeletions = [...merged.approvedQuoteDeletions,
        ...merged.quotes.filter((entry) => selectedIds.includes(entry.id) && entry.approvals?.length)
          .map((entry) => ({id:entry.id,approvals:JSON.parse(JSON.stringify(entry.approvals))}))];
    }
    merged[type] = merged[type].filter((entry) => !selectedIds.includes(entry.id));
    merged[deletionKey] = [...new Set([...merged[deletionKey], ...selectedIds])];
    const now = new Date().toISOString();
    merged.activityLog = [
      ...records.map((entry) => ({
        id: makeId('activity'), action: 'deleted', entityType: label, entityId: entry.id,
        label: `${type === 'quotes' ? 'Quotation' : 'Invoice'} ${entry.number}${entry.clientName ? ` for ${entry.clientName}` : ''}`,
        ...currentActor(), at: now
      })),
      ...merged.activityLog
    ].slice(0, 500);
    const replacement = hydrateState({ ...merged, currentView: 'dashboard', currentQuoteId: '', currentInvoiceId: '' });
    uploaded = true;
    await uploadDriveFile(token, folder.id, 'quote-studio-backup.json', JSON.stringify(replacement, null, 2), 'application/json', backupFile.id);
    const verified = await loadDriveBackup(token, backupFile);
    if (!workspaceSaveMatches(verified,replacement)) throw new Error('The uploaded history could not be verified.');
    clearSyncedInvoiceRecovery(verified);
    state = verified;
    if (!saveState({ syncDrive: false })) throw new Error(storageCopy('Drive was updated, but local history could not be cleared.', 'The workspace was updated, but local history could not be cleared.', 'The demo was updated, but local settings could not be saved.'));
    success = true;
  } catch (error) {
    failure = error instanceof Error ? error.message : 'An unexpected error occurred.';
    driveHistoryReady = false;
  } finally {
    driveSavePending = false;
    replacingHistory = false;
    driveSyncInProgress = false;
  }
  showView(type, { syncDrive: false });
  if (success) {
    setDriveStatus('Saved in Google Drive');
    showToast(`${records.length} ${label}(s) deleted and verified.`);
  } else {
    setDriveStatus('Reconnect and inspect Drive', true);
    showToast(`${uploaded ? storageCopy('Deletion was not confirmed; Drive may have changed.', 'Deletion was not confirmed; the workspace may have changed.', 'Deletion was not confirmed; demo data may have changed.') : 'No deletion was uploaded.'} ${storageCopy('Reconnect and inspect the workspace before retrying.', 'Reconnect and inspect the workspace before retrying.', 'Inspect the demo data before retrying.')} ${failure}`, true);
  }
}

async function uploadPdfsToDrive(files) {
  if (!files?.length) return;
  try {
    const token = await getDriveAccessToken();
    const profile = await driveApiRequest('/oauth2/v3/userinfo', token);
    driveAccountEmail = profile.email || 'Google account';
    const folder = await findOrCreateDriveFolder(token);
    driveFolderUrl = folder.webViewLink || `https://drive.google.com/drive/folders/${folder.id}`;
    for (const file of files) {
      if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
        throw new Error(`“${file.name}” is not a PDF. Select only exported quotation PDFs.`);
      }
      await uploadDriveFile(token, folder.id, file.name, file, 'application/pdf');
    }
    showView(currentView);
    showToast(`${files.length} PDF${files.length === 1 ? '' : 's'} uploaded to Google Drive for ${driveAccountEmail}.`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'An unexpected error prevented the PDF upload.';
    showToast(`Could not upload quotation PDF${files.length === 1 ? '' : 's'}. ${detail}`, true);
  } finally {
    const uploadInput = document.getElementById('pdfUploadInput');
    if (uploadInput) uploadInput.value = '';
  }
}

function removeQuote(quoteId) {
  const quote = state.quotes.find((entry) => entry.id === quoteId);
  if (quote?.approvals?.length) return bulkDeleteDocuments('quotes',[quoteId]);
  if (!quote || !window.confirm(`Remove quotation ${quote.number}${quote.clientName ? ` for ${quote.clientName}` : ''}? This cannot be undone.`)) return;
  state.quotes = state.quotes.filter((entry) => entry.id !== quoteId);
  state.deletedQuoteIds = [...new Set([...(state.deletedQuoteIds || []), quoteId])];
  addActivity('deleted', 'quotation', quote.id, `Quotation ${quote.number}${quote.clientName ? ` for ${quote.clientName}` : ''}`);
  if (state.currentQuoteId === quoteId) state.currentQuoteId = '';
  saveState();
  showView('quotes');
  showToast(`Quotation ${quote.number} was removed.`);
}

function updateLeadLocation(form, message) {
  const url = googleMapsUrl(form.elements.namedItem('googleLocation').value);
  const link = form.querySelector('[data-lead-location-map]');
  link.hidden = !url;
  link.href = url;
  form.querySelector('[data-lead-location-status]').textContent = message
    || (url ? 'Location added. Tap to update it to your current location.' : 'No location attached. Tap Use current location to add it.');
}

function useLeadCurrentLocation(button) {
  const form = button.closest('#leadForm');
  if (!form || button.disabled) return;
  const input = form.elements.namedItem('googleLocation');
  const originalLocation = input.value;
  const account = driveAccountEmail;
  const originalText = button.textContent;
  const active = () => document.getElementById('leadForm') === form
    && driveAccountEmail === account && hasPermission('leads.edit') && !replacingHistory;
  const finish = () => { button.disabled = false; button.textContent = originalText; };
  const fail = (message) => {
    finish();
    if (!active()) return;
    updateLeadLocation(form, message);
    showToast(message, true);
  };
  if (window.isSecureContext === false) {
    return fail('Current location requires a secure HTTPS connection. Open the secure workspace and try again.');
  }
  if (!navigator.geolocation) {
    return fail('This browser does not support current location. Try a browser with location access enabled.');
  }
  button.disabled = true;
  button.textContent = 'Finding location...';
  updateLeadLocation(form, 'Finding your current location. Allow location access when your device asks.');
  try {
    navigator.geolocation.getCurrentPosition((position) => {
      finish();
      if (!active()) return;
      if (input.value !== originalLocation) {
        return fail('The Maps link changed while locating you. Tap Use current location again if you want to replace it.');
      }
      const { latitude, longitude } = position.coords;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)
        || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
        return fail('Your device returned an invalid location. Please try again.');
      }
      input.value = `https://www.google.com/maps/search/?api=1&query=${latitude.toFixed(6)},${longitude.toFixed(6)}`;
      updateLeadLocation(form, isSalesCapture() ? 'Location attached.' : 'Current location attached. Save the lead to keep it.');
    }, (error) => {
      const messages = {
        1: 'Location permission was denied. Allow location access for this site in your browser settings, then try again.',
        2: 'Your current location is unavailable. Turn on device location services and try again.',
        3: 'Finding your location timed out. Please try again.'
      };
      fail(messages[error.code] || `Could not get your current location. ${error.message || 'Please try again.'}`);
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  } catch (error) {
    fail(`Could not request your current location. ${error.message || 'Check browser location permissions and try again.'}`);
  }
}

async function submitSalesLead(form) {
  const submit = form.querySelector('[type="submit"]');
  if (submit.disabled) return;
  if (form.querySelector('[data-action="use-lead-location"]')?.disabled) {
    return showToast('Wait for the current location request to finish before saving the lead.', true);
  }
  if (!validateDateFields(form) || !form.reportValidity()) return;
  if (!form.elements.namedItem('googleLocation').value) {
    form.querySelector('[data-action="use-lead-location"]')?.focus();
    return showToast('Tap Use current location before saving the lead.', true);
  }
  const file = form.elements.namedItem('buildingPhoto').files[0];
  if (!file) return showToast('Add a building photo before saving the lead.', true);
  const active = () => document.getElementById('leadForm') === form && isSalesCapture() && hasPermission('leads.edit');
  submit.disabled = true;
  try {
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || !file.size || file.size > 20 * 1024 * 1024) {
      throw new Error('Choose a JPEG, PNG or WebP building photo up to 20 MB.');
    }
    const url = URL.createObjectURL(file);
    let photo = '';
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      if (!context || !image.naturalWidth || !image.naturalHeight) throw new Error('The building photo could not be opened.');
      for (const [size, quality] of [[960, 0.72], [640, 0.60]]) {
        const scale = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        photo = leadBuildingImage(canvas.toDataURL('image/jpeg', quality));
        if (photo) break;
      }
    } finally {
      URL.revokeObjectURL(url);
    }
    if (!photo) throw new Error('The building photo is too large. Choose a smaller image.');
    if (active() && form.elements.namedItem('buildingPhoto').files[0] === file) saveLeadFromForm(photo);
    else if (active()) showToast('The building photo changed. Tap Save lead again.', true);
  } catch (error) {
    if (active()) showToast(error.message || 'The building photo could not be read.', true);
  } finally {
    submit.disabled = false;
  }
}

function saveLeadFromForm(buildingImage = '') {
  const form = document.getElementById('leadForm');
  if (!(form instanceof HTMLFormElement)) return;
  if (form.querySelector?.('[data-action="use-lead-location"]')?.disabled) {
    return showToast('Wait for the current location request to finish before saving the lead.', true);
  }
  if (!validateDateFields(form) || !form.reportValidity()) return;

  const values = new FormData(form);
  const sales = isSalesCapture();
  if (sales && values.get('followUpDate') && !salesFollowUpAvailable()) {
    return showToast('Follow-up dates require the latest workspace update. Ask an Admin to apply it.', true);
  }
  const enteredName = String(values.get('name') || '').trim();
  const name = sales ? enteredName : joinPersonName(selectedPersonTitle(form.elements?.namedItem('personTitle'), String(values.get('personTitle') || '')), enteredName);
  const phone = String(values.get('phone') || '');
  if (!validatePersonDetails(name, phone, form.elements?.namedItem('name'), form.elements?.namedItem('phone'))) return;
  const duplicate = findDuplicateLead(name, phone, sales || editingLeadId === 'new' ? '' : editingLeadId);
  if (duplicate) {
    updateLeadDuplicateWarning();
    showToast(`Duplicate lead: ${duplicate.name}${duplicate.phone ? ` (${duplicate.phone})` : ''} already exists.`, true);
    return;
  }
  const now = new Date().toISOString();
  const existing = sales || editingLeadId === 'new' ? null : state.leads.find((lead) => lead.id === editingLeadId);
  const status = String(values.get('status') || '');
  if (!(sales ? salesLeadStages() : leadStages()).some(([value]) => value === status)) {
    showToast('Select a valid lead pipeline stage.', true);
    return;
  }
  const leadDate = sales ? localDateString() : parseDisplayDate(values.get('leadDate'));
  if (!leadDate) return showToast('Enter a valid date for the lead in DD/MM/YYYY format.', true);
  const googleLocation = String(values.get('googleLocation') || '').trim();
  if (googleLocation && !googleMapsUrl(googleLocation)) {
    showToast('Enter a valid Google Maps link for the lead.', true);
    return;
  }
  if (sales && (!googleLocation || !buildingImage)) {
    return showToast('Current location and building photo are required.', true);
  }
  const lead = {
    id: existing?.id || makeId('lead'),
    name,
    phone,
    leadDate,
    email: String(values.get('email') || '').trim(),
    project: String(values.get('project') || '').trim(),
    source: existing?.source || '',
    googleLocation,
    salesperson: existing ? existing.salesperson : currentActor().actor,
    ...(existing?.ownerUserId ? { ownerUserId: existing.ownerUserId } : {}),
    ...(buildingImage || existing?.buildingImage ? { buildingImage: buildingImage || existing.buildingImage } : {}),
    status,
    followUpDate: parseDisplayDate(values.get('followUpDate')) || '',
    notes: String(values.get('notes') || '').trim(),
    convertedAt: status === 'converted' ? existing?.convertedAt || now : '',
    createdAt: existing?.createdAt || now,
    updatedAt: now
  };
  if (existing) {
    state.leads = state.leads.map((entry) => entry.id === existing.id ? lead : entry);
  } else {
    state.leads.push(lead);
  }
  if (!saveState() && sales) {
    state.leads = state.leads.filter((entry) => entry.id !== lead.id);
    return;
  }
  editingLeadId = '';
  if (sales) salesLeadPage = 0;
  showView('leads');
  showToast(sales ? `${lead.name} was added to your leads.`
    : existing ? `${lead.name}'s lead details were updated.` : `${lead.name} was added to leads.`);
}

function updateSalesLeadStatus(leadId, status) {
  if (!isSalesCapture() || !hasPermission('leads.edit')) return showToast('Your assigned role cannot edit leads.', true);
  const lead = state.leads.find((entry) => entry.id === leadId);
  if (!lead || lead.status === 'converted') return showToast('This lead status cannot be changed.', true);
  if (!salesLeadStages().some(([id]) => id === status)) return showToast('Select a valid lead status.', true);
  if (lead.status === status) return;
  const previous = { status: lead.status, updatedAt: lead.updatedAt };
  Object.assign(lead, { status, updatedAt: new Date().toISOString() });
  if (!saveState()) {
    Object.assign(lead, previous);
    return showView('leads', { syncDrive: false });
  }
  showView('leads');
  showToast(`${lead.name}'s status was updated.`);
}

function updateSalesLeadFollowUp(form) {
  if (!isSalesCapture() || !hasPermission('leads.edit')) return showToast('Your assigned role cannot edit leads.', true);
  if (!salesFollowUpAvailable()) return showToast('Follow-up dates require the latest workspace update. Ask an Admin to apply it.', true);
  const lead = state.leads.find((entry) => entry.id === form.dataset.leadId);
  if (!lead || lead.status === 'converted') return showToast('This lead follow-up cannot be changed.', true);
  if (!validateDateFields(form) || !form.reportValidity()) return;
  const followUpDate = parseDisplayDate(new FormData(form).get('followUpDate'));
  if (followUpDate === null) return showToast('Enter a valid follow-up date in DD/MM/YYYY format.', true);
  if (lead.followUpDate === followUpDate) return;
  const previous = { followUpDate: lead.followUpDate, updatedAt: lead.updatedAt };
  Object.assign(lead, { followUpDate, updatedAt: new Date(Math.max(Date.now(), (Date.parse(lead.updatedAt) || 0) + 1)).toISOString() });
  if (!saveState()) {
    Object.assign(lead, previous);
    return showView('leads', { syncDrive: false });
  }
  showView('leads');
  showToast(`${lead.name}'s follow-up date was updated.`);
}

function convertLead(leadId) {
  const lead = state.leads.find((entry) => entry.id === leadId);
  if (!lead || lead.status === 'converted' || lead.status === 'lost') return;
  lead.status = 'converted';
  lead.convertedAt = new Date().toISOString();
  lead.updatedAt = lead.convertedAt;
  editingLeadId = '';
  saveState();
  showView('leads');
  showToast(`${lead.name} was converted to a customer. No quotation was created or linked.`);
}

function removeLead(leadId) {
  const lead = state.leads.find((entry) => entry.id === leadId);
  if (!lead || !window.confirm(`Remove lead for ${lead.name}? This cannot be undone.`)) return;
  state.leads = state.leads.filter((entry) => entry.id !== leadId);
  state.deletedLeadIds = [...new Set([...(state.deletedLeadIds || []), leadId])];
  if (editingLeadId === leadId) editingLeadId = '';
  saveState();
  showView('leads');
  showToast(`${lead.name} was removed from leads.`);
}

function addProjectTask() {
  const task = { id: makeId('task'), title: '', dueDate: '', done: false };
  projectDraftTasks.push(task);
  const list = document.getElementById('projectTaskList');
  if (!list) return;
  list.querySelector('.field-help')?.remove();
  list.insertAdjacentHTML('beforeend', renderProjectTaskRow(task, projectDraftTasks.length - 1));
  enhanceDateInputs(list);
  list.lastElementChild?.querySelector('[data-project-task-title]')?.focus();
}

function removeProjectTask(button) {
  const row = button.closest('[data-project-task-row]');
  const list = document.getElementById('projectTaskList');
  row?.remove();
  if (list && !list.querySelector('[data-project-task-row]')) {
    list.innerHTML = '<p class="field-help">No tasks yet. Add a task to get started.</p>';
  }
}

function addProjectPayment() {
  const form = document.getElementById('projectForm');
  if (!(form instanceof HTMLFormElement)) return;
  const amountInput = form.elements.namedItem('paymentAmount');
  const dateInput = form.elements.namedItem('paymentDate');
  const modeInput = form.elements.namedItem('paymentMode');
  const amountValue = Number(amountInput?.value);
  const amount = Number.isFinite(amountValue) ? Math.round(amountValue * 100) / 100 : 0;
  const date = parseDisplayDate(dateInput?.value) || '';
  const mode = String(modeInput?.value || '').trim();
  if (amount <= 0) {
    showToast('Enter a received amount greater than zero.', true);
    amountInput?.focus();
    return;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    showToast('Choose the date this payment was received.', true);
    dateInput?.focus();
    return;
  }
  if (!mode) {
    showToast('Enter the payment mode, such as UPI, cash or bank transfer.', true);
    modeInput?.focus();
    return;
  }

  projectDraftPayments.push({ id: makeId('payment'), amount, date, mode });
  amountInput.value = '';
  dateInput.value = dateInputValue(localDateString());
  modeInput.value = '';
  const list = document.getElementById('projectPaymentList');
  if (list) list.innerHTML = renderProjectPaymentRows(projectDraftPayments);
  refreshProjectPaymentSummary();
}

function removeProjectPayment(button) {
  projectDraftPayments = projectDraftPayments.filter((payment) => payment.id !== button.dataset.paymentId);
  const list = document.getElementById('projectPaymentList');
  if (list) list.innerHTML = renderProjectPaymentRows(projectDraftPayments);
  refreshProjectPaymentSummary();
}

function saveProjectFromForm() {
  const form = document.getElementById('projectForm');
  if (!(form instanceof HTMLFormElement) || !validateDateFields(form) || !form.reportValidity()) return;

  const values = new FormData(form);
  const existing = editingProjectId === 'new' ? null : state.projects.find((project) => project.id === editingProjectId);
  const estimateText = String(values.get('estimatedCost') ?? '').trim();
  const estimatedCost = estimateText ? projectCostEstimate(estimateText) : null;
  if ((!existing || estimateText) && estimatedCost === null) {
    showToast('Enter a valid estimated project cost before saving.', true);
    form.elements?.namedItem('estimatedCost')?.focus();
    return;
  }
  const sourceInvoiceId = existing?.sourceInvoiceId || projectDraftInvoiceId;
  const sourceInvoice = sourceInvoiceId ? state.invoices.find((invoice) => invoice.id === sourceInvoiceId) : null;
  const name = sourceInvoiceId
    ? existing?.name || sourceInvoice?.snapshot.projectName.trim() || (sourceInvoice ? `Invoice ${sourceInvoice.number}` : '')
    : String(values.get('name') || '').trim();
  const clientName = sourceInvoiceId
    ? existing?.clientName ?? sourceInvoice?.snapshot.clientName ?? ''
    : joinPersonName(selectedPersonTitle(form.elements?.namedItem('personTitle'), String(values.get('personTitle') || '')), String(values.get('clientName') || '').trim());
  const phone = String(values.get('phone') || '');
  if (!name) {
    showToast('Enter a project name before saving.', true);
    return;
  }
  if (sourceInvoiceId) {
    if (!/^[0-9]{10}$/.test(phone)) {
      showToast('Enter a phone number containing exactly 10 digits, with no spaces or letters.', true);
      form.elements?.namedItem('phone')?.focus();
      return;
    }
  } else if (!validatePersonDetails(clientName, phone, form.elements?.namedItem('clientName'), form.elements?.namedItem('phone'))) return;
  const googleLocation = String(values.get('googleLocation') || '').trim();
  if (googleLocation && !googleMapsUrl(googleLocation)) {
    showToast('Enter a valid Google Maps link for the project site.', true);
    return;
  }
  const startDate = parseDisplayDate(values.get('startDate')) || '';
  const targetDate = parseDisplayDate(values.get('targetDate')) || '';
  if (startDate && targetDate && targetDate < startDate) {
    showToast('Target completion cannot be earlier than the start date.', true);
    return;
  }

  const sourceLead = state.leads.find((lead) => lead.id === projectDraftLeadId);
  if (!existing && sourceInvoiceId) {
    if (!hasPermission('view.invoiceDetails') || !state.invoices.some((invoice) => invoice.id === sourceInvoiceId)) {
      showToast('The source invoice is unavailable or your role cannot view it. The project was not saved.', true);
      return;
    }
    if (state.projects.some((project) => project.sourceInvoiceId === sourceInvoiceId)) {
      showToast('This invoice already has a linked project. Open that project instead.', true);
      return;
    }
  }
  let progress;
  try {
    // A changed milestone or work % that was not recorded with the button is recorded on save.
    const update = readProjectProgressUpdate(form, true);
    const history = update ? [...projectDraftProgress, update.entry] : projectDraftProgress;
    const saved = existing?.progress || { history: [], deletedIds: [] };
    progress = normalizeProjectProgress({ history, deletedIds: [...saved.deletedIds,
      ...saved.history.filter((entry) => !history.some((item) => item.id === entry.id)).map((entry) => entry.id)] });
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Project progress could not be validated.', true);
    return;
  }
  const status = values.get('onHold') ? 'on_hold' : projectStatusFor({ progress });
  const salespersonValue = String(values.get('salesperson') || '');
  const salesperson = !salespersonValue
    || state.settings.salesExecutives.includes(salespersonValue)
    || salespersonValue === existing?.salesperson
    || salespersonValue === sourceLead?.salesperson
    ? salespersonValue
    : '';
  const tasks = Array.from(form.querySelectorAll('[data-project-task-row]'))
    .map((row) => ({
      id: String(row.dataset.taskId || makeId('task')),
      title: String(row.querySelector('[data-project-task-title]')?.value || '').trim(),
      dueDate: parseDisplayDate(row.querySelector('[data-project-task-date]')?.value) || '',
      done: row.querySelector('[data-project-task-done]')?.checked === true,
      remarks: String(row.querySelector('[data-project-task-remarks]')?.value || '').trim()
    }))
    .filter((task) => task.title);
  const now = new Date().toISOString();
  const project = {
    id: existing?.id || makeId('project'),
    sourceLeadId: existing?.sourceLeadId || projectDraftLeadId,
    sourceInvoiceId,
    name,
    clientName,
    phone,
    email: String(values.get('email') || '').trim(),
    address: String(values.get('address') || '').trim(),
    googleLocation,
    salesperson,
    status,
    startDate,
    targetDate,
    budget: sourceInvoiceId ? existing?.budget || 0 : Math.round(Math.max(0, Number(values.get('budget')) || 0) * 100) / 100,
    internalCostEstimate: estimatedCost,
    progress,
    amountPaid: sourceInvoiceId ? existing?.amountPaid || 0 : projectPaymentTotals({ payments: projectDraftPayments }).received,
    payments: sourceInvoiceId ? existing?.payments || [] : projectDraftPayments.map((payment) => ({ ...payment })),
    notes: String(values.get('notes') || '').trim(),
    tasks,
    createdAt: existing?.createdAt || now,
    updatedAt: now
  };
  const previousProjects = state.projects;
  if (existing) {
    state.projects = state.projects.map((entry) => entry.id === existing.id ? project : entry);
  } else {
    state.projects = [...state.projects, project];
  }
  if (!saveState()) {
    state.projects = previousProjects;
    return;
  }
  editingProjectId = '';
  projectDraftLeadId = '';
  projectDraftInvoiceId = '';
  projectDraftTasks = [];
  projectDraftPayments = [];
  projectDraftProgress = [];
  showView('projects');
  showToast(existing ? `${project.name} was updated.` : `${project.name} was added to projects.`);
}

function removeProject(projectId) {
  const project = state.projects.find((entry) => entry.id === projectId);
  if (!project || !window.confirm(`Remove project ${project.name} for ${project.clientName}? This cannot be undone.`)) return;
  state.projects = state.projects.filter((entry) => entry.id !== projectId);
  state.deletedProjectIds = [...new Set([...(state.deletedProjectIds || []), projectId])];
  if (editingProjectId === projectId) {
    editingProjectId = '';
    projectDraftLeadId = '';
    projectDraftInvoiceId = '';
    projectDraftTasks = [];
    projectDraftPayments = [];
    projectDraftProgress = [];
  }
  saveState();
  showView('projects');
  showToast(`${project.name} was removed from projects.`);
}

function handleAction(button) {
  if (replacingHistory) return;
  const quote = findQuote();
  const quoteId = button.dataset.quoteId;
  const leadId = button.dataset.leadId;
  const action = button.dataset.action;

  if (action === 'toggle-sidebar') return setSidebarCollapsed(!sidebarCollapsed);
  if (action === 'toggle-utility-nav') {
    if (sidebarCollapsed && !window.matchMedia('(max-width: 820px)').matches) {
      setSidebarCollapsed(false);
      return setUtilityNavigationOpen(true);
    }
    return setUtilityNavigationOpen(!utilityNavigationOpen);
  }
  if (action === 'close-mobile-menu') return setSidebarCollapsed(true);

  const requiredPermission = ACTION_PERMISSIONS[action];
  if (requiredPermission && !hasPermission(requiredPermission)) {
    showToast('Your assigned role does not have permission to perform that action.', true);
    return;
  }
  if (action === 'remove-authorized-signature') {
    const signature = SIGNATURE_IMAGES.find((entry) => entry.id === button.dataset.signatureId);
    if (signature && window.confirm(`Remove signature image ${signature.id} from future PDF exports?`)) saveAuthorizedSignature('', signature.id);
    return;
  }
  if (action === 'remove-terms-image') {
    if (window.confirm('Remove the image from future quotations and invoices?')) saveTermsImage('');
    return;
  }
  if (action === 'remove-quotation-qr') {
    const code = QUOTATION_QR_CODES.find((entry) => entry.id === button.dataset.qrId);
    if (code && window.confirm(`Remove the ${code.label} QR code from future quotations?`)) saveQuotationQrCode(code, '');
    return;
  }
  if (action === 'edit-invoice-payment') {
    const invoice = state.invoices.find((entry) => entry.id === button.dataset.invoiceId);
    if (replacingHistory || driveSyncInProgress || !driveHistoryReady || !navigator.onLine || editingInvoiceId
      || (editingInvoicePaymentId && editingInvoicePaymentId !== button.dataset.paymentId)
      || invoice?.payments.filter((entry) => entry.id === button.dataset.paymentId).length !== 1) {
      return showToast('Reconnect and finish invoice editing before opening this payment receipt.', true);
    }
    state.currentInvoiceId = invoice.id;
    editingInvoicePaymentId = button.dataset.paymentId;
    return showView('invoice', { syncDrive: false });
  }
  if (action === 'cancel-invoice-payment-edit') {
    editingInvoicePaymentId = '';
    return showView('invoice', { syncDrive: false });
  }
  if (action === 'delete-invoice-payment') {
    void deleteInvoicePayment(button.dataset.invoiceId, button.dataset.paymentId);
    return;
  }
  if (action === 'sync-drive') {
    const setup = document.getElementById('cloudSetup');
    const clientInput = document.getElementById('cloudClientId');
    if (setup && clientInput && !state.settings.googleDriveClientId.trim()) {
      driveConnectionError = 'Add the Google OAuth client ID in first-time setup, then continue.';
      try {
        setSidebarCollapsed(appStorage.getItem(SIDEBAR_PREFERENCE_KEY) !== 'expanded', false);
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'Storage is unavailable.';
        showToast(`The sidebar preference could not be read on this computer. ${detail}`, true);
      }
      showView(currentView);
      document.getElementById('cloudSetup').open = true;
      document.getElementById('cloudClientId').focus();
      showToast(driveConnectionError, true);
      return;
    }
    return syncDrive();
  }
  if (action === 'settings-section') {
    const page = button.dataset.settingsPage;
    if (!SETTINGS_PAGES.some(([id]) => id === page)) return showToast('This Settings section is not available.', true);
    if (page === 'bookkeeping' && !hasPermission('view.accounting')) return showToast('Your assigned role cannot view bookkeeping opening balances.', true);
    settingsPage = page;
    return showView('settings', { syncDrive: false });
  }
  const settingsActions = [
    'add-catalog-item',
    'remove-catalog-item',
    'edit-catalog-item',
    'done-catalog-item',
    'choose-catalog-csv',
    'download-catalog-sample',
    'add-package',
    'remove-package',
    'add-package-finish-option',
    'remove-package-finish-option',
    'remove-sales-executive',
    'remove-lead-stage',
    'remove-role-assignment'
  ];
  if ((!driveHistoryReady || !navigator.onLine) && !settingsActions.includes(action)) {
    showToast(storageCopy('Connect to Google Drive before opening or changing history.', 'Connect to the cloud workspace before opening or changing history.', 'Demo history is unavailable while this tab cannot save changes.'), true);
    return;
  }

  if (currentView === 'builder' && action === 'complete-quote-section') {
    return completeQuoteSection(button.dataset.section, quote);
  }
  if (currentView === 'builder' && action === 'edit-quote-section'
    && ['client', 'materials'].includes(button.dataset.section)) {
    return setQuoteSectionOpen(button.dataset.section, true);
  }

  if (action === 'add-template-field') {
    const section = button.closest('[data-template-section]');
    const fields = section?.querySelector('[data-template-fields]');
    if (!fields) return showToast('The template field list is unavailable.', true);
    if (fields.querySelectorAll('[data-template-field]').length >= DOCUMENT_TEMPLATE_FIELD_LIMIT) {
      return showToast(`A template can have at most ${DOCUMENT_TEMPLATE_FIELD_LIMIT} additional fields.`, true);
    }
    fields.insertAdjacentHTML('beforeend', renderDocumentTemplateField());
    fields.lastElementChild?.querySelector('input')?.focus();
    return;
  }
  if (action === 'remove-template-field') {
    button.closest('[data-template-field]')?.remove();
    return;
  }

  if (action === 'bookkeeping-tab') {
    if (!['accounts', 'entries', 'vendors', 'assets', 'owners', 'inbox'].includes(button.dataset.bookTab)) return showToast('This bookkeeping section is unavailable.', true);
    bookkeepingTab = button.dataset.bookTab;
    if (bookkeepingTab === 'inbox' && paymentInboxSource()) void loadPaymentInbox(true);
    return showView('bookkeeping', { syncDrive: false });
  }
  if (action === 'payment-inbox-review') {
    paymentInboxOpen = paymentInboxOpen === button.dataset.messageId ? '' : String(button.dataset.messageId || '');
    showView('bookkeeping', { syncDrive: false });
    if (paymentInboxOpen) document.querySelector('[data-payment-inbox-form] input[name="amount"]')?.focus();
    return;
  }
  if (action === 'payment-inbox-status') return setPaymentInboxStatus(String(button.dataset.messageId || ''), button.dataset.status);
  if (action === 'payment-inbox-filter') {
    if (!['pending', 'booked', 'ignored'].includes(button.dataset.filter)) return;
    paymentInboxFilter = button.dataset.filter;
    paymentInboxOpen = '';
    return showView('bookkeeping', { syncDrive: false });
  }
  if (action === 'payment-inbox-refresh') {
    const request = loadPaymentInbox(true);
    showView('bookkeeping', { syncDrive: false });
    return request;
  }
  if (action === 'bookkeeping-void') return voidBookkeepingEntry(button.dataset.entryId);
  if (action === 'settings-edit-record') {
    settingsEditRecord = settingsEditRecord === button.dataset.recordKey ? '' : String(button.dataset.recordKey || '');
    showView('settings', { syncDrive: false });
    if (settingsEditRecord) document.querySelector('tr.record-form-row input[name="name"]')?.focus();
    return;
  }
  if (action === 'export-vendors-csv') return downloadVendorsCsv();
  if (action === 'download-vendors-template') return downloadVendorsCsv(true);
  if (action === 'choose-vendors-csv') return document.getElementById('vendorsCsvInput')?.click();
  if (action === 'bookkeeping-sell-asset') {
    bookkeepingSellAssetId = bookkeepingSellAssetId === button.dataset.entryId ? '' : String(button.dataset.entryId || '');
    showView('bookkeeping', { syncDrive: false });
    if (bookkeepingSellAssetId) document.querySelector('[data-bookkeeping-asset="sell"] input[name="amount"]')?.focus();
    return;
  }
  if (action === 'bookkeeping-pay-bill') {
    bookkeepingPayBillId = bookkeepingPayBillId === button.dataset.entryId ? '' : String(button.dataset.entryId || '');
    showView('bookkeeping', { syncDrive: false });
    if (bookkeepingPayBillId) document.querySelector('[data-pay-bill-form] input[name="amount"]')?.focus();
    return;
  }
  if (action === 'business-report-tab') {
    if (!['invoices', 'customers', 'quotations', 'projects', 'collection', 'deposits', 'income', 'spending', 'vendors', 'liabilities', 'profit-loss', 'owners', 'balance-sheet'].includes(button.dataset.reportTab)) {
      return showToast('This report is unavailable.', true);
    }
    businessReportTab = button.dataset.reportTab;
    return showView('reports', { syncDrive: false });
  }
  if (action === 'ledger-open' || action === 'cashbook-open') {
    accountingTab = action === 'ledger-open' ? 'ledger' : 'cashbook';
    return showView('accounting', { syncDrive: false });
  }
  if (action === 'ledger-activate') return void activateLedger();
  if (action === 'ledger-add-line') {
    const lines = document.getElementById('ledgerLines');
    if (!lines || lines.querySelectorAll('[data-ledger-line]').length >= 100) return showToast('A journal can contain at most 100 lines.', true);
    lines.insertAdjacentHTML('beforeend', ledgerLineMarkup([...LEDGER_DEFAULT_ACCOUNTS, ...state.ledgerAccounts]));
    return;
  }
  if (action === 'ledger-remove-line') {
    const lines = document.getElementById('ledgerLines');
    if (!lines || lines.querySelectorAll('[data-ledger-line]').length <= 2) return showToast('A journal needs at least two lines.', true);
    button.closest('[data-ledger-line]')?.remove();
    return;
  }
  if (action === 'accounting-edit') {
    const entry = state.accountingEntries.find((candidate) => candidate.id === button.dataset.entryId);
    if (!entry) return showToast('This cashbook entry could not be found.', true);
    editingAccountingEntryId = entry.id;
    return showView('accounting', { syncDrive: false });
  }
  if (action === 'accounting-cancel') {
    editingAccountingEntryId = '';
    return showView('accounting', { syncDrive: false });
  }
  if (action === 'accounting-delete') return deleteAccountingEntry(button.dataset.entryId);
  if (action === 'replace-with-sample-data') return replaceWithSampleData();
  if (action === 'clear-workspace-history') return void clearWorkspaceHistory();
  if (action === 'reset-bookkeeping') return void resetBookkeeping();
  if (action === 'fill-bookkeeping-sample') return void resetBookkeeping(true);
  if (action === 'bulk-delete-quotes' || action === 'bulk-delete-invoices') {
    const type = action === 'bulk-delete-quotes' ? 'quotes' : 'invoices';
    const ids = [...pageContent.querySelectorAll(`[data-bulk-select="${type}"]:checked:not(:disabled)`)].map((input) => input.value);
    return bulkDeleteDocuments(type, ids);
  }
  if (action === 'export-leads-xls') return exportLeadsToExcel();
  if (action === 'export-all-leads-xls') return exportLeadsToExcel(true);
  if (action === 'new-customer') {
    editingCustomerId = 'new';
    return showView('customers');
  }
  if (action === 'open-customer') {
    if (!state.customers.some((entry) => entry.id === button.dataset.customerId)) return showToast('This customer could not be found.', true);
    currentCustomerId = button.dataset.customerId;
    editingCustomerId = '';
    return showView('customers');
  }
  if (action === 'create-customer-quote') {
    const customer = state.customers.find((entry) => entry.id === button.dataset.customerId);
    if (!customer) return showToast('This customer could not be found.', true);
    return createQuote(null, customer);
  }
  if (action === 'edit-customer') {
    if (!state.customers.some((entry) => entry.id === button.dataset.customerId)) return showToast('This customer could not be found.', true);
    editingCustomerId = button.dataset.customerId;
    return showView('customers');
  }
  if (action === 'delete-customer') return removeCustomer(button.dataset.customerId);
  if (action === 'cancel-customer-edit') {
    editingCustomerId = '';
    return showView('customers');
  }
  if (action === 'save-inline-customer') {
    const container = button.closest('[data-inline-customer]');
    const customer = saveCustomer(container, true);
    if (!customer) return;
    const select = pageContent.querySelector('[data-customer-select]');
    select.add(new Option(`${customer.name || 'Customer'} - ${customer.phone}`, customer.id));
    select.value = customer.id;
    selectCustomer(customer.id);
    if (editingInvoiceId && currentView === 'invoice') backupInvoiceEdit();
    container.querySelectorAll('[data-customer-field]').forEach((input) => { input.value = ''; });
    delete container.dataset.customerPrefilled;
    container.open = false;
    updateNavigation();
    return showToast('Customer saved and selected.');
  }
  if (action === 'create-package-quote' && quote) return createPackageQuoteFromProposal(quote);
  if (action === 'create-invoice-from-quote') return startInvoiceConversion(quoteId || quote?.id);
  if (action === 'confirm-create-invoice') return openInvoiceAssignmentDialog(quoteId || quote?.id);
  if (action === 'open-invoice') {
    const invoice = state.invoices.find((entry) => entry.id === button.dataset.invoiceId);
    if (!invoice) return showToast('This invoice could not be found.', true);
    state.currentInvoiceId = invoice.id;
    currentInvoiceVersionId = '';
    invoiceVersionCustomerId = '';
    return showView('invoice');
  }
  if (action === 'open-invoice-version') {
    const invoice = state.invoices.find((entry) => entry.id === button.dataset.invoiceId);
    const version = invoice?.versions.find((entry) => entry.id === button.dataset.versionId);
    if (!invoice || !version) return showToast('This invoice version could not be found.', true);
    state.currentInvoiceId = invoice.id;
    currentInvoiceVersionId = version.id;
    invoiceVersionCustomerId = button.dataset.customerId || '';
    return showView('invoice');
  }
  if (action === 'edit-invoice') {
    const invoice = state.invoices.find((entry) => entry.id === button.dataset.invoiceId);
    if (!invoice) return showToast('This invoice could not be found.', true);
    state.currentInvoiceId = invoice.id;
    if (!beginInvoiceEdit(invoice)) return;
    return showView('invoice');
  }
  if (action === 'cancel-invoice-edit') {
    return leaveInvoiceEditor(() => {
      editingInvoiceId = '';
      invoiceDraftSnapshot = null;
      invoiceDraftItems = [];
      invoiceEditBaseline = null;
      invoiceEditBaseVersionId = '';
      invoiceEditDraftId = '';
      showView('invoice');
    });
  }
  if (action === 'save-invoice-draft') {
    if (!finishInvoiceDraft()) return;
    editingInvoiceId = '';
    invoiceDraftSnapshot = null;
    invoiceDraftItems = [];
    invoiceEditBaseline = null;
    invoiceEditBaseVersionId = '';
    invoiceEditDraftId = '';
    return showView('invoice');
  }
  if (action === 'add-invoice-item' || action === 'add-invoice-heading'
    || action === 'move-invoice-line' || action === 'remove-invoice-line') {
    const invoice = state.invoices.find((entry) => entry.id === editingInvoiceId);
    if (!invoice) return showToast('Open an invoice before editing its items.', true);
    invoiceDraftSnapshot = readInvoiceDraftSnapshot() || invoiceDraftSnapshot;
    invoiceDraftItems = invoiceDraftSnapshot?.items || readInvoiceDraftItems();
    if (action === 'add-invoice-item') {
      invoiceDraftItems.push({
        id: makeId('line'),
        type: 'item',
        catalogId: '',
        name: '',
        description: '',
        quantity: 1,
        pricingBasis: 'sft',
        sft: 1,
        rate: 0,
        rates: Object.fromEntries(invoice.snapshot.packageDefinitions.map((entry) => [entry.id, 0]))
      });
    } else if (action === 'add-invoice-heading') {
      invoiceDraftItems.push({ id: makeId('heading'), type: 'header', title: '' });
    } else if (action === 'remove-invoice-line') {
      invoiceDraftItems = invoiceDraftItems.filter((line) => line.id !== button.dataset.lineId);
    } else {
      const currentIndex = invoiceDraftItems.findIndex((line) => line.id === button.dataset.lineId);
      const nextIndex = currentIndex + Number(button.dataset.direction);
      if (currentIndex >= 0 && nextIndex >= 0 && nextIndex < invoiceDraftItems.length) {
        const [line] = invoiceDraftItems.splice(currentIndex, 1);
        invoiceDraftItems.splice(nextIndex, 0, line);
      }
    }
    if (invoiceDraftSnapshot) invoiceDraftSnapshot.items = invoiceDraftItems;
    showView('invoice');
    backupInvoiceEdit();
    if (action === 'add-invoice-item') {
      pageContent.querySelector(`[data-catalog-search="${CSS.escape(invoiceDraftItems[invoiceDraftItems.length - 1].id)}"]`)?.focus();
    } else if (action === 'add-invoice-heading') {
      pageContent.querySelector(`[data-invoice-line-id="${CSS.escape(invoiceDraftItems[invoiceDraftItems.length - 1].id)}"] [data-invoice-line-field="title"]`)?.focus();
    }
    return;
  }
  if (action === 'whatsapp-send') return openWhatsAppCompose(button);
  if (action === 'print-invoice' || action === 'export-invoice-pdf' || action === 'share-invoice-pdf') {
    const invoice = state.invoices.find((entry) => entry.id === button.dataset.invoiceId);
    if (!invoice) return showToast('This invoice could not be found.', true);
    if (invoice.snapshot.signatureImage === '2' && !state.settings.authorizedSignatureImage2) {
      return showToast('Signature image 2 is missing. Upload it in Settings or edit the invoice to select image 1 before exporting.', true);
    }
    if (action === 'share-invoice-pdf') return prepareInvoiceShare(invoice, button);
    return action === 'print-invoice' ? printSalesInvoice(invoice) : exportSalesInvoicePdf(invoice);
  }
  if (action === 'export-project-invoice') {
    const project = state.projects.find((entry) => entry.id === button.dataset.projectId);
    if (!project || !projectFinancials(project)) return showToast('The project or its linked invoice financials are unavailable.', true);
    return exportProjectInvoicePdf(project);
  }
  if (action === 'export-invoice-statement') {
    const invoice = state.invoices.find((entry) => entry.id === button.dataset.invoiceId);
    if (!invoice) return showToast('This invoice could not be found.', true);
    if (editingInvoiceId === invoice.id) return showToast('Save or cancel invoice changes before exporting the statement.', true);
    if (invoice.snapshot.signatureImage === '2' && !state.settings.authorizedSignatureImage2) {
      return showToast('Signature image 2 is missing. Upload it in Settings or edit the invoice to select image 1 before exporting.', true);
    }
    return exportPaymentStatementPdf(renderInvoicePaymentStatement(invoice), 'Invoice payment statement', invoice.number, invoice.clientName);
  }
  if (action === 'new-project') {
    editingProjectId = 'new';
    projectDraftLeadId = '';
    projectDraftInvoiceId = '';
    projectDraftTasks = [];
    projectDraftPayments = [];
    projectDraftProgress = [];
    return showView('projects');
  }
  if (action === 'create-project-from-lead') {
    const sourceLead = state.leads.find((lead) => lead.id === leadId);
    if (!sourceLead || sourceLead.status === 'lost') return;
    editingProjectId = 'new';
    projectDraftLeadId = sourceLead.id;
    projectDraftInvoiceId = '';
    projectDraftTasks = [];
    projectDraftPayments = [];
    projectDraftProgress = [];
    return showView('projects');
  }
  if (action === 'create-project-from-invoice') {
    if (!hasPermission('view.invoiceDetails') || !hasPermission('view.projects')) return showToast('Your assigned role cannot create a project from this invoice.', true);
    const invoice = state.invoices.find((entry) => entry.id === button.dataset.invoiceId);
    if (!invoice) return showToast('The source invoice could not be found.', true);
    if (state.projects.some((project) => project.sourceInvoiceId === invoice.id)) {
      return showToast('This invoice already has a linked project.', true);
    }
    editingProjectId = 'new';
    projectDraftLeadId = '';
    projectDraftInvoiceId = invoice.id;
    projectDraftTasks = [];
    projectDraftPayments = [];
    projectDraftProgress = [];
    return showView('projects');
  }
  if (action === 'view-invoice-project') {
    const project = state.projects.find((entry) => entry.id === button.dataset.projectId);
    if (!project) return showToast('The linked project could not be found.', true);
    const invoice = state.invoices.find((entry) => entry.id === project.sourceInvoiceId);
    projectSearch = invoice && hasPermission('view.invoices') ? invoice.number : project.name;
    projectStatusFilter = '';
    return showView('projects', { preserveSearch: true });
  }
  if (action === 'project-phase-filter') {
    const phase = button.dataset.phase;
    if (phase !== 'on_hold' && !projectMilestoneLabels().some((entry) => entry.id === phase)) return showToast('This project milestone is unavailable.', true);
    projectStatusFilter = projectStatusFilter === phase ? '' : phase;
    const filter = document.getElementById('projectStageFilter');
    if (filter) filter.value = projectStatusFilter;
    return refreshProjectList();
  }
  if (action === 'edit-project') {
    const project = state.projects.find((entry) => entry.id === button.dataset.projectId);
    if (!project) return;
    editingProjectId = project.id;
    projectDraftLeadId = project.sourceLeadId;
    projectDraftInvoiceId = project.sourceInvoiceId || '';
    projectDraftTasks = project.tasks.map((task) => ({ ...task }));
    projectDraftPayments = project.payments.map((payment) => ({ ...payment }));
    projectDraftProgress = project.progress.history.map((entry) => ({ ...entry }));
    return showView('projects');
  }
  if (action === 'cancel-project-edit') {
    editingProjectId = '';
    projectDraftLeadId = '';
    projectDraftInvoiceId = '';
    projectDraftTasks = [];
    projectDraftPayments = [];
    projectDraftProgress = [];
    return showView('projects');
  }
  if (action === 'add-project-task') return addProjectTask();
  if (action === 'remove-project-task') return removeProjectTask(button);
  if (action === 'add-project-payment') return addProjectPayment();
  if (action === 'remove-project-payment') return removeProjectPayment(button);
  if (action === 'delete-project') return removeProject(button.dataset.projectId);
  if (action === 'add-project-progress') return addProjectProgress();
  if (action === 'remove-project-progress') return removeProjectProgress(button);
  if (action === 'add-project-milestone') {
    const list = document.getElementById('projectMilestoneList');
    if (!list) return showToast('Open Settings > Projects before adding milestones.', true);
    if (list.querySelectorAll('[data-milestone-setting]').length >= 12) return showToast('A project can have at most 12 milestones.', true);
    list.insertAdjacentHTML('beforeend', renderProjectMilestoneRow());
    list.lastElementChild?.querySelector('[name="name"]')?.focus();
    return;
  }
  if (action === 'remove-project-milestone') {
    const row = button.closest('[data-milestone-setting]');
    if (!row) return showToast('This milestone could not be found.', true);
    row.remove();
    return;
  }
  if (action === 'add-team-employee' || action === 'add-team-role') {
    const list = document.getElementById(action === 'add-team-employee' ? 'invoiceTeamEmployees' : 'invoiceTeamRoles');
    const form = document.getElementById('invoiceTeamSettingsForm');
    if (!list || !form) return showToast('Open Settings > Invoice first.', true);
    list.insertAdjacentHTML('beforeend', action === 'add-team-employee'
      ? renderInvoiceTeamEmployee({ id: makeId('employee'), name: '', phone: '' }, invoiceTeamFormRoles(form))
      : renderInvoiceTeamRole({ id: makeId('role'), name: '' }));
    if (action === 'add-team-role') refreshInvoiceTeamRoleOptions(form);
    list.lastElementChild?.querySelector('input')?.focus();
    return;
  }
  if (action === 'remove-team-row') {
    const row = button.closest('[data-team-employee], [data-team-role]');
    if (!row) return showToast('The employee or role could not be found.', true);
    const form = row.closest('#invoiceTeamSettingsForm');
    const roleId = row.dataset.teamRole;
    if (roleId && [...form.querySelectorAll('[data-team-employee] select[name="roleId"]')].some((select) => select.value === roleId)) {
      return showToast('Clear or reassign this default role on its employee before removing it.', true);
    }
    row.remove();
    if (roleId) refreshInvoiceTeamRoleOptions(form);
    return;
  }
  if (action === 'remove-team-photo') {
    const row = button.closest('[data-team-employee]');
    if (!row) return showToast('The employee could not be found.', true);
    const input = row.querySelector('[data-team-photo-input]');
    input.dataset.photoRead = makeId('photo-read');
    delete input.dataset.photoLoading;
    row.querySelector('[name="photo"]').value = '';
    row.querySelector('[data-team-photo-preview]').innerHTML = '<span class="field-help">No photo uploaded.</span>';
    showToast('Photo removed from this form. Save employees and roles to keep the change.');
    return;
  }
  if (action === 'move-team-role') {
    const row = button.closest('[data-team-role]');
    if (!row) return showToast('The role could not be found.', true);
    if (button.dataset.direction === '-1' && row.previousElementSibling) row.previousElementSibling.before(row);
    else if (button.dataset.direction === '1' && row.nextElementSibling) row.nextElementSibling.after(row);
    return;
  }
  if (action === 'add-invoice-process') {
    const list = document.getElementById('invoiceProcessRows');
    if (!list) return showToast('Open Settings > Invoice first.', true);
    const codes = new Set([...list.querySelectorAll('[name="code"]')].map((input) => input.value.trim().toUpperCase()));
    let number = 1;
    while (codes.has(`P${number}`)) number += 1;
    list.insertAdjacentHTML('beforeend', renderInvoiceProcessRow({
      id: makeId('invoice-process-step'), code: `P${number}`, description: '', basisPoints: 0
    }));
    list.lastElementChild?.querySelector('[name="description"]')?.focus();
    return;
  }
  if (action === 'remove-invoice-process' || action === 'move-invoice-process') {
    const row = button.closest('[data-invoice-process-row]');
    if (!row) return showToast('The process milestone could not be found.', true);
    if (action === 'remove-invoice-process') row.remove();
    else if (button.dataset.direction === '-1' && row.previousElementSibling) row.previousElementSibling.before(row);
    else if (button.dataset.direction === '1' && row.nextElementSibling) row.nextElementSibling.after(row);
    return;
  }
  if (action === 'new-lead') {
    if (isSalesCapture()) {
      salesLeadPage = -1;
      return showView('leads');
    }
    editingLeadId = 'new';
    showView('leads');
    if (button.id === 'newLeadAction' || window.matchMedia?.('(max-width: 820px)').matches) {
      pageContent.querySelector('.lead-editor')?.scrollIntoView({ block: 'start' });
    }
    return;
  }
  if (action === 'sales-lead-page') {
    if (!isSalesCapture()) return;
    const index = Number(button.dataset.index);
    salesLeadPage = Number.isSafeInteger(index) && index >= -1 ? index : -1;
    return showView('leads', { syncDrive: false });
  }
  if (action === 'clear-lead-filters') {
    leadSearch = '';
    leadStatusFilter = '';
    leadGeneratedByFilter = '';
    leadDateFrom = '';
    leadDateTo = '';
    for (const id of ['leadSearch','leadStageFilter','leadGeneratedByFilter','leadDateFrom','leadDateTo']) {
      const input = document.getElementById(id);
      if (input) { input.value = ''; input.setCustomValidity?.(''); }
    }
    return refreshLeadList({refreshInsights:true});
  }
  if (action === 'use-lead-location') return useLeadCurrentLocation(button);
  if (action === 'edit-lead') {
    if (!state.leads.some((lead) => lead.id === leadId)) return;
    editingLeadId = leadId;
    return showView('leads');
  }
  if (action === 'cancel-lead-edit') {
    editingLeadId = '';
    return showView('leads');
  }
  if (action === 'convert-lead') return convertLead(leadId);
  if (action === 'delete-lead') return removeLead(leadId);
  if (action === 'new-quote') return createQuote();
  if (action === 'show-dashboard') return showView('dashboard');
  if (action === 'edit-quote') {
    if (!state.quotes.some((entry) => entry.id === quoteId)) return;
    state.currentQuoteId = quoteId;
    return showView('builder');
  }
  if (action === 'duplicate-quote') {
    const source = state.quotes.find((entry) => entry.id === quoteId);
    if (source) createQuote(source);
    return;
  }
  if (action === 'approve-quote') return approveQuote(quoteId);
  if (action === 'delete-quote') return removeQuote(quoteId);
  if (action === 'save-quote' && quote) {
    if (!validateForPrint(quote)) return;
    if (!finishQuoteEdit('saved')) return;
    showToast(`Quotation ${quote.number} was saved. ${storageCopy('Google Drive is syncing the change.', 'The cloud workspace is syncing the change.', 'Changes stay in this demo tab.')}`);
    updateNavigation();
    return;
  }
  if (action === 'print-quote' && quote) return printQuote(quote);
  if (action === 'export-quote-pdf' && quote) return exportQuotePdf(quote);
  if (action === 'add-item' && quote) return addLineItem(quote, 'item');
  if (action === 'add-heading' && quote) return addLineItem(quote, 'header');
  if (action === 'add-room-heading' && quote) return addLineItem(quote, 'room');
  if (action === 'move-line' && quote) return moveLine(quote, button.dataset.lineId, Number(button.dataset.direction));
  if (action === 'remove-line' && quote) {
    quote.items = quote.items.filter((item) => item.id !== button.dataset.lineId);
    quote.updatedAt = new Date().toISOString();
    saveState();
    return showView('builder');
  }
  if (action === 'save-library' && quote) {
    const line = quote.items.find((item) => item.id === button.dataset.lineId);
    if (line?.type === 'item' && syncLineToLibrary(quote, line)) {
      saveState();
      showView('builder');
      return showToast(`${line.name} and its package prices were saved to the line item library.`);
    }
  }
  if (action === 'update-library' && quote) {
    const line = quote.items.find((item) => item.id === button.dataset.lineId);
    if (line?.type === 'item' && syncLineToLibrary(quote, line)) {
      saveState();
      showView('builder');
      return showToast(`${line.name} and its package prices were updated in the line item library.`);
    }
  }
  if (action === 'edit-catalog-item' || action === 'done-catalog-item') {
    const item = state.settings.items.find((entry) => entry.id === button.dataset.catalogId);
    if (!item) return showToast('This line item could not be found.', true);
    editingCatalogItemId = action === 'edit-catalog-item' ? item.id : '';
    return showView(currentView, { syncDrive: false });
  }
  if (action === 'choose-catalog-csv') return document.getElementById('catalogCsvInput')?.click();
  if (action === 'download-catalog-sample') return downloadCatalogSampleCsv();
  if (action === 'export-catalog-csv') return exportCatalogCsv();
  if (action === 'add-catalog-item') return addCatalogItem();
  if (action === 'remove-catalog-item') {
    const item = state.settings.items.find((entry) => entry.id === button.dataset.catalogId);
    if (!item) return;
    if (!window.confirm(`Remove “${item.name || 'this line item'}” from the library? It will remain in any quotation that already uses it.`)) return;
    state.settings.items = state.settings.items.filter((entry) => entry.id !== item.id);
    state.deletedCatalogItemIds = [...new Set([...(state.deletedCatalogItemIds || []), item.id])];
    state.settings.updatedAt = new Date().toISOString();
    saveState();
    showView(currentView, { syncDrive: false });
    return showToast(`${item.name || 'Line item'} was removed from the library.`);
  }
  if (action === 'add-package') return addPackage();
  if (action === 'remove-package') return removePackage(button.dataset.packageId);
  if (action === 'add-package-finish-option') return addPackageFinishOption(button.dataset.packageId);
  if (action === 'remove-package-finish-option') {
    return removePackageFinishOption(button.dataset.packageId, Number(button.dataset.optionIndex));
  }
  if (action === 'remove-sales-executive') return removeSalesExecutive(Number(button.dataset.salesExecutiveIndex));
  if (action === 'remove-lead-stage') return removeLeadStage(button.dataset.leadStageId);
  if (action === 'remove-role-assignment') return removeRoleAssignment(button.dataset.roleEmail);
  if (action === 'change-drive-account') {
    driveAccountEmail = '';
    return syncDrive(true);
  }
  if (action === 'upload-drive-pdf') return document.getElementById('pdfUploadInput').click();
}

document.addEventListener('click', (event) => {
  if (replacingHistory) {
    event.preventDefault();
    return;
  }
  const catalogOption = event.target.closest('[data-catalog-option]');
  if (catalogOption) {
    const permission = currentView === 'invoice' ? 'invoices.edit' : 'quotes.edit';
    if (!hasPermission(permission)) return showToast('Your assigned role cannot edit this document.', true);
    return chooseCatalogItem(catalogOption.dataset.lineId, catalogOption.dataset.catalogOption);
  }
  if (!event.target.closest('.catalog-picker')) {
    pageContent.querySelectorAll('.catalog-results').forEach((results) => {
      results.hidden = true;
      results.parentElement.querySelector('[data-catalog-search]')?.setAttribute('aria-expanded', 'false');
    });
  }
  const customerSummary = event.target.closest('[data-inline-customer] > summary');
  if (customerSummary) {
    const container = customerSummary.parentElement;
    if (!container.open && hasPermission('customers.edit') && driveHistoryReady && navigator.onLine) prefillInlineCustomer(container);
  }
  const navigation = event.target.closest('[data-nav]');
  if (navigation) {
    if (window.matchMedia('(max-width: 820px)').matches) {
      setSidebarCollapsed(true, false);
    }
    if (navigation.dataset.nav === currentView) return;
    if (currentView === 'builder') return leaveQuoteEditor(() => showView(navigation.dataset.nav));
    if (currentView === 'invoice' && editingInvoiceId) return leaveInvoiceEditor(() => showView(navigation.dataset.nav));
    return showView(navigation.dataset.nav);
  }

  const leadFilter = event.target.closest('[data-lead-filter]');
  if (leadFilter) {
    leadStatusFilter = leadStatusFilter === leadFilter.dataset.leadFilter ? '' : leadFilter.dataset.leadFilter;
    const filter = document.getElementById('leadStageFilter');
    if (filter) filter.value = leadStatusFilter;
    document.querySelectorAll('[data-lead-filter]').forEach((button) => {
      const selected = button.dataset.leadFilter === leadStatusFilter;
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    refreshLeadList();
    return;
  }

  const actionButton = event.target.closest('[data-action]');
  if (actionButton) {
    if (currentView === 'builder' && actionButton.dataset.action === 'create-invoice-from-quote'
      && quoteEdit && quoteEdit.quote.id === actionButton.dataset.quoteId && hasPermission('invoices.edit')
      && driveHistoryReady && navigator.onLine) {
      if (!finishQuoteEdit(quoteEdit.quote.status)) return;
      quoteEdit = null;
      return handleAction(actionButton);
    }
    const leaveActions = ['new-quote', 'new-lead', 'show-dashboard', 'edit-quote', 'duplicate-quote',
      'create-package-quote', 'create-invoice-from-quote', 'open-invoice'];
    if (currentView === 'builder' && leaveActions.includes(actionButton.dataset.action)) {
      return leaveQuoteEditor(() => handleAction(actionButton));
    }
    if (currentView === 'invoice' && editingInvoiceId && leaveActions.includes(actionButton.dataset.action)) {
      return leaveInvoiceEditor(() => {
        editingInvoiceId = '';
        invoiceDraftSnapshot = null;
        invoiceDraftItems = [];
        invoiceEditBaseline = null;
        invoiceEditBaseVersionId = '';
        invoiceEditDraftId = '';
        handleAction(actionButton);
      });
    }
    handleAction(actionButton);
  }
});

function refreshLeadList({refreshInsights = false} = {}) {
  const list = document.getElementById('leadListTable');
  if (!list) return;
  const matches = filterLeads();
  const template = document.createElement('div');
  template.innerHTML = renderLeadList(matches);
  const replacement = template.querySelector('#leadListTable');
  if (replacement) list.replaceWith(replacement);
  if (refreshInsights) {
    const leads = filterLeads({ignoreStage:true});
    const pipeline = document.getElementById('leadPipelineChart');
    const performance = document.getElementById('leadPerformanceChart');
    if (pipeline) pipeline.outerHTML = renderLeadPipeline(leads);
    if (performance) performance.outerHTML = renderSalesPerformance(leads);
    const summary = document.getElementById('leadOverviewSummary');
    if (summary) summary.textContent = `Lead overview · ${leads.length} ${leads.length === 1 ? 'lead' : 'leads'}`;
  }
  applyRoleUi();
  const count = document.getElementById('leadResultCount');
  if (count) count.textContent = `${matches.length} ${matches.length === 1 ? 'lead' : 'leads'}`;
}

function refreshProjectList() {
  const list = document.getElementById('projectListTable');
  if (!list) return;
  const matches = filterProjects();
  const template = document.createElement('div');
  template.innerHTML = renderProjectList(matches);
  const replacement = template.querySelector('#projectListTable');
  if (replacement) list.replaceWith(replacement);
  const progress = document.getElementById('projectTaskProgress');
  if (progress) progress.innerHTML = renderProjectTaskProgress(matches);
  const overview = document.getElementById('projectOverview');
  if (overview) overview.innerHTML = renderProjectOverview(matches);
  applyRoleUi();
  const count = document.getElementById('projectResultCount');
  if (count) count.textContent = `${matches.length} ${matches.length === 1 ? 'project' : 'projects'}`;
}

document.addEventListener('change', (event) => {
  const target = event.target;
  if (target instanceof HTMLSelectElement && ['mode', 'accountId'].includes(target.name)
    && target.closest('#invoicePaymentForm, [data-invoice-payment-edit], [data-payment-inbox-form]')) {
    updateOwnerPaymentSelection(target.closest('form'), target);
    return;
  }
  if (target instanceof HTMLSelectElement && target.name === 'accountId' && target.closest('[data-bookkeeping-asset="buy"]')) {
    updateBookkeepingAssetPurchaseDate(target.closest('form'));
    return;
  }
  if (target instanceof HTMLSelectElement && target.dataset?.salesLeadStatus !== undefined) {
    updateSalesLeadStatus(target.dataset.leadId, target.value);
    return;
  }
  if (target instanceof HTMLSelectElement && target.dataset?.paymentInboxKind !== undefined) {
    paymentInboxKinds[String(target.dataset.messageId || '')] = target.value;
    showView('bookkeeping', { syncDrive: false });
    return;
  }
  if (target instanceof HTMLInputElement && target.dataset?.oldDuesToggle !== undefined) {
    const project = target.closest('form')?.querySelector('select[name="projectId"]');
    if (project) {
      project.disabled = target.checked;
      project.required = !target.checked;
      if (target.checked) project.value = '';
    }
    return;
  }
  if (target instanceof HTMLSelectElement && target.name === 'entryKind') {
    if (!hasPermission('accounting.edit')) return showToast('Your assigned role cannot change bookkeeping entries.', true);
    const type = target.value.split('-')[0];
    for (const fields of target.closest('form').querySelectorAll('[data-entry-fields]')) {
      fields.hidden = fields.dataset.entryFields !== type;
      for (const input of fields.querySelectorAll('input, select')) input.disabled = fields.hidden;
    }
    return;
  }
  if (target instanceof HTMLSelectElement && target.name === 'progressMilestone') {
    const percent = target.form?.elements.namedItem('progressPercent');
    const usual = target.selectedOptions[0]?.dataset.workPercent;
    if (percent && usual !== undefined) percent.value = usual;
    return;
  }
  const periodForm = target.closest('[data-period-form]');
  if (periodForm && ((target instanceof HTMLSelectElement && target.name === 'preset')
    || (target instanceof HTMLInputElement && ['start', 'end'].includes(target.name)))) {
    const permission = permissionForInput(target);
    if (permission && !hasPermission(permission)) return showToast('Your assigned role cannot change this report.', true);
    const preset = periodForm.querySelector('[name="preset"]');
    const start = periodForm.querySelector('[name="start"]');
    const end = periodForm.querySelector('[name="end"]');
    if (target === preset) {
      try {
        const dates = reportPresetDates(preset.value);
        if (dates) {
          start.value = dates.start;
          end.value = dates.end;
        }
      } catch (error) {
        return showToast(error instanceof Error ? error.message : 'Choose a valid report period.', true);
      }
    } else {
      preset.value = 'custom';
    }
    start.required = end.required = preset.value !== 'all';
    return;
  }
  if (target instanceof HTMLSelectElement && target.closest('#accountingForm') && target.name === 'type') {
    const category = pageContent.querySelector('#accountingForm [name="category"]');
    const categories = ACCOUNTING_CATEGORIES[target.value];
    if (category && categories && !categories.includes(category.value)) category.value = categories[0];
  }
});

document.addEventListener('submit', (event) => {
  if (event.target instanceof HTMLFormElement && event.target.hasAttribute('data-inventory-form')) {
    event.preventDefault();
    return void saveInventoryForm(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'invoiceProcessSettingsForm') {
    event.preventDefault();
    return saveInvoiceProcessSettings(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'invoiceTeamSettingsForm') {
    event.preventDefault();
    return saveInvoiceTeamSettings(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'projectMilestoneSettingsForm') {
    event.preventDefault();
    return saveProjectMilestoneSettings(event.target);
  }
  if (replacingHistory) {
    event.preventDefault();
    return;
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'leadFiltersForm') {
    event.preventDefault();
    return applyLeadFilters(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.hasAttribute('data-expense-category-form')) {
    event.preventDefault();
    return saveExpenseCategory(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.hasAttribute('data-expense-subhead-form')) {
    event.preventDefault();
    return saveExpenseSubhead(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.hasAttribute('data-period-form')) {
    event.preventDefault();
    const form = event.target;
    const permission = form.id === 'ledgerReportForm' || form.id === 'cashbookPeriodForm'
      ? 'view.accounting' : form.id === 'businessReportPeriodForm' ? 'view.dashboard' : 'view.customers';
    if (!hasPermission(permission)) return showToast('Your assigned role cannot change this report.', true);
    let period;
    try {
      period = readReportPeriod(form, form.id !== 'ledgerReportForm');
    } catch (error) {
      return showToast(error instanceof Error ? error.message : 'Choose a valid date range.', true);
    }
    if (form.id === 'ledgerReportForm') {
      const currency = String(new FormData(form).get('currency') || '');
      if (!CURRENCY_OPTIONS.some(([code]) => code === currency)) return showToast('Choose a valid currency.', true);
      ledgerReportStart = period.start;
      ledgerReportEnd = period.end;
      ledgerReportPreset = period.preset;
      ledgerReportCurrency = currency;
    } else if (form.id === 'cashbookPeriodForm') {
      cashbookPeriod = period;
    } else if (form.id === 'businessReportPeriodForm') {
      businessReportPeriod = period;
    } else if (form.id === 'customerStatementPeriodForm') {
      customerStatementPeriod = period;
    } else {
      return showToast('This report period is not supported.', true);
    }
    return showView(form.id === 'businessReportPeriodForm' ? 'reports' : form.id === 'customerStatementPeriodForm' ? 'customers' : 'accounting', { syncDrive: false });
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'customerForm') {
    event.preventDefault();
    if (!hasPermission('customers.edit')) return showToast('Your assigned role cannot edit customers.', true);
    const customer = saveCustomer(event.target);
    if (customer) {
      currentCustomerId = customer.id;
      editingCustomerId = '';
      showView('customers');
      showToast('Customer saved.');
    }
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'invoiceEditorForm') {
    event.preventDefault();
    if (!hasPermission('invoices.edit')) return showToast('Your assigned role cannot edit invoices.', true);
    saveInvoiceEdits();
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'invoicePaymentForm') {
    event.preventDefault();
    if (!hasPermission('invoices.edit')) return showToast('Your assigned role cannot record invoice payments.', true);
    addInvoicePayment();
  }
  if (event.target instanceof HTMLFormElement && event.target.dataset.invoicePaymentEdit !== undefined) {
    event.preventDefault();
    if (!hasPermission('invoices.edit')) return showToast('Your assigned role cannot edit invoice payments.', true);
    updateInvoicePayment(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'leadForm') {
    event.preventDefault();
    if (!hasPermission('leads.edit')) return showToast('Your assigned role cannot edit leads.', true);
    return isSalesCapture() ? submitSalesLead(event.target) : saveLeadFromForm();
  }
  if (event.target instanceof HTMLFormElement && event.target.dataset.salesFollowupForm !== undefined) {
    event.preventDefault();
    return updateSalesLeadFollowUp(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'projectForm') {
    event.preventDefault();
    if (!hasPermission('projects.edit')) return showToast('Your assigned role cannot edit projects.', true);
    saveProjectFromForm();
  }
  if (event.target instanceof HTMLFormElement && event.target.dataset.paymentInboxForm !== undefined) {
    event.preventDefault();
    return approvePaymentPost(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.dataset.paymentInboxPaste !== undefined) {
    event.preventDefault();
    return addPastedPaymentPosts(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.dataset.bookkeepingForm !== undefined) {
    event.preventDefault();
    return event.target.dataset.bookkeepingForm === 'bill' ? saveVendorBill(event.target) : submitBookkeeping(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.dataset.bookkeepingAsset !== undefined) {
    event.preventDefault();
    return saveBookkeepingAsset(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.dataset.bankConfigForm !== undefined) {
    event.preventDefault();
    return void saveBankConfiguration(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'accountingForm') {
    event.preventDefault();
    if (!hasPermission('accounting.edit')) return showToast('Your assigned role cannot change accounting entries.', true);
    saveAccountingEntry(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'documentTemplateForm') {
    event.preventDefault();
    return void saveDocumentTemplates(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.dataset.watermarkForm !== undefined) {
    event.preventDefault();
    if (event.target.reportValidity()) void saveWatermark(event.target, event.target.dataset.watermarkForm);
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'ledgerAccountForm') {
    event.preventDefault();
    if (!hasPermission('settings.edit')) return showToast('Only an Admin can change accounts.', true);
    return void addLedgerAccount(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.hasAttribute('data-ledger-vendor-form')) {
    event.preventDefault();
    if (!hasPermission('settings.edit')) return showToast('Only an Admin can change vendors.', true);
    return void saveLedgerVendor(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'ledgerJournalForm') {
    event.preventDefault();
    if (!hasPermission('accounting.edit')) return showToast('Your assigned role cannot post journals.', true);
    return void addLedgerJournal(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'salesExecutiveForm') {
    event.preventDefault();
    if (!hasPermission('settings.edit')) return showToast('Only an Admin can change workspace settings.', true);
    addSalesExecutiveFromForm();
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'leadStageForm') {
    event.preventDefault();
    if (!hasPermission('settings.edit')) return showToast('Only an Admin can change workspace settings.', true);
    if (event.target.reportValidity()) addLeadStageFromForm(event.target);
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'roleAssignmentForm') {
    event.preventDefault();
    if (!hasPermission('settings.edit')) return showToast('Only an Admin can manage role assignments.', true);
    addRoleAssignmentFromForm();
  }
});

document.addEventListener('beforeinput', (event) => {
  if (event.target instanceof HTMLInputElement && event.target.dataset.phoneInput !== undefined
    && event.inputType.startsWith('insert') && event.data && /[^0-9]/.test(event.data)) {
    event.preventDefault();
    showToast('Phone numbers can contain digits only.', true);
  }
});

let termsSelection = null;

function saveTermsEditor(editor) {
  const text = editor.innerText.replace(/\r\n/g, '\n');
  const html = sanitizeTermsHtml(editor.innerHTML);
  if (text.length > TERMS_TEXT_LIMIT || html.length > TERMS_HTML_LIMIT) {
    editor.innerHTML = currentTermsHtml();
    termsSelection = null;
    showToast('Terms are too long. Use no more than 8,000 characters and simplify excessive formatting.', true);
    return false;
  }
  const previous = { terms: state.settings.terms, termsHtml: state.settings.termsHtml, updatedAt: state.settings.updatedAt };
  state.settings.terms = text;
  state.settings.termsHtml = html;
  state.settings.updatedAt = new Date().toISOString();
  if (!saveState()) {
    Object.assign(state.settings, previous);
    editor.innerHTML = currentTermsHtml();
    termsSelection = null;
    return false;
  }
  return true;
}

function applyTermsFormatting(command, value = null) {
  if (!hasPermission('settings.edit')) return showToast('Only an Admin can change workspace settings.', true);
  const editor = document.getElementById('termsEditor');
  if (!editor || !termsSelection || !editor.contains(termsSelection.commonAncestorContainer)) {
    return showToast('Select text in the terms editor first.', true);
  }
  editor.focus();
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(termsSelection);
  document.execCommand('styleWithCSS', false, false);
  if (!document.execCommand(command, false, value)) {
    return showToast('Could not apply formatting. Select text and try again.', true);
  }
  saveTermsEditor(editor);
}

document.addEventListener('selectionchange', () => {
  const editor = document.getElementById('termsEditor');
  const selection = window.getSelection();
  if (editor && selection?.rangeCount && editor.contains(selection.getRangeAt(0).commonAncestorContainer)) {
    termsSelection = selection.getRangeAt(0).cloneRange();
  }
});

document.addEventListener('mousedown', (event) => {
  if (event.target.closest('[data-terms-command]')) event.preventDefault();
});

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-terms-command]');
  if (!button || button.disabled) return;
  const command = button.dataset.termsCommand;
  if (['bold', 'italic', 'underline', 'insertUnorderedList', 'insertOrderedList'].includes(command)) {
    applyTermsFormatting(command);
  }
});

document.addEventListener('drop', (event) => {
  if (event.target.closest('#termsEditor')) {
    event.preventDefault();
    showToast('Paste text into the terms editor instead of dropping it.', true);
  }
});

document.addEventListener('paste', (event) => {
  if (event.target.closest?.('#termsEditor')) {
    event.preventDefault();
    if (!hasPermission('settings.edit')) return showToast('Only an Admin can change workspace settings.', true);
    if (!document.execCommand('insertText', false, event.clipboardData?.getData('text/plain') || '')) {
      showToast('Could not paste text into the terms editor.', true);
    }
    return;
  }
  if (event.target instanceof HTMLInputElement && event.target.dataset.phoneInput !== undefined
    && /[^0-9]/.test(event.clipboardData?.getData('text') || '')) {
    event.preventDefault();
    showToast('Phone numbers can contain digits only.', true);
  }
});

document.addEventListener('input', (event) => {
  if (replacingHistory) return;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const requiredPermission = permissionForInput(target);
  if (requiredPermission && !hasPermission(requiredPermission)) {
    showToast('Your assigned role does not have permission to change this information.', true);
    return;
  }

  if (target.id === 'termsEditor') {
    saveTermsEditor(target);
    return;
  }
  if (target instanceof HTMLInputElement && target.name === 'name' && target.closest('[data-team-role]')) {
    refreshInvoiceTeamRoleOptions(target.closest('#invoiceTeamSettingsForm'));
    return;
  }

  if (editingInvoiceId && target.closest('#invoiceEditorForm') && target.dataset.catalogSearch === undefined) {
    backupInvoiceEdit();
  }

  if (target.dataset.dateInput !== undefined && target instanceof HTMLInputElement) {
    const parsed = parseDisplayDate(target.value);
    target.setCustomValidity(parsed === null ? 'Enter a valid date in DD/MM/YYYY format.' : '');
    if (target.dataset.quoteField === 'issueDate') {
      const quote = findQuote();
      if (!quote || !quoteEdit) return;
      if (!parsed) {
        quoteEdit.invalidDate = target.value;
        saveState();
      } else {
        delete quoteEdit.invalidDate;
        updateQuote(quote, 'issueDate', parsed);
        refreshQuoteEditor(quote);
      }
      return;
    }
  }

  if (target.id === 'cloudClientId') {
    state.settings.googleDriveClientId = target.value.trim();
    state.settings.updatedAt = new Date().toISOString();
    persistDesktopGoogleDriveClientId(state.settings.googleDriveClientId);
    saveState({ syncDrive: false });
    return;
  }

  if (target.id === 'quoteSearch') {
    quoteSearch = target.value;
    const list = document.getElementById('quoteListTable');
    if (list) {
      const markup = renderQuotes();
      const template = document.createElement('div');
      template.innerHTML = markup;
      const replacement = template.querySelector('#quoteListTable');
      if (replacement) list.replaceWith(replacement);
      applyRoleUi();
      refreshBulkSelection('quotes');
      const count = document.getElementById('quoteResultCount');
      const updatedCount = template.querySelector('#quoteResultCount');
      if (count && updatedCount) count.textContent = updatedCount.textContent;
    }
    const refreshedSearch = document.getElementById('quoteSearch');
    if (refreshedSearch) {
      refreshedSearch.focus();
      refreshedSearch.setSelectionRange(quoteSearch.length, quoteSearch.length);
    }
    return;
  }

  if (target.id === 'leadSearch') {
    leadSearch = target.value;
    refreshLeadList({refreshInsights:true});
    return;
  }

  if (target instanceof HTMLInputElement
    && target.name === 'googleLocation' && target.form?.id === 'leadForm') {
    updateLeadLocation(target.form);
    return;
  }

  if (target instanceof HTMLInputElement
    && (target.name === 'name' || target.name === 'phone')
    && target.form?.id === 'leadForm') {
    updateLeadDuplicateWarning();
    return;
  }

  if (target.id === 'projectSearch') {
    projectSearch = target.value;
    refreshProjectList();
    return;
  }

  if (target.dataset.catalogSearch) {
    if (target.dataset.quoteCatalogName !== undefined && currentView === 'builder') {
      const quote = findQuote();
      const line = quote?.items.find((item) => item.id === target.dataset.catalogSearch && item.type === 'item');
      if (line) {
        line.name = target.value;
        quote.updatedAt = new Date().toISOString();
        const nameInput = pageContent.querySelector(`[data-item-field="name"][data-item-id="${CSS.escape(line.id)}"]`);
        if (nameInput) nameInput.value = line.name;
        saveState();
        refreshQuoteEditor(quote);
      }
    }
    updateCatalogResults(target);
    return;
  }

  if (target instanceof HTMLInputElement && target.name === 'budget' && target.form?.id === 'projectForm') {
    refreshProjectPaymentSummary();
    return;
  }

  const quote = findQuote();
  if (target.dataset.personTitle !== undefined && quote) {
    if (quote.customerId) return;
    const nameInput = target.closest('.person-name-control')?.querySelector('[data-quote-field="clientName"]');
    if (nameInput) {
      updateQuote(quote, 'clientName', joinPersonName(selectedPersonTitle(target), nameInput.value));
      refreshQuoteEditor(quote);
    }
    return;
  }
  if (target.dataset.quoteField && quote) {
    if (quote.customerId && ['clientName', 'clientPhone', 'clientEmail', 'clientAddress'].includes(target.dataset.quoteField)) return;
    const value = target.dataset.quoteField === 'clientName'
      ? joinPersonName(selectedPersonTitle(target.closest('.person-name-control')?.querySelector('select')), target.value)
      : target.value;
    updateQuote(quote, target.dataset.quoteField, value);
    refreshQuoteEditor(quote);
    return;
  }

  const lineId = target.dataset.itemId;
  const packageRateId = target.dataset.itemPackageRate;
  if (lineId && packageRateId && quote) {
    const line = quote.items.find((entry) => entry.id === lineId);
    if (!line || line.type !== 'item') return;
    line.rates ||= {};
    line.rates[packageRateId] = Math.max(0, Number(target.value) || 0);
    target.min = String(rateStepBase(line.rates[packageRateId]));
    if (packageRateId === state.settings.packages[0]?.id) line.rate = line.rates[packageRateId];
    quote.updatedAt = new Date().toISOString();
    saveState();
    refreshQuoteEditor(quote);
    return;
  }

  const itemField = target.dataset.itemField;
  if (lineId && itemField && quote) {
    const line = quote.items.find((entry) => entry.id === lineId);
    if (!line) return;
    line[itemField] = target.type === 'number' ? Math.max(0, Number(target.value) || 0) : target.value;
    if (itemField === 'name' && line.type === 'item') {
      const search = pageContent.querySelector(`[data-catalog-search="${CSS.escape(line.id)}"][data-quote-catalog-name]`);
      if (search) search.value = line.name;
    }
    quote.updatedAt = new Date().toISOString();
    saveState();
    refreshQuoteEditor(quote);
    return;
  }

  const libraryId = target.dataset.libraryId;
  const libraryField = target.dataset.libraryField;
  if (libraryId && libraryField) {
    const entry = state.settings.items.find((item) => item.id === libraryId);
    if (!entry) return;
    entry[libraryField] = target.value;
    entry.updatedAt = new Date().toISOString();
    state.settings.updatedAt = entry.updatedAt;
    saveState();
    return;
  }

  const rateLibraryId = target.dataset.libraryRate;
  if (rateLibraryId && target.dataset.packageId) {
    const entry = state.settings.items.find((item) => item.id === rateLibraryId);
    if (!entry) return;
    entry.rates[target.dataset.packageId] = Math.max(0, Number(target.value) || 0);
    target.min = String(rateStepBase(entry.rates[target.dataset.packageId]));
    entry.updatedAt = new Date().toISOString();
    state.settings.updatedAt = entry.updatedAt;
    saveState();
    return;
  }

  const settingField = target.dataset.settingField;
  if (settingField) {
    if ((settingField === 'companyPhone' || settingField === 'companyEmail') && !target.validity.valid) return;
    const value = settingField === 'defaultValidity'
      ? Math.min(365, Math.max(1, Number(target.value) || 1))
      : settingField === 'defaultTax'
        ? Math.min(100, Math.max(0, Number(target.value) || 0))
        : target.value;
    state.settings[settingField] = value;
    state.settings.updatedAt = new Date().toISOString();
    if (settingField === 'googleDriveClientId') {
      persistDesktopGoogleDriveClientId(state.settings.googleDriveClientId);
    }
    saveState();
    return;
  }

  const packageField = target.dataset.packageField;
  if (packageField && target.dataset.packageId) {
    const entry = findPackage(target.dataset.packageId);
    if (!entry) return;
    entry[packageField] = target.value;
    state.settings.updatedAt = new Date().toISOString();
    saveState();
    return;
  }

  if (target instanceof HTMLInputElement
    && target.dataset.packageFinishOptionName !== undefined
    && target.dataset.packageId) {
    const entry = findPackage(target.dataset.packageId);
    const optionIndex = Number(target.dataset.packageFinishOptionName);
    if (!entry || !Array.isArray(entry.finishOptions) || !Number.isInteger(optionIndex)) return;
    const option = entry.finishOptions[optionIndex];
    if (!option || typeof option !== 'object') return;
    option.name = target.value;
    state.settings.updatedAt = new Date().toISOString();
    saveState();
    return;
  }

  if (target instanceof HTMLTextAreaElement
    && target.dataset.packageFinishOptionDescription !== undefined
    && target.dataset.packageId) {
    const entry = findPackage(target.dataset.packageId);
    const optionIndex = Number(target.dataset.packageFinishOptionDescription);
    if (!entry || !Array.isArray(entry.finishOptions) || !Number.isInteger(optionIndex)) return;
    const option = entry.finishOptions[optionIndex];
    if (!option || typeof option !== 'object') return;
    option.description = target.value;
    state.settings.updatedAt = new Date().toISOString();
    saveState();
    return;
  }
});

document.addEventListener('change', (event) => {
  if (replacingHistory) return;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const requiredPermission = permissionForInput(target);
  if (requiredPermission && !hasPermission(requiredPermission)) {
    showToast('Your assigned role does not have permission to change this information.', true);
    return;
  }

  if (target instanceof HTMLInputElement && target.dataset.libraryImport !== undefined) {
    const file = target.files?.[0];
    target.value = '';
    if (file) void importCatalogCsv(file);
    return;
  }
  if (target instanceof HTMLInputElement && target.dataset.vendorImport !== undefined) {
    const file = target.files?.[0];
    target.value = '';
    if (file) void importVendorsCsv(file);
    return;
  }

  if (target instanceof HTMLInputElement && target.dataset.termsColor !== undefined) {
    applyTermsFormatting('foreColor', target.value);
    return;
  }

  if (target instanceof HTMLInputElement && target.dataset.signatureInput !== undefined) {
    const file = target.files?.[0];
    const signatureId = target.dataset.signatureInput;
    target.value = '';
    if (file) void uploadAuthorizedSignature(file, signatureId);
    return;
  }
  if (target instanceof HTMLInputElement && target.dataset.teamPhotoInput !== undefined) {
    const file = target.files?.[0];
    target.value = '';
    if (file) void uploadInvoiceTeamPhoto(target, file);
    return;
  }
  if (target instanceof HTMLInputElement && target.dataset.termsImageInput !== undefined) {
    const file = target.files?.[0];
    target.value = '';
    if (file) void uploadTermsImage(file);
    return;
  }

  if (target instanceof HTMLInputElement && target.dataset.quotationQrInput !== undefined) {
    const code = QUOTATION_QR_CODES.find((entry) => entry.id === target.dataset.quotationQrInput);
    const file = target.files?.[0];
    target.value = '';
    if (code && file) void uploadQuotationQrCode(code, file);
    return;
  }

  if (target instanceof HTMLInputElement && target.dataset.bulkSelectAll) {
    const type = target.dataset.bulkSelectAll;
    pageContent.querySelectorAll(`[data-bulk-select="${type}"]:not(:disabled)`).forEach((box) => { box.checked = target.checked; });
    refreshBulkSelection(type);
    return;
  }
  if (target instanceof HTMLInputElement && target.dataset.bulkSelect) {
    refreshBulkSelection(target.dataset.bulkSelect);
    return;
  }

  if (target instanceof HTMLSelectElement && target.dataset.customerSelect !== undefined) {
    selectCustomer(target.value);
    if (editingInvoiceId && currentView === 'invoice') backupInvoiceEdit();
    return;
  }

  if (target instanceof HTMLSelectElement && target.dataset.approvalSnapshot !== undefined) {
    selectedQuoteApprovalId = target.value;
    selectedQuoteApprovalQuoteId = state.currentQuoteId;
    showView('builder', { syncDrive: false });
    return;
  }

  if (target instanceof HTMLSelectElement && target.dataset.discountType !== undefined) {
    const quote = findQuote();
    if (!quote) return;
    updateQuote(quote, 'discountType', target.value);
    for (const control of pageContent.querySelectorAll('[data-discount-value]')) {
      control.hidden = control.dataset.discountValue !== target.value;
    }
    refreshQuoteEditor(quote);
    return;
  }

  if (target instanceof HTMLSelectElement && target.dataset.invoiceDiscountType !== undefined) {
    for (const control of pageContent.querySelectorAll('[data-invoice-discount-value]')) {
      control.hidden = control.dataset.invoiceDiscountValue !== target.value;
    }
    if (editingInvoiceId) backupInvoiceEdit();
    return;
  }

  if (target.dataset.settingField === 'companyPhone' || target.dataset.settingField === 'companyEmail') {
    if (!target.reportValidity()) showToast('Correct this setting; the last valid value remains saved.', true);
    return;
  }

  if (target instanceof HTMLSelectElement && target.dataset.personTitle !== undefined) {
    const quote = findQuote();
    const nameInput = target.closest('.person-name-control')?.querySelector('[data-quote-field="clientName"]');
    if (quote && nameInput) {
      updateQuote(quote, 'clientName', joinPersonName(selectedPersonTitle(target), nameInput.value));
      refreshQuoteEditor(quote);
    }
    return;
  }

  if (editingInvoiceId && target.closest('#invoiceEditorForm')) backupInvoiceEdit();

  if (target instanceof HTMLSelectElement && target.dataset.invoiceLineField === 'pricingBasis') {
    const row = target.closest('[data-invoice-line-row]');
    const sftInput = row?.querySelector('[data-invoice-line-field="sft"]');
    const rateLabel = row?.querySelector('[data-invoice-line-field="rate"]')?.closest('.field-group')?.querySelector('.field-label');
    const isPiece = target.value === 'piece';
    if (sftInput instanceof HTMLInputElement) {
      sftInput.disabled = isPiece;
      sftInput.required = !isPiece;
    }
    if (rateLabel) rateLabel.textContent = `Rate per ${isPiece ? 'piece' : 'SFT'}`;
    return;
  }

  if (target instanceof HTMLSelectElement && target.dataset.roleAssignmentEmail) {
    return updateRoleAssignment(target.dataset.roleAssignmentEmail, target.value);
  }

  if ((target instanceof HTMLInputElement && target.dataset.salesExecutiveIndex !== undefined)
    || (target instanceof HTMLSelectElement && target.dataset.salesExecutiveTitle !== undefined)) {
    const index = Number(target.dataset.salesExecutiveIndex ?? target.dataset.salesExecutiveTitle);
    const control = target.closest('.person-name-control');
    const nameInput = control.querySelector('input');
    const rawName = nameInput.value.trim();
    const name = joinPersonName(selectedPersonTitle(control.querySelector('select')), rawName);
    const previousName = state.settings.salesExecutives[index];
    if (!previousName) return;
    if (!rawName) {
      showToast('Sales executive names cannot be empty.', true);
      return showView('settings');
    }
    if (state.settings.salesExecutives.some((entry, entryIndex) =>
      entryIndex !== index && entry.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      showToast(`${name} is already in the sales executive list.`, true);
      return showView('settings');
    }
    state.settings.salesExecutives[index] = name;
    state.settings.updatedAt = new Date().toISOString();
    saveState();
    return showView('settings');
  }

  if (target instanceof HTMLInputElement && target.id === 'pdfUploadInput') {
    return uploadPdfsToDrive(target.files);
  }

  if (target instanceof HTMLInputElement && target.dataset.projectTaskDone !== undefined) {
    target.closest('[data-project-task-row]')?.classList.toggle('is-done', target.checked);
    return;
  }

  if ((target instanceof HTMLSelectElement && target.dataset.invoicePackage !== undefined)
    || (target instanceof HTMLInputElement && target.dataset.invoiceTax !== undefined)) {
    return showView('invoice-conversion');
  }

  if (target instanceof HTMLSelectElement && target.id === 'leadStageFilter') {
    leadStatusFilter = target.value;
    document.querySelectorAll('[data-lead-filter]').forEach((button) => {
      const selected = button.dataset.leadFilter === leadStatusFilter;
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    refreshLeadList();
    return;
  }

  if (target instanceof HTMLSelectElement && target.id === 'projectStageFilter') {
    projectStatusFilter = target.value;
    refreshProjectList();
    return;
  }

  const selectedQuote = findQuote();
  if (selectedQuote && target instanceof HTMLSelectElement && target.dataset.packageFinish) {
    const packageEntry = findPackage(target.dataset.packageFinish);
    if (!packageEntry) return;
    const options = packageFinishOptions(packageEntry);
    if (!options.some((option) => option.id === target.value)) {
      showToast(`Choose a configured Materials & finish combination for ${packageEntry.name}.`, true);
      return;
    }
    selectedQuote.packageFinishes ||= {};
    selectedQuote.packageFinishes[packageEntry.id] = target.value;
    selectedQuote.updatedAt = new Date().toISOString();
    saveState();
    renderLivePreview(selectedQuote);
    return;
  }

  if (selectedQuote && target.dataset.itemPricingBasis) {
    const line = selectedQuote.items.find((entry) => entry.id === target.dataset.itemPricingBasis);
    if (!line || line.type !== 'item') return;
    line.pricingBasis = target.value === 'piece' ? 'piece' : 'sft';
    selectedQuote.updatedAt = new Date().toISOString();
    saveState();
    return showView('builder');
  }

  if (target.id === 'settingCurrency') {
    state.settings.currency = target.value;
    saveState();
    return renderLivePreview(findQuote());
  }
});

document.addEventListener('focusin', (event) => {
  const permission = currentView === 'invoice' ? 'invoices.edit' : 'quotes.edit';
  if (event.target instanceof HTMLInputElement && event.target.dataset.catalogSearch && hasPermission(permission)) {
    updateCatalogResults(event.target);
  }
});

document.addEventListener('dragstart', (event) => {
  const handle = event.target.closest('[data-line-drag-handle]');
  const row = handle?.closest('[data-line-id], [data-invoice-line-row]');
  const view = currentView;
  const permission = view === 'builder' ? 'quotes.edit' : 'invoices.edit';
  const id = view === 'builder' ? row?.dataset.lineId : row?.dataset.invoiceLineId;
  if (!handle || !id || !['builder', 'invoice'].includes(view)
    || (view === 'invoice' && !editingInvoiceId) || !hasPermission(permission)) {
    event.preventDefault();
    return;
  }
  draggedLine = { id, view };
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', id);
  row.classList.add('line-dragging');
});

document.addEventListener('dragover', (event) => {
  if (!draggedLine || draggedLine.view !== currentView) return;
  const row = event.target.closest(draggedLine.view === 'builder' ? '.line-card[data-line-id]' : '[data-invoice-line-row]');
  if (!row) return;
  const id = draggedLine.view === 'builder' ? row.dataset.lineId : row.dataset.invoiceLineId;
  if (id === draggedLine.id) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  const rect = row.getBoundingClientRect();
  const after = event.clientY >= rect.top + rect.height / 2;
  clearDragIndicators();
  row.classList.add(after ? 'line-drop-after' : 'line-drop-before');
});

document.addEventListener('drop', (event) => {
  if (!draggedLine || draggedLine.view !== currentView) return;
  const row = event.target.closest(draggedLine.view === 'builder' ? '.line-card[data-line-id]' : '[data-invoice-line-row]');
  if (!row) return;
  event.preventDefault();
  const source = draggedLine;
  const targetId = source.view === 'builder' ? row.dataset.lineId : row.dataset.invoiceLineId;
  const rect = row.getBoundingClientRect();
  clearDragIndicators();
  draggedLine = null;
  dropLine(source, targetId, event.clientY >= rect.top + rect.height / 2);
});

document.addEventListener('dragend', () => {
  clearDragIndicators();
  draggedLine = null;
});

document.addEventListener('keydown', (event) => {
  const target = event.target;
  const permission = currentView === 'invoice' ? 'invoices.edit' : 'quotes.edit';
  if (!(target instanceof HTMLElement) || !['builder', 'invoice'].includes(currentView) || !hasPermission(permission)) return;
  const picker = target.closest('.catalog-picker');
  if (picker) {
    const input = picker.querySelector('[data-catalog-search]');
    const results = picker.querySelector('.catalog-results');
    const options = [...results.querySelectorAll('[data-catalog-option]')].filter((option) => !option.hidden);
    if (event.key === 'Escape' && !results.hidden) {
      event.preventDefault();
      input.focus();
      results.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (results.hidden) updateCatalogResults(input);
      const visible = [...results.querySelectorAll('[data-catalog-option]')].filter((option) => !option.hidden);
      const position = visible.indexOf(target);
      visible[event.key === 'ArrowDown' ? Math.min(position + 1, visible.length - 1) : Math.max(position - 1, 0)]?.focus();
      return;
    }
    if (event.key === 'Enter' && target === input && !results.hidden && options.length) {
      event.preventDefault();
      return chooseCatalogItem(options[0].dataset.lineId, options[0].dataset.catalogOption);
    }
  }
  if (currentView !== 'builder') return;
  if (event.key !== 'Tab' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || !target.dataset.itemPackageRate) return;
  const quote = findQuote();
  const lastLine = quote?.items[quote.items.length - 1];
  const lastPackage = state.settings.packages[state.settings.packages.length - 1];
  if (lastLine?.type !== 'item' || lastLine.id !== target.dataset.itemId || lastPackage?.id !== target.dataset.itemPackageRate) return;
  event.preventDefault();
  addLineItem(quote, 'item');
});

if (!window.quoteStudioWebEnabled && 'serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((error) => {
      const detail = error instanceof Error ? error.message : 'The offline application cache could not be enabled.';
      showToast(`Quote Studio is running, but offline app installation is unavailable. ${detail}`, true);
    });
  });
}

window.addEventListener('offline', () => {
  driveHistoryReady = false;
  setDriveStatus('Internet connection required', true);
  showView(currentView);
});

window.addEventListener('beforeunload', (event) => {
  const invoiceSnapshot = editingInvoiceId ? readInvoiceDraftSnapshot() : null;
  if (!quoteEditIsDirty() && (!invoiceSnapshot || !invoiceEditBaseline
    || JSON.stringify(invoiceSnapshot) === JSON.stringify(invoiceEditBaseline))) return;
  event.preventDefault();
  event.returnValue = '';
});

window.addEventListener('online', () => {
  setDriveStatus(storageCopy('Reconnect to Google Drive', 'Reconnect to the cloud workspace', 'Reload the demo tab to continue'));
  showView(currentView);
  attemptDesktopAutoConnect();
  if (typeof window.startQuoteStudioWeb === 'function') void window.startQuoteStudioWeb();
});

async function attemptDesktopAutoConnect() {
  if (!hasDesktopGoogleDriveAuth
    || !navigator.onLine
    || driveHistoryReady
    || driveAutoConnectInProgress) return;

  driveAutoConnectInProgress = true;
  setDriveStatus('Reconnecting to Google Drive…');
  showView(currentView);
  try {
    let clientId = state.settings.googleDriveClientId.trim();
    if (!clientId && typeof window.quoteStudio?.googleDriveAuth?.getSavedClientId === 'function') {
      try {
        clientId = await window.quoteStudio.googleDriveAuth.getSavedClientId() || '';
      } catch {
        clientId = '';
      }
    }
    if (!clientId) return;

    if (state.settings.googleDriveClientId !== clientId) {
      state.settings.googleDriveClientId = clientId;
      state.settings.updatedAt = new Date().toISOString();
      saveState({ syncDrive: false });
    }
    await syncDrive(false, false);
    if (driveHistoryReady) currentView = 'dashboard';
  } finally {
    driveAutoConnectInProgress = false;
    showView(currentView);
  }
}

if (typeof window.installQuoteStudioWeb === 'function') window.installQuoteStudioWeb();
showView(currentView);
attemptDesktopAutoConnect();
if (typeof window.startQuoteStudioWeb === 'function') void window.startQuoteStudioWeb();
if (storageUnavailable) {
  showToast(`${storageCopy('App settings could not be read from this browser. You can still connect to Google Drive to access history.', 'App settings could not be read from this browser. Sign in to access the cloud workspace.', 'Demo settings could not be read from this browser tab.')} ${storageMessage}`, true);
}

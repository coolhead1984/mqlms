'use strict';

const STORAGE_KEY = 'la-casa-quote-studio-v1';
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

const PROJECT_STAGES = [
  ['planning', 'Planning'],
  ['design', 'Design'],
  ['materials', 'Materials'],
  ['production', 'Production'],
  ['installation', 'Installation'],
  ['completed', 'Completed'],
  ['on_hold', 'On hold']
];
const PROJECT_STATUS_COLORS = ['#a99b80', '#8d78b0', '#d09543', '#b87969', '#6b95b8', '#739054', '#75828c'];

const ROLE_DEFINITIONS = [
  { id: 'admin', name: 'Admin', description: 'Full access to all workspace data and settings.', permissions: ['*'] },
  { id: 'sales', name: 'Sales', description: 'Manage leads, quotations, invoices, exports and projects.', permissions: ['view.dashboard', 'view.quotes', 'view.quoteDetails', 'quotes.edit', 'view.invoices', 'view.invoiceDetails', 'invoices.edit', 'invoices.export', 'view.leads', 'leads.edit', 'leads.export', 'view.projects', 'projects.edit'] },
  { id: 'designer', name: 'Designer', description: 'Manage quotations and project tasks; view the line item library.', permissions: ['view.dashboard', 'view.quotes', 'view.quoteDetails', 'quotes.edit', 'view.projects', 'projects.edit', 'view.catalog'] },
  { id: 'viewer', name: 'Viewer', description: 'Read-only access to the dashboard, quotations, invoices, leads, projects and library.', permissions: ['view.dashboard', 'view.quotes', 'view.quoteDetails', 'view.invoices', 'view.invoiceDetails', 'view.leads', 'view.projects', 'view.catalog'] }
];

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
})[character]);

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

function currentRole() {
  const assignments = state.settings.roleAssignments || [];
  if (!assignments.length) return 'admin';
  return assignments.find((entry) => entry.email === driveAccountEmail.toLocaleLowerCase())?.role || 'viewer';
}

function hasPermission(permission) {
  const role = ROLE_DEFINITIONS.find((entry) => entry.id === currentRole());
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
    leads: 'view.leads',
    projects: 'view.projects',
    catalog: 'view.catalog',
    settings: 'settings.edit'
  })[view] || 'view.dashboard';
}

const ACTION_PERMISSIONS = {
  'new-quote': 'quotes.edit',
  'edit-quote': 'view.quoteDetails',
  'duplicate-quote': 'quotes.edit',
  'delete-quote': 'quotes.edit',
  'save-quote': 'quotes.edit',
  'print-quote': 'quotes.edit',
  'export-quote-pdf': 'quotes.edit',
  'create-package-quote': 'quotes.edit',
  'create-invoice-from-quote': 'invoices.edit',
  'confirm-create-invoice': 'invoices.edit',
  'open-invoice': 'view.invoiceDetails',
  'edit-invoice': 'invoices.edit',
  'cancel-invoice-edit': 'invoices.edit',
  'add-invoice-item': 'invoices.edit',
  'add-invoice-heading': 'invoices.edit',
  'move-invoice-line': 'invoices.edit',
  'remove-invoice-line': 'invoices.edit',
  'print-invoice': 'invoices.export',
  'export-invoice-pdf': 'invoices.export',
  'add-item': 'quotes.edit',
  'add-heading': 'quotes.edit',
  'move-line': 'quotes.edit',
  'remove-line': 'quotes.edit',
  'save-library': 'catalog.edit',
  'update-library': 'catalog.edit',
  'new-lead': 'leads.edit',
  'edit-lead': 'leads.edit',
  'convert-lead': 'leads.edit',
  'delete-lead': 'leads.edit',
  'export-leads-xls': 'leads.export',
  'export-all-leads-xls': 'leads.export',
  'new-project': 'projects.edit',
  'create-project-from-lead': 'projects.edit',
  'edit-project': 'projects.edit',
  'delete-project': 'projects.edit',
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
  'remove-role-assignment': 'settings.edit',
  'sync-drive': 'view.dashboard',
  'change-drive-account': 'settings.edit',
  'upload-drive-pdf': 'settings.edit'
};

function permissionForInput(target) {
  if (target.closest('#leadForm')) return 'leads.edit';
  if (target.closest('#projectForm')) return 'projects.edit';
  if (target.closest('#invoiceEditorForm') || target.closest('#invoicePaymentForm')) return 'invoices.edit';
  if (target.dataset.invoicePackage !== undefined || target.dataset.invoiceTax !== undefined) return 'invoices.edit';
  if (target.closest('#roleAssignmentForm')
    || target.dataset.settingField
    || target.dataset.packageField
    || target.dataset.packageFinishOptionName !== undefined
    || target.dataset.packageFinishOptionDescription !== undefined
    || target.dataset.salesExecutiveIndex !== undefined
    || target.dataset.roleAssignmentEmail) return 'settings.edit';
  if (target.dataset.libraryId || target.dataset.libraryRate) return 'catalog.edit';
  if (target.dataset.quoteField || target.dataset.itemId || target.dataset.selectCatalog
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

function mergeDriveData(local, remote) {
  const localIsNewer = String(local.settings.updatedAt || '') > String(remote.settings.updatedAt || '');
  const settings = localIsNewer
    ? { ...remote.settings, ...local.settings }
    : { ...local.settings, ...remote.settings };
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
  for (const quote of [...remote.quotes, ...local.quotes]) {
    if (deletedQuoteIds.includes(quote.id)) continue;
    const previous = quotesById.get(quote.id);
    if (!previous || String(quote.updatedAt || '') > String(previous.updatedAt || '')) {
      quotesById.set(quote.id, quote);
    }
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
  const leads = [...leadsById.values()].sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
  const deletedProjectIds = [...new Set([
    ...(remote.deletedProjectIds || []),
    ...(local.deletedProjectIds || [])
  ])];
  const projectsById = new Map();
  for (const project of [...(remote.projects || []), ...(local.projects || [])]) {
    if (deletedProjectIds.includes(project.id)) continue;
    const previous = projectsById.get(project.id);
    if (!previous || String(project.updatedAt || '') > String(previous.updatedAt || '')) {
      projectsById.set(project.id, project);
    }
  }
  const projects = [...projectsById.values()].sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
  const invoicesByQuoteId = new Map();
  for (const invoice of [...(remote.invoices || []), ...(local.invoices || [])]) {
    if (!invoice || typeof invoice.id !== 'string') continue;
    const key = String(invoice.quoteId || invoice.id);
    const previous = invoicesByQuoteId.get(key);
    if (!previous || String(invoice.updatedAt || '') > String(previous.updatedAt || '')) {
      invoicesByQuoteId.set(key, invoice);
    }
  }
  const invoices = [...invoicesByQuoteId.values()]
    .sort((first, second) => String(second.updatedAt || '').localeCompare(String(first.updatedAt || '')));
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
    currentQuoteId: quotes.some((quote) => quote.id === local.currentQuoteId) ? local.currentQuoteId : '',
    nextSequence: Math.max(local.nextSequence, remote.nextSequence),
    nextInvoiceSequence: Math.max(local.nextInvoiceSequence || 1, remote.nextInvoiceSequence || 1),
    currentInvoiceId: invoices.some((invoice) => invoice.id === local.currentInvoiceId) ? local.currentInvoiceId : '',
    deletedQuoteIds,
    deletedLeadIds,
    leads,
    deletedProjectIds,
    projects,
    invoices,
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
  const packages = PACKAGE_PRESETS.map((entry) => ({
    ...entry,
    finishOptions: packageFinishOptions(entry)
  }));
  return {
    version: 1,
    currentView: 'dashboard',
    nextSequence: 23,
    nextInvoiceSequence: 1,
    currentQuoteId: '',
    currentInvoiceId: '',
    quotes: [],
    invoices: [],
    leads: [],
    projects: [],
    deletedQuoteIds: [],
    deletedLeadIds: [],
    deletedProjectIds: [],
    deletedActivityIds: [],
    deletedCatalogItemIds: [],
    activityLog: [],
    settings: {
      companyName: 'LA CASA INTERIORS',
      companyEmail: 'info@lacasa-decores.com',
      companyPhone: '',
      companyAddress: 'Bengaluru, Karnataka 560091',
      currency: 'INR',
      defaultValidity: 30,
      defaultTax: 0,
      googleDriveClientId: '',
      updatedAt: '',
      terms: DEFAULT_TERMS.join('\n'),
      salesExecutives: [],
      roleAssignments: [],
      packages,
      items: STARTER_ITEMS.map(([name, unit, silverRate], index) => ({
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

function normalizeInvoiceSnapshot(snapshot, invoiceNumber, packages, defaultTerms, defaultSettings = {}) {
  const raw = snapshot && typeof snapshot === 'object' ? snapshot : {};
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
      ? { id: String(item.id || makeId('heading')), type: 'header', title: String(item.title || '') }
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
  return {
    id: String(raw.id || ''),
    number: invoiceNumber,
    issueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(raw.issueDate || '')) ? raw.issueDate : localDateString(),
    validityDays: Math.max(1, Number(raw.validityDays) || 30),
    clientName: String(raw.clientName || ''),
    clientPhone: String(raw.clientPhone || ''),
    clientEmail: String(raw.clientEmail || ''),
    clientAddress: String(raw.clientAddress || ''),
    projectName: String(raw.projectName || ''),
    packageId,
    presentationPackageId,
    packageFinishes,
    discountPercent: Math.min(100, Math.max(0, Number(raw.discountPercent) || 0)),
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

let storageUnavailable = false;
let storageMessage = '';
let state = makeDefaultState();
let currentView = 'dashboard';
let toastTimer = 0;
let quoteSearch = '';
let leadSearch = '';
let leadStatusFilter = '';
let editingLeadId = '';
let projectSearch = '';
let projectStatusFilter = '';
let editingProjectId = '';
let projectDraftLeadId = '';
let projectDraftTasks = [];
let projectDraftPayments = [];
let editingInvoiceId = '';
let invoiceDraftSnapshot = null;
let invoiceDraftItems = [];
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

function hydrateState(value) {
  if (!value || value.version !== 1 || !value.settings || !Array.isArray(value.quotes)) {
    throw new Error('This backup is not a compatible Quote Studio data file.');
  }

  const defaults = makeDefaultState();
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
      issueDate: String(quote.issueDate || localDateString()),
      validityDays: Math.max(1, Number(quote.validityDays) || 30),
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
      discountPercent: Math.min(100, Math.max(0, Number(quote.discountPercent) || 0)),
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
              ? { id: String(item.id || makeId('heading')), type: 'header', title: String(item.title || '') }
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
  const leadStatuses = ['new', 'contacted', 'qualified', 'proposal', 'converted', 'lost'];
  const leads = (Array.isArray(value.leads) ? value.leads : [])
    .filter((lead) => lead && typeof lead.id === 'string')
    .map((lead) => ({
      id: lead.id,
      name: String(lead.name || ''),
      phone: String(lead.phone || ''),
      email: String(lead.email || ''),
      project: String(lead.project || ''),
      source: String(lead.source || ''),
      googleLocation: String(lead.googleLocation || ''),
      salesperson: String(lead.salesperson || ''),
      status: leadStatuses.includes(lead.status) ? lead.status : 'new',
      followUpDate: /^\d{4}-\d{2}-\d{2}$/.test(String(lead.followUpDate || '')) ? lead.followUpDate : '',
      notes: String(lead.notes || ''),
      convertedAt: String(lead.convertedAt || ''),
      createdAt: String(lead.createdAt || lead.updatedAt || new Date().toISOString()),
      updatedAt: String(lead.updatedAt || new Date().toISOString())
    }));
  const projects = (Array.isArray(value.projects) ? value.projects : [])
    .filter((project) => project && typeof project.id === 'string')
    .map((project) => {
      const payments = normalizeProjectPayments(project);
      return {
        id: project.id,
        sourceLeadId: String(project.sourceLeadId || ''),
        name: String(project.name || ''),
        clientName: String(project.clientName || ''),
        phone: String(project.phone || ''),
        email: String(project.email || ''),
        googleLocation: String(project.googleLocation || ''),
        salesperson: String(project.salesperson || ''),
        status: PROJECT_STAGES.some(([value]) => value === project.status) ? project.status : 'planning',
        startDate: /^\d{4}-\d{2}-\d{2}$/.test(String(project.startDate || '')) ? project.startDate : '',
        targetDate: /^\d{4}-\d{2}-\d{2}$/.test(String(project.targetDate || '')) ? project.targetDate : '',
        budget: Math.max(0, Number(project.budget) || 0),
        estimatedCost: Math.max(0, Number(project.estimatedCost) || 0),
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
  for (const entry of (Array.isArray(value.invoices) ? value.invoices : [])
    .filter((invoice) => invoice && typeof invoice.id === 'string'
      && typeof invoice.quoteId === 'string'
      && typeof invoice.number === 'string')) {
    const snapshot = normalizeInvoiceSnapshot(entry.snapshot, entry.number, packages, defaults.settings.terms, value.settings);
    const invoice = {
      id: entry.id,
      number: entry.number,
      quoteId: entry.quoteId,
      quoteNumber: String(entry.quoteNumber || ''),
      issueDate: snapshot.issueDate,
      clientName: snapshot.clientName,
      projectName: snapshot.projectName,
      snapshot,
      payments: (Array.isArray(entry.payments) ? entry.payments : [])
        .filter((payment) => payment && typeof payment === 'object')
        .map((payment, index) => ({
          id: String(payment.id || `${entry.id}-payment-${index + 1}`),
          amount: Math.round(Math.max(0, Number(payment.amount) || 0) * 100) / 100,
          date: /^\d{4}-\d{2}-\d{2}$/.test(String(payment.date || '')) ? payment.date : '',
          mode: String(payment.mode || '').trim()
        }))
        .filter((payment) => payment.amount > 0),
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
    currentView: ['dashboard', 'quotes', 'invoices', 'invoice', 'invoice-conversion', 'leads', 'projects', 'builder', 'catalog', 'settings'].includes(value.currentView)
      ? value.currentView
      : 'dashboard',
    nextSequence: Number.isInteger(sequence) && sequence > 0 ? sequence : 23,
    nextInvoiceSequence: Math.max(Number.isInteger(invoiceSequence) && invoiceSequence > 0 ? invoiceSequence : 1, highestInvoiceSequence + 1),
    currentQuoteId: quotes.some((quote) => quote.id === value.currentQuoteId) ? value.currentQuoteId : '',
    currentInvoiceId: invoices.some((invoice) => invoice.id === value.currentInvoiceId) ? value.currentInvoiceId : '',
    quotes,
    invoices,
    leads,
    projects,
    deletedQuoteIds: Array.isArray(value.deletedQuoteIds)
      ? value.deletedQuoteIds.filter((id) => typeof id === 'string')
      : [],
    deletedLeadIds: Array.isArray(value.deletedLeadIds)
      ? value.deletedLeadIds.filter((id) => typeof id === 'string')
      : [],
    deletedProjectIds: Array.isArray(value.deletedProjectIds)
      ? value.deletedProjectIds.filter((id) => typeof id === 'string')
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
      updatedAt: String(value.settings.updatedAt || ''),
      terms: String(value.settings.terms ?? defaults.settings.terms),
      salesExecutives,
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
    const stored = localStorage.getItem(STORAGE_KEY);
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

const pageContent = document.getElementById('pageContent');
const breadcrumb = document.getElementById('breadcrumb');
const quoteCount = document.getElementById('quoteCount');
const invoiceCount = document.getElementById('invoiceCount');
const leadCount = document.getElementById('leadCount');
const projectCount = document.getElementById('projectCount');
const toast = document.getElementById('toast');
const storageStatus = document.getElementById('storageStatus');
const newQuoteAction = document.getElementById('newQuoteAction');
const hasDesktopGoogleDriveAuth = typeof window.quoteStudio?.googleDriveAuth?.getAccessToken === 'function';

function persistDesktopGoogleDriveClientId(clientId) {
  if (!hasDesktopGoogleDriveAuth
    || !/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId)
    || typeof window.quoteStudio?.googleDriveAuth?.saveClientId !== 'function') return;
  void window.quoteStudio.googleDriveAuth.saveClientId(clientId).catch(() => {});
}

function showToast(message, isError = false) {
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.toggle('is-error', isError);
  toast.classList.add('is-visible');
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 3800);
}

function setDriveStatus(message, isError = false) {
  storageStatus.lastChild.textContent = message;
  storageStatus.classList.toggle('is-error', isError);
}

function saveState({ syncDrive = true } = {}) {
  try {
    state.currentView = currentView;
    const localState = driveHistoryReady
      ? {
          ...state,
          currentQuoteId: '',
          currentInvoiceId: '',
          quotes: [],
          invoices: [],
          leads: [],
          projects: [],
          deletedQuoteIds: [],
          deletedLeadIds: [],
          deletedProjectIds: []
        }
      : state;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(localState));
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Storage is unavailable.';
    storageUnavailable = true;
    storageMessage = detail;
    if (!driveHistoryReady) {
      showToast(`App settings could not be saved on this computer. ${detail}`, true);
      return false;
    }
    try {
      localStorage.removeItem(STORAGE_KEY);
      showToast(`History is saved in Google Drive, but app settings could not be saved locally. ${detail}`, true);
    } catch (clearError) {
      const clearDetail = clearError instanceof Error ? clearError.message : 'Local data could not be cleared.';
      setDriveStatus('Could not clear local history', true);
      showToast(`Google Drive has the history, but local history could not be cleared. Quote Studio remains locked until local storage is available. ${clearDetail}`, true);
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
        const detail = error instanceof Error ? error.message : 'An unexpected error prevented the Drive save.';
        driveHistoryReady = false;
        setDriveStatus('Drive save failed', true);
        showView(currentView);
        showToast(`Could not save history to Google Drive. Changes are only in this session until Drive is available again. ${detail}`, true);
      });
  }, 900);
}

async function persistDriveHistory() {
  if (!driveHistoryReady) return;
  if (!navigator.onLine || !driveAccessToken || Date.now() >= driveAccessTokenExpiresAt) {
    driveHistoryReady = false;
    setDriveStatus('Reconnect to save changes', true);
    showView(currentView);
    showToast('Google Drive is unavailable or your session has expired. Reconnect to save these changes.', true);
    return;
  }

  const token = driveAccessToken;
  const snapshot = hydrateState(JSON.parse(JSON.stringify(state)));
  const folder = await findOrCreateDriveFolder(token);
  const backupFile = await findDriveFile(token, folder.id, 'quote-studio-backup.json');
  const remoteState = await loadDriveBackup(token, backupFile);
  const merged = remoteState ? mergeDriveData(snapshot, remoteState) : snapshot;
  const contents = JSON.stringify({ ...merged, currentView: 'dashboard', currentQuoteId: '', currentInvoiceId: '' }, null, 2);
  await uploadDriveFile(
    token,
    folder.id,
    'quote-studio-backup.json',
    contents,
    'application/json',
    backupFile?.id || ''
  );
  setDriveStatus('Saved in Google Drive');
}

function findQuote(quoteId = state.currentQuoteId) {
  return state.quotes.find((quote) => quote.id === quoteId) || null;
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

function formatActivityDate(dateString) {
  const date = new Date(String(dateString || ''));
  return Number.isNaN(date.getTime()) ? 'Unknown time' : date.toLocaleString();
}

function packageQuoteTotals(quote, packageId) {
  const subtotal = quote.items.reduce((total, item) => {
    if (item.type !== 'item') return total;
    const rate = item.rates && Object.hasOwn(item.rates, packageId)
      ? item.rates[packageId]
      : item.rate;
    return total + quoteLineAmountUnits(item) * Math.max(0, Number(rate) || 0);
  }, 0);
  const discount = subtotal * Math.min(100, Math.max(0, Number(quote.discountPercent) || 0)) / 100;
  const taxableAmount = Math.max(0, subtotal - discount);
  const tax = taxableAmount * Math.min(100, Math.max(0, Number(quote.taxRate) || 0)) / 100;
  return { subtotal, discount, taxableAmount, tax, grandTotal: taxableAmount + tax };
}

function quotePageStatus(quote) {
  return quote.status === 'saved' ? 'Saved' : 'Draft';
}

function breadcrumbMarkup(title) {
  const homeLabel = currentView === 'dashboard' ? '' : '<span>Workspace</span><span class="breadcrumb-separator">/</span>';
  breadcrumb.innerHTML = `${homeLabel}<span>${escapeHtml(title)}</span>`;
}

function updateNavigation() {
  const activeNavigation = currentView === 'invoice-conversion' ? 'quotes' : currentView;
  document.querySelectorAll('[data-nav]').forEach((button) => {
    const historyAvailable = driveHistoryReady && navigator.onLine;
    button.hidden = !hasPermission(permissionForView(button.dataset.nav));
    button.classList.toggle(
      'is-active',
      button.dataset.nav === activeNavigation && (historyAvailable || currentView === 'settings')
    );
    if (button.dataset.nav === 'quotes') quoteCount.textContent = String(historyAvailable ? state.quotes.length : 0);
    if (button.dataset.nav === 'leads') leadCount.textContent = String(historyAvailable ? state.leads.length : 0);
    if (button.dataset.nav === 'projects') projectCount.textContent = String(historyAvailable ? state.projects.length : 0);
    if (button.dataset.nav === 'invoices') invoiceCount.textContent = String(historyAvailable ? state.invoices.length : 0);
  });
  const salesNavigation = document.getElementById('salesNavigation');
  if (salesNavigation) {
    salesNavigation.hidden = ![...salesNavigation.querySelectorAll('[data-nav]')].some((button) => !button.hidden);
  }
  newQuoteAction.hidden = !driveHistoryReady || !navigator.onLine || !hasPermission('quotes.edit');
}

function showView(view, { preserveSearch = false } = {}) {
  if ((!driveHistoryReady || !navigator.onLine) && view !== 'settings') {
    currentView = 'dashboard';
    state.currentView = currentView;
    updateNavigation();
    breadcrumbMarkup('Connect to Google Drive');
    pageContent.innerHTML = renderCloudAccess();
    return;
  }

  const validViews = ['dashboard', 'quotes', 'invoices', 'invoice', 'invoice-conversion', 'leads', 'projects', 'builder', 'catalog', 'settings'];
  const requestedView = validViews.includes(view) ? view : 'dashboard';
  if (!hasPermission(permissionForView(requestedView))) {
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
  if (currentView !== 'invoice') {
    editingInvoiceId = '';
    invoiceDraftSnapshot = null;
    invoiceDraftItems = [];
  }
  if (!preserveSearch && currentView !== 'quotes') quoteSearch = '';
  if (!preserveSearch && currentView !== 'leads') {
    leadSearch = '';
    leadStatusFilter = '';
    editingLeadId = '';
  }
  if (!preserveSearch && currentView !== 'projects') {
    projectSearch = '';
    projectStatusFilter = '';
    editingProjectId = '';
    projectDraftLeadId = '';
    projectDraftTasks = [];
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
    leads: 'Lead management',
    projects: 'Project management',
    builder: quote ? `Quotation ${quote.number}` : 'New quotation',
    catalog: 'Line item library',
    settings: 'Settings'
  }[currentView];
  breadcrumbMarkup(viewTitle);

  if (currentView === 'dashboard') pageContent.innerHTML = renderDashboard();
  else if (currentView === 'quotes') pageContent.innerHTML = renderQuotes();
  else if (currentView === 'invoices') pageContent.innerHTML = renderInvoices();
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
  else if (currentView === 'builder' && quote) pageContent.innerHTML = renderBuilder(quote);
  else if (currentView === 'builder') {
    currentView = 'dashboard';
    state.currentView = currentView;
    breadcrumbMarkup('Dashboard');
    pageContent.innerHTML = renderDashboard();
    updateNavigation();
  } else if (currentView === 'catalog') pageContent.innerHTML = renderCatalog();
  else pageContent.innerHTML = renderSettings();

  applyRoleUi();
  saveState();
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
}

function renderCloudAccess() {
  const pendingCount = state.quotes.length + state.invoices.length + state.leads.length + state.projects.length;
  const offline = !navigator.onLine;
  const reconnecting = driveAutoConnectInProgress;
  return `
    <div class="cloud-gate">
      <div class="cloud-gate-card">
        <span class="cloud-gate-icon" aria-hidden="true">☁</span>
        <p class="eyebrow">Your history lives in Google Drive</p>
        <h1>${offline ? 'Internet connection required' : reconnecting ? 'Reconnecting to Google Drive…' : 'Connect to continue'}</h1>
        <p>Quote Studio stores quotations, invoices, leads and projects in your Google Drive account, not on this computer. An internet connection is required to open and save your history.</p>
        ${pendingCount ? `<p class="cloud-migration-note">${pendingCount} existing record${pendingCount === 1 ? '' : 's'} will be merged into Drive when you connect. Local history is removed only after the Drive save succeeds.</p>` : ''}
        <label class="field-group cloud-client-field">
          <span class="field-label">Google OAuth ${hasDesktopGoogleDriveAuth ? 'Desktop' : 'Web'} Client ID</span>
          <input class="form-control" id="cloudClientId" type="text" value="${escapeHtml(state.settings.googleDriveClientId)}" placeholder="000000000000-abc123.apps.googleusercontent.com" maxlength="220" autocomplete="off" spellcheck="false">
        </label>
        ${driveClientSecretRequired && hasDesktopGoogleDriveAuth ? `
          <label class="field-group cloud-client-field">
            <span class="field-label">Google OAuth client secret</span>
            <input class="form-control" id="cloudClientSecret" type="password" maxlength="1024" autocomplete="off">
            <span class="field-help">Google requires this for the saved OAuth client. It is encrypted on this computer and never sent to Drive.</span>
          </label>
        ` : ''}
        <p class="field-help">${hasDesktopGoogleDriveAuth
          ? 'Create a Desktop app OAuth client ID and enable the Google Drive API. The first connection opens your system browser; later launches reconnect using credentials encrypted by this computer.'
          : 'Create a Web application OAuth client ID, enable the Google Drive API, and add http://127.0.0.1:49583 as an authorized JavaScript origin.'}</p>
        <button class="button button-primary cloud-connect-button" type="button" data-action="sync-drive" ${offline || reconnecting ? 'disabled' : ''}>${offline ? 'Connect to the internet to continue' : reconnecting ? 'Reconnecting automatically…' : 'Connect Google Drive &amp; open Quote Studio'}</button>
        <p class="cloud-privacy-note">Never enter your Google account password here. OAuth credentials are stored securely on this computer.</p>
      </div>
    </div>
  `;
}

function renderDashboard() {
  const quotes = state.quotes;
  const itemCount = state.settings.items.length;
  const savedQuotes = quotes.filter((quote) => quote.status === 'saved');
  const savedCount = savedQuotes.length;
  const activeLeads = state.leads.filter((lead) => !['converted', 'lost'].includes(lead.status)).length;
  const activeProjects = state.projects.filter((project) => project.status !== 'completed').length;
  const totalProjectBudget = state.projects.reduce((sum, project) => sum + Math.max(0, Number(project.budget) || 0), 0);
  const totalEstimatedCost = state.projects.reduce((sum, project) => sum + Math.max(0, Number(project.estimatedCost) || 0), 0);
  const receivedAgainstInvoices = state.projects.reduce((sum, project) => {
    const invoice = Math.max(0, Number(project.budget) || 0);
    return sum + Math.min(projectPaymentTotals(project).received, invoice);
  }, 0);
  const projectTotals = state.projects.reduce((totals, project) => {
    const payment = projectPaymentTotals(project);
    totals.received += payment.received;
    totals.due += payment.due;
    return totals;
  }, { received: 0, due: 0 });
  const receivedPercent = totalProjectBudget
    ? Math.round(receivedAgainstInvoices / totalProjectBudget * 100)
    : 0;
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
  const leadStages = LEAD_STAGES.map(([value, label]) => [
    label,
    state.leads.filter((lead) => lead.status === value).length
  ]);
  const projectStages = PROJECT_STAGES.map(([value, label]) => [
    label,
    state.projects.filter((project) => project.status === value).length
  ]);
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
    <div class="page-heading">
      <div>
        <p class="eyebrow">${greeting}, La Casa</p>
        <h1>Dashboard</h1>
        <p>Your quotations, invoices, leads, projects and library at a glance.</p>
      </div>
      <button class="button button-primary" type="button" data-action="new-quote"><span class="plus-sign" aria-hidden="true">+</span> Create a quotation</button>
    </div>

    <div class="stat-grid" aria-label="Workspace summary">
      <div class="stat-card">
        <span class="stat-icon" aria-hidden="true">▤</span>
        <div class="stat-copy"><div class="stat-label">Quotations</div><div class="stat-value">${quotes.length}</div><div class="stat-detail">${savedCount} saved</div></div>
      </div>
      <div class="stat-card">
        <span class="stat-icon green" aria-hidden="true">✓</span>
        <div class="stat-copy"><div class="stat-label">Active leads</div><div class="stat-value">${activeLeads}</div><div class="stat-detail">${state.leads.length} total</div></div>
      </div>
      <div class="stat-card">
        <span class="stat-icon" aria-hidden="true">✳</span>
        <div class="stat-copy"><div class="stat-label">Active projects</div><div class="stat-value">${activeProjects}</div><div class="stat-detail">${state.projects.length} total</div></div>
      </div>
      <div class="stat-card">
        <span class="stat-icon green" aria-hidden="true">▦</span>
        <div class="stat-copy"><div class="stat-label">Library items</div><div class="stat-value">${itemCount}</div><div class="stat-detail">${state.settings.packages.length} packages</div></div>
      </div>
    </div>

    <section class="dashboard-chart-grid" aria-label="Module charts">
      <article class="dashboard-chart-card">
        <div class="dashboard-chart-heading"><div><h2>Quotations</h2><p>Draft and saved quotations</p></div><strong>${quotes.length}</strong></div>
        ${renderDashboardBars(quoteStages)}
      </article>
      <article class="dashboard-chart-card">
        <div class="dashboard-chart-heading"><div><h2>Saved quote value</h2><p>Total by finish package</p></div><strong>${savedCount}</strong></div>
        ${renderDashboardBars(quoteValuesByPackage, money)}
      </article>
      <article class="dashboard-chart-card">
        <div class="dashboard-chart-heading"><div><h2>Lead pipeline</h2><p>Leads by current stage</p></div><strong>${state.leads.length}</strong></div>
        ${renderDashboardBars(leadStages)}
      </article>
      <article class="dashboard-chart-card">
        <div class="dashboard-chart-heading"><div><h2>Projects</h2><p>Projects by delivery stage</p></div><strong>${state.projects.length}</strong></div>
        ${renderDashboardBars(projectStages)}
      </article>
      <article class="dashboard-chart-card">
        <div class="dashboard-chart-heading"><div><h2>Project payments</h2><p>Received against invoice amounts</p></div><strong>${receivedPercent}%</strong></div>
        <div class="dashboard-payment-track" role="img" aria-label="${receivedPercent}% of project invoice amounts received">
          <span class="dashboard-payment-received" style="width:${receivedPercent}%"></span>
          <span class="dashboard-payment-due" style="width:${100 - receivedPercent}%"></span>
        </div>
        <div class="dashboard-payment-legend">
          <div><span class="dashboard-legend-dot received"></span><span>Received</span><strong>${money(projectTotals.received)}</strong></div>
          <div><span class="dashboard-legend-dot due"></span><span>Current due</span><strong>${money(projectTotals.due)}</strong></div>
        </div>
        <p class="dashboard-chart-footnote">Invoice total: ${money(totalProjectBudget)} · Estimated cost: ${money(totalEstimatedCost)}</p>
      </article>
      <article class="dashboard-chart-card">
        <div class="dashboard-chart-heading"><div><h2>Line item library</h2><p>Items with a rate by package</p></div><strong>${itemCount}</strong></div>
        ${renderDashboardBars(libraryCoverage)}
      </article>
    </section>

    <section class="panel">
      <div class="panel-heading">
        <div><h2>Recent quotations</h2><div class="panel-subtitle">${quotes.length ? `${savedCount} saved quotation${savedCount === 1 ? '' : 's'} · ${itemCount} library item${itemCount === 1 ? '' : 's'}` : 'Your first quotation is just around the corner.'}</div></div>
        ${quotes.length ? '<button class="button button-quiet" type="button" data-nav="quotes">All quotations <span aria-hidden="true">→</span></button>' : ''}
      </div>
      ${recent.length ? `<div class="quote-table-wrap"><table class="list-table"><thead><tr><th>Client / Project</th><th>Quote</th>${state.settings.packages.map((entry) => `<th class="text-right">${escapeHtml(entry.name)} total</th>`).join('')}<th>Status</th><th></th></tr></thead><tbody>${recent.map((quote) => renderQuoteTableRow(quote)).join('')}</tbody></table></div>`
        : `<div class="empty-state"><span class="empty-icon" aria-hidden="true">✧</span><h3>Make room for a great idea.</h3><p>Create your first interior design quotation. Your Silver, Gold and Platinum finishes are already waiting.</p><button class="button button-primary" type="button" data-action="new-quote">Create your first quotation</button></div>`}
    </section>
  `;
}

function renderDashboardBars(entries, formatValue = String) {
  const maxValue = Math.max(0, ...entries.map(([, count]) => count));
  return `<div class="dashboard-chart-rows">${entries.map(([label, count], index) => {
    const width = maxValue ? Math.round(count / maxValue * 100) : 0;
    return `<div class="dashboard-chart-row">
      <div class="dashboard-chart-label"><span>${escapeHtml(label)}</span><strong>${escapeHtml(formatValue(count))}</strong></div>
      <div class="dashboard-chart-track" aria-hidden="true"><span class="dashboard-chart-bar chart-color-${index % 5}" style="width:${width}%"></span></div>
    </div>`;
  }).join('') || `<p class="dashboard-chart-empty">No data to display.</p>`}</div>`;
}

function renderQuoteTableRow(quote) {
  const label = quote.clientName || 'New client';
  const project = quote.projectName ? `<span class="field-help">${escapeHtml(quote.projectName)}</span>` : '';
  const invoice = state.invoices.find((entry) => entry.quoteId === quote.id);

  return `
    <tr>
      <td>${escapeHtml(label)}${project}</td>
      <td>${escapeHtml(quote.number)}</td>
      ${state.settings.packages.map((entry) => `<td class="text-right">${quote.presentationPackageId && quote.presentationPackageId !== entry.id ? '—' : money(packageQuoteTotals(quote, entry.id).grandTotal)}</td>`).join('')}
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

function renderQuotes() {
  const matches = state.quotes
    .filter((quote) => {
      const searchText = `${quote.number} ${quote.clientName} ${quote.clientPhone} ${quote.projectName}`.toLowerCase();
      return searchText.includes(quoteSearch.toLowerCase());
    })
    .sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));

  return `
    <div class="page-heading">
      <div><p class="eyebrow">Your client book</p><h1>Quotations</h1><p>Every thoughtful proposal, all in one place.</p></div>
      <button class="button button-primary" type="button" data-action="new-quote"><span class="plus-sign" aria-hidden="true">+</span> New quotation</button>
    </div>
    <div class="toolbar">
      <label class="search-field"><span class="field-label" hidden>Search quotations</span><input class="form-control" id="quoteSearch" type="search" placeholder="Search a client or quotation…" value="${escapeHtml(quoteSearch)}" aria-label="Search quotations" autocomplete="off"></label>
      <span class="field-help">${matches.length} ${matches.length === 1 ? 'quotation' : 'quotations'}</span>
    </div>
    <section class="panel"><div class="quote-table-wrap" id="quoteListTable">
      ${matches.length ? `<table class="list-table"><thead><tr><th>Client / Project</th><th>Quote</th><th>Date</th><th>Raised by</th>${state.settings.packages.map((entry) => `<th class="text-right">${escapeHtml(entry.name)} total</th>`).join('')}<th>Status</th><th></th></tr></thead><tbody>${matches.map((quote) => {
        return `<tr>
          <td>${escapeHtml(quote.clientName || 'New client')}${quote.projectName ? `<span class="field-help">${escapeHtml(quote.projectName)}</span>` : ''}</td>
          <td>${escapeHtml(quote.number)}</td>
          <td>${formatDate(quote.issueDate)}</td>
          <td>${escapeHtml(quote.createdBy || quote.updatedBy || 'Unknown')}${quote.createdByEmail ? `<span class="field-help">${escapeHtml(quote.createdByEmail)}</span>` : ''}</td>
          ${state.settings.packages.map((entry) => `<td class="text-right">${quote.presentationPackageId && quote.presentationPackageId !== entry.id ? '—' : money(packageQuoteTotals(quote, entry.id).grandTotal)}</td>`).join('')}
          <td><span class="status-pill ${quote.status === 'draft' ? 'status-draft' : ''}">${quotePageStatus(quote)}</span></td>
          <td><div class="table-actions">
            <button class="table-action" type="button" data-action="edit-quote" data-quote-id="${escapeHtml(quote.id)}">Open</button>
            ${state.invoices.some((invoice) => invoice.quoteId === quote.id)
              ? `<button class="table-action" type="button" data-action="open-invoice" data-invoice-id="${escapeHtml(state.invoices.find((invoice) => invoice.quoteId === quote.id).id)}">Invoice</button>`
              : `<button class="table-action" type="button" data-action="create-invoice-from-quote" data-quote-id="${escapeHtml(quote.id)}">Create invoice</button>`}
            <button class="table-action" type="button" data-action="duplicate-quote" data-quote-id="${escapeHtml(quote.id)}">Copy</button>
            <button class="table-action table-action-danger" type="button" data-action="delete-quote" data-quote-id="${escapeHtml(quote.id)}" aria-label="Delete quotation ${escapeHtml(quote.number)}">Remove</button>
          </div></td>
        </tr>`;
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
    <section class="panel">
      ${invoices.length ? `<div class="quote-table-wrap"><table class="list-table"><thead><tr><th>Invoice</th><th>Client / Project</th><th>Source quote</th><th>Date</th><th>Package</th><th class="text-right">Total</th><th>Paid / Due</th><th></th></tr></thead><tbody>${invoices.map((invoice) => {
        const snapshot = invoice.snapshot;
        const packageEntry = state.settings.packages.find((entry) => entry.id === snapshot.presentationPackageId);
        const totals = invoicePaymentTotals(invoice);
        return `<tr>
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
  const defaultPackageId = quote.presentationPackageId || quote.packageId;
  const selectedPackage = state.settings.packages.find((entry) => entry.id === defaultPackageId)
    || state.settings.packages[0];
  const packageId = pageContent.querySelector('[data-invoice-package]')?.value || selectedPackage?.id || '';
  const withTax = pageContent.querySelector('[data-invoice-tax]')?.checked ?? quote.taxRate > 0;
  const packageEntry = state.settings.packages.find((entry) => entry.id === packageId);
  const invoicePreview = {
    ...quote,
    packageId,
    presentationPackageId: packageId,
    taxRate: withTax ? Number(quote.taxRate) || Number(state.settings.defaultTax) || 0 : 0
  };
  const total = packageEntry ? packageQuoteTotals(invoicePreview, packageEntry.id).grandTotal : 0;
  return `
    <div class="page-heading">
      <div><p class="eyebrow">Sales · Quotation ${escapeHtml(quote.number)}</p><h1>Create invoice</h1><p>Choose the package to bill. The invoice keeps a snapshot of the quotation details at conversion.</p></div>
    </div>
    <section class="section-card">
      <div class="section-card-heading"><div><h2>${escapeHtml(quote.clientName || 'Client')} · ${escapeHtml(quote.clientPhone || 'Phone not provided')}</h2><p>${escapeHtml(quote.projectName || 'Interior design project')}</p></div></div>
      <div class="section-card-body">
        <div class="invoice-conversion-controls">
          <label class="field-group"><span class="field-label">Package to invoice</span><select class="form-control" data-invoice-package>${state.settings.packages.map((entry) =>
            `<option value="${escapeHtml(entry.id)}" ${entry.id === packageId ? 'selected' : ''}>${escapeHtml(entry.name)}</option>`
          ).join('')}</select></label>
          <label class="package-share-tax"><input type="checkbox" data-invoice-tax ${withTax ? 'checked' : ''}><span>Include tax (${escapeHtml(invoicePreview.taxRate)}%)</span></label>
          <div class="invoice-preview-total"><span>Invoice total</span><strong>${money(total)}</strong></div>
        </div>
        <p class="field-help">Client name and phone number, at least one valid line item, and a rate for the chosen package are required. ${withTax ? 'Tax is included.' : 'Tax is excluded.'}</p>
        <div class="editor-add-actions field-grid-gap">
          <button class="button button-primary" type="button" data-action="confirm-create-invoice" data-quote-id="${escapeHtml(quote.id)}">Create invoice</button>
          <button class="button" type="button" data-action="edit-quote" data-quote-id="${escapeHtml(quote.id)}">Back to quotation</button>
        </div>
      </div>
    </section>
  `;
}

function renderInvoiceDetail(invoice) {
  const sourceQuote = state.quotes.find((quote) => quote.id === invoice.quoteId);
  const isEditing = editingInvoiceId === invoice.id;
  return `
    <div class="page-heading">
      <div><p class="eyebrow">Sales · Invoice</p><h1>${escapeHtml(invoice.number)}</h1><p>Issued ${formatDate(invoice.issueDate)} · Source quotation ${escapeHtml(invoice.quoteNumber || '—')}</p></div>
      <div class="print-actions">
        ${sourceQuote ? `<button class="button" type="button" data-action="edit-quote" data-quote-id="${escapeHtml(sourceQuote.id)}">Open source quotation</button>` : ''}
        ${isEditing ? '' : `<button class="button" type="button" data-action="edit-invoice" data-invoice-id="${escapeHtml(invoice.id)}">Edit invoice</button>
        <button class="button" type="button" data-action="print-invoice" data-invoice-id="${escapeHtml(invoice.id)}">Print</button>
        <button class="button button-primary" type="button" data-action="export-invoice-pdf" data-invoice-id="${escapeHtml(invoice.id)}">Export PDF</button>`}
      </div>
    </div>
    ${isEditing ? renderInvoiceEditor(invoice) : renderQuotationPaper(invoice.snapshot, true)}
    ${renderInvoicePayments(invoice)}
  `;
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
        <div class="form-grid">
          <label class="field-group"><span class="field-label">Client name *</span><input class="form-control" name="clientName" required maxlength="120" value="${escapeHtml(snapshot.clientName)}"></label>
          <label class="field-group"><span class="field-label">Phone number *</span><input class="form-control" name="clientPhone" type="tel" required maxlength="40" value="${escapeHtml(snapshot.clientPhone)}"></label>
          <label class="field-group"><span class="field-label">Project or home</span><input class="form-control" name="projectName" maxlength="120" value="${escapeHtml(snapshot.projectName)}"></label>
          <label class="field-group"><span class="field-label">Email address</span><input class="form-control" name="clientEmail" type="email" maxlength="180" value="${escapeHtml(snapshot.clientEmail)}"></label>
          <label class="field-group form-span-2"><span class="field-label">Property address</span><input class="form-control" name="clientAddress" maxlength="260" value="${escapeHtml(snapshot.clientAddress)}"></label>
          <label class="field-group"><span class="field-label">Invoice date</span><input class="form-control" name="issueDate" type="date" required value="${escapeHtml(snapshot.issueDate)}"></label>
          <label class="field-group"><span class="field-label">Discount (%)</span><input class="form-control" name="discountPercent" type="number" min="0" max="100" step="any" value="${escapeHtml(snapshot.discountPercent)}"></label>
          <label class="field-group"><span class="field-label">Tax (%)</span><input class="form-control" name="taxRate" type="number" min="0" max="100" step="any" value="${escapeHtml(snapshot.taxRate)}"></label>
          ${finishOptions.length ? `<label class="field-group form-span-2"><span class="field-label">Material finish</span><select class="form-control" name="packageFinish">${finishOptions.map((option) =>
            `<option value="${escapeHtml(option.id)}" ${snapshot.packageFinishes[packageEntry.id] === option.id ? 'selected' : ''}>${escapeHtml(option.name)}</option>`
          ).join('')}</select></label>` : ''}
        </div>
        <section class="invoice-edit-items">
          <div class="section-card-heading"><div><h3>Invoice items</h3><p>Update item details, quantities and the rate for the invoiced package.</p></div></div>
          <div class="line-items-list">${lineMarkup}</div>
          <div class="editor-add-actions">
            <button class="button button-secondary" type="button" data-action="add-invoice-item">+ Add line item</button>
            <button class="button" type="button" data-action="add-invoice-heading">+ Add section heading</button>
          </div>
        </section>
        <label class="field-group invoice-edit-terms"><span class="field-label">Payment terms and conditions</span><textarea class="form-control" name="terms" rows="5">${escapeHtml(snapshot.terms)}</textarea></label>
        <div class="lead-form-actions">
          <span class="lead-action-spacer"></span>
          <button class="button" type="button" data-action="cancel-invoice-edit">Cancel</button>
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
      <div class="item-actions"><button class="icon-button" type="button" data-action="move-invoice-line" data-line-id="${escapeHtml(line.id)}" data-direction="-1" aria-label="Move heading up" ${index === 0 ? 'disabled' : ''}>↑</button><button class="icon-button" type="button" data-action="move-invoice-line" data-line-id="${escapeHtml(line.id)}" data-direction="1" aria-label="Move heading down" ${index === invoiceDraftItems.length - 1 ? 'disabled' : ''}>↓</button><button class="icon-button icon-button-danger" type="button" data-action="remove-invoice-line" data-line-id="${escapeHtml(line.id)}" aria-label="Remove heading">×</button></div>
    </article>`;
  }
  const packageId = invoice.snapshot.presentationPackageId;
  const rate = Math.max(0, Number(line.rates?.[packageId] ?? line.rate) || 0);
  return `<article class="line-card" data-invoice-line-row data-invoice-line-id="${escapeHtml(line.id)}" data-invoice-line-type="item">
    <div class="line-fields">
      <label class="field-group"><span class="field-label">Line item name</span><input class="form-control" data-invoice-line-field="name" required maxlength="120" value="${escapeHtml(line.name)}"></label>
      <label class="field-group"><span class="field-label">Description or room</span><input class="form-control" data-invoice-line-field="description" maxlength="160" value="${escapeHtml(line.description)}"></label>
      <label class="field-group"><span class="field-label">Pricing basis</span><select class="form-control" data-invoice-line-field="pricingBasis"><option value="sft" ${line.pricingBasis !== 'piece' ? 'selected' : ''}>Per SFT</option><option value="piece" ${line.pricingBasis === 'piece' ? 'selected' : ''}>Per Piece</option></select></label>
      <div class="line-cost-controls">
        <label class="field-group"><span class="field-label">Quantity</span><input class="form-control" type="number" data-invoice-line-field="quantity" min="0.01" step="any" required value="${escapeHtml(line.quantity)}"></label>
        <label class="field-group"><span class="field-label">Sft per quantity</span><input class="form-control" type="number" data-invoice-line-field="sft" min="0.01" step="any" ${line.pricingBasis === 'piece' ? 'disabled' : 'required'} value="${escapeHtml(line.sft)}"></label>
      </div>
      <label class="field-group"><span class="field-label">Rate per ${line.pricingBasis === 'piece' ? 'piece' : 'SFT'}</span><input class="form-control" type="number" data-invoice-line-field="rate" min="0.01" step="any" required value="${escapeHtml(rate)}"></label>
    </div>
    <div class="item-actions"><button class="icon-button" type="button" data-action="move-invoice-line" data-line-id="${escapeHtml(line.id)}" data-direction="-1" aria-label="Move line item up" ${index === 0 ? 'disabled' : ''}>↑</button><button class="icon-button" type="button" data-action="move-invoice-line" data-line-id="${escapeHtml(line.id)}" data-direction="1" aria-label="Move line item down" ${index === invoiceDraftItems.length - 1 ? 'disabled' : ''}>↓</button><button class="icon-button icon-button-danger" type="button" data-action="remove-invoice-line" data-line-id="${escapeHtml(line.id)}" aria-label="Remove line item">×</button></div>
  </article>`;
}

function renderInvoicePayments(invoice) {
  const totals = invoicePaymentTotals(invoice);
  const rows = [...invoice.payments].sort((first, second) => second.date.localeCompare(first.date))
    .map((payment) => `<tr><td>${payment.date ? formatDate(payment.date) : 'Not recorded'}</td><td>${escapeHtml(payment.mode)}</td><td class="project-invoice-amount">${money(payment.amount, invoice.snapshot.companyDetails.currency)}</td></tr>`)
    .join('');
  return `<section class="section-card invoice-payment-panel">
    <div class="section-card-heading"><div><h2>Payments</h2><p>Record payments received against ${escapeHtml(invoice.number)}.</p></div></div>
    <div class="section-card-body">
      <div class="project-payment-summary invoice-payment-summary">
        <div><span>Invoice total</span><strong>${money(totals.invoiceTotal, invoice.snapshot.companyDetails.currency)}</strong></div>
        <div><span>Total received</span><strong>${money(totals.received, invoice.snapshot.companyDetails.currency)}</strong></div>
        <div><span>Balance due</span><strong>${money(totals.due, invoice.snapshot.companyDetails.currency)}</strong></div>
      </div>
      ${totals.credit ? `<p class="field-help">Payments exceed the invoice total by ${money(totals.credit, invoice.snapshot.companyDetails.currency)}.</p>` : ''}
      <form id="invoicePaymentForm" class="project-payment-entry invoice-payment-entry" data-required-permission="invoices.edit">
        <label class="field-group"><span class="field-label">Received amount (${escapeHtml(invoice.snapshot.companyDetails.currency)})</span><input class="form-control" name="amount" type="number" min="0.01" step="0.01" required inputmode="decimal" placeholder="0.00"></label>
        <label class="field-group"><span class="field-label">Payment date</span><input class="form-control" name="date" type="date" required value="${localDateString()}"></label>
        <label class="field-group"><span class="field-label">Mode</span><select class="form-control" name="mode" required><option value="">Select mode</option><option>UPI</option><option>Cash</option><option>Online</option><option>Bank Transfer</option><option>Card</option><option>Cheque</option></select></label>
        <button class="button button-secondary" type="submit">Add payment</button>
      </form>
      <div class="quote-table-wrap invoice-payment-table-wrap">
        <table class="project-invoice-table invoice-payment-table">
          <thead><tr><th>Date</th><th>Mode</th><th class="text-right">Amount received</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="3" class="project-invoice-empty">No payments recorded.</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  </section>`;
}

const LEAD_STAGES = [
  ['new', 'New'],
  ['contacted', 'Contacted'],
  ['qualified', 'Qualified'],
  ['proposal', 'Proposal'],
  ['converted', 'Converted'],
  ['lost', 'Lost']
];

function renderLeads() {
  const leadStages = LEAD_STAGES.map(([value, label]) => [
    label,
    state.leads.filter((lead) => lead.status === value).length
  ]);
  const stages = LEAD_STAGES.map(([value, label]) => {
    const count = state.leads.filter((lead) => lead.status === value).length;
    return `<button class="lead-stage-card ${leadStatusFilter === value ? 'is-selected' : ''}" type="button" data-lead-filter="${value}" aria-pressed="${leadStatusFilter === value}">
      <span>${label}</span><strong>${count}</strong>
    </button>`;
  }).join('');
  const editingLead = state.leads.find((lead) => lead.id === editingLeadId);
  const matches = filterLeads();
  const salespersonOptions = [
    `<option value="">Unassigned</option>`,
    ...(editingLead?.salesperson && !state.settings.salesExecutives.includes(editingLead.salesperson)
      ? [`<option value="${escapeHtml(editingLead.salesperson)}" selected>Previously assigned: ${escapeHtml(editingLead.salesperson)}</option>`]
      : []),
    ...state.settings.salesExecutives.map((name) =>
      `<option value="${escapeHtml(name)}" ${editingLead?.salesperson === name ? 'selected' : ''}>${escapeHtml(name)}</option>`
    )
  ].join('');
  const stageOptions = LEAD_STAGES.map(([value, label]) =>
    `<option value="${value}" ${editingLead?.status === value ? 'selected' : ''}>${label}</option>`
  ).join('');
  const filterOptions = `<option value="">All stages</option>${LEAD_STAGES.map(([value, label]) =>
    `<option value="${value}" ${leadStatusFilter === value ? 'selected' : ''}>${label}</option>`
  ).join('')}`;

  return `
    <div class="page-heading">
      <div><p class="eyebrow">From first hello to happy customer</p><h1>Lead management</h1><p>Keep prospect follow-ups and sales progress organized, separately from quotations.</p></div>
      <button class="button button-primary" type="button" data-action="new-lead"><span class="plus-sign" aria-hidden="true">+</span> Add a lead</button>
    </div>
    ${renderStatusPieChart(leadStages, 'leads', 'Leads', ['#d88d31', '#729171', '#6684a2', '#b87969', '#8d78a3', '#bd6e65'])}
    <div class="lead-stage-grid" aria-label="Lead pipeline stages">${stages}</div>
    ${editingLeadId ? `
      <section class="section-card lead-editor">
        <div class="section-card-heading"><div><h2>${editingLead ? 'Edit lead' : 'New lead'}</h2><p>Lead records are stored independently and are not linked to quotations.</p></div></div>
        <form id="leadForm" class="section-card-body">
          <div class="form-grid lead-form-grid">
            <label class="field-group"><span class="field-label">Name *</span><input class="form-control" name="name" required maxlength="120" value="${escapeHtml(editingLead?.name || '')}" autocomplete="name"></label>
            <label class="field-group"><span class="field-label">Phone *</span><input class="form-control" type="tel" name="phone" required maxlength="40" value="${escapeHtml(editingLead?.phone || '')}" autocomplete="tel"></label>
            <label class="field-group"><span class="field-label">Email</span><input class="form-control" type="email" name="email" maxlength="180" value="${escapeHtml(editingLead?.email || '')}" autocomplete="email"></label>
            <label class="field-group"><span class="field-label">Project / requirement</span><input class="form-control" name="project" maxlength="180" value="${escapeHtml(editingLead?.project || '')}" placeholder="e.g. 3-bedroom apartment"></label>
            <label class="field-group"><span class="field-label">Lead source</span><input class="form-control" name="source" maxlength="100" value="${escapeHtml(editingLead?.source || '')}" placeholder="e.g. Referral, website"></label>
            <label class="field-group"><span class="field-label">Google Maps location</span><input class="form-control" type="url" name="googleLocation" maxlength="1000" value="${escapeHtml(editingLead?.googleLocation || '')}" placeholder="https://maps.app.goo.gl/..."><span class="field-help">Paste the Google Maps share link for the project location.</span></label>
            <label class="field-group"><span class="field-label">Generated by</span><select class="form-control" name="salesperson">${salespersonOptions}</select><span class="field-help">Manage sales executives in Settings.</span></label>
            <label class="field-group"><span class="field-label">Pipeline stage</span><select class="form-control" name="status">${stageOptions}</select></label>
            <label class="field-group"><span class="field-label">Follow-up date</span><input class="form-control" type="date" name="followUpDate" value="${escapeHtml(editingLead?.followUpDate || '')}"></label>
            <label class="field-group form-span-2"><span class="field-label">Notes</span><textarea class="form-control" name="notes" rows="3" maxlength="3000" placeholder="Conversation notes, preferences, next steps">${escapeHtml(editingLead?.notes || '')}</textarea></label>
          </div>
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
      <button class="button button-secondary button-small" type="button" data-action="export-leads-xls">Export filtered leads (.xls)</button>
      <button class="button button-secondary button-small" type="button" data-action="export-all-leads-xls">Export all contacts (.xls)</button>
    </div>
    <section class="panel">${renderLeadList(matches)}</section>
  `;
}

function filterLeads() {
  return state.leads
    .filter((lead) => !leadStatusFilter || lead.status === leadStatusFilter)
    .filter((lead) => `${lead.name} ${lead.phone} ${lead.email} ${lead.project} ${lead.source} ${lead.googleLocation} ${lead.salesperson} ${lead.notes}`.toLowerCase().includes(leadSearch.toLowerCase()))
    .sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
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
    ['Lead source', (lead) => lead.source],
    ['Generated by', (lead) => lead.salesperson],
    ['Pipeline stage', (lead) => LEAD_STAGES.find(([value]) => value === lead.status)?.[1] || 'New'],
    ['Follow-up date', (lead) => lead.followUpDate],
    ['Notes', (lead) => lead.notes],
    ['Created', (lead) => lead.createdAt],
    ['Last updated', (lead) => lead.updatedAt]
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

function renderStatusPieChart(stages, entity, title, colors) {
  const total = stages.reduce((sum, [, count]) => sum + count, 0);
  let position = 0;
  const segments = stages.map(([, count], index) => {
    const start = position;
    position += total ? count / total * 100 : 0;
    return `${colors[index]} ${start}% ${position}%`;
  });
  const legend = stages.map(([label, count], index) => `
    <div class="status-pie-legend-row">
      <span class="status-pie-legend-swatch" style="--status-pie-color:${colors[index]}"></span>
      <span>${escapeHtml(label)}</span><strong>${count}</strong>
      <span class="status-pie-percent">${total ? Math.round(count / total * 100) : 0}%</span>
    </div>
  `).join('');
  return `<section class="status-pie-chart" aria-label="${title} by status">
    <h2 class="status-pie-heading">${title} by status</h2>
    <div class="status-pie-content">
      <div class="status-pie" role="img" aria-label="${total} ${entity} by status: ${stages.map(([label, count]) => `${label} ${count}`).join(', ')}" style="background:${total ? `conic-gradient(${segments.join(', ')})` : '#f0f2f4'}">
        <span><strong>${total}</strong><small>total ${entity}</small></span>
      </div>
      <div class="status-pie-legend">${legend}</div>
    </div>
  </section>`;
}

function findDuplicateLead(name, phone, excludingId = '') {
  const normalizedName = name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  const normalizedPhone = phone.replace(/\D/g, '');
  return state.leads.find((lead) => {
    if (lead.id === excludingId) return false;
    const sameName = normalizedName && lead.name.trim().replace(/\s+/g, ' ').toLocaleLowerCase() === normalizedName;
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
      ${matches.length ? `<table class="list-table lead-table"><thead><tr><th>Lead / Project</th><th>Contact</th><th>Source</th><th>Google Maps</th><th>Generated by</th><th>Stage</th><th>Follow-up</th><th></th></tr></thead><tbody>${matches.map((lead) => `
        <tr>
          <td>${escapeHtml(lead.name)}${lead.project ? `<span class="field-help">${escapeHtml(lead.project)}</span>` : ''}</td>
          <td>${[lead.phone, lead.email].filter(Boolean).map((value) => `<span class="lead-contact-line">${escapeHtml(value)}</span>`).join('') || '—'}</td>
          <td>${escapeHtml(lead.source || '—')}</td>
          <td>${googleMapsUrl(lead.googleLocation) ? `<a href="${escapeHtml(googleMapsUrl(lead.googleLocation))}" target="_blank" rel="noopener noreferrer">Open map</a>` : '—'}</td>
          <td>${escapeHtml(lead.salesperson || '—')}</td>
          <td><span class="status-pill lead-status-${escapeHtml(lead.status)}">${LEAD_STAGES.find(([value]) => value === lead.status)?.[1] || 'New'}</span></td>
          <td>${formatDate(lead.followUpDate)}</td>
          <td><div class="table-actions">
            <button class="table-action" type="button" data-action="edit-lead" data-lead-id="${escapeHtml(lead.id)}">Edit</button>
            ${lead.status !== 'lost' ? `<button class="table-action" type="button" data-action="create-project-from-lead" data-lead-id="${escapeHtml(lead.id)}">Create project</button>` : ''}
            ${lead.status !== 'converted' && lead.status !== 'lost' ? `<button class="table-action" type="button" data-action="convert-lead" data-lead-id="${escapeHtml(lead.id)}">Convert</button>` : ''}
            <button class="table-action table-action-danger" type="button" data-action="delete-lead" data-lead-id="${escapeHtml(lead.id)}" aria-label="Delete lead ${escapeHtml(lead.name)}">Remove</button>
          </div></td>
        </tr>
      `).join('')}</tbody></table>` : `<div class="search-empty">${state.leads.length ? 'No leads match your search and stage filter.' : 'No leads yet. Add a lead to start tracking follow-ups and sales progress.'}</div>`}
    </div>`;
}

function renderProjectTaskRow(task, index) {
  return `<div class="project-task-row ${task.done ? 'is-done' : ''}" data-project-task-row data-task-id="${escapeHtml(task.id)}">
    <label class="project-task-title"><input class="form-control" data-project-task-title aria-label="Task or milestone" value="${escapeHtml(task.title)}" maxlength="160" placeholder="Task or milestone"></label>
    <label class="field-group project-task-date"><span class="field-label">Due date</span><input class="form-control" type="date" data-project-task-date value="${escapeHtml(task.dueDate)}"></label>
    <label class="project-task-check"><input type="checkbox" data-project-task-done ${task.done ? 'checked' : ''}><span>Done</span></label>
    <label class="field-group project-task-remarks"><span class="field-label">Remarks</span><input class="form-control" data-project-task-remarks value="${escapeHtml(task.remarks || '')}" maxlength="500" placeholder="Notes or blockers"></label>
    <button class="icon-button icon-button-danger" type="button" data-action="remove-project-task" aria-label="Remove task ${index + 1}" title="Remove task">×</button>
  </div>`;
}

function renderProjectPaymentRows(payments) {
  if (!payments.length) return '<p class="field-help">No payments recorded yet.</p>';
  return `<div class="project-payment-list">${payments.map((payment) => `
    <div class="project-payment-row">
      <span>${payment.date ? formatDate(payment.date) : 'Not recorded'}</span>
      <span>${escapeHtml(payment.mode)}</span>
      <strong>${money(payment.amount)}</strong>
      <button class="icon-button icon-button-danger" type="button" data-action="remove-project-payment" data-payment-id="${escapeHtml(payment.id)}" aria-label="Remove payment ${money(payment.amount)}" title="Remove payment">×</button>
    </div>
  `).join('')}</div>`;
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
}

function renderProjectInvoice(project) {
  const totals = projectPaymentTotals(project);
  const history = [...project.payments].sort((first, second) =>
    String(first.date || '').localeCompare(String(second.date || '')));
  const mapUrl = googleMapsUrl(project.googleLocation);
  const rows = history.length
    ? history.map((payment) => `<tr><td>${payment.date ? formatDate(payment.date) : 'Not recorded'}</td><td>${escapeHtml(payment.mode || 'Not recorded')}</td><td class="project-invoice-amount">${money(payment.amount)}</td></tr>`).join('')
    : '<tr><td colspan="3" class="project-invoice-empty">No payments recorded.</td></tr>';

  return `<article class="project-invoice-paper" aria-label="Project payment statement">
    <header class="project-invoice-header">
      <img src="assets/la-casa-logo.png" alt="La Casa Interiors">
      <div><strong>${escapeHtml(state.settings.companyName)}</strong><span>${escapeHtml(state.settings.companyPhone || '')}${state.settings.companyEmail ? ` · ${escapeHtml(state.settings.companyEmail)}` : ''}</span><span>${escapeHtml(state.settings.companyAddress || '')}</span></div>
      <div class="project-invoice-title"><strong>PROJECT PAYMENT STATEMENT</strong><span>Generated ${formatDate(localDateString())}</span></div>
    </header>
    <section class="project-invoice-client">
      <div><span>PROJECT</span><strong>${escapeHtml(project.name)}</strong></div>
      <div><span>CLIENT</span><strong>${escapeHtml(project.clientName)}</strong></div>
      ${project.phone ? `<div><span>PHONE</span><strong>${escapeHtml(project.phone)}</strong></div>` : ''}
      ${mapUrl ? `<div><span>SITE</span><strong>${escapeHtml(project.googleLocation)}</strong></div>` : ''}
    </section>
    <section class="project-invoice-totals" aria-label="Project payment totals">
      <div><span>Total project cost</span><strong>${money(project.budget)}</strong></div>
      <div><span>Total received</span><strong>${money(totals.received)}</strong></div>
      <div class="project-invoice-due"><span>Current due</span><strong>${money(totals.due)}</strong></div>
      ${totals.credit ? `<div><span>Credit / excess received</span><strong>${money(totals.credit)}</strong></div>` : ''}
    </section>
    <h2>Payment history</h2>
    <table class="project-invoice-table">
      <thead><tr><th>Date</th><th>Mode</th><th>Amount</th></tr></thead>
      <tbody>${rows}</tbody>
      ${history.length ? `<tfoot><tr><td colspan="2">Total received</td><td class="project-invoice-amount">${money(totals.received)}</td></tr></tfoot>` : ''}
    </table>
    <footer class="project-invoice-footer">This statement records project payments and the outstanding balance. It is not a tax invoice.</footer>
  </article>`;
}

function renderProjects() {
  const editingProject = state.projects.find((project) => project.id === editingProjectId);
  const sourceLead = state.leads.find((lead) => lead.id === projectDraftLeadId);
  const matches = filterProjects();
  const projectStages = PROJECT_STAGES.map(([value, label]) => [
    label,
    state.projects.filter((project) => project.status === value).length
  ]);
  const projectField = (projectKey, leadKey = projectKey) =>
    editingProject ? editingProject[projectKey] ?? '' : sourceLead?.[leadKey] || '';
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
  const stageOptions = PROJECT_STAGES.map(([value, label]) =>
    `<option value="${value}" ${editingProject?.status === value ? 'selected' : ''}>${label}</option>`
  ).join('');
  const filterOptions = `<option value="">All stages</option>${PROJECT_STAGES.map(([value, label]) =>
    `<option value="${value}" ${projectStatusFilter === value ? 'selected' : ''}>${label}</option>`
  ).join('')}`;
  const tasks = projectDraftTasks;
  const paymentTotals = projectPaymentTotals({ budget: projectField('budget'), payments: projectDraftPayments });

  return `
    <div class="page-heading">
      <div><p class="eyebrow">From design approval to installation</p><h1>Project management</h1><p>Keep project stages, tasks, payments and site details together.</p></div>
      <button class="button button-primary" type="button" data-action="new-project"><span class="plus-sign" aria-hidden="true">+</span> Add a project</button>
    </div>
    ${renderStatusPieChart(projectStages, 'projects', 'Projects', PROJECT_STATUS_COLORS)}
    ${editingProjectId ? `
      <section class="section-card project-editor">
        <div class="section-card-heading"><div><h2>${editingProject ? 'Edit project' : 'New project'}</h2><p>${sourceLead ? `Created from lead: ${escapeHtml(sourceLead.name)}` : 'Track delivery from planning through installation.'}</p></div></div>
        <form id="projectForm" class="section-card-body">
          <div class="form-grid project-form-grid">
            <label class="field-group"><span class="field-label">Project name *</span><input class="form-control" name="name" required maxlength="160" value="${escapeHtml(projectField('name', 'project'))}" placeholder="e.g. Oakwood apartment interiors"></label>
            <label class="field-group"><span class="field-label">Client name *</span><input class="form-control" name="clientName" required maxlength="120" value="${escapeHtml(projectField('clientName', 'name'))}"></label>
            <label class="field-group"><span class="field-label">Project stage</span><select class="form-control" name="status">${stageOptions}</select></label>
            <label class="field-group"><span class="field-label">Phone</span><input class="form-control" type="tel" name="phone" maxlength="40" value="${escapeHtml(projectField('phone'))}"></label>
            <label class="field-group"><span class="field-label">Email</span><input class="form-control" type="email" name="email" maxlength="180" value="${escapeHtml(projectField('email'))}"></label>
            <label class="field-group"><span class="field-label">Assigned sales executive</span><select class="form-control" name="salesperson">${salespersonOptions}</select></label>
            <label class="field-group form-span-2"><span class="field-label">Google Maps site link</span><input class="form-control" type="url" name="googleLocation" maxlength="1000" value="${escapeHtml(projectField('googleLocation'))}" placeholder="https://maps.app.goo.gl/..."></label>
            <label class="field-group"><span class="field-label">Start date</span><input class="form-control" type="date" name="startDate" value="${escapeHtml(projectField('startDate'))}"></label>
            <label class="field-group"><span class="field-label">Target completion</span><input class="form-control" type="date" name="targetDate" value="${escapeHtml(projectField('targetDate'))}"></label>
            <label class="field-group"><span class="field-label">Total project cost (invoice amount) (${escapeHtml(state.settings.currency)})</span><input class="form-control" type="number" name="budget" min="0" step="0.01" value="${escapeHtml(projectField('budget'))}" inputmode="decimal"></label>
            <label class="field-group"><span class="field-label">Estimated project cost (${escapeHtml(state.settings.currency)})</span><input class="form-control" type="number" name="estimatedCost" min="0" step="0.01" value="${escapeHtml(projectField('estimatedCost'))}" inputmode="decimal"></label>
            <label class="field-group project-form-span-3"><span class="field-label">Project notes</span><textarea class="form-control" name="notes" rows="3" maxlength="3000" placeholder="Design decisions, site constraints, next steps">${escapeHtml(projectField('notes'))}</textarea></label>
          </div>
          <div class="project-payment-section">
            <div class="section-card-heading"><div><h3>Project payments</h3><p>Record each received payment with its date and mode.</p></div></div>
            <div class="project-payment-summary">
              <div><span>Total received</span><strong id="projectPaymentReceived">${money(paymentTotals.received)}</strong></div>
              <div><span>Current due</span><strong id="projectPaymentDue">${money(paymentTotals.due)}</strong></div>
            </div>
            <div class="project-payment-entry">
              <label class="field-group"><span class="field-label">Received amount (${escapeHtml(state.settings.currency)})</span><input class="form-control" type="text" name="paymentAmount" inputmode="decimal" autocomplete="off" placeholder="0.00"></label>
              <label class="field-group"><span class="field-label">Payment date</span><input class="form-control" type="date" name="paymentDate" value="${localDateString()}"></label>
              <label class="field-group"><span class="field-label">Mode</span><select class="form-control" name="paymentMode" required>
                <option value="">Select mode</option>
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Online">Online</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Card">Card</option>
                <option value="Cheque">Cheque</option>
              </select></label>
              <button class="button button-secondary" type="button" data-action="add-project-payment">Add payment</button>
            </div>
            <div id="projectPaymentList">${renderProjectPaymentRows(projectDraftPayments)}</div>
          </div>
          <div class="project-task-section">
            <div class="section-card-heading"><div><h3>Tasks &amp; milestones</h3><p>Track work with optional due dates.</p></div><button class="button button-secondary button-small" type="button" data-action="add-project-task">+ Add task</button></div>
            <div id="projectTaskList" class="project-task-list">${tasks.map((task, index) => renderProjectTaskRow(task, index)).join('') || '<p class="field-help">No tasks yet. Add a task or milestone to get started.</p>'}</div>
          </div>
          <div class="lead-form-actions">
            <span class="lead-action-spacer"></span>
            <button class="button" type="button" data-action="cancel-project-edit">Cancel</button>
            <button class="button button-primary" type="submit">Save project</button>
          </div>
        </form>
      </section>
    ` : ''}
    <div class="toolbar project-toolbar">
      <label class="search-field"><span class="field-label" hidden>Search projects</span><input class="form-control" id="projectSearch" type="search" placeholder="Search projects, client or site…" value="${escapeHtml(projectSearch)}" aria-label="Search projects" autocomplete="off"></label>
      <label class="lead-filter"><span class="field-label" hidden>Filter projects by stage</span><select class="form-control" id="projectStageFilter" aria-label="Filter projects by stage">${filterOptions}</select></label>
      <span class="field-help" id="projectResultCount">${matches.length} ${matches.length === 1 ? 'project' : 'projects'}</span>
    </div>
    <section class="panel">${renderProjectList(matches)}</section>
  `;
}

function filterProjects() {
  return state.projects
    .filter((project) => !projectStatusFilter || project.status === projectStatusFilter)
    .filter((project) =>
      `${project.name} ${project.clientName} ${project.phone} ${project.email} ${project.googleLocation} ${project.salesperson} ${project.notes}`
        .toLowerCase().includes(projectSearch.toLowerCase()))
    .sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
}

function renderProjectList(matches = filterProjects()) {
  return `<div class="quote-table-wrap" id="projectListTable">
    ${matches.length ? `<table class="list-table project-table"><thead><tr><th>Project / Client</th><th>Stage</th><th>Target</th><th>Tasks</th><th>Cost / Received / Due</th><th>Sales executive</th><th>Site</th><th></th></tr></thead><tbody>${matches.map((project) => {
      const completedTasks = project.tasks.filter((task) => task.done).length;
      const paymentTotals = projectPaymentTotals(project);
      const mapUrl = googleMapsUrl(project.googleLocation);
      return `<tr>
        <td>${escapeHtml(project.name)}<span class="field-help">${escapeHtml(project.clientName)}${project.phone ? ` · ${escapeHtml(project.phone)}` : ''}</span></td>
        <td><span class="status-pill project-status-${escapeHtml(project.status)}">${PROJECT_STAGES.find(([value]) => value === project.status)?.[1] || 'Planning'}</span></td>
        <td>${formatDate(project.targetDate)}</td>
        <td>${completedTasks} / ${project.tasks.length}</td>
        <td><span class="project-money-line">Invoice ${money(project.budget)}</span><span class="field-help">${project.estimatedCost ? `Estimate ${money(project.estimatedCost)} · ` : ''}Received ${money(paymentTotals.received)} · Due ${money(paymentTotals.due)}</span></td>
        <td>${escapeHtml(project.salesperson || '—')}</td>
        <td>${mapUrl ? `<a href="${escapeHtml(mapUrl)}" target="_blank" rel="noopener noreferrer">Open map</a>` : '—'}</td>
        <td><div class="table-actions">
          <button class="table-action" type="button" data-action="export-project-invoice" data-project-id="${escapeHtml(project.id)}">Payment PDF</button>
          <button class="table-action" type="button" data-action="edit-project" data-project-id="${escapeHtml(project.id)}">Edit</button>
          <button class="table-action table-action-danger" type="button" data-action="delete-project" data-project-id="${escapeHtml(project.id)}" aria-label="Delete project ${escapeHtml(project.name)}">Remove</button>
        </div></td>
      </tr>`;
    }).join('')}</tbody></table>` : `<div class="search-empty">${state.projects.length ? 'No projects match your search and stage filter.' : 'No projects yet. Add a project or create one from a lead.'}</div>`}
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

function catalogOptions(selectedId) {
  return `<option value="">Choose a catalogue line item…</option>${state.settings.items.map((item) =>
    `<option value="${escapeHtml(item.id)}" ${item.id === selectedId ? 'selected' : ''}>${escapeHtml(item.name)}</option>`
  ).join('')}`;
}

function renderLineEditor(line, quote, index) {
  const lineIsHeader = line.type === 'header';
  if (lineIsHeader) {
    return `
      <article class="line-card" data-line-id="${escapeHtml(line.id)}">
        <div class="line-fields">
          <label class="field-label" for="line-heading-${escapeHtml(line.id)}">Section heading <span class="line-hint">A simple floor or room label · no charge</span></label>
          <input class="form-control" id="line-heading-${escapeHtml(line.id)}" data-item-field="title" data-item-id="${escapeHtml(line.id)}" value="${escapeHtml(line.title)}" placeholder="e.g. Ground Floor, First Floor, Living Room" maxlength="100">
        </div>
        <div class="item-actions">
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
    <article class="line-card" data-line-id="${escapeHtml(line.id)}">
      <div class="line-fields">
        <div class="line-title-controls">
          <label class="field-group">
            <span class="field-label">Line Item</span>
            <select class="form-control line-detail-control" data-select-catalog="${escapeHtml(line.id)}" aria-label="Select a library line item">${catalogOptions(line.catalogId)}</select>
          </label>
          <label class="field-group">
            <span class="field-label">Custom line item name</span>
            <input class="form-control line-detail-control" data-item-field="name" data-item-id="${escapeHtml(line.id)}" value="${escapeHtml(line.name)}" placeholder="Select a library item or enter a custom name" maxlength="120" required>
          </label>
        </div>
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
        <div class="line-cost-controls">
          <label class="field-group"><span class="field-label">Quantity</span><input class="form-control line-detail-control" type="number" data-item-field="quantity" data-item-id="${escapeHtml(line.id)}" min="0.01" step="any" value="${escapeHtml(line.quantity)}" inputmode="decimal" required></label>
          <label class="field-group"><span class="field-label">Sft per quantity</span><input class="form-control line-detail-control" type="number" data-item-field="sft" data-item-id="${escapeHtml(line.id)}" min="0.01" step="any" value="${escapeHtml(line.sft ?? 1)}" inputmode="decimal" ${line.pricingBasis === 'piece' ? 'disabled' : 'required'}></label>
        </div>
        <div class="line-package-rates">${packageRates}</div>
        <div class="line-footer">
          <span class="line-hint">${line.pricingBasis === 'piece' ? 'Total = quantity × price per piece. Sft is not used.' : 'Total = quantity × sft × price per sft.'} Enter each finish’s rate using the selected pricing basis.</span>
        </div>
      </div>
      <div class="item-actions">
        <button class="icon-button" type="button" data-action="move-line" data-line-id="${escapeHtml(line.id)}" data-direction="-1" aria-label="Move line item up" title="Move up" ${index === 0 ? 'disabled' : ''}>↑</button>
        <button class="icon-button" type="button" data-action="move-line" data-line-id="${escapeHtml(line.id)}" data-direction="1" aria-label="Move line item down" title="Move down" ${index === quote.items.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="icon-button icon-button-danger" type="button" data-action="remove-line" data-line-id="${escapeHtml(line.id)}" aria-label="Remove line item" title="Remove line item">×</button>
      </div>
    </article>
  `;
}

function renderBuilder(quote) {
  const lineMarkup = quote.items.length
    ? quote.items.map((line, index) => renderLineEditor(line, quote, index)).join('')
    : '<div class="empty-lines"><strong>Your quote starts with a single detail.</strong><span>Choose a library item, add a floor heading or enter a custom line.</span></div>';
  const invoice = state.invoices.find((entry) => entry.quoteId === quote.id);

  return `
    <div class="page-heading builder-heading">
      <div><p class="eyebrow">A considered proposal</p><h1>Quotation ${escapeHtml(quote.number)}</h1><p>${escapeHtml(quote.clientName || 'Add your client details to get started.')}</p></div>
      <div class="print-actions">
        ${invoice
          ? `<button class="button" type="button" data-action="open-invoice" data-invoice-id="${escapeHtml(invoice.id)}">Open invoice</button>`
          : `<button class="button" type="button" data-action="create-invoice-from-quote" data-quote-id="${escapeHtml(quote.id)}">Create invoice</button>`}
        <button class="button" type="button" data-action="save-quote">Save changes</button>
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
        <button class="button button-primary" type="button" data-action="export-quote-pdf">Export PDF</button>
      </div>
    </div>

    <div class="quote-builder">
      <div class="editor-column">
        <section class="section-card">
          <div class="section-card-heading"><div><h2>01 · A little about your client</h2><p>These details will appear at the top of their proposal.</p></div></div>
          <div class="section-card-body">
            <div class="form-grid">
              <label class="field-group"><span class="field-label">Client name <span aria-label="required">*</span></span><input class="form-control" data-quote-field="clientName" value="${escapeHtml(quote.clientName)}" placeholder="Full name" maxlength="120" autocomplete="name" required></label>
              <label class="field-group"><span class="field-label">Phone number <span aria-label="required">*</span></span><input class="form-control" type="tel" data-quote-field="clientPhone" value="${escapeHtml(quote.clientPhone)}" placeholder="Contact number" maxlength="40" autocomplete="tel" required></label>
              <label class="field-group"><span class="field-label">Project or home</span><input class="form-control" data-quote-field="projectName" value="${escapeHtml(quote.projectName)}" placeholder="e.g. The Raman Residence" maxlength="120"></label>
              <label class="field-group"><span class="field-label">Email address</span><input class="form-control" type="email" data-quote-field="clientEmail" value="${escapeHtml(quote.clientEmail)}" placeholder="client@example.com" maxlength="180" autocomplete="email"></label>
            </div>
            <div class="form-grid field-grid-gap">
              <label class="field-group form-span-2"><span class="field-label">Property address</span><input class="form-control" data-quote-field="clientAddress" value="${escapeHtml(quote.clientAddress)}" placeholder="Address or neighbourhood" maxlength="260"></label>
            </div>
            <div class="form-grid form-grid-three field-grid-gap">
              <label class="field-group"><span class="field-label">Quote date</span><input class="form-control" type="date" data-quote-field="issueDate" value="${escapeHtml(quote.issueDate)}"></label>
              <label class="field-group"><span class="field-label">Valid for</span><input class="form-control" type="number" data-quote-field="validityDays" min="1" max="365" value="${escapeHtml(quote.validityDays)}"></label>
              <label class="field-group"><span class="field-label">Payment tax (%)</span><input class="form-control" type="number" data-quote-field="taxRate" min="0" max="100" step="any" value="${escapeHtml(quote.taxRate)}" inputmode="decimal"></label>
            </div>
          </div>
        </section>

        <section class="section-card">
          <div class="section-card-heading"><div><h2>02 · Materials &amp; finish</h2><p>Choose one configured material combination for each package. These selections appear in the client quotation.</p></div></div>
          <div class="section-card-body">
            <div class="package-finish-selectors">${renderPackageFinishSelectors(quote)}</div>
          </div>
        </section>

        <section class="section-card">
          <div class="section-card-heading"><div><h2>03 · Bring the rooms to life</h2><p>Choose a library item or add your own. Enter a price for Silver, Gold and Platinum.</p></div></div>
          <div class="line-items-list">${lineMarkup}</div>
          <div class="editor-add-actions">
            <button class="button button-secondary" type="button" data-action="add-item">+ Add line item</button>
            <button class="button" type="button" data-action="add-heading">+ Add floor heading</button>
          </div>
        </section>

        <section class="section-card">
          <div class="section-card-heading"><div><h2>04 · Review package totals</h2><p>Discounts and taxes are calculated for each finish.</p></div></div>
          <div class="section-card-body">
            <div class="builder-package-totals">${renderBuilderPackageTotals(quote)}</div>
            <div class="summary-line summary-discount">
              <label class="summary-percent">Discount <input class="form-control" type="number" data-quote-field="discountPercent" min="0" max="100" step="any" value="${escapeHtml(quote.discountPercent)}" inputmode="decimal"> %</label>
            </div>
            <p class="field-help field-grid-gap">Set tax to 0% if it does not apply. Confirm rates and tax treatment before sending.</p>
          </div>
        </section>

        <section class="section-card">
          <div class="section-card-heading"><div><h2>05 · Your terms</h2><p>Every line can be tailored to this client.</p></div><button class="text-action" type="button" data-action="reset-quote-terms">↻ Restore from Settings</button></div>
          <div class="section-card-body">
            <label class="field-group"><span class="field-label">Terms and conditions <span class="field-help">One condition per line.</span></span>
              <textarea class="form-control" data-quote-field="terms" rows="6" placeholder="Your client terms…">${escapeHtml(quote.terms)}</textarea>
            </label>
          </div>
        </section>
      </div>

      <aside class="preview-column" aria-label="Live quotation preview">
        <div class="preview-heading"><span>YOUR CLIENT'S VIEW</span><span class="preview-zoom">A4 · live preview</span></div>
        ${renderQuotationPaper(quote)}
      </aside>
    </div>
  `;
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
      rows += `<tr class="quote-floor-row"><td colspan="${packageCount * 2 + 3}">${escapeHtml(title)}</td></tr>`;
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

function renderQuotationPaper(quote, isInvoice = false) {
  const terms = quote.terms.split(/\r?\n/).map((term) => term.trim()).filter(Boolean);
  const documentPackages = isInvoice ? quote.packageDefinitions : state.settings.packages;
  const documentSettings = isInvoice ? quote.companyDetails : state.settings;
  const formatPaperMoney = (value) => money(value, documentSettings.currency);
  const selectedPackage = documentPackages.find((entry) => entry.id === quote.presentationPackageId);
  const packages = selectedPackage ? [selectedPackage] : documentPackages;
  const packageTotals = packages.map((entry) => ({
    entry,
    totals: packageQuoteTotals(quote, entry.id)
  }));
  const expiryDate = new Date(`${quote.issueDate || localDateString()}T12:00:00`);
  if (Number.isFinite(expiryDate.getTime())) expiryDate.setDate(expiryDate.getDate() + Math.max(1, Number(quote.validityDays) || 30));
  const validityDate = Number.isFinite(expiryDate.getTime()) ? localDateString(expiryDate) : '';
  const issueDateLabel = formatDate(quote.issueDate);

  return `
    <article class="quotation-paper ${isInvoice ? 'sales-invoice-paper' : ''}" id="${isInvoice ? 'salesInvoicePaper' : 'quotationPaper'}" aria-label="Printable ${isInvoice ? 'invoice' : 'quotation'} ${escapeHtml(quote.number)}">
      <header class="quote-paper-head">
        <img class="quote-paper-logo" src="assets/la-casa-logo.png" alt="La Casa Interiors">
        <div class="quote-company"><strong>${escapeHtml(documentSettings.companyName)}</strong><span>${escapeHtml(documentSettings.companyEmail)}${documentSettings.companyPhone ? ` · ${escapeHtml(documentSettings.companyPhone)}` : ''}</span><span>${escapeHtml(documentSettings.companyAddress)}</span></div>
        <div class="quote-paper-code">${isInvoice ? 'INVOICE' : 'QUOTATION'}<br>${escapeHtml(quote.number)}<span>Issued ${issueDateLabel}</span>${isInvoice ? '' : `<span>Valid through ${formatDate(validityDate)}</span>`}</div>
      </header>

      <div class="quote-section-label">Prepared for</div>
      <section class="quote-client-grid" aria-label="Client details">
        <div class="quote-client-field"><span>CLIENT NAME</span><strong>${escapeHtml(quote.clientName || 'Your valued client')}</strong></div>
        <div class="quote-client-field"><span>PHONE NUMBER</span><strong>${escapeHtml(quote.clientPhone || '—')}</strong></div>
        <div class="quote-client-field"><span>PROPERTY ADDRESS</span><strong>${escapeHtml(quote.clientAddress || 'Address to be confirmed')}</strong></div>
        <div class="quote-client-field"><span>PROJECT / HOME</span><strong>${escapeHtml(quote.projectName || 'Interior design')}</strong></div>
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
            ${quote.discountPercent > 0 ? `<div class="quote-total-line"><span>Discount (${escapeHtml(quote.discountPercent)}%)</span><strong>− ${formatPaperMoney(finishTotals.discount)}</strong></div>` : ''}
            ${quote.taxRate > 0 ? `<div class="quote-total-line"><span>Tax (${escapeHtml(quote.taxRate)}%)</span><strong>${formatPaperMoney(finishTotals.tax)}</strong></div>` : ''}
            <div class="quote-total-line quote-total-grand"><span>${escapeHtml(entry.name)} total</span><strong>${formatPaperMoney(finishTotals.grandTotal)}</strong></div>
          </div>
        `).join('')}
      </section>

      <div class="quote-section-label">${isInvoice ? 'Payment terms and conditions' : 'Terms and conditions'}</div>
      ${terms.length ? `<ol class="quote-terms">${terms.map((term) => `<li>${escapeHtml(term)}</li>`).join('')}</ol>` : '<p class="quote-terms-empty">Payment and project terms will be agreed together.</p>'}

      <section class="quote-signatures" aria-label="${isInvoice ? 'Invoice acknowledgement' : 'Quotation acceptance'}">
        <div class="signature"><span>For ${escapeHtml(documentSettings.companyName)}</span></div>
        <div class="signature"><span>${isInvoice ? 'Client acknowledgement &amp; date' : 'Client acceptance &amp; date'}</span></div>
      </section>
      <footer class="quote-paper-footer">${isInvoice ? 'Thank you for your business.' : 'We would be delighted to bring your home to life.'}</footer>
    </article>
  `;
}

function renderCatalog() {
  const packageHeaders = state.settings.packages.map((entry) => `<span>${escapeHtml(entry.name)} price / sft</span>`).join('');
  const rows = state.settings.items.length
    ? state.settings.items.map((item) => renderCatalogRow(item)).join('')
    : '<div class="search-empty">Your line item library is empty. Add a detail of your own.</div>';

  return `
    <div class="page-heading">
      <div><p class="eyebrow">The details that make a home</p><h1>Line item library</h1><p>Choose a pricing basis, then set the rate for each finish.</p></div>
      <button class="button button-primary" type="button" data-action="add-catalog-item">+ Add a line item</button>
    </div>
    <div class="toolbar"><span class="field-help">${state.settings.items.length} ${state.settings.items.length === 1 ? 'saved item' : 'saved items'} · price for each finish can be changed on a quotation</span></div>
    <section class="panel">
      <div class="panel-heading"><div><h2>Your line items</h2><div class="panel-subtitle">All package rates are per square foot. Quotation edits stay with that client; save the updated price here when you want it in the library too.</div></div></div>
      <div class="panel-body">
        <div class="catalog-headings" aria-hidden="true"><span>Line item</span><span>Short description</span>${packageHeaders}<span></span></div>
        <div id="catalogRows">${rows}</div>
        <div class="editor-add-actions editor-add-actions-top">
          <button class="button button-secondary" type="button" data-action="add-catalog-item">+ Add to library</button>
        </div>
      </div>
    </section>
  `;
}

function renderCatalogRow(item) {
  const packagePrices = state.settings.packages.map((entry) => {
    const rate = Math.max(0, Number(item.rates?.[entry.id]) || 0);
    return `
      <label class="field-group"><span class="field-label" hidden>${escapeHtml(entry.name)} price</span>
        <input class="form-control" type="number" data-library-rate="${escapeHtml(item.id)}" data-package-id="${escapeHtml(entry.id)}" min="${rateStepBase(rate)}" step="100" value="${escapeHtml(rate)}" aria-label="${escapeHtml(item.name || 'Line item')} ${escapeHtml(entry.name)} price per square foot" inputmode="decimal">
      </label>`;
  }).join('');

  return `
    <div class="catalog-item-row" data-catalog-row="${escapeHtml(item.id)}">
      <label class="field-group"><span class="field-label" hidden>Line item name</span><input class="form-control" data-library-field="name" data-library-id="${escapeHtml(item.id)}" value="${escapeHtml(item.name)}" placeholder="Line item name" maxlength="120" aria-label="Line item name"></label>
      <label class="field-group"><span class="field-label" hidden>Description</span><input class="form-control" data-library-field="description" data-library-id="${escapeHtml(item.id)}" value="${escapeHtml(item.description)}" placeholder="Room or detail" maxlength="160" aria-label="Line item description"></label>
      ${packagePrices}
      <button class="icon-button icon-button-danger catalog-remove" type="button" data-action="remove-catalog-item" data-catalog-id="${escapeHtml(item.id)}" aria-label="Remove ${escapeHtml(item.name || 'line item')}">×</button>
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
    ${driveUnavailable ? '<p class="cloud-migration-note" role="status">Settings are available while Google Drive is disconnected. Changes are saved in this browser and will sync when you connect. Quotations, leads and projects remain unavailable until then.</p>' : ''}
    <div class="page-heading">
      <div><p class="eyebrow">The details behind the design</p><h1>Settings</h1><p>Make every quotation feel like it belongs to La Casa.</p></div>
    </div>
    <div class="settings-layout">
      <div class="settings-column">
        <section class="section-card">
          <div class="section-card-heading"><div><h2>Your studio</h2><p>These details are printed on every quotation.</p></div></div>
          <div class="section-card-body">
            <div class="form-grid">
              <label class="field-group form-span-2"><span class="field-label">Business name</span><input class="form-control" data-setting-field="companyName" value="${escapeHtml(settings.companyName)}" maxlength="120"></label>
              <label class="field-group"><span class="field-label">Email</span><input class="form-control" type="email" data-setting-field="companyEmail" value="${escapeHtml(settings.companyEmail)}" maxlength="180"></label>
              <label class="field-group"><span class="field-label">Phone</span><input class="form-control" type="tel" data-setting-field="companyPhone" value="${escapeHtml(settings.companyPhone)}" maxlength="40"></label>
              <label class="field-group form-span-2"><span class="field-label">Studio address</span><input class="form-control" data-setting-field="companyAddress" value="${escapeHtml(settings.companyAddress)}" maxlength="220"></label>
            </div>
          </div>
        </section>

        <section class="section-card">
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

        <section class="section-card">
          <div class="section-card-heading"><div><h2>Terms &amp; conditions</h2><p>These will be offered as the default in new quotations.</p></div></div>
          <div class="section-card-body"><label class="field-group"><span class="field-label">One condition per line</span><textarea class="form-control" data-setting-field="terms" rows="9" maxlength="8000">${escapeHtml(settings.terms)}</textarea><span class="field-help">Changing your studio terms does not alter existing quotations. Use “Restore from Settings” in an existing quote if you want the new wording there too.</span></label></div>
        </section>
      </div>

      <div class="settings-column">
        <section class="section-card">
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

        <section class="section-card">
          <div class="section-card-heading"><div><h2>Sales executives</h2><p>Manage the people who can be assigned as the lead generator.</p></div></div>
          <div class="section-card-body">
            <form id="salesExecutiveForm" class="sales-executive-add">
              <label class="field-group"><span class="field-label">Executive name</span><input class="form-control" name="executiveName" required maxlength="80" placeholder="e.g. Alex Kumar"></label>
              <button class="button button-secondary" type="submit">Add executive</button>
            </form>
            <div class="sales-executive-list">
              ${settings.salesExecutives.length ? settings.salesExecutives.map((name, index) => `
                <div class="sales-executive-row">
                  <label class="field-group"><span class="field-label">Sales executive</span><input class="form-control" data-sales-executive-index="${index}" value="${escapeHtml(name)}" maxlength="80"></label>
                  <button class="icon-button icon-button-danger" type="button" data-action="remove-sales-executive" data-sales-executive-index="${index}" aria-label="Remove ${escapeHtml(name)}" title="Remove executive">×</button>
                </div>
              `).join('') : '<p class="field-help">No sales executives added yet.</p>'}
            </div>
          </div>
        </section>

        <section class="section-card">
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

        <section class="section-card">
          <div class="section-card-heading"><div><h2>Google Drive</h2><p>Your quotation, invoice, lead and project history is stored in Drive and saved automatically.</p></div></div>
          <div class="section-card-body">
            <label class="field-group">
              <span class="field-label">Google OAuth ${hasDesktopGoogleDriveAuth ? 'Desktop' : 'Web'} Client ID</span>
              <input class="form-control" type="text" data-setting-field="googleDriveClientId" value="${escapeHtml(settings.googleDriveClientId)}" placeholder="000000000000-abc123.apps.googleusercontent.com" maxlength="220" autocomplete="off" spellcheck="false">
              <span class="field-help">${hasDesktopGoogleDriveAuth
                ? 'Create a Google Cloud OAuth client ID with application type Desktop app and enable the Google Drive API. Do not paste an account password or client secret here.'
                : 'Create a Google Cloud Web application OAuth client ID and add http://127.0.0.1:49583 as an authorized JavaScript origin. Enable the Google Drive API. Do not paste an account password or client secret here.'}</span>
            </label>
            <p class="field-help">${driveAccountEmail
              ? `Connected as ${escapeHtml(driveAccountEmail)}. Changes are saved to Drive automatically.`
              : hasDesktopGoogleDriveAuth
                ? 'After your first authorization, Quote Studio reconnects to Google Drive automatically when it launches.'
                : 'Connect to Google Drive after launch. Google can reuse your previously authorized account.'}</p>
            <div class="editor-add-actions editor-add-actions-tight field-grid-gap">
              <button class="button button-secondary" type="button" data-action="sync-drive">${driveAccountEmail ? 'Reconnect &amp; sync Drive' : 'Connect Google Drive'}</button>
              <button class="button" type="button" data-action="change-drive-account">Change Google account</button>
              <button class="button" type="button" data-action="upload-drive-pdf">Upload exported PDF</button>
              ${driveFolderUrl ? `<a class="button" href="${escapeHtml(driveFolderUrl)}" target="_blank" rel="noopener noreferrer">Open Drive folder</a>` : ''}
              <input type="file" id="pdfUploadInput" accept="application/pdf,.pdf" multiple hidden>
            </div>
            <p class="field-help">${hasDesktopGoogleDriveAuth
              ? 'Quotes, invoices, leads and the quotation settings they depend on are stored in the “La Casa Quote Studio” Drive folder. The refresh credential is encrypted by your operating system and stays on this computer. Share the Drive folder if other people should have access.'
              : 'Quotes, invoices, leads and the quotation settings they depend on are stored in the “La Casa Quote Studio” Drive folder. App preferences and the public OAuth client ID are also kept in this browser. Share that Drive folder if other people should have access.'}</p>
          </div>
        </section>

        <section class="section-card">
          <div class="section-card-heading"><div><h2>Activity log</h2><p>Recent quotation creation and deletion activity.</p></div></div>
          <div class="section-card-body">
            ${(Array.isArray(state.activityLog) ? state.activityLog : []).length
              ? `<div>${state.activityLog.slice(0, 20).map((entry) =>
                  `<div class="field-help" style="margin-bottom:10px"><strong>${escapeHtml(entry.actor || entry.actorEmail || 'Unknown account')}</strong> ${escapeHtml(entry.action)} ${escapeHtml(entry.label || entry.entityType)}<br>${escapeHtml(formatActivityDate(entry.at))}${entry.actorEmail ? ` · ${escapeHtml(entry.actorEmail)}` : ''}</div>`
                ).join('')}</div>`
              : '<p class="field-help">Quotation creation and deletion activity will appear here.</p>'}
          </div>
        </section>

        <aside class="tip-card"><strong>Your catalogue has a head start</strong><p>The Silver rates in the supplied sample quotation are preloaded. Gold and Platinum prices are left at ₹0 so you can enter your agreed rates before sending a client quote.</p><p class="disclosure">The sample Silver rates are reference examples, not guarantees or recommended prices. Please verify quantities, rates, tax and terms for every project.</p></aside>
        <p class="field-help">An internet connection and Google Drive access are required to use quotation, invoice, lead and project history. History is not saved locally or available offline.</p>
      </div>
    </div>
  `;
}

function createQuote(copyQuote = null) {
  const sequence = state.nextSequence;
  const packageId = state.settings.packages[0].id;
  const now = new Date().toISOString();
  const actor = currentActor();
  const quote = {
    id: makeId('quote'),
    number: String(sequence).padStart(3, '0'),
    issueDate: localDateString(),
    validityDays: state.settings.defaultValidity,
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
    discountPercent: 0,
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
    quote.clientName = copyQuote.clientName;
    quote.clientPhone = copyQuote.clientPhone;
    quote.clientEmail = copyQuote.clientEmail;
    quote.clientAddress = copyQuote.clientAddress;
    quote.projectName = copyQuote.projectName;
    quote.packageId = packageId;
    quote.presentationPackageId = '';
    quote.packageFinishes = Object.fromEntries(state.settings.packages.map((entry) => {
      const options = packageFinishOptions(entry);
      const selected = copyQuote.packageFinishes?.[entry.id];
      return [entry.id, options.some((option) => option.id === selected) ? selected : options[0]?.id || ''];
    }));
    quote.discountPercent = copyQuote.discountPercent;
    quote.taxRate = copyQuote.taxRate;
    quote.terms = copyQuote.terms;
    quote.items = copyQuote.items.map((item) => {
      if (item.type === 'header') return { ...item, id: makeId('heading') };
      return { ...item, id: makeId('line') };
    });
  }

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

function updateQuote(quote, key, value) {
  if (key === 'discountPercent' || key === 'taxRate') {
    quote[key] = Math.min(100, Math.max(0, Number(value) || 0));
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
  preview.innerHTML = `<div class="preview-heading"><span>YOUR CLIENT'S VIEW</span><span class="preview-zoom">A4 · live preview</span></div>${renderQuotationPaper(quote)}`;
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

  renderLivePreview(quote);
  updateNavigation();
}

function validateForPrint(quote) {
  const clientName = pageContent.querySelector('[data-quote-field="clientName"]');
  const clientPhone = pageContent.querySelector('[data-quote-field="clientPhone"]');
  if (!quote.clientName.trim()) {
    showToast('Please add your client’s name before saving or printing the quotation.', true);
    clientName?.focus();
    return false;
  }
  if (!quote.clientPhone.trim()) {
    showToast('Please add your client’s phone number before saving or printing the quotation.', true);
    clientPhone?.focus();
    return false;
  }
  const billableItems = quote.items.filter((item) => item.type === 'item');
  if (!billableItems.length) {
    showToast('Add at least one line item before saving or printing the quotation.', true);
    return false;
  }
  const unnamedItem = billableItems.find((item) => !item.name.trim());
  if (unnamedItem) {
    showToast('Enter a name for every line item before saving or printing.', true);
    pageContent.querySelector(`[data-item-field="name"][data-item-id="${CSS.escape(unnamedItem.id)}"]`)?.focus();
    return false;
  }
  for (const item of billableItems) {
    if (item.quantity <= 0 || (item.pricingBasis !== 'piece' && item.sft <= 0)) {
      const missingField = item.quantity <= 0 ? 'quantity' : 'sft';
      showToast(`Enter a ${missingField === 'quantity' ? 'quantity' : 'square-foot amount'} greater than zero for “${item.name}” before saving or printing.`, true);
      pageContent.querySelector(`[data-item-field="${missingField}"][data-item-id="${CSS.escape(item.id)}"]`)?.focus();
      return false;
    }
    const packagesToValidate = quote.presentationPackageId
      ? state.settings.packages.filter((entry) => entry.id === quote.presentationPackageId)
      : state.settings.packages;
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
  quote.status = 'saved';
  quote.updatedAt = new Date().toISOString();
  quote.updatedBy = currentActor().actor;
  quote.updatedByEmail = currentActor().actorEmail;
  saveState();
  updateNavigation();
  return true;
}

function printQuote(quote) {
  if (!saveQuoteForOutput(quote)) return;
  renderLivePreview(quote);
  const previousTitle = document.title;
  const clientSlug = quote.clientName.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 42);
  document.title = `Quote-${quote.number}${clientSlug ? `-${clientSlug}` : ''}`;
  showToast('Your A4 quotation is ready. Choose “Save as PDF” or print it.');
  window.setTimeout(() => {
    window.print();
    window.setTimeout(() => { document.title = previousTitle; }, 1000);
  }, 120);
}

async function exportQuotePdf(quote) {
  if (!validateForPrint(quote)) return;
  try {
    let fileName;
    if (window.quoteStudio?.exportPdf) {
      const result = await window.quoteStudio.exportPdf({
        number: quote.number,
        clientName: quote.clientName
      });
      if (result.canceled) return;
      fileName = result.fileName;
      if (!saveQuoteForOutput(quote)) return;
      showToast(result.opened
        ? `PDF exported and opened for viewing: ${fileName}`
        : `PDF exported to ${fileName}, but could not open the preview. Open the saved file to view it.`);
      return;
    }

    if (typeof window.html2pdf !== 'function') {
      throw new Error('The PDF export component did not load. Refresh Quote Studio and try again.');
    }
    const paper = document.getElementById('quotationPaper');
    if (!(paper instanceof HTMLElement)) {
      throw new Error('The quotation preview is unavailable. Reopen the quotation and try again.');
    }
    const safePart = (value) => value
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
      .replace(/[. ]+$/g, '')
      .trim()
      .slice(0, 80);
    fileName = `Quote - ${[safePart(quote.number), safePart(quote.clientName)].filter(Boolean).join(' - ') || 'Quote'}.pdf`;
    await window.html2pdf()
      .set({
        margin: [8, 8, 8, 8],
        filename: fileName,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, backgroundColor: '#ffffff', useCORS: false },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'] }
      })
      .from(paper)
      .save();
    if (!saveQuoteForOutput(quote)) return;
    showToast(`PDF downloaded: ${fileName}. Check your browser downloads.`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'An unexpected error prevented PDF export.';
    showToast(`Could not export PDF. ${detail}`, true);
  }
}

function startInvoiceConversion(quoteId) {
  const quote = state.quotes.find((entry) => entry.id === quoteId);
  if (!quote) return;
  const existingInvoice = state.invoices.find((invoice) => invoice.quoteId === quote.id);
  if (existingInvoice) {
    state.currentInvoiceId = existingInvoice.id;
    return showView('invoice');
  }
  state.currentQuoteId = quote.id;
  showView('invoice-conversion');
}

function createInvoiceFromQuote(quoteId) {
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

  const packageId = pageContent.querySelector('[data-invoice-package]')?.value || '';
  const selectedPackage = state.settings.packages.find((entry) => entry.id === packageId);
  if (!selectedPackage) {
    showToast('Choose a valid package before creating the invoice.', true);
    return;
  }
  const includeTax = pageContent.querySelector('[data-invoice-tax]')?.checked === true;
  const taxRate = includeTax ? Number(quote.taxRate) || Number(state.settings.defaultTax) || 0 : 0;
  if (includeTax && taxRate <= 0) {
    showToast('Set a tax rate greater than 0% on this quotation or in Settings before including tax.', true);
    return;
  }

  const snapshot = JSON.parse(JSON.stringify(quote));
  snapshot.packageId = selectedPackage.id;
  snapshot.presentationPackageId = selectedPackage.id;
  snapshot.taxRate = taxRate;
  snapshot.packageDefinitions = state.settings.packages.map((entry) => ({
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
    state.settings.packages,
    state.settings.terms,
    state.settings
  );
  const invoice = {
    id: invoiceId,
    number: invoiceNumber,
    quoteId: quote.id,
    quoteNumber: quote.number,
    issueDate: normalizedSnapshot.issueDate,
    clientName: normalizedSnapshot.clientName,
    projectName: normalizedSnapshot.projectName,
    snapshot: normalizedSnapshot,
    payments: [],
    createdAt: now,
    updatedAt: now
  };

  state.nextInvoiceSequence += 1;
  state.invoices.unshift(invoice);
  state.currentInvoiceId = invoice.id;
  quote.status = 'saved';
  quote.updatedAt = now;
  quote.updatedBy = currentActor().actor;
  quote.updatedByEmail = currentActor().actorEmail;
  addActivity('created', 'invoice', invoice.id, `Invoice ${invoice.number} from quotation ${quote.number}`);
  saveState();
  showView('invoice');
  showToast(`${invoice.number} was created from quotation ${quote.number}.`);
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
        title: String(row.querySelector('[data-invoice-line-field="title"]')?.value || '')
      };
    }
    const rate = Number(row.querySelector('[data-invoice-line-field="rate"]')?.value) || 0;
    return {
      ...source,
      id: row.dataset.invoiceLineId || makeId('line'),
      type: 'item',
      name: String(row.querySelector('[data-invoice-line-field="name"]')?.value || ''),
      description: String(row.querySelector('[data-invoice-line-field="description"]')?.value || ''),
      pricingBasis: row.querySelector('[data-invoice-line-field="pricingBasis"]')?.value === 'piece' ? 'piece' : 'sft',
      quantity: Math.max(0, Number(row.querySelector('[data-invoice-line-field="quantity"]')?.value) || 0),
      sft: Math.max(0, Number(row.querySelector('[data-invoice-line-field="sft"]')?.value) || 0),
      rate: Math.max(0, rate),
      rates: { ...(source.rates || {}), [packageId]: Math.max(0, rate) }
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
  return {
    ...snapshot,
    clientName: String(values.get('clientName') || ''),
    clientPhone: String(values.get('clientPhone') || ''),
    projectName: String(values.get('projectName') || ''),
    clientEmail: String(values.get('clientEmail') || ''),
    clientAddress: String(values.get('clientAddress') || ''),
    issueDate: String(values.get('issueDate') || ''),
    discountPercent: Number(values.get('discountPercent')) || 0,
    taxRate: Number(values.get('taxRate')) || 0,
    packageFinishes,
    terms: String(values.get('terms') || ''),
    items: readInvoiceDraftItems()
  };
}

function saveInvoiceEdits() {
  const form = document.getElementById('invoiceEditorForm');
  const invoice = state.invoices.find((entry) => entry.id === editingInvoiceId);
  if (!(form instanceof HTMLFormElement) || !invoice || !form.reportValidity()) return;

  const draft = readInvoiceDraftSnapshot();
  if (!draft) return;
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
  const now = new Date().toISOString();
  invoice.snapshot = updatedSnapshot;
  invoice.issueDate = updatedSnapshot.issueDate;
  invoice.clientName = updatedSnapshot.clientName;
  invoice.projectName = updatedSnapshot.projectName;
  invoice.updatedAt = now;
  addActivity('updated', 'invoice', invoice.id, `Invoice ${invoice.number}`);
  editingInvoiceId = '';
  invoiceDraftSnapshot = null;
  invoiceDraftItems = [];
  saveState();
  showView('invoice');
  showToast(`${invoice.number} was updated.`);
}

function addInvoicePayment() {
  const form = document.getElementById('invoicePaymentForm');
  const invoice = state.invoices.find((entry) => entry.id === state.currentInvoiceId);
  if (!(form instanceof HTMLFormElement) || !invoice || !form.reportValidity()) return;
  const values = new FormData(form);
  const amountValue = Number(values.get('amount'));
  const amount = Number.isFinite(amountValue) ? Math.round(amountValue * 100) / 100 : 0;
  const date = String(values.get('date') || '');
  const mode = String(values.get('mode') || '').trim();
  if (amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !mode) {
    showToast('Enter a valid payment amount, date and payment mode.', true);
    return;
  }
  invoice.payments ||= [];
  invoice.payments.push({ id: makeId('payment'), amount, date, mode });
  invoice.updatedAt = new Date().toISOString();
  addActivity('payment-recorded', 'invoice', invoice.id, `Payment recorded for invoice ${invoice.number}`);
  saveState();
  showView('invoice');
  showToast(`${money(amount, invoice.snapshot.companyDetails.currency)} payment added to ${invoice.number}.`);
}

function printSalesInvoice(invoice) {
  const previousTitle = document.title;
  const clientSlug = invoice.clientName.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 42);
  document.title = `Invoice-${invoice.number}${clientSlug ? `-${clientSlug}` : ''}`;
  showToast('Your A4 invoice is ready. Choose “Save as PDF” or print it.');
  window.setTimeout(() => {
    window.print();
    window.setTimeout(() => { document.title = previousTitle; }, 1000);
  }, 120);
}

async function exportSalesInvoicePdf(invoice) {
  try {
    let fileName;
    if (window.quoteStudio?.exportPdf) {
      const result = await window.quoteStudio.exportPdf({
        documentType: 'Invoice',
        number: invoice.number,
        clientName: invoice.clientName
      });
      if (result.canceled) return;
      fileName = result.fileName;
      showToast(result.opened
        ? `Invoice PDF exported and opened: ${fileName}`
        : `Invoice PDF exported to ${fileName}, but could not open the preview.`);
      return;
    }

    if (typeof window.html2pdf !== 'function') {
      throw new Error('The PDF export component did not load. Refresh Quote Studio and try again.');
    }
    const paper = document.getElementById('salesInvoicePaper');
    if (!(paper instanceof HTMLElement)) {
      throw new Error('The invoice preview is unavailable. Reopen the invoice and try again.');
    }
    const safePart = (value) => String(value || '')
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
      .replace(/[. ]+$/g, '')
      .trim()
      .slice(0, 80);
    fileName = `Invoice - ${[safePart(invoice.number), safePart(invoice.clientName)].filter(Boolean).join(' - ') || 'Invoice'}.pdf`;
    await window.html2pdf()
      .set({
        margin: [8, 8, 8, 8],
        filename: fileName,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, backgroundColor: '#ffffff', useCORS: false },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'] }
      })
      .from(paper)
      .save();
    showToast(`Invoice PDF downloaded: ${fileName}. Check your browser downloads.`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'An unexpected error prevented PDF export.';
    showToast(`Could not export invoice PDF. ${detail}`, true);
  }
}

async function exportProjectInvoicePdf(project) {
  const exportRoot = document.createElement('div');
  exportRoot.id = 'projectInvoiceExport';
  exportRoot.innerHTML = renderProjectInvoice(project);
  document.body.append(exportRoot);
  document.body.classList.add('invoice-export-mode');
  try {
    let fileName;
    if (window.quoteStudio?.exportPdf) {
      const result = await window.quoteStudio.exportPdf({
        documentType: 'Project payment statement',
        number: project.name,
        clientName: project.clientName
      });
      if (result.canceled) return;
      fileName = result.fileName;
      showToast(result.opened
        ? `Payment statement exported and opened: ${fileName}`
        : `Payment statement exported to ${fileName}, but could not open the preview.`);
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
    fileName = `Project payment statement - ${[safePart(project.name), safePart(project.clientName)].filter(Boolean).join(' - ') || 'Project'}.pdf`;
    await window.html2pdf()
      .set({
        margin: [8, 8, 8, 8],
        filename: fileName,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, backgroundColor: '#ffffff', useCORS: false },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'] }
      })
      .from(exportRoot.querySelector('.project-invoice-paper'))
      .save();
    showToast(`Payment statement downloaded: ${fileName}. Check your browser downloads.`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'An unexpected error prevented PDF export.';
    showToast(`Could not export payment statement. ${detail}`, true);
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

function addLineItem(quote, type) {
  if (type === 'header') {
    quote.items.push({ id: makeId('heading'), type: 'header', title: 'Ground Floor' });
    quote.updatedAt = new Date().toISOString();
    saveState();
    showView('builder');
    const newHeading = pageContent.querySelector('[data-item-field="title"]:last-of-type');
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
  const dropdowns = pageContent.querySelectorAll('[data-select-catalog]');
  dropdowns[dropdowns.length - 1]?.focus();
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
  saveState();
  showView('catalog');
  const itemInput = pageContent.querySelector(`[data-library-id="${CSS.escape(item.id)}"][data-library-field="name"]`);
  itemInput?.focus();
  itemInput?.select();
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
  const name = String(new FormData(form).get('executiveName') || '').trim();
  if (!name) {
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

async function loadDriveBackup(token, backupFile) {
  if (!backupFile) return null;
  let response;
  try {
    response = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(backupFile.id)}?alt=media`,
      {
        headers: { Authorization: `Bearer ${token}` },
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
  return hydrateState(JSON.parse(contents));
}

async function syncDrive(forceAccountChooser = false, autoConnect = false) {
  if (driveSyncInProgress) return;
  if (!navigator.onLine) {
    setDriveStatus('Internet connection required', true);
    showToast('Connect to the internet before opening or saving history.', true);
    return;
  }
  driveSyncInProgress = true;
  const watchdog = window.setTimeout(() => {
    if (!driveSyncInProgress) return;
    driveSyncInProgress = false;
    driveHistoryReady = false;
    setDriveStatus('Google Drive connection timed out', true);
    showView(currentView);
    showToast('Google Drive authorization did not return within 2 minutes. Check the browser sign-in window, then try again.', true);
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
    const profile = await driveApiRequest('/oauth2/v3/userinfo', token);
    driveAccountEmail = profile.email || 'Google account';
    driveAccountName = profile.name || profile.email || 'Google account';
    const folder = await findOrCreateDriveFolder(token);
    driveFolderUrl = folder.webViewLink || `https://drive.google.com/drive/folders/${folder.id}`;
    const backupFile = await findDriveFile(token, folder.id, 'quote-studio-backup.json');
    const remoteState = await loadDriveBackup(token, backupFile);
    const merged = remoteState ? mergeDriveData(state, remoteState) : state;
    const contents = JSON.stringify({ ...merged, currentView: 'dashboard', currentQuoteId: '' }, null, 2);
    await uploadDriveFile(
      token,
      folder.id,
      'quote-studio-backup.json',
      contents,
      'application/json',
      backupFile?.id || ''
    );
    state = merged;
    driveHistoryReady = true;
    driveClientSecretRequired = false;
    if (!saveState({ syncDrive: false })) {
      driveHistoryReady = false;
      throw new Error('Drive history was saved, but this browser could not clear its local history.');
    }
    showView(currentView);
    setDriveStatus('Saved in Google Drive');
    showToast(`Connected to Google Drive for ${driveAccountEmail}. ${state.quotes.length} quotation${state.quotes.length === 1 ? '' : 's'} and ${state.leads.length} lead${state.leads.length === 1 ? '' : 's'} available.`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'An unexpected error prevented Google Drive sync.';
    if (/client[_ ]secret.{0,40}(missing|required)|requires.{0,40}client secret/i.test(detail)) {
      driveClientSecretRequired = true;
    }
    driveHistoryReady = false;
    showView(currentView);
    setDriveStatus('Google Drive required', true);
    showToast(`Google Drive could not load or save history. No local history was cleared. ${detail}`, true);
  } finally {
    window.clearTimeout(watchdog);
    driveSyncInProgress = false;
    if (driveSavePending) {
      driveSavePending = false;
      scheduleDriveSave();
    }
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
  if (!quote || !window.confirm(`Remove quotation ${quote.number}${quote.clientName ? ` for ${quote.clientName}` : ''}? This cannot be undone.`)) return;
  state.quotes = state.quotes.filter((entry) => entry.id !== quoteId);
  state.deletedQuoteIds = [...new Set([...(state.deletedQuoteIds || []), quoteId])];
  addActivity('deleted', 'quotation', quote.id, `Quotation ${quote.number}${quote.clientName ? ` for ${quote.clientName}` : ''}`);
  if (state.currentQuoteId === quoteId) state.currentQuoteId = '';
  saveState();
  showView('quotes');
  showToast(`Quotation ${quote.number} was removed.`);
}

function saveLeadFromForm() {
  const form = document.getElementById('leadForm');
  if (!(form instanceof HTMLFormElement) || !form.reportValidity()) return;

  const values = new FormData(form);
  const name = String(values.get('name') || '').trim();
  const phone = String(values.get('phone') || '').trim();
  if (!name || !phone) {
    showToast('Enter both a name and phone number before saving this lead.', true);
    return;
  }
  const duplicate = findDuplicateLead(name, phone, editingLeadId === 'new' ? '' : editingLeadId);
  if (duplicate) {
    updateLeadDuplicateWarning();
    showToast(`Duplicate lead: ${duplicate.name}${duplicate.phone ? ` (${duplicate.phone})` : ''} already exists.`, true);
    return;
  }
  const now = new Date().toISOString();
  const existing = editingLeadId === 'new' ? null : state.leads.find((lead) => lead.id === editingLeadId);
  const status = LEAD_STAGES.some(([value]) => value === values.get('status'))
    ? String(values.get('status'))
    : 'new';
  const lead = {
    id: existing?.id || makeId('lead'),
    name,
    phone,
    email: String(values.get('email') || '').trim(),
    project: String(values.get('project') || '').trim(),
    source: String(values.get('source') || '').trim(),
    googleLocation: String(values.get('googleLocation') || '').trim(),
    salesperson: state.settings.salesExecutives.includes(String(values.get('salesperson') || ''))
      || String(values.get('salesperson') || '') === existing?.salesperson
      ? String(values.get('salesperson') || '')
      : '',
    status,
    followUpDate: String(values.get('followUpDate') || ''),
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
  editingLeadId = '';
  saveState();
  showView('leads');
  showToast(existing ? `${lead.name}'s lead details were updated.` : `${lead.name} was added to leads.`);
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
  list.lastElementChild?.querySelector('[data-project-task-title]')?.focus();
}

function removeProjectTask(button) {
  const row = button.closest('[data-project-task-row]');
  const list = document.getElementById('projectTaskList');
  row?.remove();
  if (list && !list.querySelector('[data-project-task-row]')) {
    list.innerHTML = '<p class="field-help">No tasks yet. Add a task or milestone to get started.</p>';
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
  const date = String(dateInput?.value || '');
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
  dateInput.value = localDateString();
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
  if (!(form instanceof HTMLFormElement) || !form.reportValidity()) return;

  const values = new FormData(form);
  const name = String(values.get('name') || '').trim();
  const clientName = String(values.get('clientName') || '').trim();
  if (!name || !clientName) {
    showToast('Enter a project name and client name before saving.', true);
    return;
  }
  const googleLocation = String(values.get('googleLocation') || '').trim();
  if (googleLocation && !googleMapsUrl(googleLocation)) {
    showToast('Enter a valid Google Maps link for the project site.', true);
    return;
  }
  const startDate = String(values.get('startDate') || '');
  const targetDate = String(values.get('targetDate') || '');
  if (startDate && targetDate && targetDate < startDate) {
    showToast('Target completion cannot be earlier than the start date.', true);
    return;
  }

  const existing = editingProjectId === 'new' ? null : state.projects.find((project) => project.id === editingProjectId);
  const sourceLead = state.leads.find((lead) => lead.id === projectDraftLeadId);
  const statusValue = String(values.get('status') || '');
  const status = PROJECT_STAGES.some(([value]) => value === statusValue) ? statusValue : 'planning';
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
      dueDate: String(row.querySelector('[data-project-task-date]')?.value || ''),
      done: row.querySelector('[data-project-task-done]')?.checked === true,
      remarks: String(row.querySelector('[data-project-task-remarks]')?.value || '').trim()
    }))
    .filter((task) => task.title);
  const now = new Date().toISOString();
  const project = {
    id: existing?.id || makeId('project'),
    sourceLeadId: existing?.sourceLeadId || projectDraftLeadId,
    name,
    clientName,
    phone: String(values.get('phone') || '').trim(),
    email: String(values.get('email') || '').trim(),
    googleLocation,
    salesperson,
    status,
    startDate,
    targetDate,
    budget: Math.round(Math.max(0, Number(values.get('budget')) || 0) * 100) / 100,
    estimatedCost: Math.round(Math.max(0, Number(values.get('estimatedCost')) || 0) * 100) / 100,
    amountPaid: projectPaymentTotals({ payments: projectDraftPayments }).received,
    payments: projectDraftPayments.map((payment) => ({ ...payment })),
    notes: String(values.get('notes') || '').trim(),
    tasks,
    createdAt: existing?.createdAt || now,
    updatedAt: now
  };
  if (existing) {
    state.projects = state.projects.map((entry) => entry.id === existing.id ? project : entry);
  } else {
    state.projects.push(project);
  }
  editingProjectId = '';
  projectDraftLeadId = '';
  projectDraftTasks = [];
  projectDraftPayments = [];
  saveState();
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
    projectDraftTasks = [];
    projectDraftPayments = [];
  }
  saveState();
  showView('projects');
  showToast(`${project.name} was removed from projects.`);
}

function handleAction(button) {
  const quote = findQuote();
  const quoteId = button.dataset.quoteId;
  const leadId = button.dataset.leadId;
  const action = button.dataset.action;

  const requiredPermission = ACTION_PERMISSIONS[action];
  if (requiredPermission && !hasPermission(requiredPermission)) {
    showToast('Your assigned role does not have permission to perform that action.', true);
    return;
  }
  if (action === 'sync-drive') return syncDrive();
  const settingsActions = [
    'add-package',
    'remove-package',
    'add-package-finish-option',
    'remove-package-finish-option',
    'remove-sales-executive',
    'remove-role-assignment'
  ];
  if ((!driveHistoryReady || !navigator.onLine) && !settingsActions.includes(action)) {
    showToast('Connect to Google Drive before opening or changing history.', true);
    return;
  }

  if (action === 'export-leads-xls') return exportLeadsToExcel();
  if (action === 'export-all-leads-xls') return exportLeadsToExcel(true);
  if (action === 'create-package-quote' && quote) return createPackageQuoteFromProposal(quote);
  if (action === 'create-invoice-from-quote') return startInvoiceConversion(quoteId || quote?.id);
  if (action === 'confirm-create-invoice') return createInvoiceFromQuote(quoteId || quote?.id);
  if (action === 'open-invoice') {
    const invoice = state.invoices.find((entry) => entry.id === button.dataset.invoiceId);
    if (!invoice) return showToast('This invoice could not be found.', true);
    state.currentInvoiceId = invoice.id;
    return showView('invoice');
  }
  if (action === 'edit-invoice') {
    const invoice = state.invoices.find((entry) => entry.id === button.dataset.invoiceId);
    if (!invoice) return showToast('This invoice could not be found.', true);
    state.currentInvoiceId = invoice.id;
    editingInvoiceId = invoice.id;
    invoiceDraftSnapshot = JSON.parse(JSON.stringify(invoice.snapshot));
    invoiceDraftItems = JSON.parse(JSON.stringify(invoiceDraftSnapshot.items));
    return showView('invoice');
  }
  if (action === 'cancel-invoice-edit') {
    editingInvoiceId = '';
    invoiceDraftSnapshot = null;
    invoiceDraftItems = [];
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
    return showView('invoice');
  }
  if (action === 'print-invoice' || action === 'export-invoice-pdf') {
    const invoice = state.invoices.find((entry) => entry.id === button.dataset.invoiceId);
    if (!invoice) return showToast('This invoice could not be found.', true);
    return action === 'print-invoice' ? printSalesInvoice(invoice) : exportSalesInvoicePdf(invoice);
  }
  if (action === 'export-project-invoice') {
    const project = state.projects.find((entry) => entry.id === button.dataset.projectId);
    if (project) return exportProjectInvoicePdf(project);
  }
  if (action === 'new-project') {
    editingProjectId = 'new';
    projectDraftLeadId = '';
    projectDraftTasks = [];
    projectDraftPayments = [];
    return showView('projects');
  }
  if (action === 'create-project-from-lead') {
    const sourceLead = state.leads.find((lead) => lead.id === leadId);
    if (!sourceLead || sourceLead.status === 'lost') return;
    editingProjectId = 'new';
    projectDraftLeadId = sourceLead.id;
    projectDraftTasks = [];
    projectDraftPayments = [];
    return showView('projects');
  }
  if (action === 'edit-project') {
    const project = state.projects.find((entry) => entry.id === button.dataset.projectId);
    if (!project) return;
    editingProjectId = project.id;
    projectDraftLeadId = project.sourceLeadId;
    projectDraftTasks = project.tasks.map((task) => ({ ...task }));
    projectDraftPayments = project.payments.map((payment) => ({ ...payment }));
    return showView('projects');
  }
  if (action === 'cancel-project-edit') {
    editingProjectId = '';
    projectDraftLeadId = '';
    projectDraftTasks = [];
    projectDraftPayments = [];
    return showView('projects');
  }
  if (action === 'add-project-task') return addProjectTask();
  if (action === 'remove-project-task') return removeProjectTask(button);
  if (action === 'add-project-payment') return addProjectPayment();
  if (action === 'remove-project-payment') return removeProjectPayment(button);
  if (action === 'delete-project') return removeProject(button.dataset.projectId);
  if (action === 'new-lead') {
    editingLeadId = 'new';
    return showView('leads');
  }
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
  if (action === 'delete-quote') return removeQuote(quoteId);
  if (action === 'save-quote' && quote) {
    if (!validateForPrint(quote)) return;
    quote.status = 'saved';
    quote.updatedAt = new Date().toISOString();
    quote.updatedBy = currentActor().actor;
    quote.updatedByEmail = currentActor().actorEmail;
    saveState();
    showToast(`Quotation ${quote.number} was saved. Google Drive is syncing the change.`);
    updateNavigation();
    return;
  }
  if (action === 'print-quote' && quote) return printQuote(quote);
  if (action === 'export-quote-pdf' && quote) return exportQuotePdf(quote);
  if (action === 'add-item' && quote) return addLineItem(quote, 'item');
  if (action === 'add-heading' && quote) return addLineItem(quote, 'header');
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
  if (action === 'add-catalog-item') return addCatalogItem();
  if (action === 'remove-catalog-item') {
    const item = state.settings.items.find((entry) => entry.id === button.dataset.catalogId);
    if (!item) return;
    if (!window.confirm(`Remove “${item.name || 'this line item'}” from the library? It will remain in any quotation that already uses it.`)) return;
    state.settings.items = state.settings.items.filter((entry) => entry.id !== item.id);
    state.deletedCatalogItemIds = [...new Set([...(state.deletedCatalogItemIds || []), item.id])];
    state.settings.updatedAt = new Date().toISOString();
    saveState();
    showView('catalog');
    return showToast(`${item.name || 'Line item'} was removed from the library.`);
  }
  if (action === 'add-package') return addPackage();
  if (action === 'remove-package') return removePackage(button.dataset.packageId);
  if (action === 'add-package-finish-option') return addPackageFinishOption(button.dataset.packageId);
  if (action === 'remove-package-finish-option') {
    return removePackageFinishOption(button.dataset.packageId, Number(button.dataset.optionIndex));
  }
  if (action === 'remove-sales-executive') return removeSalesExecutive(Number(button.dataset.salesExecutiveIndex));
  if (action === 'remove-role-assignment') return removeRoleAssignment(button.dataset.roleEmail);
  if (action === 'reset-quote-terms' && quote) {
    if (!window.confirm('Use the current Settings terms for this quotation? Your existing quote terms will be replaced.')) return;
    quote.terms = state.settings.terms;
    quote.updatedAt = new Date().toISOString();
    saveState();
    showView('builder');
    return showToast('Settings terms were added to this quotation.');
  }
  if (action === 'change-drive-account') {
    driveAccountEmail = '';
    return syncDrive(true);
  }
  if (action === 'upload-drive-pdf') return document.getElementById('pdfUploadInput').click();
}

document.addEventListener('click', (event) => {
  const navigation = event.target.closest('[data-nav]');
  if (navigation) {
    if (navigation.dataset.nav === currentView) return;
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
  if (actionButton) handleAction(actionButton);
});

function refreshLeadList() {
  const list = document.getElementById('leadListTable');
  if (!list) return;
  const matches = filterLeads();
  const template = document.createElement('div');
  template.innerHTML = renderLeadList(matches);
  const replacement = template.querySelector('#leadListTable');
  if (replacement) list.replaceWith(replacement);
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
  applyRoleUi();
  const count = document.getElementById('projectResultCount');
  if (count) count.textContent = `${matches.length} ${matches.length === 1 ? 'project' : 'projects'}`;
}

document.addEventListener('submit', (event) => {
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
  if (event.target instanceof HTMLFormElement && event.target.id === 'leadForm') {
    event.preventDefault();
    if (!hasPermission('leads.edit')) return showToast('Your assigned role cannot edit leads.', true);
    saveLeadFromForm();
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'projectForm') {
    event.preventDefault();
    if (!hasPermission('projects.edit')) return showToast('Your assigned role cannot edit projects.', true);
    saveProjectFromForm();
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'salesExecutiveForm') {
    event.preventDefault();
    if (!hasPermission('settings.edit')) return showToast('Only an Admin can change workspace settings.', true);
    addSalesExecutiveFromForm();
  }
  if (event.target instanceof HTMLFormElement && event.target.id === 'roleAssignmentForm') {
    event.preventDefault();
    if (!hasPermission('settings.edit')) return showToast('Only an Admin can manage role assignments.', true);
    addRoleAssignmentFromForm();
  }
});

document.addEventListener('input', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const requiredPermission = permissionForInput(target);
  if (requiredPermission && !hasPermission(requiredPermission)) {
    showToast('Your assigned role does not have permission to change this information.', true);
    return;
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
    refreshLeadList();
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

  if (target instanceof HTMLInputElement && target.name === 'budget' && target.form?.id === 'projectForm') {
    refreshProjectPaymentSummary();
    return;
  }

  const quote = findQuote();
  if (target.dataset.quoteField && quote) {
    updateQuote(quote, target.dataset.quoteField, target.value);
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
    syncLineToLibrary(quote, line, packageRateId, false);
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
    if (line.type === 'item' && itemField === 'name') {
      syncLineToLibrary(quote, line, '', false);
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
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const requiredPermission = permissionForInput(target);
  if (requiredPermission && !hasPermission(requiredPermission)) {
    showToast('Your assigned role does not have permission to change this information.', true);
    return;
  }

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

  if (target instanceof HTMLInputElement && target.dataset.salesExecutiveIndex !== undefined) {
    const index = Number(target.dataset.salesExecutiveIndex);
    const name = target.value.trim();
    const previousName = state.settings.salesExecutives[index];
    if (!previousName) return;
    if (!name) {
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

  if (selectedQuote && target.dataset.selectCatalog) {
    const selectedItem = state.settings.items.find((entry) => entry.id === target.value);
    const line = selectedQuote.items.find((entry) => entry.id === target.dataset.selectCatalog);
    if (!line || line.type !== 'item') return;
    if (selectedItem) {
      line.catalogId = selectedItem.id;
      line.name = selectedItem.name;
      line.description = selectedItem.description;
      line.quantity = 1;
      line.sft = 1;
      line.rates = Object.fromEntries(state.settings.packages.map((entry) => [
        entry.id,
        Math.max(0, Number(selectedItem.rates?.[entry.id]) || 0)
      ]));
      line.rate = quoteLineRate(line, state.settings.packages[0]?.id);
    } else {
      line.catalogId = '';
      line.name = '';
      line.description = '';
      line.quantity = 1;
      line.sft = 1;
      line.rate = 0;
      line.rates = Object.fromEntries(state.settings.packages.map((entry) => [entry.id, 0]));
    }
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

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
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

window.addEventListener('online', () => {
  setDriveStatus('Reconnect to Google Drive');
  showView(currentView);
  attemptDesktopAutoConnect();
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

showView(currentView);
attemptDesktopAutoConnect();
if (storageUnavailable) {
  showToast(`App settings could not be read from this browser. You can still connect to Google Drive to access history. ${storageMessage}`, true);
}

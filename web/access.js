'use strict';

const QuoteStudioAccess = (() => {
  const modules = [
    ['dashboard', 'Dashboard', ['view.dashboard'], []],
    ['quotes', 'Quotations', ['view.quotes', 'view.quoteDetails'], ['quotes.edit']],
    ['invoices', 'Invoices', ['view.invoices', 'view.invoiceDetails'], ['invoices.edit', 'invoices.export']],
    ['customers', 'Customers', ['view.customers'], ['customers.edit']],
    ['leads', 'Lead management', ['view.leads'], ['leads.edit', 'leads.export']],
    ['projects', 'Projects', ['view.projects'], ['projects.edit']],
    ['inventory', 'Stock Register', ['view.inventory'], ['inventory.edit']],
    ['bookkeeping', 'Bookkeeping', ['view.accounting'], ['accounting.edit']],
    ['reports', 'Reports', ['view.reports'], []],
    ['catalog', 'Line item library', ['view.catalog'], ['catalog.edit']],
    ['settings', 'Settings', ['view.settings'], ['settings.edit']],
    ['whatsapp', 'WhatsApp', ['view.whatsapp'], ['whatsapp.send']]
  ];
  const fields = {
    quotes: ['quotes', 'deletedQuoteIds', 'approvedQuoteDeletions', 'nextSequence'],
    invoices: ['invoices', 'deletedInvoiceIds', 'nextInvoiceSequence'],
    customers: ['customers', 'deletedCustomerIds'],
    leads: ['leads', 'deletedLeadIds'],
    projects: ['projects', 'deletedProjectIds'],
    inventory: ['inventory'],
    bookkeeping: ['bookkeeping'],
    settings: ['ledgerVendors', 'deletedCatalogItemIds'],
    catalog: ['deletedCatalogItemIds']
  };
  const settingFields = ['companyName', 'companyEmail', 'companyPhone', 'companyAddress', 'companyGstin', 'agreementClauses', 'agreementClausesHtml', 'agreementTemplate', 'currency', 'defaultValidity',
    'defaultTax', 'authorizedSignatureImage', 'authorizedSignatureUpdatedAt', 'authorizedSignatureImage2', 'authorizedSignatureUpdatedAt2', 'instagramQrImage', 'instagramQrUpdatedAt',
    'googleMapsQrImage', 'googleMapsQrUpdatedAt', 'quotationTemplate', 'invoiceTemplate', 'watermarks', 'updatedAt',
    'terms', 'termsHtml', 'termsImage', 'termsImageUpdatedAt', 'invoiceTeam', 'invoiceProcess', 'salesExecutives', 'leadPipelineStages', 'deletedLeadPipelineStageIds', 'projectMilestones',
    'expenseCategories', 'deletedLedgerAccountIds', 'deletedVendorIds', 'expenseSubheads', 'expenseGuide', 'siteWorkPhrases', 'inventoryCategories', 'packages', 'items'];
  const usernameDomain = 'users.quote-studio.invalid';
  function normalizeUsername(value) {
    const username = String(value || '').trim().toLowerCase();
    if (!/^[a-z][a-z0-9._-]{2,39}$/.test(username)) throw new Error('Username must be 3-40 characters, starting with a letter; use letters, numbers, dots, underscores or hyphens.');
    return username;
  }
  function normalizeModules(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.entries(value).some(([key, access]) => !modules.some(([id]) => id === key) || !['view', 'edit'].includes(access))) {
      throw new Error('The role module configuration is invalid.');
    }
    if (value.bookkeeping && !value.invoices) throw new Error('Bookkeeping requires at least View access to Invoices for collection balances.');
    return { ...value };
  }
  function permissions(role, value) {
    const access = normalizeModules(value);
    if (role === 'admin') return ['*'];
    return modules.flatMap(([id, , view, edit]) => {
      if (role === 'sales') return id === 'leads' && access.leads ? [...view, ...(access.leads === 'edit' ? ['leads.edit'] : [])] : [];
      return access[id] ? [...view, ...(access[id] === 'edit' ? edit : [])] : [];
    });
  }
  function writeData(value, access) {
    const normalized = normalizeModules(access);
    const result = {};
    for (const [module, keys] of Object.entries(fields)) {
      if (normalized[module] === 'edit') for (const key of keys) if (Object.hasOwn(value, key)) result[key] = value[key];
    }
    if (normalized.settings === 'edit') {
      result.settings = Object.fromEntries(settingFields.filter((key) => Object.hasOwn(value.settings || {}, key))
        .map((key) => [key, value.settings[key]]));
    } else if (normalized.catalog === 'edit') result.settings = { items: value.settings.items };
    return result;
  }
  const projectFilesAllowed = (role, workspace) => workspace === 'real' && ['admin', 'designer', 'auditor'].includes(role);
  return { modules, fields, settingFields, usernameDomain, normalizeUsername, normalizeModules, permissions, writeData, projectFilesAllowed };
})();
globalThis.QuoteStudioAccess = QuoteStudioAccess;
if (typeof module !== 'undefined' && module.exports) module.exports = QuoteStudioAccess;

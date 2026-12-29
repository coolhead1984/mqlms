'use strict';

function makeDemoData() {
    const base = makeDefaultState();
    const materialExamples = {
      silver: ['Sample plywood and matte laminate', 'Sample plywood carcass, matte laminate shutters and standard soft-close hardware.',
        'Sample plywood and textured laminate', 'Sample plywood carcass, textured laminate shutters and standard soft-close hardware.'],
      gold: ['Sample premium plywood and laminate', 'Sample premium plywood carcass, laminate shutters and premium soft-close hardware.',
        'Sample premium plywood and acrylic', 'Sample premium plywood carcass, acrylic shutters and premium soft-close hardware.'],
      platinum: ['Sample hardwood ply and veneer', 'Sample hardwood plywood carcass, veneer shutters and concealed soft-close hardware.',
        'Sample hardwood ply and acrylic', 'Sample hardwood plywood carcass, acrylic shutters and concealed soft-close hardware.']
    };
    base.settings.packages = base.settings.packages.map((entry) => ({
      ...entry,
      description: materialExamples[entry.id][1],
      finishOptions: [
        { id: `demo-finish-${entry.id}`, name: materialExamples[entry.id][0], description: materialExamples[entry.id][1] },
        { id: `demo-finish-${entry.id}-laminate`, name: materialExamples[entry.id][2], description: materialExamples[entry.id][3] }
      ]
    }));
    base.settings.items = [
      ['wardrobe', 'Sample wardrobe', 'Bedroom storage', 1200, 1600, 2000],
      ['loft', 'Sample loft storage', 'Overhead bedroom storage', 900, 1200, 1500],
      ['dressing', 'Sample dressing unit', 'Bedroom mirror and storage', 1100, 1450, 1800],
      ['kitchen-base', 'Sample kitchen base unit', 'Lower kitchen cabinets', 1500, 1900, 2400],
      ['kitchen-wall', 'Sample kitchen wall unit', 'Upper kitchen cabinets', 1300, 1700, 2100],
      ['kitchen-loft', 'Sample kitchen loft', 'Overhead kitchen storage', 1050, 1400, 1750],
      ['counter', 'Sample breakfast counter', 'Kitchen counter joinery', 1300, 1700, 2100],
      ['tv', 'Sample TV unit', 'Living room entertainment unit', 1000, 1350, 1700],
      ['foyer', 'Sample foyer unit', 'Entrance storage and display', 900, 1200, 1500],
      ['shoe', 'Sample shoe cabinet', 'Entrance shoe storage', 950, 1250, 1550],
      ['pooja', 'Sample pooja unit', 'Prayer room cabinetry', 1200, 1550, 1900],
      ['crockery', 'Sample crockery unit', 'Dining room storage', 1300, 1650, 2000],
      ['study', 'Sample study desk', 'Study room joinery', 1100, 1450, 1800],
      ['bookshelf', 'Sample bookshelf', 'Open shelf storage', 950, 1250, 1550],
      ['panel', 'Sample wall panel', 'Decorative wall finish', 800, 1100, 1400],
      ['vanity', 'Sample vanity unit', 'Bathroom storage unit', 1150, 1500, 1850]
    ].map(([id, name, description, silver, gold, platinum]) => ({
      id: `demo-${id}`, name, description, rates: { silver, gold, platinum }
    }));
    base.settings.salesExecutives = ['Sample Salesperson', 'Sample Designer'];
    base.settings.invoiceTeam = {
      revision: 'demo-invoice-team', ancestors: [],
      employees: [
        { id: 'demo-engineer', name: 'Sample Engineer', phone: '2025550101', roleId: 'demo-site' },
        { id: 'demo-designer', name: 'Sample Designer', phone: '2025550102', roleId: 'demo-3d' },
        { id: 'demo-manager', name: 'Sample Manager', phone: '2025550103', roleId: 'demo-manager-role' }
      ],
      roles: [
        { id: 'demo-site', name: 'Site Engineer' },
        { id: 'demo-3d', name: '3D Designer' },
        { id: 'demo-manager-role', name: 'Project Manager' }
      ]
    };
    base.settings.invoiceProcess = {
      revision: 'demo-invoice-process', ancestors: [], ...defaultInvoiceProcessContent()
    };
    base.settings.leadPipelineStages = [{ id: 'lead-stage-demo-visit', name: 'Sample site visit' }];
    base.settings.companyEmail = 'studio@example.com';
    base.settings.companyPhone = '2025550199';
    base.settings.companyAddress = 'Sample business address';
    base.settings.companyGstin = '29ABCDE1234F1Z5';
    base.settings.defaultTax = 18;
    base.settings.expenseSubheads = [
      { id: 'sample-project-expenses', name: 'Project expenses', active: true, updatedAt: '' },
      { id: 'sample-administration-expenses', name: 'Administration expenses', active: true, general: true, updatedAt: '' }
    ];
    base.settings.expenseCategories.push(...[
      ['sample-contractor', 'Sample contractor', 'expense'],
      ['sample-rent', 'Sample office rent', 'expense'],
      ['sample-payroll', 'Sample payroll', 'expense'],
      ['sample-consulting', 'Sample consultation fees', 'income'],
      ['sample-loan', 'Sample bank loan', 'liability'],
      ['sample-computers', 'Sample computers', 'asset', 3]
    ].map(([id, name, type, lifeYears]) => ({ id, name, type, active: true, updatedAt: new Date().toISOString(),
      ...(['sample-contractor', 'sample-rent', 'sample-payroll'].includes(id) ? {
        expenseSubheadId: id === 'sample-contractor' ? 'sample-project-expenses' : 'sample-administration-expenses'
      } : {}),
      ...(type === 'asset' ? { lifeYears } : {}) })));
    base.settings.quotationTemplate.customFields = [{ label: 'Design reference', value: 'SAMPLE-001' }];
    base.settings.invoiceTemplate.customFields = [{ label: 'Payment reference', value: 'SAMPLE-INV' }];
    base.settings.quotationTemplate.updatedAt = new Date().toISOString();
    base.settings.invoiceTemplate.updatedAt = new Date().toISOString();
    base.settings.watermarks = Object.fromEntries(WATERMARK_DOCUMENTS.map(([id]) => [
      id, { ...defaultWatermark(), mode: 'text', text: 'SAMPLE' }
    ]));
    const sample = makeSampleHistory(base);
    const customerNames = new Map(sample.customers.map((customer) => [customer.name, `Mr. ${customer.name}`]));
    sample.customers.forEach((customer) => { customer.name = customerNames.get(customer.name); });
    sample.leads.forEach((lead) => { lead.name = customerNames.get(lead.name); });
    sample.projects.forEach((project) => { project.clientName = customerNames.get(project.clientName); });
    sample.invoices.forEach((entry) => {
      entry.clientName = customerNames.get(entry.clientName);
      entry.snapshot.clientName = customerNames.get(entry.snapshot.clientName);
      entry.versions.forEach((version) => { version.snapshot.clientName = customerNames.get(version.snapshot.clientName); });
    });
    sample.quotes.forEach((quote) => {
      quote.clientName = customerNames.get(quote.clientName);
      quote.createdBy = 'Sample Salesperson';
      quote.createdByEmail = 'sales@example.com';
      quote.updatedBy = 'Sample Salesperson';
      quote.updatedByEmail = 'sales@example.com';
    });
    sample.quotes.filter((quote) => quote.number.startsWith('DEMO-PIPE-')).forEach((quote, index) => {
      const line = (catalogId, quantity, sft) => {
        const item = sample.settings.items.find((entry) => entry.id === `demo-${catalogId}`);
        return { id: makeId('sample-line'), type: 'item', catalogId: item.id, name: item.name,
          description: item.description, quantity, pricingBasis: 'sft', sft,
          rate: item.rates.silver, rates: { ...item.rates } };
      };
      quote.presentationPackageId = '';
      quote.discountPercent = 5;
      quote.taxRate = 18;
      quote.items = [
        { id: makeId('sample-heading'), type: 'header', headingLevel: 'floor', title: 'Sample ground floor' },
        { id: makeId('sample-heading'), type: 'header', headingLevel: 'room', title: 'Sample kitchen' },
        line('kitchen-base', 2, 20 + index),
        line('kitchen-wall', 1, 15),
        { id: makeId('sample-heading'), type: 'header', headingLevel: 'room', title: 'Sample bedroom' },
        line('wardrobe', 1, 40)
      ];
      if (quote.number === 'DEMO-PIPE-02') {
        quote.items.push({
          id: makeId('sample-line'), type: 'item', catalogId: '', name: 'Sample site installation',
          description: 'Fictional fixed-price installation', quantity: 1, pricingBasis: 'piece', sft: 1,
          rate: 5000, rates: { silver: 5000, gold: 6000, platinum: 7000 }
        });
      }
    });
    const approvedQuote = sample.quotes.find((quote) => quote.number === 'DEMO-03');
    const alternativeQuote = sample.quotes.find((quote) => quote.number === 'DEMO-PIPE-03');
    alternativeQuote.quoteGroupId = approvedQuote.id;
    const approvalSnapshot = {
      ...JSON.parse(JSON.stringify(approvedQuote)),
      packageDefinitions: JSON.parse(JSON.stringify(sample.settings.packages)),
      companyDetails: {
        companyName: sample.settings.companyName, companyEmail: sample.settings.companyEmail,
        companyPhone: sample.settings.companyPhone, companyAddress: sample.settings.companyAddress,
        currency: sample.settings.currency
      }
    };
    delete approvalSnapshot.approvals;
    approvedQuote.approvals = [{
      id: makeId('sample-approval'), ancestors: [], supersededQuoteIds: [alternativeQuote.id],
      approvedAt: approvedQuote.updatedAt, baseUpdatedAt: approvedQuote.updatedAt,
      actor: 'Sample Salesperson', actorEmail: 'sales@example.com', snapshot: approvalSnapshot
    }];
    const invoice = sample.invoices[0];
    const date = localDateString();
    const later = (days) => {
      const value = new Date();
      value.setDate(value.getDate() + days);
      return localDateString(value);
    };
    const packageId = invoice.snapshot.presentationPackageId;
    invoice.number = 'DEMO-INV-001';
    invoice.issueDate = date;
    invoice.snapshot.issueDate = date;
    invoice.snapshot.companyDetails.currency = 'INR';
    invoice.snapshot.items[0].rate = 50000;
    invoice.snapshot.items[0].rates[packageId] = 50000;
    invoice.payments = [{ id: 'demo-payment', amount: 30000, date, mode: 'Bank Transfer' }];
    invoice.versions = [{ ...invoice.versions[invoice.versions.length - 1], recordedAt: new Date().toISOString(), snapshot: JSON.parse(JSON.stringify(invoice.snapshot)) }];
    invoice.currentVersionId = invoice.versions[0].id;
    invoice.updatedAt = invoice.versions[0].recordedAt;
    sample.projects.forEach((project, index) => {
      const completed = projectWorkPercentAt(project, localDateString()) >= 100;
      project.salesperson = 'Sample Salesperson';
      project.address = sample.customers.find((customer) => customer.name === project.clientName).address;
      project.targetDate = later(completed ? 0 : index === 2 ? -3 : 14 + index);
      project.tasks[0].dueDate = later(index);
      if (completed) project.tasks[0].done = true;
      project.tasks[0].remarks = 'Fictional site visit and measurements.';
      project.tasks.push({ id: makeId('sample-task'), title: 'Sample design approval',
        dueDate: later(7 + index), done: completed, remarks: 'Review the sample design with the customer.' });
    });
    sample.leads.forEach((lead, index) => {
      lead.salesperson = 'Sample Salesperson';
      if (lead.status !== 'converted') lead.followUpDate = later(index + 1);
    });
    ['proposal', 'lost', 'lead-stage-demo-visit'].forEach((status, index) => {
      const suffix = 11 + index;
      sample.leads.push({
        id: makeId('sample-lead'), name: `Mr. Sample Customer ${suffix}`, phone: `20255510${suffix}`,
        email: `customer${suffix}@example.com`, project: `Sample future work ${suffix}`,
        source: 'Sample referral', googleLocation: 'https://www.google.com/maps/search/?api=1&query=Sample+location',
        salesperson: 'Sample Designer', status,
        followUpDate: status === 'lost' ? '' : later(5 + index), notes: 'Fictional sample lead.',
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
      });
    });
    sample.settings.currency = 'INR';
    addSampleBookkeeping(sample);
    sample.activityLog = [
      { id: 'demo-invoice-activity', action: 'created', entityType: 'invoice', entityId: invoice.id, label: invoice.number },
      { id: 'demo-quote-activity', action: 'created', entityType: 'quote', entityId: approvedQuote.id, label: approvedQuote.number },
      { id: 'demo-project-activity', action: 'created', entityType: 'project', entityId: sample.projects[0].id, label: sample.projects[0].name }
    ].map((entry) => ({ ...entry, actor: 'Sample Salesperson', actorEmail: 'sales@example.com', at: new Date().toISOString() }));
    return hydrateState(sample);
}

if (!window.quoteStudioWebEnabled) {
window.quoteStudioWebEnabled = true;
window.quoteStudioDemoEnabled = true;
window.QUOTE_STUDIO_WEB_CONFIG = { url: 'isolated-bookkeeping-demo' };

window.installQuoteStudioWeb = function installBookkeepingDemo() {
  const key = 'la-casa-isolated-bookkeeping-demo-v1';
  const saved = window.sessionStorage.getItem(key);
  if (saved) {
    state = hydrateState(JSON.parse(saved));
  } else {
    state = makeDemoData();
    window.sessionStorage.setItem(key, JSON.stringify(state));
  }
  driveHistoryReady = true;
  driveAccountEmail = 'demo@example.invalid';
  driveAccountName = 'Isolated demo';
  const footer = document.querySelector('.sidebar-footer');
  if (footer) footer.innerHTML = '<span class="eyebrow">ISOLATED DEMO</span><p>Fictional data stored only in this browser tab.</p>';
  roleForSettings = () => 'admin';
  scheduleDriveSave = () => {
    try {
      window.sessionStorage.setItem(key, JSON.stringify(state));
      setDriveStatus('Saved in this demo tab');
    } catch (error) {
      driveHistoryReady = false;
      showToast(`Demo changes could not be saved in this tab. ${error.message}`, true);
    }
  };
  getDriveAccessToken = async () => 'isolated-demo';
  findOrCreateDriveFolder = async () => ({ id: 'isolated-demo' });
  findDriveFile = async () => ({ id: 'isolated-demo' });
  loadDriveBackup = async () => hydrateState(JSON.parse(window.sessionStorage.getItem(key)));
  uploadDriveFile = async (_token, _folder, name, content) => {
    if (name !== 'quote-studio-backup.json') throw new Error('This demo does not support uploads.');
    window.sessionStorage.setItem(key, content);
    return { id: 'isolated-demo' };
  };
  const banner = document.createElement('div');
  banner.className = 'demo-banner';
  banner.textContent = 'ISOLATED DEMO: Fictional data only. Changes stay in this browser tab and are never sent to your workspace.';
  document.body.prepend(banner);
  document.addEventListener('click', (event) => {
    const action = event.target.closest('[data-demo-action]')?.dataset.demoAction;
    if (!['reset', 'samples'].includes(action)) return;
    const message = action === 'reset'
      ? 'Reset this isolated demo to an empty workspace? All demo records, settings, library items and drafts in this tab will be removed. Your real workspace is not affected.'
      : 'Replace everything in this isolated demo tab with fictional sample data? Your real workspace is not affected.';
    if (!window.confirm(message)) return;

    const replacement = action === 'reset' ? makeDefaultState() : makeDemoData();
    replacement.currentView = 'dashboard';
    try {
      for (const storageKey of [STORAGE_KEY, QUOTE_DRAFTS_KEY, INVOICE_DRAFTS_KEY]) {
        window.sessionStorage.removeItem(storageKey);
        if (window.sessionStorage.getItem(storageKey) !== null) throw new Error('Demo drafts could not be cleared.');
      }
      const contents = JSON.stringify(replacement);
      window.sessionStorage.setItem(key, contents);
      if (window.sessionStorage.getItem(key) !== contents) throw new Error('The demo workspace could not be verified.');
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Browser storage is unavailable.';
      showToast(`The demo reset was not confirmed. Some local drafts may have been cleared. ${detail}`, true);
      return;
    }

    state = replacement;
    storedQuoteEdits = {};
    invoiceEditRecovery = {};
    quoteEdit = null;
    editingInvoiceId = '';
    invoiceDraftSnapshot = null;
    invoiceDraftItems = [];
    invoiceEditBaseline = null;
    currentView = 'dashboard';
    showView('dashboard', { syncDrive: false });
    if (!saveState({ syncDrive: false })) return;
    setDriveStatus('Saved in this demo tab');
    showToast(action === 'reset' ? 'Demo reset to an empty workspace.' : 'Fictional demo data loaded.');
  });
  currentView = 'reports';
  businessReportTab = 'collection';
  businessReportPeriod = { preset: 'all', start: '', end: '' };
};
}

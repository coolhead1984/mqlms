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

test('individual project graphs show saved task counts and completion independently', () => {
  const context = appContext();
  const html = vm.runInContext(`renderProjectTaskProgress([
    { name: 'Oak & <Pine>', status: 'planning', tasks: [{ done: true }, { done: false }, { done: false }] },
    { name: 'Complete', status: 'completed', tasks: [{ done: true }] },
    { name: 'Empty', status: 'planning', tasks: [] }
  ])`, context);

  assert.match(html, /Oak &amp; &lt;Pine&gt;: 3 tasks, 1 completed, 2 remaining, 33% complete/);
  assert.match(html, /style="width:33\.33333333333333%"/);
  assert.match(html, /Complete: 1 tasks, 1 completed, 0 remaining, 100% complete/);
  assert.match(html, /style="width:100%"/);
  assert.match(html, /Empty: 0 tasks, 0 completed, 0 remaining/);
  assert.match(html, /project-task-progress-bar is-empty/);
  assert.match(html, /No tasks yet/);
});

test('a project with remaining tasks is not reported as 100% complete', () => {
  const context = appContext();
  const html = vm.runInContext(`renderProjectTaskProgress([{
    name: 'Almost complete', status: 'planning',
    tasks: [...Array.from({ length: 199 }, () => ({ done: true })), { done: false }]
  }])`, context);
  assert.match(html, /199 completed, 1 remaining, 99% complete/);
  assert.match(html, /style="width:99\.5%"/);
});

test('the project graphs update with search and milestone filters', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state.projects = [
      { name: 'Oak', status: 'planning', budget: 0, payments: [], tasks: [{ done: true }], updatedAt: '2026-01-02' },
      { name: 'Pine', status: 'on_hold', budget: 0, payments: [], tasks: [{ done: false }], updatedAt: '2026-01-01' }
    ];
    const list = { replaceWith() {} };
    const progress = { innerHTML: '' };
    const count = { textContent: '' };
    document.getElementById = (id) => ({ projectListTable: list, projectTaskProgress: progress, projectResultCount: count })[id];
    document.createElement = () => ({ set innerHTML(value) {}, querySelector: () => ({}) });
    applyRoleUi = () => {};
    projectSearch = 'oak';
    refreshProjectList();
    const search = progress.innerHTML;
    projectSearch = '';
    projectStatusFilter = 'on_hold';
    refreshProjectList();
    return JSON.stringify({ search, stage: progress.innerHTML, count: count.textContent });
  })()`, context));

  assert.match(result.search, /Oak: 1 tasks, 1 completed/);
  assert.doesNotMatch(result.search, /Pine:/);
  assert.match(result.stage, /Pine: 1 tasks, 0 completed, 1 remaining/);
  assert.doesNotMatch(result.stage, /Oak:/);
  assert.equal(result.count, '1 project');
});

test('replacement samples and the isolated demo cover every milestone with invoice-linked and independent projects', () => {
  const context = appContext();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'demo.js'), 'utf8'), context);
  for (const source of ['makeSampleHistory(makeDefaultState())', 'makeDemoData()']) {
    const result = JSON.parse(vm.runInContext(`(() => {
      state = ${source};
      hasPermission = () => true;
      const labels = projectMilestoneLabels();
      return JSON.stringify({
        milestones: [...new Set(state.projects.map((project) => projectProgressState(project, labels).label))].sort(),
        statuses: [...new Set(state.projects.map((project) => project.status))].sort(),
        linked: state.projects.filter((project) => project.sourceInvoiceId
          && state.invoices.some((invoice) => invoice.id === project.sourceInvoiceId && !project.payments.length)).length,
        independent: state.projects.filter((project) => !project.sourceInvoiceId && project.budget > 0).length,
        dated: state.projects.every((project) => project.progress.history.every((entry) => entry.date <= localDateString())),
        html: renderProjects()
      });
    })()`, context));
    assert.deepEqual(result.milestones, ['P0 - Bidding', 'P1 - 3D design', 'P2 - Material procurement',
      'P3 - Final hardware installation', 'P4 - Work completion']);
    assert.deepEqual(result.statuses, ['active', 'completed', 'planning']);
    assert.equal(result.linked, 7);
    assert.equal(result.independent, 3);
    assert.equal(result.dated, true);
    assert.match(result.html, /project-portfolio-table/);
    assert.match(result.html, /<th>Invoice value<\/th><th>Estimated project cost \(INR\)<\/th><th>Received<\/th><th>Value of work done<\/th><th>Advance held<\/th><th>Payment pending<\/th>/);
    assert.doesNotMatch(result.html, /Funding shortfall|NaN|Infinity|undefined/);
  }
});

test('an advance is a liability until work is recorded, and every project is totalled in one table per currency', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeDefaultState();
    hasPermission = () => true;
    const project = (id, percent, internalCostEstimate = null) => ({ id, name: 'Project ' + id, clientName: 'Client', phone: '1234567890', status: 'active',
      targetDate: '2020-01-01', tasks: [], budget: 100000, internalCostEstimate, payments: [{ amount: 20000 }], updatedAt: '2026-01-01',
      progress: { deletedIds: [], history: percent === null ? [] : [{ id: 'update-' + id, date: '2026-01-05', at: '',
        milestoneId: 'P1', milestoneLabel: 'P1 - 3D design', workPercent: percent, note: '' }] } });
    state.projects = [project('advance', null, 55000), project('tenth', 10, 65000), project('half', 50)];
    const snapshot = JSON.stringify(state);
    const html = renderProjectOverview(state.projects) + renderProjectList(state.projects);
    if (snapshot !== JSON.stringify(state)) throw new Error('Rendering changed project data');
    const positions = state.projects.map((entry) => projectPosition(entry, projectFinancials(entry)));
    state.projects[1].sourceInvoiceId = 'usd-invoice';
    state.invoices = [{ id: 'usd-invoice', number: 'INV-USD', snapshot: { items: [], presentationPackageId: 'silver', companyDetails: { currency: 'USD' } }, payments: [] }];
    return JSON.stringify({ html, positions, totals: [300000, 120000, 60000, 60000, 30000, 240000].map((value) => money(value)),
      currencies: renderProjectList(state.projects) });
  })()`, context));
  assert.deepEqual(result.positions, [
    { workPercent: 0, workValue: 0, advance: 20000, pending: 80000 },
    { workPercent: 10, workValue: 10000, advance: 10000, pending: 80000 },
    { workPercent: 50, workValue: 50000, advance: 0, pending: 80000 }
  ]);
  const totals = result.html.match(/<tfoot>[\s\S]*<\/tfoot>/)[0];
  assert.match(totals, /Total INR \/ 3 projects/);
  for (const amount of result.totals) assert.ok(totals.includes(`>${amount}<`), `${amount} is missing from the totals row`);
  assert.match(result.html, /<td class="project-invoice-amount">—<\/td>/);
  assert.match(result.html, /Overdue/);
  assert.match(result.html, /50% of work completed/);
  assert.doesNotMatch(result.html, /NaN|Infinity/);
  assert.match(result.currencies, /Total USD \/ 1 project<\/td><td class="project-invoice-amount">\$0\.00<\/td><td class="project-invoice-amount">\$65,000\.00<\/td>/);
  assert.match(result.currencies, /Total INR \/ 2 projects<\/td><td class="project-invoice-amount">₹2,00,000\.00<\/td><td class="project-invoice-amount">₹55,000\.00<\/td>/);
});

test('project payment percentage follows linked invoice payments and remains visible above 100%', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeSampleHistory(makeDefaultState());
    hasPermission = () => true;
    const project = state.projects.find((entry) => entry.sourceInvoiceId);
    const invoice = state.invoices.find((entry) => entry.id === project.sourceInvoiceId);
    const total = invoicePaymentTotals(invoice).invoiceTotal;
    invoice.payments = [];
    const unpaid = renderProjectList([project]);
    invoice.payments = [{ amount: total / 3 }];
    const rounded = renderProjectList([project]);
    invoice.payments = [{ amount: total / 4 }];
    const initial = renderProjectList([project]);
    const summary = renderProjectProgressSummary(project, projectFinancials(project));
    invoice.payments.push({ amount: total });
    const overpaid = renderProjectList([project]);
    hasPermission = (permission) => permission !== 'view.invoices';
    const restricted = renderProjectList([project]);
    return JSON.stringify({ unpaid, rounded, initial, summary, overpaid, restricted });
  })()`, context));

  assert.match(result.initial, /<th>Work done<\/th><th>Payment received %<\/th><th>Invoice value<\/th>/);
  assert.match(result.unpaid, /aria-label="0% of invoice value received"/);
  assert.match(result.rounded, /aria-label="33\.33% of invoice value received"/);
  assert.match(result.initial, /aria-label="25% of invoice value received"/);
  assert.match(result.initial, /<td colspan="4">Total INR \/ 1 project/);
  assert.match(result.summary, /<span>Payment received<\/span><strong>25%<\/strong>/);
  assert.match(result.overpaid, /aria-label="125% of invoice value received"[\s\S]*?style="width:100%"/);
  assert.match(result.restricted, /aria-label="Payment percentage unavailable"/);
  assert.doesNotMatch(result.restricted, /125% of invoice value received/);
});

test('independent projects use project value and show unavailable for zero values', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeSampleHistory(makeDefaultState());
    hasPermission = () => true;
    const project = state.projects.find((entry) => !entry.sourceInvoiceId);
    project.budget = 20000;
    project.payments = [{ amount: 5068 }];
    const independent = renderProjectList([project]);
    const summary = renderProjectProgressSummary(project, projectFinancials(project));
    project.budget = 0;
    const zero = renderProjectList([project]);
    const zeroSummary = renderProjectProgressSummary(project, projectFinancials(project));
    return JSON.stringify({ independent, summary, zero, zeroSummary });
  })()`, context));

  assert.match(result.independent, /aria-label="25\.34% of project value received"/);
  assert.match(result.summary, /<span>Payment received<\/span><strong>25\.34%<\/strong>/);
  assert.match(result.zero, /aria-label="Payment percentage unavailable"/);
  assert.match(result.zeroSummary, /<span>Payment received<\/span><strong>—<\/strong>/);
  assert.doesNotMatch(result.zero, /NaN|Infinity/);
});

test('project overview and the project table refresh together when a milestone is selected or cleared', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state=makeSampleHistory(makeDefaultState());
    hasPermission=()=>true;
    driveHistoryReady=true;
    const overview={innerHTML:''}, progress={innerHTML:''}, count={textContent:''}, filter={value:''};
    document.getElementById=(id)=>({projectListTable:{replaceWith(){}},projectOverview:overview,
      projectTaskProgress:progress,projectResultCount:count,projectStageFilter:filter})[id];
    document.createElement=()=>({set innerHTML(value){},querySelector:()=>({})});
    applyRoleUi=()=>{};
    handleAction({dataset:{action:'project-phase-filter',phase:'P1'}});
    const selected={overview:overview.innerHTML,count:count.textContent,filter:filter.value};
    handleAction({dataset:{action:'project-phase-filter',phase:'P1'}});
    const cleared={count:count.textContent,filter:filter.value};
    handleAction({dataset:{action:'project-phase-filter',phase:'missing'}});
    return JSON.stringify({selected,cleared,rejected:filter.value});
  })()`, context));
  assert.equal(result.selected.count, '2 projects');
  assert.equal(result.selected.filter, 'P1');
  assert.match(result.selected.overview, /2 shown \/ 10 total/);
  assert.match(result.selected.overview, /Project deadlines/);
  assert.equal((result.selected.overview.match(/class="project-gantt-row"/g) || []).length, 2);
  assert.equal(result.cleared.count, '10 projects');
  assert.equal(result.cleared.filter, '');
  assert.equal(result.rejected, '');
});

test('portfolio deadline chart plots saved dates and clearly identifies incomplete or invalid dates', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeDefaultState();
    localDateString = (date = new Date('2026-01-15T12:00:00')) => {
      const year = date.getFullYear(), month = String(date.getMonth() + 1).padStart(2, '0'), day = String(date.getDate()).padStart(2, '0');
      return year + '-' + month + '-' + day;
    };
    const project = (id, name, startDate, targetDate, percent = 0) => ({
      id, name, clientName:'', status:'active', startDate, targetDate, budget:0, payments:[], tasks:[], updatedAt:'2026-01-01',
      progress: {deletedIds:[], history:percent ? [{id:'h-'+id,date:'2026-01-01',at:'',milestoneId:'P1',milestoneLabel:'P1',
        workPercent:percent,note:''}] : []}
    });
    state.projects = [
      project('range','Range & <Home>','2026-01-01','2026-01-31',50),
      project('target','Target only','','2026-01-05'),
      project('start','Start only','2026-01-10',''),
      project('missing','Missing','',''),
      project('invalid','Invalid','2026-01-20','2026-01-10'),
      project('same','Same day','2026-01-15','2026-01-15'),
      project('complete','Finished','2026-01-02','2026-01-03',100)
    ];
    const before = JSON.stringify(state.projects);
    const html = renderProjectOverview(state.projects);
    return JSON.stringify({html,unchanged:before === JSON.stringify(state.projects)});
  })()`, context));
  assert.equal(result.unchanged, true);
  assert.match(result.html, /Project deadlines/);
  assert.match(result.html, /Range &amp; &lt;Home&gt;: start 01\/01\/2026, target 31\/01\/2026, 50% work done/);
  assert.match(result.html, /Start: 01\/01\/2026 · 50% work done/);
  assert.match(result.html, /class="project-gantt-bar is-active" style="left:3\.125%;width:93\.75%"><i style="width:50%"/);
  assert.match(result.html, /Target only: start not set, target 05\/01\/2026, 0% work done, overdue/);
  assert.match(result.html, /Start only: start 10\/01\/2026, target not set/);
  assert.match(result.html, /Start and target dates not set/);
  assert.match(result.html, /Check start and target dates/);
  assert.match(result.html, /Same day: start 15\/01\/2026, target 15\/01\/2026/);
  assert.match(result.html, /class="project-gantt-marker is-active"/);
  assert.match(result.html, /Finished: start 02\/01\/2026, target 03\/01\/2026, 100% work done"/);
  assert.match(result.html, /class="project-gantt-bar is-complete"/);
  assert.doesNotMatch(result.html, /NaN|Infinity/);
});

test('project editor exposes the existing target date and empty chart explains missing dates', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeSampleHistory(makeDefaultState());
    hasPermission = () => true;
    const project = state.projects[0];
    project.targetDate = '2026-12-31';
    editingProjectId = project.id;
    projectDraftTasks = [];
    projectDraftPayments = [];
    const editor = renderProjects();
    const missing = renderProjectGantt([{project:{name:'Legacy',startDate:'',targetDate:'',status:'active'},
      progress:{workPercent:0},completed:false,overdue:false}]);
    return JSON.stringify({editor,missing,empty:renderProjectGantt([])});
  })()`, context));
  assert.match(result.editor, /Target date \(DD\/MM\/YYYY\)/);
  assert.match(result.editor, /name="targetDate" value="31\/12\/2026"/);
  assert.match(result.missing, /Start and target dates not set/);
  assert.match(result.missing, /Add valid project dates/);
  assert.match(result.empty, /No projects match the current filters/);
});

test('unavailable invoice financials are left out of the totals while recorded work stays visible', () => {
  const context = appContext();
  const html = vm.runInContext(`(() => {
    state=makeSampleHistory(makeDefaultState());
    const project=state.projects.find((entry)=>projectProgressState(entry).index===2);
    project.sourceInvoiceId='unavailable';
    hasPermission=()=>true;
    return renderProjectOverview([project])+renderProjectList([project]);
  })()`, context);
  assert.match(html, /1 project has no money figures/);
  assert.match(html, /40% of work completed/);
  assert.match(html, /linked invoice is unavailable/);
  assert.doesNotMatch(html, /Payment PDF|<tfoot><tr>|NaN|Infinity/);
});

test('milestone filters keep projects on hold in their own lane', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state=makeSampleHistory(makeDefaultState());
    hasPermission=()=>true;
    const [active,held]=state.projects.filter((project)=>projectProgressState(project).index===1);
    active.id='active';
    held.id='held';
    held.status='on_hold';
    state.projects=[active,held];
    const html=renderProjectOverview(state.projects);
    const filtered=Object.fromEntries(['P1','on_hold','P2'].map((phase)=>{
      projectStatusFilter=phase;
      return [phase,filterProjects().map((project)=>project.id)];
    }));
    return JSON.stringify({html,filtered});
  })()`, context));
  assert.deepEqual(result.filtered, { P1: ['active'], on_hold: ['held'], P2: [] });
  assert.match(result.html, /data-phase="P1"[^>]*><span>P1<\/span><strong>1<\/strong>/);
  assert.match(result.html, /data-phase="on_hold"[^>]*><span>On hold<\/span><strong>1<\/strong>/);
});

test('earlier weighted milestone records become one carried-over progress update', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const base = makeDefaultState();
    const earlier = [['P1','3D design',10],['P2','Material procurement',20],['P3','Final hardware installation',30],['P4','Work completion',40]];
    base.settings.projectMilestones = earlier.map(([id,name,workWeight]) => ({ id, name, criterion: 'Confirmed', paymentPercent: 25, workWeight }));
    const delivery = (phase, completion) => ({ phase, costs: [{ id: 'cost', date: '2026-01-01', description: 'Material', amount: 100 }],
      deletedCostIds: [], remainingCost: 50,
      milestones: earlier.map(([id,name,workWeight], index) => ({ id, name, workWeight, completion: completion[index], criterionMet: false })) });
    base.projects = [
      { id: 'weighted', status: 'materials', updatedAt: '2026-02-03T10:00:00.000Z', estimatedCost: 500, delivery: delivery('P2', [100, 50, 0, 0]) },
      { id: 'finished', status: 'completed', updatedAt: '2026-02-04T10:00:00.000Z', delivery: delivery('completed', [100, 100, 100, 100]) },
      { id: 'old-finished', status: 'completed', updatedAt: '2026-02-05T10:00:00.000Z' },
      { id: 'bidding', status: 'planning', updatedAt: '2026-02-06T10:00:00.000Z', delivery: delivery('P0', [0, 0, 0, 0]) },
      { id: 'held', status: 'on_hold', updatedAt: '2026-02-07T10:00:00.000Z' }
    ];
    const hydrated = hydrateState(base);
    const again = hydrateState(JSON.parse(JSON.stringify(hydrated)));
    const find = (id) => hydrated.projects.find((project) => project.id === id);
    return JSON.stringify({
      milestones: hydrated.settings.projectMilestones,
      weighted: find('weighted'),
      summary: ['weighted', 'finished', 'old-finished', 'bidding', 'held'].map((id) => [id, find(id).status,
        find(id).progress.history.map((entry) => [entry.milestoneId, entry.workPercent])]),
      stable: JSON.stringify(again.projects) === JSON.stringify(hydrated.projects)
    });
  })()`, context));
  assert.deepEqual(result.milestones, [
    { id: 'P0', name: 'Bidding', workPercent: 0 }, { id: 'P1', name: '3D design', workPercent: 10 },
    { id: 'P2', name: 'Material procurement', workPercent: 30 }, { id: 'P3', name: 'Final hardware installation', workPercent: 60 },
    { id: 'P4', name: 'Work completion', workPercent: 100 }
  ]);
  assert.deepEqual(result.summary, [
    ['weighted', 'active', [['P2', 20]]], ['finished', 'completed', [['P4', 100]]], ['old-finished', 'completed', [['P4', 100]]],
    ['bidding', 'planning', []], ['held', 'on_hold', []]
  ]);
  assert.equal(result.weighted.progress.history[0].date, '2026-02-03');
  assert.equal(result.weighted.progress.history[0].milestoneLabel, 'P2 - Material procurement');
  assert.equal('delivery' in result.weighted || 'estimatedCost' in result.weighted, false);
  assert.equal(result.stable, true);
});

test('a progress update needs a known milestone, a valid percentage and a date that is not earlier than the latest update', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeDefaultState();
    projectDraftProgress = [];
    const today = localDateString();
    const read = (values) => {
      const fields = { progressMilestone: 'P1', progressPercent: '10', progressDate: dateInputValue(today), progressNote: ' Design frozen ', ...values };
      try {
        return readProjectProgressUpdate({ elements: { namedItem: (name) => ({ value: fields[name] }) } });
      } catch (error) {
        return error.message;
      }
    };
    const valid = read({});
    const errors = [read({ progressPercent: '101' }), read({ progressPercent: '' }), read({ progressMilestone: 'missing' }),
      read({ progressDate: '01/01/2999' })];
    projectDraftProgress = [valid.entry];
    const unchanged = read({});
    const skippedOnSave = readProjectProgressUpdate({ elements: { namedItem: (name) => ({ value: { progressMilestone: 'P1', progressPercent: '10', progressDate: '' }[name] }) } }, true);
    const moved = read({ progressMilestone: 'P2', progressPercent: '40' });
    const earlier = read({ progressDate: '01/01/2020' });
    return JSON.stringify({ valid, errors, unchanged: unchanged.changed, skippedOnSave, moved: [moved.changed, moved.entry.milestoneLabel], earlier, today });
  })()`, context));
  assert.equal(result.valid.changed, true);
  assert.deepEqual([result.valid.entry.milestoneId, result.valid.entry.milestoneLabel, result.valid.entry.workPercent, result.valid.entry.date, result.valid.entry.note],
    ['P1', 'P1 - 3D design', 10, result.today, 'Design frozen']);
  assert.match(result.errors[0], /percentage from 0 to 100/);
  assert.match(result.errors[1], /percentage from 0 to 100/);
  assert.match(result.errors[2], /Choose the milestone/);
  assert.match(result.errors[3], /cannot be in the future/);
  assert.equal(result.unchanged, false);
  assert.equal(result.skippedOnSave, null);
  assert.deepEqual(result.moved, [true, 'P2 - Material procurement']);
  assert.match(result.earlier, /latest update is dated/);
});

test('a milestone change by anyone but the Super admin waits for approval with its checklist and reason', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeDefaultState();
    state.settings.superAdminUsers = ['boss'];
    driveAccountName = 'designer';
    projectDraftProgress = [];
    const today = localDateString();
    const form = (values, ticked = []) => ({ elements: { namedItem: (name) => ({ value: { progressMilestone: 'P2', progressPercent: '40',
      progressDate: dateInputValue(today), progressNote: '', ...values }[name] }) },
      querySelectorAll: () => ticked.map((value) => ({ checked: true, value: String(value) })) });
    let missingReason;
    try { readProjectProgressUpdate(form({})); } catch (error) { missingReason = error.message; }
    const request = readProjectProgressUpdate(form({ progressReason: 'Client approved the 3D design' }, [0]));
    const sameMilestone = readProjectProgressUpdate(form({ progressMilestone: 'P0', progressPercent: '5' }));
    state.projects = [{ id: 'project', name: 'Villa', clientName: 'Client', status: 'planning', updatedAt: '2026-01-01T00:00:00.000Z',
      progress: normalizeProjectProgress({ history: [], deletedIds: [], requests: [milestoneRequestFor(request.entry)] }) }];
    const pendingBadge = renderMilestoneApprovalQueue();
    const blockedDecision = (() => { const before = JSON.stringify(state.projects[0].progress); decideMilestoneRequest('project', request.entry.id, true); return JSON.stringify(state.projects[0].progress) === before; })();
    driveAccountName = 'Boss';
    const approverQueue = renderMilestoneApprovalQueue();
    decideMilestoneRequest('project', request.entry.id, true);
    const project = state.projects[0];
    const stale = { ...project, progress: normalizeProjectProgress({ history: [], deletedIds: [], requests: [milestoneRequestFor(request.entry)] }) };
    const merged = mergeProjectProgress(stale.progress, project.progress, stale.progress);
    return JSON.stringify({ missingReason, needsApproval: request.needsApproval, sameMilestone: sameMilestone.needsApproval,
      approval: request.entry.approval, pendingBadge, blockedDecision, approverQueue,
      milestone: projectProgressState(project).milestoneId, status: project.progress.requests[0].status, decidedBy: project.progress.requests[0].decidedBy,
      approvedBy: project.progress.history[0].approval.approvedBy, mergedStatus: merged.requests[0].status, mergedHistory: merged.history.length });
  })()`, context));
  assert.match(result.missingReason, /reason for this milestone change/);
  assert.equal(result.needsApproval, true);
  assert.equal(result.sameMilestone, false);
  assert.equal(result.approval.reason, 'Client approved the 3D design');
  assert.deepEqual(result.approval.checklist.map((item) => item.done), [true, false]);
  assert.match(result.approval.checklist[0].item, /3D sign-off/);
  assert.match(result.pendingBadge, /waiting for a Super admin/);
  assert.doesNotMatch(result.pendingBadge, /approve-milestone-request/);
  assert.equal(result.blockedDecision, true);
  assert.match(result.approverQueue, /approve-milestone-request/);
  assert.equal(result.milestone, 'P2');
  assert.equal(result.status, 'approved');
  assert.equal(result.decidedBy, 'Boss');
  assert.equal(result.approvedBy, 'Boss');
  assert.equal(result.mergedStatus, 'approved');
  assert.equal(result.mergedHistory, 1);
});

test('only an active Super admin changes approvers or reverts a milestone by removing updates', () => {
  const context = appContext();
  context.HTMLFormElement = class {
    constructor() {
      this.elements = { namedItem: (name) => ({ progressMilestone: { value: 'P1' }, progressPercent: { value: '10' } })[name] || null };
    }
    reportValidity() { return true; }
    querySelectorAll() { return []; }
  };
  context.FormData = class {
    get(name) { return { name: 'Villa', clientName: 'Client', phone: '1234567890', estimatedCost: '100' }[name] || ''; }
    has() { return false; }
  };
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeDefaultState();
    saveState = () => true;
    let lastMessage = '';
    showToast = (message) => { lastMessage = message; };
    state.settings.superAdminUsers = ['boss'];
    driveAccountName = 'deputy';
    const entry = (id, milestoneId, workPercent, at) => ({ id, date: '2026-01-01', at, milestoneId, milestoneLabel: milestoneId, workPercent, note: '' });
    state.projects = [{ id: 'villa', name: 'Villa', clientName: 'Client', phone: '1234567890', status: 'active', updatedAt: '2026-01-01T00:00:00.000Z',
      internalCostEstimate: 100, progress: normalizeProjectProgress({ history: [entry('h1', 'P1', 10, 'a'), entry('h2', 'P2', 40, 'b')], deletedIds: [] }) }];
    const deputyApproves = isMilestoneApprover();
    const noChange = setSuperAdminUser('boss', true);
    const blockedFlag = setSuperAdminUser('deputy', true);
    const listAfterBlock = state.settings.superAdminUsers.join();
    const form = new HTMLFormElement();
    document.getElementById = (id) => id === 'projectForm' ? form : null;
    validateDateFields = () => true;
    editingProjectId = 'villa';
    projectDraftProgress = [state.projects[0].progress.history[0]];
    projectDraftRequests = [];
    projectDraftPayments = [];
    saveProjectFromForm();
    const removal = lastMessage;
    const keptMilestone = projectProgressState(state.projects[0]).milestoneId;
    window.quoteStudioActiveAdmins = () => ['deputy'];
    const fallbackApproves = isMilestoneApprover();
    const fallbackFlag = setSuperAdminUser('deputy', true);
    return JSON.stringify({ deputyApproves, noChange, blockedFlag, listAfterBlock, removal, keptMilestone, fallbackApproves, fallbackFlag,
      listAfterFallback: state.settings.superAdminUsers.join() });
  })()`, context));
  assert.equal(result.deputyApproves, false);
  assert.equal(result.noChange, true);
  assert.equal(result.blockedFlag, false);
  assert.equal(result.listAfterBlock, 'boss');
  assert.match(result.removal, /Removing that update would change the project milestone/);
  assert.equal(result.keptMilestone, 'P2');
  assert.equal(result.fallbackApproves, true);
  assert.equal(result.fallbackFlag, true);
  assert.equal(result.listAfterFallback, 'boss,deputy');
});

test('merging two copies of a project keeps updates from both and removals from either', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    const update = (id, date, workPercent) => ({ id, date, at: '', milestoneId: 'P1', milestoneLabel: 'P1 - 3D design', workPercent, note: '' });
    const first = makeDefaultState();
    const second = makeDefaultState();
    const project = (history, deletedIds, updatedAt) => ({ id: 'project', name: 'Work', clientName: 'Client', updatedAt,
      progress: { history, deletedIds } });
    first.projects = [project([update('a', '2026-01-01', 10), update('b', '2026-01-02', 20)], [], '2026-01-02T00:00:00.000Z')];
    second.projects = [project([update('a', '2026-01-01', 10), update('c', '2026-01-03', 30)], ['b'], '2026-01-03T00:00:00.000Z')];
    const merged = mergeDriveData(hydrateState(first), hydrateState(second)).projects[0];
    const reverse = mergeDriveData(hydrateState(second), hydrateState(first)).projects[0];
    return JSON.stringify({ ids: merged.progress.history.map((entry) => entry.id), deleted: merged.progress.deletedIds,
      same: JSON.stringify(merged.progress) === JSON.stringify(reverse.progress), status: merged.status });
  })()`, context));
  assert.deepEqual(result.ids, ['a', 'c']);
  assert.deepEqual(result.deleted, ['b']);
  assert.equal(result.same, true);
  assert.equal(result.status, 'active');
});

test('site work message lines are configured in Settings and merge by revision', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state = makeDefaultState();
    const defaults = normalizeSiteWorkPhrases(undefined);
    const newer = { revision: 'b', ancestors: ['a'], progress: ['POP done', 'POP done', ' Electrician work is blocked '], update: [], reminder: ['Pay now'] };
    const older = { ...newer, revision: 'a', ancestors: [], progress: ['Old line'] };
    const local = hydrateState({ ...makeDefaultState(), settings: { ...makeDefaultState().settings, siteWorkPhrases: older } });
    const remote = hydrateState({ ...makeDefaultState(), settings: { ...makeDefaultState().settings, siteWorkPhrases: newer } });
    const merged = mergeDriveData(local, remote).settings.siteWorkPhrases;
    let invalid = '';
    try { normalizeSiteWorkPhrases({ ...newer, progress: [''] }); } catch (error) { invalid = error.message; }
    settingsPage = 'project-milestones';
    state.settings.siteWorkPhrases = normalizeSiteWorkPhrases(newer);
    return JSON.stringify({ defaults: defaults.progress, merged: merged.progress, invalid, html: renderSettings(),
      exposed: window.quoteStudioSiteWorkPhrases().reminder });
  })()`, context));
  assert.ok(result.defaults.includes('POP done') && result.defaults.includes('Electrician work is blocked'));
  assert.deepEqual(result.merged, ['POP done', 'Electrician work is blocked']);
  assert.match(result.invalid, /invalid/);
  assert.match(result.html, /id="siteWorkPhraseSettingsForm"[\s\S]*name="progress"[^>]*>POP done\nElectrician work is blocked<\/textarea>/);
  assert.deepEqual(result.exposed, ['Pay now']);
});

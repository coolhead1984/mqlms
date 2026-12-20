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

test('the project graphs update with search and stage filters', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state.projects = [
      { name: 'Oak', status: 'planning', tasks: [{ done: true }], updatedAt: '2026-01-02' },
      { name: 'Pine', status: 'completed', tasks: [{ done: false }], updatedAt: '2026-01-01' }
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
    projectStatusFilter = 'completed';
    refreshProjectList();
    return JSON.stringify({ search, stage: progress.innerHTML, count: count.textContent });
  })()`, context));

  assert.match(result.search, /Oak: 1 tasks, 1 completed/);
  assert.doesNotMatch(result.search, /Pine:/);
  assert.match(result.stage, /Pine: 1 tasks, 0 completed, 1 remaining/);
  assert.doesNotMatch(result.stage, /Oak:/);
  assert.equal(result.count, '1 project');
});

test('replacement samples and isolated demo contain configured projects covering only the new delivery phases', () => {
  const context = appContext();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'demo.js'), 'utf8'), context);
  for (const source of ['makeSampleHistory(makeDefaultState())', 'makeDemoData()']) {
    const result = JSON.parse(vm.runInContext(`(() => {
      state = ${source};
      hasPermission = () => true;
      return JSON.stringify({
        phases: [...new Set(state.projects.map((project) => project.delivery.phase))].sort(),
        configured: state.projects.every((project) => project.estimatedCost > 0 && project.delivery.milestones.length === 4),
        safe: state.projects.every((project) => !projectDeliveryGate(project.delivery)),
        costs: state.projects.some((project) => project.delivery.costs.length),
        html: renderProjects()
      });
    })()`, context));
    assert.deepEqual(result.phases, ['P0', 'P1', 'P2', 'P3', 'P4', 'completed']);
    assert.equal(result.configured, true);
    assert.equal(result.safe, true);
    assert.equal(result.costs, true);
    assert.doesNotMatch(result.html, /<option value="(?:planning|design|materials|production|installation)"/);
    assert.match(result.html, /project-command-card/);
    assert.match(result.html, /Manager&#39;s attention queue|Manager's attention queue/);
  }
});

test('project overview separates currencies and sums funding shortfalls without offsetting other surpluses', () => {
  const context = appContext();
  const html = vm.runInContext(`(() => {
    state = makeDefaultState();
    hasPermission = () => true;
    const project = (id,budget,received,cost,remaining) => {
      const delivery = newProjectDelivery(state.settings, 800);
      delivery.phase='P1';
      delivery.milestones[0].completion=80;
      delivery.costs=[{id:'cost-'+id,date:localDateString(),description:'Materials',amount:cost}];
      delivery.remainingCost=remaining;
      return {id,name:'Project '+id,clientName:'Client',phone:'1234567890',status:'design',
        targetDate:'2020-01-01',tasks:[],budget,estimatedCost:800,delivery,payments:[{amount:received}]};
    };
    state.projects=[project('gap',1000,500,200,700),project('surplus',1000,1000,200,700)];
    const snapshot=JSON.stringify(state);
    const html=renderProjectOverview(state.projects);
    if(snapshot!==JSON.stringify(state)) throw new Error('Rendering changed project data');
    return html;
  })()`, context);
  assert.match(html, /Total project funding shortfalls<\/span><strong>₹400\.00/);
  assert.match(html, /Target date overdue/);
  assert.match(html, /Receipts ₹1,500\.00; actual costs ₹400\.00; remaining forecast ₹1,400\.00/);
  assert.doesNotMatch(html, /NaN|Infinity/);
  vm.runInContext(`
    state.projects[1].sourceInvoiceId='usd-invoice';
    state.invoices=[{id:'usd-invoice',snapshot:{items:[],presentationPackageId:'silver',companyDetails:{currency:'USD'}},payments:[]}];
  `, context);
  assert.match(vm.runInContext('renderProjectOverview(state.projects)', context), /USD - 1 projects/);
});

test('project overview and delivery cards refresh together when a phase is selected or cleared', () => {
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
    return JSON.stringify({selected,clearedCount:count.textContent,clearedFilter:filter.value});
  })()`, context));
  assert.equal(result.selected.count, '2 projects');
  assert.equal(result.selected.filter, 'P1');
  assert.match(result.selected.overview, /2 shown \/ 10 total/);
  assert.equal(result.clearedCount, '10 projects');
  assert.equal(result.clearedFilter, '');
});

test('unavailable financials remain excluded while known milestone work is visible on delivery cards', () => {
  const context = appContext();
  const html = vm.runInContext(`(() => {
    state=makeSampleHistory(makeDefaultState());
    const project=state.projects.find((entry)=>entry.delivery.phase==='P2');
    project.sourceInvoiceId='unavailable';
    hasPermission=()=>true;
    return renderProjectOverview([project])+renderProjectList([project]);
  })()`, context);
  assert.match(html, /1 projects excluded from financial charts/);
  assert.match(html, /weighted work complete/);
  assert.match(html, /Linked invoice financials unavailable/);
  assert.doesNotMatch(html, /Payment PDF|NaN|Infinity/);
});

test('phase filters keep held projects and legacy stages in their own pipeline lanes', () => {
  const context = appContext();
  const result = JSON.parse(vm.runInContext(`(() => {
    state=makeSampleHistory(makeDefaultState());
    hasPermission=()=>true;
    const [active,held]=state.projects.filter((project)=>project.delivery.phase==='P1');
    active.id='active';
    held.id='held';
    held.status='on_hold';
    state.projects=[active,held,{...active,id:'legacy',delivery:null}];
    const html=renderProjectOverview(state.projects);
    const filtered=Object.fromEntries(['P1','design','on_hold'].map((phase)=>{
      projectStatusFilter=phase;
      return [phase,filterProjects().map((project)=>project.id)];
    }));
    return JSON.stringify({html,filtered});
  })()`, context));
  assert.deepEqual(result.filtered, { P1: ['active'], design: ['legacy'], on_hold: ['held'] });
  assert.match(result.html, /data-phase="P1"[^>]*><span>P1<\/span><strong>1<\/strong>/);
  assert.match(result.html, /Legacy Design/);
});

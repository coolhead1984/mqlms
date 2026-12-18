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

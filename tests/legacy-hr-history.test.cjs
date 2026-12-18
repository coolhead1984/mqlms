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
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    URL, console
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8'), context);
  return context;
}

test('legacy HR history survives hydration while removed HR views and role are rejected', () => {
  const context = appContext();
  const employee = {
    id: 'legacy-employee', kind: 'employee', key: 'employee-1', previousId: '',
    at: '2026-01-01T00:00:00.000Z', actor: 'Admin', actorEmail: 'admin@example.test',
    data: {
      name: 'Legacy Employee', phone: '9876543210', code: 'EMP-1',
      designation: 'Designer', grossPaise: 3100000, active: true, autoDeduct: true
    }
  };
  const state = JSON.parse(vm.runInContext(`
    JSON.stringify(hydrateState({
      ...makeDefaultState(),
      currentView: 'hr',
      hrEvents: ${JSON.stringify([employee])}
    }))
  `, context));

  assert.equal(state.currentView, 'dashboard');
  assert.deepEqual(state.hrEvents, [employee]);
  assert.equal(vm.runInContext("ROLE_DEFINITIONS.some((role) => role.id === 'hr')", context), false);
  assert.equal(vm.runInContext("SETTINGS_PAGES.some(([id]) => id === 'employees')", context), false);
  assert.equal(vm.runInContext("Object.hasOwn(ACTION_PERMISSIONS, 'hr-generate-drafts')", context), false);
  assert.equal(vm.runInContext(`mergeHrEvents(${JSON.stringify([employee])}, []).length`, context), 1);
});

test('HRMS navigation is no longer present in the application shell', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /data-nav="hr"|HRMS/);
});

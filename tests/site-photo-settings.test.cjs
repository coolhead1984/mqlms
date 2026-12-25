'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function page(client, identity = {workspace:'real', id:'admin', admin:true}) {
  const handlers = {};
  const context = vm.createContext({
    document:{addEventListener:(type, handler) => { handlers[type] = handler; }},
    SETTINGS_PAGES:[], currentView:'settings', settingsPage:'site-photo-categories',
    renderSettings:() => '', escapeHtml:(value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'),
    FormData:class { constructor(form) { this.values = form.values; } get(key) { return this.values[key]; } },
    showToast:(...args) => { context.toasts.push(args); }, toasts:[], identity, client
  });
  context.window = context;
  context.showView = () => { context.markup = vm.runInContext('renderSettings()', context); };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'site-photos.js'), 'utf8'), context);
  vm.runInContext('installQuoteStudioSitePhotos({client, userId:() => identity.id, workspace:() => identity.workspace, isAdmin:() => identity.admin})', context);
  return {context, handlers, render:() => vm.runInContext('renderSettings()', context)};
}

test('admins can create and deactivate site photo categories', async () => {
  const rows = [], calls = [];
  const client = {
    listSitePhotoCategories:async () => rows,
    saveSitePhotoCategory:async (...args) => {
      calls.push(args);
      if (!args[0]) rows.push({id:'category-1',name:args[1],active:args[2],revision:1});
      else Object.assign(rows[0], {name:args[1],active:args[2],revision:2});
    }
  };
  const {context, handlers, render} = page(client);
  assert.match(render(), /Loading site photo categories/);
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(render(), /No categories configured yet/);
  const submit = (values) => {
    const button = {disabled:false};
    let prevented = false;
    handlers.submit({target:{values, matches:() => true, querySelector:() => button}, preventDefault:() => { prevented = true; }});
    assert.equal(prevented, true);
    assert.equal(button.disabled, true);
  };
  submit({id:'', revision:'', name:' Master bedroom ', active:'on'});
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls[0], [null, 'Master bedroom', true, null]);
  assert.match(render(), /Master bedroom/);
  submit({id:'category-1', revision:'1', name:'Main bedroom', active:null});
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls[1], ['category-1', 'Main bedroom', false, 1]);
  assert.match(render(), /Main bedroom \(inactive\)/);
  assert.equal(context.toasts.length, 2);
});

test('category settings reject late results when the active workspace changes', async () => {
  let release, calls = 0;
  const client = {listSitePhotoCategories:() => {
    calls++;
    return calls === 1 ? new Promise((resolve) => { release = resolve; }) : Promise.resolve([]);
  }};
  const identity = {workspace:'real', id:'admin', admin:true};
  const {context, render} = page(client, identity);
  render();
  identity.workspace = 'demo';
  assert.match(render(), /Only real-workspace Admins/);
  release([{id:'private', name:'Private category', active:true, revision:1}]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.doesNotMatch(render(), /Private category/);
  identity.workspace = 'real';
  assert.match(render(), /Loading site photo categories/);
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(render(), /No categories configured yet/);
  assert.equal(context.quoteStudioCanConfigureSitePhotos(), true);
});

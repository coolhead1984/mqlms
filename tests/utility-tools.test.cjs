'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function harness(client) {
  const handlers = {}, status = {textContent:''}, select = {value:'group_1',innerHTML:''};
  const link = {value:''}, more = {hidden:true};
  const identity = {id:'admin',workspace:'real',epoch:0};
  const context = vm.createContext({
    client, identity, currentView:'utility-tools', URL,
    state:{projects:[{id:'p1',name:'House'}]},
    document:{addEventListener:(type, handler) => {handlers[type] = handler;}},
    pageContent:{querySelector:(selector) => ({
      '[data-wa-status]':status,'[data-wa-group]':select,'[data-wa-invite-link]':link,'[data-wa-more]':more
    })[selector]},
    FormData:class {constructor(form) {this.values = form.values;} get(key) {return this.values[key];}},
    escapeHtml:(value) => String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;')
  });
  context.window = context;
  context.location = {href:'https://studio.example/index.html'};
  context.confirm = () => true;
  context.quoteStudioUtilityToolsAvailable = () => identity.workspace === 'real';
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'utility-tools.js'), 'utf8'), context);
  vm.runInContext('installQuoteStudioUtilityTools({client,userId:()=>identity.id,workspace:()=>identity.workspace,sessionVersion:()=>identity.epoch})', context);
  return {context,handlers,status,select,link,render:() => vm.runInContext('renderQuoteStudioUtilityTools()', context)};
}

test('utility tools load groups and generate editable project details', async () => {
  const calls = [];
  const {handlers,render,select} = harness({whatsAppGroups:async (body) => {
    calls.push(body);
    return {groups:[{id:'group_1',subject:'Home <group>'}],after:null};
  }});
  assert.match(render(), /WhatsApp groups/);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls[0].action, 'list');
  assert.match(select.innerHTML, /Home &lt;group>/);
  const form = {elements:{subject:{value:''},description:{value:''}}};
  handlers.change({target:{matches:(selector) => selector === '[data-wa-project]',value:'p1',closest:() => form}});
  assert.match(form.elements.subject.value, /House/);
  assert.match(form.elements.description.value, /House/);
});

test('invitations stop on an unconfirmed response and cannot be accidentally resent', async () => {
  const calls = [];
  const {handlers,render,status} = harness({whatsAppGroups:async (body) => {
    calls.push(body);
    if (body.action === 'list') return {groups:[{id:'group_1',subject:'House'}],after:null};
    if (body.number === '919876543211') throw new Error('Check WhatsApp before retrying.');
    return {accepted:true};
  }});
  render();
  await new Promise((resolve) => setImmediate(resolve));
  const button = {disabled:false};
  const form = {matches:(selector) => selector === '[data-wa-invite]',values:{numbers:'919876543210, 919876543211, 919876543212'},
    querySelector:() => button};
  handlers.submit({target:form,preventDefault() {}});
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls.filter((call) => call.action === 'invite').length, 2);
  assert.match(status.textContent, /1 invitation request\(s\) confirmed accepted/);
  assert.match(status.textContent, /919876543211.*not confirmed/);
  handlers.submit({target:form,preventDefault() {}});
  assert.match(status.textContent, /already attempted/);
  assert.equal(calls.filter((call) => call.action === 'invite').length, 2);
});

test('late invitation links cannot be shown for a different group or session', async () => {
  let release;
  const {context,handlers,render,select,link} = harness({whatsAppGroups:(body) => body.action === 'list'
    ? Promise.resolve({groups:[{id:'group_1',subject:'House'},{id:'group_2',subject:'Other'}],after:null})
    : new Promise((resolve) => {release = resolve;})});
  render();
  await new Promise((resolve) => setImmediate(resolve));
  const button = {disabled:false};
  handlers.click({target:{closest:(selector) => selector === '[data-wa-link]' ? button : null}});
  select.value = 'group_2';
  release({link:'https://chat.whatsapp.com/Valid123'});
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(link.value, '');
  assert.equal(context.identity.id, 'admin');
});

test('refresh clears an invitation link when its group is no longer listed', async () => {
  let groups = [{id:'group_1',subject:'House'}];
  const {handlers,render,select,link} = harness({whatsAppGroups:async () => ({groups,after:null})});
  render();
  await new Promise((resolve) => setImmediate(resolve));
  select.value = 'group_1';
  link.value = 'https://chat.whatsapp.com/Valid123';
  groups = [{id:'group_2',subject:'Other'}];
  handlers.click({target:{closest:(selector) => selector === '[data-wa-refresh]' ? {} : null}});
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(select.value, '');
  assert.equal(link.value, '');
});

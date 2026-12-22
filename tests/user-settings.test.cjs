'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

test('user configuration clears another workspace cache and rejects its late responses',async () => {
  let release;
  const oldUsers = new Promise((resolve) => { release = resolve; });
  const identity = {workspace:'real',id:'same-admin'};
  const context = vm.createContext({
    document:{addEventListener(){}},SETTINGS_PAGES:[],currentView:'settings',settingsPage:'users',
    renderSettings:()=>'<main>Settings</main>',escapeHtml:(value)=>String(value),showToast(){},
    showView:()=>vm.runInContext('currentMarkup=renderSettings()',context),
    client:{listRoles:async()=>[{id:'admin',name:'Admin',modules:{}}],
      listUsers:()=>identity.workspace === 'real' ? oldUsers : Promise.resolve([{user_id:'demo-user',username:'demo.account',role:'admin',active:true}])},
    identity
  });
  context.window = context;
  for (const name of ['access.js','users.js']) vm.runInContext(fs.readFileSync(path.join(__dirname,'..','web',name),'utf8'),context);
  vm.runInContext("window.installQuoteStudioUsers({client,userId:()=>identity.id,workspace:()=>identity.workspace,isAdmin:()=>true}); currentMarkup=renderSettings()",context);
  identity.workspace = 'demo';
  vm.runInContext('currentMarkup=renderSettings()',context);
  await new Promise((resolve)=>setImmediate(resolve));
  assert.match(vm.runInContext('currentMarkup',context),/demo\.account/);
  release([{user_id:'real-user',username:'private.real.account',role:'admin',active:true}]);
  await new Promise((resolve)=>setImmediate(resolve));
  const markup = vm.runInContext('renderSettings()',context);
  assert.match(markup,/demo\.account/);
  assert.doesNotMatch(markup,/private\.real\.account/);
});

test('admins can show and hide the password they are typing',() => {
  const clicks = [];
  const context = vm.createContext({
    document:{addEventListener:(type,handler)=>{ if (type === 'click') clicks.push(handler); }},
    SETTINGS_PAGES:[],currentView:'settings',settingsPage:'users',renderSettings:()=>'',escapeHtml:String,showToast(){},showView(){},
    client:{listRoles:async()=>[],listUsers:async()=>[]}
  });
  context.window = context;
  for (const name of ['access.js','users.js']) vm.runInContext(fs.readFileSync(path.join(__dirname,'..','web',name),'utf8'),context);
  vm.runInContext("window.installQuoteStudioUsers({client,userId:()=>'admin',workspace:()=>'real',isAdmin:()=>true})",context);
  assert.match(vm.runInContext('renderSettings()',context),/name="password" type="password"[^>]*><button[^>]*data-toggle-password aria-pressed="false">Show/);
  const input = {type:'password'};
  const toggle = {textContent:'Show',attributes:{},setAttribute(name,value){ this.attributes[name] = value; }};
  const form = {querySelector:(selector)=>selector === '[name="password"]' ? input : toggle};
  toggle.closest = (selector) => selector === '[data-toggle-password]' ? toggle : form;
  const click = () => clicks.forEach((handler) => handler({target:{closest:(selector)=>selector === '[data-toggle-password]' ? toggle : null}}));
  click();
  assert.deepEqual([input.type,toggle.textContent,toggle.attributes['aria-pressed']],['text','Hide','true']);
  click();
  assert.deepEqual([input.type,toggle.textContent,toggle.attributes['aria-pressed']],['password','Show','false']);
});

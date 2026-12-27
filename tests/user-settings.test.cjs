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

async function deletionSettings(configure) {
  const clicks = [], calls = [], toasts = [], confirmations = [];
  const identity = {admin:true,confirmed:true};
  let users = [{user_id:'admin',username:'admin',role:'admin',active:true},
    {user_id:'other',username:'design.one',role:'designer',active:true}];
  const context = vm.createContext({
    Error,document:{addEventListener:(type,handler)=>{ if (type === 'click') clicks.push(handler); }},
    SETTINGS_PAGES:[],currentView:'settings',settingsPage:'users',renderSettings:()=>'',escapeHtml:String,
    showToast:(...args)=>toasts.push(args),
    confirm:(message)=>{ confirmations.push(message); return identity.confirmed; },
    showView:()=>vm.runInContext('currentMarkup=renderSettings()',context),
    client:{listRoles:async()=>[{id:'admin',name:'Admin'},{id:'designer',name:'Design'}],listUsers:async()=>users,
      configureUser:async(data)=>{
        calls.push(data);
        if (configure) return configure(data);
        users = users.filter((user)=>user.user_id !== data.userId);
        return {userId:data.userId,deleted:true};
      }},
    identity
  });
  context.window = context;
  for (const name of ['access.js','users.js']) vm.runInContext(fs.readFileSync(path.join(__dirname,'..','web',name),'utf8'),context);
  vm.runInContext("window.installQuoteStudioUsers({client,userId:()=>'admin',workspace:()=>'real',isAdmin:()=>identity.admin}); renderSettings()",context);
  await new Promise((resolve)=>setImmediate(resolve));
  const saveButton = {disabled:false};
  const deletion = {dataset:{cloudUserDelete:'other'},disabled:false,
    closest:()=>({querySelector:()=>saveButton})};
  const click = () => clicks.forEach((handler)=>handler({
    target:{closest:(selector)=>selector === '[data-cloud-user-delete]' ? deletion : null}
  }));
  return {context,identity,calls,toasts,confirmations,deletion,saveButton,click};
}

test('Delete user protects the own account, requires confirmation and prevents duplicate requests',async () => {
  const ui = await deletionSettings();
  const markup = vm.runInContext('renderSettings()',ui.context);
  assert.match(markup,/data-cloud-user-delete="other"/);
  assert.doesNotMatch(markup,/data-cloud-user-delete="admin"/);
  ui.identity.confirmed = false;
  ui.click();
  assert.equal(ui.calls.length,0);
  ui.identity.confirmed = true;
  ui.click();
  ui.click();
  assert.equal(ui.saveButton.disabled,true);
  await new Promise((resolve)=>setImmediate(resolve));
  assert.deepEqual(ui.calls.map((data)=>({...data})),[{action:'delete',userId:'other'}]);
  assert.match(ui.confirmations[0],/Business history will be retained/);
  assert.doesNotMatch(vm.runInContext('renderSettings()',ui.context),/data-cloud-user-delete="other"/);
  assert.match(ui.toasts[0][0],/permanently deleted/);
});

test('Delete user rejects non-Admins and does not report an unconfirmed deletion as successful',async () => {
  const ui = await deletionSettings(async()=>({userId:'other'}));
  ui.identity.admin = false;
  ui.click();
  assert.equal(ui.confirmations.length,0);
  assert.equal(ui.calls.length,0);
  assert.match(ui.toasts[0][0],/Only Admin/);
  ui.identity.admin = true;
  ui.click();
  await new Promise((resolve)=>setImmediate(resolve));
  assert.match(ui.toasts[1][0],/deletion was not confirmed/);
  assert.equal(ui.toasts[1][1],true);
  assert.match(vm.runInContext('renderSettings()',ui.context),/data-cloud-user-delete="other"/);
  assert.equal(ui.saveButton.disabled,false);
});

test('failed Delete user keeps the account available for retry and shows the server error',async () => {
  const ui = await deletionSettings(async()=>{ throw new Error('Access was disabled; retry deletion.'); });
  ui.click();
  await new Promise((resolve)=>setImmediate(resolve));
  assert.deepEqual(ui.toasts,[['Access was disabled; retry deletion.',true]]);
  assert.match(vm.runInContext('renderSettings()',ui.context),/data-cloud-user-delete="other"/);
  assert.equal(ui.deletion.disabled,false);
});

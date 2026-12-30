'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function harness(client, identity = {id:'admin',workspace:'real',admin:true,available:true}) {
  const handlers = {}, toasts = [];
  const context = vm.createContext({
    client, identity, currentView:'site-work', toasts, URL, crypto,
    document:{addEventListener:(type, handler) => { handlers[type] = handler; }},
    FormData:class {constructor(form) { this.values = form.values; } getAll(key) { return this.values[key] || []; } get(key) { return this.values[key]; }},
    escapeHtml:(value) => String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;'),
    showToast:(...args) => toasts.push(args)
  });
  context.window = context;
  context.location = {href:'https://studio.example/index.html'};
  context.quoteStudioSiteWorkAvailable = () => identity.available;
  context.showView = () => { context.markup = vm.runInContext('renderQuoteStudioSiteWork()', context); };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'site-work.js'), 'utf8'), context);
  vm.runInContext('installQuoteStudioSiteWork({client,userId:()=>identity.id,workspace:()=>identity.workspace,sessionVersion:()=>identity.epoch || 0,isAdmin:()=>identity.admin,role:()=>identity.role || (identity.admin ? "admin" : "site_engineer")})', context);
  return {context, handlers, render:() => vm.runInContext('renderQuoteStudioSiteWork()', context)};
}

test('admin site work saves selected assignments and warns about ineligible former assignees', async () => {
  const calls = [];
  const project = {id:'project',name:'House',clientName:'Customer',revision:2,token:null,update:'',
    reminderAmount:0,reminderMessage:'',assignees:['old-user']};
  const client = {
    session:{id:'session'}, listSiteWorkProjects:async () => [project],
    listSiteWorkPeople:async () => [{user_id:'engineer',username:'engineer.user',role:'site_engineer'}],
    saveSiteWorkSettings:async (item, assignees, settings) => { calls.push({item, assignees, settings}); }
  };
  const {context, handlers, render} = harness(client);
  assert.match(render(), /Loading assigned projects/);
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(render(), /previously assigned account/);
  assert.match(render(), /engineer\.user/);
  const button = {disabled:false};
  let prevented = false;
  handlers.submit({target:{matches:() => true, dataset:{projectId:'project'},values:{assignee:['engineer'],enabled:'on',update:'Work started',reminderAmount:'100',reminderMessage:'Due'},querySelector:() => button},
    preventDefault:() => { prevented = true; }});
  assert.equal(prevented, true);
  assert.equal(button.disabled, true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls[0].item.revision, 2);
  assert.deepEqual(calls[0].assignees, ['engineer']);
  assert.equal(calls[0].settings.enabled, true);
  assert.equal(calls[0].settings.reminderAmount, 100);
  assert.match(context.toasts[0][0], /settings saved/);
});

test('each project shows assignments updates and files in one combined block', async () => {
  const project = {id:'girish',name:'Girish',clientName:'Girish client',revision:2,token:null,update:'',
    reminderAmount:0,reminderMessage:'',assignees:[]};
  const client = {listSiteWorkProjects:async () => [project], listSiteWorkPeople:async () => []};
  const {render} = harness(client);
  render();
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  const markup = render();
  assert.match(markup, /data-site-work-project[^>]*data-project-id="girish"/);
  assert.match(markup, /Girish/);
  assert.match(markup, /Customer link/);
  assert.match(markup, /Progress updates/);
  assert.match(markup, /Photos and documents/);
  assert.doesNotMatch(markup, /Progress updates · Girish/);
  assert.doesNotMatch(markup, /Photos and documents · Girish/);
});

test('revoking a customer link requires confirmation and saves the disabled state', async () => {
  const project = {id:'p',name:'House',clientName:'Customer',revision:1,token:'a'.repeat(64),update:'',
    reminderAmount:0,reminderMessage:'',assignees:[]};
  const calls = [];
  const client = {listSiteWorkProjects:async () => [project], listSiteWorkPeople:async () => [],
    saveSiteWorkSettings:async (...args) => { calls.push(args); }};
  const {context,handlers,render} = harness(client);
  context.confirm = () => false;
  render();
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(render(), /portal\.html#a{64}/);
  const form = {matches:() => true,dataset:{projectId:'p'},values:{assignee:[],reminderAmount:'0'},querySelector:() => ({disabled:false})};
  handlers.submit({target:form,preventDefault(){}});
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls.length, 0);
  context.confirm = () => true;
  handlers.submit({target:form,preventDefault(){}});
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls.length, 1);
  assert.equal(calls[0][2].enabled, false);
});

test('late site work responses from a previous account are discarded', async () => {
  let release;
  const identity = {id:'first',workspace:'real',admin:false,available:true};
  const client = {session:{id:'first'}, listSiteWorkProjects:() => identity.id === 'first'
    ? new Promise((resolve) => { release = resolve; }) : Promise.resolve([{id:'second-project',name:'Second project'}])};
  const {render} = harness(client, identity);
  render();
  identity.id = 'second';
  identity.epoch = 1;
  client.session = {id:'second'};
  render();
  await new Promise((resolve) => setImmediate(resolve));
  release([{id:'first-project',name:'Private first project'}]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(render(), /Second project/);
  assert.doesNotMatch(render(), /Private first project/);
});

test('assigned staff can post and reload a dated update', async () => {
  const posts = [];
  const client = {
    listSiteWorkProjects:async () => [{id:'project',name:'House'}],
    postSiteWorkUpdate:async (...args) => { posts.push(args); },
    listSiteWorkUpdates:async () => [{id:'one',message:'Walls <done>',createdAt:'2026-01-01T10:00:00Z'}]
  };
  const {handlers,render,context} = harness(client, {id:'engineer',workspace:'real',admin:false,available:true});
  render();
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(render(), /Post a progress update/);
  const history = {textContent:'',innerHTML:''};
  const panel = {dataset:{projectId:'project'},querySelector:() => history};
  const button = {disabled:false};
  let reset = false;
  const form = {
    dataset:{siteWorkUpdate:'true',projectId:'project'}, values:{message:' Walls done '},
    querySelector:() => button, closest:() => panel, reset:() => { reset = true; }
  };
  handlers.submit({target:form,preventDefault() {}});
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(posts[0], ['project','Walls done']);
  assert.equal(reset, true);
  assert.match(history.innerHTML, /Walls &lt;done>/);
  assert.match(context.toasts[0][0], /posted/);
});

test('a late history response cannot overwrite a newer refresh', async () => {
  let release, calls = 0;
  const client = {
    listSiteWorkProjects:async () => [{id:'project',name:'House'}],
    listSiteWorkUpdates:() => ++calls === 1
      ? new Promise((resolve) => { release = resolve; })
      : Promise.resolve([{id:'new',message:'New update',createdAt:'2026-01-02T10:00:00Z'}])
  };
  const {handlers,render} = harness(client, {id:'engineer',workspace:'real',admin:false,available:true});
  render();
  await new Promise((resolve) => setImmediate(resolve));
  const history = {textContent:'',innerHTML:''};
  const panel = {dataset:{projectId:'project'},open:true,matches:(selector) => selector === '[data-site-work-updates]',querySelector:() => history};
  handlers.toggle({target:panel});
  handlers.toggle({target:panel});
  await new Promise((resolve) => setImmediate(resolve));
  release([{id:'old',message:'Old update',createdAt:'2026-01-01T10:00:00Z'}]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(history.innerHTML, /New update/);
  assert.doesNotMatch(history.innerHTML, /Old update/);
});

test('assigned engineers can upload a categorized photo, retaining its retry id after failure', async () => {
  const category = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', calls = [];
  let fails = true;
  const client = {
    listSiteWorkProjects:async () => [{id:'project',name:'House'}],
    listSiteWorkFiles:async () => [],
    listSiteWorkFileCategories:async () => [{id:category,name:'Bedroom'}],
    uploadSiteWorkFile:async (...args) => { calls.push(args); if (fails) throw new Error('Connection lost'); }
  };
  const {handlers,render,context} = harness(client, {id:'engineer',workspace:'real',admin:false,available:true});
  render();
  await new Promise((resolve) => setImmediate(resolve));
  const content = {textContent:'',innerHTML:''};
  const panel = {dataset:{projectId:'project'},open:true,matches:(selector) => selector === '[data-site-work-files]',querySelector:() => content};
  handlers.toggle({target:panel});
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(content.innerHTML, /Upload site photo/);
  assert.doesNotMatch(content.innerHTML, /Upload customer document/);
  const button = {disabled:false};
  const form = {dataset:{siteWorkUpload:'photo',projectId:'project'},values:{category,file:{name:'site.jpg',size:10}},
    querySelector:() => button,closest:() => panel};
  handlers.submit({target:form,preventDefault() {}});
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(context.toasts[0][0], /Retry with the same file/);
  fails = false;
  handlers.submit({target:form,preventDefault() {}});
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls.length, 2);
  assert.equal(calls[0][1], calls[1][1]);
  assert.equal(calls[1][3], category);
});

test('admins can open the verified project folder after provisioning', async () => {
  const client = {provisionSiteWorkFolder:async () => ({saved:true,folderId:'folder-123'})};
  const {handlers,context} = harness(client);
  const link = {innerHTML:''};
  const button = {dataset:{siteWorkFolder:'project'},disabled:false,
    closest:() => ({querySelector:() => link})};
  handlers.click({target:{closest:(selector) => selector === '[data-site-work-folder]' ? button : null}});
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(link.innerHTML, /https:\/\/drive\.google\.com\/drive\/folders\/folder-123/);
  assert.match(context.toasts[0][0], /folder is ready/);
  assert.equal(button.disabled, false);
});

test('invalid folder service responses do not report success', async () => {
  const client = {provisionSiteWorkFolder:async () => ({saved:true,folderId:'invalid/id'})};
  const {handlers,context} = harness(client);
  const link = {textContent:'old link',innerHTML:''};
  const button = {dataset:{siteWorkFolder:'project'},disabled:false,
    closest:() => ({querySelector:() => link})};
  handlers.click({target:{closest:(selector) => selector === '[data-site-work-folder]' ? button : null}});
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(link.textContent, '');
  assert.match(context.toasts[0][0], /invalid response/);
  assert.equal(context.toasts[0][1], true);
});

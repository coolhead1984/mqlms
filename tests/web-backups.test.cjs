'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {webcrypto,createHash} = require('node:crypto');
const test = require('node:test');
const vm = require('node:vm');

function harness() {
  const blobs = [], downloads = [];
  const element = {classList:{toggle(){},add(){},remove(){}},lastChild:{},innerHTML:'',querySelectorAll:()=>[]};
  const context = vm.createContext({
    document:{getElementById:()=>element,querySelectorAll:()=>[],addEventListener(){},
      createElement:()=>({click(){downloads.push(this.download);}})},
    window:{crypto:webcrypto,addEventListener(){},setTimeout(){},clearTimeout(){},confirm:()=>true},
    navigator:{onLine:true},localStorage:{getItem:()=>null,setItem(){}},Blob,TextEncoder,console,
    URL:class extends URL {static createObjectURL(blob){blobs.push(blob);return 'blob:backup';}static revokeObjectURL(){}},
    FormData:class {constructor(form){this.values=form.values;}get(key){return this.values[key] ?? null;}}
  });
  for (const file of ['web\\access.js','app.js','web\\backups.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),context);
  }
  vm.runInContext(`
    state=hydrateState(makeSampleHistory(makeDefaultState()));
    driveHistoryReady=true;currentView='settings';settingsPage='sample';
    let user='11111111-1111-4111-8111-111111111111',epoch=0,admin=true,pendingChanges=false;
    let record={revision:3,data:JSON.parse(JSON.stringify(state))},writes=0,reads=0,lastMessage='',restored=0,scenario='';
    const original=JSON.parse(JSON.stringify(state));
    showView=()=>{};showToast=(message)=>{lastMessage=message;};
    const client={url:'https://backup.example',verifyAccess:async()=>({id:user,role:'admin',workspace:'real'}),
      readWorkspace:async()=>{reads++;return JSON.parse(JSON.stringify(record));},
      restoreWorkspace:async(revision,data,actor,workspace)=>{
        writes++;
        if(revision!==record.revision || actor!==user || workspace!=='real') throw new Error('Conflict');
        record={revision:revision+1,data:{...JSON.parse(JSON.stringify(data)),workspaceResetId:'restore-new',bookkeepingResetId:'restore-new',
          settings:{...data.settings,googleDriveClientId:record.data.settings.googleDriveClientId,
            roleAssignments:record.data.settings.roleAssignments}}};
        if(scenario==='write-error') throw new Error('Network response lost');
        if(scenario==='unverified') record.data.customers.pop();
        return record.revision;
      }};
    const api=window.installQuoteStudioBackups({client,userId:()=>user,workspace:()=> 'real',sessionVersion:()=>epoch,
      isAdmin:()=>admin && driveHistoryReady,hasPendingChanges:()=>pendingChanges,
      onRestored:(data)=>{restored++;state=hydrateState(data);}});
    const form={values:{savedBackup:'on',confirmation:'RESTORE'}};
  `,context);
  return {context,blobs,downloads};
}

async function savedFile(h) {
  assert.equal(await vm.runInContext('api.backupNow()',h.context),true,vm.runInContext('lastMessage',h.context));
  const contents = await h.blobs[0].text();
  return {name:'backup.json',size:Buffer.byteLength(contents),text:async()=>contents};
}

test('dated business backups restore exactly after a separately confirmed pre-restore download', async () => {
  const h = harness();
  const file = await savedFile(h);
  assert.match(h.downloads[0],/^NEXORA-backup-/);
  const backup = JSON.parse(await file.text());
  assert.equal(backup.workspace,'real');
  assert.equal(backup.revision,3);
  assert.equal(backup.checksum.length,64);
  assert.equal(Object.hasOwn(backup.data.settings,'roleAssignments'),false);
  assert.equal(Object.hasOwn(backup.data.settings,'googleDriveClientId'),false);
  assert.equal(Object.hasOwn(backup.data,'workspaceResetId'),false);
  vm.runInContext(`
    record.data.customers.push({...record.data.customers[0],id:'newer-customer',name:'Newer customer'});
    record.data.settings.googleDriveClientId='retained-client';
    record.revision++;
  `,h.context);
  h.context.file = file;
  assert.equal(await vm.runInContext('api.prepareRestore(file)',h.context),true);
  assert.equal(await vm.runInContext('api.restoreBackup(form)',h.context),false);
  assert.equal(vm.runInContext('writes',h.context),0);
  assert.equal(await vm.runInContext('api.downloadBeforeRestore()',h.context),true);
  assert.match(h.downloads[1],/^NEXORA-before-restore-/);
  assert.equal(JSON.parse(await h.blobs[1].text()).data.customers.length,backup.data.customers.length+1);
  assert.equal(await vm.runInContext('api.restoreBackup(form)',h.context),true,vm.runInContext('lastMessage',h.context));
  assert.equal(vm.runInContext('record.data.customers.length',h.context),backup.data.customers.length);
  assert.equal(vm.runInContext('record.data.bookkeeping.entries.length',h.context),backup.data.bookkeeping.entries.length);
  assert.equal(vm.runInContext('record.data.settings.googleDriveClientId',h.context),'retained-client');
  assert.equal(vm.runInContext('record.revision',h.context),5);
  assert.equal(vm.runInContext('writes===1 && restored===1 && !replacingHistory && !driveSyncInProgress',h.context),true);
  assert.match(vm.runInContext('lastMessage',h.context),/restored and verified/);
});

test('backup validation rejects damaged, incomplete, wrong-workspace and oversized files before writing', async () => {
  for (const scenario of ['checksum','partial','unsupported','project','workspace','version','oversized']) {
    const h = harness();
    const file = await savedFile(h);
    const backup = JSON.parse(await file.text());
    if (scenario==='checksum') backup.data.customers.pop();
    if (scenario==='partial') delete backup.data.invoices;
    if (scenario==='unsupported') backup.data.futureBusinessEntries=[{id:'must-not-be-lost'}];
    if (scenario==='project') backup.project='https://other.example';
    if (scenario==='workspace') backup.workspace='demo';
    if (scenario==='version') backup.version=2;
    if (scenario==='partial' || scenario==='unsupported') {
      const {checksum,...payload} = backup;
      backup.checksum=createHash('sha256').update(JSON.stringify(payload)).digest('hex');
    }
    const contents=JSON.stringify(backup);
    h.context.file={name:'backup.json',size:scenario==='oversized' ? 104857601 : Buffer.byteLength(contents),text:async()=>contents};
    assert.equal(await vm.runInContext('api.prepareRestore(file)',h.context),false,scenario);
    assert.equal(vm.runInContext('writes',h.context),0);
    assert.match(vm.runInContext('lastMessage',h.context),scenario==='checksum' ? /checksum/
      : scenario==='partial' ? /complete business/
        : scenario==='unsupported' ? /unsupported fields/
        : scenario==='oversized' ? /100 MB/ : /compatible backup/);
  }
});

test('backup guards retain an existing sync lock, reject pending edits and hide controls from other roles', async () => {
  for (const guard of ['admin=false','pendingChanges=true','driveSyncInProgress=true']) {
    const h=harness();
    vm.runInContext(guard,h.context);
    assert.equal(await vm.runInContext('api.backupNow()',h.context),false);
    assert.equal(h.downloads.length,0);
    if(guard==='driveSyncInProgress=true') assert.equal(vm.runInContext('driveSyncInProgress',h.context),true);
    assert.match(vm.runInContext('lastMessage',h.context),/Admin|pending changes/);
  }
  const h=harness();
  assert.match(vm.runInContext('renderSettings()',h.context),/data-business-backup/);
  vm.runInContext('admin=false',h.context);
  assert.doesNotMatch(vm.runInContext('renderSettings()',h.context),/data-business-backup/);
});

test('restore requires explicit confirmation, rejects stale pre-restore snapshots and warns on uncertain writes', async () => {
  for (const scenario of ['confirmation','cancel','stale','write-error','unverified']) {
    const h=harness();
    h.context.file=await savedFile(h);
    assert.equal(await vm.runInContext('api.prepareRestore(file)',h.context),true);
    assert.equal(await vm.runInContext('api.downloadBeforeRestore()',h.context),true);
    h.context.testScenario=scenario;
    vm.runInContext(`
      scenario=testScenario;
      if(scenario==='confirmation') form.values.savedBackup='';
      if(scenario==='cancel') window.confirm=()=>false;
      if(scenario==='stale') record.revision++;
    `,h.context);
    assert.equal(await vm.runInContext('api.restoreBackup(form)',h.context),false,scenario);
    assert.equal(vm.runInContext('restored',h.context),0);
    assert.equal(vm.runInContext('writes',h.context),['write-error','unverified'].includes(scenario) ? 1 : 0);
    if (['write-error','unverified'].includes(scenario)) {
      assert.equal(vm.runInContext('driveHistoryReady',h.context),false);
      assert.match(vm.runInContext('lastMessage',h.context),/not confirmed.*may have changed/);
    } else if(scenario==='stale') assert.match(vm.runInContext('lastMessage',h.context),/workspace changed/);
  }
});

test('switching the signed-in identity while a backup is read never prepares or restores its data', async () => {
  const h=harness();
  const file=await savedFile(h);
  const contents=await file.text();
  h.context.contents=contents;
  h.context.size=file.size;
  assert.equal(await vm.runInContext(`api.prepareRestore({name:'backup.json',size,
    text:async()=>{epoch++;return contents;}})`,h.context),false);
  assert.equal(vm.runInContext('writes',h.context),0);
  assert.equal(h.downloads.length,1);
  assert.match(vm.runInContext('lastMessage',h.context),/account or workspace changed/);
});

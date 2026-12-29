'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

async function openPortal(token, response, protocol = 'https:', files = [], contents = Buffer.alloc(0)) {
  const elements = new Map(), calls = [];
  const document = {createElement:() => ({textContent:'',children:[],handlers:{},append(...children) { this.children.push(...children); },
    addEventListener(type, handler) { this.handlers[type] = handler; }, click() { this.clicked = true; }}), getElementById(id) {
    if (!elements.has(id)) elements.set(id, {textContent:'',hidden:['content','reminder','progressSection','progressBar'].includes(id),
      children:[], append(...children) { this.children.push(...children); }, setAttribute(name, value) { this[name] = value; }});
    return elements.get(id);
  }};
  document.getElementById('content');
  const context = vm.createContext({
    document, AbortSignal, Intl, Blob, URL:{createObjectURL:() => 'blob:example',revokeObjectURL() {}},
    window:{location:{hash:`#${token}`,protocol,hostname:'studio.example'},addEventListener() {},
      QUOTE_STUDIO_WEB_CONFIG:{url:'https://example.test',key:'public-key'}},
    fetch:async (url, options) => { calls.push({url,options});
      if (url.endsWith('quote_studio_portal_customer_files')) return {ok:true,status:200,json:async () => files};
      if (url.endsWith('/functions/v1/portal-files')) return {ok:true,status:200,blob:async () => new Blob([contents])};
      return response; }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'portal.js'), 'utf8'), context);
  await new Promise((resolve) => setImmediate(resolve));
  return {elements,calls};
}

test('customer portal sends the link in a POST body and displays the selected project and manual reminder', async () => {
  const token = 'a'.repeat(64);
  const {elements,calls} = await openPortal(token, {ok:true,status:200,json:async () => ({
    projectName:'Kitchen <project>',clientName:'Customer',companyName:'Studio',currency:'INR',
    update:'Cabinet work complete',reminderAmount:1200,reminderMessage:'Please pay this week.',
    updates:[{message:'Work <completed>',createdAt:'2026-01-01T10:00:00Z'}]
  })});
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://example.test/rest/v1/rpc/quote_studio_portal_customer');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(JSON.parse(calls[0].options.body).p_token, token);
  assert.equal(elements.get('projectName').textContent, 'Kitchen <project>');
  assert.equal(elements.get('update').textContent, 'Cabinet work complete');
  assert.equal(elements.get('reminder').hidden, false);
  assert.equal(elements.get('updates').children[0].children[1].textContent, 'Work <completed>');
  assert.match(elements.get('reminderAmount').textContent, /1,200/);
  assert.equal(elements.get('content').hidden, false);
});

test('shared photos and documents are retrieved through authenticated POST requests', async () => {
  const token = 'a'.repeat(64), bytes = Buffer.from('file');
  const files = [
    {id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',name:'Site',kind:'photo',mimeType:'image/jpeg',
      size:bytes.length,category:'Bedroom',createdAt:'2026-01-01T10:00:00Z'},
    {id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',name:'Invoice.pdf',kind:'document',mimeType:'application/pdf',
      size:bytes.length,category:null,createdAt:'2026-01-01T10:00:00Z'}
  ];
  const {elements,calls} = await openPortal(token, {ok:true,status:200,json:async () => ({
    projectName:'House',clientName:'Customer',companyName:'Studio',currency:'INR',
    update:'',reminderAmount:0,reminderMessage:'',updates:[]
  })}, 'https:', files, bytes);
  assert.equal(elements.get('photos').children.length, 1);
  assert.equal(elements.get('photos').children[0].children[0].src, 'blob:example');
  const document = elements.get('documents').children[0];
  assert.equal(document.children[0].textContent, 'Invoice.pdf');
  document.children[1].handlers.click();
  await new Promise((resolve) => setImmediate(resolve));
  const downloads = calls.filter((call) => call.url.endsWith('/functions/v1/portal-files'));
  assert.equal(downloads.length, 2);
  assert.ok(downloads.every((call) => call.options.method === 'POST' && JSON.parse(call.options.body).token === token));
  assert.ok(calls.every((call) => !call.url.includes(token)));
});

test('invalid or revoked links never display project information', async () => {
  const malformed = await openPortal('invalid', null);
  assert.equal(malformed.calls.length, 0);
  assert.match(malformed.elements.get('status').textContent, /invalid or has been revoked/);
  const revoked = await openPortal('b'.repeat(64), {ok:false,status:403});
  assert.equal(revoked.elements.get('content').hidden, true);
  assert.equal(revoked.elements.get('status').role, 'alert');
  assert.match(revoked.elements.get('status').textContent, /invalid or has been revoked/);
});

test('customer portal refuses insecure remote connections before sending the token', async () => {
  const {elements,calls} = await openPortal('a'.repeat(64), null, 'http:');
  assert.equal(calls.length, 0);
  assert.match(elements.get('status').textContent, /using HTTPS/);
});

test('customer portal shows project milestone progress newest first without failing on older responses', async () => {
  const {elements} = await openPortal('a'.repeat(64), {ok:true,status:200,json:async () => ({
    projectName:'House',clientName:'Customer',companyName:'Studio',currency:'INR',update:'',reminderAmount:0,reminderMessage:'',updates:[],
    progress:[{date:'2026-01-05',milestone:'Design',workPercent:10},{date:'2026-02-01',milestone:'Installation',workPercent:65.5}]
  })});
  assert.equal(elements.get('progressSection').hidden, false);
  assert.equal(elements.get('progressCurrent').textContent, 'Installation · 65.5% complete');
  assert.equal(elements.get('progressBar').value, 65.5);
  assert.equal(elements.get('progressHistory').children[0].children[0].textContent, 'Installation · 65.5%');
  assert.equal(elements.get('progressHistory').children[1].children[1].dateTime, '2026-01-05');
  const older = await openPortal('a'.repeat(64), {ok:true,status:200,json:async () => ({
    projectName:'House',clientName:'',companyName:'Studio',currency:'INR',update:'',reminderAmount:0,reminderMessage:'',updates:[]})});
  assert.equal(older.elements.get('content').hidden, false);
  assert.notEqual(older.elements.get('progressSection')?.hidden, false);
});

test('customer portal does not display malformed reminder data', async () => {
  const {elements} = await openPortal('a'.repeat(64), {ok:true,status:200,json:async () => ({
    projectName:'Project',clientName:'Customer',companyName:'Studio',currency:'INR',
    update:'',reminderAmount:null,reminderMessage:'Payment due'
  })});
  assert.equal(elements.get('content').hidden, true);
  assert.match(elements.get('status').textContent, /information is unavailable/);
});

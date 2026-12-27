'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const access = require('../web/access.js');

async function fixture(options = {}) {
  const {createWhatsAppHandler} = await import('../supabase/functions/whatsapp/handler.mjs');
  const state = {role:'designer', workspace:'real', modules:{whatsapp:'edit'}, calls:[], logged:[], lastInbound:null,
    templates:null, graph:(target) => target.endsWith('/media') ? {id:'media-1'} : {messages:[{id:'wamid.1'}]}, graphStatus:200, failGraph:false};
  const handle = createWhatsAppHandler({
    url:'https://workspace.example', publicKey:'public', serviceKey:'service', origin:'https://studio.example',
    phoneId:'12345', accessToken:'server-token', graphVersion:'v21.0', now:() => Date.parse('2025-01-02T12:00:00Z'), ...options,
    fetch:async (target, request = {}) => {
      state.calls.push({target, request});
      const custom = state.extra?.(target, request);
      if (custom) return custom;
      if (target.endsWith('/quote_studio_current_role')) return Response.json(state.role);
      if (target.endsWith('/quote_studio_context')) return Response.json(state.workspace);
      if (target.endsWith('/quote_studio_role_modules')) return Response.json(state.modules);
      if (target.endsWith('/auth/v1/user')) return Response.json({id:'u1', email:'priya@users.quote-studio.invalid'});
      if (target.includes('/quote_studio_whatsapp_config')) return Response.json(state.templates ? [{templates:state.templates}] : []);
      if (target.includes('/quote_studio_whatsapp_messages?select=created_at')) return Response.json(state.lastInbound ? [{created_at:state.lastInbound}] : []);
      if (target.includes('/quote_studio_whatsapp_messages?select=id,')) return Response.json([]);
      if (target.endsWith('/quote_studio_whatsapp_messages')) {
        assert.equal(request.headers.Authorization, 'Bearer service');
        state.logged.push(JSON.parse(request.body));
        return new Response(null, {status:201});
      }
      assert.match(target, /^https:\/\/graph\.facebook\.com\/v21\.0\/12345\//);
      assert.equal(request.headers.Authorization, 'Bearer server-token');
      if (state.failGraph) throw new Error('network interrupted');
      return Response.json(state.graph(target), {status:state.graphStatus});
    }
  });
  const request = (body, {file = null, origin = 'https://studio.example'} = {}) => {
    let payload = JSON.stringify(body), headers = {Origin:origin, Authorization:'Bearer user-token', 'Content-Type':'application/json'};
    if (file) {
      payload = new FormData();
      payload.set('payload', JSON.stringify(body));
      payload.set('file', file, 'doc.pdf');
      const encoded = new Request('https://x.example', {method:'POST', body:payload});
      headers = {Origin:origin, Authorization:'Bearer user-token', 'Content-Type':encoded.headers.get('Content-Type')};
      return encoded.arrayBuffer().then((bytes) => handle(new Request('https://workspace.example/functions/v1/whatsapp', {method:'POST', headers, body:bytes})));
    }
    return handle(new Request('https://workspace.example/functions/v1/whatsapp', {method:'POST', headers, body:payload}));
  };
  return {state, request};
}

const graphCalls = (state) => state.calls.filter(({target}) => target.includes('graph.facebook.com'));
const receipt = {action:'send', kind:'payment_receipt', to:'919876543210', contactName:'Asha', recordType:'payment', recordId:'p1',
  params:['Asha', '₹10,000.00', '02/01/2025', 'INV-1', '₹5,000.00', 'La Casa Interiors']};

test('WhatsApp access needs the real workspace and the WhatsApp module; sending needs edit', async () => {
  const {state, request} = await fixture();
  assert.equal((await request({action:'list'}, {origin:'https://other.example'})).status, 403);
  state.workspace = 'demo';
  assert.equal((await request({action:'list'})).status, 403);
  state.workspace = 'real'; state.modules = {quotes:'edit'};
  assert.equal((await request({action:'list'})).status, 403);
  state.modules = {whatsapp:'view'};
  assert.equal((await request({action:'list'})).status, 200);
  assert.equal((await request(receipt)).status, 403);
  assert.equal((await request({action:'config-save', templates:{}})).status, 403);
  assert.equal(graphCalls(state).length, 0);
  assert.deepEqual(access.permissions('designer', {whatsapp:'view'}), ['view.whatsapp']);
  assert.deepEqual(access.permissions('designer', {whatsapp:'edit'}), ['view.whatsapp', 'whatsapp.send']);
});

test('template messages validate fields and send the configured approved template', async () => {
  const {state, request} = await fixture();
  state.templates = {payment_receipt:{name:'receipt_v2', language:'en_US', enabled:true}};
  assert.equal((await request({...receipt, to:'09876543210'})).status, 400);
  assert.equal((await request({...receipt, params:receipt.params.slice(1)})).status, 400);
  assert.equal((await request({...receipt, params:[...receipt.params.slice(0, 5), 'Line\nbreak']})).status, 400);
  assert.equal(graphCalls(state).length, 0);
  const response = await request(receipt);
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), {accepted:true, logged:true});
  const [send] = graphCalls(state);
  assert.deepEqual(JSON.parse(send.request.body), {messaging_product:'whatsapp', recipient_type:'individual', to:'919876543210', type:'template',
    template:{name:'receipt_v2', language:{code:'en_US'}, components:[{type:'body', parameters:receipt.params.map((text) => ({type:'text', text}))}]}});
  assert.equal(state.logged[0].wa_message_id, 'wamid.1');
  assert.equal(state.logged[0].created_by, 'priya');
  state.templates.payment_receipt.enabled = false;
  assert.equal((await request(receipt)).status, 409);
});

test('document templates upload the PDF first and failures are logged without claiming delivery', async () => {
  const {state, request} = await fixture();
  const invoice = {action:'send', kind:'invoice_pdf', to:'919876543210', recordType:'invoice', recordId:'i1', fileName:'Invoice INV-1.pdf',
    params:['Asha', 'INV-1', 'Villa', '₹1,00,000.00', 'La Casa Interiors']};
  assert.equal((await request(invoice)).status, 400);
  assert.equal((await request(invoice, {file:new Blob(['not a pdf'])})).status, 400);
  assert.equal((await request(invoice, {file:new Blob(['%PDF-1.4 test'], {type:'application/pdf'})})).status, 202);
  const [upload, send] = graphCalls(state);
  assert.match(upload.target, /\/12345\/media$/);
  assert.equal(JSON.parse(send.request.body).template.components[0].parameters[0].document.id, 'media-1');
  assert.equal(JSON.parse(send.request.body).template.components[0].parameters[0].document.filename, 'Invoice INV-1.pdf');

  state.graph = () => ({error:{message:'Template name does not exist'}});
  state.graphStatus = 404;
  const rejected = await request(receipt);
  assert.equal(rejected.status, 502);
  assert.match((await rejected.json()).error, /Meta says: Template name does not exist/);
  assert.equal(state.logged.at(-1).status, 'failed');
  state.failGraph = true;
  const ambiguous = await request(receipt);
  assert.equal(ambiguous.status, 409);
  assert.match((await ambiguous.json()).error, /did not confirm/);
});

test('free-text replies are allowed only within 24 hours of the last customer message', async () => {
  const {state, request} = await fixture();
  const reply = {action:'reply', to:'919876543210', text:'Thanks, we will visit tomorrow.'};
  assert.equal((await request(reply)).status, 409);
  state.lastInbound = '2024-12-31T11:00:00Z';
  assert.equal((await request(reply)).status, 409);
  state.lastInbound = '2025-01-02T08:00:00Z';
  assert.equal((await request(reply)).status, 202);
  assert.match(state.calls.findLast(({target}) => target.includes('select=created_at')).target, /group_id=is\.null/);
  assert.deepEqual(JSON.parse(graphCalls(state)[0].request.body).text, {body:'Thanks, we will visit tomorrow.', preview_url:false});
  assert.equal(state.logged[0].kind, 'reply');
});

test('the webhook verifies Meta signatures and stores replies and forward status updates', async () => {
  const {createWhatsAppWebhookHandler, inboundText} = await import('../supabase/functions/whatsapp-webhook/handler.mjs');
  const writes = [];
  const handle = createWhatsAppWebhookHandler({url:'https://workspace.example', serviceKey:'service', phoneId:'12345',
    verifyToken:'verify-me', appSecret:'app-secret', fetch:async (target, request) => {
      writes.push({target, body:JSON.parse(request.body)});
      return new Response(null, {status:201});
    }});
  const challenge = await handle(new Request('https://h.example/?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=abc123'));
  assert.equal(await challenge.text(), 'abc123');
  assert.equal((await handle(new Request('https://h.example/?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=abc'))).status, 403);
  const payload = JSON.stringify({object:'whatsapp_business_account', entry:[{changes:[
    {field:'messages', value:{metadata:{phone_number_id:'12345'}, contacts:[{wa_id:'919876543210', profile:{name:'Asha'}}],
      messages:[{id:'wamid.in', from:'919876543210', timestamp:'1735819200', type:'text', text:{body:'Received, thanks'}}],
      statuses:[{id:'wamid.1', status:'read'}, {id:'wamid.2', status:'unknown'}]}},
    {field:'messages', value:{metadata:{phone_number_id:'99999'}, messages:[{id:'other', from:'919999999999', type:'text', text:{body:'x'}}]}}
  ]}]});
  const sign = (body, secret = 'app-secret') => `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`;
  const post = (signature) => handle(new Request('https://h.example/', {method:'POST', body:payload, headers:{'X-Hub-Signature-256':signature}}));
  assert.equal((await post(sign(payload, 'wrong'))).status, 401);
  assert.equal(writes.length, 0);
  assert.equal((await post(sign(payload))).status, 200);
  assert.equal(writes.length, 2);
  assert.match(writes[0].target, /on_conflict=wa_message_id/);
  assert.deepEqual(writes[0].body, [{wa_message_id:'wamid.in', direction:'in', contact:'919876543210', contact_name:'Asha',
    kind:'inbound', body:'Received, thanks', status:'received', created_at:'2025-01-02T12:00:00.000Z'}]);
  assert.deepEqual(writes[1].body, {p_wa_message_id:'wamid.1', p_status:'read', p_error:null});
  assert.equal(inboundText({type:'document', document:{filename:'Plan.pdf'}}), '[document] Plan.pdf');

  writes.length = 0;
  const group = JSON.stringify({object:'whatsapp_business_account', entry:[{changes:[{field:'messages', value:{metadata:{phone_number_id:'12345'},
    messages:[{id:'wamid.g1', from:'919876543210', group_id:'Grp_1=', timestamp:'1735819200', type:'text', text:{body:'PAID 25000 Shankar'}},
      {id:'wamid.g2', from:'919876543210', group_id:'bad id!', timestamp:'1735819200', type:'text', text:{body:'hello'}}]}}]}]});
  assert.equal((await handle(new Request('https://h.example/', {method:'POST', body:group, headers:{'X-Hub-Signature-256':sign(group)}}))).status, 200);
  // Direct chats and group posts are separate inserts; an invalid group id is treated as a direct chat.
  assert.deepEqual(writes.map((write) => write.body.map((row) => [row.wa_message_id, row.group_id])), [[['wamid.g2', undefined]], [['wamid.g1', 'Grp_1=']]]);
});

test('the WhatsApp payment inbox needs Bookkeeping access, reports conflicts and confirms bookings in the group', async () => {
  const {state, request} = await fixture();
  const id = '0b7c4f0e-8d1a-4c6b-9a43-2f1e5d6c7b8a';
  let setResult = {ok:true, status:'booked', actor:'priya'};
  state.extra = (target, request) => {
    if (target.endsWith('/quote_studio_payment_inbox_list')) return Response.json([{id, wa_message_id:'wamid.g1', body:'PAID 100 X', status:'new'}]);
    if (target.endsWith('/quote_studio_payment_inbox_set')) return Response.json(setResult);
    if (target.includes('/quote_studio_whatsapp_messages?select=group_id')) return Response.json([{group_id:'Grp_1=', wa_message_id:'wamid.g1'}]);
    if (target.includes('/quote_studio_payment_inbox?message_id=')) return new Response(null, {status:204});
    return null;
  };
  state.modules = {bookkeeping:'view'};
  const listed = await request({action:'payments-list'});
  assert.equal(listed.status, 200);
  assert.deepEqual(await listed.json(), {messages:[{id, wa_message_id:'wamid.g1', body:'PAID 100 X', status:'new'}], userId:'u1'});
  assert.equal(JSON.parse(state.calls.find(({target}) => target.endsWith('/quote_studio_payment_inbox_list')).request.body).p_since, '2024-10-04T12:00:00.000Z');
  assert.equal((await request({action:'list'})).status, 403);
  assert.equal((await request({action:'payments-set', id, status:'booked'})).status, 403);

  state.modules = {bookkeeping:'edit'};
  assert.equal((await request({action:'payments-set', id:'not-a-uuid', status:'booked'})).status, 400);
  setResult = {ok:false, status:'booking', actor:'ravi'};
  const conflict = await request({action:'payments-set', id, status:'booking'});
  assert.equal(conflict.status, 409);
  assert.match((await conflict.json()).error, /ravi is booking this payment/);

  setResult = {ok:true, status:'booked', actor:'priya'};
  const booked = await request({action:'payments-set', id, status:'booked', entryRef:'e1', confirmation:'Booked in accounts: ₹100 paid to X'});
  assert.deepEqual(await booked.json(), {ok:true, status:'booked', replied:true});
  const rpc = JSON.parse(state.calls.findLast(({target}) => target.endsWith('/quote_studio_payment_inbox_set')).request.body);
  assert.deepEqual(rpc, {p_message:id, p_status:'booked', p_actor_id:'u1', p_actor:'priya', p_entry_ref:'e1'});
  const [send] = graphCalls(state);
  assert.deepEqual(JSON.parse(send.request.body), {messaging_product:'whatsapp', recipient_type:'group', to:'Grp_1=', type:'text',
    context:{message_id:'wamid.g1'}, text:{body:'✅ Booked in accounts: ₹100 paid to X', preview_url:false}});
  assert.equal(state.calls.at(-1).request.method, 'PATCH');

  // WhatsApp viewers can see group posts, but cannot access the bookkeeping inbox.
  state.modules = {whatsapp:'view'};
  const direct = {id:'direct', contact:'919876543210', group_id:null};
  const group = {id:'group', contact:'919876543210', group_id:'Grp_1='};
  const originalExtra = state.extra;
  state.extra = (target, req) => target.includes('select=id,') && target.includes('group_id=is.null') ? Response.json([direct])
    : target.includes('select=id,') && target.includes('group_id=not.is.null') ? Response.json([group]) : originalExtra(target, req);
  const inbox = await request({action:'list'});
  assert.equal(inbox.status, 200);
  assert.deepEqual(await inbox.json(), {messages:[direct, group]});
  const queries = state.calls.filter(({target}) => target.includes('/quote_studio_whatsapp_messages?select=id,')).map(({target}) => target);
  assert.ok(queries.some((target) => target.includes('group_id=is.null') && target.includes('limit=500')));
  assert.ok(queries.some((target) => target.includes('group_id=not.is.null') && target.includes('direction=eq.in') && target.includes('limit=500')));
  assert.equal((await request({action:'payments-list'})).status, 403);
});

test('the customer inbox separates group posts from direct conversations and makes groups read-only', async () => {
  const handlers = {}, container = {innerHTML:'', querySelector:() => null};
  class Element {
    constructor(key) { this.dataset = {waSelect:key}; }
    closest(selector) { return selector === '[data-wa-select]' ? this : null; }
  }
  const now = new Date().toISOString();
  const base = {direction:'in', contact:'919876543210', contact_name:'Asha', kind:'inbound', status:'received', created_at:now};
  const messages = [
    {...base, id:'direct', group_id:null, body:'Direct message'},
    {...base, id:'group-one', group_id:'Grp_1=', body:'Group message'},
    {...base, id:'group-one-again', group_id:'Grp_1=', contact:'919876543211', contact_name:'Ravi <Team>', body:'Another sender'},
    {...base, id:'group-two', group_id:'Grp_2=', contact_name:'Ravi', body:'Another group'},
    {...base, id:'bad', group_id:'invalid group', body:'Invalid group'}
  ];
  const context = vm.createContext({
    Element, HTMLFormElement:class {}, SETTINGS_PAGES:[], settingsPage:'studio', currentView:'whatsapp',
    setDriveStatus:() => {}, renderSettings:() => '', setInterval:() => 1, queueMicrotask,
    document:{getElementById:() => null, querySelectorAll:() => [], addEventListener:(type, handler) => {handlers[type] = handler;}, activeElement:null},
    pageContent:{querySelector:(selector) => selector === '[data-wa-inbox]' ? container : null},
    escapeHtml:(value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  });
  context.window = context;
  context.quoteStudioWhatsAppAvailable = () => true;
  context.client = {whatsApp:async ({action}) => action === 'status'
    ? {configured:true, canSend:true, kinds:[]} : {messages}};
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'whatsapp.js'), 'utf8'), context);
  vm.runInContext("installQuoteStudioWhatsApp({client,userId:()=> 'user',workspace:()=> 'real',sessionVersion:()=>1,isAdmin:()=>false})", context);
  vm.runInContext('renderQuoteStudioWhatsApp()', context);
  await new Promise(setImmediate);
  assert.match(container.innerHTML, /3 conversation\(s\)/);
  assert.match(container.innerHTML, /Group · Grp_1=/);
  assert.doesNotMatch(container.innerHTML, /Invalid group/);
  handlers.click({target:new Element('group:Grp_1=')});
  assert.match(container.innerHTML, /Group message/);
  assert.match(container.innerHTML, /<strong>Asha<\/strong>/);
  assert.match(container.innerHTML, /<strong>Ravi &lt;Team&gt;<\/strong>/);
  assert.match(container.innerHTML, /Group conversations are read-only here/);
  assert.doesNotMatch(container.innerHTML, /data-wa-reply/);
  handlers.click({target:new Element('direct:919876543210')});
  const directThread = container.innerHTML.match(/<ol class="wa-thread">([\s\S]*?)<\/ol>/)[1];
  assert.match(directThread, /Direct message/);
  assert.doesNotMatch(directThread, /Group message|Another sender/);
  assert.match(container.innerHTML, /data-wa-reply/);
  assert.doesNotMatch(container.innerHTML, /Group conversations are read-only here/);
});

test('the browser copy of WhatsApp message fields matches the server order', async () => {
  const {WHATSAPP_KINDS} = await import('../supabase/functions/whatsapp/handler.mjs');
  const {QUOTE_STUDIO_WHATSAPP_KINDS} = require('../web/whatsapp.js');
  assert.deepEqual(QUOTE_STUDIO_WHATSAPP_KINDS, WHATSAPP_KINDS);
});

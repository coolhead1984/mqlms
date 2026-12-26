'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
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
});

test('the browser copy of WhatsApp message fields matches the server order', async () => {
  const {WHATSAPP_KINDS} = await import('../supabase/functions/whatsapp/handler.mjs');
  const {QUOTE_STUDIO_WHATSAPP_KINDS} = require('../web/whatsapp.js');
  assert.deepEqual(QUOTE_STUDIO_WHATSAPP_KINDS, WHATSAPP_KINDS);
});

'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

async function fixture(options = {}) {
  const {createWhatsAppGroupsHandler} = await import('../supabase/functions/whatsapp-groups/handler.mjs');
  const state = {role:'admin',workspace:'real',calls:[],graphStatus:200,graphBody:{},failGraph:false};
  const handle = createWhatsAppGroupsHandler({
    url:'https://workspace.example',publicKey:'public',origin:'https://studio.example',
    phoneId:'12345',accessToken:'server-token',graphVersion:'v25.0',
    templateName:'group_invite',templateLanguage:'en',...options,
    fetch:async (target, request) => {
      state.calls.push({target,request});
      if (target.endsWith('/quote_studio_current_role')) return Response.json(state.role);
      if (target.endsWith('/quote_studio_context')) return Response.json(state.workspace);
      assert.match(target, /^https:\/\/graph\.facebook\.com\/v25\.0\//);
      assert.equal(request.headers.Authorization, 'Bearer server-token');
      if (state.failGraph) throw new Error('network interrupted');
      return Response.json(state.graphBody, {status:state.graphStatus});
    }
  });
  const request = (body, origin = 'https://studio.example') => handle(new Request('https://workspace.example/functions/v1/whatsapp-groups', {
    method:'POST',headers:{Origin:origin,Authorization:'Bearer user-token','Content-Type':'application/json'},body:JSON.stringify(body)
  }));
  return {state,request};
}

test('only real-workspace Admins may call the official WhatsApp Groups API', async () => {
  const {state,request} = await fixture();
  state.role = 'designer';
  assert.equal((await request({action:'list'})).status, 403);
  state.role = 'admin'; state.workspace = 'demo';
  assert.equal((await request({action:'list'})).status, 403);
  assert.equal((await request({action:'list'}, 'https://other.example')).status, 403);
  assert.equal(state.calls.some(({target}) => target.includes('graph.facebook.com')), false);
  const missing = await fixture({accessToken:''});
  assert.equal((await missing.request({action:'list'})).status, 503);
});

test('group creation submits the official API request and reports ambiguity without retrying', async () => {
  const {state,request} = await fixture();
  assert.equal((await request({action:'create',subject:' ',description:''})).status, 400);
  assert.equal((await request({action:'create',subject:'House',description:'Project coordination'})).status, 202);
  const call = state.calls.find(({target}) => target.endsWith('/12345/groups'));
  assert.deepEqual(JSON.parse(call.request.body), {messaging_product:'whatsapp',subject:'House',
    description:'Project coordination',join_approval_mode:'auto_approve'});
  state.failGraph = true;
  const response = await request({action:'create',subject:'House',description:''});
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /Check the group or message status before retrying/);
  assert.equal(state.calls.filter(({target}) => target.endsWith('/12345/groups')).length, 2);
});

test('group list and invite links validate responses without returning arbitrary URLs', async () => {
  const {state,request} = await fixture();
  state.graphBody = {data:{groups:[{id:'group_1',subject:'House',other:'hidden'}]},
    paging:{next:'https://untrusted.example/',cursors:{after:'cursor='}}};
  const list = await request({action:'list'});
  assert.deepEqual(await list.json(), {groups:[{id:'group_1',subject:'House'}],after:'cursor='});
  assert.equal((await request({action:'list',after:'../../bad'})).status, 400);
  state.graphBody = {invite_link:'https://evil.example/secret'};
  assert.equal((await request({action:'link',groupId:'group_1'})).status, 502);
  state.graphBody = {invite_link:'https://chat.whatsapp.com/Valid123'};
  assert.equal((await (await request({action:'link',groupId:'group_1'})).json()).link, state.graphBody.invite_link);
});

test('invitations use the configured approved group template and do not claim delivery', async () => {
  const {state,request} = await fixture();
  assert.equal((await request({action:'invite',groupId:'../bad',number:'919876543210'})).status, 400);
  assert.equal((await request({action:'invite',groupId:'group_1',number:'invalid'})).status, 400);
  state.graphBody = {messages:[{id:'message-1'}]};
  assert.equal((await request({action:'invite',groupId:'group_1',number:'919876543210'})).status, 202);
  const call = state.calls.find(({target}) => target.endsWith('/12345/messages'));
  assert.deepEqual(JSON.parse(call.request.body), {messaging_product:'whatsapp',to:'919876543210',type:'template',
    template:{name:'group_invite',language:{code:'en'},components:[
      {type:'body',parameters:[{type:'group_id',group_id:'group_1'}]}
    ]}});
  await request({action:'invite',groupId:'group_1',number:'919876543210',
    parameters:['House','La Casa'],groupPosition:3});
  const second = state.calls.filter(({target}) => target.endsWith('/12345/messages'))[1];
  assert.deepEqual(JSON.parse(second.request.body).template.components[0].parameters, [
    {type:'text',text:'House'},{type:'text',text:'La Casa'},{type:'group_id',group_id:'group_1'}
  ]);
  assert.equal((await request({action:'invite',groupId:'group_1',number:'919876543210',groupPosition:2})).status, 400);
  state.graphBody = {};
  const unknown = await request({action:'invite',groupId:'group_1',number:'919876543210'});
  assert.equal(unknown.status, 409);
  assert.match((await unknown.json()).error, /Check its message status before retrying/);
  const missing = await fixture({templateName:''});
  assert.equal((await missing.request({action:'invite',groupId:'group_1',number:'919876543210'})).status, 503);
});

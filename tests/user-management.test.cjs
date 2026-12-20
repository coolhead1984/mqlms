'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const actor = '11111111-1111-4111-8111-111111111111';
const target = '22222222-2222-4222-8222-222222222222';
const origin = 'https://studio.example';

async function handler(role = 'admin', failConfiguration = false) {
  const {createUserHandler} = await import('../supabase/functions/manage-users/handler.mjs');
  const calls = [];
  const execute = createUserHandler({url:'https://project.example',publicKey:'public-test',serviceKey:'server-test',origin,
    fetch:async (url,options) => {
      calls.push({url,options,body:options.body ? JSON.parse(options.body) : null});
      if (url.endsWith('/auth/v1/user')) return Response.json({id:actor});
      if (url.endsWith('/quote_studio_current_role')) return Response.json(role);
      if (url.endsWith('/quote_studio_validate_user')) return Response.json('real');
      if (url.endsWith('/quote_studio_configure_user')) return failConfiguration ? Response.json({}, {status:400}) : new Response(null,{status:204});
      if (options.method === 'DELETE') return new Response(null,{status:204});
      return Response.json({id:target});
    }});
  return {calls,execute};
}
const body = {action:'create',username:'Design.One',password:'Testing-password-123',role:'designer',active:true};
const request = (data = body, headers = {}) => new Request('https://project.example/functions/v1/manage-users',{
  method:'POST',headers:{Origin:origin,Authorization:'Bearer user-test','Content-Type':'application/json',...headers},
  body:JSON.stringify(data)
});

test('only a verified Admin can provision users; supplied actor IDs cannot grant access',async () => {
  const {calls,execute} = await handler('sales');
  const response = await execute(request({...body,actor_id:actor}));
  assert.equal(response.status,403);
  assert.equal(calls.some((call) => call.options.headers.apikey === 'server-test'),false);
});

test('username accounts are confirmed server-side and passwords never enter workspace configuration or responses',async () => {
  const {calls,execute} = await handler();
  const response = await execute(request());
  assert.equal(response.status,200);
  const result = await response.json();
  assert.equal(result.username,'design.one');
  assert.equal(JSON.stringify(result).includes(body.password),false);
  const auth = calls.find((call) => call.url.endsWith('/auth/v1/admin/users'));
  assert.equal(auth.body.email,'design.one@users.quote-studio.invalid');
  assert.equal(auth.body.email_confirm,true);
  assert.equal(auth.body.password,body.password);
  assert.equal(auth.options.headers.Authorization,'Bearer server-test');
  const configuration = calls.find((call) => call.url.endsWith('/quote_studio_configure_user'));
  assert.equal(configuration.body.actor_id,actor);
  assert.equal(configuration.body.target_id,target);
  assert.equal(JSON.stringify(configuration.body).includes(body.password),false);
});

test('failed role configuration removes a newly created authentication account instead of leaving a success-shaped result',async () => {
  const {calls,execute} = await handler('admin',true);
  const response = await execute(request());
  assert.equal(response.status,500);
  assert.match((await response.json()).error,/account was removed/);
  assert.equal(calls.at(-1).options.method,'DELETE');
});

test('password resets use the existing user and report partial configuration failures explicitly',async () => {
  const {calls,execute} = await handler('admin',true);
  const response = await execute(request({...body,action:'update',userId:target}));
  assert.equal(response.status,500);
  assert.match((await response.json()).error,/Authentication changes were saved/);
  assert.equal(calls.some((call) => call.options.method === 'DELETE'),false);
  assert.equal(calls.find((call) => call.url.endsWith(`/auth/v1/admin/users/${target}`)).options.method,'PUT');
});

test('invalid usernames, weak passwords and foreign origins are rejected before privileged calls',async () => {
  const {calls,execute} = await handler();
  assert.equal((await execute(request({...body,username:'bad user'}))).status,400);
  assert.equal((await execute(request({...body,password:'short'}))).status,400);
  assert.equal((await execute(request({...body,password:'a'.repeat(73)}))).status,400);
  assert.equal((await execute(request({...body,password:'\u{1f600}'.repeat(19)}))).status,400);
  assert.equal((await execute(request(body,{Origin:'https://other.example'}))).status,403);
  assert.equal(calls.length,0);
});

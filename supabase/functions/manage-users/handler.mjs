import '../../../web/access.js';

export function createUserHandler({ url, publicKey, serviceKey, origin, fetch: fetchRequest = fetch }) {
  const access = globalThis.QuoteStudioAccess;
  return async (request) => {
    const headers = { 'Content-Type':'application/json', 'Cache-Control':'no-store' };
    const reply = (status, error) => new Response(JSON.stringify(error), { status, headers });
    if (!url || !publicKey || !serviceKey || !origin) return reply(503,{error:'User management is not configured on the server.'});
    if (request.headers.get('Origin') !== origin) return reply(403,{error:'This application origin is not allowed.'});
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Headers'] = 'authorization, apikey, content-type';
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    if (request.method === 'OPTIONS') return new Response(null,{status:204,headers});
    if (request.method !== 'POST') return reply(405,{error:'Use POST for user configuration.'});
    const token = request.headers.get('Authorization');
    if (!token || !/^Bearer \S+$/.test(token)) return reply(401,{error:'Sign in as an Admin first.'});
    const call = async (path, body, privileged = false, method = 'POST') => {
      const response = await fetchRequest(`${url}${path}`,{
        method, headers:{apikey:privileged ? serviceKey : publicKey, Authorization:privileged ? `Bearer ${serviceKey}` : token,
          ...(body ? {'Content-Type':'application/json'} : {})},
        ...(body ? {body:JSON.stringify(body)} : {}), signal:AbortSignal.timeout(20000)
      });
      if (!response.ok) throw new Error(`Account service rejected ${path.startsWith('/auth') ? 'authentication changes' : 'user configuration'} (${response.status}).`);
      return response.status === 204 ? null : response.json();
    };
    let body;
    try { body = await request.json(); } catch { return reply(400,{error:'Invalid user request.'}); }
    if (!body || !['create','update','delete'].includes(body.action)) return reply(400,{error:'Choose create, update or delete.'});
    if (body.action === 'delete') {
      if (typeof body.userId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.userId)) {
        return reply(400,{error:'Choose a valid user to delete.'});
      }
      try {
        const actor = await call('/auth/v1/user',null,false,'GET');
        const role = await call('/rest/v1/rpc/quote_studio_current_role',{});
        if (role !== 'admin' || !actor?.id) return reply(403,{error:'Only Admin can delete users.'});
        if (actor.id === body.userId) return reply(403,{error:'You cannot delete your own Admin account.'});
        await call('/rest/v1/rpc/quote_studio_prepare_user_deletion',{actor_id:actor.id,target_id:body.userId},true);
      } catch (error) { return reply(403,{error:error.message}); }
      try {
        await call(`/auth/v1/admin/users/${body.userId}`,{should_soft_delete:false},true,'DELETE');
        return reply(200,{userId:body.userId,deleted:true});
      } catch {
        return reply(500,{error:'Access was disabled, but permanent account deletion was not confirmed. Retry Delete user. Business history was not removed.'});
      }
    }
    let username;
    try { username = access.normalizeUsername(body.username); } catch (error) { return reply(400,{error:error.message}); }
    if (typeof body.role !== 'string' || !/^[a-z][a-z0-9_-]{0,39}$/.test(body.role) || typeof body.active !== 'boolean'
      || (body.action === 'update' && (typeof body.userId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.userId)))
      || (body.action === 'create' && !body.password)
      || (body.password !== undefined && (typeof body.password !== 'string' || [...body.password].length < 12 || new TextEncoder().encode(body.password).length > 72))) {
      return reply(400,{error:'Choose a valid role and username. Passwords need at least 12 characters and at most 72 UTF-8 bytes.'});
    }
    let actor;
    try {
      actor = await call('/auth/v1/user',null,false,'GET');
      const role = await call('/rest/v1/rpc/quote_studio_current_role',{});
      if (role !== 'admin' || !actor?.id) return reply(403,{error:'Only Admin can configure users.'});
      await call('/rest/v1/rpc/quote_studio_validate_user',{
        actor_id:actor.id,target_id:body.action === 'update' ? body.userId : null,
        user_username:username,user_role:body.role,user_active:body.active
      },true);
    } catch (error) { return reply(403,{error:error.message}); }
    let userId = body.userId;
    let authenticationChanged = false;
    try {
      const attributes = {email:`${username}@${access.usernameDomain}`,email_confirm:true,
        ...(body.password ? {password:body.password} : {})};
      const user = await call(body.action === 'create' ? '/auth/v1/admin/users' : `/auth/v1/admin/users/${userId}`,
        attributes,true,body.action === 'create' ? 'POST' : 'PUT');
      userId = user.id;
      if (!userId) throw new Error('The authentication service returned an invalid user.');
      authenticationChanged = true;
      await call('/rest/v1/rpc/quote_studio_configure_user',{
        actor_id:actor.id,target_id:userId,user_username:username,user_role:body.role,user_active:body.active
      },true);
      return reply(200,{userId,username,role:body.role,active:body.active});
    } catch (error) {
      if (authenticationChanged && body.action === 'create') {
        try { await call(`/auth/v1/admin/users/${userId}`,null,true,'DELETE'); }
        catch { return reply(500,{error:'Account creation and cleanup were not confirmed. Contact an Admin before retrying.'}); }
        return reply(500,{error:'User configuration failed; the new authentication account was removed.'});
      }
      return reply(500,{error:authenticationChanged
        ? 'Authentication changes were saved, but role configuration failed. Retry the user configuration.'
        : error.message});
    }
  };
}

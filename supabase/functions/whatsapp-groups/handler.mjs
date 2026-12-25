const idPattern = /^[A-Za-z0-9_-]{1,256}$/;
const numberPattern = /^[1-9][0-9]{7,14}$/;

export function createWhatsAppGroupsHandler({url, publicKey, origin, phoneId, accessToken, graphVersion,
  templateName, templateLanguage, fetch: fetchRequest = fetch}) {
  return async (request) => {
    const headers = {'Cache-Control':'no-store', Vary:'Origin'};
    const reply = (status, data) => Response.json(data, {status, headers});
    if (!url || !publicKey || !origin) return reply(503, {error:'The cloud workspace is not configured.'});
    if (request.headers.get('Origin') !== origin) return reply(403, {error:'This application origin is not allowed.'});
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Headers'] = 'authorization, apikey, content-type';
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    if (request.method === 'OPTIONS') return new Response(null, {status:204, headers});
    if (request.method !== 'POST') return reply(405, {error:'Use POST for WhatsApp groups.'});
    const authorization = request.headers.get('Authorization');
    if (!authorization || !/^Bearer \S+$/.test(authorization)) return reply(401, {error:'Sign in as an Admin first.'});
    try {
      const identity = await Promise.all(['quote_studio_current_role','quote_studio_context'].map(async (rpc) => {
        const response = await fetchRequest(`${url}/rest/v1/rpc/${rpc}`, {
          method:'POST', headers:{apikey:publicKey, Authorization:authorization, 'Content-Type':'application/json'},
          body:'{}', signal:AbortSignal.timeout(20000)
        });
        if (!response.ok) throw new Error('Workspace identity could not be verified.');
        return response.json();
      }));
      if (identity[0] !== 'admin' || identity[1] !== 'real') return reply(403, {error:'Only a real-workspace Admin can use WhatsApp groups.'});
    } catch {
      return reply(503, {error:'Workspace identity could not be verified. Sign in again.'});
    }
    if (!/^[0-9]{1,32}$/.test(phoneId || '') || !accessToken || !/^v[0-9]{1,3}\.0$/.test(graphVersion || '')) {
      return reply(503, {error:'WhatsApp Groups is not configured on the server. Ask an Admin to configure the official Cloud API.'});
    }
    let body;
    try { body = await request.json(); } catch { return reply(400, {error:'Invalid WhatsApp request.'}); }
    if (!body || !['create','list','link','invite'].includes(body.action)) return reply(400, {error:'Choose a WhatsApp group action.'});
    let path, method = 'GET', payload;
    if (body.action === 'create') {
      if (typeof body.subject !== 'string' || !body.subject.trim() || [...body.subject.trim()].length > 128
        || typeof body.description !== 'string' || [...body.description].length > 2048) {
        return reply(400, {error:'Enter a group name of up to 128 characters and a description of up to 2048 characters.'});
      }
      path = `${phoneId}/groups`;
      method = 'POST';
      payload = {messaging_product:'whatsapp', subject:body.subject.trim(), description:body.description,
        join_approval_mode:'auto_approve'};
    } else if (body.action === 'list') {
      if (body.after !== undefined && (typeof body.after !== 'string' || !/^[A-Za-z0-9_=-]{1,1024}$/.test(body.after))) {
        return reply(400, {error:'The group-list cursor is invalid.'});
      }
      const params = new URLSearchParams({limit:'25'});
      if (body.after) params.set('after', body.after);
      path = `${phoneId}/groups?${params}`;
    } else {
      if (typeof body.groupId !== 'string' || !idPattern.test(body.groupId)) return reply(400, {error:'Choose a valid WhatsApp group.'});
      if (body.action === 'link') path = `${body.groupId}/invite_link`;
      else {
        if (!/^[a-z0-9_]{1,512}$/.test(templateName || '') || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(templateLanguage || '')) {
          return reply(503, {error:'Configure an approved WhatsApp group-invitation template and language on the server.'});
        }
        if (typeof body.number !== 'string' || !numberPattern.test(body.number)) {
          return reply(400, {error:'Enter a WhatsApp number with country code, using 8-15 digits and no spaces.'});
        }
        const parameters = body.parameters === undefined ? [] : body.parameters;
        const groupPosition = body.groupPosition === undefined ? 1 : body.groupPosition;
        if (!Array.isArray(parameters) || parameters.length > 19
          || parameters.some((value) => typeof value !== 'string' || !value.trim() || [...value].length > 1024)
          || !Number.isInteger(groupPosition) || groupPosition < 1 || groupPosition > parameters.length + 1) {
          return reply(400, {error:'Enter valid invitation-template fields and the group-link position.'});
        }
        const templateParameters = parameters.map((text) => ({type:'text',text}));
        templateParameters.splice(groupPosition - 1, 0, {type:'group_id',group_id:body.groupId});
        path = `${phoneId}/messages`;
        method = 'POST';
        payload = {messaging_product:'whatsapp', to:body.number, type:'template',
          template:{name:templateName, language:{code:templateLanguage}, components:[
            {type:'body', parameters:templateParameters}
          ]}};
      }
    }
    let response;
    try {
      response = await fetchRequest(`https://graph.facebook.com/${graphVersion}/${path}`, {
        method, headers:{Authorization:`Bearer ${accessToken}`, ...(payload ? {'Content-Type':'application/json'} : {})},
        ...(payload ? {body:JSON.stringify(payload)} : {}), signal:AbortSignal.timeout(30000)
      });
    } catch {
      return reply(method === 'POST' ? 409 : 503, {error:method === 'POST'
        ? 'WhatsApp did not confirm the request. Check the group or message status before retrying.'
        : 'WhatsApp could not be reached. Try loading the group list again.'});
    }
    if (!response.ok) {
      return reply(response.status >= 500 && method === 'POST' ? 409 : 502, {error:response.status >= 500 && method === 'POST'
        ? 'WhatsApp did not confirm the request. Check the group or message status before retrying.'
        : `WhatsApp rejected the request (${response.status}). Check the account eligibility, permissions and template configuration.`});
    }
    if (body.action === 'create') return reply(202, {accepted:true});
    let result;
    try { result = await response.json(); } catch {
      return reply(method === 'POST' ? 409 : 502, {error:'WhatsApp returned an invalid response. Check the group or message status before retrying.'});
    }
    if (body.action === 'list') {
      const groups = result?.data?.groups;
      const after = result?.paging?.next ? result?.paging?.cursors?.after : null;
      if (!Array.isArray(groups) || groups.some((group) => !idPattern.test(group?.id || '')
        || typeof group.subject !== 'string' || [...group.subject].length > 128)
        || (after !== null && (typeof after !== 'string' || !/^[A-Za-z0-9_=-]{1,1024}$/.test(after)))) {
        return reply(502, {error:'WhatsApp returned an invalid group list.'});
      }
      return reply(200, {groups:groups.map(({id,subject}) => ({id,subject})), after});
    }
    if (body.action === 'link') {
      if (typeof result?.invite_link !== 'string' || !/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+$/.test(result.invite_link)) {
        return reply(502, {error:'WhatsApp returned an invalid invitation link.'});
      }
      return reply(200, {link:result.invite_link});
    }
    if (!Array.isArray(result?.messages) || typeof result.messages[0]?.id !== 'string' || !result.messages[0].id) {
      return reply(409, {error:'WhatsApp did not confirm the invitation. Check its message status before retrying.'});
    }
    return reply(202, {accepted:true});
  };
}

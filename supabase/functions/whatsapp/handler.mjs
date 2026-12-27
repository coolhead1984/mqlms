// Template variables are sent in this order; the Meta templates must use {{1}}..{{n}} in the same order.
export const WHATSAPP_KINDS = {
  invoice_pdf: {label:'Invoice PDF', document:true,
    params:['Customer name','Invoice number','Project','Invoice total','Company name']},
  quote_pdf: {label:'Quotation PDF', document:true,
    params:['Customer name','Quotation number','Project','Valid until','Company name']},
  payment_receipt: {label:'Payment received', document:false,
    params:['Customer name','Amount received','Payment date','Invoice number','Balance due','Company name']},
  payment_reminder: {label:'Payment reminder', document:false,
    params:['Customer name','Amount due','Invoice number','Project','Company name']},
  payment_statement: {label:'Payment statement PDF', document:true,
    params:['Customer name','Invoice number','Total received','Balance due','Company name']},
  project_update: {label:'Project milestone update', document:false,
    params:['Customer name','Project','Milestone','Work completed','Update note','Company name']},
  lead_followup: {label:'Lead follow-up', document:false,
    params:['Lead name','Company name','Requirement']}
};
const recordTypes = ['invoice','quote','project','lead','payment'];
const numberPattern = /^[1-9][0-9]{7,14}$/;
const templatePattern = /^[a-z0-9_]{1,512}$/;
const languagePattern = /^[a-z]{2,3}(?:_[A-Z]{2})?$/;
const maxPdfSize = 25 * 1024 * 1024;
const replyWindow = 24 * 60 * 60 * 1000;

class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function templatesFor(saved) {
  return Object.fromEntries(Object.keys(WHATSAPP_KINDS).map((kind) => {
    const entry = saved && typeof saved === 'object' ? saved[kind] : null;
    return [kind, {
      name: templatePattern.test(entry?.name || '') ? entry.name : kind,
      language: languagePattern.test(entry?.language || '') ? entry.language : 'en',
      enabled: entry?.enabled !== false
    }];
  }));
}

const cleanText = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const metaError = (result) => {
  const error = result?.error;
  const detail = cleanText(error?.error_data?.details || error?.message || '', 300);
  return detail ? ` Meta says: ${detail}` : '';
};
const pdfName = (value) => {
  const name = cleanText(value, 200).replace(/[\x00-\x1f\x7f/\\]/g, '-') || 'Document.pdf';
  return name.toLowerCase().endsWith('.pdf') ? name : `${name.slice(0, 196)}.pdf`;
};

export function createWhatsAppHandler({url, publicKey, serviceKey, origin, phoneId, accessToken, graphVersion,
  fetch: fetchRequest = fetch, now = () => Date.now()}) {
  return async (request) => {
    const headers = {'Cache-Control':'no-store', Vary:'Origin'};
    const reply = (status, data) => Response.json(data, {status, headers});
    if (!url || !publicKey || !serviceKey || !origin) return reply(503, {error:'The cloud workspace is not configured.'});
    if (request.headers.get('Origin') !== origin) return reply(403, {error:'This application origin is not allowed.'});
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Headers'] = 'authorization, apikey, content-type';
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    if (request.method === 'OPTIONS') return new Response(null, {status:204, headers});
    if (request.method !== 'POST') return reply(405, {error:'Use POST for WhatsApp.'});
    const authorization = request.headers.get('Authorization');
    if (!authorization || !/^Bearer \S+$/.test(authorization)) return reply(401, {error:'Sign in to use WhatsApp.'});

    const database = async (path, {method = 'GET', body, prefer, privileged = true} = {}) => {
      const response = await fetchRequest(`${url}${path}`, {
        method,
        headers:{apikey:privileged ? serviceKey : publicKey, Authorization:privileged ? `Bearer ${serviceKey}` : authorization,
          ...(body !== undefined ? {'Content-Type':'application/json'} : {}), ...(prefer ? {Prefer:prefer} : {})},
        ...(body !== undefined ? {body:JSON.stringify(body)} : {}),
        signal:AbortSignal.timeout(20000)
      });
      if (!response.ok) {
        if (!privileged && response.status === 401) throw new RequestError(401, 'Your session expired. Sign in again.');
        throw new RequestError(503, 'The WhatsApp database is unavailable. Check that the latest workspace migration is installed.');
      }
      const text = await response.text();
      return text ? JSON.parse(text) : null;
    };
    const graph = async (path, init = {}) => {
      const response = await fetchRequest(`https://graph.facebook.com/${graphVersion}/${path}`, {
        ...init, headers:{Authorization:`Bearer ${accessToken}`, ...(init.headers || {})}, signal:AbortSignal.timeout(45000)
      });
      const result = await response.json().catch(() => null);
      return {response, result};
    };
    const configured = /^[0-9]{1,32}$/.test(phoneId || '') && !!accessToken && /^v[0-9]{1,3}\.0$/.test(graphVersion || '');
    const log = (row) => database('/rest/v1/quote_studio_whatsapp_messages', {method:'POST', body:row, prefer:'return=minimal'})
      .then(() => true, () => false);

    try {
      const [role, workspace, modules, user] = await Promise.all([
        database('/rest/v1/rpc/quote_studio_current_role', {method:'POST', body:{}, privileged:false}),
        database('/rest/v1/rpc/quote_studio_context', {method:'POST', body:{}, privileged:false}),
        database('/rest/v1/rpc/quote_studio_role_modules', {method:'POST', body:{}, privileged:false}),
        database('/auth/v1/user', {privileged:false})
      ]).catch((error) => {
        throw error instanceof RequestError && error.status === 401 ? error
          : new RequestError(503, 'Workspace identity could not be verified. Sign in again.');
      });
      const isAdmin = role === 'admin';
      const access = isAdmin ? 'edit' : modules?.whatsapp;
      const bookAccess = isAdmin ? 'edit' : modules?.bookkeeping;
      if (workspace !== 'real' || (!['view','edit'].includes(access) && !['view','edit'].includes(bookAccess))) {
        throw new RequestError(403, 'Your role does not have WhatsApp access in the real workspace.');
      }
      const actor = cleanText(String(user?.email || '').split('@')[0] || String(user?.id || ''), 200) || null;

      let body, file = null;
      if (request.headers.get('Content-Type')?.toLowerCase().startsWith('multipart/form-data;')) {
        const length = Number(request.headers.get('Content-Length'));
        if (Number.isSafeInteger(length) && length > maxPdfSize + 200000) throw new RequestError(413, 'The PDF must be no larger than 25 MB.');
        let form;
        try { form = await request.formData(); } catch { throw new RequestError(400, 'Invalid WhatsApp request.'); }
        try { body = JSON.parse(String(form.get('payload') || '')); } catch { throw new RequestError(400, 'Invalid WhatsApp request.'); }
        file = form.get('file');
      } else {
        try { body = await request.json(); } catch { throw new RequestError(400, 'Invalid WhatsApp request.'); }
      }
      if (!body || typeof body !== 'object' || !['status','config-save','list','send','reply','payments-list','payments-set'].includes(body.action)) {
        throw new RequestError(400, 'Choose a WhatsApp action.');
      }
      if (body.action.startsWith('payments-')) {
        if (file !== null) throw new RequestError(400, 'Payment inbox requests do not accept files.');
        if (!['view','edit'].includes(bookAccess)) throw new RequestError(403, 'Your role does not have Bookkeeping access.');
        if (body.action === 'payments-list') {
          const since = new Date(now() - 90 * 24 * 60 * 60 * 1000).toISOString();
          const rows = await database('/rest/v1/rpc/quote_studio_payment_inbox_list', {method:'POST', body:{p_since:since}});
          return reply(200, {messages:Array.isArray(rows) ? rows : [], userId:String(user?.id || '')});
        }
        if (bookAccess !== 'edit') throw new RequestError(403, 'Your role cannot book payments.');
        const id = typeof body.id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(body.id) ? body.id : '';
        const status = ['new','booking','booked','ignored'].includes(body.status) ? body.status : '';
        const entryRef = body.entryRef == null ? null : cleanText(body.entryRef, 300) || null;
        if (!id || !status || typeof user?.id !== 'string' || !user.id) throw new RequestError(400, 'Choose a payment message and status.');
        const result = await database('/rest/v1/rpc/quote_studio_payment_inbox_set', {method:'POST',
          body:{p_message:id, p_status:status, p_actor_id:user.id, p_actor:actor, p_entry_ref:entryRef}});
        if (!result?.ok) {
          const who = cleanText(result?.actor, 200);
          throw new RequestError(409, result?.status === 'missing' ? 'This WhatsApp message is no longer available.'
            : result?.status === 'booked' ? `This payment is already booked${who ? ` by ${who}` : ''}.`
              : result?.status === 'booking' ? `${who || 'Someone'} is booking this payment now. Refresh in a few minutes.`
                : result?.status === 'ignored' ? `This payment was ignored${who ? ` by ${who}` : ''}. Reopen it first.`
                  : 'This payment changed elsewhere. Refresh the inbox.');
        }
        let replied = false;
        const confirmation = typeof body.confirmation === 'string' ? body.confirmation.replace(/\s+/g, ' ').trim().slice(0, 1000) : '';
        if (status === 'booked' && confirmation && configured) {
          try {
            const message = (await database(`/rest/v1/quote_studio_whatsapp_messages?select=group_id,wa_message_id&id=eq.${id}`))?.[0];
            if (message?.group_id) {
              const sent = await graph(`${phoneId}/messages`, {method:'POST', headers:{'Content-Type':'application/json'},
                body:JSON.stringify({messaging_product:'whatsapp', recipient_type:'group', to:message.group_id, type:'text',
                  ...(message.wa_message_id ? {context:{message_id:message.wa_message_id}} : {}),
                  text:{body:`✅ ${confirmation}`, preview_url:false}})});
              replied = sent.response.ok && typeof sent.result?.messages?.[0]?.id === 'string';
              if (replied) {
                await database(`/rest/v1/quote_studio_payment_inbox?message_id=eq.${id}`, {method:'PATCH', body:{replied:true}, prefer:'return=minimal'});
              }
            }
          } catch { replied = false; }
        }
        return reply(200, {ok:true, status, replied});
      }
      if (!['view','edit'].includes(access)) throw new RequestError(403, 'Your role does not have WhatsApp access in the real workspace.');
      if (['send','reply'].includes(body.action) && access !== 'edit') throw new RequestError(403, 'Your role cannot send WhatsApp messages.');
      if (body.action === 'config-save' && !isAdmin) throw new RequestError(403, 'Only an Admin can change WhatsApp templates.');
      if (file !== null && body.action !== 'send') throw new RequestError(400, 'Only document messages accept a PDF.');

      const savedTemplates = async () => (await database('/rest/v1/quote_studio_whatsapp_config?select=templates&id=eq.true'))?.[0]?.templates;

      if (body.action === 'status') {
        const templates = templatesFor(await savedTemplates());
        let phone = null, phoneError = '';
        if (configured && isAdmin) {
          try {
            const {response, result} = await graph(`${phoneId}?fields=display_phone_number,verified_name,quality_rating`);
            if (response.ok) phone = {number:cleanText(result?.display_phone_number, 40), name:cleanText(result?.verified_name, 200),
              quality:cleanText(result?.quality_rating, 20)};
            else phoneError = `WhatsApp rejected the connection check (${response.status}).${metaError(result)}`;
          } catch { phoneError = 'WhatsApp could not be reached for the connection check.'; }
        }
        return reply(200, {configured, canSend:access === 'edit', isAdmin, phone, phoneError,
          kinds:Object.entries(WHATSAPP_KINDS).map(([id, kind]) => ({id, ...kind, ...templates[id]}))});
      }

      if (body.action === 'config-save') {
        const input = body.templates;
        if (!input || typeof input !== 'object' || Array.isArray(input)
          || Object.keys(input).some((kind) => !WHATSAPP_KINDS[kind])
          || Object.values(input).some((entry) => !entry || typeof entry !== 'object' || !templatePattern.test(entry.name || '')
            || !languagePattern.test(entry.language || '') || typeof entry.enabled !== 'boolean')) {
          throw new RequestError(400, 'Template names use lowercase letters, numbers and underscores; languages look like en or en_US.');
        }
        const templates = Object.fromEntries(Object.entries(input).map(([kind, {name, language, enabled}]) => [kind, {name, language, enabled}]));
        await database('/rest/v1/quote_studio_whatsapp_config?on_conflict=id', {method:'POST',
          body:{id:true, templates, updated_at:new Date(now()).toISOString()}, prefer:'resolution=merge-duplicates,return=minimal'});
        return reply(200, {saved:true});
      }

      if (body.action === 'list') {
        const fields = 'id,direction,contact,contact_name,kind,record_type,record_id,body,status,error,created_by,created_at,group_id';
        const [direct, groups] = await Promise.all([
          database(`/rest/v1/quote_studio_whatsapp_messages?select=${fields}&group_id=is.null&order=created_at.desc&limit=500`),
          database(`/rest/v1/quote_studio_whatsapp_messages?select=${fields}&group_id=not.is.null&direction=eq.in&order=created_at.desc&limit=500`)
        ]);
        if (!Array.isArray(direct) || !Array.isArray(groups)) throw new RequestError(502, 'WhatsApp returned an invalid inbox.');
        return reply(200, {messages:[...direct, ...groups]});
      }

      if (!configured) throw new RequestError(503, 'WhatsApp Business is not connected on the server. Ask an Admin to finish the Meta setup.');
      const to = typeof body.to === 'string' ? body.to : '';
      if (!numberPattern.test(to)) throw new RequestError(400, 'Enter a WhatsApp number with country code, using 8-15 digits and no spaces.');
      const contactName = cleanText(body.contactName, 200) || null;

      if (body.action === 'reply') {
        const text = typeof body.text === 'string' ? body.text.trim() : '';
        if (!text || [...text].length > 4096) throw new RequestError(400, 'Enter a reply of up to 4096 characters.');
        const last = await database(`/rest/v1/quote_studio_whatsapp_messages?select=created_at&contact=eq.${to}&direction=eq.in&group_id=is.null&order=created_at.desc&limit=1`);
        if (!last?.[0] || now() - Date.parse(last[0].created_at) > replyWindow) {
          throw new RequestError(409, 'Free-text replies are allowed only within 24 hours of the customer’s last message. Send an approved template instead.');
        }
        let sent;
        try {
          sent = await graph(`${phoneId}/messages`, {method:'POST', headers:{'Content-Type':'application/json'},
            body:JSON.stringify({messaging_product:'whatsapp', recipient_type:'individual', to, type:'text', text:{body:text, preview_url:false}})});
        } catch { throw new RequestError(409, 'WhatsApp did not confirm the reply. Refresh the inbox before retrying.'); }
        const waId = sent.result?.messages?.[0]?.id;
        if (!sent.response.ok || typeof waId !== 'string' || !waId) {
          throw new RequestError(502, `WhatsApp rejected the reply (${sent.response.status}).${metaError(sent.result)}`);
        }
        const logged = await log({wa_message_id:waId, direction:'out', contact:to, contact_name:contactName, kind:'reply',
          body:text, status:'accepted', created_by:actor});
        return reply(202, {accepted:true, logged});
      }

      const kind = Object.hasOwn(WHATSAPP_KINDS, body.kind) ? WHATSAPP_KINDS[body.kind] : null;
      if (!kind) throw new RequestError(400, 'Choose a WhatsApp message type.');
      const template = templatesFor(await savedTemplates())[body.kind];
      if (!template.enabled) throw new RequestError(409, `${kind.label} messages are turned off in Settings > WhatsApp.`);
      const params = body.params;
      if (!Array.isArray(params) || params.length !== kind.params.length
        || params.some((value) => typeof value !== 'string' || !value.trim() || [...value].length > 1024 || /[\n\t]| {5,}/.test(value))) {
        throw new RequestError(400, `Fill every ${kind.label} field on one line (up to 1024 characters each).`);
      }
      const recordType = body.recordType ?? null;
      const recordId = body.recordId ?? null;
      if ((recordType !== null && !recordTypes.includes(recordType))
        || (recordId !== null && (typeof recordId !== 'string' || !recordId || recordId.length > 200))) {
        throw new RequestError(400, 'The linked record is invalid.');
      }
      let headerComponent = null;
      if (kind.document) {
        if (!file || typeof file.arrayBuffer !== 'function' || !Number.isSafeInteger(file.size) || file.size < 5 || file.size > maxPdfSize) {
          throw new RequestError(400, 'Attach the generated PDF (up to 25 MB).');
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-') throw new RequestError(400, 'The attachment is not a PDF.');
        const fileName = pdfName(body.fileName);
        const media = new FormData();
        media.set('messaging_product', 'whatsapp');
        media.set('type', 'application/pdf');
        media.set('file', new Blob([bytes], {type:'application/pdf'}), fileName);
        let uploaded;
        try { uploaded = await graph(`${phoneId}/media`, {method:'POST', body:media}); }
        catch { throw new RequestError(503, 'WhatsApp could not be reached to upload the PDF. Try again.'); }
        if (!uploaded.response.ok || typeof uploaded.result?.id !== 'string' || !uploaded.result.id) {
          throw new RequestError(502, `WhatsApp rejected the PDF upload (${uploaded.response.status}).${metaError(uploaded.result)}`);
        }
        headerComponent = {type:'header', parameters:[{type:'document', document:{id:uploaded.result.id, filename:fileName}}]};
      } else if (file !== null) throw new RequestError(400, `${kind.label} messages do not include a PDF.`);

      const payload = {messaging_product:'whatsapp', recipient_type:'individual', to, type:'template',
        template:{name:template.name, language:{code:template.language}, components:[
          ...(headerComponent ? [headerComponent] : []),
          {type:'body', parameters:params.map((text) => ({type:'text', text:text.trim()}))}
        ]}};
      const preview = `${kind.label}: ${params.map((value) => value.trim()).join(' · ')}`.slice(0, 4096);
      const row = {direction:'out', contact:to, contact_name:contactName, kind:body.kind, record_type:recordType,
        record_id:recordId, template:template.name, body:preview, created_by:actor};
      let sent;
      try {
        sent = await graph(`${phoneId}/messages`, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload)});
      } catch { throw new RequestError(409, 'WhatsApp did not confirm the message. Check the WhatsApp inbox before retrying.'); }
      const waId = sent.result?.messages?.[0]?.id;
      if (!sent.response.ok || typeof waId !== 'string' || !waId) {
        const error = `WhatsApp rejected the message (${sent.response.status}).${metaError(sent.result)}`;
        await log({...row, status:'failed', error:error.slice(0, 1000)});
        throw new RequestError(sent.response.status >= 500 ? 409 : 502, error);
      }
      const logged = await log({...row, wa_message_id:waId, status:'accepted'});
      return reply(202, {accepted:true, logged});
    } catch (error) {
      if (error instanceof RequestError) return reply(error.status, {error:error.message});
      return reply(500, {error:'The WhatsApp request failed unexpectedly.'});
    }
  };
}

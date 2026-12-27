const numberPattern = /^[1-9][0-9]{7,14}$/;
const maxBody = 1024 * 1024;

const hex = (buffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

async function validSignature(secret, raw, header) {
  if (typeof header !== 'string' || !/^sha256=[0-9a-f]{64}$/.test(header)) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['sign']);
  const expected = `sha256=${hex(await crypto.subtle.sign('HMAC', key, raw))}`;
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) difference |= expected.charCodeAt(index) ^ header.charCodeAt(index);
  return difference === 0;
}

export function inboundText(message) {
  const text = message?.text?.body ?? message?.button?.text ?? message?.interactive?.button_reply?.title
    ?? message?.interactive?.list_reply?.title ?? message?.reaction?.emoji;
  if (typeof text === 'string' && text.trim()) return text.slice(0, 4096);
  const type = typeof message?.type === 'string' ? message.type.slice(0, 40) : 'message';
  const caption = message?.[type]?.caption ?? message?.[type]?.filename;
  return `[${type}]${typeof caption === 'string' && caption.trim() ? ` ${caption.slice(0, 3000)}` : ''}`;
}

export function createWhatsAppWebhookHandler({url, serviceKey, phoneId, verifyToken, appSecret, fetch: fetchRequest = fetch}) {
  return async (request) => {
    const text = (status, body = '') => new Response(body, {status, headers:{'Content-Type':'text/plain', 'Cache-Control':'no-store'}});
    if (!url || !serviceKey || !verifyToken || !appSecret || !/^[0-9]{1,32}$/.test(phoneId || '')) return text(503, 'Not configured');
    if (request.method === 'GET') {
      const params = new URL(request.url).searchParams;
      const challenge = params.get('hub.challenge') || '';
      return params.get('hub.mode') === 'subscribe' && params.get('hub.verify_token') === verifyToken && /^[A-Za-z0-9_-]{1,200}$/.test(challenge)
        ? text(200, challenge) : text(403, 'Forbidden');
    }
    if (request.method !== 'POST') return text(405, 'Use POST');
    const length = Number(request.headers.get('Content-Length'));
    if (Number.isSafeInteger(length) && length > maxBody) return text(413, 'Too large');
    const raw = await request.arrayBuffer();
    if (raw.byteLength > maxBody) return text(413, 'Too large');
    if (!await validSignature(appSecret, raw, request.headers.get('X-Hub-Signature-256'))) return text(401, 'Invalid signature');
    let payload;
    try { payload = JSON.parse(new TextDecoder().decode(raw)); } catch { return text(400, 'Invalid JSON'); }
    if (payload?.object !== 'whatsapp_business_account' || !Array.isArray(payload.entry)) return text(200, 'Ignored');

    const database = async (path, body, prefer) => {
      const response = await fetchRequest(`${url}${path}`, {method:'POST',
        headers:{apikey:serviceKey, Authorization:`Bearer ${serviceKey}`, 'Content-Type':'application/json', ...(prefer ? {Prefer:prefer} : {})},
        body:JSON.stringify(body), signal:AbortSignal.timeout(20000)});
      if (!response.ok) throw new Error(`Database request failed (${response.status}).`);
    };
    const statuses = [];
    const inbound = [];
    for (const entry of payload.entry) {
      for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
        const value = change?.value;
        if (change?.field !== 'messages' || value?.metadata?.phone_number_id !== phoneId) continue;
        for (const status of Array.isArray(value.statuses) ? value.statuses : []) {
          if (typeof status?.id !== 'string' || !status.id || status.id.length > 256
            || !['sent','delivered','read','failed'].includes(status.status)) continue;
          const error = Array.isArray(status.errors) && status.errors[0]
            ? String(status.errors[0].error_data?.details || status.errors[0].message || status.errors[0].title || '').slice(0, 1000) || null : null;
          statuses.push({p_wa_message_id:status.id, p_status:status.status, p_error:error});
        }
        const contacts = Array.isArray(value.contacts) ? value.contacts : [];
        for (const message of Array.isArray(value.messages) ? value.messages : []) {
          if (typeof message?.id !== 'string' || !message.id || message.id.length > 256 || !numberPattern.test(message.from || '')) continue;
          const name = contacts.find((contact) => contact?.wa_id === message.from)?.profile?.name;
          const seconds = Number(message.timestamp);
          const group = typeof message.group_id === 'string' && /^[A-Za-z0-9_=+/-]{1,256}$/.test(message.group_id) ? message.group_id : null;
          inbound.push({wa_message_id:message.id, direction:'in', contact:message.from,
            contact_name:typeof name === 'string' && name.trim() ? name.trim().slice(0, 200) : null,
            kind:'inbound', body:inboundText(message), status:'received', ...(group ? {group_id:group} : {}),
            created_at:new Date(Number.isSafeInteger(seconds) && seconds > 0 ? seconds * 1000 : Date.now()).toISOString()});
        }
      }
    }
    try {
      // Group posts are stored separately so direct chats keep working even before the group_id migration is installed.
      for (const rows of [inbound.filter((row) => !row.group_id), inbound.filter((row) => row.group_id)]) {
        if (!rows.length) continue;
        await database('/rest/v1/quote_studio_whatsapp_messages?on_conflict=wa_message_id', rows,
          'resolution=ignore-duplicates,return=minimal');
      }
      for (const status of statuses) await database('/rest/v1/rpc/quote_studio_whatsapp_status', status);
    } catch {
      return text(500, 'Retry later');
    }
    return text(200, 'OK');
  };
}

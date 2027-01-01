'use strict';

// Keep in sync with WHATSAPP_KINDS in supabase/functions/whatsapp/handler.mjs (checked by tests/whatsapp.test.cjs).
const QUOTE_STUDIO_WHATSAPP_KINDS = {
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
if (typeof module !== 'undefined' && module.exports) module.exports = {QUOTE_STUDIO_WHATSAPP_KINDS};

if (typeof window !== 'undefined') window.installQuoteStudioWhatsApp = ({client, userId, workspace, sessionVersion, isAdmin}) => {
  const KINDS = QUOTE_STUDIO_WHATSAPP_KINDS;
  const section = 'whatsapp-business';
  const replyWindow = 24 * 60 * 60 * 1000;
  SETTINGS_PAGES.splice(-2, 0, [section, 'WhatsApp Business']);
  window.quoteStudioCanConfigureWhatsApp = isAdmin;

  let owner = '', ownerSession = -1;
  let info = null, infoLoading = null, infoError = '';
  let messages = [], loaded = false, loading = false, listError = '', generation = 0;
  let selected = '', replyDraft = '', replying = false, savingConfig = false;
  const unconfirmed = new Set();
  const identity = () => `${workspace()}:${userId()}`;
  const available = () => !!window.quoteStudioWhatsAppAvailable?.();
  const reset = () => {
    if (owner === identity() && ownerSession === sessionVersion()) return;
    owner = identity();
    ownerSession = sessionVersion();
    generation++;
    info = null; infoLoading = null; infoError = '';
    messages = []; loaded = false; loading = false; listError = '';
    selected = ''; replyDraft = ''; replying = false; savingConfig = false;
    unconfirmed.clear();
    document.querySelectorAll('dialog.wa-dialog').forEach((dialog) => dialog.close());
  };
  const current = (requestOwner, requestSession) => requestOwner === identity() && requestSession === sessionVersion() && available();
  const errorText = (error, fallback) => error instanceof Error && error.message ? error.message : fallback;
  const digits = (value) => String(value || '').replace(/\D/g, '');
  const internationalNumber = (value) => {
    const text = String(value || '').trim(), number = digits(text);
    if (/^(\+|00)/.test(text)) return number.replace(/^00/, '');
    if (/^0?[6-9][0-9]{9}$/.test(number)) return `91${number.slice(-10)}`;
    return /^91[6-9][0-9]{9}$/.test(number) ? number : '';
  };
  const when = (value) => {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toLocaleString('en-IN', {day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit'}) : '';
  };
  const statusLabel = {accepted:'Queued', sent:'Sent ✓', delivered:'Delivered ✓✓', read:'Read ✓✓', failed:'Failed', received:''};

  const loadInfo = (force = false) => {
    reset();
    if (infoLoading && !force) return infoLoading;
    if (info && !force) return Promise.resolve(info);
    const requestOwner = identity(), requestSession = sessionVersion();
    const request = client.whatsApp({action:'status'}).then((result) => {
      if (!current(requestOwner, requestSession)) return null;
      if (!result || !Array.isArray(result.kinds)) throw new Error('WhatsApp returned an invalid status.');
      info = result;
      infoError = '';
      return info;
    }).catch((error) => {
      if (current(requestOwner, requestSession)) infoError = errorText(error, 'The WhatsApp status could not be loaded.');
      return null;
    }).finally(() => {
      if (infoLoading === request) infoLoading = null;
      paintBadge();
    });
    infoLoading = request;
    paintBadge();
    return request;
  };

  const badge = document.getElementById('whatsAppStatus');
  function paintBadge() {
    if (!badge) return;
    if (!available()) {
      badge.hidden = true;
      return;
    }
    reset();
    const phone = info?.phone;
    const [state, text, detail] = !info ? (infoError ? ['error', 'WhatsApp Business check failed', infoError] : ['pending', 'Checking WhatsApp Business…', ''])
      : !info.configured ? ['error', 'WhatsApp Business not connected', 'The WhatsApp secrets are missing in Supabase.']
        : phone ? ['connected', 'Connected to WhatsApp Business account', `${phone.name || 'WhatsApp Business'} ${phone.number}${phone.quality ? ` · Quality ${phone.quality}` : ''}`]
          : info.phoneError ? ['warning', 'WhatsApp Business needs attention', info.phoneError]
            : ['connected', 'Connected to WhatsApp Business account', ''];
    badge.setAttribute('data-state', state);
    badge.lastChild.textContent = text;
    badge.title = detail;
    badge.hidden = false;
  }
  const originalDriveStatus = setDriveStatus;
  setDriveStatus = (...args) => {
    originalDriveStatus(...args);
    if (!available()) return paintBadge();
    reset();
    if (!info && !infoLoading && !infoError) void loadInfo();
    else paintBadge();
  };

  const conversations = () => {
    const map = new Map();
    for (const message of messages) {
      const groupId = message.group_id || '';
      const key = groupId ? `group:${groupId}` : `direct:${message.contact}`;
      const entry = map.get(key) || {key, groupId, contact:message.contact, name:'', items:[], lastInbound:0};
      entry.items.push(message);
      if (!groupId && !entry.name && message.contact_name) entry.name = message.contact_name;
      if (message.direction === 'in') entry.lastInbound = Math.max(entry.lastInbound, Date.parse(message.created_at) || 0);
      map.set(key, entry);
    }
    return [...map.values()].map((entry) => ({...entry, items:entry.items.sort((a, b) => a.created_at.localeCompare(b.created_at))}))
      .sort((a, b) => b.items.at(-1).created_at.localeCompare(a.items.at(-1).created_at));
  };

  const validMessage = (message) => message && typeof message === 'object' && typeof message.id === 'string'
    && ['in','out'].includes(message.direction) && /^[1-9][0-9]{7,14}$/.test(message.contact || '')
    && (message.group_id == null || (typeof message.group_id === 'string' && /^[A-Za-z0-9_=+/-]{1,256}$/.test(message.group_id)))
    && typeof message.created_at === 'string' && Number.isFinite(Date.parse(message.created_at));

  const refresh = async (forceInfo = false) => {
    reset();
    if (loading || !available()) return;
    const requestOwner = identity(), requestSession = sessionVersion(), requestGeneration = ++generation;
    loading = true;
    try {
      const [result] = await Promise.all([client.whatsApp({action:'list'}), (!info || forceInfo) ? loadInfo() : Promise.resolve(info)]);
      if (!current(requestOwner, requestSession) || requestGeneration !== generation) return;
      if (!Array.isArray(result?.messages)) throw new Error('WhatsApp returned an invalid inbox.');
      messages = result.messages.filter(validMessage);
      loaded = true;
      listError = '';
    } catch (error) {
      if (current(requestOwner, requestSession) && requestGeneration === generation) listError = errorText(error, 'The WhatsApp inbox could not be loaded.');
    } finally {
      if (requestGeneration === generation) loading = false;
      if (current(requestOwner, requestSession)) paintInbox();
    }
  };

  const threadMarkup = (conversation) => {
    if (!conversation) return '<p class="wa-empty">Choose a conversation.</p>';
    const canReply = !conversation.groupId && info?.canSend && info?.configured && Date.now() - conversation.lastInbound < replyWindow;
    return `<div class="wa-thread-head"><button class="table-action wa-back" type="button" data-wa-select="">Back</button>
        <div><strong>${escapeHtml(conversation.groupId ? 'WhatsApp group' : conversation.name || `+${conversation.contact}`)}</strong><span>${escapeHtml(conversation.groupId || `+${conversation.contact}`)}</span></div></div>
      <ol class="wa-thread">${conversation.items.map((message) => `<li class="wa-bubble wa-${message.direction}${message.status === 'failed' ? ' wa-failed' : ''}">
        ${conversation.groupId ? `<strong>${escapeHtml(message.contact_name || `+${message.contact}`)}</strong>` : ''}
        ${message.kind && KINDS[message.kind] ? `<span class="wa-kind">${escapeHtml(KINDS[message.kind].label)}</span>` : ''}
        <p>${escapeHtml(message.body || '')}</p>
        <span class="wa-meta">${escapeHtml(when(message.created_at))}${message.direction === 'out' ? ` · ${escapeHtml(statusLabel[message.status] || message.status || '')}` : ''}${message.created_by ? ` · ${escapeHtml(message.created_by)}` : ''}</span>
        ${message.error ? `<span class="wa-error">${escapeHtml(message.error)}</span>` : ''}</li>`).join('')}</ol>
      ${canReply ? `<form class="wa-reply" data-wa-reply data-contact="${escapeHtml(conversation.contact)}">
          <label class="wa-visually-hidden" for="waReplyText">Reply</label>
          <textarea class="form-control" id="waReplyText" name="text" rows="2" maxlength="4096" required placeholder="Type a reply">${escapeHtml(replyDraft)}</textarea>
          <button class="button button-primary button-small" type="submit" ${replying ? 'disabled' : ''}>Send</button></form>`
        : `<p class="wa-note">${conversation.groupId ? 'Group conversations are read-only here.' : info?.canSend ? 'Free-text replies open for 24 hours after the customer messages you. Otherwise send an approved template from the invoice, quotation, project or lead.' : 'Your role can view WhatsApp messages but cannot send them.'}</p>`}`;
  };

  const inboxMarkup = () => {
    const list = conversations();
    if (selected && !list.some((entry) => entry.key === selected)) selected = '';
    const active = list.find((entry) => entry.key === selected);
    const status = listError || infoError || (!loaded ? 'Loading messages...' : `${list.length} conversation(s).`);
    return `<p class="wa-status" role="status" aria-live="polite">${escapeHtml(status)}</p>
      ${info && !info.configured ? `<p class="cloud-migration-note">WhatsApp Business is not connected on the server yet.${isAdmin() ? ' Open Settings > WhatsApp Business for the setup steps.' : ' Ask an Admin to finish the Meta setup.'}</p>` : ''}
      <div class="wa-inbox${active ? ' wa-has-thread' : ''}">
        <ul class="wa-list" aria-label="Conversations">${list.map((entry) => {
          const last = entry.items.at(-1);
          return `<li><button type="button" class="wa-contact${entry.key === selected ? ' is-active' : ''}" data-wa-select="${escapeHtml(entry.key)}">
            <strong>${escapeHtml(entry.groupId ? `Group · ${entry.groupId}` : entry.name || `+${entry.contact}`)}</strong><span class="wa-meta">${escapeHtml(when(last.created_at))}</span>
            <span class="wa-preview">${entry.groupId ? `${escapeHtml(last.contact_name || `+${last.contact}`)}: ` : last.direction === 'in' ? '' : 'You: '}${escapeHtml(String(last.body || '').slice(0, 90))}</span></button></li>`;
        }).join('') || (loaded ? '<li class="wa-empty">No WhatsApp messages yet.</li>' : '')}</ul>
        <section class="wa-thread-panel" aria-label="Conversation">${threadMarkup(active)}</section>
      </div>`;
  };

  function paintInbox() {
    if (currentView !== 'whatsapp') return;
    const container = pageContent.querySelector('[data-wa-inbox]');
    if (!container) return;
    const focused = document.activeElement?.id === 'waReplyText';
    container.innerHTML = inboxMarkup();
    const thread = container.querySelector('.wa-thread');
    if (thread) thread.scrollTop = thread.scrollHeight;
    if (focused) {
      const box = container.querySelector('#waReplyText');
      if (box) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
    }
  }

  window.renderQuoteStudioWhatsApp = () => {
    if (!available()) return '<p role="alert">WhatsApp is available only to real-workspace roles with WhatsApp access.</p>';
    reset();
    startPolling();
    if (!loaded && !loading) queueMicrotask(() => void refresh());
    return `<div class="page-heading"><div><p class="eyebrow">Customer messages</p><h1>WhatsApp</h1>
        <p>Sent templates, customer replies and messages from supported WhatsApp groups.</p></div>
        <button class="button button-secondary button-small" type="button" data-wa-refresh-inbox>Refresh</button></div>
      <div data-wa-inbox>${inboxMarkup()}</div>`;
  };

  let pollTimer = null;
  const startPolling = () => {
    if (pollTimer) return;
    pollTimer = setInterval(() => {
      if (currentView !== 'whatsapp') {
        clearInterval(pollTimer);
        pollTimer = null;
        return;
      }
      if (document.visibilityState === 'visible' && available() && !loading
        && document.activeElement?.id !== 'waReplyText') void refresh(false);
    }, 60000);
  };

  const sendReply = async (form) => {
    if (replying) return;
    const contact = form.dataset.contact, text = String(new FormData(form).get('text') || '').trim();
    if (!text) return;
    const requestOwner = identity(), requestSession = sessionVersion();
    replying = true;
    form.querySelector('button[type="submit"]').disabled = true;
    try {
      const name = conversations().find((entry) => !entry.groupId && entry.contact === contact)?.name || '';
      const result = await client.whatsApp({action:'reply', to:contact, contactName:name, text});
      if (!current(requestOwner, requestSession)) return;
      if (result?.accepted !== true) throw new Error('WhatsApp did not confirm the reply. Refresh the inbox before retrying.');
      replyDraft = '';
      showToast(result.logged ? 'Reply sent.' : 'Reply sent, but it could not be saved to the inbox history.');
    } catch (error) {
      if (current(requestOwner, requestSession)) showToast(errorText(error, 'The reply could not be sent.'), true);
    } finally {
      replying = false;
      if (current(requestOwner, requestSession)) {
        if (!replyDraft) form.reset();
        void refresh();
      }
    }
  };

  window.quoteStudioWhatsAppCompose = (draft) => {
    reset();
    if (!available() || !draft || !KINDS[draft.kind]) return;
    const kind = KINDS[draft.kind];
    const requestOwner = identity(), requestSession = sessionVersion();
    const dialog = document.createElement('dialog');
    dialog.className = 'wa-dialog';
    dialog.setAttribute('aria-labelledby', 'waComposeTitle');
    dialog.innerHTML = `<form method="dialog" class="wa-compose" data-wa-compose novalidate>
      <h2 id="waComposeTitle">WhatsApp: ${escapeHtml(kind.label)}</h2>
      <p class="wa-note" data-wa-template>Checking the WhatsApp connection...</p>
      <div class="wa-compose-grid">
        <label class="field-group"><span class="field-label">WhatsApp number</span>
          <input class="form-control" name="to" inputmode="tel" autocomplete="off" required value="${escapeHtml(draft.to ? `+${draft.to}` : '')}" placeholder="+91 98765 43210"></label>
        <label class="field-group"><span class="field-label">Contact name</span>
          <input class="form-control" name="contactName" maxlength="200" value="${escapeHtml(draft.contactName || '')}"></label>
      </div>
      <details class="wa-fields"><summary>Message fields (${kind.params.length})</summary>
        ${kind.params.map((label, index) => `<label class="field-group"><span class="field-label">{{${index + 1}}} ${escapeHtml(label)}</span>
          <input class="form-control" name="param" maxlength="1024" required value="${escapeHtml(draft.params?.[index] || '')}"></label>`).join('')}
      </details>
      ${kind.document ? '<p class="wa-note">The PDF is generated and attached when you send.</p>' : ''}
      <p class="wa-note">Send only to customers who agreed to receive WhatsApp messages. Meta charges per template message.</p>
      <p class="wa-status" role="status" aria-live="polite" data-wa-compose-status></p>
      <div class="print-actions"><button class="button button-small" type="button" data-wa-cancel>Cancel</button>
        <button class="button button-primary button-small" type="submit" data-wa-send>Send</button></div>
    </form>`;
    document.body.append(dialog);
    const form = dialog.querySelector('form');
    const status = dialog.querySelector('[data-wa-compose-status]');
    const sendButton = dialog.querySelector('[data-wa-send]');
    let sending = false;
    dialog.addEventListener('close', () => dialog.remove());
    dialog.addEventListener('cancel', (event) => { if (sending) event.preventDefault(); });
    dialog.querySelector('[data-wa-cancel]').addEventListener('click', () => { if (!sending) dialog.close(); });
    void loadInfo().then((result) => {
      const note = dialog.querySelector('[data-wa-template]');
      if (!note || !dialog.isConnected) return;
      const template = result?.kinds.find((entry) => entry.id === draft.kind);
      if (!result) note.textContent = infoError || 'The WhatsApp connection could not be checked.';
      else if (!result.configured) note.textContent = 'WhatsApp Business is not connected on the server yet. Ask an Admin to finish the Meta setup.';
      else if (!template?.enabled) note.textContent = `${kind.label} messages are turned off in Settings > WhatsApp Business.`;
      else if (!result.canSend) note.textContent = 'Your role can view WhatsApp messages but cannot send them.';
      else note.textContent = `Approved template: ${template.name} (${template.language}). Review the fields, then send.`;
      if (result && (!result.configured || !template?.enabled || !result.canSend)) sendButton.disabled = true;
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (sending) return;
      if (!current(requestOwner, requestSession)) return dialog.close();
      const to = internationalNumber(form.elements.to.value);
      const contactName = form.elements.contactName.value.trim();
      const params = [...form.querySelectorAll('[name="param"]')].map((input) => input.value.replace(/\s+/g, ' ').trim());
      if (!/^[1-9][0-9]{7,14}$/.test(to)) {
        status.textContent = 'Enter an Indian mobile number, or start with + and the country code (for example +971 50 123 4567).';
        return form.elements.to.focus();
      }
      const missing = params.findIndex((value) => !value);
      if (missing >= 0) {
        dialog.querySelector('details').open = true;
        status.textContent = `Fill in ${kind.params[missing]}.`;
        return form.querySelectorAll('[name="param"]')[missing].focus();
      }
      const key = `${draft.kind}:${draft.recordId || ''}:${to}`;
      if (unconfirmed.has(key) && !window.confirm('An earlier send to this number was not confirmed and may have been delivered. Check the WhatsApp inbox first. Send again anyway?')) return;
      sending = true;
      sendButton.disabled = true;
      void (async () => {
        try {
          let pdf = null;
          if (kind.document) {
            status.textContent = 'Generating the PDF...';
            pdf = await draft.pdf();
            if (!current(requestOwner, requestSession)) return;
            if (pdf.blob.size > 25 * 1024 * 1024) throw new Error('This PDF is larger than 25 MB. Export it and share it another way.');
          }
          status.textContent = 'Sending to WhatsApp...';
          unconfirmed.add(key);
          const result = await client.whatsApp({action:'send', kind:draft.kind, to, contactName, recordType:draft.recordType || null,
            recordId:draft.recordId || null, params, ...(pdf ? {fileName:pdf.fileName} : {})}, pdf?.blob || null);
          if (!current(requestOwner, requestSession)) return;
          if (result?.accepted !== true) throw new Error('WhatsApp did not confirm the message. Check the WhatsApp inbox before retrying.');
          unconfirmed.delete(key);
          loaded = false;
          dialog.close();
          showToast(result.logged ? 'Sent to WhatsApp. Delivery status appears in the WhatsApp inbox.'
            : 'Sent to WhatsApp, but it could not be saved to the inbox history.');
        } catch (error) {
          const message = errorText(error, 'The WhatsApp message could not be sent.');
          if (!/did not confirm/i.test(message)) unconfirmed.delete(key);
          if (dialog.isConnected) status.textContent = message;
        } finally {
          sending = false;
          if (dialog.isConnected) sendButton.disabled = false;
        }
      })();
    });
    dialog.showModal();
    form.elements.to.focus();
  };

  const settingsMarkup = () => {
    const webhook = `${client.url}/functions/v1/whatsapp-webhook`;
    const phone = info?.phone;
    const connection = !info ? escapeHtml(infoError || 'Checking the connection...')
      : !info.configured ? 'Not connected. Add the WhatsApp secrets to Supabase (see the setup steps below).'
        : phone ? `Connected: ${escapeHtml(phone.name || 'WhatsApp Business')} ${escapeHtml(phone.number)}${phone.quality ? ` · Quality ${escapeHtml(phone.quality)}` : ''}`
          : escapeHtml(info.phoneError || 'Configured, but the number could not be checked.');
    const state = !info ? (infoError ? 'error' : 'pending') : !info.configured ? 'error' : phone ? 'connected' : 'warning';
    const kinds = info?.kinds || Object.entries(KINDS).map(([id, kind]) => ({id, ...kind, name:id, language:'en', enabled:true}));
    return `<div class="settings-stack">
      <p class="wa-status" role="status" aria-live="polite" data-wa-config-status data-state="${state}">${connection}</p>
      <div class="print-actions"><button class="button button-secondary button-small" type="button" data-wa-check>Check connection</button></div>
      <label class="field-group"><span class="field-label">Webhook callback URL (paste in Meta > WhatsApp > Configuration)</span>
        <input class="form-control" readonly value="${escapeHtml(webhook)}" data-wa-webhook></label>
      <details class="wa-fields"><summary>Setup steps</summary><ol class="wa-steps">
        <li>Create a Meta Business portfolio, verify the business, and create an app of type Business with the WhatsApp product.</li>
        <li>Add and verify your business phone number in WhatsApp Manager and add a payment method.</li>
        <li>Create a System User with a permanent token that has whatsapp_business_messaging and whatsapp_business_management.</li>
        <li>Submit the templates below as Utility templates using exactly these field numbers; PDF types need a Document header.</li>
        <li>Set the Supabase secrets WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN, WHATSAPP_GRAPH_VERSION, WHATSAPP_APP_SECRET and WHATSAPP_WEBHOOK_VERIFY_TOKEN, then deploy the whatsapp and whatsapp-webhook functions.</li>
        <li>In Meta, set the callback URL above with your verify token and subscribe to the messages field.</li>
      </ol></details>
      <form data-wa-config class="settings-stack">
        <div class="quote-table-wrap"><table class="list-table wa-template-table">
          <thead><tr><th>Message</th><th>On</th><th>Template name</th><th>Language</th></tr></thead>
          <tbody>${kinds.filter((entry) => KINDS[entry.id]).map((entry) => `<tr data-wa-kind="${escapeHtml(entry.id)}">
            <td><strong>${escapeHtml(KINDS[entry.id].label)}</strong>
              <span class="wa-meta">${KINDS[entry.id].document ? 'Header: Document · ' : ''}${KINDS[entry.id].params.map((label, index) => `{{${index + 1}}} ${escapeHtml(label)}`).join(', ')}</span></td>
            <td><input type="checkbox" name="enabled" aria-label="Enable ${escapeHtml(KINDS[entry.id].label)}" ${entry.enabled ? 'checked' : ''}></td>
            <td><input class="form-control" name="name" required maxlength="512" pattern="[a-z0-9_]+" aria-label="${escapeHtml(KINDS[entry.id].label)} template name" value="${escapeHtml(entry.name)}"></td>
            <td><input class="form-control wa-language" name="language" required maxlength="6" pattern="[a-z]{2,3}(_[A-Z]{2})?" aria-label="${escapeHtml(KINDS[entry.id].label)} language" value="${escapeHtml(entry.language)}"></td></tr>`).join('')}</tbody>
        </table></div>
        <div class="print-actions"><button class="button button-primary button-small" type="submit" ${!info || savingConfig ? 'disabled' : ''}>Save templates</button></div>
      </form></div>`;
  };

  const paintSettings = () => {
    const panel = pageContent.querySelector('[data-wa-settings]');
    if (panel && currentView === 'settings' && settingsPage === section) {
      panel.innerHTML = settingsMarkup();
      if (typeof enhanceSortableColumns === 'function') enhanceSortableColumns(panel);
    }
  };

  const originalSettings = renderSettings;
  renderSettings = () => {
    if (settingsPage === section && !isAdmin()) settingsPage = 'studio';
    const base = originalSettings();
    if (settingsPage !== section) return base;
    reset();
    if (!info) queueMicrotask(() => void loadInfo().then(paintSettings));
    return `${base}<section class="section-card"><div class="section-card-heading"><div><h2>WhatsApp Business</h2>
        <p>Official WhatsApp Business Platform (Cloud API) templates for customer messages.</p></div></div>
      <div class="section-card-body" data-wa-settings>${settingsMarkup()}</div></section>`;
  };

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const select = target.closest('[data-wa-select]');
    if (select && currentView === 'whatsapp') {
      if (select.dataset.waSelect !== selected) replyDraft = '';
      selected = select.dataset.waSelect;
      paintInbox();
      return;
    }
    if (target.closest('[data-wa-refresh-inbox]') && currentView === 'whatsapp') return void refresh();
    if (target.closest('[data-wa-check]') && isAdmin()) {
      const statusLine = pageContent.querySelector('[data-wa-config-status]');
      if (statusLine) {
        statusLine.textContent = 'Checking the connection...';
        statusLine.dataset.state = 'pending';
      }
      return void loadInfo(true).then(paintSettings);
    }
    if (target.closest('[data-wa-webhook]')) target.closest('[data-wa-webhook]').select();
  });
  document.addEventListener('input', (event) => {
    if (event.target instanceof Element && event.target.id === 'waReplyText') replyDraft = event.target.value;
  });
  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.matches('[data-wa-reply]')) {
      event.preventDefault();
      if (available()) void sendReply(form);
      return;
    }
    if (!form.matches('[data-wa-config]')) return;
    event.preventDefault();
    if (!isAdmin() || savingConfig || !form.reportValidity()) return;
    const templates = Object.fromEntries([...form.querySelectorAll('[data-wa-kind]')].map((row) => [row.dataset.waKind, {
      name:row.querySelector('[name="name"]').value.trim(), language:row.querySelector('[name="language"]').value.trim(),
      enabled:row.querySelector('[name="enabled"]').checked
    }]));
    const requestOwner = identity(), requestSession = sessionVersion();
    const statusLine = pageContent.querySelector('[data-wa-config-status]');
    savingConfig = true;
    form.querySelector('button[type="submit"]').disabled = true;
    void client.whatsApp({action:'config-save', templates}).then(async () => {
      if (!current(requestOwner, requestSession)) return;
      showToast('WhatsApp templates saved.');
      savingConfig = false;
      await loadInfo(true);
      if (current(requestOwner, requestSession)) paintSettings();
    }).catch((error) => {
      if (current(requestOwner, requestSession) && statusLine) {
        statusLine.textContent = errorText(error, 'The templates could not be saved.');
        statusLine.dataset.state = 'error';
      }
    }).finally(() => {
      savingConfig = false;
      const button = form.isConnected ? form.querySelector('button[type="submit"]') : null;
      if (button) button.disabled = false;
    });
  });
};

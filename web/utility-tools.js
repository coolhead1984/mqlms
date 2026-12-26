'use strict';

window.installQuoteStudioUtilityTools = ({client, userId, workspace, sessionVersion}) => {
  let owner = '', ownerSession = -1, groups = [], after = null, loaded = false, loading = false;
  let generation = 0, creating = false, inviting = false;
  const attempted = new Set();
  const identity = () => `${workspace()}:${userId()}`;
  const active = (requestOwner, requestSession) => requestOwner === identity() && requestSession === sessionVersion()
    && window.quoteStudioUtilityToolsAvailable() && currentView === 'utility-tools';
  const groupOptions = () => groups.map((group) => `<option value="${escapeHtml(group.id)}">${escapeHtml(group.subject)}</option>`).join('');
  const secure = () => {
    const url = new URL(window.location.href);
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname));
  };
  const notice = (text) => {
    const element = pageContent.querySelector('[data-wa-status]');
    if (element) element.textContent = text;
  };
  const refresh = async (append = false) => {
    if (loading || !window.quoteStudioUtilityToolsAvailable() || !secure()) return;
    if (append && !after) return;
    const requestOwner = identity(), requestSession = sessionVersion(), requestGeneration = ++generation;
    loading = true;
    notice('Loading WhatsApp groups...');
    try {
      const result = await client.whatsAppGroups({action:'list', ...(append ? {after} : {})});
      if (!active(requestOwner, requestSession) || requestGeneration !== generation) return;
      if (!Array.isArray(result?.groups) || result.groups.some((group) => typeof group?.id !== 'string'
        || !/^[A-Za-z0-9_-]{1,256}$/.test(group.id) || typeof group.subject !== 'string')
        || (result.after !== null && (typeof result.after !== 'string' || !result.after))) {
        throw new Error('WhatsApp returned an invalid group list.');
      }
      const merged = append ? [...groups, ...result.groups] : result.groups;
      groups = [...new Map(merged.map((group) => [group.id, group])).values()];
      after = result.after;
      loaded = true;
      const select = pageContent.querySelector('[data-wa-group]');
      if (select) {
        const selected = select.value;
        select.innerHTML = `<option value="">Choose a group</option>${groupOptions()}`;
        if (groups.some((group) => group.id === selected)) select.value = selected;
        else {
          select.value = '';
          const link = pageContent.querySelector('[data-wa-invite-link]');
          if (link) link.value = '';
        }
      }
      const more = pageContent.querySelector('[data-wa-more]');
      if (more) more.hidden = !after;
      notice(groups.length ? `${groups.length} group(s) loaded. New groups may take time to appear.` : 'No groups found. New groups may take time to appear.');
    } catch (error) {
      if (active(requestOwner, requestSession) && requestGeneration === generation) {
        notice(error instanceof Error ? error.message : 'WhatsApp groups could not be loaded.');
      }
    } finally { if (requestGeneration === generation) loading = false; }
  };
  window.renderQuoteStudioUtilityTools = () => {
    if (!window.quoteStudioUtilityToolsAvailable()) return '<p role="alert">Utility Tools are available only to real-workspace Admins.</p>';
    if (!secure()) return '<p role="alert">Use HTTPS to access Utility Tools.</p>';
    if (owner !== identity() || ownerSession !== sessionVersion()) {
      owner = identity();
      ownerSession = sessionVersion();
      generation++;
      groups = [];
      after = null;
      loaded = false;
      loading = false;
      creating = false;
      inviting = false;
      attempted.clear();
    }
    if (!loaded && !loading) void refresh();
    return `<div class="page-heading"><div><p class="eyebrow">Utility tools</p><h1>WhatsApp groups</h1>
      <p>Admin tools for project coordination.</p></div></div>
      <section class="section-card"><div class="section-card-heading"><h2>WhatsApp project groups</h2></div>
        <div class="section-card-body settings-stack">
          <p>Uses the official WhatsApp Groups API. An eligible Official Business Account, Cloud API number, webhook and approved invitation template are required. Groups support up to eight participants; people join by invitation, not by being added automatically. Anyone with a forwarded invitation link can join without approval. Messages may be charged by Meta.</p>
          <form data-wa-create class="settings-stack">
            <label class="field-group"><span class="field-label">Use project details (optional)</span><select class="form-control" data-wa-project>
              <option value="">Choose a project</option>${state.projects.map((project) => `<option value="${escapeHtml(project.id)}">${escapeHtml(project.name)}</option>`).join('')}</select></label>
            <label class="field-group"><span class="field-label">Group name</span><input class="form-control" name="subject" maxlength="128" required></label>
            <label class="field-group"><span class="field-label">Group description</span><textarea class="form-control" name="description" maxlength="2048" rows="3"></textarea></label>
            <button class="button button-primary" type="submit">Request group creation</button>
          </form>
          <p role="status" aria-live="polite" data-wa-status>${loaded ? `${groups.length} group(s) loaded.` : 'Loading groups...'}</p>
          <div class="print-actions"><button class="button button-secondary" type="button" data-wa-refresh>Reload groups</button>
            <button class="button button-secondary" type="button" data-wa-more ${after ? '' : 'hidden'}>Load more groups</button></div>
          <label class="field-group"><span class="field-label">Group</span><select class="form-control" data-wa-group><option value="">Choose a group</option>${groupOptions()}</select></label>
          <div class="print-actions"><button class="button button-secondary" type="button" data-wa-link>Get invite link</button></div>
          <label class="field-group"><span class="field-label">Invitation link</span><input class="form-control" data-wa-invite-link readonly></label>
          <form data-wa-invite class="settings-stack">
            <label class="field-group"><span class="field-label">WhatsApp numbers with country code</span>
              <textarea class="form-control" name="numbers" rows="3" placeholder="919876543210, 919876543211" required></textarea></label>
            <label class="field-group"><span class="field-label">Other template fields (optional, one per line)</span>
              <textarea class="form-control" name="parameters" rows="2" placeholder="Enter text fields in the order required by your approved template"></textarea></label>
            <label class="field-group"><span class="field-label">Group link position in template</span>
              <input class="form-control" name="groupPosition" type="number" min="1" max="20" value="1" required></label>
            <p>Only send to people who agreed to receive invitations. Meta may charge per message. Acceptance does not mean delivery or that someone has joined.</p>
            <button class="button button-primary" type="submit">Send invitation templates</button>
          </form>
        </div></section>`;
  };
  document.addEventListener('change', (event) => {
    if (event.target.matches('[data-wa-group]')) {
      const link = pageContent.querySelector('[data-wa-invite-link]');
      if (link) link.value = '';
      return;
    }
    if (!event.target.matches('[data-wa-project]') || !window.quoteStudioUtilityToolsAvailable()) return;
    const project = state.projects.find((item) => item.id === event.target.value);
    if (!project) return;
    const form = event.target.closest('form');
    form.elements.subject.value = `${project.name} - La Casa Interiors`.slice(0, 128);
    form.elements.description.value = `Coordination and updates for ${project.name} by La Casa Interiors.`;
  });
  document.addEventListener('click', (event) => {
    const refreshButton = event.target.closest('[data-wa-refresh]');
    const moreButton = event.target.closest('[data-wa-more]');
    if ((refreshButton || moreButton) && window.quoteStudioUtilityToolsAvailable()) {
      void refresh(!!moreButton);
      return;
    }
    const linkButton = event.target.closest('[data-wa-link]');
    if (!linkButton || !window.quoteStudioUtilityToolsAvailable() || !secure()) return;
    const groupId = pageContent.querySelector('[data-wa-group]')?.value;
    if (!groups.some((group) => group.id === groupId)) return notice('Choose a group from the loaded list.');
    const requestOwner = identity(), requestSession = sessionVersion();
    linkButton.disabled = true;
    void (async () => {
      try {
        const result = await client.whatsAppGroups({action:'link',groupId});
        if (!active(requestOwner, requestSession)) return;
        if (pageContent.querySelector('[data-wa-group]')?.value !== groupId) return;
        if (typeof result?.link !== 'string' || !/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+$/.test(result.link)) {
          throw new Error('WhatsApp returned an invalid invitation link.');
        }
        pageContent.querySelector('[data-wa-invite-link]').value = result.link;
        notice('Invitation link loaded. Copy it only to people who should join this group.');
      } catch (error) {
        if (active(requestOwner, requestSession)) notice(error instanceof Error ? error.message : 'The invitation link could not be loaded.');
      } finally { linkButton.disabled = false; }
    })();
  });
  document.addEventListener('submit', (event) => {
    const form = event.target;
    const create = form.matches('[data-wa-create]'), invite = form.matches('[data-wa-invite]');
    if (!create && !invite) return;
    event.preventDefault();
    if (!window.quoteStudioUtilityToolsAvailable() || !secure()) return notice('Use HTTPS and a real-workspace Admin account.');
    const values = new FormData(form), requestOwner = identity(), requestSession = sessionVersion();
    const button = form.querySelector('button[type="submit"]');
    if (create) {
      if (creating) return;
      const subject = String(values.get('subject') || '').trim(), description = String(values.get('description') || '');
      if (!subject || [...subject].length > 128 || [...description].length > 2048) return notice('Enter a valid group name and description.');
      if (!window.confirm('Request this WhatsApp group? It may take time to appear. Check the group list before retrying to avoid duplicates.')) return;
      creating = true;
      button.disabled = true;
      void (async () => {
        try {
          const result = await client.whatsAppGroups({action:'create',subject,description});
          if (!active(requestOwner, requestSession)) return;
          if (result?.accepted !== true) throw new Error('WhatsApp did not confirm the creation request. Check the group list before retrying.');
          notice('Creation requested. Reload groups after WhatsApp processes it; do not retry until you have checked the list.');
        } catch (error) {
          if (active(requestOwner, requestSession)) notice(error instanceof Error ? error.message : 'Group creation was not confirmed. Check the list before retrying.');
        } finally { creating = false; button.disabled = false; }
      })();
      return;
    }
    if (inviting) return;
    const groupId = pageContent.querySelector('[data-wa-group]')?.value;
    const numbers = String(values.get('numbers') || '').split(/[\s,;]+/).filter(Boolean).map((value) => value.replace(/^\+/, ''));
    const parameters = String(values.get('parameters') || '').split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
    const groupPosition = Number(values.get('groupPosition') || 1);
    if (!groups.some((group) => group.id === groupId)) return notice('Choose a group from the loaded list.');
    if (!numbers.length || numbers.length > 8 || numbers.some((value) => !/^[1-9][0-9]{7,14}$/.test(value))
      || new Set(numbers).size !== numbers.length) return notice('Enter 1-8 distinct WhatsApp numbers with country codes, using digits only.');
    if (parameters.length > 19 || parameters.some((value) => [...value].length > 1024)
      || !Number.isInteger(groupPosition) || groupPosition < 1 || groupPosition > parameters.length + 1) {
      return notice('Check the template text fields and the group-link position.');
    }
    if (numbers.some((number) => attempted.has(`${groupId}:${number}`))) {
      return notice('An invitation was already attempted for one of these numbers. Check WhatsApp before retrying; reload this page only after reviewing its status.');
    }
    if (!window.confirm(`Send WhatsApp invitation templates to ${numbers.length} number(s)? Confirm that each person has agreed to receive them.`)) return;
    inviting = true;
    button.disabled = true;
    void (async () => {
      let accepted = 0, currentNumber = '';
      try {
        for (const number of numbers) {
          currentNumber = number;
          attempted.add(`${groupId}:${number}`);
          const result = await client.whatsAppGroups({action:'invite',groupId,number,parameters,groupPosition});
          if (!active(requestOwner, requestSession)) return;
          if (result?.accepted !== true) throw new Error('WhatsApp did not confirm the invitation. Check its status before retrying.');
          accepted++;
          notice(`${accepted} of ${numbers.length} invitation request(s) accepted. Acceptance does not confirm delivery or joining.`);
        }
      } catch (error) {
        if (active(requestOwner, requestSession)) notice(`${accepted} invitation request(s) confirmed accepted. The request to ${currentNumber} was not confirmed; remaining requests stopped. ${error instanceof Error ? error.message : 'Check WhatsApp before retrying.'}`);
      } finally { inviting = false; button.disabled = false; }
    })();
  });
};

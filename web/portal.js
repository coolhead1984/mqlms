'use strict';

(async () => {
  const status = document.getElementById('status');
  try {
    const config = window.QUOTE_STUDIO_WEB_CONFIG;
    const token = window.location.hash.slice(1);
    if (window.location.protocol !== 'https:' && !(window.location.protocol === 'http:'
      && ['localhost','127.0.0.1','[::1]'].includes(window.location.hostname))) {
      throw new Error('Open this private project link using HTTPS.');
    }
    if (!/^[0-9a-f]{64}$/.test(token)) throw new Error('This project link is invalid or has been revoked.');
    if (!config || typeof config.url !== 'string' || typeof config.key !== 'string') {
      throw new Error('The project portal is not configured. Contact the studio.');
    }
    let response;
    try {
      response = await fetch(`${config.url}/rest/v1/rpc/quote_studio_portal_customer`, {
        method:'POST', headers:{apikey:config.key, 'Content-Type':'application/json'},
        body:JSON.stringify({p_token:token}), cache:'no-store', signal:AbortSignal.timeout(20000)
      });
    } catch (error) {
      throw new Error('The project portal could not be reached. Check your connection and try again.', {cause:error});
    }
    if (response.status === 401 || response.status === 403) throw new Error('This project link is invalid or has been revoked.');
    if (!response.ok) throw new Error('The project portal is temporarily unavailable. Please try again later.');
    const data = await response.json();
    if (!data || typeof data.projectName !== 'string' || !data.projectName.trim()
      || typeof data.clientName !== 'string' || typeof data.companyName !== 'string'
      || typeof data.update !== 'string' || typeof data.reminderMessage !== 'string'
      || typeof data.reminderAmount !== 'number' || !Number.isFinite(data.reminderAmount) || data.reminderAmount < 0
      || !Array.isArray(data.updates) || data.updates.some((entry) => !entry || typeof entry.message !== 'string'
        || typeof entry.createdAt !== 'string' || !Number.isFinite(Date.parse(entry.createdAt)))) {
      throw new Error('The project information is unavailable. Please contact the studio.');
    }
    const progress = data.progress ?? [];
    if (!Array.isArray(progress) || progress.some((entry) => !entry || typeof entry.date !== 'string'
      || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date) || typeof entry.milestone !== 'string'
      || typeof entry.workPercent !== 'number' || !Number.isFinite(entry.workPercent)
      || entry.workPercent < 0 || entry.workPercent > 100)) {
      throw new Error('The project information is unavailable. Please contact the studio.');
    }
    const amount = data.reminderAmount;
    let formattedAmount = '';
    if (amount > 0) {
      if (typeof data.currency !== 'string' || !/^[A-Z]{3}$/.test(data.currency)) {
        throw new Error('The payment currency is unavailable. Please contact the studio.');
      }
      formattedAmount = new Intl.NumberFormat(undefined, {style:'currency',currency:data.currency}).format(amount);
    }
    document.getElementById('projectName').textContent = data.projectName;
    document.getElementById('greeting').textContent = `Hello${data.clientName ? ` ${data.clientName}` : ''}, welcome to your project updates${data.companyName ? ` from ${data.companyName}` : ''}.`;
    document.getElementById('update').textContent = data.update || 'No project update has been posted yet.';
    const updates = document.getElementById('updates');
    if (!data.updates.length) updates.textContent = 'No site updates have been posted yet.';
    for (const entry of data.updates) {
      const article = document.createElement('article');
      const date = document.createElement('strong');
      const message = document.createElement('p');
      date.textContent = new Date(entry.createdAt).toLocaleDateString();
      message.textContent = entry.message;
      article.append(date, message);
      updates.append(article);
    }
    document.getElementById('reminderMessage').textContent = data.reminderMessage;
    document.getElementById('reminderAmount').textContent = formattedAmount;
    document.getElementById('reminder').hidden = !data.reminderMessage && amount === 0;
    if (progress.length) {
      const formatDate = (date) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(); };
      const percent = (value) => `${Math.round(value * 100) / 100}%`;
      const latest = progress[progress.length - 1];
      document.getElementById('progressCurrent').textContent = latest.milestone
        ? `${latest.milestone} · ${percent(latest.workPercent)} complete` : `${percent(latest.workPercent)} complete`;
      const bar = document.getElementById('progressBar');
      bar.value = latest.workPercent;
      bar.textContent = percent(latest.workPercent);
      bar.hidden = false;
      const history = document.getElementById('progressHistory');
      for (const entry of [...progress].reverse()) {
        const item = document.createElement('li'), stage = document.createElement('span'), date = document.createElement('time');
        stage.textContent = `${entry.milestone || 'Progress update'} · ${percent(entry.workPercent)}`;
        date.dateTime = entry.date;
        date.textContent = formatDate(entry.date);
        item.append(stage, date);
        history.append(item);
      }
      document.getElementById('progressSection').hidden = false;
    }
    document.getElementById('content').hidden = false;
    status.hidden = true;
    const photoStatus = document.getElementById('photoStatus'), documentStatus = document.getElementById('documentStatus');
    const loadFiles = async () => {
      try {
        const listing = await fetch(`${config.url}/rest/v1/rpc/quote_studio_portal_customer_files`, {
          method:'POST', headers:{apikey:config.key, 'Content-Type':'application/json'},
          body:JSON.stringify({p_token:token}), cache:'no-store', signal:AbortSignal.timeout(20000)
        });
        if (listing.status === 401 || listing.status === 403) throw new Error('This project link is invalid or has been revoked.');
        if (!listing.ok) throw new Error('Project files are temporarily unavailable. Please try again later.');
        const files = await listing.json();
        const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
        if (!Array.isArray(files) || files.some((file) => !file || !uuid.test(file.id) || typeof file.name !== 'string'
          || !['photo','document'].includes(file.kind) || typeof file.mimeType !== 'string'
          || (file.kind === 'photo' && !['image/jpeg','image/png','image/webp'].includes(file.mimeType))
          || !Number.isSafeInteger(file.size) || file.size < 1 || file.size > 20000000
          || (file.category !== null && typeof file.category !== 'string')
          || typeof file.createdAt !== 'string' || !Number.isFinite(Date.parse(file.createdAt)))) {
          throw new Error('The project file list is invalid. Please contact the studio.');
        }
        const photos = files.filter((file) => file.kind === 'photo');
        const documents = files.filter((file) => file.kind === 'document');
        photoStatus.textContent = photos.length ? '' : 'No site photos have been shared yet.';
        documentStatus.textContent = documents.length ? '' : 'No documents have been shared yet.';
        const objectUrls = [];
        window.addEventListener('pagehide', (event) => {
          if (!event.persisted) objectUrls.forEach((url) => URL.revokeObjectURL(url));
        });
        const fileBlobCache = new Map();
        const getFile = async (file) => {
          if (fileBlobCache.has(file.id)) return fileBlobCache.get(file.id);
          const result = await fetch(`${config.url}/functions/v1/portal-files`, {
            method:'POST', headers:{apikey:config.key, 'Content-Type':'application/json'},
            body:JSON.stringify({action:'customer-download',id:file.id,token}),
            cache:'no-store', signal:AbortSignal.timeout(180000)
          });
          if (result.status === 401 || result.status === 403) throw new Error('This file or project link is no longer available.');
          if (!result.ok) throw new Error('This file could not be opened. Please try again later.');
          const blob = await result.blob();
          if (blob.size !== file.size) throw new Error('This file could not be opened completely.');
          fileBlobCache.set(file.id, blob);
          if (fileBlobCache.size > 30) fileBlobCache.delete(fileBlobCache.keys().next().value);
          return blob;
        };
        let observer;
        if (typeof IntersectionObserver !== 'undefined') {
          observer = new IntersectionObserver((entries) => {
            for (const entry of entries) if (entry.isIntersecting) {
              observer.unobserve(entry.target);
              void entry.target.loadProjectPhoto();
            }
          }, {rootMargin:'300px'});
        }
        for (const file of photos) {
          const figure = document.createElement('figure'), image = document.createElement('img');
          const caption = document.createElement('figcaption'), message = document.createElement('p');
          const retry = document.createElement('button');
          image.alt = file.category ? `${file.category}: ${file.name}` : file.name;
          caption.textContent = `${file.category || 'Site photo'} · ${new Date(file.createdAt).toLocaleDateString()}`;
          retry.textContent = 'Retry photo';
          retry.type = 'button';
          retry.hidden = true;
          let loaded = false, loading = false;
          const loadPhoto = async () => {
            if (loaded || loading) return;
            loading = true;
            retry.hidden = true;
            message.textContent = 'Loading photo...';
            try {
              const blob = await getFile(file);
              const url = URL.createObjectURL(new Blob([blob], {type:file.mimeType}));
              objectUrls.push(url);
              image.src = url;
              loaded = true;
              message.textContent = '';
            } catch (error) {
              message.textContent = error instanceof Error ? error.message : 'This photo could not be opened.';
              retry.hidden = false;
            } finally { loading = false; }
          };
          retry.addEventListener('click', () => void loadPhoto());
          figure.append(image, caption, message, retry);
          document.getElementById('photos').append(figure);
          figure.loadProjectPhoto = loadPhoto;
          if (observer) observer.observe(figure);
          else void loadPhoto();
        }
        for (const file of documents) {
          const article = document.createElement('article'), name = document.createElement('strong');
          const button = document.createElement('button'), message = document.createElement('p');
          name.textContent = file.name;
          button.type = 'button';
          button.textContent = 'Download';
          button.addEventListener('click', () => {
            button.disabled = true;
            message.textContent = 'Preparing download...';
            void (async () => {
              try {
                const blob = await getFile(file);
                const url = URL.createObjectURL(blob), link = document.createElement('a');
                objectUrls.push(url);
                link.href = url;
                link.download = file.name;
                link.click();
                message.textContent = '';
              } catch (error) {
                message.textContent = error instanceof Error ? error.message : 'This document could not be downloaded.';
              } finally { button.disabled = false; }
            })();
          });
          article.append(name, button, message);
          document.getElementById('documents').append(article);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Project files could not be loaded.';
        photoStatus.textContent = message;
        documentStatus.textContent = message;
      }
    };
    void loadFiles();
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'The project portal could not be opened.';
    status.setAttribute('role', 'alert');
  }
})();

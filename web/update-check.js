'use strict';

(function installUpdateCheck(global) {
  const doc = global.document;
  const current = doc && doc.querySelector('meta[name="quote-studio-version"]')?.content;
  if (!current || !global.fetch) return;

  const reloadKey = 'quoteStudio.updateReload';
  const location = global.location;
  const params = new URLSearchParams(location.search);
  if (params.has('v')) {
    params.delete('v');
    const query = params.toString();
    global.history?.replaceState(global.history.state, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash}`);
  }

  if (global.navigator?.serviceWorker?.getRegistrations) {
    global.navigator.serviceWorker.getRegistrations()
      .then((registrations) => registrations.forEach((registration) => registration.unregister()))
      .catch(() => {});
  }

  async function latestVersion() {
    const response = await global.fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) return '';
    return String((await response.json()).version || '');
  }

  // A distinct ?v= query bypasses any edge copy of the old page.
  function loadVersion(version) {
    const next = new URLSearchParams(location.search);
    next.set('v', version);
    location.replace(`${location.pathname}?${next}${location.hash}`);
  }

  function showBanner(version) {
    if (doc.getElementById('appUpdateBanner')) return;
    const banner = doc.createElement('div');
    banner.id = 'appUpdateBanner';
    banner.className = 'app-update-banner';
    banner.setAttribute('role', 'status');
    banner.textContent = 'A new version of NEXORA is available. ';
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'button button-primary button-small';
    button.textContent = 'Reload now';
    button.addEventListener('click', () => loadVersion(version));
    banner.append(button);
    doc.body.append(banner);
  }

  let lastCheckAt = 0;

  async function check(onStartup) {
    const now = Date.now();
    if (!onStartup && now - lastCheckAt < 5 * 60 * 1000) return;
    lastCheckAt = now;
    try {
      const latest = await latestVersion();
      if (!latest || latest === current) {
        global.sessionStorage?.removeItem(reloadKey);
        return;
      }
      if (onStartup && global.sessionStorage?.getItem(reloadKey) !== latest) {
        global.sessionStorage?.setItem(reloadKey, latest);
        loadVersion(latest);
        return;
      }
      showBanner(latest);
    } catch {
      // Offline or blocked; the next check will try again.
    }
  }

  check(true);
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'visible') check(false);
  });
  global.setInterval(() => check(false), 10 * 60 * 1000);
})(window);

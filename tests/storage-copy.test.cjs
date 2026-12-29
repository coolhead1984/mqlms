'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

function contextFor(mode) {
  const elements = new Map();
  const element = () => ({
    classList: { toggle() {}, add() {}, remove() {} },
    lastChild: {}, innerHTML: '', textContent: '', querySelector: () => null, querySelectorAll: () => [], setAttribute() {}
  });
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key)
  };
  const document = {
    body: { ...element(), prepend() {} },
    createElement: element,
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}
  };
  const context = vm.createContext({
    document, navigator: { onLine: true }, localStorage: storage, sessionStorage: storage,
    addEventListener() {}, setTimeout() {}, clearTimeout() {}, confirm: () => true,
    console, URL
  });
  context.window = context;
  if (mode === 'demo') vm.runInContext(fs.readFileSync(path.join(root, 'web', 'demo.js'), 'utf8'), context);
  if (mode === 'web') {
    context.quoteStudioWebEnabled = true;
    context.QUOTE_STUDIO_WEB_CONFIG = { url: 'https://project.example' };
  }
  vm.runInContext(fs.readFileSync(path.join(root, 'app.js'), 'utf8'), context);
  return { context, elements };
}

test('NEXORA branding is shown on desktop, mobile and installed app without changing the logo', () => {
  const shell = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  assert.match(shell, /<title>NEXORA<\/title>/);
  assert.match(shell, /name="apple-mobile-web-app-title" content="NEXORA"/);
  assert.match(shell, /class="brand-logo" src="assets\/la-casa-logo\.png"/);
  assert.match(shell, /class="brand-caption">NEXORA</);
  assert.equal(manifest.name, 'NEXORA');
  assert.equal(manifest.short_name, 'NEXORA');
  const { context } = contextFor('desktop');
  assert.match(vm.runInContext('renderCloudAccess()', context), /class="eyebrow">NEXORA</);
  assert.match(vm.runInContext('renderPhoneMoreMenu()', context), /NEXORA · More/);
});

test('settings and ledger copy describe the actual storage mode without changing user data', () => {
  for (const mode of ['desktop', 'web', 'demo']) {
    const { context } = contextFor(mode);
    const result = vm.runInContext(`(() => {
      driveHistoryReady = true;
      state.settings.companyName = 'Google Drive Designs';
      settingsPage = 'studio';
      const settings = renderSettings();
      settingsPage = 'templates';
      const templates = renderSettings();
      settingsPage = 'watermarks';
      const watermarks = renderSettings();
      return { settings, templates, watermarks, ledger: renderLedger() };
    })()`, context);
    assert.match(result.settings, /Google Drive Designs/);
    if (mode === 'desktop') {
      assert.match(result.settings, /data-settings-page="drive"/);
      assert.match(result.settings, /Google OAuth/);
      assert.match(result.ledger, /shared Drive file/);
      assert.match(result.templates, /Wait for Drive to finish syncing/);
    } else {
      assert.doesNotMatch(result.settings, /data-settings-page="drive"|Google OAuth|data-action="sync-drive"/);
      assert.doesNotMatch(result.settings.replace('Google Drive Designs', ''), /Google Drive|shared Drive|Drive file/);
      assert.doesNotMatch(result.templates.replace('Google Drive Designs', ''), /Google Drive|Wait for Drive/);
      assert.doesNotMatch(result.watermarks.replace('Google Drive Designs', ''), /Google Drive|shared Drive|Drive workspace/);
      assert.doesNotMatch(result.ledger, /Google Drive|shared Drive/);
      if (mode === 'demo') assert.match(result.settings, /Changes stay in this demo tab/);
      else assert.match(result.settings, /workspace data/);
    }
  }
});

test('demo save status and bookkeeping messages do not imply a cloud connection', () => {
  const { context, elements } = contextFor('demo');
  vm.runInContext(`setDriveStatus('Saved in Google Drive'); showToast('Templates updated. Wait for Google Drive to finish saving.')`, context);
  assert.equal(elements.get('storageStatus').lastChild.textContent, 'Saved in this demo tab');
  assert.equal(elements.get('toast').textContent, 'Templates updated in this demo tab.');
  const notices = vm.runInContext(`(() => {
    driveHistoryReady = false;
    return [renderDocumentTemplateSettings(), renderWatermarkSettings(), renderLedger(), renderAccountingSettings('vendors'), renderCloudAccess()];
  })()`, context);
  for (const notice of notices) assert.doesNotMatch(notice, /Google Drive|connect to Drive/i);
  assert.doesNotMatch(notices[4], /data-action="sync-drive"|OAuth/);
  vm.runInContext(`showToast('Customer Google Drive Designs saved.')`, context);
  assert.equal(elements.get('toast').textContent, 'Customer Google Drive Designs saved.');
});

test('cloud status and save messages use workspace wording without modifying user content', () => {
  const {context,elements} = contextFor('web');
  vm.runInContext("setDriveStatus('Google Drive connection timed out',true); showToast('Templates updated. Wait for Google Drive to finish saving.')",context);
  assert.equal(elements.get('storageStatus').lastChild.textContent,'Cloud workspace connection timed out');
  assert.equal(elements.get('toast').textContent,'Templates updated. Wait for the cloud workspace to finish saving.');
  vm.runInContext("showToast('Customer Google Drive Designs saved.')",context);
  assert.equal(elements.get('toast').textContent,'Customer Google Drive Designs saved.');
});

test('mobile styles do not hide connection statuses, dashboard summaries or file sorting controls', () => {
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.doesNotMatch(css, /\.local-badge\s*\{[^}]*display:\s*none\s*;/);
  assert.doesNotMatch(css, /\.topbar-right:has\(#accountName\[hidden\]\)[^{]*\{[^}]*display:\s*none/);
  assert.doesNotMatch(css, /\.dashboard-compact \.dashboard-stat-(?:quoted|invoiced|catalog)[^{]*\{[^}]*display:\s*none/);
  assert.doesNotMatch(css, /\.dashboard-compact \.page-heading\s*>\s*\.button\s*\{[^}]*display:\s*none/);
  assert.doesNotMatch(css, /\.pf-head\s*>\s*:nth-child\([24]\)[^{]*\{[^}]*display:\s*none/);
});

test('web build produces cloud and isolated demo shells without Drive claims', () => {
  const writes = new Map();
  const copied = [];
  const fakeFs = {
    readFileSync: fs.readFileSync,
    mkdirSync() {},
    copyFileSync: (_source, target) => copied.push(path.basename(target)),
    writeFileSync: (file, content) => writes.set(path.basename(file), content)
  };
  const code = fs.readFileSync(path.join(root, 'web', 'build.cjs'), 'utf8');
  vm.runInNewContext(code, {
    require: (name) => name === 'node:fs' ? fakeFs : name === './client.js' ? require('../web/client.js') : require(name),
    __dirname: path.join(root, 'web'),
    process: { env: { SUPABASE_URL: 'https://project.example', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' } },
    URL, console
  });
  for (const name of ['index.html', 'demo.html']) {
    assert.doesNotMatch(writes.get(name), /Google Drive|GOOGLE DRIVE/);
    assert.match(writes.get(name), /<title>NEXORA<\/title>/);
  }
  assert.equal(JSON.parse(writes.get('manifest.json')).name, 'NEXORA');
  assert.match(writes.get('index.html'), /Sign in required/);
  assert.match(writes.get('index.html'), /web\/bridge\.js[\s\S]*web\/demo\.js[\s\S]*app\.js/);
  assert.match(writes.get('index.html'), /data-nav="site-work"/);
  assert.match(writes.get('index.html'), /web\/site-work\.js/);
  assert.match(writes.get('index.html'), /data-nav="utility-tools"/);
  assert.match(writes.get('index.html'), /web\/utility-tools\.js/);
  assert.match(writes.get('index.html'), /data-nav="whatsapp"[^>]*hidden/);
  assert.match(writes.get('index.html'), /data-nav="reports"[\s\S]*?<\/button>\s*<div class="nav-group" id="utilityNavigation" hidden>[\s\S]*?<span>Utilities<\/span>[\s\S]*?id="utilityNavItems" hidden>\s*<button[^>]*data-nav="inventory"[\s\S]*?<span>Stock Register<\/span>[\s\S]*?data-nav="stock-library"[\s\S]*?<span>Stock item library<\/span>[\s\S]*?data-nav="catalog"[\s\S]*?data-nav="whatsapp"[\s\S]*?data-nav="site-work"[\s\S]*?data-nav="project-files"[\s\S]*?data-nav="utility-tools"[\s\S]*?<\/div>\s*<\/div>\s*<button[^>]*data-nav="settings"/);
  assert.equal(writes.get('index.html').match(/id="utilityNavigation"/g).length, 1);
  assert.match(writes.get('index.html'), /web\/whatsapp\.js[\s\S]*web\/bridge\.js/);
  assert.ok(copied.includes('whatsapp.js'));
  assert.ok(copied.includes('qrcode.js'));
  assert.ok(copied.includes('qrcode-generator.LICENSE.txt'));
  for (const name of ['portal.js','portal.css']) assert.ok(copied.includes(name));
  const version = JSON.parse(writes.get('version.json')).version;
  assert.match(version, /^[0-9a-f]{16}$/);
  for (const name of ['index.html', 'demo.html', 'portal.html']) {
    const page = writes.get(name);
    assert.ok(page.includes(`<meta name="quote-studio-version" content="${version}">`));
    assert.doesNotMatch(page, /<(?:script|link)\b[^>]*\s(?:src|href)="(?:web\/|assets\/)?[\w.-]+\.(?:js|css)"/);
  }
  assert.ok(writes.get('index.html').includes(`<script src="app.js?v=${version}"></script>`));
  assert.ok(writes.get('index.html').includes(`<link rel="stylesheet" href="styles.css?v=${version}">`));
  assert.ok(writes.get('demo.html').includes(`<script src="web/update-check.js?v=${version}"></script>`));
  assert.ok(writes.get('portal.html').includes(`<script src="web/portal.js?v=${version}"></script>`));
  assert.match(writes.get('demo.html'), /Demo tab storage/);
  assert.match(writes.get('demo.html'), /web\/demo\.js/);
});

test('loading shared demo samples does not replace the authenticated web bridge', () => {
  const install = () => {};
  const context = vm.createContext({ window: { quoteStudioWebEnabled: true, installQuoteStudioWeb: install } });
  vm.runInContext(fs.readFileSync(path.join(root, 'web', 'demo.js'), 'utf8'), context);
  assert.equal(context.window.installQuoteStudioWeb, install);
  assert.equal(context.window.quoteStudioDemoEnabled, undefined);
  assert.equal(typeof context.makeDemoData, 'function');
});

test('sample replacement is not offered or executed in the real web workspace', async () => {
  const { context } = contextFor('web');
  const result = await vm.runInContext(`(async () => {
    settingsPage = 'sample';
    driveHistoryReady = true;
    const markup = renderSettings();
    let message = '';
    showToast = (value) => { message = value; };
    await replaceWithSampleData();
    return { markup, message };
  })()`, context);
  assert.doesNotMatch(result.markup, /Replace history with sample data/);
  assert.match(result.message, /only in the demo workspace/);
});

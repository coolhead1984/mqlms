'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { validatePublishableKey } = require('./client.js');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist', 'web-preview');
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_PUBLISHABLE_KEY;

if (!url) throw new Error('SUPABASE_URL is required.');
const endpoint = new URL(url);
if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password
  || endpoint.pathname !== '/' || endpoint.search || endpoint.hash) {
  throw new Error('SUPABASE_URL must be an HTTPS origin.');
}
validatePublishableKey(key);

const original = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const googleScript = /  <script src="https:\/\/accounts\.google\.com\/gsi\/client" async defer><\/script>\r?\n/;
const appScript = '  <script src="app.js"></script>';
const topbarEnd = /        <\/div>\r?\n      <\/header>/;
if (!googleScript.test(original) || !original.includes(appScript) || !topbarEnd.test(original)) {
  throw new Error('The application shell changed; review the web build before deploying.');
}

fs.mkdirSync(path.join(output, 'assets'), { recursive: true });
fs.mkdirSync(path.join(output, 'web'), { recursive: true });

for (const name of ['app.js', 'styles.css']) {
  fs.copyFileSync(path.join(root, name), path.join(output, name));
}
fs.copyFileSync(path.join(__dirname, 'privacy.html'), path.join(output, 'privacy.html'));
fs.copyFileSync(path.join(__dirname, 'portal.html'), path.join(output, 'portal.html'));
for (const name of ['favicon-32.png', 'favicon-48.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png',
  'icon-maskable-512.png', 'la-casa-logo.png', 'html2pdf.bundle.min.js', 'html2pdf.bundle.min.js.LICENSE.txt',
  'qrcode-generator.LICENSE.txt']) {
  fs.copyFileSync(path.join(root, 'assets', name), path.join(output, 'assets', name));
}
fs.copyFileSync(path.join(root, 'node_modules', 'qrcode-generator', 'qrcode.js'), path.join(output, 'assets', 'qrcode.js'));
for (const name of ['access.js', 'client.js', 'bridge.js', 'demo.js', 'users.js', 'site-photos.js', 'site-work.js', 'utility-tools.js', 'portal.js', 'portal.css', 'project-files.js', 'whatsapp.js']) {
  fs.copyFileSync(path.join(__dirname, name), path.join(output, 'web', name));
}

const html = original
  .replace(googleScript, '')
  .replace('Private quotation, invoice, lead and project management with history stored in Google Drive.', 'Private quotation, invoice, lead and project management.')
  .replace('GOOGLE DRIVE HISTORY', 'CLOUD WORKSPACE')
  .replace('Your business history, including accounting entries, is stored in your Google Drive account.', 'Sign in to access your cloud workspace.')
  .replace('Google Drive required', 'Sign in required')
  .replace('        <button class="nav-link" type="button" data-nav="settings"', `        <div class="nav-group" id="utilityNavigation" hidden>
          <button class="nav-link nav-group-toggle" id="utilityNavToggle" type="button" data-action="toggle-utility-nav" aria-expanded="false" aria-controls="utilityNavItems" title="Utility tools">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 6a5 5 0 0 0-7 6L3 16l5 5 4-4a5 5 0 0 0 6-7l-3 3-3-3z"/></svg>
            <span>Utility tools</span>
            <svg class="nav-group-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
          </button>
          <div class="nav-group-items" id="utilityNavItems" hidden>
            <button class="nav-link" type="button" data-nav="whatsapp" title="WhatsApp" hidden>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 18.8z"/></svg>
              <span>WhatsApp</span>
            </button>
            <button class="nav-link" type="button" data-nav="site-work" title="Site work" hidden>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11 12 4l9 7v9H3zM9 20v-6h6v6"/></svg>
              <span>Site work</span>
            </button>
            <button class="nav-link" type="button" data-nav="project-files" title="Project Files" hidden>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
              <span>Project Files</span>
            </button>
            <button class="nav-link" type="button" data-nav="utility-tools" title="WhatsApp groups" hidden>
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"/><path d="M3.5 19v-1a5.5 5.5 0 0 1 11 0v1zM16 5.5a3 3 0 0 1 0 5.8M17 14a4.5 4.5 0 0 1 3.5 4.4v.6h-3"/></svg>
              <span>WhatsApp groups</span>
            </button>
          </div>
        </div>
        <button class="nav-link" type="button" data-nav="settings"`)
  .replace(topbarEnd, '          <button class="button button-secondary button-small" id="webSignOutAction" type="button" data-web-sign-out hidden>Sign out</button>\n        </div>\n      </header>')
  .replace(appScript, [
    '  <script src="web/config.js"></script>',
    '  <script src="web/access.js"></script>',
    '  <script src="web/client.js"></script>',
    '  <script src="web/users.js"></script>',
    '  <script src="web/site-photos.js"></script>',
    '  <script src="web/site-work.js"></script>',
    '  <script src="web/utility-tools.js"></script>',
    '  <script src="web/whatsapp.js"></script>',
    '  <script src="web/project-files.js"></script>',
    '  <script src="web/bridge.js"></script>',
    '  <script src="web/demo.js"></script>',
    '  <script src="assets/qrcode.js"></script>',
    appScript
  ].join('\n'));
fs.writeFileSync(path.join(output, 'index.html'), html);
const demoHtml = original
  .replace(googleScript, '')
  .replace('Private quotation, invoice, lead and project management with history stored in Google Drive.', 'Isolated quotation, invoice, lead and project management demo.')
  .replace('GOOGLE DRIVE HISTORY', 'ISOLATED DEMO')
  .replace('Your business history, including accounting entries, is stored in your Google Drive account.', 'Demo data stays in this browser tab and is removed when the tab is closed.')
  .replace('Google Drive required', 'Demo tab storage')
  .replace(appScript, '  <script src="web/demo.js"></script>\n' + appScript);
fs.writeFileSync(path.join(output, 'demo.html'), demoHtml);

const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
manifest.description = 'Private quotation, invoice, lead and project management.';
fs.writeFileSync(path.join(output, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
const config = JSON.stringify({ url: endpoint.origin, key }).replace(/</g, '\\u003c');
fs.writeFileSync(path.join(output, 'web', 'config.js'), `window.QUOTE_STUDIO_WEB_CONFIG = ${config};\n`);
console.log(`Built web preview in ${output}`);

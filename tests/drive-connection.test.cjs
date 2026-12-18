'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function appContext({ desktop = false } = {}) {
  const element = { classList: { toggle() {}, add() {}, remove() {} }, lastChild: {}, innerHTML: '', querySelectorAll: () => [] };
  const window = { addEventListener() {}, setTimeout() {}, clearTimeout() {}, confirm: () => true };
  if (desktop) window.quoteStudio = { googleDriveAuth: { getAccessToken() {} } };
  const context = vm.createContext({
    document: { getElementById: () => element, querySelectorAll: () => [], addEventListener() {} },
    window,
    navigator: { onLine: true },
    localStorage: { getItem: () => null, setItem() {} },
    URL, console
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8'), context);
  vm.runInContext(`
    showView = () => {};
    setDriveStatus = () => {};
    showToast = () => {};
  `, context);
  return context;
}

test('connection failures persist and escape the Google error on both connection screens', async () => {
  const context = appContext();
  await vm.runInContext(`
    getDriveAccessToken = async () => {
      throw new Error("Error invoking remote method 'quote-studio:drive-access-token': Error: Google denied <access>");
    };
    syncDrive();
  `, context);

  const result = JSON.parse(vm.runInContext(`JSON.stringify({
    error: driveConnectionError,
    cloud: renderCloudAccess(),
    settings: renderSettings()
  })`, context));
  assert.match(result.error, /Google denied <access>/);
  assert.doesNotMatch(result.error, /invoking remote method/);
  for (const html of [result.cloud, result.settings]) {
    assert.match(html, /role="alert"/);
    assert.match(html, /Google denied &lt;access&gt;/);
    assert.doesNotMatch(html, /Google denied <access>/);
  }
});

test('a successful retry clears the previous connection error', async () => {
  const context = appContext();
  await vm.runInContext(`
    driveConnectionError = 'Previous connection failed';
    getDriveAccessToken = async () => 'access-token';
    driveApiRequest = async () => ({ email: 'user@example.test' });
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => null;
    loadDriveBackup = async () => null;
    uploadDriveFile = async () => {};
    clearSyncedInvoiceRecovery = () => {};
    saveState = () => true;
    syncDrive();
  `, context);

  assert.equal(vm.runInContext('driveConnectionError', context), '');
  assert.equal(vm.runInContext('driveHistoryReady', context), true);
  assert.doesNotMatch(vm.runInContext('renderCloudAccess()', context), /Previous connection failed/);
});

test('offline attempts show a persistent actionable error', async () => {
  const context = appContext();
  await vm.runInContext('navigator.onLine = false; syncDrive()', context);
  assert.match(vm.runInContext('renderCloudAccess()', context), /Connect to the internet before opening or saving history/);
});

test('a sign-in timeout remains visible on the connection screen', () => {
  const context = appContext();
  vm.runInContext(`
    window.setTimeout = (callback) => { window.watchdog = callback; return 1; };
    getDriveAccessToken = () => new Promise(() => {});
    syncDrive();
    window.watchdog();
  `, context);
  assert.match(vm.runInContext('renderCloudAccess()', context), /authorization did not return within 2 minutes/);
});

test('missing OAuth client ID displays setup guidance', () => {
  const context = appContext();
  vm.runInContext(`
    const setup = {};
    const input = { focus() { this.focused = true; } };
    document.getElementById = (id) => id === 'cloudSetup' ? setup : input;
    handleAction({ dataset: { action: 'sync-drive' } });
  `, context);
  assert.match(vm.runInContext('renderCloudAccess()', context), /Add the Google OAuth client ID in first-time setup/);
  assert.equal(vm.runInContext('setup.open && input.focused', context), true);
});

test('a rejected client secret opens the desktop secret entry for a retry', async () => {
  const context = appContext({ desktop: true });
  await vm.runInContext(`
    getDriveAccessToken = async () => {
      throw new Error('Google OAuth token request failed: The provided client secret is invalid.');
    };
    syncDrive();
  `, context);

  const html = vm.runInContext('renderCloudAccess()', context);
  assert.match(html, /The provided client secret is invalid/);
  assert.match(html, /id="cloudSetup" open/);
  assert.match(html, /id="cloudClientSecret"/);
});

test('a retry sends the replacement secret to desktop authorization', async () => {
  const context = appContext({ desktop: true });
  const token = await vm.runInContext(`
    globalThis.HTMLInputElement = class HTMLInputElement {};
    const secretInput = new HTMLInputElement();
    secretInput.value = ' replacement-secret ';
    document.getElementById = () => secretInput;
    state.settings.googleDriveClientId = 'test.apps.googleusercontent.com';
    window.quoteStudio.googleDriveAuth.getAccessToken = async (clientId, options) => {
      window.receivedSecret = options.clientSecret;
      return { accessToken: 'access-token', expiresIn: 3600 };
    };
    getDriveAccessToken();
  `, context);

  assert.equal(token, 'access-token');
  assert.equal(vm.runInContext('window.receivedSecret', context), 'replacement-secret');
});

test('desktop saves refresh an expired token without prompting and upload the changes', async () => {
  const context = appContext({ desktop: true });
  await vm.runInContext(`
    globalThis.HTMLInputElement = class HTMLInputElement {};
    state.settings.googleDriveClientId = 'test.apps.googleusercontent.com';
    driveHistoryReady = true;
    driveAccessToken = 'expired-token';
    driveAccessTokenExpiresAt = Date.now() - 1;
    window.quoteStudio.googleDriveAuth.getAccessToken = async (clientId, options) => {
      window.refreshOptions = options;
      return { accessToken: 'refreshed-token', expiresIn: 3600 };
    };
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => null;
    loadDriveBackup = async () => null;
    uploadDriveFile = async (token, folder, name, contents) => {
      window.uploadedToken = token;
      window.uploadedSettings = JSON.parse(contents).settings;
    };
    persistDriveHistory();
  `, context);

  assert.equal(vm.runInContext('window.refreshOptions.allowInteractive', context), false);
  assert.equal(vm.runInContext('window.uploadedToken', context), 'refreshed-token');
  assert.equal(vm.runInContext('window.uploadedSettings.googleDriveClientId', context), 'test.apps.googleusercontent.com');
  assert.equal(vm.runInContext('driveHistoryReady', context), true);
});

test('a failed desktop token renewal preserves changes and shows the reason', async () => {
  const context = appContext({ desktop: true });
  await vm.runInContext(`
    globalThis.HTMLInputElement = class HTMLInputElement {};
    state.settings.googleDriveClientId = 'test.apps.googleusercontent.com';
    state.settings.studioName = 'Unsaved change';
    driveHistoryReady = true;
    driveAccessToken = 'expired-token';
    driveAccessTokenExpiresAt = Date.now() - 1;
    window.setTimeout = (callback) => { callback(); return 1; };
    window.quoteStudio.googleDriveAuth.getAccessToken = async () => {
      throw new Error('Saved Google Drive access was revoked. Connect again.');
    };
    uploadDriveFile = async () => { window.uploaded = true; };
    scheduleDriveSave();
    driveSaveQueue;
  `, context);

  assert.equal(vm.runInContext('state.settings.studioName', context), 'Unsaved change');
  assert.equal(vm.runInContext('driveHistoryReady', context), false);
  assert.equal(vm.runInContext('window.uploaded', context), undefined);
  assert.match(vm.runInContext('renderCloudAccess()', context), /access was revoked/);
});

test('a disconnect during token renewal prevents the pending upload', async () => {
  const context = appContext({ desktop: true });
  vm.runInContext(`
    driveHistoryReady = true;
    driveAccessToken = 'expired-token';
    driveAccessTokenExpiresAt = Date.now() - 1;
    getDriveAccessToken = () => new Promise((resolve) => { window.finishRenewal = resolve; });
    uploadDriveFile = async () => { window.uploaded = true; };
    window.pendingSave = persistDriveHistory();
    navigator.onLine = false;
    driveHistoryReady = false;
    window.finishRenewal('refreshed-token');
  `, context);

  await assert.rejects(vm.runInContext('window.pendingSave', context), /disconnected while renewing access/);
  assert.equal(vm.runInContext('window.uploaded', context), undefined);
});

test('browser saves still require reconnection when the token expires', async () => {
  const context = appContext();
  await vm.runInContext(`
    driveHistoryReady = true;
    driveAccessToken = 'expired-token';
    driveAccessTokenExpiresAt = Date.now() - 1;
    getDriveAccessToken = async () => { window.attemptedRenewal = true; };
    persistDriveHistory();
  `, context);

  assert.equal(vm.runInContext('driveHistoryReady', context), false);
  assert.equal(vm.runInContext('window.attemptedRenewal', context), undefined);
});

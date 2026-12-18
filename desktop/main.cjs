const { app, BrowserWindow, dialog, ipcMain, Menu, safeStorage, shell } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const HOST = '127.0.0.1';
const PORT = 49583;
const APP_URL = `http://${HOST}:${PORT}/`;
const APP_ORIGIN = new URL(APP_URL).origin;
const SERVER_ID = 'LaCasaQuoteStudio/1.0';
const CONTENT_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};
const ROUTES = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/styles.css', 'styles.css'],
  ['/app.js', 'app.js'],
  ['/manifest.json', 'manifest.json'],
  ['/sw.js', 'sw.js'],
  ['/favicon.ico', 'assets/icon.svg'],
  ['/assets/icon.svg', 'assets/icon.svg'],
  ['/assets/la-casa-logo.png', 'assets/la-casa-logo.png'],
  ['/assets/html2pdf.bundle.min.js', 'assets/html2pdf.bundle.min.js']
]);

let server;
let mainWindow;

function setHeaders(response, contentType = 'text/plain; charset=utf-8') {
  response.setHeader('Content-Type', contentType);
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; " +
    'script-src \'self\' https://accounts.google.com/gsi/client; ' +
    'connect-src \'self\' https://www.googleapis.com https://oauth2.googleapis.com https://accounts.google.com; ' +
    'frame-src https://accounts.google.com; form-action \'self\' https://accounts.google.com; ' +
    "manifest-src 'self'; worker-src 'self'");
  response.setHeader('Server', SERVER_ID);
  response.setHeader('Connection', 'close');
}

function sendText(response, statusCode, message) {
  setHeaders(response);
  response.writeHead(statusCode);
  response.end(message);
}

function isGoogleDriveFolderUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      && url.hostname === 'drive.google.com'
      && !url.port
      && !url.username
      && !url.password
      && /^\/drive\/(?:u\/\d+\/)?folders\/[A-Za-z0-9_-]+\/?$/.test(url.pathname);
  } catch {
    return false;
  }
}

function serve(request, response) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD');
    return sendText(response, 405, 'A GET or HEAD request is required.');
  }

  let route;
  try {
    route = decodeURIComponent(new URL(request.url, APP_URL).pathname);
  } catch {
    return sendText(response, 400, 'Invalid request path.');
  }

  const fileName = ROUTES.get(route);
  if (!fileName) return sendText(response, 404, 'Not found.');

  const filePath = path.join(app.getAppPath(), fileName);
  fs.readFile(filePath, (error, body) => {
    if (error) {
      console.error(`Could not read app resource "${fileName}":`, error);
      return sendText(response, 500, 'The application resource could not be loaded.');
    }

    setHeaders(response, CONTENT_TYPES[path.extname(fileName)] || 'application/octet-stream');
    response.writeHead(200, { 'Content-Length': body.length });
    response.end(request.method === 'HEAD' ? undefined : body);
  });
}

async function isQuoteStudioServerRunning() {
  try {
    const response = await fetch(APP_URL, { signal: AbortSignal.timeout(1500) });
    return response.ok &&
      response.headers.get('server') === SERVER_ID &&
      (await response.text()).includes('<title>La Casa | Quote Studio</title>');
  } catch {
    return false;
  }
}

function startServer() {
  return new Promise((resolve, reject) => {
    server = http.createServer(serve);
    server.once('error', async (error) => {
      if (error.code === 'EADDRINUSE' && await isQuoteStudioServerRunning()) {
        server = null;
        return resolve();
      }
      reject(error);
    });
    server.listen(PORT, HOST, resolve);
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 850,
    minHeight: 620,
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    title: 'La Casa Quote Studio',
    ...(process.platform === 'win32'
      ? { icon: path.join(app.getAppPath(), 'assets', 'la-casa.ico') }
      : {}),
    webPreferences: {
      preload: path.join(app.getAppPath(), 'desktop', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const target = new URL(url);
      if (target.origin === APP_ORIGIN || target.origin === 'https://accounts.google.com') {
        return { action: 'allow' };
      }
      if (isGoogleDriveFolderUrl(target.href)) {
        void shell.openExternal(target.href).catch((error) => {
          console.error('Could not open the Google Drive folder:', error);
          if (mainWindow && !mainWindow.isDestroyed()) {
            dialog.showErrorBox(
              'Could not open the Google Drive folder',
              'Check that a default browser is available, then try again.'
            );
          }
        });
      }
      return { action: 'deny' };
    } catch {
      return { action: 'deny' };
    }
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    try {
      if (new URL(url).origin !== APP_ORIGIN) event.preventDefault();
    } catch {
      event.preventDefault();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(APP_URL).catch((error) => {
    console.error('Could not open Quote Studio:', error);
    dialog.showErrorBox(
      'Quote Studio could not open',
      'The app window could not load. Close other Quote Studio instances and try again.'
    );
    app.quit();
  });
}

function makePdfFileName(details) {
  const documentType = ['Project payment statement', 'Invoice payment statement', 'Payslip'].includes(details?.documentType)
    ? details.documentType
    : details?.documentType === 'Invoice' ? 'Invoice' : 'Quote';
  const quoteNumber = typeof details?.number === 'string' ? details.number : '';
  const clientName = typeof details?.clientName === 'string' ? details.clientName : '';
  const safePart = (value) => value
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/[. ]+$/g, '')
    .trim()
    .slice(0, 80);
  const name = [documentType, safePart(quoteNumber), safePart(clientName)].filter(Boolean).join(' - ');
  return `${name || 'Quote'}.pdf`;
}

function createPdfPreview(filePath) {
  const previewWindow = new BrowserWindow({
    width: 1000,
    height: 850,
    minWidth: 700,
    minHeight: 600,
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    title: path.basename(filePath),
    parent: mainWindow,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  previewWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  return previewWindow.loadURL(pathToFileURL(filePath).href).catch((error) => {
    if (!previewWindow.isDestroyed()) previewWindow.close();
    throw error;
  });
}

function googleDriveAuthFile() {
  return path.join(app.getPath('userData'), 'google-drive-auth.json');
}

function googleDriveClientIdFile() {
  return path.join(app.getPath('userData'), 'google-drive-client-id.txt');
}

async function saveSavedGoogleDriveClientId(clientId) {
  if (typeof clientId !== 'string' || !clientId) return;
  await fs.promises.mkdir(app.getPath('userData'), { recursive: true });
  await fs.promises.writeFile(googleDriveClientIdFile(), clientId, {
    encoding: 'utf8',
    mode: 0o600
  });
}

async function loadSavedGoogleDriveClientId() {
  try {
    const clientId = (await fs.promises.readFile(googleDriveClientIdFile(), 'utf8')).trim();
    return /^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId) ? clientId : null;
  } catch {
    try {
      const saved = JSON.parse(await fs.promises.readFile(googleDriveAuthFile(), 'utf8'));
      return saved.version === 1 && typeof saved.clientId === 'string'
        ? saved.clientId
        : null;
    } catch {
      return null;
    }
  }
}

async function loadGoogleRefreshToken(clientId) {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('Secure credential storage is unavailable on this computer. Google Drive auto-connect cannot be enabled.');
  }

  let saved;
  try {
    saved = JSON.parse(await fs.promises.readFile(googleDriveAuthFile(), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    if (error instanceof SyntaxError) {
      throw new Error('Saved Google Drive authorization is unreadable. Use Connect Google Drive to authorize again.');
    }
    throw error;
  }

  if (saved.version !== 1 || typeof saved.clientId !== 'string') {
    throw new Error('Saved Google Drive authorization is invalid. Use Connect Google Drive to authorize again.');
  }
  if (saved.clientId !== clientId || typeof saved.encryptedRefreshToken !== 'string') return null;

  try {
    return safeStorage.decryptString(Buffer.from(saved.encryptedRefreshToken, 'base64'));
  } catch {
    throw new Error('Saved Google Drive authorization could not be decrypted. Use Connect Google Drive to authorize again.');
  }
}

async function loadGoogleClientSecret(clientId) {
  let saved;
  try {
    saved = JSON.parse(await fs.promises.readFile(googleDriveAuthFile(), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return '';
    if (error instanceof SyntaxError) {
      throw new Error('Saved Google Drive authorization is unreadable. Connect again to authorize your account.');
    }
    throw error;
  }
  if (saved.version !== 1 || saved.clientId !== clientId || typeof saved.encryptedClientSecret !== 'string') return '';

  try {
    return safeStorage.decryptString(Buffer.from(saved.encryptedClientSecret, 'base64'));
  } catch {
    throw new Error('Saved Google OAuth client secret could not be decrypted. Enter it again to reconnect.');
  }
}

async function saveGoogleClientSecret(clientId, clientSecret) {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('Secure credential storage is unavailable on this computer. The OAuth client secret was not saved.');
  }

  let saved = { version: 1, clientId };
  try {
    const existing = JSON.parse(await fs.promises.readFile(googleDriveAuthFile(), 'utf8'));
    if (existing.version === 1 && existing.clientId === clientId) saved = existing;
  } catch (error) {
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
  }

  saved.encryptedClientSecret = safeStorage.encryptString(clientSecret).toString('base64');
  const authFile = googleDriveAuthFile();
  await fs.promises.mkdir(path.dirname(authFile), { recursive: true });
  await fs.promises.writeFile(authFile, JSON.stringify(saved), { encoding: 'utf8', mode: 0o600 });
}

async function saveGoogleRefreshToken(clientId, refreshToken) {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('Secure credential storage is unavailable on this computer. Google Drive authorization was not saved.');
  }
  const encryptedRefreshToken = safeStorage.encryptString(refreshToken).toString('base64');
  const authFile = googleDriveAuthFile();
  let encryptedClientSecret = '';
  try {
    const saved = JSON.parse(await fs.promises.readFile(authFile, 'utf8'));
    if (saved.version === 1 && saved.clientId === clientId && typeof saved.encryptedClientSecret === 'string') {
      encryptedClientSecret = saved.encryptedClientSecret;
    }
  } catch (error) {
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
  }
  await fs.promises.mkdir(path.dirname(authFile), { recursive: true });
  await fs.promises.writeFile(
    authFile,
    JSON.stringify({
      version: 1,
      clientId,
      ...(encryptedClientSecret ? { encryptedClientSecret } : {}),
      encryptedRefreshToken
    }),
    { encoding: 'utf8', mode: 0o600 }
  );
}

async function requestGoogleOAuthToken(parameters) {
  let response;
  try {
    response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(parameters),
      signal: AbortSignal.timeout(20000)
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new Error('Google OAuth timed out. Check the internet connection and try again.');
    }
    throw error;
  }
  const body = await response.text();
  let result;
  try {
    result = JSON.parse(body);
  } catch {
    throw new Error(`Google OAuth returned an invalid response (${response.status}).`);
  }
  if (!response.ok) {
    const detail = result.error_description || result.error || response.statusText;
    const message = /client_secret.{0,30}missing/i.test(detail)
      ? 'Google requires a client secret for this OAuth client. Enter its OAuth client secret in Quote Studio to connect; it will be encrypted on this computer.'
      : `Google OAuth token request failed: ${detail}`;
    const error = new Error(message);
    error.oauthError = result.error;
    throw error;
  }
  return result;
}

async function authorizeGoogleDrive(clientId, clientSecret) {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('Secure credential storage is unavailable on this computer. Google Drive authorization cannot be saved.');
  }

  const state = crypto.randomBytes(24).toString('base64url');
  const codeVerifier = crypto.randomBytes(48).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const callbackServer = http.createServer();
  let resolveCode;
  let rejectCode;
  let settled = false;
  const authorizationCode = new Promise((resolve, reject) => {
    resolveCode = resolve;
    rejectCode = reject;
  });
  const finish = (error, code) => {
    if (settled) return;
    settled = true;
    if (error) rejectCode(error);
    else resolveCode(code);
  };

  callbackServer.on('request', (request, response) => {
    if (request.method !== 'GET') {
      response.writeHead(405, { Allow: 'GET' });
      response.end();
      return;
    }

    let callbackUrl;
    try {
      callbackUrl = new URL(request.url, 'http://127.0.0.1');
    } catch {
      response.writeHead(400);
      response.end();
      return;
    }
    if (callbackUrl.pathname !== '/') {
      response.writeHead(404);
      response.end();
      return;
    }
    if (callbackUrl.searchParams.get('state') !== state) {
      response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Invalid Google authorization response.');
      return;
    }

    const authorizationError = callbackUrl.searchParams.get('error');
    const authorizationErrorDescription = callbackUrl.searchParams.get('error_description');
    const code = callbackUrl.searchParams.get('code');
    if (authorizationError || !code) {
      response.writeHead(400, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'"
      });
      response.end('<!doctype html><title>Google Drive authorization</title><p>Authorization was not completed. Return to Quote Studio and try again.</p>');
      finish(new Error(`Google authorization failed: ${authorizationErrorDescription || authorizationError || 'no authorization code was returned'}`));
      return;
    }

    response.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'"
    });
    response.end('<!doctype html><title>Quote Studio</title><p>Google Drive authorization received. You can return to Quote Studio.</p>');
    finish(null, code);
  });

  let timeout;
  try {
    const port = await new Promise((resolve, reject) => {
      callbackServer.once('error', reject);
      callbackServer.listen(0, '127.0.0.1', () => resolve(callbackServer.address().port));
    });
    const redirectUri = `http://127.0.0.1:${port}`;
    timeout = setTimeout(() => finish(new Error('Google sign-in timed out. Connect again to retry.')), 180000);
    const authorizationUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authorizationUrl.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email',
      access_type: 'offline',
      prompt: 'consent select_account',
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      state
    });
    await shell.openExternal(authorizationUrl.toString());
    const code = await authorizationCode;
    const tokens = await requestGoogleOAuthToken({
      client_id: clientId,
      code,
      code_verifier: codeVerifier,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
      ...(clientSecret ? { client_secret: clientSecret } : {})
    });
    if (!tokens.access_token || !tokens.refresh_token) {
      throw new Error('Google did not return the access and refresh tokens required for secure auto-connect.');
    }
    await saveGoogleRefreshToken(clientId, tokens.refresh_token);
    return tokens;
  } finally {
    clearTimeout(timeout);
    if (callbackServer.listening) {
      await new Promise((resolve) => callbackServer.close(resolve));
    }
  }
}

async function getGoogleDriveAccessToken(clientId, { forceAccountChooser, allowInteractive, clientSecret }) {
  if (!/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
    throw new Error('The Google OAuth Desktop Client ID format is invalid. It should end in .apps.googleusercontent.com.');
  }
  if (typeof clientSecret === 'string' && clientSecret.trim()) {
    await saveGoogleClientSecret(clientId, clientSecret.trim());
  }
  const savedClientSecret = typeof clientSecret === 'string' && clientSecret.trim()
    ? clientSecret.trim()
    : await loadGoogleClientSecret(clientId);
  if (forceAccountChooser) return authorizeGoogleDrive(clientId, savedClientSecret);

  const refreshToken = await loadGoogleRefreshToken(clientId);
  if (refreshToken) {
    try {
      const tokens = await requestGoogleOAuthToken({
        client_id: clientId,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
        ...(savedClientSecret ? { client_secret: savedClientSecret } : {})
      });
      if (!tokens.access_token) throw new Error('Google did not return an access token while refreshing Drive access.');
      return tokens;
    } catch (error) {
      if (error.oauthError !== 'invalid_grant') throw error;
      if (!allowInteractive) {
        throw new Error('Saved Google Drive access has expired or was revoked. Connect again to authorize your account.');
      }
    }
  }

  if (!allowInteractive) return null;
  return authorizeGoogleDrive(clientId, savedClientSecret);
}

ipcMain.handle('quote-studio:drive-access-token', async (event, clientId, options = {}) => {
  let senderOrigin;
  try {
    senderOrigin = new URL(event.senderFrame.url).origin;
  } catch {
    throw new Error('Google Drive authorization is only available from the Quote Studio window.');
  }
  if (!mainWindow
    || mainWindow.isDestroyed()
    || event.sender !== mainWindow.webContents
    || senderOrigin !== APP_ORIGIN) {
    throw new Error('Google Drive authorization is only available from the Quote Studio window.');
  }
  if (typeof clientId !== 'string') throw new Error('A Google OAuth Desktop Client ID is required.');
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new Error('Google Drive authorization options are invalid.');
  }
  if (options.clientSecret !== undefined
    && (typeof options.clientSecret !== 'string' || options.clientSecret.length > 1024)) {
    throw new Error('The Google OAuth client secret is invalid.');
  }

  const tokens = await getGoogleDriveAccessToken(clientId, {
    forceAccountChooser: options.forceAccountChooser === true,
    allowInteractive: options.allowInteractive === true,
    clientSecret: options.clientSecret
  });
  return tokens
    ? { accessToken: tokens.access_token, expiresIn: Number(tokens.expires_in) || 3600 }
    : null;
});

ipcMain.handle('quote-studio:saved-drive-client-id', async (event) => {
  let senderOrigin;
  try {
    senderOrigin = new URL(event.senderFrame.url).origin;
  } catch {
    return null;
  }
  if (!mainWindow
    || mainWindow.isDestroyed()
    || event.sender !== mainWindow.webContents
    || senderOrigin !== APP_ORIGIN) {
    return null;
  }

  return loadSavedGoogleDriveClientId();
});

ipcMain.handle('quote-studio:save-drive-client-id', async (event, clientId) => {
  let senderOrigin;
  try {
    senderOrigin = new URL(event.senderFrame.url).origin;
  } catch {
    return false;
  }
  if (!mainWindow
    || mainWindow.isDestroyed()
    || event.sender !== mainWindow.webContents
    || senderOrigin !== APP_ORIGIN
    || typeof clientId !== 'string') {
    return false;
  }
  await saveSavedGoogleDriveClientId(clientId);
  return true;
});

ipcMain.handle('quote-studio:export-pdf', async (event, details, pdfData) => {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
    throw new Error('PDF export is only available from the Quote Studio window.');
  }
  if (!(pdfData instanceof ArrayBuffer) || pdfData.byteLength < 8
    || Buffer.from(pdfData, 0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('The rendered PDF is invalid. Try exporting again.');
  }

  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    title: details?.documentType === 'Payslip'
      ? 'Export payslip as PDF'
      : ['Project payment statement', 'Invoice payment statement'].includes(details?.documentType)
      ? 'Export payment statement as PDF'
      : details?.documentType === 'Invoice' ? 'Export invoice as PDF' : 'Export quotation as PDF',
    defaultPath: path.join(app.getPath('documents'), makePdfFileName(details)),
    buttonLabel: 'Export PDF',
    filters: [{ name: 'PDF document', extensions: ['pdf'] }]
  });
  if (canceled || !filePath) return { canceled: true };

  await fs.promises.writeFile(filePath, Buffer.from(pdfData));

  try {
    await createPdfPreview(filePath);
    return { canceled: false, opened: true, fileName: path.basename(filePath) };
  } catch (error) {
    console.error('PDF was saved but its preview could not be opened:', error);
    return { canceled: false, opened: false, fileName: path.basename(filePath) };
  }
});

const hasInstanceLock = app.requestSingleInstanceLock();
if (!hasInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    try {
      await startServer();
      createWindow();
    } catch (error) {
      console.error('Could not start the Quote Studio server:', error);
      dialog.showErrorBox(
        'Quote Studio could not start',
        `The local app server could not start on 127.0.0.1:${PORT}. Close other apps using that port and try again.`
      );
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  app.on('before-quit', () => {
    if (server) server.close();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

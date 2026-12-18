/**
 * Nyabagam as a Windows app.
 *
 * The diary's own server (the Next build, copied in by scripts/prepare.mjs)
 * runs inside the app on a private port, and a window shows it. Your writing
 * is not inside the app: the server is pointed at your diary folder through
 * NYABAGAM_HOME, so installing, updating or uninstalling the app never touches
 * an entry. The folder is chosen once and remembered.
 */
const { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, session, shell, utilityProcess } = require('electron');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { autoUpdater } = require('electron-updater');

const ICON = path.join(__dirname, 'assets', 'icon.png');
/**
 * The window's own icon. The .ico, not the png: it carries a 16 px drawing of
 * the letter alone, where the png shrunk that far is a smudge.
 */
const WINDOW_ICON = path.join(__dirname, 'assets', 'icon.ico');
/** Added to the window's user agent so the web app knows it is inside the app. */
const APP_AGENT = 'NyabagamApp';
/** Long enough for the opening animation to finish, even when the server is quick. */
const SPLASH_MIN_MS = 2400;

let splash = null;
let win = null;
let server = null;
let baseUrl = null;
let home = null;
let quitting = false;

// ---------------------------------------------------------------- settings --

const configPath = () => path.join(app.getPath('userData'), 'config.json');

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(configPath(), 'utf8'));
  } catch {
    return {};
  }
}

function writeConfig(patch) {
  const next = { ...readConfig(), ...patch };
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(next, null, 2));
}

const isDiaryFolder = (dir) =>
  Boolean(dir) && ['diary', '.data', 'profile'].some((name) => fs.existsSync(path.join(dir, name)));

/**
 * Where your diary is.
 *
 * The remembered folder first. Otherwise the project folder in Documents,
 * which is where the diary has always lived - so on this PC the app opens
 * straight onto the entries you already have, with nothing copied or moved.
 * Only when neither exists does it ask.
 */
async function chooseHome() {
  const saved = readConfig().home;
  if (saved && fs.existsSync(saved)) return saved;

  const usual = path.join(app.getPath('documents'), 'Nyabagam');
  if (isDiaryFolder(usual)) {
    writeConfig({ home: usual });
    return usual;
  }

  const fresh = path.join(app.getPath('documents'), 'Nyabagam Diary');
  const { response } = await dialog.showMessageBox({
    type: 'question',
    title: 'Nyabagam',
    message: 'Where is your diary?',
    detail: `Choose the folder that has your diary in it, or start a new diary in\n${fresh}`,
    buttons: ['Choose folder…', 'Start a new diary', 'Quit'],
    defaultId: 0,
    cancelId: 2,
  });

  if (response === 2) return null;
  if (response === 1) {
    fs.mkdirSync(fresh, { recursive: true });
    writeConfig({ home: fresh });
    return fresh;
  }

  const picked = await pickFolder();
  if (!picked) return null;
  writeConfig({ home: picked });
  return picked;
}

async function pickFolder() {
  const result = await dialog.showOpenDialog({
    title: 'Choose your diary folder',
    properties: ['openDirectory', 'createDirectory'],
  });
  return result.canceled ? null : result.filePaths[0];
}

/**
 * The Gemini key and model settings, from the diary folder's .env.local.
 *
 * Read from the same file `npm run dev` uses, so there is one place to put
 * the key. It is handed to the server process and goes nowhere else.
 */
function readEnvFile(dir) {
  const values = {};
  for (const name of ['.env', '.env.local']) {
    let text;
    try {
      text = fs.readFileSync(path.join(dir, name), 'utf8');
    } catch {
      continue;
    }
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const at = trimmed.indexOf('=');
      if (at <= 0) continue;
      let value = trimmed.slice(at + 1).trim();
      if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
      values[trimmed.slice(0, at).trim()] = value;
    }
  }
  return values;
}

// ------------------------------------------------------------------ server --

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

const logPath = () => path.join(app.getPath('userData'), 'logs', 'server.log');

/**
 * Starts the diary's server inside the app.
 *
 * Run by Electron's own Node, which has the built-in SQLite the index needs,
 * and bound to 127.0.0.1 so nothing else on the network can reach it.
 */
async function startServer() {
  const port = await freePort();
  baseUrl = `http://127.0.0.1:${port}`;

  const serverDir = app.isPackaged
    ? path.join(process.resourcesPath, 'server')
    : path.join(__dirname, 'server');

  fs.mkdirSync(path.dirname(logPath()), { recursive: true });
  const log = fs.createWriteStream(logPath(), { flags: 'w' });

  server = utilityProcess.fork(path.join(serverDir, 'server.js'), [], {
    cwd: serverDir,
    stdio: 'pipe',
    serviceName: 'Nyabagam server',
    env: {
      ...process.env,
      ...readEnvFile(home),
      NYABAGAM_HOME: home,
      PORT: String(port),
      HOSTNAME: '127.0.0.1',
      NODE_ENV: 'production',
      NEXT_TELEMETRY_DISABLED: '1',
    },
  });
  server.stdout?.pipe(log);
  server.stderr?.pipe(log);

  server.on('exit', (code) => {
    server = null;
    if (quitting) return;
    dialog.showErrorBox(
      'Nyabagam stopped',
      `The diary server stopped (code ${code}). Nothing you wrote is lost - every entry is already saved in\n${home}\n\nDetails are in\n${logPath()}`,
    );
    app.quit();
  });

  await waitFor(port, 60_000);

  // One request before the window opens, so the first screen you see is not
  // the one paying for the server reading the diary folder.
  setSplashStatus('Reading your diary…');
  await fetch(`${baseUrl}/`).catch(() => undefined);
}

function waitFor(port, timeoutMs) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.connect(port, '127.0.0.1');
      socket.once('connect', () => {
        socket.destroy();
        resolve();
      });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() - started > timeoutMs) reject(new Error('The diary server did not start.'));
        else setTimeout(attempt, 150);
      });
    };
    attempt();
  });
}

// ----------------------------------------------------------------- windows --

let splashShownAt = 0;

function showSplash() {
  splash = new BrowserWindow({
    width: 460,
    height: 380,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    center: true,
    show: false,
    icon: WINDOW_ICON,
    title: 'Nyabagam',
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  // In the theme the diary was last seen in, so a dark diary does not open
  // behind a bright card.
  splash.loadFile(path.join(__dirname, 'splash.html'), { query: { theme: lastTheme() } });
  splash.once('ready-to-show', () => {
    splash.show();
    splashShownAt = Date.now();
  });
}

/** The theme the diary last reported, or the system's until it has. */
function lastTheme() {
  const saved = readConfig().theme;
  if (saved === 'dark' || saved === 'light') return saved;
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
}

function setSplashStatus(text) {
  if (!splash || splash.isDestroyed()) return;
  splash.webContents.executeJavaScript(`window.setStatus && window.setStatus(${JSON.stringify(text)})`).catch(() => undefined);
}

/**
 * Window buttons that sit on the diary's bar rather than on a grey strip.
 * Transparent, so the bar shows through them; the symbols take the bar's
 * secondary ink, and the height follows the bar.
 */
function titleBarColours(theme, height) {
  return {
    color: '#00000000',
    symbolColor: theme === 'dark' ? '#b7b3ac' : '#464c55',
    ...(height ? { height } : {}),
  };
}

ipcMain.on('nyabagam:title-bar', (event, { theme, height } = {}) => {
  if (!win || win.isDestroyed() || event.sender !== win.webContents) return;
  const size = Number.isFinite(height) && height >= 28 && height <= 120 ? height : undefined;
  win.setTitleBarOverlay(titleBarColours(theme, size));
  win.setBackgroundColor(theme === 'dark' ? '#141416' : '#f6f4ef');
  if ((theme === 'dark' || theme === 'light') && readConfig().theme !== theme) writeConfig({ theme });
});

ipcMain.on('nyabagam:menu', (event, { x, y } = {}) => {
  if (!win || win.isDestroyed() || event.sender !== win.webContents) return;
  const menu = Menu.getApplicationMenu();
  if (!menu) return;
  const at = Number.isFinite(x) && Number.isFinite(y) ? { x, y } : {};
  menu.popup({ window: win, ...at });
});

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function createWindow() {
  const bounds = readConfig().bounds ?? {};
  win = new BrowserWindow({
    width: bounds.width ?? 1280,
    height: bounds.height ?? 860,
    x: bounds.x,
    y: bounds.y,
    minWidth: 380,
    minHeight: 560,
    show: false,
    title: 'Nyabagam',
    icon: WINDOW_ICON,
    autoHideMenuBar: true,
    backgroundColor: lastTheme() === 'dark' ? '#141416' : '#f6f4ef',
    // The diary's top bar is the title bar; Windows keeps only its buttons,
    // drawn over the bar's right end. preload.js sets their colours and height.
    titleBarStyle: 'hidden',
    titleBarOverlay: titleBarColours(lastTheme()),
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });
  if (bounds.maximized) win.maximize();

  win.webContents.setUserAgent(`${win.webContents.getUserAgent()} ${APP_AGENT}`);

  // The diary stays in the window; anything else opens in your browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(baseUrl)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(baseUrl)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  win.on('close', () => {
    writeConfig({ bounds: { ...win.getNormalBounds(), maximized: win.isMaximized() } });
  });

  win.once('ready-to-show', async () => {
    // The animation plays through even when the server is ready at once: a
    // splash that is cut off halfway reads as a glitch, not as speed.
    const elapsed = Date.now() - splashShownAt;
    if (elapsed < SPLASH_MIN_MS) await pause(SPLASH_MIN_MS - elapsed);

    // The diary opens underneath and the card fades away on top of it. Fading
    // the card out first and then showing the window left a moment with
    // nothing on screen, which read as the app closing and opening again.
    const fading = splash && !splash.isDestroyed();
    if (fading) splash.setAlwaysOnTop(true);
    win.show();
    if (fading) {
      await splash.webContents.executeJavaScript('window.finish && window.finish()').catch(() => undefined);
      await pause(460);
    }
    if (splash && !splash.isDestroyed()) splash.destroy();
    splash = null;
  });

  win.loadURL(`${baseUrl}/`);
}

/**
 * Permissions - the microphone, for recording a voice note - are granted to
 * the diary's own page and to nothing else. Electron grants every request by
 * default; this keeps that to the one origin the app serves itself.
 */
function limitPermissionsToDiary() {
  const fromDiary = (url) => Boolean(baseUrl) && typeof url === 'string' && url.startsWith(baseUrl);
  session.defaultSession.setPermissionRequestHandler((contents, _permission, callback, details) => {
    callback(fromDiary(details?.requestingUrl ?? contents.getURL()));
  });
  session.defaultSession.setPermissionCheckHandler((_contents, _permission, origin) => fromDiary(origin));
}

// -------------------------------------------------------------------- menu --

function buildMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        { label: 'Open diary folder', click: () => shell.openPath(home) },
        {
          label: 'Change diary folder…',
          click: async () => {
            const picked = await pickFolder();
            if (!picked || picked === home) return;
            writeConfig({ home: picked });
            app.relaunch();
            app.quit();
          },
        },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Check for updates…', click: () => checkForUpdates(true) },
        { label: 'Open server log', click: () => shell.openPath(logPath()) },
        { type: 'separator' },
        {
          label: 'About Nyabagam',
          click: () =>
            dialog.showMessageBox(win, {
              type: 'info',
              title: 'About Nyabagam',
              icon: ICON,
              message: `Nyabagam ${app.getVersion()}`,
              detail: `நியாபகம் · memory\n\nYour diary folder:\n${home}`,
            }),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ----------------------------------------------------------------- updates --

/**
 * New versions come from the GitHub releases of RavanaYogan/nyabagam.
 *
 * Checked quietly a little after start, and on demand from Help. A new
 * version downloads in the background and installs when you restart, so a
 * fix reaches the app without reinstalling anything by hand. Only the app is
 * replaced - the diary folder is outside it and is never touched.
 */
let manualCheck = false;

function setUpUpdates() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-available', (info) => {
    if (!manualCheck) return;
    dialog.showMessageBox(win, {
      type: 'info',
      title: 'Update available',
      message: `Nyabagam ${info.version} is downloading.`,
      detail: 'You will be asked to restart when it is ready.',
    });
  });

  autoUpdater.on('update-not-available', () => {
    if (!manualCheck) return;
    dialog.showMessageBox(win, {
      type: 'info',
      title: 'No updates',
      message: `You have the latest version (${app.getVersion()}).`,
    });
  });

  autoUpdater.on('error', (error) => {
    if (!manualCheck) return;
    const message = String(error?.message ?? error);
    const noReleases = /404|No published versions|Cannot find latest/i.test(message);
    dialog.showMessageBox(win, {
      type: noReleases ? 'info' : 'warning',
      title: 'Updates',
      message: noReleases ? 'No new version has been published yet.' : 'Could not check for updates.',
      detail: noReleases ? `You have version ${app.getVersion()}.` : message.slice(0, 400),
    });
  });

  autoUpdater.on('update-downloaded', async (info) => {
    const { response } = await dialog.showMessageBox(win, {
      type: 'info',
      title: 'Update ready',
      message: `Nyabagam ${info.version} is ready to install.`,
      detail: 'Restart now to use it. Your diary is not affected.',
      buttons: ['Restart now', 'Later'],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 0) {
      quitting = true;
      server?.kill();
      autoUpdater.quitAndInstall();
    }
  });
}

function checkForUpdates(manual) {
  manualCheck = manual;
  if (!app.isPackaged) {
    if (manual) {
      dialog.showMessageBox(win, {
        type: 'info',
        title: 'Updates',
        message: 'Updates work in the installed app, not when run from the project folder.',
      });
    }
    return;
  }
  autoUpdater.checkForUpdates().catch(() => undefined);
}

// --------------------------------------------------------------- lifecycle --

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId('io.github.ravanayogan.nyabagam');

    home = await chooseHome();
    if (!home) {
      app.quit();
      return;
    }

    showSplash();
    buildMenu();
    setUpUpdates();

    try {
      await startServer();
    } catch (error) {
      dialog.showErrorBox(
        'Nyabagam could not start',
        `${error.message}\n\nDetails are in\n${logPath()}`,
      );
      app.quit();
      return;
    }

    limitPermissionsToDiary();
    createWindow();
    setTimeout(() => checkForUpdates(false), 8000);
  });

  app.on('before-quit', () => {
    quitting = true;
    server?.kill();
  });

  app.on('window-all-closed', () => app.quit());
}

const { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, powerMonitor, safeStorage, Tray } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const config = require("./config.json");

const heartbeatMs = 30_000;
const sampleMs = 2000;
const statusLabel = { active: "Active", idle: "Idle", locked: "Idle (locked)", unknown: "Unavailable" };
const pairingCode = /^[A-Za-z0-9_-]{43}$/;

let tray;
let pairingWindow;
let token;
let credentialPath;
let apiBase;
let sampledStatus = "unknown";
let sentStatus;
let lastReport = 0;
let idleSeconds = 10;
let busy = false;
let timer;
let suspended = false;
let connectionFailed = false;

function getApiBase() {
  const url = new URL(config.apiBaseUrl);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash ||
      (url.protocol !== "https:" && !(url.protocol === "http:" && local && !app.isPackaged))) {
    throw new Error("Configure a PeopleDesk HTTPS API URL in config.json before packaging.");
  }
  return url.href.replace(/\/$/, "");
}

async function request(endpoint, data, credential) {
  const response = await fetch(`${apiBase}/activity/${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(credential && { Authorization: `Bearer ${credential}` }),
    },
    body: JSON.stringify(data),
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(result.message || `PeopleDesk returned HTTP ${response.status}.`), { status: response.status });
  }
  return result;
}

async function readCredential() {
  try {
    const encrypted = await fs.promises.readFile(credentialPath);
    const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(encrypted);
    const saved = JSON.parse(result);
    if (saved.apiBase !== apiBase || typeof saved.token !== "string" || !pairingCode.test(saved.token)) return;
    if (shouldReEncrypt) await saveCredential(saved.token);
    return saved.token;
  } catch {
    // A missing or invalid credential can be replaced by pairing again.
  }
}

async function saveCredential(value) {
  const encrypted = await safeStorage.encryptStringAsync(JSON.stringify({ token: value, apiBase }));
  await fs.promises.writeFile(credentialPath, encrypted);
}

function refreshTray() {
  const status = token ? statusLabel[connectionFailed ? "unknown" : sampledStatus] : "Not paired";
  tray.setToolTip(`PeopleDesk Activity · ${status}`);
  const items = [
    { label: `Device activity: ${status}`, enabled: false },
    { label: "Pair with PeopleDesk…", enabled: !busy && !token, click: openPairingWindow },
  ];
  if (app.isPackaged) {
    items.push({
      label: "Start when I sign in to Windows",
      type: "checkbox",
      checked: app.getLoginItemSettings().openAtLogin,
      click: ({ checked }) => {
        app.setLoginItemSettings({ openAtLogin: checked });
        refreshTray();
      },
    });
  }
  items.push({ label: "Quit tracker", click: () => app.quit() });
  tray.setContextMenu(Menu.buildFromTemplate(items));
}

function openPairingWindow() {
  if (token) return;
  if (pairingWindow) {
    pairingWindow.show();
    pairingWindow.focus();
    return;
  }
  pairingWindow = new BrowserWindow({
    title: "Pair with PeopleDesk",
    width: 500,
    height: 365,
    show: false,
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "pairing-preload.cjs") },
  });
  const window = pairingWindow;
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.once("ready-to-show", () => window.show());
  window.on("closed", () => { pairingWindow = null; });
  window.loadFile(path.join(__dirname, "pairing.html")).catch(() => {
    if (!window.isDestroyed()) window.destroy();
    dialog.showErrorBox("Pairing window unavailable", "Restart PeopleDesk Activity and try again.");
  });
}

async function pair(value) {
  if (token) return { ok: true };
  if (busy) return { error: "Pairing is already in progress." };
  const code = typeof value === "string" ? value.trim() : "";
  if (!pairingCode.test(code)) {
    return { error: "Paste the full pairing code from the Device activity page." };
  }
  busy = true;
  refreshTray();
  try {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) {
      return { error: "Windows secure storage is unavailable. Restart the tracker and try again." };
    }
    let result;
    try {
      result = await request("pair", { code });
    } catch (error) {
      return { error: error.status ? error.message : "Cannot reach PeopleDesk. Check that the backend is running, then try again." };
    }
    if (typeof result.token !== "string" || !pairingCode.test(result.token)) throw new Error("PeopleDesk returned an invalid device credential.");
    await saveCredential(result.token);
    token = result.token;
    lastReport = 0;
    sentStatus = undefined;
  } catch {
    return { error: "Could not save the device credential. Generate a fresh code and try again." };
  } finally {
    busy = false;
    refreshTray();
  }
  sample();
  return { ok: true };
}

async function sample() {
  if (!token || busy || suspended) return;
  const status = powerMonitor.getSystemIdleState(idleSeconds);
  const changed = sampledStatus !== status;
  sampledStatus = status;
  if (changed) refreshTray();
  if (status === sentStatus && Date.now() - lastReport < heartbeatMs) return;

  busy = true;
  try {
    const result = await request("report", { status }, token);
    if (Number.isInteger(result.idleSeconds) && result.idleSeconds > 0) idleSeconds = result.idleSeconds;
    sentStatus = status;
    lastReport = Date.now();
    connectionFailed = false;
  } catch (error) {
    connectionFailed = true;
    if (error.status === 401) {
      token = undefined;
      try { fs.rmSync(credentialPath, { force: true }); } catch { /* Ignore an unavailable file. */ }
    }
  } finally {
    busy = false;
    refreshTray();
  }
}

function trayIcon() {
  const pixels = Buffer.alloc(16 * 16 * 4);
  for (let y = 2; y < 14; y++) {
    for (let x = 2; x < 14; x++) {
      if (x > 3 && x < 12 && y > 3 && y < 11) continue;
      const index = (y * 16 + x) * 4;
      pixels.set([216, 122, 44, 255], index);
    }
  }
  return nativeImage.createFromBitmap(pixels, { width: 16, height: 16 });
}

if (require("electron-squirrel-startup") || !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("window-all-closed", () => {}); // Keep activity reporting in the tray.
  app.whenReady().then(async () => {
    if (process.platform !== "win32") throw new Error("This build supports Windows laptops.");
    apiBase = getApiBase();
    credentialPath = path.join(app.getPath("userData"), "device-credential");
    token = await readCredential();
    ipcMain.handle("activity:clipboard-code", async (event) => {
      if (event.sender !== pairingWindow?.webContents) return "";
      const code = (await clipboard.readText()).trim();
      return pairingCode.test(code) ? code : "";
    });
    ipcMain.handle("activity:pair", (event, code) => (
      event.sender === pairingWindow?.webContents ? pair(code) : { error: "Open the PeopleDesk pairing window." }
    ));
    tray = new Tray(trayIcon());
    tray.on("click", openPairingWindow);
    refreshTray();
    powerMonitor.on("suspend", () => { suspended = true; });
    powerMonitor.on("resume", () => {
      suspended = false;
      lastReport = 0;
      sample();
    });
    powerMonitor.on("lock-screen", sample);
    powerMonitor.on("unlock-screen", sample);
    timer = setInterval(sample, sampleMs);
    sample();
  }).catch((error) => {
    dialog.showErrorBox("PeopleDesk Activity could not start", error.message);
    app.quit();
  });
  app.on("before-quit", () => clearInterval(timer));
}

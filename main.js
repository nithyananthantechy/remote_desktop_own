const { app, BrowserWindow, ipcMain, desktopCapturer, screen } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");

const { policyDir, presenceDir, requestsDir, sessionsDir } = require("./policy-path");
const engine = require("./policy-engine");
const injector = require("./input-injector");

let appMeta = {};
try {
  appMeta = require("./package.json");
} catch (err) {
  /* ignore */
}

// Keep Chromium profile/cache data out of the roaming profile (avoids
// locked-cache warnings when more than one instance runs at once).
// Admin and client use separate profiles so both can run on one machine.
try {
  const runtimeDir = path.join(os.tmpdir(), "nitechspark-remote-desktop", currentRole());
  fs.mkdirSync(runtimeDir, { recursive: true });
  app.setPath("userData", path.join(runtimeDir, "userdata"));
  app.commandLine.appendSwitch("disk-cache-dir", path.join(runtimeDir, "cache"));
} catch (err) {
  /* ignore */
}

// Role selection:
//   --role admin | --role client
//   or the packaged app's package.json "role" field (electron-builder
//   -c.extraMetadata.role=admin / =client), default client.
function currentRole() {
  const idx = process.argv.indexOf("--role");
  if (idx >= 0 && process.argv[idx + 1]) {
    const r = String(process.argv[idx + 1]).toLowerCase();
    if (r === "admin" || r === "client") return r;
  }
  if (appMeta && (appMeta.role === "admin" || appMeta.role === "client")) {
    return appMeta.role;
  }
  return "client";
}

const ALLOWED_SUB = new Set(["presence", "requests", "sessions", "frames", "input"]);

function ensureDirs() {
  for (const dir of [
    policyDir(),
    presenceDir(),
    requestsDir(),
    sessionsDir(),
    path.join(policyDir(), "frames"),
    path.join(policyDir(), "input")
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function subPath(sub, name) {
  if (!ALLOWED_SUB.has(sub)) throw new Error("Invalid directory: " + sub);
  const base = path.join(policyDir(), sub);
  const safeName = path.basename(String(name || ""));
  return path.join(base, safeName);
}

function readJsonFile(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    return null;
  }
}

function activeSessions() {
  const out = [];
  try {
    for (const name of fs.readdirSync(sessionsDir())) {
      if (!name.endsWith(".json")) continue;
      const s = readJsonFile(path.join(sessionsDir(), name));
      if (s && s.status === "active") out.push(s);
    }
  } catch (err) {
    /* ignore */
  }
  return out;
}

function createWindow() {
  const role = currentRole();
  const win = new BrowserWindow({
    width: role === "admin" ? 1240 : 1000,
    height: role === "admin" ? 840 : 700,
    minWidth: role === "admin" ? 940 : 760,
    minHeight: 560,
    title: role === "admin" ? "NITECHSPARK Remote Desktop — Admin" : "NITECHSPARK Remote Desktop",
    icon: path.join(__dirname, "brand-logo.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.loadFile(role === "admin" ? "admin.html" : "client.html");
  win.setMenuBarVisibility(false);
  if (process.env.NODE_ENV === "development") win.webContents.openDevTools();
  return win;
}

ipcMain.handle("rt:policyLoad", () => engine.loadPolicy());
ipcMain.handle("rt:policySave", (event, policy) => {
  try {
    engine.savePolicy(policy);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle("rt:listDir", (event, sub) => {
  try {
    if (!ALLOWED_SUB.has(sub)) return [];
    const dir = path.join(policyDir(), sub);
    fs.mkdirSync(dir, { recursive: true });
    return fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
  } catch (err) {
    return [];
  }
});

ipcMain.handle("rt:readJson", (event, sub, name) => {
  try {
    return readJsonFile(subPath(sub, name));
  } catch (err) {
    return null;
  }
});

ipcMain.handle("rt:writeJson", (event, sub, name, obj) => {
  try {
    const file = subPath(sub, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(obj, null, 2), "utf8");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle("rt:deleteFile", (event, sub, name) => {
  try {
    fs.unlinkSync(subPath(sub, name));
    return { ok: true };
  } catch (err) {
    return { ok: false };
  }
});

ipcMain.handle("rt:policyDir", () => policyDir());

ipcMain.handle("rt:identity", () => {
  let user = process.env.USERNAME || process.env.USER || "";
  try {
    user = os.userInfo().username || user;
  } catch (err) {
    /* ignore */
  }
  return { machine: os.hostname(), user };
});

ipcMain.handle("rt:checkAccess", (event, args) => {
  const policy = engine.loadPolicy();
  return engine.canAccess(policy, args.requesterId, args.targetId || null, {
    control: !!args.control,
    file: args.file || null,
    sessions: activeSessions()
  });
});

ipcMain.handle("rt:endSession", (event, id) => {
  try {
    const file = subPath("sessions", String(id) + ".json");
    const session = readJsonFile(file);
    if (!session) return { ok: false, error: "Session not found" };
    session.status = "closed";
    session.endedAt = new Date().toISOString();
    fs.writeFileSync(file, JSON.stringify(session, null, 2), "utf8");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

/* ---------- remote screen capture (runs on the machine being viewed) ---------- */

ipcMain.handle("rt:captureScreen", async () => {
  try {
    const primary = screen.getPrimaryDisplay();
    const sources = await desktopCapturer.getSources({
      types: ["screen"],
      thumbnailSize: { width: 1600, height: 1000 }
    });
    const source =
      sources.find((s) => String(s.display_id) === String(primary.id)) || sources[0];
    if (!source || source.thumbnail.isEmpty()) {
      return { error: "Screen capture unavailable" };
    }
    const jpeg = source.thumbnail.toJPEG(65);
    return {
      updatedAt: new Date().toISOString(),
      dataUrl: "data:image/jpeg;base64," + jpeg.toString("base64")
    };
  } catch (err) {
    return { error: String(err.message || err) };
  }
});

/* ---------- input injection (only for an approved control session) ---------- */

ipcMain.handle("rt:injectInput", async (event, args) => {
  try {
    const id = String((args && args.sessionId) || "");
    if (!id) return { ok: false, error: "Missing sessionId" };
    const session = readJsonFile(subPath("sessions", id + ".json"));
    if (!session || session.status !== "active") {
      return { ok: false, error: "Session is not active" };
    }
    if (session.to !== os.hostname()) {
      return { ok: false, error: "This machine is not the session target" };
    }
    if (!session.control) {
      return { ok: false, error: "Session is view-only" };
    }
    return await injector.inject(args.event);
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

app.whenReady().then(() => {
  try {
    ensureDirs();
  } catch (err) {
    console.error("Could not create the central policy folders:", err);
  }
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

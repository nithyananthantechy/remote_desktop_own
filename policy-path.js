// Central policy location shared by the admin console and every employee client.
//
// Resolution order:
//   1. NITRO_POLICY_DIR environment variable
//   2. config.json  (policyDir field) in the per-user NITECHSPARK folder
//   3. per-OS default
//
// For a live multi-machine deployment, point every machine at the same shared
// folder (e.g. \\ADMIN-PC\NITECHSPARK-RD or a NAS share) via config.json.

const fs = require("fs");
const os = require("os");
const path = require("path");

function defaultDir() {
  if (process.platform === "win32") {
    const base = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    return path.join(base, "NITECHSPARK", "RemoteDesktop");
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "NITECHSPARK", "RemoteDesktop");
  }
  return path.join(os.homedir(), ".nitechspark", "remote-desktop");
}

function configFilePath() {
  return path.join(defaultDir(), "config.json");
}

function configuredDir() {
  try {
    const file = configFilePath();
    if (!fs.existsSync(file)) return null;
    const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
    if (cfg && typeof cfg.policyDir === "string" && cfg.policyDir.trim()) {
      return cfg.policyDir.trim();
    }
  } catch (err) {
    /* ignore malformed config */
  }
  return null;
}

function policyDir() {
  if (process.env.NITRO_POLICY_DIR) {
    return path.resolve(process.env.NITRO_POLICY_DIR);
  }
  const configured = configuredDir();
  if (configured) return path.resolve(configured);
  return defaultDir();
}

function policyFilePath() {
  return path.join(policyDir(), "policy.json");
}

function presenceDir() {
  return path.join(policyDir(), "presence");
}

function requestsDir() {
  return path.join(policyDir(), "requests");
}

function sessionsDir() {
  return path.join(policyDir(), "sessions");
}

module.exports = {
  defaultDir,
  configFilePath,
  policyDir,
  policyFilePath,
  presenceDir,
  requestsDir,
  sessionsDir
};

// Central policy engine for NITECHSPARK Remote Desktop.
// Pure, cross-platform logic: loaded by the admin console, the employee client
// and the main process (all through main.js IPC).

const fs = require("fs");
const path = require("path");
const os = require("os");
const { policyFilePath } = require("./policy-path");

const DEFAULT_POLICY = { version: 1, employees: {} };

function defaultEmployee(id) {
  return {
    name: id,
    enabled: false,
    targets: [],
    hours: null,
    permissions: { view: true, control: false },
    maxConcurrentSessions: 1,
    allowedIPs: [],
    fileTransfer: { allowDownload: true, allowUpload: false }
  };
}

function isValidTime(t) {
  return typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
}

function normalizeHours(h) {
  if (!h || typeof h !== "object") return null;
  const start = isValidTime(h.start) ? h.start : null;
  const end = isValidTime(h.end) ? h.end : null;
  if (!start && !end) return null;
  return { start, end };
}

function normalizeEmployee(id, r) {
  r = r || {};
  return {
    name: typeof r.name === "string" && r.name.trim() ? r.name.trim() : id,
    enabled: r.enabled === true,
    targets: Array.isArray(r.targets) ? r.targets.map(String).filter(Boolean) : [],
    hours: normalizeHours(r.hours),
    permissions: {
      view: !!(r.permissions && r.permissions.view),
      control: !!(r.permissions && r.permissions.control)
    },
    maxConcurrentSessions:
      Number.isFinite(r.maxConcurrentSessions) && r.maxConcurrentSessions > 0
        ? Math.floor(r.maxConcurrentSessions)
        : 1,
    allowedIPs: Array.isArray(r.allowedIPs) ? r.allowedIPs.map(String).filter(Boolean) : [],
    fileTransfer: {
      // Download is allowed by default; upload is denied unless explicitly granted.
      allowDownload: !(r.fileTransfer && r.fileTransfer.allowDownload === false),
      allowUpload: !!(r.fileTransfer && r.fileTransfer.allowUpload)
    }
  };
}

function normalizePolicy(p) {
  const out = { version: 1, employees: {} };
  if (!p || typeof p !== "object") return out;
  const emps = p.employees && typeof p.employees === "object" ? p.employees : {};
  for (const id of Object.keys(emps)) {
    if (!id) continue;
    out.employees[id] = normalizeEmployee(id, emps[id]);
  }
  return out;
}

function loadPolicy() {
  try {
    const file = policyFilePath();
    if (!fs.existsSync(file)) return { version: 1, employees: {} };
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return normalizePolicy(parsed);
  } catch (err) {
    console.error("Failed to read central policy:", err);
    return { version: 1, employees: {} };
  }
}

function savePolicy(policy) {
  const file = policyFilePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(normalizePolicy(policy), null, 2), "utf8");
}

function getEmployee(policy, id) {
  return policy && policy.employees ? policy.employees[id] || null : null;
}

function timeToMinutes(t) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

function withinHours(requester, now = new Date()) {
  const h = requester && requester.hours;
  if (!h) return true;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const startMin = h.start ? timeToMinutes(h.start) : 0;
  const endMin = h.end ? timeToMinutes(h.end) : 23 * 60 + 59;
  if (startMin <= endMin) return nowMin >= startMin && nowMin <= endMin;
  // Overnight window, e.g. 22:00 -> 06:00.
  return nowMin >= startMin || nowMin <= endMin;
}

function getLocalIPs() {
  const out = [];
  try {
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
      for (const ni of nets[name] || []) {
        if (ni.family === "IPv4" || ni.family === 4) out.push(ni.address);
      }
    }
  } catch (err) {
    /* ignore */
  }
  return Array.from(new Set(out));
}

function ipAllowed(requester) {
  const list = requester.allowedIPs || [];
  if (!list.length) return true;
  const ips = getLocalIPs();
  return list.some((ip) => ips.includes(ip));
}

function countActiveSessions(sessions, requesterId) {
  return (sessions || []).filter(
    (s) => s && s.status === "active" && s.from === requesterId
  ).length;
}

/**
 * Evaluate remote-desktop access against the central policy.
 * @param {object} policy
 * @param {string} requesterId  enrolled machine/employee id
 * @param {string|null} targetId remote machine being connected to (null = own machine)
 * @param {object} opts { control, now, sessions, file }  file = "upload" | "download" | null
 * @returns {{ ok: boolean, reasons: string[] }}
 */
function canAccess(policy, requesterId, targetId, opts = {}) {
  const reasons = [];
  if (!policy || typeof policy !== "object" || !policy.employees) {
    return { ok: false, reasons: ["Central policy not available"] };
  }
  const requester = policy.employees[requesterId];
  if (!requester) {
    return { ok: false, reasons: ["Employee not enrolled: " + requesterId] };
  }
  if (!requester.enabled) reasons.push("Remote access disabled for " + requesterId);

  if (targetId) {
    const target = policy.employees[targetId];
    if (!target) {
      reasons.push("Target machine not enrolled: " + targetId);
    } else {
      if (!target.enabled) reasons.push("Target machine is disabled: " + targetId);
      if (!requester.targets.includes(targetId)) {
        reasons.push(targetId + " is not in the allowed target list for " + requesterId);
      }
    }
  }

  if (!withinHours(requester, opts.now)) {
    reasons.push("Outside allowed hours for " + requesterId);
  }
  if (!ipAllowed(requester)) {
    reasons.push("Requester IP not in allowed list for " + requesterId);
  }

  if (opts.control) {
    if (!requester.permissions.control) reasons.push("Control permission denied for " + requesterId);
  } else if (!requester.permissions.view) {
    reasons.push("View permission denied for " + requesterId);
  }

  if (opts.file === "download" && !requester.fileTransfer.allowDownload) {
    reasons.push("File download not allowed for " + requesterId);
  }
  if (opts.file === "upload" && !requester.fileTransfer.allowUpload) {
    reasons.push("File upload not allowed for " + requesterId);
  }

  const max = requester.maxConcurrentSessions > 0 ? requester.maxConcurrentSessions : 1;
  const active = countActiveSessions(opts.sessions, requesterId);
  if (active >= max) {
    reasons.push("Max concurrent sessions reached for " + requesterId + " (" + max + ")");
  }

  return { ok: reasons.length === 0, reasons };
}

module.exports = {
  DEFAULT_POLICY,
  defaultEmployee,
  isValidTime,
  withinHours,
  getLocalIPs,
  canAccess,
  countActiveSessions,
  normalizePolicy,
  normalizeEmployee,
  loadPolicy,
  savePolicy,
  getEmployee
};

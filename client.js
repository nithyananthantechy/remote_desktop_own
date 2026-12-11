/* NITECHSPARK Remote Desktop — employee client.
   Everything the employee can do is driven by the central policy. */

const state = {
  identity: { machine: "", user: "" },
  policy: null,
  requests: [],
  sessions: []
};

let captureTimer = null;
let inputTimer = null;

const $ = (id) => document.getElementById(id);

function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (m) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[m]));
}

function fmtTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "—" : d.toLocaleString();
}

function uid(prefix) {
  return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

let toastTimer = null;
function showToast(message, isError) {
  const el = $("toast");
  el.textContent = message;
  el.classList.toggle("toast-error", !!isError);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 5000);
}

function withinHours(emp) {
  if (!emp || !emp.hours) return true;
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const toMin = (t) => {
    const parts = String(t).split(":").map(Number);
    return parts[0] * 60 + (parts[1] || 0);
  };
  const start = emp.hours.start ? toMin(emp.hours.start) : 0;
  const end = emp.hours.end ? toMin(emp.hours.end) : 1439;
  return start <= end ? mins >= start && mins <= end : mins >= start || mins <= end;
}

function ownEmployee() {
  const p = state.policy;
  const m = state.identity.machine;
  return p && p.employees && p.employees[m] ? p.employees[m] : null;
}

function presenceName(machine) {
  return String(machine).replace(/[^a-zA-Z0-9._-]/g, "_") + ".json";
}

async function heartbeat() {
  if (!state.identity.machine) return;
  await rtAPI.writeJson("presence", presenceName(state.identity.machine), {
    machine: state.identity.machine,
    user: state.identity.user,
    lastSeen: new Date().toISOString()
  });
}

async function refresh() {
  state.policy = await rtAPI.policyLoad();

  state.requests = [];
  for (const name of await rtAPI.listDir("requests")) {
    const rec = await rtAPI.readJson("requests", name);
    if (rec && rec.id) state.requests.push(rec);
  }

  state.sessions = [];
  for (const name of await rtAPI.listDir("sessions")) {
    const rec = await rtAPI.readJson("sessions", name);
    if (rec && rec.id) state.sessions.push(rec);
  }

  render();
}

function render() {
  const machine = state.identity.machine;
  const emp = ownEmployee();
  const badge = $("policyBadge");

  if (!emp) {
    badge.className = "badge danger";
    badge.textContent = "Not enrolled";
  } else if (!emp.enabled) {
    badge.className = "badge danger";
    badge.textContent = "Access disabled";
  } else if (!withinHours(emp)) {
    badge.className = "badge warn";
    badge.textContent = "Outside allowed hours";
  } else {
    badge.className = "badge ok";
    badge.textContent = "Access active";
  }

  $("policyCard").innerHTML = renderPolicyCard(emp);

  const targets = emp ? emp.targets : [];
  const targetSelect = $("targetSelect");
  targetSelect.innerHTML = targets.length
    ? targets.map((t) => '<option value="' + esc(t) + '">' + esc(t) + "</option>").join("")
    : '<option value="">No allowed targets</option>';
  targetSelect.disabled = !targets.length;

  const controlCheck = $("controlCheck");
  controlCheck.disabled = !emp || !emp.permissions.control;
  if (controlCheck.disabled) controlCheck.checked = false;

  const incoming = state.requests.filter((r) => r.to === machine);
  $("incomingList").innerHTML = incoming.length
    ? incoming.map((r) =>
        '<div class="request-card">' +
        '<div><strong>' + esc(r.from) + "</strong> requests access to this machine</div>" +
        '<div class="muted small">' + (r.control ? "Control" : "View") + " · " + fmtTime(r.requestedAt) +
        (r.reason ? " · " + esc(r.reason) : "") + "</div>" +
        '<div class="row-actions">' +
        '<button class="btn small okbtn" data-action="approve" data-id="' + esc(r.id) + '">Approve</button>' +
        '<button class="btn small danger" data-action="deny" data-id="' + esc(r.id) + '">Deny</button>' +
        "</div></div>"
      ).join("")
    : '<p class="muted">No incoming requests.</p>';

  const active = state.sessions.filter((s) => s && s.status === "active");
  const relevant = active.filter((s) => s.to === machine || s.from === machine);
  $("sessionList").innerHTML = relevant.length
    ? relevant.map((s) =>
        '<div class="request-card">' +
        (s.to === machine
          ? "<div><strong>" + esc(s.from) + "</strong> is connected to this machine (" + (s.control ? "control" : "view") + ")</div>"
          : "<div>You are connected to <strong>" + esc(s.to) + "</strong> (" + (s.control ? "control" : "view") + ")</div>") +
        '<div class="muted small">Started ' + fmtTime(s.startedAt) + "</div>" +
        '<div class="row-actions"><button class="btn small danger" data-action="end-session" data-id="' + esc(s.id) + '">End session</button></div>' +
        "</div>"
      ).join("")
    : '<p class="muted">No active sessions.</p>';

  const outgoing = state.requests.filter((r) => r.from === machine);
  $("outgoingList").innerHTML = outgoing.length
    ? outgoing.map((r) =>
        '<div class="request-card"><div>To <strong>' + esc(r.to) + "</strong> · " + (r.control ? "control" : "view") + "</div>" +
        '<div class="muted small">' + fmtTime(r.requestedAt) + (r.reason ? " · " + esc(r.reason) : "") + "</div>" +
        '<span class="badge warn">Awaiting approval</span></div>'
      ).join("")
    : '<p class="muted">None.</p>';

  ensureCapture();
}

function renderPolicyCard(emp) {
  if (!emp) {
    return '<div class="empty-state"><strong>This machine is not enrolled.</strong>' +
      "<p>Ask your administrator to enroll this machine in the central policy console.</p></div>";
  }
  const targets = emp.targets.length
    ? emp.targets.map((t) => '<span class="chip">' + esc(t) + "</span>").join(" ")
    : '<span class="muted">None</span>';
  const hours = emp.hours
    ? esc(emp.hours.start || "00:00") + " – " + esc(emp.hours.end || "23:59")
    : "Any time";
  return (
    '<div class="status-grid">' +
    '<div class="stat-cell"><span class="stat-label">Remote access</span><span class="stat-value">' +
    (emp.enabled ? "Enabled" : "Disabled") + "</span></div>" +
    '<div class="stat-cell"><span class="stat-label">Allowed window</span><span class="stat-value">' + hours + "</span></div>" +
    '<div class="stat-cell"><span class="stat-label">Permissions</span><span class="stat-value">' +
    (emp.permissions.view ? "View" : "No view") + " · " + (emp.permissions.control ? "Control" : "No control") + "</span></div>" +
    '<div class="stat-cell"><span class="stat-label">Max concurrent sessions</span><span class="stat-value">' + esc(emp.maxConcurrentSessions) + "</span></div>" +
    '<div class="stat-cell"><span class="stat-label">File transfer</span><span class="stat-value">' +
    (emp.fileTransfer.allowDownload ? "Download allowed" : "Download blocked") + " · " +
    (emp.fileTransfer.allowUpload ? "Upload allowed" : "Upload blocked") + "</span></div>" +
    '<div class="stat-cell span-full"><span class="stat-label">Allowed target machines</span><span class="stat-value">' + targets + "</span></div>" +
    "</div>"
  );
}

async function approveRequest(id) {
  const r = state.requests.find((x) => x.id === id);
  if (!r) return;
  const check = await rtAPI.checkAccess({ requesterId: r.from, targetId: r.to, control: !!r.control });
  if (!check.ok) {
    showToast("Cannot approve: " + check.reasons.join(" · "), true);
    await refresh();
    return;
  }
  const session = {
    id: uid("sess"),
    requestId: r.id,
    from: r.from,
    to: r.to,
    control: !!r.control,
    status: "active",
    startedAt: new Date().toISOString()
  };
  const res = await rtAPI.writeJson("sessions", session.id + ".json", session);
  if (!res.ok) {
    showToast(res.error || "Failed to start session.", true);
    return;
  }
  await rtAPI.deleteFile("requests", r.id + ".json");
  showToast("Session approved.");
  await refresh();
}

async function denyRequest(id) {
  await rtAPI.deleteFile("requests", id + ".json");
  showToast("Request denied.");
  await refresh();
}

async function endSession(id) {
  await rtAPI.endSession(id);
  showToast("Session ended.");
  await refresh();
}

async function sendClientRequest(event) {
  event.preventDefault();
  const machine = state.identity.machine;
  const emp = ownEmployee();
  const target = $("targetSelect").value;
  const control = $("controlCheck").checked;
  const hint = $("requestHint");
  hint.textContent = "";

  if (!emp) {
    hint.textContent = "This machine is not enrolled in the central policy.";
    return;
  }
  if (!emp.enabled) {
    hint.textContent = "Remote access is disabled for this machine.";
    return;
  }
  if (!withinHours(emp)) {
    hint.textContent = "Outside the allowed access hours.";
    return;
  }
  if (!target) {
    hint.textContent = "There are no allowed target machines.";
    return;
  }
  if (control && !emp.permissions.control) {
    hint.textContent = "Control permission is not granted.";
    return;
  }
  if (state.requests.some((r) => r.from === machine && r.to === target && r.id !== null)) {
    hint.textContent = "A request to this target machine is already pending.";
    return;
  }

  const check = await rtAPI.checkAccess({ requesterId: machine, targetId: target, control });
  if (!check.ok) {
    hint.textContent = check.reasons.join(" · ");
    return;
  }

  const request = {
    id: uid("req"),
    from: machine,
    to: target,
    control,
    reason: $("reasonInput").value.trim() || null,
    requestedAt: new Date().toISOString(),
    status: "pending"
  };
  const res = await rtAPI.writeJson("requests", request.id + ".json", request);
  if (!res.ok) {
    hint.textContent = res.error || "Failed to write request.";
    return;
  }
  $("reasonInput").value = "";
  hint.textContent = "Request sent — waiting for the target machine to approve.";
  await refresh();
}

/* ---------- Remote screen streaming (only while this machine is a session target) ---------- */

function ensureCapture() {
  const machine = state.identity.machine;
  const isTarget = state.sessions.some((s) => s && s.status === "active" && s.to === machine);
  if (isTarget && !captureTimer) {
    captureTimer = setInterval(captureLoop, 900);
    captureLoop();
  } else if (!isTarget && captureTimer) {
    clearInterval(captureTimer);
    captureTimer = null;
  }
}

async function captureLoop() {
  const machine = state.identity.machine;
  if (!machine) return;
  const targets = state.sessions.filter((s) => s && s.status === "active" && s.to === machine);
  if (!targets.length) return;
  const frame = await rtAPI.captureScreen();
  if (!frame || frame.error || !frame.dataUrl) return;
  for (const s of targets) {
    await rtAPI.writeJson("frames", s.id + ".json", {
      sessionId: s.id,
      machine,
      updatedAt: frame.updatedAt,
      dataUrl: frame.dataUrl
    });
  }
}

async function pollInput() {
  const machine = state.identity.machine;
  const controlSessions = state.sessions.filter(
    (s) => s && s.status === "active" && s.to === machine && s.control
  );
  if (!controlSessions.length) return;
  const names = await rtAPI.listDir("input");
  for (const name of names) {
    const base = name.replace(/\.json$/i, "");
    const session = controlSessions.find((s) => base === s.id || base.indexOf(s.id + "-") === 0);
    if (!session) continue;
    const event = await rtAPI.readJson("input", name);
    if (!event) continue;
    const res = await rtAPI.injectInput({ sessionId: session.id, event });
    await rtAPI.deleteFile("input", name);
    if (!res.ok) showToast("Remote input failed: " + (res.error || "unsupported platform"), true);
  }
}

/* ---------- Wiring ---------- */

$("clientRequestForm").addEventListener("submit", sendClientRequest);

$("incomingList").addEventListener("click", (event) => {
  const btn = event.target.closest("[data-action]");
  if (!btn) return;
  if (btn.getAttribute("data-action") === "approve") approveRequest(btn.getAttribute("data-id"));
  else if (btn.getAttribute("data-action") === "deny") denyRequest(btn.getAttribute("data-id"));
});

$("sessionList").addEventListener("click", (event) => {
  const btn = event.target.closest('[data-action="end-session"]');
  if (btn) endSession(btn.getAttribute("data-id"));
});

async function boot() {
  state.identity = await rtAPI.identity();
  $("identity").textContent = state.identity.machine + " · " + state.identity.user;
  const dir = await rtAPI.policyDir();
  $("policyFile").textContent = "Policy store: " + dir;
  await heartbeat();
  await refresh();
  setInterval(heartbeat, 10000);
  setInterval(refresh, 2000);
  inputTimer = setInterval(pollInput, 350);
}

boot();

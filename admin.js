/* NITECHSPARK Remote Desktop — admin console
   Central policy: who can access what, when, with which permissions. */

const state = {
  policy: null,
  presence: {},
  requests: [],
  sessions: [],
  editingId: null,
  viewer: { sessionId: null, timer: null }
};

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

function isFresh(lastSeen) {
  if (!lastSeen) return false;
  return Date.now() - new Date(lastSeen).getTime() < 90000;
}

function uid(prefix) {
  return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

function newEmployeeRecord(id) {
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

async function load() {
  state.policy = await rtAPI.policyLoad();

  const presenceNames = await rtAPI.listDir("presence");
  state.presence = {};
  for (const name of presenceNames) {
    const rec = await rtAPI.readJson("presence", name);
    if (rec && rec.machine) state.presence[rec.machine] = rec;
  }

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
  const employees = (state.policy && state.policy.employees) || {};
  const ids = Object.keys(employees).sort();
  $("employeeEmpty").hidden = ids.length > 0;

  $("employeeBody").innerHTML = ids.map((id) => {
    const e = employees[id];
    const online = isFresh(state.presence[id] && state.presence[id].lastSeen);
    const targets = e.targets.length
      ? e.targets.map((t) => '<span class="chip">' + esc(t) + "</span>").join(" ")
      : '<span class="muted">—</span>';
    const hours = e.hours
      ? esc(e.hours.start || "00:00") + "–" + esc(e.hours.end || "23:59")
      : '<span class="muted">Any time</span>';
    return (
      "<tr>" +
      '<td><div class="machine"><span class="dot ' + (online ? "on" : "off") + '"></span>' + esc(id) + "</div>" +
      '<div class="muted small">' + esc(e.name !== id ? e.name : "") + "</div></td>" +
      '<td><span class="badge ' + (e.enabled ? "ok" : "danger") + '">' + (e.enabled ? "Enabled" : "Disabled") + "</span></td>" +
      "<td>" + targets + "</td>" +
      "<td>" + hours + "</td>" +
      '<td><span class="badge ' + (e.permissions.view ? "ok" : "off") + '">View</span> ' +
      '<span class="badge ' + (e.permissions.control ? "ok" : "off") + '">Control</span></td>' +
      "<td>" + esc(e.maxConcurrentSessions) + "</td>" +
      '<td><span class="badge ' + (e.fileTransfer.allowDownload ? "ok" : "off") + '">Down</span> ' +
      '<span class="badge ' + (e.fileTransfer.allowUpload ? "ok" : "off") + '">Up</span></td>' +
      '<td class="actions-cell">' +
      '<button class="btn small" data-action="edit" data-id="' + esc(id) + '">Edit</button> ' +
      '<button class="btn small ' + (e.enabled ? "warn" : "solid") + '" data-action="toggle" data-id="' + esc(id) + '">' + (e.enabled ? "Disable" : "Enable") + "</button>" +
      "</td></tr>"
    );
  }).join("");

  const presenceIds = Object.keys(state.presence).sort();
  $("presenceCount").textContent = String(presenceIds.length);
  $("presenceList").innerHTML = presenceIds.length
    ? presenceIds.map((machine) => {
        const p = state.presence[machine];
        const online = isFresh(p.lastSeen);
        const enrolled = !!employees[machine];
        return (
          '<li class="list-item"><div class="grow">' +
          '<div class="machine"><span class="dot ' + (online ? "on" : "off") + '"></span>' + esc(machine) + "</div>" +
          '<div class="muted small">' + esc(p.user || "unknown user") + " · " + (online ? "online" : "last seen " + fmtTime(p.lastSeen)) + "</div>" +
          "</div>" +
          (enrolled
            ? '<span class="badge ok">Enrolled</span>'
            : '<button class="btn small solid" data-action="enroll" data-machine="' + esc(machine) + '">Enroll</button>') +
          "</li>"
        );
      }).join("")
    : '<li class="list-item muted">No machines are reporting in.</li>';

  const pending = state.requests;
  $("requestCount").textContent = String(pending.length);
  $("requestList").innerHTML = pending.length
    ? pending.map((r) => {
        const approved = state.sessions.some(
          (s) => s && s.status === "active" && s.requestId === r.id
        );
        return (
          '<li class="list-item"><div class="grow">' +
          "<strong>" + esc(r.from) + "</strong> → <strong>" + esc(r.to) + "</strong>" +
          '<div class="muted small">' + (r.control ? "Control" : "View") + " · " + fmtTime(r.requestedAt) +
          (r.reason ? " · " + esc(r.reason) : "") + "</div></div>" +
          (approved
            ? '<span class="badge ok">Approved</span>'
            : '<span class="badge warn">Awaiting approval</span> ' +
              '<button class="btn small ghost" data-action="cancel-request" data-id="' + esc(r.id) + '">Cancel</button>') +
          "</li>"
        );
      }).join("")
    : '<li class="list-item muted">No pending requests.</li>';

  const active = state.sessions.filter((s) => s && s.status === "active");
  $("sessionCount").textContent = String(active.length);
  $("sessionList").innerHTML = active.length
    ? active.map((s) =>
        '<li class="list-item"><div class="grow">' +
        "<strong>" + esc(s.from) + "</strong> → <strong>" + esc(s.to) + "</strong>" +
        '<div class="muted small">' + (s.control ? "Control" : "View") + " · started " + fmtTime(s.startedAt) + "</div></div>" +
        '<button class="btn small solid" data-action="view-session" data-id="' + esc(s.id) + '">View</button> ' +
        '<button class="btn small danger" data-action="end-session" data-id="' + esc(s.id) + '">End</button></li>'
      ).join("")
    : '<li class="list-item muted">No active sessions.</li>';

  const enabled = ids.filter((id) => employees[id].enabled).length;
  const control = ids.filter((id) => employees[id].permissions.control).length;
  const uploads = ids.filter((id) => employees[id].fileTransfer.allowUpload).length;
  $("policySummary").innerHTML =
    "<li><span>Enrolled machines</span><strong>" + ids.length + "</strong></li>" +
    "<li><span>Remote access enabled</span><strong>" + enabled + "</strong></li>" +
    "<li><span>Control permission granted</span><strong>" + control + "</strong></li>" +
    "<li><span>Upload allowed</span><strong>" + uploads + "</strong></li>" +
    "<li><span>Active sessions</span><strong>" + active.length + "</strong></li>";

  if (state.viewer.sessionId && !active.some((s) => s.id === state.viewer.sessionId)) {
    closeViewer();
  }
}

/* ---------- Employee editor ---------- */

function openEditor(id) {
  const e = state.policy.employees[id];
  if (!e) return;
  state.editingId = id;
  $("modalTitle").textContent = "Policy — " + id;
  $("fieldId").value = id;
  $("fieldName").value = e.name || id;
  $("fieldEnabled").checked = !!e.enabled;
  $("fieldTargets").value = e.targets.join(", ");
  $("fieldRestrictHours").checked = !!e.hours;
  $("fieldStart").value = (e.hours && e.hours.start) || "";
  $("fieldEnd").value = (e.hours && e.hours.end) || "";
  $("fieldView").checked = !!e.permissions.view;
  $("fieldControl").checked = !!e.permissions.control;
  $("fieldMax").value = e.maxConcurrentSessions || 1;
  $("fieldIPs").value = e.allowedIPs.join(", ");
  $("fieldDownload").checked = e.fileTransfer.allowDownload !== false;
  $("fieldUpload").checked = !!e.fileTransfer.allowUpload;
  $("modalError").textContent = "";
  syncHoursFields();
  $("employeeModal").showModal();
}

function syncHoursFields() {
  const on = $("fieldRestrictHours").checked;
  $("fieldStart").disabled = !on;
  $("fieldEnd").disabled = !on;
}

function splitList(value) {
  return String(value || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

const IP_RE = /^\d{1,3}(\.\d{1,3}){3}$/;

async function saveEmployee(event) {
  event.preventDefault();
  const id = state.editingId;
  if (!id) return;

  const restrict = $("fieldRestrictHours").checked;
  const start = $("fieldStart").value;
  const end = $("fieldEnd").value;
  if (restrict && (!start || !end)) {
    $("modalError").textContent = "Set both a start and an end time.";
    return;
  }

  const ips = splitList($("fieldIPs").value);
  const badIp = ips.find((ip) => !IP_RE.test(ip));
  if (badIp) {
    $("modalError").textContent = "Invalid IP address: " + badIp;
    return;
  }

  state.policy.employees[id] = {
    name: $("fieldName").value.trim() || id,
    enabled: $("fieldEnabled").checked,
    targets: splitList($("fieldTargets").value),
    hours: restrict ? { start, end } : null,
    permissions: { view: $("fieldView").checked, control: $("fieldControl").checked },
    maxConcurrentSessions: Math.max(1, parseInt($("fieldMax").value, 10) || 1),
    allowedIPs: ips,
    fileTransfer: {
      allowDownload: $("fieldDownload").checked,
      allowUpload: $("fieldUpload").checked
    }
  };

  const res = await rtAPI.policySave(state.policy);
  if (!res.ok) {
    $("modalError").textContent = res.error || "Failed to save policy.";
    return;
  }
  $("employeeModal").close();
  await load();
}

async function toggleEmployee(id) {
  const e = state.policy.employees[id];
  if (!e) return;
  e.enabled = !e.enabled;
  await rtAPI.policySave(state.policy);
  await load();
}

async function enrollMachine(machine) {
  if (!machine) return;
  if (!state.policy.employees[machine]) {
    state.policy.employees[machine] = newEmployeeRecord(machine);
    await rtAPI.policySave(state.policy);
    $("enrollInput").value = "";
    await load();
  }
  // Open the policy editor so the admin can enable access and pick targets.
  if (state.policy.employees[machine]) openEditor(machine);
}

/* ---------- Session request ---------- */

function fillRequestEmployees() {
  const employees = state.policy.employees || {};
  const ids = Object.keys(employees).sort();
  $("reqFrom").innerHTML = ids.map((id) => {
    const e = employees[id];
    return '<option value="' + esc(id) + '">' + esc(id) + (e.enabled ? "" : " (disabled)") + "</option>";
  }).join("");
  fillRequestTargets();
}

function fillRequestTargets() {
  const from = $("reqFrom").value;
  const emp = state.policy.employees && state.policy.employees[from];
  const targets = (emp && emp.targets) || [];
  $("reqTo").innerHTML = targets.length
    ? targets.map((t) => '<option value="' + esc(t) + '">' + esc(t) + "</option>").join("")
    : '<option value="">No allowed targets</option>';
  refreshPolicyCheck();
}

async function refreshPolicyCheck() {
  const from = $("reqFrom").value;
  const to = $("reqTo").value;
  const control = $("reqControl").checked;
  if (!from || !to) {
    $("policyCheck").innerHTML = '<span class="muted">Select a requester and target to preview the policy check.</span>';
    return;
  }
  const check = await rtAPI.checkAccess({ requesterId: from, targetId: to, control });
  const sameMachine = from === to
    ? '<div class="muted small">Self-connection: both apps run on this computer. The captured screen will show this app itself.</div>'
    : "";
  $("policyCheck").innerHTML = check.ok
    ? '<span class="badge ok">Policy allows this request</span> <span class="muted">(' + (control ? "control" : "view") + " access)</span>" + sameMachine
    : '<span class="badge danger">Policy would block this</span><ul class="reasons">' +
      check.reasons.map((r) => "<li>" + esc(r) + "</li>").join("") + "</ul>" + sameMachine;
}

async function openRequest() {
  const employees = Object.keys((state.policy && state.policy.employees) || {});
  if (!employees.length) {
    const online = Object.keys(state.presence);
    if (!online.length) {
      alert(
        "No machines are online yet. Start the employee client on the computer you want to connect to " +
        "(run `npm start`), then click Enroll in the Online machines panel or type its hostname here."
      );
      return;
    }
    const machine = online[0];
    state.policy.employees[machine] = newEmployeeRecord(machine);
    const res = await rtAPI.policySave(state.policy);
    if (!res.ok) {
      alert(res.error || "Could not save the policy.");
      return;
    }
    await load();
    alert(
      machine + " was added to the policy store (disabled). Enable it, add at least one allowed target " +
      "(its own name works for a one-computer demo), then save. The employee client will update within 2 seconds."
    );
    openEditor(machine);
    return;
  }
  fillRequestEmployees();
  $("reqReason").value = "";
  $("reqError").textContent = "";
  $("requestModal").showModal();
  refreshPolicyCheck();
}

async function sendRequest(event) {
  event.preventDefault();
  const from = $("reqFrom").value;
  const to = $("reqTo").value;
  const control = $("reqControl").checked;
  $("reqError").textContent = "";

  if (!from || !to) {
    $("reqError").textContent = "Select an employee and a target machine.";
    return;
  }
  if (state.requests.some((r) => r.from === from && r.to === to)) {
    $("reqError").textContent = "A pending request from " + from + " to " + to + " already exists.";
    return;
  }

  const check = await rtAPI.checkAccess({ requesterId: from, targetId: to, control });
  if (!check.ok) {
    $("reqError").textContent = check.reasons.join(" · ");
    return;
  }

  const request = {
    id: uid("req"),
    from,
    to,
    control,
    reason: $("reqReason").value.trim() || null,
    requestedAt: new Date().toISOString(),
    status: "pending"
  };

  const res = await rtAPI.writeJson("requests", request.id + ".json", request);
  if (!res.ok) {
    $("reqError").textContent = res.error || "Failed to write request.";
    return;
  }
  $("requestModal").close();
  await load();
}

async function endSession(id) {
  await rtAPI.endSession(id);
  await load();
}

async function cancelRequest(id) {
  await rtAPI.deleteFile("requests", id + ".json");
  await load();
}

/* ---------- remote viewer ---------- */

async function openViewer(id) {
  const session = state.sessions.find((s) => s && s.id === id);
  if (!session) return;
  state.viewer.sessionId = id;
  $("viewerTitle").textContent =
    "Remote screen — " + session.to + " (" + (session.control ? "control" : "view only") + ")";
  const img = $("viewerImage");
  img.removeAttribute("src");
  img.hidden = true;
  $("viewerEmpty").hidden = false;
  $("viewerTools").hidden = !session.control;
  $("viewerStatus").textContent = "Waiting for the employee client to stream frames…";
  $("viewerModal").showModal();
  await pollFrame();
  clearInterval(state.viewer.timer);
  state.viewer.timer = setInterval(pollFrame, 700);
}

async function pollFrame() {
  const id = state.viewer.sessionId;
  if (!id) return;
  const frame = await rtAPI.readJson("frames", id + ".json");
  if (!frame || !frame.dataUrl) return;
  const img = $("viewerImage");
  img.src = frame.dataUrl;
  img.hidden = false;
  $("viewerEmpty").hidden = true;
  $("viewerStatus").textContent = "Last frame " + new Date(frame.updatedAt).toLocaleTimeString();
}

function closeViewer() {
  clearInterval(state.viewer.timer);
  state.viewer = { sessionId: null, timer: null };
  if ($("viewerModal").open) $("viewerModal").close();
}

async function sendViewerInput(payload) {
  const id = state.viewer.sessionId;
  if (!id) return;
  const name = id + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6) + ".json";
  const res = await rtAPI.writeJson("input", name, payload);
  if (!res.ok) $("viewerStatus").textContent = res.error || "Failed to send input.";
}

$("viewerStage").addEventListener("click", async (event) => {
  const session = state.sessions.find((s) => s && s.id === state.viewer.sessionId);
  if (!session || !session.control) return;
  const img = $("viewerImage");
  if (img.hidden) return;
  const rect = img.getBoundingClientRect();
  if (
    event.clientX < rect.left || event.clientX > rect.right ||
    event.clientY < rect.top || event.clientY > rect.bottom
  ) {
    return;
  }
  const xPct = ((event.clientX - rect.left) / rect.width) * 100;
  const yPct = ((event.clientY - rect.top) / rect.height) * 100;
  await sendViewerInput({
    sessionId: session.id,
    kind: "click",
    xPct,
    yPct,
    at: new Date().toISOString()
  });
});

$("btnSendType").addEventListener("click", async () => {
  const text = $("viewerTypeInput").value;
  if (!text) return;
  const session = state.sessions.find((s) => s && s.id === state.viewer.sessionId);
  if (!session || !session.control) return;
  await sendViewerInput({
    sessionId: session.id,
    kind: "type",
    text,
    at: new Date().toISOString()
  });
  $("viewerTypeInput").value = "";
});

$("btnCloseViewer").addEventListener("click", closeViewer);
$("viewerModal").addEventListener("click", (event) => {
  if (event.target === $("viewerModal")) closeViewer();
});
$("btnEndViewer").addEventListener("click", async () => {
  const id = state.viewer.sessionId;
  if (!id) return;
  await endSession(id);
  closeViewer();
});

/* ---------- Wiring ---------- */

$("btnRefresh").addEventListener("click", load);
$("btnRequest").addEventListener("click", openRequest);

$("enrollForm").addEventListener("submit", (event) => {
  event.preventDefault();
  enrollMachine($("enrollInput").value.trim());
});

$("btnUseLocal").addEventListener("click", async () => {
  const id = await rtAPI.identity();
  $("enrollInput").value = id.machine;
  $("enrollInput").focus();
});

$("employeeBody").addEventListener("click", (event) => {
  const btn = event.target.closest("[data-action]");
  if (!btn) return;
  const id = btn.getAttribute("data-id");
  if (btn.getAttribute("data-action") === "edit") openEditor(id);
  else if (btn.getAttribute("data-action") === "toggle") toggleEmployee(id);
});

$("presenceList").addEventListener("click", (event) => {
  const btn = event.target.closest('[data-action="enroll"]');
  if (btn) enrollMachine(btn.getAttribute("data-machine"));
});

$("requestList").addEventListener("click", (event) => {
  const btn = event.target.closest('[data-action="cancel-request"]');
  if (btn) cancelRequest(btn.getAttribute("data-id"));
});

$("sessionList").addEventListener("click", (event) => {
  const btn = event.target.closest("[data-action]");
  if (!btn) return;
  if (btn.getAttribute("data-action") === "view-session") openViewer(btn.getAttribute("data-id"));
  else if (btn.getAttribute("data-action") === "end-session") endSession(btn.getAttribute("data-id"));
});

$("employeeForm").addEventListener("submit", saveEmployee);
$("fieldRestrictHours").addEventListener("change", syncHoursFields);

$("btnCloseTop").addEventListener("click", () => $("employeeModal").close());
$("btnCancel").addEventListener("click", () => $("employeeModal").close());
$("employeeModal").addEventListener("click", (event) => {
  if (event.target === $("employeeModal")) $("employeeModal").close();
});

$("requestForm").addEventListener("submit", sendRequest);
$("reqFrom").addEventListener("change", fillRequestTargets);
$("reqTo").addEventListener("change", refreshPolicyCheck);
$("reqControl").addEventListener("change", refreshPolicyCheck);
$("btnCloseReq").addEventListener("click", () => $("requestModal").close());
$("btnCancelReq").addEventListener("click", () => $("requestModal").close());
$("requestModal").addEventListener("click", (event) => {
  if (event.target === $("requestModal")) $("requestModal").close();
});

rtAPI.policyDir().then((dir) => {
  $("policyPath").textContent = "Policy store: " + dir;
});

load().then(() => {
  setInterval(load, 5000);
});

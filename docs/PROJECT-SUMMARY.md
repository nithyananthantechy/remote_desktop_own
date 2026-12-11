# NITECHSPARK Remote Desktop — Project Summary

**Product:** NITECHSPARK Remote Desktop
**Company:** NITECHSPARK · Nithyananthan TechSpark Solutions, Erode, Tamil Nadu
**Category:** Remote access / IT operations software
**Status:** v1.0.0 pilot (built, packaged, tested, published)
**Repo:** https://github.com/nithyananthantechy/remote_desktop_own
**Downloads:** https://github.com/nithyananthantechy/remote_desktop_own/releases/latest
**Product page:** deployed on Vercel from the same repo (`website/`)

---

## The problem

Small and mid-sized businesses usually have remote-access *tools*, not remote-access
*policy*. AnyDesk, TeamViewer and similar products are designed to connect first and ask
questions later. The business owner has no reliable way to say:

- this employee may only reach these computers,
- only between 09:00 and 18:00,
- view-only, not control,
- one session at a time,
- and files may come down but never go up.

That is a governance gap, and in practice it turns into data-leak risk, unlogged access and
unclear accountability.

## The product

NITECHSPARK Remote Desktop is a two-part Windows application where **the administrator
defines every rule, and both endpoints enforce them**.

| Component | Who uses it | What it does |
|---|---|---|
| Employee Client | Every staff computer | Reports presence, shows the employee their own policy, receives requests, approves/denies, streams the screen during an approved session, applies remote input only when permitted |
| Admin Console | IT administrator | Enrols machines, edits per-employee policy, previews policy checks, sends session requests, watches presence, opens a live remote view, ends sessions |

## Policy model (set centrally, enforced on both sides)

Per employee, the administrator controls:

1. **Enabled / disabled** — no requests or approvals when disabled
2. **Allowed targets** — an explicit list of machine names
3. **Working hours** — optional window, including overnight windows
4. **Permissions** — view and/or control
5. **Max concurrent sessions**
6. **Allowed source IPs**
7. **File transfer** — download allowed, upload blocked by default

A request is validated **twice**: when it is created, and again on the target machine at the
moment of approval. Revoking a rule stops new sessions immediately.

## How a session works

1. A request is written to the shared policy store.
2. The target machine's client shows the requester and asks the employee to approve.
3. On approval, an active session record is created and the target begins capturing its
   primary screen (JPEG frames, ~1 fps) into the store.
4. The admin viewer polls those frames and displays the live screen.
5. If the session has control permission, admin mouse/keyboard events are written to an input
   queue and injected on the target machine (PowerShell on Windows, `xdotool` on Linux,
   `osascript`/`cliclick` on macOS).
6. Either side can end the session; policy is re-checked at every step.

## Architecture

- **Electron** app, single codebase, role chosen by `--role admin` / `--role client`
  (also baked into each installer).
- **No server, no cloud account.** The "policy store" is a shared folder — a LAN share such as
  `\\ADMIN-PC\NITECHSPARK-RD` — holding `policy.json` plus `presence/`, `requests/`,
  `sessions/`, `frames/` and `input/`.
- `policy-engine.js` is the rules engine (`canAccess()`), with normalisation and defaults.
- `policy-path.js` resolves the store from `NITRO_POLICY_DIR`, then `config.json`, then a
  per-OS default.
- Renderers run with `contextIsolation: true`, `nodeIntegration: false`, and a narrow preload
  bridge; both pages carry a CSP.
- `tools/build-windows.js` produces two side-by-side installers (separate app IDs), stamps the
  logo and version metadata with `rcedit`, and builds NSIS setups.

## What ships

| Item | Detail |
|---|---|
| Client installer | `NITECHSPARK-RemoteDesktop-Client-1.0.0-Setup.exe` (~73 MB) |
| Admin installer | `NITECHSPARK-RemoteDesktop-Admin-1.0.0-Setup.exe` (~73 MB) |
| Brand | Vector logo (`build/icon.svg`) → app icon, favicons, in-app marks |
| Download page | Static site (`website/`), zero-config Vercel output, installers served from GitHub Releases |
| Deployment scripts | `deploy/create-policy-share.ps1`, `deploy/config.example.json` |

## Verified

- Policy engine tests: targets, hours, view/control, session caps, disabled state, IP rules,
  upload blocked / download allowed
- End-to-end: request → policy check → approval → session → max-session enforcement
- Both installers boot with zero JS errors; packaged role metadata verified
  (`client` / `admin`); logo embedded in the executable
- Published release assets return HTTP 200

## Honest limitations (v1.0.0)

- Screen sharing is a ~1 fps frame stream through a shared folder, not real-time video.
- Every machine must reach the same folder → office LAN or VPN. No NAT traversal / internet relay.
- Installers are unsigned; SmartScreen warns on first run.
- macOS needs Accessibility permission (and `cliclick` for mouse control); Linux input needs
  X11 and `xdotool`.
- The admin console can act on whichever policy folder it is pointed at — protect the share
  with proper ACLs in production.

## Next

1. Real-time streaming (WebRTC) and an internet relay for remote staff.
2. Code-signing certificate and installer branding.
3. Signed audit log of every request, approval and control action.
4. File-transfer module that enforces the download/upload flags in the UI, not only in policy.

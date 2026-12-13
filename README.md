# NITECHSPARK Remote Desktop

Remote access for company computers, with a central admin policy that decides exactly how
each employee may use it. Two installers, one shared policy folder.

**Links:** [Product page](website/index.html) · [Live site](https://nithyananthantechy.github.io/remote_desktop_own/) · [Downloads](https://github.com/nithyananthantechy/remote_desktop_own/releases/latest) · [NITECHSPARK](https://nitechspark.site) · [Company on LinkedIn](https://www.linkedin.com/company/nitechsparktech) · [Founder on LinkedIn](https://www.linkedin.com/in/nithyananthan-nagarajan)

**Docs:** [Project summary](docs/PROJECT-SUMMARY.md) · [LinkedIn launch copy](docs/LINKEDIN-POSTS.md)

## What gets installed

| Installer | Who installs it | Role |
|---|---|---|
| `NITECHSPARK-RemoteDesktop-Client-1.0.0-Setup.exe` | Every employee computer | `client` |
| `NITECHSPARK-RemoteDesktop-Admin-1.0.0-Setup.exe` | The IT administrator's PC | `admin` |

They have separate app IDs, so both can be installed on the same computer for testing.

## Live deployment (office LAN)

### 1. Admin PC — create the shared policy folder

In PowerShell **as Administrator**, from the project folder:

```powershell
powershell -ExecutionPolicy Bypass -File deploy\create-policy-share.ps1
```

This creates `C:\NITECHSPARK-RD` with the `presence`, `requests`, `sessions`, `frames` and
`input` subfolders, and shares it as `\\<ADMIN-PC>\NITECHSPARK-RD`.

### 2. Every PC — point at the share

Create `%APPDATA%\NITECHSPARK\RemoteDesktop\config.json`:

```json
{ "policyDir": "\\\\ADMIN-PC\\NITECHSPARK-RD" }
```

Resolution order used by the app:

1. `NITRO_POLICY_DIR` environment variable
2. `policyDir` in `config.json`
3. per-OS default (`%APPDATA%\NITECHSPARK\RemoteDesktop` on Windows)

### 3. Install

- Admin PC: run the Admin Console installer.
- Employee PCs: run the Client installer.
- Excellent choice for rollout: copy the client installer to a network share and send staff
  the download page.

### 4. Enroll and set policy

1. Open **NITECHSPARK Remote Desktop Admin** on the admin PC.
2. A machine running the client appears under **Online machines** within ~10 s. Click **Enroll**.
3. In the policy editor:
   - enable **Remote access enabled**
   - add **Allowed targets** (hostnames of the machines the employee may reach)
   - set **hours** if access should be limited to working time
   - choose **View** and/or **Control**
   - set **Max concurrent sessions** and **Allowed IPs**
   - file transfer: **download allowed**, **upload blocked** (default)
4. **Save policy** — clients pick it up within ~2 s.

## How a session runs

1. A request is written to `requests/<id>.json` and checked against policy.
2. The target machine sees it and must approve; policy is re-checked at approval time.
3. Approval creates `sessions/<id>.json` with `status: "active"`.
4. The target captures its primary screen to `frames/<sessionId>.json` (~1 fps JPEG).
5. The admin viewer polls that file and displays the live screen.
6. If the session has `control: true`, admin clicks/keys are written to `input/` and injected
   on the target by `input-injector.js`.

## Policy rules enforced

- Machine disabled → no requests, no approvals
- Target not in the employee's allowed list → denied
- Outside the configured hours → denied
- `control: true` without control permission → denied
- Active session count at the per-employee limit → denied
- Source IP not in the allow-list → denied
- Upload blocked while download allowed → file rules follow the policy

## Build from source

```powershell
npm install
npm run icons         # optional: regenerate icons from build/icon.svg
npm run dist:client   # employee installer
npm run dist:admin    # admin installer
```

Installers land in `release\`. The public download page is `website\` — copy the two `.exe`
files into `website\downloads\` and deploy the folder to Vercel/GitHub Pages (or any static
host). See `website\README.md` for the hosting size limits.

Preview the download page locally:

```powershell
npm run site          # http://127.0.0.1:8123
```

## Branding

The app icon and logo live in `build/icon.svg` (vector source). `npm run icons` renders every
required size:

- `build/icon.png` + `build/icon.ico` — Windows executable and installer icon
- `brand-logo.png` — in-app header mark and window icon
- `website/assets/*` — page logo, favicon, apple-touch-icon

Both platform builds stamp the logo and version metadata into the executable with `rcedit`
(see `tools/build-windows.js`) because electron-builder's own signing step needs Windows
symlink privileges this machine does not have.

## Run from source (development)

```powershell
npm start              # client role
npm run start:admin    # admin role
```

Set `NITRO_POLICY_DIR` to a test folder if you do not want to touch the real policy store.

## Known limitations (v1.0.0)

- Screen sharing is a ~1 fps frame stream through the shared folder, not real-time video.
- Every machine needs access to the same folder → LAN or VPN. No internet relay / NAT traversal.
- Installers are unsigned; SmartScreen will warn on first run.
- macOS needs Accessibility permission (and `cliclick` for mouse control); Linux input needs X11
  and `xdotool`.
- The Admin Console reads/writes whatever `policyDir` it is configured with — protect the share
  with proper ACLs in production.

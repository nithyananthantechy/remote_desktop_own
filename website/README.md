# Publishing the download page

**Live now:** https://nithyananthantechy.github.io/remote_desktop_own/

The repo is served by **GitHub Pages** (branch `main`, root). The root `index.html` forwards to
`website/`, which is the real page. Installers come from the GitHub Release, so Pages only
serves ~1 MB of HTML/CSS/images.

Vercel is also pre-wired: import the repo at <https://vercel.com/new>, press Deploy, and the
root `vercel.json` serves `website/` directly (`outputDirectory`). If your plan ignores that
setting, set **Root Directory** to `website` instead.

This folder is a static site: `index.html`, `vercel.json`, `assets/` (logo and favicons), and
the two installers in `downloads/` (local only, git-ignored).

## This repository is already wired for Vercel

The two installers are published as assets of the **v1.0.0 GitHub Release**, and the page
links to:

```
https://github.com/nithyananthantechy/remote_desktop_own/releases/latest/download/NITECHSPARK-RemoteDesktop-Client-1.0.0-Setup.exe
https://github.com/nithyananthantechy/remote_desktop_own/releases/latest/download/NITECHSPARK-RemoteDesktop-Admin-1.0.0-Setup.exe
```

Because of that, the deployment only contains the page (~1 MB), which is well under Vercel's
100 MB Hobby limit — the installers never touch the deployment.

The repository root `vercel.json` sets `outputDirectory` to `website`, so importing the repo
at <https://vercel.com/new> needs **no settings**: choose the repo and press Deploy.

If your Vercel plan or settings ignore `outputDirectory`, set **Root Directory** to `website`
in the project settings instead — the result is identical.

### New version checklist

1. `npm run dist:client` and `npm run dist:admin`
2. Create a new GitHub Release (e.g. `v1.0.1`) and upload both EXEs
3. Update the version number and SHA-256 values in `index.html`

The page also pre-checks installers it hosts itself (same-origin only) and shows a
"contact IT" notice instead of a raw 404 if a file is missing.

## Vercel Hobby has a 100 MB upload limit

The two installers are ~73 MB **each** (~146 MB total), so a deployment that bundles both
`.exe` files would fail. That is why they live on the GitHub Release instead. If you ever want
them inside the deployment, use Vercel Pro (1 GB) or another static host.

## Local preview

```powershell
npm run site      # from the project root
# or
cd website
python -m http.server 8123
```

Open <http://127.0.0.1:8123>. The bundled `tools/serve-website.js` supports range requests, so
large installer downloads are resumable.

## Checksums

```
SHA-256  CCE0512120781694A0542DABCF75555F41A6B7E2DF4A886BA105FEBA4A2ACDAD  Admin
SHA-256  A7DA90EE71E2A2B1DBC467863C0EA583EB4155CC36A3D6E62DD38CF2E75AAEA1  Client
```

Recompute after every rebuild:

```powershell
Get-FileHash .\downloads\*.exe -Algorithm SHA256
```


## Checksums

```
SHA-256  CCE0512120781694A0542DABCF75555F41A6B7E2DF4A886BA105FEBA4A2ACDAD  Admin
SHA-256  A7DA90EE71E2A2B1DBC467863C0EA583EB4155CC36A3D6E62DD38CF2E75AAEA1  Client
```

Recompute after every rebuild:

```powershell
Get-FileHash .\downloads\*.exe -Algorithm SHA256
```

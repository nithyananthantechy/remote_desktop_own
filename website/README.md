# Publishing the download page

This folder is a static site: `index.html`, `vercel.json`, `assets/` (logo and favicons), and
the two installers in `downloads/`.

## Important: Vercel Hobby has a 100 MB upload limit

The two installers are ~73 MB **each** (~146 MB total), so a Hobby deployment that includes
both `.exe` files will fail. Pick one of these:

### Option A (free, simplest) — GitHub Pages

GitHub Pages allows a 1 GB site with individual files up to 100 MB, so **both installers fit**.
Push this folder to a repo, enable **Settings → Pages → Deploy from branch**, and the page works
with the relative `./downloads/...` links unchanged.

### Option B (free) — page on Vercel, installers on GitHub Releases

1. Create a GitHub repo, e.g. `nitechspark/remote-desktop-releases` (public).
2. Go to **Releases → Draft a new release**, tag `v1.0.0`, and attach:
   - `NITECHSPARK-RemoteDesktop-Client-1.0.0-Setup.exe`
   - `NITECHSPARK-RemoteDesktop-Admin-1.0.0-Setup.exe`
3. Publish the release. The permanent links are:

   ```
   https://github.com/<owner>/<repo>/releases/latest/download/NITECHSPARK-RemoteDesktop-Client-1.0.0-Setup.exe
   https://github.com/<owner>/<repo>/releases/latest/download/NITECHSPARK-RemoteDesktop-Admin-1.0.0-Setup.exe
   ```

4. In `index.html`, replace the two `href="./downloads/..."` values with those URLs.
5. Delete the `downloads/` folder (so the deployment stays under 100 MB) and deploy:

   ```powershell
   npx vercel --prod
   ```

The page checks each installer with a `HEAD` request. If a file is missing it disables the
button and shows a "contact IT" notice instead of opening a raw 404 page.

### Option C (paid) — everything on Vercel Pro

Vercel Pro allows a 1 GB deployment. Keep `downloads/` in place and run `npx vercel --prod`.

### Option D — intranet / own server

The page works from any static host with no size limit (IIS, nginx, S3, Cloudflare R2). Upload
the whole folder as-is; the relative `./downloads/...` links keep working.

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

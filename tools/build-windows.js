// Builds the Windows installers.
//
// electron-builder cannot run its own rcedit step here: it unpacks a code-signing
// cache that contains macOS symlinks, and creating symlinks needs a privilege
// this machine does not have. So we package unsigned, stamp the icon and version
// info ourselves with rcedit, then build the NSIS installer from that directory.
//
// Usage: node tools/build-windows.js client|admin

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const root = path.join(__dirname, "..");
const role = (process.argv[2] || "client").toLowerCase();
if (role !== "client" && role !== "admin") {
  console.error("Usage: node tools/build-windows.js client|admin");
  process.exit(1);
}

const isAdmin = role === "admin";
const productName = isAdmin ? "NITECHSPARK Remote Desktop Admin" : "NITECHSPARK Remote Desktop";
const appId = isAdmin ? "site.nitechspark.remotedesktop.admin" : "site.nitechspark.remotedesktop";
const artifactName = "NITECHSPARK-RemoteDesktop-" + (isAdmin ? "Admin" : "Client") + "-${version}-Setup.${ext}";
const unpacked = path.join(root, "release", "win-unpacked");
const exePath = path.join(unpacked, productName + ".exe");

function run(args) {
  console.log("\n> electron-builder " + args.join(" "));
  execFileSync(process.execPath, [path.join(root, "node_modules", "electron-builder", "cli.js"), ...args], {
    cwd: root,
    stdio: "inherit"
  });
}

function findRcedit() {
  const cache = path.join(process.env.LOCALAPPDATA || "", "electron-builder", "Cache", "winCodeSign");
  const stack = [cache];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.name.toLowerCase() === "rcedit-x64.exe") return full;
    }
  }
  return null;
}

function main() {
  // Always refresh the icon assets so a logo edit flows into the build.
  execFileSync(process.execPath, [path.join(__dirname, "make-icons.js")], { cwd: root, stdio: "inherit" });

  // 1. Package the app directory without touching the executable.
  fs.rmSync(unpacked, { recursive: true, force: true });
  run(["--dir", "-c.extraMetadata.role=" + role, "-c.productName=" + productName]);

  if (!fs.existsSync(exePath)) {
    throw new Error("Expected executable not found: " + exePath);
  }

  // 2. Stamp the logo and Windows version metadata.
  const rcedit = findRcedit();
  if (!rcedit) {
    throw new Error("rcedit-x64.exe not found in the electron-builder cache. Run any electron-builder build once to populate it.");
  }
  console.log("\n> rcedit " + path.relative(root, exePath));
  execFileSync(rcedit, [
    exePath,
    "--set-icon", path.join(root, "build", "icon.ico"),
    "--set-file-version", "1.0.0",
    "--set-product-version", "1.0.0",
    "--set-version-string", "ProductName", productName,
    "--set-version-string", "FileDescription", productName,
    "--set-version-string", "CompanyName", "NITECHSPARK",
    "--set-version-string", "LegalCopyright", "Copyright (c) 2026 NITECHSPARK",
    "--set-version-string", "OriginalFilename", path.basename(exePath)
  ], { stdio: "inherit" });

  // 3. Build the installer from the stamped directory.
  run([
    "--win", "nsis",
    "--prepackaged", unpacked,
    "-c.extraMetadata.role=" + role,
    "-c.appId=" + appId,
    "-c.productName=" + productName,
    "-c.nsis.shortcutName=" + productName,
    "-c.nsis.artifactName=" + artifactName
  ]);

  const setup = path.join(root, "release", "NITECHSPARK-RemoteDesktop-" + (isAdmin ? "Admin" : "Client") + "-1.0.0-Setup.exe");
  console.log("\nDone: " + setup + " (" + (fs.statSync(setup).size / 1048576).toFixed(1) + " MB)");
}

main();

// Rasterizes build/icon.svg into every icon size the app and website need.
// Usage: node tools/make-icons.js
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const root = path.join(__dirname, "..");
const svgPath = path.join(root, "build", "icon.svg");
const svg = fs.readFileSync(svgPath);
const webAssets = path.join(root, "website", "assets");

const targets = [
  { file: path.join(root, "build", "icon.png"), size: 1024 },
  { file: path.join(root, "brand-logo.png"), size: 128 },
  { file: path.join(webAssets, "logo.png"), size: 512 },
  { file: path.join(webAssets, "logo-128.png"), size: 128 },
  { file: path.join(webAssets, "favicon-32.png"), size: 32 },
  { file: path.join(webAssets, "favicon-16.png"), size: 16 },
  { file: path.join(webAssets, "apple-touch-icon.png"), size: 180 }
];

// Windows .ico that embeds PNG frames (supported since Vista).
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

function buildIco(frames) {
  const count = frames.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(count, 4);

  const entries = [];
  let offset = 6 + count * 16;
  for (const frame of frames) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(frame.size >= 256 ? 0 : frame.size, 0); // width
    entry.writeUInt8(frame.size >= 256 ? 0 : frame.size, 1); // height
    entry.writeUInt8(0, 2); // palette
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(frame.data.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += frame.data.length;
  }
  return Buffer.concat([header, ...entries, ...frames.map((f) => f.data)]);
}

(async () => {
  fs.mkdirSync(webAssets, { recursive: true });

  for (const t of targets) {
    await sharp(svg, { density: 384 })
      .resize(t.size, t.size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toFile(t.file);
    console.log("wrote", path.relative(root, t.file), t.size);
  }

  const frames = [];
  for (const size of ICO_SIZES) {
    const data = await sharp(svg, { density: 384 }).resize(size, size).png().toBuffer();
    frames.push({ size, data });
  }
  const ico = buildIco(frames);
  fs.writeFileSync(path.join(root, "build", "icon.ico"), ico);
  fs.writeFileSync(path.join(webAssets, "favicon.ico"), ico);
  console.log("wrote build/icon.ico and website/assets/favicon.ico", ico.length, "bytes");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

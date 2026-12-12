import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, '..');
const publicDir = path.join(rootDir, 'public');

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// Precompute CRC-32 lookup table
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);

  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRgba(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type: None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    PNG_SIGNATURE,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Signed distance to an axis-aligned rounded rectangle centered at (cx, cy).
 */
function sdRoundedBox(px, py, cx, cy, halfW, halfH, radius) {
  const dx = Math.abs(px - cx) - halfW + radius;
  const dy = Math.abs(py - cy) - halfH + radius;
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return outside + inside - radius;
}

/**
 * Alpha-composite src RGBA over dst RGBA in place.
 */
function blendOver(dst, idx, r, g, b, a) {
  const sa = clamp(a, 0, 1);
  if (sa <= 0) {
    return;
  }
  const da = dst[idx + 3] / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) {
    return;
  }
  dst[idx] = Math.round((r * sa + dst[idx] * da * (1 - sa)) / outA);
  dst[idx + 1] = Math.round((g * sa + dst[idx + 1] * da * (1 - sa)) / outA);
  dst[idx + 2] = Math.round((b * sa + dst[idx + 2] * da * (1 - sa)) / outA);
  dst[idx + 3] = Math.round(outA * 255);
}

/**
 * Render a clean modern rounded dark-blue/cyan HA Drawer icon.
 */
function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const aa = 1.2 / size;

  for (let py = 0; py < size; py += 1) {
    const y = (py + 0.5) / size;
    for (let px = 0; px < size; px += 1) {
      const x = (px + 0.5) / size;
      const idx = (py * size + px) * 4;

      // Outer rounded square container
      const dOuter = sdRoundedBox(x, y, 0.5, 0.5, 0.45, 0.45, 0.16);
      const outerAlpha = 1 - smoothstep(-aa, aa, dOuter);
      if (outerAlpha <= 0) {
        continue;
      }

      // Deep navy-to-slate diagonal gradient with subtle top-right cyan glow
      const diag = clamp(x * 0.45 + y * 0.55, 0, 1);
      const glow = Math.exp(-((x - 0.78) ** 2 + (y - 0.22) ** 2) * 5.5);
      const bgR = Math.round(10 + diag * 12 + glow * 16);
      const bgG = Math.round(22 + diag * 24 + glow * 64);
      const bgB = Math.round(44 + diag * 36 + glow * 86);
      blendOver(rgba, idx, bgR, bgG, bgB, outerAlpha);

      // Subtle cyan rim stroke on outer rounded box
      const rimDist = Math.abs(dOuter + 0.015);
      const rimAlpha = (1 - smoothstep(0.004, 0.016, rimDist)) * outerAlpha * 0.65;
      blendOver(rgba, idx, 56, 189, 248, rimAlpha);

      // Left subtle TV viewport accent lines
      const dLeftFrame = sdRoundedBox(x, y, 0.31, 0.5, 0.17, 0.26, 0.05);
      const leftAlpha = (1 - smoothstep(-aa, aa, dLeftFrame)) * 0.16;
      blendOver(rgba, idx, 148, 163, 184, leftAlpha);

      // Right floating glass drawer panel
      const dDrawer = sdRoundedBox(x, y, 0.66, 0.5, 0.18, 0.31, 0.065);
      const drawerFill = 1 - smoothstep(-aa, aa, dDrawer);
      blendOver(rgba, idx, 24, 52, 86, drawerFill * 0.92);

      // Drawer cyan highlight border
      const dDrawerRim = Math.abs(dDrawer + 0.008);
      const drawerRim = (1 - smoothstep(0.003, 0.012, dDrawerRim)) * 0.85;
      blendOver(rgba, idx, 56, 189, 248, drawerRim);

      // Three modern tile/toggle pills inside the drawer
      // Top active cyan pill (Home Assistant light on)
      const dPill1 = sdRoundedBox(x, y, 0.66, 0.33, 0.125, 0.048, 0.032);
      const pill1Alpha = 1 - smoothstep(-aa, aa, dPill1);
      blendOver(rgba, idx, 56, 189, 248, pill1Alpha * 0.96);

      // Active dot inside top pill
      const dDot1 = Math.hypot(x - 0.59, y - 0.33) - 0.024;
      const dot1Alpha = 1 - smoothstep(-aa, aa, dDot1);
      blendOver(rgba, idx, 240, 249, 255, dot1Alpha);

      // Middle pill (half-filled slider)
      const dPill2 = sdRoundedBox(x, y, 0.66, 0.5, 0.125, 0.048, 0.032);
      const pill2Alpha = 1 - smoothstep(-aa, aa, dPill2);
      blendOver(rgba, idx, 51, 65, 85, pill2Alpha * 0.85);
      if (x < 0.68) {
        blendOver(rgba, idx, 34, 211, 238, pill2Alpha * 0.72);
      }

      // Bottom pill
      const dPill3 = sdRoundedBox(x, y, 0.66, 0.67, 0.125, 0.048, 0.032);
      const pill3Alpha = 1 - smoothstep(-aa, aa, dPill3);
      blendOver(rgba, idx, 51, 65, 85, pill3Alpha * 0.85);

      // Minimal Home roof chevron on the left screen area
      const roofDistLeft = Math.abs(y - (0.48 - (x - 0.21) * 0.95));
      const roofDistRight = Math.abs(y - (0.385 + (x - 0.31) * 0.95));
      const inLeftSlope = x >= 0.2 && x <= 0.315;
      const inRightSlope = x >= 0.305 && x <= 0.42;
      const roofStroke = Math.min(inLeftSlope ? roofDistLeft : 1, inRightSlope ? roofDistRight : 1);
      const roofAlpha = (1 - smoothstep(0.012, 0.022, roofStroke)) * 0.95;
      blendOver(rgba, idx, 224, 242, 254, roofAlpha);

      // Small house body under roof
      const dHouse = sdRoundedBox(x, y, 0.31, 0.555, 0.072, 0.062, 0.015);
      const houseAlpha = (1 - smoothstep(-aa, aa, dHouse)) * 0.9;
      blendOver(rgba, idx, 56, 189, 248, houseAlpha);
    }
  }

  return encodePngRgba(size, size, rgba);
}

fs.mkdirSync(publicDir, { recursive: true });

const targets = [
  { file: 'icon.png', size: 80 },
  { file: 'largeIcon.png', size: 130 },
];

for (const target of targets) {
  const outPath = path.join(publicDir, target.file);
  const png = renderIcon(target.size);
  fs.writeFileSync(outPath, png);
  console.log(
    `Generated ${path.relative(rootDir, outPath)} (${target.size}x${target.size}, ${png.length} bytes)`,
  );
}

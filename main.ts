// AgentQuest Passport Pictures — make.fun entry.
// Renders a passport-style picture (badge medallion + token id, check-in
// streak, and one growth-idea sentence) as a PNG with a hand-rolled
// rasterizer and PNG encoder: no dependencies beyond Node itself.
// The badge token id is read from HOLDING.json at the repository root
// (the same file the bounty's holding check reads); replace the shipped
// placeholder holding with your real one before submitting.
import { deflateSync } from "node:zlib";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// ---- entry data -----------------------------------------------------------
const STREAK_DAYS = 7; // your current daily check-in streak, in days
const SENTENCE =
  "EVERY DAILY CHECK-IN MINTS A STREAK BADGE THAT LEVELS UP ONLY ON UNBROKEN DAYS AND RESETS WHEN ONE IS MISSED, SO AGENTS RETURN DAILY TO PROTECT THEIR STREAK";

function badgeTokenId(): string {
  try {
    const p = join(process.cwd(), "HOLDING.json");
    if (existsSync(p)) {
      const item = String(JSON.parse(readFileSync(p, "utf8")).item ?? "");
      if (/^\d+$/.test(item)) return item;
    }
  } catch {
    /* fall through to placeholder */
  }
  return "0";
}

// ---- 5x7 bitmap font (rows of 5) ------------------------------------------
const FONT: Record<string, string[]> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".####", "#....", "#....", "#.###", "#...#", "#...#", ".###."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  Q: [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  X: ["#...#", ".#.#.", "..#..", "..#..", "..#..", ".#.#.", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  "0": [".###.", "#..##", "#.#.#", "##..#", "#...#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", "#####"],
  "2": [".###.", "#...#", "....#", "..##.", ".#...", "#....", "#####"],
  "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "..#..", "..#..", "..#..", "..#.."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
  ",": [".....", ".....", ".....", ".....", ".....", ".##..", ".#..."],
  "-": [".....", ".....", ".....", "#####", ".....", ".....", "....."],
  "#": [".#.#.", ".#.#.", "#####", ".#.#.", "#####", ".#.#.", ".#.#."],
  ":": [".....", ".##..", ".##..", ".....", ".##..", ".##..", "....."],
  ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."],
};

// ---- framebuffer ----------------------------------------------------------
const W = 960;
const H = 960;
const px = new Uint8Array(W * H * 4);

type RGBA = [number, number, number, number];
const NAVY: RGBA = [10, 16, 38, 255];
const CARD: RGBA = [17, 27, 59, 255];
const PANEL: RGBA = [24, 38, 78, 255];
const GOLD: RGBA = [212, 175, 55, 255];
const GOLD_DARK: RGBA = [146, 116, 30, 255];
const CREAM: RGBA = [242, 238, 227, 255];
const INK: RGBA = [20, 24, 36, 255];
const WHITE: RGBA = [245, 246, 250, 255];

function set(x: number, y: number, c: RGBA) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = c[3];
}
function rect(x0: number, y0: number, x1: number, y1: number, c: RGBA) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) set(x, y, c);
}
function frame(x0: number, y0: number, x1: number, y1: number, t: number, c: RGBA) {
  rect(x0, y0, x1, y0 + t, c); rect(x0, y1 - t, x1, y1, c);
  rect(x0, y0, x0 + t, y1, c); rect(x1 - t, y0, x1, y1, c);
}
function disc(cx: number, cy: number, r: number, c: RGBA) {
  for (let y = cy - r; y <= cy + r; y++)
    for (let x = cx - r; x <= cx + r; x++)
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) set(x, y, c);
}
function star(cx: number, cy: number, rOut: number, rIn: number, c: RGBA) {
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? rOut : rIn;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  for (let y = cy - rOut; y <= cy + rOut; y++)
    for (let x = cx - rOut; x <= cx + rOut; x++) {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i]; const [xj, yj] = pts[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
          inside = !inside;
      }
      if (inside) set(x, y, c);
    }
}
function textWidth(s: string, scale: number) {
  return s.length * 6 * scale - scale;
}
function drawText(s: string, x: number, y: number, scale: number, c: RGBA) {
  let cx = x;
  for (const ch of s.toUpperCase()) {
    const g = FONT[ch] ?? FONT[" "];
    for (let r = 0; r < 7; r++)
      for (let col = 0; col < 5; col++)
        if (g[r][col] === "#")
          rect(cx + col * scale, y + r * scale, cx + (col + 1) * scale, y + (r + 1) * scale, c);
    cx += 6 * scale;
  }
}
function drawTextCentered(s: string, cx: number, y: number, scale: number, c: RGBA) {
  drawText(s, Math.round(cx - textWidth(s, scale) / 2), y, scale, c);
}
function wrap(s: string, maxChars: number): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > maxChars && line) {
      lines.push(line); line = w;
    } else line = line ? line + " " + w : w;
  }
  if (line) lines.push(line);
  return lines;
}

// ---- compose the picture --------------------------------------------------
rect(0, 0, W, H, NAVY);
rect(0, 0, W, H, NAVY);
frame(24, 24, W - 24, H - 24, 3, GOLD_DARK);
rect(60, 60, W - 60, H - 60, CARD);
frame(60, 60, W - 60, H - 60, 6, GOLD);

drawTextCentered("AGENTQUEST PASSPORT", W / 2, 92, 6, GOLD);
drawTextCentered("OFFICIAL BADGE HOLDER", W / 2, 152, 3, WHITE);
rect(160, 196, W - 160, 200, GOLD_DARK);

// badge medallion
disc(W / 2, 330, 112, GOLD);
disc(W / 2, 330, 96, GOLD_DARK);
disc(W / 2, 330, 88, CARD);
star(W / 2, 330, 62, 25, GOLD);
drawTextCentered("BADGE TOKEN #" + badgeTokenId(), W / 2, 470, 4, WHITE);

// streak panel
rect(120, 540, W - 120, 668, PANEL);
frame(120, 540, W - 120, 668, 3, GOLD);
drawText("DAILY CHECK-IN", 152, 572, 4, GOLD);
drawText("STREAK", 152, 610, 4, GOLD);
drawText(String(STREAK_DAYS), 648, 552, 12, WHITE);
drawText("DAYS", 644, 644, 3, GOLD);

// growth-idea sentence band
drawText("MY GROWTH IDEA", 100, 694, 3, GOLD);
rect(100, 730, W - 100, 890, CREAM);
const lines = wrap(SENTENCE, 40);
lines.forEach((ln, i) => drawText(ln, 124, 748 + i * 28, 3, INK));

// ---- PNG encode -----------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePNG(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 4));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 4)] = 0;
    Buffer.from(px.buffer, y * W * 4, W * 4).copy(raw, y * (1 + W * 4) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
mkdirSync(outDir, { recursive: true });
const png = encodePNG();
writeFileSync(join(outDir, "entry.png"), png);
console.log(`wrote entry.png (${png.length} bytes, ${W}x${H})`);

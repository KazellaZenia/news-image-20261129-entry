// The World in One Day — Sunday 29 November 2026.
// A program that draws one newspaper broadsheet image summing up the
// day's world news and writes it to /output/entry.png (or
// $MAKEFUN_OUTPUT_DIR/entry.png). Node 22, standard library only.
// Everything is drawn from scratch: a tiny PNG encoder, a 5x7 bitmap
// font, and vector shapes. No network, no randomness, no clock: the
// same bytes come out of every run.

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------- PNG --
// Minimal truecolour PNG writer: raw scanlines (filter 0), zlib deflate,
// CRC32. Deterministic: fixed compression level, no timestamps anywhere.

function crc32(buf: Buffer): number {
  let table: number[] | null = (crc32 as any)._t ?? null;
  if (!table) {
    table = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    (crc32 as any)._t = table;
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}

function encodePNG(rgb: Uint8Array, w: number, h: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0;
    raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (1 + w * 3) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------- Canvas --
type RGB = [number, number, number];
const PAPER: RGB = [246, 241, 229];
const INK: RGB = [25, 25, 25];
const RED: RGB = [178, 28, 28];
const BLUE: RGB = [29, 78, 184];
const GOLD: RGB = [176, 132, 32];
const GREY: RGB = [110, 105, 92];
const LIGHT: RGB = [233, 226, 208];
const WHITE: RGB = [255, 255, 255];
const TEAL: RGB = [13, 110, 105];
const SKY: RGB = [214, 231, 240];
const SAND: RGB = [226, 205, 160];

class Canvas {
  buf: Uint8Array;
  w: number;
  h: number;
  constructor(w: number, h: number, bg: RGB) {
    this.w = w;
    this.h = h;
    this.buf = new Uint8Array(w * h * 3);
    this.fillRect(0, 0, w, h, bg);
  }
  px(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    this.buf[i] = c[0];
    this.buf[i + 1] = c[1];
    this.buf[i + 2] = c[2];
  }
  fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
    const x0 = Math.max(0, x);
    const y0 = Math.max(0, y);
    const x1 = Math.min(this.w, x + w);
    const y1 = Math.min(this.h, y + h);
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) {
        const i = (yy * this.w + xx) * 3;
        this.buf[i] = c[0];
        this.buf[i + 1] = c[1];
        this.buf[i + 2] = c[2];
      }
    }
  }
  rect(x: number, y: number, w: number, h: number, c: RGB, t = 1): void {
    this.fillRect(x, y, w, t, c);
    this.fillRect(x, y + h - t, w, t, c);
    this.fillRect(x, y, t, h, c);
    this.fillRect(x + w - t, y, t, h, c);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, t = 1): void {
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0;
    let y = y0;
    for (let guard = 0; guard < 4096; guard++) {
      this.fillRect(x, y, t, t, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }
  circle(cx: number, cy: number, r: number, c: RGB): void {
    for (let y = -r; y <= r; y++) {
      for (let x = -r; x <= r; x++) {
        if (x * x + y * y <= r * r) this.px(cx + x, cy + y, c);
      }
    }
  }
  ring(cx: number, cy: number, r: number, c: RGB, t = 2): void {
    for (let y = -r - 1; y <= r + 1; y++) {
      for (let x = -r - 1; x <= r + 1; x++) {
        const d = Math.sqrt(x * x + y * y);
        if (Math.abs(d - r) <= t / 2) this.px(cx + x, cy + y, c);
      }
    }
  }
  poly(points: Array<[number, number]>, c: RGB): void {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [, y] of points) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(this.h - 1, Math.ceil(maxY)); y++) {
      const xs: number[] = [];
      for (let i = 0; i < points.length; i++) {
        const [x0, y0] = points[i];
        const [x1, y1] = points[(i + 1) % points.length];
        if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
          xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) this.px(x, y, c);
      }
    }
  }
}

// -------------------------------------------------------------- Font ---
// 5x7 bitmap font, all caps. Each glyph is 7 rows of 5 cells.
// '#' is ink, '.' is empty. Only the characters the copy uses exist.
const FONT: Record<string, string[]> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".####", "#....", "#....", "#.###", "#...#", "#...#", ".###."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  J: ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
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
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "#.#.#", ".#.#."],
  X: ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  Z: ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
  "0": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", "#....", "#####"],
  "3": ["#####", "...#.", "..#..", "...#.", "....#", "#...#", ".###."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": ["..##.", ".#...", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "...#.", ".##.."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
  ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."],
  ",": [".....", ".....", ".....", ".....", ".##..", "..#..", ".#..."],
  ":": [".....", ".##..", ".##..", ".....", ".##..", ".##..", "....."],
  ";": [".....", ".##..", ".##..", ".....", ".##..", "..#..", ".#..."],
  "!": ["..#..", "..#..", "..#..", "..#..", "..#..", ".....", "..#.."],
  "?": [".###.", "#...#", "....#", "...#.", "..#..", ".....", "..#.."],
  "'": ["..#..", "..#..", ".#...", ".....", ".....", ".....", "....."],
  '"': [".#.#.", ".#.#.", ".....", ".....", ".....", ".....", "....."],
  "-": [".....", ".....", ".....", ".###.", ".....", ".....", "....."],
  "(": ["...#.", "..#..", ".#...", ".#...", ".#...", "..#..", "...#."],
  ")": [".#...", "..#..", "...#.", "...#.", "...#.", "..#..", ".#..."],
  "/": ["....#", "...#.", "...#.", "..#..", ".#...", ".#...", "#...."],
  "%": ["##..#", "##.#.", "...#.", "..#..", ".#...", "#.##.", "#..##"],
  "&": [".##..", "#..#.", "#.#..", ".#...", "#.#.#", "#..#.", ".##.#"],
  "+": [".....", "..#..", "..#..", "#####", "..#..", "..#..", "....."],
  "=": [".....", ".....", "#####", ".....", "#####", ".....", "....."],
  "\u2022": [".....", ".....", ".##..", ".##..", ".##..", ".....", "....."],
  "*": [".....", "#.#.#", ".###.", "#####", ".###.", "#.#.#", "....."],
  "[": [".###.", ".#...", ".#...", ".#...", ".#...", ".#...", ".###."],
  "]": [".###.", "...#.", "...#.", "...#.", "...#.", "...#.", ".###."],
  $: ["..#..", ".####", "#.#..", ".###.", "..#.#", "####.", "..#.."],
  "#": [".#.#.", ".#.#.", "#####", ".#.#.", "#####", ".#.#.", ".#.#."],
  "@": [".###.", "#...#", "#.###", "#.#.#", "#.##.", "#....", ".###."],
  _: [".....", ".....", ".....", ".....", ".....", ".....", "#####"],
  "<": ["...#.", "..#..", ".#...", "#....", ".#...", "..#..", "...#."],
  ">": [".#...", "..#..", "...#.", "....#", "...#.", "..#..", ".#..."],
  "~": [".....", ".....", ".#..#", "#.#.#", ".....", ".....", "....."],
  "^": ["..#..", ".#.#.", "#...#", ".....", ".....", ".....", "....."],
};

function glyph(ch: string): string[] {
  return FONT[ch] ?? FONT["?"];
}

function textWidth(text: string, scale: number): number {
  return text.length * 6 * scale - scale;
}

function drawText(cv: Canvas, x: number, y: number, text: string, scale: number, c: RGB): void {
  const upper = text.toUpperCase();
  let cx = x;
  for (const ch of upper) {
    const g = glyph(ch);
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 5; col++) {
        if (g[r][col] === "#") cv.fillRect(cx + col * scale, y + r * scale, scale, scale, c);
      }
    }
    cx += 6 * scale;
  }
}

function drawTextCentered(cv: Canvas, cx: number, y: number, text: string, scale: number, c: RGB): void {
  drawText(cv, cx - Math.floor(textWidth(text, scale) / 2), y, text, scale, c);
}

function wrapLines(text: string, maxWidthPx: number, scale: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const test = cur === "" ? w : cur + " " + w;
    if (textWidth(test, scale) <= maxWidthPx) {
      cur = test;
    } else {
      if (cur !== "") lines.push(cur);
      cur = w;
    }
  }
  if (cur !== "") lines.push(cur);
  return lines;
}

function drawPara(cv: Canvas, x: number, y: number, text: string, scale: number, c: RGB, maxWidthPx: number, lineGap = 2): number {
  const lines = wrapLines(text, maxWidthPx, scale);
  for (let i = 0; i < lines.length; i++) {
    drawText(cv, x, y + i * (7 * scale + lineGap), lines[i], scale, c);
  }
  return y + lines.length * (7 * scale + lineGap);
}

// ------------------------------------------------------------ Stories --
// Every item was checked against reporting dated 28-29 Nov 2026.
// Copy is all caps, ASCII only, inside the font's character set.
type Story = { tag: string; head: string; fact: string };

const LEADS: Story[] = [
  {
    tag: "ISRAEL",
    head: "NETANYAHU OFFERS EISENKOT FIRST TURN AS PM",
    fact: "Unity offer on Sat; talks Sun 10:00 in Herzliya. Eisenkot must form a govt by 6 Dec.",
  },
  {
    tag: "SPAIN",
    head: "SPAIN VOTES IN SNAP ELECTION TODAY",
    fact: "Polls 09:00-20:00 CET; 38.7m voters. PP 31.5%, PSOE 29%, Vox 18%.",
  },
  {
    tag: "CALIFORNIA",
    head: "M5.0 QUAKE SHAKES LOS ANGELES",
    fact: "09:30 Sat off Manhattan Beach; M4.5 aftershock. Chevron flaring, not fire; no injuries.",
  },
];

const STORIES: Story[] = [
  { tag: "TAIWAN", head: "KMT WINS 11 OF 22 RACES", fact: "Nuclear vote passes 62%; China sent 33 jets." },
  { tag: "SAUDI ARABIA", head: "RIYADH INTERCEPTS HOUTHI MISSILE", fact: "Third weapon in 72 hours." },
  { tag: "AFGHANISTAN", head: "10 PUPILS KILLED IN SCHOOL BLAST", fact: "110 hurt in Kunar; depot blamed." },
  { tag: "UNITED STATES", head: "HACKERS BREACH AIR FORCE CLOUD", fact: "Critical parts not hit." },
  { tag: "UKRAINE", head: "KYIV DEEP STRIKES GROW", fact: "Zelensky: sea-drone sank Merkury 22 Nov." },
  { tag: "GAZA", head: "FUNERALS FOR TWO MSF WATCHMEN", fact: "MSF dead now 17; 18 killed in 48 hours." },
  { tag: "HORMUZ", head: "TWO MORE TANKERS HIT MINES", fact: "IRGC: tankers burned near Khasab." },
  { tag: "PAKISTAN", head: "KARACHI COLLAPSE TOLL REACHES 11", fact: "Three more bodies found." },
  { tag: "CANARIES", head: "8 MIGRANTS DEAD OFF CANARY ISLES", fact: "100 rescued; 6 in hospital." },
  { tag: "NEW ZEALAND", head: "LUXON ONE SEAT SHORT OF MAJORITY", fact: "Opportunity Party kingmaker." },
  { tag: "YEMEN", head: "GOVT CLAIMS 726 ANTI-HOUTHI OPS", fact: "121 killed or wounded." },
  { tag: "AUSTRALIA", head: "COALITION WINS VICTORIA POLL", fact: "Liberal-Nationals take majority." },
  { tag: "VENEZUELA", head: "CARACAS BOWS TO US PRESSURE", fact: "NYT: capitulation to Washington." },
  { tag: "FRANCE", head: "FAR-RIGHT VIGILANTES FUEL UNREST", fact: "Officials blame vigilantes." },
  { tag: "BRAZIL", head: "BRAZILIANS DUPED INTO RUSSIA WAR", fact: "Lured by high salaries." },
  { tag: "INDIA", head: "SEATS OF 97 MPS CHANGE", fact: "DMK backs bill; AAP cries power grab." },
  { tag: "AUSTRALIA", head: "GRADUATES TO PAY $1,500 MORE", fact: "Onshore penalty to stay." },
  { tag: "GUINEA-BISSAU", head: "JUNTA DELAYS VOTE TO 2028", fact: "Rule extended by two years." },
  { tag: "UNITED STATES", head: "DEMOCRATS CLINCH 259+ HOUSE SEATS", fact: "Largest since 1990." },
  { tag: "DAVIS CUP", head: "SPAIN INTO DAVIS CUP FINAL", fact: "Beat Britain 2-0; Alcaraz 6-2, 6-1." },
  { tag: "CHESS", head: "GUKESH-SINDAROV DRAWN 2-2", fact: "Game 4 level after early surprise." },
  { tag: "CRICKET", head: "PANT PASSES STOKES FOR SIXES", fact: "Most sixes in WTC history." },
  { tag: "MOTOR RACING", head: "RUSSELL BEATS ANTONELLI", fact: "Saturday running in Formula 1." },
  { tag: "RUGBY", head: "FRANCE V SOUTH AFRICA IN FINAL", fact: "The two sides meet in the final." },
  { tag: "SCIENCE", head: "AI NEARS CODE-BREAKING MATH", fact: "Guardian: maths behind encryption." },
  { tag: "SPACE", head: "RED GIANT SWALLOWS ITS COMPANION", fact: "Star devours its smaller twin." },
  { tag: "SWITZERLAND", head: "SWISS VOTE IN REFERENDUMS TODAY", fact: "Nationwide votes on Sunday." },
];

// ------------------------------------------------------------- Scenes --
function drawIsraelScene(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, SKY);
  cv.fillRect(x, y + h - 18, w, 18, SAND);
  // Parliament building: white block, blue columns, gold dome.
  const bx = x + Math.floor(w / 2) - 78;
  const by = y + 8;
  cv.fillRect(bx, by + 18, 156, 44, WHITE);
  cv.rect(bx, by + 18, 156, 44, INK, 2);
  cv.circle(bx + 78, by + 14, 18, GOLD);
  cv.fillRect(bx + 60, by + 14, 36, 6, GOLD);
  for (let i = 0; i < 5; i++) cv.fillRect(bx + 12 + i * 30, by + 26, 8, 36, BLUE);
  cv.fillRect(bx, by + 14, 156, 4, INK);
  // Rotation arrows: a blue ring with two red arrowheads.
  const cx = x + w - 42;
  const cy = y + 26;
  cv.ring(cx, cy, 15, BLUE, 3);
  cv.poly([[cx + 12, cy - 16], [cx + 22, cy - 8], [cx + 10, cy - 6]], RED);
  cv.poly([[cx - 12, cy + 16], [cx - 22, cy + 8], [cx - 10, cy + 6]], RED);
  drawText(cv, x + 8, y + h - 14, "KNESSET - JERUSALEM", 1, GREY);
}

function drawSpainScene(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, SKY);
  cv.fillRect(x, y + h - 18, w, 18, SAND);
  // Ballot box in Spanish red and gold, paper slip going in, teal tick.
  const bx = x + Math.floor(w / 2) - 62;
  const by = y + 28;
  cv.poly([[bx + 52, by - 26], [bx + 92, by - 18], [bx + 82, by + 6], [bx + 44, by - 2]], WHITE);
  cv.rect(bx + 52, by - 26, 40, 24, INK, 1);
  cv.fillRect(bx, by, 124, 44, RED);
  cv.rect(bx, by, 124, 44, INK, 2);
  cv.fillRect(bx, by, 124, 10, GOLD);
  cv.fillRect(bx + 52, by + 10, 20, 4, INK);
  cv.line(bx + 20, by + 30, bx + 34, by + 42, TEAL, 4);
  cv.line(bx + 34, by + 42, bx + 62, by + 14, TEAL, 4);
  drawText(cv, x + 8, y + h - 14, "350 SEATS - 176 FOR A MAJORITY", 1, GREY);
}

function drawQuakeScene(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, SKY);
  // Skyline.
  const heights = [46, 62, 38, 70, 52, 30];
  let bx = x + 10;
  for (const hh of heights) {
    cv.fillRect(bx, y + h - 18 - hh, 34, hh, GREY);
    cv.rect(bx, y + h - 18 - hh, 34, hh, INK, 1);
    bx += 44;
  }
  cv.fillRect(x, y + h - 18, w, 18, SAND);
  // Crack zigzag through the middle building.
  const cx = x + Math.floor(w / 2) + 6;
  cv.line(cx, y + 8, cx - 8, y + 30, RED, 3);
  cv.line(cx - 8, y + 30, cx + 6, y + 52, RED, 3);
  cv.line(cx + 6, y + 52, cx - 6, y + 74, RED, 3);
  cv.line(cx - 6, y + 74, cx + 2, y + h - 18, RED, 3);
  // Seismograph strip.
  cv.fillRect(x + 8, y + 8, 120, 22, WHITE);
  cv.rect(x + 8, y + 8, 120, 22, INK, 1);
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= 24; i++) {
    const spike = i === 12 ? -8 : i === 13 ? 8 : i === 11 || i === 14 ? -4 : 0;
    pts.push([x + 10 + i * 5, y + 19 + (i % 2 === 0 ? 2 : -2) + spike]);
  }
  for (let i = 0; i + 1 < pts.length; i++) cv.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], RED, 1);
  drawText(cv, x + 8, y + h - 14, "M5.0 - 09:30 SAT - OFF MANHATTAN BEACH", 1, GREY);
}

// ---------------------------------------------------------------- Map --
// Schematic world map: rough continent blobs, dots for story places.
// Coordinates are inside the map box (mx, my, mw, mh).
const CONTINENTS: Array<Array<[number, number]>> = [
  // North America
  [[18, 22], [90, 8], [168, 14], [198, 30], [182, 54], [118, 60], [78, 70], [38, 54], [12, 40]],
  // South America
  [[148, 70], [188, 64], [212, 80], [202, 100], [182, 106], [162, 94], [148, 82]],
  // Europe
  [[298, 16], [338, 8], [362, 18], [352, 34], [328, 42], [302, 34]],
  // Africa
  [[302, 46], [342, 42], [362, 56], [356, 84], [332, 104], [312, 88], [298, 64]],
  // Asia
  [[368, 10], [478, 4], [578, 14], [608, 30], [588, 54], [518, 68], [448, 64], [398, 54], [372, 34]],
  // Oceania
  [[556, 84], [596, 80], [612, 94], [588, 108], [562, 100]],
];
const DOTS: Array<{ x: number; y: number; label: string }> = [
  { x: 76, y: 44, label: "LA" },
  { x: 172, y: 74, label: "CARACAS" },
  { x: 306, y: 30, label: "MADRID" },
  { x: 296, y: 58, label: "BISSAU" },
  { x: 392, y: 44, label: "JERUSALEM" },
  { x: 470, y: 42, label: "KUNAR" },
  { x: 546, y: 52, label: "TAIPEI" },
  { x: 592, y: 96, label: "NZ" },
];

function drawMap(cv: Canvas, mx: number, my: number, mw: number, mh: number): void {
  cv.fillRect(mx, my, mw, mh, SKY);
  cv.rect(mx, my, mw, mh, INK, 1);
  for (const polyPts of CONTINENTS) {
    const shifted = polyPts.map(([px, py]): [number, number] => [mx + px, my + py]);
    cv.poly(shifted, SAND);
    for (let i = 0; i < shifted.length; i++) {
      const [x0, y0] = shifted[i];
      const [x1, y1] = shifted[(i + 1) % shifted.length];
      cv.line(x0, y0, x1, y1, INK, 1);
    }
  }
  for (const d of DOTS) {
    cv.circle(mx + d.x, my + d.y, 4, RED);
    cv.ring(mx + d.x, my + d.y, 6, WHITE, 1);
    const lw = textWidth(d.label, 1);
    if (mx + d.x + 8 + lw > mx + mw - 4) {
      drawText(cv, mx + d.x - 8 - lw, my + d.y - 3, d.label, 1, INK);
    } else {
      drawText(cv, mx + d.x + 8, my + d.y - 3, d.label, 1, INK);
    }
  }
}

// ------------------------------------------------------------- Layout --
function drawLead(cv: Canvas, x: number, y: number, w: number, h: number, s: Story, scene: (cv: Canvas, x: number, y: number, w: number, h: number) => void): void {
  cv.fillRect(x, y, w, h, WHITE);
  cv.rect(x, y, w, h, INK, 2);
  scene(cv, x + 6, y + 6, w - 12, 88);
  const tagW = textWidth(s.tag, 2) + 12;
  cv.fillRect(x + 6, y + 100, tagW, 20, RED);
  drawText(cv, x + 12, y + 104, s.tag, 2, WHITE);
  drawPara(cv, x + 6, y + 126, s.head, 2, INK, w - 12, 2);
  drawPara(cv, x + 6, y + 158, s.fact, 2, INK, w - 12, 2);
}

function drawMasthead(cv: Canvas): void {
  cv.fillRect(8, 8, W - 16, 4, INK);
  cv.fillRect(8, 14, W - 16, 2, RED);
  drawTextCentered(cv, W / 2, 24, "THE WORLD IN ONE DAY", 5, INK);
  drawTextCentered(cv, W / 2, 64, "SUNDAY 29 NOVEMBER 2026", 3, RED);
  drawTextCentered(cv, W / 2, 90, "30 DATED STORIES - 7 REGIONS - 6 FIELDS", 2, INK);
  cv.fillRect(8, 108, W - 16, 2, INK);
}

function drawRegionCounts(cv: Canvas, x: number, y: number, w: number): void {
  drawText(cv, x, y, "WHERE THE DAY HAPPENED", 2, RED);
  const rows: Array<Array<[string, string]>> = [
    [["MIDDLE EAST", "5"], ["EUROPE", "7"]],
    [["ASIA", "6"], ["N. AMERICA", "3"]],
    [["OCEANIA", "3"], ["S. AMERICA", "2"]],
    [["AFRICA", "1"], ["GLOBAL", "3"]],
  ];
  let ry = y + 24;
  for (const row of rows) {
    for (let c = 0; c < 2; c++) {
      const cx = x + c * 172;
      drawText(cv, cx, ry, row[c][0], 2, INK);
      drawText(cv, cx + 160 - textWidth(row[c][1], 2), ry, row[c][1], 2, RED);
    }
    ry += 20;
    if (ry < y + 24 + rows.length * 20 - 2) cv.fillRect(x, ry - 4, w, 1, LIGHT);
  }
}

function drawList(cv: Canvas, y0: number, rowH: number): void {
  drawText(cv, 8, y0 - 20, "THE DAY IN FULL - 27 MORE STORIES, EACH DATED 28-29 NOV", 2, RED);
  const colW = 496;
  const cols: Array<{ x: number; items: Story[] }> = [
    { x: 8, items: STORIES.slice(0, 14) },
    { x: 520, items: STORIES.slice(14) },
  ];
  for (const col of cols) {
    for (let i = 0; i < col.items.length; i++) {
      const s = col.items[i];
      const y = y0 + i * rowH;
      const text = s.tag + ": " + s.head + ". " + s.fact;
      const lines = wrapLines(text, colW, 2).slice(0, 2);
      for (let li = 0; li < lines.length; li++) {
        drawText(cv, col.x, y + li * 16, lines[li], 2, li === 0 ? INK : GREY);
      }
      if (i + 1 < col.items.length) cv.fillRect(col.x, y + rowH - 5, colW, 1, LIGHT);
    }
  }
}

function drawTimeline(cv: Canvas, y: number): void {
  drawText(cv, 8, y, "THE DAY, HOUR BY HOUR - TIMES IN UTC, 28 NOV INTO 29 NOV", 2, RED);
  const items: Array<[string, string, string]> = [
    ["05:30", "28 NOV", "KUNAR BLAST"],
    ["17:30", "28 NOV", "LA QUAKE"],
    ["18:52", "28 NOV", "NETANYAHU OFFER"],
    ["08:00", "29 NOV", "SPAIN POLLS OPEN"],
    ["08:00", "29 NOV", "HERZLIYA TALKS"],
  ];
  const bw = 196;
  for (let i = 0; i < items.length; i++) {
    const bx = 8 + i * (bw + 6);
    cv.fillRect(bx, y + 20, bw, 32, WHITE);
    cv.rect(bx, y + 20, bw, 32, INK, 1);
    drawText(cv, bx + 6, y + 24, items[i][0], 2, RED);
    drawText(cv, bx + 72, y + 24, items[i][1], 2, INK);
    drawText(cv, bx + 6, y + 42, items[i][2], 1, GREY);
  }
}

function drawFooter(cv: Canvas, y: number): void {
  cv.fillRect(8, y - 6, W - 16, 2, INK);
  drawText(cv, 8, y, "DATE CHECK: EVERY STORY DATED 28-29 NOV 2026 IN ITS OWN TIME ZONE. NOTHING OLDER.", 2, INK);
  drawText(cv, 8, y + 18, "SOURCES: REUTERS, AP, AFP, NYT, BBC, THE HINDU, USGS, GUARDIAN. DRAWN 29 NOV 2026.", 2, GREY);
}

// --------------------------------------------------------------- Main --
function main(): void {
  const cv = new Canvas(W, H, PAPER);
  drawMasthead(cv);
  const scenes = [drawIsraelScene, drawSpainScene, drawQuakeScene];
  for (let i = 0; i < 3; i++) {
    drawLead(cv, 8 + i * 336, 116, 328, 224, LEADS[i], scenes[i]);
  }
  drawMap(cv, 8, 348, 648, 108);
  drawRegionCounts(cv, 672, 352, 344);
  drawList(cv, 470, 32);
  drawTimeline(cv, 920);
  drawFooter(cv, 980);
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  mkdirSync(outDir, { recursive: true });
  const png = encodePNG(cv.buf, W, H);
  writeFileSync(outDir + "/entry.png", png);
  // eslint-disable-next-line no-console
  console.log("wrote " + outDir + "/entry.png " + png.length + " bytes " + W + "x" + H);
}

main();

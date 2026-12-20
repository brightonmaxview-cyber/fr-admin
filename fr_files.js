// FEEL RACING - shared file helpers (app + admin page). Same file in web\ and admin\ (keep them equal).
// Library files (BIN / XDF) are gzipped and cut into parts, each part one Firestore document (under 1 MB).
// Chat attachments are one picture or one small file inside the message document.

export const PART_RAW = 480 * 1024;                  // raw bytes of gzipped data per library part
export const ATT = {img: 300 * 1024, file: 380 * 1024}; // chat limits (raw bytes), the rules allow base64 of these
export const LIB_MAX = {bin: 4 * 1024 * 1024, xdf: 8 * 1024 * 1024};

export const haveGzip = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

async function pipe(u8, ts) {
  const out = new Blob([u8]).stream().pipeThrough(ts);
  return new Uint8Array(await new Response(out).arrayBuffer());
}
export const gzip = u8 => pipe(u8, new CompressionStream('gzip'));
export const gunzip = u8 => pipe(u8, new DecompressionStream('gzip'));

export function b64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
export function unb64(s) {
  const bin = atob(s), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

// a camera picture -> JPEG no bigger than ATT.img (smaller side steps until it fits)
export async function shrinkImage(file, maxSide = 1280) {
  const bmp = await createImageBitmap(file);
  let s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height)), q = 0.82;
  for (let i = 0; i < 8; i++) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
    if (blob && blob.size <= ATT.img) { bmp.close && bmp.close(); return blob; }
    s *= 0.8; q = Math.max(0.5, q - 0.06);
  }
  bmp.close && bmp.close();
  return null;
}

// split bytes into parts of at most PART_RAW
export function cut(u8) {
  const out = [];
  for (let i = 0; i < u8.length; i += PART_RAW) out.push(u8.subarray(i, Math.min(u8.length, i + PART_RAW)));
  return out.length ? out : [new Uint8Array(0)];
}

// 8.3 name for the gauge / app: A-Z 0-9 up to 8 characters
export const okName = s => /^[A-Z0-9]{1,8}$/.test(s);
// ---- what a file is, checked before it goes into the library
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 255] ^ (c >>> 8); return ((c ^ 0xFFFFFFFF) >>> 0).toString(16).toUpperCase().padStart(8, '0'); }
// BIN: {sh: Shindengen, id: first 3 bytes of the ECM ID ('' = not found), cks: checksum right (null = no checksum word), crc} or {err}
export function checkBin(d) {
  const n = d.length;
  if (n < 0x10000 || n % 128) return {err: 'ขนาดไม่ใช่ไฟล์กล่อง (' + n + ' ไบต์)'};
  let same = true; for (let i = 1; i < n && same; i += 97) same = d[i] === d[0];
  if (same) return {err: 'เป็นไฟล์เปล่า'};
  const sh = [1, 2, 3, 4].every(i => d[n - i] === 0x5A), at = (p, s) => s.every((x, i) => d[p + i] === x);
  let id = '';
  if (n === 262144) for (const [s, v, p] of [[2044, [0, 0, 0, 0], 2048], [1924, [255, 255, 255, 255], 1928], [224460, [0, 32, 32, 32], 224455]])
    if (at(s, v)) { const b = [d[p], d[p + 1], d[p + 2]]; if (!b.every(x => x === 0xFF) && !b.every(x => x === 0)) id = b.map(x => x.toString(16).toUpperCase().padStart(2, '0')).join(''); break; }
  let cks = null;
  if (sh) { // the sum of all 32-bit words is 0 (same rule as the app and the gauge)
    const sig = [0x11, 0x12, 0x13, 0x14, 0x15, 0x15, 0x17]; let w = -1;
    for (let i = 0; i + 7 <= n && w < 0; i++) if (d[i] === 0x11 && at(i, sig)) w = i;
    if (w >= 0) { const dv = new DataView(d.buffer, d.byteOffset, n); let s = 0; for (let i = 0; i + 4 <= n; i += 4) s = (s + dv.getUint32(i, true)) >>> 0; cks = s === 0; }
  }
  return {sh, id, cks, crc: crc32(d)};
}
// XDF: {n: tables + values} or {err}
export function checkXdf(d) {
  if (d[0] === 0x05 && d[1] === 0x22 && d[2] === 0x97 && d[3] === 0) return {err: 'ถูกล็อก (เข้ารหัส) ลูกค้าเปิดไม่ได้'};
  const enc = d[0] === 0xFF && d[1] === 0xFE ? 'utf-16le' : d[0] === 0xFE && d[1] === 0xFF ? 'utf-16be' : 'windows-874';
  const s = new TextDecoder(enc).decode(d);
  if (!/<XDFFORMAT/i.test(s)) return {err: 'ไม่ใช่ไฟล์ XDF ของ TunerPro'};
  const n = (s.match(/<XDF(TABLE|CONSTANT|FLAG)[\s>]/gi) || []).length;
  return n ? {n} : {err: 'ไม่มีตารางให้แก้ (ไฟล์ว่าง)'};
}

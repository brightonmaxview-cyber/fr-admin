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
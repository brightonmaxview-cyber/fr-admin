// FEEL RACING admin - master key + gauge keys (licenses). Formats: tools/frsec.cs, src/sec/fr_crypto.h
// fr_master.key is read from a file on this computer, kept only in memory as non-extractable
// WebCrypto keys, and forgotten when the page closes / is locked. It is never sent anywhere.
export const FR_PUB = '042f34cbdb1a5d6b5a43068b7cd05433879c44dff50c49c688d4545e38dc4465064513bb1b2d2e7297a241437fc6fd0cbaae16d4078ca572836b470f474f636361';
export const hexB = h => new Uint8Array((String(h).match(/../g) || []).map(x => parseInt(x, 16)));
export const toHex = a => [...a].map(v => v.toString(16).padStart(2, '0')).join('');
export const sha256 = async d => new Uint8Array(await crypto.subtle.digest('SHA-256', d));
export const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
const asc = s => new TextEncoder().encode(s);
const EC = {name: 'ECDSA', namedCurve: 'P-256'}, ES = {name: 'ECDSA', hash: 'SHA-256'};
const b64u = a => btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

let pub = null;
async function verify(sig, data) {
 pub = pub || await crypto.subtle.importKey('raw', hexB(FR_PUB), EC, false, ['verify']);
 return crypto.subtle.verify(ES, pub, sig, data);
}

// ---------------------------------------------------------------- master key (memory only)
let K = null, idle = 0;
const subs = [];
export const keyReady = () => !!K;
export const onKey = f => subs.push(f);
const tell = () => subs.forEach(f => f(!!K));
export function lockKey() { if (!K) return; K = null; clearTimeout(idle); tell(); }
// locked by itself after 30 minutes without using it
function touch() { clearTimeout(idle); idle = setTimeout(lockKey, 30 * 60000); }
function need() { if (!K) throw new Error('ยังไม่ได้ใส่กุญแจหลัก (fr_master.key)'); touch(); return K; }
export async function loadKey(file) {
 const bad = new Error('ไม่ใช่ไฟล์กุญแจ fr_master.key');
 if (file.size > 4096) throw bad;
 const m = (await file.text()).match(/SIGN=([A-Za-z0-9+/=]+)/); if (!m) throw bad;
 const blob = Uint8Array.from(atob(m[1]), c => c.charCodeAt(0)); if (blob.length !== 104) throw new Error('ไฟล์กุญแจไม่ถูกต้อง');
 const x = blob.slice(8, 40), y = blob.slice(40, 72), d = blob.slice(72, 104);
 try {
  if ('04' + toHex(x) + toHex(y) !== FR_PUB) throw new Error('กุญแจนี้ไม่ตรงกับเกจของร้าน');
  const sign = await crypto.subtle.importKey('jwk', {kty: 'EC', crv: 'P-256', x: b64u(x), y: b64u(y), d: b64u(d)}, EC, false, ['sign']);
  const fac = await crypto.subtle.importKey('raw', await sha256(cat(asc('FR-FACTORY-1'), d)), 'AES-CBC', false, ['decrypt']);
  const code = await crypto.subtle.importKey('raw', await sha256(cat(asc('FR-CODE-1'), d)), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  K = {sign, fac, code}; touch(); tell();
 } finally { blob.fill(0); d.fill(0); }
}
const sign = async data => new Uint8Array(await crypto.subtle.sign(ES, need().sign, data));

// ---------------------------------------------------------------- license of one chip (88 bytes)
// "FRL1" ver flags 0 0 | mac[6] 0 0 | serial u32 | date u32 | sig[64] over the first 24
const cache = {};
export async function licCheck(lic, chip) {   // -> gauge number, 0 = not genuine / another chip
 if (!lic || !/^[0-9a-f]{176}$/.test(lic)) return 0;
 const k = lic + chip; if (cache[k] !== undefined) return cache[k];
 let r = 0;
 try {
  const b = hexB(lic);
  if (b[0] === 70 && b[1] === 82 && b[2] === 76 && b[3] === 49 && b[4] === 1 && toHex(b.slice(8, 14)) === chip && await verify(b.slice(24, 88), b.slice(0, 24)))
   r = new DataView(b.buffer).getUint32(16, true);
 } catch (e) {}
 return cache[k] = r;
}
export const flagsOf = lic => lic && lic.length >= 12 ? parseInt(lic.substr(10, 2), 16) || 0 : 0;
export const dateOf = lic => { if (!lic || lic.length !== 176) return ''; const n = new DataView(hexB(lic).buffer).getUint32(20, true); return (n % 100) + '/' + (Math.floor(n / 100) % 100) + '/' + Math.floor(n / 10000); };
export async function makeLic(chip, serial, flags) {
 if (!/^[0-9a-f]{12}$/.test(chip)) throw new Error('รหัสชิปไม่ถูกต้อง');
 if (!(serial > 0 && serial < 4294967296 && Number.isInteger(serial))) throw new Error('เลขเครื่องไม่ถูกต้อง');
 const l = new Uint8Array(88), dv = new DataView(l.buffer), now = new Date();
 l.set(asc('FRL1')); l[4] = 1; l[5] = flags & 255; l.set(hexB(chip), 8);
 dv.setUint32(16, serial, true); dv.setUint32(20, now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate(), true);
 l.set(await sign(l.slice(0, 24)), 24);
 if (await licCheck(toHex(l), chip) !== serial) throw new Error('ตรวจลายเซ็นคีย์ไม่ผ่าน');
 return l;
}
// image record (100 bytes): "FRI1" | app sha256 | sig over the first 36 - the release program refuses to run without it
export async function makeImg(hash) { const r = new Uint8Array(100); r.set(asc('FRI1')); r.set(hash, 4); r.set(await sign(r.slice(0, 36)), 36); return r; }

// short key for people: FR-0001-XXXX-XXXX (always the same for one gauge, cannot be guessed without the master key)
const AB = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export async function codeOf(chip, serial) {
 const h = new Uint8Array(await crypto.subtle.sign('HMAC', need().code, asc(chip + '|' + serial)));
 let v = 0, n = 0, s = '';
 for (let i = 0; i < 5; i++) { v = (v << 8) | h[i]; n += 8; while (n >= 5) { n -= 5; s += AB[(v >> n) & 31]; } v &= (1 << n) - 1; }
 return 'FR-' + String(serial).padStart(4, '0') + '-' + s.slice(0, 4) + '-' + s.slice(4);
}

// ---------------------------------------------------------------- factory bundle (fac-<ver>.frf) -> flash parts
export async function openBundle(u8) {
 const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
 if (u8.length < 1024 || String.fromCharCode(...u8.slice(0, 4)) !== 'FRFC' || u8[4] !== 1 || u8.length !== 160 + dv.getUint32(12, true)) throw new Error('ไฟล์ต้นฉบับเสีย หรือไม่ใช่ไฟล์ .frf');
 if (!await verify(u8.slice(96, 160), cat(u8.subarray(0, 96), u8.subarray(160)))) throw new Error('ลายเซ็นไฟล์ต้นฉบับไม่ถูกต้อง — ไม่ใช้ไฟล์นี้');
 const p = new Uint8Array(await crypto.subtle.decrypt({name: 'AES-CBC', iv: u8.slice(16, 32)}, need().fac, u8.slice(160)));
 const pv = new DataView(p.buffer), n = pv.getUint32(0, true), parts = [];
 if (p.length !== dv.getUint32(8, true) || n > 16) throw new Error('ไฟล์ต้นฉบับเสีย');
 for (let i = 0, pos = 4 + 8 * n; i < n; i++) { const len = pv.getUint32(8 + i * 8, true); parts.push({ofs: pv.getUint32(4 + i * 8, true), data: p.slice(pos, pos + len)}); pos += len; }
 return {ver: String.fromCharCode(...u8.slice(32, 48)).replace(/\0.*$/, ''), hash: u8.slice(48, 80), parts};
}
// a program built on this computer (.pio_build\...\firmware.bin) -> its sha256, or an error in Thai
export async function appHashOf(b) {
 if (b.length < 65536 || b[0] !== 0xE9 || new DataView(b.buffer, b.byteOffset).getUint32(32, true) !== 0xABCD5432) throw new Error('ไม่ใช่ไฟล์โปรแกรม ESP32 (ต้องเป็น firmware.bin)');
 if (b[12] !== 0 || b[13] !== 0) throw new Error('ไฟล์นี้ทำไว้สำหรับชิปรุ่นอื่น');
 if (b.length > 0x300000) throw new Error('ไฟล์ใหญ่เกิน 3 MB');
 const h = b.slice(-32);
 if (toHex(await sha256(b.subarray(0, b.length - 32))) !== toHex(h)) throw new Error('ไฟล์ไม่สมบูรณ์ (SHA-256 ไม่ตรง)');
 return h;
}

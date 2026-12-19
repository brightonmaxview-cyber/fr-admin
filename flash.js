// FEEL RACING admin - writes an ESP32 over Web Serial (Chrome / Edge on a computer).
// Talks to the loader in the chip's ROM, the same commands as "esptool --no-stub"
// (esptool loader.py): nothing is installed on the chip, no third-party code in this page.
const zz = t => new Promise(r => setTimeout(r, t));
const u32 = (...a) => { const b = new Uint8Array(a.length * 4), v = new DataView(b.buffer); a.forEach((x, i) => v.setUint32(i * 4, x >>> 0, true)); return b; };
const hex = a => [...a].map(v => v.toString(16).padStart(2, '0')).join('');
const BLK = 0x400;                                   // ROM loader block
const OP = {BEGIN: 0x02, DATA: 0x03, SYNC: 0x08, READ_REG: 0x0A, SPI_PARAMS: 0x0B, SPI_ATTACH: 0x0D, READ_FLASH: 0x0E, BAUD: 0x0F, MD5: 0x13};

// ---------------------------------------------------------------- md5 (the ROM reports flash contents as md5)
const MS = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21], MK = [...Array(64)].map((_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);
export function md5(d) {
 const n = ((d.length + 72) >> 6) << 6, b = new Uint8Array(n), v = new DataView(b.buffer);
 b.set(d); b[d.length] = 0x80; v.setUint32(n - 8, (d.length << 3) >>> 0, true); v.setUint32(n - 4, Math.floor(d.length / 536870912), true);
 const h = new Int32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476]), w = new Int32Array(16);
 for (let o = 0; o < n; o += 64) {
  for (let i = 0; i < 16; i++) w[i] = v.getInt32(o + i * 4, true);
  let [A, B, C, D] = h;
  for (let i = 0; i < 64; i++) {
   const r = i >> 4;
   let f, g;
   if (r === 0) { f = (B & C) | (~B & D); g = i; } else if (r === 1) { f = (D & B) | (~D & C); g = (5 * i + 1) & 15; }
   else if (r === 2) { f = B ^ C ^ D; g = (3 * i + 5) & 15; } else { f = C ^ (B | ~D); g = (7 * i) & 15; }
   const x = (A + f + MK[i] + w[g]) | 0, s = MS[r * 4 + (i & 3)];
   A = D; D = C; C = B; B = (B + ((x << s) | (x >>> (32 - s)))) | 0;
  }
  h[0] += A; h[1] += B; h[2] += C; h[3] += D;
 }
 return hex(new Uint8Array(h.buffer));
}

export class Esp {
 constructor(port) { this.p = port; this.on = false; this.frames = []; this.lines = []; this.wake = null; this.chip = ''; }

 // ---- port
 async open(baud) {
  await this.p.open({baudRate: baud, bufferSize: 32768});
  this.baud = baud; this.on = true; this.buf = []; this.esc = false; this.txt = ''; this.frames.length = 0; this.lines.length = 0;
  this.w = this.p.writable.getWriter(); this.pumping = this.pump();
 }
 async pump() {   // a reset of the chip gives break / framing errors: take a new reader and go on
  while (this.on && this.p.readable) {
   let r; try { r = this.r = this.p.readable.getReader(); } catch (e) { break; }
   try { for (;;) { const {value, done} = await r.read(); if (done) break; this.feed(value); } } catch (e) { if (e && e.name === 'NetworkError') { this.on = false; this.lost = true; } }
   try { r.releaseLock(); } catch (e) {}
   await zz(2);
  }
  if (this.on) { this.on = false; this.lost = true; }   // unplugged
  if (this.wake) this.wake();
 }
 feed(v) {
  for (const c of v) {
   if (c === 0xC0) { if (this.buf.length >= 8) this.frames.push(Uint8Array.from(this.buf)); this.buf = []; this.esc = false; }
   else if (this.esc) { this.buf.push(c === 0xDC ? 0xC0 : c === 0xDD ? 0xDB : c); this.esc = false; }
   else if (c === 0xDB) this.esc = true;
   else if (this.buf.length < 4096) this.buf.push(c);
   if (c === 10) { this.lines.push(this.txt.trim()); this.txt = ''; if (this.lines.length > 200) this.lines.shift(); }
   else if (c >= 32 && c < 127 && this.txt.length < 600) this.txt += String.fromCharCode(c);
  }
  if (this.wake) this.wake();
 }
 tick(ms) { return new Promise(r => { const t = setTimeout(() => { this.wake = null; r(); }, Math.max(0, ms)); this.wake = () => { clearTimeout(t); this.wake = null; r(); }; }); }
 async close() {
  if (this.closing) return; this.closing = true; this.on = false;
  try { await this.r.cancel(); } catch (e) {} try { await this.pumping; } catch (e) {}
  try { this.w.releaseLock(); } catch (e) {} try { await this.p.close(); } catch (e) {}
  this.closing = false;
 }
 sig(dtr, rts) { return this.p.setSignals({dataTerminalReady: dtr, requestToSend: rts}); }

 // ---- ROM loader commands
 async cmd(op, data, o = {}) {
  const p = new Uint8Array(8 + data.length), v = new DataView(p.buffer);
  p[1] = op; v.setUint16(2, data.length, true); v.setUint32(4, o.chk || 0, true); p.set(data, 8);
  const s = [0xC0]; for (const c of p) { if (c === 0xC0) s.push(0xDB, 0xDC); else if (c === 0xDB) s.push(0xDB, 0xDD); else s.push(c); } s.push(0xC0);
  this.frames.length = 0;
  await this.w.write(Uint8Array.from(s));
  const end = Date.now() + (o.ms || 3000), n = o.n || 0;
  for (;;) {
   while (this.frames.length) {
    const f = this.frames.shift(); if (f[0] !== 1 || f[1] !== op) continue;
    const d = f.subarray(8), st = d.length >= n + 2 ? d.subarray(n, n + 2) : d.subarray(0, 2);
    if (st[0]) throw new Error('ชิปตอบว่าผิดพลาด (คำสั่ง ' + op.toString(16) + ' รหัส ' + st[1] + ')');
    if (n && d.length < n + 2) throw new Error('ชิปตอบไม่ครบ');
    return {val: new DataView(f.buffer).getUint32(4, true), data: d.slice(0, n)};
   }
   const left = end - Date.now(); if (!this.on) throw new Error('สาย USB หลุด'); if (left <= 0) throw Object.assign(new Error('ชิปไม่ตอบ'), {timeout: true});
   await this.tick(left);
  }
 }
 // download mode with the board's own circuit (DTR -> IO0, RTS -> EN), as esptool ClassicReset
 async enter(say) {
  const sync = new Uint8Array(36).fill(0x55); sync.set([7, 7, 0x12, 0x20]);
  for (let i = 0; i < 8; i++) {
   if (say) say(i);
   await this.sig(false, true); await zz(100); await this.sig(true, false); await zz(i & 1 ? 550 : 50); await this.sig(false, false);
   for (let k = 0; k < 6; k++) {
    try { await this.cmd(OP.SYNC, sync, {ms: 120}); await zz(60); this.frames.length = 0; return; } catch (e) { if (!this.on) throw e; }
   }
  }
  throw new Error('เกจไม่เข้าโหมดรับโปรแกรม — กดปุ่ม BOOT บนบอร์ดค้างไว้แล้วกดเชื่อมต่ออีกครั้ง (หรือเปลี่ยนสาย USB)');
 }
 async reg(a) { return (await this.cmd(OP.READ_REG, u32(a))).val; }
 async info() {   // -> chip id = the factory MAC, as the gauge shows it
  if ((await this.reg(0x40001000)) !== 0x00F01D83) throw new Error('ไม่ใช่ชิป ESP32 — ใช้กับบอร์ดเกจเท่านั้น');
  const lo = await this.reg(0x3FF5A004), hi = await this.reg(0x3FF5A008);
  this.chip = ((hi & 0xFFFF).toString(16).padStart(4, '0') + lo.toString(16).padStart(8, '0'));
  await this.cmd(OP.SPI_ATTACH, u32(0, 0)); await this.cmd(OP.SPI_PARAMS, u32(0, 4194304, 65536, 4096, 256, 0xFFFF));
  return this.chip;
 }
 async read(ofs, len) {
  const o = new Uint8Array(len);
  for (let p = 0; p < len; p += 64) o.set((await this.cmd(OP.READ_FLASH, u32(ofs + p, 64), {n: 64})).data.subarray(0, Math.min(64, len - p)), p);
  return o;
 }
 async flashMd5(ofs, len) { return String.fromCharCode(...(await this.cmd(OP.MD5, u32(ofs, len, 0, 0), {n: 32, ms: 5000 + len / 1e6 * 8000})).data).toLowerCase(); }
 // faster cable. The port has to be opened again; a board / cable that cannot follow falls back to a slower speed
 async fast() {
  // the ROM measures the crystal with a clock that drifts; send the speed it needs to hear to give the real one (esptool ESP32ROM.change_baud)
  const cal = ((await this.reg(0x3FF5F06C)) >>> 7) * 15625 * ((await this.reg(0x3FF5A010)) & 255) / 40, fix = cal > 20e6 && cal < 60e6 ? cal / (cal > 33e6 ? 40e6 : 26e6) : 1;
  for (const b of [921600, 460800]) {
   try {
    await this.cmd(OP.BAUD, u32(Math.floor(b * fix), 0)); await this.close(); await zz(50); await this.open(b); await zz(50);
    if ((await this.reg(0x40001000)) === 0x00F01D83) return b;
   } catch (e) { if (this.lost) throw e; }
   await this.close(); await zz(100); await this.open(115200); await this.enter(); await this.info();
  }
  return 115200;
 }
 // one part: erase + write + md5 of what is really in the flash. Plain blocks, NOT the compressed commands (0x10 / 0x11):
 // the ROM then writes its whole 32 KB unpack buffer, so garbage lands behind every part (seen on a real board)
 async write(ofs, data, prog) {
  const d = new Uint8Array((data.length + 3) & ~3).fill(0xFF); d.set(data);
  const n = Math.ceil(d.length / BLK);
  prog(0, 'erase');
  await this.cmd(OP.BEGIN, u32(d.length, n, BLK, ofs), {ms: 10000 + d.length / 1e6 * 40000});
  for (let i = 0; i < n; i++) {
   const b = new Uint8Array(BLK).fill(0xFF), pk = new Uint8Array(16 + BLK); b.set(d.subarray(i * BLK, (i + 1) * BLK)); pk.set(u32(BLK, i, 0, 0)); pk.set(b, 16);
   let chk = 0xEF; for (const c of b) chk ^= c;
   await this.cmd(OP.DATA, pk, {chk, ms: 15000});
   if (!(i & 7) || i === n - 1) prog((i + 1) / n, 'write');
  }
  prog(1, 'check');
  await this.check(ofs, d);
 }
 async check(ofs, data) {
  const d = new Uint8Array((data.length + 3) & ~3).fill(0xFF); d.set(data);
  if (await this.flashMd5(ofs, d.length) !== md5(d)) throw new Error('ข้อมูลในชิปไม่ตรงกับไฟล์ (ตำแหน่ง ' + ofs.toString(16) + ') — ลองใหม่ หรือเปลี่ยนสาย USB');
 }
 // ---- run the program and ask who it is:  FRID <chip> <fw> <sha256> <lic> <img> <serial> <features>
 async run() { await this.close(); await zz(100); await this.open(115200); await this.sig(false, true); await zz(120); await this.sig(false, false); }
 async ask(line, pre, ms) {
  this.lines.length = 0; await this.w.write(new TextEncoder().encode('\n' + line + '\n')); const end = Date.now() + ms;
  while (this.on && Date.now() < end) { const l = this.lines.find(x => x.startsWith(pre)); if (l) return l; await this.tick(end - Date.now()); }
  return null;
 }
 async frid(ms) {
  const end = Date.now() + ms, t = new TextEncoder();
  while (Date.now() < end) {
   if (!this.on) throw new Error('สาย USB หลุด');
   await this.w.write(t.encode('\nfrid\n'));
   const stop = Date.now() + 1500;
   while (Date.now() < stop) { const l = this.lines.find(x => x.startsWith('FRID ')); if (l) { const a = l.split(' '); return {chip: a[1], fw: a[2], hash: a[3], lic: a[4] === '1', img: a[5] === '1', serial: +a[6] || 0}; } await this.tick(stop - Date.now()); }
  }
  return null;
 }
}

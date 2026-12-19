// FEEL RACING admin - gauge production (tab make), gauge register with every key (tab keys), features (tab feat)
// units/{chip} {serial, chip, key, lic, flags, fw, state 'making'|'ok', status 'stock'|'sold'|'dead',
//               buyer, phone, soldAt, note, madeAt, flashedAt, count}   - admin only (tools/firestore.rules)
import { doc, collection, setDoc, deleteDoc, getDocs, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { keyReady, onKey, licCheck, flagsOf, dateOf, makeLic, makeImg, codeOf, openBundle, appHashOf, toHex, hexB } from './keys.js?v=61';
import { Esp } from './flash.js?v=61';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const say = (id, t, c) => { const e = $(id); e.textContent = t; e.className = 'msg ' + (c || ''); };
const no = n => '#' + n;
let X = null;                       // what admin.js shares: db, gauges(), nameOf(), chipFmt(), featNames(), featText(), openFeat(), ms(), ago()
let units = {}, ready = false, oldRules = false, list = [], flt = 'all';

export const unitOf = chip => units[chip];
export const unitsReady = () => ready;
const nextSerial = () => Math.max(0, ...Object.values(units).map(u => +u.serial || 0), ...X.gauges().map(g => g.ok || 0)) + 1;
// setDoc waits for the server for ever without internet: give up after 15 s
const saveUnit = (chip, d) => Promise.race([setDoc(doc(X.db, 'units', chip), d, {merge: true}), new Promise((_, no) => setTimeout(() => no(new Error('ไม่มีอินเทอร์เน็ต — ติดต่อทะเบียนไม่ได้')), 15000))]);
const err = e => (e && (e.message || e.code)) || 'ผิดพลาด';

export function setUnits(s) { ready = true; oldRules = false; units = {}; s.docs.forEach(d => units[d.id] = {chip: d.id, ...d.data()}); draw(); fillCodes(); }
export function unitsErr(e) { console.warn(e); ready = false; oldRules = true; draw(); }
// the short key needs the master key: gauges that were added without it get it as soon as the key is loaded
async function fillCodes() {
 if (!keyReady() || !ready) return;
 for (const u of Object.values(units)) if (!u.key && u.serial) { try { await saveUnit(u.chip, {key: await codeOf(u.chip, u.serial)}); } catch (e) { return; } }
}

// ================================================================ register of gauges + keys
const ST = {stock: ['ในสต็อก', ''], sold: ['ขายแล้ว', 'ok'], dead: ['เลิกใช้ / เสีย', 'no']};
function rows() {
 const g = {}; for (const x of X.gauges()) if (x.ok) g[x.chip] = x;
 const r = Object.values(units).map(u => ({...u, g: g[u.chip]}));
 for (const c in g) if (!units[c]) r.push({chip: c, serial: g[c].ok, lic: g[c].lic, flags: flagsOf(g[c].lic), fw: g[c].fw, g: g[c], out: true});
 return r.sort((a, b) => (b.serial || 0) - (a.serial || 0));
}
export function draw() {
 if (!X) return;
 const warn = oldRules ? '<div class="empty err">ยังเปิดทะเบียนเกจไม่ได้<br><span class="dim">ต้องวางกฎความปลอดภัยชุดใหม่ (tools/firestore.rules) ใน Firebase ก่อน — แล้วเปิดหน้านี้ใหม่</span></div>' : '';
 list = rows();
 const n = f => list.filter(f).length;
 $('#kAll').textContent = list.length; $('#kStock').textContent = n(r => !r.out && (r.status || 'stock') === 'stock' && !r.g);
 $('#kSold').textContent = n(r => r.status === 'sold' || r.g); $('#kBound').textContent = n(r => r.g);
 const q = $('#kQ').value.trim().toLowerCase(), qn = q.replace(/[-\s#]/g, '');
 let l = list;
 if (flt === 'stock') l = l.filter(r => !r.out && (r.status || 'stock') === 'stock' && !r.g);
 if (flt === 'sold') l = l.filter(r => r.status === 'sold' || r.g);
 if (flt === 'wait') l = l.filter(r => r.status === 'sold' && !r.g);
 if (flt === 'feat') l = l.filter(r => +r.flags);
 if (q) l = l.filter(r => r.chip.includes(qn) || String(r.serial) === qn || String(r.key || '').toLowerCase().replace(/-/g, '').includes(qn) || String(r.buyer || '').toLowerCase().includes(q) ||
  (/^\d{4,}$/.test(qn) && String(r.phone || '').replace(/\D/g, '').includes(qn)) || (r.g && X.nameOf(r.g.uid).toLowerCase().includes(q)));
 $('#kList').innerHTML = warn + (l.length ? l.map(r => {
  const s = ST[r.status] || ST.stock, fl = +r.flags || 0;
  return `<div class="ku${r.status === 'dead' ? ' off' : ''}"><div class="kn">${esc(no(r.serial || '-'))}</div>
   <div class="w"><code>${esc(r.key || (r.out ? 'ยังไม่อยู่ในทะเบียน' : 'ใส่กุญแจหลักเพื่อแสดงคีย์'))}</code>
    <div class="dim">ชิป ${esc(X.chipFmt(r.chip))} · FW ${esc(r.fw || '-')}${r.madeAt ? ' · ผลิต ' + esc(X.ago(r.madeAt)) : ''}${fl ? ' · ⭐ ' + esc(X.featText(fl)) : ''}</div>
    <div class="dim">${r.g ? '👤 บัญชี ' + esc(X.nameOf(r.g.uid)) : r.buyer || r.phone ? '🧾 ขายให้ ' + esc([r.buyer, r.phone].filter(Boolean).join(' · ')) : ''}${r.note ? ' · ' + esc(r.note) : ''}</div></div>
   <div class="kt">${r.state === 'making' ? '<span class="tag wt">ผลิตไม่เสร็จ</span>' : r.out ? '<span class="tag wt">นอกทะเบียน</span>' : `<span class="tag ${s[1]}">${s[0]}</span>`}${r.g ? '<span class="tag ok">ลูกค้าผูกแล้ว</span>' : ''}</div>
   <div class="kb">${r.out ? `<button class="b s r" data-kadd="${esc(r.chip)}">＋ เพิ่มเข้าทะเบียน</button>` : `<button class="b s" data-kview="${esc(r.chip)}">🔑 ดูคีย์</button><button class="b s" data-ksell="${esc(r.chip)}">🧾 การขาย</button>`}</div></div>`;
 }).join('') : warn ? '' : `<div class="empty">${list.length ? 'ไม่พบเกจที่ตรงกับที่ค้นหา' : 'ยังไม่มีเกจในทะเบียน — ไปที่แท็บ ผลิตเกจ เพื่อทำเครื่องแรก'}</div>`);
 featDraw(); if (!job.busy) mkDraw();
}
function featDraw() {
 const l = list.filter(r => r.status !== 'dead');
 $('#ftList').innerHTML = l.length ? l.map(r => `<div class="ku"><div class="kn">${esc(no(r.serial || '-'))}</div><div class="w"><b>${esc(+r.flags ? X.featText(+r.flags) : 'ไม่มีฟีเจอร์พิเศษ')}</b>
   <div class="dim">${esc(r.g ? X.nameOf(r.g.uid) : r.buyer || 'ยังไม่มีเจ้าของ')} · ${esc(X.chipFmt(r.chip))}</div></div>
   <div class="kb">${r.g ? `<button class="b s" data-kfeat="${esc(r.chip)}">เปิด / ปิดฟีเจอร์</button>` : '<button class="b s" data-go="make">ใส่ผ่านสาย USB ›</button>'}</div></div>`).join('') : '<div class="empty">ยังไม่มีเกจ</div>';
}
async function addUnit(chip) {
 const r = list.find(x => x.chip === chip); if (!r) return;
 const dup = Object.values(units).find(u => +u.serial === +r.serial && u.chip !== chip);
 if (dup) { alert('เลขเครื่อง #' + r.serial + ' ซ้ำกับชิป ' + X.chipFmt(dup.chip) + ' ในทะเบียน'); return; }
 try { await saveUnit(chip, {serial: r.serial, chip, lic: r.lic, flags: +r.flags || 0, fw: r.fw || '', state: 'ok', status: 'sold', buyer: '', phone: '', note: '', key: keyReady() ? await codeOf(chip, r.serial) : ''}); }
 catch (e) { alert('เพิ่มไม่สำเร็จ (' + err(e) + ')'); }
}

// ---- key + sale windows
let win = '';
const shut = () => { win = ''; $('#kmod').classList.add('hide'); };
async function copy(t, b) { try { await navigator.clipboard.writeText(t); const o = b.textContent; b.textContent = 'คัดลอกแล้ว ✓'; setTimeout(() => b.textContent = o, 1500); } catch (e) { alert('คัดลอกไม่ได้'); } }
function viewKey(chip) {
 const u = units[chip]; if (!u) return; win = chip;
 $('#kmod .card').innerHTML = `<h2>คีย์ของเกจ ${esc(no(u.serial))}</h2>
  <div class="kbig">${esc(u.key || 'ใส่กุญแจหลักก่อน')}</div>
  <table class="kv"><tr><td>เลขเครื่อง</td><td>${esc(no(u.serial))}</td></tr><tr><td>รหัสชิป</td><td>${esc(X.chipFmt(u.chip))}</td></tr><tr><td>วันที่ออกคีย์</td><td>${esc(dateOf(u.lic) || '-')}</td></tr>
   <tr><td>ฟีเจอร์</td><td>${esc(X.featText(+u.flags || 0) || '-')}</td></tr><tr><td>โปรแกรม</td><td>FW ${esc(u.fw || '-')}</td></tr></table>
  <label class="dim">ไลเซนส์ตัวเต็ม (ลายเซ็นที่เก็บอยู่ในเกจ ใช้ได้กับชิปตัวนี้ตัวเดียว)</label><textarea readonly class="klic">${esc(u.lic || '')}</textarea>
  <div class="row"><button class="b r" data-kcopy="${esc(u.key || '')}">คัดลอกคีย์</button><button class="b" data-kcopy="${esc(u.lic || '')}">คัดลอกไลเซนส์</button><button class="b" data-kx>ปิด</button></div>`;
 $('#kmod').classList.remove('hide');
}
function sellForm(chip) {
 const u = units[chip]; if (!u) return; win = chip;
 $('#kmod .card').innerHTML = `<h2>การขายเกจ ${esc(no(u.serial))}</h2><div class="dim" style="margin-bottom:10px">${esc(u.key || X.chipFmt(chip))}</div>
  <div class="f"><label>สถานะ</label><div class="seg" id="ksS">${Object.keys(ST).map(k => `<button data-s="${k}" class="${(u.status || 'stock') === k ? 'on' : ''}">${ST[k][0]}</button>`).join('')}</div></div>
  <div class="f"><label for="ksN">ชื่อลูกค้า</label><input id="ksN" maxlength="60" value="${esc(u.buyer || '')}"></div>
  <div class="f"><label for="ksP">เบอร์โทร</label><input id="ksP" maxlength="30" inputmode="tel" value="${esc(u.phone || '')}"></div>
  <div class="f"><label for="ksT">หมายเหตุ</label><input id="ksT" maxlength="200" value="${esc(u.note || '')}" placeholder="เช่น รุ่นรถ / ช่องทางที่ขาย"></div>
  <div class="row"><button class="b r" id="ksGo">บันทึก</button><button class="b" data-kx>ปิด</button>${u.state === 'making' ? '<button class="b o" id="ksDel">ลบรายการที่ผลิตไม่เสร็จ</button>' : ''}</div><div class="msg" id="ksM"></div>`;
 const pick = s => $$('#ksS button').forEach(b => b.classList.toggle('on', b.dataset.s === s));
 $('#ksS').onclick = e => { const b = e.target.closest('button'); if (b) pick(b.dataset.s); };
 $('#ksN').oninput = () => { if ($('#ksN').value.trim() && $('#ksS .on').dataset.s === 'stock') pick('sold'); };
 $('#ksGo').onclick = async () => {
  const s = $('#ksS .on').dataset.s;
  try { await saveUnit(chip, {status: s, buyer: $('#ksN').value.trim(), phone: $('#ksP').value.trim(), note: $('#ksT').value.trim(), ...(s === 'sold' && u.status !== 'sold' ? {soldAt: serverTimestamp()} : {})}); shut(); }
  catch (e) { say('#ksM', 'บันทึกไม่ได้ (' + err(e) + ')', 'err'); }
 };
 if ($('#ksDel')) $('#ksDel').onclick = async () => {
  if (!confirm('ลบรายการ #' + u.serial + ' ?\nเลขนี้จะถูกนำไปใช้กับเครื่องอื่นได้ — ลบเฉพาะเมื่อเกจตัวนี้ยังไม่ได้รับคีย์')) return;
  try { await deleteDoc(doc(X.db, 'units', chip)); shut(); } catch (e) { say('#ksM', 'ลบไม่ได้ (' + err(e) + ')', 'err'); }
 };
 $('#kmod').classList.remove('hide');
}
function csv() {
 const c = v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
 const d = t => { const m = X.ms(t); return m ? new Date(m).toISOString().slice(0, 10) : ''; };
 const t = [['เลขเครื่อง', 'คีย์', 'รหัสชิป', 'FW', 'ฟีเจอร์', 'สถานะ', 'ลูกค้า', 'เบอร์โทร', 'บัญชี', 'วันที่ผลิต', 'วันที่ขาย', 'หมายเหตุ', 'ไลเซนส์']]
  .concat(list.map(r => [r.serial, r.key, r.chip, r.fw, X.featText(+r.flags || 0), r.out ? 'นอกทะเบียน' : (ST[r.status] || ST.stock)[0], r.buyer, r.phone, r.g ? X.nameOf(r.g.uid) : '', d(r.madeAt), d(r.soldAt), r.note, r.lic]))
  .map(a => a.map(c).join(',')).join('\r\n');
 const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + t], {type: 'text/csv'}));
 a.download = 'feelracing-gauge-keys-' + new Date().toISOString().slice(0, 10) + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ================================================================ production: flash a board over USB + give it its key
const A = {BOOT: 0x1000, PART: 0x8000, OTA: 0xE000, APP: 0x10000, REC: 0x310000, LIC: 0x3AF000, NVS: 0x9000, LOGO: 0x3B0000};
const PNAME = {[A.BOOT]: 'ตัวเริ่มระบบ', [A.PART]: 'ตารางพื้นที่', [A.OTA]: 'ตัวเลือกโปรแกรม', [A.APP]: 'โปรแกรมเกจ', [A.REC]: 'โหมดอัปเดต', [A.LIC]: 'คีย์ประจำเครื่อง', [A.NVS]: 'ล้างค่าตั้งเก่า', [A.LOGO]: 'ล้างโลโก้เก่า'};
const JOBS = {
 new: ['🆕 ผลิตเกจใหม่', 'บอร์ดเปล่า: ลงทุกอย่าง + สร้างคีย์ใหม่'],
 full: ['🛠 ลงใหม่ทั้งเครื่อง', 'ซ่อมเกจ / ย้ายจากเวอร์ชันเก่า — คีย์เดิมและค่าที่ตั้งไว้อยู่ครบ'],
 app: ['⬆ อัดโปรแกรมอย่างเดียว', 'เปลี่ยนเฉพาะโปรแกรมเกจ คีย์และโหมดอัปเดตไม่ถูกแตะ'],
 feat: ['⭐ คีย์ + ฟีเจอร์อย่างเดียว', 'เปิด/ปิดฟีเจอร์ หรือใส่คีย์คืน โดยไม่แตะโปรแกรม']};
const job = {esp: null, dev: null, kind: '', busy: false, files: [], bundle: null, own: null};

async function facList() {
 try { const r = await fetch('fac-list.json?x=' + Date.now(), {cache: 'no-store'}); job.files = r.ok ? await r.json() : []; } catch (e) { job.files = []; }
 job.files = (Array.isArray(job.files) ? job.files : []).filter(f => f && /^[\w.\-]+\.frf$/.test(f.file || ''));
 $('#mkFile').innerHTML = job.files.length ? job.files.map((f, i) => `<option value="${i}">FW ${esc(f.ver)} · ${esc(f.date)} · ${(f.size / 1048576).toFixed(1)} MB${i ? '' : ' (ล่าสุด)'}</option>`).join('') : '<option value="">ยังไม่มีไฟล์ต้นฉบับบนเว็บ</option>';
}
// the encrypted file from this site -> opened with the master key on this computer
async function getBundle() {
 const f = job.files[+$('#mkFile').value]; if (!f) throw new Error('ยังไม่มีไฟล์ต้นฉบับ');
 if (job.bundle && job.bundle.file === f.file + f.date + f.size) return job.bundle;
 step('file', 'โหลดและถอดรหัสไฟล์ต้นฉบับ FW ' + f.ver);
 const r = await fetch(f.file + '?x=' + encodeURIComponent(f.date + f.size)); if (!r.ok) throw new Error('โหลดไฟล์ต้นฉบับไม่ได้ (' + r.status + ')');
 const b = await openBundle(new Uint8Array(await r.arrayBuffer())); b.file = f.file + f.date + f.size;
 for (const o of [A.BOOT, A.PART, A.OTA, A.APP, A.REC]) if (!b.parts.some(p => p.ofs === o)) throw new Error('ไฟล์ต้นฉบับไม่ครบ');
 return job.bundle = b;
}
const own = () => $('#mkSrc .on').dataset.s === 'own';

// ---- progress list
let steps = [];
function step(id, t) { const l = steps[steps.length - 1]; if (l && l.st === 'run') l.st = 'ok'; let s = steps.find(x => x.id === id); if (!s) steps.push(s = {id}); s.t = t; s.st = 'run'; s.p = ''; stDraw(); return s; }
function stDraw() { $('#mkSteps').innerHTML = steps.map(s => `<div class="st ${s.st}"><i>${s.st === 'ok' ? '✓' : s.st === 'err' ? '✕' : '●'}</i><span>${esc(s.t)}</span><em>${esc(s.p || '')}</em></div>`).join(''); }
const bar = p => { $('#mkBar').classList.toggle('hide', p === null); $('#mkBar i').style.width = (p || 0) + '%'; };

const devSerial = () => { const d = job.dev; return d ? d.serial || (units[d.chip] && +units[d.chip].serial) || 0 : 0; };
function mkDraw() {
 const d = job.dev, k = keyReady(), usb = 'serial' in navigator;
 $('#mkNo').classList.toggle('hide', usb); $('#mkCon').disabled = !usb || job.busy || !!d; $('#mkOff').classList.toggle('hide', !d); $('#mkOff').disabled = job.busy;
 $('#mkKeyS').innerHTML = k ? '<span class="ok">✓ กุญแจหลักพร้อมใช้</span>' : '<span class="warn">ยังไม่ได้ใส่กุญแจหลัก</span>';
 $('#mkKeyB').textContent = k ? '🔒 ล็อกกุญแจ' : '🔑 ใส่ไฟล์กุญแจ';
 const u = d && units[d.chip], s = devSerial();
 $('#mkDev').innerHTML = !d ? '<div class="dim">ยังไม่ได้เชื่อมต่อ</div>' : `<table class="kv"><tr><td>รหัสชิป</td><td><b>${esc(X.chipFmt(d.chip))}</b> (ESP32)</td></tr>
   <tr><td>คีย์ในเกจ</td><td>${d.serial ? '<span class="ok">✓ มีคีย์แท้ ' + esc(no(d.serial)) + '</span>' + (d.flags ? ' · ⭐ ' + esc(X.featText(d.flags)) : '') : '<span class="warn">ยังไม่มีคีย์</span>'}</td></tr>
   <tr><td>ทะเบียนร้าน</td><td>${u ? esc(no(u.serial)) + ' · ' + esc((ST[u.status] || ST.stock)[0]) + (u.state === 'making' ? ' <span class="warn">(ผลิตไม่เสร็จ — ทำต่อได้)</span>' : '') : '<span class="dim">ยังไม่มีในทะเบียน</span>'}</td></tr></table>`;
 if (d) {
  const can = {new: !d.serial, full: !!s, app: !!d.serial, feat: !!s};
  if (!can[job.kind]) job.kind = d.serial ? 'full' : 'new';
  $('#mkKind').innerHTML = Object.keys(JOBS).map(x => `<div class="kind${x === job.kind ? ' on' : ''}${can[x] ? '' : ' off'}" data-k="${can[x] ? x : ''}"><b>${JOBS[x][0]}</b><span>${JOBS[x][1]}</span></div>`).join('');
 } else $('#mkKind').innerHTML = '<div class="dim">เชื่อมต่อเกจก่อน แล้วหน้านี้จะบอกว่าทำอะไรได้บ้าง</div>';
 const kd = d ? job.kind : '';
 $('#mkSrcF').classList.toggle('hide', !kd || kd === 'feat'); $('#mkSerF').classList.toggle('hide', !kd || kd === 'app'); $('#mkFeatF').classList.toggle('hide', !kd || kd === 'app');
 const inp = $('#mkSer'); inp.disabled = !!s || job.busy; if (s) inp.value = s; else if (kd && document.activeElement !== inp && (!inp.value || inp.dataset.a === inp.value)) inp.value = inp.dataset.a = ready ? nextSerial() : '';
 $('#mkSerH').textContent = s ? 'เกจนี้มีเลขแล้ว เปลี่ยนไม่ได้' : 'เลขถัดไปที่ว่าง — แก้ได้ แต่ห้ามซ้ำ';
 if (kd && $('#mkFeat').dataset.c !== d.chip) { const f = d.serial ? d.flags : u ? +u.flags || 0 : 0; $('#mkFeat').dataset.c = d.chip; $('#mkFeat').innerHTML = X.featNames().map((n, i) => `<label><input type="checkbox" data-b="${i}" ${f & (1 << i) ? 'checked' : ''}> ${i + 1}. ${esc(n || '(ยังไม่ตั้งชื่อ)')}</label>`).join(''); }
 $('#mkGo').disabled = !d || !k || job.busy || !ready;
 $('#mkGo').textContent = kd ? (kd === 'new' ? '▶ เริ่มผลิตเกจ ' + no($('#mkSer').value || '?') : '▶ เริ่ม: ' + JOBS[kd][0].replace(/^\S+ /, '')) : '▶ เริ่ม';
 $('#mkWhy').textContent = job.busy ? '' : oldRules ? 'ต้องวางกฎความปลอดภัยชุดใหม่ใน Firebase ก่อน (ไม่งั้นจดทะเบียนคีย์ไม่ได้)' : !d ? '' : !k ? 'ใส่กุญแจหลักก่อน (ข้อ 1)' : '';
 $$('#mkSrc button,#mkFile,#mkOwn,#mkFeat input').forEach(e => e.disabled = job.busy); $('#mkKeyB').disabled = job.busy;
}
async function drop(reset) {
 const e = job.esp; job.esp = job.dev = null; $('#mkFeat').dataset.c = '';
 if (e) { if (reset) try { await e.run(); } catch (x) {} await e.close(); }
}
async function readDev(e) {   // license sector: license at 0, program signature at 128
 const chip = await e.info(), sec = await e.read(A.LIC, 256), lic = toHex(sec.slice(0, 88)), serial = await licCheck(lic, chip);
 return {chip, sec, lic: serial ? lic : '', serial, flags: serial ? flagsOf(lic) : 0};
}
async function connect() {
 let port; try { port = await navigator.serial.requestPort(); } catch (e) { say('#mkMsg', 'ยังไม่ได้เลือกพอร์ต — เลือกอันที่ชื่อ USB-SERIAL CH340', 'err'); return; }
 job.busy = true; steps = []; stDraw(); bar(null); $('#mkDone').classList.add('hide'); mkDraw(); say('#mkMsg', 'กำลังเชื่อมต่อเกจ...');
 const e = job.esp = new Esp(port);
 try {
  await e.open(115200); await e.enter(i => { if (i) say('#mkMsg', 'กำลังเชื่อมต่อเกจ... ลองครั้งที่ ' + (i + 1)); });
  job.dev = await readDev(e); job.kind = ''; $('#mkSer').value = '';
  say('#mkMsg', 'เชื่อมต่อแล้ว ✓ จอเกจดับระหว่างนี้เป็นเรื่องปกติ', 'ok');
 } catch (x) { await drop(false); say('#mkMsg', /open|denied|access/i.test(x && x.message || '') && !/เกจ|ชิป|สาย/.test(x.message) ? 'เปิดพอร์ตไม่ได้ — ปิดโปรแกรมอื่นที่ใช้พอร์ตนี้ (VS Code / Arduino) หรือแท็บแอปที่ต่อเกจอยู่' : err(x), 'err'); }
 job.busy = false; mkDraw();
}
// serial numbers are for life: ask the server (not the cached list) before giving one away
async function serialFree(serial, chip) {
 const s = await getDocs(collection(X.db, 'units'));
 const u = s.docs.map(d => ({chip: d.id, ...d.data()})).find(x => +x.serial === serial && x.chip !== chip) || X.gauges().find(g => g.ok === serial && g.chip !== chip);
 if (u) throw new Error('เลขเครื่อง #' + serial + ' ใช้กับชิป ' + X.chipFmt(u.chip) + ' ไปแล้ว — เลือกเลขอื่น');
}
async function start() {
 const d = job.dev, e = job.esp, kind = job.kind; if (!d || !e || job.busy) return;
 const serial = devSerial() || Math.floor(+$('#mkSer').value);
 if (!(serial > 0 && serial < 1e9)) { say('#mkMsg', 'ใส่เลขเครื่อง (ตัวเลข 1 ขึ้นไป)', 'err'); return; }
 let flags = 0; $$('#mkFeat input').forEach(i => { if (i.checked) flags |= 1 << +i.dataset.b; }); if (kind === 'app') flags = d.flags;
 if (kind !== 'feat' && own() && !job.own) { say('#mkMsg', 'เลือกไฟล์ firmware.bin ก่อน', 'err'); return; }
 if (kind === 'new' && !confirm('ผลิตเกจ #' + serial + ' ลงในชิป ' + X.chipFmt(d.chip) + ' ?\nทุกอย่างในบอร์ดนี้จะถูกเขียนใหม่ และเลข #' + serial + ' จะเป็นของบอร์ดนี้ถาวร')) return;
 job.busy = true; steps = []; $('#mkDone').classList.add('hide'); say('#mkMsg', 'ห้ามถอดสาย USB และอย่าปิดแท็บนี้', 'warn'); mkDraw();
 const t0 = Date.now(); let wrote = false, moved = false;   // moved: the cable speed / the chip is no longer as readDev left it
 try {
  // 1) files
  let parts = [], hash = null, ver = '';
  if (kind !== 'feat') {
   const b = await getBundle(), app = own() ? job.own.data : b.parts.find(p => p.ofs === A.APP).data;
   hash = own() ? job.own.hash : b.hash; ver = own() ? '' : b.ver;
   const pick = o => ({ofs: o, data: o === A.APP ? app : b.parts.find(p => p.ofs === o).data});
   if (kind === 'app') {
    // an old board has another partition table: the program alone would land in the wrong place
    const pt = b.parts.find(p => p.ofs === A.PART).data;
    if (toHex(await e.read(A.PART, 256)) !== toHex(pt.slice(0, 256))) throw new Error('เกจนี้ใช้ตารางพื้นที่แบบเก่า — เลือก “ลงใหม่ทั้งเครื่อง” แทน (คีย์และค่าที่ตั้งไว้ไม่หาย)');
    parts = [pick(A.APP), pick(A.OTA)];
   } else {
    if (kind === 'new') parts = [{ofs: A.NVS, data: new Uint8Array(0x5000).fill(255)}, {ofs: A.LOGO, data: new Uint8Array(0x1000).fill(255)}];
    parts.push(pick(A.BOOT), pick(A.PART), pick(A.APP), pick(A.REC), pick(A.OTA));
   }
  }
  // 2) key: written down in the register first, so a number is never given twice
  step('key', kind === 'app' ? 'เซ็นรับรองโปรแกรมให้เกจ ' + no(serial) : 'สร้างคีย์ของเกจ ' + no(serial));
  await serialFree(serial, d.chip);
  const keep = kind === 'app' || (d.serial && flags === d.flags), lic = keep ? d.sec.slice(0, 88) : await makeLic(d.chip, serial, flags), key = await codeOf(d.chip, serial), u = units[d.chip];
  const sec = new Uint8Array(4096).fill(255); sec.set(d.sec); sec.set(lic, 0); if (hash) sec.set(await makeImg(hash), 128);
  parts.push({ofs: A.LIC, data: sec});
  await saveUnit(d.chip, {serial, chip: d.chip, key, state: u && u.state === 'ok' ? 'ok' : 'making', ...(u ? {} : {status: 'stock', buyer: '', phone: '', note: '', fw: '', flags: 0, lic: '', count: 0, madeAt: serverTimestamp()})});
  // 3) write
  moved = true;
  const baud = kind === 'feat' ? 0 : (step('fast', 'เร่งความเร็วสาย'), await e.fast()); if (baud) steps[steps.length - 1].p = Math.round(baud / 1000) + 'k';
  const total = parts.reduce((n, p) => n + p.data.length, 0); let done = 0;
  for (const p of parts) {
   const s = step('w' + p.ofs, PNAME[p.ofs]); wrote = true;
   await e.write(p.ofs, p.data, (f, w) => { s.p = w === 'erase' ? 'กำลังลบของเก่า' : w === 'check' ? 'กำลังตรวจ' : Math.round(f * 100) + '%'; stDraw(); bar((done + f * p.data.length) / total * 100); });
   s.p = 'ตรวจแล้ว'; done += p.data.length;
  }
  // 4) everything once more, now that all parts are in: no part may have touched another one
  const fin = step('fin', 'ตรวจทั้งเครื่องอีกรอบ'); for (const p of parts) { await e.check(p.ofs, p.data); fin.p = PNAME[p.ofs]; stDraw(); } fin.p = 'ครบ';
  // 5) start the gauge and ask it
  step('run', 'เปิดเกจและตรวจคีย์จากตัวเกจ'); await e.run();
  const gone = 'เขียนครบแล้ว แต่เกจไม่ตอบ — ถอดสาย USB แล้วเสียบใหม่ ดูว่าจอเกจติดไหม';
  let f = await e.frid(45000); if (!f) throw new Error(gone);
  if (kind === 'feat' && !f.img && /^[0-9a-f]{64}$/.test(f.hash)) {   // key put back, but the program on it was never signed
   await e.ask('frimg ' + toHex(await makeImg(hexB(f.hash))), 'FRIMG', 4000); await e.run(); f = await e.frid(45000); if (!f) throw new Error(gone);
  }
  if (f.chip !== d.chip || !f.lic || !f.img || f.serial !== serial) throw new Error('เกจเปิดได้ แต่คีย์ไม่ผ่านการตรวจ — ทำ “ลงใหม่ทั้งเครื่อง” อีกครั้ง');
  if (hash && f.hash !== toHex(hash)) throw new Error('เกจเปิดโปรแกรมตัวอื่นอยู่ — ทำ “ลงใหม่ทั้งเครื่อง” อีกครั้ง');
  step('reg', 'บันทึกเข้าทะเบียนเกจ');
  try { await saveUnit(d.chip, {lic: toHex(lic), flags, fw: f.fw, state: 'ok', flashedAt: serverTimestamp(), count: ((u && +u.count) || 0) + 1}); }
  catch (x) { wrote = false; throw new Error('เกจใช้งานได้แล้ว แต่บันทึกทะเบียนไม่สำเร็จ (' + err(x) + ') — ต่อเน็ตแล้วทำ “คีย์ + ฟีเจอร์อย่างเดียว” กับเกจตัวนี้อีกครั้ง'); }
  steps[steps.length - 1].st = 'ok'; stDraw(); bar(100);
  $('#mkDone').innerHTML = `<div class="dim">${kind === 'new' ? 'ผลิตเสร็จ' : 'เสร็จ'} ✓ เกจ ${esc(no(serial))} · FW ${esc(f.fw)} · ${Math.round((Date.now() - t0) / 1000)} วินาที</div><div class="kbig">${esc(key)}</div>
   <div class="row"><button class="b" data-kcopy="${esc(key)}">คัดลอกคีย์</button><button class="b" data-ksell="${esc(d.chip)}">🧾 บันทึกการขาย</button></div>`;
  $('#mkDone').classList.remove('hide'); await drop(false);
  say('#mkMsg', 'ถอดสายได้เลย · ทำตัวต่อไป: เสียบตัวใหม่แล้วกด เชื่อมต่อเกจ', 'ok'); $('#mkSer').value = '';
 } catch (x) {
  const l = steps[steps.length - 1]; if (l) l.st = 'err'; stDraw();
  say('#mkMsg', err(x) + (wrote ? ' · เกจไม่เสีย: กดเชื่อมต่อแล้วทำซ้ำได้ (ใช้เลขเดิม)' : ''), 'err');
  if (moved || !e.on) await drop(!wrote);   // a wrong number, no file...: stay connected, change it and press again
 }
 job.busy = false; mkDraw();
}

// ================================================================ start
export function init(x) {
 X = x; onKey(() => { if (!keyReady()) job.bundle = null; mkDraw(); draw(); fillCodes(); });
 $('#kQ').oninput = draw; $('#kCsv').onclick = csv;
 $('#kFlt').onclick = e => { const b = e.target.closest('button'); if (!b) return; flt = b.dataset.f; $$('#kFlt button').forEach(y => y.classList.toggle('on', y === b)); draw(); };
 $('#kmod').onclick = e => { if (e.target.id === 'kmod') shut(); };
 $('#mkCon').onclick = connect; $('#mkGo').onclick = start;
 $('#mkOff').onclick = async () => { await drop(true); say('#mkMsg', 'ปล่อยเกจแล้ว'); mkDraw(); };
 $('#mkKind').onclick = e => { const k = e.target.closest('[data-k]'); if (k && k.dataset.k && !job.busy) { job.kind = k.dataset.k; mkDraw(); } };
 $('#mkSer').oninput = () => mkDraw();
 $('#mkSrc').onclick = e => { const b = e.target.closest('button'); if (!b || job.busy) return; $$('#mkSrc button').forEach(y => y.classList.toggle('on', y === b)); $('#mkFile').classList.toggle('hide', own()); $('#mkOwnB').classList.toggle('hide', !own()); };
 $('#mkOwn').onchange = async e => {
  const f = e.target.files[0]; job.own = null; if (!f) return;
  try { if (f.size > 0x300000) throw new Error('ไฟล์ใหญ่เกิน 3 MB'); const data = new Uint8Array(await f.arrayBuffer()); job.own = {data, hash: await appHashOf(data)}; say('#mkOwnM', '✓ ' + f.name + ' · ' + (f.size / 1048576).toFixed(2) + ' MB', 'ok'); }
  catch (x2) { e.target.value = ''; say('#mkOwnM', err(x2), 'err'); }
 };
 document.addEventListener('click', e => {
  const t = e.target.closest('[data-kview],[data-ksell],[data-kadd],[data-kfeat],[data-kcopy],[data-kx]'); if (!t) return; const d = t.dataset;
  if (d.kview) viewKey(d.kview); else if (d.ksell) sellForm(d.ksell); else if (d.kadd) addUnit(d.kadd); else if (d.kcopy !== undefined) copy(d.kcopy, t);
  else if (d.kfeat) { const g = X.gauges().find(y => y.chip === d.kfeat && y.ok); if (g) X.openFeat(g.uid, g.chip); } else shut();
 });
 addEventListener('beforeunload', e => { if (job.busy) { e.preventDefault(); e.returnValue = ''; } });
 facList(); mkDraw();
}
// a feature license sent over the internet (admin.js): keep the register the same
export async function noteLic(chip, lic, flags) { if (units[chip]) try { await saveUnit(chip, {lic, flags}); } catch (e) {} }
export async function signOutFac() { await drop(true); units = {}; ready = false; }

// FEEL RACING admin (https://brightonmaxview-cyber.github.io/fr-admin/)
// Data: Firebase project admin-feelracing. Who may read / write what is decided by the Firestore
// rules (tools/firestore.rules) - this page only shows it. Every text from customers is escaped.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, collection, collectionGroup, onSnapshot, doc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, writeBatch,
         query, where, orderBy, limitToLast, serverTimestamp, arrayUnion, getCountFromServer } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { licCheck, flagsOf, loadKey, lockKey, keyReady, onKey, makeLic, toHex } from './keys.js?v=61';
import * as fac from './factory.js?v=61';
import * as FF from './fr_files.js?v=63';
const ADMIN_UID = '8PzbLQyABLM3t3PTbPBiadzQajC3';
const app = initializeApp({apiKey: 'AIzaSyBeKr6IK9geMM11IB9GLbQ-r_D_KMdLhnA', authDomain: 'admin-feelracing.firebaseapp.com', projectId: 'admin-feelracing',
  storageBucket: 'admin-feelracing.firebasestorage.app', messagingSenderId: '1002926383533', appId: '1:1002926383533:web:46b5906edac34263b0c124'});
const auth = getAuth(app); auth.languageCode = 'th';
const db = getFirestore(app);
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const say = (id, t, c) => { const e = $(id); e.textContent = t; e.className = 'msg ' + (c || ''); };
const ms = t => t && t.toMillis ? t.toMillis() : (t instanceof Date ? t.getTime() : 0);
const ERRC = e => (e && e.code) || 'error';

// ================================================================ login
const ERR = {'auth/invalid-credential': 'อีเมลหรือรหัสผ่านไม่ถูกต้อง', 'auth/too-many-requests': 'ลองผิดหลายครั้ง — รอสักครู่', 'auth/network-request-failed': 'ไม่มีอินเทอร์เน็ต', 'auth/invalid-email': 'อีเมลไม่ถูกต้อง'};
$('#go').onclick = async () => {
 say('#lmsg', 'กำลังเข้าสู่ระบบ...');
 try { await signInWithEmailAndPassword(auth, $('#em').value.trim(), $('#pw').value); $('#pw').value = ''; }
 catch (e) { say('#lmsg', ERR[e.code] || ('ไม่สำเร็จ (' + ERRC(e) + ')'), 'err'); }
};
$('#pw').onkeydown = e => { if (e.key === 'Enter') $('#go').click(); };
$('#forgot').onclick = async () => {
 const em = $('#em').value.trim(); if (!em) { say('#lmsg', 'ใส่อีเมลก่อน', 'err'); return; }
 try { await sendPasswordResetEmail(auth, em); say('#lmsg', 'ส่งลิงก์ตั้งรหัสใหม่ไปที่อีเมลแล้ว', 'ok'); } catch (e) { say('#lmsg', ERR[e.code] || ERRC(e), 'err'); }
};
$('#out').onclick = () => signOut(auth);

let unsub = [];
onAuthStateChanged(auth, u => {
 unsub.forEach(f => f()); unsub = []; chatClose(); clearInbox();
 const ok = u && u.uid === ADMIN_UID;
 if (u && !ok) { say('#lmsg', 'บัญชีนี้ไม่ใช่แอดมิน', 'err'); signOut(auth); return; }
 $('#login').classList.toggle('hide', !!ok); document.body.classList.toggle('in', !!ok);
 $('#nav').classList.toggle('hide', !ok); $('#who').classList.toggle('hide', !ok);
 $$('section').forEach(s => s.classList.add('hide'));
 if (!ok) { lockKey(); fac.signOutFac(); return; }
 $('#whoEm').textContent = u.email;
 tab(location.hash.slice(1) || 'dash');
 const live = (ref, fn, err) => unsub.push(onSnapshot(ref, fn, err || (e => console.warn(e))));
 live(collection(db, 'users'), s => { users = s.docs.map(d => ({uid: d.id, ...d.data()})); draw(); }, listErr);
 live(collectionGroup(db, 'gauges'), s => { gauges = s.docs.map(d => ({chip: d.id, uid: d.ref.parent.parent.id, ...d.data()})); draw(); }, listErr);
 live(collectionGroup(db, 'licenses'), s => { lics = {}; s.docs.forEach(d => lics[d.id] = {uid: d.ref.parent.parent.id, ...d.data()}); draw(); });
 live(doc(db, 'settings', 'features'), s => { const n = s.exists() ? (s.data().names || []) : []; featNames = [...Array(8)].map((_, i) => n[i] || ''); namesShow(); draw(); });
 live(doc(db, 'settings', 'contact'), s => { if (!ctDirty) { ctItems = s.exists() && Array.isArray(s.data().items) ? s.data().items.map(x => ({...x})) : []; ctRows(); } });
 live(collection(db, 'releases'), s => { rels = s.docs.map(d => ({id: d.id, ...d.data()})); relDraw(); dash(); });
 live(collection(db, 'news'), s => { news = s.docs.map(d => ({id: d.id, ...d.data()})); newsList(); dash(); });
 live(collection(db, 'chats'), s => { chats = s.docs.map(d => ({uid: d.id, ...d.data()})); threads(); dash(); chatMarkRead(); inboxPeople(); });
 // gauge check (who may use the app), gauge owners, group chat
 live(collection(db, 'access'), s => { rulesOld = false; access = {}; s.docs.forEach(d => access[d.id] = d.data()); draw(); gmDraw(); }, rulesErr);
 live(collection(db, 'chips'), s => { chips = {}; s.docs.forEach(d => chips[d.id] = d.data()); draw(); }, rulesErr);
 live(collection(db, 'profiles'), s => { profs = {}; s.docs.forEach(d => profs[d.id] = d.data()); gmDraw(); gDraw(); }, rulesErr);
 live(query(collection(db, 'group', 'main', 'messages'), orderBy('at'), limitToLast(200)), s => { gmsgs = s.docs.map(d => ({id: d.id, ...d.data({serverTimestamps: 'estimate'})})); gDraw(); gmDraw(); }, rulesErr);
 live(collection(db, 'units'), s => { fac.setUnits(s); apDraw(); }, fac.unitsErr);   // every gauge the shop made + its key
live(collection(db, 'library'), s => { libs = s.docs.map(d => ({id: d.id, ...d.data()})); libDraw(); }, rulesErr);
 fileList();
});
let rulesOld = false;   // the rules in Firebase are older than this page (access / chips / profiles / group unknown)
function rulesErr(e) {
 console.warn(e); rulesOld = true;
 const t = '<div class="empty err">อ่านข้อมูลไม่ได้ (' + esc(ERRC(e)) + ')<br><span class="dim">ต้องวางกฎความปลอดภัยชุดใหม่ (tools/firestore.rules) ใน Firebase ก่อน</span></div>';
 ['#apList', '#gv'].forEach(id => { if ($(id)) $(id).innerHTML = t; });
}
function listErr(e) {
 $('#list').innerHTML = '<div class="empty err">อ่านข้อมูลไม่ได้ (' + esc(ERRC(e)) + ')<br><span class="dim">วางกฎความปลอดภัย (tools/firestore.rules) ใน Firebase แล้วหรือยัง?</span></div>';
}

// ================================================================ tabs
function tab(t) {
 if (!$('#t-' + t)) t = 'dash';
 $$('nav button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
 $$('section').forEach(s => s.classList.toggle('hide', s.id !== 't-' + t));
 history.replaceState(null, '', '#' + t);
 if (t === 'chat') chatMarkRead();
 const b = $('nav button.on'); if (b && b.scrollIntoView) b.scrollIntoView({block: 'nearest', inline: 'center'});
 scrollTo(0, 0);
}
$('#nav').onclick = e => { const b = e.target.closest('button'); if (b) tab(b.dataset.t); };
document.addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) tab(g.dataset.go); });

// ================================================================ customers
let users = [], gauges = [], filter = 'all', lics = {}, featNames = ['', '', '', '', '', '', '', ''];
const ONLINE_MS = 3 * 60 * 1000;
const isOn = u => Date.now() - ms(u.lastSeen) < ONLINE_MS;
function ago(t) {
 const m = ms(t); if (!m) return '-';
 const s = (Date.now() - m) / 1000;
 if (s < 90) return 'เมื่อสักครู่';
 if (s < 3600) return Math.round(s / 60) + ' นาทีที่แล้ว';
 if (s < 86400) return Math.round(s / 3600) + ' ชม.ที่แล้ว';
 if (s < 86400 * 30) return Math.round(s / 86400) + ' วันที่แล้ว';
 return new Date(m).toLocaleDateString('th-TH');
}
const chipFmt = c => String(c || '').toUpperCase().replace(/^(.{4})(.{4})(.{4})$/, '$1-$2-$3');
const userOf = uid => users.find(u => u.uid === uid) || {};
const emailOf = uid => userOf(uid).email || (chats.find(c => c.uid === uid) || {}).email || uid;
const nameOf = uid => { const u = userOf(uid); return u.name ? u.name + ' · ' + (u.email || '') : emailOf(uid); };
const featText = f => { const a = []; for (let i = 0; i < 8; i++) if (f & (1 << i)) a.push(featNames[i] || ('ฟีเจอร์ ' + (i + 1))); return a.join(', '); };
const telOf = p => String(p || '').replace(/[^\d+]/g, '');
$('#flt').onclick = e => { const b = e.target.closest('button'); if (!b) return; filter = b.dataset.f; $('#flt').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); draw(); };
$('#q').oninput = () => draw();

let drawing = 0;
async function draw() {
 const my = ++drawing;
 const byUser = {};
 for (const g of gauges) (byUser[g.uid] = byUser[g.uid] || []).push(g);
 for (const g of gauges) g.ok = await licCheck(g.lic, g.chip);
 if (my !== drawing) return;
 $('#sAll').textContent = users.length;
 $('#sOn').textContent = users.filter(isOn).length;
 $('#sG').textContent = new Set(gauges.map(g => g.chip)).size;
 $('#sNew').textContent = users.filter(u => Date.now() - ms(u.createdAt) < 7 * 86400000).length;
 const q = $('#q').value.trim().toLowerCase().replace(/-/g, '');
 let list = users.slice().sort((a, b) => ms(b.lastSeen) - ms(a.lastSeen));
 if (filter === 'on') list = list.filter(isOn);
 if (filter === 'ng') list = list.filter(u => !(byUser[u.uid] || []).length);
 if (filter === 'feat') list = list.filter(u => (byUser[u.uid] || []).some(g => flagsOf((lics[g.chip] || g).lic)));
 if (q) list = list.filter(u => (u.email || '').toLowerCase().includes(q) || (u.name || '').toLowerCase().includes(q) || telOf(u.phone).includes(q.replace(/[^\d+]/g, '') || '#') ||
   (byUser[u.uid] || []).some(g => g.chip.includes(q) || String(g.serial) === q.replace('#', '')));
 pickUsers(); pickGauges(); relDraw(); chNewList(); dash(); apDraw(); fac.draw();
 if (!list.length) { $('#list').innerHTML = '<div class="empty">' + (users.length ? 'ไม่พบลูกค้าที่ตรงกับที่ค้นหา' : 'ยังไม่มีลูกค้าสมัคร — ลูกค้าสมัครได้ในแอปตอนเปิดครั้งแรก') + '</div>'; return; }
 $('#list').innerHTML = list.map(u => {
  const gs = byUser[u.uid] || [];
  const ga = gs.length ? gs.map(g => { const L = lics[g.chip], fl = flagsOf(g.lic), pend = L && L.lic !== g.lic;
   return `<span class="g${g.ok ? '' : ' bad'}">${g.ok ? '✓' : '⚠'} <b>#${g.ok || '-'}</b> · ${esc(chipFmt(g.chip))} · FW ${esc(g.fw || '-')}${g.ok ? '' : ' · ไม่ใช่เกจแท้'}${fl ? ' · ⭐ ' + esc(featText(fl)) : ''}${pend ? ' · <span class="warn">ฟีเจอร์รอติดตั้ง</span>' : ''}${g.ok ? `<button class="b s" data-feat="${esc(g.uid)}|${esc(g.chip)}">ฟีเจอร์</button>` : ''}<button class="b s" data-unlink="${esc(g.uid)}|${esc(g.chip)}">ปลดเกจ</button></span>`; }).join('')
                       : '<span class="dim">ยังไม่ได้ผูกเกจ</span>';
  const tel = telOf(u.phone);
  return `<div class="cu"><div class="top"><span class="dot${isOn(u) ? ' on' : ''}"></span><span class="em">${u.name ? esc(u.name) + ' <span class="dim">' + esc(u.email || '') + '</span>' : esc(u.email || u.uid)}</span>
   ${u.app === 'installed' ? '<span class="tag">ติดตั้งแอปแล้ว</span>' : u.app ? '<span class="tag">เปิดในเบราว์เซอร์</span>' : ''}
   ${tel ? `<a href="tel:${esc(tel)}">📞 ${esc(u.phone)}</a>` : ''}
   ${accTag(u.uid, gs)}
   <span class="ls">${isOn(u) ? '<span class="ok">ออนไลน์</span>' : 'ล่าสุด ' + ago(u.lastSeen)} · สมัคร ${ago(u.createdAt)}</span></div>
   <div class="ga">${ga}</div>
   <div class="act">${isOk(u.uid) ? '' : `<button class="b r s" data-ap="${esc(u.uid)}">✓ อนุมัติให้ใช้แอป</button>`}<button class="b s" data-chat="${esc(u.uid)}">💬 แชท</button><button class="b s o" data-del="${esc(u.uid)}">ลบข้อมูลลูกค้า</button></div></div>`;
 }).join('');
}
setInterval(() => { if (users.length) draw(); }, 30000);
$('#list').onclick = e => {
 const f = e.target.closest('[data-feat]'), c = e.target.closest('[data-chat]'), d = e.target.closest('[data-del]');
 if (f) { const [uid, chip] = f.dataset.feat.split('|'); openFeat(uid, chip); }
 if (c) { tab('chat'); chatOpen(c.dataset.chat); }
 if (d) delCustomer(d.dataset.del);
};
// removes everything this page knows about the customer (profile, gauges, feature unlocks, chat).
// The login itself stays (Firebase console > Authentication); signing in again makes a new empty profile.
async function delCustomer(uid) {
 const em = emailOf(uid);
 if (!confirm('ลบข้อมูลลูกค้า ' + em + ' ?\n\nลบ: ข้อมูลลูกค้า เกจที่ผูก ฟีเจอร์ การอนุมัติ แชท และข้อความในแชทกลุ่ม (กู้คืนไม่ได้)\nบัญชีล็อกอินยังอยู่ — ถ้าจะลบถาวรให้ลบที่ Firebase › Authentication ด้วย')) return;
 if (prompt('พิมพ์คำว่า ลบ เพื่อยืนยัน') !== 'ลบ') return;
 try {
  const refs = [];
  for (const p of [['users', uid, 'gauges'], ['users', uid, 'licenses'], ['chats', uid, 'messages']])
   (await getDocs(collection(db, ...p))).forEach(d => refs.push(d.ref));
  try { (await getDocs(query(collection(db, 'group', 'main', 'messages'), where('uid', '==', uid)))).forEach(d => refs.push(d.ref)); } catch (e) {}
  Object.keys(chips).filter(c => chips[c].uid === uid).forEach(c => refs.push(doc(db, 'chips', c)));
  refs.push(doc(db, 'chats', uid), doc(db, 'users', uid), doc(db, 'access', uid), doc(db, 'profiles', uid));
  for (let i = 0; i < refs.length; i += 400) { const b = writeBatch(db); refs.slice(i, i + 400).forEach(r => b.delete(r)); await b.commit(); }
  if (chatUid === uid) chatClose();
  alert('ลบข้อมูลของ ' + em + ' แล้ว');
 } catch (e) { alert('ลบไม่สำเร็จ (' + ERRC(e) + ')'); }
}

// ================================================================ gauge check: who may use the app
// access/{uid} {ok, muted, chip, serial, note, at} - the customer's app stays locked until ok == true.
// chips/{chip} {uid} - which account owns a gauge (claimed by the app when it sends a genuine gauge).
let access = {}, chips = {};
const isOk = uid => uid === ADMIN_UID || !!(access[uid] && access[uid].ok === true);
const refused = uid => !!(access[uid] && access[uid].ok === false && access[uid].at);
// waiting = not approved, not refused, and a genuine gauge was sent from the app
const pendList = () => users.filter(u => !isOk(u.uid) && !refused(u.uid) && gauges.some(g => g.uid === u.uid && g.ok));
function accTag(uid, gs) {
 const a = access[uid];
 if (uid === ADMIN_UID) return '<span class="tag ok">แอดมิน</span>';
 if (isOk(uid)) return '<span class="tag ok">✓ อนุมัติแล้ว</span>' + (a.muted ? ' <span class="tag no">ปิดแชทกลุ่ม</span>' : '');
 if (refused(uid)) return '<span class="tag no">ไม่อนุมัติ' + (a.note ? ': ' + esc(a.note) : '') + '</span>';
 return (gs || []).some(g => g.ok) ? '<span class="tag wt">รออนุมัติ</span>' : '<span class="tag">ยังไม่ส่งรหัสเกจ</span>';
}
function apDraw() {
 if (!$('#apList')) return;
 if (rulesOld) { $('#apList').innerHTML = $('#apOk').innerHTML = '<div class="empty err">อ่านข้อมูลการอนุมัติไม่ได้<br><span class="dim">ต้องวางกฎความปลอดภัยชุดใหม่ (tools/firestore.rules) ใน Firebase ก่อน</span></div>'; return; }
 const byUser = {}; for (const g of gauges) (byUser[g.uid] = byUser[g.uid] || []).push(g);
 const pend = users.filter(u => u.uid !== ADMIN_UID && !isOk(u.uid))
  .sort((x, y) => ((byUser[y.uid] || []).some(g => g.ok) - (byUser[x.uid] || []).some(g => g.ok)) || (refused(x.uid) - refused(y.uid)) || (ms(y.createdAt) - ms(x.createdAt)));
 const okL = users.filter(u => u.uid !== ADMIN_UID && isOk(u.uid)).sort((a, b) => ms(access[b.uid].at) - ms(access[a.uid].at));
 const gHtml = (uid, gs) => gs.length ? gs.map(g => {
   const c = chips[g.chip], own = !c ? '<span class="warn">ยังไม่ยืนยันเจ้าของ (แอปเก่า)</span>' : c.uid === uid ? '<span class="ok">เจ้าของเกจนี้</span>' : '<span class="err">ผูกกับ ' + esc(nameOf(c.uid)) + '</span>';
   return `<span class="g${g.ok ? '' : ' bad'}">${g.ok ? '✓ เกจแท้' : '⚠ ไม่ใช่เกจแท้'} <b>#${g.ok || '-'}</b> · ${esc(chipFmt(g.chip))} · FW ${esc(g.fw || '-')} · ${own}${regOf(uid, g)} <button class="b s" data-unlink="${esc(uid)}|${esc(g.chip)}">ปลดเกจ</button></span>`; }).join('')
  : '<span class="dim">ยังไม่ได้ส่งรหัสเกจ — ลูกค้ายังไม่ได้ต่อ Wi-Fi เกจในแอป</span>';
 const regOf = (uid, g) => { const r = fac.unitOf(g.chip); if (!fac.unitsReady() || !g.ok) return ''; if (!r) return ' · <span class="dim">ไม่อยู่ในทะเบียน</span>';
  return r.status === 'dead' ? ' · <span class="err">ทะเบียน: เลิกใช้ / เสีย</span>' : r.buyer || r.phone ? ' · <span class="ok">ทะเบียน: ขายให้ ' + esc([r.buyer, r.phone].filter(Boolean).join(' ')) + '</span>' : ' · <span class="warn">ทะเบียน: ยังไม่ได้บันทึกการขาย</span>'; };
 const row = (u, ok) => {
  const gs = byUser[u.uid] || [], a = access[u.uid] || {}, tel = telOf(u.phone);
  return `<div class="cu"><div class="top"><span class="dot${isOn(u) ? ' on' : ''}"></span><span class="em">${u.name ? esc(u.name) + ' <span class="dim">' + esc(u.email || '') + '</span>' : esc(u.email || u.uid)}</span>
   ${tel ? `<a href="tel:${esc(tel)}">📞 ${esc(u.phone)}</a>` : '<span class="dim">ไม่มีเบอร์</span>'} ${accTag(u.uid, gs)}${ok && a.at ? ' <span class="dim">' + ago(a.at) + '</span>' : ''}
   <span class="ls">สมัคร ${ago(u.createdAt)}</span></div>
   <div class="ga">${gHtml(u.uid, gs)}</div>
   <div class="act">${ok ? `<button class="b s" data-mute="${esc(u.uid)}">${a.muted ? 'เปิดแชทกลุ่มให้' : 'ปิดแชทกลุ่ม'}</button><button class="b s o" data-revoke="${esc(u.uid)}">ระงับการใช้แอป</button>`
     : `<button class="b r s" data-ap="${esc(u.uid)}">✓ อนุมัติ</button>${refused(u.uid) ? '' : `<button class="b s o" data-rej="${esc(u.uid)}">ไม่อนุมัติ</button>`}`}<button class="b s" data-chat="${esc(u.uid)}">💬 แชท</button></div></div>`; };
 $('#apN').textContent = pendList().length + ' รอ · ' + pend.length + ' ยังไม่ได้อนุมัติ'; $('#apOkN').textContent = okL.length + ' คน';
 $('#apList').innerHTML = pend.length ? pend.map(u => row(u, false)).join('') : '<div class="empty">ไม่มีคำขอรออนุมัติ</div>';
 $('#apOk').innerHTML = okL.length ? okL.map(u => row(u, true)).join('') : '<div class="empty">ยังไม่มีลูกค้าที่อนุมัติ</div>';
}
const RULES_HINT = '\nวางกฎความปลอดภัยชุดใหม่ (tools/firestore.rules) ใน Firebase แล้วหรือยัง?';
async function accSet(uid, d) { try { await setDoc(doc(db, 'access', uid), {...d, at: serverTimestamp()}, {merge: true}); return true; } catch (e) { alert('บันทึกไม่สำเร็จ (' + ERRC(e) + ')' + RULES_HINT); return false; } }
async function approve(uid) {
 const g = gauges.find(x => x.uid === uid && x.ok);
 if (!g && !confirm(nameOf(uid) + '\nยังไม่มีเกจแท้ในระบบ — อนุมัติให้ใช้แอปเลยไหม?\n(เช่น ร้านรู้จักตัวจริง แต่ลูกค้าต่อเกจไม่ได้)')) return;
 await accSet(uid, {ok: true, muted: false, note: '', chip: g ? g.chip : '', serial: g ? g.ok : 0});
}
async function reject(uid) {
 const note = prompt('ไม่อนุมัติ ' + nameOf(uid) + '\nเหตุผล (ลูกค้าจะเห็นในแอป — เว้นว่างได้)', ''); if (note === null) return;
 await accSet(uid, {ok: false, note: note.trim().slice(0, 200)});
}
async function revoke(uid) {
 const note = prompt('ระงับการใช้แอปของ ' + nameOf(uid) + ' ?\nแอปของลูกค้าจะล็อกทันที (อนุมัติใหม่ได้ภายหลัง)\nเหตุผล (ลูกค้าจะเห็น — เว้นว่างได้)', ''); if (note === null) return;
 await accSet(uid, {ok: false, note: note.trim().slice(0, 200)});
}
async function mute(uid) { const m = !(access[uid] && access[uid].muted); if (confirm((m ? 'ปิด' : 'เปิด') + 'การส่งข้อความในแชทกลุ่มของ ' + nameOf(uid) + ' ?')) await accSet(uid, {muted: m}); }
// gauge changed hands / customer changed account: free the gauge (the new owner's app claims it again)
async function unlink(uid, chip) {
 if (!confirm('ปลดเกจ ' + chipFmt(chip) + ' ออกจาก ' + nameOf(uid) + ' ?\nใช้ตอนเกจเปลี่ยนเจ้าของ หรือลูกค้าเปลี่ยนบัญชี — เจ้าของใหม่ต่อ Wi-Fi เกจในแอปแล้วส่งคำขอใหม่ได้')) return;
 try { const b = writeBatch(db); b.delete(doc(db, 'chips', chip)); b.delete(doc(db, 'users', uid, 'gauges', chip)); await b.commit(); }
 catch (e) { alert('ปลดเกจไม่สำเร็จ (' + ERRC(e) + ')' + RULES_HINT); }
}

// ================================================================ group chat (group/main/messages, profiles/{uid})
let gmsgs = [], profs = {};
function gDraw() {
 const el = $('#gv'); if (!el) return;
 if (!gmsgs.length) { el.innerHTML = '<div class="cday">ยังไม่มีข้อความในกลุ่ม — ทักทายสมาชิกได้เลย</div>'; return; }
 const end = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
 let h = '', day = '';
 for (const m of gmsgs) {
  const d = new Date(ms(m.at) || Date.now()), ds = d.toLocaleDateString('th-TH', {day: 'numeric', month: 'short', year: '2-digit'}), adm = m.uid === ADMIN_UID;
  if (ds !== day) { day = ds; h += '<div class="cday">' + esc(ds) + '</div>'; }
  h += `<div class="cm ${adm ? 'a' : 'u'}">${adm ? '' : `<span class="nk">${esc(m.nick || 'สมาชิก')} <span class="dim" style="font-weight:400">${esc(nameOf(m.uid))}</span></span>`}${attHtml(m, 'g')}${m.text ? esc(m.text) : ''}<small>${adm ? 'ร้าน · ' : ''}${d.toTimeString().slice(0, 5)}<button data-gdel="${esc(m.id)}">ลบ</button></small></div>`;
 }
 el.innerHTML = h; if (end || !gDraw.once) { el.scrollTop = el.scrollHeight; gDraw.once = 1; }
}
function gmDraw() {
 const el = $('#gmList'); if (!el) return;
 const cnt = {}; gmsgs.forEach(m => cnt[m.uid] = (cnt[m.uid] || 0) + 1);
 const ids = Object.keys(profs).filter(u => u !== ADMIN_UID).sort((a, b) => (cnt[b] || 0) - (cnt[a] || 0));
 $('#gmN').textContent = ids.length + ' คน';
 el.innerHTML = ids.length ? ids.map(uid => { const p = profs[uid], a = access[uid] || {};
  return `<div class="gmi"><div class="w"><b>${esc(p.nick || '-')}${a.muted ? ' <span class="tag no">ปิดแชท</span>' : ''}</b><span>${esc(nameOf(uid))}${p.bio ? ' · ' + esc(p.bio) : ''}</span></div><span class="dim" title="ข้อความล่าสุดในกลุ่ม">${cnt[uid] || 0}</span><button class="b s" data-mute="${esc(uid)}">${a.muted ? 'เปิดแชท' : 'ปิดแชท'}</button></div>`; }).join('')
  : '<div class="empty">ยังไม่มีสมาชิกตั้งชื่อเล่น</div>';
}
async function gSend() {
 const t = $('#gTx').value.trim(); if (!t && !attGrp) return;
 const btn = $('#gGo'); btn.disabled = true;
 try { await addDoc(collection(db, 'group', 'main', 'messages'), {uid: ADMIN_UID, nick: 'FEEL RACING', text: t.slice(0, 1000), at: serverTimestamp(), ...(attGrp ? {att: attGrp} : {})}); $('#gTx').value = ''; attGrp = null; say('#gMsg', ''); }
 catch (e) { say('#gMsg', 'ส่งไม่สำเร็จ (' + ERRC(e) + ')', 'err'); }
 btn.disabled = false; $('#gTx').focus();
}
async function gDel(id) { if (!confirm('ลบข้อความนี้ออกจากกลุ่ม?')) return; try { await deleteDoc(doc(db, 'group', 'main', 'messages', id)); } catch (e) { say('#gMsg', 'ลบไม่สำเร็จ (' + ERRC(e) + ')', 'err'); } }
$('#gGo').onclick = gSend;
$('#gTx').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); gSend(); } };
document.addEventListener('click', e => {
 const t = e.target.closest('[data-ap],[data-rej],[data-revoke],[data-mute],[data-unlink],[data-gdel]');
 if (t) { const d = t.dataset;
  if (d.ap) approve(d.ap); else if (d.rej) reject(d.rej); else if (d.revoke) revoke(d.revoke); else if (d.mute) mute(d.mute);
  else if (d.unlink) { const [u, c] = d.unlink.split('|'); unlink(u, c); } else if (d.gdel) gDel(d.gdel);
  return; }
 const c = e.target.closest('#t-appr [data-chat]'); if (c) { tab('chat'); chatOpen(c.dataset.chat); }
});

// ================================================================ dashboard
let news = [], chats = [];
const unread = c => c.lastFrom === 'user' && ms(c.lastAt) > ms(c.adminReadAt);
function dash() {
 const on = users.filter(isOn), un = chats.filter(unread);
 $('#dAll').textContent = users.length; $('#dOn').textContent = on.length; $('#dUn').textContent = un.length;
 $('#dG').textContent = new Set(gauges.filter(g => g.ok).map(g => g.chip)).size;
 $('#dNew').textContent = users.filter(u => Date.now() - ms(u.createdAt) < 7 * 86400000).length;
 $('#dNews').textContent = news.filter(n => n.active).length;
 $('#chatBd').textContent = un.length; $('#chatBd').classList.toggle('hide', !un.length);
 const ap = pendList().length;
 $('#dAp').textContent = ap; $('#apprBd').textContent = ap; $('#apprBd').classList.toggle('hide', !ap);
 document.title = (un.length + ap ? '(' + (un.length + ap) + ') ' : '') + 'FEEL RACING Admin';
 const recent = chats.slice().sort((a, b) => ms(b.lastAt) - ms(a.lastAt)).slice(0, 6);
 $('#dChats').innerHTML = recent.length ? recent.map(c => `<div class="li" data-chat="${esc(c.uid)}"><span class="dot${unread(c) ? ' on' : ''}"></span><div class="w"><b>${esc(nameOf(c.uid))}</b> <span class="dim">${c.lastFrom === 'admin' ? 'ร้าน: ' : ''}${esc(c.lastText || '')}</span></div><span class="dim">${ago(c.lastAt)}</span></div>`).join('') : '<div class="empty">ยังไม่มีแชท</div>';
 $('#dOnL').innerHTML = on.length ? on.map(u => `<div class="li"><span class="dot on"></span><div class="w">${esc(nameOf(u.uid))}</div><span class="dim">${u.app === 'installed' ? 'แอป' : 'เบราว์เซอร์'}</span></div>`).join('') : '<div class="empty">ไม่มีใครออนไลน์ตอนนี้</div>';
 const fw = {}; gauges.forEach(g => { const k = g.fw || '?'; fw[k] = (fw[k] || 0) + 1; });
 const ks = Object.keys(fw).sort((a, b) => b.localeCompare(a, undefined, {numeric: true})), mx = Math.max(1, ...Object.values(fw));
 $('#dFw').innerHTML = ks.length ? ks.map(k => `<div><span>FW ${esc(k)}</span><i style="width:${Math.max(4, fw[k] / mx * 100)}%"></i><em>${fw[k]}</em></div>`).join('') : '<div class="empty" style="display:block">ยังไม่มีเกจ</div>';
 const last = rels.filter(r => r.active !== false && r.kind === 'all').sort((a, b) => ms(b.createdAt) - ms(a.createdAt))[0];
 $('#dLatest').textContent = last ? 'ล่าสุดที่ปล่อย: FW ' + last.ver : '';
 const nu = users.slice().sort((a, b) => ms(b.createdAt) - ms(a.createdAt)).slice(0, 6);
 $('#dNewL').innerHTML = nu.length ? nu.map(u => `<div class="li"><div class="w">${esc(nameOf(u.uid))}</div><span class="dim">${ago(u.createdAt)}</span></div>`).join('') : '<div class="empty">ยังไม่มี</div>';
}
$('#dChats').onclick = e => { const l = e.target.closest('[data-chat]'); if (l) { tab('chat'); chatOpen(l.dataset.chat); } };

// ================================================================ chat
let chatUid = '', chatUnsub = null, chatMsgs = [];
const QR = ['สวัสดีครับ ร้าน FEEL RACING ยินดีให้บริการครับ', 'รับทราบครับ เดี๋ยวตรวจสอบให้นะครับ', 'อนุมัติบัญชีให้แล้วครับ เปิดแอปใช้งานได้ทุกเมนูเลย', 'มีอัปเดตใหม่ครับ ต่อเน็ตเปิดแอปก่อน แล้วต่อ Wi-Fi เกจ กด ตั้งค่า › อัปเดตผ่าน Wi-Fi', 'เปิดฟีเจอร์ให้แล้วครับ ต่อ Wi-Fi เกจแล้วเปิดแอป ฟีเจอร์จะติดตั้งเอง'];
$('#qr').innerHTML = QR.map((t, i) => `<button class="b s" data-q="${i}">${esc(t.length > 28 ? t.slice(0, 26) + '…' : t)}</button>`).join('');
$('#qr').onclick = e => { const b = e.target.closest('[data-q]'); if (b) { $('#chTx').value = QR[+b.dataset.q]; $('#chTx').focus(); } };
function threads() {
 const list = chats.slice().sort((a, b) => ms(b.lastAt) - ms(a.lastAt));
 $('#thList').innerHTML = list.length ? list.map(c => `<div class="thi${c.uid === chatUid ? ' on' : ''}${unread(c) ? ' un' : ''}" data-th="${esc(c.uid)}"><span class="dot${unread(c) ? ' on' : ''}"></span>
  <div class="w"><b>${esc(nameOf(c.uid))}</b><span>${c.lastFrom === 'admin' ? 'ร้าน: ' : ''}${esc(c.lastText || '(ยังไม่มีข้อความ)')}</span></div><span class="t">${ago(c.lastAt)}</span></div>`).join('')
  : '<div class="empty">ยังไม่มีแชท<br><span class="dim">ลูกค้ากด 💬 ในแอปเพื่อเริ่มคุย หรือเลือกลูกค้าด้านบน</span></div>';
}
$('#thList').onclick = e => { const t = e.target.closest('[data-th]'); if (t) chatOpen(t.dataset.th); };
function chNewList() {
 const has = new Set(chats.map(c => c.uid)), cur = $('#chNew').value;
 $('#chNew').innerHTML = '<option value="">＋ เริ่มแชทกับลูกค้า...</option>' + users.filter(u => !has.has(u.uid)).map(u => `<option value="${esc(u.uid)}">${esc(nameOf(u.uid))}</option>`).join('');
 $('#chNew').value = cur;
}
$('#chNew').onchange = () => { const v = $('#chNew').value; if (v) { chatOpen(v); $('#chNew').value = ''; } };
function chatClose() { if (chatUnsub) chatUnsub(); chatUnsub = null; chatUid = ''; chatMsgs = []; if ($('#chBox')) { $('#chBox').classList.add('hide'); $('#cv').innerHTML = ''; $('#chHead').innerHTML = '<span class="dim">เลือกห้องแชททางซ้าย</span>'; } }
function chatOpen(uid) {
 if (!uid) return;
 if (chatUnsub) chatUnsub();
 chatUid = uid; chatMsgs = []; attChat = null; threads();
 const u = userOf(uid), gs = gauges.filter(g => g.uid === uid), tel = telOf(u.phone);
 $('#chHead').innerHTML = `<span class="dot${isOn(u) ? ' on' : ''}"></span><b>${esc(u.name || emailOf(uid))}</b><span class="dim">${esc(u.email || '')}</span>${tel ? `<a href="tel:${esc(tel)}" style="color:var(--cy)">📞 ${esc(u.phone)}</a>` : ''}
  <span class="dim" style="margin-left:auto">${gs.length ? gs.map(g => '#' + (g.ok || '-') + ' FW ' + esc(g.fw || '-')).join(' · ') : 'ยังไม่ผูกเกจ'}</span><button class="b s o" id="chDel">ลบแชท</button>`;
 $('#chBox').classList.remove('hide'); $('#cv').innerHTML = '<div class="cday">กำลังโหลด...</div>'; say('#chMsg', '');
 chatUnsub = onSnapshot(query(collection(db, 'chats', uid, 'messages'), orderBy('at'), limitToLast(200)), s => {
  chatMsgs = s.docs.map(d => ({id: d.id, ...d.data()})); chatDraw(); chatMarkRead();
 }, e => say('#chMsg', 'โหลดแชทไม่ได้ (' + ERRC(e) + ')', 'err'));
 if (matchMedia('(pointer:fine)').matches) $('#chTx').focus();
}
function chatDraw() {
 const el = $('#cv');
 if (!chatMsgs.length) { el.innerHTML = '<div class="cday">ยังไม่มีข้อความ — พิมพ์ทักลูกค้าได้เลย</div>'; return; }
 let h = '', day = '';
 for (const m of chatMsgs) {
  const d = new Date(ms(m.at) || Date.now()), ds = d.toLocaleDateString('th-TH', {day: 'numeric', month: 'short', year: '2-digit'});
  if (ds !== day) { day = ds; h += '<div class="cday">' + esc(ds) + '</div>'; }
  h += `<div class="cm ${m.from === 'admin' ? 'a' : 'u'}">${attHtml(m, 'c')}${m.text ? esc(m.text) : ''}<small>${d.toTimeString().slice(0, 5)}</small></div>`;
 }
 el.innerHTML = h; el.scrollTop = el.scrollHeight;
}
let readBusy = false;
async function chatMarkRead() {
 const c = chats.find(x => x.uid === chatUid);
 if (!c || !unread(c) || readBusy || document.hidden || $('#t-chat').classList.contains('hide')) return;
 readBusy = true;
 try { await setDoc(doc(db, 'chats', chatUid), {adminReadAt: serverTimestamp()}, {merge: true}); } catch (e) {}
 readBusy = false;
}
document.addEventListener('visibilitychange', chatMarkRead);
async function chatSend() {
 const t = $('#chTx').value.trim(); if ((!t && !attChat) || !chatUid) return;
 const btn = $('#chGo'); btn.disabled = true;
 try {
  const b = writeBatch(db), att = attChat;
  b.set(doc(db, 'chats', chatUid), {email: emailOf(chatUid), lastText: (att ? (att.k === 'img' ? '📷 รูปภาพ' : '📎 ' + att.n) : t).slice(0, 120), lastAt: serverTimestamp(), lastFrom: 'admin', adminReadAt: serverTimestamp()}, {merge: true});
  b.set(doc(collection(db, 'chats', chatUid, 'messages')), {from: 'admin', text: t.slice(0, 2000), at: serverTimestamp(), ...(att ? {att} : {})});
  await b.commit(); $('#chTx').value = ''; attChat = null; say('#chMsg', '');
 } catch (e) { say('#chMsg', 'ส่งไม่สำเร็จ (' + ERRC(e) + ')', 'err'); }
 btn.disabled = false; $('#chTx').focus();
}
$('#chGo').onclick = chatSend;
$('#chTx').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); chatSend(); } };
$('#chHead').onclick = async e => {
 if (!e.target.closest('#chDel') || !chatUid) return;
 if (!confirm('ลบแชททั้งหมดกับ ' + emailOf(chatUid) + ' ? (ลูกค้าจะไม่เห็นข้อความเก่าอีก)')) return;
 const uid = chatUid;
 try {
  const refs = []; (await getDocs(collection(db, 'chats', uid, 'messages'))).forEach(d => refs.push(d.ref)); refs.push(doc(db, 'chats', uid));
  for (let i = 0; i < refs.length; i += 400) { const b = writeBatch(db); refs.slice(i, i + 400).forEach(r => b.delete(r)); await b.commit(); }
  chatClose();
 } catch (err) { say('#chMsg', 'ลบไม่สำเร็จ (' + ERRC(err) + ')', 'err'); }
};

// ================================================================ announcements (news)
let nKind = 0, nEdit = '';
const safeUrl = u => { try { const x = new URL(String(u || '')); return x.protocol === 'https:' ? x.href : ''; } catch (e) { return ''; } };
function newsCard(n) {
 const link = safeUrl(n.link);
 return `<div class="nws k${n.kind === 1 ? 1 : n.kind === 2 ? 2 : 0}"><div class="grow"><b>${n.pinned ? '📌 ' : ''}${esc(n.title || '(หัวข้อ)')}</b>${esc(n.body || '')}${link ? '<br><a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">เปิดลิงก์ ›</a>' : ''}</div><span>✕</span></div>`;
}
function nPrev() { $('#nPrev').innerHTML = newsCard({title: $('#nT').value, body: $('#nB').value, kind: nKind, link: $('#nL').value, pinned: $('#nP').checked}); }
['#nT', '#nB', '#nL'].forEach(s => $(s).oninput = nPrev); $('#nP').onchange = nPrev;
$('#nK').onclick = e => { const b = e.target.closest('button'); if (!b) return; nKind = +b.dataset.k; $('#nK').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); nPrev(); };
function nForm(n) {
 nEdit = n ? n.id : ''; nKind = n ? (+n.kind || 0) : 0;
 $('#nT').value = n ? n.title || '' : ''; $('#nB').value = n ? n.body || '' : ''; $('#nL').value = n ? n.link || '' : ''; $('#nP').checked = !!(n && n.pinned);
 $('#nK').querySelectorAll('button').forEach(x => x.classList.toggle('on', +x.dataset.k === nKind));
 $('#nHead').textContent = n ? 'แก้ไขประกาศ' : 'เขียนประกาศใหม่'; $('#nGo').textContent = n ? '💾 บันทึกการแก้ไข' : '📢 ประกาศเลย';
 $('#nCancel').classList.toggle('hide', !n); nPrev();
}
$('#nCancel').onclick = () => { nForm(null); say('#nMsg', ''); };
$('#nGo').onclick = async () => {
 const title = $('#nT').value.trim(), body = $('#nB').value.trim(), raw = $('#nL').value.trim(), link = raw ? safeUrl(raw) : '';
 if (!title) { say('#nMsg', 'ใส่หัวข้อ', 'err'); return; }
 if (raw && !link) { say('#nMsg', 'ลิงก์ต้องขึ้นต้นด้วย https://', 'err'); return; }
 const d = {title: title.slice(0, 80), body: body.slice(0, 1000), kind: nKind, link, pinned: $('#nP').checked, updatedAt: serverTimestamp()};
 try {
  if (nEdit) { await updateDoc(doc(db, 'news', nEdit), d); say('#nMsg', 'บันทึกแล้ว ✓ ลูกค้าเห็นฉบับใหม่ตอนเปิดแอป', 'ok'); }
  else { await addDoc(collection(db, 'news'), {...d, active: true, createdAt: serverTimestamp()}); say('#nMsg', 'ประกาศแล้ว ✓ ลูกค้าเห็นตอนเปิดแอป (ต้องมีเน็ต)', 'ok'); }
  nForm(null);
 } catch (e) { say('#nMsg', 'ไม่สำเร็จ (' + ERRC(e) + ')', 'err'); }
};
function newsList() {
 const l = news.slice().sort((a, b) => (!!b.pinned - !!a.pinned) || (ms(b.updatedAt || b.createdAt) - ms(a.updatedAt || a.createdAt)));
 const K = ['📰', '🎁', '⚠'];
 $('#nList').innerHTML = l.length ? l.map(n => `<div class="it${n.active ? '' : ' off'}"><div class="w"><b>${K[+n.kind || 0] || ''} ${n.pinned ? '📌 ' : ''}${esc(n.title)}${n.active ? '' : ' <span class="warn">(ซ่อนอยู่)</span>'}</b><div>${esc(n.body || '')}</div>
  <span class="dim">${ago(n.updatedAt || n.createdAt)}${safeUrl(n.link) ? ' · มีลิงก์' : ''}</span></div>
  <button class="b s" data-ne="${esc(n.id)}">แก้ไข</button><button class="b s" data-na="${esc(n.id)}">${n.active ? 'ซ่อน' : 'แสดง'}</button>
  <button class="b s" data-np="${esc(n.id)}">${n.pinned ? 'เลิกปักหมุด' : 'ปักหมุด'}</button><button class="b s o" data-nd="${esc(n.id)}">ลบ</button></div>`).join('') : '<div class="empty">ยังไม่มีประกาศ</div>';
}
$('#nList').onclick = async e => {
 const b = e.target.closest('button'); if (!b) return;
 const id = b.dataset.ne || b.dataset.na || b.dataset.np || b.dataset.nd, n = news.find(x => x.id === id); if (!n) return;
 try {
  if (b.dataset.ne) { nForm(n); $('#nT').focus(); scrollTo({top: 0, behavior: 'smooth'}); }
  if (b.dataset.na) await updateDoc(doc(db, 'news', id), {active: !n.active, updatedAt: serverTimestamp()});
  if (b.dataset.np) await updateDoc(doc(db, 'news', id), {pinned: !n.pinned});
  if (b.dataset.nd && confirm('ลบประกาศ "' + n.title + '" ?')) { await deleteDoc(doc(db, 'news', id)); if (nEdit === id) nForm(null); }
 } catch (err) { alert('ไม่สำเร็จ ' + ERRC(err)); }
};
nForm(null);

// ================================================================ contact channels (settings/contact)
const CT_T = {line: ['💚', 'LINE', 'LINE ID เช่น @feelracing หรือลิงก์ https://line.me/...'], facebook: ['📘', 'Facebook', 'ชื่อเพจ หรือลิงก์ https://facebook.com/...'],
 messenger: ['💬', 'Messenger', 'ชื่อเพจ (m.me/ชื่อ) หรือลิงก์'], phone: ['📞', 'โทร', '08x-xxx-xxxx'], instagram: ['📷', 'Instagram', '@ชื่อ หรือลิงก์'],
 tiktok: ['🎵', 'TikTok', '@ชื่อ หรือลิงก์'], youtube: ['▶️', 'YouTube', 'ลิงก์ https://youtube.com/...'], website: ['🌐', 'เว็บไซต์', 'https://...'],
 email: ['✉️', 'อีเมล', 'shop@email.com'], map: ['📍', 'แผนที่ร้าน', 'ลิงก์ Google Maps https://maps.app.goo.gl/...'], text: ['ℹ️', 'ข้อมูล', 'เช่น เปิด 10:00–19:00 ทุกวัน (ไม่ใช่ลิงก์)']};
const emOk = s => /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(s);
// same rule as the app (web/app.html ctHref): only https / tel / mailto links, built from the type
function ctHref(c) {
 const v = String(c.value || '').trim(), id = /^@?[\w.\-]{1,60}$/.test(v); if (!v) return '';
 switch (c.type) {
  case 'phone': { const d = v.replace(/[^\d+]/g, ''); return d.length >= 3 ? 'tel:' + d : ''; }
  case 'email': return emOk(v) ? 'mailto:' + v : '';
  case 'line': return safeUrl(v) || (id ? (v[0] === '@' ? 'https://line.me/R/ti/p/' + encodeURIComponent(v) : 'https://line.me/ti/p/~' + encodeURIComponent(v)) : '');
  case 'facebook': return safeUrl(v) || (id ? 'https://www.facebook.com/' + encodeURIComponent(v.replace(/^@/, '')) : '');
  case 'messenger': return safeUrl(v) || (id ? 'https://m.me/' + encodeURIComponent(v.replace(/^@/, '')) : '');
  case 'instagram': return safeUrl(v) || (id ? 'https://www.instagram.com/' + encodeURIComponent(v.replace(/^@/, '')) : '');
  case 'tiktok': return safeUrl(v) || (id ? 'https://www.tiktok.com/@' + encodeURIComponent(v.replace(/^@/, '')) : '');
  case 'text': return '';
  default: return safeUrl(v);
 }
}
let ctItems = [], ctDirty = false;
function ctRows() {
 $('#ctRows').innerHTML = ctItems.length ? ctItems.map((c, i) => `<div class="ctr" data-i="${i}">
  <select data-k="type">${Object.keys(CT_T).map(k => `<option value="${k}"${c.type === k ? ' selected' : ''}>${CT_T[k][0]} ${CT_T[k][1]}</option>`).join('')}</select>
  <input data-k="label" maxlength="40" value="${esc(c.label || '')}" placeholder="ชื่อที่แสดง (ไม่บังคับ)">
  <input data-k="value" maxlength="300" value="${esc(c.value || '')}" placeholder="${esc((CT_T[c.type] || CT_T.text)[2])}">
  <div class="bt"><button class="b s" data-m="-1" title="เลื่อนขึ้น">↑</button><button class="b s" data-m="1" title="เลื่อนลง">↓</button><button class="b s o" data-x title="ลบ">✕</button></div></div>`).join('')
  : '<div class="dim" style="margin-bottom:6px">ยังไม่มีช่องทางติดต่อ — กด ＋ เพิ่มช่องทาง</div>';
 ctPrev();
}
function ctPrev() {
 $('#ctPrev').innerHTML = ctItems.filter(c => String(c.value || '').trim()).map(c => {
  const t = CT_T[c.type] || CT_T.text, h = ctHref(c), bad = !h && c.type !== 'text', inner = `<em>${t[0]}</em><span><b>${esc(c.label || t[1])}</b>${bad ? '<span class="err">⚠ ลิงก์ไม่ถูกต้อง</span>' : esc(c.value)}</span>`;
  return h ? `<a href="${esc(h)}"${/^https:/.test(h) ? ' target="_blank" rel="noopener noreferrer"' : ''}>${inner}</a>` : `<div>${inner}</div>`;
 }).join('') || '<div class="dim" style="border:0;background:none">ยังไม่มี</div>';
}
$('#ctRows').addEventListener('input', e => { const r = e.target.closest('.ctr'), k = e.target.dataset.k; if (!r || !k) return; ctItems[+r.dataset.i][k] = e.target.value; ctDirty = true; if (k === 'type') ctRows(); else ctPrev(); });
$('#ctRows').addEventListener('click', e => {
 const r = e.target.closest('.ctr'), b = e.target.closest('button'); if (!r || !b) return; const i = +r.dataset.i;
 if (b.dataset.x !== undefined) ctItems.splice(i, 1);
 else if (b.dataset.m) { const j = i + +b.dataset.m; if (j < 0 || j >= ctItems.length) return; [ctItems[i], ctItems[j]] = [ctItems[j], ctItems[i]]; }
 ctDirty = true; ctRows();
});
$('#ctAdd').onclick = () => { if (ctItems.length >= 20) return; ctItems.push({type: ctItems.length ? 'phone' : 'line', label: '', value: ''}); ctDirty = true; ctRows(); $$('#ctRows .ctr:last-child input')[1].focus(); };
$('#ctSave').onclick = async () => {
 const items = ctItems.map(c => ({type: CT_T[c.type] ? c.type : 'text', label: String(c.label || '').trim().slice(0, 40), value: String(c.value || '').trim().slice(0, 300)})).filter(c => c.value);
 const bad = items.find(c => c.type !== 'text' && !ctHref(c));
 if (bad) { say('#ctMsg', '“' + (bad.label || CT_T[bad.type][1]) + '” ลิงก์ไม่ถูกต้อง — ' + CT_T[bad.type][2], 'err'); return; }
 try { await setDoc(doc(db, 'settings', 'contact'), {items, updatedAt: serverTimestamp()}); ctDirty = false; ctItems = items.map(x => ({...x})); ctRows(); say('#ctMsg', 'บันทึกแล้ว ✓ ลูกค้าเห็นตอนเปิดแอปครั้งถัดไป', 'ok'); }
 catch (e) { say('#ctMsg', 'บันทึกไม่ได้ (' + ERRC(e) + ')', 'err'); }
};

// ================================================================ feature names (settings/features)
function namesShow() {
 if ($('#fNames').contains(document.activeElement)) return;
 $('#fNames').innerHTML = featNames.map((n, i) => `<div style="display:flex;gap:8px;align-items:center;margin-bottom:6px"><b style="width:22px">${i + 1}</b><input data-n="${i}" maxlength="40" value="${esc(n)}" placeholder="ยังไม่ใช้"></div>`).join('');
}
$('#fSave').onclick = async () => {
 const names = [...$('#fNames').querySelectorAll('input')].map(i => i.value.trim().slice(0, 40));
 try { await setDoc(doc(db, 'settings', 'features'), {names}); say('#fMsg', 'บันทึกแล้ว ✓', 'ok'); } catch (e) { say('#fMsg', 'บันทึกไม่ได้ (' + ERRC(e) + ')', 'err'); }
};

// ================================================================ feature unlock = a new license for that gauge, signed here with the key file (never uploaded)
let featFor = null;
function openFeat(uid, chip) {
 const g = gauges.find(x => x.uid === uid && x.chip === chip); if (!g) return;
 const L = lics[chip], cur = flagsOf(L ? L.lic : g.lic);
 featFor = {uid, chip, g};
 $('#mT').textContent = 'ฟีเจอร์ของเกจ #' + g.ok;
 $('#mSub').textContent = emailOf(uid) + ' · ' + chipFmt(chip);
 $('#mFl').innerHTML = featNames.map((n, i) => `<label><input type="checkbox" data-b="${i}" ${cur & (1 << i) ? 'checked' : ''}><span>${i + 1}. ${esc(n || '(ยังไม่ตั้งชื่อ — ตั้งที่แท็บ ฟีเจอร์พิเศษ)')}</span></label>`).join('');
 $('#mKey').classList.toggle('hide', keyReady());
 say('#mMsg', ''); $('#modal').classList.remove('hide');
}
$('#mX').onclick = () => $('#modal').classList.add('hide');
$('#modal').onclick = e => { if (e.target.id === 'modal') $('#modal').classList.add('hide'); };
// master key: one hidden file input, opened by every [data-mk] button; loaded = the button locks it again
$('#mkIn').onchange = async e => {
 const f = e.target.files[0]; e.target.value = ''; if (!f) return;
 try { await loadKey(f); } catch (err) { alert(err.message || 'โหลดกุญแจไม่ได้'); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-mk]'); if (b && !b.disabled) { if (keyReady()) lockKey(); else $('#mkIn').click(); } });
onKey(on => {
 $('#keyB').textContent = on ? '🔓 กุญแจพร้อม' : '🔒 กุญแจหลัก'; $('#keyB').classList.toggle('on', on); $('#mKey').classList.toggle('hide', on);
 $('#secK').innerHTML = on ? '<span class="ok">✓ กุญแจอยู่ในหน่วยความจำ — ล็อกเองเมื่อไม่ได้ใช้ 30 นาที</span>' : '<span class="dim">ยังไม่ได้ใส่กุญแจ</span>';
});$('#mGo').onclick = async () => {
 if (!featFor) return; if (!keyReady()) { say('#mMsg', 'ใส่กุญแจหลักก่อน', 'err'); return; }
 const {uid, chip, g} = featFor, serial = g.ok;
 if (!serial) { say('#mMsg', 'เกจนี้ไม่ใช่ของแท้ — เปิดฟีเจอร์ไม่ได้', 'err'); return; }
 let flags = 0, hex; $('#mFl').querySelectorAll('input').forEach(i => { if (i.checked) flags |= 1 << (+i.dataset.b); });
 try { hex = toHex(await makeLic(chip, serial, flags)); } catch (e) { say('#mMsg', e.message, 'err'); return; }
 try { await setDoc(doc(db, 'users', uid, 'licenses', chip), {lic: hex, flags, serial, at: serverTimestamp()}); fac.noteLic(chip, hex, flags);
  say('#mMsg', 'ส่งแล้ว ✓ ลูกค้าต่อ Wi-Fi เกจแล้วเปิดแอป ฟีเจอร์จะติดตั้งเอง', 'ok');
 } catch (e) { say('#mMsg', 'บันทึกไม่ได้ (' + ERRC(e) + ')', 'err'); }
};

// The admin test catalog is never read by fr-tune. Only a confirmed release
// creates an audience in Firestore. Stable filenames still resolve in fr-tune.
let rels = [], files = [], kind = 'all';
const testBase = 'https://brightonmaxview-cyber.github.io/fr-admin/';
async function readUpdates(url, test) {
 try {
  const res = await fetch(url + '?x=' + Date.now(), {cache:'no-store'});
  if (!res.ok) return null;
  const list = await res.json();
  if (!Array.isArray(list)) return null;
  return list.map(f => {
   if (!f || !/^[\w.\-]+\.frup$/.test(f.file || '') || !f.ver) throw Error('file');
   if (test && (f.file !== 'fw-' + f.ver + '.frup' || f.chip || !Number.isSafeInteger(f.size) ||
       f.size < 1248 || !/^[a-f0-9]{64}$/.test(f.sha256))) throw Error('test metadata');
   return {...f, test};
  });
 } catch { return null; }
}
async function fileList() {
 const [tests, stable] = await Promise.all([
  readUpdates(testBase + 'fw-test.json', true),
  readUpdates('https://brightonmaxview-cyber.github.io/fr-tune/fw-list.json', false)
 ]);
 const published = new Set((stable || []).map(f => f.file));
 files = [...(tests || []).filter(f => !published.has(f.file)), ...(stable || [])];
 $('#uListMsg').textContent = [!tests && 'โหลดรายการรุ่นทดสอบไม่ได้', !stable && 'โหลดรายการรุ่นปกติไม่ได้'].filter(Boolean).join(' · ');
 $('#uFile').innerHTML = files.length ? files.map((f, i) => `<option value="${i}">FW ${esc(f.ver)} · ${f.test ? 'รุ่นทดสอบ' : f.chip ? 'เฉพาะเกจ ' + esc(chipFmt(f.chip)) : 'ทุกเกจ'} · ${esc(f.date)} · ${esc(f.file)}</option>`).join('')
                                      : '<option value="">ยังไม่มีไฟล์</option>';
 $('#uGo').disabled = !files.length;
 uFileChg();
}
function uFileChg() {
 const f = files[+$('#uFile').value], test = !!f?.test;
 $('#uTest').classList.toggle('hide', !test);
 $('#uTestNote').textContent = test ? (f.name || 'รุ่นทดสอบ FW ' + f.ver) : '';
 // The installed client checks the chip field against the signed header.
 // A universal test file can target accounts, but cannot be retagged for one chip.
 $('#uKind [data-k="chip"]').classList.toggle('hide', test);
 $('#uNews').checked = false;
 $('#uUsers').replaceChildren();
 say('#uMsg', '');
 setKind(test ? 'some' : f?.chip ? 'chip' : 'all');
}
$('#uFile').onchange = uFileChg;
function setKind(k) {
 if (k === 'chip' && files[+$('#uFile').value]?.test) return;
 $('#uNews').disabled = k !== 'all';
 if (k !== 'all') $('#uNews').checked = false;
 kind = k; $('#uKind').querySelectorAll('.kind').forEach(e => e.classList.toggle('on', e.dataset.k === k));
 $('#uSome').classList.toggle('hide', k !== 'some'); $('#uChip').classList.toggle('hide', k !== 'chip'); pickUsers(); pickGauges();
}
$('#uKind').onclick = e => { const k = e.target.closest('.kind'); if (k) setKind(k.dataset.k); };
function pickUsers() {
 const keep = new Set([...$('#uUsers').querySelectorAll('input:checked')].map(i => i.value));
 $('#uUsers').innerHTML = users.length ? users.map(u => `<label><input type="checkbox" value="${esc(u.uid)}" ${keep.has(u.uid) ? 'checked' : ''}> ${esc(nameOf(u.uid))}</label>`).join('') : '<div class="dim">ยังไม่มีลูกค้า</div>';
}
function pickGauges() {
 const f = files[+$('#uFile').value], keep = $('#uGauge').value, gs = gauges.filter(g => !f || !f.chip || g.chip === f.chip);
 $('#uGauge').innerHTML = gs.length ? gs.map(g => `<option value="${esc(g.uid)}|${esc(g.chip)}">#${g.ok || '-'} · ${esc(chipFmt(g.chip))} · ${esc(nameOf(g.uid))}</option>`).join('')
  : '<option value="">' + (f && f.chip ? 'ยังไม่มีลูกค้าที่ผูกเกจ ' + esc(chipFmt(f.chip)) : 'ยังไม่มีเกจ') + '</option>';
 if (keep && gs.some(g => g.uid + '|' + g.chip === keep)) $('#uGauge').value = keep;
}
async function verifyTestFile(f, url) {
 const res = await fetch(url, {cache:'no-store'});
 if (!res.ok) throw Error('test package');
 const bytes = new Uint8Array(await res.arrayBuffer());
 if (bytes.length !== f.size || String.fromCharCode(...bytes.slice(0,4)) !== 'FRUP' || bytes[4] !== 1 ||
     new TextDecoder().decode(bytes.slice(32,48)).split('\0')[0] !== f.ver || bytes.slice(84,90).some(Boolean) ||
     toHex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).toLowerCase() !== f.sha256) throw Error('test file mismatch');
}
$('#uGo').onclick = async () => {
 if ($('#uGo').disabled || auth.currentUser?.uid !== ADMIN_UID) return;
 const f = files[+$('#uFile').value]; if (!f) { say('#uMsg', 'เลือกไฟล์ก่อน', 'err'); return; }
 let audience = ['all'], chip = '', who = 'ทุกคน';
 if (kind === 'some') { audience = [...$('#uUsers').querySelectorAll('input:checked')].map(i => i.value); if (!audience.length) { say('#uMsg', 'ติ๊กเลือกลูกค้าอย่างน้อย 1 คน', 'err'); return; } who = audience.length + ' คน'; }
 if (kind === 'chip') { const v = $('#uGauge').value; if (!v) { say('#uMsg', 'เลือกเกจ', 'err'); return; } const p = v.split('|'); audience = [p[0]]; chip = p[1]; who = 'เกจ ' + chipFmt(chip); }
 if (f.chip && kind !== 'chip') { say('#uMsg', 'ไฟล์นี้ทำไว้สำหรับเกจเครื่องเดียว — เลือก "เกจเครื่องเดียว"', 'err'); return; }
 if (f.chip && f.chip !== chip) { say('#uMsg', 'ไฟล์นี้ทำไว้สำหรับเกจอีกเครื่อง', 'err'); return; }
 const target = kind, announce = target === 'all' && $('#uNews').checked;
 if (f.test && target === 'chip') return;
 if (!confirm('ปล่อย FW ' + f.ver + (f.test ? ' รุ่นทดสอบ' : '') + ' ให้ ' + who + ' ?')) return;
 const notes = ($('#uNotes').value.trim() || (f.test ? f.name || '' : '')).slice(0, 500);
 const file = f.test ? testBase + f.file : f.file;
 $('#uGo').disabled = $('#uFile').disabled = true;
 try {
  if (f.test) {
   say('#uMsg', 'กำลังตรวจไฟล์รุ่นทดสอบ…');
   try { await verifyTestFile(f, file); }
   catch { say('#uMsg', 'ตรวจไฟล์รุ่นทดสอบไม่ผ่าน ยังไม่ได้ปล่อยอัปเดต', 'err'); return; }
  }
  let sha256 = f.sha256;
  if (!sha256 && !f.test) {
   // Older published packages predate digests in fw-list.json.
   const res = await fetch('https://brightonmaxview-cyber.github.io/fr-tune/' + f.file, {cache:'no-store'});
   if (!res.ok) throw Error('package');
   const bytes = new Uint8Array(await res.arrayBuffer());
   if (bytes.length !== f.size || String.fromCharCode(...bytes.slice(0,4)) !== 'FRUP' ||
       bytes[4] !== 1 || new TextDecoder().decode(bytes.slice(32,48)).split('\0')[0] !== f.ver) throw Error('package');
   sha256 = toHex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).toLowerCase();
  }
  if (!/^[0-9a-f]{64}$/i.test(sha256 || '')) throw Error('digest');
  await addDoc(collection(db, 'releases'), {ver: f.ver, file, size: f.size || 0, sha256, notes, kind: target, audience, chip, createdAt: serverTimestamp(), active: true});
  if (announce)
   await addDoc(collection(db, 'news'), {title: 'อัปเดตเกจ FW ' + f.ver + ' มาแล้ว', body: (notes ? notes + '\n' : '') + 'อัปเดตได้ที่ แอป › ตั้งค่า › อัปเดตเกจ (ผ่าน Wi-Fi ของเกจ หรือสาย USB)', kind: 0, link: '', pinned: false, active: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp()});
  say('#uMsg', 'ปล่อยแล้ว ✓ ลูกค้าเห็นในแอป › ตั้งค่า › อัปเดตเกจ', 'ok'); $('#uNotes').value = ''; $('#uNews').checked = false;
 } catch (e) { say('#uMsg', 'ไม่สำเร็จ (' + ERRC(e) + ')', 'err'); }
 finally { $('#uGo').disabled = $('#uFile').disabled = false; }
};
function relDraw() {
 const list = rels.slice().sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
 $('#rels').innerHTML = list.length ? list.map(r => {
  const aud = Array.isArray(r.audience) ? r.audience : [];
  const who = r.kind === 'chip' ? '🔧 เกจ ' + esc(chipFmt(r.chip)) + ' · ' + esc(nameOf(aud[0])) : r.kind === 'some' ? '🧪 ' + aud.map(x => esc(nameOf(x))).join(', ') : '🌐 ทุกคน';
  return `<div class="rel${r.active === false ? ' off' : ''}"><span class="v">FW ${esc(r.ver)}</span><div class="w"><div>${who}${r.active === false ? ' · <b class="warn">หยุดปล่อยแล้ว</b>' : ''}</div><div class="dim">${esc(r.notes || '')}${r.notes ? ' · ' : ''}${ago(r.createdAt)} · ${esc(r.file)}</div></div>
   <button class="b s" data-act="${esc(r.id)}">${r.active === false ? 'ปล่อยอีกครั้ง' : 'หยุดปล่อย'}</button><button class="b s o" data-rdel="${esc(r.id)}">ลบ</button></div>`;
 }).join('') : '<div class="empty">ยังไม่มี</div>';
}
$('#rels').onclick = async e => {
 const a = e.target.closest('[data-act]'), d = e.target.closest('[data-rdel]');
 try {
  if (a) { const r = rels.find(x => x.id === a.dataset.act); await updateDoc(doc(db, 'releases', r.id), {active: r.active === false}); }
  if (d && confirm('ลบรายการนี้?')) await deleteDoc(doc(db, 'releases', d.dataset.rdel));
 } catch (err) { alert('ไม่สำเร็จ ' + ERRC(err)); }
};

// ================================================================ production + key register (factory.js)
fac.init({db, gauges: () => gauges, nameOf, chipFmt, featNames: () => featNames, featText, openFeat, ms, ago});

// ================================================================ attachments in chats (one picture or one small file)
let attChat = null, attGrp = null;
const attMap = new Map();
const attSz = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
async function attFrom(f) {
 if (f.type.startsWith('image/')) {
  const b = await FF.shrinkImage(f); if (!b) throw new Error('รูปใหญ่เกินไป — ลองรูปที่เล็กลง');
  return {k: 'img', n: (f.name.replace(/\.[^.]+$/, '') || 'photo').slice(0, 100) + '.jpg', t: 'image/jpeg', s: b.size, d: FF.b64(new Uint8Array(await b.arrayBuffer()))};
 }
 if (!f.size) throw new Error('ไฟล์ว่าง');
 if (f.size > FF.ATT.file) throw new Error('ไฟล์ใหญ่เกิน 380 KB — ใช้คลังไฟล์แทน');
 return {k: 'file', n: f.name.slice(0, 120), t: (f.type || 'application/octet-stream').slice(0, 60), s: f.size, d: FF.b64(new Uint8Array(await f.arrayBuffer()))};
}
function attHtml(m, pre) {
 if(pre==='c'&&m.att?.k==='file'&&/^application\/frpart-/.test(m.att.t))return '<small>📎 '+esc(m.att.n)+' · เปิดในคลังไฟล์ › ไฟล์จากลูกค้า</small>';
 if (!m.att) return '';
 const key = pre + m.id; attMap.set(key, m.att);
 return m.att.k === 'img'
   ? `<img class="attimg" src="data:${esc(m.att.t)};base64,${m.att.d}" alt="${esc(m.att.n)}" data-att="${esc(key)}">`
   : `<button class="attf" data-att="${esc(key)}">📎 ${esc(m.att.n)} · ${attSz(m.att.s)}</button>`;
}
function attSave(a) {
 const u = FF.unb64(a.d), el = document.createElement('a');
 el.href = URL.createObjectURL(new Blob([u], {type: a.t})); el.download = a.n;
 document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(el.href), 4000);
}
document.addEventListener('click', e => { const b = e.target.closest('[data-att]'); if (!b) return; const a = attMap.get(b.dataset.att); if (a) attSave(a); });
$('#chFile').onchange = async e => {
 const f = e.target.files[0]; e.target.value = ''; if (!f || !chatUid) return;
 try { attChat = await attFrom(f); say('#chMsg', 'แนบ "' + attChat.n + '" (' + attSz(attChat.s) + ') · กดส่งได้เลย', 'ok'); }
 catch (x) { attChat = null; say('#chMsg', x.message, 'err'); }
};
$('#gFile').onchange = async e => {
 const f = e.target.files[0]; e.target.value = ''; if (!f) return;
 try { attGrp = await attFrom(f); say('#gMsg', 'แนบ "' + attGrp.n + '" (' + attSz(attGrp.s) + ') · กดส่งได้เลย', 'ok'); }
 catch (x) { attGrp = null; say('#gMsg', x.message, 'err'); }
};

// ================================================================ library: BIN + XDF of every model
// library/{model} {model, year, ecu, note, ids (ECU IDs of its files), at (last file change)}
//   -> versions/{ver} (label, note, audience, bin, xdf) -> parts/{k}{nnnn} (gzipped data, base64), dl/{uid} (who took it)
// settings/libIndex.at changes with every change here: the app reads the list again only then.
let libs = [], selLib = '', libVers = [], lq = [], lqBusy = false, lqN = 0;
const libKb = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const libTouch = () => setDoc(doc(db, 'settings', 'libIndex'), {at: serverTimestamp()});
const libTile = (m, id) => { const s = String(m || id), n = (s.match(/\d{2,4}(?!\d)/g) || []).find(x => !/^20\d\d$/.test(x)); return esc(n || s.replace(/^honda\s+/i, '').slice(0, 3).toUpperCase()); };

// ---- three types of file per model, each a BIN + XDF pair. version.kind; model.kinds = the types it has (older versions: none = std)
const KINDS = [['std', 'ไฟล์เดิม', 'ไฟล์ธรรมดาจากโรงงาน'], ['m3', 'ไฟล์ระบบ 3 โหมด', 'ใส่ระบบ 3 โหมดแล้ว'], ['sa', 'ไฟล์จูน Standalone', 'อัดก่อน 1 ครั้งแล้วจูนสดได้']];
const kindOf = k => KINDS.some(x => x[0] === k) ? k : 'std', kindName = k => KINDS.find(x => x[0] === kindOf(k))[1];
// the three types of one model must not overwrite each other on the phone: CLICK160, CLCK160M, CLCK160S (8 characters at most)
function kindFile(mid, kind) {
 if (kindOf(kind) === 'std') return mid; let s = mid;
 if (s.length > 7) { const i = s.slice(1).search(/[AEIOU](?![\s\S]*[AEIOU])/); s = i >= 0 ? s.slice(0, i + 1) + s.slice(i + 2) : s.slice(0, 7); }
 return s.slice(0, 7) + (kind === 'm3' ? 'M' : 'S');
}
const kindGuess = p => /stand\s*-?_?alone|live[\s_-]*tune|สแตนอโลน/i.test(p) ? 'sa' : /3\s*[-_]?\s*(mode|โหมด|map)|(mode|โหมด)\s*3|สามโหมด/i.test(p) ? 'm3' : /(^|[^a-z])(ori|original|stock|std|standard)([^a-z]|$)|ไฟล์เดิม|เดิม/i.test(p) ? 'std' : '';
const libKindsOf = vers => [...new Set(vers.map(v => kindOf(v.kind)))];

// ---- model templates: name found in the file / folder name -> model, short file name, years (all can be edited)
const LIB_TPL = [
 ['CLICK160', 'Honda Click 160', '2022-ปัจจุบัน'], ['VARIO160', 'Honda Vario 160', '2022-ปัจจุบัน'], ['CLICK150', 'Honda Click 150i', '2018-2021'], ['CLICK125', 'Honda Click 125i', ''],
 ['PCX160', 'Honda PCX 160', '2021-ปัจจุบัน'], ['PCX150', 'Honda PCX 150', ''], ['ADV160', 'Honda ADV 160', '2022-ปัจจุบัน'], ['ADV150', 'Honda ADV 150', '2019-2022'], ['ADV350', 'Honda ADV 350', ''],
 ['FORZA350', 'Honda Forza 350', '2020-ปัจจุบัน'], ['FORZA300', 'Honda Forza 300', ''], ['SCOOPY', 'Honda Scoopy i', ''], ['GIORNO', 'Honda Giorno+', '2023-ปัจจุบัน'], ['LEAD125', 'Honda Lead 125', ''],
 ['ZOOMER', 'Honda Zoomer-X', ''], ['MOOVE', 'Honda Moove', ''], ['WAVE125', 'Honda Wave 125i', ''], ['WAVE110', 'Honda Wave 110i', ''], ['SUPERCUB', 'Honda Super Cub', ''],
 ['MSX125', 'Honda MSX 125', ''], ['GROM', 'Honda Grom 125', ''], ['MONKEY', 'Honda Monkey 125', ''], ['CT125', 'Honda CT125', ''], ['C125', 'Honda C125', ''], ['DAX125', 'Honda Dax 125', ''],
 ['CBR150R', 'Honda CBR150R', ''], ['CB150R', 'Honda CB150R', ''], ['CBR250RR', 'Honda CBR250RR', ''], ['CBR300R', 'Honda CBR300R', ''], ['CB300R', 'Honda CB300R', ''], ['REBEL300', 'Honda Rebel 300', ''],
 ['CRF250', 'Honda CRF250L', ''], ['CRF300', 'Honda CRF300L', ''], ['CB500X', 'Honda CB500X', ''], ['CBR500R', 'Honda CBR500R', ''], ['CB500F', 'Honda CB500F', ''], ['REBEL500', 'Honda Rebel 500', ''],
 ['CB650R', 'Honda CB650R', ''], ['CBR650R', 'Honda CBR650R', '']];
const alnum = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// what a file tells by itself: the same ECU as a model in the library, else the names in its path
function libGuess(path, id) {
 const txt = alnum(path), ecus = [...String(path).toUpperCase().matchAll(/(?:(\d{5})-)?(K[0-9A-Z]{2,3})-([A-Z]\d{2})/g)].sort((a, b) => (b[1] ? 1 : 0) - (a[1] ? 1 : 0));
 const ecu = ecus.length ? ecus[0][0] : '';
 const same = libs.find(m => id && (m.ids || []).includes(id)) || (ecu && libs.find(m => alnum(m.ecu).includes(alnum(ecu.replace(/^\d{5}-/, '')))));
 if (same) return {mid: same.id, model: same.model || same.id, year: same.year || '', ecu: same.ecu || ecu, old: true};
 const inQ = id && lq.find(q => q.info && q.info.id === id);
 if (inQ) return {mid: inQ.mid, model: inQ.model, year: inQ.year, ecu: inQ.ecu};
 const t = [...LIB_TPL].sort((a, b) => b[0].length - a[0].length).find(x => txt.includes(x[0]));
 const y = (String(path).match(/(?:^|[^\d])(20[12]\d)(?:\s*-\s*(20[12]\d))?(?!\d)/) || []);
 const base = String(path).split('/').pop().replace(/\.[^.]*$/, '');
 return {mid: libNewId(t ? t[0] : base), model: t ? t[1] : base.slice(0, 60), year: y[1] ? y[1] + (y[2] ? '-' + y[2] : '') : t ? t[2] : '', ecu};
}
function libNewId(s) {
 const b = alnum(s).slice(0, 8) || 'MAP', used = x => libs.some(m => m.id === x) || lq.some(q => q.mid === x);
 if (!used(b)) return b;
 for (let i = 2; i < 100; i++) { const n = b.slice(0, 8 - String(i).length) + i; if (!used(n)) return n; }
 return b;
}

// ---- files in (picked, dropped, a whole folder): checked, paired, named
async function lqAdd(files) {   // [{f: File, path}]
 const forKind = lqForKind; lqForKind = '';
 if (lqBusy) return;
 const bins = files.filter(x => /\.bin$/i.test(x.f.name)), xdfs = files.filter(x => /\.(xdf|xml)$/i.test(x.f.name));
 if (!bins.length && !xdfs.length) return say('#lqMsg', 'ไม่พบไฟล์ .bin หรือ .xdf', 'err');
 say('#lqMsg', 'กำลังตรวจไฟล์ ' + (bins.length + xdfs.length) + ' ไฟล์...');
 for (const x of xdfs) { x.key = alnum(x.f.name.replace(/\.[^.]*$/, '')); x.dir = x.path.split('/').slice(0, -1).join('/');
  x.u8 = x.f.size <= FF.LIB_MAX.xdf ? new Uint8Array(await x.f.arrayBuffer()) : null; x.info = x.u8 ? FF.checkXdf(x.u8) : {err: 'ใหญ่เกิน 8 MB'}; }
 // an XDF dropped later goes to the rows still without one
 if (!bins.length) { let k = 0; for (const x of xdfs) { const q = lq.find(i => !i.xdf && pairOk(i.bin, x)) || lq.find(i => !i.xdf); if (q) { q.xdf = x; k++; } }
  lqDraw(); return say('#lqMsg', k ? 'จับคู่ XDF ให้แล้ว ' + k + ' ไฟล์' : 'ต้องมีไฟล์ BIN ก่อน แล้วค่อยเพิ่ม XDF', k ? 'ok' : 'err'); }
 for (const b of bins) {
  if (lq.length >= 150) break;
  b.key = alnum(b.f.name.replace(/\.[^.]*$/, '')); b.dir = b.path.split('/').slice(0, -1).join('/');
  const u8 = b.f.size <= FF.LIB_MAX.bin ? new Uint8Array(await b.f.arrayBuffer()) : null; b.u8 = u8;
  const info = u8 ? FF.checkBin(u8) : {err: 'ใหญ่เกิน 4 MB'}, g = libGuess(b.path, info.id);
  const inDir = xdfs.filter(x => x.dir === b.dir);
  const xdf = xdfs.find(x => x.key === b.key) || xdfs.find(x => x.dir === b.dir && pairOk(b, x)) || (inDir.length === 1 && (b.dir || bins.length === 1) ? inDir[0] : null) || xdfs.find(x => pairOk(b, x)) || null;
  if (selLib && lqFor === selLib) { const m = libs.find(x => x.id === selLib); if (m) Object.assign(g, {mid: m.id, model: m.model || m.id, year: m.year || '', ecu: m.ecu || ''}); }
  lq.push({n: ++lqN, bin: b, xdf, info, ...g, kind: forKind || kindGuess(b.path), label: lqLabel(b.f.name), st: ''});
 }
 lqFor = ''; lqDraw(); say('#lqMsg', ''); lqDup();
}
let lqFor = '', lqForKind = '';
const pairOk = (b, x) => b.key.length > 3 && x.key.length > 3 && (b.key.includes(x.key) || x.key.includes(b.key));
const lqLabel = n => { const s = n.replace(/\.[^.]*$/, ''), m = s.match(/stage\s*\d|st\d|v\d+(\.\d+)?|ori(ginal)?|stock|tune[\w-]*/i); return m ? (/^(ori|stock)/i.test(m[0]) ? 'ต้นฉบับ' : m[0]) : 'V1'; };
// the same file already in the library? (only models that exist are asked)
async function lqDup() {
 for (const mid of new Set(lq.filter(q => !q.st && libs.some(m => m.id === q.mid)).map(q => q.mid))) {
  try { const s = await getDocs(collection(db, 'library', mid, 'versions')); const crcs = s.docs.map(d => ((d.data().bin || {}).crc || ''));
   lq.forEach(q => { if (q.mid === mid) q.dup = !!q.info.crc && crcs.includes(q.info.crc); }); } catch (e) {}
 }
 lqDraw();
}
function lqErr(q) {
 if (q.info.err) return 'BIN ' + q.info.err;
 if (q.xdf && q.xdf.info.err) return 'XDF ' + q.xdf.info.err;
 if (!FF.okName(q.mid)) return 'ชื่อไฟล์ในเกจต้องเป็น A-Z 0-9 ไม่เกิน 8 ตัว';
 if (!String(q.model).trim()) return 'ใส่ชื่อรุ่น';
 if (!q.kind) return 'เลือกประเภทไฟล์ก่อน';
 return '';
}
function lqDraw() {
 $('#lqBox').classList.toggle('hide', !lq.length);
 const chip = (c, t) => `<span class="lqc ${c}">${t}</span>`;
 $('#lqList').innerHTML = lq.map(q => {
  const e = lqErr(q), old = libs.some(m => m.id === q.mid), dis = lqBusy || q.st === 'ok' ? ' disabled' : '';
  return `<div class="lq ${q.st === 'ok' ? 'done' : e ? 'bad' : ''}" data-q="${q.n}"><div class="lqt">${libTile(q.model, q.mid)}</div><div class="lqm">
   <div class="lqh"><b>${esc(q.bin.f.name)}</b>${q.st === 'ok' ? '' : `<button class="b s o" data-qx title="เอาออกจากรายการ"${dis}>✕</button>`}</div>
   <div>${q.info.err ? chip('r', '✕ ' + esc(q.info.err)) : q.info.sh ? chip('g', '✓ Shindengen') : chip('y', '⚠ ไม่ใช่ Shindengen เกจอัดไม่ได้')}${q.info.id ? chip('', 'รหัสกล่อง ' + esc(q.info.id)) : q.info.err ? '' : chip('y', 'ไม่พบรหัสกล่อง จับคู่กับรถอัตโนมัติไม่ได้')}${q.info.cks === false ? chip('y', 'checksum ไม่ตรง เกจแก้ให้ตอนอัด') : ''}
   ${q.xdf ? q.xdf.info.err ? chip('r', '✕ XDF ' + esc(q.xdf.info.err)) : chip('g', '✓ XDF ' + q.xdf.info.n + ' รายการ · ' + esc(q.xdf.f.name)) : chip('y', 'ไม่มี XDF')}${q.st === 'ok' ? '' : old ? chip('c', 'เพิ่มเป็นเวอร์ชันใหม่ของรุ่นเดิม') : chip('c', 'รุ่นใหม่')}${q.dup ? chip('y', '⚠ ไฟล์นี้มีในคลังแล้ว') : ''}</div>
   <div class="lqk" role="group" aria-label="ประเภทไฟล์">${KINDS.map(k => `<button type="button" class="k-${k[0]}${q.kind === k[0] ? ' on' : ''}" data-qk="${k[0]}" aria-pressed="${q.kind === k[0]}"${dis}><b>${k[1]}</b><span>${k[2]}</span></button>`).join('')}</div>
   <div class="lqf"><label>ชื่อรุ่น<input data-k="model" list="libTpl" maxlength="60" value="${esc(q.model)}"${dis || (old ? ' disabled' : '')}></label><label>ปี<input data-k="year" maxlength="20" value="${esc(q.year)}"${dis || (old ? ' disabled' : '')}></label><label>รหัส ECU<input data-k="ecu" maxlength="40" value="${esc(q.ecu)}"${dis || (old ? ' disabled' : '')}></label><label>ชื่อไฟล์ในเกจ<input data-k="mid" maxlength="8" style="text-transform:uppercase" value="${esc(q.mid)}"${dis}></label><label>ชื่อเวอร์ชัน<input data-k="label" maxlength="60" value="${esc(q.label)}"${dis}></label></div>
   <div class="lqb"><i style="width:${q.pc || 0}%"></i></div><div class="lqe ${q.st === 'ok' ? 'ok' : 'err'}">${q.st === 'ok' ? 'เข้าคลังแล้ว ✓' : esc(q.msg || e)}</div></div></div>`;
 }).join('');
 const n = lq.filter(q => q.st !== 'ok' && !lqErr(q)).length;
 $('#lqGo').textContent = lqBusy ? 'กำลังอัปโหลด...' : n ? '⬆ อัปโหลดเข้าคลัง ' + n + ' รายการ' : 'ไม่มีรายการที่พร้อม'; $('#lqGo').disabled = lqBusy || !n;
}
$('#lqList').addEventListener('change', e => {
 const r = e.target.closest('[data-q]'), k = e.target.dataset.k; if (!r || !k) return; const q = lq.find(x => x.n === +r.dataset.q); if (!q) return;
 q[k] = k === 'mid' ? alnum(e.target.value).slice(0, 8) : e.target.value.trim();
 if (k === 'mid') { const m = libs.find(x => x.id === q.mid); if (m) Object.assign(q, {model: m.model || m.id, year: m.year || '', ecu: m.ecu || ''}); q.dup = false; lqDup(); }
 if (k === 'model') { const t = LIB_TPL.find(x => x[1] === q.model); if (t) { if (!q.year) q.year = t[2]; if (!libs.some(m => m.id === q.mid)) q.mid = libNewId(t[0]); } }
 lqDraw();
});
$('#lqList').addEventListener('click', e => { const k = e.target.closest('[data-qk]'); if (k && !lqBusy) { const q = lq.find(x => x.n === +k.closest('[data-q]').dataset.q); if (q) { q.kind = k.dataset.qk; lqDraw(); } return; }
 if (!e.target.closest('[data-qx]') || lqBusy) return; const n = +e.target.closest('[data-q]').dataset.q; lq = lq.filter(q => q.n !== n); lqDraw(); });
$('#libTpl').innerHTML = LIB_TPL.map(t => `<option value="${esc(t[1])}">`).join('');
const fromInput = e => { const a = [...e.target.files].map(f => ({f, path: f.webkitRelativePath || f.name})); e.target.value = ''; if (a.length) lqAdd(a); };
$('#lqFiles').onchange = fromInput; $('#lqDir').onchange = fromInput;
const dz = $('#lqDrop');
['dragenter', 'dragover'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.add('on'); }));
['dragleave', 'drop'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); if (t === 'drop' || !dz.contains(e.relatedTarget)) dz.classList.remove('on'); }));
dz.addEventListener('drop', async e => {
 const ent = [...(e.dataTransfer.items || [])].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean), out = [];
 const walk = async (n, p, deep) => {
  if (n.isFile) { if (/\.(bin|xdf|xml)$/i.test(n.name)) out.push({f: await new Promise((a, b) => n.file(a, b)), path: p + n.name}); return; }
  if (deep > 6) return; const rd = n.createReader();
  for (;;) { const l = await new Promise((a, b) => rd.readEntries(a, b)); if (!l.length) break; for (const x of l) await walk(x, p + n.name + '/', deep + 1); }
 };
 const plain = [...e.dataTransfer.files].map(f => ({f, path: f.name}));
 try { for (const n of ent) await walk(n, '', 0); } catch (x) {}
 lqAdd(out.length ? out : plain);
});
$('#lbAud').onchange = () => { const s = $('#lbAud').value === 'some'; $('#lbSome').classList.toggle('hide', !s); $('#lqNT').textContent = s ? 'ส่งแชทบอกลูกค้าที่เลือก' : 'ประกาศให้ลูกค้ารู้'; };
$('#lqClr').onclick = () => { if (!lqBusy) { lq = []; lqDraw(); say('#lqMsg', ''); } };

// one row -> the library. Nothing shows to customers until the version document is written (the last step)
async function lqSend(q, aud, uids, note) {
 const vid = 'v' + Date.now().toString(36) + q.n.toString(36), mid = q.mid, file = kindFile(mid, q.kind);
 const ver = {kind: q.kind, label: (q.label || 'เวอร์ชันใหม่').slice(0, 60), note, audience: aud, uids, at: serverTimestamp(), bin: null, xdf: null};
 const jobs = [['bin', q.bin.u8, file + '.BIN', {id: q.info.id || '', crc: q.info.crc}]];
 if (q.xdf) jobs.push(['xdf', q.xdf.u8, file + '.XDF', {crc: FF.crc32(q.xdf.u8)}]);
 try {
  const z = []; for (const [k, raw, name, x] of jobs) { const gz = await FF.gzip(raw); z.push([k, FF.cut(gz), {name, size: raw.length, gz: gz.length, ...x}]); }
  const total = z.reduce((n, [, p]) => n + p.length, 0); let done = 0;
  for (const [k, parts, meta] of z) {
   for (let i = 0; i < parts.length; i += 6) {
    const b = writeBatch(db);
    parts.slice(i, i + 6).forEach((p, j) => b.set(doc(db, 'library', mid, 'versions', vid, 'parts', k + String(i + j).padStart(4, '0')), {k, i: i + j, d: FF.b64(p)}));
    await b.commit(); done += Math.min(6, parts.length - i); lqBar(q, done / (total + 1) * 100);
   }
   ver[k] = {...meta, parts: parts.length};
  }
  const m = libs.find(x => x.id === mid), head = m ? {} : {model: q.model.slice(0, 60), year: q.year.slice(0, 20), ecu: q.ecu.slice(0, 40), note: ''};
  // a model from before the types: what it already has counts as ไฟล์เดิม
  const kindsNow = m && !Array.isArray(m.kinds) ? libKindsOf((await getDocs(collection(db, 'library', mid, 'versions'))).docs.map(d => d.data())) : [];
  const b = writeBatch(db);
  b.set(doc(db, 'library', mid), {...head, ...(q.info.id ? {ids: arrayUnion(q.info.id)} : {}), kinds: arrayUnion(...kindsNow, q.kind), at: serverTimestamp()}, {merge: true});
  b.set(doc(db, 'library', mid, 'versions', vid), ver);
  b.set(doc(db, 'settings', 'libIndex'), {at: serverTimestamp()});
  await b.commit(); lqBar(q, 100);
 } catch (e) { try { await libDelVer(mid, vid); } catch (x) {} throw e; }
}
function lqBar(q, p) { q.pc = p; const i = $(`[data-q="${q.n}"] .lqb i`); if (i) i.style.width = p + '%'; }
$('#lqGo').onclick = async () => {
 const go = lq.filter(q => q.st !== 'ok' && !lqErr(q)); if (!go.length || lqBusy) return;
 if (!FF.haveGzip()) return say('#lqMsg', 'เบราว์เซอร์นี้บีบอัดไฟล์ไม่ได้ — ใช้ Chrome, Edge หรือ Safari รุ่นใหม่', 'err');
 const aud = $('#lbAud').value, uids = aud === 'some' ? [...$('#lbUsers').querySelectorAll('input:checked')].map(i => i.value) : [], note = $('#lbNote').value.trim().slice(0, 500);
 if (aud === 'some' && !uids.length) return say('#lqMsg', 'ติ๊กเลือกลูกค้าอย่างน้อย 1 คน', 'err');
 const dup = go.filter(q => q.dup); if (dup.length && !confirm(dup.length + ' ไฟล์มีในคลังอยู่แล้ว อัปโหลดซ้ำเป็นเวอร์ชันใหม่?')) return;
 lqBusy = true; lqDraw(); const ok = []; let bad = 0;
 for (const q of go) {
  say('#lqMsg', 'กำลังอัปโหลด ' + (ok.length + bad + 1) + '/' + go.length + ' · ' + q.model + '...');
  try { await lqSend(q, aud, uids, note); q.st = 'ok'; q.msg = ''; ok.push(q); } catch (e) { bad++; q.pc = 0; q.msg = 'อัปโหลดไม่สำเร็จ (' + ERRC(e) + ') ยังไม่มีอะไรเข้าคลัง'; }
  lqDraw();
 }
 lqBusy = false; let told = '';
 if (ok.length && $('#lqNews').checked) try { await libTell(ok, aud, uids, note); told = aud === 'some' ? ' · ส่งแชทบอกแล้ว ' + uids.length + ' คน' : ' · ประกาศให้ลูกค้าแล้ว'; } catch (e) { told = ' · แต่แจ้งลูกค้าไม่สำเร็จ (' + ERRC(e) + ')'; }
 lqDraw(); say('#lqMsg', 'เข้าคลังแล้ว ' + ok.length + ' รายการ' + told + (bad ? ' · ไม่สำเร็จ ' + bad + ' รายการ กดอัปโหลดอีกครั้งได้' : ''), bad ? 'err' : 'ok');
 if (ok.length) { $('#lbNote').value = ''; lq = lq.filter(q => q.st !== 'ok' || bad); if (!bad) setTimeout(lqDraw, 1800); libPick(ok[0].mid); }
};
// everyone: one announcement for the whole upload · chosen customers: a chat message to each (an announcement is public)
async function libTell(ok, aud, uids, note) {
 const names = [...new Set(ok.map(q => q.model))], mids = [...new Set(ok.map(q => q.mid))];
 if (aud === 'all') {
  await addDoc(collection(db, 'news'), {title: ('ไฟล์ใหม่ในคลัง: ' + (names.length === 1 ? names[0] + (ok.length === 1 ? ' · ' + kindName(ok[0].kind) : '') : names.length + ' รุ่น')).slice(0, 80),
   body: ((note ? note + '\n' : '') + (names.length > 1 ? names.slice(0, 12).join(' · ') + (names.length > 12 ? ' และอีก ' + (names.length - 12) + ' รุ่น' : '') : 'เปิดดูและเก็บเข้าแอปได้ที่ ชุมชน › คลังไฟล์')).slice(0, 1000),
   kind: 0, link: '', lib: mids.length === 1 ? mids[0] : 'all', pinned: false, active: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp()});
  return;
 }
 const t = 'ร้านส่งไฟล์ให้คุณแล้ว: ' + ok.map(q => q.model + ' · ' + kindName(q.kind) + ' (' + q.label + ')').slice(0, 10).join(', ') + (note ? '\n' + note : '') + '\nเปิดได้ที่ ชุมชน › คลังไฟล์';
 for (const uid of uids) { const b = writeBatch(db);
  b.set(doc(db, 'chats', uid), {email: emailOf(uid), lastText: t.slice(0, 120), lastAt: serverTimestamp(), lastFrom: 'admin', adminReadAt: serverTimestamp()}, {merge: true});
  b.set(doc(collection(db, 'chats', uid, 'messages')), {from: 'admin', text: t.slice(0, 2000), at: serverTimestamp()}); await b.commit(); }
}

// ---- models already in the library
function libDraw() {
 $('#libN').textContent = libs.length + ' รุ่น'; const q = $('#libQ').value.trim().toLowerCase();
 const l = [...libs].filter(m => !q || [m.id, m.model, m.year, m.ecu].join(' ').toLowerCase().includes(q)).sort((a, b) => String(a.model || a.id).localeCompare(String(b.model || b.id), 'th', {numeric: true}));
 $('#libList').innerHTML = l.length ? l.map(m =>
   `<div class="gmi${m.id === selLib ? ' on' : ''}" data-lib="${esc(m.id)}" style="cursor:pointer"><div class="lqt s">${libTile(m.model, m.id)}</div><div class="w"><b>${esc(m.model || m.id)}</b><span>${esc([m.id, m.year, m.ecu].filter(Boolean).join(' · '))}</span><span>${KINDS.filter(k => (m.kinds || []).includes(k[0])).map(k => `<i class="lkt k-${k[0]}">${k[1]}</i>`).join('')}</span></div></div>`).join('')
   : '<div class="empty">' + (libs.length ? 'ไม่พบรุ่นที่ค้นหา' : 'ยังไม่มีรุ่นในคลัง — ลากไฟล์มาวางด้านบนได้เลย') + '</div>';
 libHead(); if (lq.length && !lqBusy && !$('#lqList').contains(document.activeElement)) lqDraw();
}
$('#libQ').oninput = libDraw;
function libHead() {
 const m = libs.find(x => x.id === selLib);
 $('#libHead').innerHTML = m ? `<div class="chd"><div class="lqt s">${libTile(m.model, m.id)}</div><div class="w"><b>${esc(m.model || m.id)}</b><br><span class="dim">${esc([m.id, m.year, m.ecu && 'ECU ' + m.ecu, (m.ids || []).length && 'รหัสกล่อง ' + m.ids.join(', '), m.note].filter(Boolean).join(' · '))}</span></div></div><div class="act" style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0"><button class="b s" id="lmEdit">แก้ไขข้อมูลรุ่น</button><button class="b s o" id="lmDel">ลบรุ่นนี้</button></div>`
   : '<div class="empty">เลือกรุ่นทางซ้ายเพื่อดูไฟล์และยอดดาวน์โหลด</div>';
 if (!m) $('#lmForm').classList.add('hide');
}
function libPick(id) {
 if (id !== selLib) $('#lmForm').classList.add('hide');
 selLib = id; libVers = []; libDraw(); libVerDraw(); libUsersDraw(); if (id) libVersLoad();
}
function libVerDraw() {
 $('#libVN').textContent = selLib ? libVers.length + ' เวอร์ชัน' : '';
 const row = v => `<div class="gmi" style="flex-wrap:wrap"><div class="w"><b>${esc(v.label || '-')}</b><span>${[v.bin ? esc(v.bin.name) + ' ' + libKb(v.bin.size) : '', v.xdf ? esc(v.xdf.name) + ' ' + libKb(v.xdf.size) : 'ไม่มี XDF', ago(v.at)].filter(Boolean).join(' · ')}</span><span>${v.audience === 'all' ? 'ลูกค้าทุกคนที่อนุมัติ' : 'เฉพาะ ' + (v.uids || []).length + ' คน: ' + esc((v.uids || []).slice(0, 4).map(nameOf).join(', '))}</span>${v.note ? '<span>' + esc(v.note) + '</span>' : ''}</div>
  <select data-lvkind="${esc(v.id)}" aria-label="ย้ายประเภทไฟล์">${KINDS.map(k => `<option value="${k[0]}"${kindOf(v.kind) === k[0] ? ' selected' : ''}>${k[1]}</option>`).join('')}</select><button class="b s" data-lvdl="${esc(v.id)}">⬇ ${v.dl === undefined ? '...' : v.dl < 0 ? 'ยอดโหลด -' : 'โหลดแล้ว ' + v.dl + ' คน'}</button><button class="b s o" data-lvdel="${esc(v.id)}">ลบ</button>${v.who ? `<div class="lvw">${v.who}</div>` : ''}</div>`;
 $('#libVers').innerHTML = selLib ? KINDS.map(k => { const a = libVers.filter(v => kindOf(v.kind) === k[0]);
  return `<div class="lks k-${k[0]}"><h3><span>${k[1]}<small>${k[2]}</small></span><label class="lqpick s">＋ เพิ่ม BIN + XDF<input type="file" multiple data-lmadd="${k[0]}" accept=".bin,.xdf,.xml"></label></h3>${a.map(row).join('') || '<div class="empty">ยังไม่มีไฟล์ประเภทนี้</div>'}</div>`; }).join('') : '';
}
async function libVersLoad() {
 const mid = selLib; if (!mid) return;
 try { const s = await getDocs(collection(db, 'library', mid, 'versions')); if (mid !== selLib) return; libVers = s.docs.map(d => ({id: d.id, ...d.data()})).sort((a, b) => ms(b.at) - ms(a.at)); }
 catch (e) { libVers = []; say('#lbMsg', 'โหลดเวอร์ชันไม่ได้ (' + ERRC(e) + ')', 'err'); }
 libVerDraw();
 // how many customers took each version: a count costs one read, the names are loaded only when asked
 await Promise.all(libVers.map(async v => { try { v.dl = (await getCountFromServer(collection(db, 'library', mid, 'versions', v.id, 'dl'))).data().count; } catch (e) { v.dl = -1; } }));
 if (mid === selLib) libVerDraw();
}
function libUsersDraw() {
 const on = new Set([...$('#lbUsers').querySelectorAll('input:checked')].map(i => i.value));
 $('#lbUsers').innerHTML = users.length ? users.map(u => `<label><input type="checkbox" value="${esc(u.uid)}"${on.has(u.uid) ? ' checked' : ''}> ${esc(nameOf(u.uid))}</label>`).join('') : '<div class="dim">ยังไม่มีลูกค้า</div>';
}
$('#libList').onclick = e => { const b = e.target.closest('[data-lib]'); if (b) libPick(b.dataset.lib); };
$('#libHead').onclick = e => {
 const m = libs.find(x => x.id === selLib); if (!m) return;
 if (e.target.closest('#lmEdit')) { $('#lmForm').classList.toggle('hide'); $('#lmName').value = m.model || ''; $('#lmYear').value = m.year || ''; $('#lmEcu').value = m.ecu || ''; $('#lmNote').value = m.note || ''; say('#lmMsg', ''); }
 if (e.target.closest('#lmDel')) libDelModel(selLib);
};
$('#libVers').addEventListener('change', async e => {
 // move a version to another type: its files get the name of that type too
 const s = e.target.closest('[data-lvkind]'), mid = selLib;
 if (s) { const v = libVers.find(x => x.id === s.dataset.lvkind); if (!v) return; const kind = s.value, f = kindFile(mid, kind);
  try { const b = writeBatch(db), d = {kind}; if (v.bin) d.bin = {...v.bin, name: f + '.BIN'}; if (v.xdf) d.xdf = {...v.xdf, name: f + '.XDF'};
   b.update(doc(db, 'library', mid, 'versions', v.id), d); b.set(doc(db, 'library', mid), {kinds: libKindsOf(libVers.map(x => x === v ? {kind} : x)), at: serverTimestamp()}, {merge: true}); b.set(doc(db, 'settings', 'libIndex'), {at: serverTimestamp()});
   await b.commit(); say('#lbMsg', 'ย้ายไปเป็น ' + kindName(kind) + ' แล้ว ✓', 'ok'); } catch (x) { say('#lbMsg', 'ย้ายไม่สำเร็จ (' + ERRC(x) + ')', 'err'); }
  if (mid === selLib) libVersLoad(); return; }
 if (!e.target.dataset.lmadd) return; lqFor = selLib; lqForKind = e.target.dataset.lmadd; fromInput(e); scrollTo({top: 0, behavior: 'smooth'}); });
$('#lmGo').onclick = async () => {
 const name = $('#lmName').value.trim(); if (!selLib) return; if (!name) return say('#lmMsg', 'ใส่ชื่อรุ่น', 'err');
 const btn = $('#lmGo'); btn.disabled = true;
 try { await setDoc(doc(db, 'library', selLib), {model: name.slice(0, 60), year: $('#lmYear').value.trim().slice(0, 20), ecu: $('#lmEcu').value.trim().slice(0, 40), note: $('#lmNote').value.trim().slice(0, 300)}, {merge: true}); await libTouch();
  $('#lmForm').classList.add('hide'); say('#lbMsg', 'บันทึกข้อมูลรุ่นแล้ว ✓', 'ok'); }
 catch (e) { say('#lmMsg', 'บันทึกไม่สำเร็จ (' + ERRC(e) + ')', 'err'); }
 btn.disabled = false;
};
async function libDelVer(mid, vid) {
 const refs = []; for (const c of ['parts', 'dl']) { try { (await getDocs(collection(db, 'library', mid, 'versions', vid, c))).docs.forEach(d => refs.push(d.ref)); } catch (e) { if (c === 'parts') throw e; } }
 for (let i = 0; i < refs.length; i += 400) { const b = writeBatch(db); refs.slice(i, i + 400).forEach(r => b.delete(r)); await b.commit(); }
 await deleteDoc(doc(db, 'library', mid, 'versions', vid));
}
async function libDelModel(id) {
 if (!id || !confirm('ลบรุ่น ' + id + ' และไฟล์ทุกเวอร์ชันของรุ่นนี้ออกจากคลัง?\nลูกค้าจะไม่เห็นอีก')) return;
 try {
  for (const v of (await getDocs(collection(db, 'library', id, 'versions'))).docs) await libDelVer(id, v.id);
  await deleteDoc(doc(db, 'library', id)); await libTouch(); libPick(''); say('#lbMsg', 'ลบรุ่นแล้ว', 'ok');
 } catch (e) { say('#lbMsg', 'ลบไม่สำเร็จ (' + ERRC(e) + ')', 'err'); }
}
$('#libVers').onclick = async e => {
 const b = e.target.closest('[data-lvdel]'), w = e.target.closest('[data-lvdl]'), mid = selLib; if (!mid) return;
 if (w) {
  const v = libVers.find(x => x.id === w.dataset.lvdl); if (!v) return; if (v.who) { v.who = ''; return libVerDraw(); }
  try { const l = (await getDocs(collection(db, 'library', mid, 'versions', v.id, 'dl'))).docs.map(d => ({uid: d.id, ...d.data()})).sort((a, b) => ms(b.at) - ms(a.at));
   v.who = l.length ? l.map(x => `<div><b>${esc(nameOf(x.uid))}</b><span>${x.n > 1 ? x.n + ' ครั้ง · ' : ''}${ago(x.at)}</span></div>`).join('') : '<div><span>ยังไม่มีใครโหลด</span></div>'; v.dl = l.length; }
  catch (x) { v.who = '<div><span class="err">ดูรายชื่อไม่ได้ (' + esc(ERRC(x)) + ') ต้องวางกฎชุดใหม่ใน Firebase ก่อน</span></div>'; }
  return libVerDraw();
 }
 if (!b || !confirm('ลบเวอร์ชันนี้ออกจากคลัง?')) return;
 try {
  await libDelVer(mid, b.dataset.lvdel); const left = libVers.filter(v => v.id !== b.dataset.lvdel);
  await setDoc(doc(db, 'library', mid), {ids: [...new Set(left.map(v => v.bin && v.bin.id).filter(Boolean))], kinds: libKindsOf(left), at: serverTimestamp()}, {merge: true}); await libTouch();
  await libVersLoad(); say('#lbMsg', 'ลบเวอร์ชันแล้ว', 'ok'); }
 catch (x) { say('#lbMsg', 'ลบไม่สำเร็จ (' + ERRC(x) + ')', 'err'); }
};


// Private customer attachments. Only fetch files after the admin selects a conversation.
let inboxRun=0,inboxFiles=[]
function clearInbox(){
 inboxRun++
 inboxFiles=[]
 $('#inList').replaceChildren()
 $('#inUser').innerHTML='<option value="">เลือกลูกค้าเพื่อดูไฟล์</option>'
 $('#inStatus').textContent=''
 $('#inQ').value=''
}
function inboxPeople(){
 const sel=$('#inUser'),previous=sel.value
 sel.innerHTML='<option value="">เลือกลูกค้าเพื่อดูไฟล์</option>'+chats.slice().sort((a,b)=>ms(b.lastAt)-ms(a.lastAt)).map(c=>
  '<option value="'+esc(c.uid)+'">'+esc(emailOf(c.uid))+(c.lastFrom==='user'&&String(c.lastText).startsWith('📎')?' · '+esc(c.lastText):'')+'</option>').join('')
 if(previous){
  sel.value=previous
  if(!sel.value){inboxRun++;inboxFiles=[];drawInbox()}
 }
}
$('#inTabs').onclick=e=>{
 const b=e.target.closest('button')
 if(!b)return
 const received=b.id==='inReceived'
 $('#inShop').hidden=received;$('#inCustomer').hidden=!received
 for(const btn of $$('#inTabs button'))btn.setAttribute('aria-pressed',String(btn===b))
 if(received)inboxPeople()
}
function collectInbox(messages){
 const list=[],sets=new Map()
 for(const m of messages){
  const a=m.att
  if(m.from!=='user'||a?.k!=='file'||!/\.(bin|xdf)$/i.test(a.n))continue
  const row={name:a.n,at:ms(m.at),parts:[a],bytes:a.s}
  if(!a.t.startsWith('application/frpart-')){list.push(row);continue}
  const match=/^application\/frpart-([0-9a-f]{16})-([A-F0-9]{8})-(\d+)-(\d+)$/.exec(a.t)
  if(!match)continue
  const [,key,crc,index,count]=match,i=+index,n=+count
  if(n<2||n>11||i>=n)continue
  if(!sets.has(key))sets.set(key,{...row,parts:Array(n).fill(null),crc,bytes:0})
  const set=sets.get(key)
  if(set.name!==a.n||set.crc!==crc||set.parts.length!==n||set.parts[i])set.invalid=true
  else {set.parts[i]=a;set.bytes+=a.s}
 }
 for(const file of sets.values()){
  if(file.parts.includes(null)||file.bytes>4194304)file.invalid=true
  list.push(file)
 }
 return list.sort((a,b)=>b.at-a.at)
}
function inboxBytes(file){
 if(file.invalid||file.bytes<1||file.bytes>4194304)throw Error('incomplete')
 const out=new Uint8Array(file.bytes)
 let pos=0
 for(const a of file.parts){
  const bytes=FF.unb64(a.d)
  if(bytes.length!==a.s)throw Error('size')
  out.set(bytes,pos);pos+=bytes.length
 }
 if(pos!==file.bytes||file.crc&&FF.crc32(out)!==file.crc)throw Error('crc')
 return out
}
function drawInbox(){
 const q=$('#inQ').value.trim().toLowerCase()
 $('#inList').innerHTML=inboxFiles.map((f,i)=>f.name.toLowerCase().includes(q)?
  '<div class="inRow"><b>'+esc(f.name.slice(-3).toUpperCase())+'</b><div><strong>'+esc(f.name)+'</strong><small>'+attSz(f.bytes)+' · '+new Date(f.at).toLocaleString('th-TH')+'</small></div>'+
  (f.invalid?'<small>ไฟล์ไม่ครบ</small>':'<button class="b s" data-infile="'+i+'">บันทึกไฟล์</button>')+'</div>':'').join('')
 $('#inStatus').textContent=$('#inUser').value?($('#inList').children.length+' ไฟล์'):'เลือกลูกค้าจากรายการด้านบน'
}
async function loadInbox(){
 const uid=$('#inUser').value,run=++inboxRun
 inboxFiles=[];drawInbox()
 if(!uid||auth.currentUser?.uid!==ADMIN_UID)return
 $('#inStatus').textContent='กำลังโหลดไฟล์…'
 try{
  const snap=await getDocs(query(collection(db,'chats',uid,'messages'),where('att.k','==','file')))
  if(inboxRun!==run||auth.currentUser?.uid!==ADMIN_UID)return
  inboxFiles=collectInbox(snap.docs.map(d=>d.data()))
  drawInbox()
 }catch{if(inboxRun===run)$('#inStatus').textContent='โหลดไฟล์ไม่ได้ ตรวจอินเทอร์เน็ตและลองอีกครั้ง'}
}
$('#inUser').onchange=loadInbox
$('#inRefresh').onclick=loadInbox
$('#inQ').oninput=drawInbox
$('#inList').onclick=e=>{
 const b=e.target.closest('[data-infile]')
 if(!b||auth.currentUser?.uid!==ADMIN_UID)return
 const file=inboxFiles[+b.dataset.infile]
 try{
  const bytes=inboxBytes(file)
  attSave({n:file.name.replace(/[\\/:*?"<>|\u0000-\u001f\u202a-\u202e]/g,'_'),t:'application/octet-stream',d:FF.b64(bytes)})
 }catch{$('#inStatus').textContent='ตรวจสอบไฟล์ไม่ผ่าน ขอให้ลูกค้าส่งใหม่'}
}

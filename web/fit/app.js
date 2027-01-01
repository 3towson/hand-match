// HandMatch, the try-on: my hand, a mouse, and the hand on the mouse. The pages around it (scan, typed sizes, 3D hand) stay as they are and hand
// their values over through this tab's storage. Lives in a shadow root on index.html, so neither side's styles reach the other.
//
// The picture is one canvas for all three steps. What is on it follows from `state`; workers bring the hand's skin and the solved grips, and every
// answer calls refresh(), which puts on screen whatever is there by then.
import {Stage} from './stage.js';

const host = document.getElementById('fit'), measuring = document.getElementById('measurePage'), root = host.attachShadow({mode: 'open'});
const alone = !measuring;                                   // the try-on by itself, without the measuring pages (tools/make_prototype.py)
// In the iPhone app (ios/HandMatch/TryOnView.swift) the camera measures the hand, with LiDAR or, where the phone has none, on a sheet of A4, and so do photos of it on A4: __fitApp = {lidar, paper, photos, version}, the last hand measured lies at
// scan/hand.json, and `native` asks the app for something: 'scan', 'photos', 'forget' (that hand), 'tap' (a light knock under the finger), 'open' (a link, in the browser).
const inApp = window.__fitApp || null, scans = !!inApp && !!(inApp.lidar || inApp.paper), native = (type, more) => { try { window.webkit.messageHandlers.fit.postMessage({type, ...more}); } catch { /* a browser */ } };
const store = () => inApp ? localStorage : sessionStorage;    // the app keeps mouse and grip for next time; hand values never go in there
const base = window.__fitBase || new URL('.', import.meta.url), calm = matchMedia('(prefers-reduced-motion: reduce)'), phone = matchMedia('(max-width: 900px)');
const {PARTS, NAME, GRIP, KEY} = Say, GRIPS = Object.keys(GRIP), STEPS = ['hand', 'mouse', 'try'], STEP_NAME = {hand: 'มือของฉัน', mouse: 'เลือกเมาส์', try: 'ลองจับ'};
// made-up hands, nobody's: hand length and width; the fingers follow from usual proportions (measure.js, manualHand)
const SAMPLES = [{id: 's', name: 'มือเล็ก', length: 165, width: 76}, {id: 'm', name: 'มือกลาง', length: 185, width: 85}, {id: 'l', name: 'มือใหญ่', length: 205, width: 96}];
const RANGE = {length: [150, 225], width: [65, 110]};

const paths = {
  check: 'M5 12.5l4.2 4.2L19 7', info: 'M12 11v5M12 7.6v.1M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0', help: 'M9.2 9.2a3 3 0 1 1 4.4 2.6c-1 .6-1.6 1.1-1.6 2.2M12 17v.1M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  hand: 'M7.5 12V4.8a1.7 1.7 0 0 1 3.4 0V10 3a1.7 1.7 0 0 1 3.4 0v7-5a1.7 1.7 0 0 1 3.4 0v7-4a1.7 1.7 0 0 1 3.4 0v7c0 4-2.6 7-7 7h-1.3a8 8 0 0 1-6.6-3.2L2.4 13a1.85 1.85 0 0 1 2.8-2.4L8 13.5',
  mouse: 'M6 9.5a6 6 0 0 1 12 0v5a6 6 0 0 1-12 0zM12 3.5V10', grip: 'M4 19h16M6 16c0-4 2.5-6 6-6s8 1 8 5M8.5 11 6 6.5M12 10l-1-5M15.5 10.4 15.5 5.5', arrow: 'M4 12h16m-6-6 6 6-6 6', right: 'M9 5l7 7-7 7', close: 'M6 6l12 12M18 6 6 18', plus: 'M5 12h14M12 5v14', minus: 'M5 12h14',
  reset: 'M4 4v5.5h5.5M4.4 9.5A8.5 8.5 0 1 1 4 14', full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', small: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5', touch: 'M12 21c-4 0-6-3-6-7 0-5 2-8 6-8s6 3 6 8c0 4-2 7-6 7M9 14c0-3 1-4.6 3-4.6S15 11 15 14M12 17.5v-4', compare: 'M4 7h16M4 7l3.5-3.5M4 7l3.5 3.5M20 17H4M20 17l-3.5-3.5M20 17l-3.5 3.5',
  rows: 'M4 5h16v4H4zM4 11h16v3.5H4zM4 16.500h16V20H4z', camera: 'M4 7h3.500l1.500-2.500h6L16.500 7H20q1.500 0 1.500 1.500v9.500q0 1.500-1.500 1.500H4q-1.500 0-1.500-1.500V8.500Q2.500 7 4 7zM12 9.500a3.700 3.700 0 1 0 0.010 0z', scan: 'M3 8V5q0-2 2-2h3m8 0h3q2 0 2 2v3M3 16v3q0 2 2 2h3m8 0h3q2 0 2-2v-3M2 12h20', file: 'M6 3h8l4 4v14H6zM14 3v5h4M9 13h6M9 17h4', cube: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9', shield: 'M12 3C9.500 5 7 5.500 5 5.500V12c0 4.500 3.500 7.500 7 9 3.500-1.500 7-4.500 7-9V5.500c-2 0-4.500-.5-7-2.500zM9 12l2.200 2.200L15 10', spark: 'M12 3l2 6.500L20.500 12 14 14.500 12 21l-2-6.500L3.500 12 10 9.500z', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', press: 'M12 4v9m-3.500-3.500L12 13l3.500-3.500M5 17h14v3H5z',
};
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[n]}"/></svg>`;
// the holder's own view of a right hand: thumb on the left
const HAND = {thumb: 'M10.500 42 1.500 30.200a3.500 3.500 0 0 1 5.500-4.300L15 36z', index: 'M9.800 26V8.200a3.200 3.200 0 0 1 6.400 0V26z', middle: 'M16.200 26V5.200a3.200 3.200 0 0 1 6.400 0V26z', ring: 'M22.600 26V7.700a3.200 3.200 0 0 1 6.400 0V26z', little: 'M29 27V13.300a2.900 2.900 0 0 1 5.800 0V28z', palm: 'M9.800 25.500h25V33c0 7-5 12-11.500 12h-2.500C14 45 9 40.500 9 34z'};
const glyph = name => `<svg class="hand" viewBox="0 0 37 47" aria-hidden="true">${PARTS.map(f => `<path class="${name(f)}" d="${HAND[f]}"/>`).join('')}</svg>`;
const cm = mm => (mm / 10).toFixed(1), num = n => String(n).replace(/\.0$/, ''), dims = m => m.size.map(num).join(' × ');

// ---- state: what the person chose
const remembered = (() => { try { return JSON.parse(store().getItem('handmatch') || '{}'); } catch { return {}; } })();
const state = {step: 'hand', hand: {kind: 'sample', ...SAMPLES[1]}, mouse: 0, grip: 'palm', part: null, press: null, many: 1, other: null, print: false, tone: false, turned: false, full: false, ...remembered.state};
state.part = state.press = state.other = null; state.many = 1; state.print = state.full = false;
const keep = () => { try { store().setItem('handmatch', JSON.stringify({state: {step: state.step, ...(inApp && state.hand.kind === 'file' ? null : {hand: state.hand}), mouse: state.mouse, grip: state.grip, tone: state.tone, turned: state.turned}})); } catch { /* storage switched off */ } };

// ---- the workers and what they brought
class Helper {
  constructor() { this.n = 0; this.wait = new Map(); this.worker = window.__fitWorker ? window.__fitWorker() : new Worker(new URL('./worker.js', import.meta.url)); this.worker.onmessage = ({data}) => { const w = this.wait.get(data.id); this.wait.delete(data.id); if (w) data.error ? w[1](new Error(data.error)) : w[0](data); }; this.worker.onerror = e => { console.error('worker', e.message); for (const w of this.wait.values()) w[1](new Error(e.message || 'worker')); this.wait.clear(); }; }
  ask(job, data) { return new Promise((yes, no) => { const id = ++this.n; this.wait.set(id, [yes, no]); this.worker.postMessage({id, job, ...data}); }); }
}
let solver, skinner, stage, rig = null, sizes = null, version = 0, trouble = '', busy = true;
const skins = {flat: null, half: null}, results = new Map(), fields = new Map(), shots = {mice: [], grips: {}};
const looks = {};                                            // hand, pick, a, b, c, shot

const result = (m = state.mouse, g = state.grip) => results.get(m) && results.get(m)[g];

async function useHand(hand) {
  const turn = ++version, values = hand.values || manualHand({hand_length: hand.length, hand_width: hand.width});
  if (values.errors) { trouble = Object.values(values.errors)[0]; paintSide(); return false; }
  trouble = ''; busy = true; paintWaiting(); let answer;
  try { [answer] = await Promise.all([solver.ask('hand', {values}), skinner.ask('hand', {values})]); }
  catch (e) { if (turn !== version) return false; busy = false; trouble = String(e.message) === 'no hand' ? 'ไฟล์นี้ไม่มีความยาวหรือความกว้างมือ จึงสร้างมือไม่ได้' : 'สร้างมือไม่ได้ ลองเลือกมือตัวอย่าง'; paintSide(); paintWaiting(); return false; }
  if (turn !== version) return false;
  state.hand = {...hand, length: answer.sizes.length, width: answer.sizes.width, fingers: answer.sizes.fingers}; rig = answer.rig; sizes = answer.sizes; keep();
  results.clear(); skins.flat = skins.half = null; shots.grips = {}; for (const l of Object.values(looks)) { l.old = true; l.stretch = null; }
  paintSide(); solveAll(turn); skinAll(turn); return true;
}
async function solveAll(turn) {
  const order = [state.mouse, ...MICE.map((_, i) => i).filter(i => i !== state.mouse)];
  for (const m of order) { if (results.has(m)) continue; const a = await solver.ask('grips', {mouse: m}).catch(() => null); if (turn !== version) return; if (!a) continue; results.set(m, a.grips); refresh(); paintSide(); }
}
// the pose that is on screen first, roughly; then finer
async function skinAll(turn) {
  const names = state.step === 'hand' ? ['flat', 'half'] : ['half', 'flat'], q = {flat: HandSkin.FLAT, half: HandSkin.HALF};
  for (const step of [3.3, 1.9]) for (const name of names) {
    const a = await skinner.ask('skin', {q: q[name], step}).catch(() => null); if (turn !== version) return; if (!a) continue;
    skins[name] = looks.a.setSkin(name, a.mesh); if (name === 'half') shots.grips = {}; busy = false; refresh();
  }
}
async function fieldOf(m) { if (!fields.has(m)) { fields.set(m, null); const a = await solver.ask('field', {mouse: m}); fields.set(m, stage.field(a.field)); refresh(); } }

// ---- the page around the picture
root.innerHTML = `${window.__fitStyle ? `<style>${window.__fitStyle}</style>` : `<link rel="stylesheet" href="${new URL('app.css', base)}">`}
<div class="app" data-step="hand" data-many="1" style="visibility:hidden">
  <header class="bar">
    <button class="logo" data-act="go" data-v="hand" aria-label="HandMatch เริ่มใหม่ที่มือของฉัน"><svg viewBox="0 0 40 42" aria-hidden="true"><g transform="rotate(-12 20 21)"><path fill="#6a45ea" d="M10 19V8a3 3 0 016 0v9h1V4a3 3 0 016 0v13h1V7a3 3 0 016 0v12h1v-7a3 3 0 016 0v13a15 15 0 01-15 15Q13 40 8 32L2 21q-2-4 2-5 2-.7 4 2l2 3Z"/><path d="m15 27 5 5 10-10" stroke="#fff" stroke-width="3.600" fill="none" stroke-linejoin="round" stroke-linecap="round"/></g></svg><span>Hand<b>Match</b></span></button>
    <nav class="steps" aria-label="ขั้นตอน"></nav>
    <button class="help" data-act="help" aria-label="วิธีใช้">${ic('help')}<span>วิธีใช้</span></button>
  </header>
  <main class="work">
    <section class="stage" aria-label="ภาพ 3 มิติ">
      <div class="scene">
        <canvas tabindex="0" aria-label="มือกับเมาส์ 3 มิติ ลากเพื่อหมุน เลื่อนล้อเมาส์หรือใช้สองนิ้วเพื่อซูม ใช้ปุ่มลูกศรหมุนได้"></canvas>
        <div class="over"><svg aria-hidden="true"></svg><div class="marks"></div></div>
        <div class="corner tl"></div><div class="corner tr"></div><div class="corner bl"></div><div class="corner br"></div>
        <div class="waiting float" role="status" hidden></div>
      </div>
      <div class="grips" hidden></div>
    </section>
    <aside class="side"></aside>
  </main>
  <nav class="tabs" aria-label="ขั้นตอน"></nav>
</div>
<dialog></dialog><div class="sr" aria-live="polite"></div><input type="file" accept=".json,application/json" hidden>`;
const $ = s => root.querySelector(s), app = $('.app'), side = $('.side'), marks = $('.marks'), lines = $('.over svg'), sheet = $('dialog'), live = $('[aria-live]');
if ($('link')) $('link').addEventListener('load', () => { app.style.visibility = ''; stage && stage.resize(); }); else app.style.visibility = '';

// new markup without losing the place of a keyboard user
const last = new WeakMap();
function paint(el, html) {
  if (last.get(el) === html) return; last.set(el, html); const at = root.activeElement, key = at && el.contains(at) ? `[data-act="${at.dataset.act}"]${at.dataset.v ? `[data-v="${at.dataset.v}"]` : ''}` : null, top = el.scrollTop;
  el.innerHTML = html; el.scrollTop = top; if (key) { const again = el.querySelector(key); if (again) again.focus({preventScroll: true}); }
}
const on = v => `aria-pressed="${!!v}"`, tint = f => `tint ${f}`;

function paintAll() { app.dataset.step = state.step; app.dataset.many = state.step === 'try' ? state.many : 1; app.classList.toggle('full', state.full); paintNav(); paintTools(); paintGrips(); paintSide(); paintWaiting(); }
function paintNav() {
  const now = STEPS.indexOf(state.step);
  paint($('.steps'), STEPS.map((s, i) => `${i ? `<span class="${i <= now ? 'past' : ''}"></span>` : ''}<button data-act="go" data-v="${s}" class="${i === now ? 'now' : i < now ? 'done' : ''}" ${i === now ? 'aria-current="step"' : ''}><i>${i < now ? ic('check') : i + 1}</i>${STEP_NAME[s]}</button>`).join(''));
  paint($('.tabs'), STEPS.map((s, i) => `<button data-act="go" data-v="${s}" class="${i === now ? 'now' : ''}" ${i === now ? 'aria-current="step"' : ''}>${ic(['hand', 'mouse', 'grip'][i])}${STEP_NAME[s]}</button>`).join(''));
}
const handName = () => state.hand.kind === 'sample' ? state.hand.name : state.hand.kind === 'typed' ? 'มือที่ปรับเอง' : 'มือของฉัน';
function paintTools() {
  const t = state.step === 'try';
  paint($('.tl'), t ? `<div class="seg float" role="group" aria-label="สิ่งที่แสดง"><button data-act="print" data-v="" ${on(!state.print)}>${ic('hand')}<span>มือจับ</span></button><button data-act="print" data-v="1" ${on(state.print)}>${ic('touch')}<span>รอยสัมผัส</span></button></div>` : '');
  paint($('.tr'), `${t ? `<button class="tool float" data-act="tone" ${on(state.tone)} aria-label="สลับสีมือ ม่วงหรือสีผิว" title="สลับสีมือ"><i class="tone"></i></button>` : ''}<button class="tool float" data-act="reset" aria-label="กลับมุมเริ่มต้น" title="กลับมุมเริ่มต้น">${ic('reset')}</button>${t ? `<button class="tool float" data-act="full" ${on(state.full)} aria-label="${state.full ? 'ย่อภาพ' : 'ขยายภาพเต็มจอ'}" title="${state.full ? 'ย่อภาพ' : 'ขยายเต็มจอ'}">${ic(state.full ? 'small' : 'full')}</button>` : ''}`);
  paint($('.bl'), t ? `<button class="name float" data-act="go" data-v="hand" title="เปลี่ยนมือ" style="position:static;padding:8px 12px 8px 9px">${ic('hand')}${phone.matches ? handName() : `${handName()} ${cm(state.hand.length)} × ${cm(state.hand.width)} ซม.`}</button>` : '');
  paint($('.br'), t ? `<div class="seg float" role="group" aria-label="มุมมอง">${[['start', 'เฉียง'], ['thumb', 'ข้าง'], ['front', 'หน้า'], ['top', 'บน'], ['little', 'อีกข้าง']].map(([v, n]) => `<button data-act="view" data-v="${v}">${n}</button>`).join('')}<span class="zoom"><button data-act="zoom" data-v="0.8" aria-label="ซูมออก">${ic('minus')}</button><button data-act="zoom" data-v="1.25" aria-label="ซูมเข้า">${ic('plus')}</button></span></div>` : '');
}
function paintWaiting() { const el = $('.waiting'); el.classList.toggle('bad', !!trouble && !busy); el.hidden = !(busy || trouble); const t = trouble && !busy ? trouble : 'กำลังปั้นมือ 3D จากขนาดของคุณ…'; if (el.textContent !== t) el.textContent = t; }
function paintGrips() {
  const el = $('.grips'); el.hidden = state.step !== 'try'; if (el.hidden) return; const g = GRIP[state.grip];
  paint(el, `<div class="row" role="group" aria-label="ท่าจับเมาส์">${GRIPS.map(k => `<button class="grip" data-act="grip" data-v="${k}" ${on(state.many !== 3 && k === state.grip)}><span class="pic" ${shots.grips[k] ? `style="background-image:url(${shots.grips[k]})"` : ''}></span><b>${GRIP[k].name}</b><small>${GRIP[k].plain}</small></button>`).join('')}
    <button class="all" data-act="three" ${on(state.many === 3)}>${ic('rows')}<span>ดู 3 ท่า<br>พร้อมกัน</span></button></div>
    <div class="about"><span>${state.many === 3 ? 'มือและเมาส์เดียวกันทั้งสามภาพ หมุนภาพเดียว อีกสองภาพหมุนตาม' : `<b>${g.name}</b> ${g.tell}`}</span><button class="link" data-act="which">ฉันจับแบบไหน?</button></div>`);
}

const score = r => `${r.good}/6`, badge = r => r ? `<span class="fit ${r.good < 5 || r.off ? 'warn' : ''}">${ic(r.good < 5 || r.off ? 'info' : 'check')}พอดี ${r.good} จาก 6 จุด</span>` : '<span class="fit best">กำลังลองจับ…</span>';
const picture = m => shots.mice[m] ? `style="background-image:url(${shots.mice[m]})"` : '';
const stateTag = (r, f, g) => { const p = r.parts[f]; return `<span class="state ${p.state}">${ic(p.state === 'good' ? 'check' : 'info')}${Say.part(f, p, g).label}</span>`; };
const bestMouse = g => { const all = MICE.map((_, i) => i).filter(i => results.has(i)); return all.length < MICE.length ? null : all.reduce((a, b) => result(b, g).score > result(a, g).score ? b : a); };
const ends = (text, icon = 'shield') => `<div class="end"><span class="note">${ic(icon)}${text}</span><button class="link" data-act="truth">ตัวเลขมาจากไหน</button></div>`;
// Thai has no spaces between words, so a browser may break a line inside a finger's name
const whole = text => text.replace(new RegExp(Object.values(NAME).join('|'), 'g'), n => `<span class="nb">${n}</span>`);
const privacy = () => ends(inApp ? 'ข้อมูลมืออยู่ในเครื่องนี้เท่านั้น' : 'ข้อมูลมืออยู่ในแท็บนี้เท่านั้น ปิดแล้วหาย');

function paintSide() { if (sliding) return; paint(side, ({hand: sideHand, mouse: sideMouse, try: state.many > 1 ? sideCompare : sideTry})[state.step]()); if (state.step === 'hand') fillSliders(); }
function sideHand() {
  const h = state.hand, own = h.kind === 'file', L = Math.round(h.length), W = Math.round(h.width);
  const slider = (k, label, how) => `<div class="slide"><label for="s-${k}">${label}</label><output id="o-${k}"></output><div class="pull"><button data-act="nudge" data-v="${k}:-1" aria-label="ลด${label}">${ic('minus')}</button><input type="range" id="s-${k}" min="${RANGE[k][0]}" max="${RANGE[k][1]}" step="1" value="${k === 'length' ? L : W}"><button data-act="nudge" data-v="${k}:1" aria-label="เพิ่ม${label}">${ic('plus')}</button></div><p>${how}</p></div>`;
  const when = own && h.saved ? new Date(h.saved).toLocaleDateString('th-TH', {day: 'numeric', month: 'short'}) : '';
  const byPhoto = inApp && inApp.photos ? `<button class="plain" data-act="photos">${ic('camera')}วัดจากรูปถ่ายบนกระดาษ A4</button>` : '';
  const measure = !inApp || own ? '' : scans ? `<section class="card scan"><h1>วัดมือของคุณ</h1><p class="lead">${inApp.lidar ? 'วางมือบนโต๊ะ' : 'วางมือบนกระดาษ A4 เปล่า '}แล้วถือมือถือเหนือมือ ใช้เวลาราว 1 นาที</p><button class="main" data-act="scan">${ic('scan')}${mine ? 'สแกนมือใหม่' : 'สแกนมือ'}</button>${byPhoto}${mine ? `<button class="plain" data-act="mine">${ic('hand')}กลับไปใช้มือที่สแกนไว้</button>` : ''}</section>`
    : `<section class="card"><p class="note">${ic('info')}เครื่องนี้สแกนมือไม่ได้ ${inApp.photos ? 'วัดจากรูปถ่าย ' : ''}เลือกมือตัวอย่าง หรือปรับขนาดให้ตรงมือคุณได้</p>${byPhoto}</section>`;
  return `${measure}<section class="card">${measure && scans ? '<h2>หรือลองด้วยมือตัวอย่าง</h2>' : `<h1>${own ? 'มือของคุณพร้อมแล้ว' : 'เริ่มจากมือของคุณ'}</h1>`}<p class="lead">${own ? inApp ? `${when ? `สแกนเมื่อ ${when} · ` : ''}${h.fingersSeen ? 'วัดความอ้วนนิ้วแล้ว' : 'ความอ้วนนิ้วประมาณจากความกว้าง'}` : 'ใช้ค่าที่วัดไว้ทั้งหมด รวมความยาวของแต่ละนิ้ว' : 'เลือกขนาดที่ใกล้ที่สุดแล้วลองได้เลย ปรับละเอียดทีหลังก็ได้'}</p>
    ${own ? `<dl class="facts">${[['ความยาวมือ', h.length], ['ความกว้างมือ', h.width], ['นิ้วกลาง', h.fingers ? h.fingers.middle : 0]].map(([n, v]) => `<div><dt>${n}</dt><dd>${cm(v)} ซม.</dd></div>`).join('')}</dl>${inApp ? `<div class="pair">${scans ? `<button class="plain" data-act="scan">${ic('scan')}สแกนใหม่</button>` : ''}<button class="plain" data-act="aside">${ic('hand')}ใช้มือตัวอย่าง</button></div>${byPhoto}` : ''}<button class="${inApp ? 'link quiet' : 'plain'}" data-act="forget">${inApp ? 'ลบค่ามือนี้ออกจากเครื่อง' : `${ic('trash')}ลบค่ามือนี้ แล้วใช้มือตัวอย่าง`}</button>`
      : `<div class="sizes" role="group" aria-label="มือตัวอย่าง">${SAMPLES.map((s, i) => `<button data-act="sample" data-v="${s.id}" ${on(h.kind === 'sample' && h.id === s.id)}><svg viewBox="0 0 37 47" style="height:${34 + 5 * i}px" fill="currentColor" aria-hidden="true">${PARTS.map(f => `<path d="${HAND[f]}"/>`).join('')}</svg><b>${s.name.replace('มือ', '')}</b><small>${cm(s.length)} ซม.</small></button>`).join('')}</div>
    ${slider('length', 'ความยาวมือ', 'จากรอยพับข้อมือถึงปลายนิ้วกลาง')}${slider('width', 'ความกว้างมือ', 'ตรงโคนนิ้วทั้งสี่ ไม่รวมนิ้วโป้ง ลองทาบกับบัตรประชาชน ด้านยาวคือ 8.6 ซม.')}`}
    ${trouble ? `<p class="warnline" role="alert">${trouble}</p>` : ''}</section>
  ${inApp ? '' : `<section class="card"><h3>มีค่ามือที่วัดไว้แล้ว</h3><div class="ways">
    ${alone ? '' : `<a class="way" href="#measure"><span>${ic('scan')}</span><span><b>วัดจากไฟล์สแกน LiDAR</b><small>ไฟล์ ZIP จาก iPhone รุ่น Pro</small></span>${ic('right')}</a>`}
    <button class="way" data-act="open"><span>${ic('file')}</span><span><b>เปิดไฟล์ค่ามือ</b><small>ไฟล์ .json จากแอป HandMatch</small></span>${ic('right')}</button>
    ${alone ? '' : `<a class="way" href="hand3d.html"><span>${ic('cube')}</span><span><b>ปรับละเอียดทีละนิ้ว</b><small>หน้ามือ 3D แก้ความยาวและความอ้วนนิ้วได้</small></span>${ic('right')}</a>`}</div></section>`}
  ${privacy()}<div class="foot"><button class="${measure && scans ? 'plain' : 'main'}" data-act="go" data-v="mouse">${measure && scans ? `ข้ามไปก่อน ใช้${handName()}` : 'เลือกเมาส์'} ${ic('arrow')}</button></div>`;
}
function sideMouse() {
  const best = bestMouse(state.grip);
  return `<section class="card"><h1>เลือกเมาส์ที่อยากลอง</h1><p class="lead">ภาพ 3D แสดงขนาดจริงเทียบกับ${state.hand.kind === 'sample' ? handName() : 'มือของคุณ'}</p><div class="mice" style="margin-top:14px" role="group" aria-label="เมาส์">${MICE.map((m, i) => `<button class="pick" data-act="mouse" data-v="${i}" ${on(i === state.mouse)}><span class="pic" ${picture(i)}></span><span><small>${m.brand}</small><b>${m.name}</b><small class="spec">${dims(m)} มม.</small><small>${m.grams} กรัม · ${m.feel}</small>${best === i ? `<span class="fit best">${ic('spark')}เข้ากับมือนี้ที่สุดในท่า ${GRIP[state.grip].name}</span>` : ''}</span></button>`).join('')}</div></section>
  ${ends(`ขนาดจาก${MICE[state.mouse].from} ทรงเป็นแบบชั่วคราว`, 'info')}<div class="foot"><button class="main" data-act="go" data-v="try">ลองจับ ${MICE[state.mouse].short} ${ic('arrow')}</button></div>`;
}
function sideTry() {
  const m = MICE[state.mouse], r = result(), g = state.grip;
  const chip = `<section class="card mini"><span class="pic" ${picture(state.mouse)}></span><span><small>${m.brand}</small><b>${m.name}</b><small>${dims(m)} มม. · ${m.grams} กรัม</small></span><button class="link" data-act="go" data-v="mouse">เปลี่ยน</button></section>`;
  if (!r) return `${chip}<section class="card"><h2>กำลังลองจับให้ดู…</h2></section>`;
  const tip = suggest(r);
  return `${chip}<section class="card grow"><div class="sum">${glyph(f => r.parts[f].state)}<div><h2>${whole(Say.headline(r))}</h2><p>${handName()}จับท่า ${GRIP[g].name} พอดี ${r.good} จาก 6 จุด</p></div></div>
    <ul class="list">${PARTS.map(f => { const p = r.parts[f], s = Say.part(f, p, g), open = state.part === f; return `<li class="${open ? 'open' : ''}"><button class="part" data-act="part" data-v="${f}" aria-expanded="${open}">${glyph(k => k === f ? 'me' : '')}<span><b>${NAME[f]}</b><small>${s.note}</small></span>${stateTag(r, f, g)}</button>${open ? more(f, p) : ''}</li>`; }).join('')}</ul></section>
  ${tip}${privacy()}<div class="foot"><button class="main" data-act="compare">${ic('compare')}เทียบกับเมาส์อีกตัว</button></div>`;
}
function more(f, p) {
  if (!p.reach) return '';
  const keys = Object.keys(p.reach), t = state.press && p.reach[state.press];
  return `<div class="more">${keys.map(k => `<button class="try" data-act="press" data-v="${k}" ${on(state.press === k)}>${ic('press')}ลองกด${KEY[k]}</button>`).join('')}${t ? `<span class="answer ${t.ok ? '' : 'warn'}" role="status">${t.ok ? `กด${KEY[state.press]}ถึง โดยฝ่ามืออยู่ที่เดิม` : `สุดนิ้วแล้วยังขาดอีก ${Math.max(1, Math.round(t.miss))} มม. ถึง${KEY[state.press]}`}</span>` : ''}</div>`;
}
// something better to try next, if there is: another mouse with this grip, else another grip on this mouse
function suggest(r) {
  if (results.size < MICE.length) return ''; const g = state.grip, best = bestMouse(g), row = (act, v, title, text) => `<button class="tip" data-act="${act}" data-v="${v}"><span>${ic('spark')}</span><span><b>${title}</b><small>${text}</small></span>${ic('right')}</button>`;
  if (best !== state.mouse && result(best).score > r.score + 8) { const c = Say.change(r, result(best), g).find(x => x.by > 0); if (c) return row('against', best, `ลองเทียบกับ ${MICE[best].name}`, `${NAME[c.part]}: ${c.text}`); }
  const other = GRIPS.filter(k => k !== g).map(k => [k, result(state.mouse, k)]).sort((a, b) => b[1].score - a[1].score)[0];
  if (other[1].score > r.score + 12) { const c = Say.change(r, other[1], other[0]).find(x => x.by > 0); if (c) return row('grip', other[0], `ถ้าจับแบบ ${GRIP[other[0]].name} (${GRIP[other[0]].plain})`, `${NAME[c.part]}: ${c.text}`); }
  return best === state.mouse ? `<div class="tip" style="cursor:default"><span>${ic('spark')}</span><span><b>รุ่นนี้เข้ากับมือนี้ที่สุดแล้ว</b><small>เทียบจากสี่รุ่นที่มี ในท่า ${GRIP[g].name}</small></span></div>` : '';
}
function sideCompare() {
  const three = state.many === 3, cols = wanted(), rs = cols.map(c => result(c.m, c.g)), ready = rs.every(Boolean);
  const head = cols.map(c => `<th scope="col">${three ? `<button data-act="grip" data-v="${c.g}"><span class="pic" ${shots.grips[c.g] ? `style="background-image:url(${shots.grips[c.g]})"` : ''}></span>${GRIP[c.g].name}</button>` : MICE[c.m].short}</th>`).join('');
  const rows = ready ? PARTS.map(f => { const s = rs.map((r, i) => [r.parts[f].state, Say.part(f, r.parts[f], cols[i].g)]), differ = new Set(s.map(x => x[1].tag || x[1].label)).size > 1; return `<tr class="${differ ? 'diff' : ''}"><td>${NAME[f]}</td>${s.map(([k, w]) => `<td><span class="cell ${k}">${w.tag || w.label}</span></td>`).join('')}</tr>`; }).join('') : '';
  let words = ''; if (ready && !three) { const c = Say.change(rs[0], rs[1], state.grip), up = c.find(x => x.by > 0), down = c.find(x => x.by < 0), b = MICE[cols[1].m].short; words = !c.length ? `สองรุ่นนี้ให้ผลเหมือนกันกับมือนี้ในท่า ${GRIP[state.grip].name}` : [up && `${b} ดีกว่าตรง${NAME[up.part]}: ${up.text}`, down && `แต่ด้อยกว่าตรง${NAME[down.part]}: ${down.text}`].filter(Boolean).join(' '); if (words.startsWith('แต่')) words = `${b} ${words.slice(3)}`; }
  if (ready && three) { const top = cols.reduce((a, c) => result(c.m, c.g).score > result(a.m, a.g).score ? c : a); words = `กับ ${MICE[state.mouse].name} มือนี้ลงตัวที่สุดในท่า ${GRIP[top.g].name} กดชื่อท่าเพื่อดูใกล้ ๆ`; }
  const tiles = three ? '' : `<div class="tiles" role="group" aria-label="เทียบกับรุ่นไหน">${MICE.map((m, i) => { const r = result(i); return i === state.mouse ? '' : `<button data-act="against" data-v="${i}" ${on(i === state.other)}><span class="pic" ${picture(i)}></span><b>${m.short}</b><small>${r ? `พอดี ${score(r)}` : '…'}</small></button>`; }).join('')}</div>`;
  return `<section class="card grow"><h2>${three ? 'สามท่า เมาส์ตัวเดียวกัน' : `เทียบ ${MICE[state.mouse].short} กับ…`}</h2>${tiles}<p class="lead" ${three ? '' : 'style="margin-top:12px"'}>${words}</p>
    <table class="versus"><thead><tr><th scope="col"><span class="sr">ส่วนของมือ</span></th>${head}</tr></thead><tbody>${rows}<tr><td>พอดี</td>${rs.map(r => `<td><b>${r ? score(r) : '…'}</b></td>`).join('')}</tr></tbody></table></section>
  ${privacy()}<div class="foot ${three ? '' : 'two'}">${three ? '' : `<button class="main" data-act="take">ใช้ ${MICE[state.other].short} แทน</button>`}<button class="plain" data-act="single">${three ? 'กลับไปดูทีละท่า' : 'เลิกเทียบ'}</button></div>`;
}

// ---- sliders: the picture stretches while one pulls, the real hand is built when one lets go
let sliding = 0;
function fillSliders(h = state.hand) { for (const k of ['length', 'width']) { const s = $(`#s-${k}`); if (!s) return; const v = Math.round(h[k]); if (+s.value !== v) s.value = v; s.style.setProperty('--at', `${(v - RANGE[k][0]) / (RANGE[k][1] - RANGE[k][0]) * 100}%`); $(`#o-${k}`).textContent = `${cm(v)} ซม.`; } }
let later;
function resize(k, v) {
  const h = state.hand = {...state.hand, kind: 'typed', name: '', values: null, [k]: Math.min(RANGE[k][1], Math.max(RANGE[k][0], v))}; fillSliders(h); for (const b of side.querySelectorAll('[data-act=sample]')) b.setAttribute('aria-pressed', 'false');
  const l = looks.hand; if (l && l.q && rig) { l.stretch = [h.width / rig.width, h.width / rig.width, h.length / rig.length]; l.pose(l.q, l.arm); layMarks(); stage.ask(); }
  clearTimeout(later); later = setTimeout(() => { sliding = 0; useHand(h); }, 420);
}
root.addEventListener('input', e => { if (e.target.type === 'range') { sliding = 1; resize(e.target.id.slice(2), +e.target.value); } });

// ---- what is on the stage
const wanted = () => state.many === 3 ? GRIPS.map(g => ({m: state.mouse, g})) : state.many === 2 && state.other != null ? [{m: state.mouse, g: state.grip}, {m: state.other, g: state.grip}] : [{m: state.mouse, g: state.grip}];
const smooth = t => t * t * (3 - 2 * t);
function glide(look, to, {ms = 480, lift = 0, middle = null, after = null} = {}) {
  const from = [...look.q], a0 = look.arm, a1 = Grip.armOf(rig, to); look.goal = to;
  if (calm.matches || state.step !== 'try') { if (middle) middle(); look.pose(to, a1); if (after) after(); stage.ask(); return; }
  look.motion = {t: 0, ms, done: after, step: t => { if (middle && t >= 0.5) { middle(); middle = null; } const e = smooth(t), q = from.map((v, i) => v + (to[i] - v) * e); q[1] += lift * Math.sin(Math.PI * e); look.pose(q, a0.map((v, i) => v + (a1[i] - v) * e)); spots(look); }}; stage.ask();
}
// orange fingertips where something does not fit
function spots(look) {
  const r = look.r, U = look.extra.uSpot.value, C = look.extra.uSpotColor.value; look.extra.uFocus.value = look === looks.a && state.many === 1 && state.part ? state.part === 'palm' ? 5 : PARTS.indexOf(state.part) : -1;
  PARTS.forEach((f, i) => { const p = r && r.parts[f], a = look.anchors[i], show = p && !state.print && (p.state !== 'good' || state.part === f && state.many === 1); U[i].set(...a.at, show ? (f === 'palm' ? 23 : a.r * 1.75) : 0); C[i].set(p && p.state === 'good' ? 0x19c08e : p && p.state === 'near' ? 0xffb23c : 0xff9410); });
}
let scene = '';                                              // what the camera was last set up for
function refresh() {
  if (!stage || host.hidden) return; const t = state.step;
  if (t === 'hand' || t === 'mouse') {
    const l = t === 'hand' ? looks.hand : looks.pick, q = [...HandSkin.FLAT], m = MICE[state.mouse]; l.table = true;
    if (t === 'mouse' && l.m !== state.mouse) { l.setMouse(stage.mouse(state.mouse), null); l.m = state.mouse; }
    if (rig && skins.flat) {
      const thick = rig.thick; if (t === 'hand') { q[5] = 180; q[1] = thick / 2 + 5; q[2] = -0.5 * rig.length; } else { q[0] = -(m.size[1] / 2 + 0.7 * rig.width + 12); [22, 10, 62, -6].forEach((v, k) => { q[Grip.AT.thumb + k] = v; }); q[1] = thick / 2 + 6; q[2] = -0.47 * rig.length; q[4] = 3; }
      l.rig = rig; l.wear(skins.flat); l.old = false; l.extra.uSoft.value = 0; l.extra.uLines.value = t === 'hand' ? 1 : 0; l.setTone(state.tone); if (t === 'hand' && !sliding) l.stretch = null; l.pose(q, [q[3], q[4], q[5]]); l.hand.visible = true; l.extra.uSpot.value.forEach(s => { s.w = 0; });
    } else if (l.hand && l.old && t !== 'hand') l.hand.visible = false;
    l.more = t === 'hand' ? [[0.62 * 85 + 14, 8, 0], [-60, 8, 0]] : [[m.size[1] / 2 + 12, 0, 0], [0, 0, -m.size[0] / 2 - 12]];
    stage.stacked = true; stage.inset = [18, 14, 16, 14]; const key = `${t}${l.hand && l.hand.visible ? 1 : 0}`;
    if (stage.looks[0] !== l || stage.looks.length > 1) stage.show([l]); if (scene !== key) { stage.view(t === 'hand' ? [0, 1, -0.03] : [0, 1, -0.34], 1, scene.startsWith(t) ? 350 : 0); scene = key; } stage.ask();
  } else {
    const list = wanted(), pool = [looks.a, looks.b, looks.c], skin = rig && skins.half; let fresh = false;
    list.forEach((w, i) => {
      const l = pool[i], field = fields.get(w.m), r = result(w.m, w.g); fieldOf(w.m); if (!field) return;
      const put = () => { l.setMouse(stage.mouse(w.m), field); l.m = w.m; l.key = null; l.setPrint(state.print ? 1 : 0); };
      if (skin && r) {
        const first = !l.q || l.old || !l.hand, t = i === 0 && state.many === 1 && state.press && r.parts[state.part] && r.parts[state.part].reach && r.parts[state.part].reach[state.press]; l.rig = rig; l.wear(skin); l.hand.visible = true; l.setTone(state.tone);
        let q = r.q; if (t) { q = [...t.q]; if (state.press === 'left') q[Grip.AT.index + 1] += 2.4; if (state.press === 'right') q[Grip.AT.middle + 1] += 2.4; }
        l.r = r; const goal = JSON.stringify(q);
        if (first) { if (l.m !== w.m) put(); l.old = false; l.motion = null; l.pose(q); l.goalKey = goal; spots(l); fresh = true; }
        else if (l.m !== w.m) { l.goalKey = goal; glide(l, q, {ms: 760, lift: 20, middle: put}); fresh = true; }
        else if (l.goalKey !== goal) { l.goalKey = goal; const key = t && t.ok ? state.press : null, up = l.key; if (up) l.push(up, 0); l.key = key; glide(l, q, {ms: state.press || up ? 340 : 480, after: () => { if (key && l.key === key) { l.push(key, 1); stage.ask(); } }}); }
        else spots(l);
        // the picture must not jump between grips: all three count for how far away the camera stands
        const all = results.get(w.m); l.more = GRIPS.flatMap(g => { const v = Grip.place(rig, all[g].q); return [...PARTS.slice(0, 5).flatMap(f => [Grip.tipOf(rig, v, f), Grip.on(v.bones[f][1], 0, 9, 0)]), Grip.inWorld(v, [0, 16, -26]), Grip.inWorld(v, [-0.5 * rig.width, 0, 0.6 * rig.reach])]; });
        if (state.print) touch(l, w, q);
      } else { if (l.m !== w.m) { put(); fresh = true; } if (l.hand) l.hand.visible = false; l.r = null; l.more = [[0, 78, -40], [0, 20, -130]]; }
    });
    const active = pool.slice(0, list.length).filter((l, i) => l.m != null); if (!active.length) return;
    stage.stacked = phone.matches || list.length === 2 || stage.width / stage.height < 1.9; stage.inset = list.length > 1 ? (phone.matches ? [50, 0, 4, 0] : [0, 0, 0, 0]) : phone.matches ? [50, 8, 48, 8] : [66, 20, 62, 20]; stage.gap = phone.matches ? [24, 10, 4, 10] : stage.stacked ? [14, 10, 14, 10] : [64, 10, 60, 10];
    const key = `try${list.length}${stage.stacked}`, changed = stage.looks.length !== active.length || active.some((l, i) => stage.looks[i] !== l);
    if (changed) stage.show(active); if (!scene.startsWith('try')) { stage.view('start', 1, 0); scene = key; } else if (changed || fresh || scene !== key) { scene = key; stage.frame(!changed); } else stage.ask();
    photos();
  }
  stage.canvas.dataset.ready = t === 'try' ? (looks.a.r ? `${state.grip}:${state.mouse}` : '') : skins.flat ? t : ''; layMarks(); paintWaiting();
}
async function touch(l, w, q) { const key = JSON.stringify([version, w, q]); if (l.touchKey === key) return; l.touchKey = key; const a = await skinner.ask('touch', {mouse: w.m, q}).catch(() => null); if (a && l.touchKey === key && l.m === w.m) { l.setTouch(a.touch); stage.ask(); } }

// small pictures for the buttons, from the same 3D things
let photoTimer;
function photos() {
  clearTimeout(photoTimer); photoTimer = setTimeout(() => {
    const s = looks.shot, all = results.get(state.mouse); if (stage.looks.some(l => l.motion)) return photos(); if (!skins.half || !all || !fields.get(state.mouse) || GRIPS.every(g => shots.grips[g])) return;
    s.setMouse(stage.mouse(state.mouse), fields.get(state.mouse)); s.rig = rig; s.wear(skins.half); s.hand.visible = true; s.under.visible = false;
    for (const g of GRIPS) { s.pose(all[g].q); shots.grips[g] = stage.photo(s, [1, 0.24, 0.32], 240, 150); }
    s.hand.visible = false; paintGrips(); if (state.many === 3) paintSide();
  }, 260);
}
function mousePhotos() { const s = looks.shot; if (s.hand) s.hand.visible = false; MICE.forEach((_, i) => { s.setMouse(stage.mouse(i), null); shots.mice[i] = stage.photo(s, [0.85, 0.62, 0.8], 300, 216); }); paintSide(); }

// ---- marks on the picture: dots to press, words, sizes, the way a finger is short of
let marked = '';
const saying = (f, p) => { const s = Say.part(f, p, state.grip); return s.long || s.tag; };
function layMarks() {
  const list = state.step === 'try' ? stage.looks : [], many = list.length > 1, r = looks.a.r, worst = r && PARTS.find(f => r.parts[f].state === 'off') || r && PARTS.find(f => r.parts[f].state === 'near');
  let html = '';
  if (state.step === 'try') list.forEach((l, i) => {
    if (l.r && l.hand && l.hand.visible) for (const f of PARTS) { const p = l.r.parts[f]; html += `<button class="dot ${p.state} ${many ? 'small' : ''} ${state.part === f && !many ? 'on' : ''} ${state.part && state.part !== f && !many ? 'mute' : ''}" data-act="${many ? 'dot' : 'part'}" data-v="${f}" data-i="${i}" tabindex="-1" ${many ? 'aria-hidden="true"' : ''} aria-label="${NAME[f]}: ${Say.part(f, p, state.grip).label}"></button>`; }
    if (many) { const w = wanted()[i]; html += `<button class="name" data-i="${i}" data-act="${state.many === 3 ? 'grip' : i ? 'take' : 'single'}" ${state.many === 3 ? `data-v="${w.g}"` : ''}><i class="${l.r && (l.r.off || l.r.good < 5) ? 'warn' : ''}">${l.r ? score(l.r) : '…'}</i>${state.many === 3 ? GRIP[w.g].name : MICE[w.m].name}</button>`; }
    else if (l.r) for (const f of PARTS) { const p = l.r.parts[f], t = f === state.part && state.press && p.reach ? p.reach[state.press] : null, words = t ? (t.ok ? `กด${KEY[state.press]}ถึง` : `ขาด ${Math.max(1, Math.round(t.miss))} มม.`) : f === state.part ? saying(f, p) || 'พอดี' : !state.part && (f === worst || !phone.matches) ? saying(f, p) : ''; if (words) html += `<span class="tag ${t ? (t.ok ? 'good' : '') : p.state === 'good' ? 'good' : ''}" data-f="${f}">${words}</span>`; }
  });
  if (state.step === 'hand') html = `<span class="size" data-s="length">${cm(state.hand.length)} ซม.</span><span class="size" data-s="width">${cm(state.hand.width)} ซม.</span>`;
  if (state.step === 'mouse') { const m = MICE[state.mouse]; html = `<span class="size" data-s="ml">${num(m.size[0])} <small>มม.</small></span><span class="size" data-s="mw">${num(m.size[1])} <small>มม.</small></span>`; }
  if (state.step === 'try' && !state.turned && list.length === 1 && list[0].r) html += `<span class="hint">${ic('compare')}ลากเพื่อหมุนดูรอบมือ</span>`;
  if (html !== marked) { marked = html; marks.innerHTML = html; } placeMarks();
}
const line = (a, b, extra = '') => `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" ${extra}/>`;
function placeMarks() {
  if (!stage || !stage.looks.length) return; let svg = ''; const put = (el, x, y) => { el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; }, cells = stage.cells();
  if (state.step === 'try') {
    const at = {}; for (const el of marks.querySelectorAll('.dot')) { const i = +el.dataset.i, l = stage.looks[i]; if (!l || !l.anchors) continue; const k = PARTS.indexOf(el.dataset.v), a = l.anchors[k], p = stage.project(i, a.at, a.r + (k === 5 ? 2 : 0.5)); put(el, p.x, p.y); el.classList.toggle('behind', !p.seen && el.dataset.v !== state.part); if (i === 0) at[el.dataset.v] = p; }
    const taken = []; for (const el of marks.querySelectorAll('.tag')) { const p = at[el.dataset.f]; if (!p) continue; const w = el.offsetWidth, h = el.offsetHeight, top = phone.matches ? 54 : 66; let x = p.x - w / 2, y = p.y - h - 17; x = Math.min(stage.width - w - 8, Math.max(8, x)); if (y < top || el.dataset.f === 'thumb' && p.y + 17 + h < stage.height - 56) y = p.y + 17; while (taken.some(t => Math.abs(t[0] - x) < (t[2] + w) / 2 + 2 && Math.abs(t[1] - y) < h + 2)) y += h + 4; taken.push([x, y, w]); put(el, x, y); el.style.opacity = p.seen || state.part ? 1 : 0; }
    for (const el of marks.querySelectorAll('.name')) { const c = cells[+el.dataset.i]; put(el, c.x + (phone.matches ? 10 : 16), c.y + (phone.matches ? 6 : +el.dataset.i && stage.stacked ? 12 : 70)); }
    if (stage.looks.length > 1) cells.slice(1).forEach(c => { svg += stage.stacked ? line({x: 0, y: c.y}, {x: stage.width, y: c.y}, 'stroke="#ddd6f3" stroke-width="1.5"') : line({x: c.x, y: c.y}, {x: c.x, y: c.y + c.h}, 'stroke="#ddd6f3" stroke-width="1.5"'); });
    const l = looks.a, t = state.part && state.press && l.r && l.r.parts[state.part].reach && l.r.parts[state.part].reach[state.press]; if (t && !t.ok && t.pad && stage.looks.length === 1) { const a = stage.project(0, t.pad, 0), b = stage.project(0, t.at, 0); svg += line(a, b, 'stroke="#fff" stroke-width="6" stroke-linecap="round"') + line(a, b, 'stroke="#f08312" stroke-width="3" stroke-dasharray="1 6" stroke-linecap="round"') + `<circle cx="${b.x}" cy="${b.y}" r="9" fill="#f0831233" stroke="#f08312" stroke-width="2.500"/>`; }
  } else {
    const l = stage.looks[0], pale = 'stroke="#8f76ee" stroke-width="1.600"', ends = p => `<circle cx="${p.x}" cy="${p.y}" r="3.500" fill="#fff" stroke="#6a45ea" stroke-width="2"/>`, span = (name, a, b) => { const A = stage.project(0, a), B = stage.project(0, b), el = marks.querySelector(`[data-s=${name}]`); svg += line(A, B, pale) + ends(A) + ends(B); const k = name === 'length' ? 0.24 : 0.5; if (el) put(el, A.x + (B.x - A.x) * k - el.offsetWidth / 2, A.y + (B.y - A.y) * k - el.offsetHeight / 2); };
    if (state.step === 'hand' && l.world && l.hand && l.hand.visible) { const k = l.stretch || [1, 1, 1], at = (x, y, z) => { const p = Grip.inWorld(l.world, [x, y, z]); return [p[0] * k[0], p[1], p[2] * k[2]]; }, tip = Grip.tipOf(rig, l.world, 'middle')[2] - l.q[2], out = -0.72 * rig.width, y = -rig.thick / 2; span('length', at(out, y, 0), at(out, y, tip)); const knuckles = 0.9 * rig.reach; span('width', at(-0.565 * rig.width, y - 3, knuckles - 5), at(0.425 * rig.width, y - 3, knuckles + 6)); }
    for (const el of marks.querySelectorAll('[data-s=length],[data-s=width]')) el.hidden = !(l.world && l.hand && l.hand.visible);
    if (state.step === 'mouse') { const [L, W] = MICE[state.mouse].size, x = W / 2 + 11, z = -L / 2 - 10; span('ml', [x, 0, -L / 2], [x, 0, L / 2]); span('mw', [-W / 2, 0, z], [W / 2, 0, z]); }
  }
  lines.innerHTML = svg;
}

// ---- what the buttons do
const routes = {hand: '#hand', mouse: '#mouse', try: '#try'};
function set(change) { Object.assign(state, change); keep(); paintAll(); refresh(); }
const VIEW_OF = {thumb: [1, 0.2, 0.34], index: [0.62, 0.7, 0.85], middle: [0.05, 0.85, 1], ring: [-1, 0.42, 0.5], little: [-1, 0.32, 0.18], palm: [0.75, 0.42, -0.55]};
const say = text => { live.textContent = ''; setTimeout(() => { live.textContent = text; }, 60); };
const actions = {
  go(step) { if (state.full) state.full = false; if (location.hash === routes[step]) route(); else location.hash = routes[step]; },
  help: () => dialog('ลองจับเมาส์ก่อนซื้อ ใน 3 ขั้น', `<ol><li><b>มือของฉัน</b> เลือกมือตัวอย่างหรือปรับความยาวกับความกว้างให้ตรงมือคุณ ถ้าเคยสแกนมือไว้ เปิดไฟล์นั้นได้</li><li><b>เลือกเมาส์</b> ดูขนาดจริงเทียบกับมือ</li><li><b>ลองจับ</b> สลับสามท่าใต้ภาพ ลากเพื่อหมุน กดจุดบนนิ้วเพื่อดูว่าพอดีไหม แล้วกด “ลองกดปุ่ม” ให้นิ้วขยับไปกดจริง</li></ol><p>จุดเขียวคือพอดี จุดส้มคือส่วนที่ต้องเอื้อมหรือยังไม่ลงตัว</p><button class="main" data-act="shut">เข้าใจแล้ว</button>`),
  truth: () => dialog('ตัวเลขมาจากไหน', `<div class="truth"><span class="yes">${ic('check')}</span><span><b>มือ</b> ปั้นจากความยาวและความกว้างที่เลือก หรือจากค่าที่สแกน ถ้าไม่ได้สแกน ขนาดนิ้วประมาณจากสัดส่วนมือทั่วไป</span><span class="yes">${ic('check')}</span><span><b>ขนาดเมาส์</b> ยาว กว้าง สูง และน้ำหนัก จากเว็บผู้ผลิต รีวิว และร้านค้า: ${MICE.filter((m, i) => MICE.findIndex(x => x.source === m.source) === i).map(m => `<a class="link" href="${m.source}" target="_blank" rel="noopener">${new URL(m.source).hostname.replace('www.', '')}</a>`).join(' · ')}</span><span class="yes">${ic('check')}</span><span><b>ท่าจับและระยะ</b> คำนวณจากมือและเมาส์ที่เลือกทุกครั้ง ไม่ได้เขียนไว้ล่วงหน้า</span><span class="no">${ic('info')}</span><span><b>ทรงเมาส์และตำแหน่งปุ่ม</b> ยังเป็นทรงชั่วคราวที่วาดตามขนาดจริง รอโมเดลจริงของแต่ละรุ่น</span><span class="no">${ic('info')}</span><span><b>เกณฑ์ “พอดี”</b> เป็นร่างแรก ยังไม่ได้เทียบกับคนจับเมาส์จริง ใช้ดูความต่างระหว่างรุ่นและท่าได้ แต่อย่าเพิ่งใช้ตัดสินใจซื้อ</span></div><button class="main" data-act="shut">เข้าใจแล้ว</button>`),
  which: () => ask(1),
  answer(v) { if (v === 'touch') ask(2); else { sheet.close(); actions.grip(v); } },
  shut: () => sheet.close(),
  sample(id) { const s = SAMPLES.find(x => x.id === id); state.hand = {kind: 'sample', ...s}; paintSide(); useHand(state.hand); },
  nudge(v) { const [k, d] = v.split(':'); resize(k, Math.round(state.hand[k]) + +d); },
  open: () => $('input[type=file]').click(),
  forget() { try { for (const k of ['fit-hand', 'hand']) sessionStorage.removeItem(k); } catch { /* none */ } window.__result = null; mine = null; native('forget'); actions.sample('m'); },
  scan: () => native('scan'),
  photos: () => native('photos'),
  mine() { state.hand = mine; useHand(mine); },
  aside: () => actions.sample('m'),
  mouse(i) { set({mouse: +i, part: null, press: null}); },
  grip(g) { native('tap'); set({grip: g, many: state.many === 3 ? 1 : state.many, part: state.part, press: null}); const r = result(); if (r) say(`ท่า ${GRIP[g].name} ${Say.headline(r)}`); },
  three() { set({many: state.many === 3 ? 1 : 3, part: null, press: null}); },
  compare() { const best = bestMouse(state.grip); set({many: 2, other: best != null && best !== state.mouse ? best : MICE.findIndex((_, i) => i !== state.mouse), part: null, press: null}); },
  against(i) { set({many: 2, other: +i, part: null, press: null}); },
  single() { set({many: 1, other: null}); },
  take() { set({mouse: state.other, many: 1, other: null}); },
  part(f) { const open = state.part !== f; set({part: open ? f : null, press: null, turned: true}); if (open) { stage.view(VIEW_OF[f]); const r = result(); if (r) say(`${NAME[f]} ${Say.part(f, r.parts[f], state.grip).note}`); } },
  dot() { /* in a comparison the dots only show */ },
  press(k) { native('tap'); set({press: state.press === k ? null : k}); if (state.press && (k === 'front' || k === 'back')) stage.view([1, 0.24, 0.3]); },
  print(v) { set({print: !!v, part: null, press: null}); for (const l of [looks.a, looks.b, looks.c]) { l.setPrint(v ? 1 : 0); if (l.anchors) spots(l); } stage.ask(); },
  tone() { set({tone: !state.tone}); shots.grips = {}; looks.shot.setTone(state.tone); photos(); },
  view(v) { state.turned = true; stage.view(v); layMarks(); },
  zoom(k) { stage.zoomBy(+k); },
  reset() { if (state.step === 'try') { set({part: null, press: null}); stage.view('start'); } else { scene = ''; refresh(); } },
  full() { set({full: !state.full}); document.body.style.overflow = state.full ? 'hidden' : ''; requestAnimationFrame(() => stage.resize()); },
};
function dialog(title, body) { sheet.innerHTML = `<div class="sheet"><header><h2>${title}</h2><button class="tool" data-act="shut" aria-label="ปิด">${ic('close')}</button></header>${body}</div>`; if (!sheet.open) sheet.showModal(); }
// which grip is mine? two questions about what one can feel, no names needed
function ask(n) {
  const row = (v, pic, title, text) => `<button data-act="answer" data-v="${v}"><span class="pic" ${shots.grips[pic] ? `style="background-image:url(${shots.grips[pic]})"` : ''}></span><span><b>${title}</b><small>${text}</small></span></button>`;
  if (n === 1) dialog('ตอนจับเมาส์ ฝ่ามือแตะเมาส์ไหม', `<p>ลองวางมือบนเมาส์ตามที่ถนัด แล้วสังเกตดู</p><div class="which">${row('touch', 'palm', 'แตะ', 'กลางฝ่ามือหรือท้ายฝ่ามือวางอยู่บนเมาส์')}${row('fingertip', 'fingertip', 'แทบไม่แตะ', 'มีแค่ปลายนิ้วที่โดนเมาส์')}</div>`);
  else dialog('แล้วนิ้วชี้กับนิ้วกลางล่ะ', `<div class="which">${row('palm', 'palm', 'วางราบไปตามปุ่ม', 'นิ้วเกือบเหยียดตรง')}${row('claw', 'claw', 'งอโก่งขึ้น', 'กดปุ่มด้วยปลายนิ้ว โคนนิ้วยกสูง')}</div>`);
}
root.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && Object.hasOwn(actions, b.dataset.act)) { actions[b.dataset.act](b.dataset.v); return; } if (e.target === sheet) sheet.close(); const link = inApp && e.target.closest('a[target]'); if (link) { e.preventDefault(); native('open', {url: link.href}); } });
$('input[type=file]').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try { const v = JSON.parse(await file.text()); if (!v || !v.summary) throw 0; if (await useHand({kind: 'file', values: {summary: v.summary, shape: v.shape || {}}})) paintAll(); } catch { trouble = 'อ่านไฟล์นี้ไม่ได้ ต้องเป็นไฟล์ .json ของค่ามือจากแอป HandMatch'; busy = false; paintSide(); }
});
root.addEventListener('keydown', e => {
  if (e.key === 'Escape' && state.full && !sheet.open) actions.full();
  const turn = e.target === $('canvas') && {ArrowLeft: [-0.16, 0], ArrowRight: [0.16, 0], ArrowUp: [0, 0.13], ArrowDown: [0, -0.13]}[e.key]; if (turn) { e.preventDefault(); stage.turnBy(...turn); } else if (e.target === $('canvas') && (e.key === '+' || e.key === '=' || e.key === '-')) stage.zoomBy(e.key === '-' ? 0.87 : 1.15);
});

// ---- the address decides: the three steps here, the measuring pages next to them
function route() {
  const h = location.hash, tools = !alone && ['#measure', '#manual', '#guide', '#out', '#to3d'].includes(h); host.hidden = tools; if (!alone) measuring.hidden = !tools; sheet.close(); document.body.style.overflow = '';
  if (h !== '#guide') { const g = document.getElementById('guide'); if (g && g.open) g.close(); }
  if (tools) { document.title = 'วัดขนาดมือ · HandMatch'; if (h === '#manual') document.getElementById('manual').scrollIntoView({block: 'center'}); else if (h === '#measure') scrollTo(0, 0); return; }
  if (h === '#my-mouse') { try { const v = JSON.parse(sessionStorage.getItem('fit-hand')); if (v && v.values && v.values.summary) { state.hand = {kind: 'file', length: 185, width: 85, values: v.values}; if (stage) useHand(state.hand); } } catch { /* nothing was handed over */ } history.replaceState(null, '', '#mouse'); }
  const step = {'#hand': 'hand', '#mouse': 'mouse', '#my-mouse': 'mouse', '#try': 'try', '#grip': 'try', '#result': 'try'}[h] || 'hand', moved = step !== state.step; Object.assign(state, {step, part: null, press: null, many: 1, other: null, print: false, full: false});
  for (const l of [looks.a, looks.b, looks.c]) if (l) l.setPrint(0); document.title = `${STEP_NAME[step]} · HandMatch`; keep(); paintAll(); if (moved) { side.scrollTop = 0; scrollTo(0, 0); } if (stage) { stage.resize(); refresh(); }
}
// the app measured a hand, or kept one from last time
let mine = null;
async function handFromApp() {
  try { const v = await (await fetch('scan/hand.json')).json(); if (!v || !v.summary) return false; mine = {kind: 'file', length: 185, width: 85, saved: v.saved, fingersSeen: !!v.fingers, values: {summary: v.summary, shape: v.shape || {}}}; state.hand = mine; useHand(mine); return Date.now() - (v.saved || 0) < 40000; } catch { return false; }
}
window.__fitHand = async () => { if (await handFromApp()) actions.go('mouse'); };      // called by the app after a measurement
addEventListener('hashchange', route); phone.addEventListener('change', () => { marked = ''; scene = scene.startsWith('try') ? 'try' : ''; paintAll(); refresh(); });
// from the results of a scan or the typed sizes on the same page
document.addEventListener('click', e => { if (!e.target.closest || !e.target.closest('[data-try-mouse]')) return; e.preventDefault(); const r = window.__result; if (!r) return; try { sessionStorage.setItem('fit-hand', JSON.stringify({values: {summary: r.summary, shape: r.shape}})); } catch { /* storage off: goes over in memory */ } state.hand = {kind: 'file', length: 185, width: 85, values: {summary: r.summary, shape: r.shape}}; useHand(state.hand); location.hash = '#mouse'; });

paintAll();
try {
  stage = new Stage($('canvas')); for (const k of ['hand', 'pick', 'a', 'b', 'c', 'shot']) looks[k] = stage.look();
  stage.after.push(placeMarks); stage.canvas.addEventListener('turned', () => { if (!state.turned && state.step === 'try') { state.turned = true; keep(); layMarks(); } });
  new ResizeObserver(() => { if (state.step === 'try' && stage.looks.length) refresh(); }).observe($('canvas'));
  solver = new Helper(); skinner = new Helper(); route(); if (inApp) handFromApp().then(just => { if (!mine) useHand(state.hand); else if (just) actions.go('mouse'); }); else useHand(state.hand); setTimeout(mousePhotos, 60);
} catch (e) { console.error(e); busy = false; trouble = 'เครื่องนี้เปิดภาพ 3 มิติไม่ได้ ลองเปิดด้วย Chrome หรือ Safari รุ่นล่าสุด'; paintWaiting(); }
window.__fit = {state, looks, results, get stage() { return stage; }, get rig() { return rig; }};      // for tests/test_fit.py

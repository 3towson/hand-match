// The page hand3d.html: shows the hand of web/hand3d/hand3d.js with three.js, and its sizes next to the values that went in.
// Values come from the measuring page (sessionStorage 'hand', same browser tab only), from a file, or start as a typical hand.
// In the app (tools/make_engine.py builds ios/HandMatchDev/hand3d.html from this page, <body data-app>) they are those of
// the scan that is open: scan/hand.json, written with its result (web/measure/engine_main.js).
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';

const TYPICAL = {hand_length: 185, hand_width: 85};            // the examples of the form on index.html, nobody's hand
const inApp = 'app' in document.body.dataset;
let values, hand, typed = null;                                // typed: hand length and width, when that is all we have

// ---- the picture
const canvas = $('view'), renderer = new THREE.WebGLRenderer({canvas, antialias: true}), scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, 10, 3000), turning = new OrbitControls(camera, canvas), middle = new THREE.Vector3(8, 0, 78);
const skin = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({color: 0xdba888, roughness: 0.66, envMapIntensity: 0.6, transparent: true}));
applyHandSkin(skin);
const lamp = new THREE.DirectionalLight(0xfffaf5, 1.9), grid = new THREE.GridHelper(300, 30, 0x4c8a74, 0x2c5c4c), about = new THREE.Object3D();
const floor = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.ShadowMaterial({opacity: 0.38}));      // only the hand's shadow on the table
renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setClearColor(inApp ? 0x0f3329 : 0xf7f6ff);
if (!inApp) {
  grid.material.transparent = true;
  grid.material.opacity = 0.10;
  floor.material.opacity = 0.16;
}
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NeutralToneMapping;
about.position.copy(middle); floor.rotation.x = -Math.PI / 2; floor.position.z = grid.position.z = 80; floor.receiveShadow = skin.castShadow = skin.receiveShadow = lamp.castShadow = true;
lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.radius = 7; lamp.shadow.intensity = 0.65; lamp.shadow.normalBias = 2.2; lamp.shadow.bias = -0.0004; Object.assign(lamp.shadow.camera, {left: -150, right: 150, top: 150, bottom: -150, near: 10, far: 1700});
scene.add(skin, grid, floor, about, new THREE.HemisphereLight(0xffffff, 0xb0a49c, 0.35), camera); camera.add(lamp); lamp.position.set(-150, 220, 120); lamp.target = about;
{ // a room to reflect: a pale ceiling with two lights, a darker floor; it turns with the camera, as the lamp does, so that palm and back are lit alike
  const room = new THREE.Scene(), box = (c, k, w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({color: new THREE.Color(c).multiplyScalar(k), side: THREE.BackSide})); m.position.set(x, y, z); room.add(m); return m; };
  box(0xa8acb0, 0.62, 20, 14, 20, 0, 0, 0); for (const [x, z, k] of [[-5, 4, 8], [6, -3, 4]]) box(0xffffff, k, 5, 0.4, 7, x, 6, z).material.side = THREE.DoubleSide; box(0x8a8078, 0.45, 19, 0.4, 19, 0, -6.5, 0).material.side = THREE.DoubleSide;
  const make = new THREE.PMREMGenerator(renderer); scene.environment = make.fromScene(room, 0.03).texture; make.dispose();
}
turning.enablePan = false; turning.minDistance = 120; turning.maxDistance = 1200;
const draw = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); floor.visible = grid.visible = camera.position.y > grid.position.y; scene.environmentRotation.copy(camera.rotation); renderer.render(scene, camera); };
turning.addEventListener('change', draw); new ResizeObserver(draw).observe(canvas);
const VIEWS = {back: [0, 1, -0.001], palm: [0, -1, 0.001], thumb: [1, 0.12, 0], little: [-1, 0.12, 0], start: [0.55, 0.75, -0.6]};
function look(name, far = 510 * Math.max(1, 0.95 / camera.aspect), at = middle) { turning.target.set(...at); camera.position.set(...(VIEWS[name] || name)).normalize().multiplyScalar(far).add(turning.target); turning.update(); draw(); }

// ---- hand and table
const bent = () => Hand3D.curl(hand, $('bend').value / 100), calm = matchMedia('(prefers-reduced-motion: reduce)');
// The surface is exact for one pose and takes a while to make. On the way to another pose the graphics card moves the one there is with its bones (web/fit/skin.js, as in the
// try-on), and the exact one takes its place when the fingers stand still.
const bones = Array.from({length: HandSkin.COUNT}, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; });
let rig, at = null, palmLow = 0, ride = 0;
skin.frustumCulled = skin.visible = false;                     // the page is drawn before there is a hand
const placed = q => { const w = Grip.place(rig, q), out = [new THREE.Matrix4(), new THREE.Matrix4()]; for (const f of Grip.ALL) for (const b of w.bones[f]) out.push(new THREE.Matrix4().set(b.s[0], b.u[0], b.d[0], b.o[0], b.s[1], b.u[1], b.d[1], b.o[1], b.s[2], b.u[2], b.d[2], b.o[2], 0, 0, 0, 1)); return {w, out}; };
function ground(y) { grid.position.y = y - 1; floor.position.y = y - 1.2; }
function show(step) {
  const ps = bent(), m = Hand3D.surface(hand, ps, step), g = new THREE.BufferGeometry(), q = HandSkin.numbers(ps), t = HandSkin.tie(rig, q, m, step), P = m.positions;
  for (const [name, a, n] of [['position', P, 3], ['normal', m.normals, 3], ['folds', m.folds, 4], ['open', m.open, 1], ['skinIndex', t.skinIndex, 4], ['skinWeight', t.skinWeight, 4]]) g.setAttribute(name, new THREE.BufferAttribute(a, n));
  g.setIndex(new THREE.BufferAttribute(m.index, 1)); skin.geometry.dispose(); skin.geometry = g; skin.visible = true; g.computeBoundingBox();
  const now = placed(q).out; now.forEach((a, i) => bones[i].matrixWorld.copy(a)); skin.bind(new THREE.Skeleton(bones, now.map(a => a.clone().invert())), new THREE.Matrix4());
  palmLow = 0; for (let i = 0; i < P.length / 3; i++) if (t.skinIndex[4 * i] === 0 && P[3 * i + 1] < palmLow) palmLow = P[3 * i + 1];
  at = $('bend').value / 100; ground(g.boundingBox.min.y); draw();
}
function move(b) {
  const {w, out} = placed(HandSkin.numbers(Hand3D.curl(hand, b))); out.forEach((a, i) => bones[i].matrixWorld.copy(a)); skin.skeleton.update();
  let low = palmLow; for (const f of Grip.ALL) { const F = rig.fingers[f]; for (const [k, z] of [[1, F.len[1]], [2, F.len[2] - F.cap]]) low = Math.min(low, Grip.on(w.bones[f][k], 0, 0, z)[1] - F.thick * 0.55); }
  ground(low); draw();
}
// the hand opens or closes by itself: fast in the middle, as a hand does
function go(to) {
  const from = $('bend').value / 100, t0 = performance.now(), ms = 300 + 500 * Math.abs(to - from), mine = ++ride;
  const say = b => { $('bend').value = Math.round(100 * b); $('angle').value = $('bend').value + '%'; };
  if (calm.matches || from === to) { say(to); if (at !== to) show(1.6); return; }
  const step = now => { if (mine !== ride) return; const t = Math.min(1, Math.max(0, now - t0) / ms), b = from + (to - from) * t * t * t * (10 - 15 * t + 6 * t * t); say(b); move(b); if (t < 1) requestAnimationFrame(step); else { say(to); requestAnimationFrame(() => setTimeout(() => { if (mine === ride) show(1.6); })); } };
  requestAnimationFrame(step);
}
const F = f => hand.fingers[f];
const rows = () => [['hand_length', 'ความยาวมือ', hand.length, m => m.length], ['hand_width', 'ความกว้างมือ', hand.width, m => m.width], ['palm_thickness', 'ความหนาฝ่ามือ', hand.palm, m => m.palm, hand.from.palm, hand.palmTold],
  ...['thumb', 'index', 'middle', 'ring', 'little'].flatMap(f => [[f, TH[f]], [f + '_length', 'ยาว', F(f).len, m => m.fingers[f].length, hand.from[f].length, F(f).told.length],
    [f + '_width', 'กว้าง', Hand3D.read(F(f).w, F(f).mid), m => m.fingers[f].mid.width, hand.from[f].width, F(f).told.width], [f + '_thickness', 'หนา', Hand3D.read(F(f).t, F(f).mid), m => m.fingers[f].mid.thickness, hand.from[f].thickness, F(f).told.thickness],
    ...(hand.knuckles[f] && f !== 'middle' ? [[f + '_knuckle', 'โคนนิ้ว ห่างจากโคนนิ้วกลาง', Hand3D.knuckleGap(hand, f), m => m.fingers[f].knuckle, hand.from[f].knuckle]] : [])])];
// a measured value that cannot belong to this hand (Hand3D's BELIEVE): the table keeps it, the form does not follow it
const notFollowed = (used, told) => told != null && Math.abs(used - told) > 1;
function odd() {
  const name = {length: 'ความยาว', width: 'ความกว้าง', thickness: 'ความหนา'}, off = hand.eased.filter(e => Math.abs(e.used - e.measured) > 1).map(e => { const [f, what] = e.key.split('_'); return f === 'palm' ? 'ความหนาฝ่ามือ' : name[what] + TH[f]; });
  $('odd').textContent = off.length ? `${off.join(' · ')}: ค่าที่วัดได้ไม่เข้ากับส่วนอื่นของมือนี้ มือ 3D จึงปั้นตามส่วนที่วัดได้ดีแทน ตารางยังเป็นค่าที่วัดได้ · สแกนใหม่โดยกางนิ้วบนพื้นที่สีต่างจากผิว จะได้ทรงของมือนี้เอง` : '';
  $('odd').hidden = !off.length;
}
function table() {
  const sizes = Hand3D.measure(hand, Hand3D.surface(hand)), all = rows();
  $('sizes').innerHTML = all.map(([k, label, v, on, from, told]) => {
    if (v == null) return `<tr class="grp"><td colspan="4">${label}</td></tr>`;
    const x = on(sizes), d = Math.round((x - v) * 10) / 10, given = notFollowed(v, told) ? told : v;
    return `<tr data-key="${k}"><td>${label}${from === 'estimate' ? ' <span class="est">~</span>' : ''}</td><td><input type="number" inputmode="decimal" step="0.5" value="${given.toFixed(1)}" aria-label="${label}"></td><td class="v">${x.toFixed(1)}</td>${given !== v ? '<td class="v est">ไม่ตาม</td>' : `<td class="v ${Math.abs(d) <= 2 ? 'good' : 'bad'}">${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}</td>`}</tr>`;
  }).join('');
  odd();
  const guessed = ['index', 'middle', 'ring', 'little'].filter(f => hand.from[f].knuckle === 'estimate');
  const palmSeen = hand.from.outline === 'scan', where = !guessed.length ? (F('index').out == null ? 'โคนนิ้วอยู่ตามที่วัดจากภาพหลังมือ' : 'โคนนิ้วอยู่ตามที่เห็นในสแกนฝ่ามือ') : guessed.length < 4 ? `โคน${guessed.map(f => TH[f]).join(' ')}ไม่ได้วัด จึงวางตามสัดส่วนมือทั่วไป (~)`
    : 'โคนนิ้ววางตามสัดส่วนมือทั่วไป (~) เพราะค่านี้ไม่มีภาพหลังมือ';
  $('joints').textContent = `${where} · ${palmSeen ? 'ขอบฝ่ามือ ข้อมือ และความสูงของฝ่ามือมาจากสแกนนี้' : 'ขอบฝ่ามือและความสูงของฝ่ามือเป็นสัดส่วนมือทั่วไป (~)'} · ความโค้งของหลังมือ ความหนาข้อมือ และปุ่มกระดูกเป็นค่าทั่วไป ไม่ได้วัดจากมือนี้`;
  window.__hand = {values, hand, sizes, look, skin, rows: all.filter(r => r[2] != null).map(([k, , v, on, from]) => ({k, in: v, on: on(sizes), from}))};
}
function use(v, note) {
  const h = Hand3D.build(v);
  if (!h) { $('handErr').textContent = 'ไม่มีความยาวมือหรือความกว้างมือในค่านี้ จึงสร้างมือไม่ได้'; return false; }
  values = v; hand = h; rig = Grip.rig(h); ride++; $('handErr').textContent = '';
  if (note) $('whose').textContent = note;
  show(1.6); table();
  return true;
}
function manual(sizes, note) { const r = manualHand(sizes); if (r.errors) { $('handErr').textContent = Object.values(r.errors)[0]; return false; } typed = sizes; return use(r, note); }

$('sizes').addEventListener('change', e => {
  const key = e.target.closest('tr').dataset.key, mm = parseFloat(e.target.value), row = rows().find(r => r[0] === key), old = notFollowed(row[2], row[5]) ? row[5] : row[2];
  if (!(mm > old * 0.5 && mm < old * 1.6)) { $('handErr').textContent = 'ค่านี้ต่างจากเดิมมากเกินไป ใส่เป็นมิลลิเมตร'; e.target.value = old.toFixed(1); return; }
  const ok = typed && key.startsWith('hand_') ? manual({...typed, [key]: mm}) : (typed = null, use(Hand3D.change(values, hand, key, mm)));
  if (ok) { const box = $('sizes').querySelector(`tr[data-key="${key}"] input`); if (box) box.focus(); }
  else e.target.value = old.toFixed(1);
});
$('bend').addEventListener('input', () => { ride++; move($('bend').value / 100); });
$('bend').addEventListener('change', () => { ride++; show(1.6); });
$('views').addEventListener('click', e => { const {view, bend} = e.target.dataset; if (view) look(view); if (bend) go(bend / 100); });
$('handFile').addEventListener('change', async e => {
  const file = e.target.files[0]; if (!file) return;
  try { const v = JSON.parse(await file.text()); typed = null; use(v, `ค่าจากไฟล์ ${file.name}`); } catch (x) { $('handErr').textContent = 'อ่านไฟล์นี้ไม่ได้ ต้องเป็นไฟล์ .json ของค่ามือ'; }
  e.target.value = '';
});

let mine = null;
const sample = !inApp && new URLSearchParams(location.search).get('sample') === '1';
try {
  if (inApp) mine = await (await fetch('scan/hand.json')).json();
  else if (!sample) mine = JSON.parse(sessionStorage.getItem('hand'));
} catch (x) { /* no values from the measuring page */ }
if (inApp) {
  $('viewNote').textContent = 'ลากเพื่อหมุน ใช้สองนิ้วเพื่อซูม · ตาราง 1 ช่อง = 10 มม.';
  if (!mine || !use(mine, 'ค่าจากสแกนนี้ ลองแก้ตัวเลขในตารางเพื่อดูว่ามือเปลี่ยนอย่างไรได้ ค่าที่แก้ไม่ถูกเก็บ')) $('whose').textContent = 'สแกนนี้ไม่มีความยาวหรือความกว้างมือ จึงปั้นมือ 3D ไม่ได้ ให้สแกนใหม่';
} else if (!mine || !(mine.source === 'manual' ? manual({hand_length: mine.summary.hand_length.median, hand_width: mine.summary.hand_width.median}, 'ความยาวและความกว้างมือที่คุณกรอก ส่วนนิ้วเป็นค่าประมาณ')
  : use(mine, 'ค่าจากการสแกนที่เพิ่งวัด'))) manual(TYPICAL, 'มือตัวอย่าง · ขนาดนิ้วประมาณจากสัดส่วนมือทั่วไป');
if (hand) look('start');

// ------------------------------------------------------------------ main flow (data captured by the iPhone app)
let lastText = '';
const native = m => { try { window.webkit.messageHandlers.hm.postMessage(m); } catch (e) {} };
// tests/test_engine.py --mat (page address with ?mat): find the printed mat in every frame and compare it with LiDAR's
// table plane and with the app's camera pose (where the mat centre lands in the world, which stays put if both are
// right). Only for checking: the measurement does not use the mat yet. Results in window.__mat.
async function checkMat(man, grab, bin, g) {
  const W = man.image.w, H = man.image.h, dw = man.depth.w, dh = man.depth.h, rows = [];
  for (let n = 0; n < man.frames.length; n++) {
    const fr = man.frames[n], K = fr.K, row = {k: n};
    say(`หาแผ่นวัด ${n + 1}/${man.frames.length}`, 0.05 * n / man.frames.length);
    await grab(fr);
    const mp = matPose(g.getImageData(0, 0, W, H).data, W, H, K, MAT);
    rows.push(row);
    if (!mp) continue;
    const ctr = matToCam(mp.R, mp.t, [MAT.paper.w / 2, MAT.paper.h / 2]);
    Object.assign(row, {ids: mp.ids.length, rms: mp.rms, h: mp.plane.d, cam: mp.cam});
    const dm = new Float32Array(await bin(fr.depth)), cf = fr.conf ? new Uint8Array(await bin(fr.conf)) : null, pts = [];
    for (let i = 0; i < dh; i += 2) for (let j = 0; j < dw; j += 2) {
      const Z = dm[i * dw + j] * 1000;
      if (!(Z > 100 && Z < 1500) || (cf && cf[i * dw + j] < 2)) continue;
      const u = (j + 0.5) * W / dw - 0.5, v = (i + 0.5) * H / dh - 0.5;
      pts.push([(u - K[2]) / K[0] * Z, (v - K[3]) / K[1] * Z, Z]);
    }
    const pl = fitPlane(pts);                                  // LiDAR: the main plane of the whole depth map
    if (pl) Object.assign(row, {hl: pl.d, ang: Math.acos(Math.min(1, dot(pl.n, mp.plane.n))) * 180 / Math.PI, dz: dot(pl.n, ctr) + pl.d});
    if (fr.pose) {                                             // ARKit camera: x right, y up, z back, metres
      const p = fr.pose, a = [ctr[0], -ctr[1], -ctr[2]].map(v => v / 1000);
      row.world = [0, 1, 2].map(i => (p[i] * a[0] + p[4 + i] * a[1] + p[8 + i] * a[2] + p[12 + i]) * 1000);
    }
  }
  window.__mat = rows;
}
async function scanFromFolder(base) {
  base = base || './scan/';
  $('out').style.display = 'none';
  say('กำลังอ่านข้อมูลสแกน…', 0.02);
  const man = await (await fetch(base + 'manifest.json')).json();
  return scanFromFrames(man, async name => (await fetch(base + name)).blob());
}
// The fingers' circumference and thickness from their width, in scans without a lift (Hand Match Dev): what the two hands there is a tape for have on average. At the base circumference over
// pi x width is 0.994 on one and 0.939 on the other (67 and 13 scans, each the same within 0.02-0.03; CIRC_K is the first hand's alone), in the middle the thickness is 0.89 and 0.82 of the
// width (0.87 and 0.90 at the joint in Nag et al. 2003, 95 women).
const BASE_K = 0.966, MID_THICK = 0.86;
// A photo (Photos.swift) taken at a greater slant is refused: hand length comes out shorter and hand width larger (summarize).
const PHOTO_TILT = 15;
// The app without LiDAR (Paper.swift) asks where the sheet of paper is before a round may start: base holds look.json {id, jpg, w, h, K, lm,
// paper}. The answer goes to Swift as 'paper': the four corners on the table in camera space (mm; x right, y down, z forward), or why not.
// With `photo` the hand is measured in it too, to say why it cannot be, and whether the wrist crease shows (crease).
window.checkPaper = async base => {
  let q = {};
  try {
    q = await (await fetch(base + 'look.json')).json();
    const bmp = await createImageBitmap(await (await fetch(base + q.jpg)).blob()), cv = document.createElement('canvas'); cv.width = q.w; cv.height = q.h;
    const g = cv.getContext('2d', {willReadFrequently: true}); g.drawImage(bmp, 0, 0, q.w, q.h); if (bmp.close) bmp.close();
    const p = findPaper(g.getImageData(0, 0, q.w, q.h).data, q.w, q.h, q.lm, q.K, q.paper), r = {why: p.why || ''};
    if (q.photo && p.plane) {
      const m = p.tilt > PHOTO_TILT ? {reject: `ถ่ายเอียง ${p.tilt.toFixed(0)}° ถือมือถือให้ตรงเหนือมือ`} : measureFrame(p.clean(), q.w, q.h, null, null, q.K, q.lm, true, {plane: p.plane});
      r.why = m.reject || ''; r.crease = !!m.m && m.m._hl_crease != null;
    }
    native({type: 'paper', id: q.id, ...r, corners: p.plane ? p.corners.map(c => to3d(c, 0, q.K, p.plane)) : []});
  } catch (e) { native({type: 'paper', id: q.id || 0, why: 'หากระดาษไม่สำเร็จ: ' + (e && e.message || e), corners: []}); }
};
// A scan's frames without depth are measured against a sheet of A4 under the hand when the scan says so (man.paper: its size in mm; an iPhone
// without LiDAR, web/measure/paper.js). Any others (a webcam) are measured against a card pressed on the palm
// (web/measure/card.js): the card gives the plane and the scale. With man.focal 'guess' (a webcam: K from an assumed field of
// view) the focal length is taken from the cards when enough of them are seen at an angle.
async function scanFromFrames(man, file) {
  $('out').style.display = 'none';
  if (man.kind === 'side') return sideFromFrames(man, file);          // finger thickness from the side (web/measure/side.js)
  // pictures with the phone leaning over the hand (Hand Match Dev 32): left out. On seven scans of two hands the thickness they gave was no nearer to the tape than BASE_K and MID_THICK
  // (web/measure/lean.js); ?lean takes them all the same, for the tools
  const leanFrames = man.frames.filter(f => f.lean), useLean = new URLSearchParams(location.search).has('lean');
  if (leanFrames.length) man = {...man, frames: man.frames.filter(f => !f.lean)};
  const up = man.palmUp !== false, W = man.image.w, H = man.image.h, dw = man.depth ? man.depth.w : 0, dh = man.depth ? man.depth.h : 0;
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d', {willReadFrequently: true});
  const grab = async fr => { const bmp = await createImageBitmap(await file(fr.jpg)); g.drawImage(bmp, 0, 0, W, H); if (bmp.close) bmp.close(); };
  const bin = async name => (await file(name)).arrayBuffer();
  const N = man.frames.length, cands = [], rejects = {};
  const bump = r => { rejects[r] = (rejects[r] || 0) + 1; };
  if (!N) throw new Error('ไม่มีเฟรมในการสแกน');
  if (new URLSearchParams(location.search).has('mat')) await checkMat(man, grab, bin, g);
  // pass 1: sharpness of every captured frame
  for (let n = 0; n < N; n++) {
    const fr = man.frames[n], lm = fr.lm;
    say(`ตรวจเฟรม ${n + 1}/${N}`, 0.05 + 0.4 * n / N);
    await grab(fr);
    const mg = 0.01 * W;
    if (lm.some(p => p[0] < mg || p[0] > W - mg || p[1] < mg || p[1] > H - mg)) { bump('มือออกนอกภาพ'); continue; }
    const bend = bendDeg(lm);
    if (bend > 30) { bump('นิ้วงอ'); continue; }
    let x0 = Math.max(0, Math.min(...lm.map(p => p[0])) | 0), y0 = Math.max(0, Math.min(...lm.map(p => p[1])) | 0);
    const ww = Math.max(4, Math.min(W, Math.max(...lm.map(p => p[0])) | 0) - x0), hh = Math.max(4, Math.min(H, Math.max(...lm.map(p => p[1])) | 0) - y0);
    const d = g.getImageData(x0, y0, ww, hh).data;
    let sum = 0, sum2 = 0, cnt = 0;
    for (let y = 2; y < hh - 2; y += 2) for (let x = 2; x < ww - 2; x += 2) { const o = (y * ww + x) * 4, L = v => d[v] + d[v + 1] + d[v + 2]; const lap = 4 * L(o) - L(o - 8) - L(o + 8) - L(o - ww * 8) - L(o + ww * 8); sum += lap; sum2 += lap * lap; cnt++; }
    const sharp = cnt ? sum2 / cnt - (sum / cnt) ** 2 : 0;
    cands.push({q: sharp / (1 + bend / 10), n, fr, lm, look: fr.look});
  }
  cands.sort((a, b) => b.q - a.q);
  // a scan of several rounds (placements) has only straight frames, 12 a round: measure them all
  const roundOf = n => man.frames[n].round || 1, multi = man.frames.some(f => (f.round || 1) > 1);
  // otherwise spread the measured frames over the viewing angles: at most 3 per angle bin, sharpest first
  let chosen = multi ? cands.slice() : cands.slice(0, 24);
  const lk = cands.map(c => c.look).filter(Boolean);
  if (!multi && lk.length >= cands.length * 0.8 && lk.length) {
    const mean = [0, 1, 2].map(i => lk.reduce((t, v) => t + v[i], 0)), ml = norm(mean), mu = mean.map(x => x / ml);
    const ref = Math.abs(mu[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], e1 = cross(mu, ref), e1l = norm(e1), ex = e1.map(x => x / e1l), ey = cross(mu, ex);
    const used = {}; chosen = [];
    for (const c of cands) {
      const v = c.look; if (!v) continue;
      const t = Math.acos(Math.max(-1, Math.min(1, dot(v, mu) / norm(v)))) * 180 / Math.PI, az = Math.atan2(dot(v, ey), dot(v, ex));
      const key = t < 4 ? 'c' : Math.min(6, Math.round(t / 6)) + ':' + Math.round((az + Math.PI) / (Math.PI / 4)) % 8;
      if ((used[key] || 0) >= 3) continue;
      used[key] = (used[key] || 0) + 1; chosen.push(c);
      if (chosen.length >= 24) break;
    }
    for (const c of cands) { if (chosen.length >= 24) break; if (!chosen.includes(c)) chosen.push(c); }
  }
  if (!chosen.length) throw new Error('ไม่มีเฟรมที่ใช้ได้ (' + Object.entries(rejects).map(([a, b]) => a + ' ' + b).join(', ') + ')');
  // frames without depth: find the card first, then the focal length from the cards if it was only guessed
  let focal = null, cardsSeen = 0;
  if (!man.paper && chosen.some(ch => !ch.fr.depth)) {
    for (let c = 0; c < chosen.length; c++) {
      const ch = chosen[c];
      if (ch.fr.depth) continue;
      say(`หาบัตร ${c + 1}/${chosen.length}`, 0.45 + 0.05 * c / chosen.length);
      await grab(ch.fr);
      ch.card = findCard(g.getImageData(0, 0, W, H).data, W, H, ch.lm);
      if (ch.card) cardsSeen++;
    }
    const withCard = chosen.filter(ch => ch.card);
    if (man.focal === 'guess' && withCard.length) focal = focalFromCards(withCard.map(ch => ch.card.corners), withCard[0].fr.K[2], withCard[0].fr.K[3]);
  }
  // the hand stayed where it was (Hand Match Dev from version 29.2): see summarize. ?both: the same for older scans, for the tools
  const both = man.lifting === false || new URLSearchParams(location.search).has('both');
  const upOf = p => p && [p[1], -p[5], -p[9]];                  // ARKit's world stands upright: its y in the picture's axes (x right, y down, z away)
  // pass 2: measure
  const results = [];
  let sheets = 0;                                              // frames with the sheet of paper found
  // With LiDAR a sheet of A4 under the hand is the ground like any other (ownGround takes the colour beside the fingers). ?sheet, for the tools: its known size and its edges give the scale and
  // the table instead of LiDAR (the owner asked on 2027-01-01 whether that is nearer). Not in the app: on ten scans of one hand on a mat with a printed grid, scale and table from the grid
  // swung more (sd 0.63 mm against 0.39) and came out 1 mm shorter, as LiDAR reads 0.9% farther than the grid says and the values were fitted to LiDAR.
  const useSheet = !man.paper && new URLSearchParams(location.search).has('sheet'), look = {};
  const sheetIn = (img, ch) => {
    const n = look[roundOf(ch.n)] ||= {tried: 0, found: 0};
    if (!useSheet || n.tried >= 2 && !n.found) return null;
    const p = findPaper(img, W, H, ch.lm, ch.fr.K); n.tried++;
    if (p.plane) { n.found++; return p; }
    return null;
  };
  for (let c = 0; c < chosen.length; c++) {
    const ch = chosen[c], fr = ch.fr;
    say(`วัดเฟรม ${c + 1}/${chosen.length}`, 0.5 + 0.47 * c / chosen.length);
    let r;
    if (fr.depth) {
      await grab(fr);
      const dm = new Float32Array(await bin(fr.depth)), data = new Float32Array(dm.length);
      for (let i = 0; i < dm.length; i++) data[i] = dm[i] * 1000;                 // metres -> mm
      const depth = {w: dw, h: dh, data};
      const conf = fr.conf ? {w: dw, h: dh, data: new Uint8Array(await bin(fr.conf))} : null;
      const img = g.getImageData(0, 0, W, H).data, p = sheetIn(img, ch);
      r = measureFrame(p ? p.clean() : img, W, H, depth, conf, fr.K, ch.lm, up, {both, up: both ? upOf(fr.pose) : null, sheet: p});
      if (p && !r.reject) { if (r.m._sheet.ok) { sheets++; r.sheet = {corners: p.corners, rms: p.rms, wide: p.wide}; } else r = measureFrame(img, W, H, depth, conf, fr.K, ch.lm, up, {both, up: upOf(fr.pose)}); }
    } else if (man.paper) {
      await grab(fr);
      const p = findPaper(g.getImageData(0, 0, W, H).data, W, H, ch.lm, fr.K, man.paper);
      if (!p.plane) { bump(p.why); continue; }
      sheets++;
      r = measureFrame(p.clean(), W, H, null, null, fr.K, ch.lm, up, {plane: p.plane});
      if (!r.reject) r.paper = {corners: p.corners, rms: p.rms, wide: p.wide};
    } else {
      if (!ch.card) { bump('ไม่เจอบัตร'); continue; }
      const K = focal ? [focal.f, focal.f, fr.K[2], fr.K[3]] : fr.K, cp = cardPose(ch.card.corners, K);
      const cc = ch.card.corners, ax = unit2(v2(ch.lm[0], ch.lm[9])), mmpx = CARD.w / ((len2(v2(cc[0], cc[1])) + len2(v2(cc[2], cc[3]))) / 2);
      if (!cp || cp.rms * mmpx > CARD_RMS_MM) { bump('บัตรผิดรูป'); continue; }
      if (cardAxisDeg(cc, ch.lm) > CARD_UPRIGHT_DEG) { bump('บัตรไม่ตั้งตรง'); continue; }   // lying across, it hides the hand's edges
      // the crease search runs 12 mm past the tracker's wrist point toward the fingers: the card must stay beyond it
      if (Math.min(...cc.map(p => dot([...v2(ch.lm[0], p), 0], [...ax, 0]))) * mmpx < 14) { bump('บัตรใกล้ข้อมือเกินไป'); continue; }
      await grab(fr);
      r = measureFrame(g.getImageData(0, 0, W, H).data, W, H, null, null, K, ch.lm, up, {plane: cp.plane, exclude: cc});
      if (!r.reject) r.card = {corners: cc, d: cp.d, tilt: cp.tilt, rms: cp.rms};
    }
    if (r.reject) { bump(r.reject); continue; }
    r.lm = r.lm || ch.lm; r.k = ch.n; r.pose = fr.pose; r.depthW = dw; r.depthH = dh;
    if (!results.length) { const keepCv = document.createElement('canvas'); keepCv.width = W; keepCv.height = H; keepCv.getContext('2d').drawImage(canvas, 0, 0); r.canvas = keepCv; }
    results.push(r);
    await new Promise(res => setTimeout(res, 0));
  }
  if (!results.length) throw new Error('วัดไม่ได้ (' + Object.entries(rejects).map(([a, b]) => a + ' ' + b).join(', ') + ')');
  // several rounds: each placement summarized on its own, then averaged (combineRounds). A round cut short by "เสร็จ"
  // (fewer than 6 measured frames) is left out when a fuller one exists.
  const inRound = n => results.filter(r => roundOf(r.k) === n).length;
  let roundNos = [...new Set(results.map(r => roundOf(r.k)))].sort((a, b) => a - b);
  if (roundNos.some(n => inRound(n) >= 6)) roundNos = roundNos.filter(n => inRound(n) >= 6);
  const perRound = roundNos.length > 1 ? summarizeRounds(roundNos.map(n => results.filter(r => roundOf(r.k) === n)), up, both).map((sum, i) => ({round: roundNos[i], sum})) : null;
  const usedFrames = results.filter(r => roundNos.includes(roundOf(r.k)));
  const sum = perRound ? combineRounds(perRound.map(p => p.sum)) : summarize(usedFrames, up, both), shape = fingerShape(usedFrames, sum);
  // the same person's side recording, kept by the app: measured finger thickness instead of the estimate
  let side = window.webkit && window.webkit.messageHandlers ? await fetch('thickness.json').then(r => r.json()).catch(() => null) : null;
  middleSpots(sum, shape);
  const leaned = [];
  for (const [n, fr] of useLean ? leanFrames.entries() : []) {
    say(`วัดความอ้วนนิ้ว ${n + 1}/${leanFrames.length}`, 0.97 + 0.02 * n / leanFrames.length);
    await grab(fr);
    const mm = new Float32Array(await bin(fr.depth)).map(x => x * 1000), conf = fr.conf ? {w: dw, h: dh, data: new Uint8Array(await bin(fr.conf))} : null;
    const r = measureFrame(g.getImageData(0, 0, W, H).data, W, H, {w: dw, h: dh, data: mm}, conf, fr.K, fr.lm, up, {lean: true});
    if (r.reject) bump('เอียง: ' + r.reject); else { r.mask = r.height = null; r.pose = fr.pose; leaned.push(r); }
    await new Promise(res => setTimeout(res, 0));
  }
  const why = {}, own = leaned.length ? leanSide(usedFrames, leaned, shape, why) : null;
  if (both) for (const f of ['index', 'middle', 'ring', 'little']) { const w = sum[f + '_width'], how = 'คิดจากความกว้างนิ้ว ด้วยสัดส่วนเฉลี่ยจากสายวัดของมือจริง 2 คน';
    if (w) for (const [k, by] of [['_circ', BASE_K * Math.PI], ['_thickness', 2 * BASE_K - 1]]) if (sum[f + k]) sum[f + k] = {...sum[f + k], median: by * w.median, p25: by * w.p25, p75: by * w.p75, rounds: w.rounds && w.rounds.map(x => by * x), how}; }
  if (own) side = {...own, ...(side && side.back ? {back: side.back} : {})};
  applySide(sum, side, shape);
  if (both) for (const f of ['index', 'middle', 'ring', 'little']) { const w = sum[f + '_width2'], k = MID_THICK;
    if (w && !sum[f + '_thickness2']) sum[f + '_thickness2'] = {median: k * w.median, p25: k * w.p25, p75: k * w.p75, n: w.n, how: 'ประมาณจากความกว้าง (นิ้วคนทั่วไปหนาราว 0.86 ของความกว้าง)', est: true}; }
  renderTable(sum);
  renderShape(shape);
  drawBest(results[0], W, H, sum);
  if (up && !results.some(r => r.card)) HandScan.add(shape, sum, usedFrames);      // for the 3D hand only
  const dist = median(results.map(r => r.dist)), mm = s => s ? s.median.toFixed(1) : '—', byCard = results.some(r => r.card), byPaper = results.some(r => r.paper);
  // say how many rounds each value's mean took: combineRounds leaves out a round too far from the others, and a round
  // may have no value at all (Hermes review 2026-12-19: the note said "from 3 rounds" when the mean used 2)
  const took = k => { const s = sum[k]; if (!s || s.used === perRound.length) return ''; const left = (s.dropped || []).map(i => perRound[i].round);
    return ` (เฉลี่ยแค่ ${s.used} รอบ` + (left.length ? `: ไม่นับรอบ ${left.join(', ')} ที่ห่างจากรอบอื่นมากเกินไป` : '') + ')'; };
  const allIn = perRound && ['hand_length', 'hand_width'].every(k => !sum[k] || sum[k].used === perRound.length);
  $('meta').textContent = `เวอร์ชัน ${VERSION} · ใช้ ${results.length} เฟรม จาก ${N} เฟรมที่เก็บ · ระยะกล้องถึง${byCard ? 'หลังมือ' : 'โต๊ะ'} ~${dist.toFixed(0)} มม. · ภาพ ${W}×${H}` +
    (byCard ? ` · สเกลจากบัตร (เจอบัตรใน ${cardsSeen}/${chosen.length} เฟรม, ทางยาวโฟกัส ${focal ? Math.round(focal.f) + ' px จากบัตร ' + focal.n + ' เฟรม' : 'ใช้ค่าประมาณ ' + Math.round(results[0].K[0]) + ' px'})` : '') + (byPaper ? ` · ไม่ใช้ LiDAR ขนาดจริงจากกระดาษ A4 (เจอใน ${sheets}/${chosen.length} เฟรม)` : sheets ? ` · มีกระดาษ A4 ใต้มือ จึงใช้ขนาดกระดาษคุมค่าจาก LiDAR (${sheets}/${chosen.length} เฟรม)` : '') + (Object.keys(rejects).length ? ' · ตัดทิ้ง: ' + Object.entries(rejects).map(([a, b]) => a + ' ' + b).join(', ') : '') +
    (up ? (sum._crease.used ? ` · ความยาวมือวัดจากรอยพับข้อมือ (เจอใน ${sum._crease.found}/${sum._crease.of} เฟรม${sum._crease.averaged ? ' ไม่ชัดพอ จึงหาจากภาพเฉลี่ยของทุกเฟรม' : ''})${sum.hand_length ? ` ตามผิวมือแบบสายวัด ถ้าวัดแนวราบแบบไม้บรรทัดจะได้ ${sum._hl_flat.toFixed(1)} มม.` : ''}` : ` · เห็นรอยพับข้อมือไม่ชัดพอ (เจอใน ${sum._crease.found}/${sum._crease.of} เฟรม${perRound ? `, ได้ค่า ${perRound.filter(p => p.sum.hand_length).length}/${perRound.length} รอบ` : ''}) จึงไม่แสดงความยาวมือ`) : '') +
    (perRound ? ` · ${allIn ? 'ค่าเฉลี่ยจาก' : 'ค่าจาก'} ${perRound.length} รอบ: ${sum.hand_length ? `ความยาวมือ ${perRound.map(p => mm(p.sum.hand_length)).join(' / ')} มม.${took('hand_length')}, ` : ''}ความกว้างมือ ${perRound.map(p => mm(p.sum.hand_width)).join(' / ')} มม.${took('hand_width')}` : '');
  // one or two photos are no fault of the hand's: say what helps instead
  if (man.photos && results.length < 3 && sum.hand_width) delete sum.hand_width.few;
  const warn = warnings(sum, usedFrames, perRound && perRound.map(p => p.sum), both);
  if (man.photos && results.length < 3) warn.push(`วัดจากแค่ ${results.length} รูป · ถ่ายเพิ่มให้ครบ 3–5 รูปจะแน่ใจกว่า`);
  showWarnings([...warn, ...foldWarnings(sum)]);
  const wide = byPaper ? median(results.filter(r => r.paper).map(r => r.paper.wide)) : 0;
  if (byPaper && Math.abs(wide - man.paper.w) > 1) $('meta').textContent = `กระดาษดูกว้าง ${wide.toFixed(1)} มม. ไม่ใช่ ${man.paper.w}: ใช้ A4 แผ่นเดียว ไม่ซ้อนกัน ไม่พับ ค่าที่วัดอาจคลาดเพิ่มราว ${Math.max(0.5, Math.abs(wide - man.paper.w) / 3).toFixed(1)} มม. · ` + $('meta').textContent;
  const nails = Object.keys(FINGERS).map(f => [f, median(usedFrames.map(r => r.m._nail && r.m._nail[f]).filter(x => x != null))]).filter(([, x]) => x >= NAIL_MIN);
  if (nails.length) $('meta').textContent += ` · เล็บยาว (${nails.map(([f, x]) => `${TH[f]} ${x.toFixed(0)} มม.`).join(', ')}): วัดถึงปลายเนื้อนิ้ว ไม่นับเล็บ`;
  lastText = METRICS.map(([k, label]) => `${k}\t${label}\t${sum[k] ? sum[k].median.toFixed(1) : ''}`).join('\n') + `\nversion\t${VERSION}`;
  window.__result = {version: VERSION, source: byCard ? 'card' : byPaper ? 'paper' : 'scan', summary: sum, shape, frames: results.length, total: N, dist, rejects, up, focal, warnings: warn,
    rounds: perRound && perRound.map(p => ({round: p.round, hand_length: p.sum.hand_length && +p.sum.hand_length.median.toFixed(1), hand_width: p.sum.hand_width && +p.sum.hand_width.median.toFixed(1)})),
    per: results.map(r => ({k: r.k, round: roundOf(r.k), slope: r.m._slope, deep: r.m._deep, d: +r.dist.toFixed(1), tilt: +r.tilt.toFixed(1), W: r.m.hand_width && +r.m.hand_width.toFixed(1), Wraw: r.m._hw_raw && +r.m._hw_raw.toFixed(1), sp: r.m._spread && +r.m._spread.toFixed(1),
      len: (r.lines.find(l => /^Len/.test(l[2])) || []).slice(0, 2).map(p => p.map(v => +v.toFixed(1))),     // crease (or wrist) point, fingertip (px)
      L: r.m.hand_length && +r.m.hand_length.toFixed(1), C: r.m._hl_crease && +r.m._hl_crease.toFixed(1), off: r.m._crease_off,
      sheet: r.m._sheet && {ok: r.m._sheet.ok, far: +(100 * r.m._sheet.far).toFixed(2), turn: +r.m._sheet.turn.toFixed(1), rms: r.sheet && +r.sheet.rms.toFixed(2), wide: r.sheet && +r.sheet.wide.toFixed(1)},
      paper: r.paper && {rms: +r.paper.rms.toFixed(2), wide: +r.paper.wide.toFixed(1), corners: r.paper.corners.map(p => p.map(v => +v.toFixed(1)))},
      card: r.card && {d: +r.card.d.toFixed(1), tilt: +r.card.tilt.toFixed(1), rms: +r.card.rms.toFixed(2), corners: r.card.corners.map(p => p.map(v => +v.toFixed(2)))}, cands: (r.m._crease_cands || []).map(c => [+c.L.toFixed(1), +c.rel.toFixed(2), c.off]), hp: r.m.palm_thickness && +r.m.palm_thickness.toFixed(1)}))};
  if (leaned.length) window.__result.lean = {frames: leanFrames.length, measured: leaned.length, fingers: own ? own.measured : [], why};
  if (side) window.__result.shape = addSideShape(window.__result.shape || {}, side);
  $('out').style.display = 'block';
  say('เสร็จแล้ว ใส่ค่าที่วัดเองในตารางเพื่อดูความคลาด', 1);
  // hand: what the app's 3D hand is built from (hand3d.html), only when it can be built
  const forHand = [...METRICS.map(([k]) => k), '_hl_flat'].filter(k => sum[k] != null).map(k => [k, sum[k]]);
  native({type: 'result', text: lastText, meta: $('meta').textContent, warn,
    hand: sum.hand_length && sum.hand_width ? JSON.stringify({version: VERSION, source: window.__result.source, summary: Object.fromEntries(forHand), shape: window.__result.shape}) : ''});
  await window.loadReal();
}
// What to check before trusting the result (warnings in web/measure/measure.js), above the table where it cannot be missed.
function showWarnings(list) {
  let box = $('warn');
  if (!box) { box = document.createElement('div'); box.id = 'warn'; box.style.cssText = 'margin:12px 0;padding:10px 14px;border-left:4px solid #d98a00;border-radius:8px;background:rgba(217,138,0,.13);line-height:1.5'; $('tb').closest('table').before(box); }
  box.replaceChildren(...list.map(t => { const p = document.createElement('p'); p.style.margin = '4px 0'; p.textContent = '⚠️ ' + t; return p; }));
  box.style.display = list.length ? 'block' : 'none';
}
// The real sizes (tape or caliper) typed into the table's "วัดเอง" boxes. The app keeps them per person: real.json says
// whose hand the scan shows and the sizes known so far ({name, real: {key: mm}}), and every change goes back to it
// ('real'). A size that cannot be right (centimetres, a slip) is not sent. Anywhere else (tests/test_engine.py) there is
// no app to keep them and the boxes only show the difference.
let realFilling = false;
const realBoxes = () => [...$('tb').querySelectorAll('tr[data-v]')].map((tr, i) => ({key: METRICS[i][0], label: METRICS[i][1], box: tr.querySelector('input')}));
const realNote = t => { let p = $('realnote'); if (!p) { p = document.createElement('p'); p.id = 'realnote'; p.className = 'note'; $('tb').closest('table').before(p); } p.textContent = t; };
window.loadReal = async () => {
  if (!window.webkit || !window.webkit.messageHandlers) return;
  let d;
  try { d = await (await fetch('real.json')).json(); } catch (e) { return; }
  window.__person = d.name || '';
  realFilling = true;
  for (const {key, box} of realBoxes()) { box.value = d.real && d.real[key] != null ? d.real[key] : ''; box.disabled = !window.__person; box.dispatchEvent(new Event('input', {bubbles: true})); }
  realFilling = false;
  realNote(window.__person ? `มือของ ${window.__person}: กรอกขนาดที่วัดจริงในช่อง "วัดเอง" ครั้งเดียว แอปเก็บไว้ใช้กับทุกสแกนของคนนี้` : 'ยังไม่ได้ใส่ชื่อเจ้าของมือ: แตะรูปคนมุมขวาบนก่อน แล้วค่อยกรอกขนาดที่วัดจริง');
};
$('tb').addEventListener('input', () => {
  if (realFilling || !window.__person) return;
  const values = {}, bad = [];
  for (const {key, label, box} of realBoxes()) {
    if (box.value.trim() === '') continue;
    const x = Number(box.value), [lo, hi] = MANUAL_LIMITS[key] || [5, 150];
    if (x >= lo && x <= hi) values[key] = x; else bad.push(`${label} ${box.value}`);
  }
  native({type: 'real', values});
  realNote(bad.length ? `ยังไม่เก็บ ${bad.join(', ')}: ค่านี้เป็นไปไม่ได้ กรอกเป็นมิลลิเมตร (18.5 ซม. = 185)` : `เก็บค่าของ ${window.__person} แล้ว`);
});
const fail = err => { say('ผิดพลาด: ' + (err && err.message ? err.message : err), 0); window.__error = String(err && err.stack || err); native({type: 'error', text: String(err && err.message || err)}); };
// (other names than the window's: in a plain page a function declared here is itself window.runScan)
window.runScan = base => scanFromFolder(base).catch(fail);
window.runFrames = (man, file) => scanFromFrames(man, file).catch(fail);
$('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(lastText); $('copied').textContent = 'คัดลอกแล้ว'; }
  catch (e) { native({type: 'copy', text: lastText}); $('copied').textContent = 'คัดลอกแล้ว'; }
});
if (!window.webkit || !window.webkit.messageHandlers) { const q = new URLSearchParams(location.search).get('scan'); if (q) window.runScan(q); }

// How this hand holds this mouse: the three grips as a balance between what every joint likes and what has to touch what. Runs on the bones,
// lengths, widths and thicknesses of web/hand3d/hand3d.js; nothing of the hand is changed, only where it is and how it bends.
//
// A pose is 28 numbers (degrees, mm; see NAMES). `solve` starts from the grip's usual posture and moves all of them together (damped least
// squares) until fingertips, palm and wrist lie on mouse and table, no part goes further into the mouse than flesh gives way, and the joints
// are as near to their usual angles as that allows. The usual angles and how much each one may give are by eye from how people hold mice
// (GRIPS); they are not measured on people yet.
//
// Mouse frame (mm): origin in the middle of the base on the table, +Y up, +Z front, +X the holder's left. Hand frame as in hand3d.js.
const Grip = (() => {
  const FOUR = ['index', 'middle', 'ring', 'little'], ALL = ['thumb', ...FOUR], RAD = Math.PI / 180;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t;
  const ease = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const NAMES = ['x', 'y', 'z', 'yaw', 'pitch', 'roll', ...FOUR.flatMap(f => ['spread', 'knuckle', 'middle', 'end'].map(j => f + '.' + j)), ...['out', 'down', 'roll', 'turn', 'knuckle', 'end'].map(j => 'thumb.' + j)];
  const N = NAMES.length, AT = {index: 6, middle: 10, ring: 14, little: 18, thumb: 22};
  const LIMIT = [null, null, null, [-25, 25], [-5, 48], [-15, 28], ...FOUR.flatMap(f => [f === 'little' ? [-32, 8] : f === 'ring' ? [-20, 10] : [-12, 18], [-18, 85], [2, 100], [-4, 65]]), [12, 66], [-8, 58], [25, 112], [-32, 28], [-12, 48], [-18, 62]];

  // ---- the hand as bones and points on its skin
  function rig(hand) {
    const p = Hand3D.pose(hand, {close: 1}), read = Hand3D.read, fingers = {};
    for (const f of ALL) {
      const F = hand.fingers[f], b = p.bones[f], part = p.parts.find(q => q.f === f), th = f === 'thumb', pts = [], mids = [];
      const slim = d => th ? (hand.slim || 0) * ease(d, 0.62 * F.len, F.len) : 0;
      const ring = (k, lz, n, squeeze = 1, on = 0) => { const d = b[k].tip - Math.min(lz, k === 2 ? b[k].len - F.cap : b[k].len), w = (read(F.w, d) / 2 - slim(d)) * squeeze, h = (read(F.t, d) / 2 - slim(d)) * squeeze, l = read(part.lift, d); mids.push({k, lz, r: w, l}); for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * 2 * Math.PI; pts.push([k, w * Math.cos(a), h * Math.sin(a) + l, lz + on, Math.sin(a) < 0.25 ? 1 : 0]); } };
      if (th) for (const t of [0.75, 1]) ring(0, t * b[0].len, 8, 0.9); else for (const t of [0.62, 0.82, 1]) ring(0, t * b[0].len, 8);
      for (const t of [0.3, 0.55, 0.8, 1]) ring(1, t * b[1].len, 8);
      const end = b[2].len - F.cap; for (const t of [0.35, 0.7, 1]) ring(2, t * end, 10);
      for (const a of [35, 62]) ring(2, end + F.cap * Math.sin(a * RAD), 8, Math.cos(a * RAD));
      ring(2, b[2].len, 1, 0);
      fingers[f] = {o: b[0].o, len: b.map(q => q.len), pts, mids: mids.slice(0, -3), pad: {lz: b[2].len - Math.max(8, 0.9 * F.cap), h: 0}, wide: read(F.w, 10), thick: read(F.t, 10), cap: F.cap, long: F.len};
      const d = b[2].len - fingers[f].pad.lz; fingers[f].pad.h = read(F.t, d) / 2 - read(part.lift, d);
    }
    // the palm: where its skin is, straight below a grid of points; the thumb lies where a grip has it
    const q = Hand3D.pose(hand, {close: 1, thumb: {out: 34, down: 24, roll: 78, turn: -8}}), palm = [];
    for (let v = 0.0; v <= 0.97; v += 0.075) for (let u = -0.52; u <= 0.44; u += 0.08) {
      const x = u * hand.width, z = v * q.line(x); let y = -46;
      for (let i = 0; i < 14; i++) { const d = Hand3D.distance(q, [x, y, z]); if (d < 0.15) break; y += Math.max(0.3, 0.9 * d); if (y > -2) break; }
      if (y < -2) palm.push([x, y, z, u, v]);
    }
    return {width: hand.width, length: hand.length, reach: hand.reach, thick: hand.palm, fingers, palm, wrist: 0.694 * 0.67 * hand.width / 2};
  }

  // rows of a rotation: roll about z (the thumb's side up), then the fingers up by pitch, then yaw (the fingers to the holder's left)
  function turnOf(yaw, pitch, roll) {
    const [cy, sy, cp, sp, cr, sr] = [yaw, yaw, pitch, pitch, roll, roll].map((a, i) => i % 2 ? Math.sin(a * RAD) : Math.cos(a * RAD));
    const m = [cr, -sr, 0, cp * sr, cp * cr, sp, -sp * sr, -sp * cr, cp];
    return [cy * m[0] + sy * m[6], cy * m[1] + sy * m[7], cy * m[2] + sy * m[8], m[3], m[4], m[5], -sy * m[0] + cy * m[6], -sy * m[1] + cy * m[7], -sy * m[2] + cy * m[8]];
  }
  // the forearm comes from the holder's right and lies on the table towards the elbow, however far the hand is bent up at the wrist
  const armOf = (r, q) => [mix(q[3], 10, 0.75), clamp(Math.atan2(q[1] - r.wrist - 3, 210) / RAD, 0, 14), 0.5 * q[5]];

  // ---- from the numbers to bones: q -> {R, t, bones: {finger: [{o, s, u, d}]}} in the mouse's frame
  function place(r, q) {
    const R = turnOf(q[3], q[4], q[5]), go = v => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]], bones = {};
    for (const f of ALL) {
      const F = r.fingers[f], i = AT[f], w = go(F.o), out = []; let o = [w[0] + q[0], w[1] + q[1], w[2] + q[2]], d, u, s;
      if (f === 'thumb') {
        const [a, e, l, t] = [q[i], q[i + 1], q[i + 2], q[i + 3]].map(v => v * RAD); d = [Math.sin(a) * Math.cos(e), -Math.sin(e), Math.cos(a) * Math.cos(e)];
        const n = Math.hypot(d[0] * d[1], 1 - d[1] * d[1], d[2] * d[1]); u = spin([-d[0] * d[1] / n, (1 - d[1] * d[1]) / n, -d[2] * d[1] / n], d, -l); s = cross(u, d);
        out.push({o, s: go(s), u: go(u), d: go(d)});
        d = spin(d, [0, 1, 0], t); u = spin(u, [0, 1, 0], t); s = cross(u, d);
      } else { const a = q[i] * RAD; d = [Math.sin(a), 0, Math.cos(a)]; u = [0, 1, 0]; s = cross(u, d); }
      s = go(s); d = go(d); u = go(u);
      let bend = 0;
      for (let k = f === 'thumb' ? 1 : 0; k < 3; k++) {
        if (k) { const b = out[k - 1], l = F.len[k - 1]; o = [b.o[0] + b.d[0] * l, b.o[1] + b.d[1] * l, b.o[2] + b.d[2] * l]; }
        bend += q[i + (f === 'thumb' ? 3 : 1) + k] * RAD; const c = Math.cos(bend), e = Math.sin(bend);
        out.push({o, s, u: [u[0] * c + d[0] * e, u[1] * c + d[1] * e, u[2] * c + d[2] * e], d: [d[0] * c - u[0] * e, d[1] * c - u[1] * e, d[2] * c - u[2] * e]});
      }
      bones[f] = out;
    }
    return {R, t: [q[0], q[1], q[2]], bones};
  }
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const spin = (v, k, a) => { const c = Math.cos(a), s = Math.sin(a), x = cross(k, v), d = (k[0] * v[0] + k[1] * v[1] + k[2] * v[2]) * (1 - c); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; };
  const on = (b, x, y, z) => [b.o[0] + b.s[0] * x + b.u[0] * y + b.d[0] * z, b.o[1] + b.s[1] * x + b.u[1] * y + b.d[1] * z, b.o[2] + b.s[2] * x + b.u[2] * y + b.d[2] * z];
  const inWorld = (w, v) => [w.R[0] * v[0] + w.R[1] * v[1] + w.R[2] * v[2] + w.t[0], w.R[3] * v[0] + w.R[4] * v[1] + w.R[5] * v[2] + w.t[1], w.R[6] * v[0] + w.R[7] * v[1] + w.R[8] * v[2] + w.t[2]];
  // the middle of the pad of a fingertip, and its very end
  const padOf = (r, w, f) => { const F = r.fingers[f]; return on(w.bones[f][2], 0, -F.pad.h, F.pad.lz); };
  const tipOf = (r, w, f) => on(w.bones[f][2], 0, 0, r.fingers[f].len[2]);

  // How the end joint follows the middle one while people handle things: angle = a * middle + b (Roda-Sales et al. 2022, PMC9541616; 24 people, everyday tasks, no mouse among them)
  const FOLLOW = {index: [0.44, -2.5], middle: [0.81, -14], ring: [0.58, -12.3], little: [0.87, -10.5]};
  // ---- the usual postures: [angle, how far it gives easily]. By eye from photos of people holding mice, next to what was counted on 100 people at their desks (Lee, McLoone & Dennerlein 2008:
  // nearly all had the wrist bent up by 15-30 degrees, three in four rested forearm and wrist on the desk).
  const GRIPS = {
    // the whole palm on the back of the mouse, fingers lying along the buttons: not only their tips (`along`)
    palm: {
      yaw: [4, 4], pitch: [19, 6], roll: [6, 4], tip: [-11, 4.5], share: 0.46,
      index: [[3, 5], [17, 9], [13, 8], [4, 5]], middle: [[0, 5], [18, 9], [15, 8], [4, 5]], ring: [[-6, 6], [26, 10], [26, 10], [7, 6]], little: [[-14, 7], [30, 10], [26, 10], [12, 6]], along: true,
      thumb: [[32, 8], [26, 9], [80, 10], [-8, 9], [8, 8], [8, 9]], thumbAt: [0.5, 10], ringAt: [0.67, 13], littleAt: [0.5, 9], rest: 0,
    },
    // knuckles high, fingers bent onto the buttons, the heel of the palm against the tail
    claw: {
      yaw: [3, 4], pitch: [31, 4], roll: [6, 4], tip: [-21, 5], share: 0.46,
      index: [[2, 5], [16, 8], [64, 6], [27, 5]], middle: [[0, 5], [18, 8], [64, 6], [36, 5]], ring: [[-6, 6], [26, 9], [58, 9], [22, 6]], little: [[-13, 7], [32, 10], [48, 10], [26, 7]],
      thumb: [[34, 8], [32, 9], [80, 10], [-8, 9], [16, 8], [24, 9]], thumbAt: [0.5, 10], ringAt: [0.64, 12], littleAt: [0.5, 10], rest: 3,
    },
    // only the fingertips: the palm hangs free behind and above the mouse
    fingertip: {
      yaw: [3, 4], pitch: [25, 5], roll: [6, 4], tip: [-21, 5], share: 0.46,
      index: [[2, 5], [36, 8], [34, 6], [12, 5]], middle: [[0, 5], [38, 8], [36, 6], [15, 5]], ring: [[-6, 6], [42, 9], [34, 9], [8, 6]], little: [[-13, 7], [44, 10], [32, 9], [17, 6]],
      thumb: [[28, 8], [40, 9], [80, 10], [-6, 9], [6, 8], [4, 9]], thumbAt: [0.48, 11], ringAt: [0.63, 13], littleAt: [0.49, 10], rest: 7, hang: 16,
    },
  };

  // How far flesh gives way before it resists (mm)
  const GIVE = {tip: 0.7, palm: 2.8, table: 0.8};
  const least = (list, soft) => { let m = 1e9; for (const v of list) if (v < m) m = v; let s = 0; for (const v of list) s += Math.exp(-(v - m) / soft); return m - soft * Math.log(s); };

  // everything a grip wants, as numbers that should be 0 (1 = one comfortable step off)
  function wishes(r, mouse, far, g, usual, spots) {
    const out = [], P = r.palm, rear = P.filter(p => p[4] > 0.3 && p[4] < 0.8), tail = P.filter(p => p[4] > 0.2 && p[4] < 0.62), crest = P.filter(p => p[4] > 0.62 && p[3] > -0.35 && p[3] < 0.3), heel = P.filter(p => p[4] < 0.32), high = P.filter(p => p[4] > 0.82);
    const say = (v, s) => out.push(v / s), over = (v, s) => out.push(v > 0 ? v / s : 0);
    return q => {
      out.length = 0; const w = place(r, q);
      for (let i = 0; i < N; i++) { if (usual[i]) say(q[i] - usual[i][0], usual[i][1]); const l = LIMIT[i]; if (l) { over(l[0] - q[i], 1.5); over(q[i] - l[1], 1.5); } }
      for (const f of FOUR) say(q[AT[f] + 3] - FOLLOW[f][0] * q[AT[f] + 2] - FOLLOW[f][1], 9);      // the end joint follows the middle one
      const tips = {};
      for (const f of ALL) {
        const F = r.fingers[f], b = w.bones[f], end = [];
        for (const [k, x, y, z, soft] of F.pts) { const p = on(b[k], x, y, z), d = far(p[0], p[1], p[2]); over(-GIVE.tip - d, 0.35); over(-GIVE.table - p[1], 0.5); if (k === 2 && soft) end.push(d); }
        tips[f] = padOf(r, w, f);
        if (!spots || !spots[f]) say(least(end, 0.5) + 0.8, 0.3);                               // every fingertip touches
        else { const s = spots[f], p = tips[f]; say(p[0] - s.at[0], s.give || 0.5); say(p[1] - s.at[1], s.up || 0.8); say(p[2] - s.at[2], s.give || 0.5); }
      }
      if (g.along && !spots) for (const f of ['index', 'middle']) for (const [k, a, b, gap, give] of [[2, 0, 0.5, 0.8, 1.6], [1, 0.4, 0.9, 3, 3.5]]) {
        const len = r.fingers[f].len[k], near = []; for (const [n, x, y, z, soft] of r.fingers[f].pts) if (n === k && soft && z > a * len && z < b * len) near.push(far(...on(w.bones[f][k], x, y, z)));
        say(least(near, 0.5) - gap, give);
      }
      for (const [f, g2] of [['index', 'middle'], ['middle', 'ring'], ['ring', 'little']]) for (const m of r.fingers[f].mids) { if (!m.k) continue; const c = on(w.bones[f][m.k], 0, m.l, m.lz); over(m.r + nearest(r, w, g2, c) - 1.2, 0.6); }
      if (!spots) {
        // where the fingertips go: the click buttons, a little left and right of the wheel
        const z = mouse.half + g.tip[0], half = Math.max(8, mouse.section(Math.min(z, mouse.half - 8)).w);
        say(tips.index[2] - z, g.tip[1]); say(tips.middle[2] - z - 2, g.tip[1]); say(tips.index[0] - g.share * half, 2.2); say(tips.middle[0] + g.share * half, 2.2);
        // thumb, ring and little finger hold the sides
        const [ta, ty] = g.thumbAt, [ra, ry] = g.ringAt, [la, ly] = g.littleAt, L = mouse.length, k = mouse.height / 40;
        say(tips.thumb[2] - (ta * L - mouse.half), 8); say(tips.thumb[1] - ty * k, 3.2); say(1 - w.bones.thumb[2].u[0], 0.22);
        say(tips.ring[2] - (ra * L - mouse.half), 7); say(tips.ring[1] - ry * k, 3.5); say(Math.max(0, tips.ring[0] + mouse.section(tips.ring[2]).w * 0.86), 1.5);
        say(tips.little[2] - (la * L - mouse.half), 8); say(tips.little[1] - ly * k, 3); say(Math.max(0, tips.little[0] + mouse.section(tips.little[2]).w * 0.95), 1.5);
        const near = list => least(list.map(v => { const p = inWorld(w, v); return far(p[0], p[1], p[2]); }), 1);
        if (g.hang) over(g.hang - near(P.filter(p => p[4] > 0.25)), 1.6);
        else if (g === GRIPS.palm) { say(near(crest) + 2, 0.8); say(near(rear) + 1.6, 1.2); } else { say(near(tail) + 1.4, 0.8); over(15 - near(high), 2.5); }      // a claw holds the tail of the mouse in the heel of the hand, the knuckles stand clear of it
        say(least(heel.map(v => inWorld(w, v)[1]), 1) - g.rest, g.hang ? 3.5 : g.rest ? 1.9 : 1.2);              // the heel of the hand on the table
      }
      for (const v of P) { const p = inWorld(w, v), d = far(p[0], p[1], p[2]); over(-GIVE.palm - d, 0.7); over(-1.2 - p[1], 0.6); }
      return out;
    };
  }
  // how much of finger g reaches to a point: its half width there minus the distance to its middle line
  function nearest(r, w, g, c) {
    let best = -1e9; const F = r.fingers[g];
    for (let k = 0; k < 3; k++) { const b = w.bones[g][k], v = [c[0] - b.o[0], c[1] - b.o[1], c[2] - b.o[2]], z = clamp(v[0] * b.d[0] + v[1] * b.d[1] + v[2] * b.d[2], 0, F.len[k]); const m = F.mids.reduce((a, e) => e.k === k && Math.abs(e.lz - z) < Math.abs(a.lz - z) ? e : a, {lz: 1e9, r: F.wide / 2}); best = Math.max(best, m.r - Math.hypot(v[0] - b.d[0] * z, v[1] - b.d[1] * z, v[2] - b.d[2] * z)); }
    return best;
  }

  // damped least squares over the numbers named in `free`
  function settle(want, start, free, turns) {
    let q = [...start], r0 = Float64Array.from(want(q)), cost = r0.reduce((t, v) => t + v * v, 0), damp = 0.05; const n = free.length, M = r0.length, J = Array.from({length: n}, () => new Float64Array(M));
    for (let turn = 0; turn < turns; turn++) {
      free.forEach((i, a) => { const h = i < 3 ? 0.04 : 0.08, p = [...q]; p[i] += h; const r = want(p), j = J[a]; for (let m = 0; m < M; m++) j[m] = (r[m] - r0[m]) / h; });
      const A = Array.from({length: n}, (_, a) => { const row = new Float64Array(n + 1); for (let b = 0; b < n; b++) { if (b < a) continue; let s = 0; for (let m = 0; m < M; m++) s += J[a][m] * J[b][m]; row[b] = s; } let s = 0; for (let m = 0; m < M; m++) s -= J[a][m] * r0[m]; row[n] = s; return row; });
      for (let a = 0; a < n; a++) for (let b = 0; b < a; b++) A[a][b] = A[b][a];
      let better = false, gain = 0;
      for (let tries = 0; tries < 6 && !better; tries++) {
        const B = A.map((row, a) => { const c = Float64Array.from(row); c[a] += damp * row[a] + 1e-6; return c; }), step = eliminate(B, n), p = [...q];
        free.forEach((i, a) => { p[i] += clamp(step[a], i < 3 ? -12 : -14, i < 3 ? 12 : 14); });
        const r = Float64Array.from(want(p)), c = r.reduce((t, v) => t + v * v, 0);
        if (c < cost) { gain = (cost - c) / cost; q = p; r0 = r; cost = c; damp = Math.max(1e-4, damp * 0.35); better = true; } else damp *= 4;
      }
      if (!better || gain < 2e-4) break;
    }
    return {q, cost};
  }
  function eliminate(A, n) {
    for (let a = 0; a < n; a++) { let p = a; for (let i = a + 1; i < n; i++) if (Math.abs(A[i][a]) > Math.abs(A[p][a])) p = i; [A[a], A[p]] = [A[p], A[a]]; for (let i = a + 1; i < n; i++) { const k = A[i][a] / A[a][a]; if (k) for (let j = a; j <= n; j++) A[i][j] -= k * A[a][j]; } }
    const x = new Float64Array(n); for (let a = n - 1; a >= 0; a--) { let s = A[a][n]; for (let j = a + 1; j < n; j++) s -= A[a][j] * x[j]; x[a] = s / A[a][a]; } return x;
  }

  function solve(r, mouse, far, name) {
    const g = GRIPS[name], usual = Array(N).fill(null), q = Array(N).fill(0);
    ['yaw', 'pitch', 'roll'].forEach((k, i) => { usual[3 + i] = g[k]; }); for (const f of ALL) g[f].forEach((v, k) => { usual[AT[f] + k] = v; });
    usual.forEach((v, i) => { if (v) q[i] = v[0]; });
    // start: the middle fingertip over its place, the wrist on the table
    q[0] = -6; q[1] = r.wrist + 6; const w = place(r, q); q[2] = mouse.half + g.tip[0] - tipOf(r, w, 'middle')[2];
    const want = wishes(r, mouse, far, g, usual);
    const all = Array.from({length: N}, (_, i) => i), a = settle(want, q, all, 60);
    return {grip: name, q: a.q, cost: a.cost};
  }
  return {NAMES, AT, FOUR, ALL, GRIPS, rig, place, turnOf, armOf, solve, settle, wishes, padOf, tipOf, on, inWorld, spin, cross, clamp, mix, ease, least};
})();
if (typeof module !== 'undefined') module.exports = Grip;

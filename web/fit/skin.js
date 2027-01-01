// The skin of web/hand3d/hand3d.js tied to its bones, so that one surface can be moved on the graphics card: from grip to grip, from mouse to mouse, a
// finger pressing a button. Hand3D.surface is exact but takes a second; bending its triangles by 20-30 degrees is not told from it by eye, so
// the page starts from one surface in a half closed pose and swaps in one made for each grip when the worker has it.
const HandSkin = (() => {
  const {FOUR, ALL, AT, ease, clamp, mix} = Grip;
  // bones: 0 palm, 1 forearm, then thumb, index, middle, ring, little x 3
  const BONE = Object.fromEntries(ALL.map((f, i) => [f, 2 + 3 * i])), COUNT = 17;
  const posture = q => ({close: 1, flex: Object.fromEntries([...FOUR.map(f => [f, [1, 2, 3].map(k => q[AT[f] + k])]), ['thumb', [q[AT.thumb + 4], q[AT.thumb + 5], 0]]]),
    spread: Object.fromEntries(FOUR.map(f => [f, q[AT[f]]])), thumb: {out: q[AT.thumb], down: q[AT.thumb + 1], roll: q[AT.thumb + 2], turn: q[AT.thumb + 3]}});
  const numbers = ps => { const q = Array(28).fill(0), t = ps.thumb; for (const f of FOUR) [ps.spread[f], ...ps.flex[f]].forEach((v, k) => { q[AT[f] + k] = v; }); [t.out, t.down, t.roll, t.turn, ps.flex.thumb[0], ps.flex.thumb[1]].forEach((v, k) => { q[AT.thumb + k] = v; }); return q; };      // the other way round
  const still = q => q.map((v, i) => i < 6 ? 0 : v);         // the same hand, lying in its own frame
  // half way between the three grips: the pose the first surface is made in
  const HALF = (() => { const q = Array(28).fill(0); const four = {index: [2, 24, 34, 16], middle: [-1, 25, 36, 17], ring: [-8, 29, 36, 16], little: [-10, 34, 33, 15]}; for (const f of FOUR) four[f].forEach((v, k) => { q[AT[f] + k] = v; }); [31, 30, 79, -8, 10, 11].forEach((v, k) => { q[AT.thumb + k] = v; }); return q; })();
  const FLAT = (() => { const q = Array(28).fill(0); const s = {index: 7, middle: 0, ring: -7, little: -17}; for (const f of FOUR) { q[AT[f]] = s[f]; q[AT[f] + 1] = 4; q[AT[f] + 2] = 6; q[AT[f] + 3] = 4; } [46, 6, 62, 0, 4, 4].forEach((v, k) => { q[AT.thumb + k] = v; }); return q; })();
  const ARM = {from: -20, long: 3.6};                        // the forearm of hand3d.js ends 44 mm behind the wrist; drawn longer, so that it runs out softly

  function weights(rig, q, pos) {
    const n = pos.length / 3, W = new Float32Array(n * COUNT), w = Grip.place(rig, still(q)), g = {};
    for (let i = 0; i < n; i++) {
      const p = [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]]; let sum = 0, best = 1e9;
      for (const f of ALL) {
        const F = rig.fingers[f], b = w.bones[f], S = [0, F.len[0], F.len[0] + F.len[1]]; let near = 1e9, s = 0, h = 0, r = F.wide / 2;
        for (let k = 0; k < 3; k++) {
          const v = [p[0] - b[k].o[0], p[1] - b[k].o[1], p[2] - b[k].o[2]], z = v[0] * b[k].d[0] + v[1] * b[k].d[1] + v[2] * b[k].d[2], t = clamp(z, 0, F.len[k]);
          const e = Math.hypot(v[0] - b[k].d[0] * t, v[1] - b[k].d[1] * t, v[2] - b[k].d[2] * t);
          if (e < near) { near = e; s = S[k] + (k === 0 ? Math.min(z, F.len[0]) : t); h = v[0] * b[k].u[0] + v[1] * b[k].u[1] + v[2] * b[k].u[2]; r = F.mids.reduce((a, m) => m.k === k && Math.abs(m.lz - t) < Math.abs(a.lz - t) ? m : a, {lz: 1e9, r}).r; }
        }
        const th = f === 'thumb', low = ease(-h, -3, 7), a1 = ease(s, S[1] - 0.8 * r, S[1] + 0.8 * r), a2 = ease(s, S[2] - 0.75 * r, S[2] + 0.75 * r);
        const hold = th ? ease(s, 0, 24) * (1 - ease(near - r, 6 + 8 * (1 - a1), 14 + 14 * (1 - a1))) : ease(s, mix(-8, 2, low), mix(9, 20, low)) * (1 - ease(near - r, 4, 12));
        g[f] = {hold, off: near - r, a1, a2}; best = Math.min(best, near - r);
      }
      let taken = 0;
      for (const f of ALL) { const e = g[f]; e.k = Math.exp(-(e.off - best) / 2) * e.hold; sum += Math.exp(-(e.off - best) / 2); }
      for (const f of ALL) { const e = g[f], k = e.k / sum, b = BONE[f]; W[i * COUNT + b] = k * (1 - e.a1); W[i * COUNT + b + 1] = k * e.a1 * (1 - e.a2); W[i * COUNT + b + 2] = k * e.a1 * e.a2; taken += k; }
      const arm = ease(-p[2], -9, 19) * (1 - taken); W[i * COUNT + 1] = arm; W[i * COUNT] = Math.max(0, 1 - taken - arm);
    }
    return W;
  }
  // neighbours share their weights a few times over, so that the skin bends in curves
  function soften(W, index, n, turns) {
    const next = new Float32Array(W.length), many = new Uint16Array(n);
    for (let t = 0; t < index.length; t++) many[index[t]] += 2;
    for (let turn = 0; turn < turns; turn++) {
      next.fill(0);
      for (let t = 0; t < index.length; t += 3) for (let e = 0; e < 3; e++) { const a = index[t + e] * COUNT, b = index[t + (e + 1) % 3] * COUNT; for (let c = 0; c < COUNT; c++) { next[a + c] += W[b + c]; next[b + c] += W[a + c]; } }
      for (let i = 0; i < n; i++) for (let c = 0; c < COUNT; c++) W[i * COUNT + c] = 0.4 * W[i * COUNT + c] + 0.6 * next[i * COUNT + c] / many[i];
    }
  }
  // a surface made in pose q tied to its bones: the four that hold a point most
  function tie(rig, q, m, step) {
    const n = m.positions.length / 3, W = weights(rig, q, m.positions), skinIndex = new Uint8Array(4 * n), skinWeight = new Float32Array(4 * n);
    soften(W, m.index, n, Math.round(12 / step));
    for (let i = 0; i < n; i++) {
      const row = Array.from(W.subarray(i * COUNT, (i + 1) * COUNT), (v, c) => [v, c]).sort((a, b) => b[0] - a[0]).slice(0, 4), s = row.reduce((t, e) => t + e[0], 0);
      row.forEach(([v, c], k) => { skinIndex[4 * i + k] = c; skinWeight[4 * i + k] = v / s; });
    }
    return {skinIndex, skinWeight};
  }
  function make(hand, rig, q, step) {
    const m = Hand3D.surface(hand, posture(q), step), n = m.positions.length / 3, {skinIndex, skinWeight} = tie(rig, q, m, step);
    // single points of hand3d.js's shade that stand out from their neighbours would show as specks
    for (let turn = 0; turn < 3; turn++) { const s = new Float32Array(n), k = new Uint16Array(n); for (let t = 0; t < m.index.length; t += 3) for (let e = 0; e < 3; e++) { const a = m.index[t + e], b = m.index[t + (e + 1) % 3]; s[a] += m.open[b]; s[b] += m.open[a]; k[a]++; k[b]++; } for (let i = 0; i < n; i++) m.open[i] = 0.35 * m.open[i] + 0.65 * s[i] / k[i]; }
    // a point without a fold carries the same number as the index finger's knuckle: far behind it, so that no fold is drawn between the two
    // (nor from a lone point of the palm's lines that hardly shows)
    for (let i = 0; i < 4 * n; i += 4) if (m.folds[i + 3] === 0 && m.folds[i + 2] === 0 && m.folds[i] === 0 || m.folds[i + 2] % 8 === 6 && m.folds[i + 3] < 0.03) m.folds.set([-9, 0, 0, 0], i);
    for (let i = 0; i < n; i++) {
      const z = m.positions[3 * i + 2];
      if (z < ARM.from) { const far = (ARM.from - z) * ARM.long, wide = 1 + 0.0014 * far; m.positions[3 * i] *= wide; m.positions[3 * i + 1] = m.positions[3 * i + 1] * (1 + 0.0009 * far); m.positions[3 * i + 2] = ARM.from - far; }
    }
    return {positions: m.positions, normals: m.normals, folds: m.folds, open: m.open, index: m.index, skinIndex, skinWeight, q: still(q)};
  }
  return {BONE, COUNT, HALF, FLAT, posture, numbers, still, tie, make};
})();
if (typeof module !== 'undefined') module.exports = HandSkin;

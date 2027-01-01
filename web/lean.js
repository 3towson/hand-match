// ------------------------------------------------------------------ finger thickness from the leaned phone
// The hand stays flat on the table, palm up, as in the scan; after the rounds from straight above the phone leans to the thumb's side and to the little finger's (30-50 degrees;
// frames with 'lean' in the manifest). Seen from an angle q beside it a finger shows an outline w with w^2 = P + Q cos 2q + R sin 2q: P the mean of its two axes squared, Q how much
// wider than thick it lies, R how far it has rolled over. Three views give all three. The two leaned views alone stand at right angles to each other, and the mean of their squares is
// nearly all there is to the circumference, however the finger has rolled; so an edge 0.2 mm off is 0.6 mm of circumference here, not several times that as with views a few degrees
// apart (fitFinger in measure.js, 7-10 mm too thick). Nothing but the phone moves: no pose to understand, and no finger that will not stretch alone.
const LEAN_FROM = 25;         // degrees beside a finger from which on a picture counts as leaned; the thumb points outwards, so the same lean is less beside it (LEAN_THUMB)
const LEAN_THUMB = 15;
// From a side the next finger hides the one behind it towards its base. Its outline then ends at the neighbour and comes out narrower: a change of more than this against the width
// from above, from one spot to the next 5 mm on, is no finger's own (thickness over width changes by up to 0.05 there, and half of that shows at 45 degrees).
const LEAN_STEP = 0.035;
// The hand has to lie as it did for the rounds: a finger lifted or bent towards the phone is nearer to it, and comes out wider than it is (scans of December 2026 in which the phone leaned:
// outlines up to 1.2 of the width, while the same fingers came out 5-13% shorter). A lean sideways changes no length along a finger, so the distance from its end to its creases
// is the test, finger by finger, and the distance between the outer knuckles for the whole picture (LiDAR's height of the palm is no test: from above it scatters by 5-12 mm itself).
const LEAN_LONG = 0.08, LEAN_SPAN = 0.13;      // the span came out 1.00-1.09 of the one from above in 18 leaned frames of hands that lay still
// Thickness over width of a finger of a grown-up, over its middle: 0.76-0.95 on the two hands there is a tape for. Outside this the views are wrong, not the finger.
const LEAN_USUAL = [0.7, 1.04];
// How far a finger can look different from its two sides, as a share of its mean (R / P): over this the two views do not belong to one finger lying still.
const LEAN_ROLL = 0.12;
// Outline over width that a finger can have at all: thickness over width 0.65 to 1.2.
const leanCan = (r, q) => { const s2 = Math.sin(q * Math.PI / 180) ** 2, v = r * r; return v > 1 - s2 + 0.42 * s2 && v < 1 - s2 + 1.44 * s2; };

// straight, leaned: measureFrame's results; shape: fingerShape's (its widths are the straight view). The answer has the form of summarizeSide's, so that applySide and addSideShape
// (web/side.js) take either; null when no finger was seen from a side.
// why (an object, optional): what was not used and for which reason, per finger.
function leanSide(straight, leaned, shape, why = {}) {
  const fingers = {}, rad = Math.PI / 180, mid = v => v.length ? median(v) : null, span = mid(straight.map(r => r.m._span).filter(Boolean));
  const flat = leaned.filter(r => !span || !r.m._span || Math.abs(r.m._span / span - 1) <= LEAN_SPAN);
  if (flat.length < leaned.length) why.hand = `turned or lifted in ${leaned.length - flat.length}/${leaned.length}`;
  // from the finger's end to its creases, mm
  const long = a => a && a.creases && a.creases[1] ? a.creases[1].d : null;
  for (const f of ['index', 'middle', 'ring', 'little', 'thumb']) {
    const thumb = f === 'thumb', from = thumb ? LEAN_THUMB : LEAN_FROM, along = r => thumb ? r.m._thumb_along : r.m._along && r.m._along[f];
    const own = thumb ? null : mid(straight.map(r => long(along(r))).filter(Boolean));
    const still = flat.filter(r => { const l = own && long(along(r)); return !l || Math.abs(l / own - 1) <= LEAN_LONG; });
    // the median outline at every spot, from one side: {d: [mm from the tip, mm, degrees]}
    const look = (frames, side) => { const at = {};
      for (const r of frames) for (const [d, w, q] of (along(r) || {widths: []}).widths) if (!side || q * side >= from) (at[d] = at[d] || []).push([w, q]);
      const need = Math.max(3, 0.4 * Math.max(0, ...Object.values(at).map(v => v.length)));
      return Object.fromEntries(Object.entries(at).filter(([, v]) => v.length >= need).map(([d, v]) => [d, {w: median(v.map(x => x[0])), q: median(v.map(x => x[1])), sd: (pct(v.map(x => x[0]), 75) - pct(v.map(x => x[0]), 25)) / 1.35}])); };
    const above = look(straight), ds = Object.keys(above).map(Number).sort((a, b) => a - b), sides = {};
    for (const side of [1, -1]) {
      const seen = look(still, side), ok = {}; let before = null, gap = 0;
      for (const d of ds) {
        if (d < 10) continue;                                // the rounded tip and the nail
        const r = seen[d] && seen[d].w / above[d].w;
        if (r == null || !leanCan(r, seen[d].q) && !thumb || before != null && Math.abs(r - before) > LEAN_STEP * (1 + gap)) { if (++gap > 1) break; continue; }
        ok[d] = seen[d]; before = r; gap = 0;
      }
      if (Object.keys(ok).length >= 4) sides[side] = ok;
    }
    if (still.length < flat.length) why[f] = `length ${still.length}/${flat.length}`;
    const got = Object.values(sides); if (!got.length) { why[f] = (why[f] || '') + ' not seen'; continue; }
    // how far the finger has rolled, from the spots seen from both sides; used where only one side sees it
    const solve = (views, roll) => { const rows = views.map(v => { const s = Math.sin(2 * v.q * rad); return [1 + (roll == null ? 0 : roll * s), Math.cos(2 * v.q * rad), ...(roll == null ? [s] : []), v.w * v.w]; }), n = rows[0].length - 1;
      const A = Array.from({length: n}, (_, i) => Array.from({length: n + 1}, (_, j) => rows.reduce((t, r) => t + r[i] * r[j], 0)));
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) { const k = A[j][i] / A[i][i]; for (let l = i; l <= n; l++) A[j][l] -= k * A[i][l]; }
      const x = A.map((r, i) => r[n] / r[i]); return {P: x[0], Q: x[1], R: roll == null ? x[2] : roll * x[0]}; };
    const both = ds.filter(d => sides[1] && sides[-1] && sides[1][d] && sides[-1][d]), full = both.map(d => { const s = solve([above[d], sides[1][d], sides[-1][d]]); return s.R / s.P; }), roll = full.length ? median(full) : 0;
    if (thumb && !both.length) { why[f] = 'one side only'; continue; }                                           // it lies on its side: its two axes need all three views
    if (!thumb && Math.abs(roll) > LEAN_ROLL) { why[f] = `roll ${roll.toFixed(2)}`; continue; }
    const wide = {}, thick = {};
    for (const d of ds) {
      const v = got.map(s => s[d]).filter(Boolean); if (!v.length) continue;
      const e = solve([above[d], ...v], v.length === 2 ? null : roll), H = Math.hypot(e.Q, e.R), a = e.P + (thumb ? H : e.Q), b = e.P - (thumb ? H : e.Q);
      if (!(b > 0.35 * a && b < 1.5 * a)) continue;
      wide[d] = thumb ? Math.sqrt(a) : above[d].w; thick[d] = Math.sqrt(b);
    }
    const line = o => SIDE_AT.map(d => { const a = Math.floor(d / SHAPE_STEP) * SHAPE_STEP, b = a + SHAPE_STEP; return o[a] != null && (d === a || o[b] != null) ? o[a] + (d === a ? 0 : (o[b] - o[a]) * (d - a) / SHAPE_STEP) : null; });
    const out = {width: line(wide), thickness: line(thick), sets: got.length, roll: Math.round(roll * 1000) / 1000};
    if (!out.thickness.some(x => x != null)) continue;
    const usual = out.thickness.map((t, k) => t != null && SIDE_AT[k] >= 15 && SIDE_AT[k] <= 45 ? t / out.width[k] : null).filter(Boolean), share = mid(usual);
    if (!thumb && share != null && (share < LEAN_USUAL[0] || share > LEAN_USUAL[1])) { why[f] = `thickness/width ${share.toFixed(2)}`; continue; }
    out.spread = median(got.flatMap(s => Object.values(s).map(v => 2 * v.sd)));
    sideTrend(out, f);
    const thumbs = thumb ? straight.map(r => r.m._thumb_along && r.m._thumb_base != null ? r.m._thumb_along.base : null).filter(x => x > 0) : [];
    for (const [spot, at] of thumb ? [['base', thumbs.length ? median(thumbs) : null]] : [['base', shape[f] && shape[f].base], ['mid', shape[f] && shape[f].middle]]) {
      if (at == null) continue;
      const width = sideAt(out.width, at, 8), t = sideAt(out.thickness, at, 2.5), est = t == null && width != null && out.ratio != null;
      out[spot] = {at, width, thickness: est ? width * sideRatio(out, at, spot) : t, est};
    }
    fingers[f] = out;
  }
  return Object.keys(fingers).length ? {v: 2, app: VERSION, way: 'lean', at: SIDE_AT, fingers, measured: Object.keys(fingers)} : null;
}

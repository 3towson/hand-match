// Measuring code shared by every platform: the web page (index.html, with web/site/stray.js) and the app's calculation page
// (ios/Shared/engine.html, built by tools/make_engine.py with web/measure/engine_main.js). It measures one frame
// from a colour image, LiDAR depth and the 21 tracked hand points (measureFrame), sums frames up (summarize) and fills
// the results table. It needs the result section of index.html (<section id="out">) and the #status / #prog elements.
// The version the owner sees in the app and next to every result, and the only place it is set (tools/make_engine.py
// copies it into the app). The first number goes up when measured values change, the second when only the rest of the
// app does. Every app file handed out gets a new one and a row in docs/VERSIONS-TH.md, with its errors on real scans.
const VERSION = '43';
// Only Hand Match Dev opens its page with ?dev (Paper.dev in ios/Shared/Paper.swift): what the owner has not yet ordered for Hand Match, the app for everyone, too. In the tools: compare_scans.py --dev.
let DEV = new URLSearchParams(location.search).has('dev');
const $ = id => document.getElementById(id);
const statusEl = $('status'), progEl = $('prog');
const say = (t, p) => { statusEl.textContent = t; if (p != null) progEl.style.width = Math.round(p * 100) + '%'; };
const FINGERS = {thumb: [1, 2, 3, 4], index: [5, 6, 7, 8], middle: [9, 10, 11, 12], ring: [13, 14, 15, 16], little: [17, 18, 19, 20]};
const TH = {thumb: 'นิ้วโป้ง', index: 'นิ้วชี้', middle: 'นิ้วกลาง', ring: 'นิ้วนาง', little: 'นิ้วก้อย'};
const SHORT = {thumb: 'T', index: 'I', middle: 'M', ring: 'R', little: 'L'};

// ------------------------------------------------------------------ small maths
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => Math.hypot(...a), dist3 = (a, b) => norm(sub(a, b));
const v2 = (a, b) => [b[0] - a[0], b[1] - a[1]], len2 = a => Math.hypot(a[0], a[1]);
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const unit2 = a => { const l = len2(a) || 1; return [a[0] / l, a[1] / l]; };
const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); if (!s.length) return NaN; const i = (s.length - 1) * q / 100, lo = Math.floor(i); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo); };
function smallestEig(C) {                                     // Jacobi on a symmetric 3x3
  const A = C.map(r => r.slice()), V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 30; it++) {
    let p = 0, q = 1;
    if (Math.abs(A[0][2]) > Math.abs(A[p][q])) { p = 0; q = 2; }
    if (Math.abs(A[1][2]) > Math.abs(A[p][q])) { p = 1; q = 2; }
    if (Math.abs(A[p][q]) < 1e-12) break;
    const th = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]), c = Math.cos(th), s = Math.sin(th);
    for (let k = 0; k < 3; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
    for (let k = 0; k < 3; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
    for (let k = 0; k < 3; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
  }
  let m = 0; for (let i = 1; i < 3; i++) if (A[i][i] < A[m][m]) m = i;
  return [V[0][m], V[1][m], V[2][m]];
}
function rgb2lab(r, g, b) {
  const f = c => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  const R = f(r), G = f(g), B = f(b);
  const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.9505, Y = 0.2126 * R + 0.7152 * G + 0.0722 * B, Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.089;
  const t = v => v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116;
  return [116 * t(Y) - 16, 500 * (t(X) - t(Y)), 200 * (t(Y) - t(Z))];
}
const ramanujan = (a, b) => { const h = (a - b) ** 2 / (a + b) ** 2; return Math.PI * (a + b) * (1 + 3 * h / (10 + Math.sqrt(4 - 3 * h))); };

// ------------------------------------------------------------------ geometry
function scaledK(k, W) { const s = Math.abs(2 * k[2] - W) < 0.1 * W ? 1 : W / (2 * k[2]); return k.map(v => v * s); }
function ray(u, v, K) { return [(u - K[2]) / K[0], (v - K[3]) / K[1], 1]; }
function to3d(pt, h, K, pl) { const r = ray(pt[0], pt[1], K), t = (h - pl.d) / dot(pl.n, r); return [r[0] * t, r[1] * t, r[2] * t]; }
// How far beside a finger the camera stands, in degrees from straight above it: + on the thumb's side (to: the image direction from the little finger to the index finger)
function besideDeg(q, axis, to, h, K, pl) {
  const c = to3d(q, h, K, pl), at = d => sub(to3d([q[0] + d[0], q[1] + d[1]], h, K, pl), c), a = at(axis), s = cross(a, pl.n), k = dot(s, at(to)) < 0 ? -1 : 1;
  return Math.atan2(-k * dot(c, s) / norm(s), Math.abs(dot(c, pl.n))) * 180 / Math.PI;
}
// The same along the finger: how far the phone is towards the end the axis points to (- towards its other end).
function alongDeg(q, axis, h, K, pl) {
  const c = to3d(q, h, K, pl), a = sub(to3d([q[0] + axis[0], q[1] + axis[1]], h, K, pl), c);
  return Math.atan2(-dot(c, a) / norm(a), Math.abs(dot(c, pl.n))) * 180 / Math.PI;
}
function obliqueCos(q, axis, h, K, pl) {
  const c = to3d(q, h, K, pl), a = sub(to3d([q[0] + axis[0], q[1] + axis[1]], h, K, pl), c), al = norm(a) || 1;
  const a3 = a.map(x => x / al), cl = norm(c), r = c.map(x => x / cl), rp = sub(r, a3.map(x => x * dot(r, a3)));
  return Math.abs(dot(rp, pl.n)) / (norm(rp) || 1);
}
function fitPlane(pts) {
  if (pts.length < 50) return null;
  let best = null, bestN = -1;
  for (let it = 0; it < 300; it++) {
    const a = pts[(Math.random() * pts.length) | 0], b = pts[(Math.random() * pts.length) | 0], c = pts[(Math.random() * pts.length) | 0];
    const n = cross(sub(b, a), sub(c, a)), nl = norm(n);
    if (nl < 1e-6) continue;
    const nn = n.map(x => x / nl), d = -dot(nn, a);
    let cnt = 0;
    for (const p of pts) if (Math.abs(dot(nn, p) + d) < 4) cnt++;
    if (cnt > bestN) { bestN = cnt; best = {nn, d}; }
  }
  return {...planeOf(pts.filter(p => Math.abs(dot(best.nn, p) + best.d) < 4)), ratio: bestN / pts.length};
}
function planeOf(inl) {                                        // least squares through points that lie on it
  const m = [0, 1, 2].map(i => inl.reduce((s, p) => s + p[i], 0) / inl.length);
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of inl) { const q = sub(p, m); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += q[i] * q[j]; }
  let n = smallestEig(C), d = -dot(n, m);
  if (d < 0) { n = n.map(x => -x); d = -d; }
  return {n, d};
}
// The table under the hand, for scans with the hand left in place (Hand Match Dev from version 35): of the ground around the fingers only what has the colour of the ground right beside them.
// A laptop a few centimetres past the fingertips gave one tilted plane through table and laptop, 3.6-7 degrees off, and the hand came out up to 5.7 mm short, another amount in every scan
// (2027-01-01); a cutting mat is thicker than the desk around it, too. And of that only what goes on level with the ground beside them, for a thing of the table's own colour, a silver laptop on
// a white desk. On 82 scans of one hand against the tape: sd 1.38 -> 1.10 mm, largest 5.7 -> 3.0; the colour alone 1.14, the level alone 1.35 (the laptop can stand too near for it). Glass: no better.
// beside the fingers: up to so many hand widths (index to little knuckle); how far a colour may be off; points needed; mm a point may lie off the plane, and how often they are chosen anew
// most: where the ground's middle colour (L, a and b each taken by itself) is that of less than so much of the ground beside the fingers, it is nobody's; other: how much of that ground then has to be the same in another light
const GROUND = {beside: 0.7, ab: 12, L: 25, least: 120, off: 3, rounds: 3, most: 0.5, other: 0.08};
// Somebody's shadow over the arm and a part of the sheet under the hand, the floor around it (2027-01-02): no colour had the half of the ground, so the middle one was a mixture, fitted a tenth of the lit paper
// and all of the shaded strip along the thumb, and the plane through that was 4 degrees off: 4.3 mm short without a word. Now the commonest colour counts, and with it the same hue in the other light, shaded or lit: 0.7 short.
// Only where there is such another light: on a black glass tablet no colour has the half either, there LiDAR reads the commonest one far too deep (1 to 7 mm too long became 8 to 10). That is one shaded scan against 130
// others, of which none moves by over 0.2 mm; only for Hand Match Dev so far.
function lightAndShade(beside, mid) {                          // the ground beside the fingers, its middle colour -> [mid], or [its commonest colour, the same in the other light]
  const fits = m => s => Math.hypot(s.lab[1] - m[1], s.lab[2] - m[2]) < GROUND.ab && Math.abs(s.lab[0] - m[0]) < GROUND.L, middle = list => [0, 1, 2].map(k => median(list.map(s => s.lab[k])));
  if (!DEV || beside.filter(fits(mid)).length >= GROUND.most * beside.length) return [mid];
  let same = [];
  for (let i = 0; i < beside.length; i += Math.max(1, beside.length / 150 | 0)) { const like = beside.filter(fits(beside[i].lab)); if (like.length > same.length) same = like; }
  const own = middle(same), hue = beside.filter(s => Math.hypot(s.lab[1] - own[1], s.lab[2] - own[2]) < GROUND.ab);
  const [other] = [hue.filter(s => s.lab[0] <= own[0] - GROUND.L), hue.filter(s => s.lab[0] >= own[0] + GROUND.L)].sort((a, b) => b.length - a.length);
  return other.length >= GROUND.other * beside.length ? [own, middle(other)] : [mid];
}
function ownGround(pts, fingerPts, span, img, W, H, K) {         // pts: the ground all around the fingers -> the plane, as fitPlane's
  const seen = pts.map(p => {
    const u = p[0] / p[2] * K[0] + K[2] + 0.5, v = p[1] / p[2] * K[1] + K[3] + 0.5, c = [0, 0, 0];
    for (const [a, b] of [[0, 0], [2, 0], [0, 2], [2, 2]]) { const o = (Math.min(H - 1, (v + b) | 0) * W + Math.min(W - 1, (u + a) | 0)) * 4; for (let k = 0; k < 3; k++) c[k] += img[o + k] / 4; }
    return {lab: rgb2lab(c[0], c[1], c[2]), beside: fingerPts.some(f => Math.hypot(u - f[0], v - f[1]) < GROUND.beside * span)};
  });
  const beside = seen.filter(s => s.beside);
  if (beside.length < GROUND.least) return fitPlane(pts);
  const mids = lightAndShade(beside, [0, 1, 2].map(k => median(beside.map(s => s.lab[k]))));
  const alike = s => mids.some(mid => Math.hypot(s.lab[1] - mid[1], s.lab[2] - mid[2]) < GROUND.ab && Math.abs(s.lab[0] - mid[0]) < GROUND.L);
  const own = pts.filter((_, i) => alike(seen[i])), use = own.length >= GROUND.least ? own : pts, near = pts.filter((_, i) => seen[i].beside && (use === pts || alike(seen[i])));
  let pl = fitPlane(near.length >= GROUND.least ? near : use);
  for (let k = 0; pl && k < GROUND.rounds; k++) { const on = use.filter(p => Math.abs(dot(pl.n, p) + pl.d) < GROUND.off); if (on.length < 50) break; pl = {...planeOf(on), ratio: on.length / use.length}; }
  return pl;
}
// The table by a sheet of A4 (web/measure/paper.js) against LiDAR's, along the line of sight to the palm: {ok, far: how much farther away the sheet puts it, as a share, turn: degrees between the two}.
const SHEET_FITS = {far: 0.04, turn: 6};
function sheetFits(sheet, ground, sight) {
  const far = sheet.d / dot(sheet.n, sight) / (ground.d / dot(ground.n, sight)) - 1, turn = Math.acos(Math.min(1, dot(sheet.n, ground.n))) * 180 / Math.PI;
  return {ok: Math.abs(far) < SHEET_FITS.far && turn < SHEET_FITS.turn, far, turn};
}
function bendDeg(lm) {
  let worst = 0;
  for (const f of ['index', 'middle', 'ring', 'little']) {
    const id = FINGERS[f], a = v2(lm[id[0]], lm[id[1]]), b = v2(lm[id[1]], lm[id[3]]);
    const c = (a[0] * b[0] + a[1] * b[1]) / ((len2(a) * len2(b)) || 1);
    worst = Math.max(worst, Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI);
  }
  return worst;
}
// Angle between the index and the little finger, knuckle to tip, in the image (degrees): how far the fingers are spread.
function spreadDeg(lm) {
  const a = v2(lm[5], lm[8]), b = v2(lm[17], lm[20]);
  return Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1])) * 180 / Math.PI;
}
// Spreading the fingers widens the hand at the knuckles (the muscles between the knuckles bulge, the bases of the index
// and little finger swing out). On the owner's 29 palm-up scans hand width rose 0.10 mm per degree of spread, the same
// frame by frame (0.094) as scan by scan (0.102): fingers spread 50-57° gave about 3-4 mm more than 25-30°. So hand
// width is brought to a spread of SPREAD_REF (fingers relaxed, a little apart), which cut the scan-to-scan spread of
// hand width from 1.34 to 0.81 mm (sd). Only measured on palm-up scans and one hand. Two scans with the fingers closed
// (2026-12-23) follow it too: with 0.115 per degree from 0 to 60°, 41 scans of that hand agree within 0.5 mm (sd).
const SPREAD_REF = 25, SPREAD_K = 0.115;

// ------------------------------------------------------------------ hand or table, by colour
// A sample of Lab colours as up to k groups (k-means, started evenly along the lightness), each with its middle m and
// spread v; groups with under 3% of the samples are left out. One group for the hand and one for the table was not
// enough: on wood, cloth or a table close to skin the red fingers or the bright ball of the thumb went to the table
// (2026-12-22).
function colourGroups(px, k) {
  const byL = [...px].sort((a, b) => a[0] - b[0]);
  let mid = Array.from({length: k}, (_, i) => byL[Math.floor((i + 0.5) * px.length / k)]), groups = [];
  for (let it = 0; it < 12; it++) {
    groups = mid.map(() => []);
    for (const c of px) { let best = 0, bd = Infinity; mid.forEach((q, i) => { const d = (c[0] - q[0]) ** 2 + (c[1] - q[1]) ** 2 + (c[2] - q[2]) ** 2; if (d < bd) { bd = d; best = i; } }); groups[best].push(c); }
    mid = mid.map((q, i) => groups[i].length ? [0, 1, 2].map(j => groups[i].reduce((t, c) => t + c[j], 0) / groups[i].length) : q);
  }
  return groups.filter(g => g.length >= 0.03 * px.length).map(g => {
    const m = [0, 1, 2].map(i => median(g.map(c => c[i]))), v = [0, 1, 2].map(i => Math.max(9, median(g.map(c => (c[i] - m[i]) ** 2)) * 2.2));
    return {share: g.length / px.length, m, v, size: Math.log(v[0] * v[1] * v[2]), len: (m[0] + 16) ** 2 / v[0] + m[1] ** 2 / v[1] + m[2] ** 2 / v[2]};
  });
}
// How far (Lab) the skin's main colour lies from the nearest colour that makes up a good part of the table. The edges of the hand
// cannot be trusted under NEAR_SKIN: on a table 1-8 away (2026-12-25) the fingers' outline jumped by 2-10 mm from frame to frame and
// hand width came out 1-1.6 mm too large; the ten other surfaces scanned, 15-60 away, worked.
const NEAR_SKIN = 11;
const colourGap = (skins, tables) => { const s = skins.reduce((a, b) => b.share > a.share ? b : a).m; return Math.min(...tables.filter(g => g.share >= 0.15).map(g => norm(sub(g.m, s)))); };
const NEAR_SKIN_TIP = 'ปูกระดาษขาวหรือแผ่นสีเข้มรองมือ แล้วลองใหม่';
// How badly colour c fits the groups (lower is better). With `shade`, a group's own colour in shadow fits too: less light
// moves a colour along the straight line to black, which in Lab is (-16, 0, 0), so c is compared with the nearest point
// of that line, down to `shade` of the way (0.45 is about a tenth of the light), for a small price. Without this the shadow
// beside the hand on a light table was taken for skin: hand width 6 mm too wide on average (2026-12-22, painted tables).
// Light coming back from the hand makes a real shadow yellower (b 5 -> 14 on rough plaster) but hardly redder (a 1 -> 4,
// shaded skin has 18), so only b may drift; letting a drift too cut the shaded side off the fingers.
function colourFit(c, groups, shade) {
  const L = c[0] + 16, a = c[1], b = c[2];                     // plain numbers: this runs for every pixel of the picture
  let best = Infinity;
  for (let k = 0; k < groups.length; k++) {
    const q = groups[k], m = q.m, v = q.v, mL = m[0] + 16;
    let g = 1;
    if (shade) { g = (L * mL / v[0] + a * m[1] / v[1] + b * m[2] / v[2]) / q.len; g = g > 1 ? 1 : g < shade ? shade : g; }
    const dL = L - g * mL, da = a - g * m[1], db = b - g * m[2];
    const vb = v[2] + 225 * (1 - g) * (1 - g);                 // the deeper the shadow, the yellower it may be
    const d = dL * dL / v[0] + da * da / v[1] + db * db / vb + q.size + (g < 1 ? Math.log(vb / v[2]) : 0) + 2 * Math.min(1, (1 - g) / 0.1);
    if (d < best) best = d;
  }
  return best;
}
// Skin in the hand's own shade, the dark rim of fingers and palm on the side away from the light: as dark as the ground is there, so on orange tiles it went to the ground and every finger
// came out 1 mm too narrow (2027-01-01). Only the hue tells them apart, so a pixel may be shaded skin only where a and b alone are nearer to the skin's than to any of the ground's, each
// down to a part of its light, and red enough (a laptop's shadow beside the hand has a 6 where the rim has 20). On tables whose colour is near the
// skin's (gap, colourGap) nothing changes: there it made fingers wider that were right.
// On 99 scans of one hand against the tape: finger circumference 1.64 -> 1.45 mm off at the middle segment, 2.06 -> 1.85 at the base, hand width 0.59 -> 0.54.
// The numbers were chosen on the scans on tiles; on two made after that the widths were right again (circumference 3 mm too small before, within 1 now).
const SHADE = {skin: 0.5, off: 10, nearer: 0.8, red: 0.6, gap: 20};
function skinShade(skins, tables) {
  const main = skins.reduce((a, b) => b.share > a.share ? b : a), some = skins.filter(g => g.share >= 0.15 || g === main);
  const off = (c, m, lo) => { const g = Math.max(lo, Math.min(1, (c[1] * m[1] + c[2] * m[2]) / (m[1] * m[1] + m[2] * m[2] || 1))); return Math.hypot(c[1] - g * m[1], c[2] - g * m[2]); };
  return c => {
    if (c[1] <= SHADE.red * main.m[1]) return false;
    const s = Math.min(...some.map(g => off(c, g.m, 0.6)));
    return s < SHADE.off && s < SHADE.nearer * Math.min(...tables.map(g => off(c, g.m, 0.45)));
  };
}
// How dark skin may be on an arm that lies in the shade (see `dim` in measureFrame), as a share of the hand's main skin colour on the line to black: `more` under the share of the arm's middle colour, because
// its sides are darker still. null when the arm is not in the shade: lighter than from, darker than to (no shadow leaves so little), or off the line (a sleeve). Half of the places looked at have to be
// dark, so a watch or a hair tie is none; without that a brown one passed for skin and its edge for the crease (up to 14 mm off on painted copies).
const DIM = {from: 0.85, to: 0.5, off: 8, more: 0.25};
function armShade(skin, places) {
  if (places.length < 50) return null;
  const c = [0, 1, 2].map(i => median(places.map(p => p[i]))), g = (c[0] + 16) / (skin[0] + 16);
  return g < DIM.from && g > DIM.to && Math.hypot(c[1] - g * skin[1], c[2] - g * skin[2]) < DIM.off ? g - DIM.more : null;
}

// Where the bare skin ends up the arm: a sleeve, a watch or a hair tie changes the colour of the wrist at once, skin only slowly. tone: the
// mean Lab of a strip across the wrist every 0.5 mm, from the fingers' side up the arm, and its height above the table (a strip that has left
// the arm sees the table, which is no sleeve). The first place where the next 3 mm are of another colour than
// the 10 mm before them: the index into tone where the jump is half done, or -1. Size of the jump, as here (over 1 = cover): at most 0.9 in 658 frames of all 93 real scans (bare
// wrists), 1.4 and more in painted copies with cuffs, straps and hair ties of eight colours. A sleeve of the skin's own colour is not seen.
// shade: the arm lies in a shadow that leaves skin no darker than this share (armShade): a jump to darker skin is then the shadow's edge, no cover.
const COVER_L = 17, COVER_AB = 21;
function coverStart(tone, shade) {
  const mid = (a, b) => [0, 1, 2].map(i => median(tone.slice(a, b).filter(Boolean).map(c => c[i])));
  for (let i = 20; i <= tone.length - 6; i++) {
    const skin = mid(i - 20, i), d = sub(mid(i, i + 6), skin);
    if ((d[0] / COVER_L) ** 2 + (d[1] * d[1] + d[2] * d[2]) / COVER_AB ** 2 <= 1) continue;
    if (shade) { const g = 1 + d[0] / (skin[0] + 16); if (g > shade && g < 1 && Math.hypot(d[1] + (1 - g) * skin[1], d[2] + (1 - g) * skin[2]) < 6) continue; }
    const to = [0, 1, 2, 3, 4, 5].map(k => tone[i + k] ? dot(sub(tone[i + k].slice(0, 3), skin), d) / dot(d, d) : 1), k = to.findIndex(x => x >= 0.5);
    return median(tone.slice(i + 4, i + 9).filter(Boolean).map(c => c[3])) > 10 ? i + Math.max(0, k) : -1;
  }
  return -1;
}
// The tracked wrist point lies within a few mm of the crease in good light (-6.5 to +1.2 mm, 1 to 95% of 636 real frames, + = the crease is nearer
// the fingers). So where something covers the wrist up to COVER_HIDES mm past that point, the crease is probably under it, and the dark
// lines still in view are lines of the palm.
const GLARE_L = 96;                                              // a wrist this light is bleached: no crease left to see (real scans: up to L 94)
const COVER_HIDES = 5, COVER_RIM = 2;                            // rim: its shadow on the skin beside it, not searched

// Painted nails: polish is much redder than the finger's own pad, or as red and far less yellow (pink). Over 1 = polish. On 936 fingertips of all 93 real
// scans skin reached 0.77, red and pink polish painted on copies 1.2 and more. Polish of the skin's own colour is not told apart.
// In glaring light the pad is bleached and the flesh at the very tip is redder than it, but of the same hue (3 mm too short on a painted copy), so
// polish has to be redder than any skin, or, where the pad still has the colour of skin, of a hue 14 degrees or more towards blue, or much darker.
const polish = (c, pad) => {
  const hue = q => Math.atan2(q[2], q[1]) * 180 / Math.PI;
  return c[1] > 45 || pad[1] > 12 && (hue(pad) - hue(c) > 14 || c[0] < pad[0] - 25) ? Math.max(c[1] - pad[1], (c[1] - pad[1] - c[2] + pad[2]) / 1.2) / 12.5 : 0;
};
// A ring: less red than the finger and of another colour, or very much lighter or darker. Over 1 = ring; the creases and shadows at the base
// of the same 936 fingers reached 0.83, painted gold, silver and black rings 1.3 and more.
const ringLike = (c, skin) => Math.max(Math.min((skin[1] - c[1]) / 8, Math.hypot(c[1] - skin[1], c[2] - skin[2]) / 16), Math.abs(c[0] - skin[0]) / 33);

// ------------------------------------------------------------------ per frame measurement
// Where a finger's base is measured: WEB_UP mm above the web beside it (the nearer one to the tip), where the tape of both hands went round (owner, 2026-12-28). It was 55% of the way
// between the tracked knuckle and joint, 1-6 mm above the web, where the finger already widens into the hand and its neighbours hide it from the side. BASE_SHARE: the
// same place as a share of that way (middle of 12 scans of two hands; the thumb's, between its two joints, of 17), for fingers held together, where no web is seen.
const WEB_UP = 10, BASE_SHARE = {index: 0.72, middle: 0.65, ring: 0.8, little: 0.87, thumb: 0.7};
// The web between thumb and index finger of a flat hand: the lowest place between them that is still table, from 10 mm above the index finger's knuckle towards the wrist, out to the
// thumb's tip. on(x, y): is this pixel hand; px: pixels in a mm. Image point, or null when no table is seen there. The thumb's base is measured WEB_UP above it too: 55% of the way between its
// joints lay 4-6 mm past the web on one hand, in the flesh of the palm (circumference 9.5 mm too large, 2026-12-28).
function thumbWeb(on, lm, px) {
  const d = unit2(v2(lm[9], lm[0])), t = v2(lm[5], lm[4]), k = t[0] * d[0] + t[1] * d[1], n = unit2([t[0] - k * d[0], t[1] - k * d[1]]), wrist = v2(lm[5], lm[0]), end = (wrist[0] * d[0] + wrist[1] * d[1]) / px + 10, out = Math.min(60, (t[0] * n[0] + t[1] * n[1]) / px);
  let best = null;
  for (let x = 0; x <= out; x += 1.5) {
    const at = y => [lm[5][0] + (n[0] * x + d[0] * (y - 10)) * px, lm[5][1] + (n[1] * x + d[1] * (y - 10)) * px]; if (on(...at(0))) continue;
    let y = 0; while (y < end && !(on(...at(y + 0.5)) && on(...at(y + 1)))) y += 0.5;
    if (y < end && (!best || y > best.y)) best = {y, p: at(y)};
  }
  return best && best.p;
}
const FH = {index: 8, middle: 8, ring: 7.5, little: 6.5, thumb: 9};   // height of each finger's centre line above the table (mm)
// The shape of a finger (alongFinger, fingerShape): a width every SHAPE_STEP mm from the tip, and where the creases of
// the end joint and the middle joint are looked for, as shares of the finger from the tip to the knuckle.
const SHAPE_STEP = 5, CREASE_AT = [[0.17, 0.38], [0.42, 0.62]];
// The last fold at a finger's base on the palm side, where a ruler on the finger ends (E1-13; <finger>_fold, from the end of the flesh). Looked for (baseFold) from before[f][0] to
// before[f][1] mm before the tracked knuckle: on 110 real scans it lies 11-18 before it (ring finger 10-17, little finger 6-14). The webs beside the finger tell nothing more (tried).
// cols: strips along the finger, as shares of its width from its middle, one place every step mm; the fold may cross them at a slant. dark: how much darker than the skin 4 mm around it.
// Over dark are 98.7% of 917 folds (finger and round), and a line on the bare finger 23-33 mm before the knuckle, where no fold is, in 0.7% of 684. Middle and ring finger often have two folds,
// 3.5-5 mm apart: of those at least share[f] as dark as the darkest the one nearest the palm counts (owner, 2026-12-29). The ring finger's was only 0.4 as dark as the other in one scan (4.8 mm short);
// the index finger has one fold, but on one hand a line of the palm 5-6 mm past it, 0.6 as dark (5.9 mm long), so its window ends before that (both found in the scans of 2026-12-29).
// Nearer than apart to a darker fold is no fold of its own but the same one, crossed at another slant.
const FOLD = {cols: [-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3], step: 0.5, reach: 20, before: {index: [20, 11], middle: [20, 10], ring: [20, 9.5], little: [17, 5]}, slant: 0.6, dark: 0.012,
  share: {index: 0.5, middle: 0.5, ring: 0.3, little: 0.5}, apart: 3};
// Without LiDAR: height of the palm-side wrist crease above the table (the back of the hand). LiDAR read 42 mm (median
// of 69 frames, quartiles 41.5-42.9) on the owner's 14 latest scans; with LiDAR's 35 mm fallback a card frame came out
// 1.3 mm long. From one hand: wrists of other sizes will be off by a few mm, about 0.2 mm of hand length per mm.
const CREASE_H_NO_DEPTH = 42;
// The patch of the wrist that is looked at with a sheet of paper (wristPatch, creaseTogether): mm between its places, and how far it reaches into the palm and up the arm
// from the tracked wrist point and to both sides of the arm's middle.
const WRIST = {along: 0.5, across: 1, palm: 32, arm: 46, half: 40};
// Where the knuckles are, in mm past the web beside them along the finger, for frames on a sheet of paper. Every constant that starts from a knuckle (hand width, the folds, the
// creases) was found with the points of an iPhone 13 Pro; the iPhone XR puts its knuckles about 10 mm nearer the fingertips, where the hand is wider the more the fingers are
// spread: width 0.8-1.7 mm too large on three of five scans, folds 4-6 mm short (2026-12-31). The webs are seen, not guessed, so the knuckles are put back from there.
// Medians of 12 LiDAR scans (sd 0.9-1.9; the XR: 1.6, 0.6, 4.4, 7.0, -1.0, 3.7). A finger between two webs uses both.
const KNUCKLE_PAST_WEB = {index: [['middle', 12.3]], middle: [['index', 9.7], ['ring', 13.3]], ring: [['middle', 14.9], ['little', 6.4]], little: [['ring', 9.1]]};
// With LiDAR only the width line starts from them, and in Hand Match Dev only (42): on the second hand the iPhone 13 Pro puts the little finger's knuckle 5 mm too far into the palm, the line lay aslant and the
// hand came out 3.1 mm too wide (17 scans; 0.8 now). In glare between the fingers and on tables of the skin's colour a web is seen too near the fingertips: a knuckle moved that way by more than this (mm) is
// not believed and the line starts from the tracked ones. 3-8 and 10-12 do the same on 120 scans of two hands.
const KNUCKLE_OUT = {index: 4, little: 10};
// A tape laid on the hand follows the skin: down from the wrist crease (about 42 mm above the table) over the palm to the
// fingertip. That is longer than the distance along the table, which a ruler or a caliper gives. Hand length is the tape's
// (owner, 2026-12-23); SKIN_EXTRA is the difference where LiDAR cannot show it (median of 39 scans, 4.4-7.2 mm).
// The scale itself is right: a laptop lid of 253.5 mm measures 254.0 this way, a 420 mm mouse pad 417.1.
// TAPE_EXTRA is calibrated: what the tape still read more, on average over 49 scans of one hand (relaxed fingers lie a
// little bent, a tape does not lie quite straight). On a second hand it pointed the same way. It needs more hands.
const SKIN_EXTRA = 5.1, TAPE_EXTRA = 1.7;
// A nail reaching at least this far past the flesh (mm) is left out of the finger and hand length (fleshEnd). On 43 real
// scans of hands without long nails, 4,200 fingertips read -0.1 mm (median) and all but a few in glare under 1 mm; on
// the scans with long nails 1.3-6 mm.
const NAIL_MIN = 1, RED_NAIL = 6;                             // RED_NAIL: how much less red than reddish ground a nail is, at least (a* of Lab)
// A long nail is not finger: with the palm up it sticks out past the flesh and the outline ends at the nail. Nails and
// tables are pale where skin is red (a* of Lab), so the flesh ends where the redness has come a third of the way from
// the table's to the finger pad's (glare bleaches skin, and a third is still reached there), on the ray along the
// finger where that is farthest out. nail = how far the outline reaches past it (mm). at(s, e): the picture's point s finger
// widths beside the axis and e px along it, ext: where the outline ends, labAt(x, y): the colour there. Red and pink polish is as red as
// flesh, so it is told apart from the finger pad's own colour (polish).
function fleshEnd(at, ext, hm, labAt, K, pl, both) {
  const A = at(0, ext), B = at(0, ext - 20), mmpx = dist3(to3d(A, hm, K, pl), to3d(B, hm, K, pl)) / 20, rays = [];
  for (let s = -0.6; s <= 0.61; s += 0.15) rays.push({s, lab: Array.from({length: 33}, (_, k) => labAt(...at(s, ext - (k / 2 - 2) / mmpx)))});   // 2 mm outside to 14 mm inside
  const own = rays.filter(r => Math.abs(r.s) < 0.35).flatMap(r => r.lab.slice(24)), tone = [0, 1, 2].map(i => median(own.map(c => c[i])));
  // polish covers a good part of what lies outside the flesh, or there is none; its edge is where it is less than half as strong. "Polish" deep in
  // the finger is flesh beside a lamp's reflection, which bleaches the pad's colour (a real scan came out 4 mm too long before this was asked)
  for (const r of rays) { r.red = r.lab.map(c => c[1]); r.paint = r.lab.map(c => polish(c, tone)); }
  const strong = pct(rays.flatMap(r => r.paint.slice(0, 28)), 95), most = Math.min(1, 0.4 * strong), deep = rays.filter(r => Math.abs(r.s) < 0.2).flatMap(r => r.paint.slice(25));
  // (12-14 red and a third of it "polish" there; painted copies 24-35 and at most a quarter, so a pale pad has to be clean)
  const bar = strong > 0.9 && deep.filter(v => v > most).length < (tone[1] > 18 || strong > 1.5 ? 0.3 : 0.1) * deep.length ? most : Infinity;
  for (const r of rays) r.painted = r.paint.map(v => v > bar);
  const pad = pct(rays.flatMap(r => r.red.filter((_, i) => i >= 16 && !r.painted[i])), 85), beside = rays.flatMap(r => r.red.slice(0, 3).filter((_, i) => !r.painted[i])), out = beside.length ? median(beside) : 0, lim = out + (pad - out) / 3;
  if (pad - out < 8) return null;                            // a reddish table, or light too poor to tell
  let best = null;
  for (const {s, red, painted} of rays) {
    const k = red.findIndex((v, i) => i + 3 < red.length && [0, 1, 2, 3].every(j => red[i + j] >= lim && !painted[i + j]));
    if (k < 1) continue;                                     // no flesh on this ray, or another finger beyond the tip
    const nail = (k - (painted[k - 1] ? 0.5 : (red[k] - lim) / (red[k] - red[k - 1]))) / 2 - 2;
    if (!best || nail < best.nail) best = {s, nail, ext: ext - nail / mmpx, seen: painted.slice(4, k).some(Boolean) || Math.min(...red.slice(4, k + 1)) <= out - RED_NAIL};
  }
  // On ground nearly as red as the finger (orange tiles, 2027-01-01) a third of the way lies in the finger's own blurred rim, and 1-2 mm of a finger with short nails went as nail:
  // there a nail has to be seen, paler than the ground or painted (Hand Match Dev from version 37).
  return both && best && out > pad / 3 && !best.seen ? null : best;
}
// Without LiDAR (depth null), opt.plane gives the table plane instead (the back of the hand, from a card on the palm:
// web/measure/card.js; the table, from a sheet of paper under the hand: web/measure/paper.js) and opt.exclude the card's outline, which is neither hand nor background; heights
// above the table are then the anatomical constants below, and there is no palm thickness. The answer's lm: the hand's points as they were used.
function measureFrame(img, W, H, depth, conf, K, lm, up, opt) {
  // Which side of a right hand is in view: in image pixels (y down) the index knuckle turns one way from the little
  // finger's knuckle around the wrist with the palm up and the other way with the back up. Checked on 33 scans: every
  // frame of the palm-up ones but 8 of one early scan, and every frame of the two scans of the back of the hand.
  const side = (lm[5][0] - lm[0][0]) * (lm[17][1] - lm[0][1]) - (lm[5][1] - lm[0][1]) * (lm[17][0] - lm[0][0]);
  if ((side < 0) !== !!up) return {reject: up ? 'เห็นหลังมือ (หรือเป็นมือซ้าย) ต้องหงายฝ่ามือขวาขึ้น' : 'เห็นฝ่ามือ แต่ตั้งไว้เป็นคว่ำมือ'};
  const hasDepth = !!depth, both = !!(opt && opt.both), ex = opt && opt.exclude, onPaper = !hasDepth && !ex;       // neither depth nor a card: a sheet of paper under the hand (web/measure/paper.js)
  const dw = hasDepth ? depth.w : W, dh = hasDepth ? depth.h : H, sx = W / dw, sy = H / dh;
  const P3 =(i, j) => { const Z = depth.data[i * dw + j], u = (j + 0.5) * sx - 0.5, v = (i + 0.5) * sy - 0.5; return [(u - K[2]) / K[0] * Z, (v - K[3]) / K[1] * Z, Z]; };
  // table plane: the surface right around the fingers, where the hand rests. Points far away can be the floor
  // past the table edge, and points behind the wrist are the raised forearm, so neither is used.
  const span = len2(v2(lm[5], lm[17]));
  const cen = [0, 5, 9, 13, 17].reduce((s, i) => [s[0] + lm[i][0] / 5, s[1] + lm[i][1] / 5], [0, 0]);
  const reach = Math.max(...lm.map(p => len2(v2(p, cen)))) + 0.6 * span;
  const axisU = unit2(v2(lm[0], lm[9])), palmPoly0 = [0, 1, 2, 5, 9, 13, 17].map(i => lm[i]);
  const inPoly = (q, poly) => { let c = false; for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) { const [xa, ya] = poly[a], [xb, yb] = poly[b]; if ((ya > q[1]) !== (yb > q[1]) && q[0] < (xb - xa) * (q[1] - ya) / (yb - ya) + xa) c = !c; } return c; };
  const fingerPts = []; for (let k = 1; k <= 20; k++) fingerPts.push(lm[k]);
  for (const id of [[3, 4], [7, 8], [11, 12], [15, 16], [19, 20]]) { const a = lm[id[0]], b = lm[id[1]]; fingerPts.push([b[0] + (b[0] - a[0]) * 0.8, b[1] + (b[1] - a[1]) * 0.8]); }
  // on the fingers' side of the wrist: the forearm on the other side is raised, and without LiDAR its skin would be
  // taken for a colour of the table
  const beyondWrist = q => (q[0] - lm[0][0]) * axisU[0] + (q[1] - lm[0][1]) * axisU[1] >= 0.1 * span;
  // a sheet of A4 under the hand although there is LiDAR (opt.sheet, findPaper's answer): then only the ground on it is looked at
  const sheet = hasDepth && opt && opt.sheet, off = q => sheet && !inPoly(q, sheet.corners);
  const near = [], far = [];
  if (hasDepth) for (let i = 0; i < dh; i += 2) for (let j = 0; j < dw; j += 2) {
    const Z = depth.data[i * dw + j];
    if (Z < 100 || Z > 1500 || (conf && conf.data[i * dw + j] < 2)) continue;
    const u = (j + 0.5) * sx, v = (i + 0.5) * sy, q = [u, v];
    if (Math.hypot(u - cen[0], v - cen[1]) >= reach) far.push(P3(i, j));
    if (!beyondWrist(q)) continue;
    if (inPoly(q, palmPoly0) || off(q)) continue;
    let dmin = 1e9; for (const f of fingerPts) dmin = Math.min(dmin, Math.hypot(u - f[0], v - f[1]));
    if (dmin > 0.3 * span && dmin < 1.3 * span) near.push(P3(i, j));
  }
  const ground = hasDepth ? near.length >= 120 && both ? ownGround(near, fingerPts, span, img, W, H, K) : fitPlane(near.length >= 120 ? near : far) : opt.plane;
  if (!ground) return {reject: 'หาพื้นโต๊ะไม่เจอ'};
  // The sheet's known size says how large the hand is, its edges how the table lies; LiDAR, whose distance is a little off as a whole, says how high the hand stands over the table (height).
  // Where the two do not agree the white thing is no A4 (an A5 book has the same shape) and LiDAR counts alone.
  const fits = sheet && sheetFits(sheet.plane, ground, ray(cen[0], cen[1], K)), pl = fits && fits.ok ? sheet.plane : ground;
  // the phone's own sense of up (opt.up, in the camera's axes) against LiDAR's table
  const slope = hasDepth && opt && opt.up ? Math.acos(Math.min(1, dot(pl.n, opt.up))) * 180 / Math.PI : null;
  const tilt = Math.acos(Math.abs(pl.n[2])) * 180 / Math.PI;
  // and the share of the ground beside the fingers that LiDAR reads over 12 mm too deep, or not at all: glass
  let around = 0, deep = 0;
  if (slope != null) for (let i = 0; i < dh; i += 2) for (let j = 0; j < dw; j += 2) {
    const q = [(j + 0.5) * sx, (i + 0.5) * sy]; if (!beyondWrist(q) || inPoly(q, palmPoly0)) continue;
    let dmin = 1e9; for (const f of fingerPts) dmin = Math.min(dmin, Math.hypot(q[0] - f[0], q[1] - f[1]));
    if (dmin < 0.45 * span || dmin > 1.1 * span || off(q)) continue;
    const Z = depth.data[i * dw + j]; around++;
    if (!(Z > 100 && Z < 1500) || dot(ground.n, P3(i, j)) + ground.d < -12) deep++;
  }
  const lean = !!(opt && opt.lean);                            // a picture from the side on purpose, for the fingers' thickness (web/measure/lean.js)
  if (tilt > (lean ? 62 : 35)) return {reject: 'กล้องเอียงเกินไป'};
  const height = hasDepth ? new Float32Array(dw * dh) : null;
  if (hasDepth) for (let i = 0; i < dh; i++) for (let j = 0; j < dw; j++) {
    const Z = depth.data[i * dw + j];
    height[i * dw + j] = (Z > 100 && Z < 1500) ? dot(ground.n, P3(i, j)) + ground.d : 0;
  }
  const hAt = (x, y) => { if (!hasDepth) return 0; const j = Math.floor((x + 0.5) / sx), i = Math.floor((y + 0.5) / sy); return (i >= 0 && j >= 0 && i < dh && j < dw) ? height[i * dw + j] : 0; };
  const hSample = (list, q) => { if (!hasDepth) return null; const v = []; for (const p of list) { const j = Math.floor((p[0] + 0.5) / sx), i = Math.floor((p[1] + 0.5) / sy); if (i >= 0 && j >= 0 && i < dh && j < dw && (!conf || conf.data[i * dw + j] >= 1)) v.push(height[i * dw + j]); } return v.length >= 3 ? pct(v, q) : null; };

  // colour model + hand mask on a downscaled region of interest
  const fw = span / 3.3;
  let x0 = Math.min(...lm.map(p => p[0])), x1 = Math.max(...lm.map(p => p[0])), y0 = Math.min(...lm.map(p => p[1])), y1 = Math.max(...lm.map(p => p[1]));
  const pad = 0.35 * Math.max(x1 - x0, y1 - y0);
  const X0 = Math.max(0, Math.floor(x0 - pad)), Y0 = Math.max(0, Math.floor(y0 - pad)), X1 = Math.min(W, Math.ceil(x1 + pad)), Y1 = Math.min(H, Math.ceil(y1 + pad));
  const s = Math.min(1, 900 / Math.max(X1 - X0, Y1 - Y0)), mw = Math.max(1, Math.round((X1 - X0) * s)), mh = Math.max(1, Math.round((Y1 - Y0) * s));
  const px = (x, y) => { const xi = Math.min(W - 1, Math.max(0, x | 0)), yi = Math.min(H - 1, Math.max(0, y | 0)), o = (yi * W + xi) * 4; return [img[o], img[o + 1], img[o + 2]]; };
  const lab = new Float32Array(mw * mh * 3);
  for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {     // the mean of 2 x 2 pixels: less noise in dim light
    const X = X0 + (x + 0.5) / s, Y = Y0 + (y + 0.5) / s, a = px(X - 0.5, Y - 0.5), b = px(X + 0.5, Y - 0.5), c = px(X - 0.5, Y + 0.5), d = px(X + 0.5, Y + 0.5);
    lab.set(rgb2lab((a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4, (a[2] + b[2] + c[2] + d[2]) / 4), (y * mw + x) * 3);
  }
  const segs = [];
  for (const [f, id] of Object.entries(FINGERS)) { const ch = f === 'thumb' ? id : id; for (let k = 0; k < ch.length - 1; k++) segs.push([lm[ch[k]], lm[ch[k + 1]]]); }
  for (const i of [5, 9, 13, 17, 1]) segs.push([lm[0], lm[i]]);
  const distSeg = (p) => { let m = 1e9; for (const [a, b] of segs) { const ab = v2(a, b), ap = v2(a, p), t = Math.max(0, Math.min(1, (ab[0] * ap[0] + ab[1] * ap[1]) / ((ab[0] ** 2 + ab[1] ** 2) || 1))); m = Math.min(m, Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t)); } return m; };
  const skin = [], bg = [];
  // On paper the samples lie evenly over the picture (the R2 sequence), three times as many and always the same ones: with samples at random the same photo of a hand in the shade was up to several mm narrower in some runs
  // and now and then lost its arm (2027-01-01). The frames of a LiDAR scan are many and keep the old way, whose numbers are known.
  for (let k = 0, n = onPaper ? 12000 : 4000; k < n; k++) {
    const x = ((onPaper ? (0.5 + k * 0.7548776662) % 1 : Math.random()) * mw) | 0, y = ((onPaper ? (0.5 + k * 0.5698402910) % 1 : Math.random()) * mh) | 0, X = X0 + (x + 0.5) / s, Y = Y0 + (y + 0.5) / s, d = distSeg([X, Y]), c = lab.subarray((y * mw + x) * 3, (y * mw + x) * 3 + 3);
    if (ex && inPoly([X, Y], ex)) continue;
    if (d < 0.18 * fw) skin.push([...c]); else if (d > 1.3 * fw && hAt(X, Y) < 1.5 && beyondWrist([X, Y])) bg.push([...c]);
  }
  if (skin.length < 30 || bg.length < 30) return {reject: 'แยกมือจากพื้นหลังไม่ได้'};
  // The tracked points can lie at the edge of the fingers, so some "skin" samples are table: in half of 1231 real frames
  // they made a skin group of their own, and the table beside the hand went to the hand (width up to 13 mm too large). Such
  // a group is nearer to the table's colours than to the main skin colour and small, 3-12% of the samples; real skin that
  // near to the table (red fingers on beige or wood) was 18% and more.
  const tables = colourGroups(bg, 4), skinGroups = colourGroups(skin, 3), main = [skinGroups.reduce((a, b) => b.share > a.share ? b : a)];
  const skins = skinGroups.filter(g => g.share >= 0.15 || colourFit(g.m, tables, 0.45) > colourFit(g.m, main));
  const shade = both && colourGap(skins, tables) >= SHADE.gap ? skinShade(skins, tables) : null;
  // On a sheet of paper the phone's or the user's own shadow can lie over wrist and arm; the darker skin there then went to the table, and no crease was found (an iPhone XR's photos, 2027-01-01).
  // dim: how dark the skin of the arm may be there, a share of the palm's as in colourFit, from the middle of the arm past the wrist; null when the arm is as light as the hand or of another colour
  const along = (X, Y) => (X - lm[0][0]) * axisU[0] + (Y - lm[0][1]) * axisU[1], beside = (X, Y) => Math.abs((Y - lm[0][1]) * axisU[0] - (X - lm[0][0]) * axisU[1]);
  const arm = [];
  if (onPaper) for (let y = 0; y < mh; y += 2) for (let x = 0; x < mw; x += 2) { const X = X0 + (x + 0.5) / s, Y = Y0 + (y + 0.5) / s, a = along(X, Y); if (a < 0 && a > -0.5 * span && beside(X, Y) < 0.12 * span) arm.push(lab.subarray((y * mw + x) * 3, (y * mw + x) * 3 + 3)); }
  const dim = onPaper ? armShade(main[0].m, arm) : null;
  let mask = new Uint8Array(mw * mh);
  const onCard = ex ? new Uint8Array(mw * mh) : null;          // the card's pixels: not hand, but the hand goes on under it
  for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
    const o = y * mw + x, c = lab.subarray(o * 3, o * 3 + 3), X = X0 + (x + 0.5) / s, Y = Y0 + (y + 0.5) / s, h = hAt(X, Y);
    let d = colourFit(c, tables, 0.45) - (dim && along(X, Y) < 0.5 * span && beside(X, Y) < 1.1 * span ? Math.min(colourFit(c, skins), colourFit(c, skins, dim)) : colourFit(c, skins));
    if (shade && d <= 0 && shade(c)) d = colourFit(c, tables, 0.45) - colourFit(c, skins, SHADE.skin);
    if (hasDepth) { if (h > 12) d += 6; else if (h > 5) d += 2; else if (h < 0.8) d -= 2; }      // over 12 mm: surely the hand
    if (ex && inPoly([X, Y], ex)) onCard[o] = 1;
    mask[o] = d > 0 && !(onCard && onCard[o]) ? 1 : 0;
  }
  const labAt = (X, Y) => {                                    // bilinear Lab sample at full resolution
    const x = Math.min(W - 2, Math.max(0, X)), y = Math.min(H - 2, Math.max(0, Y)), xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi;
    const a = px(xi, yi), b = px(xi + 1, yi), c = px(xi, yi + 1), d = px(xi + 1, yi + 1);
    const m = [0, 1, 2].map(k => a[k] * (1 - fx) * (1 - fy) + b[k] * fx * (1 - fy) + c[k] * (1 - fx) * fy + d[k] * fx * fy);
    return rgb2lab(m[0], m[1], m[2]);
  };
  // Where a ring sits on a finger's first segment a-b, as shares of it with 2.5 mm of skin on both sides left out (the ring presses it in and shades it), or null.
  function ringOn(a, b, hm) {
    const u = unit2(v2(a, b)), N = 40, line = [], mm = dist3(to3d(a, hm, K, pl), to3d(b, hm, K, pl));
    for (let i = 0; i < N; i++) { const c = lerp2(a, b, i / N), five = [-0.15, -0.07, 0, 0.07, 0.15].map(o => labAt(c[0] - u[1] * o * fw, c[1] + u[0] * o * fw)); line.push([0, 1, 2].map(k => median(five.map(x => x[k])))); }
    const skin = [0, 1, 2].map(k => median(line.map(c => c[k]))), on = line.map((c, i) => i > 2 && i < N - 3 && ringLike(c, skin) > 1);
    const spots = on.map((v, i) => v && on[i + 1] ? i : -1).filter(i => i >= 0);
    return spots.length ? [spots[0] / N - 2.5 / mm, (spots[spots.length - 1] + 2) / N + 2.5 / mm] : null;
  }
  // A ring can look like the table and cut its finger off from the palm: the middle of the finger is hand all the same
  const rings = {};
  for (const f of ['index', 'middle', 'ring', 'little']) {
    const [a, b] = FINGERS[f].map(i => lm[i]), r = ringOn(a, b, FH[f]), u = unit2(v2(a, b));
    if (!r) continue;
    rings[f] = r;
    for (let t = r[0]; t <= r[1]; t += 0.5 / (s * len2(v2(a, b)))) for (let o = -0.3 * fw; o <= 0.3 * fw; o += 0.5 / s) {
      const c = lerp2(a, b, t), x = Math.floor((c[0] - u[1] * o - X0) * s), y = Math.floor((c[1] + u[0] * o - Y0) * s);
      if (x >= 0 && y >= 0 && x < mw && y < mh) mask[y * mw + x] = 1;
    }
  }
  // keep the component that holds the palm, close tiny gaps
  // (a card across the palm would cut the wrist off the fingers: the search walks across it)
  const keep = new Uint8Array(mw * mh), seen = onCard ? new Uint8Array(mw * mh) : keep, st = [];
  // the palm's centre, or without LiDAR where a card may cover it, the first of the knuckles and wrist inside the mask
  for (const p of hasDepth ? [cen] : [cen, lm[9], lm[13], lm[5], lm[0]]) {
    const sx0 = Math.round((p[0] - X0) * s), sy0 = Math.round((p[1] - Y0) * s);
    if (sx0 >= 0 && sy0 >= 0 && sx0 < mw && sy0 < mh && mask[sy0 * mw + sx0]) { st.push(sy0 * mw + sx0); break; }
  }
  while (st.length) { const o = st.pop(); if (seen[o] || !(mask[o] || (onCard && onCard[o]))) continue; seen[o] = 1; if (mask[o]) keep[o] = 1; const x = o % mw, y = (o / mw) | 0; if (x > 0) st.push(o - 1); if (x < mw - 1) st.push(o + 1); if (y > 0) st.push(o - mw); if (y < mh - 1) st.push(o + mw); }
  if (st.length === 0 && keep.reduce((a, b) => a + b, 0) > 50) mask = keep;
  const inMask = (X, Y) => { const x = Math.floor((X - X0) * s), y = Math.floor((Y - Y0) * s); return x >= 0 && y >= 0 && x < mw && y < mh ? mask[y * mw + x] : -1; };

  function edge(p, dir, maxLen) {
    const u = unit2(dir);
    let t = 0, seen = false, last = 0, outRun = 0, dEst = null;
    for (; t <= maxLen; t += 0.5) {
      const m = inMask(p[0] + u[0] * t, p[1] + u[1] * t);
      if (m < 0) return null;
      if (m) { seen = true; last = t; outRun = 0; } else if (seen && ++outRun >= 4) { dEst = last + 0.25; break; }
    }
    if (dEst == null) return null;
    const lo = Math.max(0.35 * dEst, dEst - 16), strip = (a, b) => Array.from({length: 8}, (_, k) => { const t2 = a + (b - a) * k / 7; return labAt(p[0] + u[0] * t2, p[1] + u[1] * t2); });
    const mean = v => [0, 1, 2].map(i => v.reduce((t, c) => t + c[i], 0) / v.length), inside = strip(lo, dEst - 5), ins = mean(inside), outs = mean(strip(dEst + 6, dEst + 14)), df = sub(outs, ins);
    if (norm(df) < 12) return dEst;
    // Half way in Lab is the best of six edges tried on 80 scans of two hands (tools/lab/edge_lab.py): a finger's width comes out the same within 0.3-0.4 mm (sd) on all tables, 0.4-0.9 with
    // edges taken in light. Left: a green mat makes fingers 0.3-0.6 mm narrower (their dark rim counts as half table), beige and wood 0.6 mm wider.
    // lightness, a and b count by how steady each is on both sides: a shadow beside the finger changes the lightness step
    // by step, and with equal weights that pulled the half-way point out of the finger
    const near = strip(dEst + 3, dEst + 14), spread = i => (inside.reduce((t, c) => t + (c[i] - ins[i]) ** 2, 0) + near.reduce((t, c) => t + (c[i] - outs[i]) ** 2, 0)) / 16;
    const w = df.map((v, i) => v / (spread(i) + 9)), full = dot(df, w);
    let prevT = null, prevF = null;
    for (let t2 = dEst - 8; t2 <= dEst + 8; t2 += 0.25) {
      const c = sub(labAt(p[0] + u[0] * t2, p[1] + u[1] * t2), ins);
      // a rim darker than both the finger and the ground counts as far as the ground itself, no farther: on orange tiles the shaded rim alone passed for half way
      if (both) c[0] = Math.min(Math.max(c[0], Math.min(0, df[0])), Math.max(0, df[0]));
      const f = dot(c, w) / full;
      if (f >= 0.5) return prevT == null ? dEst : prevT + (0.5 - prevF) / ((f - prevF) || 1e-9) * 0.25;
      prevT = t2; prevF = f;
    }
    return dEst;
  }

  // distance along the table, ignoring the height difference between the two points
  const flat = (A, B) => { const d = sub(A, B), k = dot(d, pl.n); return norm(sub(d, pl.n.map(x => x * k))); };

  // palm-up: the distal wrist crease is a thin dark line across the wrist. Average the lightness across a strip
  // along the hand axis, remove the slow trend, and take the most distal clear valley near the wrist landmark.
  // In dim light the tracker puts its wrist point up in the heel of the palm, 2-3 cm past the crease, so the
  // search reaches 40 mm back toward the forearm; it stops early where the forearm leaves the image or the mask.
  // Returns {crease, profile, placeAt, cover}: the crease (null when no valley is clear), the whole lightness profile for
  // averagedCrease, the image point on that line so many mm from the fingertip, and where a sleeve or strap begins (coverStart; mm up the arm from
  // the tracked wrist point, null when the wrist is bare). Only the skin before it is searched: its edge is darker than any crease.
  function findCrease(tip) {
    const ax = unit2(v2(lm[0], lm[9])), pr = [-ax[1], ax[0]];
    const hw = [];
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const v = hAt(lm[0][0] + dx * sx, lm[0][1] + dy * sy); if (v > 5) hw.push(v); }
    const hW = hw.length > 10 ? Math.min(60, Math.max(15, median(hw))) : hasDepth ? 35 : CREASE_H_NO_DEPTH;
    const mmpx = dist3(to3d(lm[0], hW, K, pl), to3d([lm[0][0] + ax[0] * 20, lm[0][1] + ax[1] * 20], hW, K, pl)) / 20;
    const T1 = 12, TP = 24, dt = 0.25, all = [], tone = [];     // TP: how far into the palm the colour is compared, for a cuff that covers the crease
    for (let t = -40; t <= TP + 1e-9; t += dt) {
      if (t > T1 && Math.round(t / dt) % 2) continue;
      const c = [lm[0][0] + ax[0] * t / mmpx, lm[0][1] + ax[1] * t / mmpx];
      let sum = 0, n = 0, all3 = [0, 0, 0], seen = 0;
      for (let q = -6; q <= 6; q += 0.5) {
        const X = c[0] + pr[0] * q / mmpx, Y = c[1] + pr[1] * q / mmpx;
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const col = labAt(X, Y);
        for (let i = 0; i < 3; i++) all3[i] += col[i];         // cloth is often not in the mask: its colour counts all the same
        seen++;
        if (t > T1 || inMask(X, Y) !== 1) continue;
        sum += col[0]; n++;
      }
      if (t <= T1) all.push(n >= 12 ? sum / n : NaN);
      if (Math.round(t / dt) % 2 === 0) tone.push(seen >= 12 ? [...all3.map(v => v / seen), hasDepth ? hAt(c[0], c[1]) : hW] : null);
    }
    // keep the part that runs back from the fingers' side until the strip leaves the hand for 2 mm
    let lo = all.length - 1, gap = 0;
    for (let i = all.length - 1; i >= 0; i--) { if (isNaN(all[i])) { if (++gap >= 8) break; } else { gap = 0; lo = i; } }
    const at0 = coverStart(tone.reverse(), dim), cover = at0 < 0 ? null : at0 / 2 - TP;
    if (cover != null) {
      if (cover < COVER_HIDES) return {cover};
      lo = Math.max(lo, Math.ceil((40 - cover + COVER_RIM) / dt));
    }
    const T0 = -40 + lo * dt, prof = all.slice(lo);
    if (T0 > (cover == null ? -16 : COVER_RIM - COVER_HIDES) || prof.filter(isNaN).length > prof.length * 0.1) return {cover};
    if (median(prof.filter(v => !isNaN(v))) > GLARE_L) return {cover, glare: true};
    const fill = prof.map((v, i) => isNaN(v) ? prof.find(x => !isNaN(x)) : v);
    const box = (a, r) => a.map((_, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - r); k <= Math.min(a.length - 1, i + r); k++) { s += a[k]; n++; } return s / n; });
    const trend = box(fill, 14), res = box(fill.map((v, i) => v - trend[i]), 2);
    // beside a sleeve little skin is left, and the crease itself would pass for the skin's usual unevenness: leave it out of that
    const deep = res.reduce((b, v, i) => i >= 6 && i < res.length - 6 && v < res[b] ? i : b, 6), calm = cover == null ? res : res.filter((_, i) => Math.abs(i - deep) > 14);
    const noise = median((calm.length < 12 ? res : calm).map(Math.abs)) * 1.4826 + 1e-6, cand = [], weak = [];
    for (let i = 6; i < res.length - 6; i++) {
      let isMin = true; for (let k = 1; k <= 6; k++) if (res[i] > res[i - k] || res[i] > res[i + k]) { isMin = false; break; }
      if (!isMin) continue;
      if (-res[i] > Math.max(1.0, 2.5 * noise)) cand.push({i, d: -res[i]});
      else if (-res[i] > Math.max(0.6, 1.5 * noise)) weak.push({i, d: -res[i]});
    }
    const spot = i => {                                        // image point and 3D point of a place in the profile
      const off = T0 + i * dt, pt = [lm[0][0] + ax[0] * off / mmpx, lm[0][1] + ax[1] * off / mmpx];
      const hc = []; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const v = hAt(pt[0] + dx * sx, pt[1] + dy * sy); if (v > 5) hc.push(v); }
      return {off, pt, P: to3d(pt, hc.length > 6 ? Math.min(60, Math.max(15, median(hc))) : hW, K, pl)};
    };
    // [mm from the middle fingertip, darkness against the skin around it]: a share of the light, so the same in dim light
    const spots = res.map((_, i) => spot(i)), profile = res.map((v, i) => [flat(spots[i].P, tip), -v / (trend[i] + 16)]);
    const placeAt = L => spots[profile.reduce((b, p, i) => Math.abs(p[0] - L) < Math.abs(profile[b][0] - L) ? i : b, 0)].pt;
    // For a crease too faint or too bent for the one straight strip (bentCrease): the same in WIDE columns side by side over the wrist, and how
    // far the skin reaches to both sides of the axis, every 2 mm from the arm to 36 mm into the palm.
    const wide = WIDE.map(q0 => {
      const c = [];
      for (let i = 0; i < fill.length; i++) {
        const t = T0 + i * dt; let sum = 0, n = 0;
        for (const q of [-1.5, -0.5, 0.5, 1.5]) {
          const X = lm[0][0] + (ax[0] * t + pr[0] * (q0 + q)) / mmpx, Y = lm[0][1] + (ax[1] * t + pr[1] * (q0 + q)) / mmpx;
          if (X < 0 || Y < 0 || X >= W || Y >= H || inMask(X, Y) !== 1) continue;
          sum += labAt(X, Y)[0]; n++;
        }
        c.push(n >= 2 ? sum / n : NaN);
      }
      if (c.filter(isNaN).length > c.length * 0.1) return null;
      const f = c.map(v => isNaN(v) ? c.find(x => !isNaN(x)) : v), tr = box(f, 14);
      return box(f.map((v, i) => v - tr[i]), 2).map((v, i) => -v / (tr[i] + 16));
    });
    const far = profile[0][0], near = profile[profile.length - 1][0], px = len2(v2(spots[0].pt, spots[spots.length - 1].pt)) / Math.abs(far - near), sides = [];
    for (let L = near - 24; L <= far; L += 2) {
      const p = [spots[0].pt[0] + ax[0] * (far - L) * px, spots[0].pt[1] + ax[1] * (far - L) * px];
      sides.push([L, ...[1, -1].map(k => {
        for (let d = 0; d < 70; d += 0.5) { const v = inMask(p[0] + k * pr[0] * d * px, p[1] + k * pr[1] * d * px); if (v === -1) return NaN; if (v !== 1) return d; }
        return 70;
      })]);
    }
    const across = pt => [1, -1].map(k => [pt[0] + k * pr[0] * 9 / mmpx, pt[1] + k * pr[1] * 9 / mmpx]);
    if (!cand.length) return {profile, wide, sides, placeAt, across, cover};
    // the frame's own line by the rule of the vote (summarize): with a lower share the picture could show a line of the palm
    const dmax = Math.max(...cand.map(c => c.d)), pick = cand.filter(c => c.d >= CREASE_SHARE * dmax).reduce((a, b) => b.i > a.i ? b : a);
    const at = c => ({...spot(c.i), rel: c.d / dmax});
    const best = at(pick), [e1, e2] = across(best.pt);
    return {profile, wide, sides, placeAt, across, cover, crease: {...best, cands: cand.concat(weak).map(at), e1, e2}};
  }

  // The wrist seen straight from above, for creaseTogether: the skin's colour every WRIST.along mm along the table from the middle fingertip and
  // every WRIST.across mm across the arm, with the middle of the arm at 0. {from: the first distance (mm), lab: 3 numbers a place, on: 1 = skin, wrist: the tracked
  // wrist point's distance, at(L, x): the image point of a place}. cover: a sleeve or strap begins so many mm up the arm (coverStart); it is left out.
  function wristPatch(tip, cover) {
    const h = CREASE_H_NO_DEPTH, put = (P, h) => { const k = h - dot(pl.n, P) - pl.d; return P.map((v, i) => v + k * pl.n[i]); };
    const pixel = P => [P[0] / P[2] * K[0] + K[2], P[1] / P[2] * K[1] + K[3]], T = put(tip, h), w = sub(to3d(lm[0], h, K, pl), T), dist = norm(w);
    let u = w.map(v => v / dist), v = cross(pl.n, u);
    const at = (L, x) => pixel(T.map((t, i) => t + L * u[i] + x * v[i]));
    // the middle of the arm just past the tracked wrist point: the way there from the fingertip is the patch's axis
    const mids = [];
    for (let L = dist; L <= dist + 16; L += 2) {
      const side = k => { for (let x = 0; x < 60; x += 0.5) { const m = inMask(...at(L, k * x)); if (m !== 1) return m < 0 ? NaN : x; } return NaN; }, a = side(1), b = side(-1);
      if (a > 10 && b > 10) mids.push((a - b) / 2 / L);
    }
    if (mids.length < 3) return null;
    const t = median(mids); u = u.map((c, i) => c + t * v[i]); const len = norm(u); u = u.map(c => c / len); v = cross(pl.n, u);
    const from = Math.round((dist - WRIST.palm) / WRIST.along) * WRIST.along, nL = Math.round((WRIST.palm + Math.min(WRIST.arm, cover == null ? 99 : cover - COVER_RIM)) / WRIST.along) + 1, nx = 2 * Math.round(WRIST.half / WRIST.across) + 1;
    const lab = new Float32Array(nL * nx * 3), on = new Uint8Array(nL * nx);
    for (let i = 0; i < nL; i++) for (let j = 0; j < nx; j++) {
      const L = from + i * WRIST.along, x = (j - (nx - 1) / 2) * WRIST.across, p = at(L, x), o = i * nx + j;
      if (inMask(...p) !== 1) continue;
      const a = labAt(...at(L, x - 0.25 * WRIST.across)), b = labAt(...at(L, x + 0.25 * WRIST.across));
      on[o] = 1; for (let c = 0; c < 3; c++) lab[o * 3 + c] = (a[c] + b[c]) / 2;
    }
    return {from, nL, nx, lab, on, wrist: dist, at};
  }

  // The fingertip: the farthest point of the finger's outline along its axis (knuckle → tracked tip). The tracked tip
  // can sit near one side of the finger, and a single ray from it meets the rounded end early: on the owner's scans
  // that made hand length up to about 2 mm short and changed it from scan to scan. So rays are cast across the
  // finger, from half a finger width back inside it, and the one reaching farthest is kept. With the fingers closed
  // rays run on into the longer finger beside it (index 15 mm too long, 2026-12-23). A finger's own end was at most 0.53
  // finger widths past the tracked tip on 1468 frames with the fingers apart, so a ray over 0.6 is left out.
  function fingertip(chain, hm) {
    const tip = chain[chain.length - 1], u = unit2(v2(chain[0], tip)), pr = [-u[1], u[0]], back = 0.5 * fw;
    // An iPhone XR can put the tip 15 mm before the finger's end: without this the rays down its middle counted as run into another finger and only those along its
    // sides were left, up to 3 mm short (2026-12-31). Past the tracked tip the finger must have no other beside it.
    const lone = e => [-1, 1].every(k => [0.3, 0.6, 0.9].every(q => inMask(tip[0] + pr[0] * k * 0.95 * fw + u[0] * e * q, tip[1] + pr[1] * k * 0.95 * fw + u[1] * e * q) !== 1));
    let best = null, far = false;
    for (let s = -0.45; s <= 0.45 + 1e-9; s += 0.15) {
      const q = [tip[0] + pr[0] * s * fw - u[0] * back, tip[1] + pr[1] * s * fw - u[1] * back];
      if (inMask(q[0], q[1]) !== 1) continue;                  // that ray starts outside this finger
      const t = edge(q, u, 2 * fw);
      if (t == null) continue;
      if (t - back > 0.6 * fw && !(onPaper && t - back < 1.3 * fw && lone(t - back))) { far = true; continue; }
      if (!best || t > best.t) best = {t, s};
    }
    if (!best) return null;
    const at = (s, e) => [tip[0] + pr[0] * s * fw + u[0] * e, tip[1] + pr[1] * s * fw + u[1] * e];
    const ext = best.t - back;                                 // beyond the tracked tip, along the axis
    const flesh = up ? fleshEnd(at, ext, hm, labAt, K, pl, both) : null;
    // the rays left out may have run along a very long nail and not into another finger: then flesh begins farther out than the rays that are left reach
    const under = far && up ? fleshEnd(at, 0.6 * fw, hm, labAt, K, pl, both) : null;
    if (under && under.nail >= NAIL_MIN && under.ext > ext) return {u, ext: under.ext, pt: at(under.s, under.ext), nail: under.nail};
    if (flesh && flesh.nail >= NAIL_MIN) return {u, ext: flesh.ext, pt: at(flesh.s, flesh.ext), nail: flesh.nail};
    return {u, ext, pt: at(best.s, ext), nail: flesh && flesh.nail};
  }

  // Length of a tape on the skin from the crease a to the middle fingertip b, L apart along the table. LiDAR's heights
  // (smoothed over 18 mm) count up to the middle knuckle; the finger is too thin for LiDAR, so its upper side is taken as
  // 17 mm above the table at its base, 15 at the next joint, 12 near the end and 8 at the tip. Where LiDAR has no value the height is 0:
  // that is no dent in the palm (3 x 3 points without one made the hand up to 10 mm longer, simulated), so it is bridged from both
  // sides, up to 8 of the 60 places; a longer hole, or one at the wrist, gives no answer from this frame.
  function alongSkin(a, b, L) {
    const N = 60, at = k => [a[0] + (b[0] - a[0]) * k / N, a[1] + (b[1] - a[1]) * k / N], u = unit2(v2(a, b)), len = len2(v2(a, b));
    const where = p => L * ((p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]) / len, base = where(lm[9]), next = where(lm[10]);
    const h = Array.from({length: N + 1}, (_, k) => hAt(...at(k))), path = [], last = Math.min(N, Math.floor(base / L * N) + 3);
    for (let i = 0; i <= last; i++) if (h[i] === 0) {
      let j = i; while (j <= N && h[j] === 0) j++;
      if (!i || j > N || j - i > 8) return NaN;
      for (const a = h[i - 1], from = i; i < j; i++) h[i] = a + (h[j] - a) * (i - from + 1) / (j - from + 1);
    }
    for (let k = 0; k <= N && L * k / N <= base; k++) { const v = h.slice(Math.max(0, k - 3), k + 4); path.push([L * k / N, v.reduce((t, x) => t + x, 0) / v.length]); }
    path.push([(base + next) / 2, 17], [next, 15], [L - 8, 12], [L, 8]);
    return path.slice(1).reduce((t, p, i) => t + len2(v2(path[i], p)), 0);
  }

  // One finger along its own middle, for its shape (fingerShape below): the width every SHAPE_STEP mm from the tip and,
  // palm up, how far from the tip the creases of its two joints are. The tracked points are not used for the joints:
  // on 7 real scans they lie 4-5 mm nearer the palm than the creases (1 to 11), and up to 6 mm to one side of the finger.
  function alongFinger(base, end, hm, ring) {
    const u = unit2(v2(base, end)), pr = [-u[1], u[0]], mm = dist3(to3d(base, hm, K, pl), to3d(end, hm, K, pl)), mmpx = mm / len2(v2(base, end));
    const on = (d, o) => [end[0] - u[0] * d / mmpx + pr[0] * o, end[1] - u[1] * d / mmpx + pr[1] * o];   // d mm from the tip, o px to the side
    const cuts = [];
    const hides = ring ? ring.map(p => dot([...v2(p, end), 0], [...u, 0]) * mmpx).sort((a, b) => a - b) : null;       // a ring: no width is taken there
    for (let d = SHAPE_STEP; d < 0.8 * mm; d += SHAPE_STEP) for (const o of hides && d > hides[0] && d < hides[1] ? [] : [0, 0.25, -0.25, 0.45, -0.45]) {
      const q = on(d, o * fw);
      if (inMask(q[0], q[1]) !== 1) continue;                  // beside the finger: start from another point across it
      const a = edge(q, pr, fw * 1.6), b = edge(q, [-pr[0], -pr[1]], fw * 1.6);
      if (a == null || b == null || a + b > 1.9 * fw) continue;
      cuts.push({d, o: o * fw + (a - b) / 2, e1: [q[0] + pr[0] * a, q[1] + pr[1] * a], e2: [q[0] - pr[0] * b, q[1] - pr[1] * b]});
      break;
    }
    if (cuts.length < 6) return null;
    // the middle line: a gentle curve (quadratic) through the middles of the cuts, without the cuts far off it
    const fit = c => {
      const A = [0, 1, 2].map(i => [0, 1, 2, 3].map(j => c.reduce((t, q) => t + (q.d / mm) ** i * (j < 3 ? (q.d / mm) ** j : q.o), 0)));
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== j) { const k = A[j][i] / A[i][i]; for (let l = i; l < 4; l++) A[j][l] -= k * A[i][l]; }
      return A.map((r, i) => r[3] / r[i]);
    };
    const off = (c, d) => c[0] + c[1] * d / mm + c[2] * (d / mm) ** 2;
    let c = fit(cuts);
    const res = cuts.map(q => Math.abs(q.o - off(c, q.d))), lim = 4 * (median(res) + 0.3), good = cuts.filter((q, i) => res[i] < lim);
    if (good.length < 6) return null;
    c = fit(good);
    const widths = good.map(q => {
      const slope = (c[1] + 2 * c[2] * q.d / mm) / mm * mmpx;  // the cut is square to the straight axis, not to the curve
      // the phone leaned over: what is square in the picture is not square on the table (up to 15 degrees off, 3% too wide), so there the distance across is taken on the table
      if (lean) { const P = d => to3d(on(d, off(c, d)), hm, K, pl), s = cross(sub(P(q.d + 3), P(q.d - 3)), pl.n), dir = unit2(v2(on(q.d + 3, off(c, q.d + 3)), on(q.d - 3, off(c, q.d - 3)))), at = lerp2(q.e1, q.e2, 0.5);
        return [q.d, Math.abs(dot(sub(to3d(q.e2, hm, K, pl), to3d(q.e1, hm, K, pl)), s)) / norm(s) * obliqueCos(at, dir, hm, K, pl), besideDeg(at, dir, v2(lm[17], lm[5]), hm, K, pl), alongDeg(at, dir, hm, K, pl)]; }
      return [q.d, dist3(to3d(q.e1, hm, K, pl), to3d(q.e2, hm, K, pl)) * obliqueCos(lerp2(q.e1, q.e2, 0.5), u, hm, K, pl) / Math.hypot(1, slope), besideDeg(lerp2(q.e1, q.e2, 0.5), u, v2(lm[17], lm[5]), hm, K, pl)];
    });
    // lightness along the middle line; a crease, or on the back of the hand the folds over a joint, is dark across the finger, and the middle joint often has two
    // side by side, so its place is the centre of the darkness around the darkest spot
    const half = 0.28 * median(widths.map(w => w[1])), prof = [], dt = 0.5;
    for (let d = 0; d <= 0.75 * mm; d += dt) {
      let t = 0, n = 0;
      for (let q = -half; q <= half; q += 1) { const p = on(d, off(c, d) + q / mmpx); if (inMask(p[0], p[1]) === 1) { t += labAt(p[0], p[1])[0]; n++; } }
      prof.push(n >= half ? t / n : NaN);
    }
    const mean = (i, r) => { let t = 0, n = 0; for (let k = Math.max(0, i - r); k <= Math.min(prof.length - 1, i + r); k++) if (!isNaN(prof[k])) { t += prof[k]; n++; } return n ? t / n : NaN; };
    const dark = prof.map((v, i) => Math.max(0, mean(i, 14) - v) || 0);
    const creases = CREASE_AT.map(([lo, hi]) => {
      let at = -1, most = 0;
      for (let i = Math.ceil(lo * mm / dt); i <= hi * mm / dt; i++) { let t = 0; for (let k = -6; k <= 6; k++) t += dark[i + k] || 0; if (t > most) { most = t; at = i; } }
      if (at < 0 || Math.max(...dark.slice(at - 6, at + 7)) < 1) return null;
      let t = 0, n = 0; for (let k = at - 6; k <= at + 6; k++) { t += (dark[k] || 0) * k; n += dark[k] || 0; }
      const d = t / n * dt, o = off(c, d), side = 1.6 * half / mmpx;
      return {d, e1: on(d, o - side), e2: on(d, o + side)};
    });
    // half way between the two creases, where a tape goes round "the middle of the middle segment". A crease lies on top of the finger, twice
    // as high as the outline whose end the distance is counted from
    const flatTo = p => { const d = sub(to3d(p, 2 * hm, K, pl), to3d(end, hm, K, pl)), k = dot(d, pl.n); return norm(sub(d, pl.n.map(x => x * k))); }, far = c => flatTo(lerp2(c.e1, c.e2, 0.5));
    const middle = up && creases[0] && creases[1] ? (far(creases[0]) + far(creases[1])) / 2 : null;
    return {widths, lines: good.map(q => [q.e1, q.e2]), creases: up ? creases : null, folds: up ? null : creases, tip: end, middle, fold: up ? baseSkin() : null};
    // The skin round the finger's base, for baseFold: rows [mm from the tip, lightness in every column of FOLD.cols], the tracked knuckle in the same mm, and
    // line(L, slant): the fold's two ends in this picture. Past the last cut the middle line goes straight on.
    function baseSkin() {
      const W0 = median(widths.map(w => w[1])), last = good[good.length - 1].d, lean = (c[1] + 2 * c[2] * last / mm) / mm, o = d => d <= last ? off(c, d) : off(c, last) + lean * (d - last), rows = [], ds = [];
      for (let d = mm - FOLD.reach - 9; d <= mm + 4; d += FOLD.step) {
        ds.push(d);
        rows.push([flatTo(on(d, o(d))), ...FOLD.cols.map(x => {
          let t = 0, n = 0;
          for (const q of [-0.6, 0, 0.6]) { const p = on(d, o(d) + (x * W0 + q) / mmpx); if (inMask(p[0], p[1]) === 1) { t += labAt(p[0], p[1])[0]; n++; } }
          return n ? t / n : NaN;
        })]);
      }
      const d = L => { const i = Math.max(1, rows.findIndex(r => r[0] >= L)), a = rows[i - 1][0], b = rows[i][0]; return ds[i - 1] + (L - a) / (b - a) * FOLD.step; };
      return {rows, knuckle: flatTo(on(mm, o(mm))), width: W0, line: (L, slant) => [-0.5, 0.5].map(x => { const at = d(L + slant * x * W0); return on(at, o(at) + x * W0 / mmpx); })};
    }
  }

  // The web between two neighbours: the lowest place between them that is still table, looked for from their middle joints towards the palm. null when there is no table
  // between them, or no end to it before the knuckles (a hole in the outline)
  function webBetween(f, g) {
    const [a, b] = [f, g].map(n => FINGERS[n].map(i => lm[i])), ua = unit2(v2(a[1], a[0])), ub = unit2(v2(b[1], b[0])), d = unit2([ua[0] + ub[0], ua[1] + ub[1]]), along = p => p[0] * d[0] + p[1] * d[1];
    // on a sheet of paper 15 mm farther: another phone's knuckles can lie before the web (KNUCKLE_PAST_WEB)
    const past = onPaper ? 15 * len2(v2(a[1], a[0])) / dist3(to3d(a[1], FH[f], K, pl), to3d(a[0], FH[f], K, pl)) : 0;
    const end = Math.max(along(a[0]), along(b[0])) + past, step = 0.5 / s; let best = null;
    for (let t = 0.15; t <= 0.851; t += 0.05) {
      let p = lerp2(a[1], b[1], t); if (inMask(...p) !== 0) continue;
      let q = p; while (along(q) < end && inMask(...q) === 0) { p = q; q = [q[0] + d[0] * step, q[1] + d[1] * step]; }
      if (along(q) < end && inMask(...q) === 1 && (!best || along(p) > along(best))) best = p;
    }
    return best;
  }
  const webs = [['index', 'middle'], ['middle', 'ring'], ['ring', 'little']].map(([f, g]) => ({of: [f, g], p: webBetween(f, g)}));
  webs.push({of: ['thumb'], p: thumbWeb((x, y) => inMask(x, y) === 1, lm, len2(v2(lm[5], lm[17])) / dist3(to3d(lm[5], FH.thumb, K, pl), to3d(lm[17], FH.thumb, K, pl)))});
  const fromWebs = lm => {                                     // the knuckles from the webs (KNUCKLE_PAST_WEB)
    const out = lm.map(p => [...p]); out.moved = {};
    for (const [f, past] of Object.entries(KNUCKLE_PAST_WEB)) {
      const id = FINGERS[f], b = lm[id[0]], j = lm[id[1]], u = unit2(v2(b, j)), len = len2(v2(b, j)), mm = dist3(to3d(b, FH[f], K, pl), to3d(j, FH[f], K, pl)) / len;
      const off = past.map(([g, d]) => { const w = webs.find(w => w.p && w.of.includes(f) && w.of.includes(g)); return w ? d - ((w.p[0] - b[0]) * u[0] + (w.p[1] - b[1]) * u[1]) * mm : null; }).filter(x => x != null);
      if (!off.length) continue;
      const back = off.reduce((t, x) => t + x, 0) / off.length / mm;        // px towards the palm
      if (Math.abs(back * mm) > 25) continue;
      if (onPaper && rings[f]) rings[f] = rings[f].map(t => (t * len + back) / (len + back));
      out[id[0]] = [b[0] - u[0] * back, b[1] - u[1] * back]; out.moved[f] = back * mm;
    }
    return out;
  };
  if (onPaper) lm = fromWebs(lm);
  // The base spot of a finger, as a share of the way from its tracked knuckle b0 to its joint j1 (over 1 on a short little finger: the tracked joints lie too near the palm)
  const baseShare = (f, b0, j1) => {
    const w = webs.filter(w => w.p && w.of.includes(f)); if (!w.length) return BASE_SHARE[f];
    const l = len2(v2(b0, j1)), u = unit2(v2(b0, j1)), mm = dist3(to3d(b0, FH[f], K, pl), to3d(j1, FH[f], K, pl)) / l, up = Math.max(...w.map(({p}) => (p[0] - b0[0]) * u[0] + (p[1] - b0[1]) * u[1]));
    const x = (up + WEB_UP / mm) / l; return x > 0.3 && x < 1.25 ? x : BASE_SHARE[f];
  };
  const m = {}, lines = [];
  const palmPoly = [0, 5, 9, 13, 17].map(i => lm[i]);
  const palmPts = [cen];
  for (const p of palmPoly) for (const f of [0.2, 0.4, 0.6]) palmPts.push(lerp2(cen, p, f));
  const hp = hSample(palmPts, 75);
  // LiDAR depth is far too coarse for fingers (they vanish into the table or pick up the palm), so finger heights
  // are anatomical constants here. Checked 2026-12-19 on 19 palm-up scans (top of the proximal phalanx above the
  // table, where the back of the finger lies on it): scan-to-scan sd 1.8-3.3 mm per finger against 0.3-0.5 mm for
  // the measured widths, and the little finger read thicker than the index: no use as finger thickness.
  // On cloth over a bed the hand sinks in: the cloth beside it is higher than what it rests on, the palm read 13 mm thick
  // instead of 25-35, and hand length came out 5.6 mm short (2026-12-23). No value is better than that one.
  if (!lean && hp != null && hp < 18) return {reject: 'พื้นนุ่มเกินไป มือจมลงไป ให้วางมือบนพื้นแข็ง'};
  if (!lean && hp > 50) return {reject: 'มือไม่ได้วางราบบนโต๊ะ'};
  const tipH = ['index', 'middle', 'ring', 'little'].map(f => hSample([0.65, 0.75, 0.85].map(t => lerp2(lm[FINGERS[f][0]], lm[FINGERS[f][3]], t)), 50)).filter(x => x != null);
  if (!lean && tipH.length >= 3 && median(tipH) > 24) return {reject: 'มือไม่ได้วางราบบนโต๊ะ'};
  m.palm_thickness = hp;
  const thick = {}, raw = {}, atHand = {};                     // atHand: how wide a finger is where it meets the hand, for the hand width below
  let midTip = null;
  for (const [f, id] of Object.entries(FINGERS)) {
    const [b0, j1, j2, tip] = id.map(i => lm[i]);
    const [sa, sb] = f === 'thumb' ? [j1, j2] : [b0, j1];
    const [ta, tb] = f === 'thumb' ? [null, null] : [j1, j2];
    const centre = []; for (let k = 0; k < 7; k++) centre.push(lerp2(sa, sb, 0.3 + 0.45 * k / 6));
    const hm = FH[f];
    const ring = rings[f], atBase = baseShare(f, sa, sb);
    if (ring) (m._ring = m._ring || {})[f] = true;
    for (const [tag, a, b, fr] of [['width', sa, sb, atBase], ['width2', ta, tb, 0.5]]) {
      if (!a) continue;
      const ax = v2(a, b), perp = unit2([-ax[1], ax[0]]);
      const across = fr => {
        const q = lerp2(a, b, fr), d1 = edge(q, perp, fw * 1.6), d2 = edge(q, [-perp[0], -perp[1]], fw * 1.6);
        if (d1 == null || d2 == null || d1 + d2 > 1.9 * fw) return null;
        const e1 = [q[0] + perp[0] * d1, q[1] + perp[1] * d1], e2 = [q[0] - perp[0] * d2, q[1] - perp[1] * d2];
        return {fr, e1, e2, w: dist3(to3d(e1, hm, K, pl), to3d(e2, hm, K, pl)) * obliqueCos(lerp2(e1, e2, 0.5), ax, hm, K, pl)};
      };
      if (tag === 'width') atHand[f] = (across(0.55) || {}).w;
      let cut;
      if (tag === 'width' && ring && ring[0] < fr && ring[1] > fr) {       // a ring where the width is taken: from the finger on both sides of it
        const [x, y] = [ring[0] > 0.2 ? across(ring[0]) : null, ring[1] < 0.95 ? across(ring[1]) : null];
        cut = x && y ? {...x, w: x.w + (y.w - x.w) * (fr - x.fr) / (y.fr - x.fr)} : x || y;
      } else cut = across(fr);
      if (!cut) { m[f + '_' + tag] = null; continue; }
      const {e1, e2, w} = cut;
      m[f + '_' + tag] = w;
      if (tag === 'width') raw[f] = {e1, e2, ax};
      if (tag === 'width') lines.push([e1, e2, SHORT[f] + ' ' + w.toFixed(1)]);
    }
    const chain = (f === 'thumb' ? id.slice(1) : id).map(i => lm[i]);
    const P = chain.map(p => to3d(p, hm, K, pl));
    let L = 0; for (let k = 0; k < P.length - 1; k++) L += dist3(P[k], P[k + 1]);
    const ft = fingertip(chain, hm);
    if (ft == null) m[f + '_length'] = null;
    else {
      (m._nail = m._nail || {})[f] = ft.nail;
      // finger length: the joints, then how far the outline reaches beyond the tracked tip along the finger axis
      const last = chain[chain.length - 1], a = [last[0] + ft.u[0] * ft.ext, last[1] + ft.u[1] * ft.ext];
      m[f + '_length'] = L + Math.sign(ft.ext) * dist3(to3d(a, hm, K, pl), P[P.length - 1]);
      if (f === 'middle') midTip = ft.pt;
      // how far from the thumb's end its base is, along the bones and with the nail, as the picture of its nail counts it (web/measure/side.js, sum._thumb_base); only where the web was seen
      if (f === 'thumb' && webs.some(w => w.p && w.of.includes(f))) m._thumb_base = dist3(to3d(lerp2(sa, sb, atBase), hm, K, pl), P[1]) + dist3(P[1], to3d(ft.pt, hm, K, pl)) + (ft.nail >= NAIL_MIN ? ft.nail : 0);
      {
        const own = alongFinger(b0, ft.pt, hm, ring && ring.map(t => lerp2(sa, sb, t)));
        if (f === 'thumb') m._thumb_along = own; else (m._along = m._along || {})[f] = own;                  // the thumb's: only for web/measure/lean.js
        // how far from the tip the base was measured: the side view takes the thickness there (web/measure/side.js)
        if (own) { const u = unit2(v2(b0, ft.pt)), q = v2(lerp2(sa, sb, atBase), ft.pt); own.base = (q[0] * u[0] + q[1] * u[1]) * dist3(to3d(b0, hm, K, pl), to3d(ft.pt, hm, K, pl)) / len2(v2(b0, ft.pt)); }
      }
    }
  }
  let widthLine = null;
  m._span = dist3(to3d(lm[5], FH.index, K, pl), to3d(lm[17], FH.index, K, pl));         // the outer knuckles: the same from above and from the side as long as the hand lies still (web/measure/lean.js)
  const web = DEV && !onPaper ? fromWebs(lm) : null, kn = web && Object.entries(KNUCKLE_OUT).every(([f, most]) => !(web.moved[f] < -most)) ? web : lm, dv = v2(kn[17], kn[5]);
  const d1 = edge(kn[5], dv, fw * 1.5), d2 = edge(kn[17], [-dv[0], -dv[1]], fw * 1.5);
  if (d1 != null && d2 != null) {
    const u = unit2(dv), e1 = [kn[5][0] + u[0] * d1, kn[5][1] + u[1] * d1], e2 = [kn[17][0] - u[0] * d2, kn[17][1] - u[1] * d2];
    const he = hp == null ? 14 : Math.min(18, Math.max(10, hp / 2));       // the hand's outline is where it is widest: half its height
    let w = dist3(to3d(e1, he, K, pl), to3d(e2, he, K, pl));
    for (const [e, f, b, t] of [[e1, 'index', 5, 6], [e2, 'little', 17, 18]]) {
      const ah = (atHand[f] || 2 * he) / 2, cs = obliqueCos(e, v2(lm[b], lm[t]), he, K, pl);
      w -= ah * (1 / Math.max(cs, 0.5) - 1);
    }
    m._hw_raw = w;
    m._spread = spreadDeg(lm);
    if (up) w -= SPREAD_K * (Math.min(60, m._spread) - SPREAD_REF);
    m.hand_width = w;
    widthLine = [e1, e2, 'W ' + w.toFixed(1)];
  } else m.hand_width = null;
  if (midTip) {
    const Bp = to3d(midTip, FH.middle, K, pl);
    m.hand_length = flat(to3d(lm[0], 12, K, pl), Bp);
    let start = lm[0];
    if (up) {
      const {crease: cr, profile, wide, sides, placeAt, across, cover, glare} = findCrease(Bp);
      if (cover !== undefined) m._cover = cover;
      if (glare) m._glare = true;
      m._crease_profile = profile;
      m._crease_wide = wide;
      m._crease_sides = sides;
      if (placeAt) {                                           // where in this frame's picture a crease L from the tip lies (web/measure/handscan.js), and its lines (creaseLines)
        m._place = placeAt;
        m._drawn = L => { const p = placeAt(L); return [[...across(p), 'รอยพับ'], [p, midTip, 'Len ' + L.toFixed(1)]]; };
      }
      if (hasDepth && placeAt) m._skin_extra = L => alongSkin(placeAt(L), midTip, L) - L;       // for a crease L from the tip
      if (onPaper) {                                           // the wrist as a picture, for all frames of a round together; and what this frame shows alone
        const w = m._wrist = glare ? null : wristPatch(Bp, cover); if (w) w.hand = m.hand_width;
        const found = w && creaseTogether([w]), own = found && !found.shadow && found;
        if (found && found.shadow) m._shadow = true;
        if (w) {
          m._place = L => w.at(L, 0);
          m._drawn = L => [[w.at(L, -12), w.at(L, 12), 'รอยพับ'], [w.at(L, 0), midTip, 'Len ' + L.toFixed(1)]];
        }
        if (own) { m._hl_crease = own.L; start = w.at(own.L, 0); lines.push(m._drawn(own.L)[0]); }
      } else if (cr) {
        m._hl_crease = flat(cr.P, Bp); m._crease_off = cr.off; start = cr.pt;
        m._crease_cands = cr.cands.map(c => ({L: flat(c.P, Bp), rel: c.rel, off: c.off}));
        lines.push([cr.e1, cr.e2, 'รอยพับ']);
      }
    }
    if (!up || m._hl_crease) lines.push([start, midTip, 'Len ' + (m._hl_crease || m.hand_length).toFixed(1)]);
  }
  if (widthLine) lines.push(widthLine);
  if (fits) m._sheet = fits;
  if (slope != null) { m._slope = slope; m._deep = around ? deep / around : 0; }
  return {m, gap: colourGap(skins, tables), lines, raw, K, plane: pl, height, mask, roi: {X0, Y0, s, mw, mh}, dist: pl.d, tilt, lm};
}

// ------------------------------------------------------------------ metrics, table, drawing
const METRICS = [['hand_length', 'ความยาวมือ', 'สายวัดแนบผิวฝ่ามือ จากกลางรอยพับข้อมือถึงปลายเนื้อนิ้วกลาง ไม่รวมเล็บ'], ['hand_width', 'ความกว้างมือ', 'ขอบด้านนิ้วชี้ถึงขอบด้านนิ้วก้อย ตรงแนวข้อโคนนิ้ว ไม่รวมนิ้วโป้ง ปรับเป็นท่ากางนิ้วเล็กน้อย']];
const FOLD_HOW = 'ไม้บรรทัดด้านฝ่ามือ จากปลายเนื้อนิ้ว ไม่รวมเล็บ ถึงเส้นพับเส้นสุดท้ายที่โคนนิ้ว';
const GROUPS = [['ทั้งมือ', 0]];
for (const f of ['index', 'middle', 'ring', 'little', 'thumb']) {
  GROUPS.push([TH[f], METRICS.length]);
  METRICS.push([f + '_fold', 'ความยาวถึงเส้นพับ', FOLD_HOW]);
  METRICS.push([f + '_length', 'ความยาวจากข้อ', f === 'thumb' ? 'จากข้อที่ใกล้ฝ่ามือถึงปลายนิ้ว' : 'ปุ่มข้อโคนนิ้วหลังมือถึงปลายนิ้ว นิ้วเหยียดตรง (มือ 3D ใช้ค่านี้)']);
  METRICS.push([f + '_width', 'ความกว้าง ท่อนโคน', 'เวอร์เนียเหนือซอกนิ้ว 1 ซม. ซ้าย–ขวา']);
  if (f !== 'thumb') METRICS.push([f + '_width2', 'ความกว้าง ท่อนกลาง', 'เวอร์เนียกลางท่อนกลางนิ้ว']);
  METRICS.push([f + '_thickness', 'ความหนา ท่อนโคน', 'ประมาณจากความกว้าง (ปรับเทียบจากมือจริง 1 คน)']);
  if (f !== 'thumb') METRICS.push([f + '_thickness2', 'ความหนา ท่อนกลาง', 'วัดจากภาพด้านข้าง']);   // only from a side recording (web/measure/side.js)
  METRICS.push([f + '_circ', 'เส้นรอบ ท่อนโคน', 'พันสายวัดเหนือซอกนิ้ว 1 ซม. ไม่รัด (ประมาณจากความกว้าง ปรับเทียบจากมือจริง 1 คน)']);
}
GROUPS.push(['ฝ่ามือ', METRICS.length]);
METRICS.push(['palm_thickness', 'ความหนาฝ่ามือ', 'จากโต๊ะถึงหลังมือกลางฝ่ามือ (ค่าประมาณจาก LiDAR)']);
const esc = t => String(t).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

// A finger of half-width a and half-thickness b, seen at angle θ across its axis, shows a silhouette w with
// (w/2)^2 = a^2 cos^2θ + b^2 sin^2θ. Frames from different angles give a least-squares fit for a^2 and b^2.
function fitFinger(frames, f) {
  const rows = frames.filter(fr => fr.raw && fr.raw[f]);
  if (rows.length < 8) return null;
  const solve2 = pts => {
    let S11 = 0, S12 = 0, S22 = 0, T1 = 0, T2 = 0;
    for (const p of pts) { S11 += p.c2 * p.c2; S12 += p.c2 * p.s2; S22 += p.s2 * p.s2; T1 += p.y * p.c2; T2 += p.y * p.s2; }
    const det = S11 * S22 - S12 * S12;
    return Math.abs(det) < 1e-9 ? null : [(T1 * S22 - T2 * S12) / det, (S11 * T2 - S12 * T1) / det];
  };
  let h = FH[f], ab = null, pts = [];
  for (let it = 0; it < 3; it++) {
    pts = rows.map(fr => {
      const {e1, e2, ax} = fr.raw[f], A = to3d(e1, h, fr.K, fr.plane), B = to3d(e2, h, fr.K, fr.plane);
      const c = obliqueCos(lerp2(e1, e2, 0.5), ax, h, fr.K, fr.plane), w = dist3(A, B);
      return {y: (w * c / 2) ** 2, c2: c * c, s2: 1 - c * c};
    });
    const s2 = pts.map(p => p.s2).sort((x, y) => x - y);
    if (s2[s2.length - 2] - s2[1] < 0.06) return {short: true, spread: Math.asin(Math.sqrt(Math.max(0, s2[s2.length - 2]))) * 180 / Math.PI};
    ab = solve2(pts);
    if (!ab) return null;
    const res = pts.map(p => p.y - ab[0] * p.c2 - ab[1] * p.s2), mad = median(res.map(Math.abs)) + 1e-6;
    pts = pts.filter((p, i) => Math.abs(res[i]) < 3 * 1.4826 * mad);
    ab = solve2(pts) || ab;
    if (ab[0] <= 0 || ab[1] <= 0) return null;
    h = Math.sqrt(ab[1]);
  }
  const a = Math.sqrt(ab[0]), b = Math.sqrt(ab[1]);
  if (b / a < 0.5 || b / a > 1.3) return null;
  const half = k => { const sub = pts.filter((_, i) => i % 2 === k), x = sub.length >= 5 && solve2(sub); return x && x[0] > 0 && x[1] > 0 ? 2 * Math.sqrt(x[1]) : null; };
  const all = [half(0), half(1), 2 * b].filter(Boolean);
  return {thick: 2 * b, n: pts.length, lo: Math.min(...all), hi: Math.max(...all)};
}

const CIRC_K = 0.99;
// How dark a line across the wrist has to be, as a share of the darkest one, to be taken for the first crease. Of the lines that are, the one
// nearest the fingers wins, so a palm line that passes makes the hand too short. It was 0.5 until 2026-12-19 (11.6 mm short) and 0.65 until
// 2026-12-26, when a line 12 mm nearer the fingers, 0.55-0.69 as dark as the crease in every frame, won two rounds of three (12.7 mm short).
// In 150 rounds of 53 scans of two hands the first crease was the darkest line, no palm line reached 0.7 and no line farther up the arm was over
// 0.8 of it: with 0.8 the four wrong rounds come right and the other 145 with a crease do not move at all.
const CREASE_SHARE = 0.8;
// The wrist has several creases about 1 cm apart and frames can lock onto different ones, so the frames vote: each
// offers its clear valleys (at least CREASE_SHARE as deep as its deepest; fainter ones are often palm lines, which would
// make the hand too short), and the crease nearest the palm (shortest length) that 40% of the offering frames, and at
// least 3, share within 2 mm is the first crease. On the owner's 15 scans against tape: mean error 0.6 mm, at most
// 1.2 mm, where one median per frame had been 5.8 mm long on a scan whose frames split between two creases.
function votedCrease(frames) {                                    // frames: the measured values (m) of each; the lines that belong to the crease, [{L, rel, off}] or null
  const offers = frames.map(m => (m._crease_cands || []).filter(c => c.rel >= CREASE_SHARE)).filter(o => o.length);
  const need = Math.max(3, 0.4 * offers.length);
  let crease = null;
  for (const first of offers.flat().map(c => c.L).sort((a, b) => a - b)) {
    let v = first, mem = [];
    for (let it = 0; it < 3; it++) {                          // settle the cluster on its own median
      mem = [];
      for (const o of offers) {
        let best = null;
        for (const c of o) if (Math.abs(c.L - v) <= 2 && (!best || Math.abs(c.L - v) < Math.abs(best.L - v))) best = c;
        if (best) mem.push(best);
      }
      if (mem.length < need) break;
      v = median(mem.map(c => c.L));
    }
    if (mem.length >= need) { crease = mem; break; }
  }
  return crease;
}
// The first wrist crease from all frames together, for light too dim to show it in one: the frames' profiles, lined up by
// their distance from the middle fingertip (the tracker's wrist point drifts by cm in dim light), are averaged, so the
// noise goes down and the crease stays. The valley nearest the palm at least CREASE_SHARE as deep as the deepest, as in the vote,
// and only if it is 5 times as deep as its own uncertainty (the frames' disagreement there); otherwise no answer.
// On 14 real scans dimmed to 25-45% (2026-12-22) it found the crease in 37 of 39 cases, all within 1 mm of the bright
// scan, and gave an answer to 3 of 1560 profiles made of those frames' noise alone.
function averagedCrease(profiles) {
  const valleys = averagedLines(profiles), deepest = Math.max(...valleys.map(p => p.d)), first = valleys.find(p => p.d >= CREASE_SHARE * deepest);
  return first && first.clear ? first.L : null;
}
function averagedLines(profiles) {                                // [{L, d: darkness, clear}], the farthest up the arm last
  if (profiles.length < 5) return [];
  const STEP = 0.25, mean = v => v.reduce((a, b) => a + b, 0) / v.length, line = [];
  const frames = profiles.map(profile => { const at = new Map(); for (const [L, d] of profile) { const k = Math.round(L / STEP); at.set(k, (at.get(k) || []).concat(d)); } return at; });
  const places = frames.flatMap(at => [...at.keys()]), last = Math.max(...places);
  for (let k = Math.min(...places); k <= last; k++) {            // darkness at k * STEP mm, each frame smoothed over 1.25 mm
    const v = frames.map(at => [-2, -1, 0, 1, 2].flatMap(i => at.get(k + i) || [])).filter(near => near.length).map(mean);
    if (v.length < 0.6 * frames.length) continue;
    const d = mean(v), off = Math.sqrt(v.reduce((t, x) => t + (x - d) ** 2, 0) / (v.length - 1) / v.length);
    line.push({L: k * STEP, d, clear: d >= 5 * off});
  }
  if (line.length < 60) return [];
  const bar = Math.max(0.004, 2.5 * 1.4826 * median(line.map(p => Math.abs(p.d))));
  return line.filter((p, i) => i >= 8 && i < line.length - 8 && p.d >= bar && line.slice(i - 6, i + 7).every(q => q.d <= p.d));
}
// The first wrist crease where neither the vote nor averagedCrease finds one: with the wrist laid out flat the crease can be faint, and it
// is bent (3-5 mm lower towards the thumb), so the straight 12 mm strip of findCrease smears what is left of it (2026-12-28: 0 of 36 frames,
// while the averaged picture shows it from side to side). Here the darkness is taken in WIDE columns over the whole wrist, averaged over the
// frames of the round, and the darkest line is looked for that moves at most BENT.step from column to column.
// Dark enough is not proof: with the real crease taken out of the data of 224 rounds, 94 times another line passed (the edge of the ball of
// the thumb, 11 mm nearer the fingers, or a second fold 8 mm farther up the arm). So the line also has to lie where the outline says that the arm widens
// into the hand (outlineCrease): then 3. Of 229 rounds where the vote has a crease this gives the same one (within 1 mm) in 189 and
// none in 40, never another. The outline's distances are one person's: on the second hand they are about 7 mm off, and it mostly gives none.
// And it is an offer only: two rounds have to agree (combineRounds). A scan of one round gets no length from it.
const WIDE = [-16, -12, -8, -4, 0, 4, 8, 12, 16];                 // mm from the middle of the wrist, each column 4 wide
const BENT = {step: 1, dark: 0.0095, rival: 0.87, near: 4};       // mm; darkness as in averagedCrease; another line at most this share as dark; mm from the outline's place
function bentCrease(frames) {                                     // frames: the measured values (m) of each
  const best = darkestLine(frames);
  if (!best || best.lines.some(p => Math.abs(p.L - best.L) > 4 && p.d > BENT.rival * best.d)) return null;
  const place = outlineCrease(frames.map(m => m._crease_sides).filter(Boolean));
  return place != null && Math.abs(best.L - place) <= BENT.near ? best.L : null;
}
function darkestLine(frames) {                                   // {L, d, lines: all of them}, or null where none is dark enough or a sleeve covers the wrist
  const use = frames.filter(m => m._crease_wide && m._crease_sides);
  if (use.length < 5 || frames.some(m => m._cover != null)) return null;
  const lines = bentLines(use), best = lines.reduce((p, q) => !p || q.d > p.d ? q : p, null);
  return best && best.d >= BENT.dark ? {...best, lines} : null;
}
function bentLines(use) {                                         // [{L, d: darkness}] of every line
  const STEP = 0.25, C = WIDE.length, MID = (C - 1) / 2, reach = Math.round(BENT.step / STEP);
  const Ls = use.flatMap(m => m._crease_profile.map(p => p[0])), k0 = Math.round(Math.min(...Ls) / STEP), n = Math.round(Math.max(...Ls) / STEP) - k0 + 1;
  const dark = WIDE.map(() => new Float64Array(n)), seen = WIDE.map(() => new Uint16Array(n));
  for (const m of use) {
    const P = m._crease_profile, o = P.map((_, i) => i).sort((a, b) => P[a][0] - P[b][0]);
    for (let i = 0, j = 0; i < n; i++) {
      const L = (i + k0) * STEP;
      if (L < P[o[0]][0] || L > P[o[o.length - 1]][0]) continue;
      while (j < o.length - 2 && P[o[j + 1]][0] < L) j++;
      const a = P[o[j]][0], b = P[o[j + 1]][0], f = b > a ? (L - a) / (b - a) : 0;
      m._crease_wide.forEach((w, c) => { if (w) { dark[c][i] += w[o[j]] * (1 - f) + w[o[j + 1]] * f; seen[c][i]++; } });
    }
  }
  for (let c = 0; c < C; c++) for (let i = 0; i < n; i++) dark[c][i] = seen[c][i] >= 0.6 * use.length ? dark[c][i] / seen[c][i] : -1e9;
  const side = cols => cols.reduce((sum, c) => {                  // the darkest way in from the edge of the wrist, for every place of the next column
    const next = new Float64Array(n).fill(-1e18);
    for (let i = 0; i < n; i++) for (let j = Math.max(0, i - reach); j <= Math.min(n - 1, i + reach); j++) next[i] = Math.max(next[i], sum[j] + dark[c][j]);
    return next;
  }, new Float64Array(n));
  const a = side([...Array(MID).keys()]), b = side([...Array(MID).keys()].map(c => C - 1 - c)), line = a.map((v, i) => (v + b[i] + dark[MID][i]) / C);
  const peaks = [];
  for (let i = 8; i < n - 8; i++) { const w = line.slice(i - 8, i + 9); if (w.every(v => v > -1 && v <= line[i])) peaks.push({L: (i + k0) * STEP, d: line[i]}); }
  return peaks;
}
// Where the crease should be by the outline alone (mm from the middle fingertip): from the narrowest place of the wrist towards the fingers, the
// arm is 10 and 20% wider this far past the crease, both sides together and the side of the little finger alone. The middle of the four; on 206 rounds of
// one hand 84% within 4 mm of the crease.
const WIDER = [[false, 0.1, 2.8], [false, 0.2, 7.2], [true, 0.1, 4.6], [true, 0.2, 8.4]];
function outlineCrease(frames) {                                  // frames: [[mm from the fingertip, mm to one side, mm to the other], ...] each
  const from = Math.ceil(Math.min(...frames.map(f => f[0][0]))), to = Math.max(...frames.map(f => f[f.length - 1][0])), x = [];
  for (let L = from; L < to; L++) x.push(L);
  const at = (f, L, k) => { const i = f.findIndex(p => p[0] >= L); if (i < 0 || !i && f[0][0] > L) return NaN; if (f[i][0] === L) return f[i][k]; const t = (L - f[i - 1][0]) / (f[i][0] - f[i - 1][0]); return f[i - 1][k] * (1 - t) + f[i][k] * t; };
  const half = k => x.map(L => { const v = frames.map(f => at(f, L, k)).filter(v => !isNaN(v)); return v.length ? median(v) : NaN; });
  const one = half(1), other = half(2), both = one.map((v, i) => v + other[i]), ok = both.map((v, i) => isNaN(v) ? -1 : i).filter(i => i >= 0), out = [];
  if (ok.length < 30) return null;
  const smooth = v => v.map((_, i) => { const w = v.slice(Math.max(0, i - 3), i + 4).filter(q => !isNaN(q)); return w.length ? w.reduce((s, q) => s + q, 0) / w.length : 0; });
  for (const [alone, more, past] of WIDER) {
    const v = smooth(alone ? one : both), wrist = ok.filter(i => x[i] > x[ok[0]] + 20);
    if (!wrist.length) return null;
    const slim = wrist.reduce((p, i) => v[i] < v[p] ? i : p);
    let i = slim;
    while (i > ok[0] && v[i] < v[slim] * (1 + more)) i--;
    if (i > ok[0]) out.push(x[i] + past);
  }
  return out.length >= 3 ? median(out) : null;
}
// Where the crease should be by what the scan shows besides lines, each from another part of the hand: the outline of the arm (outlineCrease), the size of the hand, its middle
// finger up to the fold at the base and its width (the crease lies CREASE_BY_SIZE times their geometric mean from the fingertip: the middle of 15 hands), and the tracked wrist. The
// middle of the three, so that one of them may be far off. On 254 rounds of those hands (tools/lab/crease_lab.py try): sd 1.5 mm, none over 8 off; of 89 pairs of the crease and another
// line at least 0.6 as dark it is nearer to the crease in all (the outline alone in 85, the size alone in 88, the tracked wrist alone in 83).
const CREASE_BY_SIZE = 2.232;
function creaseGuesses(frames, fold, width) {                     // frames: the measured values (m) of each
  const sides = frames.map(m => m._crease_sides).filter(Boolean), wrist = frames.map(m => m.hand_length).filter(x => x > 0);
  return {outline: sides.length ? outlineCrease(sides) : null, size: fold > 0 && width > 0 ? CREASE_BY_SIZE * Math.sqrt(fold * width) : null, wrist: wrist.length ? median(wrist) : null};
}
const middleGuess = g => { const v = [g.outline, g.size, g.wrist].filter(x => x != null); return v.length ? median(v) : null; };
const creasePlace = (frames, fold, width) => middleGuess(creaseGuesses(frames, fold, width));
// The first crease can be fainter than the second (2027-01-01, worn wood, light from the side: clear at the little finger's side, lost in the middle where the skin bulges, 0.65 as dark
// over the wrist): then the strip and the darkest line both take the second, 8 mm farther up the arm, and no check between the two notices. So where two guesses that have nothing to
// do with each other, the outline of the arm and the size of the hand, say the same place (`agree`, mm), a line over the whole wrist at least `share` as dark as the darkest
// and within `reach` of the middle of the two counts instead of one that lies `nearer` mm farther from it. On 335 rounds of 129 scans the two agree in 238; 5 rounds changed, all
// of the two scans that had the second line, and every one came within 1 mm of that hand's usual line. Two people only, and the rule was made after seeing those scans.
const FIRST = {agree: 3, share: 0.5, reach: 4, nearer: 3};
function firstCrease(line, g, now) {                              // line: darkestLine's answer; g: creaseGuesses; now: the line that counts so far, or null -> mm from the fingertip or null
  if (!line || g.outline == null || g.size == null || Math.abs(g.outline - g.size) > FIRST.agree) return null;
  const c = (g.outline + g.size) / 2, off = L => Math.abs(L - c), near = line.lines.filter(p => p.d >= FIRST.share * line.d && off(p.L) <= FIRST.reach).sort((a, b) => off(a.L) - off(b.L))[0];
  return near && (now == null || off(now) - off(near.L) >= FIRST.nearer) ? near.L : null;
}
// How far the line that counts may lie from there (mm). Over `none` it is no wrist crease but the edge of a sleeve or a fold of the arm or of the ball of the thumb, and the round has no
// length; over `sure` the length is given and the page says that the line may be wrong. But first, over `sure`, a line over the whole wrist within `reach` of the place counts instead, from `share`
// of the darkest one's darkness on: the edge of a white sleeve is four times as dark as the crease.
const SPOT = {sure: 8, none: 14, reach: 4, share: 0.2}, PEN_TIP = 'ถ้ารอยพับจางมาก ให้ใช้ปากกาขีดเส้นบาง ๆ ทับรอยพับแรก';
// The edge of a shadow that lies across the wrist (the phone's, the user's own), in the picture creaseTogether looks at: {at(x): its row, x across the arm from the middle, e: the same in the
// middle, t: its slope, k: the share of the light left behind it, wide} or null. It looks like a line and hides the crease where it falls on it. Found as the step that explains the light (its
// logarithm) better than an even slope does, over near mm to both sides, soft over about 4 times wide mm; under least of the light left, in the middle and on both sides of the arm.
// left: and behind it, near mm farther on, it must still be darker than that share. The heel of a well lit palm grows darker towards the crease and the arm is light again after it, which looks like a step but is none.
// What creaseTogether does with it: no line within hides mm of it counts (1.5 times wide more where it is soft). An edge nearer the fingers than the line found, where the arm is still slim
// (slim: times its own width), can have hidden the crease, and the line is the second one farther up: then it has to be as dark as first creases are, dark, and within past mm of the edge sure.
// With an edge farther up the arm the line must lie where the arm is slim. Otherwise no length, and the page says that a shadow is why.
const EDGE = {least: 0.6, left: 0.78, wide: [0.7, 1.5, 3], tilt: [-0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45], near: 14, hides: 5, past: 11, slim: 1.2, sure: 0.035, dark: 0.026};
function shadowEdge(light, on, n, nx) {
  const S = WRIST.along, mid = (nx - 1) / 2, near = Math.round(EDGE.near / S), steps = EDGE.wide.map(w => Array.from({length: 2 * near + 1}, (_, i) => 1 / (1 + Math.exp(-(i - near) * S / w))));
  const step = (row, q, e) => {                                 // log light = a + b i + c q over near mm on both sides of row e: how much c q adds to the even slope, against what is left, and the share of the light left
    let m = 0, x = 0, y = 0, u = 0, xx = 0, xy = 0, xu = 0, uu = 0, uy = 0, yy = 0; const ends = [0, 0, 0, 0];
    for (let i = -near; i <= near; i++) { const v = row[e + i], g = q[i + near]; if (v === v && v !== undefined) { m++; x += i; y += v; u += g; xx += i * i; xy += i * v; xu += i * g; uu += g * g; uy += g * v; yy += v * v; if (2 * Math.abs(i) > near) { const d = i < 0 ? 0 : 2; ends[d] += v; ends[d + 1]++; } } }
    if (m < 1.2 * near || !ends[1] || !ends[3]) return {score: -1, k: 1};
    xx -= x * x / m; xy -= x * y / m; xu -= x * u / m; uu -= u * u / m; uy -= u * y / m; yy -= y * y / m;
    const free = uu - xu * xu / xx, c = (uy - xu * xy / xx) / free, more = c * c * free;
    return {score: 2 * more - (yy - xy * xy / xx), k: Math.exp(-Math.abs(c)), left: Math.exp(-Math.abs(ends[0] / ends[1] - ends[2] / ends[3]))};
  };
  let best = null;
  for (const t of EDGE.tilt) {
    // the light along the arm, all of it and its three thirds: the heel of the palm is often much lighter than the arm too, but not from side to side
    const rows = [[-20, 20], [-20, -7], [-6, 6], [7, 20]].map(([from, to]) => Array.from({length: n}, (_, i) => { let a = 0, m = 0; for (let x = from; x <= to; x++) { const y = Math.round(i + t * x / S); if (y >= 0 && y < n && on[y * nx + mid + x]) { a += light[y * nx + mid + x]; m++; } } return m > 0.6 * (to - from) ? Math.log(a / m) : NaN; }));
    steps.forEach((q, j) => { for (let e = 8; e < n - 8; e++) {
      const {score, k, left} = step(rows[0], q, e);
      if (k < EDGE.least && left < EDGE.left && score > 0 && !(best && best.score >= score) && rows.slice(1).every(row => step(row, q, e).k < EDGE.least)) best = {score, k, e, t, wide: EDGE.wide[j], at: x => e + t * x / S};
    } });
  }
  return best;
}
// The first wrist crease on a sheet of paper, from the wrists of all frames of a round as one picture (wristPatch). On the first five scans of an iPhone XR the straight strip of findCrease
// gave no length in three and one 4 or 11 mm off in the others: that crease is faint, bent, and 3-6 mm farther up the arm on the thumb's side. Averaged, it shows in all 15 rounds.
// line: a line's own width (sigma) in mm; how dark it is counts against the skin up to far mm around it, half by the darker side alone, so that a shadow's edge does not pass for a line.
// It may lean and bend on both sides of the middle on its own (slope: mm up the arm per mm towards the thumb; bow), half mm to each side. Two ways through one crease are one line; another
// one keeps gap mm from it over free of its length. The palm has lines as dark (this hand: 10 mm nearer the fingers), and what tells them apart is the arm: it is slim up to the
// crease and widens into the hand after it. slim: up to this share of the arm's own width a line counts fully, at the second not at all. Of the lines left the first one
// with share of the darkest one's darkness; none under dark.
// Tried on 80 LiDAR scans of four hands measured without their depth (2026-12-31): of 230 rounds that the strip gives a length, 228 the same crease (sd 0.6 mm), one other round is the strip's
// mistake and one gets none; single frames nearly as good. The numbers were chosen on the first half of them.
// arm: an arm seen slimmer than the second share of the hand's width is a slim one or has lost a side to the shade (under the share "lost" surely: the page then names the shade). In a real photo (2027-01-01, the
// arm seen 0.45 of the hand's width) "slim" was then too small, the crease already counted as hand and a line farther up the arm won: 17 mm too long, without a word. Now the crease has to be the same whether the arm
// is at least the first or the second share wide, else there is none. Usual are 0.57-0.74 (1% to all of 894 frames, half of them over 0.68); five good photos of one hand have 0.51-0.58, and only the second share
// put two of them on a line of the palm, 7 mm too short. With strips of 0 to 30 mm cut off one side of the arm in 80 real scans (3400 copies): more than 2 mm off in 13% before, in none now; right in 27% before, 55% now.
// floor: Hand Match keeps the rule of 37 until the owner says otherwise (DEV): no length under the first share, and the arm never taken for slimmer than the second.
// place, reach: where the hand's own size says that the crease is (creaseGuesses), from three pictures on: a line more than reach mm off is another one (the right ones were within 3 mm of it,
// second ones 7-21 farther up the arm).
// Shadows: where the arm is lit unevenly (its darkest place under fall of its lightest; 0.67 and more in 250 rounds without a shadow on it) or no line is found, every picture is first set
// against its own light (even: mm, sigma). Shadows drawn over the wrists of 75 real scans of four hands (2027-01-01), edge -12 to 18 mm from the crease: with edges 2 to 15 mm wide 28% of the
// pictures gave a length more than 2 mm off before, 3% now; 56% give the right one (70% before), the rest none (an edge near the crease). Where the light falls slowly over 25 to 75 mm 87% are right, 31% before.
const TOGETHER = {line: 0.6, near: 1.5, far: 5, half: 20, slope: [-0.3, 0.5], bow: [-0.01, -0.005, 0, 0.005, 0.01], deep: [-0.02, 0.05], apart: 3, gap: 2, free: 0.8, slim: [1.1, 1.25], share: 0.9, dark: 0.02, faint: 0.013, even: 3, fall: 0.6, arm: [0.58, 0.65], lost: 0.5, floor: [0.55, 0.58], reach: 6};
function creaseTogether(patches, even, least = TOGETHER.dark, place = null, share = 0) {                             // {L: mm along the table from the middle fingertip, dark}, {shadow: true} or null
  patches = patches.filter(Boolean);
  if (!patches.length) return null;
  const T = TOGETHER, S = WRIST.along, nx = patches[0].nx, mid = (nx - 1) / 2, lo = Math.min(...patches.map(p => p.from)), n = Math.round((Math.max(...patches.map(p => p.from + p.nL * S)) - lo) / S);
  const light = new Float64Array(n * nx), on = new Float64Array(n * nx);
  for (const p of patches) for (let i = 0, o = Math.round((p.from - lo) / S) * nx; i < p.nL * nx; i++) if (p.on[i]) { light[o + i] += ((p.lab[i * 3] + 16) / 116) ** 3; on[o + i]++; }
  for (let k = 0; k < n * nx; k++) { light[k] = on[k] >= 0.6 * patches.length ? light[k] / on[k] : 0; on[k] = on[k] >= 0.6 * patches.length ? 1 : 0; }
  // how wide the arm is, and how wide past the tracked wrist point, which can lie 20 mm inside the palm
  const rows = Array.from({length: n}, (_, i) => { let t = 0; for (let j = 0; j < nx; j++) t += on[i * nx + j]; return t * WRIST.across; }), w = rows.map((_, i) => { let t = 0, m = 0; for (let q = Math.max(0, i - 6); q <= Math.min(n - 1, i + 6); q++) { const g = Math.exp(-((q - i) ** 2) / 18); t += g * rows[q]; m += g; } return t / m; });
  const wrist = median(patches.map(p => p.wrist)) - lo, arm = w.slice(Math.round((wrist + 14) / S), Math.round((wrist + 40) / S)).filter(v => v > 0);
  if (arm.length < 8 / S) return null;                         // hardly any bare arm: nothing to tell the crease from a line of the palm by
  const hands = patches.map(p => p.hand).filter(v => v > 0), hand = hands.length ? median(hands) : 0, seen = pct(arm.filter(v => v > 0.85 * median(arm)), 20), slim = Math.max(seen, (DEV ? share : T.floor[1]) * hand);
  if (!DEV && seen < T.floor[0] * hand) return {shadow: true};
  if (DEV && !share && seen < T.arm[1] * hand) {                      // a slim arm, or one that has lost a side to the shade
    const [a, b] = T.arm.map(s => creaseTogether(patches, even, least, place, s));
    return a && b && Math.abs(a.L - b.L) <= T.apart ? a : (a || b || {}).shadow || (b || {}).shadow || seen < T.lost * hand ? {shadow: true} : null;
  }
  // how evenly the arm is lit: its darkest place against its lightest, across the middle
  const lit = rows.map((_, i) => { let t = 0, m = 0; for (let x = -15; x <= 15; x++) { const k = i * nx + mid + x; if (on[k]) { t += light[k]; m++; } } return m > 20 ? t / m : NaN; }).filter((v, i) => v > 0 && w[i] > 0.85 * slim && w[i] <= T.slim[0] * slim && Math.abs(i * S - wrist - 12) < 28);
  if (lit.length && Math.min(...lit) < T.fall * Math.max(...lit)) even = true;
  const bell = s => { const r = Math.ceil(3 * s), w = Array.from({length: 2 * r + 1}, (_, i) => Math.exp(-((i - r) ** 2) / 2 / s / s)), t = w.reduce((a, b) => a + b, 0); return w.map(v => v / t); };
  const blur = (a, s, along) => {
    const w = bell(s), r = (w.length - 1) / 2, out = new Float64Array(n * nx);
    for (let i = 0; i < n; i++) for (let j = 0; j < nx; j++) { let t = 0; for (let q = -r; q <= r; q++) { const y = along ? i + q : i, x = along ? j : j + q; if (y >= 0 && x >= 0 && y < n && x < nx) t += w[q + r] * a[y * nx + x]; } out[i * nx + j] = t; }
    return out;
  };
  const mean = (light, on, s, x) => { const a = blur(blur(light, s / S, true), x, false), b = blur(blur(on, s / S, true), x, false); return a.map((v, k) => b[k] > 0 ? v / b[k] : 0); };
  // even: every picture first against its own light, so that a shadow that slowly grows darker up the arm is gone and pictures in different light count the same
  let skin = light;
  if (even) {
    skin = new Float64Array(n * nx); const m = new Float64Array(n * nx);
    for (const p of patches) {
      const l = new Float64Array(n * nx), q = new Float64Array(n * nx);
      for (let i = 0, o = Math.round((p.from - lo) / S) * nx; i < p.nL * nx; i++) if (p.on[i]) { l[o + i] = ((p.lab[i * 3] + 16) / 116) ** 3; q[o + i] = 1; }
      mean(l, q, T.even, 4).forEach((v, k) => { if (q[k] && on[k] && v > 0) { skin[k] += l[k] / v; m[k]++; } });
    }
    for (let k = 0; k < n * nx; k++) skin[k] = m[k] ? skin[k] / m[k] : 1;
  }
  const smooth = (s, x) => mean(skin, on, s, x);
  const fine = smooth(T.line, 1), around = smooth(T.far / 2, 2), soft = smooth(0.8, 2), deep = new Float64Array(n * nx).fill(T.deep[0]), clip = v => Math.max(T.deep[0], Math.min(T.deep[1], v));
  const a = Math.round(T.near / S), b = Math.round(T.far / S), beside = (i, j, d) => { let t = 0, m = 0; for (let q = a; q <= b; q++) { const y = i + d * q; if (y >= 0 && y < n && on[y * nx + j]) { t += soft[y * nx + j]; m++; } } return m > (b - a) / 2 ? t / m : NaN; };
  for (let i = 0; i < n; i++) for (let j = 0; j < nx; j++) { const k = i * nx + j; if (on[k]) { const m = Math.min(beside(i, j, -1), beside(i, j, 1)); deep[k] = ((isNaN(m) ? T.deep[0] : clip(1 - fine[k] / m)) + clip(1 - fine[k] / around[k])) / 2; } }
  // for every place on the arm's middle the darkest way through it, each side on its own
  const at = (i, j) => i < 0 || i >= n ? T.deep[0] : deep[i * nx + j], score = Array.from({length: n}, (_, i) => at(i, mid)), way = Array.from({length: n}, () => []);
  for (const side of [-1, 1]) {
    const best = new Float64Array(n).fill(-1e9);
    for (let lean = T.slope[0]; lean <= T.slope[1] + 1e-9; lean += 0.05) for (const bow of T.bow) for (let i = 0; i < n; i++) {
      let t = 0;
      for (let x = 1; x <= T.half; x++) { const y = i + (lean * side * x + bow * x * x) / S, f = Math.floor(y); t += at(f, mid + side * x) * (1 - y + f) + at(f + 1, mid + side * x) * (y - f); }
      if (t > best[i]) { best[i] = t; way[i][side < 0 ? 0 : 1] = [lean, bow]; }
    }
    for (let i = 0; i < n; i++) score[i] += best[i];
  }
  for (let i = 0; i < n; i++) score[i] /= 2 * T.half + 1;
  const fit = i => Math.max(0, Math.min(1, (T.slim[1] - w[i] / slim) / (T.slim[1] - T.slim[0]))) * score[i];
  const peaks = score.map((_, i) => i).filter(i => i >= 4 && i < n - 4 && score[i] >= score[i - 1] && score[i] > score[i + 1]).sort((a, b) => fit(b) - fit(a) || score[b] - score[a]);
  const path = i => Array.from({length: 2 * T.half + 1}, (_, k) => { const x = k - T.half, [lean, bow] = way[i][x < 0 ? 0 : 1]; return i * S + lean * x + bow * x * x; });
  const own = (i, k) => { const p = path(i), q = path(k); return Math.abs(i - k) * S >= T.apart && p.filter((v, x) => Math.abs(v - q[x]) >= T.gap).length >= T.free * p.length; };
  const all = []; for (const i of peaks) if (all.every(k => own(i, k))) all.push(i);
  const good = all.filter(i => i * S > wrist - 16 && i * S < wrist + 25 && fit(i) >= least && w[i] > 0.85 * slim && (place == null || Math.abs(lo + i * S - place) <= T.reach));
  if (!good.length) return even ? null : creaseTogether(patches, true, least, place, share);
  const edge = shadowEdge(light, on, n, nx), off = i => { const p = path(i); return p.reduce((t, v, x) => t + v / S - edge.at(x - T.half), 0) / p.length * S; };
  const clear = edge ? good.filter(i => Math.abs(off(i)) > EDGE.hides + 1.5 * edge.wide) : good;
  if (!clear.length) return {shadow: true};
  const first = Math.min(...clear.filter(i => fit(i) >= T.share * fit(clear[0])));
  if (edge && (off(first) > 0 ? w[edge.e] < EDGE.slim * slim && fit(first) < (off(first) < EDGE.past ? EDGE.sure : EDGE.dark) : w[first] > T.slim[0] * slim)) return {shadow: true};
  return {L: lo + first * S, dark: score[first]};
}
// How far the last fold at a finger's base is from the fingertip (FOLD), from the pictures of one placement together: the skin round the base (alongFinger's fold) lined up by the
// distance from the tip and averaged, as averagedCrease does for the wrist. {median, p25, p75, n, slant} or null; the range and n are the single pictures that show it at that place.
function baseFold(skins, of, f) {
  if (skins.length < Math.max(3, 0.4 * of)) return null;
  const S = 0.25, knuckle = median(skins.map(k => k.knuckle)), width = median(skins.map(k => k.width)), [lo, hi] = FOLD.before[f].map(x => knuckle - x);
  const x0 = lo - 8, n = Math.ceil((hi + 8 - x0) / S) + 1, C = FOLD.cols.length;
  const mean = v => { let t = 0, m = 0; for (const x of v) if (!isNaN(x)) { t += x; m++; } return m ? t / m : NaN; }, box = (a, r) => a.map((_, i) => mean(a.slice(Math.max(0, i - r), i + r + 1)));
  // darkness against the skin 4 mm around it, a share of the light: [column][place]
  const maps = skins.map(({rows}) => FOLD.cols.map((_, c) => {
    const v = Array.from({length: n}, (_, i) => { const L = x0 + i * S, j = rows.findIndex(r => r[0] >= L); if (j < 1) return NaN; const a = rows[j - 1], b = rows[j]; return a[c + 1] + (b[c + 1] - a[c + 1]) * (L - a[0]) / (b[0] - a[0]); });
    const around = box(v, 4 / S); return v.map((l, i) => (around[i] - l) / (around[i] + 16));
  }));
  const all = FOLD.cols.map((_, c) => box(Array.from({length: n}, (_, i) => { const v = maps.map(m => m[c][i]).filter(x => !isNaN(x)); return v.length >= 0.5 * maps.length ? mean(v) : NaN; }), 2));
  // a line at a slant through every place of the finger's middle; a slant costs a little, so that it is only taken where it shows more
  const along = (map, slant) => Array.from({length: n}, (_, i) => {
    const v = FOLD.cols.map((x, c) => { const k = i + slant * x * width / S, a = Math.floor(k); return a < 0 || a + 1 >= n ? NaN : map[c][a] + (map[c][a + 1] - map[c][a]) * (k - a); }).filter(x => !isNaN(x));
    return v.length > C / 2 ? mean(v) - 0.0015 * Math.abs(slant) : NaN;
  });
  const line = Array.from({length: n}, () => ({d: -1, slant: 0}));
  for (let k = -Math.round(FOLD.slant * 10); k <= FOLD.slant * 10; k++) along(all, k / 10).forEach((d, i) => { if (d > line[i].d) line[i] = {d, slant: k / 10}; });
  const R = 1.5 / S, dips = line.map((p, i) => ({...p, i, L: x0 + i * S})).filter(p => p.L >= lo && p.L <= hi && p.d > FOLD.dark && line.slice(p.i - R, p.i + R + 1).every(q => q.d <= p.d));
  const folds = dips.filter(p => !dips.some(q => q.d > p.d && Math.abs(q.L - p.L) <= FOLD.apart));
  if (!folds.length) return null;
  const darkest = Math.max(...folds.map(p => p.d)), last = folds.filter(p => p.d >= FOLD.share[f] * darkest).pop();
  const own = maps.map(m => { const v = along(m.map(c => box(c, 2)), last.slant).slice(last.i - R, last.i + R + 1), d = Math.max(...v.filter(x => !isNaN(x))); return d > FOLD.dark / 2 ? last.L + (v.indexOf(d) - R) * S : NaN; }).filter(x => !isNaN(x));
  return own.length < Math.max(3, 0.4 * of) ? null : {median: last.L, p25: Math.min(last.L, pct(own, 25)), p75: Math.max(last.L, pct(own, 75)), n: own.length, slant: last.slant};
}
// both (scans whose hand is not lifted between the rounds, Hand Match Dev from version 31): the line found in the strip (vote, average) is checked against the darkest line over the
// whole wrist (darkestLine), which is looked for in another way. Without a lift every round shows the hand in the same place, so a wrong line is in all of them and no other
// round can outvote it. Where the two differ by over 4 mm, the one nearer to where the rest of the hand says the crease is (creasePlace) counts; where the strip has none, the dark line
// is offered if it lies within BENT.near of that place. 260 rounds of 103 older scans, each taken by itself: 3 rounds 10-19 mm off and 3 without a line -> none of either, all others
// as before. The numbers in it come from the same scans, so that is its best case.
// guesses: the scan's own creaseGuesses, the middle of its rounds, instead of this round's (summarizeRounds).
function summarize(results, up, both, guesses) {
  const out = {};
  // Hand length and hand width, the two values that matter most, come only from frames looking nearly straight down
  // when there are 5 or more: on the owner's scans, frames tilted over 20° gave a crease length about 2.6 mm shorter
  // and frames tilted 10° or more a hand width about 1.2 mm wider than the straight frames of the same scan.
  const straight = results.filter(r => r.tilt < 10), lwFrames = straight.length >= 5 ? straight : results;
  for (const [k] of METRICS) {
    if (/^(index|middle|ring|little|thumb)_(thickness2?|circ)$/.test(k)) continue;
    const v = (k === 'hand_length' || k === 'hand_width' ? lwFrames : results).map(r => r.m[k]).filter(x => x != null && isFinite(x));
    if (!v.length) { out[k] = null; continue; }
    const md = median(v), mad = median(v.map(x => Math.abs(x - md))) + 1e-6;
    const kept = v.filter(x => Math.abs(x - md) <= 3 * 1.4826 * mad + 0.5);
    out[k] = {median: median(kept), p25: pct(kept, 25), p75: pct(kept, 75), n: kept.length};
  }
  // seen in too few frames to be sure of, by the crease's own rule: a fuller round counts instead (combineRounds), else it is said (warnings)
  if (out.hand_width && out.hand_width.n < Math.max(3, 0.4 * lwFrames.length)) out.hand_width.few = lwFrames.length;
  for (const f of ['index', 'middle', 'ring', 'little']) out[f + '_fold'] = up ? baseFold(results.map(r => r.m._along && r.m._along[f] && r.m._along[f].fold).filter(Boolean), results.length, f) : null;
  let crease = votedCrease(lwFrames.map(r => r.m)), averaged = null;
  const hc = lwFrames.map(r => r.m._hl_crease).filter(x => x != null && isFinite(x));
  out._crease = {found: hc.length, of: lwFrames.length};
  const covers = lwFrames.map(r => r.m._cover).filter(x => x != null);
  out._cover = covers.length >= Math.max(2, 0.4 * lwFrames.length) ? median(covers) : null;      // a sleeve or strap begins so many mm up the arm
  const sheet = lwFrames.some(r => r.m._wrist !== undefined);  // on a sheet of paper: one picture of the wrist from all frames
  if (sheet) {
    const wrists = lwFrames.map(r => r.m._wrist), same = a => a && !a.shadow ? alone.filter(x => Math.abs(x - a.L) <= 3) : [];
    const size = creaseGuesses([], out.middle_fold && out.middle_fold.median, out.hand_width && out.hand_width.median).size;
    let alone = hc, all = creaseTogether(wrists);
    if (all && !all.shadow && size != null && Math.abs(all.L - size) > TOGETHER.reach) {
      all = creaseTogether(wrists, false, TOGETHER.dark, size); alone = wrists.map(w => creaseTogether([w], false, TOGETHER.dark, size)).filter(a => a && !a.shadow).map(a => a.L);
    }
    let own = same(all);
    // photos are taken one by one, the hand lies a little differently in each and the joined line gets fainter: a fainter one counts when most of the photos show a clear one there by themselves
    if (!all) { all = creaseTogether(wrists, true, TOGETHER.faint, size); own = same(all); if (own.length < Math.max(3, 0.6 * lwFrames.length)) own = []; }
    out._crease.found = own.length;
    out._crease.together = true;
    if (own.length && own.length >= 0.4 * lwFrames.length) {
      out.hand_length = {median: all.L, p25: Math.min(all.L, pct(own, 25)), p75: Math.max(all.L, pct(own, 75)), n: own.length};
      out._crease.used = true;
    } else { out._hl_vision = out.hand_length; out.hand_length = null; }
  } else if (hc.length >= Math.max(3, 0.4 * lwFrames.length) && crease) {
    const v = crease.map(c => c.L);
    out.hand_length = {median: median(v), p25: pct(v, 25), p75: pct(v, 75), n: v.length};
    out._crease.used = true;
  } else if ((averaged = averagedCrease(lwFrames.map(r => r.m._crease_profile).filter(Boolean))) != null) {
    out.hand_length = {median: averaged, p25: averaged, p75: averaged, n: lwFrames.length};
    out._crease.used = out._crease.averaged = true;
  } else {
    // No crease: the tracker's wrist point is no place to measure from. Palm up it can sit 2-3 cm up in the palm; with
    // the back of the hand up (no crease to see) it gave 4.4 mm too long on the owner's hand (2026-12-19). Keep the
    // length only for checking and show none.
    out._hl_vision = out.hand_length;
    out.hand_length = null;
  }
  let bent = null;
  if (both && up && !sheet) {
    const ms = lwFrames.map(r => r.m), line = darkestLine(ms), strip = out.hand_length && out.hand_length.median;
    const own = creaseGuesses(ms, out.middle_fold && out.middle_fold.median, out.hand_width && out.hand_width.median), g = guesses || own, place = line && middleGuess(g);
    out._guesses = own;
    if (line && place != null) {
      if (strip == null) bent = Math.abs(line.L - place) <= BENT.near ? line.L : null;
      else if (Math.abs(line.L - strip) > 4) {
        const better = Math.abs(line.L - place) < Math.abs(strip - place);
        out._crease.other = better ? strip : line.L;                // the line not taken
        if (better) { out.hand_length = {median: line.L, p25: line.L, p75: line.L, n: lwFrames.length}; out._crease.averaged = true; }
      }
    }
    const now = out.hand_length ? out.hand_length.median : bent, first = firstCrease(line, g, now);
    if (first != null && !out.hand_length) bent = first;
    else if (first != null) { out._crease.other = now; out.hand_length = {median: first, p25: first, p75: first, n: lwFrames.length}; out._crease.averaged = true; }
    const spot = DEV ? middleGuess(g) : null;
    let last = out.hand_length ? out.hand_length.median : bent;
    if (last != null && spot != null) {
      const near = line && Math.abs(last - spot) > SPOT.sure ? line.lines.filter(p => p.d >= SPOT.share * line.d && Math.abs(p.L - spot) <= SPOT.reach).sort((a, b) => b.d - a.d)[0] : null;
      if (near) { out._crease.other = last; last = near.L; bent = null; out.hand_length = {median: last, p25: last, p75: last, n: lwFrames.length}; out._crease.used = out._crease.averaged = true; }
      out._crease.off = last - spot;
      if (Math.abs(last - spot) > SPOT.none) { out._hl_vision = out.hand_length || out._hl_vision; out.hand_length = bent = null; out._crease.used = out._crease.averaged = false; out._crease.astray = true; }
    }
  } else if (!out.hand_length && !sheet) bent = bentCrease(lwFrames.map(r => r.m));
  const tape = L => {                                          // the frames were compared along the table; the result is the tape's
    const extra = lwFrames.map(r => r.m._skin_extra && r.m._skin_extra(L.median)).filter(x => x > 0), e = (extra.length >= 3 ? median(extra) : SKIN_EXTRA) + TAPE_EXTRA;
    return {median: L.median + e, p25: L.p25 + e, p75: L.p75 + e, n: L.n};
  };
  if (out.hand_length) {
    out._hl_flat = out.hand_length.median;
    out.hand_length = tape(out.hand_length);
  } else if (bent != null) out._bent = {flat: bent, length: tape({median: bent, p25: bent, p75: bent, n: lwFrames.length})};      // no more than an offer: combineRounds takes it when another round says the same
  const thumbs = results.map(r => r.m._thumb_base).filter(x => x > 0);
  out._thumb_base = thumbs.length >= Math.max(3, 0.4 * results.length) ? median(thumbs) : null;
  out._down = !up;
  out._short = 0;
  out._mv = {};
  // Thickness and circumference: on a real hand the multi-angle fit came out 7-10 mm too thick, so it is kept only for
  // checking (window.__result.summary._mv). The values shown come from the width: the base of a finger is close to round.
  // CIRC_K = measured circumference / (pi x width), from tape measurements of one hand (index 0.99, middle 1.05,
  // ring 0.97, little 0.96). It needs more hands before it can be trusted.
  for (const f of ['index', 'middle', 'ring', 'little', 'thumb']) {
    out[f + '_thickness'] = out[f + '_circ'] = null;
    if (f === 'thumb') continue;                       // the thumb lies on its side; its width in view is not its width
    const w = out[f + '_width'];
    const fit = fitFinger(results, f);
    if (fit && fit.short) out._short = Math.max(out._short, fit.spread);
    else if (fit) out._mv[f] = +fit.thick.toFixed(1);
    if (!w) continue;
    const th = x => 2 * (CIRC_K * x - x / 2), ci = x => CIRC_K * Math.PI * x;
    out[f + '_thickness'] = {median: th(w.median), p25: th(w.p25), p75: th(w.p75), n: w.n};
    out[f + '_circ'] = {median: ci(w.median), p25: ci(w.p25), p75: ci(w.p75), n: w.n};
  }
  return out;
}
// The rounds of a scan, each on its own. Without a lift (both) the hand lies the same in all of them, so where the crease should be is the middle of what the rounds say: one round of
// three can have its outline wrong (44 mm in one of 2027-01-01).
function summarizeRounds(rounds, up, both) {
  const sums = rounds.map(r => summarize(r, up, both));
  if (!both || sums.length < 2 || !sums.some(s => s._guesses)) return sums;
  const mid = k => { const v = sums.map(s => s._guesses && s._guesses[k]).filter(x => x != null); return v.length ? median(v) : null; }, g = {outline: mid('outline'), size: mid('size'), wrist: mid('wrist')};
  return rounds.map(r => summarize(r, up, both, g));
}
// A scan made of several placements (the app's rounds: the hand lifted and put down again in between): each round is
// summarized on its own, and every value is the mean of the rounds, leaving out a round more than 2 mm (or 2%) off the
// median of three or more. Frames of one placement agree within about 0.5 mm, but placing the hand again changed
// hand length by up to about 2 mm (2026-12-17), so averaging placements is what brings the result closer.
// The range shown (p25-p75) becomes the lowest and highest round.
function combineRounds(sums) {
  const out = {};
  // A bent crease (bentCrease) counts when another placement of the hand puts it at the same place.
  const at = s => s.hand_length ? s._hl_flat : s._bent ? s._bent.flat : NaN;
  for (const s of sums.filter(s => !s.hand_length && s._bent && sums.some(o => o !== s && Math.abs(at(o) - s._bent.flat) <= 2))) {
    s.hand_length = s._bent.length;
    s._hl_flat = s._bent.flat;
    s._crease.used = s._crease.averaged = s._crease.bent = true;
  }
  for (const [k] of METRICS) {
    const every = sums.map((s, i) => s[k] && {x: s[k], i}).filter(Boolean), sure = every.filter(o => !o.x.few), v = sure.length ? sure : every;
    // on a sheet of paper a crease that most placements do not show counts for nothing
    if (!v.length || k === 'hand_length' && sums[0]._crease.together && v.length < sums.length / 2) { out[k] = null; continue; }
    const vals = v.map(o => o.x.median), md = median(vals);
    const ok = x => vals.length < 3 || Math.abs(x - md) <= Math.max(2, 0.02 * md);
    const keep = vals.filter(ok);
    // used: how many rounds went into the mean; dropped: the indexes (into sums) of rounds left out as too far off
    out[k] = {median: keep.reduce((a, b) => a + b, 0) / keep.length, p25: Math.min(...vals), p75: Math.max(...vals),
      n: v.reduce((a, o) => a + o.x.n, 0), rounds: vals, used: keep.length, dropped: v.filter(o => !ok(o.x.median)).map(o => o.i)};
    if (k.endsWith('_fold')) out[k].slant = median(v.filter(o => ok(o.x.median)).map(o => o.x.slant));       // for its line in the picture
  }
  // worked out from the width, so from the same rounds: 2 mm off is much for a width and little for a circumference
  for (const f of ['index', 'middle', 'ring', 'little']) for (const [k, by] of [['_thickness', 2 * CIRC_K - 1], ['_circ', CIRC_K * Math.PI]]) {
    const w = out[f + '_width']; if (w && out[f + k]) out[f + k] = {...w, median: w.median * by, p25: w.p25 * by, p75: w.p75 * by, rounds: w.rounds.map(x => x * by)};
  }
  const used = sums.filter(s => s._crease.used);
  out._crease = {found: sums.reduce((a, s) => a + s._crease.found, 0), of: sums.reduce((a, s) => a + s._crease.of, 0)};
  // one good round is enough for the value, but when the width was missing in most frames of the scan it is said all the same
  if (out.hand_width && sums.reduce((a, s) => a + (s.hand_width ? s.hand_width.n : 0), 0) < Math.max(3, 0.4 * out._crease.of)) out.hand_width.few = out._crease.of;
  if (used.length && out.hand_length) { out._crease.used = true; out._crease.averaged = used.some(s => s._crease.averaged); out._crease.bent = used.some(s => s._crease.bent); out._crease.other = used.some(s => s._crease.other != null);
    const off = used.map(s => s._crease.off).filter(x => x != null); if (off.length) out._crease.off = median(off); }
  out._crease.astray = !out.hand_length && sums.some(s => s._crease.astray);
  const flats = sums.map(s => s._hl_flat).filter((x, i) => x != null && out.hand_length && !out.hand_length.dropped.includes(i));
  if (flats.length) out._hl_flat = flats.reduce((a, b) => a + b, 0) / flats.length;
  if (!out.hand_length) out._hl_vision = (sums.find(s => s._hl_vision) || {})._hl_vision || null;
  out._short = Math.max(...sums.map(s => s._short || 0));
  out._mv = sums[0]._mv;
  out._down = sums[0]._down;
  const covers = sums.map(s => s._cover).filter(x => x != null), thumbs = sums.map(s => s._thumb_base).filter(x => x > 0);
  out._cover = covers.length > sums.length / 2 ? median(covers) : null;
  out._thumb_base = thumbs.length ? median(thumbs) : null;
  return out;
}
// The table LiDAR sees against the phone's own sense of up, degrees, the middle of a scan's pictures. On 132 scans half under 1.3 (most of it LiDAR's own, the same every day) and 90% under 3.2. Over
// this the plane is wrong or the ground is no table: black glass (a tablet: 7.8, 6.9), a laptop's deck taken for a part of the table (5.6, hand 5.7 mm short), a leather seat (7.4).
// From `some` on it counts only together with ground that LiDAR reads far too deep (`deep`, a share): a tablet on a desk (3.2 and 0.08, hand 10 mm too long). Every limit from those scans, this one from a single one.
const SLOPE = {much: 5, some: 2.8, deep: 0.07};
// What the owner of the scan should know before trusting it, the most important first: [text]. frames: the measured frames used; rounds: the
// summaries of the rounds (or null). Everything comes from the scan itself, nothing from the person's other scans (the owner, 2027-01-01; versions 21 to 29.2
// compared length, width and palm thickness with them).
// The limits come from the 93 real scans of two hands (2026-12-27): a base width over the median of the four fingers lay in ODD_SHARE on all
// but three scans, whose widths were wrong by 5 mm and more, and the rounds of a lifted scan differed by 1.9 mm at most.
const ODD_SHARE = {index: [0.88, 1.18], middle: [0.88, 1.18], ring: [0.88, 1.18], little: [0.7, 1.05]}, ROUNDS_APART = 3;
function warnings(sum, frames, rounds, both) {
  const out = [], up = !sum._down, mm = x => x.toFixed(1);
  if (up && !sum.hand_length) out.push(sum._cover != null && sum._cover < 25
    ? sum._crease && sum._crease.together ? 'ไม่ได้ความยาวมือ เพราะมีแขนเสื้อ นาฬิกา สายรัด หรือขอบเงาอยู่ใกล้รอยพับข้อมือ · ถอดหรือถลกขึ้นไปอย่างน้อย 5 ซม. และให้แสงส่องทั่วข้อมือ แล้ววัดใหม่'
    : 'ไม่ได้ความยาวมือ เพราะแขนเสื้อ นาฬิกา หรือสายรัดอยู่ชิดหรือบังรอยพับข้อมือ · ถอดหรือถลกขึ้นไปอย่างน้อย 5 ซม. จากรอยพับ แล้วสแกนใหม่'
    : frames.filter(r => r.m._glare).length > frames.length / 2 ? 'ไม่ได้ความยาวมือ เพราะแสงจ้าจนมองไม่เห็นรอยพับข้อมือ · หลบแดดหรือไฟที่ส่องตรง ปิดไฟฉาย แล้วสแกนใหม่'
    : frames.filter(r => r.m._shadow).length > frames.length / 2 ? 'ไม่ได้ความยาวมือ เพราะขอบเงาพาดตรงรอยพับข้อมือ · ขยับมือหรือโคมให้แสงส่องถึงข้อมือเท่ากันทั้งหมด แล้ววัดใหม่'
    : sum._crease && sum._crease.astray ? `ไม่ได้ความยาวมือ เพราะเส้นที่เห็นอยู่ไกลจากรอยพับข้อมือเกินไป น่าจะเป็นขอบแขนเสื้อหรือรอยอื่น · ถลกแขนเสื้อขึ้นอย่างน้อย 5 ซม. ${PEN_TIP} แล้วสแกนใหม่`
    : `ไม่ได้ความยาวมือ เพราะเห็นรอยพับข้อมือไม่ชัด · ให้ข้อมือตรงและอยู่ในภาพ เพิ่มแสงหรือเปิดไฟฉาย ${DEV && both ? PEN_TIP + ' ' : ''}แล้วสแกนใหม่`);
  if (sum.hand_length && sum._crease && Math.abs(sum._crease.off) > SPOT.sure) out.push(`เส้นข้อมือที่แอปใช้อยู่${sum._crease.off > 0 ? 'ไปทางแขน' : 'เข้ามาในฝ่ามือ'}กว่าที่ควรจะเป็น ความยาวมือครั้งนี้อาจผิดหลายมิลลิเมตร · ดูในภาพว่าเส้นสีเหลืองทับรอยพับแรกของข้อมือ ถ้าไม่ใช่ให้สแกนใหม่ ${PEN_TIP}ก่อนก็ได้`);
  if (sum.hand_length && sum._crease && sum._crease.other) out.push('เห็นเส้นที่ข้อมือ 2 เส้น แอปใช้เส้นที่เข้ากับรูปมือมากกว่า · ดูในภาพว่าเส้นสีเหลืองทับรอยพับแรกของข้อมือ ถ้าไม่ใช่ให้สแกนใหม่');
  if (sum.hand_length && sum._crease && sum._crease.bent) out.push('รอยพับข้อมือจาง ความยาวมือครั้งนี้ใช้รอยที่เห็นแค่ลาง ๆ อาจคลาดได้ 2–3 มม. · สแกนใหม่อีกครั้งจะแน่ใจกว่า');
  if (both && sum.hand_length && (rounds || []).length > 1 && rounds.filter(r => r.hand_length).length === 1) out.push(`เห็นรอยพับข้อมือแค่รอบเดียวจาก ${rounds.length} รอบ ความยาวมือครั้งนี้จึงไม่มีรอบอื่นยืนยัน · เพิ่มแสง แล้วสแกนใหม่จะแน่ใจกว่า`);
  const seenBy = k => { const v = frames.map(r => r.m[k]).filter(x => x != null); return v.length ? median(v) : 0; }, slope = seenBy('_slope');
  if (both && (slope >= SLOPE.much || slope >= SLOPE.some && seenBy('_deep') >= SLOPE.deep)) out.push('แอปเห็นพื้นใต้มือเอียงหรือลึกผิดปกติ ค่าที่ได้อาจคลาดหลายมิลลิเมตร · วางมือบนโต๊ะเรียบโดยตรง ไม่ใช่บนแท็บเล็ต กระจก หรือเบาะ และให้ห่างจากโน้ตบุ๊กหรือของอื่น แล้วสแกนใหม่');
  if (!sum.hand_width) out.push('ไม่ได้ความกว้างมือ · กางนิ้วออกเล็กน้อย ให้นิ้วโป้งห่างจากฝ่ามือ แล้วสแกนใหม่');
  else if (sum.hand_width.few) out.push(`ความกว้างมือมาจากแค่ ${sum.hand_width.n} จาก ${sum.hand_width.few} เฟรม · กางนิ้วออกเล็กน้อย แล้วสแกนใหม่จะแน่ใจกว่า`);
  const gaps = frames.map(r => r.gap).filter(x => x != null);
  if (gaps.length && median(gaps) < NEAR_SKIN) out.push(`พื้นสีใกล้สีมือ ความกว้างมืออาจเกินจริง 1–2 มม. และจะวัดความอ้วนนิ้วบนพื้นนี้ไม่ได้ · ${NEAR_SKIN_TIP}`);
  for (const [k, what] of [['hand_length', 'ความยาวมือ'], ['hand_width', 'ความกว้างมือ']]) {
    if (!sum[k]) continue;
    const v = (rounds || []).map(r => r[k] && r[k].median).filter(x => x > 0), apart = v.length > 1 ? Math.max(...v) - Math.min(...v) : 0;
    if (apart > ROUNDS_APART) out.push(`${what}แต่ละรอบต่างกันถึง ${mm(apart)} มม. (ปกติไม่เกิน 2) · สแกนใหม่อีกครั้งจะแน่ใจกว่า`);
  }
  const four = Object.keys(ODD_SHARE), w = four.map(f => sum[f + '_width'] && sum[f + '_width'].median), seen = w.filter(x => x > 0);
  if (seen.length < 4) out.push(`ไม่ได้ความกว้างของนิ้ว${four.filter((f, i) => !w[i]).map(f => TH[f].replace(/^นิ้ว/, '')).join(' ')} · กางนิ้วออกเล็กน้อยให้เห็นพื้นระหว่างนิ้ว`);
  const ringed = four.filter(f => frames.filter(r => r.m._ring && r.m._ring[f]).length >= Math.max(2, 0.4 * frames.length));
  if (ringed.length) out.push(`เห็นแหวนที่นิ้ว${ringed.map(f => TH[f].replace(/^นิ้ว/, '')).join(' ')} จึงวัดความกว้างนิ้วจากข้าง ๆ แหวนแทน · ถอดแหวนก่อนวัดความอ้วนนิ้ว`);
  if (seen.length >= 3) {
    const md = median(seen), odd = four.filter((f, i) => w[i] && !ringed.includes(f) && (w[i] / md < ODD_SHARE[f][0] || w[i] / md > ODD_SHARE[f][1]));
    if (odd.length) out.push(`ความกว้างของนิ้ว${odd.map(f => TH[f].replace(/^นิ้ว/, '')).join(' ')}ดูผิดปกติเมื่อเทียบกับนิ้วอื่น มักเพราะเงาหรือลายของพื้น · เปลี่ยนเป็นพื้นสีเดียวที่ต่างจากสีมือ แล้วสแกนใหม่`);
  }
  return out;
}
// The same for the lengths to the folds (baseFold): rounds that took different folds, with no majority to go by. Apart from warnings, because only the test app
// (Hand Match Dev) shows these lengths: the app for everyone passes the warnings on to its user.
function foldWarnings(sum) {
  const unsure = Object.keys(ODD_SHARE).filter(f => {
    const q = sum[f + '_fold'], all = q && q.rounds; if (!all || all.length < 2) return false;
    const v = all.length < 3 ? all : all.filter(x => Math.abs(x - median(all)) <= 2); return v.length < 2 || Math.max(...v) - Math.min(...v) > ROUNDS_APART;
  });
  return unsure.length ? [`ความยาวถึงเส้นพับของนิ้ว${unsure.map(f => TH[f].replace(/^นิ้ว/, '')).join(' ')} แต่ละรอบได้คนละเส้น ค่านี้ยังเชื่อไม่ได้ · กางนิ้วเล็กน้อย เพิ่มแสง แล้วสแกนใหม่`] : [];
}
// The shape of the four fingers for the 3D hand (backlog E4-05), next to the summary as window.__result.shape: per
// finger its length (knuckle to tip), its three segments [proximal, middle, distal] adding up to that length, and the
// width every SHAPE_STEP mm from the tip ([[mm from the tip, width], ...]). `from` says where the length and the
// segments come from: 'scan' (measured) or 'estimate' (usual proportions), so nothing estimated passes for measured.
// The joints come from the creases on the palm side, not from the tracked points (see alongFinger). A crease lies a
// little nearer the palm than the joint under it. X-rays of 53 hands (Bugbee & Botte 1993, abstract): 2-3 mm at the
// middle joint, 7-8 mm at the end joint. The first is used as it is. With the second, end segments come out shorter
// than the bones in them, and usual bone lengths point to about 3 mm on three of the hands scanned so far, so 5 mm is a
// compromise: the end joint may be off by about 3 mm until it is checked on a bent finger.
const JOINT_PAST_CREASE = [5, 2.5];                            // [end joint, middle joint], mm towards the tip
// Usual proportions for what was not measured: finger length / hand length along the table (set to fit the four hands
// scanned so far, within about 5 mm; not the tape's length, which made these fingers 2.5-3.5 mm too long), then the segments' shares of the finger, from mean bone lengths plus the soft tip (Buryanov &
// Kotiuk 2010, 66 adults, X-ray). That paper could not be opened on 2026-12-23: check the shares against it before
// quoting them. An open X-ray study of 353 adult hands gives index and middle proportions within about 6% of these.
const USUAL = {index: [0.45, 0.486, 0.274, 0.240], middle: [0.51, 0.483, 0.285, 0.232], ring: [0.46, 0.469, 0.291, 0.240], little: [0.36, 0.464, 0.257, 0.279]};
function fingerShape(results, sum) {
  const out = {}, need = Math.max(3, 0.4 * results.length);
  // a scan knows the hand's length along the table; one typed in is a tape's
  const table = !sum.hand_length ? null : sum._hl_flat != null ? sum._hl_flat : sum.hand_length.median - SKIN_EXTRA - TAPE_EXTRA;
  for (const [f, [share, ...segs]] of Object.entries(USUAL)) {
    const L = sum[f + '_length'], length = L ? L.median : table != null ? share * table : null;
    if (length == null) { out[f] = null; continue; }
    const along = results.map(r => r.m._along && r.m._along[f]).filter(Boolean);
    const [end, mid] = [0, 1].map(i => {                       // crease to tip: the median frame, if enough frames see it
      const v = along.map(a => a.creases && a.creases[i]).filter(Boolean).map(c => c.d);
      return v.length >= need ? median(v) - JOINT_PAST_CREASE[i] : null;
    });
    // Fingers held together can hide a crease, and the dark gap beside them is then taken for one: a middle segment more
    // than a third off its usual share of the finger is not believed (0.87-1.28 of it on 240 fingers of real scans).
    const odd = (mid - end) / length / segs[1], seen = L && end != null && mid != null && odd > 0.65 && odd < 1.35;
    const at = {};
    for (const a of along) for (const [d, w] of a.widths) (at[d] = at[d] || []).push(w);
    out[f] = {length, seg: seen ? [length - mid, mid - end, end] : segs.map(x => x * length),
      widths: Object.keys(at).map(Number).sort((a, b) => a - b).filter(d => at[d].length >= need).map(d => [d, median(at[d])]),
      from: {length: L ? 'scan' : 'estimate', seg: seen ? 'scan' : 'estimate'}};
    const middle = along.map(a => a.middle).filter(x => x != null);
    if (seen && middle.length >= need) out[f].middle = median(middle);
    const base = along.map(a => a.base).filter(x => x > 0);
    if (base.length >= need) out[f].base = median(base);        // mm from the tip to where <finger>_width was taken
    const nail = median(results.map(r => r.m._nail && r.m._nail[f]).filter(x => x != null));
    if (nail >= NAIL_MIN) out[f].nail = nail;                  // mm of nail past the flesh, left out of the length
  }
  return out;
}
// The width of the middle segment is taken half way between the finger's creases (shape[f].middle), not between the tracked joints as in
// measureFrame: those lie 4-5 mm too near the palm, and there a finger's circumference grows by 5-6 mm per cm (2026-12-26, two hands).
function middleSpots(sum, shape) {
  for (const f of ['index', 'middle', 'ring', 'little']) {
    const s = shape && shape[f], old = sum[f + '_width2'], d = s && s.middle, i = d ? s.widths.findIndex(p => p[0] >= d) : -1;
    if (i < 1 || s.widths[i][0] - s.widths[i - 1][0] > 2 * SHAPE_STEP) continue;
    const [a, b] = [s.widths[i - 1], s.widths[i]], w = a[1] + (b[1] - a[1]) * (d - a[0]) / (b[0] - a[0]), by = old ? w - old.median : 0;
    sum[f + '_width2'] = {median: w, p25: old ? old.p25 + by : w, p75: old ? old.p75 + by : w, n: old ? old.n : 1};
  }
}
// Hand values typed in by the user, for anyone without LiDAR or the printed mat (backlog E1-04): hand length and hand
// width only, the two values that matter most. The summary has the same shape as summarize's, so whatever reads a scan
// result (the 3D hand, the fit score) reads this one too; every other value is null, as on a scan that could not
// measure it, and the fingers' shape is estimated from the hand length (fingerShape). The limits are wide on purpose:
// they catch typing errors (centimetres for millimetres, swapped boxes), not unusual hands; adult hands are
// roughly 160-210 mm long and 70-100 mm wide at the knuckles.
const MANUAL_LIMITS = {hand_length: [120, 250], hand_width: [50, 130]};
function manualHand(input) {
  const errors = {}, vals = {};
  for (const [k, [lo, hi]] of Object.entries(MANUAL_LIMITS)) {
    const label = METRICS.find(m => m[0] === k)[1], raw = input[k] == null ? '' : String(input[k]).trim().replace(',', '.');
    const x = raw === '' ? NaN : Number(raw);
    if (raw === '') errors[k] = `ใส่${label}`;
    else if (!isFinite(x)) errors[k] = 'ใส่เป็นตัวเลข';
    else if (x <= 0) errors[k] = 'ต้องมากกว่า 0';
    else if (x < lo || x > hi) errors[k] = `${label}ต้องอยู่ระหว่าง ${lo}–${hi} มม.` +
      (x * 10 >= lo && x * 10 <= hi ? ` ถ้าวัดเป็นเซนติเมตร ให้คูณ 10 (${x} ซม. = ${+(x * 10).toFixed(1)} มม.)` : '');
    else vals[k] = Math.round(x * 10) / 10;
  }
  if (!Object.keys(errors).length && !(vals.hand_width / vals.hand_length >= 0.3 && vals.hand_width / vals.hand_length <= 0.65))
    errors.hand_width = 'ความกว้างมือไม่เข้ากับความยาวมือ (ปกติราวครึ่งหนึ่งของความยาว) ใส่สลับช่องหรือเปล่า';
  if (Object.keys(errors).length) return {errors};
  const summary = {};
  for (const [k] of METRICS) summary[k] = k in vals ? {median: vals[k], p25: vals[k], p75: vals[k], n: 1, manual: true} : null;
  return {summary, shape: fingerShape([], summary)};
}
function renderTable(sum) {
  let html = '', g = 0;
  METRICS.forEach(([k, label, how], i) => {
    while (g < GROUPS.length && GROUPS[g][1] === i) { html += `<tr class="grp"><td colspan="6">${esc(GROUPS[g][0])}</td></tr>`; g++; }
    const s = sum[k];
    if (!s && k === 'hand_length' && sum._hl_vision) how = sum._down ? 'คว่ำมือแล้วไม่เห็นรอยพับข้อมือ จึงไม่แสดงค่า: สแกนแบบหงายมือ' : 'หารอยพับข้อมือไม่เจอ จึงยังไม่แสดงค่า: สแกนใหม่ในที่สว่าง ให้เห็นข้อมือชัด';
    if (s && s.how) how = s.how;
    if (!s && k.endsWith('_fold')) how += k === 'thumb_fold' ? ' · แอปยังไม่วัดนิ้วโป้ง กรอกค่าที่วัดจริงเก็บไว้ก่อนได้' : sum._down ? ' · คว่ำมือแล้วไม่เห็นเส้นพับ' : ' · สแกนนี้เห็นเส้นพับไม่ชัด แอปจึงไม่ให้ค่า';
    if (!s && /_(thickness|circ)$/.test(k) && k !== 'palm_thickness') how =k.startsWith('thumb') ? 'ยังวัดนิ้วโป้งไม่ได้ เพราะนิ้วโป้งวางตะแคง' : 'วัดความกว้างนิ้วนี้ไม่ได้ เลยประมาณไม่ได้';
    // the row stays in the table when hidden: whoever fills the boxes counts the rows
    html += `<tr data-v="${s ? s.median.toFixed(2) : ''}"${!s && k.endsWith('_thickness2') ? ' hidden' : ''}><td class="lab"><b>${esc(label)}</b><div class="how">${esc(how)}</div></td>` +
      `<td class="v">${s ? s.median.toFixed(1) : '—'}</td><td class="v rng">${s ? s.p25.toFixed(1) + '–' + s.p75.toFixed(1) : ''}</td><td class="v n">${s ? s.n : 0}</td>` +
      `<td><input type="number" inputmode="decimal" step="0.1" placeholder="มม." aria-label="${esc(label)} ที่วัดเอง"></td><td class="v diff"></td></tr>`;
  });
  $('tb').innerHTML = html;
  for (const tr of $('tb').querySelectorAll('tr[data-v]')) {
    const inp = tr.querySelector('input'), cell = tr.querySelector('.diff'), v = parseFloat(tr.dataset.v);
    inp.addEventListener('input', () => {
      const x = parseFloat(inp.value);
      if (isNaN(x) || isNaN(v)) { cell.textContent = ''; return; }
      const d = v - x, cls = Math.abs(d) <= 2 ? 'good' : Math.abs(d) <= 5 ? 'mid' : 'bad';
      cell.innerHTML = `<span class="${cls}">${d > 0 ? '+' : ''}${d.toFixed(1)}<br><small>${(d / x * 100).toFixed(1)}%</small></span>`;
    });
  }
}
function renderShape(shape) {
  const mark = (x, from) => from === 'scan' ? x.toFixed(1) : `<span class="est">~${x.toFixed(1)}</span>`;
  const rows = Object.entries(shape).filter(([, s]) => s);
  $('segTb').innerHTML = rows.map(([f, s]) => `<tr><td>${esc(TH[f])}</td>${s.seg.map(x => `<td class="v">${mark(x, s.from.seg)}</td>`).join('')}<td class="v">${mark(s.length, s.from.length)}</td></tr>`).join('');
  const guessed = rows.filter(([, s]) => s.from.seg !== 'scan').map(([f]) => TH[f]);
  $('segNote').textContent = guessed.length ? `~ = ค่าประมาณจากสัดส่วนมือทั่วไป ไม่ได้วัดจากมือนี้ (${guessed.join(', ')}: มองไม่เห็นรอยพับข้อนิ้วพอ)` : 'วัดจากรอยพับข้อนิ้วด้านฝ่ามือ (เส้นฟ้าในภาพ) แล้วเลื่อนไปที่ข้อกระดูกด้วยระยะเฉลี่ยของคนทั่วไป';
}
// The lines of one frame's picture. The crease is this frame's own, unless the frames together chose another (over 3 mm away) or this one saw none: then theirs
function creaseLines(best, sum) {
  const L = sum && sum._hl_flat, own = best.m._hl_crease;
  return !L || !best.m._drawn || own != null && Math.abs(own - L) <= 3 ? best.lines : [...best.lines.filter(l => !/^(Len|รอยพับ)/.test(l[2])), ...best.m._drawn(L)];
}
function drawBest(best, W, H, sum) {
  const lm = best.lm;
  let x0 = Math.min(...lm.map(p => p[0])), x1 = Math.max(...lm.map(p => p[0])), y0 = Math.min(...lm.map(p => p[1])), y1 = Math.max(...lm.map(p => p[1]));
  const pad = 0.32 * Math.max(x1 - x0, y1 - y0);
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W, x1 + pad); y1 = Math.min(H, y1 + pad);
  const sc = Math.min(1, 1100 / Math.max(x1 - x0, y1 - y0));
  const cv = $('cv'); cv.width = Math.round((x1 - x0) * sc); cv.height = Math.round((y1 - y0) * sc);
  const g = cv.getContext('2d');
  g.drawImage(best.canvas, x0, y0, x1 - x0, y1 - y0, 0, 0, cv.width, cv.height);
  const T = p => [(p[0] - x0) * sc, (p[1] - y0) * sc];
  const r = best.roi, tint = g.getImageData(0, 0, cv.width, cv.height);
  for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) {
    const X = x / sc + x0, Y = y / sc + y0, mx = Math.floor((X - r.X0) * r.s), my = Math.floor((Y - r.Y0) * r.s);
    if (mx >= 0 && my >= 0 && mx < r.mw && my < r.mh && best.mask[my * r.mw + mx]) { const o = (y * cv.width + x) * 4; tint.data[o] = tint.data[o] * 0.6 + 24; tint.data[o + 1] = tint.data[o + 1] * 0.6 + 90; tint.data[o + 2] = tint.data[o + 2] * 0.6 + 40; }
  }
  g.putImageData(tint, 0, 0);
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2;
  for (const id of Object.values(FINGERS)) { g.beginPath(); [0, ...id].forEach((i, k) => { const p = T(lm[i]); k ? g.lineTo(...p) : g.moveTo(...p); }); g.stroke(); }
  g.fillStyle = '#ff4136'; for (const p of lm) { const q = T(p); g.beginPath(); g.arc(q[0], q[1], 4, 0, 7); g.fill(); }
  g.strokeStyle = '#00d5ff'; g.lineWidth = 3;                  // the finger creases the segments are measured from
  for (const a of Object.values(best.m._along || {})) for (const c of (a && a.creases) || []) if (c) { g.beginPath(); g.moveTo(...T(c.e1)); g.lineTo(...T(c.e2)); g.stroke(); }
  g.strokeStyle = '#ff4fd8'; g.lineWidth = 4;                  // the fold at the base that <finger>_fold is measured to
  for (const [f, a] of Object.entries(best.m._along || {})) { const q = sum && sum[f + '_fold']; if (!q || !a || !a.fold) continue; const [p1, p2] = a.fold.line(q.median, q.slant); g.beginPath(); g.moveTo(...T(p1)); g.lineTo(...T(p2)); g.stroke(); }
  const fs = Math.max(14, cv.width / 42), cen = T([0, 5, 9, 13, 17].reduce((s, i) => [s[0] + lm[i][0] / 5, s[1] + lm[i][1] / 5], [0, 0]));
  g.font = `600 ${fs}px "IBM Plex Mono", monospace`;
  for (const [a, b, label] of creaseLines(best, sum)) {
    const A = T(a), B = T(b);
    g.strokeStyle = '#f5c400'; g.lineWidth = 3; g.beginPath(); g.moveTo(...A); g.lineTo(...B); g.stroke();
    const far = len2(v2(A, cen)) >= len2(v2(B, cen)) ? [A, B] : [B, A], u = unit2(v2(far[1], far[0]));
    const tw = g.measureText(label).width, ax = far[0][0] + u[0] * 12, ay = far[0][1] + u[1] * 12;
    const ox = u[0] < -0.3 ? ax - tw : u[0] > 0.3 ? ax : ax - tw / 2, oy = u[1] > 0.3 ? ay + fs : u[1] < -0.3 ? ay : ay + fs / 2;
    g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(label, ox, oy); g.fillStyle = '#f5c400'; g.fillText(label, ox, oy);
  }
  // height map (none without LiDAR)
  $('hv').parentElement.style.display = best.height ? '' : 'none';
  if (!best.height) return;
  const hv = $('hv'), dw = best.depthW, dh = best.depthH, j0 = Math.floor(x0 / W * dw), j1 = Math.ceil(x1 / W * dw), i0 = Math.floor(y0 / H * dh), i1 = Math.ceil(y1 / H * dh);
  hv.width = Math.max(1, j1 - j0); hv.height = Math.max(1, i1 - i0);
  const hg = hv.getContext('2d'), im = hg.createImageData(hv.width, hv.height);
  for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
    const t = Math.max(0, Math.min(1, best.height[i * dw + j] / 30)), o = ((i - i0) * hv.width + (j - j0)) * 4;
    im.data[o] = 255 * Math.min(1, Math.max(0, 1.5 - Math.abs(4 * t - 3))); im.data[o + 1] = 255 * Math.min(1, Math.max(0, 1.5 - Math.abs(4 * t - 2))); im.data[o + 2] = 255 * Math.min(1, Math.max(0, 1.5 - Math.abs(4 * t - 1))); im.data[o + 3] = 255;
  }
  hg.putImageData(im, 0, 0);
  hv.style.imageRendering = 'pixelated';
}

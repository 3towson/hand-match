// What a solved grip means for the person: six places, each with a state, how many mm, and one short sentence. Everything here is measured on
// the pose of grip.js; the limits (LIMITS) are a first draft by hand, not yet checked against people with real mice.
//
// state: 'good', 'near' (works, with a small stretch or a small gap) or 'off'. `mm` is how much is missing or too much.
const Judge = (() => {
  const {AT, FOUR, ALL, clamp} = Grip;
  const LIMITS = {
    reach: [1.5, 6],          // how far the thumb is from pressing a side button without moving the hand: good up to, near up to (mm)
    tip: [3, 7],              // how far a fingertip is outside the part of the click button that presses well
    press: 0.24,              // that part begins this far along the button, counted from its rear
    beyond: 1.5,              // a fingertip may stand this far over the front edge
    hold: [1.2, 3.5],         // gap between ring or little finger and the side they hold
    rub: [3, 1.2],          // skin of ring or little finger over the table: good from, near from
    side: [22, 34],           // strain: how far a joint is from its usual angle, all together (degrees)
    seat: {palm: 30, claw: 14},     // share of the palm (%) that has the mouse within 5 mm
    hang: [9, 4],             // fingertip grip: palm over the mouse, good from, near from
  };
  const round = v => Math.max(1, Math.round(v));
  const grade = (v, [a, b]) => v <= a ? 'good' : v <= b ? 'near' : 'off';

  // Can a finger press there while the hand stays where it is? Only this finger's own joints move; what is left at the end is the stretch.
  function press(rig, shape, far, q, finger, place) {
    const g = Grip, i = AT[finger], th = finger === 'thumb', free = Array.from({length: th ? 6 : 4}, (_, k) => i + k), own = Array(28).fill(null);
    const loose = th ? [[0, 14], [0, 12], [0, 16], [0, 13], [0, 14], [0, 16]] : [[0, 7], [0, 14], [0, 18], [0, 12]];
    free.forEach((k, n) => { own[k] = [q[k] + loose[n][0], loose[n][1]]; });
    const F = rig.fingers[finger], from = place.from == null ? place.at[2] - 4 : place.from + 3.5, to = place.to == null ? place.at[2] + 4 : place.to;
    // what presses is anything from the middle of the pad to just before the fingertip: one of them has to lie on the button
    const touch = w => { const b = w.bones[finger][2], pad = g.padOf(rig, w, finger), end = g.on(b, 0, -0.75 * F.pad.h, F.len[2] - 3.5), t = clamp((clamp((from + to) / 2, Math.min(pad[2], end[2]), Math.max(pad[2], end[2])) - pad[2]) / (end[2] - pad[2] || 1), 0, 1); return [0, 1, 2].map(i => pad[i] + (end[i] - pad[i]) * t); };
    const want = p => {
      const w = g.place(rig, p), out = [], b = w.bones[finger], at = place.at, s0 = touch(w);
      out.push((s0[0] - at[0]) / 0.5, (s0[1] - at[1]) / 0.6, (Math.max(0, from - s0[2]) - Math.max(0, s0[2] - to)) / 0.4, (s0[2] - (from + to) / 2) / 12);
      for (const k of free) { const l = LIMIT[k]; out.push((p[k] - own[k][0]) / own[k][1] * 0.5, Math.max(0, l[0] - p[k]) / 1.2, Math.max(0, p[k] - l[1]) / 1.2); }
      for (const [k, x, y, z] of F.pts) { if (!k) continue; const s = g.on(b[k], x, y, z); out.push(Math.max(0, -1.4 - far(s[0], s[1], s[2])) / 0.6, Math.max(0, -s[1]) / 0.6); }
      return out;
    };
    const a = g.settle(want, q, free, 40), w = g.place(rig, a.q), s0 = touch(w);
    const along = Math.max(0, from - s0[2], s0[2] - to), out = Math.max(0, Math.abs(s0[0] - place.at[0]) - 2), up = Math.max(0, Math.abs(s0[1] - place.at[1]) - 3);
    return {q: a.q, miss: Math.hypot(along, out, up), ahead: from - s0[2], pad: s0, at: [place.at[0], place.at[1], clamp(s0[2], from, to)]};
  }
  const LIMIT = [...Array(6).fill(null), ...FOUR.flatMap(f => [f === 'little' ? [-32, 8] : f === 'ring' ? [-20, 10] : [-12, 18], [-18, 85], [2, 100], [-4, 65]]), [10, 64], [-8, 56], [25, 112], [-34, 30], [-14, 52], [-20, 66]];

  function look(rig, shape, far, solved) {
    const {q, grip} = solved, w = Grip.place(rig, q), parts = {}, half = shape.half;
    const skin = f => { let near = 1e9, low = 1e9; for (const [k, x, y, z] of rig.fingers[f].pts) { const p = Grip.on(w.bones[f][k], x, y, z), d = far(p[0], p[1], p[2]); if (k === 2 && d < near) near = d; if (k === 2 && p[1] < low) low = p[1]; } return {near, low}; };

    // index and middle finger: does the pad lie on the part of the click button that presses well?
    for (const [f, name, key] of [['index', 'คลิกซ้าย', 'left'], ['middle', 'คลิกขวา', 'right']]) {
      const pad = Grip.padOf(rig, w, f), tip = Grip.tipOf(rig, w, f), from = shape.zSplit + LIMITS.press * (half - shape.zSplit), edge = half - 2, over = tip[2] - edge, short = from - pad[2], gap = skin(f).near;
      const state = gap > 2.5 ? 'off' : over > LIMITS.beyond ? grade(over - LIMITS.beyond, LIMITS.tip) === 'good' ? 'near' : 'off' : short > 0 ? grade(short, LIMITS.tip) === 'good' ? 'near' : 'off' : 'good';
      parts[f] = {state, mm: over > LIMITS.beyond ? round(over) : short > 0 ? round(short) : 0, what: gap > 2.5 ? 'float' : over > LIMITS.beyond ? 'over' : short > 0 ? 'short' : 'on', button: name, lead: Math.round(half - tip[2]), reach: {[key]: {q, miss: 0, ok: true}}};
      const wheel = press(rig, shape, far, q, f, {at: shape.places.wheel.at}); parts[f].reach.wheel = {q: wheel.q, miss: wheel.miss, ok: wheel.miss <= LIMITS.reach[1], pad: wheel.pad, at: wheel.at};
    }
    // thumb: both side buttons without moving the hand
    const back = press(rig, shape, far, q, 'thumb', shape.places.back), front = press(rig, shape, far, q, 'thumb', shape.places.front), worse = front.miss >= back.miss ? front : back, say = r => ({q: r.q, miss: r.miss, ok: r.miss <= LIMITS.reach[0], pad: r.pad, at: r.at});
    parts.thumb = {state: grade(worse.miss, LIMITS.reach), mm: worse.miss > LIMITS.reach[0] ? round(worse.miss) : 0, what: worse.miss <= LIMITS.reach[0] ? 'both' : back.miss <= LIMITS.reach[0] ? 'front' : front.miss <= LIMITS.reach[0] ? 'back' : 'none', way: worse.ahead > 0 ? 'ahead' : 'behind', near: round(Math.min(front.miss, back.miss)), reach: {front: say(front), back: say(back)}};
    // ring and little finger: do they hold the side, and do they keep off the table?
    for (const f of ['ring', 'little']) {
      const {near, low} = skin(f), state = near > LIMITS.hold[1] || low < LIMITS.rub[1] ? 'off' : near > LIMITS.hold[0] || low < LIMITS.rub[0] ? 'near' : 'good';
      parts[f] = {state, what: near > LIMITS.hold[0] ? 'gap' : low < LIMITS.rub[0] ? 'rub' : 'hold', mm: near > LIMITS.hold[0] ? round(near) : Math.max(0, Math.round(low)), low: Math.max(0, low)};
    }
    // palm
    const gaps = rig.palm.filter(p => p[4] > 0.25).map(v => { const p = Grip.inWorld(w, v); return far(p[0], p[1], p[2]); }), least = Math.min(...gaps), seat = Math.round(100 * gaps.filter(d => d < 1.5).length / gaps.length), close = Math.round(100 * gaps.filter(d => d < 5).length / gaps.length);
    if (grip === 'fingertip') { const state = least >= LIMITS.hang[0] ? 'good' : least >= LIMITS.hang[1] ? 'near' : 'off'; parts.palm = {state, what: state === 'good' ? 'hang' : 'graze', mm: round(least)}; }
    else { const enough = LIMITS.seat[grip], state = close >= enough ? 'good' : close >= enough / 2 ? 'near' : 'off'; parts.palm = {state, what: state === 'good' ? 'seat' : least > 2 ? 'float' : 'little', mm: round(Math.max(0, least))}; }
    parts.palm.seat = seat; parts.palm.close = close; parts.palm.gap = Math.max(0, least);

    // one number to put mice in an order when the same number of places fits: mm that are missing, plus the joints' strain
    const g = Grip.GRIPS[grip]; let strain = 0; for (const f of ALL) g[f].forEach(([usual], k) => { strain += Math.max(0, Math.abs(q[AT[f] + k] - usual) - 8); });
    const good = ALL.concat('palm').filter(f => parts[f].state === 'good').length, off = ALL.concat('palm').filter(f => parts[f].state === 'off').length;
    return {parts, good, off, strain, score: 100 * good - 40 * off - 3 * (parts.thumb.reach.front.miss + parts.thumb.reach.back.miss) - 0.6 * strain, reach: Math.round(half - Math.max(Grip.tipOf(rig, w, 'index')[2], Grip.tipOf(rig, w, 'middle')[2]))};
  }
  return {look, press, LIMITS};
})();
if (typeof module !== 'undefined') module.exports = Judge;

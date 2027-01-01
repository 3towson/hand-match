// The slow parts, away from the page: building the hand, its skin, and solving the grips. The page starts two of these, one for the skin
// (about a second a surface) and one for the grips (about 0.05 s each), so that turning the model never waits.
importScripts('../hand3d/hand3d.js', 'mice.js', 'mouse-shape.js', 'grip.js', 'skin.js', 'judge.js');

let hand = null, rig = null;
const shapes = new Map();
const shapeOf = i => { if (!shapes.has(i)) { const shape = MouseShape.make(MICE[i]), field = shape.field(); shapes.set(i, {shape, field, far: MouseShape.reader(field)}); } return shapes.get(i); };

const jobs = {
  hand({values}) {
    const h = Hand3D.build(values);
    if (!h) throw new Error('no hand');
    hand = h; rig = Grip.rig(h);
    return {rig, sizes: {length: h.length, width: h.width, fingers: Object.fromEntries(Hand3D.FINGERS.map(f => [f, h.fingers[f].len])), from: h.from}};
  },
  skin({q, step}) { return {mesh: HandSkin.make(hand, rig, q, step)}; },
  field({mouse}) { const {field} = shapeOf(mouse); return {field: {...field, data: field.data.slice()}}; },
  // every grip on one mouse, with what it means
  grips({mouse}) { const {shape, far} = shapeOf(mouse); return {mouse, grips: Object.fromEntries(Object.keys(Grip.GRIPS).map(g => { const s = Grip.solve(rig, shape, far, g); return [g, {...s, ...Judge.look(rig, shape, far, s)}]; }))}; },
  // where the hand lies on the mouse: for every point of its surface how far the skin is
  touch({mouse, q}) {
    const {shape} = shapeOf(mouse), {pos} = shape.grid(...MouseShape.DRAWN), p = Hand3D.pose(hand, HandSkin.posture(q)), w = Grip.place(rig, q), R = w.R, out = new Float32Array(pos.length / 3).fill(30);
    for (let i = 0; i < out.length; i++) { const v = [pos[3 * i] - w.t[0], pos[3 * i + 1] - w.t[1], pos[3 * i + 2] - w.t[2]]; out[i] = Math.min(30, Hand3D.distance(p, [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]])); }
    return {touch: out};
  },
};
self.onmessage = ({data}) => {
  try {
    const answer = jobs[data.job](data), buffers = [];
    for (const part of [answer.mesh, answer.field, answer]) if (part) for (const v of Object.values(part)) if (ArrayBuffer.isView(v)) buffers.push(v.buffer);
    self.postMessage({id: data.id, ...answer}, [...new Set(buffers)]);
  } catch (error) { self.postMessage({id: data.id, error: String(error && error.message || error)}); }
};

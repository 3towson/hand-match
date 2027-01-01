// The 3D picture: a hand on a mouse, one or several side by side, turned with one camera. The hand is one mesh moved by its bones on the graphics
// card (skin.js); where it would go into the mouse its skin gives way there (the mouse's distance grid is a texture), so nothing pierces and
// the fingers lie flat on what they touch. Soft shade between hand, mouse and table comes from the same distances.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';

const {ALL, FOUR} = Grip, V = THREE.Vector3, CAPS = 20;
export const VIEWS = {start: [1, 0.46, 0.6], thumb: [1, 0.16, 0.1], front: [0.42, 0.4, 1], top: [0.02, 1, -0.02], little: [-1, 0.4, 0.42], palm: [0, -1, -0.02]};
const smooth = t => t * t * (3 - 2 * t);

// ---- pieces of shader both sides use
const FIELD = `
uniform highp sampler3D uField; uniform vec3 uFieldLo, uFieldSize;
float field(vec3 p) { vec3 t = (p - uFieldLo) / uFieldSize, c = clamp(t, 0.0, 1.0); return texture(uField, c).r + length((t - c) * uFieldSize); }`;
const HANDS = `
uniform vec4 uCapA[${CAPS}], uCapB[${CAPS}];
float openToHand(vec3 p, vec3 n) {
  float open = 1.0;
  for (int i = 0; i < ${CAPS}; i++) {
    vec3 a = uCapA[i].xyz, b = uCapB[i].xyz - a; float t = clamp(dot(p - a, b) / max(1e-4, dot(b, b)), 0.0, 1.0), r = mix(uCapA[i].w, uCapB[i].w, t); if (r <= 0.0) continue;
    vec3 d = a + b * t - p; float l = max(length(d), 0.6 * r); open *= 1.0 - 0.82 * clamp(dot(n, d) / l * 0.75 + 0.25, 0.0, 1.0) * min(1.0, r * r / (l * l));
  }
  return open;
}`;

function skinMaterial(field, extra) {
  const material = new THREE.MeshPhysicalMaterial({color: 0x7f58f6, roughness: 0.6, transparent: true, envMapIntensity: 0.5, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xcdbdff)});
  applyHandSkin({material});                                 // web/hand3d/hand-skin.js: folds, palm lines, nails
  const folds = material.onBeforeCompile, own = {...field, ...extra};
  material.userData.own = own;
  material.onBeforeCompile = m => {
    folds(m); Object.assign(m.uniforms, own);
    m.vertexShader = m.vertexShader.replace('#include <common>', '#include <common>\n' + FIELD + `
      uniform float uSoft, uFocus; varying vec3 vPlace, vLying; varying float vHeld;`)
      .replace('#include <project_vertex>', `
        { // skin gives way to the mouse and the table
          float d = field(transformed);
          if (uSoft > 0.0 && d < 0.15) { vec2 e = vec2(1.0, 0.0); vec3 g = vec3(field(transformed + e.xyy) - field(transformed - e.xyy), field(transformed + e.yxy) - field(transformed - e.yxy), field(transformed + e.yyx) - field(transformed - e.yyx)); transformed += normalize(g + vec3(0.0, 1e-4, 0.0)) * clamp(0.15 - d, 0.0, 7.0) * uSoft; }
          if (uSoft > 0.0) transformed.y = max(transformed.y, 0.15);
          vPlace = transformed; vLying = position;
          vec4 on = step(abs(floor((skinIndex - 1.5) / 3.0) - uFocus), vec4(0.1)); vHeld = uFocus < 0.0 ? 1.0 : uFocus > 4.5 ? dot(skinWeight, step(skinIndex, vec4(0.5))) : dot(on, skinWeight);
        }
        #include <project_vertex>`);
    // hand-skin.js tints joints, folds and nails for a hand of skin colour; a violet one needs its own
    for (const [skin, violet] of [['vec3(0.93, 0.80, 0.76)', 'vec3(0.90, 0.86, 0.97)'], ['vec3(0.62, 0.40, 0.34)', 'vec3(0.52, 0.42, 0.74)'], ['vec3(1.05, 1.02, 1.06)', 'vec3(1.10, 1.13, 1.05)'], ['vec3(1.14, 1.28, 1.42)', 'vec3(1.28, 1.42, 1.08)']]) m.fragmentShader = m.fragmentShader.replaceAll(skin, `mix(${violet}, ${skin}, uNatural)`);
    m.fragmentShader = m.fragmentShader.replace('#include <common>', '#include <common>\n' + FIELD + `
      uniform float uNatural; uniform vec4 uSpot[6]; uniform vec3 uSpotColor[6]; uniform float uGhost, uLines, uFocus, uSoft; uniform vec3 uShade; varying vec3 vPlace, vLying; varying float vHeld;`)
      .replace('diffuseColor.rgb *= mix(vec3(0.50, 0.32, 0.26), vec3(1.0), smoothstep(0.05, 0.85, vOpen));', `
        diffuseColor.rgb *= mix(uShade, vec3(1.0), smoothstep(0.0, 0.85, vOpen));
        if (uSoft > 0.0) { vec3 n = normalize(cross(dFdx(vPlace), dFdy(vPlace))); float near = 0.5 * clamp(field(vPlace + n * 5.0) / 5.0, 0.0, 1.0) + 0.5 * clamp(field(vPlace + n * 13.0) / 13.0, 0.0, 1.0); near = min(near, 0.35 + 0.65 * clamp((vPlace.y + n.y * 9.0) / 9.0, 0.0, 1.0)); diffuseColor.rgb *= mix(uShade * 0.9, vec3(1.0), smoothstep(0.0, 0.9, near)); }
        if (uLines > 0.0) { vec2 g = vec2(vLying.z / 7.0, atan(vLying.y * 1.6, vLying.x) * 9.0), l = abs(fract(g) - 0.5) / fwidth(g); float line = 1.0 - min(1.0, min(l.x, 9.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), 0.26 * uLines * line); }
        if (uFocus >= 0.0) { float g = dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)); diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(g), 0.45) * 0.93 + 0.05, diffuseColor.rgb, smoothstep(0.15, 0.7, vHeld)); }
        for (int i = 0; i < 6; i++) if (uSpot[i].w > 0.0) { float d = distance(vPlace, uSpot[i].xyz) / uSpot[i].w; diffuseColor.rgb = mix(diffuseColor.rgb, uSpotColor[i] * (0.55 + 0.45 * smoothstep(0.0, 0.6, vOpen)), 0.96 * smoothstep(1.0, 0.78, d)); }`)
      .replace('diffuseColor.a *= smoothstep(-42.0, -20.0, vAlong);', 'diffuseColor.a *= smoothstep(-96.0, -34.0, vAlong) * uGhost;');
  };
  material.customProgramCacheKey = () => 'hand';
  return material;
}

function shellMaterial(shape, uniforms, look) {
  const material = new THREE.MeshPhysicalMaterial({color: look.shell, roughness: look.metal ? 0.38 : 0.5, metalness: look.metal * 0.7, clearcoat: look.metal ? 0 : 0.15, clearcoatRoughness: 0.55, envMapIntensity: look.metal ? 1.1 : 0.62});
  Object.assign(uniforms, {uSplit: {value: shape.zSplit}, uWheel: {value: shape.wheelZ}, uSide: {value: new THREE.Color(look.side)}, uFront: {value: shape.half}});
  material.onBeforeCompile = m => {
    Object.assign(m.uniforms, uniforms);
    m.vertexShader = m.vertexShader.replace('#include <common>', `#include <common>
      attribute float arc, touch; uniform vec2 uPress; uniform float uSplit, uFront; varying float vArc, vTouch; varying vec3 vPlace, vOut;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vArc = arc; vTouch = touch; vPlace = position; vOut = normal;
        { float back = uSplit + 0.011 * position.x * position.x; if (position.z > back && arc > 1.0) transformed.y -= (position.x > 0.0 ? uPress.x : uPress.y) * smoothstep(back - 4.0, uFront - 12.0, position.z) * smoothstep(0.2, 0.9, abs(position.x)); }`);
    m.fragmentShader = m.fragmentShader.replace('#include <common>', '#include <common>\n' + HANDS + `
      uniform float uSplit, uWheel, uPrint, uFront; uniform vec3 uSide, uPrintColor; varying float vArc, vTouch; varying vec3 vPlace, vOut;
      float seam(float d, float wide) { float a = fwidth(d) + 1e-4; return 1.0 - smoothstep(wide - a, wide + a, abs(d)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float back = uSplit + 0.011 * vPlace.x * vPlace.x, onTop = smoothstep(0.6, 1.2, vArc), ahead = smoothstep(-0.2, 0.2, vPlace.z - back);
        diffuseColor.rgb = mix(uSide, diffuseColor.rgb, smoothstep(-0.7, 0.5, vArc));
        float lines = max(max(seam(vPlace.z - back, 0.26) * onTop, seam(vArc - 1.0, 0.24) * step(back, vPlace.z)), seam(vPlace.x, 0.3) * ahead * step(1.0, vArc));
        lines = max(lines, 0.55 * seam(vPlace.y - 3.4, 0.16) * step(-90.0, vArc));
        vec2 slot = abs(vec2(vPlace.x, vPlace.z - uWheel)) - vec2(0.4, 8.4); float hole = length(max(slot, 0.0)) + min(max(slot.x, slot.y), 0.0) - 4.6;
        lines = max(lines, step(1.0, vArc) * (1.0 - smoothstep(-0.12, 0.12, hole)));
        float soft = onTop * ahead * 0.10 * exp(-abs(vPlace.x) / 0.9) + 0.10 * exp(-abs(vPlace.z - back) / 0.9) * onTop;
        diffuseColor.rgb *= (1.0 - soft); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.028, 0.045), lines);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.10, 0.14), 1.0 - smoothstep(1.1, 1.4, vPlace.y));
        vec3 facing = normalize(vOut); float open = openToHand(vPlace, facing);
        diffuseColor.rgb *= mix(vec3(0.70, 0.67, 0.84), vec3(0.95, 0.945, 0.965), smoothstep(-0.5, 0.85, facing.y + 0.012 * vPlace.y));
        diffuseColor.rgb *= mix(vec3(0.40, 0.33, 0.62), vec3(1.0), mix(smoothstep(0.0, 0.95, open), 1.0, 0.85 * uPrint));
        diffuseColor.rgb = mix(diffuseColor.rgb, uPrintColor, uPrint * 0.92 * (1.0 - smoothstep(0.9, 2.4, vTouch)));
        diffuseColor.rgb = mix(diffuseColor.rgb, uPrintColor, uPrint * 0.16 * (1.0 - smoothstep(2.4, 7.0, vTouch)));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.95, clamp(lines, 0.0, 1.0));');
  };
  material.customProgramCacheKey = () => 'shell';
  return material;
}

const solid = (color, more) => new THREE.MeshPhysicalMaterial({color, roughness: 0.5, envMapIntensity: 0.8, ...more});
function geometry(points, index) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(points instanceof Float32Array ? points : new Float32Array(points), 3)); g.setIndex(index instanceof Uint32Array ? new THREE.BufferAttribute(index, 1) : index); g.computeVertexNormals(); return g; }

function wheelGeometry(radius, wide) {
  const around = 240, points = [], index = [], across = [[-1, 0.86], [-0.9, 0.955], [-0.72, 1], [-0.2, 1], [0.2, 1], [0.72, 1], [0.9, 0.955], [1, 0.86]];
  for (let i = 0; i <= around; i++) { const a = i / around * 2 * Math.PI, rib = i % 5 < 2 ? 0 : 0.45; across.forEach(([x, r]) => points.push(x * wide / 2, (radius * r - rib) * Math.cos(a), (radius * r - rib) * Math.sin(a))); }
  const n = across.length; for (let i = 0; i < around; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; index.push(a, a + 1, b, b, a + 1, b + 1); }
  const c = points.length / 3; points.push(-wide / 2, 0, 0, wide / 2, 0, 0); for (let i = 0; i < around; i++) index.push(c, i * n, (i + 1) * n, c + 1, (i + 1) * n + n - 1, i * n + n - 1);
  return geometry(points, index);
}
// a side button: a rounded patch of the mouse's wall, raised
function buttonGeometry(shape, place, raise = 1.25) {
  const n = 40, m = 14, points = [], index = [], len = (place.to - place.from) / 2 - 0.35, zc = (place.to + place.from) / 2, corner = 2.2;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const b = Math.sin((j / m - 0.5) * Math.PI), v = b * place.high, cut = Math.max(0, Math.abs(v) - (place.high - corner)), end = len - corner + Math.sqrt(Math.max(0, corner * corner - cut * cut)), a = Math.sin((i / n - 0.5) * Math.PI), u = a * end;
    const z = zc + u, y = place.y(z) + v, rim = Math.min(1, Math.min((1 - Math.abs(a)) * end, (1 - Math.abs(b)) * place.high) / 0.9), out = raise * Math.sqrt(1 - (1 - rim) ** 2) - 0.5 * (1 - rim);
    points.push(shape.wall(y, z) + out, y, z);
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
  return geometry(points, index);
}

// everything of one mouse that is drawn, made once
function buildMouse(spec) {
  const shape = MouseShape.make(spec), g = shape.grid(...MouseShape.DRAWN), look = spec.look;
  const shell = geometry(g.pos, g.index); shell.setAttribute('arc', new THREE.BufferAttribute(g.arc, 1)); shell.setAttribute('touch', new THREE.BufferAttribute(new Float32Array(g.arc.length).fill(30), 1));
  return {spec, shape, shell, wheel: wheelGeometry(10.6, 6.6), sides: ['back', 'front'].map(k => ({key: k, geometry: buttonGeometry(shape, shape.places[k])})), look};
}

// one hand on one mouse
class Look {
  constructor(stage) {
    this.stage = stage; this.group = new THREE.Group(); this.q = null; this.arm = null; this.motion = null; this.mouse = null; this.rig = null;
    this.field = {uField: {value: stage.noField}, uFieldLo: {value: new V()}, uFieldSize: {value: new V(1, 1, 1)}};
    this.caps = {uCapA: {value: Array.from({length: CAPS}, () => new THREE.Vector4())}, uCapB: {value: Array.from({length: CAPS}, () => new THREE.Vector4())}};
    this.extra = {uSoft: {value: 1}, uFocus: {value: -1}, uGhost: {value: 1}, uLines: {value: 0}, uNatural: {value: 0}, uShade: {value: new THREE.Color(0x56389c)}, uSpot: {value: Array.from({length: 6}, () => new THREE.Vector4())}, uSpotColor: {value: Array.from({length: 6}, () => new THREE.Color())}};
    this.material = skinMaterial(this.field, this.extra);
    this.bones = Array.from({length: HandSkin.COUNT}, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; });
    this.skins = {}; this.hand = null;
    this.under = new THREE.Mesh(stage.floor, new THREE.ShaderMaterial({transparent: true, depthWrite: false, uniforms: {...this.field, ...this.caps, uDark: {value: 0.55}},
      vertexShader: 'varying vec3 vPlace; void main() { vPlace = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0); }',
      fragmentShader: `varying vec3 vPlace; uniform float uDark; ${FIELD} ${HANDS}
        void main() { float a = 0.0; vec3 p = vec3(vPlace.x, 0.0, vPlace.z); a = 0.45 * clamp(field(p + vec3(0.0, 2.0, 0.0)) / 6.0, 0.0, 1.0) + 0.35 * clamp(field(p + vec3(0.0, 6.0, 0.0)) / 16.0, 0.0, 1.0) + 0.20 * clamp(field(p + vec3(0.0, 14.0, 0.0)) / 32.0, 0.0, 1.0);
          float o = a * mix(0.25, 1.0, openToHand(p, vec3(0.0, 1.0, 0.0))); gl_FragColor = vec4(vec3(0.17, 0.12, 0.36), uDark * pow(1.0 - o, 1.35)); }`}));
    this.under.renderOrder = -1; this.under.position.y = -0.4; this.group.add(this.under);
  }
  setMouse(built, field) {
    if (this.body) { this.group.remove(this.body); this.body.traverse(o => { if (o.material) o.material.dispose(); }); this.body = null; }
    this.mouse = built; this.far = field ? field.read : null; this.field.uField.value = field ? field.texture : this.stage.noField;
    if (field) { this.field.uFieldLo.value.set(...field.lo).addScalar(-field.step / 2); this.field.uFieldSize.value.set(...field.n).multiplyScalar(field.step); } else { this.field.uFieldLo.value.set(-1, -1, -1); this.field.uFieldSize.value.set(2, 2, 2); }
    if (!built) return;
    const {shape, look} = built, body = new THREE.Group(); this.press = {uPress: {value: new THREE.Vector2()}, uPrint: {value: this.print || 0}, uPrintColor: {value: new THREE.Color(0x6d47ee)}, ...this.caps};
    const shell = new THREE.Mesh(built.shell.clone(), shellMaterial(shape, this.press, look)); this.shell = shell; body.add(shell);
    const wheel = new THREE.Mesh(built.wheel, solid(look.wheel, {roughness: 0.7})); wheel.position.set(0, shape.places.wheel.at[1] - 10.6, shape.wheelZ); body.add(wheel);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(10.42, 0.38, 10, 90), solid(look.accent, {roughness: 0.45})); ring.rotation.y = Math.PI / 2; ring.position.copy(wheel.position); body.add(ring);
    this.keys = {}; for (const s of built.sides) { const m = new THREE.Mesh(s.geometry, solid(look.shell, {roughness: 0.4, metalness: look.metal * 0.7})); body.add(m); this.keys[s.key] = m; }
    this.wheel = wheel; body.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); this.body = body; this.group.add(body);
  }
  // a surface for this hand; `for` is the grip it was made for, or 'half'
  setSkin(name, mesh) {
    const g = new THREE.BufferGeometry(), put = (k, a, n) => g.setAttribute(k, new THREE.BufferAttribute(a, n));
    put('position', mesh.positions, 3); put('normal', mesh.normals, 3); put('folds', mesh.folds, 4); put('open', mesh.open, 1); put('skinIndex', mesh.skinIndex, 4); put('skinWeight', mesh.skinWeight, 4); g.setIndex(new THREE.BufferAttribute(mesh.index, 1));
    return {name, g, q: mesh.q};
  }
  wear(skin) {
    if (this.worn === skin) return; this.worn = skin;
    if (this.hand) this.group.remove(this.hand, this.first);
    const inverse = matrices(this.rig, skin.q, null).map(m => m.invert()), bones = new THREE.Skeleton(this.bones, inverse);
    const make = material => { const m = new THREE.SkinnedMesh(skin.g, material); m.bind(bones, new THREE.Matrix4()); m.frustumCulled = false; return m; };
    this.hand = make(this.material); this.hand.castShadow = this.hand.receiveShadow = true; this.hand.renderOrder = 2;
    this.first = make(this.stage.nothing(this)); this.first.renderOrder = 1; this.first.visible = false;       // only its depth, for a hand one can see through
    this.group.add(this.hand, this.first); if (this.print) this.setPrint(this.print);
  }
  // the click buttons, side buttons and wheel under a finger: 0 up, 1 down
  push(key, much) {
    if (!this.press) return; const p = this.press.uPress.value; if (key === 'left') p.x = 0.9 * much; if (key === 'right') p.y = 0.9 * much;
    if (this.keys[key]) this.keys[key].position.x = -0.9 * much; if (key === 'wheel') this.wheel.rotation.x = 0.5 * much;
  }
  // how far the skin is from every point of the shell, from the worker
  setTouch(values) { this.shell.geometry.attributes.touch.array.set(values); this.shell.geometry.attributes.touch.needsUpdate = true; }
  // see through the hand to what it touches
  setPrint(on) { this.print = on; if (this.press) this.press.uPrint.value = on; this.extra.uGhost.value = 1 - 0.86 * on; if (this.first) this.first.visible = on > 0.02; if (this.hand) this.hand.castShadow = on < 0.5; }
  setTone(natural) { this.extra.uNatural.value = natural ? 1 : 0; this.material.color.set(natural ? 0xcd9b80 : 0x7f58f6); this.material.sheenColor.set(natural ? 0xffd9c2 : 0xcdbdff); this.extra.uShade.value.set(natural ? 0x7a4030 : 0x56389c); }
  dispose() { if (this.body) this.body.traverse(o => { if (o.material) o.material.dispose(); }); this.material.dispose(); this.under.material.dispose(); }
  // put the hand into the pose q
  pose(q, arm) {
    this.q = q; this.arm = arm || Grip.armOf(this.rig, q); const w = this.world = Grip.place(this.rig, q);
    const pull = this.stretch ? new THREE.Matrix4().makeScale(...this.stretch) : null;      // while a slider moves the last hand is only pulled into size
    matrices(this.rig, q, this.arm, w).forEach((m, i) => { this.bones[i].matrixWorld.copy(pull ? m.premultiply(pull) : m); });
    const A = this.caps.uCapA.value, B = this.caps.uCapB.value, r = this.rig; let n = 0;
    const cap = (a, ra, b, rb) => { A[n].set(...a, ra); B[n++].set(...b, rb); };
    for (const f of ALL) { const F = r.fingers[f], b = w.bones[f]; for (let k = 0; k < 3; k++) { const l = k === 2 ? F.len[2] - F.cap : F.len[k], ra = k ? F.wide * (k === 2 ? 0.56 : 0.6) : f === 'thumb' ? 11 : F.wide * 0.66; cap(Grip.on(b[k], 0, 0, 0), ra, Grip.on(b[k], 0, 0, l), k === 2 ? F.thick * 0.48 : F.wide * 0.58); } }
    const t = r.thick; for (const [f, x] of [['index', 0.24], ['middle', 0.05], ['ring', -0.14], ['little', -0.3]]) cap(Grip.inWorld(w, [x * 0.8 * r.width, 0, 0.12 * r.reach]), 0.42 * t, Grip.inWorld(w, [r.fingers[f].o[0] * 0.95, r.fingers[f].o[1] * 0.3, r.fingers[f].o[2] * 0.96]), 0.4 * t);
    const R = Grip.turnOf(...this.arm), far = [-90 * R[2], -90 * R[5], -90 * R[8]]; cap(Grip.inWorld(w, [0, 0, 0]), 0.9 * r.wrist, [q[0] + far[0], q[1] + far[1], q[2] + far[2]], r.wrist * 0.9);
    this.anchors = this.spots();
  }
  // the six places that are judged, on the skin
  spots() { const w = this.world, r = this.rig; return [...ALL.map(f => { const F = r.fingers[f], b = w.bones[f][2]; return {at: Grip.on(b, 0, 0, F.pad.lz), r: F.wide / 2}; }), {at: Grip.inWorld(w, [0.02 * r.width, 0, 0.62 * r.reach]), r: r.thick * 0.52}]; }
}
function matrices(rig, q, arm, w = Grip.place(rig, q)) {
  const rows = (R, t) => new THREE.Matrix4().set(R[0], R[1], R[2], t[0], R[3], R[4], R[5], t[1], R[6], R[7], R[8], t[2], 0, 0, 0, 1), out = [rows(w.R, w.t), rows(arm ? Grip.turnOf(...arm) : w.R, w.t)];
  for (const f of ALL) for (const b of w.bones[f]) out.push(new THREE.Matrix4().set(b.s[0], b.u[0], b.d[0], b.o[0], b.s[1], b.u[1], b.d[1], b.o[1], b.s[2], b.u[2], b.d[2], b.o[2], 0, 0, 0, 1));
  return out;
}

export class Stage {
  constructor(canvas) {
    this.canvas = canvas; this.looks = []; this.zoom = 1; this.inset = [0, 0, 0, 0]; this.after = []; this.mice = new Map(); this.stacked = true;
    const renderer = this.renderer = new THREE.WebGLRenderer({canvas, antialias: true, alpha: true, powerPreference: 'high-performance'});
    renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.94; renderer.setClearColor(0, 0);
    const scene = this.scene = new THREE.Scene(), camera = this.camera = new THREE.PerspectiveCamera(24, 1, 20, 4000);
    const one = new Uint16Array(8).fill(THREE.DataUtils.toHalfFloat(60)); this.noField = this.texture(one, [2, 2, 2]);
    this.floor = new THREE.PlaneGeometry(620, 620).rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(this.floor, new THREE.ShadowMaterial({color: 0x2c1c66, opacity: 0.12})); this.shadow.receiveShadow = true; this.shadow.renderOrder = -2; this.shadow.position.y = -0.5; scene.add(this.shadow);
    const sun = this.sun = new THREE.DirectionalLight(0xfffbf6, 1.9); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 6; sun.shadow.intensity = 0.75; sun.shadow.normalBias = 1.2; sun.shadow.bias = -0.0004; Object.assign(sun.shadow.camera, {left: -170, right: 170, top: 170, bottom: -170, near: 60, far: 760}); sun.position.set(130, 330, 150); sun.target.position.set(0, 10, -30);
    const rim = new THREE.DirectionalLight(0xcfd0ff, 1.5); rim.position.set(-220, 150, -190); const kick = this.kick = new THREE.DirectionalLight(0xffffff, 0.55); camera.add(kick); kick.position.set(-60, 40, 100); kick.target = sun.target;
    scene.add(sun, sun.target, rim, camera, new THREE.HemisphereLight(0xffffff, 0x9d92d8, 0.5)); this.room();
    const turn = this.turning = new OrbitControls(camera, canvas); turn.enablePan = false; turn.enableDamping = true; turn.dampingFactor = 0.2; turn.rotateSpeed = 0.85; turn.zoomSpeed = 0.8; turn.maxPolarAngle = Math.PI * 0.62;
    turn.addEventListener('change', () => { if (!this.moving) { this.aim = camera.position.clone().sub(turn.target).normalize(); this.zoom = this.fit / Math.max(1, turn.getDistance()); this.free = true; } this.ask(); });
    turn.addEventListener('start', () => { this.fly = null; canvas.dispatchEvent(new CustomEvent('turned')); });
    this.aim = new V(...VIEWS.start).normalize(); this.fit = 500; this.center = new V(0, 28, -30); this.clock = performance.now(); this.due = false;
    new ResizeObserver(() => this.resize()).observe(canvas); this.resize();
  }
  room() {
    const room = new THREE.Scene(), box = (c, k, w, h, d, x, y, z, side = THREE.DoubleSide) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({color: new THREE.Color(c).multiplyScalar(k), side})); m.position.set(x, y, z); room.add(m); };
    box(0xe9e6fa, 0.85, 20, 14, 20, 0, 0, 0, THREE.BackSide); for (const [x, z, k] of [[4, 3, 7], [-6, -3, 4]]) box(0xffffff, k, 6, 0.4, 7, x, 6, z); box(0xffffff, 2.5, 0.3, 6, 8, 9, 1, 2); box(0xb8aee6, 0.55, 19, 0.4, 19, 0, -6.5, 0);
    const make = new THREE.PMREMGenerator(this.renderer); this.scene.environment = make.fromScene(room, 0.03).texture; make.dispose();
  }
  texture(data, [x, y, z]) { const t = new THREE.Data3DTexture(data, x, y, z); t.format = THREE.RedFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; }
  field({data, n, lo, step}) { const half = new Uint16Array(data.length); for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(Math.min(200, data[i])); return {texture: this.texture(half, n), n, lo, step, read: MouseShape.reader({data, n, lo, step})}; }
  mouse(i) { if (!this.mice.has(i)) this.mice.set(i, buildMouse(MICE[i])); return this.mice.get(i); }
  nothing(look) { const m = skinMaterial(look.field, look.extra); m.colorWrite = false; return m; }
  look() { return new Look(this); }
  show(looks) { for (const l of this.looks) if (!looks.includes(l)) this.scene.remove(l.group); for (const l of looks) if (!this.looks.includes(l)) this.scene.add(l.group); this.looks = looks; this.frame(); }

  // ---- pictures: one after the other on the same canvas, all from the same side
  cells() {
    const n = Math.max(1, this.looks.length), w = this.width, h = this.height, [t, r, b, l] = this.inset;
    if (n === 1) return [{x: 0, y: 0, w, h, inset: [t, r, b, l]}];
    const rows = this.stacked ? n : 1, cols = this.stacked ? 1 : n, H = (h - t - b) / rows, W = w / cols;
    return this.looks.map((_, i) => ({x: (i % cols) * W, y: t + Math.floor(i / cols) * H, w: W, h: H, inset: this.gap || [26, 10, 8, 10]}));
  }
  ask() { if (!this.due) { this.due = true; requestAnimationFrame(t => { this.due = false; this.tick(t); }); } }
  tick(now) {
    const gap = now - this.clock, dt = Math.min(60, gap); this.clock = now; let more = false;
    if (this.busy && gap < 250) { this.slow = 0.9 * (this.slow || 16) + 0.1 * gap; if (this.slow > 34 && this.renderer.getPixelRatio() > 1) { this.renderer.setPixelRatio(Math.max(1, this.renderer.getPixelRatio() - 0.35)); this.renderer.setSize(this.width, this.height, false); this.slow = 16; } }
    for (const l of this.looks) if (l.motion) { l.motion.t = Math.min(1, l.motion.t + dt / l.motion.ms); l.motion.step(l.motion.t); if (l.motion.t >= 1) { const done = l.motion.done; l.motion = null; if (done) done(); } more = true; }
    if (this.fly) { const f = this.fly; f.t = Math.min(1, f.t + dt / f.ms); const e = smooth(f.t); this.aim.copy(slerp(f.from, f.to, e)); this.zoom = f.z0 + (f.z1 - f.z0) * e; this.center.lerpVectors(f.c0, f.c1, e); this.fit = f.f0 + (f.f1 - f.f0) * e; if (f.t >= 1) this.fly = null; this.put(); more = true; }
    if (this.turning.update()) more = true;
    this.draw(); this.busy = more; if (more) this.ask();
  }
  put() { this.moving = true; const t = this.turning; t.target.copy(this.center); this.camera.position.copy(this.aim).multiplyScalar(this.fit / this.zoom).add(this.center); const near = this.fit / this.zoom; this.camera.near = Math.max(10, near - 420); this.camera.far = near + 700; t.minDistance = this.fit / 3.2; t.maxDistance = this.fit / 0.6; t.update(); this.moving = false; }
  draw() {
    const {renderer, camera} = this; if (!this.width) return; const cells = this.cells(), many = this.looks.length > 1;
    renderer.setScissorTest(false); renderer.clear(); const below = camera.position.y < 0.5; this.shadow.visible = !below && this.looks.every(l => l.mouse || l.table);
    cells.forEach((c, i) => {
      this.looks.forEach((l, k) => { l.group.visible = k === i; if (l.under) l.under.visible = this.shadow.visible; });
      this.lens(c); renderer.setViewport(c.x, this.height - c.y - c.h, c.w, c.h); if (many) { renderer.setScissor(c.x, this.height - c.y - c.h, c.w, c.h); renderer.setScissorTest(true); }
      this.scene.environmentRotation.set(0, Math.atan2(this.aim.x, this.aim.z) - 0.9, 0); renderer.autoClear = false; renderer.render(this.scene, camera);
    });
    for (const f of this.after) f();
  }
  // the picture's middle is the middle of what the buttons on top leave free
  lens(c) { const [t, r, b, l] = c.inset, cam = this.camera; cam.aspect = c.w / c.h; cam.setViewOffset(c.w, c.h, (r - l) / 2, (b - t) / 2, c.w, c.h); cam.updateProjectionMatrix(); }
  // how far away and where the camera has to be for all of it to be seen from `aim`
  measure(aim) {
    const f = aim.clone().negate(), r = new V().crossVectors(f, new V(0, 1, 0)); if (r.length() < 0.05) r.set(-1, 0, 0); r.normalize(); const u = new V().crossVectors(r, f), tan = Math.tan(this.camera.fov / 2 * Math.PI / 180), pts = [];
    for (const l of this.looks) {
      if (l.mouse) { const [L, W, H] = l.mouse.spec.size; for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [0, 1]) pts.push([x * W / 2, y * H * (z < 0 ? 0.8 : 0.6), z * L / 2]); }
      if (l.hand && l.hand.visible && l.world) { for (const f2 of ALL) for (const b of l.world.bones[f2]) pts.push(Grip.on(b, 0, 8, 0), Grip.on(b, 0, -8, 0)); for (const f2 of ALL) pts.push(Grip.tipOf(l.rig, l.world, f2)); const e = l.show === 'hand' ? -14 : -30; pts.push(Grip.inWorld(l.world, [28, 0, e]), Grip.inWorld(l.world, [-28, 0, e]), Grip.inWorld(l.world, [-0.5 * l.rig.width, 0, 0.7 * l.rig.reach])); }
      if (l.more) pts.push(...l.more);
    }
    if (!pts.length) return {center: new V(0, 25, 0), far: 500};
    const P = pts.map(p => new V(...p)), c = P.reduce((a, p) => a.add(p), new V()).multiplyScalar(1 / P.length), cell = this.cells()[0], [t, ri, b, le] = cell.inset, wide = tan * (cell.w - le - ri) / cell.h * 0.94, high = tan * (cell.h - t - b) / cell.h * 0.94; let far = 500;
    for (let i = 0; i < 5; i++) {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; far = 0;
      for (const p of P) { const d = p.clone().sub(c); far = Math.max(far, Math.abs(d.dot(r)) / wide - d.dot(f), Math.abs(d.dot(u)) / high - d.dot(f)); }
      for (const p of P) { const d = p.clone().sub(c), z = far + d.dot(f); x0 = Math.min(x0, d.dot(r) / z); x1 = Math.max(x1, d.dot(r) / z); y0 = Math.min(y0, d.dot(u) / z); y1 = Math.max(y1, d.dot(u) / z); }
      c.addScaledVector(r, (x0 + x1) / 2 * far).addScaledVector(u, (y0 + y1) / 2 * far);
    }
    return {center: c, far};
  }
  // keep the side one looks from, fit the distance
  frame(smoothly = false) { if (!this.looks.length) return; const {center, far} = this.measure(this.aim); if (smoothly) this.fly = {t: 0, ms: 420, from: this.aim.clone(), to: this.aim.clone(), z0: this.zoom, z1: this.zoom, c0: this.center.clone(), c1: center, f0: this.fit, f1: far}; else { this.center = center; this.fit = far; this.fly = null; this.put(); } this.ask(); }
  view(to, zoom = 1, ms = 620) { const aim = new V(...(VIEWS[to] || to)).normalize(), {center, far} = this.measure(aim); this.fly = {t: 0, ms, from: this.aim.clone(), to: aim, z0: this.zoom, z1: zoom, c0: this.center.clone(), c1: center, f0: this.fit, f1: far}; this.free = false; if (!ms) { Object.assign(this, {aim, zoom, center, fit: far, fly: null}); this.put(); } this.ask(); }
  zoomBy(k) { this.zoom = Math.min(3, Math.max(0.65, this.zoom * k)); this.put(); this.ask(); }
  turnBy(side, up) { const a = this.aim.clone().applyAxisAngle(new V(0, 1, 0), side), r = new V().crossVectors(a, new V(0, 1, 0)).normalize(), b = a.clone().applyAxisAngle(r, up); if (Math.abs(b.y) < 0.985) a.copy(b); this.aim = a; this.fly = null; this.frame(); }
  resize() { const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h || w === this.width && h === this.height) return; this.width = w; this.height = h; this.renderer.setSize(w, h, false); if (this.looks.length) { const {center, far} = this.measure(this.aim); this.center = center; this.fit = far; this.put(); this.draw(); } }
  // a point of picture i on the page: [x, y, seen?]
  project(i, p, r = 0) {
    const c = this.cells()[i]; if (!c) return null; this.lens(c); this.camera.updateMatrixWorld(); const v = new V(...p), to = this.camera.position.clone().sub(v).normalize(); v.addScaledVector(to, r); const s = v.clone().project(this.camera), l = this.looks[i]; let seen = true;
    for (let k = 3; k < 150 && seen; k += 5) { const q = v.clone().addScaledVector(to, k); if (l.far && l.body && l.far(q.x, q.y, q.z) < -0.5) seen = false; if (l.hand && l.hand.visible) for (let j = 0; j < 19 && seen; j++) { const A = l.caps.uCapA.value[j], B = l.caps.uCapB.value[j], b = new V(B.x - A.x, B.y - A.y, B.z - A.z), a = new V(q.x - A.x, q.y - A.y, q.z - A.z), t = Math.min(1, Math.max(0, a.dot(b) / b.lengthSq())); if (a.addScaledVector(b, -t).length() < 0.82 * (A.w + (B.w - A.w) * t) && k > 8) seen = false; } }
    return {x: c.x + (s.x + 1) / 2 * c.w, y: c.y + (1 - s.y) / 2 * c.h, seen};
  }
  // a small picture of one look, for a button
  photo(look, aim, w, h, opt = {}) {
    const keep = {looks: this.looks, aim: this.aim, zoom: this.zoom, center: this.center, fit: this.fit, fly: this.fly, width: this.width, height: this.height, inset: this.inset}, parents = this.looks.map(l => l.group);
    parents.forEach(g => this.scene.remove(g)); this.scene.add(look.group); const ratio = this.renderer.getPixelRatio(); this.renderer.setPixelRatio(1); this.renderer.setSize(w, h, false);
    Object.assign(this, {looks: [look], width: w, height: h, inset: [0, 0, 0, 0], fly: null, aim: new V(...aim).normalize(), zoom: opt.zoom || 1}); const m = this.measure(this.aim); this.center = m.center; this.fit = m.far; this.put(); const after = this.after; this.after = []; this.draw(); this.after = after; const url = this.canvas.toDataURL('image/png');
    this.scene.remove(look.group); Object.assign(this, keep); parents.forEach(g => this.scene.add(g)); this.renderer.setPixelRatio(ratio); if (this.width) { this.renderer.setSize(this.width, this.height, false); this.put(); this.draw(); } return url;
  }
}
function slerp(a, b, t) { const d = Math.min(1, Math.max(-1, a.dot(b))), o = Math.acos(d); if (o < 1e-3) return b.clone(); if (o > 3.05) { const m = new V(0, 1, 0.01).normalize(); return t < 0.5 ? slerp(a, m, 2 * t) : slerp(m, b, 2 * t - 1); } return a.clone().multiplyScalar(Math.sin((1 - t) * o)).addScaledVector(b, Math.sin(t * o)).multiplyScalar(1 / Math.sin(o)).normalize(); }

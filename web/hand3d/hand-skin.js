function applyHandSkin(skin) {
// The folds of the skin at the joints, the lines of the palm and the nails: finer than the triangles, so they are drawn here, for every pixel, from where Hand3D.surface says
// the pixel lies on a joint (folds: along, across, which fold, how much). Lengths along and across are half finger widths, depths mm; placed and shaped by eye.
const FOLDS = `
varying vec4 vFold;
float dent(float x, float deep, float wide, float blur) { float w = sqrt(wide * wide + blur * blur); x /= w; return deep * wide / w * exp(-x * x); }
// a fold is a fine line at the bottom of a soft valley (the skin sinks in beside it), not a scratch: [the valley and the line in mm, the line alone: it is what looks darker]
vec2 crease(float x, float deep, float wide, float blur) { float thin = dent(x, 0.55 * deep, 0.8 * wide, blur); return vec2(thin + dent(x, 0.75 * deep, 3.2 * wide, blur), thin); }
// one fold: its place along the finger, how it curves, where it starts and ends across the finger, how deep; no two alike
vec2 fold(vec2 q, float at, float bow, float from, float to, float deep, float n, float blur) {
  float c = q.y, x = q.x - at * (1.0 - bow * c * c) + 0.028 * sin(4.3 * c + 2.9 * n) + 0.014 * sin(11.0 * c + 5.1 * n);
  return crease(x, deep * (0.8 + 0.2 * sin(6.0 * c + 3.7 * n)), 0.058, blur) * smoothstep(from - 0.18, from + 0.18, c) * (1.0 - smoothstep(to - 0.18, to + 0.18, c));
}
// The lines of a palm: q is [to the thumb side, to the fingers from the wrist crease] in hand widths; where they usually run, by eye, not measured
vec2 line(float off, float slope, float along, float from, float to, float deep, float blur) {
  return crease(off / sqrt(1.0 + slope * slope) + 0.003 * sin(38.0 * along) + 0.0015 * sin(95.0 * along), deep, 0.0075, blur) * smoothstep(from, from + 0.12, along) * (1.0 - smoothstep(to - 0.2, to, along));
}
vec2 palmLines(vec2 q, float blur) {
  float u = q.x, v = q.y, s, t; vec2 d;
  s = clamp((u + 0.52) / 0.66, 0.0, 1.0); d = line(v - 0.86 + 0.03 * s - 0.20 * s * s * s, (0.60 * s * s - 0.03) / 0.66, u, -0.52, 0.15, 0.30, blur);               // under the fingers, up between index and middle
  s = clamp((0.41 - u) / 0.77, 0.0, 1.0); d += line(v - 0.865 + 0.05 * s + 0.22 * s * s, (0.05 + 0.44 * s) / 0.77, -u, -0.43, 0.38, 0.27, blur);                    // across the middle
  t = clamp((0.865 - v) / 0.77, 0.0, 1.0); d += line(u - 0.41 + 0.36 * (1.0 - exp(-4.5 * t)), 2.1 * exp(-4.5 * t), -v, -0.87, -0.10, 0.32, blur);                      // round the thumb's muscle
  d += line(v - 0.02 * u * u, 0.0, u, -0.36, 0.36, 0.24, blur) + line(v + 0.055 - 0.03 * u, 0.0, u, -0.30, 0.27, 0.14, blur);                                       // the wrist: the first one is where the hand length starts
  return d;
}
// The nail: how far outside its edge (0 there, -1 in its middle); rounder at its root than at its free end
float nail(vec2 q) { return pow(pow(abs(q.x / 0.85), q.x < 0.0 ? 2.5 : 3.6) + pow(abs(q.y / 0.79), 3.0), 0.36) - 1.0; }
// It is a plate that grows out of the skin: sunk at its root and sides, with a soft wall of skin round it, and lying on top of the flesh at its free end
vec2 nailEdge(vec2 q, float blur) {
  float e = nail(q), b = 0.03 + blur, root = 1.0 - smoothstep(0.30, 0.62, q.x), in1 = 1.0 - smoothstep(-b, b, e);
  return vec2(root * (0.30 * in1 - 0.17 * exp(-pow((e - 0.13) / 0.13, 2.0))) - 0.22 * (1.0 - root) * in1, root * dent(e, 0.14, 0.05, blur));
}
vec2 foldBoth(vec4 f, float blur) {
  float id = floor(f.z + 0.5), kind = mod(id, 8.0), s = 0.13 * sin(2.6 * id); vec2 q = f.xy, d = vec2(0.0);
  if (kind < 0.5)                                              // back: knuckle, faint
    d = fold(q, -0.30, 0.3, -0.60, 0.45 + s, 0.07, id, blur) + fold(q, 0.0, 0.2, -0.70 + s, 0.70, 0.09, id + 1.0, blur) + fold(q, 0.33, 0.3, -0.45 + s, 0.65, 0.07, id + 2.0, blur);
  else if (kind < 1.5)                                         // back: middle joint, an oval of folds
    d = fold(q, -0.60, 0.55, -0.45, 0.50 + s, 0.11, id, blur) + fold(q, -0.36, 0.45, -0.70 + s, 0.72, 0.20, id + 1.0, blur) + fold(q, -0.13, 0.2, -0.78, 0.35 + s, 0.27, id + 2.0, blur)
      + fold(q, 0.03, 0.0, -0.30 + s, 0.80, 0.27, id + 3.0, blur) + fold(q, 0.25, 0.4, -0.74, 0.70 - s, 0.22, id + 4.0, blur) + fold(q, 0.52, 0.55, -0.50 - s, 0.52, 0.12, id + 5.0, blur);
  else if (kind < 2.5)                                         // back: end joint
    d = fold(q, -0.24, 0.35, -0.62, 0.50 + s, 0.11, id, blur) + fold(q, 0.0, 0.1, -0.72, 0.72, 0.18, id + 1.0, blur) + fold(q, 0.21, 0.35, -0.40 + s, 0.62, 0.10, id + 2.0, blur);
  else if (kind < 3.5)                                         // palm side: right across the finger, two close together at the middle joint
    d = fold(q, -0.10, 0.6, -2.0, 2.0, 0.25, id, blur) + fold(q, 0.15 + 0.3 * s, -0.3, -0.75 + s, 2.0, 0.16, id + 1.0, blur);
  else if (kind < 4.5) d = fold(q, 0.0, 0.0, -2.0, 2.0, 0.22, id, blur);
  else if (kind < 5.5) d = fold(q, -0.10, 0.4, -2.0, 0.7 + s, 0.17, id, blur) + fold(q, 0.12, -0.4, -2.0, 2.0, 0.20, id + 1.0, blur);
  else if (kind < 6.5) d = palmLines(q, blur);
  else d = nailEdge(q, blur);
  return d * f.w * (1.0 - step(0.01, fwidth(vFold.z)));        // a triangle between two different folds has neither
}
float foldDepth(vec4 f, float blur) { return foldBoth(f, blur).x; }`;
skin.material.onBeforeCompile = m => {
  m.vertexShader = m.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 folds; attribute float open; varying vec4 vFold; varying float vOpen, vAlong;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFold = folds; vOpen = open; vAlong = position.z;');
  m.fragmentShader = m.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vOpen, vAlong;' + FOLDS)
    .replace('#include <color_fragment>', `#include <color_fragment>
      float blur = 0.7 * (mod(floor(vFold.z + 0.5), 8.0) > 5.5 ? max(fwidth(vFold.x), fwidth(vFold.y)) : fwidth(vFold.x)), deep = foldDepth(vFold, blur), ink = foldBoth(vFold, blur).y, kind = mod(floor(vFold.z + 0.5), 8.0), back = 1.0 - step(2.5, kind), plate = step(6.5, kind) * (1.0 - smoothstep(-0.03, 0.03, nail(vFold.xy))) * vFold.w;
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.94, 0.82, 0.78), 0.45 * back * vFold.w * exp(-2.5 * dot(vFold.xy, vFold.xy)));    // a joint is a little redder
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.45, 0.39), min(1.0, (2.4 - 0.9 * back) * ink));
      diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(1.08, 1.02, 1.04), vec3(1.14, 1.28, 1.42), smoothstep(0.60, 0.68, vFold.x + 0.14 * vFold.y * vFold.y)), plate);
      diffuseColor.rgb *= mix(vec3(0.60, 0.40, 0.33), vec3(1.0), smoothstep(0.0, 0.85, vOpen));      // little light gets between the fingers`)
    // the arm fades out instead of ending in a cut
    .replace('#include <alphatest_fragment>', `diffuseColor.a *= smoothstep(-42.0, -20.0, vAlong);
      if (diffuseColor.a < 0.01) discard;`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.32, plate);`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { // the slope of the folds, as in three.js's bump maps
        vec3 at = -vViewPosition, sx = dFdx(at), sy = dFdy(at), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection;
        vec2 dh = vec2(foldDepth(vFold + dFdx(vFold), blur), foldDepth(vFold + dFdy(vFold), blur)) - deep;
        normal = normalize(abs(det) * normal + sign(det) * (dh.x * r1 + dh.y * r2)); }`);
};
}

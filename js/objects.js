// The objects on the landing page. Each one is a scene that writes, per pixel:
//   r = light, g = which part this is (for outlines), b = highlight, a = coverage
// js/ascii.js turns that into characters.
import * as THREE from 'three';
import { RAMP, CROSS, DOTS, TERMINAL } from './ascii.js';

/* ---------- extruded meshes: the </> mark and the wordmark ---------- */

function polygon(points, holes = []) {
  const s = new THREE.Shape(points.map((p) => new THREE.Vector2(...p)));
  s.holes = holes.map((h) => new THREE.Path(h.map((p) => new THREE.Vector2(...p))));
  return s;
}

function meshMaterial(fragment) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    blending: THREE.NoBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      out vec3 vNormal, vFace, vWorld, vLocal;
      void main() {
        vLocal = position;
        vFace = normal;
        vNormal = mat3(modelMatrix) * normal;
        vWorld = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
      }`,
    fragmentShader: `
      precision highp float;
      in vec3 vNormal, vFace, vWorld, vLocal;
      uniform float uTime;
      out vec4 result;
      void main() {
        vec3 n = normalize(vNormal), v = normalize(cameraPosition - vWorld);
        ${fragment}
      }`,
  });
}

function mark() {
  const left = [[-1.0, 1.3], [-2.6, 0], [-1.0, -1.3], [-1.0, -0.66], [-1.81, 0], [-1.0, 0.66]];
  const right = left.map(([x, y]) => [-x, y]).reverse();
  const slash = [[-0.5, -1.3], [0.0, -1.3], [0.5, 1.3], [0.0, 1.3]];
  const geometry = new THREE.ExtrudeGeometry([left, slash, right].map((p) => polygon(p)), {
    depth: 0.5, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2,
  });
  geometry.center();
  const mesh = new THREE.Mesh(geometry, meshMaterial(`
    float key = max(0., dot(n, normalize(vec3(3., 4., 6.))));
    float fill = max(0., dot(n, normalize(vec3(-5., -3., 2.))));
    float shine = pow(max(0., dot(reflect(-v, n), normalize(vec3(3., 4., 6.)))), 24.);
    result = vec4(min(1., .12 + key * .82 + fill * .3 + shine * .4), 1., 0., 1.);
  `));
  return single(mesh, {
    style: RAMP,
    cell: [6, 10],
    dark: { soft: '#f2f2f2', strong: '#f2f2f2' },
    light: { soft: '#1a1a1c', strong: '#1a1a1c' },
  });
}

// Block letters on a w × h box with stroke t, cut with straight edges so they
// land cleanly on the character grid.
const LETTERS = {
  W(w, h, t) {
    const a = 0.16 * w, b = a + t * 0.95, top = 0.86 * h;
    const slope = a / h; // of the outer strokes
    const inner = (0.5 * w - b) / (0.5 * h); // of the middle strokes
    const y = (0.5 * w - t * 0.42 - (top / 1) * inner - t - slope * h) / (-slope - inner);
    const vx = t + slope * (h - y);
    return polygon([
      [0, h], [a, 0], [b, 0], [0.5 * w, 0.5 * h], [w - b, 0], [w - a, 0], [w, h],
      [w - t, h], [w - vx, y], [0.5 * w + t * 0.42, top], [0.5 * w - t * 0.42, top], [vx, y], [t, h],
    ]);
  },
  E(w, h, t) {
    const m = h * 0.52, s = t * 0.86;
    return polygon([
      [0, 0], [w, 0], [w, s], [t, s], [t, m - s / 2], [0.84 * w, m - s / 2], [0.84 * w, m + s / 2],
      [t, m + s / 2], [t, h - s], [w, h - s], [w, h], [0, h],
    ]);
  },
  B(w, h, t) {
    const m = h * 0.52, s = t * 0.86, c = t * 0.55;
    return polygon([
      [0, 0], [w - c, 0], [w, c], [w, m - c], [w - c * 0.8, m], [w - 0.06 * w, m + c * 0.8],
      [w - 0.06 * w, h - c], [w - 0.06 * w - c, h], [0, h],
    ], [
      [[t, s], [w - t, s], [w - t, m - s / 2], [t, m - s / 2]],
      [[t, m + s / 2], [w - t, m + s / 2], [w - t, h - s], [t, h - s]],
    ]);
  },
  M(w, h, t) {
    return polygon([
      [0, 0], [0, h], [t * 1.05, h], [w / 2, h * 0.5], [w - t * 1.05, h], [w, h], [w, 0], [w - t, 0],
      [w - t, h * 0.56], [w / 2, h * 0.12], [t, h * 0.56], [t, 0],
    ]);
  },
  A(w, h, t) {
    const slope = (w / 2 - 0.55 * t) / h, edge = (y) => 1.05 * t + slope * y;
    const y0 = 0.17 * h, y1 = y0 + 0.72 * t, tip = (w / 2 - 1.05 * t) / slope;
    return polygon([
      [0, 0], [w / 2 - 0.55 * t, h], [w / 2 + 0.55 * t, h], [w, 0], [w - 1.05 * t, 0],
      [w - edge(y0), y0], [edge(y0), y0], [1.05 * t, 0],
    ], [[[edge(y1), y1], [w - edge(y1), y1], [w / 2, tip]]]);
  },
  K(w, h, t) {
    return polygon([
      [0, 0], [0, h], [t, h], [t, 0.62 * h], [w - 1.25 * t, h], [w, h], [0.52 * w, 0.54 * h], [w, 0],
      [w - 1.25 * t, 0], [0.33 * w, 0.4 * h], [t, 0.3 * h], [t, 0],
    ]);
  },
  R(w, h, t) {
    const c = t * 0.6, y = 0.36 * h, s = t * 0.86;
    return polygon([
      [0, 0], [0, h], [w - c, h], [w, h - c], [w, y + c], [w - c, y], [w, 0], [w - 1.2 * t, 0],
      [w - c - 1.1 * t, y], [t, y], [t, 0],
    ], [[[t, y + s], [w - t, y + s], [w - t, h - s], [t, h - s]]]);
  },
};

function wordmark() {
  const group = new THREE.Group();
  const line = (word, widths, h, t, gap, bottom) => {
    const total = widths.reduce((a, b) => a + b, 0) + gap * (word.length - 1);
    let x = -total / 2;
    [...word].forEach((letter, i) => {
      const geometry = new THREE.ExtrudeGeometry(LETTERS[letter](widths[i], h, t), {
        depth: 0.55, bevelEnabled: false,
      });
      geometry.translate(x, 0, -0.275);
      x += widths[i] + gap;
      // Light runs down each line, so letters fade from words to dots.
      const mesh = new THREE.Mesh(geometry, meshMaterial(`
        float y = vLocal.y / ${h.toFixed(3)};
        bool front = abs(vFace.z) > .5;
        float sweep = exp(-pow((vWorld.x + vWorld.y * .5 - mod(uTime * 2.6, 14.) + 5.) * 1.1, 2.));
        float lit = front ? smoothstep(-.25, .62, y) * .8 : .1 + .12 * y;
        result = vec4(lit + sweep * .5, front ? 1. : .45, sweep * .8 * float(front), 1.);
      `));
      mesh.position.y = bottom;
      group.add(mesh);
    });
  };
  line('WEB', [2.05, 1.35, 1.45], 1.72, 0.44, 0.19, 0.12);
  line('MAKER', [1.18, 1.12, 0.98, 0.8, 0.96], 1.36, 0.3, 0.17, -1.62);
  group.scale.setScalar(0.96);
  return single(group, {
    style: TERMINAL,
    cell: [8, 10],
    seconds: 6.4,
    dark: { soft: '#1f9d6b', strong: '#4dffb0', hot: '#d9fff0', glow: 0.5 },
    light: { soft: '#4fae88', strong: '#00784c', hot: '#003d27' },
  });
}

function single(object3d, look) {
  const scene = new THREE.Scene();
  scene.add(object3d);
  return {
    ...look,
    scene,
    pose(yaw, tiltX, tiltY, lift, time) {
      object3d.rotation.set(tiltX, yaw + tiltY, 0);
      object3d.position.y = lift;
      object3d.traverse((o) => o.material && (o.material.uniforms.uTime.value = time));
    },
  };
}

/* ---------- sculpted objects, ray-marched in a shader ---------- */

const COMMON = `
precision highp float;
uniform mat4 uFromClip, uToLocal;
uniform vec3 uEye;
uniform vec2 uSize, uLook;
uniform float uTime, uYaw;
uniform bool uDark;
out vec4 result;

mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.) / k;
  return min(a, b) - h * h * k * .25;
}
float smax(float a, float b, float k) { return -smin(-a, -b, k); }
float ellipsoid(vec3 p, vec3 r) {
  float k0 = length(p / r), k1 = length(p / (r * r));
  return k0 * (k0 - 1.) / k1;
}
float capsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.)) - r;
}
float box(vec3 p, vec3 b, float r) {
  vec3 q = abs(p) - b + r;
  return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r;
}
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
vec4 render(vec3 ro, vec3 rd);
void main() {
  vec2 ndc = gl_FragCoord.xy / uSize * 2. - 1.;
  vec4 far = uFromClip * vec4(ndc, 1., 1.);
  vec3 rd = normalize(far.xyz / far.w - uEye);
  result = render((uToLocal * vec4(uEye, 1.)).xyz, mat3(uToLocal) * rd);
}`;

const MARCH = `
bool march(vec3 ro, vec3 rd, out vec3 p) {
  float t = 4.;
  for (int i = 0; i < 90; i++) {
    p = ro + rd * t;
    float d = map(p).x;
    if (d < .002) return true;
    t += d * .85;
    if (t > 14.) break;
  }
  return false;
}
vec3 slope(vec3 p) {
  vec2 e = vec2(.004, -.004);
  return normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x
    + e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x);
}`;

function sculpted(fragment, look, spinInShader = false) {
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: COMMON + fragment,
    blending: THREE.NoBlending,
    depthTest: false,
    uniforms: {
      uFromClip: { value: new THREE.Matrix4() },
      uToLocal: { value: new THREE.Matrix4() },
      uEye: { value: new THREE.Vector3() },
      uSize: { value: new THREE.Vector2() },
      uLook: { value: new THREE.Vector2() },
      uTime: { value: 0 },
      uYaw: { value: 0 },
      uDark: { value: true },
    },
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const u = material.uniforms;
  quad.onBeforeRender = (renderer, _scene, camera) => {
    renderer.getCurrentViewport(viewport);
    u.uSize.value.set(viewport.z, viewport.w);
    u.uFromClip.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    u.uEye.value.copy(camera.position);
  };
  const viewport = new THREE.Vector4();
  const scene = new THREE.Scene();
  scene.add(quad);
  const body = new THREE.Object3D();
  return {
    ...look,
    scene,
    pose(yaw, tiltX, tiltY, lift, time, pointer, dark) {
      body.rotation.set(tiltX, (spinInShader ? 0 : yaw) + tiltY, 0);
      body.position.y = lift;
      body.updateMatrix();
      u.uToLocal.value.copy(body.matrix).invert();
      u.uYaw.value = yaw;
      u.uTime.value = time;
      u.uLook.value.set(pointer.x, -pointer.y);
      u.uDark.value = dark;
    },
  };
}

// Two in-ear buds, each turning on its own stem.
const EARBUDS = `
// Returns distance and part: 1 shell, 2 silicone tip, 3 mesh and vents.
vec2 bud(vec3 p) {
  float head = ellipsoid(p - vec3(0., .66, 0.), vec3(.70, .60, .62));
  float stem = capsule(p, vec3(-.16, .55, -.24), vec3(-.10, -1.28, -.16), .225);
  stem = max(stem, -(p.y + 1.42));
  float shell = smin(head, stem, .16);
  // Tip: a soft dome on a short neck, set off by a groove.
  vec3 q = p - vec3(.36, .70, .30);
  q.xz *= turn(-.72);
  q.xy *= turn(.12);
  float neck = capsule(q, vec3(0.), vec3(.30, 0., 0.), .28);
  shell = smin(shell, neck, .10);
  float tip = smax(ellipsoid(q - vec3(.40, 0., 0.), vec3(.40, .50, .48)), .20 - q.x, .08);
  vec2 d = vec2(shell, 1.);
  if (tip < d.x) d = vec2(tip, q.x > .5 && length(q.yz) < .19 ? 3. : 2.);
  return d;
}
vec3 local(vec3 p, bool second) {
  if (second) {
    p -= vec3(1.28, .62, 0.);
    p.xy *= turn(.10);
    p.xz *= turn(-(uYaw + .06));
    p.x = -p.x;
  } else {
    p -= vec3(-1.22, -.52, 0.);
    p.xy *= turn(-.26);
    p.xz *= turn(-(uYaw - .12));
  }
  return p / 1.2;
}
vec2 map(vec3 p) {
  vec2 a = bud(local(p, false)), b = bud(local(p, true));
  return (a.x < b.x ? a : b) * vec2(1.2, 1.);
}
${MARCH}
vec4 render(vec3 ro, vec3 rd) {
  vec3 p;
  if (!march(ro, rd, p)) return vec4(0.);
  vec3 n = slope(p), r = reflect(rd, n);
  float part = map(p).y;
  float facing = max(0., -dot(n, rd));
  vec3 q = local(p, bud(local(p, true)).x < bud(local(p, false)).x);

  // A glossy shell mirrors a studio: bright walls, dark flags, one softbox.
  float tone = 1.;
  if (part < 1.5) {
    float flag = sin(r.x * 2.7 + r.y * 2.0 - r.z * .6 + .9 + .35 * sin(r.y * 5.));
    if (flag > .30) tone = 0.;
    if (facing < .40 && n.x - n.y * .5 > .0) tone = 0.;
    // The seam above the charging contact, and the vent
    if (abs(q.y + 1.0) < .035) tone = 0.;
    if (length((q.xy - vec2(-.20, .98)) * vec2(1., 1.8)) < .16 && q.z > .2) tone = 0.;
  } else if (part < 2.5) {
    if (facing < .5 && n.x - n.y * .5 > -.1) tone = 0.;
    if (sin(r.x * 2.4 + r.y * 2.2 + 1.9) > .55) tone = 0.;
  } else tone = 0.;
  float glint = step(.945, dot(r, normalize(vec3(-.42, .66, .62))));
  return vec4(clamp(tone, 0., 1.), part * .3, glint * step(part, 2.5), 1.);
}`;

// An eye that follows the pointer and blinks. The lids are a drawing wrapped
// over a dome; the eyeball behind them is a separate, deeper surface.
const EYE = `
float hit(vec3 ro, vec3 rd, vec3 c, vec3 r) {
  vec3 o = (ro - c) / r, d = rd / r;
  float a = dot(d, d), b = dot(o, d), k = b * b - a * (dot(o, o) - 1.);
  return k < 0. ? -1. : (-b - sqrt(k)) / a;
}
float upper(float x) {
  float s = (x - .22) / 1.95;
  return -.42 + 1.12 * pow(max(0., 1. - pow(abs(s), 2.2)), .85) - s * .10;
}
float lower(float x) {
  float s = (x - .22) / 1.95;
  return -.42 - .62 * max(0., 1. - s * s) - s * .10;
}
float blink() {
  float t = mod(uTime + 1.2, 3.7);
  return smoothstep(0., .09, t) * smoothstep(.30, .13, t);
}
// Light on the iris and white of the eye, p relative to the pupil.
float ball(vec3 at, vec2 pupil, float lid) {
  vec2 p = at.xy - pupil;
  float r = length(p), a = atan(p.y, p.x);
  float white = 1. - .30 * smoothstep(1.05, 1.9, abs(at.x - .2)) - .42 * smoothstep(.30, .0, lid);
  float fibre = noise(vec2(a * 9., r * 3.)) * .6 + noise(vec2(a * 22., r * 5.)) * .4;
  float iris = .20 + .62 * fibre * smoothstep(.30, .55, r);
  iris += .30 * smoothstep(.1, -.55, p.y) * smoothstep(.28, .5, r); // light pools low
  iris *= 1. - .85 * smoothstep(.56, .72, r); // dark outer ring
  iris *= smoothstep(.10, .85, lid); // shade from the lid
  float light = mix(iris, white, smoothstep(.76, .80, r));
  light = mix(.0, light, smoothstep(.36, .40, r));
  float window = length((p - vec2(.20, .30)) * vec2(1., 1.1));
  light = max(light, smoothstep(.17, .14, window));
  light = max(light, .8 * smoothstep(.08, .05, length(p - vec2(-.24, -.26))));
  return light;
}
vec4 render(vec3 ro, vec3 rd) {
  float t = hit(ro, rd, vec3(.0, .05, -.25), vec3(2.75, 1.75, 1.12));
  if (t < 0.) return vec4(0.);
  vec3 p = ro + rd * t;
  if (p.z < -.25) return vec4(0.);
  float x = p.x, y = p.y, s = (x - .22) / 1.95;
  bool open_ = abs(s) < 1.;
  float up = upper(x), lo = lower(x);
  float top = mix(up, lo + .06, blink());

  // Through the opening: the eyeball
  if (open_ && y < top && y > lo) {
    float e = hit(ro, rd, vec3(.15, -.12, -.50), vec3(2.25, 1.55, 1.18));
    vec3 q = ro + rd * e;
    vec2 pupil = vec2(.24, -.06) + uLook * vec2(.75, .45);
    float lid = min(top - y, 1.);
    float light = ball(q, pupil, lid);
    light = mix(.55, light, smoothstep(.0, .07, y - lo)); // wet lower rim
    return vec4(light, .5, 0., 1.);
  }

  // The skin around it
  float light = 1., alpha = 0.;
  float edge = open_ ? top : -.42 - s * .10;
  float above = y - edge, left = smoothstep(.5, -1.1, s);

  // Lash line, heavy towards the outer corner, sweeping past it
  float thick = .15 + .40 * left * smoothstep(-1.35, -.75, s) + .05 * smoothstep(-.2, .3, s) * smoothstep(1., .4, s);
  float wing = -.42 + (-s - 1.) * -.10;
  float lash = open_ ? smoothstep(thick, thick * .55, above) * step(0., above)
    : s < 0. ? smoothstep(.24, .05, abs(y - wing - .02) + (-s - 1.) * .55) : smoothstep(.10, .02, abs(y - edge) + (s - 1.) * .3);

  // Crease above the lid
  float c = (x - .30) / 2.35;
  float crease = -.35 + 1.62 * pow(max(0., 1. - pow(abs(c), 2.1)), .78) - c * .02;
  float fromCrease = y - crease;
  bool lidSkin = fromCrease < 0. && above > 0.;
  float line_ = smoothstep(.10, .02, abs(fromCrease)) * step(abs(c), 1.);

  // Lashes: strokes fanning up over the lid, denser outside
  float fan = (x + above * (.55 - .5 * s)) * 9.;
  float hair = smoothstep(.45, .75, noise(vec2(fan, 3.))) * smoothstep(.62, .1, above - thick * .5);
  float ends = smoothstep(1., .72, c); // the lid melts away at the inner corner
  if (lidSkin) {
    light = .93 - .55 * hair * (.35 + .65 * left) - .22 * smoothstep(-.28, 0., fromCrease);
    light -= .5 * left * smoothstep(.9, .2, above);
    alpha = ends;
  }
  if (fromCrease >= 0. && abs(c) < 1.04) {
    float fade = .30 + .10 * left;
    light = .52 + .3 * smoothstep(0., fade, fromCrease);
    alpha = smoothstep(fade * 1.25, .0, fromCrease) * smoothstep(1.04, .8, abs(c));
  }
  // Under-eye: soft shadow and short lower lashes
  float below = (open_ ? lo : edge) - y;
  if (below > 0. && !(lidSkin && !open_)) {
    float reach = .34 + .16 * left;
    float strokes = noise(vec2((x - below * (.2 - .6 * s)) * 10., 9.));
    light = .95 - .75 * strokes * smoothstep(.02, .12, below) * smoothstep(1.15, .3, abs(s + .25));
    light -= .3 * left;
    alpha = smoothstep(reach, .0, below) * smoothstep(1.18, .75, abs(s));
  }
  // Upper lashes: tapered strokes sweeping up and out from the lash line
  float curl = x + above * (.95 * -s + .18) ;
  float id = floor(curl * 7.), at = fract(curl * 7.) - .5;
  float len = (.34 + .30 * hash(vec2(id, 4.))) * (.55 + .75 * left) * step(abs((id + .5) / 7. - .22), 1.9);
  float along = (above - thick * .5) / len;
  if (above > 0. && along < 1. && along > 0.) lash = max(lash, smoothstep(.12, -.05, abs(at + .12) - .30 * (1. - along)));
  light = mix(light, .02, line_ * .95 * smoothstep(1., .60, abs(c - .04)));
  light = mix(light, .0, lash);
  alpha = max(alpha, max(lash, line_ * smoothstep(1., .60, abs(c - .04))));
  if (alpha <= 0.) return vec4(0.);
  // Feathered skin fades into the page rather than ending at an edge.
  light = uDark ? light * alpha : mix(1., light, alpha);
  return vec4(clamp(light, 0., 1.), .9, 0., 1.);
}`;

const GLASSES = `
float lens2(vec2 p) {
  p -= vec2(1.24, -.14);
  p.x -= (p.y) * .05;
  float w = mix(.80, 1.03, smoothstep(-.85, .55, p.y));
  vec2 q = abs(p) - vec2(w, .70) + .30;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .30;
}
// 1 lens, 2 frame, 3 temple
vec2 map(vec3 p) {
  vec3 q = vec3(abs(p.x), p.y, p.z);
  float arm = box(q - vec3(2.42 - (q.z + 1.) * -.02, .44, -1.20), vec3(.065, .13, 1.45), .05);
  float ear = capsule(q, vec3(2.38, .42, -2.55), vec3(2.30, -.18, -3.15), .115);
  arm = smin(arm, ear, .15);
  q.z += q.x * q.x * .075;
  float l = lens2(q.xy);
  float front = max(abs(l) - .085, abs(q.z - .02) - .11);
  float brow = box(q - vec3(1.22, .62, .06), vec3(1.26, .11, .13), .05);
  float bridge = box(q - vec3(0., .36, .04), vec3(.34, .10, .11), .05);
  float frame = min(min(front, brow), bridge);
  float glass = max(l + .02, abs(q.z) - .03);
  vec2 d = vec2(glass, 1.);
  if (frame < d.x) d = vec2(frame, 2.);
  if (arm < d.x) d = vec2(arm, 3.);
  return d * vec2(.8, 1.);
}
${MARCH}
vec4 render(vec3 ro, vec3 rd) {
  ro = ro * 1.12 + vec3(0., .05, -1.45); // turn about the middle of the arms
  vec3 p;
  if (!march(ro, rd, p)) return vec4(0.);
  vec3 n = slope(p), r = reflect(rd, n);
  float part = map(p).y;
  if (part < 1.5) {
    // Lenses darken upwards, with a glare that slides as they turn.
    float tone = mix(.68, .10, smoothstep(-.80, .46, p.y));
    float glare = smoothstep(.16, .06, abs(fract(p.x * .22 + p.y * .20 + uYaw * .55 + .1) - .5));
    return vec4(tone + glare * .42, .35, glare * .8, 1.);
  }
  float light = .35 + .5 * max(0., n.y) + .3 * max(0., n.z);
  return vec4(light, part < 2.5 ? 1. : .7, step(.94, r.y) * .6, 1.);
}`;

export const objects = [
  mark(),
  sculpted(EARBUDS, {
    style: CROSS,
    cell: [9, 9],
    dark: { soft: '#27407f', strong: '#4c80ff', hot: '#ffffff' },
    light: { soft: '#b9d1f0', strong: '#0b4dff' },
  }, true),
  sculpted(EYE, {
    style: DOTS,
    cell: [5, 5],
    dark: { soft: '#ececec', strong: '#ececec' },
    light: { soft: '#232323', strong: '#232323' },
  }),
  sculpted(GLASSES, {
    style: TERMINAL,
    cell: [8, 10],
    dark: { soft: '#1f9d6b', strong: '#4dffb0', hot: '#d9fff0', glow: 0.5 },
    light: { soft: '#4fae88', strong: '#00784c', hot: '#003d27' },
  }),
  wordmark(),
];

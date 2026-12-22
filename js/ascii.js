// Turns a 3D object into characters, entirely on the GPU, in three passes:
//   1. shape  – the object at a few samples per character: light, part, coverage
//   2. cells  – one texel per character: which glyph, how strong, is it visible
//   3. screen – draws the glyphs (and their glow) at full resolution
import * as THREE from 'three';

const SAMPLES = 3; // per character, in each direction
export const RAMP = 0, CROSS = 1, DOTS = 2, TERMINAL = 3;

const RAMP_CHARS = ' .:-+*=%@#';
const WORD = 'WEBMAKER#';
const TERMINAL_CHARS = WORD + '*+.|-/\\';

const quadVertex = `void main() { gl_Position = vec4(position.xy, 0., 1.); }`;

const cellFragment = `
precision highp float;
uniform sampler2D uShape;
uniform ivec2 uGrid;
uniform int uStyle;
uniform bool uDark;
uniform float uScatter, uSeed, uTime;
out vec4 cell; // glyph, strength, visibility, highlight

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031 + uSeed * .137);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec4 shape(ivec2 p) {
  if (any(lessThan(p, ivec2(0))) || any(greaterThanEqual(p, uGrid * ${SAMPLES}))) return vec4(0.);
  return texelFetch(uShape, p, 0);
}
// Which part of the object is here; 0 is empty space.
float part(ivec2 p) { vec4 s = shape(p); return s.a > .5 ? s.g : 0.; }

float bayer(ivec2 p) {
  int v = 0;
  for (int i = 0; i < 3; i++) {
    int x = (p.x >> i) & 1, y = (p.y >> i) & 1;
    v = v * 4 + ((x ^ y) * 2 + y);
  }
  return (float(v) + .5) / 64.;
}

void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  cell = vec4(0.);

  // Falling apart: clumps of characters slide away from home and blink out.
  ivec2 from = at;
  float gone = 0.;
  if (uScatter > 0.) {
    float unit = max(1., float(uGrid.x) / 90.);
    vec2 big = floor(vec2(at) / (5. * unit));
    float size = (hash(big) > .5 ? 3. : 1.6) * unit;
    vec2 clump = floor(vec2(at) / size);
    vec2 away = vec2(hash(clump + 7.3), hash(clump + 41.9)) - .5;
    from -= ivec2(round(away * 26. * unit * uScatter * uScatter));
    gone = hash(clump + 3.1) * .82 + hash(vec2(at)) * .18;
    if (gone < uScatter * .9) return;
  }

  float cover = 0., tone = 0., high = 0.;
  ivec2 base = from * ${SAMPLES};
  for (int y = 0; y < ${SAMPLES}; y++) for (int x = 0; x < ${SAMPLES}; x++) {
    vec4 s = shape(base + ivec2(x, y));
    cover += s.a; tone += s.r * s.a; high += s.b * s.a;
  }
  if (cover < .01) return;
  tone /= cover; high /= cover;
  cover /= ${SAMPLES * SAMPLES}.;

  if (uStyle == ${RAMP}) {
    if (cover < .3) return;
    float level = clamp(tone, 0., 1.) * min(1., cover * 1.3);
    cell = vec4(1. + floor(level * 8.99), 1., 1., 0.);
  }

  else if (uStyle == ${CROSS}) {
    if (cover < .45) return;
    // Light mode leaves the glints as bare paper, like a print.
    if (high > .5 && !uDark) return;
    cell = vec4(0., step(tone, .5), 1., step(.5, high));
  }

  else if (uStyle == ${DOTS}) {
    float ink = uDark ? tone : 1. - tone;
    if (ink * cover > bayer(from)) cell = vec4(0., 1., 1., 0.);
  }

  else {
    if (cover < .4) return;
    // Outlines: find the direction the parts change in, and lay a stroke along it.
    float xx = 0., yy = 0., xy = 0.;
    for (int y = 0; y < ${SAMPLES}; y++) for (int x = 0; x < ${SAMPLES}; x++) {
      ivec2 p = base + ivec2(x, y);
      float gx = part(p + ivec2(1, 0)) - part(p - ivec2(1, 0));
      float gy = part(p + ivec2(0, 1)) - part(p - ivec2(0, 1));
      xx += gx * gx; yy += gy * gy; xy += gx * gy;
    }
    float glyph, strength;
    if (xx + yy > .5) {
      float angle = .5 * atan(2. * xy, xx - yy); // across the line
      float a = abs(angle);
      glyph = a < .42 ? 12. : a > 1.15 ? 13. : angle > 0. ? 15. : 14.;
      strength = part(base + 1) > .5 ? 1. : .3; // front parts stand out
    } else {
      float level = tone + (hash(vec2(from)) - .5) * .1;
      int letter = int(mod(float(from.x) - float(from.y) * 2. + floor(uTime * 3.), 9.));
      glyph = level > .56 ? float(letter) : level > .4 ? 9. : level > .22 ? 10. : level > .06 ? 11. : -1.;
      strength = .5 + .5 * smoothstep(.0, .6, level);
      if (glyph < 0.) return;
    }
    cell = vec4(glyph, strength, 1., high);
  }
  cell.r /= 255.;
}`;

const screenFragment = `
precision highp float;
uniform sampler2D uCells, uAtlas;
uniform ivec2 uGrid, uCell;
uniform int uStyle;
uniform bool uDark;
uniform vec3 uSoft, uStrong, uHot;
uniform float uGlow;
out vec4 color; // premultiplied

void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  ivec2 at = px / uCell, in_ = px - at * uCell;
  vec4 cell = texelFetch(uCells, at, 0);
  float ink = 0.;

  if (cell.b > 0.) {
    if (uStyle == ${CROSS}) {
      vec2 p = (vec2(in_) + .5) / vec2(uCell) * 2. - 1.;
      vec2 q = abs(vec2(p.x + p.y, p.x - p.y)) * .7071;
      float aa = 1.6 / float(uCell.x);
      float bar = min(max(q.x - .30, q.y - 1.02), max(q.y - .30, q.x - 1.02));
      ink = smoothstep(aa, -aa, max(bar, max(abs(p.x), abs(p.y)) - .86));
    } else if (uStyle == ${DOTS}) {
      ivec2 gap = max(ivec2(1), uCell / 5);
      ink = float(all(greaterThanEqual(in_, gap)));
    } else {
      int glyph = int(cell.r * 255. + .5);
      ink = texelFetch(uAtlas, ivec2(glyph * uCell.x + in_.x, uCell.y - 1 - in_.y), 0).a;
    }
  }
  vec3 tint = mix(mix(uSoft, uStrong, cell.g), uHot, cell.a);
  color = vec4(tint, 1.) * ink;

  if (uGlow > 0.) {
    vec2 uv = gl_FragCoord.xy / vec2(uCell * uGrid), step_ = 1. / vec2(uGrid);
    float near = 0., far = 0., sum = 0.;
    for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) {
      vec2 o = vec2(x, y);
      float w = exp(-dot(o, o) * .18);
      vec4 n = texture(uCells, uv + o * step_ * .5);
      vec4 f = texture(uCells, uv + o * step_ * 1.7);
      near += n.b * n.g * w; far += f.b * f.g * w; sum += w;
    }
    float halo = (near * .55 + far * .45) / sum * uGlow;
    // A phosphor tube bleeds light and shows its scanlines.
    color += vec4(uStrong, .85) * halo * (1. - color.a);
    color *= .93 + .07 * sin(gl_FragCoord.y * 3.14159 / max(1., float(uCell.y) / 6.));
  }
}`;

function pass(fragmentShader, uniforms) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: quadVertex,
    fragmentShader,
    uniforms,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
  });
}

// Glyphs are drawn at the exact pixel size they appear, so they stay sharp.
function drawAtlas(chars, w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w * chars.length;
  canvas.height = h;
  const g = canvas.getContext('2d');
  g.font = `bold ${Math.min(h * 1.16, w * 1.75)}px ui-monospace, Menlo, Consolas, monospace`;
  g.textAlign = 'center';
  g.lineWidth = Math.max(1, Math.round(w * 0.2));
  const strokes = {
    '|': [0.5, 0.06, 0.5, 0.94],
    '-': [0.06, 0.5, 0.94, 0.5],
    '/': [0.1, 0.94, 0.9, 0.06],
    '\\': [0.1, 0.06, 0.9, 0.94],
  };
  [...chars].forEach((c, i) => {
    g.save();
    g.beginPath();
    g.rect(i * w, 0, w, h);
    g.clip();
    const line = chars === TERMINAL_CHARS && strokes[c];
    if (line) {
      g.beginPath();
      g.moveTo((i + line[0]) * w, line[1] * h);
      g.lineTo((i + line[2]) * w, line[3] * h);
      g.stroke();
    } else {
      const m = g.measureText(c);
      // Letters sit on a shared baseline; symbols are centred in their cell.
      const ref = /[A-Z]/.test(c) ? g.measureText('E') : m;
      const y = (h + ref.actualBoundingBoxAscent - ref.actualBoundingBoxDescent) / 2;
      g.fillText(c, (i + 0.5) * w, y);
    }
    g.restore();
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  return texture;
}

const rgb = (hex) => new THREE.Vector3(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));

export class AsciiRenderer {
  constructor(host) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false });
    this.renderer.setClearColor(0, 0);
    host.appendChild(this.renderer.domElement);

    const target = (filter) => new THREE.WebGLRenderTarget(1, 1, { minFilter: filter, magFilter: filter });
    this.shape = target(THREE.NearestFilter);
    this.cells = target(THREE.LinearFilter);
    this.cells.depthBuffer = false;

    const shared = {
      uGrid: { value: new THREE.Vector2() },
      uStyle: { value: 0 },
      uDark: { value: true },
    };
    this.cellPass = pass(cellFragment, {
      ...shared,
      uShape: { value: this.shape.texture },
      uScatter: { value: 0 },
      uSeed: { value: 0 },
      uTime: { value: 0 },
    });
    this.screenPass = pass(screenFragment, {
      ...shared,
      uCells: { value: this.cells.texture },
      uAtlas: { value: null },
      uCell: { value: new THREE.Vector2() },
      uSoft: { value: null },
      uStrong: { value: null },
      uHot: { value: null },
      uGlow: { value: 0 },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.cellPass);
    this.quad.frustumCulled = false;
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    this.camera.position.z = 8.5;
    this.layouts = new Map();
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, this.host.clientWidth);
    this.height = Math.max(1, this.host.clientHeight);
    // The canvas spills past its box so large objects aren't cut off; objects
    // are sized against the box itself.
    const box = this.host.parentElement;
    this.fit = Math.max(1, Math.min(box.clientWidth, box.clientHeight));
    this.scale = Math.min(1.5, Math.max(0.55, Math.min(box.clientWidth, box.clientHeight * 1.1) / 640));
    this.dpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height);
    this.layouts.forEach((l) => l.atlas?.dispose());
    this.layouts.clear();
  }

  // Character grid for one object: its own cell size, whole device pixels only.
  layout(object) {
    let l = this.layouts.get(object);
    if (!l) {
      const [w, h] = object.cell.map((v) => Math.max(2, Math.round(v * this.scale * this.dpr)));
      const chars = { [RAMP]: RAMP_CHARS, [TERMINAL]: TERMINAL_CHARS }[object.style];
      l = {
        w, h,
        cols: Math.ceil((this.width * this.dpr) / w),
        rows: Math.ceil((this.height * this.dpr) / h),
        atlas: chars ? drawAtlas(chars, w, h) : null,
      };
      this.layouts.set(object, l);
    }
    return l;
  }

  // Compile everything in the background, so no change-over stutters.
  prepare(objects) {
    this.renderer.setRenderTarget(this.shape);
    objects.forEach((o) => this.renderer.compileAsync(o.scene, this.camera));
    this.renderer.setRenderTarget(null);
  }

  render(object, { size = 1, scatter = 0, seed = 0, time = 0, dark = true }) {
    const { renderer, camera, quad, cellPass, screenPass } = this;
    const { w, h, cols, rows, atlas } = this.layout(object);
    this.shape.setSize(cols * SAMPLES, rows * SAMPLES);
    this.cells.setSize(cols, rows);

    // At size 1, a 5.9 × 5.9 area fits the box whatever its shape.
    camera.aspect = (cols * w) / (rows * h);
    const half = (2.95 * this.height) / this.fit / size;
    camera.fov = 2 * Math.atan(half / camera.position.z) * (180 / Math.PI);
    camera.updateProjectionMatrix();

    const s = screenPass.uniforms;
    s.uGrid.value.set(cols, rows);
    s.uStyle.value = object.style;
    s.uDark.value = dark;
    const look = dark ? object.dark : object.light;
    s.uSoft.value = rgb(look.soft);
    s.uStrong.value = rgb(look.strong);
    s.uHot.value = rgb(look.hot || look.strong);
    s.uGlow.value = look.glow || 0;
    s.uCell.value.set(w, h);
    s.uAtlas.value = atlas;
    const c = cellPass.uniforms;
    c.uScatter.value = scatter;
    c.uSeed.value = seed;
    c.uTime.value = time;

    renderer.setRenderTarget(this.shape);
    renderer.render(object.scene, camera);
    renderer.setRenderTarget(this.cells);
    quad.material = cellPass;
    renderer.render(quad, camera);
    renderer.setRenderTarget(null);
    quad.material = screenPass;
    renderer.render(quad, camera);
  }
}

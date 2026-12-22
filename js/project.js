// The shape of a project, and the cleaning every project goes through before it is used.
// Project files can come from other people, and this origin stores the Claude API key,
// so nothing from a file may reach the page as markup, a script URL or raw CSS.
import { VIEWS, ANIMATIONS, HOVERS } from './render.js';
import { STACKS } from './agent.js';

export const uid = () => Math.random().toString(36).slice(2, 10);

export const newPage = (name) => ({
  id: uid(),
  name,
  url: '',
  notes: '',
  web: { screens: 1, elements: [] },
  mobile: { screens: 1, elements: [] },
});

const DEFAULTS = {
  setupDone: false,
  description: '',
  style: '',
  colors: ['#111111', '#34c759', '#ffffff'],
  defaultFont: 'Inter',
  ai: true,
  stack: 'html',
};

const str = (v, fallback = '') => (typeof v === 'string' ? v : fallback);
const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const color = (v, fallback = '#111111') => (/^#[0-9a-f]{3,8}$/i.test(v) ? v : fallback);
const id = (v) => (/^[\w-]+$/.test(v) ? String(v) : uid());
const oneOf = (options, v, fallback) => (Object.hasOwn(options, v) ? v : fallback);
const fontName = (v) => str(v).replace(/["\\<>{};\n]/g, '');

// Returns a safe copy of an element, or null if it can't be used.
export function cleanElement(el) {
  if (!el || typeof el !== 'object') return null;
  const out = { id: id(el.id), type: el.type, x: num(el.x, 0), y: num(el.y, 0) };

  if (el.type === 'comment') return { ...out, text: str(el.text), resolved: !!el.resolved };

  if (el.type === 'image') {
    if (!/^data:image\/[\w.+-]+;base64,/.test(el.src)) return null;
    Object.assign(out, {
      name: str(el.name),
      src: el.src,
      role: el.role === 'reference' ? 'reference' : 'asset',
      w: Math.max(1, num(el.w, 100)),
      h: Math.max(1, num(el.h, 100)),
    });
  } else if (el.type === 'text') {
    Object.assign(out, {
      text: str(el.text),
      w: num(el.w, null),
      fontSize: num(el.fontSize, 24),
      color: color(el.color),
      fontFamily: fontName(el.fontFamily),
      fontWeight: num(el.fontWeight, 500),
      italic: !!el.italic,
      align: ['left', 'center', 'right'].includes(el.align) ? el.align : 'left',
      lineHeight: num(el.lineHeight, 1.25),
    });
  } else if (el.type === 'path') {
    const points = (Array.isArray(el.points) ? el.points : [])
      .filter(Array.isArray)
      .map(([x, y]) => [num(x, 0), num(y, 0)]);
    if (points.length < 2) return null;
    Object.assign(out, {
      points,
      w: Math.max(1, num(el.w, 1)),
      h: Math.max(1, num(el.h, 1)),
      color: color(el.color),
      stroke: num(el.stroke, 4),
    });
  } else return null;

  if (el.behavior) {
    out.behavior = {
      animation: oneOf(ANIMATIONS, el.behavior.animation, 'none'),
      hover: oneOf(HOVERS, el.behavior.hover, 'none'),
      link: str(el.behavior.link),
      notes: str(el.behavior.notes),
    };
  }
  return out;
}

const cleanView = (view) => ({
  screens: Math.min(50, Math.max(1, Math.round(num(view?.screens, 1)))),
  elements: (Array.isArray(view?.elements) ? view.elements : [])
    .map(cleanElement)
    // A text box or comment left empty (e.g. the tab closed mid-edit) is invisible noise.
    .filter((e) => e && (!['text', 'comment'].includes(e.type) || e.text.trim())),
});

// Returns a safe, complete project, or null if this isn't a Webmaker project.
export function cleanProject(raw) {
  if (!Array.isArray(raw?.pages) || !raw.pages.length) return null;
  if (!raw.pages.every((p) => p?.web?.elements && p?.mobile?.elements)) return null;

  const s = { ...DEFAULTS, ...raw.settings };
  const project = {
    name: str(raw.name, 'Untitled project'),
    settings: {
      setupDone: !!s.setupDone,
      description: str(s.description),
      style: str(s.style),
      colors: (Array.isArray(s.colors) ? s.colors : DEFAULTS.colors).slice(0, 3).map((c) => color(c)),
      defaultFont: fontName(s.defaultFont) || DEFAULTS.defaultFont,
      ai: !!s.ai,
      stack: oneOf(STACKS, s.stack, 'html'),
    },
    fonts: (Array.isArray(raw.fonts) ? raw.fonts : [])
      .filter((f) => /^data:font\/\w+;base64,[A-Za-z0-9+/=]+$/.test(f?.src) && /^(ttf|otf|woff2?)$/.test(f.ext))
      .map((f) => ({ name: fontName(f.name), src: f.src, ext: f.ext })),
    pages: raw.pages.map((p) => ({
      id: id(p.id),
      name: str(p.name) || 'Page',
      url: /^https?:\/\//i.test(p.url) ? p.url : '',
      notes: str(p.notes),
      ...Object.fromEntries(Object.keys(VIEWS).map((v) => [v, cleanView(p[v])])),
    })),
  };
  if (typeof raw.build?.html === 'string') project.build = { html: raw.build.html, at: num(raw.build.at, Date.now()) };
  return project;
}

export const emptyProject = () => cleanProject({ name: 'Untitled project', pages: [newPage('Home')] });

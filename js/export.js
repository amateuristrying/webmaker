// Turns the project into a "kit" an AI can build from:
//   BRIEF.md            — every page, view, element, behaviour and comment
//   AGENTS.md/CLAUDE.md — instructions for coding agents (when AI features are on)
//   screens/            — one PNG per screen showing the layout
//   assets/             — the original images, and assets/fonts/ for uploaded fonts
// The same kit feeds the zip download and Build with Claude.
import { VIEWS, ANIMATIONS, HOVERS, renderElement } from './render.js';
import { agentInstructions, STACKS } from './agent.js';
import { embeddedFontCSS } from './fonts.js';

const JSZIP_URL = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm';
const HTML_TO_IMAGE_URL = 'https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/+esm';

export const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'untitled';
const base64Of = (dataUrl) => dataUrl.split(',')[1];

export async function prepareKit(project) {
  const { toCanvas } = await import(HTML_TO_IMAGE_URL);
  const s = project.settings || {};
  const ai = !!s.ai;
  const files = []; // { path, base64, src }
  const screens = []; // { path, base64 }
  const usedNames = new Set();
  const assetPaths = new Map(); // image data URL -> path

  const uniqueName = (base, ext) => {
    let name = `${base}.${ext}`;
    for (let n = 2; usedNames.has(name); n++) name = `${base}-${n}.${ext}`;
    usedNames.add(name);
    return name;
  };

  const assetPath = (el) => {
    if (assetPaths.has(el.src)) return assetPaths.get(el.src);
    const ext = (el.src.match(/^data:image\/(\w+)/)?.[1] || 'png').replace('jpeg', 'jpg');
    const path = `assets/${uniqueName(slug((el.name || 'image').replace(/\.\w+$/, '')), ext)}`;
    assetPaths.set(el.src, path);
    files.push({ path, base64: base64Of(el.src), src: el.src });
    return path;
  };

  const fontLines = [];
  for (const f of project.fonts || []) {
    const path = `assets/fonts/${slug(f.name)}.${f.ext || 'ttf'}`;
    files.push({ path, base64: base64Of(f.src), src: f.src });
    fontLines.push(`- ${f.name}: \`${path}\` (uploaded — load it with @font-face)`);
  }

  const lines = [
    `# ${project.name} — Webmaker brief`,
    '',
    'Build (or update) the website described below.',
    '',
    `- \`screens/\` has one PNG per screen showing where everything goes. Web screens are ${VIEWS.web.width}×${VIEWS.web.screen}px, mobile screens are ${VIEWS.mobile.width}×${VIEWS.mobile.screen}px.`,
    '- `assets/` has the original image files. Use these exact files — do not redraw or substitute them.',
    '- Text placed on the page is either copy to use or a note/instruction from the designer. Hand-drawn strokes are annotations (arrows, circles, layout hints).',
    '- Positions are CSS pixels from the top-left of the screen they are on, at the width given.',
    '- Numbered pins in the screens match the numbered comments listed under each view.',
    '- Pages that list an existing URL already exist: their screens show only the changes drawn on top of that live page.',
    '',
    '## Project',
    '',
  ];
  if (s.description) lines.push(`- What it is: ${s.description}`);
  if (s.style) lines.push(`- Look and feel: ${s.style}`);
  const colors = (s.colors || []).filter(Boolean);
  if (colors.length) lines.push(`- Brand colors: ${colors.join(', ')}`);
  if (s.defaultFont) lines.push(`- Main font: ${s.defaultFont}`);
  if (ai) lines.push(`- Build with: ${STACKS[s.stack] || STACKS.html}`);
  if (fontLines.length) lines.push('- Uploaded fonts:', ...fontLines.map((l) => '  ' + l));
  lines.push(`- Pages: ${project.pages.map((p) => p.name).join(', ')}`, '');

  for (const page of project.pages) {
    lines.push(`## Page: ${page.name}`, '');
    if (page.url) lines.push(`Existing page: ${page.url}`, '');
    if (ai && page.notes?.trim()) lines.push(`Notes for the agent: ${page.notes.trim()}`, '');

    for (const view of ['web', 'mobile']) {
      const spec = VIEWS[view];
      const doc = page[view];
      lines.push(`### ${spec.label} (${spec.width}px wide)`, '');
      if (!doc.elements.length) {
        lines.push(page.url ? 'No changes marked.' : 'Nothing placed yet.', '');
        continue;
      }

      const canvas = await renderView(doc, spec, !page.url, toCanvas, { comments: true, fonts: project.fonts });
      const shots = [];
      for (let i = 0; i < doc.screens; i++) {
        const path = `screens/${slug(page.name)}-${view}-${i + 1}.png`;
        screens.push({ path, base64: base64Of(sliceScreen(canvas, spec, i)) });
        shots.push(`\`${path}\``);
      }
      lines.push(`Screens: ${shots.join(', ')}`, '');

      const items = doc.elements.filter((e) => e.type !== 'comment').sort((a, b) => a.y - b.y || a.x - b.x);
      if (items.length) {
        lines.push('Elements, top to bottom:', '');
        for (const el of items) lines.push('- ' + describe(el, spec, assetPath, s, ai));
        lines.push('');
      }

      const comments = doc.elements.filter((e) => e.type === 'comment');
      if (comments.length) {
        lines.push('Comments:', '');
        comments.forEach((c, i) => {
          const { screen, y } = place(c, spec);
          const status = c.resolved ? ' *(resolved)*' : '';
          const on = elementUnder(c, doc.elements);
          const about = on ? `, on ${on.type === 'image' ? `\`${assetPath(on)}\`` : `the text "${shorten(on.text)}"`}` : '';
          lines.push(`${i + 1}. (screen ${screen}, x ${Math.round(c.x)}, y ${y}${about}) ${c.text?.trim() || '(empty)'}${status}`);
        });
        lines.push('');
      }
    }
  }

  return {
    brief: lines.join('\n'),
    agents: ai ? agentInstructions(project) : null,
    screens,
    files,
  };
}

export async function exportProject(project) {
  const [{ default: JSZip }, kit] = await Promise.all([import(JSZIP_URL), prepareKit(project)]);
  const zip = new JSZip();
  zip.file('BRIEF.md', kit.brief);
  if (kit.agents) {
    zip.file('AGENTS.md', kit.agents);
    zip.file('CLAUDE.md', '@AGENTS.md\n');
  }
  for (const s of kit.screens) zip.file(s.path, s.base64, { base64: true });
  for (const f of kit.files) zip.file(f.path, f.base64, { base64: true });
  download(await zip.generateAsync({ type: 'blob' }), `${slug(project.name)}-webmaker-kit.zip`);
}

// A site Build with Claude wrote, packaged with the assets it references.
export async function downloadBuiltSite(project, html, files) {
  const { default: JSZip } = await import(JSZIP_URL);
  const zip = new JSZip();
  zip.file('index.html', html);
  for (const f of files) zip.file(f.path, f.base64, { base64: true });
  download(await zip.generateAsync({ type: 'blob' }), `${slug(project.name)}-site.zip`);
}

// The whole page (all screens) of one view as a single tall image, without comment pins.
export async function downloadLongImage(project, page, view, format) {
  const { toCanvas } = await import(HTML_TO_IMAGE_URL);
  const jpeg = format === 'jpeg';
  // JPEG has no transparency, so it always gets a white background.
  const canvas = await renderView(page[view], VIEWS[view], jpeg || !page.url, toCanvas, { comments: false, fonts: project.fonts });
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, jpeg ? 'image/jpeg' : 'image/png', 0.92));
  download(blob, `${slug(project.name)}-${slug(page.name)}-${view}.${jpeg ? 'jpg' : 'png'}`);
}

function place(el, spec) {
  const screen = Math.max(0, Math.floor(el.y / spec.screen)) + 1;
  return { screen, y: Math.round(el.y - (screen - 1) * spec.screen) };
}

// The image or text a comment pin points at, so an agent doesn't have to work it out from coordinates.
// Text boxes have no stored height (or width, when it is "auto"), so those are estimated.
function elementUnder(pin, elements) {
  const hits = elements.filter((el) => {
    if (el.type !== 'text' && el.type !== 'image') return false;
    const rows = el.type === 'text' ? el.text.split('\n') : [];
    const w = el.w ?? Math.max(...rows.map((r) => r.length)) * el.fontSize * 0.55;
    const h = el.h ?? rows.length * el.fontSize * (el.lineHeight || 1.25);
    return pin.x >= el.x && pin.x <= el.x + w && pin.y >= el.y && pin.y <= el.y + h;
  });
  return hits.find((el) => el.type === 'text') || hits.at(-1);
}

const shorten = (text) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > 40 ? line.slice(0, 40) + '…' : line;
};

function describe(el, spec, assetPath, settings, ai) {
  const { screen, y } = place(el, spec);
  const where = `screen ${screen}, x ${Math.round(el.x)}, y ${y}`;
  const pct = (v) => Math.round((v / spec.width) * 100) + '%';
  let line;

  if (el.type === 'image') {
    const role = ai ? (el.role === 'reference' ? ' (reference — recreate in code, do not ship)' : ' (asset — use this file as-is)') : '';
    line = `**Image**${role} \`${assetPath(el)}\` — ${where}, ${el.w}×${el.h}px (spans ${pct(el.x)}–${pct(el.x + el.w)} of the width)`;
  } else if (el.type === 'text') {
    const font = el.fontFamily || settings.defaultFont || 'sans-serif';
    const style = [`${font} ${el.fontSize}px`, `weight ${el.fontWeight || 500}`];
    if (el.italic) style.push('italic');
    if (el.align && el.align !== 'left') style.push(`${el.align}-aligned`);
    style.push(el.color);
    line = `**Text** "${el.text.replace(/\n/g, ' / ')}" — ${where}; ${style.join(', ')}`;
  } else {
    line = `**Drawing** — ${where}, ${el.w}×${el.h}px, ${el.color} (annotation, see the screenshot)`;
  }

  const b = el.behavior || {};
  const extras = [];
  if (b.animation && b.animation !== 'none') extras.push(`Entrance: ${ANIMATIONS[b.animation]}`);
  if (b.hover && b.hover !== 'none') extras.push(`Hover: ${HOVERS[b.hover]}`);
  if (b.link?.trim()) extras.push(`Links to: ${b.link.trim()}`);
  if (ai && b.notes?.trim()) extras.push(`Agent notes: ${b.notes.trim()}`);
  return extras.length ? `${line}. ${extras.join('. ')}.` : line;
}

async function renderView(doc, spec, whiteBackground, toCanvas, { comments, fonts }) {
  const height = doc.screens * spec.screen;
  const box = document.createElement('div');
  box.className = 'artboard';
  Object.assign(box.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    zIndex: '-1', // hidden behind the editor UI; html-to-image can't capture offscreen nodes
    width: spec.width + 'px',
    height: height + 'px',
    background: whiteBackground ? '#fff' : 'transparent',
    boxShadow: 'none',
    overflow: 'hidden',
    transform: 'none',
  });
  let n = 0;
  for (const el of doc.elements) {
    if (el.type === 'comment') {
      n++;
      if (comments) box.append(renderElement(el, { n }));
    } else box.append(renderElement(el));
  }
  document.body.append(box);
  try {
    await document.fonts.ready;
    await Promise.all([...box.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
    // If the fonts can't be fetched, leave it to the library to find them.
    const fontEmbedCSS = await embeddedFontCSS(doc.elements, fonts).catch(() => undefined);
    return await toCanvas(box, { width: spec.width, height, pixelRatio: 1, fontEmbedCSS });
  } finally {
    box.remove();
  }
}

function sliceScreen(canvas, spec, index) {
  const out = document.createElement('canvas');
  out.width = spec.width;
  out.height = spec.screen;
  out.getContext('2d').drawImage(canvas, 0, index * spec.screen, spec.width, spec.screen, 0, 0, spec.width, spec.screen);
  return out.toDataURL('image/png');
}

export function download(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

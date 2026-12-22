import { loadProject, saveProject, getItem, setItem } from './store.js';
import { VIEWS, ANIMATIONS, HOVERS, pathD, renderElement } from './render.js';
import { exportProject, downloadLongImage, prepareKit, downloadBuiltSite, download, slug } from './export.js';
import { STACKS, kickoffPrompt, buildWithClaude } from './agent.js';
import { cleanElement, cleanProject, emptyProject, newPage, uid } from './project.js';
import { snap, snapTargets } from './snap.js';
import { FONTS, loadBuiltInFonts, registerCustomFonts } from './fonts.js';

const $ = (sel) => document.querySelector(sel);

const COLORS = ['#111111', '#ffffff', '#ff3b30', '#ff9500', '#34c759', '#0a84ff', '#af52de'];
const SIZES = { label: ['S', 'M', 'L', 'XL'], pen: [2, 4, 8, 16], text: [16, 24, 40, 64] };
const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2];

const stage = $('#stage');
const sizer = $('#sizer');
const artboard = $('#artboard');
const layer = $('#layer');
const guides = $('#guides');
const draftSvg = $('#draft');
const site = $('#site');
const inspector = $('#inspector');
const chooser = $('#chooser');

// ---------- state ----------

const project = cleanProject(await loadProject().catch(() => null)) || emptyProject();
navigator.storage?.persist?.(); // ask the browser not to evict the design when disk space runs low

let apiKey = (await getItem('apiKey').catch(() => '')) || '';

loadBuiltInFonts();
registerCustomFonts(project.fonts);

const hashView = location.hash.slice(1);
const ui = {
  view: VIEWS[hashView] ? hashView : 'web',
  pageId: project.pages[0].id,
  tool: 'select',
  color: COLORS[2],
  size: 1,
  zoom: 1,
  fit: true,
  selectedId: null,
  editingId: null,
  interact: false,
};

const page = () => project.pages.find((p) => p.id === ui.pageId);
const doc = () => page()[ui.view];
const spec = () => VIEWS[ui.view];
const boardHeight = () => doc().screens * spec().screen;
const findEl = (id) => doc().elements.find((e) => e.id === id);
const nodeFor = (id) => layer.querySelector(`[data-id="${id}"]`);
const modalOpen = () => !chooser.hidden || !!document.querySelector('.modal:not([hidden])');

// ---------- saving + undo ----------

// Open preview tabs listen on this channel and redraw when the project is saved.
const channel = new BroadcastChannel('webmaker');
let saveTimer;
let dirty = false; // edits not written yet
let stale = false; // another editor tab saved a newer version
let replacing = false; // a project file is being opened, so the old project must not be saved over it

function save() {
  dirty = false;
  return saveProject(project)
    .then(() => channel.postMessage('saved'))
    .catch((e) => {
      dirty = true;
      toast('Could not save: ' + e.message);
    });
}
function persist() {
  dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 300);
}
window.addEventListener('pagehide', () => dirty && !replacing && save());

// With the editor open in two tabs, pick up the other tab's work when coming back to this one.
channel.onmessage = () => (stale = true);
function reloadIfStale() {
  if (!stale || dirty || buildAbort || document.hidden) return;
  replacing = true;
  location.reload();
}
window.addEventListener('focus', reloadIfStale);
document.addEventListener('visibilitychange', reloadIfStale);

const histories = new Map(); // "pageId:view" -> { undo: snapshots, redo: snapshots }
function pageHistory() {
  const key = `${ui.pageId}:${ui.view}`;
  if (!histories.has(key)) histories.set(key, { undo: [], redo: [] });
  return histories.get(key);
}
const snapshot = () => ({ screens: doc().screens, elements: doc().elements.map((e) => ({ ...e })) });

function checkpoint() {
  const h = pageHistory();
  h.undo.push(snapshot());
  if (h.undo.length > 100) h.undo.shift();
  h.redo = [];
  renderHistoryButtons();
}

function change(fn) {
  checkpoint();
  fn();
  persist();
  render();
}

function timeTravel(from, to) {
  const h = pageHistory();
  if (!h[from].length) return;
  h[to].push(snapshot());
  Object.assign(doc(), h[from].pop());
  if (!findEl(ui.selectedId)) ui.selectedId = null;
  persist();
  render();
}
const undo = () => timeTravel('undo', 'redo');
const redo = () => timeTravel('redo', 'undo');

function renderHistoryButtons() {
  $('#undoBtn').disabled = !pageHistory().undo.length;
  $('#redoBtn').disabled = !pageHistory().redo.length;
}

// ---------- rendering ----------

function render() {
  renderChrome();
  renderPages();
  renderBoard();
  renderInspector();
}

function renderChrome() {
  const p = page();
  document.body.className = `tool-${ui.tool}` + (project.settings.ai ? '' : ' ai-off');
  document.querySelectorAll('#viewSeg button').forEach((b) => b.classList.toggle('active', b.dataset.view === ui.view));
  document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === ui.tool));
  document.querySelectorAll('#swatches button').forEach((b) => b.classList.toggle('active', b.dataset.color === ui.color));
  document.querySelectorAll('#sizes button').forEach((b, i) => b.classList.toggle('active', i === ui.size));

  if (document.activeElement !== $('#projectName')) $('#projectName').value = project.name;
  if (document.activeElement !== $('#urlInput')) $('#urlInput').value = p.url;
  $('#connectForm').classList.toggle('on', !!p.url);
  $('#disconnectBtn').hidden = !p.url;

  if (!p.url) ui.interact = false;
  $('#interactBtn').disabled = !p.url;
  $('#interactBtn').classList.toggle('active', ui.interact);
  $('#interactBanner').hidden = !ui.interact;
  $('#deleteBtn').disabled = !ui.selectedId;
  $('#removeScreen').disabled = doc().screens <= 1;
  renderHistoryButtons();
}

function renderPages() {
  const list = $('#pageList');
  list.innerHTML = '';
  for (const p of project.pages) {
    const li = document.createElement('li');
    li.classList.toggle('active', p.id === ui.pageId);
    const count = (v) => p[v].elements.filter((e) => e.type !== 'comment').length;
    const counts = `web ${count('web')} · mobile ${count('mobile')}`;
    li.innerHTML = `<span class="name"></span><span class="meta"></span><button class="del" title="Delete page">×</button>`;
    li.querySelector('.name').textContent = p.name;
    li.querySelector('.meta').innerHTML = p.url ? `<b>●</b> ${escapeHtml(p.url)}` : counts;
    li.title = counts;
    li.onclick = () => switchTo({ pageId: p.id });
    li.querySelector('.name').ondblclick = (e) => renamePage(e.target, p);
    li.querySelector('.del').onclick = (e) => {
      e.stopPropagation();
      deletePage(p);
    };
    list.append(li);
  }
}

function renderBoard() {
  const s = spec();
  const H = boardHeight();
  const p = page();

  artboard.classList.toggle('mobile', ui.view === 'mobile');
  artboard.style.width = s.width + 'px';
  artboard.style.height = H + 'px';
  applyZoom();

  guides.innerHTML = '';
  for (let i = 0; i < doc().screens; i++) {
    const g = document.createElement('div');
    g.className = 'guide';
    g.style.top = i * s.screen + 'px';
    g.innerHTML = `<span>Screen ${i + 1}</span>`;
    guides.append(g);
  }

  if (p.url) {
    if (site.dataset.src !== p.url) {
      site.src = p.url;
      site.dataset.src = p.url;
    }
    site.hidden = false;
    site.style.width = s.width + 'px';
    site.style.height = H + 'px';
  } else if (site.dataset.src) {
    site.hidden = true;
    site.removeAttribute('src');
    site.dataset.src = '';
  }
  artboard.classList.toggle('interact', ui.interact);
  $('#emptyHint').hidden = !!p.url || doc().elements.length > 0;

  // Never rebuild under a text box that is being typed in.
  if (ui.editingId && nodeFor(ui.editingId)?.isContentEditable) return;
  layer.innerHTML = '';
  let n = 0;
  for (const el of doc().elements) layer.append(decorate(el, el.type === 'comment' ? ++n : undefined));

  if (ui.editingId) beginEditing();
}

const hasBehavior = (el) => {
  const b = el.behavior || {};
  return (b.animation && b.animation !== 'none') || (b.hover && b.hover !== 'none') || !!b.link?.trim() || !!b.notes?.trim();
};

// renderElement plus editor-only extras: selection outline, resize handle, behaviour badge.
function decorate(el, n) {
  const node = renderElement(el, { n });
  if (el.type !== 'comment' && hasBehavior(el)) {
    const badge = document.createElement('i');
    badge.className = 'badge';
    badge.textContent = '✦';
    badge.title = 'Has a transition, hover effect, link or agent notes';
    node.append(badge);
  }
  if (el.id === ui.selectedId) {
    node.classList.add('selected');
    if (el.type !== 'comment') {
      const handle = document.createElement('div');
      handle.className = 'handle';
      node.append(handle);
    }
  }
  return node;
}

function refreshNode(el) {
  const old = nodeFor(el.id);
  if (!old) return;
  const n = el.type === 'comment' ? Number(old.textContent) || undefined : undefined;
  old.replaceWith(decorate(el, n));
}

// ---------- inspector (right panel) ----------

const esc = (s) => escapeHtml(String(s ?? '')).replace(/'/g, '&#39;');
const field = (label, inner) => `<label class="field"><span>${label}</span>${inner}</label>`;
const num = (k, v, attrs = '') => `<input type="number" data-k="${k}" data-num value="${v ?? ''}" ${attrs}>`;
const sel = (k, options, v, attrs = '') =>
  `<select data-k="${k}" ${attrs}>${options
    .map(([o, l]) => `<option value="${esc(o)}" ${String(o) === String(v ?? '') ? 'selected' : ''}>${esc(l)}</option>`)
    .join('')}</select>`;
const ICON = {
  left: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h10M4 18h14"/></svg>',
  center: '<svg viewBox="0 0 24 24"><path d="M4 6h16M7 12h10M5 18h14"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="M4 6h16M10 12h10M6 18h14"/></svg>',
};

function renderInspector() {
  // Don't redraw under a field the user is typing in.
  if (isTyping(document.activeElement) && inspector.contains(document.activeElement) && inspector.dataset.for === String(ui.selectedId)) return;
  inspector.dataset.for = String(ui.selectedId);
  const el = findEl(ui.selectedId);
  inspector.innerHTML = el ? elementPanel(el) : pagePanel();
}

function pagePanel() {
  const p = page();
  const ai = project.settings.ai;
  const comments = doc().elements.filter((e) => e.type === 'comment');
  let html = `<div class="title">${esc(p.name)} · ${spec().label}</div>
    <div class="group">
      <p class="hint">Select anything on the canvas to style it. Click text twice (or press <kbd>Enter</kbd>) to edit it.</p>
      ${field('Page name', `<input data-scope="page" data-k="name" data-before="${esc(p.name)}" value="${esc(p.name)}">`)}
      ${ai ? field('Notes for the agent', `<textarea data-scope="page" data-k="notes" rows="4" placeholder="How should this page work? e.g. sticky header, the signup form posts to /api/signup">${esc(p.notes)}</textarea>`) : ''}
    </div>
    <h4>Comments (${comments.length})</h4><div class="group">`;
  if (!comments.length) {
    html += `<p class="hint">Press <kbd>C</kbd> and click anywhere to leave a comment — a change request for whoever builds this.</p>`;
  } else {
    html += '<ul class="comment-list">';
    comments.forEach((c, i) => {
      html += `<li data-action="goto" data-id="${c.id}" class="${c.resolved ? 'done' : ''}"><span class="num">${i + 1}</span><span>${esc(c.text || '(empty)')}</span></li>`;
    });
    html += '</ul>';
  }
  return html + '</div>';
}

function elementPanel(el) {
  const ai = project.settings.ai;
  const label = { image: 'Image', text: 'Text', path: 'Drawing', comment: 'Comment' }[el.type];
  let html = `<h4>${label}<button data-action="delete">Delete</button></h4><div class="group">`;

  if (el.type === 'comment') {
    html += field('Comment', `<textarea data-k="text" rows="4" placeholder="What should change here?">${esc(el.text)}</textarea>`);
    html += `<label class="check"><input type="checkbox" data-k="resolved" ${el.resolved ? 'checked' : ''}> Resolved</label></div>`;
    return html;
  }

  // position + size
  html += '<div class="grid4">';
  html += field('X', num('x', el.x)) + field('Y', num('y', el.y));
  if (el.type === 'text') html += field('W', num('w', el.w, 'placeholder="auto" min="20"')) + '<span></span>';
  else html += field('W', num('w', el.w, 'min="1"')) + field('H', num('h', el.h, 'min="1"'));
  html += '</div></div>';

  if (el.type === 'text') {
    const fonts = [['', 'System default'], ...FONTS.map((f) => [f, f]), ...project.fonts.map((f) => [f.name, `${f.name} (uploaded)`]), ['__upload', '+ Upload a font…']];
    const weights = [[300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold'], [800, 'Extra bold'], [900, 'Black']];
    html += `<h4>Text</h4><div class="group">
      ${field('Content', `<textarea data-k="text" rows="3">${esc(el.text)}</textarea>`)}
      ${field('Font', sel('fontFamily', fonts, el.fontFamily || ''))}
      <div class="grid2">
        ${field('Size (px)', num('fontSize', el.fontSize, 'min="4" max="1000"'))}
        ${field('Weight', sel('fontWeight', weights, el.fontWeight ?? 500, 'data-num'))}
      </div>
      <label class="field"><input type="range" data-k="fontSize" data-num min="8" max="240" value="${Math.min(240, el.fontSize)}"></label>
      ${field('Alignment', `<div class="btn-row">
        ${['left', 'center', 'right'].map((a) => `<button type="button" data-action="align" data-value="${a}" class="${(el.align || 'left') === a ? 'active' : ''}" title="Align ${a}">${ICON[a]}</button>`).join('')}
        <button type="button" data-action="italic" class="${el.italic ? 'active' : ''}" title="Italic"><i style="font:italic 600 15px Georgia">I</i></button>
      </div>`)}
      <div class="grid2">
        ${field('Line height', num('lineHeight', el.lineHeight ?? 1.25, 'step="0.05" min="0.6" max="4"'))}
        ${field('Color', `<input type="color" data-k="color" value="${el.color}">`)}
      </div>
    </div>`;
  } else if (el.type === 'image') {
    html += `<h4>Image</h4><div class="group"><p class="hint">${esc(el.name || 'Pasted image')} · Shift-drag the corner to stretch.</p>`;
    if (ai) {
      html += field('Use as', sel('role', [['asset', 'Asset — ship this exact image'], ['reference', 'Reference — recreate it in code']], el.role || 'asset'));
    }
    html += '</div>';
  } else if (el.type === 'path') {
    html += `<h4>Drawing</h4><div class="group"><div class="grid2">
      ${field('Color', `<input type="color" data-k="color" value="${el.color}">`)}
      ${field('Stroke (px)', num('stroke', el.stroke, 'min="1" max="80"'))}
    </div></div>`;
  }

  const b = el.behavior || {};
  const pageNames = project.pages.map((p) => `<option value="${esc(p.name)}">`).join('');
  html += `<h4>Behaviour</h4><div class="group">
    ${field('Entrance transition', sel('b.animation', Object.entries(ANIMATIONS), b.animation || 'none'))}
    ${field('Hover effect', sel('b.hover', Object.entries(HOVERS), b.hover || 'none'))}
    ${field('Link to', `<input data-k="b.link" list="pageNames" placeholder="A page name or https://…" value="${esc(b.link)}"><datalist id="pageNames">${pageNames}</datalist>`)}
    ${ai ? field('Notes for the agent', `<textarea data-k="b.notes" rows="3" placeholder="e.g. opens the signup modal · counts up from 0 · sticky on scroll">${esc(b.notes)}</textarea>`) : ''}
    <p class="hint">Transitions and hover effects run in Preview ↗.</p>
  </div>`;
  return html;
}

// Links are stored by page name, so a renamed page takes its links along.
function relink(oldName, newName) {
  const same = (link) => link?.trim().toLowerCase() === oldName.toLowerCase();
  for (const p of project.pages) {
    for (const v of Object.keys(VIEWS)) {
      for (const el of p[v].elements) {
        if (same(el.behavior?.link)) el.behavior = { ...el.behavior, link: newName };
      }
    }
  }
}

let fieldCheckpointed = false;
inspector.addEventListener('focusin', () => (fieldCheckpointed = false));
inspector.addEventListener('change', (e) => {
  if (e.target.dataset.scope !== 'page' || e.target.dataset.k !== 'name') return;
  const p = page();
  const { before } = e.target.dataset; // typing has already changed p.name
  p.name = e.target.value = p.name.trim() || before;
  relink(before, p.name);
  e.target.dataset.before = p.name;
  persist();
  renderPages();
});

function liveUpdate(el, patch) {
  if (!fieldCheckpointed) {
    checkpoint();
    fieldCheckpointed = true;
  }
  Object.assign(el, patch);
  refreshNode(el);
  persist();
}

inspector.addEventListener('input', (e) => {
  const t = e.target;
  const k = t.dataset.k;
  if (!k) return;
  let v = t.type === 'checkbox' ? t.checked : t.value;
  if ('num' in t.dataset) {
    if (v === '') {
      if (k !== 'w') return;
      v = null; // empty text width = auto
    } else {
      v = parseFloat(v);
      if (Number.isNaN(v)) return;
    }
  }

  if (t.dataset.scope === 'page') {
    page()[k] = v;
    persist();
    if (k === 'name') renderPages();
    return;
  }

  const el = findEl(ui.selectedId);
  if (!el) return;
  if (v === null && el.type !== 'text') return; // only text has an "auto" width
  if (k === 'fontFamily' && v === '__upload') {
    t.value = el.fontFamily || '';
    $('#fontInput').click();
    return;
  }

  let patch;
  if (k.startsWith('b.')) patch = { behavior: { ...el.behavior, [k.slice(2)]: v } };
  else patch = { [k]: v };
  if (v && (k === 'w' || k === 'h')) {
    if (el.type === 'image') {
      // keep the aspect ratio when typing a size
      if (k === 'w') patch.h = Math.round((v * el.h) / el.w);
      else patch.w = Math.round((v * el.w) / el.h);
    } else if (el.type === 'path') {
      const w = patch.w ?? el.w;
      const h = patch.h ?? el.h;
      patch.points = el.points.map(([x, y]) => [round1((x * w) / el.w), round1((y * h) / el.h)]);
    }
  }
  liveUpdate(el, patch);

  // keep twin inputs (size box + slider, W + H) in step
  for (const [key, val] of Object.entries(patch)) {
    inspector.querySelectorAll(`[data-k="${key}"]`).forEach((i) => {
      if (i !== t && i.type !== 'checkbox' && typeof val !== 'object') i.value = val ?? '';
    });
  }
});

inspector.addEventListener('click', (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  const el = findEl(ui.selectedId);
  switch (b.dataset.action) {
    case 'delete':
      deleteSelected();
      break;
    case 'align':
      change(() => (el.align = b.dataset.value));
      break;
    case 'italic':
      change(() => (el.italic = !el.italic));
      break;
    case 'goto':
      select(b.dataset.id);
      nodeFor(b.dataset.id)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      break;
  }
});

// ---------- uploaded fonts ----------

const FONT_TYPES = { ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2' };

$('#fontInput').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const ext = file.name.split('.').pop().toLowerCase();
  if (!FONT_TYPES[ext]) return toast('Use a .ttf, .otf, .woff or .woff2 font file.');
  const dataUrl = await readAsDataURL(file);
  const src = `data:${FONT_TYPES[ext]};base64,${dataUrl.split(',')[1]}`;
  const name = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/["\\<>{};]/g, '').trim();
  project.fonts = project.fonts.filter((f) => f.name !== name).concat({ name, src, ext });
  registerCustomFonts(project.fonts);
  const el = findEl(ui.selectedId);
  if (el?.type === 'text') change(() => (el.fontFamily = name));
  else {
    persist();
    render();
  }
  toast(`Added the font "${name}".`);
};

// ---------- zoom ----------

function applyZoom() {
  if (ui.fit) ui.zoom = Math.min(1, Math.max(0.1, (stage.clientWidth - 180) / spec().width));
  artboard.style.transform = `scale(${ui.zoom})`;
  artboard.style.setProperty('--z', ui.zoom);
  sizer.style.width = spec().width * ui.zoom + 'px';
  sizer.style.height = boardHeight() * ui.zoom + 'px';
  $('#zoomLabel').textContent = Math.round(ui.zoom * 100) + '%';
}

function stepZoom(dir) {
  const next = dir > 0 ? ZOOMS.find((z) => z > ui.zoom + 0.001) : [...ZOOMS].reverse().find((z) => z < ui.zoom - 0.001);
  if (!next) return;
  ui.fit = false;
  ui.zoom = next;
  applyZoom();
}

// ⌘/Ctrl + scroll (or a trackpad pinch) zooms around the pointer.
stage.addEventListener(
  'wheel',
  (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const before = boardPoint(e);
    ui.fit = false;
    ui.zoom = Math.min(4, Math.max(0.1, ui.zoom * Math.exp(-e.deltaY * 0.01)));
    applyZoom();
    const after = boardPoint(e);
    stage.scrollLeft += (before.x - after.x) * ui.zoom;
    stage.scrollTop += (before.y - after.y) * ui.zoom;
  },
  { passive: false },
);

$('#zoomIn').onclick = () => stepZoom(1);
$('#zoomOut').onclick = () => stepZoom(-1);
$('#zoomFit').onclick = () => {
  ui.fit = true;
  applyZoom();
};
window.addEventListener('resize', applyZoom);

// ---------- coordinates ----------

function boardPoint(e) {
  const r = artboard.getBoundingClientRect();
  return { x: (e.clientX - r.left) / ui.zoom, y: (e.clientY - r.top) / ui.zoom };
}

function viewCenter() {
  const r = artboard.getBoundingClientRect();
  const s = stage.getBoundingClientRect();
  const x = (s.left + s.width / 2 - r.left) / ui.zoom;
  const y = (s.top + s.height / 2 - r.top) / ui.zoom;
  return {
    x: Math.max(0, Math.min(spec().width, x)),
    y: Math.max(0, Math.min(boardHeight(), y)),
  };
}

// ---------- pointer: select / move / resize / text / pen / comment ----------

let drag = null;
let draft = null;
let lastClick = {}; // for "click selected text again to edit"

layer.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  if (ui.editingId) {
    if (e.target.closest('[contenteditable]')) return;
    document.activeElement.blur(); // finishes the edit
  }

  const p = boardPoint(e);
  const node = e.target.closest('.el');
  const el = node && findEl(node.dataset.id);

  if (ui.tool === 'pen') {
    draft = { points: [[p.x, p.y]] };
    layer.setPointerCapture(e.pointerId);
    drawDraft();
    return;
  }

  if (ui.tool === 'text') {
    ui.tool = 'select'; // one text box per click, then back to select
    if (el?.type === 'text') {
      startEditing(el.id);
    } else {
      const fontSize = SIZES.text[ui.size];
      const id = uid();
      change(() =>
        doc().elements.push({
          id,
          type: 'text',
          x: Math.round(p.x),
          y: Math.round(p.y - fontSize * 0.7),
          w: null,
          text: '',
          fontSize,
          color: ui.color,
          fontFamily: project.settings.defaultFont,
          fontWeight: 500,
        }),
      );
      startEditing(id, false);
    }
    return;
  }

  if (ui.tool === 'comment') {
    ui.tool = 'select';
    const id = uid();
    change(() => {
      doc().elements.push({ id, type: 'comment', x: Math.round(p.x), y: Math.round(p.y), text: '', resolved: false });
      ui.selectedId = id;
    });
    setTimeout(() => inspector.querySelector('textarea[data-k="text"]')?.focus());
    return;
  }

  // select tool
  if (!el) {
    select(null);
    return;
  }

  // A second click on the same text box opens it for editing (a dblclick
  // event is unreliable here because the first click redraws the node).
  const now = performance.now();
  if (el.type === 'text' && lastClick.id === el.id && now - lastClick.t < 500) {
    lastClick = {};
    startEditing(el.id);
    return;
  }
  lastClick = { id: el.id, t: now };

  const mode = e.target.classList.contains('handle') ? 'resize' : 'move';
  drag = {
    mode,
    el,
    start: p,
    moved: false,
    orig: { x: el.x, y: el.y, w: el.w ?? node.offsetWidth, h: el.h, points: el.points },
    box: { w: node.offsetWidth, h: node.offsetHeight },
    targets: snapTargets(boxesExcept(el.id), spec().width, spec().screen, doc().screens),
  };
  layer.setPointerCapture(e.pointerId);
  if (ui.selectedId !== el.id) select(el.id);
});

layer.addEventListener('pointermove', (e) => {
  const p = boardPoint(e);

  if (draft) {
    const last = draft.points.at(-1);
    if (Math.hypot(p.x - last[0], p.y - last[1]) * ui.zoom > 1.5) {
      draft.points.push([p.x, p.y]);
      drawDraft();
    }
    return;
  }

  if (!drag) return;
  const dx = p.x - drag.start.x;
  const dy = p.y - drag.start.y;
  if (!drag.moved) {
    if (Math.hypot(dx, dy) * ui.zoom < 3) return;
    checkpoint();
    drag.moved = true;
    lastClick = {};
  }

  const { el, orig } = drag;
  if (drag.mode === 'move') {
    const box = { x: orig.x + dx, y: orig.y + dy, ...drag.box };
    // Comments point at things rather than line up with them; Alt turns snapping off.
    const free = e.altKey || el.type === 'comment';
    const s = snap(box, drag.targets, free ? -1 : 6 / ui.zoom);
    el.x = s.x;
    el.y = s.y;
    showSnapLines(s);
  } else if (el.type === 'image') {
    el.w = Math.max(20, Math.round(orig.w + dx));
    el.h = e.shiftKey ? Math.max(20, Math.round(orig.h + dy)) : Math.round((el.w * orig.h) / orig.w);
  } else if (el.type === 'path') {
    el.w = Math.max(4, Math.round(orig.w + dx));
    el.h = Math.max(4, Math.round(orig.h + dy));
    el.points = orig.points.map(([x, y]) => [round1((x * el.w) / orig.w), round1((y * el.h) / orig.h)]);
  } else if (el.type === 'text') {
    el.w = Math.max(40, Math.round(orig.w + dx));
  }
  refreshNode(el);
});

function boxesExcept(id) {
  return doc()
    .elements.filter((e) => e.id !== id && (e.type === 'image' || e.type === 'text'))
    .map((e) => ({ x: e.x, y: e.y, w: nodeFor(e.id).offsetWidth, h: nodeFor(e.id).offsetHeight }));
}

function showSnapLines({ lineX, lineY }) {
  guides.querySelectorAll('.snap').forEach((n) => n.remove());
  for (const [cls, side, at] of [['snap-x', 'left', lineX], ['snap-y', 'top', lineY]]) {
    if (at === null) continue;
    const line = document.createElement('div');
    line.className = `snap ${cls}`;
    line.style[side] = at + 'px';
    guides.append(line);
  }
}

// The mousedown that follows pointerdown would move focus out of a text box we just opened.
layer.addEventListener('mousedown', (e) => {
  if (ui.editingId && !e.target.closest('[contenteditable]')) e.preventDefault();
});

layer.addEventListener('pointerup', finishPointer);
layer.addEventListener('pointercancel', finishPointer);

function finishPointer() {
  if (draft) {
    const pts = draft.points;
    draft = null;
    draftSvg.innerHTML = '';
    if (pts.length < 2) return;
    const xs = pts.map((q) => q[0]);
    const ys = pts.map((q) => q[1]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    change(() =>
      doc().elements.push({
        id: uid(),
        type: 'path',
        x: Math.round(x),
        y: Math.round(y),
        w: Math.max(1, Math.round(Math.max(...xs) - x)),
        h: Math.max(1, Math.round(Math.max(...ys) - y)),
        points: pts.map(([px, py]) => [round1(px - Math.round(x)), round1(py - Math.round(y))]),
        color: ui.color,
        stroke: SIZES.pen[ui.size],
      }),
    );
    return;
  }
  if (drag) {
    if (drag.moved) {
      persist();
      render();
    }
    drag = null;
  }
}

function drawDraft() {
  draftSvg.innerHTML = `<path d="${pathD(draft.points)}" stroke="${ui.color}" stroke-width="${SIZES.pen[ui.size]}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
}

const round1 = (v) => Math.round(v * 10) / 10;

// ---------- text editing on the canvas ----------

let textBefore; // the element as it was when editing started

function startEditing(id, undoable = true) {
  if (undoable) checkpoint();
  textBefore = JSON.stringify(findEl(id));
  ui.editingId = id;
  ui.selectedId = id;
  render(); // renderBoard calls beginEditing()
}

function beginEditing() {
  const node = nodeFor(ui.editingId);
  if (!node || node.isContentEditable) return;
  node.querySelector('.handle')?.remove();
  node.querySelector('.badge')?.remove();
  node.classList.remove('selected');
  node.contentEditable = 'plaintext-only';
  if (node.contentEditable !== 'plaintext-only') node.contentEditable = 'true';
  node.focus();
  const range = document.createRange();
  range.selectNodeContents(node);
  getSelection().removeAllRanges();
  getSelection().addRange(range);
  node.addEventListener('blur', () => finishEditing(node), { once: true });
}

function finishEditing(node) {
  const el = findEl(ui.editingId);
  ui.editingId = null;
  if (el) {
    const text = node.innerText.replace(/\n$/, '');
    if (text.trim()) el.text = text;
    else {
      doc().elements = doc().elements.filter((x) => x !== el);
      ui.selectedId = null;
    }
    // Nothing changed (or a new box was left empty): don't leave an undo step that does nothing.
    if (JSON.stringify(el) === textBefore && (text.trim() || !el.text)) pageHistory().undo.pop();
  }
  persist();
  render();
}

// ---------- selection + styling ----------

function select(id) {
  // An empty comment that loses focus is just a stray click: drop it.
  const prev = findEl(ui.selectedId);
  if (prev && prev.id !== id && prev.type === 'comment' && !prev.text.trim()) {
    doc().elements = doc().elements.filter((e) => e !== prev);
    persist();
  }
  ui.selectedId = id;
  renderChrome();
  renderBoard();
  renderInspector();
}

function applyStyle(patch) {
  const el = findEl(ui.editingId || ui.selectedId);
  if (!el || !['text', 'path'].includes(el.type)) return;
  const update = {};
  if (patch.color) update.color = patch.color;
  if (patch.size != null) {
    if (el.type === 'text') update.fontSize = SIZES.text[patch.size];
    if (el.type === 'path') update.stroke = SIZES.pen[patch.size];
  }
  if (ui.editingId) {
    // Don't re-render while typing: that would throw away the caret.
    Object.assign(el, update);
    const node = nodeFor(el.id);
    if (update.color) node.style.color = update.color;
    if (update.fontSize) node.style.fontSize = update.fontSize + 'px';
    persist();
    return;
  }
  change(() => Object.assign(el, update));
}

function setTool(tool) {
  ui.tool = tool;
  if (tool !== 'select') ui.interact = false;
  renderChrome();
  renderBoard();
}

function deleteSelected() {
  if (!ui.selectedId) return;
  const id = ui.selectedId;
  ui.selectedId = null;
  change(() => (doc().elements = doc().elements.filter((e) => e.id !== id)));
}

function reorder(toFront) {
  const el = findEl(ui.selectedId);
  if (!el) return;
  change(() => {
    const rest = doc().elements.filter((e) => e !== el);
    doc().elements = toFront ? [...rest, el] : [el, ...rest];
  });
}

// ---------- copy, cut, duplicate, nudge ----------

const CLIP_TYPE = 'application/x-webmaker';

function onCopy(e) {
  const el = findEl(ui.selectedId);
  if (!el || isTyping(e.target) || modalOpen() || getSelection().toString()) return;
  e.preventDefault();
  e.clipboardData.setData(CLIP_TYPE, JSON.stringify({ from: `${ui.pageId}:${ui.view}`, el }));
  if (el.type === 'text') e.clipboardData.setData('text/plain', el.text);
  if (e.type === 'cut') deleteSelected();
}
document.addEventListener('copy', onCopy);
document.addEventListener('cut', onCopy);

// Adds a copy: just beside the original on the same page, or centred (and shrunk to fit) on another.
function insertCopy(source, samePlace) {
  const el = cleanElement(source);
  if (!el) return;
  el.id = uid();
  if (samePlace) {
    el.x += 24;
    el.y += 24;
  } else {
    const k = Math.min(1, spec().width / (el.w || 1));
    if (el.w) el.w = Math.round(el.w * k);
    if (el.h) el.h = Math.round(el.h * k);
    if (el.points) el.points = el.points.map(([x, y]) => [round1(x * k), round1(y * k)]);
    const at = viewCenter();
    el.x = Math.round(Math.max(0, at.x - (el.w || 0) / 2));
    el.y = Math.round(Math.max(0, at.y - (el.h || 0) / 2));
  }
  change(() => {
    doc().elements.push(el);
    ui.selectedId = el.id;
    ui.tool = 'select';
  });
}

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
let lastNudge = { id: null, t: 0 };
function nudge([dx, dy], step) {
  const el = findEl(ui.selectedId);
  const now = performance.now();
  if (lastNudge.id !== el.id || now - lastNudge.t > 800) checkpoint(); // a run of presses is one undo step
  lastNudge = { id: el.id, t: now };
  el.x += dx * step;
  el.y += dy * step;
  persist();
  render();
}

// ---------- images + pasted text ----------

function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function readImage(file) {
  const src = await readAsDataURL(file);
  const img = new Image();
  img.src = src;
  await img.decode();
  return { src, w: img.naturalWidth, h: img.naturalHeight };
}

async function addImages(files, at) {
  const images = files.filter((f) => f.type.startsWith('image/'));
  if (!images.length) return;
  const results = await Promise.allSettled(images.map(async (f) => ({ ...(await readImage(f)), name: f.name })));
  const loaded = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  if (loaded.length < images.length) toast('Some images could not be read. Try PNG, JPEG, WebP or SVG.');
  if (!loaded.length) return;
  const W = spec().width;
  let id;
  change(() => {
    loaded.forEach((img, i) => {
      // Retina screenshots are 2x; never make an image wider than the page.
      const w = Math.min(img.w, W);
      const h = Math.round((img.h * w) / img.w);
      id = uid();
      doc().elements.push({
        id,
        type: 'image',
        name: img.name,
        src: img.src,
        role: 'asset',
        x: Math.round(Math.max(0, Math.min(W - w, at.x - w / 2)) + i * 24),
        y: Math.round(Math.max(0, at.y - h / 2) + i * 24),
        w,
        h,
      });
    });
    ui.selectedId = id;
    ui.tool = 'select';
  });
}

const isTyping = (t) => !!t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

document.addEventListener('paste', (e) => {
  if (isTyping(e.target) || modalOpen()) return;
  const clip = e.clipboardData.getData(CLIP_TYPE);
  if (clip) {
    e.preventDefault();
    const { from, el } = JSON.parse(clip);
    insertCopy(el, from === `${ui.pageId}:${ui.view}`);
    return;
  }
  const files = [...e.clipboardData.files];
  if (files.some((f) => f.type.startsWith('image/'))) {
    e.preventDefault();
    addImages(files, viewCenter());
    return;
  }
  const text = e.clipboardData.getData('text/plain');
  if (text.trim()) {
    e.preventDefault();
    const at = viewCenter();
    const id = uid();
    change(() => {
      doc().elements.push({
        id,
        type: 'text',
        x: Math.round(at.x),
        y: Math.round(at.y),
        w: null,
        text,
        fontSize: SIZES.text[ui.size],
        color: ui.color,
        fontFamily: project.settings.defaultFont,
        fontWeight: 500,
      });
      ui.selectedId = id;
    });
  }
});

stage.addEventListener('dragover', (e) => e.preventDefault());
stage.addEventListener('drop', (e) => {
  e.preventDefault();
  addImages([...e.dataTransfer.files], boardPoint(e));
});

$('#imageBtn').onclick = () => $('#fileInput').click();
$('#fileInput').onchange = (e) => {
  addImages([...e.target.files], viewCenter());
  e.target.value = '';
};

// ---------- keyboard ----------

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#buildModal').hidden) return ($('#buildModal').hidden = true);
  if (e.key === 'Escape' && !$('#setup').hidden && project.settings.setupDone) return ($('#setup').hidden = true);
  if (isTyping(e.target)) {
    if (e.key === 'Escape') e.target.blur();
    return;
  }
  if (modalOpen()) return;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }
  if (mod && e.key.toLowerCase() === 'd') {
    e.preventDefault();
    if (findEl(ui.selectedId)) insertCopy(findEl(ui.selectedId), true);
    return;
  }
  if (ARROWS[e.key] && !mod && findEl(ui.selectedId)) {
    e.preventDefault();
    nudge(ARROWS[e.key], e.shiftKey ? 10 : 1);
    return;
  }
  if (mod || e.altKey) return;

  switch (e.key) {
    case 'Delete':
    case 'Backspace':
      e.preventDefault();
      deleteSelected();
      break;
    case 'Escape':
      if (ui.interact) toggleInteract();
      else select(null);
      break;
    case 'Enter':
      if (findEl(ui.selectedId)?.type === 'text') {
        e.preventDefault();
        startEditing(ui.selectedId);
      }
      break;
    case 'v': setTool('select'); break;
    case 't': setTool('text'); break;
    case 'p': setTool('pen'); break;
    case 'c': setTool('comment'); break;
    case 'i': toggleInteract(); break;
    case ']': reorder(true); break;
    case '[': reorder(false); break;
  }
});

// ---------- pages, screens, views ----------

function switchTo({ pageId = ui.pageId, view = ui.view }) {
  if (pageId === ui.pageId && view === ui.view) return;
  select(null); // also drops an empty comment on the page being left
  ui.pageId = pageId;
  ui.view = view;
  ui.interact = false;
  location.hash = view;
  render();
  stage.scrollTop = 0;
}

$('#addPage').onclick = () => {
  const p = newPage(`Page ${project.pages.length + 1}`);
  project.pages.push(p);
  persist();
  switchTo({ pageId: p.id });
  renamePage($('#pageList li:last-child .name'), p);
};

function renamePage(span, p) {
  const input = document.createElement('input');
  input.value = p.name;
  span.replaceWith(input);
  input.focus();
  input.select();
  const done = () => {
    const oldName = p.name;
    p.name = input.value.trim() || oldName;
    if (p.name !== oldName) relink(oldName, p.name);
    persist();
    renderPages();
    renderInspector();
  };
  input.onblur = done;
  input.onkeydown = (e) => {
    if (e.key === 'Enter') input.blur();
    if (e.key === 'Escape') {
      input.value = p.name;
      input.blur();
    }
  };
  input.onclick = (e) => e.stopPropagation();
}

function deletePage(p) {
  if (project.pages.length === 1) return toast('A project needs at least one page.');
  const used = p.web.elements.length + p.mobile.elements.length;
  if (used && !confirm(`Delete "${p.name}" and its ${used} item(s)?`)) return;
  project.pages = project.pages.filter((x) => x !== p);
  if (ui.pageId === p.id) {
    ui.pageId = project.pages[0].id;
    ui.selectedId = null;
  }
  persist();
  render();
}

$('#addScreen').onclick = () => {
  change(() => doc().screens++);
  stage.scrollTo({ top: stage.scrollHeight, behavior: 'smooth' });
};

$('#removeScreen').onclick = () => {
  const cutoff = (doc().screens - 1) * spec().screen;
  if (doc().elements.some((e) => e.y + (e.h || 0) > cutoff)) {
    return toast('Move or delete what is on the last screen first.');
  }
  change(() => doc().screens--);
};

document.querySelectorAll('#viewSeg button').forEach((b) => (b.onclick = () => switchTo({ view: b.dataset.view })));

$('#projectName').oninput = (e) => {
  project.name = e.target.value;
  persist();
};

// ---------- connecting a running site ----------

$('#connectForm').onsubmit = (e) => {
  e.preventDefault();
  let value = $('#urlInput').value.trim();
  if (!value) return;
  if (!/^https?:\/\//i.test(value)) value = 'http://' + value;
  try {
    value = new URL(value).href;
  } catch {
    return toast('That does not look like a URL.');
  }
  page().url = value;
  persist();
  render();
  // Browsers refuse http pages inside an https one, except on this computer.
  const { protocol, hostname } = new URL(value);
  const local = /^(localhost|127\.0\.0\.1|\[::1\]|.*\.localhost)$/.test(hostname);
  if (location.protocol === 'https:' && protocol === 'http:' && !local) toast('Browsers block http:// sites here. Use the https:// address.');
  else toast('Connected. If the page stays blank, the site blocks being embedded.');
};

$('#disconnectBtn').onclick = () => {
  page().url = '';
  persist();
  render();
};

function toggleInteract() {
  if (!page().url) return;
  ui.interact = !ui.interact;
  if (ui.interact) {
    ui.tool = 'select';
    ui.selectedId = null;
  }
  renderChrome();
  renderBoard();
  renderInspector();
}
$('#interactBtn').onclick = toggleInteract;

// ---------- dock ----------

document.querySelectorAll('[data-tool]').forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));

// Brand colors from the project settings come first, then the default palette.
function renderSwatches() {
  const box = $('#swatches');
  box.innerHTML = '';
  const palette = [...new Set([...project.settings.colors, ...COLORS].filter(Boolean).map((c) => c.toLowerCase()))].slice(0, 9);
  for (const color of palette) {
    const b = document.createElement('button');
    b.dataset.color = color;
    b.style.background = color;
    b.title = color;
    b.onmousedown = (e) => e.preventDefault(); // keep focus in a text being edited
    b.onclick = () => {
      ui.color = color;
      renderChrome();
      applyStyle({ color });
      renderInspector();
    };
    box.append(b);
  }
}

SIZES.label.forEach((label, i) => {
  const b = document.createElement('button');
  b.textContent = label;
  b.title = `Stroke ${SIZES.pen[i]}px · Text ${SIZES.text[i]}px (any size in the right panel)`;
  b.onmousedown = (e) => e.preventDefault();
  b.onclick = () => {
    ui.size = i;
    renderChrome();
    applyStyle({ size: i });
    renderInspector();
  };
  $('#sizes').append(b);
});

$('#undoBtn').onclick = undo;
$('#redoBtn').onclick = redo;
$('#deleteBtn').onclick = deleteSelected;

// ---------- top bar menus ----------

document.querySelectorAll('.menu-wrap > button').forEach((btn) => {
  btn.onclick = (e) => {
    e.stopPropagation();
    const menu = btn.nextElementSibling;
    const open = menu.hidden;
    document.querySelectorAll('.menu').forEach((m) => (m.hidden = true));
    if (btn.id === 'imageMenuBtn') $('#imageMenuLabel').textContent = `“${page().name}” · ${spec().label} view · ${doc().screens} screen(s)`;
    menu.hidden = !open;
  };
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('.menu-wrap')) document.querySelectorAll('.menu').forEach((m) => (m.hidden = true));
});

async function busy(btn, label, fn) {
  document.querySelectorAll('.menu').forEach((m) => (m.hidden = true));
  const old = btn.textContent;
  btn.disabled = true;
  btn.textContent = label;
  try {
    await fn();
  } catch (err) {
    console.error(err);
    toast('Something went wrong: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
}

$('#imageMenu').querySelectorAll('[data-format]').forEach((b) => {
  b.onclick = () =>
    busy($('#imageMenuBtn'), 'Rendering…', async () => {
      await downloadLongImage(project, page(), ui.view, b.dataset.format);
      if (page().url) toast('Downloaded. The live site itself can’t be captured — only what you placed on it.');
    });
});

$('#exportKitBtn').onclick = () =>
  busy($('#exportMenuBtn'), 'Exporting…', async () => {
    await exportProject(project);
    toast(project.settings.ai ? 'Kit downloaded. Unzip it, open the folder in your agent and paste the agent prompt.' : 'Kit downloaded.');
  });

$('#copyPromptBtn').onclick = async () => {
  document.querySelectorAll('.menu').forEach((m) => (m.hidden = true));
  await navigator.clipboard.writeText(kickoffPrompt(project));
  toast('Agent prompt copied. Paste it into your agent from inside the unzipped kit folder.');
};

$('#previewBtn').onclick = () => {
  window.open(`preview.html?page=${encodeURIComponent(ui.pageId)}&view=${ui.view}`, '_blank');
};

// ---------- project setup ----------

const setupForm = $('#setupForm');
const F = (name) => setupForm.elements.namedItem(name);
F('defaultFont').innerHTML = FONTS.map((f) => `<option>${f}</option>`).join('');
F('stack').innerHTML = Object.entries(STACKS).map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
F('ai').onchange = () => ($('.ai-fields').hidden = !F('ai').checked);

function openSetup(first) {
  const s = project.settings;
  F('name').value = project.name;
  F('description').value = s.description;
  F('style').value = s.style;
  ['c1', 'c2', 'c3'].forEach((n, i) => (F(n).value = s.colors[i] || '#ffffff'));
  F('defaultFont').value = s.defaultFont;
  F('ai').checked = s.ai;
  F('stack').value = s.stack;
  F('apiKey').value = apiKey;
  $('.ai-fields').hidden = !s.ai;
  $('#setupCancel').hidden = first;
  $('#saveProjectBtn').hidden = first;
  setupForm.querySelector('[type=submit]').textContent = first ? 'Start designing' : 'Save';
  $('#setup').hidden = false;
  F('name').focus();
  F('name').select();
}

setupForm.onsubmit = async (e) => {
  e.preventDefault();
  project.name = F('name').value.trim() || 'Untitled project';
  Object.assign(project.settings, {
    setupDone: true,
    description: F('description').value.trim(),
    style: F('style').value.trim(),
    colors: ['c1', 'c2', 'c3'].map((n) => F(n).value),
    defaultFont: F('defaultFont').value,
    ai: F('ai').checked,
    stack: F('stack').value,
  });
  apiKey = F('apiKey').value.trim();
  await setItem('apiKey', apiKey);
  $('#setup').hidden = true;
  persist();
  renderSwatches();
  render();
};
$('#setupCancel').onclick = () => ($('#setup').hidden = true);
$('#settingsBtn').onclick = () => openSetup(false);

// ---------- project files (move a project between browsers or sites) ----------

$('#saveProjectBtn').onclick = () => {
  // Images and uploaded fonts are already data URLs, so one JSON file holds everything.
  // The API key is stored apart from the project and never ends up in here.
  const file = { webmaker: 1, savedAt: new Date().toISOString(), project };
  download(new Blob([JSON.stringify(file)], { type: 'application/json' }), `${slug(project.name)}.webmaker`);
  toast('Saved. Open it anywhere with ⚙ → Open project file.');
};

$('#openProjectBtn').onclick = () => $('#projectInput').click();

$('#projectInput').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let incoming = null;
  try {
    incoming = cleanProject(JSON.parse(await file.text()).project);
  } catch {}
  if (!incoming) return toast('That file is not a Webmaker project.');
  const hasWork = project.pages.some((p) => p.web.elements.length || p.mobile.elements.length);
  if (hasWork && !confirm(`Replace "${project.name}" with "${incoming.name}"? Save the current project first if you want to keep it.`)) return;
  replacing = true;
  clearTimeout(saveTimer);
  await saveProject(incoming);
  location.reload();
};

// ---------- Build with Claude ----------

let buildAbort = null;
let builtFiles = null; // asset files of the last build, to inline into the preview

const buildStatus = (msg, kind = '') => {
  $('#buildStatus').textContent = msg;
  $('#buildStatus').className = 'build-status ' + kind;
};

function showBuildResult() {
  const has = !!project.build?.html;
  $('#buildOpen').hidden = !has;
  $('#buildDownload').hidden = !has;
  $('#buildUpdateRow').hidden = !has;
  $('#buildGo').textContent = has ? 'Build again' : 'Build site';
}

$('#buildMenuBtn').onclick = () => {
  document.querySelectorAll('.menu').forEach((m) => (m.hidden = true));
  $('#buildKeyRow').hidden = !!apiKey;
  showBuildResult();
  if (!buildAbort) {
    buildStatus(project.build?.html ? `Last built ${new Date(project.build.at).toLocaleString()}.` : '');
    $('#buildLog').hidden = true;
  }
  $('#buildModal').hidden = false;
};
$('#buildClose').onclick = () => ($('#buildModal').hidden = true);
$('#buildStop').onclick = () => buildAbort?.abort();

$('#buildGo').onclick = async () => {
  const typedKey = $('#buildKey').value.trim();
  if (typedKey) {
    apiKey = typedKey;
    await setItem('apiKey', apiKey);
    $('#buildKey').value = '';
  }
  if (!apiKey) {
    $('#buildKeyRow').hidden = false;
    return buildStatus('Add your Claude API key first.', 'error');
  }
  $('#buildKeyRow').hidden = true;

  buildAbort = new AbortController();
  $('#buildGo').disabled = true;
  $('#buildStop').hidden = false;
  const log = $('#buildLog');
  log.textContent = '';
  try {
    buildStatus('Rendering your screens…');
    const kit = await prepareKit(project);
    if (!kit.screens.length) throw new Error('Place something on a page first.');
    buildStatus(`Claude is reading ${kit.screens.length} screen(s) and building your site. This can take a few minutes…`);
    const updating = !$('#buildUpdateRow').hidden && $('#buildUpdate').checked;
    const { html, usage } = await buildWithClaude({
      apiKey,
      project,
      kit,
      currentHtml: updating ? project.build.html : null,
      request: $('#buildRequest').value,
      signal: buildAbort.signal,
      onText: (text) => {
        log.hidden = false;
        log.textContent = text.slice(-4000);
        log.scrollTop = log.scrollHeight;
        buildStatus(`Claude is writing the site… ${Math.round(text.length / 1000)}k characters so far.`);
      },
    });
    builtFiles = kit.files;
    project.build = { html, at: Date.now() };
    persist();
    buildStatus(`Done. Used ${usage.input_tokens.toLocaleString()} input and ${usage.output_tokens.toLocaleString()} output tokens.`, 'ok');
    showBuildResult();
  } catch (err) {
    console.error(err);
    if (buildAbort.signal.aborted) buildStatus('Stopped.');
    else if (err.status === 401) {
      apiKey = '';
      await setItem('apiKey', '');
      $('#buildKeyRow').hidden = false;
      buildStatus('That API key was rejected. Check it in the Claude Console and paste it again.', 'error');
    } else if (err.status === 429) buildStatus('Rate limited by the API. Wait a minute and try again.', 'error');
    else if (err.status === 529 || err.status >= 500) buildStatus('The Claude API is busy right now. Try again shortly.', 'error');
    else buildStatus(err.message || String(err), 'error');
  } finally {
    buildAbort = null;
    $('#buildGo').disabled = false;
    $('#buildStop').hidden = true;
  }
};

async function builtFilesNow() {
  builtFiles ??= (await prepareKit(project)).files;
  return builtFiles;
}

$('#buildOpen').onclick = async () => {
  const win = window.open('', '_blank'); // open now, so the popup blocker allows it
  let html = project.build.html;
  // Swap assets/... paths for the image and font data so the page works on its own.
  const files = [...(await builtFilesNow())].sort((a, b) => b.path.length - a.path.length);
  for (const f of files) html = html.split(f.path).join(f.src);
  // The built page runs in a sandboxed frame: on this origin, its scripts could read the saved API key.
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const shell = `<!doctype html><meta charset="utf-8"><title>${escapeHtml(project.name)}</title>
    <style>html,body,iframe{margin:0;width:100%;height:100%;border:0;display:block;overflow:hidden}</style>
    <iframe src="${new URL('built.html', location.href)}" sandbox="allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox"></iframe>
    <script>
      const frame = document.querySelector('iframe');
      frame.addEventListener('load', async () => {
        frame.contentWindow.postMessage(await (await fetch('${url}')).text(), '*');
      }, { once: true });
    <\/script>`;
  win.location = URL.createObjectURL(new Blob([shell], { type: 'text/html' }));
};

$('#buildDownload').onclick = async () => {
  await downloadBuiltSite(project, project.build.html, await builtFilesNow());
};

// ---------- misc ----------

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3600);
}

function escapeHtml(s) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

// ---------- start: choose a view, then set up the project ----------

if (!VIEWS[hashView]) chooser.hidden = false;
else if (!project.settings.setupDone) openSetup(true);

chooser.querySelectorAll('[data-choose]').forEach((b) => {
  b.onclick = () => {
    chooser.hidden = true;
    ui.view = b.dataset.choose;
    location.hash = ui.view;
    render();
    if (!project.settings.setupDone) openSetup(true);
  };
});

renderSwatches();
render();
if (window.innerWidth < 700) toast('Webmaker is made for bigger screens. Open it on a computer to design.');

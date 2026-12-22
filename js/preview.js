// Shows one page as a real page in its own tab: transitions, hover effects and links work,
// and it redraws whenever the editor saves.
import { loadProject } from './store.js';
import { VIEWS, renderElement } from './render.js';
import { loadBuiltInFonts, registerCustomFonts } from './fonts.js';

const $ = (sel) => document.querySelector(sel);
const params = new URLSearchParams(location.search);
const state = {
  pageId: params.get('page'),
  view: VIEWS[params.get('view')] ? params.get('view') : 'web',
  drawings: params.get('drawings') === '1',
};
let project;

loadBuiltInFonts();

async function load(live = false) {
  project = await loadProject();
  if (!project) {
    $('#root').innerHTML = '<p class="empty">Nothing to preview yet — open the editor and design a page first.</p>';
    return;
  }
  registerCustomFonts(project.fonts);
  if (!project.pages.some((p) => p.id === state.pageId)) state.pageId = project.pages[0].id;
  render(live);
}

// live: redrawn because the editor saved — show elements in their final state instead of replaying.
function render(live = false) {
  const page = project.pages.find((p) => p.id === state.pageId);
  const spec = VIEWS[state.view];
  const doc = page[state.view];
  const height = doc.screens * spec.screen;
  document.title = `${page.name} · ${spec.label} — ${project.name}`;

  const frame = document.createElement('div');
  frame.className = 'page' + (state.drawings ? '' : ' hide-drawings');
  frame.style.width = spec.width + 'px';
  frame.style.height = height + 'px';
  if (page.url) {
    const iframe = document.createElement('iframe');
    iframe.src = page.url;
    frame.append(iframe);
  }

  for (const el of doc.elements) {
    if (el.type === 'comment') continue;
    const node = renderElement(el);
    const b = el.behavior || {};
    if (b.animation && b.animation !== 'none') node.classList.add('anim', 'anim-' + b.animation);
    if (b.hover && b.hover !== 'none') node.classList.add('hover-' + b.hover);
    if (b.link?.trim()) {
      node.dataset.link = b.link.trim();
      node.title = 'Links to ' + b.link.trim();
    }
    frame.append(node);
  }

  // Fit the page to the window width (never upscale).
  const scale = Math.min(1, window.innerWidth / spec.width);
  frame.style.transform = `scale(${scale})`;
  const holder = document.createElement('div');
  holder.className = 'holder';
  holder.style.width = spec.width * scale + 'px';
  holder.style.height = height * scale + 'px';
  holder.append(frame);
  $('#root').replaceChildren(holder);

  $('#pageSelect').innerHTML = project.pages
    .map((p) => `<option value="${p.id}" ${p.id === page.id ? 'selected' : ''}>${p.name.replace(/</g, '&lt;')}</option>`)
    .join('');
  document.querySelectorAll('#viewSeg button').forEach((b) => b.classList.toggle('active', b.dataset.view === state.view));
  $('#drawings').checked = state.drawings;

  if (live) {
    frame.querySelectorAll('.anim').forEach((n) => {
      n.style.transition = 'none';
      n.classList.add('in');
    });
    requestAnimationFrame(() => frame.querySelectorAll('.anim').forEach((n) => (n.style.transition = '')));
  } else watchEntrances(frame);
  drift();
}

// Entrance transitions play when an element scrolls into view.
let observer;
function watchEntrances(frame) {
  observer?.disconnect();
  observer = new IntersectionObserver(
    (entries) => entries.forEach((e) => e.isIntersecting && e.target.classList.add('in')),
    { threshold: 0.15 },
  );
  frame.querySelectorAll('.anim:not(.anim-float):not(.anim-parallax)').forEach((n) => observer.observe(n));
}

// Parallax elements drift against the scroll. Measured from the layout position, which the drift doesn't change.
const stillMotion = matchMedia('(prefers-reduced-motion: reduce)');
function drift() {
  const page = $('.page');
  if (!page || stillMotion.matches) return;
  const scale = page.getBoundingClientRect().width / page.offsetWidth;
  const middle = (scrollY + innerHeight / 2) / scale;
  page.querySelectorAll('.anim-parallax').forEach((n) => {
    n.style.transform = `translateY(${((n.offsetTop + n.offsetHeight / 2 - middle) * -0.15).toFixed(1)}px)`;
  });
}
window.addEventListener('scroll', drift, { passive: true });

// Links: a page name (or its slug) opens that page here; anything else opens as a URL.
$('#root').addEventListener('click', (e) => {
  const link = e.target.closest('[data-link]')?.dataset.link;
  if (!link) return;
  const norm = (s) => s.toLowerCase().replace(/^[/#]+/, '').replace(/[^a-z0-9]+/g, '-');
  const target = project.pages.find((p) => norm(p.name) === norm(link));
  if (target) go({ pageId: target.id });
  else if (/^(https?|mailto|tel):/i.test(link)) window.open(link, '_blank', 'noopener');
  else if (!/^[a-z]+:(?!\d)/i.test(link)) window.open('https://' + link, '_blank', 'noopener');
});

function go(patch) {
  Object.assign(state, patch);
  const q = new URLSearchParams({ page: state.pageId, view: state.view });
  if (state.drawings) q.set('drawings', '1');
  history.replaceState(null, '', '?' + q);
  render();
  scrollTo(0, 0);
}

$('#pageSelect').onchange = (e) => go({ pageId: e.target.value });
document.querySelectorAll('#viewSeg button').forEach((b) => (b.onclick = () => go({ view: b.dataset.view })));
$('#drawings').onchange = (e) => go({ drawings: e.target.checked });
$('#replay').onclick = () => {
  document.querySelectorAll('.anim.in').forEach((n) => n.classList.remove('in'));
  requestAnimationFrame(() => requestAnimationFrame(() => watchEntrances(document.querySelector('.page'))));
};
window.addEventListener('resize', () => project && render(true));

new BroadcastChannel('webmaker').onmessage = () => load(true);

load();

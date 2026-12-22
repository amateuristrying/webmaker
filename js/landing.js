import { AsciiRenderer } from './ascii.js';
import { objects } from './objects.js';

const host = document.getElementById('ascii');
const ascii = new AsciiRenderer(host);
ascii.prepare(objects);
const stillMotion = matchMedia('(prefers-reduced-motion: reduce)');
const isDark = () => document.documentElement.dataset.theme !== 'light';

// Every object gets half a clockwise turn: edge-on, round to the front, edge-on
// again, where it falls apart and the next one gathers out of the pieces.
const SECONDS = 4.8;
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// How large the objects are drawn. Where the page is too narrow for that they
// shrink to the room beside the text, and slide left rather than touch the edge.
const SIZE = 1.3;
let size = SIZE;
function place() {
  const page = document.documentElement.clientWidth;
  const copy = document.querySelector('.copy').getBoundingClientRect();
  const box = host.parentElement.getBoundingClientRect();
  // At its widest an object is as wide as the fit; beside the text it may
  // pass briefly over the empty edge of that column.
  const beside = copy.right <= box.left;
  size = Math.min(SIZE, beside ? (page - copy.right) / (ascii.fit * 0.93) : (page - 16) / ascii.fit);
  const right = box.left + box.width / 2 + ascii.fit * size * 0.5;
  host.style.translate = `${Math.min(0, page - 8 - right)}px`;
}
place();

const pointer = { x: 0, y: 0 };
const eased = { x: 0, y: 0 };

function draw(index, progress, time) {
  const object = objects[index];
  const v = progress * 2 - 1; // -1 … 1, 0 facing you
  // Lingers a little at the front, where the object reads best.
  const yaw = (-Math.PI / 2) * (0.42 * v + 0.58 * v ** 3);
  const dark = isDark();
  object.pose(yaw, 0.1 + eased.y * 0.35, eased.x * 0.35, Math.sin(time * 1.1) * 0.08, time, eased, dark);
  ascii.render(object, {
    size,
    scatter: smooth(0.78, 1, Math.abs(v)),
    seed: index + (v > 0 ? 0.5 : 0),
    time,
    dark,
  });
}

let index = 0;
let progress = 0.12; // the first object is already forming as the page opens
let time = 0;
let last = 0;
function frame(now) {
  const step = Math.min(0.05, (now - last) / 1000);
  last = now;
  time += step;
  progress += step / (objects[index].seconds || SECONDS);
  if (progress >= 1) {
    progress -= 1;
    index = (index + 1) % objects.length;
  }
  eased.x += (pointer.x - eased.x) * 0.07;
  eased.y += (pointer.y - eased.y) * 0.07;
  draw(index, progress, time);
}

// Without motion, the mark simply sits there at an angle.
const still = () => draw(0, 0.36, 0);
const play = (on) => ascii.renderer.setAnimationLoop(on && !stillMotion.matches ? frame : null);

let onScreen = true;
new IntersectionObserver(([entry]) => play((onScreen = entry.isIntersecting))).observe(host);
stillMotion.addEventListener('change', () => {
  play(onScreen);
  if (stillMotion.matches) still();
});
new ResizeObserver(() => {
  ascii.resize();
  place();
  if (stillMotion.matches) still();
}).observe(host);
new MutationObserver(() => stillMotion.matches && still())
  .observe(document.documentElement, { attributeFilter: ['data-theme'] });

window.addEventListener('pointermove', (e) => {
  pointer.x = e.clientX / window.innerWidth - 0.5;
  pointer.y = e.clientY / window.innerHeight - 0.5;
});

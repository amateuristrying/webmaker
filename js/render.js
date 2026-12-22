// Shared by the editor, the preview and the exporter so all draw elements the same way.
import { fontStack } from './fonts.js';

export const VIEWS = {
  web: { label: 'Web', width: 1440, screen: 900 },
  mobile: { label: 'Mobile', width: 390, screen: 844 },
};

export const ANIMATIONS = {
  none: 'None',
  'fade-in': 'Fade in',
  'slide-up': 'Slide up',
  'slide-left': 'Slide in from the right',
  'slide-right': 'Slide in from the left',
  'zoom-in': 'Zoom in',
  float: 'Gentle float (loops)',
  parallax: 'Parallax on scroll',
};

export const HOVERS = {
  none: 'None',
  lift: 'Lift with shadow',
  grow: 'Grow slightly',
  glow: 'Glow',
  tilt: 'Tilt',
};

export function pathD(points) {
  if (points.length < 3) return 'M' + points.map((p) => p.join(' ')).join(' L');
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    d += ` Q${x} ${y} ${(x + nx) / 2} ${(y + ny) / 2}`;
  }
  const last = points.at(-1);
  return d + ` L${last[0]} ${last[1]}`;
}

function svgNode(tag, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

// opts.n: the number shown on a comment pin.
export function renderElement(el, opts = {}) {
  const node = document.createElement('div');
  node.className = `el el-${el.type}`;
  node.dataset.id = el.id;
  node.style.left = el.x + 'px';
  node.style.top = el.y + 'px';

  if (el.type === 'image') {
    node.style.width = el.w + 'px';
    node.style.height = el.h + 'px';
    const img = new Image();
    img.src = el.src;
    img.alt = el.name || '';
    img.draggable = false;
    node.append(img);
  } else if (el.type === 'text') {
    if (el.w) {
      node.style.width = el.w + 'px';
      node.classList.add('wrap');
    }
    node.style.fontSize = el.fontSize + 'px';
    node.style.color = el.color;
    if (el.fontFamily) node.style.fontFamily = fontStack(el.fontFamily);
    if (el.fontWeight) node.style.fontWeight = el.fontWeight;
    if (el.italic) node.style.fontStyle = 'italic';
    if (el.align) node.style.textAlign = el.align;
    if (el.lineHeight) node.style.lineHeight = el.lineHeight;
    node.textContent = el.text;
  } else if (el.type === 'path') {
    node.style.width = el.w + 'px';
    node.style.height = el.h + 'px';
    const d = pathD(el.points);
    const svg = svgNode('svg', { viewBox: `0 0 ${el.w} ${el.h}`, preserveAspectRatio: 'none' });
    const line = { d, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
    svg.append(
      svgNode('path', { ...line, class: 'hit', stroke: 'transparent', 'stroke-width': el.stroke + 14 }),
      svgNode('path', { ...line, stroke: el.color, 'stroke-width': el.stroke }),
    );
    node.append(svg);
  } else if (el.type === 'comment') {
    node.textContent = opts.n ?? '';
    node.title = el.text || 'Empty comment';
    if (el.resolved) node.classList.add('resolved');
  }
  return node;
}

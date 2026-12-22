// Built-in fonts (Google Fonts + system) and the user's uploaded fonts.

export const FONTS = [
  'Inter', 'Poppins', 'Montserrat', 'Space Grotesk', 'DM Sans',
  'Playfair Display', 'DM Serif Display', 'Lora', 'Bebas Neue',
  'JetBrains Mono', 'Caveat', 'Georgia', 'Helvetica', 'system-ui',
];

const GOOGLE = [
  'Inter:wght@300;400;500;600;700;800;900', 'Poppins:wght@300;400;500;600;700;800;900',
  'Montserrat:wght@300;400;500;600;700;800;900', 'Space+Grotesk:wght@300;400;500;600;700',
  'DM+Sans:wght@300;400;500;600;700;800;900', 'Playfair+Display:wght@400;500;600;700;800;900',
  'DM+Serif+Display', 'Lora:wght@400;500;600;700', 'Bebas+Neue',
  'JetBrains+Mono:wght@300;400;500;600;700;800', 'Caveat:wght@400;500;600;700',
];
const googleUrl = (specs) => 'https://fonts.googleapis.com/css2?' + specs.map((f) => 'family=' + f).join('&') + '&display=swap';
const familyOf = (spec) => spec.split(':')[0].replace(/\+/g, ' ');

export function loadBuiltInFonts() {
  if (document.getElementById('google-fonts')) return;
  const link = document.createElement('link');
  link.id = 'google-fonts';
  link.rel = 'stylesheet';
  link.crossOrigin = 'anonymous'; // lets the image exporter read and embed these fonts
  link.href = googleUrl(GOOGLE);
  document.head.append(link);
}

// Uploaded fonts are stored as data URLs and declared with @font-face
// (a <style> rule, not the FontFace API, so the image exporter sees them too).
export function registerCustomFonts(fonts = []) {
  let style = document.getElementById('custom-fonts');
  if (!style) {
    style = document.createElement('style');
    style.id = 'custom-fonts';
    document.head.append(style);
  }
  style.textContent = fonts.map(fontFace).join('\n');
}
const fontFace = (f) => `@font-face { font-family: "${f.name}"; src: url(${f.src}); font-display: block; }`;

// The @font-face rules needed to draw some text elements, with the font files inlined, for the
// image exporter. Left to itself it downloads every built-in font again for each image.
const fontFiles = new Map(); // font file URL -> Promise of a data URL
export async function embeddedFontCSS(elements, customFonts = []) {
  const texts = elements.filter((e) => e.type === 'text');
  const families = new Set(texts.map((e) => e.fontFamily));
  const custom = customFonts.filter((f) => families.has(f.name)).map(fontFace);
  const google = GOOGLE.filter((f) => families.has(familyOf(f)));
  if (!google.length) return custom.join('\n');

  const chars = new Set(texts.flatMap((e) => [...e.text].map((c) => c.codePointAt(0))));
  const css = await (await fetch(googleUrl(google))).text();
  const faces = (css.match(/@font-face\s*{[^}]*}/g) || []).filter((face) => coversAny(face, chars));
  const inlined = faces.map(async (face) => {
    const url = face.match(/url\((https:[^)]+)\)/)?.[1];
    if (!url) return face;
    if (!fontFiles.has(url)) fontFiles.set(url, fetchDataURL(url));
    return face.replace(url, await fontFiles.get(url));
  });
  return [...custom, ...(await Promise.all(inlined))].join('\n');
}

// Google splits each font into files by unicode-range; true if this one has a character we need.
function coversAny(face, chars) {
  const ranges = face.match(/unicode-range:\s*([^;}]+)/)?.[1];
  if (!ranges) return true;
  return ranges.split(',').some((range) => {
    const [from, to = from] = range.trim().replace(/^U\+/i, '').split('-').map((h) => parseInt(h, 16));
    return [...chars].some((c) => c >= from && c <= to);
  });
}

async function fetchDataURL(url) {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export const fontStack = (family) => (family ? `"${family}", system-ui, sans-serif` : '');

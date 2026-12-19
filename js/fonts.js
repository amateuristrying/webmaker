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
export const GOOGLE_FONTS_URL =
  'https://fonts.googleapis.com/css2?' + GOOGLE.map((f) => 'family=' + f).join('&') + '&display=swap';
export const isGoogleFont = (name) => GOOGLE.some((f) => f.split(':')[0].replace(/\+/g, ' ') === name);

export function loadBuiltInFonts() {
  if (document.getElementById('google-fonts')) return;
  const link = document.createElement('link');
  link.id = 'google-fonts';
  link.rel = 'stylesheet';
  link.crossOrigin = 'anonymous'; // lets the image exporter read and embed these fonts
  link.href = GOOGLE_FONTS_URL;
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
  style.textContent = fonts
    .map((f) => `@font-face { font-family: "${f.name.replace(/"/g, '')}"; src: url(${f.src}); font-display: block; }`)
    .join('\n');
}

export const fontStack = (family) => (family ? `"${family}", system-ui, sans-serif` : '');

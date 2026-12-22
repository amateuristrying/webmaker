// Everything agent-facing: the instructions coding agents get (AGENTS.md / CLAUDE.md),
// the kickoff prompt to paste, and "Build with Claude", which runs Claude from the browser.

export const STACKS = {
  html: 'Plain HTML, CSS and JavaScript',
  'react-tailwind': 'React + Tailwind CSS (Vite)',
  next: 'Next.js + Tailwind CSS',
  vue: 'Vue 3 (Vite)',
  astro: 'Astro',
};

const SDK_URL = 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.24.0/+esm'; // pinned: this code handles the user's API key
const MODEL = 'claude-opus-5-5';

export function kickoffPrompt(project) {
  return (
    `Build the website "${project.name}" from the Webmaker kit in this folder. ` +
    'Read AGENTS.md and BRIEF.md first, then look at every image in screens/ before writing code. ' +
    'Follow the workflow in AGENTS.md, and finish by comparing the running site against each screen.'
  );
}

export function agentInstructions(project) {
  const s = project.settings || {};
  const colors = (s.colors || []).filter(Boolean);
  const lines = [
    `# Agent instructions — ${project.name}`,
    '',
    'You are a senior front-end engineer building a website from a Webmaker design kit. ' +
      'The designer laid out every page visually; turn it into a production-quality site that matches the design closely.',
    '',
    '## The project',
    '',
    `- What it is: ${s.description || '(not described — infer it from the screens)'}`,
  ];
  if (s.style) lines.push(`- Look and feel: ${s.style}`);
  if (colors.length) lines.push(`- Brand colors: ${colors.join(', ')}`);
  if (s.defaultFont) lines.push(`- Main font: ${s.defaultFont}`);
  lines.push(
    `- Build it with: ${STACKS[s.stack] || STACKS.html}`,
    '',
    '## Read first',
    '',
    '1. `BRIEF.md` — every page and view (web 1440px, mobile 390px) with each element: position, text, font, behaviour, notes, and the numbered comments.',
    '2. `screens/` — the visual source of truth, one PNG per screen. Look at all of them before writing code.',
    '3. `assets/` — the original images, and `assets/fonts/` for uploaded fonts.',
    '',
    '## Rules',
    '',
    '- Images marked **asset** ship as-is from `assets/`. Never redraw, regenerate, recolor or substitute them. Keep their aspect ratio.',
    '- Images marked **reference** are screenshots of something to recreate in code (a section, a component, a layout). Do not ship the screenshot itself.',
    '- Match the layout, spacing, sizes and visual hierarchy of the screens. Positions in the brief are measured at 1440px (web) and 390px (mobile): translate them into a real responsive layout (flex/grid), not absolute positioning.',
    '- Web and mobile are the same pages: build one responsive site and use the mobile screens for small breakpoints. Where a page has no mobile design, derive a sensible one from the web layout.',
    '- Text is real copy unless it reads like an instruction to you ("illustration goes here", "make this bigger") — then follow it instead of rendering it.',
    '- Hand-drawn strokes are annotations (arrows, circles, underlines for emphasis). Interpret them; do not render them.',
    '- Numbered comments are change requests from the designer. Address every unresolved one.',
    '- Implement every behaviour in the brief: entrance animations, hover effects and links. Honour `prefers-reduced-motion`.',
    '- Use the listed fonts: load the Google Fonts, and `@font-face` the files in `assets/fonts/`.',
    '- Pages that list an existing URL already exist. Change only what the brief marks on them.',
    '- Use semantic HTML, real alt text, visible focus states and sufficient contrast.',
    '',
    '## Workflow',
    '',
    '1. Read `BRIEF.md` and view every screen.',
    '2. Plan the pages, sections and shared components (header, footer, buttons). Note anything ambiguous.',
    `3. Build it with ${STACKS[s.stack] || STACKS.html}.`,
    '4. Run it and compare it with each screen at 1440px and 390px wide. Fix the differences.',
    '5. Report what you built, which comments you resolved, and anything you were unsure about.',
  );
  return lines.join('\n') + '\n';
}

// One self-contained index.html, written by Claude from the kit.
// kit: { brief, screens: [{ path, base64 }] }; currentHtml: the last build, to update instead of starting over.
export async function buildWithClaude({ apiKey, project, kit, currentHtml, request, onText, signal }) {
  const { default: Anthropic } = await import(SDK_URL);
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });

  const system =
    agentInstructions(project) +
    [
      '',
      '## This run',
      '',
      'You are running inside Webmaker without tools, so skip the run-and-compare step and the final report.',
      'Reply with one complete, self-contained `index.html` in a single ```html code block and nothing after it:',
      '- Plain HTML, CSS and JavaScript for this preview, whatever stack is listed above. Inline all CSS and JS; no build step.',
      '- Reference images exactly as `assets/<file>` and fonts as `assets/fonts/<file>`, using the paths in the brief. Webmaker serves them.',
      '- The page runs in a sandbox: do not use localStorage, sessionStorage, cookies or IndexedDB.',
      '- If there is more than one page, put them all in this file with hash routing (`#/page-name`) and working navigation between them.',
    ].join('\n');

  const content = [{ type: 'text', text: kit.brief }];
  for (const s of kit.screens) {
    content.push({ type: 'text', text: `Screen \`${s.path}\`:` });
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: s.base64 } });
  }
  let task = currentHtml
    ? `Here is the index.html you built last time:\n\n\`\`\`html\n${currentHtml}\n\`\`\`\n\nUpdate it to match the design and brief above, keeping what already works.`
    : 'Build the site now.';
  if (request?.trim()) task += `\n\nThe designer also asks:\n${request.trim()}`;
  content.push({ type: 'text', text: task });

  const stream = client.beta.messages.stream(
    {
      model: MODEL,
      max_tokens: 64000,
      output_config: { effort: 'high' },
      // If a safety classifier declines, the API re-runs the request on a fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content }],
    },
    { signal },
  );

  let text = '';
  stream.on('text', (delta) => {
    text += delta;
    onText?.(text);
  });
  const message = await stream.finalMessage();

  if (message.stop_reason === 'refusal') throw new Error('Claude declined to build this. Try rewording your notes.');
  if (message.stop_reason === 'max_tokens') throw new Error('The site was too long to finish in one reply. Try fewer pages or simpler instructions.');

  const all = message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  const match = all.match(/```html\s*([\s\S]*?)```/);
  const html = (match ? match[1] : all).trim();
  if (!/<html|<body|<!doctype/i.test(html)) throw new Error('Claude did not return an HTML page. Try again.');
  return { html, usage: message.usage };
}

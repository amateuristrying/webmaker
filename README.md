# Webmaker

A sketchpad for AI-built websites. Lay out pages with your own screenshots, illustrations, text and
drawings, or draw on top of a site running on localhost, then export a kit a coding agent can build from.

## Run it

It is a static site with no build step:

```bash
python3 -m http.server 5173
```

Then open http://localhost:5173. Use an address, not the file itself: browsers don't load modules from `file://`.

To deploy on Cloudflare Pages: no framework preset, no build command, output directory `/`.

## What's where

| File | Does |
| --- | --- |
| `index.html`, `js/landing.js` | Landing page |
| `js/ascii.js`, `js/objects.js` | Its ASCII renderer, and the 3D objects it draws |
| `app.html`, `js/app.js` | The editor |
| `preview.html`, `js/preview.js` | Live preview with transitions, hover effects and links |
| `built.html` | Sandboxed frame that shows a site made by Build with Claude |
| `js/render.js` | Draws an element; shared by the editor, preview and exporter |
| `js/project.js` | The shape of a project, and the cleaning of anything loaded or pasted |
| `js/snap.js` | Snapping while dragging |
| `js/export.js` | The AI kit (brief, screens, assets) and long PNG/JPEG images |
| `js/agent.js` | Agent instructions, the kickoff prompt and Build with Claude |
| `js/fonts.js` | Built-in and uploaded fonts |
| `js/store.js` | IndexedDB storage |

## Your data

Projects and the optional Claude API key stay in your browser, per site address. Use ⚙ → Save project file to
move a project elsewhere. The key is never part of a project file or an export. Build with Claude sends the design
straight from the browser to the Claude API and uses your credits.

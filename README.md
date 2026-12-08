# Al-Qafila exhibition invitation

A bilingual (Arabic first, then English), mobile-first, two-screen invitation:

1. **تفاصيل الدعوة | Invitation Details**: logo, invitation, engraved bearing, event data plate
2. **تاريخ الشركة | Company History**: 1994 as the anchor (or a timeline when more milestones are added)

Each screen is exactly one visible viewport (`100dvh`, safe-area padding inside). Native CSS scroll snapping moves between them, and a labeled control on each screen does the same.

## Open it now (no install)

Double-click **`dist/index.html`**. It works straight from disk.
(The `index.html` in the project root is only the source template. It shows a short note telling you where to go.)

## Run

Needs Node 20 or newer.

```bash
npm install
npm run dev        # preview: unconfirmed fields are shown, marked with dashed lines
npm run build      # public build in dist/: unconfirmed fields are left out
npm run preview    # serve dist/ locally
```

`dist/` is a static site with relative paths. Open it from disk, or upload the folder to any web host (GitHub Pages, Netlify, cPanel and so on).

## Control panel

Open **`/admin/`** on the live site: https://omarkraym.github.io/alqafila-invitation/admin/

- Sign in with a GitHub fine-grained token: Repository access → only `alqafila-invitation`; Permissions → Contents: Read and write (optional: Actions: Read, to see the deploy status). The panel shows these steps too.
- Edit the event fields and company milestones, tick «مؤكد» for official values, watch the live preview (phone / desktop, visitor view / with drafts), then press «حفظ ونشر».
- Saving commits `src/content.json` to `main`. The GitHub Pages workflow rebuilds the page in about a minute.
- The panel blocks saving a confirmed field that is empty or still a `[placeholder]`, and warns if someone else changed the file meanwhile.
- The token stays in that browser only. Anyone without a token sees only the sign-in form.

**Countdown:** screen 1 shows a countdown beside the logo, to the first exhibition day at the opening hour taken from «الوقت» (Libya time, `event.timezone` = `+02:00`; midnight if the hours are not confirmed). It appears only when the date is confirmed, shows «المعرض مفتوح الآن | Open now» during the exhibition, and hides after it ends. The panel has an on/off switch under «التاريخ».

The bearing engraving (company names, 1994) is part of the rendered image, so it is not edited in the panel.

## Edit the content by hand

All text and event data live in **`src/content.json`** (`src/content.js` just loads it):

- Each field stores its value once, with Arabic and English labels.
- A shared value (booth `B-12`, hall, hours) is shown once. A value that differs by language uses `{ ar, en }`.
- `confirmed: false` → shown only in `npm run dev`. Set `confirmed: true` once the detail is official.
- «عرض الموقع | View map» appears only when `event.mapUrl` has an official link and is confirmed. It sits on the venue line.
- Company history: add milestones only from company records. With 1 milestone you get the editorial 1994 screen. With 2 or more you get a timeline (vertical on narrow screens, horizontal on wide ones).

The page text is rendered into `index.html` at build time (`vite.config.js` + `src/render/page.js`), so it shows without JavaScript. `src/main.js` adds only small enhancements: focus moves after navigation, one wheel step = one screen, snapping loosens when enlarged text makes a screen taller.

## Project layout

```
src/content.json          the one editable content file (edited by /admin/)
admin/                    control panel (GitHub API, live preview)
src/render/page.js        reusable bilingual components → HTML
src/styles/main.css       tokens (colour, type, spacing) + layouts
src/main.js               navigation enhancements
public/assets/            logo (transparent, cleaned), emblem, bearing renders
tests/fit.test.mjs        screen-fit acceptance test
tests/fixtures/           TEST-ONLY data (longest name, 4-milestone timeline)
tools/clean_logo.py       logo edge clean-up + emblem/name spacing
tools/bearing/            engraved bearing: texture + Blender Cycles render
```

## Fonts

Alexandria (Arabic) and Archivo (English) are self-hosted through `@fontsource-variable`. The logo keeps its own lettering, as an image.

## The bearing

The bearing is a still, photo-real 3D render made with Blender Cycles. The engraving is mapped onto the outer ring's face:

- top arc: `AL-QAFILA CO. (J.S.C) ◆ شركة القافلة`
- opposite arc: `EST. 1994 ◆ تأسست عام 1994م`

The Arabic is shaped by Chrome, so the letters stay joined. To render it again (for example after a name change):

```bash
node tools/bearing/engraving.mjs                          # outer-ring text texture
python3 tools/bearing/emblem_mask.py public/assets/alqafila-emblem.png
# Blender as a Python module (needs Python 3.11): pip install bpy
python3.11 tools/bearing/render.py --size 1800 --samples 96   # about 10 min on 2 CPU cores
python3 tools/bearing/export.py tools/bearing/out/bearing.png public/assets
```

## Test

```bash
npm run build:test     # builds the longest-name fixture into dist-test/
npm run test:fit       # serves it and runs every check in Chrome
npm run build && npm run test:admin   # control panel with a fake GitHub API
npm run build && node tests/countdown.test.mjs   # countdown before / during / after, fake clock
CHROME=/path/to/chrome OUT_DIR=dist npm run test:fit   # another browser path or build
```

See `TEST-REPORT.md` for what was actually tested.

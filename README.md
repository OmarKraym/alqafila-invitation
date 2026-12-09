# Al-Qafila exhibition invitation

Official B2B invitation for the Al-Qafila Company (industrial bearings) booth.
Arabic page `/` (right-to-left) and English page `/en/` (left-to-right), one switch in the header.

Live: https://omarkraym.github.io/alqafila-invitation/ · Control panel: `/admin/`

## Page structure

1. **Hero:** logo, headline «دعوة لزيارة جناحنا في [اسم المعرض]», one-sentence value proposition,
   «احجز موعد زيارة» (jumps to booking), «أضف إلى التقويم» (downloads `invite.ics`), countdown, engraved bearing.
2. **Visit details:** venue (with official map link), hall & booth, dates, opening hours.
3. **Our solutions:** three cards, title + max two lines each.
4. **Booking:** one button that opens a WhatsApp chat with the company number (optional ready message).
5. **Company history:** short timeline (from company records only).
6. **Footer:** WhatsApp, website, email, QR image (placeholder in preview until an image is set).

Only **confirmed** fields reach the public page. Texts that start with «[مثال]» / «[Example]» are examples:
the panel refuses to confirm them until they are replaced with real text.

## Design system

- Font: IBM Plex Sans Arabic 400/500/700, self-hosted (`@fontsource/ibm-plex-sans-arabic`); `tabular-nums` for numbers.
- Colours (all text WCAG AAA ≥ 7:1): background `#F8FAFC`, surface `#FFFFFF`, border `#CBD5E1`,
  text `#0F172A`, secondary text `#334155`, accent `#9A3412` (7.3:1 on white; white on it 7.3:1).
- 8-point spacing: 8 / 16 / 24 / 32 / 64 px. Max width 1140 px. CSS logical properties throughout.
- No decorative motion. The countdown updates its numbers; smooth scrolling is off for reduced-motion users.

## Run

Needs Node 20 or newer.

```bash
npm install
npm run dev        # preview: unconfirmed fields and examples shown with a dashed outline
npm run build      # public build in dist/ (Arabic, English, admin, invite.ics)
npm run preview    # serve dist/ locally
```

`dist/index.html` also works by double-click (file://). Pushing to `main` deploys to GitHub Pages.

## Control panel (`/admin/`)

Sign in with a GitHub fine-grained token: Repository access → only `alqafila-invitation`;
Permissions → Contents: Read and write (optional: Actions: Read for the deploy status).
Sections follow the page: value proposition, visit details (+ countdown switch), three solutions,
WhatsApp number and ready message, website, email, QR image, company history.
Preview in Arabic or English, phone or desktop, visitor view or with drafts. «حفظ ونشر» commits
`src/content.json`; the site rebuilds in about a minute.

## Edit by hand

All content lives in `src/content.json`. Field shape: `{ "value": …, "confirmed": true|false }`;
`value` is either one shared string (booth, hours, phone) or `{ "ar": …, "en": … }`.
`event.timezone` is the event's UTC offset (`+02:00`, Libya) used by the countdown and the calendar file.

## Project layout

```
src/content.json          all content (edited by /admin/)
src/render/page.js        page sections → HTML, invite.ics
src/styles/main.css       design tokens and layout
src/main.js, countdown.js small enhancements (focus after jump, countdown)
index.html, en/index.html Arabic and English page templates
admin/                    control panel (GitHub API, live preview)
public/assets/            logo, emblem, bearing renders
tests/                    page, admin and countdown tests; fixtures are test-only data
tools/                    logo clean-up, bearing engraving texture and Blender render
```

## Test

```bash
npm test     # page test (longest texts) + admin (fake GitHub API) + countdown (fake clock)
OUT_DIR=dist npm run test:page                         # the real public build
BASE_URL=file://$PWD/dist/index.html npm run test:page # opened from disk
```

## Re-render the bearing

The engraving still uses Alexandria and Archivo (dev dependencies only; the page itself uses IBM Plex Sans Arabic).

```bash
node tools/bearing/engraving.mjs
python3 tools/bearing/emblem_mask.py public/assets/alqafila-emblem.png
python3.11 tools/bearing/render.py --size 1800 --samples 96   # Blender as a module: pip install bpy
python3 tools/bearing/export.py tools/bearing/out/bearing.png public/assets
# English page: the bearing turned the other way (lights mirrored, engraving still readable)
python3.11 tools/bearing/render.py --mirror --out tools/bearing/out/bearing-mirror.png --size 1800 --samples 96
python3 tools/bearing/export.py tools/bearing/out/bearing-mirror.png public/assets bearing-en
```

# Screen-fit test report

Date: 8 December 2026. Tool: `tests/fit.test.mjs` (Playwright driving Google Chrome, headless).

## Content tested

| Build | Content | Result |
|---|---|---|
| `dist-test/` | **Longest-name fixture**: a 70-character Arabic name and an 86-character English name (invented test names), with every event field confirmed and a map link | 144 / 144 pass |
| `dist-test-timeline/` | Same data + 4 milestones (invented test text, to check the timeline layout only) | 144 / 144 pass |
| `dist/` | Real public build from `src/content.js` (only 1994 is confirmed, so the event fields are left out) | 144 / 144 pass |

Each build was tested twice: served over http (`vite preview`) and opened straight from disk (`file://…/index.html`, the same as a double-click). Both pass.

## Sizes and what was checked at each

At 320×568, 390×844, 844×390, 768×1024, 1366×768 and 1920×1080 (phones and tablet with mobile + touch emulation):

- Page height = exactly 2 × viewport height (±2 px); each screen = 1 viewport (±1 px).
- Every text element and image of both screens sits inside its screen and the viewport. No horizontal overflow.
- No overlap between the main blocks (logo, text, bearing, plate, controls / heading, 1994, milestones, control).
- No internal scroll area and no clipped text, including text inside each plate cell.
- Smallest font size ≥ 12 px.
- Labeled control → screen 2 aligned; its heading, every milestone and the return control are visible together; focus moves to the heading. Return control → screen 1.
- Keyboard: Page Down → screen 2, Arrow Up → screen 1.
- Phones/tablet: one finger flick (raw touch events) → screen 2, and one flick back → screen 1.
- Desktop: one mouse-wheel step → screen 2, one step back → screen 1.
- Browser bars: the viewport grows by 80 px (portrait) / 50 px (landscape), as when bars hide, then shrinks back. Fit is re-checked both times.
- Text enlarged to 160 %: no clipping, no horizontal overflow; screens grow and snapping loosens, so every word can be reached.
- Reduced motion: the control jumps without animation.

Live resize sweep in one page, fit re-checked at each step: 320×568 → 360×640 → 390×844 → 412×915 → 600×960 → 768×1024 → 844×390 → 932×430 → 1024×768 → 1280×720 → 1366×768 → 1440×900 → 1920×1080 → 2560×1440 → 1366×768 → 320×568.

## Measured sizes (longest-name fixture)

| Viewport | Bearing (px) | Arabic exhibition name | Logo height |
|---|---|---|---|
| 320×568 | 81 | 17 px | 46 px |
| 390×844 | 259 | 17 px | 69 px |
| 844×390 | 264 | 17 px | 52 px |
| 768×1024 | 243 | 33 px | 84 px |
| 1366×768 | 517 | 31 px | 63 px |
| 1920×1080 | 614 | 43 px | 88 px |

Long names are set slightly smaller (down to 80 %, never below 17 px Arabic / 16 px English). Shorter real names will be larger.

## Added later (same day)

- Countdown beside the logo, visible during every fit check above (all builds pass 144/144 over http and from disk). `tests/countdown.test.mjs`: before start shows the right days/hours/minutes/seconds and ticks each second; during the exhibition shows «Open now»; after the end it hides (7/7).
- Touch: a short flick sometimes snapped back with CSS snapping alone (5 of 20 at 320×568). A small helper now finishes the move. After it: 120/120 swipes landed right (390×844, 320×568, 844×390).
- Control panel `/admin/`: 25/25 with a fake GitHub API (sign-in errors, placeholder blocked, Arabic saved intact, live preview, deploy status, conflict, read-only key).

- Design pass (studio light and grid, grounded bearing with desktop tilt, one entrance, plate icons, countdown digit roll, new history timeline): all builds 144/144 over http and from disk; panel 25/25; countdown 7/7. Plate icons are hidden at widths ≤ 360 px so 320×568 still fits with the longest name.

## Limits: what was NOT tested

- Only the Chrome engine. Not tested in Safari (iPhone) or Firefox, and not on real devices.
- Browser bars were simulated by resizing the viewport. The listed sizes were treated as the visible viewport **with bars showing**. Real iOS Safari behaviour should be checked on a phone.
- Text zoom was simulated by setting the root font size to 160 %, not through the browser's own text-size setting.
- At 320×568 the longest name fits, but the bearing shrinks to about 81 px. This follows the spec rule "reduce the bearing first".
- The real exhibition name, dates, venue, hall, booth and map link are still placeholders. Run the test again with the real data (`npm run build:test` after copying it into `tests/fixtures/longest.js`, or `OUT_DIR=dist`).

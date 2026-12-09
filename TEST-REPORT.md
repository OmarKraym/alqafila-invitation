# Test report

Date: 9 December 2026. Tools: Playwright driving Google Chrome (headless).
Structure tested: single scrolling page in five sections plus footer, Arabic `/` and English `/en/`.

## Builds

| Build | Content | Page test (http) | Page test (file://) |
|---|---|---|---|
| `dist-test/` | Every field confirmed, longest texts (invented test data) | 108 / 108 | 108 / 108 |
| `dist-test-timeline/` | Same + 4 history milestones (invented) | 108 / 108 | 108 / 108 |
| `dist/` | Real public content from `src/content.json` | 104 / 104 | 104 / 104 |

## What the page test checks

At 320×568, 390×844, 844×390, 768×1024, 1366×768 and 1920×1080, for Arabic and English:

- `<html lang dir>` correct (ar/rtl, en/ltr); no sideways scrolling; nothing clipped or outside the page width.
- Smallest text ≥ 14 px.
- **WCAG AAA contrast for every visible piece of text** (≥ 7:1, or ≥ 4.5:1 for large text), measured from computed colours.
- Buttons, language switch and footer links ≥ 44 px tall.
- Sections in order: hero, visit details, solutions, booking, history, footer.
- WhatsApp links are `https://wa.me/<digits>?text=…`.
- No `[placeholder]` text on the page; no running animations.
- At 390×844 and 1366×768: «احجز موعد زيارة» brings the booking section into view and moves focus to it;
  `invite.ics` is a valid calendar file with no line over 75 bytes; the language switch opens the other language.

## Other tests

- Control panel with a fake GitHub API: 30 / 30 (sign-in errors, read-only key, examples cannot be confirmed,
  short WhatsApp number blocked, Arabic saved intact, live preview in Arabic and English, deploy status, conflict).
- Countdown with a fake clock: 7 / 7 (before start, ticking, open now, hidden after the end).

## Not tested

- Only the Chrome engine; not Safari or Firefox, not real devices.
- The WhatsApp chat itself (the link opens WhatsApp outside the page).
- Importing `invite.ics` into Google, Apple and Outlook calendars (the file follows RFC 5545).

/**
 * Renders the invitation page to HTML at build time (see vite.config.js),
 * and inside the control panel's live preview. Pure functions.
 *
 * renderPage(content, { mode, lang, assetBase, otherLangHref })
 *   mode 'public'  → only confirmed fields
 *   mode 'preview' → every field; unconfirmed ones are marked as drafts
 *   lang 'ar' | 'en'
 */

import { withDefaults } from '../content-defaults.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const LOCALE = { ar: 'ar-LY-u-nu-latn', en: 'en-GB' };
const isShown = (field, mode) => !!field && (field.confirmed || mode === 'preview');
const draft = (field) => (field && !field.confirmed ? ' data-draft' : '');
const t = (obj, lang) => (obj && typeof obj === 'object' ? obj[lang] ?? obj.ar : obj);

/* ------------------------------------------------------------------ icons */

const svg = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ICONS = {
  venue: svg('<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  booth: svg('<path d="M3 21V9l9-6 9 6v12"/><path d="M9 21v-6h6v6M2 21h20"/>'),
  dates: svg('<rect x="3" y="4.5" width="18" height="16.5" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>'),
  hours: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2.5"/>'),
  calendar: svg('<rect x="3" y="4.5" width="18" height="16.5" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M12 13v5M9.5 15.5h5"/>'),
  arrowDown: svg('<path d="M12 5v14M6 13l6 6 6-6"/>'),
  whatsapp: svg('<path d="M4 20l1.3-4A8 8 0 1 1 8 18.7L4 20Z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1.2-1.3-2-1-1 .8a4 4 0 0 1-2.2-2.2l.8-1-1-2L9 9.5Z"/>'),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z"/>'),
  mail: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6 8.5 7 8.5-7"/>'),
  map: svg('<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  // fields of activity (drawn for this page: line icons, 24 px grid)
  bearings: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.6"/><circle cx="12" cy="5.8" r="1.4"/><circle cx="17.4" cy="8.9" r="1.4"/><circle cx="17.4" cy="15.1" r="1.4"/><circle cx="12" cy="18.2" r="1.4"/><circle cx="6.6" cy="15.1" r="1.4"/><circle cx="6.6" cy="8.9" r="1.4"/>'),
  belts: svg('<path d="M6.5 7.5h11a4.5 4.5 0 0 1 0 9h-11a4.5 4.5 0 0 1 0-9Z"/><circle cx="6.5" cy="12" r="2"/><circle cx="17.5" cy="12" r="2"/>'),
  crusher: svg('<path d="M4 3.5 9 20h6l5-16.5"/><path d="M8 9.5h8M9.8 15h4.4"/><path d="M3 20.5h18"/>'),
  equipment: svg('<path d="M14.7 6.3a4 4 0 0 0-5.3 5.3L3.5 17.5a1.8 1.8 0 0 0 2.5 2.5l5.9-5.9a4 4 0 0 0 5.3-5.3l-2.5 2.5-2.3-.4-.4-2.3 2.7-2.3Z"/>'),
  field: svg('<rect x="5" y="5" width="14" height="14" rx="3"/><path d="M9 12h6"/>'),
};

/* ------------------------------------------------------------------ values */

function formatDates({ start, end }, lang) {
  const s = new Date(`${start}T00:00:00Z`);
  const e = new Date(`${end || start}T00:00:00Z`);
  const f = new Intl.DateTimeFormat(LOCALE[lang], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return +s === +e ? f.format(s) : f.formatRange(s, e);
}

/** "10:00 – 18:00" → ['10:00', '18:00'] */
export const times = (v) => (typeof v === 'string' ? v.match(/\b\d{1,2}:\d{2}\b/g) || [] : []).map((x) => x.padStart(5, '0'));

/** Start and end of the exhibition as ISO strings with the event's UTC offset. */
/** Opening and closing time, only when both are there and closing comes after opening. */
export function visitHours(content, mode = 'public') {
  const h = content.event.hours;
  if (!isShown(h, mode)) return null;
  const [open, close] = times(h.value);
  return open && close && open < close ? { open, close } : null;
}

export function eventSpan(content, mode = 'public') {
  const ev = content.event;
  if (!isShown(ev.dates, mode) || !ev.dates.value?.start) return null;
  const tz = ev.timezone || '+02:00';
  const { open = '00:00', close } = visitHours(content, mode) || {};
  return {
    start: `${ev.dates.value.start}T${open}:00${tz}`,
    end: `${ev.dates.value.end || ev.dates.value.start}T${close || '23:59'}:00${tz}`,
  };
}

/** Shared values like "B-12" or "10:00 – 18:00" stay left-to-right inside Arabic text. */
const ltr = (v) => `<bdi dir="ltr" class="num">${esc(String(v).replace(/ ([–-]) /g, ' $1 '))}</bdi>`;

/** A file path from the content (site-relative), or a full / data URL from the panel preview. */
const assetUrl = (path, assetBase) => (/^(https?:|data:|blob:)/.test(path) ? path : assetBase + String(path).replace(/^\//, ''));
const customImage = (field, mode) => (isShown(field, mode) && field.value ? field.value : '');

const waDigits = (v) => String(v || '').replace(/\D/g, '');
const waLink = (content, lang) => {
  const c = content.contact;
  const msg = t(c.whatsappMessage, lang);
  return `https://wa.me/${waDigits(c.whatsapp.value)}${msg ? `?text=${encodeURIComponent(msg)}` : ''}`;
};

/* ------------------------------------------------------------------ blocks */

const fill = (str, vars) => String(str).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');

function logo(content, { mode, assetBase, alt }) {
  const custom = customImage(content.company.logo, mode);
  if (custom) return `<img class="bar-logo" src="${esc(assetUrl(custom, assetBase))}" alt="${esc(alt)}" decoding="async"${draft(content.company.logo)}>`;
  return `<picture class="bar-logo-wrap"><source media="(max-width: 359px)" srcset="${assetBase}assets/alqafila-emblem.png" width="256" height="266"><img class="bar-logo" src="${assetBase}assets/alqafila-logo.webp" width="1040" height="464" alt="${esc(alt)}" decoding="async"></picture>`;
}

function header(content, { lang, assetBase, otherLangHref, mode }) {
  const other = lang === 'ar' ? 'en' : 'ar';
  const alt = `${content.company.name.ar} — AL-QAFILA CO. (J.S.C)`;
  const year = content.company.founded;
  const tabs = content.screens.tabs
    .map((tab, i) => `<a class="bar-tab" href="#s${i + 1}" data-go="${i}"${i === 0 ? ' aria-current="true"' : ''}>${esc(fill(t(tab, lang), { year }))}</a>`)
    .join('');
  return `
<header class="bar">
  ${logo(content, { mode, assetBase, alt })}
  ${mode === 'preview' ? `<span class="draft-tag">${esc(t(content.ui.preview, lang))}</span>` : ''}
  <nav class="bar-nav" aria-label="${esc(t(content.screens.label, lang))}" data-no-drag>${tabs}</nav>
  <a class="bar-lang" href="${esc(otherLangHref)}" hreflang="${other}" lang="${other}" aria-label="${esc(content.ui.langName[other])}"><span class="lang-long">${esc(content.ui.langName[other])}</span>${other === 'en' ? '<span class="lang-short">EN</span>' : ''}</a>
</header>`;
}

function countdown(content, mode, lang) {
  const span = eventSpan(content, mode);
  const ui = content.ui.countdown;
  if (!span || !content.event.countdown?.enabled || !ui) return '';
  const unit = (k) =>
    `<span class="countdown__unit"><span class="countdown__num num" data-unit="${k}">00</span><span class="countdown__label">${esc(t(ui.units[k], lang))}</span></span>`;
  return (
    `<div class="countdown" data-countdown data-start="${esc(span.start)}" data-end="${esc(span.end)}" data-label="${esc(t(ui.caption, lang))}" role="timer" hidden${draft(content.event.dates)}>` +
    `<p class="countdown__caption">${esc(t(ui.caption, lang))}</p>` +
    `<div class="countdown__tiles" data-tiles>${['d', 'h', 'm', 's'].map(unit).join('')}</div>` +
    `<p class="countdown__open" data-open hidden><span class="countdown__dot" aria-hidden="true"></span>${esc(t(ui.open, lang))}</p>` +
    `</div>`
  );
}

/** "/ 01 ──── text": the screen's number, a rule, a short label (design-reference-03). */
const label = (n, text) =>
  `<p class="label"><bdi class="label__num num" dir="ltr">/ ${String(n).padStart(2, '0')}</bdi><span class="label__rule" aria-hidden="true"></span><span>${esc(text)}</span></p>`;

/** A display heading whose last part is set in grey, like the reference ("…THE WORLD"). */
const display = (tag, id, main, muted, attrs = '') =>
  `<${tag} class="display" id="${id}" tabindex="-1"${attrs}>${esc(main)}${muted ? ` <span class="display__muted">${esc(muted)}</span>` : ''}</${tag}>`;

const ARROW = svg('<path d="M7 17 17 7M9 7h8v8"/>');

/** Screen 01 — the invitation: the name as a large heading, the visit in a dark figures panel, two actions. */
function inviteScreen(content, ctx) {
  const { mode, lang, assetBase } = ctx;
  const ev = content.event;
  const name = isShown(ev.name, mode) ? t(ev.name.value, lang) : '';
  // grey line: the part of the name after " - " (often the city), otherwise the confirmed venue
  let main = name || t(content.hero.headlineWithoutName, lang);
  let muted = '';
  const cut = main.search(/\s[-–—]\s/);
  if (name && cut > 0) {
    muted = main.slice(cut).replace(/^\s[-–—]\s/, '');
    main = main.slice(0, cut);
  } else if (name && isShown(ev.venue, mode)) {
    muted = t(ev.venue.value, lang);
  }
  const vp = content.hero.valueProp;
  const lead = isShown(vp, mode) ? `<p class="lead"${draft(vp)}>${esc(t(vp.value, lang))}</p>` : '';

  const wa = content.contact.whatsapp;
  const span = eventSpan(content, mode);
  const actions = [
    isShown(wa, mode) && `<a class="btn btn--primary" href="${esc(waLink(content, lang))}" target="_blank" rel="noopener noreferrer"${draft(wa)}>${ICONS.whatsapp}<span>${esc(t(content.ui.ctaBook, lang))}</span><span class="btn__arrow">${ARROW}</span></a>`,
    span && `<a class="btn btn--ghost" href="${assetBase}invite.ics" download="alqafila-invitation.ics" aria-label="${esc(t(content.ui.ctaCalendar, lang))}"><span class="btn__ring">${ICONS.calendar}</span><span class="btn__long">${esc(t(content.ui.ctaCalendar, lang))}</span><span class="btn__short">${esc(t(content.screens.calendarShort, lang))}</span></a>`,
  ].filter(Boolean);

  // the visit as figures: value large, label small, a rule between (the reference's stats column)
  const stats = [];
  if (isShown(ev.dates, mode)) stats.push(['dates', t(ev.dates.label, lang), `<span${draft(ev.dates)}>${esc(formatDates(ev.dates.value, lang))}</span>`]);
  if (isShown(ev.hours, mode)) stats.push(['hours', t(ev.hours.label, lang), `<span${draft(ev.hours)}>${ltr(ev.hours.value)}</span>`]);
  if (isShown(ev.venue, mode)) {
    const map = isShown(ev.mapUrl, mode) && ev.mapUrl.value
      ? `<a class="map" href="${esc(ev.mapUrl.value)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(t(content.ui.viewMap, lang))}"${draft(ev.mapUrl)}><span class="map__text">${esc(t(content.ui.viewMap, lang))}</span><span class="map__arrow">${ARROW}</span></a>`
      : '';
    stats.push(['venue', t(ev.venue.label, lang), `<span${draft(ev.venue)}>${esc(t(ev.venue.value, lang))}</span>${map}`]);
  }
  const hall = isShown(ev.hall, mode) ? ev.hall : null;
  const booth = isShown(ev.booth, mode) ? ev.booth : null;
  if (hall || booth) {
    const parts = [
      hall && `<span${draft(hall)}>${esc(t(hall.label, lang))} ${ltr(hall.value)}</span>`,
      booth && `<span${draft(booth)}>${esc(t(booth.label, lang))} ${ltr(booth.value)}</span>`,
    ].filter(Boolean);
    stats.push(['booth', t(content.ui.hallBooth, lang), parts.join('<span class="stat__sep" aria-hidden="true">·</span>')]);
  }
  const statList = stats.length
    ? `<dl class="stats">${stats.map(([k, lab, value]) => `<div class="stat stat--${k}"><dd class="stat__value">${value}</dd><dt class="stat__label">${esc(lab)}</dt></div>`).join('')}</dl>`
    : '';

  return `
<section class="screen screen--invite" id="s1" aria-labelledby="s1-title">
  <div class="screen-in invite">
    <div class="invite__intro">
      ${label(1, t(content.hero.headline, lang))}
      ${display('h1', 's1-title', main, muted, name ? draft(ev.name) : '')}
      ${lead}
      ${actions.length ? `<div class="actions">${actions.join('')}</div>` : ''}
    </div>
    <div class="panel invite__panel">
      <p class="panel__label">${esc(t(content.ui.detailsHeading, lang))}</p>
      ${statList}
      ${countdown(content, mode, lang)}
    </div>
  </div>
</section>`;
}

/** Screen 02 — the company: since 1994 as the heading, what it supplies as numbered cards, its history, its brands. */
function companyScreen(content, ctx) {
  const { mode, lang, assetBase } = ctx;
  const a = content.about;
  const year = content.company.founded;
  const head = fill(t(a.heading, lang), { year });
  const muted = /\{year\}/.test(t(a.heading, lang)) ? '' : fill(t(a.headingMuted, lang), { year });
  const bio = isShown(a.bio, mode) ? `<p class="lead"${draft(a.bio)}>${esc(t(a.bio.value, lang))}</p>` : '';
  const fields = a.fields.filter((f) => isShown(f, mode));
  const ms = (content.history?.milestones || []).filter((m) => isShown(m, mode));
  const brands = a.brands.filter((b) => isShown(b, mode) && b.logo);
  let brandBlock = '';
  if (brands.length) {
    brandBlock = `<div class="company__brands"><h3 class="minor">${esc(t(a.brandsHeading, lang))}</h3><ul class="brands">${brands
      .map((b) => `<li class="brand"${draft(b)}><img src="${esc(assetUrl(b.logo, assetBase))}" alt="${esc(b.name)}" decoding="async"></li>`)
      .join('')}</ul></div>`;
  } else if (mode === 'preview') {
    brandBlock = `<div class="company__brands"><h3 class="minor">${esc(t(a.brandsHeading, lang))}</h3><p class="brands brands--empty" data-draft>${esc(t(a.brandsEmpty, lang))}</p></div>`;
  }
  const c = content.contact;
  const links = [];
  // WhatsApp is the orange block below; these are the other ways to reach the company
  if (isShown(c.website, mode)) links.push(`<a href="${esc(c.website.value)}" target="_blank" rel="noopener noreferrer"${draft(c.website)}>${ICONS.globe}<span>${esc(t(content.ui.footerWebsite, lang))}</span> ${ltr(String(c.website.value).replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a>`);
  if (isShown(c.email, mode)) links.push(`<a href="mailto:${esc(c.email.value)}"${draft(c.email)}>${ICONS.mail}<span>${esc(t(content.ui.footerEmail, lang))}</span> ${ltr(c.email.value)}</a>`);

  const cards = fields.length
    ? `<h3 class="sr-only">${esc(t(a.fieldsHeading, lang))}</h3><ul class="cards">${fields
        .map((f, i) => `<li class="card"${draft(f)}><span class="card__num num" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span><span class="card__plus" aria-hidden="true"></span><span class="card__title">${esc(t(f.text, lang))}</span><span class="card__icon" aria-hidden="true">${ICONS[f.key] || ICONS.field}</span></li>`)
        .join('')}</ul>`
    : '';
  const timeline = ms.length
    ? `<h3 class="sr-only">${esc(t(content.history.heading, lang))}</h3><ol class="timeline">${ms.map((m) => `<li${draft(m)}><span class="timeline__year num">${esc(m.year)}</span><span class="timeline__text">${esc(t(m.text, lang))}</span></li>`).join('')}</ol>`
    : '';

  return `
<section class="screen screen--company" id="s2" aria-labelledby="s2-title">
  <div class="screen-in company">
    <div class="company__intro">
      ${label(2, fill(t(content.screens.tabs[1], lang), { year }))}
      ${display('h2', 's2-title', head, muted)}
      ${bio}
      ${timeline}
      ${links.length ? `<p class="contact">${links.join('')}</p>` : ''}
    </div>
    <div class="company__cards">
      ${cards}
      ${brandBlock}
      ${isShown(c.whatsapp, mode) ? `<a class="cta" href="${esc(waLink(content, lang))}" target="_blank" rel="noopener noreferrer"${draft(c.whatsapp)}><span>${esc(t(content.ui.ctaBook, lang))}</span><span class="cta__ring" aria-hidden="true">${ARROW.replace('M7 17 17 7M9 7h8v8', 'M5 12h14M13 6l6 6-6 6')}</span></a>` : ''}
    </div>
  </div>
</section>`;
}

/** The drive (pulley + belt) and the step buttons. Images are set by the script; without it the drive stays hidden. */
function drive(content, { lang }) {
  const sc = content.screens;
  return `
<div class="drive" id="drive" aria-hidden="true">
  <div class="belt-shadow"></div>
  <div class="pulley"></div>
  <div class="ring-clip"><img class="ring" alt="" draggable="false"></div>
  <div class="strip-clip"><div class="strip"></div></div>
  <div class="pulley-hit" title="${esc(t(sc.driveHint, lang))}"></div>
  <div class="belt-hit" title="${esc(t(sc.driveHint, lang))}"></div>
</div>
<p class="sr-only" id="announce" aria-live="polite" data-template="${esc(t(sc.position, lang))}"></p>
<pre class="hud" id="hud" hidden></pre>
<p class="cue" aria-hidden="true">${t(sc.cue, lang).split(' ').map((w) => `<span>${esc(w)}</span>`).join('')}<span class="cue__line"></span></p>`;
}

/* ------------------------------------------------------------------ page */

export function renderPage(rawContent, { mode = 'public', lang = 'ar', assetBase = '', otherLangHref = '' } = {}) {
  const content = withDefaults(rawContent);
  const ctx = { mode, lang, assetBase, otherLangHref: otherLangHref || (lang === 'ar' ? 'en/index.html' : '../index.html') };
  return (
    header(content, ctx) +
    `<main class="stage" id="stage" data-mode="${mode}"><div class="track" id="track">` +
    inviteScreen(content, ctx) +
    companyScreen(content, ctx) +
    `</div></main>` +
    drive(content, ctx)
  );
}

export function renderTitle(content, lang = 'ar') {
  const name = content.event.name.confirmed ? ` — ${t(content.event.name.value, lang)}` : '';
  return `${t(content.ui.pageTitle, lang)}${name}`;
}

/**
 * iCalendar file for «أضف إلى التقويم». Returns '' when the dates are not public.
 * With visiting hours: one event per day at those hours (RRULE, Tripoli time), so the
 * calendar shows three short days, not one block running through the nights.
 * Without them: all-day events over the dates.
 */
export function renderIcs(content, siteUrl = '') {
  const ev = content.event;
  if (!isShown(ev.dates, 'public') || !ev.dates.value?.start) return '';
  const start = ev.dates.value.start;
  const end = ev.dates.value.end || start;
  const day = (iso) => iso.replace(/-/g, '');
  const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1;
  const hours = visitHours(content, 'public');
  const utc = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const name = ev.name.confirmed ? ev.name.value.ar : content.hero.headlineWithoutName.ar;
  const place = [ev.venue.confirmed && ev.venue.value.ar, ev.hall.confirmed && `قاعة ${ev.hall.value}`, ev.booth.confirmed && `جناح ${ev.booth.value}`].filter(Boolean).join(' – ');
  const icsText = (v) => String(v).replace(/\\/g, '\\\\').replace(/[,;]/g, (m) => `\\${m}`).replace(/\n/g, '\\n');
  const TZ = 'Africa/Tripoli';
  const hms = (t) => `${t.replace(':', '')}00`;
  const when = hours
    ? [`DTSTART;TZID=${TZ}:${day(start)}T${hms(hours.open)}`, `DTEND;TZID=${TZ}:${day(start)}T${hms(hours.close)}`, days > 1 && `RRULE:FREQ=DAILY;COUNT=${days}`]
    : [`DTSTART;VALUE=DATE:${day(start)}`, `DTEND;VALUE=DATE:${day(new Date(Date.parse(`${end}T00:00:00Z`) + 86400000).toISOString().slice(0, 10))}`];
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Al-Qafila//Exhibition invitation//AR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...(hours ? ['BEGIN:VTIMEZONE', `TZID:${TZ}`, 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0200', 'TZNAME:EET', 'END:STANDARD', 'END:VTIMEZONE'] : []),
    'BEGIN:VEVENT',
    `UID:alqafila-${start}@omarkraym.github.io`,
    `DTSTAMP:${utc(new Date())}`,
    ...when,
    `SUMMARY:${icsText(`${content.company.name.ar} — ${name}`)}`,
    place && `LOCATION:${icsText(place)}`,
    `DESCRIPTION:${icsText([content.company.name.en, ev.booth.confirmed ? `Booth ${ev.booth.value}` : '', siteUrl].filter(Boolean).join(' — '))}`,
    ev.mapUrl.confirmed && ev.mapUrl.value && `URL:${ev.mapUrl.value}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);
  // RFC 5545: lines longer than 75 bytes are folded (CRLF + space), never inside a character.
  const fold = (line) => {
    const out = [];
    let cur = '';
    let bytes = 0;
    for (const ch of line) {
      const b = new TextEncoder().encode(ch).length;
      if (bytes + b > (out.length ? 74 : 75)) {
        out.push(cur);
        cur = '';
        bytes = 0;
      }
      cur += ch;
      bytes += b;
    }
    out.push(cur);
    return out.join('\r\n ');
  };
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

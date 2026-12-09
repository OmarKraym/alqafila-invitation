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
export function eventSpan(content, mode = 'public') {
  const ev = content.event;
  if (!isShown(ev.dates, mode) || !ev.dates.value?.start) return null;
  const tz = ev.timezone || '+02:00';
  const [open = '00:00', close] = isShown(ev.hours, mode) ? times(ev.hours.value) : [];
  return {
    start: `${ev.dates.value.start}T${open}:00${tz}`,
    end: `${ev.dates.value.end || ev.dates.value.start}T${close || '23:59'}:00${tz}`,
  };
}

/** Shared values like "B-12" or "10:00 – 18:00" stay left-to-right inside Arabic text. */
const ltr = (v) => `<bdi dir="ltr" class="num">${esc(String(v).replace(/ ([–-]) /g, ' $1 '))}</bdi>`;

const waDigits = (v) => String(v || '').replace(/\D/g, '');
const waLink = (content, lang) => {
  const c = content.contact;
  const msg = t(c.whatsappMessage, lang);
  return `https://wa.me/${waDigits(c.whatsapp.value)}${msg ? `?text=${encodeURIComponent(msg)}` : ''}`;
};

/* ------------------------------------------------------------------ blocks */

const fill = (str, vars) => String(str).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');

function header(content, { lang, assetBase, otherLangHref, mode }) {
  const other = lang === 'ar' ? 'en' : 'ar';
  const alt = `${content.company.name.ar} — AL-QAFILA CO. (J.S.C)`;
  const year = content.company.founded;
  const tabs = content.screens.tabs
    .map((tab, i) => `<a class="bar-tab" href="#s${i + 1}" data-go="${i}"${i === 0 ? ' aria-current="true"' : ''}>${esc(fill(t(tab, lang), { year }))}</a>`)
    .join('');
  return `
<header class="bar">
  <picture class="bar-logo-wrap"><source media="(max-width: 359px)" srcset="${assetBase}assets/alqafila-emblem.png" width="256" height="266"><img class="bar-logo" src="${assetBase}assets/alqafila-logo.webp" width="1040" height="464" alt="${esc(alt)}" decoding="async"></picture>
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

/** Screen 01 — the invitation: what, when, where, and how to book. */
function inviteScreen(content, ctx) {
  const { mode, lang, assetBase } = ctx;
  const ev = content.event;
  const name = isShown(ev.name, mode) ? t(ev.name.value, lang) : '';
  const title = name
    ? `<p class="kicker">${esc(t(content.hero.headline, lang))}</p><h1 class="title" id="s1-title" tabindex="-1"${draft(ev.name)}>${esc(name)}</h1>`
    : `<h1 class="title" id="s1-title" tabindex="-1">${esc(t(content.hero.headlineWithoutName, lang))}</h1>`;
  const vp = content.hero.valueProp;
  const lead = isShown(vp, mode) ? `<p class="lead"${draft(vp)}>${esc(t(vp.value, lang))}</p>` : '';

  const wa = content.contact.whatsapp;
  const span = eventSpan(content, mode);
  const actions = [
    isShown(wa, mode) && `<a class="btn btn--primary" href="${esc(waLink(content, lang))}" target="_blank" rel="noopener noreferrer"${draft(wa)}>${ICONS.whatsapp}${esc(t(content.ui.ctaBook, lang))}</a>`,
    span && `<a class="btn btn--secondary" href="${assetBase}invite.ics" download="alqafila-invitation.ics">${ICONS.calendar}${esc(t(content.ui.ctaCalendar, lang))}</a>`,
  ].filter(Boolean);

  // the visit sheet: laid out like the title block of a drawing
  const cells = [];
  if (isShown(ev.dates, mode)) cells.push(['dates', t(ev.dates.label, lang), `<span${draft(ev.dates)}>${esc(formatDates(ev.dates.value, lang))}</span>`]);
  if (isShown(ev.hours, mode)) cells.push(['hours', t(ev.hours.label, lang), `<span${draft(ev.hours)}>${ltr(ev.hours.value)}</span>`]);
  if (isShown(ev.venue, mode)) {
    const map = isShown(ev.mapUrl, mode) && ev.mapUrl.value
      ? `<a class="map" href="${esc(ev.mapUrl.value)}" target="_blank" rel="noopener noreferrer"${draft(ev.mapUrl)}>${ICONS.map}${esc(t(content.ui.viewMap, lang))}</a>`
      : '';
    cells.push(['venue', t(ev.venue.label, lang), `<span${draft(ev.venue)}>${esc(t(ev.venue.value, lang))}</span>${map}`]);
  }
  const hall = isShown(ev.hall, mode) ? ev.hall : null;
  const booth = isShown(ev.booth, mode) ? ev.booth : null;
  if (hall || booth) {
    const parts = [
      hall && `<span${draft(hall)}>${esc(t(hall.label, lang))} ${ltr(hall.value)}</span>`,
      booth && `<span${draft(booth)}>${esc(t(booth.label, lang))} ${ltr(booth.value)}</span>`,
    ].filter(Boolean);
    cells.push(['booth', t(content.ui.hallBooth, lang), parts.join('<span class="sheet__sep" aria-hidden="true">·</span>')]);
  }
  const sheet = cells.length
    ? `<dl class="sheet">${cells.map(([k, label, value]) => `<div class="sheet__cell sheet__cell--${k}"><dt class="sheet__label">${ICONS[k]}${esc(label)}</dt><dd class="sheet__value">${value}</dd></div>`).join('')}</dl>`
    : '';

  return `
<section class="screen screen--invite" id="s1" aria-labelledby="s1-title">
  <div class="screen-in invite">
    <div class="invite__intro">
      ${title}
      ${lead}
      ${actions.length ? `<div class="actions">${actions.join('')}</div>` : ''}
    </div>
    <div class="invite__sheet">
      ${sheet}
      ${countdown(content, mode, lang)}
    </div>
  </div>
</section>`;
}

/** Screen 02 — the company: 1994 as the anchor, what it supplies, its history, its brands. */
function companyScreen(content, ctx) {
  const { mode, lang, assetBase } = ctx;
  const a = content.about;
  const year = content.company.founded;
  const bio = isShown(a.bio, mode) ? `<p class="lead"${draft(a.bio)}>${esc(t(a.bio.value, lang))}</p>` : '';
  const fields = a.fields.filter((f) => isShown(f, mode));
  const ms = (content.history?.milestones || []).filter((m) => isShown(m, mode));
  const brands = a.brands.filter((b) => isShown(b, mode) && b.logo);
  let brandBlock = '';
  if (brands.length) {
    brandBlock = `<h3 class="subhead">${esc(t(a.brandsHeading, lang))}</h3><ul class="brands">${brands
      .map((b) => `<li class="brand"${draft(b)}><img src="${esc(/^https?:/.test(b.logo) ? b.logo : assetBase + b.logo.replace(/^\//, ''))}" alt="${esc(b.name)}" loading="lazy" decoding="async"></li>`)
      .join('')}</ul>`;
  } else if (mode === 'preview') {
    brandBlock = `<h3 class="subhead">${esc(t(a.brandsHeading, lang))}</h3><p class="brands brands--empty" data-draft>${esc(t(a.brandsEmpty, lang))}</p>`;
  }
  const c = content.contact;
  const links = [];
  if (isShown(c.whatsapp, mode)) links.push(`<a href="${esc(waLink(content, lang))}" target="_blank" rel="noopener noreferrer"${draft(c.whatsapp)}>${ICONS.whatsapp}<span>${esc(t(content.ui.footerWhatsapp, lang))}</span> ${ltr('+' + waDigits(c.whatsapp.value))}</a>`);
  if (isShown(c.website, mode)) links.push(`<a href="${esc(c.website.value)}" target="_blank" rel="noopener noreferrer"${draft(c.website)}>${ICONS.globe}<span>${esc(t(content.ui.footerWebsite, lang))}</span> ${ltr(String(c.website.value).replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a>`);
  if (isShown(c.email, mode)) links.push(`<a href="mailto:${esc(c.email.value)}"${draft(c.email)}>${ICONS.mail}<span>${esc(t(content.ui.footerEmail, lang))}</span> ${ltr(c.email.value)}</a>`);

  return `
<section class="screen screen--company" id="s2" aria-labelledby="s2-title">
  <div class="screen-in company">
    <figure class="company__mark">
      <img class="company__bearing" src="${assetBase}assets/bearing-1200.webp"
        srcset="${assetBase}assets/bearing-600.webp 600w, ${assetBase}assets/bearing-1200.webp 1200w, ${assetBase}assets/bearing-1800.webp 1800w"
        sizes="(min-width: 1100px) 360px, (min-width: 700px) 300px, 52vw" width="1200" height="1200" loading="lazy" decoding="async"
        alt="${esc(t(content.ui.bearingLabel, lang))}">
      <p class="year num" aria-hidden="true">${esc(year)}</p>
    </figure>
    <div class="company__text">
      <h2 class="title" id="s2-title" tabindex="-1">${esc(fill(t(a.heading, lang), { year }))}</h2>
      ${bio}
      ${fields.length ? `<h3 class="subhead">${esc(t(a.fieldsHeading, lang))}</h3><ul class="fields">${fields.map((f) => `<li${draft(f)}>${esc(t(f.text, lang))}</li>`).join('')}</ul>` : ''}
      ${ms.length ? `<h3 class="subhead">${esc(t(content.history.heading, lang))}</h3><ol class="timeline">${ms.map((m) => `<li${draft(m)}><span class="timeline__year num">${esc(m.year)}</span><span>${esc(t(m.text, lang))}</span></li>`).join('')}</ol>` : ''}
      ${brandBlock}
      ${links.length ? `<p class="contact">${links.join('')}</p>` : ''}
    </div>
  </div>
</section>`;
}

/** The drive (pulley + belt) and the step buttons. Images are set by the script; without it the drive stays hidden. */
function drive(content, { lang }) {
  const sc = content.screens;
  const total = sc.tabs.length;
  return `
<div class="drive" id="drive" aria-hidden="true">
  <div class="drive-shadow"></div>
  <div class="belt-shadow"></div>
  <img class="pulley" alt="" draggable="false">
  <div class="drive-light"></div>
  <div class="ring-clip"><img class="ring" alt="" draggable="false"></div>
  <div class="strip-clip"><div class="strip"></div></div>
  <div class="pulley-hit" title="${esc(t(sc.driveHint, lang))}"></div>
  <div class="belt-hit" title="${esc(t(sc.driveHint, lang))}"></div>
</div>
<div class="steps" data-no-drag>
  <button type="button" class="step" id="prev" aria-label="${esc(t(sc.prev, lang))}" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
  <span class="step-count num" id="count" aria-hidden="true">1 / ${total}</span>
  <button type="button" class="step" id="next" aria-label="${esc(t(sc.next, lang))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
</div>
<p class="sr-only" id="announce" aria-live="polite" data-template="${esc(t(sc.position, lang))}"></p>
<pre class="hud" id="hud" hidden></pre>`;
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

/** iCalendar file for «أضف إلى التقويم». Returns '' when the dates are not public. */
export function renderIcs(content, siteUrl = '') {
  const span = eventSpan(content, 'public');
  if (!span) return '';
  const utc = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const ev = content.event;
  const name = ev.name.confirmed ? ev.name.value.ar : content.hero.headlineWithoutName.ar;
  const place = [ev.venue.confirmed && ev.venue.value.ar, ev.hall.confirmed && `قاعة ${ev.hall.value}`, ev.booth.confirmed && `جناح ${ev.booth.value}`].filter(Boolean).join(' – ');
  const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/[,;]/g, (m) => `\\${m}`).replace(/\n/g, '\\n');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Al-Qafila//Exhibition invitation//AR',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:alqafila-${ev.dates.value.start}@omarkraym.github.io`,
    `DTSTAMP:${utc(new Date().toISOString())}`,
    `DTSTART:${utc(span.start)}`,
    `DTEND:${utc(span.end)}`,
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

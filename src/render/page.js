/**
 * Renders the invitation page to HTML at build time (see vite.config.js),
 * and inside the control panel's live preview. Pure functions.
 *
 * renderPage(content, { mode, lang, assetBase, otherLangHref })
 *   mode 'public'  → only confirmed fields
 *   mode 'preview' → every field; unconfirmed ones are marked as drafts
 *   lang 'ar' | 'en'
 */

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

function topbar(content, { lang, assetBase, otherLangHref, mode }) {
  const other = lang === 'ar' ? 'en' : 'ar';
  const alt = `${content.company.name.ar} — AL-QAFILA CO. (J.S.C)`;
  return `
<header class="topbar">
  <div class="wrap topbar__in">
    <img class="logo" src="${assetBase}assets/alqafila-logo.webp" width="1040" height="464" alt="${esc(alt)}" decoding="async">
    ${mode === 'preview' ? `<span class="draft-tag">${lang === 'ar' ? 'معاينة' : 'Preview'}</span>` : ''}
    <a class="lang-switch" href="${esc(otherLangHref)}" hreflang="${other}" lang="${other}">${esc(content.ui.langName[other])}</a>
  </div>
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

function hero(content, ctx) {
  const { mode, lang, assetBase } = ctx;
  const ev = content.event;
  const h = content.hero;
  const name = isShown(ev.name, mode) ? t(ev.name.value, lang) : '';
  const title = name
    ? `${esc(t(h.headline, lang))} <span class="hero__expo"${draft(ev.name)}>${esc(name)}</span>`
    : esc(t(h.headlineWithoutName, lang));
  const value = isShown(h.valueProp, mode) ? `<p class="hero__value"${draft(h.valueProp)}>${esc(t(h.valueProp.value, lang))}</p>` : '';
  const canBook = isShown(content.contact.whatsapp, mode);
  const span = eventSpan(content, mode);
  // English page: the same bearing rendered turned the other way (a true mirror
  // would reverse the engraved lettering, so it is rendered, not flipped).
  const img = lang === 'en' ? 'bearing-en' : 'bearing';
  const actions = [
    canBook && `<a class="btn btn--primary" href="#booking">${esc(t(content.ui.ctaBook, lang))}${ICONS.arrowDown}</a>`,
    span && `<a class="btn btn--secondary" href="${assetBase}invite.ics" download="alqafila-invitation.ics">${ICONS.calendar}${esc(t(content.ui.ctaCalendar, lang))}</a>`,
  ].filter(Boolean);
  return `
<section class="hero" aria-labelledby="hero-title">
  <div class="wrap hero__grid">
    <div class="hero__text">
      <h1 class="hero__title" id="hero-title">${title}</h1>
      ${value}
      ${actions.length ? `<div class="hero__actions">${actions.join('')}</div>` : ''}
      ${countdown(content, mode, lang)}
    </div>
    <figure class="hero__media">
      <img src="${assetBase}assets/${img}-1200.webp"
        srcset="${assetBase}assets/${img}-600.webp 600w, ${assetBase}assets/${img}-1200.webp 1200w, ${assetBase}assets/${img}-1800.webp 1800w"
        sizes="(min-width: 900px) 440px, 80vw" width="1200" height="1200" fetchpriority="high"
        alt="${esc(t(content.ui.bearingLabel, lang))}">
    </figure>
  </div>
</section>`;
}

function details(content, { mode, lang }) {
  const ev = content.event;
  const cards = [];
  if (isShown(ev.venue, mode)) {
    const map = isShown(ev.mapUrl, mode) && ev.mapUrl.value
      ? `<a class="fact__link" href="${esc(ev.mapUrl.value)}" target="_blank" rel="noopener noreferrer"${draft(ev.mapUrl)}>${ICONS.map}${esc(t(content.ui.viewMap, lang))}</a>`
      : '';
    cards.push(['venue', t(ev.venue.label, lang), `<span${draft(ev.venue)}>${esc(t(ev.venue.value, lang))}</span>${map}`]);
  }
  const hall = isShown(ev.hall, mode) ? ev.hall : null;
  const booth = isShown(ev.booth, mode) ? ev.booth : null;
  if (hall || booth) {
    const parts = [
      hall && `<span${draft(hall)}>${esc(t(hall.label, lang))} ${ltr(hall.value)}</span>`,
      booth && `<span class="fact__booth"${draft(booth)}>${esc(t(booth.label, lang))} ${ltr(booth.value)}</span>`,
    ].filter(Boolean);
    cards.push(['booth', t(content.ui.hallBooth, lang), parts.join('<span class="fact__sep" aria-hidden="true">–</span>')]);
  }
  if (isShown(ev.dates, mode)) cards.push(['dates', t(ev.dates.label, lang), `<span${draft(ev.dates)}>${esc(formatDates(ev.dates.value, lang))}</span>`]);
  if (isShown(ev.hours, mode)) cards.push(['hours', t(ev.hours.label, lang), `<span${draft(ev.hours)}>${ltr(ev.hours.value)}</span>`]);
  if (!cards.length) return '';
  return `
<section class="section" id="details" aria-labelledby="details-title">
  <div class="wrap">
    <h2 class="section__title" id="details-title">${esc(t(content.ui.detailsHeading, lang))}</h2>
    <dl class="facts">
      ${cards
        .map(([key, label, value]) => `<div class="fact fact--${key}"><dt class="fact__label">${ICONS[key]}${esc(label)}</dt><dd class="fact__value">${value}</dd></div>`)
        .join('')}
    </dl>
  </div>
</section>`;
}

function solutions(content, { mode, lang }) {
  const s = content.solutions;
  const items = (s?.items || []).filter((i) => isShown(i, mode));
  if (!items.length) return '';
  return `
<section class="section" id="solutions" aria-labelledby="solutions-title">
  <div class="wrap">
    <h2 class="section__title" id="solutions-title">${esc(t(s.heading, lang))}</h2>
    <ul class="cards">
      ${items.map((i) => `<li class="card"${draft(i)}><h3 class="card__title">${esc(t(i.title, lang))}</h3><p class="card__text">${esc(t(i.text, lang))}</p></li>`).join('')}
    </ul>
  </div>
</section>`;
}

function booking(content, { mode, lang }) {
  const wa = content.contact.whatsapp;
  if (!isShown(wa, mode)) return '';
  const b = content.booking;
  return `
<section class="section section--booking" id="booking" aria-labelledby="booking-title" tabindex="-1">
  <div class="wrap booking">
    <div>
      <h2 class="section__title" id="booking-title">${esc(t(b.heading, lang))}</h2>
      <p class="booking__text">${esc(t(b.text, lang))}</p>
    </div>
    <a class="btn btn--primary btn--large" href="${esc(waLink(content, lang))}" target="_blank" rel="noopener noreferrer"${draft(wa)}>${ICONS.whatsapp}${esc(t(content.ui.whatsappButton, lang))}</a>
  </div>
</section>`;
}

function history(content, { mode, lang }) {
  const h = content.history;
  const ms = h.milestones.filter((m) => m.confirmed || mode === 'preview');
  if (!ms.length) return '';
  return `
<section class="section" id="history" aria-labelledby="history-title">
  <div class="wrap">
    <h2 class="section__title" id="history-title">${esc(t(h.heading, lang))}</h2>
    <ol class="timeline">
      ${ms.map((m) => `<li class="timeline__item"${draft(m)}><span class="timeline__year num">${esc(m.year)}</span><span class="timeline__text">${esc(t(m.text, lang))}</span></li>`).join('')}
    </ol>
  </div>
</section>`;
}

function footer(content, { mode, lang, assetBase }) {
  const c = content.contact;
  const links = [];
  if (isShown(c.whatsapp, mode)) links.push(`<a href="${esc(waLink(content, lang))}" target="_blank" rel="noopener noreferrer"${draft(c.whatsapp)}>${ICONS.whatsapp}<span>${esc(t(content.ui.footerWhatsapp, lang))}</span> ${ltr('+' + waDigits(c.whatsapp.value))}</a>`);
  if (isShown(c.website, mode)) links.push(`<a href="${esc(c.website.value)}" target="_blank" rel="noopener noreferrer"${draft(c.website)}>${ICONS.globe}<span>${esc(t(content.ui.footerWebsite, lang))}</span> ${ltr(String(c.website.value).replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a>`);
  if (isShown(c.email, mode)) links.push(`<a href="mailto:${esc(c.email.value)}"${draft(c.email)}>${ICONS.mail}<span>${esc(t(content.ui.footerEmail, lang))}</span> ${ltr(c.email.value)}</a>`);
  let qr = '';
  if (isShown(c.qrImage, mode) && c.qrImage.value) {
    const src = /^https?:/.test(c.qrImage.value) ? c.qrImage.value : `${assetBase}${c.qrImage.value.replace(/^\//, '')}`;
    qr = `<img class="qr" src="${esc(src)}" width="112" height="112" alt="${esc(t(content.ui.qrLabel, lang))}"${draft(c.qrImage)}>`;
  } else if (mode === 'preview') {
    qr = `<div class="qr qr--placeholder" role="img" aria-label="${esc(t(content.ui.qrLabel, lang))}" data-draft>QR</div>`;
  }
  return `
<footer class="footer">
  <div class="wrap footer__in">
    <p class="footer__name">${esc(t(content.company.name, lang))}</p>
    ${links.length ? `<nav class="footer__links" aria-label="${esc(t(content.ui.footerWebsite, lang))}">${links.join('')}</nav>` : ''}
    ${qr}
  </div>
</footer>`;
}

/* ------------------------------------------------------------------ page */

export function renderPage(content, { mode = 'public', lang = 'ar', assetBase = '', otherLangHref = '' } = {}) {
  const ctx = { mode, lang, assetBase, otherLangHref: otherLangHref || (lang === 'ar' ? 'en/index.html' : '../index.html') };
  return (
    topbar(content, ctx) +
    `<main data-mode="${mode}">` +
    hero(content, ctx) +
    details(content, ctx) +
    solutions(content, ctx) +
    booking(content, ctx) +
    history(content, ctx) +
    `</main>` +
    footer(content, ctx)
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

/**
 * Renders both screens to HTML at build time (see vite.config.js).
 * Pure functions: same output in Node and in the browser.
 *
 * mode 'public'  → only confirmed fields
 * mode 'preview' → every field; unconfirmed ones are marked as drafts
 */

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const LOCALE = { ar: 'ar-LY-u-nu-latn', en: 'en-GB' };

const isShown = (field, mode) => !!field && (field.confirmed || mode === 'preview');
const draftAttr = (field) => (field && !field.confirmed ? ' data-draft' : '');

/** Arabic text, then English text, each with its own direction. */
export function bi(ar, en, { tag = 'span', cls = '', arCls = '', enCls = '' } = {}) {
  return (
    `<${tag} class="bi ${cls}">` +
    `<span class="bi__ar ${arCls}" lang="ar" dir="rtl">${esc(ar)}</span>` +
    `<span class="bi__en ${enCls}" lang="en" dir="ltr">${esc(en)}</span>` +
    `</${tag}>`
  );
}

/** Bilingual label on one line: «عربي | English». */
export function biInline(text, cls = '') {
  return (
    `<span class="bi-inline ${cls}">` +
    `<span lang="ar" dir="rtl">${esc(text.ar)}</span>` +
    `<span class="bi-inline__sep" aria-hidden="true"></span>` +
    `<span lang="en" dir="ltr">${esc(text.en)}</span>` +
    `</span>`
  );
}

function formatDates({ start, end }, month = 'long') {
  const s = new Date(`${start}T00:00:00Z`);
  const e = new Date(`${end || start}T00:00:00Z`);
  const out = {};
  for (const lang of ['ar', 'en']) {
    // Arabic month names have no short form.
    const f = new Intl.DateTimeFormat(LOCALE[lang], { day: 'numeric', month: lang === 'ar' ? 'long' : month, year: 'numeric', timeZone: 'UTC' });
    out[lang] = +s === +e ? f.format(s) : f.formatRange(s, e);
  }
  return out;
}

/** Date with a long English form for wide screens and a short one for narrow ones. */
function datesHtml(value) {
  const long = formatDates(value, 'long');
  const short = formatDates(value, 'short');
  if (long.en === short.en) return bi(long.ar, long.en, { cls: 'plate__pair' });
  return (
    `<span class="bi plate__pair">` +
    `<span class="bi__ar" lang="ar" dir="rtl">${esc(long.ar)}</span>` +
    `<span class="bi__en" lang="en" dir="ltr"><span class="when-wide">${esc(long.en)}</span><span class="when-narrow">${esc(short.en)}</span></span>` +
    `</span>`
  );
}

/** A value shown once (shared) or in both languages. Shared values are isolated LTR. */
function valueHtml(value, { big = false } = {}) {
  if (typeof value === 'string') {
    // Narrow no-break spaces keep "10:00 – 18:00" together unless it truly cannot fit.
    const tidy = value.replace(/ ([–-]) /g, '\u202F$1\u202F');
    return `<bdi class="plate__shared${big ? ' plate__shared--big' : ''}" dir="ltr">${esc(tidy)}</bdi>`;
  }
  return bi(value.ar, value.en, { cls: 'plate__pair' });
}

const ICONS = {
  down: '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3.5 6 8 10.5 12.5 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  up: '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3.5 10 8 5.5 12.5 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  pin: '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 14.5s4.5-4.2 4.5-7.8a4.5 4.5 0 0 0-9 0C3.5 10.3 8 14.5 8 14.5Z" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="6.7" r="1.6" fill="currentColor"/></svg>',
  // Plate field icons: thin line, 16px grid
  dates: '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><rect x="2" y="3" width="12" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  hours: '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 4.8V8l2.2 1.6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  venue: '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 14.5s4.5-4.2 4.5-7.8a4.5 4.5 0 0 0-9 0C3.5 10.3 8 14.5 8 14.5Z" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="6.7" r="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>',
  hall: '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M2 14V6l6-4 6 4v8" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M6 14v-4h4v4M1.5 14h13" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  booth: '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3.5 14.5V2M3.5 2.5h8.5l-2 3 2 3H3.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"/></svg>',
};

function logo(content, { small = false } = {}) {
  const alt = `${content.company.name.ar} — AL-QAFILA CO. (J.S.C)`;
  return `<img class="logo${small ? ' logo--small' : ''}" src="assets/alqafila-logo.webp" width="1040" height="464" alt="${esc(alt)}" decoding="async">`;
}

/* ---------- Plate (event details) ---------- */

// Fields in reading order, with layout hints.
// span: wanted columns in the 3-column plate (portrait); land: landscape phones.
const PLATE_FIELDS = [
  { key: 'dates', weight: '1.35fr', span: 2, land: 1 },
  { key: 'hours', weight: '1fr', span: 1, land: 1 },
  { key: 'venue', weight: '1.7fr', span: 3, land: 2 },
  { key: 'hall', weight: '0.55fr', span: 1, land: 1 },
  { key: 'booth', weight: '0.95fr', span: 2, land: 1, booth: true },
];
const LAND_ORDER = ['dates', 'hours', 'hall', 'venue', 'booth'];

/** Packs items into rows of `cols`; widens an item when the next one
 *  does not fit, so no row is left with a hole. */
function pack(wanted, cols) {
  const spans = [...wanted];
  let used = 0;
  spans.forEach((span, i) => {
    if (used + span > cols) {
      spans[i - 1] += cols - used;
      used = 0;
    }
    used = (used + span) % cols;
  });
  if (used) spans[spans.length - 1] += cols - used;
  return spans;
}

function plate(content, mode) {
  const ev = content.event;
  const items = PLATE_FIELDS.filter((f) => isShown(ev[f.key], mode)).map((f) => ({ ...f, field: ev[f.key] }));
  if (!items.length) return '';
  const spans = pack(items.map((i) => i.span), 3);
  const landItems = [...items].sort((a, b) => LAND_ORDER.indexOf(a.key) - LAND_ORDER.indexOf(b.key));
  const landSpans = pack(landItems.map((i) => i.land), 3);
  const wideCols = items.map((i) => i.weight).join(' ');
  const map = ev.mapUrl;
  const mapLink =
    isShown(map, mode) && map.value
      ? `<a class="map-link" href="${esc(map.value)}" target="_blank" rel="noopener noreferrer"${draftAttr(map)}>${ICONS.pin}${biInline(content.ui.viewMap)}</a>`
      : '';
  const cells = items
    .map((it, i) => {
      const li = landItems.indexOf(it);
      const value = it.key === 'dates' ? datesHtml(it.field.value) : valueHtml(it.field.value, { big: it.booth });
      // The map link sits on the venue's label line, at its end.
      const extra = it.key === 'venue' ? mapLink : '';
      return (
        `<div class="plate__item plate__item--${it.key}" style="--span:${spans[i]};--span-land:${landSpans[li]};--order-land:${li}"${draftAttr(it.field)}>` +
        `<dt><span class="plate__icon">${ICONS[it.key] || ''}</span>${biInline(it.field.label, 'plate__label')}</dt>${extra}` +
        `<dd>${value}</dd>` +
        `</div>`
      );
    })
    .join('');
  return `<dl class="plate" style="--plate-wide-cols:${wideCols}">${cells}</dl>`;
}

/* ---------- Countdown ---------- */

/** Times like "10:00 – 18:00" → ['10:00', '18:00']. */
const times = (v) => (typeof v === 'string' ? v.match(/\b\d{1,2}:\d{2}\b/g) || [] : []).map((t) => t.padStart(5, '0'));

/**
 * Countdown to the first day (at the opening hour, local event time).
 * Rendered hidden; src/countdown.js shows and updates it in the browser.
 */
function countdownHtml(content, mode) {
  const ev = content.event;
  const ui = content.ui.countdown;
  if (!ev.countdown?.enabled || !ui || !isShown(ev.dates, mode) || !ev.dates.value?.start) return '';
  const tz = ev.timezone || '+02:00';
  const [open = '00:00', close] = isShown(ev.hours, mode) ? times(ev.hours.value) : [];
  const start = `${ev.dates.value.start}T${open}:00${tz}`;
  const end = `${ev.dates.value.end || ev.dates.value.start}T${close || '23:59'}:00${tz}`;
  const unit = (key) =>
    `<span class="countdown__unit"><bdi class="countdown__num" dir="ltr" data-unit="${key}">00</bdi>` +
    `<span class="countdown__label"><span lang="ar" dir="rtl">${esc(ui.units[key].ar)}</span><span lang="en" dir="ltr">${esc(ui.units[key].en)}</span></span></span>`;
  return (
    `<div class="countdown" data-countdown data-start="${esc(start)}" data-end="${esc(end)}" data-label="${esc(ui.caption.ar)} | ${esc(ui.caption.en)}" role="timer" hidden${draftAttr(ev.dates)}>` +
    `<p class="countdown__caption">${biInline(ui.caption)}</p>` +
    `<div class="countdown__tiles" data-tiles>${['d', 'h', 'm', 's'].map(unit).join('')}</div>` +
    `<p class="countdown__open" data-open hidden><span class="countdown__dot" aria-hidden="true"></span>${biInline(ui.open)}</p>` +
    `</div>`
  );
}

/* ---------- Screen 1 ---------- */

function invitationText(content, mode) {
  const nameField = content.event.name;
  const hasName = isShown(nameField, mode);
  const lead = hasName ? content.invitation.lead : content.invitation.leadWithoutName;
  const name = hasName ? nameField.value : null;
  const ar =
    `<p class="lead" lang="ar" dir="rtl"><span class="lead__intro">${esc(lead.ar)}</span>` +
    (name ? ` <strong class="expo-name expo-name--ar"${draftAttr(nameField)}>${esc(name.ar)}</strong>` : '') +
    `</p>`;
  const en =
    `<p class="lead lead--en" lang="en" dir="ltr"><span class="lead__intro">${esc(lead.en)}</span>` +
    (name ? ` <strong class="expo-name expo-name--en"${draftAttr(nameField)}>${esc(name.en)}</strong>` : '') +
    `</p>`;
  // Long names get a slightly smaller size (never below the CSS minimum).
  const len = name ? Math.max(name.ar.length, name.en.length * 0.9) : 0;
  const scale = Math.min(1, Math.max(0.8, 1 - (len - 32) * 0.0055)).toFixed(3);
  return `<h1 class="invite__title" id="invite-title" style="--name-scale:${scale}">${ar}${en}</h1>`;
}

function invitationScreen(content, mode) {
  const ui = content.ui;
  const previewTag =
    mode === 'preview' ? `<span class="preview-tag" role="note">${biInline(ui.preview)}</span>` : '';
  return `
<section class="screen screen--invite" id="invitation" aria-labelledby="invite-title">
  <div class="invite">
    <header class="invite__brand">${countdownHtml(content, mode)}${logo(content)}${previewTag}</header>
    <div class="invite__text">${invitationText(content, mode)}</div>
    <figure class="bearing">
      <img class="bearing__img" src="assets/bearing-1200.webp"
        srcset="assets/bearing-600.webp 600w, assets/bearing-1200.webp 1200w, assets/bearing-1800.webp 1800w"
        sizes="(min-aspect-ratio: 5/4) 45vw, 70vh" width="1200" height="1200" fetchpriority="high"
        alt="${esc(ui.bearingLabel.ar)} — ${esc(ui.bearingLabel.en)}">
    </figure>
    ${plate(content, mode)}
    <nav class="screen__actions" aria-label="${esc(ui.toHistory.ar)} | ${esc(ui.toHistory.en)}">
      <a class="pill pill--next" href="#history" data-nav="history">${biInline(ui.toHistory)}${ICONS.down}</a>
    </nav>
  </div>
</section>`;
}

/* ---------- Screen 2 ---------- */

function historyScreen(content, mode) {
  const h = content.history;
  const ms = h.milestones.filter((m) => m.confirmed || mode === 'preview');
  const single = ms.length <= 1;
  const first = ms[0];
  let body;
  if (single && first) {
    body = `
    <div class="anchor" aria-hidden="true"><span class="anchor__year" dir="ltr"><span>${esc(String(first.year).slice(0, 2))}</span><span>${esc(String(first.year).slice(2))}</span></span></div>
    <ol class="timeline timeline--single">
      <li class="milestone"${draftAttr(first)}>
        <span class="milestone__marker" aria-hidden="true"></span>
        <p class="milestone__text" lang="ar" dir="rtl"><span class="milestone__year">${esc(first.year)}م</span> — ${esc(first.text.ar)}</p>
        <p class="milestone__text milestone__text--en" lang="en" dir="ltr"><span class="milestone__year">${esc(first.year)}</span> — ${esc(first.text.en)}</p>
      </li>
    </ol>`;
  } else if (ms.length) {
    body = `
    <ol class="timeline timeline--multi" style="--count:${ms.length}">
      ${ms
        .map(
          (m, i) => `<li class="milestone${i === 0 ? ' milestone--anchor' : ''}"${draftAttr(m)}>
        <span class="milestone__marker" aria-hidden="true"></span>
        <span class="milestone__big" dir="ltr">${esc(m.year)}</span>
        <div class="milestone__body">
          <p class="milestone__text" lang="ar" dir="rtl">${esc(m.text.ar)}</p>
          <p class="milestone__text milestone__text--en" lang="en" dir="ltr">${esc(m.text.en)}</p>
        </div>
      </li>`
        )
        .join('')}
    </ol>`;
  } else {
    body = '';
  }
  return `
<section class="screen screen--history" id="history" aria-labelledby="history-title">
  <div class="history${single ? ' history--single' : ' history--multi'}">
    <header class="history__head">
      <h2 class="history__title" id="history-title" tabindex="-1">${bi(h.heading.ar, h.heading.en)}</h2>
      ${logo(content, { small: true })}
    </header>
    ${body}
    <nav class="screen__actions" aria-label="${esc(content.ui.toInvitation.ar)} | ${esc(content.ui.toInvitation.en)}">
      <a class="pill pill--next" href="#invitation" data-nav="invitation">${biInline(content.ui.toInvitation)}${ICONS.up}</a>
    </nav>
  </div>
</section>`;
}

export function renderPage(content, { mode = 'public' } = {}) {
  return `<main class="screens" data-mode="${mode}">${invitationScreen(content, mode)}${historyScreen(content, mode)}</main>`;
}

export function renderTitle(content) {
  const t = content.ui.pageTitle;
  const name = content.event.name.confirmed ? ` — ${content.event.name.value.ar}` : '';
  return `${t.ar}${name} | ${t.en}`;
}

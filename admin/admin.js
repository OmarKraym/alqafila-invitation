/**
 * Control panel for the Al-Qafila invitation.
 *
 * Reads src/content.json from GitHub, edits it in a form, shows a live preview
 * with the real page renderer, and saves it back as a commit. The commit starts
 * the GitHub Pages workflow, which rebuilds the public page (about a minute).
 *
 * Sign-in: a GitHub fine-grained token limited to this one repository,
 * with "Contents: Read and write" (and optionally "Actions: Read").
 */
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-500.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-700.css';
import '@fontsource/ibm-plex-sans-arabic/latin-400.css';
import '@fontsource/ibm-plex-sans-arabic/latin-700.css';
import './admin.css';
import siteCss from '../src/styles/main.css?inline';
import countdownScript from '../src/countdown.js?raw';
import { renderPage } from '../src/render/page.js';

const REPO = 'OmarKraym/alqafila-invitation';
const BRANCH = 'main';
const FILE = 'src/content.json';
const API = 'https://api.github.com';
const TOKEN_KEY = 'alqafila-admin-token';
const SITE_URL = new URL('../', window.location.href).href;
const LIVE_URL = SITE_URL;
const TOKEN_HELP_URL = 'https://github.com/settings/personal-access-tokens/new';

const root = document.getElementById('admin');
let token = localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || '';
let data = null; // the content being edited
let sha = ''; // GitHub blob sha of the loaded file
let savedJson = ''; // last saved text, to know about unsaved changes

/* ------------------------------------------------------------------ helpers */

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'value') node.value = v;
    else if (k === 'checked') node.checked = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c);
  return node;
}

const b64encode = (text) => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
};
const b64decode = (b64) => {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};

async function gh(path, options = {}) {
  const res = await fetch(API + path, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      Authorization: `Bearer ${token}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (!res.ok) {
    const err = new Error(`GitHub ${res.status}`);
    err.status = res.status;
    err.body = await res.json().catch(() => ({}));
    throw err;
  }
  return res.status === 204 ? null : res.json();
}

/**
 * Turns a GitHub error into a clear Arabic message.
 * phase: 'load' (sign-in / reading the file) or 'save' (writing the file).
 */
function explainError(err, phase = 'load') {
  const ghMsg = String(err.body?.message || '');
  const detail = ghMsg ? ` (GitHub: ${ghMsg})` : '';
  if (err.status === 401) return 'مفتاح الدخول غير صحيح أو انتهت صلاحيته. أنشئ مفتاحاً جديداً أو انسخه مرة أخرى.';
  if (err.status === 403 && /rate limit/i.test(ghMsg)) return 'تجاوزت حد الطلبات المسموح في GitHub مؤقتاً. انتظر بضع دقائق ثم حاول مرة أخرى.';
  if (err.status === 403 && /saml|sso/i.test(ghMsg)) return `يجب تفعيل المفتاح للمؤسسة على GitHub (SSO) أولاً.${detail}`;
  if (err.status === 403 && phase === 'save')
    return `المفتاح يقرأ البيانات لكنه لا يستطيع الحفظ. في إعدادات المفتاح على GitHub غيّر Contents من Read-only إلى Read and write، وتأكد أن Repository access يشمل ${REPO.split('/')[1]}. لا حاجة لمفتاح جديد: عدّل المفتاح نفسه ثم احفظ مرة أخرى.${detail}`;
  if (err.status === 403)
    return `المفتاح لا يصل إلى مستودع ${REPO.split('/')[1]}. في إعدادات المفتاح اختر Only select repositories ثم ${REPO.split('/')[1]}، وأعط Contents صلاحية Read and write.${detail}`;
  if (err.status === 404 && phase === 'save')
    return `المفتاح لا يملك صلاحية الكتابة على ${REPO}. عدّل المفتاح: Repository access يشمل المستودع، وContents = Read and write.${detail}`;
  if (err.status === 404) return `لم يُعثر على المستودع ${REPO} أو الملف ${FILE}. تأكد أن المفتاح يشمل هذا المستودع.${detail}`;
  if (err.status === 409 || err.status === 422) return 'تغيّرت البيانات على GitHub منذ فتح اللوحة. أعد تحميل الصفحة ثم عدّل مرة أخرى.';
  if (err instanceof TypeError) return 'تعذّر الاتصال بـ GitHub. تحقق من الإنترنت ثم حاول مرة أخرى.';
  return `حدث خطأ غير متوقع (${err.message}).${detail}`;
}

const isPlaceholder = (s) => /\[|\]/.test(String(s ?? ''));
const isBlank = (s) => !String(s ?? '').trim();

/* ------------------------------------------------------------------ sign-in */

function renderLogin(message = '') {
  root.replaceChildren(
    el('main', { class: 'login' },
      el('img', { class: 'login__logo', src: `${SITE_URL}assets/alqafila-logo.webp`, alt: 'شركة القافلة', width: 1040, height: 464 }),
      el('h1', {}, 'لوحة تحكم الدعوة'),
      el('p', { class: 'muted' }, 'سجّل الدخول بمفتاح GitHub الخاص بمستودع الدعوة. يُحفظ المفتاح في هذا المتصفح فقط.'),
      message && el('p', { class: 'alert alert--error', role: 'alert' }, message),
      el('form', { class: 'login__form', onsubmit: onLogin },
        el('label', { for: 'token' }, 'مفتاح الدخول (GitHub token)'),
        el('input', { id: 'token', name: 'token', type: 'password', required: true, autocomplete: 'off', dir: 'ltr', spellcheck: 'false', placeholder: 'github_pat_…' }),
        el('label', { class: 'check' },
          el('input', { type: 'checkbox', name: 'remember', checked: true }),
          ' تذكّرني على هذا الجهاز'),
        el('button', { class: 'btn btn--primary', type: 'submit' }, 'دخول')),
      el('details', { class: 'help' },
        el('summary', {}, 'كيف أحصل على مفتاح الدخول؟'),
        el('ol', {},
          el('li', {}, 'افتح ', el('a', { href: TOKEN_HELP_URL, target: '_blank', rel: 'noopener' }, 'صفحة إنشاء مفتاح جديد على GitHub'), '.'),
          el('li', {}, 'الاسم: مثلاً «لوحة دعوة القافلة». اختر مدة الصلاحية.'),
          el('li', {}, 'Repository access: اختر Only select repositories ثم ', el('bdi', { dir: 'ltr' }, 'alqafila-invitation'), '.'),
          el('li', {}, 'Permissions → Contents: ', el('b', {}, 'Read and write'), '. (اختياري: Actions: Read لمتابعة حالة النشر.)'),
          el('li', {}, 'اضغط Generate token، انسخ المفتاح والصقه هنا.'))),
    ),
  );
  document.getElementById('token').focus();
}

async function onLogin(e) {
  e.preventDefault();
  const form = e.currentTarget;
  token = form.token.value.trim();
  sessionStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(TOKEN_KEY);
  (form.remember.checked ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  await start();
}

function logout() {
  if (isDirty() && !confirm('لديك تعديلات غير محفوظة. هل تريد الخروج دون حفظ؟')) return;
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  token = '';
  savedJson = JSON.stringify(data);
  renderLogin();
}

/* ------------------------------------------------------------------ load */

async function start() {
  if (!token) return renderLogin();
  root.replaceChildren(el('p', { class: 'loading' }, 'جاري تحميل البيانات من GitHub…'));
  try {
    const file = await gh(`/repos/${REPO}/contents/${FILE}?ref=${BRANCH}`);
    data = JSON.parse(b64decode(file.content));
    sha = file.sha;
    savedJson = JSON.stringify(data);
    renderEditor();
  } catch (err) {
    if (err.status === 401 || err.status === 403 || err.status === 404) {
      localStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(TOKEN_KEY);
      token = '';
    }
    renderLogin(explainError(err));
  }
}

const isDirty = () => data && JSON.stringify(data) !== savedJson;

/* ------------------------------------------------------------------ editor */

// Fields with a «مؤكد» switch, by section, in page order.
// kind: pair (Arabic + English), shared (one value), dates, url, email, phone, path
const EVENT_FIELDS = [
  { key: 'name', title: 'اسم المعرض', kind: 'pair', hint: 'يظهر في العنوان الرئيسي: «دعوة لزيارة جناحنا في …».' },
  { key: 'venue', title: 'المكان', kind: 'pair', hint: 'اسم مركز المعارض والمدينة.' },
  { key: 'mapUrl', title: 'رابط الخريطة الرسمي', kind: 'url', hint: 'يظهر رابط «عرض الموقع» تحت المكان فقط عند وجود رابط رسمي مؤكد.' },
  { key: 'hall', title: 'القاعة', kind: 'shared', placeholder: '3' },
  { key: 'booth', title: 'الجناح', kind: 'shared', placeholder: 'B-12' },
  { key: 'dates', title: 'التاريخ', kind: 'dates' },
  { key: 'hours', title: 'ساعات العمل', kind: 'shared', placeholder: '10:00 – 18:00', hint: 'بهذا الشكل: 10:00 – 18:00. تُستعمل أيضاً في العداد وملف التقويم.' },
].map((d) => ({ ...d, id: d.key, get: () => data.event[d.key] }));

const HERO_FIELDS = [
  { id: 'valueProp', title: 'جملة القيمة', kind: 'pair', maxlength: 160, hint: 'جملة واحدة قصيرة عن حلولكم في المدحرجات، تظهر تحت العنوان.', get: () => data.hero.valueProp },
];

const CONTACT_FIELDS = [
  { id: 'whatsapp', title: 'رقم واتساب الشركة', kind: 'phone', placeholder: '218912345678', hint: 'بالصيغة الدولية بدون + أو 00. يفتح زر «تواصل عبر واتساب» محادثة مع هذا الرقم.', get: () => data.contact.whatsapp },
  { id: 'website', title: 'الموقع الرسمي', kind: 'url', get: () => data.contact.website },
  { id: 'email', title: 'البريد الإلكتروني', kind: 'email', placeholder: 'info@…', get: () => data.contact.email },
  { id: 'qrImage', title: 'صورة رمز QR', kind: 'path', placeholder: 'assets/qr.png أو https://…', hint: 'رابط صورة QR للموقع أو بطاقة الاتصال. بدون صورة يظهر مكان فارغ في المعاينة فقط.', get: () => data.contact.qrImage },
];

const ALL_FIELDS = () => [
  ...HERO_FIELDS,
  ...EVENT_FIELDS,
  ...data.solutions.items.map((item, i) => ({ id: `solution-${i}`, title: `الحل ${i + 1}`, kind: 'solution', get: () => item })),
  ...CONTACT_FIELDS,
];

function onEdit() {
  updateSaveBar();
  schedulePreview();
}

function confirmedToggle(field, id) {
  return el('label', { class: 'toggle' },
    el('input', { type: 'checkbox', id, checked: !!field.confirmed, onchange: (e) => { field.confirmed = e.target.checked; card(e).classList.toggle('is-confirmed', field.confirmed); onEdit(); } }),
    el('span', {}, 'مؤكد — يظهر في الصفحة العامة'));
}
const card = (e) => e.target.closest('.field');

function textInput({ id, value, dir, placeholder, type = 'text', onInput, label, maxlength }) {
  return el('div', { class: 'input' },
    el('label', { for: id }, label),
    el('input', { id, type, value: value ?? '', dir, placeholder, maxlength, oninput: (e) => { onInput(e.target.value); onEdit(); } }));
}

function field(def) {
  const f = def.get();
  const id = `f-${def.id}`;
  let inputs;
  if (def.kind === 'pair') {
    inputs = [
      textInput({ id: `${id}-ar`, label: 'بالعربية', value: f.value.ar, dir: 'rtl', maxlength: def.maxlength, onInput: (v) => (f.value.ar = v) }),
      textInput({ id: `${id}-en`, label: 'English', value: f.value.en, dir: 'ltr', maxlength: def.maxlength, onInput: (v) => (f.value.en = v) }),
    ];
  } else if (def.kind === 'dates') {
    inputs = [
      textInput({ id: `${id}-start`, label: 'من', type: 'date', value: f.value.start, dir: 'ltr', onInput: (v) => (f.value.start = v) }),
      textInput({ id: `${id}-end`, label: 'إلى', type: 'date', value: f.value.end, dir: 'ltr', onInput: (v) => (f.value.end = v) }),
    ];
  } else {
    const type = { url: 'url', email: 'email', phone: 'tel' }[def.kind] || 'text';
    const label = { url: 'الرابط', email: 'البريد', phone: 'الرقم', path: 'رابط الصورة' }[def.kind] || 'القيمة';
    inputs = [textInput({ id, label, type, value: f.value, dir: 'ltr', placeholder: def.placeholder || (def.kind === 'url' ? 'https://' : ''), onInput: (v) => (f.value = v) })];
  }
  const extra =
    def.kind === 'dates'
      ? el('label', { class: 'toggle' },
          el('input', { type: 'checkbox', id: 'f-countdown', checked: !!data.event.countdown?.enabled, onchange: (e) => { data.event.countdown = { ...(data.event.countdown || {}), enabled: e.target.checked }; onEdit(); } }),
          el('span', {}, 'إظهار العداد التنازلي (حتى يوم الافتتاح وساعة البدء من «ساعات العمل»)'))
      : null;
  return el('fieldset', { class: `field${f.confirmed ? ' is-confirmed' : ''}`, 'data-field': def.id },
    el('legend', {}, def.title),
    def.hint && el('p', { class: 'hint' }, def.hint),
    el('div', { class: `inputs inputs--${def.kind}` }, inputs),
    el('div', { class: 'toggles' }, confirmedToggle(f, `${id}-ok`), extra));
}

function solutionRow(item, i) {
  const id = `f-solution-${i}`;
  return el('fieldset', { class: `field${item.confirmed ? ' is-confirmed' : ''}`, 'data-field': `solution-${i}` },
    el('legend', {}, `الحل ${i + 1}`),
    el('div', { class: 'inputs inputs--pair' },
      textInput({ id: `${id}-title-ar`, label: 'العنوان بالعربية', value: item.title.ar, dir: 'rtl', maxlength: 60, onInput: (v) => (item.title.ar = v) }),
      textInput({ id: `${id}-title-en`, label: 'Title in English', value: item.title.en, dir: 'ltr', maxlength: 60, onInput: (v) => (item.title.en = v) }),
      textInput({ id: `${id}-text-ar`, label: 'الوصف بالعربية (سطران كحد أقصى)', value: item.text.ar, dir: 'rtl', maxlength: 140, onInput: (v) => (item.text.ar = v) }),
      textInput({ id: `${id}-text-en`, label: 'Description in English (2 lines max)', value: item.text.en, dir: 'ltr', maxlength: 160, onInput: (v) => (item.text.en = v) })),
    confirmedToggle(item, `${id}-ok`));
}

function whatsappMessage() {
  const m = data.contact.whatsappMessage;
  return el('fieldset', { class: 'field is-confirmed', 'data-field': 'whatsappMessage' },
    el('legend', {}, 'نص رسالة واتساب الجاهزة'),
    el('p', { class: 'hint' }, 'يظهر جاهزاً في محادثة واتساب عند الضغط على الزر، ويستطيع الزائر تعديله. اتركه فارغاً لفتح محادثة بدون نص.'),
    el('div', { class: 'inputs inputs--pair' },
      textInput({ id: 'f-waMsg-ar', label: 'بالعربية', value: m.ar, dir: 'rtl', maxlength: 200, onInput: (v) => (m.ar = v) }),
      textInput({ id: 'f-waMsg-en', label: 'English', value: m.en, dir: 'ltr', maxlength: 200, onInput: (v) => (m.en = v) })));
}

function milestoneRow(m, index) {
  const id = `m-${index}`;
  return el('fieldset', { class: `field milestone-edit${m.confirmed ? ' is-confirmed' : ''}`, 'data-field': `milestone-${index}` },
    el('legend', {}, `محطة ${index + 1}`),
    el('div', { class: 'inputs inputs--milestone' },
      textInput({ id: `${id}-year`, label: 'السنة', type: 'number', value: m.year, dir: 'ltr', onInput: (v) => (m.year = v === '' ? '' : Number(v)) }),
      textInput({ id: `${id}-ar`, label: 'الوصف بالعربية', value: m.text.ar, dir: 'rtl', onInput: (v) => (m.text.ar = v) }),
      textInput({ id: `${id}-en`, label: 'Description in English', value: m.text.en, dir: 'ltr', onInput: (v) => (m.text.en = v) })),
    el('div', { class: 'row' },
      confirmedToggle(m, `${id}-ok`),
      data.history.milestones.length > 1 &&
        el('button', { type: 'button', class: 'btn btn--quiet btn--small', onclick: () => { data.history.milestones.splice(index, 1); renderEditor(); onEdit(); } }, 'حذف المحطة')));
}

function renderEditor() {
  const scrollY = window.scrollY;
  const ms = data.history.milestones;
  root.replaceChildren(
    el('header', { class: 'bar' },
      el('img', { class: 'bar__logo', src: `${SITE_URL}assets/alqafila-logo.webp`, alt: 'شركة القافلة', width: 1040, height: 464 }),
      el('h1', {}, 'لوحة تحكم الدعوة'),
      el('nav', { class: 'bar__links' },
        el('a', { href: LIVE_URL, target: '_blank', rel: 'noopener' }, 'فتح الصفحة'),
        el('button', { type: 'button', class: 'btn btn--quiet btn--small', onclick: logout }, 'تسجيل الخروج'))),
    el('div', { class: 'layout' },
      el('form', { class: 'editor', novalidate: true, onsubmit: (e) => { e.preventDefault(); save(); } },
        el('p', { class: 'muted intro' }, 'الحقول غير المؤكدة لا تظهر للزوار. النصوص التي تبدأ بـ «[مثال]» أمثلة فقط: اكتب البيانات الرسمية ثم فعّل «مؤكد».'),
        el('section', {}, el('h2', {}, '1. الواجهة'), HERO_FIELDS.map(field)),
        el('section', {}, el('h2', {}, '2. تفاصيل الزيارة'), EVENT_FIELDS.map(field)),
        el('section', {},
          el('h2', {}, '3. حلولنا'),
          el('p', { class: 'muted' }, 'ثلاثة حلول، لكل حل عنوان ووصف لا يزيد عن سطرين.'),
          data.solutions.items.map(solutionRow)),
        el('section', {}, el('h2', {}, '4. الحجز والتواصل'), CONTACT_FIELDS.slice(0, 1).map(field), whatsappMessage(), CONTACT_FIELDS.slice(1).map(field)),
        el('section', {},
          el('h2', {}, '5. تاريخ الشركة'),
          el('p', { class: 'muted' }, 'أضف فقط ما هو موثّق في سجلات الشركة.'),
          ms.map(milestoneRow),
          el('button', { type: 'button', class: 'btn btn--quiet', onclick: () => { ms.push({ year: '', text: { ar: '', en: '' }, confirmed: false }); renderEditor(); onEdit(); } }, '+ إضافة محطة')),
        el('div', { class: 'savebar', role: 'region', 'aria-label': 'الحفظ' },
          el('p', { class: 'savebar__status', id: 'status', 'aria-live': 'polite' }),
          el('button', { class: 'btn btn--primary', type: 'submit', id: 'save' }, 'حفظ ونشر'))),
      el('aside', { class: 'preview', 'aria-label': 'معاينة' },
        el('div', { class: 'preview__tools' },
          el('h2', {}, 'معاينة'),
          segmented('lang', [['ar', 'العربية'], ['en', 'English']], previewState.lang),
          segmented('device', [['phone', 'هاتف'], ['desktop', 'حاسوب']], previewState.device),
          segmented('mode', [['public', 'كما يراها الزوار'], ['preview', 'مع المسودات']], previewState.mode)),
        el('div', { class: 'preview__frame', id: 'frameBox' }, el('iframe', { id: 'frame', title: 'معاينة صفحة الدعوة' })))),
  );
  window.scrollTo(0, scrollY);
  updateSaveBar();
  drawPreview();
}

/* ------------------------------------------------------------------ preview */

const previewState = { device: 'phone', mode: 'public', lang: 'ar' };
const DEVICES = { phone: [390, 844], desktop: [1366, 768] };

function segmented(name, options, current) {
  return el('div', { class: 'seg', role: 'group' },
    options.map(([value, label]) =>
      el('button', {
        type: 'button', class: 'seg__btn', 'aria-pressed': String(value === current),
        onclick: (e) => {
          previewState[name] = value;
          e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
          drawPreview();
        },
      }, label)));
}

let previewTimer = 0;
function schedulePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(drawPreview, 250);
}

function drawPreview() {
  const frame = document.getElementById('frame');
  const box = document.getElementById('frameBox');
  if (!frame || !box) return;
  const [w, h] = DEVICES[previewState.device];
  const scale = Math.min(1, box.clientWidth / w);
  frame.style.width = `${w}px`;
  frame.style.height = `${h}px`;
  frame.style.transform = `scale(${scale})`;
  frame.style.marginLeft = scale === 1 ? `${Math.max(0, (box.clientWidth - w) / 2)}px` : '0';
  box.style.height = `${Math.round(h * scale)}px`;
  const lang = previewState.lang;
  frame.srcdoc = `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><base href="${SITE_URL}"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${siteCss}</style></head><body>${renderPage(data, { mode: previewState.mode, lang, otherLangHref: '#' })}<script>${countdownScript.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
}
window.addEventListener('resize', () => schedulePreview());

/* ------------------------------------------------------------------ validate + save */

function validate() {
  const errors = [];
  for (const def of ALL_FIELDS()) {
    const f = def.get();
    if (!f.confirmed) continue;
    const values =
      def.kind === 'pair' ? [f.value.ar, f.value.en]
      : def.kind === 'dates' ? [f.value.start]
      : def.kind === 'solution' ? [f.title.ar, f.title.en, f.text.ar, f.text.en]
      : [f.value];
    if (values.some(isBlank)) errors.push([def.id, `«${def.title}» مؤكد لكنه فارغ.`]);
    else if (values.some(isPlaceholder)) errors.push([def.id, `«${def.title}» مؤكد لكنه ما زال مثالاً أو نصاً مؤقتاً بين [ ].`]);
    if (def.kind === 'dates' && f.value.end && f.value.start > f.value.end) errors.push([def.id, 'تاريخ النهاية قبل تاريخ البداية.']);
    if (def.kind === 'url' && !isBlank(f.value) && !/^https:\/\/\S+$/.test(f.value)) errors.push([def.id, `«${def.title}» يجب أن يبدأ بـ https://`]);
    if (def.kind === 'email' && !isBlank(f.value) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.value)) errors.push([def.id, 'البريد الإلكتروني غير صحيح.']);
    if (def.kind === 'phone' && !/^\d{9,15}$/.test(String(f.value).replace(/[\s-]/g, ''))) errors.push([def.id, 'رقم واتساب يجب أن يكون أرقاماً بالصيغة الدولية، مثل 218912345678.']);
    if (def.id === 'hours' && !/\d{1,2}:\d{2}.*\d{1,2}:\d{2}/.test(f.value)) errors.push([def.id, 'اكتب ساعات العمل بهذا الشكل: 10:00 – 18:00']);
  }
  data.history.milestones.forEach((m, i) => {
    if (!m.confirmed) return;
    if (!Number.isInteger(m.year) || m.year < 1900 || m.year > 2100) errors.push([`milestone-${i}`, `سنة المحطة ${i + 1} غير صحيحة.`]);
    if (isBlank(m.text.ar) || isBlank(m.text.en)) errors.push([`milestone-${i}`, `وصف المحطة ${i + 1} ناقص (عربي وإنجليزي).`]);
  });
  if (!data.history.milestones.some((m) => m.confirmed)) errors.push(['milestone-0', 'يجب أن تبقى محطة مؤكدة واحدة على الأقل (1994).']);
  return errors;
}

function setStatus(text, kind = '') {
  const s = document.getElementById('status');
  if (!s) return;
  s.textContent = text;
  s.className = `savebar__status${kind ? ` is-${kind}` : ''}`;
}

function updateSaveBar() {
  const btn = document.getElementById('save');
  if (!btn) return;
  btn.disabled = !isDirty();
  if (isDirty()) setStatus('لديك تعديلات غير محفوظة.');
}

async function save() {
  document.querySelectorAll('.field.has-error').forEach((f) => f.classList.remove('has-error'));
  const errors = validate();
  if (errors.length) {
    for (const [key] of errors) document.querySelector(`[data-field="${key}"]`)?.classList.add('has-error');
    setStatus(errors.map((e) => e[1]).join(' '), 'error');
    document.querySelector('.field.has-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  data.history.milestones.sort((a, b) => a.year - b.year);
  const btn = document.getElementById('save');
  btn.disabled = true;
  setStatus('جاري الحفظ…');
  try {
    const text = `${JSON.stringify(data, null, 2)}\n`;
    const res = await gh(`/repos/${REPO}/contents/${FILE}`, {
      method: 'PUT',
      body: JSON.stringify({ message: 'تحديث بيانات الدعوة من لوحة التحكم', content: b64encode(text), sha, branch: BRANCH }),
    });
    sha = res.content.sha;
    savedJson = JSON.stringify(data);
    renderEditor();
    setStatus('تم الحفظ. جاري نشر الصفحة…', 'ok');
    watchDeploy(res.commit.sha);
  } catch (err) {
    setStatus(explainError(err, 'save'), 'error');
    btn.disabled = false;
  }
}

async function watchDeploy(commitSha) {
  const started = Date.now();
  while (Date.now() - started < 4 * 60 * 1000) {
    await new Promise((r) => setTimeout(r, 6000));
    if (isDirty()) return; // a new edit takes over the status line
    try {
      const { workflow_runs: runs = [] } = await gh(`/repos/${REPO}/actions/runs?branch=${BRANCH}&per_page=5`);
      const run = runs.find((r) => r.head_sha === commitSha);
      if (!run) continue;
      if (run.status !== 'completed') { setStatus('تم الحفظ. جاري نشر الصفحة…', 'ok'); continue; }
      if (run.conclusion === 'success') return setStatus('تم النشر. الصفحة العامة محدّثة الآن.', 'ok');
      return setStatus('تم الحفظ لكن النشر فشل. افتح تبويب Actions في المستودع لمعرفة السبب.', 'error');
    } catch (err) {
      if (err.status === 403 || err.status === 404) return setStatus('تم الحفظ. ستتحدث الصفحة العامة خلال دقيقة تقريباً.', 'ok');
    }
  }
  setStatus('تم الحفظ. النشر يأخذ وقتاً أطول من المعتاد، تحقق بعد قليل.', 'ok');
}

window.addEventListener('beforeunload', (e) => {
  if (isDirty()) e.preventDefault();
});

start();

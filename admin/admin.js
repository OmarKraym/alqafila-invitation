/**
 * Control panel for the Al-Qafila invitation.
 *
 * Reads the content from GitHub, edits it in a form, shows the real page (both
 * screens, with the drive) as a live preview, and saves it back as one commit:
 *   «حفظ كمسودة» → src/content.draft.json (+ new images); the public page does not change
 *   «نشر»        → src/content.json (+ new images), and the draft is removed; the commit
 *                  starts the GitHub Pages workflow, which rebuilds the page (about a minute)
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
import { renderPage, renderTitle, times } from '../src/render/page.js';
import { withDefaults } from '../src/content-defaults.js';

const REPO = 'OmarKraym/alqafila-invitation';
const BRANCH = 'main';
const FILE = 'src/content.json'; // published
const DRAFT_FILE = 'src/content.draft.json';
const UPLOAD_DIR = 'assets/uploads'; // inside public/, so the site serves it as is
const API = 'https://api.github.com';
const TOKEN_KEY = 'alqafila-admin-token';
const SITE_URL = new URL('../', window.location.href).href;
const LIVE_URL = SITE_URL;
const TOKEN_HELP_URL = 'https://github.com/settings/personal-access-tokens/new';

const root = document.getElementById('admin');
let token = localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || '';
let data = null; // the content being edited
let sha = ''; // blob sha of the published file
let draftSha = ''; // blob sha of the draft file ('' = no draft)
let savedJson = ''; // last saved state (draft or published), to know about unsaved changes
let publishedJson = ''; // what the public page shows
const pending = new Map(); // new images not on GitHub yet: site path → { blob, dataUrl }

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

async function readJson(path) {
  const file = await gh(`/repos/${REPO}/contents/${path}?ref=${BRANCH}`);
  return { json: JSON.parse(b64decode(file.content)), sha: file.sha };
}

async function start() {
  if (!token) return renderLogin();
  root.replaceChildren(el('p', { class: 'loading' }, 'جاري تحميل البيانات من GitHub…'));
  try {
    const pub = await readJson(FILE);
    sha = pub.sha;
    let draft = null;
    try {
      const d = await readJson(DRAFT_FILE);
      draft = d.json;
      draftSha = d.sha;
    } catch (err) {
      if (err.status !== 404) throw err;
      draftSha = '';
    }
    publishedJson = JSON.stringify(withDefaults(pub.json));
    data = withDefaults(draft || pub.json);
    savedJson = JSON.stringify(data);
    pending.clear();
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
const differsFromPublic = () => data && JSON.stringify(data) !== publishedJson;

/* ------------------------------------------------------------------ editor */

// kind: pair (Arabic + English), shared (one value), dates, hours, url, email, phone
const SCREEN1_FIELDS = [
  { key: 'name', title: 'اسم المعرض', kind: 'pair', hint: 'العنوان الرئيسي: «دعوة لزيارة جناحنا في …».' },
  { key: 'dates', title: 'التاريخ', kind: 'dates' },
  { key: 'hours', title: 'ساعات الزيارة', kind: 'hours', hint: 'من وقت الافتتاح إلى وقت الإغلاق، كل يوم. تُستعمل أيضاً في العداد وملف التقويم.' },
  { key: 'venue', title: 'المكان', kind: 'pair', hint: 'اسم مركز المعارض والمدينة.' },
  { key: 'mapUrl', title: 'رابط الخريطة الرسمي', kind: 'url', hint: 'يظهر رابط «عرض الموقع» تحت المكان عند تأكيده.' },
  { key: 'hall', title: 'القاعة', kind: 'shared', placeholder: '3' },
  { key: 'booth', title: 'الجناح', kind: 'shared', placeholder: 'B-12' },
].map((d) => ({ ...d, id: d.key, get: () => data.event[d.key] }));

const VALUE_FIELD = { id: 'valueProp', title: 'جملة تحت اسم المعرض (اختيارية)', kind: 'pair', maxlength: 160, hint: 'جملة واحدة قصيرة عن حلولكم.', get: () => data.hero.valueProp };
const WHATSAPP_FIELD = { id: 'whatsapp', title: 'رقم واتساب الشركة', kind: 'phone', placeholder: '218912345678', hint: 'بالصيغة الدولية بدون + أو 00. زر «احجز موعد زيارة» يفتح محادثة مع هذا الرقم.', get: () => data.contact.whatsapp };
const BIO_FIELD = { id: 'bio', title: 'نبذة الشركة', kind: 'pair', maxlength: 320, multiline: true, hint: 'سطران أو ثلاثة. تظهر تحت «في خدمة الصناعة منذ …».', get: () => data.about.bio };
const LINK_FIELDS = [
  { id: 'website', title: 'الموقع الرسمي', kind: 'url', get: () => data.contact.website },
  { id: 'email', title: 'البريد الإلكتروني', kind: 'email', placeholder: 'info@…', get: () => data.contact.email },
];

const ALL_FIELDS = () => [VALUE_FIELD, ...SCREEN1_FIELDS, WHATSAPP_FIELD, BIO_FIELD, ...LINK_FIELDS];

function onEdit() {
  updateSaveBar();
  schedulePreview();
}

function confirmedToggle(field, id, text = 'مؤكد — يظهر في الصفحة العامة') {
  return el('label', { class: 'toggle' },
    el('input', { type: 'checkbox', id, checked: !!field.confirmed, onchange: (e) => { field.confirmed = e.target.checked; card(e)?.classList.toggle('is-confirmed', field.confirmed); onEdit(); } }),
    el('span', {}, text));
}
const card = (e) => e.target.closest('.field');

function textInput({ id, value, dir, placeholder, type = 'text', onInput, label, maxlength, multiline }) {
  const attrs = { id, value: value ?? '', dir, placeholder, maxlength, oninput: (e) => { onInput(e.target.value); onEdit(); } };
  return el('div', { class: 'input' },
    el('label', { for: id }, label),
    multiline ? el('textarea', { ...attrs, rows: 3 }) : el('input', { ...attrs, type }));
}

function field(def) {
  const f = def.get();
  const id = `f-${def.id}`;
  let inputs;
  if (def.kind === 'pair') {
    inputs = [
      textInput({ id: `${id}-ar`, label: 'بالعربية', value: f.value.ar, dir: 'rtl', maxlength: def.maxlength, multiline: def.multiline, onInput: (v) => (f.value.ar = v) }),
      textInput({ id: `${id}-en`, label: 'English', value: f.value.en, dir: 'ltr', maxlength: def.maxlength, multiline: def.multiline, onInput: (v) => (f.value.en = v) }),
    ];
  } else if (def.kind === 'dates') {
    inputs = [
      textInput({ id: `${id}-start`, label: 'من', type: 'date', value: f.value.start, dir: 'ltr', onInput: (v) => (f.value.start = v) }),
      textInput({ id: `${id}-end`, label: 'إلى', type: 'date', value: f.value.end, dir: 'ltr', onInput: (v) => (f.value.end = v) }),
    ];
  } else if (def.kind === 'hours') {
    // stored as "10:00 – 18:00" (what the page, the countdown and the calendar read)
    const [from = '', to = ''] = times(f.value);
    const hours = { from, to };
    const write = () => (f.value = hours.from && hours.to ? `${hours.from} – ${hours.to}` : '');
    inputs = [
      textInput({ id: `${id}-from`, label: 'من (الافتتاح)', type: 'time', value: from, dir: 'ltr', onInput: (v) => { hours.from = v; write(); } }),
      textInput({ id: `${id}-to`, label: 'إلى (الإغلاق)', type: 'time', value: to, dir: 'ltr', onInput: (v) => { hours.to = v; write(); } }),
    ];
  } else {
    const type = { url: 'url', email: 'email', phone: 'tel' }[def.kind] || 'text';
    const label = { url: 'الرابط', email: 'البريد', phone: 'الرقم' }[def.kind] || 'القيمة';
    inputs = [textInput({ id, label, type, value: f.value, dir: 'ltr', placeholder: def.placeholder || (def.kind === 'url' ? 'https://' : ''), onInput: (v) => (f.value = v) })];
  }
  const extra =
    def.kind === 'dates'
      ? el('label', { class: 'toggle' },
          el('input', { type: 'checkbox', id: 'f-countdown', checked: !!data.event.countdown?.enabled, onchange: (e) => { data.event.countdown = { ...(data.event.countdown || {}), enabled: e.target.checked }; onEdit(); } }),
          el('span', {}, 'إظهار العداد التنازلي (حتى يوم الافتتاح وساعة الافتتاح)'))
      : null;
  return el('fieldset', { class: `field${f.confirmed ? ' is-confirmed' : ''}`, 'data-field': def.id },
    el('legend', {}, def.title),
    def.hint && el('p', { class: 'hint' }, def.hint),
    el('div', { class: `inputs inputs--${def.kind}` }, inputs),
    el('div', { class: 'toggles' }, confirmedToggle(f, `${id}-ok`), extra));
}

function whatsappMessage() {
  const m = data.contact.whatsappMessage;
  return el('fieldset', { class: 'field is-confirmed', 'data-field': 'whatsappMessage' },
    el('legend', {}, 'نص رسالة واتساب الجاهزة'),
    el('p', { class: 'hint' }, 'يظهر جاهزاً في محادثة واتساب، ويستطيع الزائر تعديله. اتركه فارغاً لفتح محادثة بدون نص.'),
    el('div', { class: 'inputs inputs--pair' },
      textInput({ id: 'f-waMsg-ar', label: 'بالعربية', value: m.ar, dir: 'rtl', maxlength: 200, onInput: (v) => (m.ar = v) }),
      textInput({ id: 'f-waMsg-en', label: 'English', value: m.en, dir: 'ltr', maxlength: 200, onInput: (v) => (m.en = v) })));
}

function foundedField() {
  return el('fieldset', { class: 'field is-confirmed', 'data-field': 'founded' },
    el('legend', {}, 'سنة التأسيس'),
    el('p', { class: 'hint' }, 'الرقم الكبير في الشاشة الثانية، وفي «منذ …» في القائمة.'),
    el('div', { class: 'inputs inputs--shared' },
      textInput({ id: 'f-founded', label: 'السنة', type: 'number', value: data.company.founded, dir: 'ltr', onInput: (v) => (data.company.founded = v === '' ? '' : Number(v)) })));
}

/** ↑ ↓ and delete for a row of a list. */
function rowTools(list, index, label, { min = 0 } = {}) {
  const move = (to) => { const [x] = list.splice(index, 1); list.splice(to, 0, x); renderEditor(); onEdit(); };
  return el('div', { class: 'rowtools' },
    el('button', { type: 'button', class: 'btn btn--quiet btn--small', 'aria-label': `${label}: أعلى`, disabled: index === 0, onclick: () => move(index - 1) }, '↑'),
    el('button', { type: 'button', class: 'btn btn--quiet btn--small', 'aria-label': `${label}: أسفل`, disabled: index === list.length - 1, onclick: () => move(index + 1) }, '↓'),
    list.length > min && el('button', { type: 'button', class: 'btn btn--quiet btn--small', onclick: () => { list.splice(index, 1); renderEditor(); onEdit(); } }, 'حذف'));
}

function activityRow(item, i) {
  const id = `f-field-${i}`;
  return el('fieldset', { class: `field${item.confirmed ? ' is-confirmed' : ''}`, 'data-field': `activity-${i}` },
    el('legend', {}, `مجال ${i + 1}`),
    el('div', { class: 'inputs inputs--pair' },
      textInput({ id: `${id}-ar`, label: 'بالعربية', value: item.text.ar, dir: 'rtl', maxlength: 40, onInput: (v) => (item.text.ar = v) }),
      textInput({ id: `${id}-en`, label: 'English', value: item.text.en, dir: 'ltr', maxlength: 48, onInput: (v) => (item.text.en = v) })),
    el('div', { class: 'row' }, confirmedToggle(item, `${id}-ok`), rowTools(data.about.fields, i, `مجال ${i + 1}`)));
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

/* ------------------------------------------------------------------ images */

// longest side after upload, px; every upload becomes WebP (no SVG: it can carry scripts)
const IMAGE_SIDE = { logo: 1200, mark: 1600, brand: 480 };
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_INPUT = 8 * 1024 * 1024;
const MAX_OUTPUT = 600 * 1024;

const blobToDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });

async function prepareImage(file, kind) {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error('نوع الملف غير مدعوم. استعمل صورة PNG أو JPG أو WebP.');
  if (file.size > MAX_INPUT) throw new Error('الملف أكبر من 8MB. صغّره ثم حاول مرة أخرى.');
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('تعذّر فتح الصورة. جرّب ملفاً آخر.'); }
  if (Math.min(bmp.width, bmp.height) < 64) throw new Error('الصورة صغيرة جداً (أقل من 64 بكسل).');
  const scale = Math.min(1, IMAGE_SIDE[kind] / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  let blob = null;
  for (const q of [0.9, 0.8, 0.7]) {
    blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', q));
    if (blob && blob.size <= MAX_OUTPUT) break;
  }
  if (!blob || blob.type !== 'image/webp') throw new Error('المتصفح لا يستطيع تحويل الصورة إلى WebP. جرّب Chrome أو Edge أو Safari حديث.');
  if (blob.size > MAX_OUTPUT) throw new Error('الصورة ما زالت كبيرة بعد الضغط. استعمل صورة أبسط أو أصغر.');
  const path = `${UPLOAD_DIR}/${kind}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.webp`;
  return { path, blob, dataUrl: await blobToDataUrl(blob) };
}

const imageUrl = (path) => (path ? pending.get(path)?.dataUrl || `${SITE_URL}${path}` : '');

function imageInput({ id, label, path, kind, onPath }) {
  const thumb = el('img', { class: 'thumb', alt: '', src: imageUrl(path) || null, hidden: !path });
  const error = el('p', { class: 'input-error', role: 'alert' });
  const input = el('input', {
    id, type: 'file', accept: IMAGE_TYPES.join(','),
    onchange: async (e) => {
      const file = e.target.files?.[0];
      error.textContent = '';
      if (!file) return;
      try {
        const img = await prepareImage(file, kind);
        pending.set(img.path, img);
        onPath(img.path);
        thumb.src = img.dataUrl;
        thumb.hidden = false;
        onEdit();
      } catch (err) {
        error.textContent = err.message;
      }
      e.target.value = '';
    },
  });
  return el('div', { class: 'input input--image' }, el('label', { for: id }, label), el('div', { class: 'imagepick' }, thumb, input), error);
}

function imageField({ id, title, hint, f, kind, defaultLabel }) {
  return el('fieldset', { class: `field${f.confirmed ? ' is-confirmed' : ''}`, 'data-field': id },
    el('legend', {}, title),
    el('p', { class: 'hint' }, hint),
    el('div', { class: 'inputs' }, imageInput({ id: `f-${id}`, label: 'اختر صورة (PNG أو JPG أو WebP)', path: f.value, kind, onPath: (p) => (f.value = p) })),
    el('div', { class: 'row' },
      confirmedToggle(f, `f-${id}-ok`, 'استعمل هذه الصورة في الصفحة العامة'),
      f.value && el('button', { type: 'button', class: 'btn btn--quiet btn--small', onclick: () => { f.value = ''; f.confirmed = false; renderEditor(); onEdit(); } }, defaultLabel)));
}

function brandRow(b, i) {
  const id = `f-brand-${i}`;
  return el('fieldset', { class: `field${b.confirmed ? ' is-confirmed' : ''}`, 'data-field': `brand-${i}` },
    el('legend', {}, `علامة ${i + 1}`),
    el('div', { class: 'inputs inputs--pair' },
      textInput({ id: `${id}-name`, label: 'الاسم (كما على الشعار)', value: b.name, dir: 'ltr', maxlength: 40, onInput: (v) => (b.name = v) }),
      imageInput({ id: `${id}-logo`, label: 'الشعار', path: b.logo, kind: 'brand', onPath: (p) => (b.logo = p) })),
    el('div', { class: 'row' }, confirmedToggle(b, `${id}-ok`, 'مؤكدة — نوفّرها فعلاً ولدينا حق عرض شعارها'), rowTools(data.about.brands, i, `علامة ${i + 1}`)));
}

/* ------------------------------------------------------------------ layout of the form */

function renderEditor() {
  const scrollY = window.scrollY;
  const ms = data.history.milestones;
  const a = data.about;
  root.replaceChildren(
    el('header', { class: 'bar' },
      el('img', { class: 'bar__logo', src: `${SITE_URL}assets/alqafila-logo.webp`, alt: 'شركة القافلة', width: 1040, height: 464 }),
      el('h1', {}, 'لوحة تحكم الدعوة'),
      el('nav', { class: 'bar__links' },
        el('a', { href: LIVE_URL, target: '_blank', rel: 'noopener' }, 'فتح الصفحة'),
        el('button', { type: 'button', class: 'btn btn--quiet btn--small', onclick: logout }, 'تسجيل الخروج'))),
    el('div', { class: 'layout' },
      el('form', { class: 'editor', novalidate: true, onsubmit: (e) => { e.preventDefault(); publish(); } },
        el('p', { class: 'muted intro' }, 'الحقول غير المؤكدة لا تظهر للزوار. النصوص التي تبدأ بـ «[مثال]» أمثلة فقط. «حفظ كمسودة» لا يغيّر الصفحة العامة، و«نشر» يحدّثها.'),
        el('section', {},
          el('h2', {}, '1. الشاشة الأولى: الدعوة'),
          field(SCREEN1_FIELDS[0]), field(VALUE_FIELD), SCREEN1_FIELDS.slice(1).map(field),
          field(WHATSAPP_FIELD), whatsappMessage()),
        el('section', {},
          el('h2', {}, '2. الشاشة الثانية: منذ التأسيس'),
          foundedField(), field(BIO_FIELD),
          el('h3', {}, 'مجالات العمل'),
          a.fields.map(activityRow),
          el('button', { type: 'button', class: 'btn btn--quiet', onclick: () => { a.fields.push({ text: { ar: '', en: '' }, confirmed: false }); renderEditor(); onEdit(); } }, '+ إضافة مجال'),
          el('h3', {}, 'تاريخ الشركة'),
          el('p', { class: 'muted' }, 'أضف فقط ما هو موثّق في سجلات الشركة.'),
          ms.map(milestoneRow),
          el('button', { type: 'button', class: 'btn btn--quiet', onclick: () => { ms.push({ year: '', text: { ar: '', en: '' }, confirmed: false }); renderEditor(); onEdit(); } }, '+ إضافة محطة'),
          el('h3', {}, 'العلامات التجارية'),
          el('p', { class: 'muted' }, 'تظهر في الصفحة العامة فقط العلامات المؤكدة ذات الشعار، بالترتيب هنا.'),
          a.brands.map(brandRow),
          el('button', { type: 'button', class: 'btn btn--quiet', onclick: () => { a.brands.push({ name: '', logo: '', confirmed: false }); renderEditor(); onEdit(); } }, '+ إضافة علامة'),
          el('h3', {}, 'روابط التواصل'),
          LINK_FIELDS.map(field)),
        el('section', {},
          el('h2', {}, '3. الصور'),
          imageField({ id: 'logo', title: 'شعار الشركة', hint: 'اتركه فارغاً لاستعمال الشعار الحالي. لا يُعكس الشعار حسب اللغة.', f: data.company.logo, kind: 'logo', defaultLabel: 'العودة للشعار الحالي' }),
          imageField({ id: 'mark', title: 'صورة القطعة بجانب سنة التأسيس', hint: 'اتركها فارغة لاستعمال المدحرجة المحفور عليها 1994. يُفضّل خلفية شفافة (PNG أو WebP).', f: a.mark, kind: 'mark', defaultLabel: 'العودة للمدحرجة' })),
        el('div', { class: 'savebar', role: 'region', 'aria-label': 'الحفظ والنشر' },
          el('p', { class: 'savebar__status', id: 'status', 'aria-live': 'polite' }),
          el('div', { class: 'savebar__buttons' },
            el('button', { class: 'btn btn--quiet', type: 'button', id: 'draft', onclick: saveDraft }, 'حفظ كمسودة'),
            el('button', { class: 'btn btn--primary', type: 'submit', id: 'save' }, 'نشر')))),
      el('aside', { class: 'preview', 'aria-label': 'معاينة' },
        el('div', { class: 'preview__tools' },
          el('h2', {}, 'معاينة'),
          segmented('screen', [['1', 'الشاشة الأولى'], ['2', 'الثانية']], previewState.screen),
          segmented('lang', [['ar', 'العربية'], ['en', 'English']], previewState.lang),
          segmented('device', [['phone', 'هاتف'], ['desktop', 'حاسوب']], previewState.device),
          segmented('mode', [['public', 'كما يراها الزوار'], ['preview', 'مع المسودات']], previewState.mode)),
        el('div', { class: 'preview__frame', id: 'frameBox' }, el('iframe', { id: 'frame', title: 'معاينة صفحة الدعوة' })))),
  );
  window.scrollTo(0, scrollY);
  updateSaveBar();
  drawPreview();
}

/* ------------------------------------------------------------------ preview: the real page, both screens */

const previewState = { device: 'phone', mode: 'public', lang: 'ar', screen: '1' };
const DEVICES = { phone: [390, 844], desktop: [1366, 768] };

function segmented(name, options, current) {
  return el('div', { class: 'seg', role: 'group' },
    options.map(([value, label]) =>
      el('button', {
        type: 'button', class: 'seg__btn', 'aria-pressed': String(value === current), 'data-seg': `${name}:${value}`,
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
  previewTimer = setTimeout(drawPreview, 300);
}

/** The content with images that are not on GitHub yet swapped for their in-memory copies. */
function previewContent() {
  const c = structuredClone(data);
  const swap = (p) => pending.get(p)?.dataUrl || p;
  c.company.logo.value = swap(c.company.logo.value);
  c.about.mark.value = swap(c.about.mark.value);
  c.about.brands.forEach((b) => (b.logo = swap(b.logo)));
  return c;
}

let previewSeq = 0;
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
  const { lang, mode, screen } = previewState;
  // the real page (same origin) picks this up before it starts: src/preview-inject.js
  const c = previewContent();
  window.__alqafilaPreview = {
    html: renderPage(c, { mode, lang, assetBase: lang === 'en' ? '../' : '', otherLangHref: '#' }),
    title: renderTitle(c, lang),
    mode,
  };
  frame.src = `${SITE_URL}${lang === 'en' ? 'en/' : ''}index.html?preview=${++previewSeq}${screen === '2' ? '#s2' : ''}`;
}
window.addEventListener('resize', () => schedulePreview());

/* ------------------------------------------------------------------ validate */

function validate() {
  const errors = [];
  for (const def of ALL_FIELDS()) {
    const f = def.get();
    if (!f.confirmed) continue;
    const values = def.kind === 'pair' ? [f.value.ar, f.value.en] : def.kind === 'dates' ? [f.value.start] : [f.value];
    if (values.some(isBlank)) errors.push([def.id, `«${def.title}» مؤكد لكنه فارغ.`]);
    else if (values.some(isPlaceholder)) errors.push([def.id, `«${def.title}» مؤكد لكنه ما زال مثالاً أو نصاً مؤقتاً بين [ ].`]);
    if (def.kind === 'dates' && f.value.end && f.value.start > f.value.end) errors.push([def.id, 'تاريخ النهاية قبل تاريخ البداية.']);
    if (def.kind === 'hours' && !isBlank(f.value)) {
      const [from, to] = times(f.value);
      if (!from || !to) errors.push([def.id, 'اكتب وقت الافتتاح ووقت الإغلاق.']);
      else if (from >= to) errors.push([def.id, `ساعات الزيارة مقلوبة: الإغلاق (${to}) قبل الافتتاح (${from}).`]);
    }
    if (def.kind === 'url' && !isBlank(f.value) && !/^https:\/\/\S+$/.test(f.value)) errors.push([def.id, `«${def.title}» يجب أن يبدأ بـ https://`]);
    if (def.kind === 'email' && !isBlank(f.value) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.value)) errors.push([def.id, 'البريد الإلكتروني غير صحيح.']);
    if (def.kind === 'phone' && !/^\d{9,15}$/.test(String(f.value).replace(/[\s-]/g, ''))) errors.push([def.id, 'رقم واتساب يجب أن يكون أرقاماً بالصيغة الدولية، مثل 218912345678.']);
  }
  const y = data.company.founded;
  if (!Number.isInteger(y) || y < 1900 || y > new Date().getFullYear()) errors.push(['founded', 'سنة التأسيس غير صحيحة.']);
  data.about.fields.forEach((f, i) => {
    if (f.confirmed && (isBlank(f.text.ar) || isBlank(f.text.en) || isPlaceholder(f.text.ar) || isPlaceholder(f.text.en))) errors.push([`activity-${i}`, `المجال ${i + 1} ناقص (عربي وإنجليزي).`]);
  });
  data.about.brands.forEach((b, i) => {
    if (b.confirmed && (isBlank(b.name) || isBlank(b.logo))) errors.push([`brand-${i}`, `العلامة ${i + 1} المؤكدة تحتاج اسماً وشعاراً.`]);
  });
  for (const [id, f] of [['logo', data.company.logo], ['mark', data.about.mark]]) {
    if (f.confirmed && isBlank(f.value)) errors.push([id, 'اختر صورة أو ألغِ «استعمل هذه الصورة».']);
  }
  data.history.milestones.forEach((m, i) => {
    if (!m.confirmed) return;
    if (!Number.isInteger(m.year) || m.year < 1900 || m.year > 2100) errors.push([`milestone-${i}`, `سنة المحطة ${i + 1} غير صحيحة.`]);
    if (isBlank(m.text.ar) || isBlank(m.text.en)) errors.push([`milestone-${i}`, `وصف المحطة ${i + 1} ناقص (عربي وإنجليزي).`]);
  });
  if (!data.history.milestones.some((m) => m.confirmed)) errors.push(['milestone-0', 'يجب أن تبقى محطة مؤكدة واحدة على الأقل.']);
  return errors;
}

/* ------------------------------------------------------------------ save: one commit */

function setStatus(text, kind = '') {
  const s = document.getElementById('status');
  if (!s) return;
  s.textContent = text;
  s.className = `savebar__status${kind ? ` is-${kind}` : ''}`;
}

function updateSaveBar() {
  const pub = document.getElementById('save');
  const dr = document.getElementById('draft');
  if (!pub || !dr) return;
  dr.disabled = !isDirty();
  pub.disabled = !differsFromPublic();
  if (isDirty()) setStatus('لديك تعديلات غير محفوظة.');
  else if (draftSha && differsFromPublic()) setStatus('المسودة محفوظة ولم تُنشر بعد. الصفحة العامة لم تتغير.');
}

const blobToBase64 = async (blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

/** Images the content still points to and that are not on GitHub yet. */
function uploadsInUse() {
  const used = new Set([data.company.logo.value, data.about.mark.value, ...data.about.brands.map((b) => b.logo)]);
  return [...pending.values()].filter((img) => used.has(img.path));
}

/**
 * One commit with every file (Git Data API): the content, its new images and,
 * on publish, the removal of the draft. Nothing is half-saved.
 * files: [{ path, base64 } | { path, remove: true }]
 */
async function commitFiles(message, files) {
  // stop if someone saved from another place since this page loaded
  const now = await gh(`/repos/${REPO}/contents/${FILE}?ref=${BRANCH}`);
  if (now.sha !== sha) throw Object.assign(new Error('changed'), { status: 409 });
  if (draftSha) {
    const d = await gh(`/repos/${REPO}/contents/${DRAFT_FILE}?ref=${BRANCH}`).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!d || d.sha !== draftSha) throw Object.assign(new Error('changed'), { status: 409 });
  }
  const ref = await gh(`/repos/${REPO}/git/ref/heads/${BRANCH}`);
  const head = ref.object.sha;
  const base = await gh(`/repos/${REPO}/git/commits/${head}`);
  const tree = [];
  const blobs = {};
  for (const f of files) {
    if (f.remove) { tree.push({ path: f.path, mode: '100644', type: 'blob', sha: null }); continue; }
    const blob = await gh(`/repos/${REPO}/git/blobs`, { method: 'POST', body: JSON.stringify({ content: f.base64, encoding: 'base64' }) });
    blobs[f.path] = blob.sha;
    tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  const newTree = await gh(`/repos/${REPO}/git/trees`, { method: 'POST', body: JSON.stringify({ base_tree: base.tree.sha, tree }) });
  const commit = await gh(`/repos/${REPO}/git/commits`, { method: 'POST', body: JSON.stringify({ message, tree: newTree.sha, parents: [head] }) });
  await gh(`/repos/${REPO}/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) });
  return { commit: commit.sha, blobs };
}

async function contentFiles(path) {
  data.history.milestones.sort((a, b) => a.year - b.year);
  const images = uploadsInUse();
  return [
    ...(await Promise.all(images.map(async (img) => ({ path: `public/${img.path}`, base64: await blobToBase64(img.blob) })))),
    { path, base64: b64encode(`${JSON.stringify(data, null, 2)}\n`) },
  ];
}

async function runSave(kind) {
  document.querySelectorAll('.field.has-error').forEach((f) => f.classList.remove('has-error'));
  if (kind === 'publish') {
    const errors = validate();
    if (errors.length) {
      for (const [key] of errors) document.querySelector(`[data-field="${key}"]`)?.classList.add('has-error');
      setStatus(errors.map((e) => e[1]).join(' '), 'error');
      document.querySelector('.field.has-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
  }
  document.getElementById('save').disabled = true;
  document.getElementById('draft').disabled = true;
  setStatus(kind === 'publish' ? 'جاري النشر…' : 'جاري حفظ المسودة…');
  try {
    if (kind === 'publish') {
      const files = await contentFiles(FILE);
      if (draftSha) files.push({ path: DRAFT_FILE, remove: true });
      const res = await commitFiles('نشر بيانات الدعوة من لوحة التحكم', files);
      sha = res.blobs[FILE];
      draftSha = '';
      publishedJson = JSON.stringify(data);
    } else {
      const res = await commitFiles('مسودة بيانات الدعوة من لوحة التحكم', await contentFiles(DRAFT_FILE));
      draftSha = res.blobs[DRAFT_FILE];
    }
    for (const img of uploadsInUse()) pending.delete(img.path);
    savedJson = JSON.stringify(data);
    renderEditor();
    if (kind === 'publish') {
      setStatus('تم الحفظ. جاري نشر الصفحة…', 'ok');
      watchDeploy();
    } else {
      setStatus('تم حفظ المسودة. الصفحة العامة لم تتغير حتى تضغط «نشر».', 'ok');
    }
  } catch (err) {
    // buttons back on, but keep the error on screen (updateSaveBar would replace it)
    document.getElementById('draft').disabled = !isDirty();
    document.getElementById('save').disabled = !differsFromPublic();
    setStatus(explainError(err, 'save'), 'error');
  }
}
const publish = () => runSave('publish');
const saveDraft = () => runSave('draft');

async function watchDeploy() {
  const started = Date.now();
  let head = '';
  try { head = (await gh(`/repos/${REPO}/git/ref/heads/${BRANCH}`)).object.sha; } catch { /* status only */ }
  while (Date.now() - started < 4 * 60 * 1000) {
    await new Promise((r) => setTimeout(r, 6000));
    if (isDirty()) return; // a new edit takes over the status line
    try {
      const { workflow_runs: runs = [] } = await gh(`/repos/${REPO}/actions/runs?branch=${BRANCH}&per_page=5`);
      const run = runs.find((r) => r.head_sha === head);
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

/**
 * Fields the two-screen design needs that src/content.json does not have yet.
 *
 * They live here, not in content.json, so this branch never conflicts with
 * edits made from the control panel on main. Phase 05 moves them into the
 * content file and the panel. A value already present in content.json always wins.
 *
 * Nothing here is invented company data:
 *  - fields of activity: the four the company listed in the brief (confirmed)
 *  - bio: empty example, unconfirmed → never shown on the public page
 *  - brands: empty until the confirmed list and logos arrive
 */
const DEFAULTS = {
  company: {
    // optional replacements, uploaded from the panel; empty = the files that ship with the site
    logo: { value: '', confirmed: false },
  },
  about: {
    mark: { value: '', confirmed: false }, // kept for old content; the year block is no longer shown
    heading: { ar: 'في خدمة الصناعة', en: 'Serving industry' },
    headingMuted: { ar: 'منذ {year}', en: 'since {year}' }, // the grey second line
    bio: {
      value: {
        ar: '[مثال] نبذة قصيرة عن الشركة في سطرين أو ثلاثة. تُكتب وتؤكَّد من لوحة التحكم.',
        en: '[Example] A short company profile in two or three lines, written and confirmed in the control panel.',
      },
      confirmed: false,
    },
    fieldsHeading: { ar: 'مجالات عملنا', en: 'What we supply' },
    fields: [
      { key: 'bearings', text: { ar: 'المدحرجات', en: 'Bearings' }, confirmed: true },
      { key: 'belts', text: { ar: 'السيور ونقل الحركة', en: 'Belts and power transmission' }, confirmed: true },
      { key: 'crusher', text: { ar: 'قطع غيار الكسارات', en: 'Crusher spare parts' }, confirmed: true },
      { key: 'equipment', text: { ar: 'المعدات الصناعية', en: 'Industrial equipment' }, confirmed: true },
    ],
    brandsHeading: { ar: 'العلامات التجارية', en: 'Brands' },
    brandsEmpty: { ar: '[مكان شعارات العلامات المؤكدة]', en: '[Confirmed brand logos go here]' },
    brands: [], // { name, logo: 'assets/brands/x.webp', confirmed }
  },
  screens: {
    tabs: [
      { ar: 'الدعوة', en: 'Invitation' },
      { ar: 'منذ {year}', en: 'Since {year}' },
    ],
    label: { ar: 'أقسام الدعوة', en: 'Invitation sections' },
    prev: { ar: 'القسم السابق', en: 'Previous section' },
    next: { ar: 'القسم التالي', en: 'Next section' },
    position: { ar: 'القسم {n} من {total}', en: 'Section {n} of {total}' },
    cue: { ar: 'اسحب السير', en: 'Drag the belt' }, // stacked words beside the drive (desktop)
    calendarShort: { ar: 'التقويم', en: 'Calendar' }, // the calendar button on narrow phones
    driveHint: { ar: 'اسحب السير أو أدر البكرة للتنقل', en: 'Drag the belt or turn the pulley to move between sections' },
  },
};

const isPlain = (v) => v && typeof v === 'object' && !Array.isArray(v);
function merge(base, over) {
  if (!isPlain(base) || !isPlain(over)) return over === undefined ? base : over;
  const out = { ...base };
  for (const k of Object.keys(over)) out[k] = merge(base[k], over[k]);
  return out;
}

/** content.json + the defaults above (content.json wins). */
export function withDefaults(content) {
  return merge(DEFAULTS, content);
}

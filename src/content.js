/**
 * Al-Qafila exhibition invitation: the ONE file to edit.
 *
 * Each field stores its value once, with Arabic and English labels.
 *   value: 'B-12'                 → a shared value, shown once
 *   value: { ar: '…', en: '…' }   → a value that differs by language
 *   confirmed: true               → shown on the public page
 *   confirmed: false              → shown only in development preview (npm run dev),
 *                                   left out of the public build (npm run build)
 *
 * Replace the bracketed placeholders with official details, then set confirmed: true.
 */

export default {
  company: {
    name: { ar: 'شركة القافلة', en: 'Al-Qafila Company' },
    // Engraved on the bearing (official names, as in the logo).
    engraving: {
      names: { ar: 'شركة القافلة', en: 'AL-QAFILA CO. (J.S.C)' },
      founded: { ar: 'تأسست عام 1994م', en: 'EST. 1994' },
    },
    founded: 1994,
  },

  invitation: {
    // Shown when the exhibition name is confirmed (the name follows the lead).
    lead: {
      ar: 'تدعوكم شركة القافلة لزيارة جناحها في',
      en: 'Al-Qafila Company invites you to visit its booth at',
    },
    // Shown when the exhibition name is not confirmed yet.
    leadWithoutName: {
      ar: 'تدعوكم شركة القافلة لزيارة جناحها',
      en: 'Al-Qafila Company invites you to visit its booth.',
    },
  },

  event: {
    name: {
      value: { ar: '[اسم المعرض]', en: '[Exhibition Name]' },
      confirmed: false,
    },
    // ISO dates (YYYY-MM-DD). Formatted for each language at build time.
    dates: {
      label: { ar: 'التاريخ', en: 'Date' },
      value: { start: '2027-03-15', end: '2027-03-18' },
      confirmed: false,
    },
    hours: {
      label: { ar: 'الوقت', en: 'Hours' },
      value: '10:00 – 18:00',
      confirmed: false,
    },
    venue: {
      label: { ar: 'المكان', en: 'Venue' },
      value: { ar: '[اسم المكان]', en: '[Venue name]' },
      confirmed: false,
    },
    hall: {
      label: { ar: 'القاعة', en: 'Hall' },
      value: '[3]',
      confirmed: false,
    },
    booth: {
      label: { ar: 'رقم الجناح', en: 'Booth' },
      value: 'B-12',
      confirmed: false,
    },
    // Official map link only (for example the organiser's venue map).
    // The «عرض الموقع | View map» button appears only when this is confirmed.
    mapUrl: {
      value: '',
      confirmed: false,
    },
  },

  history: {
    heading: { ar: 'تاريخ الشركة', en: 'Company History' },
    // Add later milestones only from company records. Keep each text short.
    // One milestone → editorial layout. Two or more → timeline.
    milestones: [
      {
        year: 1994,
        text: { ar: 'تأسيس شركة القافلة', en: 'Al-Qafila Company was founded.' },
        confirmed: true,
      },
    ],
  },

  ui: {
    toHistory: { ar: 'تاريخ الشركة', en: 'Company history' },
    toInvitation: { ar: 'تفاصيل الدعوة', en: 'Invitation details' },
    viewMap: { ar: 'عرض الموقع', en: 'View map' },
    preview: { ar: 'معاينة', en: 'Preview' },
    bearingLabel: {
      ar: 'محمل معدني محفور عليه اسم شركة القافلة وسنة التأسيس 1994',
      en: 'Metal bearing engraved with the Al-Qafila Company name and its founding year, 1994',
    },
    pageTitle: { ar: 'دعوة شركة القافلة', en: 'Al-Qafila Company invitation' },
  },
};

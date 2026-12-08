/**
 * TEST FIXTURE ONLY — never deployed.
 * Longest realistic exhibition name and every event field confirmed,
 * used by the screen-fit acceptance test. Names here are invented.
 */
import base from '../../src/content.js';

const c = structuredClone(base);
c.event.name = {
  value: {
    ar: 'المعرض الليبي الدولي للصناعة والطاقة والبنية التحتية والمعدات الثقيلة',
    en: 'Libya International Exhibition for Industry, Energy, Infrastructure and Heavy Equipment',
  },
  confirmed: true,
};
c.event.dates = { ...c.event.dates, value: { start: '2027-09-27', end: '2027-10-01' }, confirmed: true };
c.event.hours = { ...c.event.hours, value: '10:00 – 18:00', confirmed: true };
c.event.venue = {
  ...c.event.venue,
  value: { ar: 'أرض معرض طرابلس الدولي، طريق الشط', en: 'Tripoli International Fairground, Al-Shatt Road' },
  confirmed: true,
};
c.event.hall = { ...c.event.hall, value: '12', confirmed: true };
c.event.booth = { ...c.event.booth, value: 'B-12', confirmed: true };
c.event.mapUrl = { value: 'https://www.openstreetmap.org/', confirmed: true };
export default c;

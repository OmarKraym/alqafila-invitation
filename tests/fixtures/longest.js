/**
 * TEST FIXTURE ONLY — never deployed.
 * Longest realistic texts with every field confirmed, for the layout test.
 * Names, numbers and texts here are invented test data.
 */
import base from '../../src/content.js';

const c = structuredClone(base);
const ok = (value) => ({ value, confirmed: true });
c.event.name = ok({
  ar: 'المعرض الليبي الدولي للصناعة والطاقة والبنية التحتية والمعدات الثقيلة',
  en: 'Libya International Exhibition for Industry, Energy, Infrastructure and Heavy Equipment',
});
c.event.dates = { ...c.event.dates, value: { start: '2027-09-27', end: '2027-10-01' }, confirmed: true };
c.event.hours = { ...c.event.hours, value: '10:00 – 18:00', confirmed: true };
c.event.venue = { ...c.event.venue, value: { ar: 'أرض معرض طرابلس الدولي، طريق الشط، طرابلس', en: 'Tripoli International Fairground, Al-Shatt Road, Tripoli' }, confirmed: true };
c.event.hall = { ...c.event.hall, value: '12', confirmed: true };
c.event.booth = { ...c.event.booth, value: 'B-12', confirmed: true };
c.event.mapUrl = ok('https://www.openstreetmap.org/');
c.hero.valueProp = ok({
  ar: 'نص اختبار طويل: مدحرجات صناعية أصلية ودعم فني متخصص يقلل توقف خطوط الإنتاج ويطيل عمر المعدات.',
  en: 'Long test text: genuine industrial bearings and specialist technical support that cut production downtime and extend equipment life.',
});
c.solutions.items = c.solutions.items.map((i, n) => ({
  ...i,
  text: { ar: `نص اختبار ${n + 1} بطول سطرين تقريباً لوصف هذا الحل الفني للزائر بشكل واضح ومختصر.`, en: `Test text ${n + 1}, about two lines long, describing this technical solution clearly and briefly.` },
  confirmed: true,
}));
c.contact.whatsapp = ok('218 91 000 0000');
c.contact.website = ok('https://example.com/');
c.contact.email = ok('info@example.com');
export default c;

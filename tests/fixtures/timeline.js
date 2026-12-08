/**
 * TEST FIXTURE ONLY — never deployed. Invented later milestones to test the
 * multi-milestone timeline layout. Not company history.
 */
import longest from './longest.js';

const c = structuredClone(longest);
c.history.milestones = [
  c.history.milestones[0],
  { year: 2003, text: { ar: 'نص تجريبي لمحطة ثانية', en: 'Test text for a second milestone' }, confirmed: true },
  { year: 2012, text: { ar: 'نص تجريبي لمحطة ثالثة أطول قليلاً', en: 'Slightly longer test text for a third milestone' }, confirmed: true },
  { year: 2024, text: { ar: 'نص تجريبي لمحطة رابعة', en: 'Test text for a fourth milestone' }, confirmed: true },
];
export default c;

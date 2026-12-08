/**
 * Al-Qafila invitation content.
 *
 * The data lives in src/content.json. Edit it from the control panel
 * (/admin/ on the live site) or by hand.
 *
 * Field shape:
 *   value: 'B-12'                 → a shared value, shown once
 *   value: { ar: '…', en: '…' }   → a value that differs by language
 *   confirmed: true               → shown on the public page
 *   confirmed: false              → shown only in development preview (npm run dev)
 */
import data from './content.json' with { type: 'json' };

export default data;

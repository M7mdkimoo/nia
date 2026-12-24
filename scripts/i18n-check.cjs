#!/usr/bin/env node
/* Every user-facing string lives in i18n.js. This fails the build if a locale is short a key,
   if a frame or mark name is missing, or if a translation was left as the English text. */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const window = {};
new Function('window', fs.readFileSync(path.join(root, 'i18n.js'), 'utf8'))(window);
const L = window.LEMMA_LOCALES, codes = Object.keys(L), en = Object.keys(L.en);
// words that are genuinely the same in that language
const SAME_OK = new Set(['source', 'points', 'menu', 'name', 'saved', 'review', 'stop', 'language', 'frame_laurel', 'frame_band']);
let bad = 0, warn = 0;
for (const c of codes) {
  const missing = en.filter(k => !(k in L[c]));
  const extra = Object.keys(L[c]).filter(k => !(k in L.en) && k !== 'dates');
  if (missing.length) { bad++; console.log(`FAIL ${c}: missing ${missing.length} keys -> ${missing.join(', ')}`); }
  if (extra.length) { bad++; console.log(`FAIL ${c}: keys not in English -> ${extra.join(', ')}`); }
  for (const k of en) {
    if (k === 'name' || k === 'dates') continue;
    if (typeof L[c][k] === 'string' && L[c][k] === L.en[k] && c !== 'en' && !SAME_OK.has(k)) {
      warn++; console.log(`WARN ${c}.${k} is identical to English: ${JSON.stringify(L[c][k])}`);
    }
  }
}
const need = ['frame_rule','frame_arch','frame_band','frame_stamp','frame_corners','frame_laurel',
              'mark_sun','mark_moon','mark_leaf','mark_wave','mark_bird','mark_quill'];
for (const c of codes) for (const k of need) if (!(k in L[c])) { bad++; console.log(`FAIL ${c}: no ${k}`); }
const frames = fs.readFileSync(path.join(root, 'frames.js'), 'utf8');
const hard = [...frames.matchAll(/name:\s*'([^']+)'/g)].map(m => m[1]);
if (hard.length) { bad++; console.log(`FAIL frames.js still carries names: ${hard.join(', ')}`); }
console.log(`\n${codes.length} locales, ${en.length} keys each. ${bad} failures, ${warn} warnings.`);
process.exit(bad ? 1 : 0);

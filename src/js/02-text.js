/* ------------------------------------------------------------------ */
/* 2. Text normalization, tokenization, language detection             */
/* ------------------------------------------------------------------ */
const AR_DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
/* ZWSP and bidi controls separate words. ZWNJ/ZWJ are excluded: they sit inside words. */
const BIDI_MARKS = /[\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const JOINERS = /[\u200C\u200D]/g;
const NORM_VERSION = 'norm-2';

/** Persian (U+06F0…) and Arabic-Indic (U+0660…) digits -> ASCII digits. */
const foldDigits = s => s.replace(/[\u06F0-\u06F9\u0660-\u0669]/g, c => String(c.charCodeAt(0) & 0xf));

/**
 * Produce a *searchable* normalized representation.
 * Originals are never mutated — this output is stored alongside them.
 */
function normalizeText(s) {
  if (!s) return '';
  let x = String(s).normalize('NFC');
  x = x.replace(AR_DIACRITICS, ''); // Arabic/Persian harakat
  x = x.replace(/\u0640/g, ''); // tatweel
  x = x.replace(BIDI_MARKS, ' '); // zero-width + bidi controls
  x = x.replace(JOINERS, ''); // ZWNJ  (می\u200Cرود -> میرود)
  x = foldDigits(x);
  x = x.replace(/[ىي]/g, 'ی'); // Arabic yeh -> Persian yeh
  x = x.replace(/ك/g, 'ک'); // Arabic kaf -> Persian kaf
  x = x.replace(/[أإآٱ]/g, 'ا');
  x = x.replace(/ة/g, 'ه');
  x = x.replace(/ؤ/g, 'و');
  x = x.replace(/ئ/g, 'ی');
  x = x.replace(/[«»“”„]/g, '"');
  x = x.toLowerCase();
  x = x.replace(/\s+/g, ' ').trim();
  return x;
}

const STOPWORD_LIST = [
  'a',
  'an',
  'the',
  'and',
  'or',
  'but',
  'if',
  'then',
  'than',
  'of',
  'in',
  'on',
  'at',
  'to',
  'for',
  'from',
  'with',
  'by',
  'as',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'it',
  'its',
  'this',
  'that',
  'these',
  'those',
  'i',
  'you',
  'he',
  'she',
  'we',
  'they',
  'them',
  'his',
  'her',
  'their',
  'our',
  'your',
  'my',
  'me',
  'us',
  'do',
  'does',
  'did',
  'not',
  'no',
  'so',
  'such',
  'can',
  'could',
  'will',
  'would',
  'shall',
  'should',
  'may',
  'might',
  'have',
  'has',
  'had',
  'there',
  'here',
  'what',
  'which',
  'who',
  'whom',
  'when',
  'where',
  'why',
  'how',
  'all',
  'any',
  'some',
  'more',
  'most',
  'other',
  'into',
  'about',
  'also',
  'just',
  'very',
  'too',
  'only',
  'own',
  'same',
  'و',
  'در',
  'به',
  'از',
  'که',
  'این',
  'آن',
  'را',
  'با',
  'برای',
  'است',
  'هست',
  'بود',
  'شد',
  'شده',
  'می',
  'نمی',
  'تا',
  'بر',
  'یا',
  'اما',
  'اگر',
  'هم',
  'نیز',
  'چه',
  'چی',
  'که',
  'کە',
  'یکی',
  'دیگر',
  'همه',
  'هیچ',
  'بین',
  'روی',
  'کرد',
  'کند',
  'کنند',
  'دارد',
  'دارند',
  'داشت',
  'باشد',
  'باشند',
  'خود',
  'ما',
  'شما',
  'او',
  'آنها',
  'ایشان'
];
/* Normalized like the text they are compared with (e.g. آن -> ان). */
const STOPWORDS = new Set(STOPWORD_LIST.map(normalizeText));
const TOKEN_RE = /[\p{L}\p{N}]+/gu;

function tokenize(normalized) {
  const m = normalized.match(TOKEN_RE);
  if (!m) return [];
  const out = [];
  for (const w of m) if (!STOPWORDS.has(w)) out.push(w);
  return out;
}
function rawTokens(normalized) {
  const m = normalized.match(TOKEN_RE);
  return m ? m.slice() : [];
}

function detectLang(text) {
  const fa = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const en = (text.match(/[A-Za-z]/g) || []).length;
  if (!fa && !en) return 'und';
  if (!en) return 'fa';
  if (!fa) return 'en';
  const r = fa / en;
  if (r > 3) return 'fa';
  if (r < 0.33) return 'en';
  return 'mixed';
}

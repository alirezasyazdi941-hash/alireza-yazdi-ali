/* ------------------------------------------------------------------ */
/* 9. Snippet building                                                 */
/* ------------------------------------------------------------------ */
function splitSentences(text) {
  if (!text) return [];
  const parts = text.split(/(?<=[.!?؟۔])\s+|\n+/u);
  return parts.map(s => s.trim()).filter(s => s.length > 1);
}

function buildSnippet(raw, qTokens, maxLen = 260) {
  const sents = splitSentences(raw);
  let best = null,
    bestScore = -1;
  for (const s of sents) {
    const toks = new Set(tokenize(normalizeText(s)));
    let sc = 0;
    for (const q of qTokens) if (toks.has(q)) sc++;
    if (sc > bestScore) {
      bestScore = sc;
      best = s;
    }
  }
  let out = best || raw.slice(0, maxLen);
  if (out.length > maxLen) out = out.slice(0, maxLen).trim() + '…';
  return out;
}

const WORD_SPLIT = /([\p{L}\p{N}\p{M}\u200C\u200D\u0640]+)/u;

/** Mark matching words. Splits the raw text first, then escapes each piece, so a
    query such as "amp" or "mark" can never corrupt HTML entities or tags. */
function highlight(text, qTokens) {
  const wanted = new Set(qTokens);
  return String(text ?? '')
    .split(WORD_SPLIT)
    .map((part, i) => {
      const isMatch = i % 2 === 1 && wanted.has(normalizeText(part));
      return isMatch ? '<mark>' + esc(part) + '</mark>' : esc(part);
    })
    .join('');
}

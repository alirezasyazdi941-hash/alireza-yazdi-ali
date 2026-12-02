/* ------------------------------------------------------------------ */
/* 14. Contradiction + relationship analysis (standalone)              */
/* ------------------------------------------------------------------ */
/* \b only understands Latin letters, so Persian terms use explicit Unicode boundaries. */
const NEG_RE =
  /\b(?:not|no|never|none|cannot|can't|isn't|doesn't|didn't|false|incorrect|without|refute|dispute)\b|(?<!\p{L})(?:نیست|نبود|نمی|بدون|هرگز|غلط|نادرست|رد می|خیر(?!\p{L}))/iu;

const hasNegation = sentence => NEG_RE.test(sentence);
const numbersIn = sentence => new Set(foldDigits(sentence).match(/\d+(?:[.,]\d+)?/g) || []);

/** True when each sentence has its own numbers and they differ by more than 20%. */
function numbersConflict(a, b) {
  const na = numbersIn(a),
    nb = numbersIn(b);
  const onlyA = [...na].filter(x => !nb.has(x));
  const onlyB = [...nb].filter(y => !na.has(y));
  return onlyA.some(x =>
    onlyB.some(y => {
      const px = parseFloat(x),
        py = parseFloat(y);
      return Math.abs(px - py) / Math.max(1, Math.abs(px)) > 0.2;
    })
  );
}

function findContradictions(sentencesA, sentencesB, minJaccard = 0.45) {
  const out = [];
  const tokenSet = s => new Set(tokenize(normalizeText(s)));
  const b2 = sentencesB.map(text => ({ text, tokens: tokenSet(text) })).filter(s => s.tokens.size >= 4);
  for (const a of sentencesA) {
    const aT = tokenSet(a);
    if (aT.size < 4) continue;
    for (const { text: b, tokens: bT } of b2) {
      const j = jaccard(aT, bT);
      if (j < minJaccard) continue;
      const negMismatch = hasNegation(a) !== hasNegation(b);
      const numMismatch = j > 0.55 && numbersConflict(a, b);
      if (negMismatch || numMismatch) {
        out.push({
          a,
          b,
          similarity: +j.toFixed(3),
          negMismatch,
          numMismatch,
          reason: negMismatch ? 'negation mismatch' : 'numeric mismatch'
        });
      }
    }
  }
  return out;
}

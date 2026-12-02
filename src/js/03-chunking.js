/* ------------------------------------------------------------------ */
/* 3. Chunking                                                         */
/* ------------------------------------------------------------------ */
const BREAK_RE = /[.!?؟\n۔]/g;

function chunkText(text, target = 900, overlap = 150) {
  const out = [];
  if (!text) return out;
  // An overlap close to the chunk size would advance a few characters at a time.
  const safeOverlap = Math.max(0, Math.min(overlap, Math.floor(target / 2)));
  let i = 0,
    guard = 0;
  while (i < text.length && guard++ < 100000) {
    let end = Math.min(text.length, i + target);
    if (end < text.length) {
      const from = i + Math.floor(target * 0.6);
      const win = text.slice(from, end);
      BREAK_RE.lastIndex = 0;
      let best = -1,
        m;
      while ((m = BREAK_RE.exec(win))) best = m.index;
      if (best >= 0) end = from + best + 1;
    }
    const raw = text.slice(i, end);
    if (raw.trim()) out.push({ raw, start: i, end });
    if (end >= text.length) break;
    i = Math.max(end - safeOverlap, i + 1);
  }
  return out;
}

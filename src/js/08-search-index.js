/* ------------------------------------------------------------------ */
/* 8. In-memory inverted index + BM25                                  */
/* ------------------------------------------------------------------ */
/**
 * buildIndexData(chunkList) -> {postings, cmap, N, avgLen}
 * Pure function; used both by the live index and by the self-tests.
 */
function buildIndexData(chunkList) {
  const postings = new Map();
  const cmap = new Map();
  let totalLen = 0;
  for (const c of chunkList) {
    const toks = tokenize(c.norm || '');
    const len = toks.length || 1;
    cmap.set(c.id, { docId: c.docId, len, norm: c.norm || '', raw: c.raw || '', idx: c.idx });
    totalLen += len;
    const tf = new Map();
    for (const tk of toks) tf.set(tk, (tf.get(tk) || 0) + 1);
    for (const [tk, n] of tf) {
      let m = postings.get(tk);
      if (!m) {
        m = new Map();
        postings.set(tk, m);
      }
      m.set(c.id, n);
    }
  }
  const N = cmap.size;
  return { postings, cmap, N, avgLen: N ? totalLen / N : 0 };
}

const K1 = 1.2,
  B = 0.75;

/** Document-level filters. Superseded versions are never returned as results. */
function passesFilters(doc, opts) {
  if (!isLiveDoc(doc)) return false;
  if (opts.docIds && !opts.docIds.has(doc.id)) return false;
  if (opts.lang && opts.lang !== 'any' && doc.lang !== opts.lang) return false;
  if (opts.sourceType && opts.sourceType !== 'any' && doc.sourceType !== opts.sourceType) return false;
  // Date inputs mean the user's local day (a bare YYYY-MM-DD would be read as UTC).
  const created = new Date(doc.createdAt);
  if (opts.dateFrom && created < new Date(opts.dateFrom + 'T00:00:00')) return false;
  if (opts.dateTo && created > new Date(opts.dateTo + 'T23:59:59.999')) return false;
  return true;
}

/**
 * bm25Rank(idxData, query, docMap, opts) -> {results, qTokens, phrases, note}
 * opts: {docIds:Set, lang, sourceType, dateFrom, dateTo, limit, phraseOnly}
 */
function bm25Rank(idxData, query, docMap, opts = {}) {
  const qnorm = normalizeText(query);
  const phrases = [...qnorm.matchAll(/"([^"]+)"/g)].map(m => m[1].trim()).filter(Boolean);
  const cleanQ = qnorm.replace(/"/g, ' ');
  let qTokens = [...new Set(tokenize(cleanQ))];
  if (!qTokens.length && phrases.length) {
    qTokens = [...new Set(phrases.flatMap(p => tokenize(p)))];
  }
  const note =
    qTokens.length || phrases.length ? '' : 'Query contains no searchable terms (all stopwords or empty).';

  const scores = new Map();
  const matched = new Map();
  const N = idxData.N || 1;
  const avg = idxData.avgLen || 1;

  for (const tk of qTokens) {
    const plist = idxData.postings.get(tk);
    if (!plist) continue;
    const df = plist.size;
    const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
    for (const [cid, tf] of plist) {
      const cm = idxData.cmap.get(cid);
      if (!cm) continue;
      const denom = tf + K1 * (1 - B + B * (cm.len / avg));
      const s = (idf * (tf * (K1 + 1))) / denom;
      scores.set(cid, (scores.get(cid) || 0) + s);
      matched.set(cid, (matched.get(cid) || 0) + 1);
    }
  }
  // A phrase made only of stopwords has no postings: check every chunk instead.
  if (!qTokens.length && phrases.length) {
    for (const cid of idxData.cmap.keys()) scores.set(cid, 1);
  }

  const results = [];
  for (const [cid, score] of scores) {
    const cm = idxData.cmap.get(cid);
    const doc = docMap.get(cm.docId);
    if (!doc || !passesFilters(doc, opts)) continue;
    if (!phrases.every(p => cm.norm.includes(p))) continue;
    // Small coverage bonus: chunks matching more distinct query terms rank higher.
    const coverage = qTokens.length ? (matched.get(cid) || 0) / qTokens.length : 0;
    results.push({
      chunkId: cid,
      docId: cm.docId,
      score: score * (0.6 + 0.4 * coverage),
      matched: matched.get(cid) || 0,
      coverage
    });
  }
  results.sort((a, b) => b.score - a.score);
  const limit = opts.limit || 40;
  return { results: results.slice(0, limit), total: results.length, qTokens, phrases, note };
}

/* Live index (current document versions only) */
const IDX = {
  data: { postings: new Map(), cmap: new Map(), N: 0, avgLen: 0 },
  built: false,
  builtAt: null,
  generation: 0
};

function invalidateIndex() {
  IDX.built = false;
  IDX.generation++;
}

async function rebuildIndex(force = false) {
  if (IDX.built && !force) return IDX;
  const generation = IDX.generation;
  const [chunks, docs] = await Promise.all([idbAll('chunks'), idbAll('documents')]);
  const liveIds = new Set(docs.filter(isLiveDoc).map(d => d.id));
  IDX.data = buildIndexData(chunks.filter(c => liveIds.has(c.docId)));
  IDX.built = generation === IDX.generation; // stay stale if data changed meanwhile
  IDX.builtAt = nowISO();
  return IDX;
}

/* Document metadata cache (documents store is lightweight by design) */
let DOCS = new Map();
async function reloadDocs() {
  const list = await idbAll('documents');
  DOCS = new Map(list.map(d => [d.id, d]));
  return DOCS;
}

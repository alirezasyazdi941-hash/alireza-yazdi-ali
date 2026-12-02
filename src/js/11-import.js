/* ------------------------------------------------------------------ */
/* 11. Import pipeline                                                 */
/* ------------------------------------------------------------------ */
function nearDupShingles(text, k = 5, cap = 400) {
  const toks = rawTokens(normalizeText(text));
  const set = new Set();
  for (let i = 0; i + k <= toks.length && set.size < cap; i++) set.add(toks.slice(i, i + k).join(' '));
  return set;
}
function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/* Imports run one at a time, so a double click cannot slip past duplicate detection. */
let ingestQueue = Promise.resolve();

/**
 * Ingest one extracted record.
 * opts: {title, author, pubDate, tags, force, originalBlob}
 */
function ingestRecord(rec, opts = {}) {
  const run = ingestQueue.then(() => ingestNow(rec, opts));
  ingestQueue = run.catch(() => {}); // one failure must not block the next import
  return run;
}

async function ingestNow(rec, opts) {
  const rawText = rec.text || '';
  if (!rawText.trim()) throw new Error('No extractable text.');
  const normFull = normalizeText(rawText);
  const { hex: hash, algo } = await sha256Hex(normFull);

  const sourceKey = rec.meta?.url
    ? 'url:' + rec.meta.url
    : 'file:' + (rec.meta?.filename || opts.title || 'untitled');

  // Duplicate detection by content hash.
  const existing = await reqP(tx('documents').index('contentHash').getAll(hash));
  const live = existing.filter(d => d.status !== 'superseded');
  if (live.length && !opts.force) {
    return {
      status: 'duplicate',
      docId: live[0].id,
      title: live[0].title,
      message: 'Identical normalized content already present (' + algo + ').'
    };
  }

  // Version detection by source key.
  let version = 1,
    prevId = null,
    prevDoc = null;
  const sameSource = await reqP(tx('documents').index('sourceKey').getAll(sourceKey));
  const prev = sameSource.filter(d => d.status !== 'superseded').sort((a, b) => b.version - a.version)[0];
  if (prev && prev.contentHash !== hash) {
    version = prev.version + 1;
    prevId = prev.id;
    prevDoc = prev;
  }

  // Chunking
  const allChunks = chunkText(rawText, S.chunkSize, S.chunkOverlap);
  const rawChunks = allChunks.slice(0, S.maxChunksPerDoc || 4000);
  const truncated =
    allChunks.length > rawChunks.length
      ? 'Only ' + rawChunks.length + ' of ' + allChunks.length + ' chunks were indexed (per-document limit).'
      : '';
  const warning = [rec.warning, truncated].filter(Boolean).join(' ');
  if (!rawChunks.length) throw new Error('Chunking produced no content.');

  const docId = uid();
  const lang = detectLang(rawText);
  const alnum = (rawText.match(/[\p{L}\p{N}]/gu) || []).length;
  const printable = (rawText.match(/[^\u0000-\u0008\u000B\u000C\u000E-\u001F]/g) || []).length;
  const extractionQuality = rawText.length ? clamp01(printable / rawText.length) : 0;
  const alnumRatio = rawText.length ? clamp01(alnum / rawText.length) : 0;

  const doc = {
    id: docId,
    title: (opts.title || rec.meta?.title || rec.meta?.filename || rec.meta?.url || 'Untitled').slice(0, 300),
    sourceType: rec.sourceType || 'text',
    sourceKey,
    sourceUrl: rec.meta?.url || '',
    filename: rec.meta?.filename || '',
    mime: rec.meta?.contentType || '',
    sizeBytes: rec.meta?.sizeBytes ?? rawText.length,
    contentHash: hash,
    hashAlgo: algo,
    version,
    prevId,
    lang,
    createdAt: nowISO(),
    updatedAt: nowISO(),
    status: 'indexed',
    supersededBy: null,
    chunkCount: rawChunks.length,
    charCount: rawText.length,
    wordCount: (rawText.match(TOKEN_RE) || []).length,
    meta: {
      ...rec.meta,
      author: opts.author || rec.meta?.author || '',
      pubDate: opts.pubDate || rec.meta?.pubDate || '',
      tags: opts.tags || rec.meta?.tags || '',
      extraction: {
        quality: extractionQuality,
        alnumRatio,
        warning,
        extractedAt: nowISO()
      }
    }
  };

  const contentRec = {
    id: docId,
    raw: rawText,
    norm: normFull,
    blob: opts.originalBlob || null
  };

  const chunkRecs = rawChunks.map((c, i) => ({
    id: docId + ':' + i,
    docId,
    idx: i,
    raw: c.raw,
    norm: normalizeText(c.raw),
    start: c.start,
    end: c.end
  }));

  const ops = [
    { store: 'documents', type: 'put', value: doc },
    { store: 'content', type: 'put', value: contentRec },
    ...chunkRecs.map(c => ({ store: 'chunks', type: 'put', value: c }))
  ];
  if (prevDoc) {
    ops.push({
      store: 'documents',
      type: 'put',
      value: { ...prevDoc, status: 'superseded', supersededBy: docId }
    });
  }
  await atomic(ops);
  await reloadDocs();
  invalidateIndex();
  await audit('doc.ingest', docId + ' · ' + doc.title + ' · ' + rawChunks.length + ' chunks');

  return {
    status: prevDoc ? 'versioned' : 'imported',
    docId,
    title: doc.title,
    chunks: rawChunks.length,
    lang,
    version,
    warning
  };
}

/** Re-derive normalized text and hashes after the normalization rules change.
    Originals are never modified. */
async function migrateNormalization() {
  if ((await idbGet('meta', 'normVersion'))?.v === NORM_VERSION) return;
  for (const doc of await idbAll('documents')) {
    const content = await idbGet('content', doc.id);
    if (!content) continue;
    const norm = normalizeText(content.raw);
    const { hex, algo } = await sha256Hex(norm);
    const chunks = await reqP(tx('chunks').index('docId').getAll(doc.id));
    await atomic([
      { store: 'documents', type: 'put', value: { ...doc, contentHash: hex, hashAlgo: algo } },
      { store: 'content', type: 'put', value: { ...content, norm } },
      ...chunks.map(c => ({ store: 'chunks', type: 'put', value: { ...c, norm: normalizeText(c.raw) } }))
    ]);
  }
  await idbPut('meta', { k: 'normVersion', v: NORM_VERSION });
}

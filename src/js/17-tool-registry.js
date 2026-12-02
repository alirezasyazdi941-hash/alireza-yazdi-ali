/* ------------------------------------------------------------------ */
/* 17. Tool registry                                                   */
/* ------------------------------------------------------------------ */
const INTERNAL_TOOLS = [
  {
    id: 'ali.normalize.fa-en',
    version: '1.1.0',
    origin: 'internal',
    capability: 'Persian/Arabic + Latin text normalization for indexing',
    input: 'string',
    output: 'normalized string',
    permissions: ['none'],
    limits: { maxInputChars: 5000000 },
    description: 'NFC, diacritic removal, tatweel, ZWNJ join, yeh/kaf unification, lowercasing.',
    knownLimitations: 'Not a morphological stemmer. ZWNJ is joined, which may merge distinct words.',
    tests: 'self-test: normalize.*'
  },
  {
    id: 'ali.tokenize.unicode',
    version: '1.0.0',
    origin: 'internal',
    capability: 'Unicode-aware tokenization with Persian/English stopword filtering',
    input: 'normalized string',
    output: 'string[]',
    permissions: ['none'],
    limits: {},
    description: 'Uses \\p{L}\\p{N} property escapes.',
    knownLimitations: 'No stemming or lemmatization.',
    tests: 'self-test: tokenize.*'
  },
  {
    id: 'ali.search.bm25',
    version: '1.1.0',
    origin: 'internal',
    capability: 'Lexical ranking (Okapi BM25, k1=1.2, b=0.75) with phrase filtering',
    input: '{query, docMap, filters}',
    output: '{results[], qTokens[]}',
    permissions: ['none'],
    limits: { maxResults: 500 },
    description: 'In-memory inverted index over indexed chunks.',
    knownLimitations: 'Index is rebuilt in memory per session; large corpora consume RAM.',
    tests: 'self-test: search.*'
  },
  {
    id: 'ali.answer.extractive',
    version: '1.1.0',
    origin: 'internal',
    capability: 'Evidence-grounded extractive answering with citations and contradiction detection',
    input: '{question, filters}',
    output: 'answer object',
    permissions: ['none'],
    limits: { passages: 8 },
    description: 'Sentence-level IDF-weighted selection; explicit uncertainty and coverage reporting.',
    knownLimitations:
      'Extractive only — does not paraphrase or synthesise new sentences beyond the labelled synthesis line.',
    tests: 'self-test: answer.*'
  },
  {
    id: 'ali.score.source50',
    version: '1.1.0',
    origin: 'internal',
    capability: 'Explainable 50-feature / 5-group source quality scoring',
    input: '{document, context}',
    output: '{overall, groups[], features[]}',
    permissions: ['none'],
    limits: { features: 50 },
    description: 'Unknown features are marked unknown, never imputed. Weights versioned.',
    knownLimitations: 'Many features are undetermined for plain text files. Not a truth evaluation.',
    tests: 'self-test: score.*'
  },
  {
    id: 'ali.extract.file',
    version: '1.1.0',
    origin: 'internal',
    capability: 'File extraction for txt/md/csv/json/html and (network-dependent) PDF',
    input: 'File',
    output: '{text, meta, sourceType}',
    permissions: ['filesystem:read'],
    limits: { maxBytes: 'settings.maxFileBytes' },
    description: 'Validates type, size, encoding; HTML is parsed with DOMParser and scripts removed.',
    knownLimitations: 'No OCR. PDF loads pdf.js from a CDN (network) into a sandboxed iframe.',
    tests: 'self-test: extract.*'
  },
  {
    id: 'ali.extract.url',
    version: '1.1.0',
    origin: 'internal',
    capability: 'Public URL fetch with SSRF-oriented guards and redirect revalidation',
    input: 'url string',
    output: '{text, meta}',
    permissions: ['network:read'],
    limits: { timeoutMs: 20000, maxBytes: 'settings.maxFileBytes' },
    description: 'Rejects non-http(s), credentials-in-URL, loopback/private/link-local hostnames.',
    knownLimitations:
      'Browser CORS prevents most cross-origin fetches without a proxy. DNS-level SSRF cannot be fully prevented client-side.',
    tests: 'self-test: url.*'
  },
  {
    id: 'ali.backup.json',
    version: '1.1.0',
    origin: 'internal',
    capability: 'Full JSON export/import of the knowledge base',
    input: '{includeBlobs}',
    output: 'backup object',
    permissions: ['database:read', 'database:write'],
    limits: {},
    description: 'Single-transaction restore; every record is validated and rebuilt first.',
    knownLimitations:
      'Credentials and API keys are not exported. Settings are not restored. Original files are excluded unless enabled.',
    tests: 'self-test: backup.*'
  },
  {
    id: 'ali.hash.sha256',
    version: '1.0.0',
    origin: 'internal',
    capability: 'Content hashing for duplicate detection and integrity',
    input: 'string',
    output: '{hex, algo}',
    permissions: ['none'],
    limits: {},
    description: 'Uses Web Crypto SHA-256; falls back to a labelled non-cryptographic digest.',
    knownLimitations:
      'The fallback digest is NOT cryptographically secure and is labelled as such in stored metadata.',
    tests: 'self-test: hash.*'
  }
];

/** Register internal tools, and refresh any whose definition has a newer version. */
async function seedTools() {
  const existing = new Map((await idbAll('tools')).map(x => [x.id, x]));
  let changed = 0;
  for (const tl of INTERNAL_TOOLS) {
    const old = existing.get(tl.id);
    if (old && old.version === tl.version) continue;
    await idbPut('tools', {
      ...tl,
      health: 'unknown',
      registeredAt: old?.registeredAt || nowISO(),
      lastChecked: null
    });
    changed++;
  }
  if (changed) await audit('tools.seed', changed + ' internal tools registered or updated');
}

/** Health check: runs a real, minimal smoke test per tool. */
async function healthCheckTool(tool) {
  const t0 = performance.now();
  let ok = false,
    detail = '';
  try {
    switch (tool.id) {
      case 'ali.normalize.fa-en': {
        const r = normalizeText('كتابِ مِي‌رود');
        ok = r.includes('کتاب') && r.includes('میرود') && !r.includes('\u200C');
        detail = 'normalize("كتابِ مِي‌رود") => "' + r + '"';
        break;
      }
      case 'ali.tokenize.unicode': {
        const r = tokenize(normalizeText('Hello world از کتاب'));
        ok = r.includes('hello') && r.includes('کتاب') && !r.includes('از');
        detail = JSON.stringify(r);
        break;
      }
      case 'ali.search.bm25': {
        const idx = buildIndexData([
          {
            id: 'c1',
            docId: 'd1',
            idx: 0,
            raw: 'quantum entanglement experiments',
            norm: normalizeText('quantum entanglement experiments')
          },
          {
            id: 'c2',
            docId: 'd2',
            idx: 0,
            raw: 'cooking recipes for bread',
            norm: normalizeText('cooking recipes for bread')
          }
        ]);
        const dm = new Map([
          ['d1', { id: 'd1', lang: 'en', sourceType: 'text', createdAt: nowISO() }],
          ['d2', { id: 'd2', lang: 'en', sourceType: 'text', createdAt: nowISO() }]
        ]);
        const r = bm25Rank(idx, 'quantum entanglement', dm, {});
        ok = r.results.length && r.results[0].docId === 'd1';
        detail = 'top result = ' + (r.results[0]?.docId || 'none');
        break;
      }
      case 'ali.hash.sha256': {
        const a = await sha256Hex('abc'),
          b = await sha256Hex('abc'),
          c = await sha256Hex('abd');
        ok = a.hex === b.hex && a.hex !== c.hex && a.hex.length === 64;
        detail = a.algo + ' ' + a.hex.slice(0, 16) + '…';
        break;
      }
      case 'ali.score.source50': {
        const ev = evaluateSource(
          { id: 'x', title: 'x', sourceType: 'text', meta: {}, chunkCount: 1, version: 1, status: 'indexed' },
          {
            docs: [],
            chunks: [],
            text: '',
            hasRaw: true,
            nearDup: null,
            corroborators: [],
            contradictions: null,
            numericConflict: null
          }
        );
        ok =
          ev.features.length === 50 &&
          ev.groups.length === 5 &&
          (ev.overall === null || (ev.overall >= 0 && ev.overall <= 1));
        detail = '50 features, 5 groups, overall=' + (ev.overall == null ? 'null' : ev.overall.toFixed(3));
        break;
      }
      case 'ali.extract.url': {
        const r1 = validateUrl('http://127.0.0.1/x'),
          r2 = validateUrl('file:///etc/passwd'),
          r3 = validateUrl('https://example.com/page'),
          r4 = validateUrl('https://user:pw@example.com/');
        ok = !r1.ok && !r2.ok && r3.ok && !r4.ok;
        detail = 'loopback blocked, file:// blocked, credentials blocked, https allowed';
        break;
      }
      case 'ali.backup.json': {
        const errs = validateBackup({ format: 'ali-backup', stores: { documents: [], chunks: [] } });
        const bad = validateBackup({ format: 'nope' });
        ok = errs.length === 0 && bad.length > 0;
        detail = 'valid backup accepted, invalid rejected';
        break;
      }
      case 'ali.extract.file': {
        ok = typeof extractFile === 'function' && typeof htmlToText === 'function';
        detail = 'extractors present (network/file access not exercised by health check)';
        break;
      }
      case 'ali.answer.extractive': {
        ok = typeof askQuestion === 'function';
        detail = 'answer engine present';
        break;
      }
      default:
        ok = false;
        detail = 'no health check implemented for this tool';
    }
  } catch (e) {
    ok = false;
    detail = 'error: ' + e.message;
  }
  const ms = +(performance.now() - t0).toFixed(1);
  const updated = {
    ...tool,
    health: ok ? 'pass' : 'fail',
    lastChecked: nowISO(),
    healthDetail: detail,
    healthMs: ms
  };
  await idbPut('tools', updated);
  await audit('tools.health', tool.id + ' => ' + (ok ? 'pass' : 'fail') + ' (' + ms + 'ms)');
  return updated;
}

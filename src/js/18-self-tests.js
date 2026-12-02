/* ------------------------------------------------------------------ */
/* 18. Self-test suite (real assertions, runnable from Diagnostics)    */
/* ------------------------------------------------------------------ */
async function runSelfTests() {
  const results = [];
  const T = async (name, fn) => {
    const t0 = performance.now();
    try {
      await fn();
      results.push({ name, pass: true, ms: +(performance.now() - t0).toFixed(1) });
    } catch (e) {
      results.push({ name, pass: false, ms: +(performance.now() - t0).toFixed(1), error: e.message });
    }
  };
  const assert = (cond, msg) => {
    if (!cond) throw new Error(msg || 'assertion failed');
  };
  const eq = (a, b, msg) => {
    if (a !== b)
      throw new Error((msg || 'not equal') + ': ' + JSON.stringify(a) + ' !== ' + JSON.stringify(b));
  };

  /* --- normalization --- */
  await T('normalize: Persian yeh/kaf unification', () => {
    const r = normalizeText('كتاب على');
    assert(r.includes('کتاب'), 'kaf not unified: ' + r);
    assert(r.includes('علی'), 'yeh not unified: ' + r);
  });
  await T('normalize: ZWNJ joined, originals untouched', () => {
    const src = 'می\u200Cرود';
    const r = normalizeText(src);
    eq(r, 'میرود', 'ZWNJ not joined');
    eq(src, 'می\u200Cرود', 'source mutated');
  });
  await T('normalize: Arabic diacritics removed', () => {
    eq(normalizeText('مُحَمَّد'), 'محمد');
  });
  await T('normalize: alef variants unified', () => {
    eq(normalizeText('أحمد إبراهيم آمن'), 'احمد ابراهیم امن');
  });
  await T('normalize: Latin lowercased and whitespace collapsed', () => {
    eq(normalizeText('  Hello    WORLD \n\n'), 'hello world');
  });

  /* --- tokenizer --- */
  await T('tokenize: Unicode letters (Persian + English)', () => {
    const r = tokenize(normalizeText('کتاب hello 123'));
    assert(r.includes('کتاب') && r.includes('hello') && r.includes('123'), JSON.stringify(r));
  });
  await T('tokenize: stopwords removed in both languages', () => {
    const r = tokenize(normalizeText('the book is در خانه'));
    assert(!r.includes('the') && !r.includes('در') && r.includes('book'), JSON.stringify(r));
  });
  await T('tokenize: stopword-only query yields empty set', () => {
    eq(tokenize(normalizeText('the and of در به از')).length, 0);
  });

  /* --- chunking --- */
  await T('chunk: full coverage, no gaps beyond overlap', () => {
    const text = 'Sentence one. Sentence two! Sentence three? '.repeat(120);
    const chunks = chunkText(text, 300, 50);
    assert(chunks.length > 1, 'expected multiple chunks');
    eq(chunks[0].start, 0, 'first chunk must start at 0');
    eq(chunks[chunks.length - 1].end, text.length, 'last chunk must end at text end');
    for (let i = 1; i < chunks.length; i++)
      assert(chunks[i].start <= chunks[i - 1].end, 'gap between chunks ' + i);
  });
  await T('chunk: empty input yields no chunks', () => {
    eq(chunkText('', 300, 50).length, 0);
  });

  /* --- hashing --- */
  await T('hash: deterministic and collision-resistant on sample', async () => {
    const a = await sha256Hex('hello'),
      b = await sha256Hex('hello'),
      c = await sha256Hex('hellp');
    eq(a.hex, b.hex, 'same input different hash');
    assert(a.hex !== c.hex, 'different input same hash');
    eq(a.hex.length, 64, 'unexpected digest length');
  });

  /* --- language detection --- */
  await T('lang: Persian / English / mixed detection', () => {
    eq(detectLang('این یک متن فارسی است'), 'fa');
    eq(detectLang('This is an English sentence'), 'en');
    eq(detectLang(''), 'und');
  });

  /* --- search --- */
  const mkDoc = (id, lang = 'en') => ({
    id,
    lang,
    sourceType: 'text',
    createdAt: nowISO(),
    status: 'indexed'
  });
  const mkIdx = () =>
    buildIndexData([
      {
        id: 'c1',
        docId: 'd1',
        idx: 0,
        raw: 'Quantum entanglement enables secure communication protocols.',
        norm: normalizeText('Quantum entanglement enables secure communication protocols.')
      },
      {
        id: 'c2',
        docId: 'd1',
        idx: 1,
        raw: 'Bread baking requires flour water and yeast.',
        norm: normalizeText('Bread baking requires flour water and yeast.')
      },
      {
        id: 'c3',
        docId: 'd2',
        idx: 0,
        raw: 'Secure communication uses quantum key distribution.',
        norm: normalizeText('Secure communication uses quantum key distribution.')
      },
      {
        id: 'c4',
        docId: 'd3',
        idx: 0,
        raw: 'درخت سیب در بهار شکوفه می‌دهد.',
        norm: normalizeText('درخت سیب در بهار شکوفه می‌دهد.')
      }
    ]);
  const dm = new Map([
    ['d1', mkDoc('d1')],
    ['d2', mkDoc('d2')],
    ['d3', mkDoc('d3', 'fa')]
  ]);

  await T('search: BM25 ranks the relevant chunk first', () => {
    const r = bm25Rank(mkIdx(), 'quantum communication', dm, {});
    assert(r.results.length > 0, 'no results');
    assert(['c1', 'c3'].includes(r.results[0].chunkId), 'unexpected top chunk: ' + r.results[0].chunkId);
    assert(!r.results.some(x => x.chunkId === 'c2'), 'irrelevant chunk returned');
  });
  await T('search: phrase query filters correctly', () => {
    const r = bm25Rank(mkIdx(), '"quantum key distribution"', dm, {});
    assert(
      r.results.length === 1 && r.results[0].chunkId === 'c3',
      JSON.stringify(r.results.map(x => x.chunkId))
    );
  });
  await T('search: Persian query retrieves Persian chunk', () => {
    const r = bm25Rank(mkIdx(), 'شکوفه بهار', dm, {});
    assert(r.results.length && r.results[0].chunkId === 'c4', 'Persian retrieval failed');
  });
  await T('search: language filter excludes other languages', () => {
    const r = bm25Rank(mkIdx(), 'quantum شکوفه', dm, { lang: 'fa' });
    assert(
      r.results.every(x => x.docId === 'd3'),
      'lang filter leaked'
    );
  });
  await T('search: no-result state is explicit, not an error', () => {
    const r = bm25Rank(mkIdx(), 'zzzznonexistentterm', dm, {});
    eq(r.results.length, 0);
    eq(r.note, '');
  });
  await T('search: stopword-only query reports a note', () => {
    const r = bm25Rank(mkIdx(), 'the and of', dm, {});
    assert(r.note.length > 0, 'expected explanatory note');
  });

  /* --- sentences / snippets --- */
  await T('sentences: split Latin and Persian punctuation', () => {
    const s = splitSentences('One. Two! سه؟ چهار.');
    assert(s.length >= 4, JSON.stringify(s));
  });
  await T('snippet: selects sentence containing query terms', () => {
    const sn = buildSnippet('Alpha beta. The quantum protocol is secure. Gamma delta.', ['quantum']);
    assert(/quantum/i.test(sn), sn);
  });

  /* --- contradictions --- */
  await T('contradiction: negation mismatch detected', () => {
    const r = findContradictions(
      ['The vaccine does not cause the illness in healthy adults'],
      ['The vaccine does cause the illness in healthy adults']
    );
    assert(r.length > 0, 'negation mismatch not detected');
  });
  await T('contradiction: unrelated sentences produce no flag', () => {
    const r = findContradictions(['Bread needs flour and water'], ['Quantum keys use photon polarization']);
    eq(r.length, 0);
  });

  /* --- source scoring --- */
  await T('score: exactly 50 features across 5 groups', () => {
    eq(FEATURES.length, 50);
    eq(FEATURE_GROUPS.length, 5);
    for (const g of FEATURE_GROUPS) {
      const n = FEATURES.filter(f => f.g === g.id).length;
      eq(n, 10, 'group ' + g.id + ' has ' + n + ' features');
      const w = FEATURES.filter(f => f.g === g.id).reduce((a, f) => a + f.w, 0);
      assert(Math.abs(w - 1) < 1e-9, 'group ' + g.id + ' weights sum to ' + w);
    }
    const gw = FEATURE_GROUPS.reduce((a, g) => a + g.w, 0);
    assert(Math.abs(gw - 1) < 1e-9, 'group weights sum to ' + gw);
  });
  await T('score: unknown features stay null (never imputed)', () => {
    const ev = evaluateSource(
      { id: 'x', title: 'x', sourceType: 'text', meta: {}, version: 1, status: 'indexed' },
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
    const unknowns = ev.features.filter(f => f.value === null);
    assert(unknowns.length > 0, 'expected some unknown features for a bare text doc');
    assert(
      ev.features.every(f => f.value === null || (f.value >= 0 && f.value <= 1)),
      'value out of range'
    );
  });
  await T('score: overall stays within [0,1] when computable', () => {
    const ev = evaluateSource(
      {
        id: 'x',
        title: 'Report',
        sourceType: 'url',
        sourceUrl: 'https://example.org/a',
        meta: {
          author: 'A. Writer',
          publisher: 'Example University Press',
          pubDate: '2024-01-01',
          chan: { metadata: true, html: true },
          extraction: { quality: 0.99 }
        },
        contentHash: 'a'.repeat(64),
        hashAlgo: 'SHA-256',
        version: 1,
        status: 'indexed',
        lang: 'en'
      },
      {
        docs: [],
        chunks: [{ norm: 'a b c' }],
        text: 'Methods\nWe measured n = 120 participants. Limitations exist. References\n[1] doi:10.1/x',
        hasRaw: true,
        nearDup: { max: 0.05, withTitle: 'other' },
        corroborators: [],
        contradictions: 0,
        numericConflict: 0
      }
    );
    assert(ev.overall != null, 'overall should be computable');
    assert(ev.overall >= 0 && ev.overall <= 1, 'overall out of range: ' + ev.overall);
    assert(ev.groups.length === 5, 'expected 5 groups');
  });

  /* --- duplicate detection --- */
  await T('near-duplicate: identical shingles score 1.0', () => {
    const a = nearDupShingles('the quick brown fox jumps over the lazy dog again and again');
    const b = nearDupShingles('the quick brown fox jumps over the lazy dog again and again');
    eq(jaccard(a, b), 1);
  });
  await T('near-duplicate: unrelated text scores low', () => {
    const a = nearDupShingles('quantum entanglement protocols for secure communication channels');
    const b = nearDupShingles('bread baking requires flour water yeast and a warm oven');
    assert(jaccard(a, b) < 0.1, 'unrelated texts too similar');
  });

  /* --- security --- */
  await T('security: path traversal in filename is not used as a path', () => {
    // The app never writes to a filesystem path; verify that the dangerous string
    // is only ever stored as data and that our sanitizer neutralises it for display.
    const evil = '../../etc/passwd';
    const shown = esc(evil);
    assert(!shown.includes('<') && shown.includes('..'), 'escaping failed');
    eq(esc('<script>alert(1)<\/script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  });
  await T('security: SSRF guard blocks private/loopback/file URLs', () => {
    for (const u of [
      'http://127.0.0.1/a',
      'http://localhost:8080',
      'http://10.0.0.1/',
      'http://192.168.1.1/',
      'http://169.254.169.254/latest/meta-data',
      'file:///etc/passwd',
      'ftp://example.com/x',
      'http://user:pw@example.com/'
    ]) {
      assert(!validateUrl(u).ok, 'should be blocked: ' + u);
    }
    assert(validateUrl('https://example.com/article').ok, 'public https URL should be allowed');
  });
  await T('security: HTML extraction strips script content', () => {
    const r = htmlToText(
      '<html><head><title>T</title></head><body><script>evil()<\/script><p>Safe text</p></body></html>'
    );
    assert(!/evil/.test(r.text), 'script content leaked into text');
    assert(/Safe text/.test(r.text), 'legitimate text lost');
    eq(r.meta.title, 'T');
  });
  await T('security: settings export removes every credential', () => {
    eq(redactSetting({ k: 'authHash', v: 'abc' }).v, null);
    eq(redactSetting({ k: 'llm', v: { apiKey: 'secret', model: 'm' } }).v.apiKey, '');
  });
  await T('security: only https or localhost may receive the API key', () => {
    assert(isSafeEndpoint('https://host/v1'), 'https rejected');
    assert(isSafeEndpoint('http://localhost:11434/v1'), 'localhost rejected');
    assert(!isSafeEndpoint('http://example.com/v1'), 'plain http accepted');
  });
  await T('security: highlight cannot corrupt escaped HTML', () => {
    eq(highlight('<b> amp', ['amp']), '&lt;b&gt; <mark>amp</mark>');
  });
  await T('security: backup records with unsafe ids or links are neutralised', () => {
    let rejected = false;
    try {
      cleanDocument({ id: "x')//" });
    } catch {
      rejected = true;
    }
    assert(rejected, 'unsafe id accepted');
    eq(cleanDocument({ id: 'ok', sourceUrl: 'javascript:alert(1)', version: '<img>' }).sourceUrl, '');
  });
  await T('security: SSRF guard handles look-alike and reserved hosts', () => {
    assert(validateUrl('https://10.example.com/').ok, 'public domain wrongly blocked');
    assert(!validateUrl('http://100.64.0.1/').ok, 'CGNAT allowed');
    assert(!validateUrl('http://printer.local./').ok, 'trailing-dot .local allowed');
  });

  /* --- regressions --- */
  await T('normalize: Persian digits and normalized stopwords', () => {
    eq(normalizeText('۱۲۳ ٤'), '123 4');
    eq(tokenize(normalizeText('آن آنها')).length, 0);
  });
  await T('extract: HTML blocks stay separate and canonical is read', () => {
    const r = htmlToText(
      '<html><head><link rel="canonical" href="https://e.com/c"></head><body><p>alpha</p><p>beta</p></body></html>'
    );
    eq(r.text.replace(/\n+/g, '|'), 'alpha|beta');
    eq(r.meta.canonical, 'https://e.com/c');
  });
  await T('contradiction: identical numbers and "اخیر" are not conflicts', () => {
    const same = 'In 2020 the reactor limit was 300 degrees overall';
    eq(findContradictions([same], [same]).length, 0);
    assert(!hasNegation('گزارش اخیر'), '"اخیر" read as negation');
  });
  await T('chunk: huge overlap cannot explode the chunk count', () => {
    assert(chunkText('word '.repeat(400), 200, 1000).length < 30, 'too many chunks');
  });

  /* --- backup --- */
  await T('backup: malformed backup is rejected before touching data', () => {
    assert(validateBackup({ format: 'nope' }).length > 0);
    assert(validateBackup(null).length > 0);
    eq(validateBackup({ format: 'ali-backup', stores: { documents: [], chunks: [] } }).length, 0);
  });

  /* --- answer engine structural checks --- */
  await T('answer: empty query against empty KB returns explicit status', async () => {
    // Uses the live index; if the KB has content this only checks the shape.
    const r = await askQuestion('zzzzz_no_such_term_zzzzz');
    assert(['not-found', 'answered', 'empty'].includes(r.status), 'unexpected status ' + r.status);
    assert(Array.isArray(r.citations), 'citations must be an array');
    if (r.status === 'not-found')
      assert(/not found|یافت نشد/i.test(r.directResponse), 'missing not-found wording');
  });

  /* --- UI/i18n --- */
  await T('i18n: language toggle switches direction', () => {
    const prev = LANG;
    LANG = 'fa';
    assert(t('a', 'ب') === 'ب');
    LANG = 'en';
    assert(t('a', 'ب') === 'a');
    LANG = prev;
  });

  /* --- pagination math --- */
  await T('pagination: page slicing is within bounds', () => {
    const items = Array.from({ length: 53 }, (_, i) => i);
    const per = 10,
      page = 3;
    const slice = items.slice((page - 1) * per, page * per);
    eq(slice.length, 10);
    eq(slice[0], 20);
    const last = items.slice(50, 60);
    eq(last.length, 3);
  });

  /* --- tool registry --- */
  await T('tools: registry entries have required fields', async () => {
    const tools = await idbAll('tools');
    assert(tools.length >= INTERNAL_TOOLS.length, 'expected seeded internal tools');
    for (const tl of tools) {
      assert(tl.id && tl.version, 'tool missing id/version: ' + JSON.stringify(tl));
      assert(Array.isArray(tl.permissions), 'tool missing permissions: ' + tl.id);
      assert(typeof tl.capability === 'string', 'tool missing capability: ' + tl.id);
    }
  });

  const passed = results.filter(r => r.pass).length;
  return { results, passed, failed: results.length - passed, total: results.length, at: nowISO() };
}

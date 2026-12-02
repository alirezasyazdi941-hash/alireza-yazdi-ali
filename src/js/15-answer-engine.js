/* ------------------------------------------------------------------ */
/* 15. Answer engine                                                   */
/* ------------------------------------------------------------------ */
const EVIDENCE_VERSION = 'evidence-1.0.0';

async function askQuestion(question, opts = {}) {
  await rebuildIndex();
  if (!IDX.data.N) {
    return {
      id: uid(),
      question,
      createdAt: nowISO(),
      version: EVIDENCE_VERSION,
      status: 'empty',
      retrieved: 0,
      citations: [],
      passages: [],
      directResponse: t(
        'The knowledge base is empty. Import documents first.',
        'پایگاه دانش خالی است. ابتدا اسناد را وارد کنید.'
      ),
      notes: []
    };
  }

  const rank = bm25Rank(IDX.data, question, DOCS, {
    docIds: opts.docIds,
    lang: opts.lang,
    sourceType: opts.sourceType,
    dateFrom: opts.dateFrom,
    dateTo: opts.dateTo,
    limit: opts.limit || 25
  });

  if (!rank.results.length) {
    return {
      id: uid(),
      question,
      createdAt: nowISO(),
      version: EVIDENCE_VERSION,
      status: 'not-found',
      retrieved: 0,
      citations: [],
      passages: [],
      directResponse: t('Not found in the current knowledge base.', 'در پایگاه دانش فعلی یافت نشد.'),
      notes: [
        t(
          'This is not a statement that the answer is false — only that no passage in the indexed corpus matched the query.',
          'این به معنای نادرست بودن پاسخ نیست؛ فقط هیچ قطعه‌ای در پیکره ایندکس‌شده با پرسش همخوانی نداشت.'
        ),
        rank.note
      ].filter(Boolean),
      uncertainty: 'high'
    };
  }

  // --- sentence-level evidence extraction ---
  const qTokens = rank.qTokens;
  const idfOf = tk => {
    const df = (IDX.data.postings.get(tk) || new Map()).size;
    return Math.log(1 + (IDX.data.N - df + 0.5) / (df + 0.5));
  };
  const totalIdf = qTokens.reduce((a, tk) => a + idfOf(tk), 0) || 1;

  const candidates = [];
  for (const r of rank.results) {
    const cm = IDX.data.cmap.get(r.chunkId);
    if (!cm) continue;
    const doc = DOCS.get(r.docId);
    for (const s of splitSentences(cm.raw)) {
      if (s.length < 30) continue;
      const toks = new Set(tokenize(normalizeText(s)));
      let idfHit = 0,
        matched = 0;
      for (const q of qTokens)
        if (toks.has(q)) {
          idfHit += idfOf(q);
          matched++;
        }
      if (!matched) continue;
      const coverage = idfHit / totalIdf;
      const density = matched / Math.max(6, toks.size);
      const score = coverage * 0.75 + density * 0.25;
      candidates.push({
        sentence: s,
        docId: r.docId,
        docTitle: doc?.title || r.docId,
        chunkId: r.chunkId,
        doc,
        coverage,
        score,
        matched
      });
    }
  }
  candidates.sort((a, b) => b.score - a.score);

  // Deduplicate near-identical sentences
  const picked = [];
  for (const c of candidates) {
    const ct = new Set(tokenize(normalizeText(c.sentence)));
    // "does" vs "does not" look identical after stopword removal: keep conflicting pairs.
    if (
      picked.some(p => jaccard(p.tokens, ct) > 0.8 && !findContradictions([p.sentence], [c.sentence]).length)
    )
      continue;
    c.tokens = ct;
    picked.push(c);
    if (picked.length >= 8) break;
  }

  if (!picked.length) {
    return {
      id: uid(),
      question,
      createdAt: nowISO(),
      version: EVIDENCE_VERSION,
      status: 'not-found',
      retrieved: rank.results.length,
      citations: [],
      passages: [],
      directResponse: t(
        'Relevant chunks were found but contained no usable sentence-level evidence.',
        'قطعه‌های مرتبط یافت شد اما شاهد جمله‌ای قابل استفاده نداشتند.'
      ),
      notes: [rank.note].filter(Boolean),
      uncertainty: 'high'
    };
  }

  // --- independence of sources ---
  const originOf = d => {
    if (!d) return 'unknown';
    if (d.sourceUrl) {
      try {
        return new URL(d.sourceUrl).hostname;
      } catch {
        return 'url';
      }
    }
    return 'file:' + (d.filename || d.id);
  };
  const origins = new Set(picked.map(p => originOf(p.doc)));
  const hashes = new Set(picked.map(p => p.doc?.contentHash).filter(Boolean));

  // --- coverage of the question across evidence ---
  const coveredTerms = new Set();
  for (const p of picked) for (const q of qTokens) if (p.tokens.has(q)) coveredTerms.add(q);
  const coverage = qTokens.length ? coveredTerms.size / qTokens.length : 0;

  let strength;
  if (coverage >= 0.75 && origins.size >= 2 && hashes.size >= 2) strength = 'strong';
  else if (coverage >= 0.5 && origins.size >= 1) strength = 'moderate';
  else if (coverage >= 0.25) strength = 'weak';
  else strength = 'insufficient';

  // --- contradictions among selected evidence ---
  const contradictions = [];
  for (let i = 0; i < picked.length; i++) {
    for (let j = i + 1; j < picked.length; j++) {
      if (picked[i].docId === picked[j].docId) continue;
      const found = findContradictions([picked[i].sentence], [picked[j].sentence], 0.45);
      for (const f of found)
        contradictions.push({ ...f, aDoc: picked[i].docTitle, bDoc: picked[j].docTitle });
    }
  }

  // --- citations ---
  const citations = picked.map((p, i) => ({
    n: i + 1,
    docId: p.docId,
    title: p.docTitle,
    url: p.doc?.sourceUrl || '',
    sourceType: p.doc?.sourceType || '',
    chunkId: p.chunkId,
    snippet: p.sentence.length > 420 ? p.sentence.slice(0, 420) + '…' : p.sentence,
    matchedTerms: qTokens.filter(q => p.tokens.has(q)),
    retrievalScore: +p.score.toFixed(4)
  }));

  const directResponse = t(
    'Extracted evidence (' +
      picked.length +
      ' passage' +
      (picked.length > 1 ? 's' : '') +
      ' from ' +
      origins.size +
      ' independent origin' +
      (origins.size > 1 ? 's' : '') +
      '):',
    'شواهد استخراج‌شده (' + picked.length + ' قطعه از ' + origins.size + ' منبع مستقل):'
  );

  const notes = [];
  notes.push(
    t(
      'Retrieval method: lexical BM25 over ' +
        IDX.data.N +
        ' indexed chunks. Semantic embeddings are not active in this build.',
      'روش بازیابی: BM25 واژگانی روی ' + IDX.data.N + ' قطعه ایندکس‌شده. جاسازی معنایی در این نسخه فعال نیست.'
    )
  );
  if (rank.note) notes.push(rank.note);
  if (strength === 'insufficient' || strength === 'weak') {
    notes.push(
      t(
        'Evidence strength is limited: only ' +
          Math.round(coverage * 100) +
          "% of the question's informative terms appear in the retrieved passages.",
        'قدرت شواهد محدود است: تنها ' +
          Math.round(coverage * 100) +
          '٪ از واژه‌های اطلاع‌بخش پرسش در قطعه‌های بازیابی‌شده آمده‌اند.'
      )
    );
  }
  if (contradictions.length) {
    notes.push(
      t(
        'Credible sources appear to disagree on ' +
          contradictions.length +
          ' point(s). See the contradiction panel.',
        'به نظر می‌رسد منابع معتبر در ' + contradictions.length + ' مورد با هم اختلاف دارند.'
      )
    );
  }
  if (origins.size < 2) {
    notes.push(
      t(
        'All selected evidence comes from a single origin — this is not independent corroboration.',
        'همه شواهد انتخاب‌شده از یک منبع واحد است — این تأیید مستقل محسوب نمی‌شود.'
      )
    );
  }
  notes.push(
    t(
      'This engine evaluates the available evidence in your knowledge base. It does not verify real-world truth.',
      'این موتور شواهد موجود در پایگاه دانش شما را ارزیابی می‌کند و حقیقت خارجی را تأیید نمی‌کند.'
    )
  );

  // --- interpretation (explicitly labelled synthesis, not sourced fact) ---
  const topTerms = [...coveredTerms].slice(0, 10);
  const interpretation = t(
    'System synthesis (not a sourced fact): the retrieved passages collectively address ' +
      topTerms.length +
      ' of ' +
      qTokens.length +
      ' query terms' +
      (topTerms.length ? ' (' + topTerms.join(', ') + ')' : '') +
      '. ' +
      (contradictions.length
        ? 'The corpus contains ' +
          contradictions.length +
          ' point(s) where sources conflict; the passages above should be read with that in mind.'
        : 'No contradictions were detected among the retrieved passages by the heuristic scan (this is a heuristic, not a proof of agreement).'),
    'ترکیب سیستمی (نه یک واقعیت منبع‌دار): قطعه‌های بازیابی‌شده در مجموع به ' +
      topTerms.length +
      ' واژه از ' +
      qTokens.length +
      ' واژه پرسش می‌پردازند. ' +
      (contradictions.length
        ? 'پیکره دارای ' + contradictions.length + ' مورد تناقض است.'
        : 'هیچ تناقضی با اسکن اکتشافی یافت نشد (این یک اکتشاف است، نه اثبات توافق).')
  );

  const result = {
    id: uid(),
    question,
    createdAt: nowISO(),
    version: EVIDENCE_VERSION,
    status: 'answered',
    retrieval: 'lexical-bm25',
    retrieved: rank.total,
    evidenceStrength: strength,
    coverage: +coverage.toFixed(3),
    independentOrigins: origins.size,
    citations,
    passages: citations.map(c => ({ ...c })),
    directResponse,
    interpretation,
    contradictions: contradictions.slice(0, 12),
    notes,
    uncertainty: strength === 'strong' ? 'low' : strength === 'moderate' ? 'medium' : 'high',
    filters: { ...opts, docIds: opts.docIds ? [...opts.docIds] : undefined }
  };

  // Optional LLM polish — only when explicitly configured.
  if (S.llm?.enabled && S.llm.endpoint) {
    try {
      const llm = await callLLM(buildLLMPrompt(question, citations));
      result.llm = llm;
      result.retrieval = 'lexical-bm25 + llm(' + (S.llm.model || 'configured') + ')';
      await audit('llm.call', 'endpoint=' + S.llm.endpoint + ' model=' + S.llm.model);
    } catch (e) {
      result.llmError = e.message;
      notes.push(
        t(
          'Configured language model call failed: ' +
            e.message +
            ' — the extractive answer above is still valid.',
          'فراخوانی مدل زبانی پیکربندی‌شده ناموفق بود: ' + e.message
        )
      );
      await audit('llm.error', e.message);
    }
  }

  await idbPut('answers', result);
  return result;
}

function buildLLMPrompt(question, citations) {
  const passages = citations
    .map(c => '[' + c.n + '] (' + c.title + (c.url ? ' — ' + c.url : '') + ')\n' + c.snippet)
    .join('\n\n');
  return (
    'You are a careful research assistant. Answer ONLY from the passages below. ' +
    'Cite passage numbers in square brackets. If the passages are insufficient, say so explicitly. ' +
    'Never invent citations.\n\nPASSAGES:\n' +
    passages +
    '\n\nQUESTION: ' +
    question +
    '\n\nANSWER:'
  );
}

/** The API key and your passages only travel over HTTPS, or stay on this machine. */
function isSafeEndpoint(value) {
  try {
    const u = new URL(value);
    if (u.username || u.password) return false;
    return (
      u.protocol === 'https:' ||
      (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))
    );
  } catch {
    return false;
  }
}

async function callLLM(prompt) {
  const { endpoint, model, apiKey, timeoutMs } = S.llm;
  if (!isSafeEndpoint(endpoint))
    throw new Error('Endpoint must use https:// (plain http is allowed only for localhost).');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs || 30000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: ctrl.signal,
      credentials: 'omit',
      redirect: 'error', // never forward the key to another address
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: 'Bearer ' + apiKey } : {})
      },
      body: JSON.stringify({
        model: model || undefined,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.1
      })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + res.statusText);
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content ?? data?.content?.[0]?.text ?? '';
    if (!text) throw new Error('Provider returned no text content.');
    return { model: model || data.model || 'unknown', text, at: nowISO() };
  } finally {
    clearTimeout(timer);
  }
}

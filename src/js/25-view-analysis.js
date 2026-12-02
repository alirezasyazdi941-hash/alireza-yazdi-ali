/* Source scoring overview */
VIEWS.scoring = async () => {
  const docs = [...DOCS.values()].filter(d => d.status !== 'superseded');
  if (!docs.length)
    return '<div class="empty">' + esc(t('No documents to evaluate.', 'سندی برای ارزیابی نیست.')) + '</div>';
  const rows = [];
  for (const d of docs) {
    const ctx = await buildEvalContext(d, [...DOCS.values()]);
    rows.push({ doc: d, ev: evaluateSource(d, ctx) });
  }
  rows.sort((a, b) => (b.ev.overall ?? -1) - (a.ev.overall ?? -1));
  return `
  <div class="card">
    <h3>${esc(t('Source evaluation', 'ارزیابی منابع'))} <span class="tag acc">${esc(SCORE_VERSION)}</span></h3>
    <p class="dim" style="margin:0 0 12px">${esc(
      t(
        'Source quality, evidence strength and query relevance are three separate dimensions. This table shows source quality only. Unknown features are marked unknown, never imputed.',
        'کیفیت منبع، قدرت شواهد و ارتباط با پرسش سه بُعد جدا هستند. این جدول فقط کیفیت منبع را نشان می‌دهد. ویژگی‌های نامعلوم نامعلوم می‌مانند.'
      )
    )}</p>
    <div style="overflow:auto"><table>
      <thead><tr>
        <th>${esc(t('Document', 'سند'))}</th><th>${esc(t('Overall', 'کلی'))}</th>
        ${FEATURE_GROUPS.map(g => `<th title="${esc(g.en)}">${esc(g.id)}</th>`).join('')}
        <th>${esc(t('Coverage', 'پوشش'))}</th>
      </tr></thead><tbody>
      ${rows
        .map(
          ({ doc, ev }) => `<tr>
        <td><a href="#/doc/${esc(doc.id)}" style="color:var(--fg)">${esc(doc.title)}</a></td>
        <td>${badge(ev.overall)}</td>
        ${ev.groups.map(g => `<td>${g.score == null ? '<span class="tag">—</span>' : badge(g.score)}</td>`).join('')}
        <td class="dim">${ev.knownFeatures}/${ev.totalFeatures}</td>
      </tr>`
        )
        .join('')}
      </tbody></table></div>
    <h4>${esc(t('Group legend', 'راهنمای گروه‌ها'))}</h4>
    <div class="row">${FEATURE_GROUPS.map(g => `<span class="tag">${esc(g.id)} · ${esc(t(g.en, g.fa))} (${g.w})</span>`).join('')}</div>
  </div>`;
};

/* Relationships */
VIEWS.relations = async () => {
  const docs = [...DOCS.values()].filter(d => d.status !== 'superseded');
  if (docs.length < 2)
    return (
      '<div class="empty">' +
      esc(
        t(
          'Import at least two documents to explore relationships.',
          'برای بررسی روابط حداقل دو سند وارد کنید.'
        )
      ) +
      '</div>'
    );

  const contents = new Map();
  for (const d of docs) {
    const c = await idbGet('content', d.id);
    if (c) contents.set(d.id, c);
  }
  const topTerms = new Map();
  for (const [id, c] of contents) {
    const tf = new Map();
    for (const tk of tokenize(c.norm)) tf.set(tk, (tf.get(tk) || 0) + 1);
    topTerms.set(
      id,
      new Set(
        [...tf.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 25)
          .map(e => e[0])
      )
    );
  }

  // Duplicate / derivative clusters
  const shingles = new Map();
  for (const [id, c] of contents) shingles.set(id, nearDupShingles(c.raw));
  const pairs = [];
  const ids = [...contents.keys()];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const sim = jaccard(shingles.get(ids[i]), shingles.get(ids[j]));
      if (sim > 0.2) pairs.push({ a: ids[i], b: ids[j], sim });
    }
  }
  pairs.sort((x, y) => y.sim - x.sim);

  // Shared keyword matrix
  const overlaps = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const A = topTerms.get(ids[i]),
        B = topTerms.get(ids[j]);
      const shared = [...A].filter(x => B.has(x));
      if (shared.length >= 4) overlaps.push({ a: ids[i], b: ids[j], shared });
    }
  }
  overlaps.sort((x, y) => y.shared.length - x.shared.length);

  const title = id => DOCS.get(id)?.title || id;

  return `
  <div class="card">
    <h3>${esc(t('Duplicate & derivative content', 'محتوای تکراری و مشتق'))}</h3>
    <p class="dim" style="margin:0 0 8px">${esc(
      t(
        '5-gram Jaccard similarity over normalized token shingles. Above 60% is treated as derivative.',
        'شباهت جاکارد ۵-گرام روی شینگل توکن‌های نرمال‌شده. بالای ۶۰٪ مشتق تلقی می‌شود.'
      )
    )}</p>
    ${
      pairs.length
        ? `<table><thead><tr><th>${esc(t('Document A', 'سند الف'))}</th><th>${esc(t('Document B', 'سند ب'))}</th><th>${esc(t('Similarity', 'شباهت'))}</th><th></th></tr></thead><tbody>
      ${pairs
        .slice(0, 30)
        .map(
          p => `<tr>
        <td>${esc(title(p.a))}</td><td>${esc(title(p.b))}</td><td>${pct(p.sim)}</td>
        <td>${p.sim > 0.6 ? '<span class="tag warn">' + esc(t('derivative', 'مشتق')) + '</span>' : ''}</td>
      </tr>`
        )
        .join('')}</tbody></table>`
        : '<div class="dim">' +
          esc(t('No significant overlap detected.', 'همپوشانی معناداری یافت نشد.')) +
          '</div>'
    }
  </div>

  <div class="card">
    <h3>${esc(t('Shared keywords', 'واژه‌های مشترک'))}</h3>
    ${
      overlaps.length
        ? overlaps
            .slice(0, 25)
            .map(
              o => `
      <div class="hit">
        <div class="t">${esc(title(o.a))} ↔ ${esc(title(o.b))}</div>
        <div>${o.shared
          .slice(0, 20)
          .map(k => `<span class="tag acc">${esc(k)}</span>`)
          .join('')}</div>
      </div>`
            )
            .join('')
        : '<div class="dim">' +
          esc(t('No documents share 4+ top terms.', 'هیچ دو سندی ۴ واژه پرتکرار مشترک ندارند.')) +
          '</div>'
    }
  </div>

  <div class="card">
    <h3>${esc(t('Contradiction scan', 'اسکن تناقض'))}</h3>
    <p class="dim" style="margin:0 0 8px">${esc(
      t(
        'Heuristic: sentence pairs with ≥45% token overlap but opposite negation, or conflicting numbers.',
        'اکتشافی: جفت‌جمله‌هایی با همپوشانی توکن ≥۴۵٪ اما نفی متضاد یا اعداد ناسازگار.'
      )
    )}</p>
    ${await (async () => {
      const out = [];
      for (let i = 0; i < ids.length && out.length < 12; i++) {
        for (let j = i + 1; j < ids.length && out.length < 12; j++) {
          const A = splitSentences(contents.get(ids[i]).raw).slice(0, 60);
          const B = splitSentences(contents.get(ids[j]).raw).slice(0, 60);
          const found = findContradictions(A, B, 0.5);
          for (const f of found.slice(0, 2)) out.push({ ...f, aTitle: title(ids[i]), bTitle: title(ids[j]) });
        }
      }
      if (!out.length)
        return (
          '<div class="dim">' +
          esc(
            t(
              'No contradictory pairs flagged by the heuristic.',
              'هیچ جفت متناقضی توسط این روش علامت‌گذاری نشد.'
            )
          ) +
          '</div>'
        );
      return out
        .map(
          c => `<div class="hit" style="border-color:#4a3c12">
        <div class="dim">${esc(c.reason)} · ${esc(t('similarity', 'شباهت'))} ${c.similarity}</div>
        <div class="quote">${esc(c.a)}</div><div class="dim">— ${esc(c.aTitle)}</div>
        <div class="quote">${esc(c.b)}</div><div class="dim">— ${esc(c.bTitle)}</div>
      </div>`
        )
        .join('');
    })()}
  </div>`;
};

/* Index status */
VIEWS.status = async () => {
  const docs = await idbAll('documents');
  const chunkCount = await idbCount('chunks');
  await rebuildIndex();
  const perDoc = docs
    .filter(d => d.status !== 'superseded')
    .map(d => ({ id: d.id, title: d.title, n: d.chunkCount || 0 }));
  return `
  <div class="grid g4" style="margin-bottom:14px">
    ${stat(t('Indexed chunks', 'قطعه‌های ایندکس‌شده'), IDX.data.N, t('in memory', 'در حافظه'))}
    ${stat(t('Distinct terms', 'واژه‌های متمایز'), IDX.data.postings.size, t('posting lists', 'لیست‌های واژه'))}
    ${stat(t('Avg chunk length', 'میانگین طول قطعه'), Math.round(IDX.data.avgLen), t('tokens', 'توکن'))}
    ${stat(t('Built at', 'ساخته‌شده در'), IDX.builtAt ? new Date(IDX.builtAt).toLocaleTimeString() : '—', '')}
  </div>
  <div class="card">
    <h3>${esc(t('Retrieval pipeline', 'خط لوله بازیابی'))}</h3>
    <dl class="kv">
      <dt>${esc(t('Lexical ranking', 'رتبه‌بندی واژگانی'))}</dt><dd><span class="tag ok">active</span> Okapi BM25 (k1=1.2, b=0.75) over ${IDX.data.N} chunks</dd>
      <dt>${esc(t('Phrase search', 'جست‌وجوی عبارتی'))}</dt><dd><span class="tag ok">active</span> ${esc(t('quoted phrases are matched against the normalized chunk', 'عبارت‌های داخل گیومه با متن نرمال‌شده مطابقت داده می‌شوند'))}</dd>
      <dt>${esc(t('Semantic / embeddings', 'معنایی / جاسازی'))}</dt><dd><span class="tag">inactive</span> ${esc(t('no embedding model is bundled in this build; no vectors exist to search', 'مدل جاسازی در این نسخه همراه نیست؛ برداری برای جست‌وجو وجود ندارد'))}</dd>
      <dt>${esc(t('Hybrid retrieval', 'بازیابی ترکیبی'))}</dt><dd><span class="tag">inactive</span> ${esc(t('requires the semantic layer above', 'نیازمند لایه معنایی بالا'))}</dd>
      <dt>${esc(t('Language model', 'مدل زبانی'))}</dt><dd>${S.llm?.enabled && S.llm.endpoint ? '<span class="tag ok">configured</span> ' + esc(S.llm.endpoint) : '<span class="tag">not configured</span>'}</dd>
    </dl>
  </div>
  <div class="card">
    <h3>${esc(t('Chunks per document', 'قطعه‌ها به تفکیک سند'))}</h3>
    <div style="overflow:auto"><table><thead><tr><th>${esc(t('Document', 'سند'))}</th><th>${esc(t('Chunks', 'قطعه'))}</th></tr></thead>
    <tbody>${perDoc.map(p => `<tr><td><a href="#/doc/${esc(p.id)}" style="color:var(--fg)">${esc(p.title)}</a></td><td>${p.n}</td></tr>`).join('')}</tbody></table></div>
    <div class="dim" style="margin-top:8px">${esc(t('Total stored chunks: ', 'مجموع قطعه‌های ذخیره‌شده: '))}${chunkCount}</div>
  </div>`;
};

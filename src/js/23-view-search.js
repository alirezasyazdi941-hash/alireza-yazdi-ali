/* Search */
VIEWS.search = async params => `
  <div class="card">
    <h3>${esc(t('Full-text search', 'جست‌وجوی متن کامل'))}</h3>
    <div class="row">
      <input type="text" id="q" placeholder="${esc(t('Search terms, or "an exact phrase"', 'واژه‌ها، یا "یک عبارت دقیق"'))}" value="${esc(params.q || '')}" style="flex:1;min-width:220px">
      <button class="btn primary" id="searchBtn">${esc(t('Search', 'جست‌وجو'))}</button>
    </div>
    <div class="grid g4" style="margin-top:10px">
      <div><label class="f">${esc(t('Language', 'زبان'))}</label>
        <select id="fLang"><option value="any">${esc(t('Any', 'همه'))}</option><option value="en">English</option><option value="fa">فارسی</option></select></div>
      <div><label class="f">${esc(t('Source type', 'نوع منبع'))}</label>
        <select id="fType"><option value="any">${esc(t('Any', 'همه'))}</option>
        ${['text', 'markdown', 'csv', 'json', 'html', 'pdf', 'url'].map(x => `<option value="${x}">${x}</option>`).join('')}</select></div>
      <div><label class="f">${esc(t('From', 'از تاریخ'))}</label><input type="date" id="fFrom"></div>
      <div><label class="f">${esc(t('To', 'تا تاریخ'))}</label><input type="date" id="fTo"></div>
    </div>
    <div class="dim" style="margin-top:8px">${esc(
      t(
        'Retrieval method: lexical BM25 over the local index. Semantic/embedding retrieval is not active in this build — no embedding model is available in a single-file browser app.',
        'روش بازیابی: BM25 واژگانی روی ایندکس محلی. بازیابی معنایی/جاسازی در این نسخه فعال نیست.'
      )
    )}
    </div>
  </div>
  <div id="results"></div>`;

VIEW_RENDERERS.search = async params => {
  const run = async () => {
    const q = $('#q').value.trim();
    if (!q) {
      $('#results').innerHTML = '';
      return;
    }
    await rebuildIndex();
    const rank = bm25Rank(IDX.data, q, DOCS, {
      lang: $('#fLang').value,
      sourceType: $('#fType').value,
      dateFrom: $('#fFrom').value || undefined,
      dateTo: $('#fTo').value || undefined,
      limit: 60
    });
    const box = $('#results');
    if (!rank.results.length) {
      box.innerHTML = `<div class="empty">${esc(t('No results. ', 'نتیجه‌ای نیست. '))}
        ${esc(rank.note || t('The current knowledge base contains no matching passage.', 'پایگاه دانش فعلی قطعهٔ مطابقی ندارد.'))}</div>`;
      return;
    }
    box.innerHTML = `<div class="card">
      <h3>${rank.total} ${esc(t('matching passages', 'قطعهٔ مطابق'))}
        <span class="dim" style="font-weight:400">· ${esc(t('showing', 'نمایش'))} ${rank.results.length}</span></h3>
      ${rank.results
        .map(r => {
          const cm = IDX.data.cmap.get(r.chunkId);
          const doc = DOCS.get(r.docId);
          const snip = buildSnippet(cm.raw, rank.qTokens);
          return `<div class="hit">
          <div class="t"><a href="#/doc/${esc(r.docId)}" style="color:var(--fg);text-decoration:none">${esc(doc?.title || r.docId)}</a>
            <span class="tag">${esc(doc?.sourceType || '')}</span>
            <span class="tag acc">score ${r.score.toFixed(2)}</span></div>
          <div class="s">${highlight(snip, rank.qTokens)}</div>
          <div class="dim" style="margin-top:4px">
            ${esc(t('chunk', 'قطعه'))} #${cm.idx} · ${esc(t('matched', 'تطابق'))} ${r.matched}/${rank.qTokens.length}
            ${safeHttpUrl(doc?.sourceUrl) ? ' · <a href="' + esc(safeHttpUrl(doc.sourceUrl)) + '" target="_blank" rel="noopener noreferrer">' + esc(t('source', 'منبع')) + '</a>' : ''}
          </div>
        </div>`;
        })
        .join('')}
    </div>`;
  };
  $('#searchBtn').onclick = run;
  $('#q').onkeydown = e => {
    if (e.key === 'Enter') run();
  };
  if (params.q) run();
};

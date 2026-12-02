/* Dashboard */
VIEWS.dashboard = async () => {
  const [docs, chunks, answers, tools, auditRows] = await Promise.all([
    idbAll('documents'),
    idbCount('chunks'),
    idbCount('answers'),
    idbCount('tools'),
    idbAll('audit')
  ]);
  const live = docs.filter(d => d.status !== 'superseded');
  const byLang = live.reduce((a, d) => {
    a[d.lang] = (a[d.lang] || 0) + 1;
    return a;
  }, {});
  const byType = live.reduce((a, d) => {
    a[d.sourceType] = (a[d.sourceType] || 0) + 1;
    return a;
  }, {});
  const recent = live.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 6);
  const recentAudit = (auditRows || []).sort((a, b) => (b.ts || '').localeCompare(a.ts || '')).slice(0, 6);

  return `
  <div class="grid g4" style="margin-bottom:14px">
    ${stat(t('Documents', 'اسناد'), live.length, t('versions excluded', 'بدون نسخه‌های قدیمی'))}
    ${stat(t('Chunks', 'قطعه‌ها'), chunks, t('indexed passages', 'قطعه‌های ایندکس‌شده'))}
    ${stat(t('Answers', 'پاسخ‌ها'), answers, t('stored', 'ذخیره‌شده'))}
    ${stat(t('Tools', 'ابزارها'), tools, t('registered', 'ثبت‌شده'))}
  </div>

  <div class="card">
    <h3>${esc(t('Knowledge engine', 'موتور دانش'))}</h3>
    <p class="muted" style="margin:0 0 10px">${esc(
      t(
        'Import → Extract → Preserve → Normalize → Index → Retrieve → Rank → Answer → Cite → Verify',
        'ورود → استخراج → حفظ → نرمال‌سازی → ایندکس → بازیابی → رتبه‌بندی → پاسخ → ارجاع → بررسی'
      )
    )}</p>
    <div class="row">
      <button class="btn primary" data-go="import">${esc(t('Import documents', 'ورود اسناد'))}</button>
      <button class="btn" data-go="search">${esc(t('Search', 'جست‌وجو'))}</button>
      <button class="btn" data-go="answer">${esc(t('Ask a question', 'پرسش'))}</button>
    </div>
  </div>

  <div class="grid g2">
    <div class="card">
      <h3>${esc(t('Composition', 'ترکیب'))}</h3>
      <h4>${esc(t('By language', 'بر اساس زبان'))}</h4>
      ${
        Object.keys(byLang).length
          ? Object.entries(byLang)
              .map(
                ([k, v]) =>
                  `<div class="row" style="justify-content:space-between;margin-bottom:4px"><span>${esc(k)}</span><span class="tag acc">${v}</span></div>`
              )
              .join('')
          : '<div class="dim">' + esc(t('No documents yet.', 'هنوز سندی وارد نشده.')) + '</div>'
      }
      <h4>${esc(t('By source type', 'بر اساس نوع منبع'))}</h4>
      ${
        Object.keys(byType).length
          ? Object.entries(byType)
              .map(
                ([k, v]) =>
                  `<div class="row" style="justify-content:space-between;margin-bottom:4px"><span>${esc(k)}</span><span class="tag">${v}</span></div>`
              )
              .join('')
          : '<div class="dim">—</div>'
      }
    </div>
    <div class="card">
      <h3>${esc(t('Recent documents', 'اسناد اخیر'))}</h3>
      ${
        recent.length
          ? recent
              .map(
                d => `
        <div class="row" style="justify-content:space-between;border-bottom:1px solid var(--line);padding:6px 0">
          <a href="#/doc/${esc(d.id)}" style="color:var(--fg);text-decoration:none">${esc(d.title)}</a>
          <span class="tag">${esc(d.sourceType)}</span>
        </div>`
              )
              .join('')
          : '<div class="dim">' + esc(t('Nothing imported yet.', 'چیزی وارد نشده.')) + '</div>'
      }
      <h4>${esc(t('Recent activity', 'فعالیت اخیر'))}</h4>
      ${
        recentAudit.length
          ? recentAudit
              .map(
                a => `
        <div class="dim" style="border-bottom:1px solid var(--line);padding:3px 0">
          <code>${esc(a.action)}</code> ${esc((a.detail || '').slice(0, 70))}
        </div>`
              )
              .join('')
          : '<div class="dim">—</div>'
      }
    </div>
  </div>`;
};

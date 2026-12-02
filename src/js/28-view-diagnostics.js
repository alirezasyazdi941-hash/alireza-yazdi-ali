/* Diagnostics */
VIEWS.diagnostics = async () => {
  const [docs, chunks, content, answers, tools, auditRows] = await Promise.all([
    idbCount('documents'),
    idbCount('chunks'),
    idbCount('content'),
    idbCount('answers'),
    idbCount('tools'),
    idbCount('audit')
  ]);
  const orphanChunks = await (async () => {
    const all = await idbAll('chunks');
    const ids = new Set((await idbAll('documents')).map(d => d.id));
    return all.filter(c => !ids.has(c.docId)).length;
  })();
  const missingContent = await (async () => {
    const all = await idbAll('documents');
    const ids = new Set((await idbAll('content')).map(c => c.id));
    return all.filter(d => !ids.has(d.id)).length;
  })();

  return `
  <div class="card">
    <h3>${esc(t('Self-test suite', 'مجموعه آزمون خودکار'))}</h3>
    <p class="dim" style="margin:0 0 10px">${esc(
      t(
        'Runs real assertions against the live code paths. Results are computed in your browser — nothing is pre-recorded.',
        'ادعاهای واقعی را روی کد اجرا می‌کند. نتایج در مرورگر شما محاسبه می‌شوند — هیچ نتیجه‌ای از پیش ثبت نشده است.'
      )
    )}</p>
    <button class="btn primary" id="runTests">${esc(t('Run self-tests', 'اجرای آزمون‌ها'))}</button>
    <div id="testOut" style="margin-top:12px"></div>
  </div>

  <div class="card">
    <h3>${esc(t('Database integrity', 'یکپارچگی پایگاه داده'))}</h3>
    <dl class="kv">
      <dt>${esc(t('Database', 'پایگاه داده'))}</dt><dd>IndexedDB <code>${DB_NAME}</code> v${DB_VER}</dd>
      <dt>${esc(t('Documents', 'اسناد'))}</dt><dd>${docs}</dd>
      <dt>${esc(t('Content records', 'رکوردهای محتوا'))}</dt><dd>${content} ${missingContent ? `<span class="tag err">${missingContent} missing</span>` : '<span class="tag ok">complete</span>'}</dd>
      <dt>${esc(t('Chunks', 'قطعه‌ها'))}</dt><dd>${chunks} ${orphanChunks ? `<span class="tag err">${orphanChunks} orphaned</span>` : '<span class="tag ok">no orphans</span>'}</dd>
      <dt>${esc(t('Answers', 'پاسخ‌ها'))}</dt><dd>${answers}</dd>
      <dt>${esc(t('Tools', 'ابزارها'))}</dt><dd>${tools}</dd>
      <dt>${esc(t('Audit records', 'رویدادها'))}</dt><dd>${auditRows}</dd>
      <dt>${esc(t('Score model', 'مدل امتیاز'))}</dt><dd><code>${esc(SCORE_VERSION)}</code> · 50 features</dd>
      <dt>${esc(t('Evidence model', 'مدل شواهد'))}</dt><dd><code>${esc(EVIDENCE_VERSION)}</code></dd>
    </dl>
  </div>

  <div class="card">
    <h3>${esc(t('Environment', 'محیط'))}</h3>
    <dl class="kv">
      <dt>${esc(t('Secure context', 'بستر امن'))}</dt><dd>${window.isSecureContext ? '<span class="tag ok">yes</span>' : '<span class="tag warn">no</span>'}</dd>
      <dt>${esc(t('Web Crypto', 'Web Crypto'))}</dt><dd>${subtleOK ? '<span class="tag ok">available</span>' : '<span class="tag warn">unavailable — hash fallback in use, passcode auth disabled</span>'}</dd>
      <dt>${esc(t('User agent', 'مرورگر'))}</dt><dd class="dim">${esc(navigator.userAgent)}</dd>
      <dt>${esc(t('Storage estimate', 'برآورد فضا'))}</dt><dd id="storageEst">…</dd>
    </dl>
  </div>`;
};
VIEW_RENDERERS.diagnostics = async () => {
  if (navigator.storage?.estimate) {
    const est = await navigator.storage.estimate();
    const el = $('#storageEst');
    if (el) el.textContent = fmtBytes(est.usage) + ' / ' + fmtBytes(est.quota);
  }
  $('#runTests').onclick = async () => {
    const btn = $('#runTests');
    btn.disabled = true;
    btn.textContent = t('Running…', 'در حال اجرا…');
    const out = $('#testOut');
    out.innerHTML = '<div class="dim">' + esc(t('Executing assertions…', 'در حال اجرای ادعاها…')) + '</div>';
    try {
      const r = await runSelfTests();
      const cls = r.failed === 0 ? 'ok' : 'err';
      out.innerHTML = `
        <div class="row" style="margin-bottom:10px">
          <span class="tag ${cls}">${r.passed}/${r.total} ${esc(t('passed', 'موفق'))}</span>
          ${r.failed ? `<span class="tag err">${r.failed} ${esc(t('failed', 'ناموفق'))}</span>` : ''}
          <span class="dim">${esc(fmtDate(r.at))}</span>
        </div>
        <div style="overflow:auto"><table>
          <thead><tr><th>${esc(t('Test', 'آزمون'))}</th><th>${esc(t('Result', 'نتیجه'))}</th><th>ms</th><th>${esc(t('Detail', 'جزئیات'))}</th></tr></thead>
          <tbody>${r.results
            .map(
              x => `<tr>
            <td>${esc(x.name)}</td>
            <td>${x.pass ? '<span class="tag ok">pass</span>' : '<span class="tag err">fail</span>'}</td>
            <td class="dim">${x.ms}</td>
            <td class="dim">${x.pass ? '' : esc(x.error || '')}</td>
          </tr>`
            )
            .join('')}</tbody>
        </table></div>`;
      await audit('selftest.run', r.passed + '/' + r.total + ' passed');
      toast(t('Tests: ', 'آزمون‌ها: ') + r.passed + '/' + r.total, r.failed ? 'err' : '');
    } catch (e) {
      out.innerHTML = '<div style="color:var(--err)">' + esc(e.message) + '</div>';
    } finally {
      btn.disabled = false;
      btn.textContent = t('Run self-tests', 'اجرای آزمون‌ها');
    }
  };
};

/* Audit log */
VIEWS.audit = async () => {
  const rows = (await idbAll('audit')).sort((a, b) => (b.ts || '').localeCompare(a.ts || '')).slice(0, 300);
  return `
  <div class="card">
    <h3>${esc(t('Audit log', 'گزارش رویدادها'))} <span class="tag">${rows.length}</span></h3>
    <p class="dim" style="margin:0 0 10px">${esc(
      t(
        'Records are append-only. Secrets, passcodes and API keys are never written here.',
        'رکوردها فقط افزودنی هستند. رمزها و کلیدهای API هرگز اینجا نوشته نمی‌شوند.'
      )
    )}</p>
    ${
      rows.length
        ? `<div style="overflow:auto"><table>
      <thead><tr><th>${esc(t('Time', 'زمان'))}</th><th>${esc(t('Action', 'رویداد'))}</th><th>${esc(t('Detail', 'جزئیات'))}</th></tr></thead>
      <tbody>${rows
        .map(
          r => `<tr><td class="dim" style="white-space:nowrap">${esc(fmtDate(r.ts))}</td>
        <td><code>${esc(r.action)}</code></td><td class="dim">${esc(r.detail)}</td></tr>`
        )
        .join('')}</tbody>
    </table></div>`
        : `<div class="empty">${esc(t('No activity yet.', 'هنوز فعالیتی ثبت نشده.'))}</div>`
    }
  </div>`;
};

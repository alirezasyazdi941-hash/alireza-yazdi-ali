/* Tool registry */
VIEWS.tools = async () => {
  const tools = await idbAll('tools');
  tools.sort((a, b) => a.id.localeCompare(b.id));
  return `
  <div class="card">
    <h3>${esc(t('Internal tool registry', 'ثبت ابزارهای داخلی'))} <span class="tag">${tools.length}</span></h3>
    <p class="dim" style="margin:0 0 10px">${esc(
      t(
        'Build-before-buy: every capability lists its contract, permissions, resource limits and known limitations. Health checks execute real smoke tests.',
        'ساخت پیش از خرید: هر قابلیت قرارداد، مجوزها، محدودیت منابع و محدودیت‌های شناخته‌شده را فهرست می‌کند. بررسی سلامت، آزمون واقعی اجرا می‌کند.'
      )
    )}</p>
    <button class="btn" id="checkAll">${esc(t('Run all health checks', 'اجرای همه بررسی‌های سلامت'))}</button>
  </div>
  <div id="toolList">
    ${tools
      .map(
        tl => `
      <div class="card">
        <div class="row" style="justify-content:space-between">
          <h3 style="margin:0"><code>${esc(tl.id)}</code> <span class="tag">v${esc(tl.version)}</span>
            ${tl.origin === 'internal' ? '<span class="tag acc">internal</span>' : '<span class="tag">external</span>'}</h3>
          <div class="row">
            ${
              tl.health === 'pass'
                ? '<span class="tag ok">health: pass</span>'
                : tl.health === 'fail'
                  ? '<span class="tag err">health: fail</span>'
                  : '<span class="tag">health: unknown</span>'
            }
            <button class="btn sm" data-check="${esc(tl.id)}">${esc(t('Check', 'بررسی'))}</button>
          </div>
        </div>
        <dl class="kv" style="margin-top:10px">
          <dt>${esc(t('Capability', 'قابلیت'))}</dt><dd>${esc(tl.capability)}</dd>
          <dt>${esc(t('Contract', 'قرارداد'))}</dt><dd><code>${esc(tl.input)}</code> → <code>${esc(tl.output)}</code></dd>
          <dt>${esc(t('Permissions', 'مجوزها'))}</dt><dd>${(tl.permissions || []).map(p => `<span class="tag ${p === 'none' ? '' : 'warn'}">${esc(p)}</span>`).join('')}</dd>
          <dt>${esc(t('Limits', 'محدودیت‌ها'))}</dt><dd><code>${esc(JSON.stringify(tl.limits || {}))}</code></dd>
          <dt>${esc(t('Description', 'توضیح'))}</dt><dd>${esc(tl.description || '')}</dd>
          <dt>${esc(t('Known limitations', 'محدودیت‌های شناخته‌شده'))}</dt><dd style="color:var(--warn)">${esc(tl.knownLimitations || '—')}</dd>
          <dt>${esc(t('Last check', 'آخرین بررسی'))}</dt><dd>${tl.lastChecked ? esc(fmtDate(tl.lastChecked)) + ' · ' + esc(tl.healthDetail || '') : '—'}</dd>
        </dl>
      </div>`
      )
      .join('')}
  </div>`;
};
VIEW_RENDERERS.tools = async () => {
  $$('[data-check]').forEach(b => {
    b.onclick = async () => {
      const id = b.dataset.check;
      const tl = await idbGet('tools', id);
      b.disabled = true;
      b.textContent = '…';
      const r = await healthCheckTool(tl);
      toast(id + ' → ' + r.health, r.health === 'pass' ? '' : 'err');
      render();
    };
  });
  const all = $('#checkAll');
  if (all)
    all.onclick = async () => {
      all.disabled = true;
      const tools = await idbAll('tools');
      for (const tl of tools) await healthCheckTool(tl);
      toast(t('Health checks complete.', 'بررسی‌های سلامت کامل شد.'));
      render();
    };
};

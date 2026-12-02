/* Settings */
VIEWS.settings = async () => `
  <div class="card">
    <h3>${esc(t('Interface', 'رابط کاربری'))}</h3>
    <div class="row">
      <button class="btn" id="setLang">${esc(t('Language', 'زبان'))}: ${LANG === 'fa' ? 'فارسی' : 'English'}</button>
      <button class="btn" id="setTheme">${esc(t('Theme', 'پوسته'))}: ${S.theme}</button>
    </div>
  </div>

  <div class="card">
    <h3>${esc(t('Ingestion & indexing', 'ورود و ایندکس‌سازی'))}</h3>
    <div class="grid g2">
      <div><label class="f">${esc(t('Chunk size (characters)', 'اندازه قطعه (نویسه)'))}</label>
        <input type="number" id="chunkSize" value="${S.chunkSize}" min="200" max="4000"></div>
      <div><label class="f">${esc(t('Chunk overlap (characters)', 'همپوشانی قطعه (نویسه)'))}</label>
        <input type="number" id="chunkOverlap" value="${S.chunkOverlap}" min="0" max="1000"></div>
      <div><label class="f">${esc(t('Max file size (bytes)', 'حداکثر حجم فایل (بایت)'))}</label>
        <input type="number" id="maxFileBytes" value="${S.maxFileBytes}" min="1024"></div>
      <div><label class="f">${esc(t('Max chunks per document', 'حداکثر قطعه در هر سند'))}</label>
        <input type="number" id="maxChunks" value="${S.maxChunksPerDoc}" min="1"></div>
    </div>
    <div class="field" style="margin-top:10px">
      <label class="f">${esc(t('CORS proxy template (optional, e.g. https://proxy.example/?url={url})', 'قالب پروکسی CORS (اختیاری)'))}</label>
      <input type="text" id="corsProxy" value="${esc(S.corsProxy || '')}" placeholder="https://proxy.example/?url={url}">
      <div class="dim">${esc(t('Only set this if you trust the proxy operator: it will see every URL you ingest.', 'تنها اگر به گرداننده پروکسی اعتماد دارید تنظیم کنید: او همه نشانی‌ها را می‌بیند.'))}</div>
    </div>
    <div class="row">
      <label class="row" style="gap:6px"><input type="checkbox" id="storeBlob" ${S.storeOriginalBlob ? 'checked' : ''} style="width:auto">
        <span>${esc(t('Store original binary blobs (larger backups)', 'ذخیره فایل دودویی اصلی (پشتیبان بزرگ‌تر)'))}</span></label>
    </div>
    <button class="btn primary" id="saveIngest" style="margin-top:10px">${esc(t('Save', 'ذخیره'))}</button>
  </div>

  <div class="card">
    <h3>${esc(t('Optional language-model provider', 'سرویس مدل زبانی (اختیاری)'))}</h3>
    <p class="dim" style="margin:0 0 10px">${esc(
      t(
        'Disabled by default. When enabled, the retrieved passages for each question are sent to the endpoint you configure. The extractive answer is always produced locally regardless.',
        'به‌طور پیش‌فرض غیرفعال است. در صورت فعال‌سازی، قطعه‌های بازیابی‌شده به نشانی پیکربندی‌شده ارسال می‌شوند. پاسخ استخراجی همیشه به‌صورت محلی تولید می‌شود.'
      )
    )}</p>
    <div class="row" style="margin-bottom:8px">
      <label class="row" style="gap:6px"><input type="checkbox" id="llmEnabled" ${S.llm?.enabled ? 'checked' : ''} style="width:auto">
        <span>${esc(t('Enable external language model', 'فعال‌سازی مدل زبانی خارجی'))}</span></label>
    </div>
    <div class="grid g2">
      <div><label class="f">${esc(t('Endpoint (OpenAI-compatible /chat/completions)', 'نشانی (سازگار با OpenAI)'))}</label>
        <input type="url" id="llmEndpoint" value="${esc(S.llm?.endpoint || '')}" placeholder="https://host/v1/chat/completions"></div>
      <div><label class="f">${esc(t('Model name', 'نام مدل'))}</label>
        <input type="text" id="llmModel" value="${esc(S.llm?.model || '')}" placeholder="model-id"></div>
      <div><label class="f">${esc(t('API key (stored in this browser only)', 'کلید API (فقط در این مرورگر)'))}</label>
        <input type="password" id="llmKey" value="${esc(S.llm?.apiKey || '')}" autocomplete="off"></div>
      <div><label class="f">${esc(t('Timeout (ms)', 'مهلت (میلی‌ثانیه)'))}</label>
        <input type="number" id="llmTimeout" value="${S.llm?.timeoutMs || 30000}" min="1000"></div>
    </div>
    <button class="btn primary" id="saveLlm" style="margin-top:10px">${esc(t('Save provider', 'ذخیره سرویس'))}</button>
  </div>

  <div class="card">
    <h3>${esc(t('Administration passcode', 'رمز مدیریت'))}</h3>
    <p class="dim" style="margin:0 0 10px">${esc(
      t(
        'When set, destructive actions (deleting documents, restoring backups, clearing data) require the passcode. It is hashed with PBKDF2-SHA256 and never stored in plaintext.',
        'در صورت تنظیم، اقدامات مخرب نیازمند رمز هستند. رمز با PBKDF2-SHA256 هش می‌شود و هرگز به‌صورت متن ساده ذخیره نمی‌شود.'
      )
    )}</p>
    ${
      S.authEnabled
        ? `<div class="row"><span class="tag ok">${esc(t('enabled', 'فعال'))}</span>
      <button class="btn danger" id="disableAuth">${esc(t('Disable passcode', 'غیرفعال‌سازی'))}</button></div>`
        : `<div class="row"><input type="password" id="newPass" placeholder="${esc(t('New passcode (min 8 chars)', 'رمز جدید (حداقل ۸ نویسه)'))}" style="max-width:280px">
        <button class="btn" id="setPass">${esc(t('Set passcode', 'تنظیم رمز'))}</button></div>
      ${subtleOK ? '' : '<div class="dim" style="color:var(--warn);margin-top:6px">' + esc(t('Web Crypto is unavailable in this context — passcode auth cannot be enabled.', 'Web Crypto در این بستر در دسترس نیست.')) + '</div>'}`
    }
  </div>

  <div class="card">
    <h3>${esc(t('Data', 'داده‌ها'))}</h3>
    <div class="row">
      <button class="btn" id="exportBtn">${esc(t('Export backup (JSON)', 'خروجی پشتیبان (JSON)'))}</button>
      <button class="btn" id="importBtn">${esc(t('Restore from backup', 'بازیابی از پشتیبان'))}</button>
      <button class="btn danger" id="wipeBtn">${esc(t('Clear all data', 'پاک‌کردن همه داده‌ها'))}</button>
    </div>
    <input type="file" id="restoreInput" accept="application/json" style="display:none">
  </div>`;

VIEW_RENDERERS.settings = async () => {
  $('#setLang').onclick = async () => {
    LANG = LANG === 'en' ? 'fa' : 'en';
    rememberLang(LANG);
    await setSetting('lang', LANG);
    applyLang();
    renderNav();
    render();
  };
  $('#setTheme').onclick = async () => {
    const next = S.theme === 'dark' ? 'light' : 'dark';
    await setSetting('theme', next);
    document.documentElement.dataset.theme = next;
    render();
  };
  $('#saveIngest').onclick = async () => {
    const clamp = (id, min, max, fallback) => Math.max(min, Math.min(max, Number($(id).value) || fallback));
    const corsProxy = $('#corsProxy').value.trim();
    if (corsProxy && !(corsProxy.includes('{url}') && isSafeEndpoint(corsProxy.replace('{url}', 'x')))) {
      return toast(
        t('The proxy must use https and contain {url}.', 'پروکسی باید https باشد و {url} داشته باشد.'),
        'err'
      );
    }
    // A proxy sees every imported URL, so changing it is an admin action.
    if (corsProxy !== S.corsProxy && !(await requireAdmin(t('change the proxy', 'تغییر پروکسی')))) return;
    const chunkSize = clamp('#chunkSize', 200, 4000, 900);
    const overlap = Math.max(0, Math.min(Math.floor(chunkSize / 2), Number($('#chunkOverlap').value) || 0));
    $('#chunkSize').value = chunkSize;
    $('#chunkOverlap').value = overlap;
    await setSetting('chunkSize', chunkSize);
    await setSetting('chunkOverlap', overlap);
    await setSetting('maxFileBytes', clamp('#maxFileBytes', 1024, Number.MAX_SAFE_INTEGER, 8388608));
    await setSetting('maxChunksPerDoc', clamp('#maxChunks', 1, Number.MAX_SAFE_INTEGER, 4000));
    await setSetting('corsProxy', corsProxy);
    await setSetting('storeOriginalBlob', $('#storeBlob').checked);
    await audit('settings.update', 'ingestion');
    toast(
      t('Saved. New settings apply to future imports.', 'ذخیره شد. تنظیمات جدید بر ورودهای آینده اثر دارد.')
    );
  };
  $('#saveLlm').onclick = async () => {
    const enabled = $('#llmEnabled').checked;
    const endpoint = $('#llmEndpoint').value.trim();
    if (enabled && !endpoint)
      return toast(
        t('An endpoint is required to enable the provider.', 'برای فعال‌سازی، نشانی لازم است.'),
        'err'
      );
    if (endpoint && !isSafeEndpoint(endpoint))
      return toast(
        t('Use https (http only for localhost).', 'از https استفاده کنید (http فقط برای localhost).'),
        'err'
      );
    // Changing the endpoint decides where the key and passages are sent.
    if (!(await requireAdmin(t('change the model provider', 'تغییر سرویس مدل')))) return;
    await setSetting('llm', {
      enabled,
      endpoint,
      model: $('#llmModel').value.trim(),
      apiKey: $('#llmKey').value,
      timeoutMs: Math.max(1000, +$('#llmTimeout').value || 30000)
    });
    await audit('settings.update', 'llm provider enabled=' + enabled);
    toast(t('Provider settings saved.', 'تنظیمات سرویس ذخیره شد.'));
  };
  const sp = $('#setPass');
  if (sp)
    sp.onclick = async () => {
      try {
        await setPasscode($('#newPass').value);
        toast(t('Passcode set.', 'رمز تنظیم شد.'));
        render();
      } catch (e) {
        toast(e.message, 'err');
      }
    };
  const da = $('#disableAuth');
  if (da)
    da.onclick = async () => {
      if (!(await requireAdmin(t('disable passcode', 'غیرفعال‌سازی رمز')))) return;
      await setSetting('authEnabled', false);
      UNLOCKED = true;
      await audit('auth.disabled', '');
      toast(t('Passcode disabled.', 'رمز غیرفعال شد.'));
      render();
    };
  $('#exportBtn').onclick = async () => {
    try {
      const dump = await exportBackup({ includeBlobs: S.storeOriginalBlob });
      const blob = new Blob([JSON.stringify(dump)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'ali-backup-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      await audit('backup.export', JSON.stringify(dump.stats));
      toast(t('Backup exported: ', 'پشتیبان صادر شد: ') + JSON.stringify(dump.stats));
    } catch (e) {
      toast(e.message, 'err');
    }
  };
  $('#importBtn').onclick = () => $('#restoreInput').click();
  $('#restoreInput').onchange = async e => {
    const input = e.target;
    const f = input.files[0];
    if (!f) return;
    try {
      if (!(await requireAdmin(t('restore a backup', 'بازیابی پشتیبان')))) return;
      let obj;
      try {
        obj = JSON.parse(await f.text());
      } catch {
        throw new Error('File is not valid JSON.');
      }
      const errs = validateBackup(obj);
      if (errs.length) throw new Error('Invalid backup: ' + errs.join('; '));
      const replace = confirm(
        t(
          'Replace existing data? Cancel = keep current data (you can then merge).',
          'داده‌های موجود جایگزین شوند؟ لغو = حفظ داده‌ها (سپس می‌توانید ادغام کنید).'
        )
      );
      if (
        !replace &&
        !confirm(
          t(
            'Merge the backup into current data? Cancel = do nothing.',
            'پشتیبان با داده‌های فعلی ادغام شود؟ لغو = هیچ کاری انجام نشود.'
          )
        )
      )
        return;
      const counts = await importBackup(obj, { replace });
      toast(t('Restore complete: ', 'بازیابی کامل شد: ') + JSON.stringify(counts));
      render();
    } catch (er) {
      toast(er.message, 'err');
    } finally {
      input.value = '';
    } // allows choosing the same file again
  };
  $('#wipeBtn').onclick = async () => {
    if (!(await requireAdmin(t('clear all data', 'پاک‌کردن همه داده‌ها')))) return;
    if (
      !confirm(
        t(
          'This permanently deletes every document, chunk, answer and setting in this browser. Continue?',
          'این کار همه اسناد، قطعه‌ها، پاسخ‌ها و تنظیمات این مرورگر را حذف می‌کند. ادامه؟'
        )
      )
    )
      return;
    await wipeAllData();
    toast(t('All data cleared.', 'همه داده‌ها پاک شد.'));
    render();
  };
};

/** Delete everything the dialog promises, including the API key and passcode. */
async function wipeAllData() {
  await atomic(
    ['documents', 'content', 'chunks', 'answers', 'audit', 'settings', 'tools'].map(store => ({
      store,
      type: 'clear'
    }))
  );
  await loadSettings();
  UNLOCKED = true;
  applyTheme();
  applyLang();
  renderNav();
  await seedTools();
  await reloadDocs();
  invalidateIndex();
  await audit('data.wipe', 'all stores cleared');
}

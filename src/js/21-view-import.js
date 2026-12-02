/* Import */
VIEWS.import = async () => `
  <div class="card">
    <h3>${esc(t('Import files', 'ورود فایل‌ها'))}</h3>
    <div class="drop" id="drop">${esc(
      t(
        'Drop files here or click to choose · txt, md, csv, json, html, pdf',
        'فایل‌ها را اینجا رها کنید یا کلیک کنید · txt, md, csv, json, html, pdf'
      )
    )}</div>
    <input type="file" id="fileInput" multiple style="display:none">
    <div class="dim" style="margin-top:8px">${esc(
      t(
        'Originals are preserved as stored text. Binary blobs are only kept if enabled in Settings. Size limit: ' +
          fmtBytes(MAX_FILE_BYTES()),
        'متن اصلی حفظ می‌شود. فایل دودویی فقط در صورت فعال‌سازی در تنظیمات ذخیره می‌شود. محدودیت حجم: ' +
          fmtBytes(MAX_FILE_BYTES())
      )
    )}
    </div>
  </div>

  <div class="card">
    <h3>${esc(t('Import from a public URL', 'ورود از نشانی عمومی'))}</h3>
    <div class="row">
      <input type="url" id="urlInput" placeholder="https://example.com/article" style="flex:1;min-width:220px">
      <button class="btn" id="urlBtn">${esc(t('Fetch & import', 'دریافت و ورود'))}</button>
    </div>
    <div class="dim" style="margin-top:8px">${esc(
      t(
        'Browser-side fetching is subject to CORS. Sites without permissive CORS headers will fail with an explicit error. A proxy can be configured in Settings.',
        'دریافت در مرورگر تابع CORS است. سایت‌های بدون هدرهای باز، با خطای صریح شکست می‌خورند. پروکسی در تنظیمات قابل پیکربندی است.'
      )
    )}
    </div>
  </div>

  <div class="card">
    <h3>${esc(t('Paste text', 'چسباندن متن'))}</h3>
    <div class="field"><label class="f">${esc(t('Title', 'عنوان'))}</label><input type="text" id="pasteTitle" placeholder="${esc(t('Optional title', 'عنوان اختیاری'))}"></div>
    <div class="field"><label class="f">${esc(t('Text', 'متن'))}</label><textarea id="pasteText" placeholder="${esc(t('Paste document text…', 'متن سند را بچسبانید…'))}"></textarea></div>
    <button class="btn primary" id="pasteBtn">${esc(t('Import pasted text', 'ورود متن چسبانده‌شده'))}</button>
  </div>

  <div class="card">
    <h3>${esc(t('Import results', 'نتایج ورود'))}</h3>
    <div id="importLog"><div class="dim">${esc(t('No imports in this session.', 'در این نشست ورودی ثبت نشده.'))}</div></div>
  </div>`;

VIEW_RENDERERS.import = async () => {
  const drop = $('#drop'),
    input = $('#fileInput'),
    log = $('#importLog');
  const entries = [];
  const logLine = html => {
    entries.unshift(html);
    log.innerHTML = entries.join('');
  };

  drop.onclick = () => input.click();
  drop.ondragover = e => {
    e.preventDefault();
    drop.classList.add('over');
  };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = async e => {
    e.preventDefault();
    drop.classList.remove('over');
    await handleFiles([...e.dataTransfer.files]);
  };
  input.onchange = async () => {
    await handleFiles([...input.files]);
    input.value = '';
  };

  async function handleFiles(files) {
    for (const f of files) {
      logLine(`<div class="dim">⏳ ${esc(f.name)} — ${esc(t('extracting…', 'در حال استخراج…'))}</div>`);
      try {
        const rec = await extractFile(f);
        const res = await ingestRecord(rec, {
          originalBlob: S.storeOriginalBlob ? f : null,
          title: rec.meta?.title || f.name
        });
        if (res.status === 'duplicate') {
          logLine(
            `<div class="hit"><span class="tag warn">${esc(t('duplicate', 'تکراری'))}</span> ${esc(f.name)} — ${esc(res.message)}</div>`
          );
        } else {
          logLine(
            `<div class="hit"><span class="tag ok">${esc(res.status)}</span> ${esc(res.title)} · ${res.chunks} ${esc(t('chunks', 'قطعه'))} · ${esc(res.lang)}` +
              (res.warning
                ? `<div class="dim" style="color:var(--warn);margin-top:4px">${esc(res.warning)}</div>`
                : '') +
              '</div>'
          );
        }
      } catch (e) {
        logLine(
          `<div class="hit"><span class="tag err">${esc(t('error', 'خطا'))}</span> ${esc(f.name)} — ${esc(e.message)}</div>`
        );
        await audit('import.error', f.name + ': ' + e.message);
      }
    }
  }

  $('#urlBtn').onclick = async () => {
    const url = $('#urlInput').value.trim();
    if (!url) return;
    const btn = $('#urlBtn');
    btn.disabled = true;
    logLine(`<div class="dim">⏳ ${esc(url)} — ${esc(t('fetching…', 'در حال دریافت…'))}</div>`);
    try {
      const rec = await fetchUrl(url);
      const res = await ingestRecord(rec, { title: rec.meta?.title || url });
      logLine(
        res.status === 'duplicate'
          ? `<div class="hit"><span class="tag warn">duplicate</span> ${esc(url)}</div>`
          : `<div class="hit"><span class="tag ok">${esc(res.status)}</span> ${esc(res.title)} · ${res.chunks} ${esc(t('chunks', 'قطعه'))}</div>`
      );
    } catch (e) {
      logLine(
        `<div class="hit"><span class="tag err">${esc(t('fetch failed', 'دریافت ناموفق'))}</span> ${esc(e.message)}</div>`
      );
      await audit('url.error', url + ': ' + e.message);
    } finally {
      btn.disabled = false;
    }
  };

  $('#pasteBtn').onclick = async () => {
    const text = $('#pasteText').value;
    if (!text.trim()) return toast(t('Nothing to import.', 'چیزی برای ورود نیست.'), 'warn');
    const btn = $('#pasteBtn');
    btn.disabled = true;
    try {
      const res = await ingestRecord(
        { text, sourceType: 'text', meta: { chan: {}, filename: 'pasted-' + Date.now() + '.txt' } },
        { title: $('#pasteTitle').value.trim() || t('Pasted note', 'یادداشت چسبانده‌شده') }
      );
      $('#pasteText').value = '';
      $('#pasteTitle').value = '';
      logLine(
        `<div class="hit"><span class="tag ok">${esc(res.status)}</span> ${esc(res.title)} · ${res.chunks} ${esc(t('chunks', 'قطعه'))}</div>`
      );
    } catch (e) {
      logLine(`<div class="hit"><span class="tag err">error</span> ${esc(e.message)}</div>`);
    } finally {
      btn.disabled = false;
    }
  };
};

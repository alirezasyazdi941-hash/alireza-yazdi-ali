/* Library */
function libraryList(query) {
  const q = query.trim().toLowerCase();
  const docs = [...DOCS.values()]
    .filter(d => !q || [d.title, d.sourceUrl, d.filename].join(' ').toLowerCase().includes(q))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const heading = `<h3>${esc(t('Documents', 'اسناد'))} <span class="tag">${docs.length}</span></h3>`;
  if (!docs.length)
    return heading + `<div class="empty">${esc(t('No documents match.', 'سندی مطابق نیست.'))}</div>`;
  return (
    heading +
    `<div style="overflow:auto"><table>
    <thead><tr>
      <th>${esc(t('Title', 'عنوان'))}</th><th>${esc(t('Type', 'نوع'))}</th>
      <th>${esc(t('Lang', 'زبان'))}</th><th>${esc(t('Chunks', 'قطعه'))}</th>
      <th>${esc(t('Version', 'نسخه'))}</th><th>${esc(t('Status', 'وضعیت'))}</th>
      <th>${esc(t('Added', 'افزوده'))}</th>
    </tr></thead><tbody>
    ${docs
      .map(
        d => `<tr>
      <td><a href="#/doc/${esc(d.id)}" style="color:var(--fg)">${esc(d.title)}</a>
        ${d.sourceUrl ? `<div class="dim" style="max-width:320px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(d.sourceUrl)}</div>` : ''}</td>
      <td><span class="tag">${esc(d.sourceType)}</span></td>
      <td>${esc(d.lang)}</td>
      <td>${esc(d.chunkCount ?? '—')}</td>
      <td>${esc(d.version)}</td>
      <td>${isLiveDoc(d) ? '<span class="tag ok">indexed</span>' : '<span class="tag warn">superseded</span>'}</td>
      <td class="dim">${esc(fmtDate(d.createdAt))}</td>
    </tr>`
      )
      .join('')}
    </tbody></table></div>`
  );
}

VIEWS.library = async () => `
  <div class="card">
    <div class="row">
      <input type="text" id="libFilter" placeholder="${esc(t('Filter by title, URL or filename…', 'فیلتر بر اساس عنوان، نشانی یا نام فایل…'))}" style="flex:1;min-width:200px">
      <button class="btn" data-go="import">${esc(t('Import', 'ورود'))}</button>
    </div>
  </div>
  <div class="card" id="libList">${libraryList('')}</div>`;

VIEW_RENDERERS.library = async () => {
  $('#libFilter').oninput = event => {
    $('#libList').innerHTML = libraryList(event.target.value);
  };
};

/* Document detail */
VIEWS.doc = async ({ id }) => {
  const doc = await idbGet('documents', id);
  if (!doc) return '<div class="empty">' + esc(t('Document not found.', 'سند یافت نشد.')) + '</div>';
  const content = await idbGet('content', id);
  const chunks = await reqP(tx('chunks').index('docId').getAll(id));
  const ev = await evaluateSource(doc, await buildEvalContext(doc, [...DOCS.values()]));

  return `
  <div class="card">
    <div class="row" style="justify-content:space-between">
      <h3 style="margin:0">${esc(doc.title)}</h3>
      <div class="row">
        ${isLiveDoc(doc) ? `<button class="btn sm" data-go="answer" data-id="${esc(doc.id)}">${esc(t('Ask about this', 'پرسش دربارهٔ این'))}</button>` : ''}
        <button class="btn sm danger" data-remove="${esc(doc.id)}">${esc(t('Delete', 'حذف'))}</button>
      </div>
    </div>
    <dl class="kv" style="margin-top:12px">
      <dt>${esc(t('Source type', 'نوع منبع'))}</dt><dd>${esc(doc.sourceType)}</dd>
      <dt>${esc(t('Language', 'زبان'))}</dt><dd>${esc(doc.lang)}</dd>
      <dt>${esc(t('URL', 'نشانی'))}</dt><dd>${safeHttpUrl(doc.sourceUrl) ? `<a href="${esc(safeHttpUrl(doc.sourceUrl))}" target="_blank" rel="noopener noreferrer">${esc(doc.sourceUrl)}</a>` : '—'}</dd>
      <dt>${esc(t('Filename', 'نام فایل'))}</dt><dd>${esc(doc.filename || '—')}</dd>
      <dt>${esc(t('Size', 'حجم'))}</dt><dd>${fmtBytes(doc.sizeBytes)}</dd>
      <dt>${esc(t('Words / chars', 'واژه / نویسه'))}</dt><dd>${esc(doc.wordCount)} / ${esc(doc.charCount)}</dd>
      <dt>${esc(t('Chunks', 'قطعه'))}</dt><dd>${chunks.length}</dd>
      <dt>${esc(t('Version', 'نسخه'))}</dt><dd>${esc(doc.version)}${doc.prevId ? ` · <a href="#/doc/${esc(doc.prevId)}">${esc(t('previous', 'قبلی'))}</a>` : ''}</dd>
      <dt>${esc(t('Content hash', 'هش محتوا'))}</dt><dd><code>${esc(doc.hashAlgo)}:${esc((doc.contentHash || '').slice(0, 24))}…</code></dd>
      <dt>${esc(t('Added', 'افزوده'))}</dt><dd>${esc(fmtDate(doc.createdAt))}</dd>
      <dt>${esc(t('Original preserved', 'متن اصلی حفظ‌شده'))}</dt><dd>${content ? esc(t('yes', 'بله')) : esc(t('no', 'خیر'))}</dd>
      ${doc.meta?.author ? `<dt>${esc(t('Author', 'نویسنده'))}</dt><dd>${esc(doc.meta.author)}</dd>` : ''}
      ${doc.meta?.pubDate ? `<dt>${esc(t('Published', 'انتشار'))}</dt><dd>${esc(doc.meta.pubDate)}</dd>` : ''}
      ${doc.meta?.extraction?.warning ? `<dt>${esc(t('Warning', 'هشدار'))}</dt><dd style="color:var(--warn)">${esc(doc.meta.extraction.warning)}</dd>` : ''}
    </dl>
  </div>

  <div class="card">
    <h3>${esc(t('Source quality (50-feature model)', 'کیفیت منبع (مدل ۵۰ ویژگی)'))}
      <span class="tag acc">${esc(ev.version)}</span></h3>
    <div class="row" style="gap:20px;margin-bottom:10px">
      <div><div class="dim">${esc(t('Overall', 'کلی'))}</div><div style="font-size:22px;font-weight:600">${pct(ev.overall)}</div></div>
      <div><div class="dim">${esc(t('Coverage', 'پوشش'))}</div><div style="font-size:22px;font-weight:600">${ev.knownFeatures}/${ev.totalFeatures}</div></div>
      <div style="flex:1;min-width:180px">
        ${ev.groups
          .map(
            g => `
          <div style="margin-bottom:6px">
            <div class="row" style="justify-content:space-between;font-size:11.5px">
              <span class="dim">${esc(t(g.en, g.fa))}</span><span>${pct(g.score)}</span>
            </div>
            <div class="bar"><i style="width:${g.score == null ? 0 : g.score * 100}%"></i></div>
          </div>`
          )
          .join('')}
      </div>
    </div>
    <div class="dim" style="margin-bottom:10px">${esc(ev.disclaimer)}</div>
    <details><summary style="cursor:pointer;color:var(--acc)">${esc(t('Show all 50 features', 'نمایش همه ۵۰ ویژگی'))}</summary>
      <div style="overflow:auto;margin-top:10px"><table>
        <thead><tr><th>ID</th><th>${esc(t('Feature', 'ویژگی'))}</th><th>${esc(t('Value', 'مقدار'))}</th>
        <th>${esc(t('Weight', 'وزن'))}</th><th>${esc(t('Evidence / note', 'شاهد / یادداشت'))}</th></tr></thead>
        <tbody>${ev.features
          .map(
            f => `<tr>
          <td><code>${esc(f.id)}</code></td>
          <td title="${esc(f.definition)}">${esc(t(f.en, f.fa))}</td>
          <td>${f.value == null ? '<span class="tag">unknown</span>' : badge(f.value)}</td>
          <td class="dim">${f.weight.toFixed(2)}</td>
          <td class="dim">${esc(f.note)}</td>
        </tr>`
          )
          .join('')}</tbody>
      </table></div>
    </details>
  </div>

  <div class="card">
    <h3>${esc(t('Extracted text (first chunk)', 'متن استخراج‌شده (قطعه اول)'))}</h3>
    <pre class="out">${esc((chunks[0]?.raw || '').slice(0, 3000))}</pre>
    <div class="dim">${esc(t('Showing 1 of ' + chunks.length + ' chunks. Originals are stored verbatim.', 'نمایش ۱ از ' + chunks.length + ' قطعه. متن اصلی به‌صورت دست‌نخورده ذخیره شده است.'))}</div>
  </div>`;
};

async function removeDoc(id) {
  if (!(await requireAdmin(t('delete document', 'حذف سند')))) return;
  if (
    !confirm(
      t(
        'Delete this document and all its chunks? This cannot be undone.',
        'این سند و همه قطعه‌های آن حذف شود؟ بازگشت‌پذیر نیست.'
      )
    )
  )
    return;
  try {
    await deleteDoc(id);
    toast(t('Document deleted.', 'سند حذف شد.'));
    go('library');
  } catch (e) {
    toast(e.message, 'err');
  }
}

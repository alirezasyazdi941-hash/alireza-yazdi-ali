/* ------------------------------------------------------------------ */
/* 19. Router + UI                                                     */
/* ------------------------------------------------------------------ */
const NAV = [
  { grp: 'Knowledge' },
  { id: 'dashboard', en: 'Dashboard', fa: 'داشبورد', icon: '▤' },
  { id: 'import', en: 'Import', fa: 'ورود', icon: '＋' },
  { id: 'library', en: 'Library', fa: 'کتابخانه', icon: '▦' },
  { id: 'search', en: 'Search', fa: 'جست‌وجو', icon: '⌕' },
  { id: 'answer', en: 'Answers', fa: 'پاسخ‌ها', icon: '◆' },
  { grp: 'Analysis' },
  { id: 'scoring', en: 'Source scoring', fa: 'امتیاز منابع', icon: '◍' },
  { id: 'relations', en: 'Relationships', fa: 'روابط', icon: '⛓' },
  { id: 'status', en: 'Index status', fa: 'وضعیت ایندکس', icon: '◔' },
  { grp: 'System' },
  { id: 'tools', en: 'Tool registry', fa: 'ثبت ابزارها', icon: '⚙' },
  { id: 'settings', en: 'Settings', fa: 'تنظیمات', icon: '☰' },
  { id: 'diagnostics', en: 'Diagnostics', fa: 'عیب‌یابی', icon: '✚' },
  { id: 'audit', en: 'Audit log', fa: 'گزارش رویدادها', icon: '≡' }
];

let CURRENT = 'dashboard';
let CURRENT_PARAMS = {};

function renderNav() {
  const nav = $('#nav');
  nav.innerHTML = '';
  for (const item of NAV) {
    if (item.grp) {
      const d = document.createElement('div');
      d.className = 'grp';
      d.textContent = t(item.grp, { Knowledge: 'دانش', Analysis: 'تحلیل', System: 'سیستم' }[item.grp]);
      nav.appendChild(d);
      continue;
    }
    const b = document.createElement('button');
    b.dataset.view = item.id;
    b.className = CURRENT === item.id ? 'active' : '';
    b.innerHTML =
      '<span aria-hidden="true">' + item.icon + '</span><span>' + esc(t(item.en, item.fa)) + '</span>';
    b.onclick = () => go(item.id);
    nav.appendChild(b);
  }
}

const routeHash = (view, params) => '#/' + view + (params.id ? '/' + encodeURIComponent(params.id) : '');

function parseHash() {
  const [view, id] = location.hash.replace(/^#\/?/, '').split('/');
  if (!view || !Object.hasOwn(VIEWS, view)) return null;
  let decoded = '';
  try {
    decoded = decodeURIComponent(id || '');
  } catch {
    /* ignore a malformed id */
  }
  return { view, params: decoded ? { id: decoded } : {} };
}

function go(view, params = {}) {
  CURRENT = view;
  CURRENT_PARAMS = params;
  location.hash = routeHash(view, params);
  renderNav();
  render();
}

window.addEventListener('hashchange', () => {
  const route = parseHash();
  if (!route || routeHash(route.view, route.params) === routeHash(CURRENT, CURRENT_PARAMS)) return;
  CURRENT = route.view;
  CURRENT_PARAMS = route.params;
  renderNav();
  render();
});

/* Buttons declare data-go / data-remove instead of inline onclick, so document data
   is never turned into JavaScript (and the CSP can forbid inline handlers). */
document.addEventListener('click', event => {
  const el = event.target.closest('[data-go], [data-remove]');
  if (!el) return;
  if (el.dataset.remove) removeDoc(el.dataset.remove);
  else go(el.dataset.go, el.dataset.id ? { id: el.dataset.id } : {});
});

/* Only the newest render may write to the page: a slow view cannot overwrite a newer one. */
let renderSequence = 0;

async function render() {
  const sequence = ++renderSequence;
  const view = CURRENT,
    params = CURRENT_PARAMS;
  const box = $('#view');
  const nav = NAV.find(n => n.id === view) || { en: 'Document', fa: 'سند' };
  $('#vtitle').textContent = t(nav.en, nav.fa);
  box.innerHTML = '<div class="empty">' + esc(t('Loading…', 'در حال بارگذاری…')) + '</div>';
  try {
    const html = await (VIEWS[view] || VIEWS.dashboard)(params);
    if (sequence !== renderSequence) return;
    box.innerHTML = html;
    if (VIEW_RENDERERS[view]) await VIEW_RENDERERS[view](params);
    await showBuildInfo();
  } catch (e) {
    console.error(e);
    if (sequence !== renderSequence) return;
    // A broken view is contained here; navigation keeps working.
    box.innerHTML =
      '<div class="card"><h3 style="color:var(--err)">' +
      esc(t('Error', 'خطا')) +
      '</h3><pre class="out">' +
      esc(e.stack || e.message) +
      '</pre></div>';
  }
}

/* ---- shared small components ---- */
const stat = (label, value, sub = '') =>
  '<div class="card" style="margin:0"><div class="dim">' +
  esc(label) +
  '</div>' +
  '<div style="font-size:24px;font-weight:600;letter-spacing:-.02em;margin-top:2px">' +
  esc(String(value)) +
  '</div>' +
  (sub ? '<div class="dim" style="margin-top:2px">' + esc(sub) + '</div>' : '') +
  '</div>';

function pct(n) {
  return n == null ? '—' : Math.round(n * 100) + '%';
}
function badge(n, label) {
  const cls = n == null ? '' : n >= 0.66 ? 'ok' : n >= 0.33 ? 'warn' : 'err';
  return '<span class="tag ' + cls + '">' + esc(label || pct(n)) + '</span>';
}

/* ---- views ---- */
const VIEWS = {};
const VIEW_RENDERERS = {};

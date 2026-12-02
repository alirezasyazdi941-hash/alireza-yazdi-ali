/* ------------------------------------------------------------------ */
/* 20. Boot                                                            */
/* ------------------------------------------------------------------ */
function applyLang() {
  document.documentElement.lang = LANG;
  document.documentElement.dir = LANG === 'fa' ? 'rtl' : 'ltr';
  $('#langBtn').textContent = LANG === 'fa' ? 'فا / EN' : 'EN / فا';
}
function applyTheme() {
  document.documentElement.dataset.theme = S.theme || 'dark';
}

function showFatal(title, error) {
  $('#view').innerHTML =
    '<div class="card"><h3 style="color:var(--err)">' +
    esc(title) +
    '</h3>' +
    '<p>' +
    esc(error?.message || error) +
    '</p>' +
    '<p class="dim">Private browsing modes and some file:// contexts block IndexedDB. Serve this file from http://localhost or a normal https origin.</p></div>';
}

/** Sidebar footer; refreshed on every render so the chunk count stays current. */
async function showBuildInfo() {
  await rebuildIndex();
  $('#buildinfo').textContent =
    'v1.1.0 · ' + IDX.data.N + ' chunks · ' + (window.isSecureContext ? 'secure' : 'insecure');
}

async function boot() {
  try {
    db = await openDB();
  } catch (e) {
    return showFatal('Database unavailable', e);
  }
  // A newer ALI in another tab must be able to upgrade the database.
  db.onversionchange = () => db.close();
  await loadSettings();
  UNLOCKED = !S.authEnabled;
  applyTheme();
  applyLang();

  await seedTools();
  await migrateNormalization();
  await reloadDocs();
  await rebuildIndex(true);

  // Dropping a file outside the drop zone must not replace the app with that file.
  for (const type of ['dragover', 'drop']) window.addEventListener(type, e => e.preventDefault());

  // PWA manifest (blob-based; service worker requires a separate file — see Docs card)
  try {
    const manifest = {
      name: 'ALI — Adaptive Learning & Intelligence',
      short_name: 'ALI',
      start_url: '.',
      display: 'standalone',
      background_color: '#0b0c0e',
      theme_color: '#0b0c0e',
      icons: [
        {
          src:
            'data:image/svg+xml;base64,' +
            btoa(
              '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><rect width="192" height="192" fill="#0b0c0e"/><text x="96" y="128" font-size="96" font-family="monospace" fill="#5eead4" text-anchor="middle">A</text></svg>'
            ),
          sizes: '192x192',
          type: 'image/svg+xml'
        }
      ]
    };
    const link = document.createElement('link');
    link.rel = 'manifest';
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' })
    );
    document.head.appendChild(link);
  } catch (_) {
    /* manifest is best-effort */
  }

  $('#langBtn').onclick = async () => {
    LANG = LANG === 'en' ? 'fa' : 'en';
    rememberLang(LANG);
    await setSetting('lang', LANG);
    applyLang();
    renderNav();
    render();
  };
  $('#themeBtn').onclick = async () => {
    const next = S.theme === 'dark' ? 'light' : 'dark';
    await setSetting('theme', next);
    applyTheme();
    toast(t('Theme: ', 'پوسته: ') + next);
  };

  const route = parseHash();
  if (route) {
    CURRENT = route.view;
    CURRENT_PARAMS = route.params;
  }
  renderNav();
  await render();
}

boot().catch(e => {
  console.error(e);
  showFatal('ALI could not start', e);
});

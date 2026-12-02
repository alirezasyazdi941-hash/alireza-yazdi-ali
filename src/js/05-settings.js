/* ------------------------------------------------------------------ */
/* 5. Settings                                                         */
/* ------------------------------------------------------------------ */
const SCORE_VERSION = 'source-score-1.1.0';
const DEFAULT_SETTINGS = {
  lang: LANG,
  theme: 'dark',
  chunkSize: 900,
  chunkOverlap: 150,
  maxFileBytes: 8 * 1024 * 1024,
  maxChunksPerDoc: 4000,
  corsProxy: '',
  storeOriginalBlob: false,
  authEnabled: false,
  authSalt: null,
  authHash: null,
  authIter: 150000,
  llm: { enabled: false, endpoint: '', model: '', apiKey: '', timeoutMs: 30000 },
  retentionDays: 0
};
let S = { ...DEFAULT_SETTINGS };

async function loadSettings() {
  const rows = await idbAll('settings');
  S = { ...DEFAULT_SETTINGS };
  for (const r of rows) S[r.k] = r.v;
  LANG = S.lang || LANG;
}
async function setSetting(k, v) {
  S[k] = v;
  await idbPut('settings', { k, v });
}
